import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, hkdfSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, switchAgentScans, type SwitchAgentScan } from "@/db";
import { workspaceSwitchTrustConnections } from "@/db/schema";
import type { AgentKey } from "@/lib/ai-agent-defaults";

const switchTrustApiBaseUrl = "https://api.switchagents.ai/api/v1";

export type SwitchTrustAgentConfig = {
  agentId: string;
  evaluationId: string;
};

export type SwitchTrustIdentity = {
  tenantId: string;
  workspaceId: string;
};

export type SwitchTrustEvaluationRun = {
  id: string;
  status: string;
  progress?: number;
  summary?: unknown;
  error_message?: string | null;
};

function getEnvironmentSwitchTrustApiKey() {
  return process.env.SWITCH_AGENT_AI_API_KEY || process.env.SWITCH_TRUST_API_KEY || null;
}

function getEncryptionKey() {
  const secret = process.env.AUTH_SECRET_KEY ?? process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET_KEY must be set to encrypt Switch Trust credentials.");
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      secret,
      "devcrew-switch-trust",
      "workspace-api-key-v1",
      32,
    ),
  );
}

export function encryptSwitchTrustApiKey(apiKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

export function decryptSwitchTrustApiKey(encryptedApiKey: string) {
  const [version, encodedIv, encodedTag, encodedCiphertext] = encryptedApiKey.split(":");
  if (version !== "v1" || !encodedIv || !encodedTag || !encodedCiphertext) {
    throw new Error("The stored Switch Trust credential has an unsupported format.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(encodedIv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export async function getWorkspaceSwitchTrustApiKey(workspaceId: string) {
  const [connection] = await db
    .select({ encryptedApiKey: workspaceSwitchTrustConnections.encryptedApiKey })
    .from(workspaceSwitchTrustConnections)
    .where(eq(workspaceSwitchTrustConnections.workspaceId, workspaceId))
    .limit(1);
  if (connection) return decryptSwitchTrustApiKey(connection.encryptedApiKey);
  return getEnvironmentSwitchTrustApiKey();
}

export function getSwitchTrustApiKey(apiKey?: string | null) {
  const resolvedApiKey = apiKey?.trim() || getEnvironmentSwitchTrustApiKey();
  if (!resolvedApiKey) {
    throw new Error("Connect Switch Trust with an API key to run agent evaluations.");
  }
  return resolvedApiKey;
}

function getMappedId(variableName: string, agentKey: AgentKey) {
  const value = process.env[variableName];
  if (!value) {
    throw new Error(`Set ${variableName} on the server with a Switch Trust ID for ${agentKey}.`);
  }

  let mapping: unknown;
  try {
    mapping = JSON.parse(value);
  } catch {
    throw new Error(`${variableName} must contain a valid JSON object.`);
  }

  if (typeof mapping !== "object" || mapping === null || Array.isArray(mapping)) {
    throw new Error(`${variableName} must map ${agentKey} to its Switch Trust ID.`);
  }

  const mappedId = (mapping as Record<string, unknown>)[agentKey];
  if (typeof mappedId !== "string" || !mappedId.trim()) {
    throw new Error(`${variableName} must map ${agentKey} to its Switch Trust ID.`);
  }
  return mappedId.trim();
}

export function getSwitchTrustAgentConfig(agentKey: AgentKey): SwitchTrustAgentConfig {
  return {
    agentId: getMappedId("SWITCH_TRUST_AGENT_IDS_JSON", agentKey),
    evaluationId: getMappedId("SWITCH_TRUST_EVALUATION_IDS_JSON", agentKey),
  };
}

export async function switchTrustRequest<T>(
  path: string,
  init: RequestInit = {},
  apiKey?: string | null,
): Promise<T> {
  const response = await fetch(`${switchTrustApiBaseUrl}${path}`, {
    ...init,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(20_000),
    headers: {
      Authorization: `ApiKey ${getSwitchTrustApiKey(apiKey)}`,
      Accept: "application/json",
      ...init.headers,
    },
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Switch Trust returned an invalid response (${response.status}).`);
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : `Switch Trust request failed (${response.status}).`;
    throw new Error(message);
  }

  return payload as T;
}

export async function getSwitchTrustIdentity(apiKey?: string | null): Promise<SwitchTrustIdentity> {
  const identity = await switchTrustRequest<{
    tenant_id?: unknown;
    workspace_id?: unknown;
  }>("/auth/api-key/identity", {}, apiKey);

  if (
    typeof identity.tenant_id !== "string" ||
    !identity.tenant_id ||
    typeof identity.workspace_id !== "string" ||
    !identity.workspace_id
  ) {
    throw new Error(
      "The Switch Trust API key must be scoped to a workspace so its tenant and workspace can be resolved.",
    );
  }

  return {
    tenantId: identity.tenant_id,
    workspaceId: identity.workspace_id,
  };
}

export function switchTrustWorkspacePath(identity: SwitchTrustIdentity, resource: string) {
  return `${resource}/tenants/${encodeURIComponent(identity.tenantId)}/workspaces/${encodeURIComponent(identity.workspaceId)}`;
}

export function switchTrustAgentEvaluationsPath(
  identity: SwitchTrustIdentity,
  agentEvaluationId: string,
) {
  return `${switchTrustWorkspacePath(identity, "/eval/agent-evaluations")}/${encodeURIComponent(agentEvaluationId)}`;
}

export function switchTrustEvaluationRunPath(identity: SwitchTrustIdentity, runId: string) {
  return `${switchTrustWorkspacePath(identity, "/eval/evaluation-runs")}/${encodeURIComponent(runId)}`;
}

function isTerminalScanStatus(status: string) {
  return ["completed", "failed", "cancelled"].includes(status);
}

function getScoreFromSummary(summary: unknown): number | null {
  if (typeof summary !== "object" || summary === null) return null;
  for (const key of ["score", "health_score", "evaluation_score"]) {
    if (key in summary && typeof summary[key as keyof typeof summary] === "number") {
      const score = summary[key as keyof typeof summary] as number;
      if (Number.isFinite(score) && score >= 0 && score <= 100) {
        return score <= 1 ? score * 100 : score;
      }
    }
  }
  return null;
}

function getAverageScoreFromResults(results: unknown): number | null {
  if (typeof results !== "object" || results === null || !("items" in results) || !Array.isArray(results.items)) {
    return null;
  }
  const scores = results.items.flatMap((item) => {
    if (typeof item !== "object" || item === null || !("score" in item) || typeof item.score !== "number") {
      return [];
    }
    return Number.isFinite(item.score) && item.score >= 0 && item.score <= 100 ? [item.score] : [];
  });
  if (scores.length === 0) return null;
  const average = scores.reduce((total, score) => total + score, 0) / scores.length;
  return average <= 1 ? average * 100 : average;
}

export async function refreshSwitchAgentScan(scan: SwitchAgentScan, apiKey?: string | null) {
  if (!scan.evaluationRunId || isTerminalScanStatus(scan.status)) return scan;

  const identity = await getSwitchTrustIdentity(apiKey);
  const runPayload = await switchTrustRequest<unknown>(
    switchTrustEvaluationRunPath(identity, scan.evaluationRunId),
    {},
    apiKey,
  );
  if (
    typeof runPayload !== "object" ||
    runPayload === null ||
    !("status" in runPayload) ||
    typeof runPayload.status !== "string"
  ) {
    throw new Error("Switch Trust returned an invalid evaluation run.");
  }
  const run = runPayload as SwitchTrustEvaluationRun;
  const normalizedStatus = run.status.toLowerCase();
  if (["done", "completed", "succeeded"].includes(normalizedStatus)) {
    const [assignment, results] = await Promise.all([
      switchTrustRequest<{ latest_scored_run_summary?: unknown; latest_scored_run_id?: string }>(
        switchTrustAgentEvaluationsPath(identity, scan.agentEvaluationId),
        {},
        apiKey,
      ),
      switchTrustRequest<unknown>(
        `${switchTrustEvaluationRunPath(identity, scan.evaluationRunId)}/results`,
        {},
        apiKey,
      ),
    ]);
    const score =
      (assignment.latest_scored_run_id === scan.evaluationRunId
        ? getScoreFromSummary(assignment.latest_scored_run_summary)
        : null) ?? getAverageScoreFromResults(results);
    const [updated] = await db
      .update(switchAgentScans)
      .set({
        status: "completed",
        progress: "100",
        score: score === null ? null : score.toFixed(2),
        report: { run, results, evaluation: assignment },
        error: null,
        callbackTokenHash: null,
        updatedAt: new Date(),
        finishedAt: new Date(),
      })
      .where(eq(switchAgentScans.id, scan.id))
      .returning();
    return updated ?? scan;
  }

  if (["failed", "cancelled"].includes(normalizedStatus)) {
    const [updated] = await db
      .update(switchAgentScans)
      .set({
        status: "failed",
        error: run.error_message || `Switch Trust evaluation ${normalizedStatus}.`,
        callbackTokenHash: null,
        updatedAt: new Date(),
        finishedAt: new Date(),
      })
      .where(eq(switchAgentScans.id, scan.id))
      .returning();
    return updated ?? scan;
  }

  const progress =
    typeof run.progress === "number" && Number.isFinite(run.progress)
      ? String(Math.min(100, Math.max(0, run.progress)))
      : scan.progress;
  const [updated] = await db
    .update(switchAgentScans)
    .set({
      status: "running",
      progress,
      updatedAt: new Date(),
    })
    .where(eq(switchAgentScans.id, scan.id))
    .returning();
  return updated ?? scan;
}
