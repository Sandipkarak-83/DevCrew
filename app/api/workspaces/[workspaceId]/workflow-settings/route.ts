import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { db, workspaceWorkflowSettings, workspaces } from "@/db";
import { auth } from "@/lib/auth";

const defaultSettings = {
  todoMode: "manual",
  pullRequestMergeMode: "manual",
  analystMaxTurns: "2",
  developerMaxTurns: "4",
  reviewerMaxTurns: "3",
  testerMaxTurns: "2",
} as const;

async function getWorkspace(workspaceId: string, userId: string) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, userId)))
    .limit(1);
  return workspace;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to view workflow settings." }, { status: 401 });

  const { workspaceId } = await params;
  if (!(await getWorkspace(workspaceId, session.user.id))) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  await db
    .insert(workspaceWorkflowSettings)
    .values({ workspaceId })
    .onConflictDoNothing();
  const [settings] = await db
    .select()
    .from(workspaceWorkflowSettings)
    .where(eq(workspaceWorkflowSettings.workspaceId, workspaceId))
    .limit(1);
  if (!settings) {
    return NextResponse.json({ error: "Workflow settings could not be loaded." }, { status: 500 });
  }

  return NextResponse.json({
    todoMode: settings.todoMode,
    pullRequestMergeMode: settings.pullRequestMergeMode,
    maxTurns: {
      analyst: Number(settings.analystMaxTurns),
      developer: Number(settings.developerMaxTurns),
      reviewer: Number(settings.reviewerMaxTurns),
      tester: Number(settings.testerMaxTurns),
    },
  });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to update workflow settings." }, { status: 401 });

  const { workspaceId } = await params;
  if (!(await getWorkspace(workspaceId, session.user.id))) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Workflow settings must be valid JSON." }, { status: 400 });
  }
  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json({ error: "Workflow settings are required." }, { status: 400 });
  }
  const input = payload as Record<string, unknown>;
  const turns = input.maxTurns;
  if (
    (input.todoMode !== "manual" && input.todoMode !== "automatic") ||
    (input.pullRequestMergeMode !== "manual" && input.pullRequestMergeMode !== "automatic") ||
    typeof turns !== "object" ||
    turns === null ||
    !["analyst", "developer", "reviewer", "tester"].every(
      (key) => key in turns && Number.isInteger(turns[key as keyof typeof turns]) &&
        Number(turns[key as keyof typeof turns]) >= 1 && Number(turns[key as keyof typeof turns]) <= 8,
    )
  ) {
    return NextResponse.json({ error: "Choose valid workflow modes and max-turns limits from 1 to 8." }, { status: 400 });
  }

  const turnLimits = turns as Record<"analyst" | "developer" | "reviewer" | "tester", number>;
  const updatedAt = new Date();
  const [settings] = await db
    .insert(workspaceWorkflowSettings)
    .values({
      workspaceId,
      todoMode: input.todoMode,
      pullRequestMergeMode: input.pullRequestMergeMode,
      analystMaxTurns: String(turnLimits.analyst),
      developerMaxTurns: String(turnLimits.developer),
      reviewerMaxTurns: String(turnLimits.reviewer),
      testerMaxTurns: String(turnLimits.tester),
      updatedAt,
    })
    .onConflictDoUpdate({
      target: workspaceWorkflowSettings.workspaceId,
      set: {
        todoMode: input.todoMode,
        pullRequestMergeMode: input.pullRequestMergeMode,
        analystMaxTurns: String(turnLimits.analyst),
        developerMaxTurns: String(turnLimits.developer),
        reviewerMaxTurns: String(turnLimits.reviewer),
        testerMaxTurns: String(turnLimits.tester),
        updatedAt,
      },
    })
    .returning();

  if (!settings) {
    return NextResponse.json({ error: "Workflow settings could not be saved." }, { status: 500 });
  }

  return NextResponse.json({
    todoMode: settings.todoMode,
    pullRequestMergeMode: settings.pullRequestMergeMode,
    maxTurns: {
      analyst: Number(settings.analystMaxTurns),
      developer: Number(settings.developerMaxTurns),
      reviewer: Number(settings.reviewerMaxTurns),
      tester: Number(settings.testerMaxTurns),
    },
  });
}
