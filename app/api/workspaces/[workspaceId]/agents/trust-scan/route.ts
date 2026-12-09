import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { db, switchAgentScans, workspaces } from "@/db";
import { auth } from "@/lib/auth";
import {
  getWorkspaceSwitchTrustApiKey,
  refreshSwitchAgentScan,
} from "@/lib/switch-trust";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to view Switch Trust scans." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const scans = await db
    .select()
    .from(switchAgentScans)
    .where(eq(switchAgentScans.workspaceId, workspaceId))
    .orderBy(desc(switchAgentScans.createdAt))
    .limit(100);

  let switchTrustApiKey: string | null;
  try {
    switchTrustApiKey = await getWorkspaceSwitchTrustApiKey(workspaceId);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust credentials could not be loaded." },
      { status: 503 },
    );
  }

  const latestScans = new Map<string, (typeof scans)[number]>();
  const refreshErrors: string[] = [];
  for (const scan of scans) {
    if (latestScans.has(scan.agentKey)) continue;
    let refreshed = scan;
    if (scan.evaluationRunId && ["queued", "running"].includes(scan.status)) {
      try {
        refreshed = await refreshSwitchAgentScan(scan, switchTrustApiKey);
      } catch (error) {
        refreshErrors.push(
          error instanceof Error ? error.message : `Could not refresh the ${scan.agentKey} scan.`,
        );
      }
    }
    latestScans.set(scan.agentKey, refreshed);
  }

  return NextResponse.json({
    refreshError: refreshErrors.length > 0 ? refreshErrors.join(" ") : null,
    scans: [...latestScans.values()].map((scan) => ({
      id: scan.id,
      agentKey: scan.agentKey,
      status: scan.status,
      progress: scan.progress === null ? null : Number(scan.progress),
      score: scan.score === null ? null : Number(scan.score),
      createdAt: scan.createdAt.toISOString(),
      finishedAt: scan.finishedAt?.toISOString() ?? null,
      report: scan.report,
      error: scan.error,
      evaluationRunId: scan.evaluationRunId,
    })),
  });
}
