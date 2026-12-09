import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import {
  accounts,
  db,
  workspaceAgentWorkflows,
  workspaceIssueDetails,
  workspaceWorkflowSettings,
  workspaces,
} from "@/db";
import { auth } from "@/lib/auth";
import { githubRequest } from "@/lib/github-workflow";

type GitHubIssue = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  html_url: string;
  pull_request?: unknown;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function getCallbackUrl() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) throw new Error("Set NEXT_PUBLIC_APP_URL to a public HTTPS URL reachable by CloudHike.");
  let url: URL;
  try {
    url = new URL(appUrl);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be a valid public HTTPS URL.");
  }
  if (url.protocol !== "https:" || ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname)) {
    throw new Error("CloudHike requires NEXT_PUBLIC_APP_URL to be a public HTTPS URL, not localhost.");
  }
  return `${url.origin}/api/internal/agent-workflow`;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to view agent workflows." }, { status: 401 });
  const { workspaceId } = await params;
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

  const workflows = await db
    .select()
    .from(workspaceAgentWorkflows)
    .where(eq(workspaceAgentWorkflows.workspaceId, workspaceId))
    .orderBy(desc(workspaceAgentWorkflows.createdAt))
    .limit(100);
  const latestByIssue = new Map<string, (typeof workflows)[number]>();
  for (const workflow of workflows) {
    if (!latestByIssue.has(workflow.issueNumber)) latestByIssue.set(workflow.issueNumber, workflow);
  }
  return NextResponse.json({
    workflows: [...latestByIssue.values()].map((workflow) => ({
      id: workflow.id,
      issueNumber: Number(workflow.issueNumber),
      status: workflow.status,
      stage: workflow.stage,
      assignedAgent: workflow.assignedAgent,
      branchName: workflow.branchName,
      pullRequestNumber: workflow.pullRequestNumber === null ? null : Number(workflow.pullRequestNumber),
      pullRequestUrl: workflow.pullRequestUrl,
      error: workflow.error,
    })),
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to start an agent workflow." }, { status: 401 });
  const { workspaceId } = await params;
  const [workspace] = await db
    .select({ id: workspaces.id, repository: workspaces.githubRepository })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("issueNumber" in payload) ||
    !Number.isSafeInteger(payload.issueNumber) ||
    Number(payload.issueNumber) < 1 ||
    (("additionalInstructions" in payload) &&
      (typeof payload.additionalInstructions !== "string" || payload.additionalInstructions.length > 4_000)) ||
    (("source" in payload) && payload.source !== "manual" && payload.source !== "automatic")
  ) {
    return NextResponse.json({ error: "Provide a valid GitHub issue number and optional task instructions." }, { status: 400 });
  }
  const issueNumber = Number(payload.issueNumber);
  const additionalInstructions =
    "additionalInstructions" in payload && typeof payload.additionalInstructions === "string"
      ? payload.additionalInstructions.trim()
      : "";
  const source = "source" in payload && payload.source === "automatic" ? "automatic" : "manual";

  if (source === "automatic") {
    const [settings] = await db
      .select({ todoMode: workspaceWorkflowSettings.todoMode })
      .from(workspaceWorkflowSettings)
      .where(eq(workspaceWorkflowSettings.workspaceId, workspaceId))
      .limit(1);
    if (settings?.todoMode !== "automatic") {
      return NextResponse.json({ error: "Automatic Todo handling is not enabled for this workspace." }, { status: 409 });
    }
  }

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);
  if (!githubAccount?.accessToken) {
    return NextResponse.json({ error: "Reconnect GitHub before starting an agent workflow.", reconnect: true }, { status: 409 });
  }

  let issue: GitHubIssue;
  try {
    const [owner, repository] = workspace.repository.split("/");
    if (!owner || !repository) throw new Error("The GitHub repository identifier is invalid.");
    issue = await githubRequest<GitHubIssue>(
      githubAccount.accessToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/issues/${issueNumber}`,
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The GitHub issue could not be loaded." },
      { status: 502 },
    );
  }
  if (issue.state !== "open" || issue.pull_request) {
    return NextResponse.json({ error: "Only open GitHub issues in the Todo column can be started." }, { status: 409 });
  }
  const [issueDetails] = await db
    .select({ status: workspaceIssueDetails.status })
    .from(workspaceIssueDetails)
    .where(
      and(
        eq(workspaceIssueDetails.workspaceId, workspaceId),
        eq(workspaceIssueDetails.issueNumber, String(issueNumber)),
      ),
    )
    .limit(1);
  if (issueDetails?.status && issueDetails.status !== "todo") {
    return NextResponse.json({ error: "Only issues in the Todo column can be started." }, { status: 409 });
  }

  const jobsUrl = process.env.JOBS_API_URL;
  const jobsApiKey = process.env.JOBS_API_KEY;
  if (!jobsUrl || !jobsApiKey) {
    return NextResponse.json({ error: "Set JOBS_API_URL and JOBS_API_KEY to enable background agent workflows." }, { status: 503 });
  }
  try {
    const jobsEndpoint = new URL(jobsUrl);
    if (jobsEndpoint.protocol !== "https:" || jobsEndpoint.hostname !== "cloudhike.dev") {
      return NextResponse.json({ error: "JOBS_API_URL must use the CloudHike Jobs Service." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ error: "JOBS_API_URL must be a valid CloudHike Jobs Service URL." }, { status: 503 });
  }

  let callbackUrl: string;
  try {
    callbackUrl = getCallbackUrl();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The background worker URL is invalid." },
      { status: 503 },
    );
  }
  const workflowId = randomUUID();
  const callbackToken = randomBytes(32).toString("hex");
  const workflow = await db.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext('agent-workflows'))`,
    );
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext(${String(issueNumber)}))`,
    );
    if (source === "automatic") {
      const activeWorkspaceWorkflow = await transaction
        .select({ id: workspaceAgentWorkflows.id })
        .from(workspaceAgentWorkflows)
        .where(
          and(
            eq(workspaceAgentWorkflows.workspaceId, workspaceId),
            inArray(workspaceAgentWorkflows.status, ["queued", "running"]),
          ),
        )
        .orderBy(desc(workspaceAgentWorkflows.createdAt))
        .limit(1);
      if (activeWorkspaceWorkflow[0]) {
        return { id: "", alreadyActive: true, busy: true };
      }
    }
    const active = await transaction
      .select({ id: workspaceAgentWorkflows.id })
      .from(workspaceAgentWorkflows)
      .where(
        and(
          eq(workspaceAgentWorkflows.workspaceId, workspaceId),
          eq(workspaceAgentWorkflows.issueNumber, String(issueNumber)),
          inArray(workspaceAgentWorkflows.status, ["queued", "running"]),
        ),
      )
      .orderBy(desc(workspaceAgentWorkflows.createdAt))
      .limit(1);
    if (active[0]) return { id: active[0].id, alreadyActive: true, busy: false };
    await transaction.insert(workspaceAgentWorkflows).values({
      id: workflowId,
      workspaceId,
      userId: session.user.id,
      issueNumber: String(issueNumber),
      issueTitle: issue.title,
      issueUrl: issue.html_url,
      additionalInstructions: additionalInstructions || null,
      callbackTokenHash: hashToken(callbackToken),
      status: "queued",
      stage: "analyst",
    });
    return { id: workflowId, alreadyActive: false, busy: false };
  });
  if (workflow.busy) {
    return NextResponse.json({ workflowId: "", status: "running", busy: true }, { status: 202 });
  }
  if (workflow.alreadyActive) {
    return NextResponse.json({ workflowId: workflow.id, status: "running" }, { status: 202 });
  }

  let jobResponse: Response;
  try {
    jobResponse = await fetch(jobsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": jobsApiKey },
      body: JSON.stringify({
        url: callbackUrl,
        method: "POST",
        headers: { authorization: `Bearer ${callbackToken}` },
        body: { workflowId },
        timeoutSeconds: 300,
        retries: 0,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    await db
      .update(workspaceAgentWorkflows)
      .set({ status: "failed", error: "CloudHike could not start the background agent workflow.", callbackTokenHash: null, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(workspaceAgentWorkflows.id, workflowId));
    return NextResponse.json({ error: "CloudHike could not start the background agent workflow." }, { status: 502 });
  }

  let jobPayload: unknown;
  try {
    jobPayload = await jobResponse.json();
  } catch {
    jobPayload = null;
  }
  if (
    !jobResponse.ok ||
    typeof jobPayload !== "object" ||
    jobPayload === null ||
    !("id" in jobPayload) ||
    typeof jobPayload.id !== "string"
  ) {
    const message =
      typeof jobPayload === "object" && jobPayload !== null && "error" in jobPayload && typeof jobPayload.error === "string"
        ? jobPayload.error
        : "CloudHike returned an invalid background job response.";
    await db
      .update(workspaceAgentWorkflows)
      .set({ status: "failed", error: message, callbackTokenHash: null, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(workspaceAgentWorkflows.id, workflowId));
    return NextResponse.json({ error: message }, { status: 502 });
  }
  await db
    .update(workspaceAgentWorkflows)
    .set({ cloudHikeJobId: jobPayload.id, updatedAt: new Date() })
    .where(eq(workspaceAgentWorkflows.id, workflowId));

  return NextResponse.json({ workflowId, status: "queued" }, { status: 202 });
}
