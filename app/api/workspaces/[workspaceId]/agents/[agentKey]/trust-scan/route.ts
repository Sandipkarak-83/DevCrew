import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { db, switchAgentScans, workspaces } from "@/db";
import { defaultAgentConfigurations, type AgentKey } from "@/lib/ai-agent-defaults";
import { auth } from "@/lib/auth";
import {
  getSwitchTrustAgentConfig,
  getSwitchTrustIdentity,
  getWorkspaceSwitchTrustApiKey,
  switchTrustRequest,
  switchTrustWorkspacePath,
} from "@/lib/switch-trust";

const agentKeys = new Set(defaultAgentConfigurations.map((agent) => agent.agentKey));

type SwitchTrustAssignment = {
  id?: unknown;
};

function getCallbackUrl() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) {
    throw new Error("Set NEXT_PUBLIC_APP_URL to a public HTTPS URL reachable by CloudHike.");
  }

  let url: URL;
  try {
    url = new URL(appUrl);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be a valid public HTTPS URL reachable by CloudHike.");
  }

  if (url.protocol !== "https:" || ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname)) {
    throw new Error("CloudHike requires NEXT_PUBLIC_APP_URL to be a public HTTPS URL, not localhost.");
  }

  return `${url.origin}/api/internal/switch-agent-scan`;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string; agentKey: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to scan an agent." }, { status: 401 });
  }

  const { workspaceId, agentKey: rawAgentKey } = await params;
  if (!agentKeys.has(rawAgentKey as AgentKey)) {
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

  const jobsUrl = process.env.JOBS_API_URL;
  const jobsApiKey = process.env.JOBS_API_KEY;
  if (!jobsUrl || !jobsApiKey) {
    return NextResponse.json(
      { error: "Set JOBS_API_URL and JOBS_API_KEY on the server to enable background scans." },
      { status: 503 },
    );
  }
  try {
    const jobsEndpoint = new URL(jobsUrl);
    if (jobsEndpoint.protocol !== "https:" || jobsEndpoint.hostname !== "cloudhike.dev") {
      return NextResponse.json({ error: "JOBS_API_URL must use the CloudHike Jobs Service." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ error: "JOBS_API_URL must be a valid CloudHike Jobs Service URL." }, { status: 503 });
  }

  let switchConfig: ReturnType<typeof getSwitchTrustAgentConfig>;
  let identity: Awaited<ReturnType<typeof getSwitchTrustIdentity>>;
  let switchTrustApiKey: string;
  try {
    const configuredApiKey = await getWorkspaceSwitchTrustApiKey(workspaceId);
    if (!configuredApiKey) {
      return NextResponse.json(
        { error: "Connect Switch Trust with an API key before scanning agents." },
        { status: 503 },
      );
    }
    switchTrustApiKey = configuredApiKey;
    switchConfig = getSwitchTrustAgentConfig(agentKey);
    identity = await getSwitchTrustIdentity(switchTrustApiKey);
    const assignments = await switchTrustRequest<{ items?: SwitchTrustAssignment[] }>(
      `${switchTrustWorkspacePath(identity, "/eval/agent-evaluations")}?agent_id=${encodeURIComponent(switchConfig.agentId)}&page_size=100`,
      {},
      switchTrustApiKey,
    );
    if (!Array.isArray(assignments.items) || !assignments.items.some((item) => item.id === switchConfig.evaluationId)) {
      return NextResponse.json(
        { error: `The configured Switch Trust evaluation is not assigned to ${agentKey}.` },
        { status: 409 },
      );
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust configuration could not be loaded." },
      { status: 503 },
    );
  }

  const activeScan = await db
    .select({ id: switchAgentScans.id })
    .from(switchAgentScans)
    .where(
      and(
        eq(switchAgentScans.workspaceId, workspaceId),
        eq(switchAgentScans.agentKey, agentKey),
        inArray(switchAgentScans.status, ["queued", "running"]),
      ),
    )
    .orderBy(desc(switchAgentScans.createdAt))
    .limit(1);
  if (activeScan.length > 0) {
    return NextResponse.json(
      { error: "A SwitchAgent scan is already running for this agent.", scanId: activeScan[0].id },
      { status: 409 },
    );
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

  const scanId = randomUUID();
  const callbackToken = randomBytes(32).toString("hex");
  await db.insert(switchAgentScans).values({
    id: scanId,
    workspaceId,
    userId: session.user.id,
    agentKey,
    switchAgentId: switchConfig.agentId,
    agentEvaluationId: switchConfig.evaluationId,
    callbackTokenHash: hashToken(callbackToken),
    status: "queued",
  });

  let jobResponse: Response;
  try {
    jobResponse = await fetch(jobsUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": jobsApiKey,
      },
      body: JSON.stringify({
        url: callbackUrl,
        method: "POST",
        headers: { authorization: `Bearer ${callbackToken}` },
        body: { scanId },
        timeoutSeconds: 300,
        retries: 3,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    await db
      .update(switchAgentScans)
      .set({
        status: "failed",
        error: error instanceof Error ? error.message : "CloudHike could not start the background scan.",
        callbackTokenHash: null,
        updatedAt: new Date(),
        finishedAt: new Date(),
      })
      .where(eq(switchAgentScans.id, scanId));
    return NextResponse.json({ error: "CloudHike could not start the background scan." }, { status: 502 });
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
    const errorMessage =
      typeof jobPayload === "object" &&
      jobPayload !== null &&
      "error" in jobPayload &&
      typeof jobPayload.error === "string"
        ? jobPayload.error
        : "CloudHike returned an invalid background job response.";
    await db
      .update(switchAgentScans)
      .set({
        status: "failed",
        error: errorMessage,
        callbackTokenHash: null,
        updatedAt: new Date(),
        finishedAt: new Date(),
      })
      .where(eq(switchAgentScans.id, scanId));
    return NextResponse.json({ error: errorMessage }, { status: 502 });
  }

  await db
    .update(switchAgentScans)
    .set({ cloudHikeJobId: jobPayload.id, updatedAt: new Date() })
    .where(eq(switchAgentScans.id, scanId));

  return NextResponse.json({ scanId, status: "queued" }, { status: 202 });
}
