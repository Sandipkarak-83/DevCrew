import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, workspaceAgentWorkflows } from "@/db";
import { runAgentWorkflow } from "@/lib/run-agent-workflow";

export const runtime = "nodejs";
export const maxDuration = 300;

function isAuthorized(token: string, tokenHash: string | null) {
  if (!tokenHash) return false;
  const supplied = createHash("sha256").update(token).digest();
  const expected = Buffer.from(tokenHash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("workflowId" in payload) ||
    typeof payload.workflowId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(payload.workflowId)
  ) {
    return NextResponse.json({ error: "A valid workflow ID is required." }, { status: 400 });
  }

  const [workflow] = await db
    .select()
    .from(workspaceAgentWorkflows)
    .where(eq(workspaceAgentWorkflows.id, payload.workflowId))
    .limit(1);
  if (!workflow || !isAuthorized(token, workflow.callbackTokenHash)) {
    return NextResponse.json({ error: "Background workflow authorization failed." }, { status: 401 });
  }
  if (workflow.status !== "queued") {
    return NextResponse.json({ workflowId: workflow.id, status: workflow.status });
  }

  const [claimed] = await db
    .update(workspaceAgentWorkflows)
    .set({ status: "running", startedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(workspaceAgentWorkflows.id, workflow.id),
        eq(workspaceAgentWorkflows.status, "queued"),
      ),
    )
    .returning({ id: workspaceAgentWorkflows.id });
  if (!claimed) {
    return NextResponse.json({ workflowId: workflow.id, status: "running" });
  }

  try {
    await runAgentWorkflow(workflow.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The agent workflow failed.";
    await db
      .update(workspaceAgentWorkflows)
      .set({
        status: "failed",
        error: message,
        callbackTokenHash: null,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(workspaceAgentWorkflows.id, workflow.id));
    console.error("Background agent workflow failed.", { workflowId: workflow.id, error });
  }

  const [finished] = await db
    .select({ status: workspaceAgentWorkflows.status })
    .from(workspaceAgentWorkflows)
    .where(eq(workspaceAgentWorkflows.id, workflow.id))
    .limit(1);
  if (finished && finished.status !== "running" && finished.status !== "queued") {
    await db
      .update(workspaceAgentWorkflows)
      .set({ callbackTokenHash: null, updatedAt: new Date() })
      .where(eq(workspaceAgentWorkflows.id, workflow.id));
  }
  return NextResponse.json({ workflowId: workflow.id, status: finished?.status ?? "failed" });
}
