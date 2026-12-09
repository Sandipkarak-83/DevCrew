import { randomUUID } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import OpenAI from "openai";
import { agentUsage, db, workspaces, workspaceAgentConfigs } from "@/db";
import { defaultAgentConfigurations, type AgentKey } from "@/lib/ai-agent-defaults";
import { auth } from "@/lib/auth";
import {
  getSwitchTrustAgentConfig,
  getWorkspaceSwitchTrustApiKey,
} from "@/lib/switch-trust";
import { wrap } from "@sandboxaq/switch-trust-sdk-ts";

export const runtime = "nodejs";

const maximumPromptLength = 8_000;
const maximumOutputTokens = 1_024;
const reservedTokenMultiplier = 4;
const reservedTokenOverhead = 512;
const supportedAgentKeys = new Set(defaultAgentConfigurations.map((agent) => agent.agentKey));

function getPositiveRate(name: string) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function roundUpToMicroDollar(value: number) {
  return Math.ceil(value * 1_000_000) / 1_000_000;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string; agentKey: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to run an agent." }, { status: 401 });
  }

  const { workspaceId, agentKey: rawAgentKey } = await params;
  if (!supportedAgentKeys.has(rawAgentKey as AgentKey)) {
    return NextResponse.json({ error: "Unknown agent." }, { status: 404 });
  }
  const agentKey = rawAgentKey as AgentKey;

  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("prompt" in payload) ||
    typeof payload.prompt !== "string" ||
    payload.prompt.trim().length === 0 ||
    payload.prompt.length > maximumPromptLength
  ) {
    return NextResponse.json(
      { error: `Enter a task of 1-${maximumPromptLength} characters.` },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  const inputRate = getPositiveRate("OPENAI_INPUT_USD_PER_1M_TOKENS");
  const outputRate = getPositiveRate("OPENAI_OUTPUT_USD_PER_1M_TOKENS");
  if (!apiKey || !model || inputRate === null || outputRate === null) {
    return NextResponse.json(
      {
        error:
          "Agent runs require OPENAI_API_KEY, OPENAI_MODEL, OPENAI_INPUT_USD_PER_1M_TOKENS, and OPENAI_OUTPUT_USD_PER_1M_TOKENS on the server.",
      },
      { status: 503 },
    );
  }
  if (inputRate === 0 && outputRate === 0) {
    return NextResponse.json({ error: "OpenAI token pricing must include a nonzero rate." }, { status: 503 });
  }

  let switchTrustApiKey: string | null;
  try {
    switchTrustApiKey = await getWorkspaceSwitchTrustApiKey(workspaceId);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust credentials could not be loaded." },
      { status: 503 },
    );
  }

  let openAiClient: OpenAI;
  try {
    openAiClient = new OpenAI({ apiKey, maxRetries: 0, timeout: 45_000 });
    if (switchTrustApiKey) {
      const switchTrustAgent = getSwitchTrustAgentConfig(agentKey);
      wrap(openAiClient, {
        gatewayUrl: "https://api.switchagents.ai",
        apiKey: switchTrustApiKey,
        agentId: switchTrustAgent.agentId,
      });
    }
  } catch (error) {
    if (switchTrustApiKey) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Switch Trust could not be configured for this agent.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "The OpenAI client could not be initialized." },
      { status: 503 },
    );
  }

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const prompt = payload.prompt.trim();
  const agentId = agentKey as AgentKey;
  let reservationId = "";
  let instructions = "";
  let budgetUsd = 0;
  const reservedInputTokens =
    (prompt.length + 16_000) * reservedTokenMultiplier + reservedTokenOverhead;
  const reservationUsd = roundUpToMicroDollar(
    (reservedInputTokens * inputRate + maximumOutputTokens * outputRate) / 1_000_000,
  );
  if (!Number.isFinite(reservationUsd)) {
    return NextResponse.json({ error: "Configured OpenAI token pricing is outside the supported range." }, { status: 503 });
  }

  const reservation = await db.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext(${agentId}))`,
    );

    const defaults = defaultAgentConfigurations.find((agent) => agent.agentKey === agentId);
    if (!defaults) return { error: "Unknown agent configuration." as const };

    await transaction
      .insert(workspaceAgentConfigs)
      .values({
        id: randomUUID(),
        workspaceId,
        agentKey: agentId,
        description: defaults.description,
        instructions: defaults.instructions,
        skills: defaults.skills,
        monthlyBudgetUsd: defaults.monthlyBudgetUsd.toFixed(4),
      })
      .onConflictDoNothing();

    const [config] = await transaction
      .select()
      .from(workspaceAgentConfigs)
      .where(and(eq(workspaceAgentConfigs.workspaceId, workspaceId), eq(workspaceAgentConfigs.agentKey, agentId)))
      .limit(1);

    if (!config) return { error: "Agent configuration could not be loaded." as const };

    const currentUsages = await transaction
      .select({
        status: agentUsage.status,
        reservedUsd: agentUsage.reservedUsd,
        actualUsd: agentUsage.actualUsd,
        createdAt: agentUsage.createdAt,
      })
      .from(agentUsage)
      .where(
        and(
          eq(agentUsage.workspaceId, workspaceId),
          eq(agentUsage.agentKey, agentId),
          gte(agentUsage.createdAt, monthStart),
        ),
      );
    const spentUsd = currentUsages.reduce(
      (total, usage) => total + Number(usage.actualUsd),
      0,
    );
    const activeReservedUsd = currentUsages.reduce(
      (total, usage) =>
        total +
        (usage.status === "reserved" ? Number(usage.reservedUsd) : 0),
      0,
    );
    const remainingUsd = Math.max(0, Number(config.monthlyBudgetUsd) - spentUsd - activeReservedUsd);

    if (reservationUsd > remainingUsd) {
      return {
        error: "budget_exceeded" as const,
        budgetUsd: Number(config.monthlyBudgetUsd),
        spentUsd: Number(spentUsd.toFixed(6)),
        reservedUsd: Number(activeReservedUsd.toFixed(6)),
        requiredReservationUsd: reservationUsd,
        remainingUsd: Number(remainingUsd.toFixed(6)),
        periodStart: monthStart.toISOString(),
      };
    }

    reservationId = randomUUID();
    instructions = config.instructions;
    budgetUsd = Number(config.monthlyBudgetUsd);
    await transaction.insert(agentUsage).values({
      id: reservationId,
      workspaceId,
      agentKey: agentId,
      status: "reserved",
      reservedUsd: reservationUsd.toFixed(6),
      actualUsd: "0",
    });

    return { reserved: true as const };
  });

  if ("error" in reservation) {
    if (reservation.error === "budget_exceeded") {
      return NextResponse.json(
        {
          ...reservation,
          error: "This run would exceed the agent's remaining monthly budget.",
          code: "BUDGET_EXCEEDED",
        },
        { status: 429 },
      );
    }
    return NextResponse.json({ error: reservation.error }, { status: 500 });
  }

  let result: Awaited<ReturnType<typeof openAiClient.responses.create>>;
  try {
    result = await openAiClient.responses.create({
      model,
      instructions,
      input: prompt,
      max_output_tokens: maximumOutputTokens,
    });
  } catch (error) {
    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      typeof error.status === "number"
        ? error.status
        : null;
    if (status !== null && status >= 400 && status < 500) {
      await db
        .update(agentUsage)
        .set({ status: "failed", reservedUsd: "0", completedAt: new Date() })
        .where(eq(agentUsage.id, reservationId));
    }
    console.error("OpenAI/Switch Trust agent request failed.", { status, agentKey: agentId });
    return NextResponse.json(
      {
        error: status === 401
          ? "The OpenAI or Switch Trust API key was rejected."
          : status !== null && status >= 400 && status < 500
            ? "The provider could not complete this agent run. The budget reservation was released."
            : "The provider response was not received. Its budget reservation remains held because the request may have been processed.",
      },
      { status: 502 },
    );
  }

  const inputTokens = result.usage?.input_tokens;
  const outputTokens = result.usage?.output_tokens;
  const output = result.output_text;
  if (
    typeof inputTokens !== "number" ||
    typeof outputTokens !== "number" ||
    !Number.isInteger(inputTokens) ||
    !Number.isInteger(outputTokens) ||
    !output
  ) {
    console.error("OpenAI returned an incomplete agent response without usage details.");
    return NextResponse.json(
      { error: "OpenAI returned no verifiable usage details. The budget reservation remains held." },
      { status: 502 },
    );
  }

  const actualUsd = roundUpToMicroDollar(
    (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000,
  );
  await db
    .update(agentUsage)
    .set({
      status: "completed",
      actualUsd: actualUsd.toFixed(6),
      inputTokens: String(inputTokens),
      outputTokens: String(outputTokens),
      completedAt: new Date(),
    })
    .where(eq(agentUsage.id, reservationId));

  return NextResponse.json({
    output,
    model,
    inputTokens,
    outputTokens,
    costUsd: actualUsd,
    budgetUsd,
    periodStart: monthStart.toISOString(),
    agentKey: agentId,
  });
}
