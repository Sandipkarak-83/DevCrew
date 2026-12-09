"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, GitPullRequest, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";

type PullRequest = {
  id: string;
  number: number;
  title: string;
  url: string;
  branchName: string;
  state: string;
  mergeMode: string;
  mergeFailureIssueNumber: number | null;
  createdAt: string;
};

type PullRequestResponse = { pullRequests: PullRequest[]; syncError?: string | null };

function isPullRequestResponse(value: unknown): value is PullRequestResponse {
  if (typeof value !== "object" || value === null || !("pullRequests" in value) || !Array.isArray(value.pullRequests)) {
    return false;
  }
  return value.pullRequests.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item && typeof item.id === "string" &&
      "number" in item && typeof item.number === "number" &&
      "title" in item && typeof item.title === "string" &&
      "url" in item && typeof item.url === "string" &&
      "branchName" in item && typeof item.branchName === "string" &&
      "state" in item && typeof item.state === "string" &&
      "mergeMode" in item && typeof item.mergeMode === "string" &&
      "mergeFailureIssueNumber" in item &&
      (typeof item.mergeFailureIssueNumber === "number" || item.mergeFailureIssueNumber === null) &&
      "createdAt" in item && typeof item.createdAt === "string",
  );
}

export function PullRequests({
  workspaceId,
  workspaceName,
  repository,
}: {
  workspaceId: string;
  workspaceName: string;
  repository: string;
}) {
  const [pullRequests, setPullRequests] = useState<PullRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [merging, setMerging] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");

  const loadPullRequests = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setIsLoading(true);
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/pull-requests`, {
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (!response.ok || !isPullRequestResponse(payload)) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Pull requests could not be loaded.",
        );
      }
      setPullRequests(payload.pullRequests);
      setSyncError(payload.syncError ?? "");
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Pull requests could not be loaded.");
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void loadPullRequests();
  }, [loadPullRequests]);

  useEffect(() => {
    if (!pullRequests.some((pullRequest) => pullRequest.state === "open" && pullRequest.mergeMode === "automatic")) return;
    const intervalId = window.setInterval(() => void loadPullRequests(true), 30_000);
    return () => window.clearInterval(intervalId);
  }, [loadPullRequests, pullRequests]);

  async function mergePullRequest(pullRequest: PullRequest) {
    setMerging(pullRequest.number);
    setError("");
    try {
      const response = await fetch(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/pull-requests/${pullRequest.number}/merge`,
        { method: "POST" },
      );
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Pull request could not be merged.";
        const issueNumber =
          typeof payload === "object" && payload !== null && "issueNumber" in payload && typeof payload.issueNumber === "number"
            ? payload.issueNumber
            : null;
        throw new Error(issueNumber === null ? message : `${message} Follow-up issue #${issueNumber} is in Todo.`);
      }
      await loadPullRequests(true);
    } catch (mergeError) {
      setError(mergeError instanceof Error ? mergeError.message : "Pull request could not be merged.");
    } finally {
      setMerging(null);
    }
  }

  return (
    <section className="pull-requests-page" aria-label={`${workspaceName} pull requests`}>
      <div className="dashboard-page-heading pull-requests-heading">
        <div>
          <span className="workspace-kicker">{workspaceName.toUpperCase()} · GITHUB</span>
          <h1>Pull Requests</h1>
          <p>Review agent-created changes for <a href={`https://github.com/${repository}`} rel="noreferrer" target="_blank">{repository}<ExternalLink size={12} /></a>.</p>
        </div>
        <button disabled={isLoading || refreshing} onClick={() => void loadPullRequests(true)} type="button">
          {refreshing ? <LoaderCircle className="kanban-spin" size={15} /> : <RefreshCw size={15} />}
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && <p className="workspace-settings-error" role="alert">{error}</p>}
      {syncError && <p className="pull-requests-sync-error" role="status">{syncError}</p>}
      {isLoading ? (
        <div className="pull-requests-empty"><LoaderCircle className="kanban-spin" size={18} /> Loading pull requests…</div>
      ) : pullRequests.length === 0 ? (
        <div className="pull-requests-empty">
          <GitPullRequest size={22} />
          <strong>No agent pull requests yet</strong>
          <span>Run a Todo task with Analyst to create a branch, review the changes, and open a PR.</span>
        </div>
      ) : (
        <div className="pull-requests-list">
          {pullRequests.map((pullRequest) => (
            <article className="pull-request-card" key={pullRequest.id}>
              <span className={`pull-request-state is-${pullRequest.state}`}>
                <GitPullRequest size={15} /> {pullRequest.state}
              </span>
              <div className="pull-request-main">
                <h2><a href={pullRequest.url} rel="noreferrer" target="_blank">#{pullRequest.number} {pullRequest.title}<ExternalLink size={13} /></a></h2>
                <p>Branch <code>{pullRequest.branchName}</code> · {pullRequest.mergeMode === "automatic" ? "GitHub auto merge" : "Manual merge"}</p>
                {pullRequest.mergeFailureIssueNumber !== null && (
                  <p className="pull-request-failure">Tester created follow-up Todo issue #{pullRequest.mergeFailureIssueNumber}.</p>
                )}
              </div>
              <div className="pull-request-actions">
                <span><ShieldCheck size={13} /> {pullRequest.mergeMode === "automatic" ? "Protected auto merge" : "Review before merge"}</span>
                {pullRequest.mergeMode === "manual" && pullRequest.state === "open" && (
                  <button disabled={merging === pullRequest.number} onClick={() => void mergePullRequest(pullRequest)} type="button">
                    {merging === pullRequest.number ? <LoaderCircle className="kanban-spin" size={14} /> : <GitPullRequest size={14} />}
                    {merging === pullRequest.number ? "Merging…" : "Merge PR"}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
