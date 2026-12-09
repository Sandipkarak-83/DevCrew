import { createHash, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, switchAgentScans, type SwitchAgentScan } from "@/db";
import {
  getSwitchTrustIdentity,
  getWorkspaceSwitchTrustApiKey,
  refreshSwitchAgentScan,
  switchTrustAgentEvaluationsPath,
  switchTrustRequest,
} from "@/lib/switch-trust";

export const runtime = "nodejs";
export const maxDuration = 300;

function isAuthorized(token: string, tokenHash: string | null) {
  if (!tokenHash) return false;
  const suppliedHash = createHash("sha256").update(token).digest();
  const expectedHash = Buffer.from(tokenHash, "hex");
  return suppliedHash.length === expectedHash.length && timingSafeEqual(suppliedHash, expectedHash);
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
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
    !("scanId" in payload) ||
    typeof payload.scanId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(payload.scanId)
  ) {
    return NextResponse.json({ error: "A valid scan ID is required." }, { status: 400 });
  }

  const [scan] = await db
    .select()
    .from(switchAgentScans)
    .where(eq(switchAgentScans.id, payload.scanId))
    .limit(1);
  if (!scan || !isAuthorized(token, scan.callbackTokenHash)) {
    return NextResponse.json({ error: "Background scan authorization failed." }, { status: 401 });
  }

  if (["completed", "failed"].includes(scan.status)) {
    return NextResponse.json({ scanId: scan.id, status: scan.status });
  }

  try {
    const switchTrustApiKey = await getWorkspaceSwitchTrustApiKey(scan.workspaceId);
    if (!switchTrustApiKey) {
      throw new Error("Connect Switch Trust with an API key before scanning agents.");
    }
    let evaluationRunId = scan.evaluationRunId;
    if (!evaluationRunId) {
      const identity = await getSwitchTrustIdentity(switchTrustApiKey);
      const triggered = await switchTrustRequest<unknown>(
        `${switchTrustAgentEvaluationsPath(identity, scan.agentEvaluationId)}/trigger`,
        { method: "POST" },
        switchTrustApiKey,
      );
      if (typeof triggered !== "object" || triggered === null) {
        throw new Error("Switch Trust returned an invalid evaluation trigger response.");
      }
      const runId =
        "run_id" in triggered && typeof triggered.run_id === "string"
          ? triggered.run_id
          : "id" in triggered && typeof triggered.id === "string"
            ? triggered.id
            : null;
      if (!runId) {
        throw new Error("Switch Trust accepted the evaluation but returned no run ID.");
      }

      evaluationRunId = runId;
      await db
        .update(switchAgentScans)
        .set({
          evaluationRunId,
          status: "running",
          updatedAt: new Date(),
        })
        .where(eq(switchAgentScans.id, scan.id));
    }

    const deadline = Date.now() + 240_000;
    let currentScan: SwitchAgentScan = { ...scan, evaluationRunId, status: "running" };
    while (Date.now() < deadline) {
      const refreshed = await refreshSwitchAgentScan(currentScan, switchTrustApiKey);
      if (["completed", "failed"].includes(refreshed.status)) {
        return NextResponse.json({ scanId: scan.id, status: refreshed.status });
      }
      currentScan = refreshed;
      await wait(5_000);
    }

    return NextResponse.json({ scanId: scan.id, status: currentScan.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The Switch Trust evaluation failed.";
    await db
      .update(switchAgentScans)
      .set({
        status: "failed",
        error: message,
        callbackTokenHash: null,
        updatedAt: new Date(),
        finishedAt: new Date(),
      })
      .where(eq(switchAgentScans.id, scan.id));
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
