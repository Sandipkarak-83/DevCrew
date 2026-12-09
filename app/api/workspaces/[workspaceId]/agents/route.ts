import { randomUUID } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { agentUsage, db, workspaces, workspaceAgentConfigs } from "@/db";
import { defaultAgentConfigurations, type AgentKey } from "@/lib/ai-agent-defaults";
import { auth } from "@/lib/auth";

const agentKeys = new Set(defaultAgentConfigurations.map((agent) => agent.agentKey));
const maxDescriptionLength = 1000;
const maxInstructionsLength = 16_000;
const maxSkills = 20;

async function getAuthorizedWorkspace(workspaceId: string, userId: string) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, userId)))
    .limit(1);

  return workspace;
}

async function ensureDefaultConfigs(workspaceId: string, agentKey?: AgentKey) {
  const agents = agentKey
    ? defaultAgentConfigurations.filter((agent) => agent.agentKey === agentKey)
    : defaultAgentConfigurations;

  await db
    .insert(workspaceAgentConfigs)
    .values(
      agents.map((agent) => ({
        id: randomUUID(),
        workspaceId,
        agentKey: agent.agentKey,
        description: agent.description,
        instructions: agent.instructions,
        skills: agent.skills,
        monthlyBudgetUsd: agent.monthlyBudgetUsd.toFixed(4),
      })),
    )
    .onConflictDoNothing();
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to view agent budgets." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const workspace = await getAuthorizedWorkspace(workspaceId, session.user.id);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  await ensureDefaultConfigs(workspaceId);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [configs, usages] = await Promise.all([
    db
      .select()
      .from(workspaceAgentConfigs)
      .where(eq(workspaceAgentConfigs.workspaceId, workspaceId)),
    db
      .select({
        id: agentUsage.id,
        agentKey: agentUsage.agentKey,
        status: agentUsage.status,
        reservedUsd: agentUsage.reservedUsd,
        actualUsd: agentUsage.actualUsd,
        inputTokens: agentUsage.inputTokens,
        outputTokens: agentUsage.outputTokens,
        createdAt: agentUsage.createdAt,
      })
      .from(agentUsage)
      .where(and(eq(agentUsage.workspaceId, workspaceId), gte(agentUsage.createdAt, monthStart))),
  ]);

  return NextResponse.json({
    periodStart: monthStart.toISOString(),
    agents: defaultAgentConfigurations.map((defaults) => {
      const config = configs.find((item) => item.agentKey === defaults.agentKey);
      const agentUsages = usages.filter((usage) => usage.agentKey === defaults.agentKey);
      const spent = agentUsages.reduce((total, usage) => total + Number(usage.actualUsd), 0);
      const reserved = agentUsages.reduce(
        (total, usage) =>
          total +
          (usage.status === "reserved" ? Number(usage.reservedUsd) : 0),
        0,
      );
      const completedRuns = agentUsages.filter((usage) => usage.status === "completed").length;

      return {
        agentKey: defaults.agentKey,
        name: defaults.name,
        title: defaults.title,
        description: config?.description ?? defaults.description,
        instructions: config?.instructions ?? defaults.instructions,
        skills: config?.skills ?? defaults.skills,
        monthlyBudgetUsd: Number(config?.monthlyBudgetUsd ?? defaults.monthlyBudgetUsd),
        spentUsd: Number(spent.toFixed(6)),
        reservedUsd: Number(reserved.toFixed(6)),
        completedRuns,
        createdAt: config?.createdAt.toISOString() ?? now.toISOString(),
        updatedAt: config?.updatedAt.toISOString() ?? now.toISOString(),
        activity: agentUsages
          .filter((usage) => usage.status === "completed" || usage.status === "reserved")
          .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
          .slice(0, 20)
          .map((usage) => {
            const isPending = usage.status === "reserved";
            return {
              id: usage.id,
              title: isPending ? "Run usage needs confirmation" : "Agent run completed",
              detail: isPending
                ? `$${Number(usage.reservedUsd).toFixed(6)} is held against this agent's budget.`
                : `${Number(usage.inputTokens)} input · ${Number(usage.outputTokens)} output tokens · $${Number(usage.actualUsd).toFixed(6)}`,
              occurredAt: usage.createdAt.toISOString(),
              time: new Intl.DateTimeFormat("en", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "UTC",
              }).format(usage.createdAt),
              tone: isPending
                ? "coral"
                : defaults.agentKey === "reviewer"
                  ? "sunshine"
                  : defaults.agentKey === "tester"
                    ? "success"
                    : defaults.agentKey === "developer"
                      ? "rose"
                      : "indigo",
            };
          }),
      };
    }),
  });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to update agent budgets." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const workspace = await getAuthorizedWorkspace(workspaceId, session.user.id);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json({ error: "Agent configuration is required." }, { status: 400 });
  }

  const input = payload as Record<string, unknown>;
  if (
    typeof input.agentKey !== "string" ||
    typeof input.description !== "string" ||
    typeof input.instructions !== "string" ||
    !Array.isArray(input.skills) ||
    typeof input.monthlyBudgetUsd !== "number"
  ) {
    return NextResponse.json({ error: "Agent configuration contains invalid values." }, { status: 400 });
  }

  const agentKey = input.agentKey;
  const description = input.description;
  const instructions = input.instructions;
  const skills = input.skills.filter((skill): skill is string => typeof skill === "string");
  const monthlyBudgetUsd = input.monthlyBudgetUsd;
  if (
    !agentKeys.has(agentKey as AgentKey) ||
    description.trim().length === 0 ||
    description.length > maxDescriptionLength ||
    instructions.trim().length === 0 ||
    instructions.length > maxInstructionsLength ||
    skills.length !== input.skills.length ||
    skills.length > maxSkills ||
    skills.some((skill) => skill.length > 80) ||
    !Number.isFinite(monthlyBudgetUsd) ||
    monthlyBudgetUsd < 0 ||
    monthlyBudgetUsd > 1_000_000
  ) {
    return NextResponse.json({ error: "Agent configuration contains invalid values." }, { status: 400 });
  }

  await ensureDefaultConfigs(workspaceId, agentKey as AgentKey);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const saveResult = await db.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext(${agentKey}))`,
    );
    const usages = await transaction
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
          eq(agentUsage.agentKey, agentKey),
          gte(agentUsage.createdAt, monthStart),
        ),
      );
    const currentCommittedUsd = usages.reduce(
      (total, usage) =>
        total +
        Number(usage.actualUsd) +
        (usage.status === "reserved" ? Number(usage.reservedUsd) : 0),
      0,
    );
    if (monthlyBudgetUsd < currentCommittedUsd) {
      return {
        blocked: true as const,
        committedUsd: Number(currentCommittedUsd.toFixed(6)),
      };
    }

    const [updated] = await transaction
      .update(workspaceAgentConfigs)
      .set({
        description: description.trim(),
        instructions: instructions.trim(),
        skills: [...new Set(skills)],
        monthlyBudgetUsd: monthlyBudgetUsd.toFixed(4),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workspaceAgentConfigs.workspaceId, workspaceId),
          eq(workspaceAgentConfigs.agentKey, agentKey),
        ),
      )
      .returning();

    return { blocked: false as const, updated };
  });

  if (saveResult.blocked) {
    return NextResponse.json(
      {
        error: "The monthly budget cannot be set below spending or an active run reservation.",
        committedUsd: saveResult.committedUsd,
      },
      { status: 409 },
    );
  }
  const updated = saveResult.updated;

  if (!updated) {
    console.error("Could not save an agent configuration after ensuring its default row.");
    return NextResponse.json({ error: "Agent configuration could not be saved." }, { status: 500 });
  }

  return NextResponse.json({
    agentKey: updated.agentKey,
    description: updated.description,
    instructions: updated.instructions,
    skills: updated.skills,
    monthlyBudgetUsd: Number(updated.monthlyBudgetUsd),
  });
}
