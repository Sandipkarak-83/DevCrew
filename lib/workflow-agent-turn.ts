import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import OpenAI from "openai";
import { wrap } from "@sandboxaq/switch-trust-sdk-ts";
import { agentUsage, db, workspaceAgentConfigs } from "@/db";
import { defaultAgentConfigurations, type AgentKey } from "@/lib/ai-agent-defaults";
import { getSwitchTrustAgentConfig, getWorkspaceSwitchTrustApiKey } from "@/lib/switch-trust";

function getRate(name: string) {
  const rate = Number(process.env[name]);
  return Number.isFinite(rate) && rate >= 0 ? rate : null;
}

function roundUpToMicroDollar(value: number) {
  return Math.ceil(value * 1_000_000) / 1_000_000;
}

export async function runWorkflowAgentTurn({
  workspaceId,
  agentKey,
  prompt,
  maxOutputTokens,
}: {
  workspaceId: string;
  agentKey: AgentKey;
  prompt: string;
  maxOutputTokens: number;
}) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  const inputRate = getRate("OPENAI_INPUT_USD_PER_1M_TOKENS");
  const outputRate = getRate("OPENAI_OUTPUT_USD_PER_1M_TOKENS");
  if (!apiKey || !model || inputRate === null || outputRate === null || inputRate + outputRate === 0) {
    throw new Error("Agent workflow runs require OpenAI key, model, and nonzero token pricing configuration.");
  }
  const defaults = defaultAgentConfigurations.find((agent) => agent.agentKey === agentKey);
  if (!defaults) throw new Error(`Unknown workflow agent: ${agentKey}.`);

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const estimatedInputTokens = Math.ceil(prompt.length / 3) + 1_024;
  const reservationUsd = roundUpToMicroDollar(
    (estimatedInputTokens * inputRate + maxOutputTokens * outputRate) / 1_000_000,
  );
  const reservationId = randomUUID();
  let instructions = defaults.instructions;
  await db.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext(${agentKey}))`,
    );
    await transaction
      .insert(workspaceAgentConfigs)
      .values({
        id: randomUUID(),
        workspaceId,
        agentKey,
        description: defaults.description,
        instructions: defaults.instructions,
        skills: defaults.skills,
        monthlyBudgetUsd: defaults.monthlyBudgetUsd.toFixed(4),
      })
      .onConflictDoNothing();
    const [config] = await transaction
      .select()
      .from(workspaceAgentConfigs)
      .where(and(eq(workspaceAgentConfigs.workspaceId, workspaceId), eq(workspaceAgentConfigs.agentKey, agentKey)))
      .limit(1);
    if (!config) throw new Error(`${defaults.name} configuration could not be loaded.`);
    const usages = await transaction
      .select({
        status: agentUsage.status,
        actualUsd: agentUsage.actualUsd,
        reservedUsd: agentUsage.reservedUsd,
      })
      .from(agentUsage)
      .where(
        and(
          eq(agentUsage.workspaceId, workspaceId),
          eq(agentUsage.agentKey, agentKey),
          gte(agentUsage.createdAt, monthStart),
        ),
      );
    const spent = usages.reduce((total, usage) => total + Number(usage.actualUsd), 0);
    const reserved = usages.reduce(
      (total, usage) => total + (usage.status === "reserved" ? Number(usage.reservedUsd) : 0),
      0,
    );
    if (spent + reserved + reservationUsd > Number(config.monthlyBudgetUsd)) {
      throw new Error(`${defaults.name} has insufficient monthly budget to continue this workflow.`);
    }
    instructions = config.instructions;
    await transaction.insert(agentUsage).values({
      id: reservationId,
      workspaceId,
      agentKey,
      status: "reserved",
      reservedUsd: reservationUsd.toFixed(6),
      actualUsd: "0",
    });
  });

  let switchTrustApiKey: string | null;
  try {
    switchTrustApiKey = await getWorkspaceSwitchTrustApiKey(workspaceId);
  } catch (error) {
    await db
      .update(agentUsage)
      .set({ status: "failed", reservedUsd: "0", completedAt: new Date() })
      .where(eq(agentUsage.id, reservationId));
    throw error;
  }

  let client: OpenAI;
  try {
    client = new OpenAI({ apiKey, maxRetries: 0, timeout: 20_000 });
    if (switchTrustApiKey) {
      const trustAgent = getSwitchTrustAgentConfig(agentKey);
      wrap(client, {
        gatewayUrl: "https://api.switchagents.ai",
        apiKey: switchTrustApiKey,
        agentId: trustAgent.agentId,
      });
    }
  } catch (error) {
    await db
      .update(agentUsage)
      .set({ status: "failed", reservedUsd: "0", completedAt: new Date() })
      .where(eq(agentUsage.id, reservationId));
    throw error;
  }

  let result: Awaited<ReturnType<typeof client.responses.create>>;
  try {
    result = await client.responses.create({
      model,
      instructions,
      input: prompt,
      max_output_tokens: maxOutputTokens,
    });
  } catch (error) {
    const status =
      typeof error === "object" && error !== null && "status" in error && typeof error.status === "number"
        ? error.status
        : null;
    if (status !== null && status >= 400 && status < 500) {
      await db
        .update(agentUsage)
        .set({ status: "failed", reservedUsd: "0", completedAt: new Date() })
        .where(eq(agentUsage.id, reservationId));
    }
    throw new Error(
      status !== null && status >= 400 && status < 500
        ? `${defaults.name} agent request was rejected (${status}).`
        : `${defaults.name} agent response was not received; its budget reservation remains held.`,
    );
  }

  const inputTokens = result.usage?.input_tokens;
  const outputTokens = result.usage?.output_tokens;
  if (
    typeof inputTokens !== "number" ||
    typeof outputTokens !== "number" ||
    !Number.isInteger(inputTokens) ||
    !Number.isInteger(outputTokens) ||
    !result.output_text
  ) {
    throw new Error(`${defaults.name} returned no verifiable output or token usage.`);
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

  return { output: result.output_text, inputTokens, outputTokens, costUsd: actualUsd };
}
