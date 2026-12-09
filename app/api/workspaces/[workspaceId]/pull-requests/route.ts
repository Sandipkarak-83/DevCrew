import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { accounts, db, workspacePullRequests, workspaces } from "@/db";
import { auth } from "@/lib/auth";
import { githubRequest } from "@/lib/github-workflow";
import { reportPullRequestMergeFailure } from "@/lib/report-pr-merge-failure";

type GitHubPullRequest = {
  state: "open" | "closed";
  merged: boolean;
  mergeable_state?: string;
  head: { sha: string };
};

type GitHubCheckRuns = {
  check_runs: { name: string; status: string; conclusion: string | null }[];
};

type GitHubCommitStatus = {
  state: string;
  statuses: { context: string; state: string; description?: string | null }[];
};

const failedConclusions = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "action_required",
  "stale",
  "startup_failure",
]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to view pull requests." }, { status: 401 });
  const { workspaceId } = await params;
  const [workspace] = await db
    .select({ id: workspaces.id, repository: workspaces.githubRepository })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);
  const records = await db
    .select()
    .from(workspacePullRequests)
    .where(eq(workspacePullRequests.workspaceId, workspaceId))
    .orderBy(desc(workspacePullRequests.createdAt))
    .limit(100);

  let syncError: string | null = null;
  if (githubAccount?.accessToken) {
    const [owner, repository] = workspace.repository.split("/");
    if (!owner || !repository) {
      return NextResponse.json({ error: "The workspace repository identifier is invalid." }, { status: 500 });
    }
    for (const record of records) {
      try {
        const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
        const remote = await githubRequest<GitHubPullRequest>(
          githubAccount.accessToken,
          `${path}/pulls/${Number(record.number)}`,
        );
        const state = remote.merged ? "merged" : remote.state;
        if (state !== record.state) {
          await db
            .update(workspacePullRequests)
            .set({ state, updatedAt: new Date() })
            .where(eq(workspacePullRequests.id, record.id));
          record.state = state;
        }

        if (record.mergeMode !== "automatic" || record.state !== "open" || record.mergeFailureReported) continue;
        let failure: string | null = remote.mergeable_state === "dirty"
          ? "GitHub reports merge conflicts between the task branch and the target branch."
          : null;
        if (!failure && remote.head?.sha) {
          const checks = await githubRequest<GitHubCheckRuns>(
            githubAccount.accessToken,
            `${path}/commits/${encodeURIComponent(remote.head.sha)}/check-runs`,
          );
          const failedChecks = checks.check_runs.filter(
            (check) => check.status === "completed" && check.conclusion !== null && failedConclusions.has(check.conclusion),
          );
          if (failedChecks.length > 0) {
            failure = `GitHub checks failed: ${failedChecks.map((check) => `${check.name} (${check.conclusion})`).join(", ")}.`;
          }
          if (!failure) {
            const commitStatus = await githubRequest<GitHubCommitStatus>(
              githubAccount.accessToken,
              `${path}/commits/${encodeURIComponent(remote.head.sha)}/status`,
            );
            const failedStatuses = commitStatus.statuses.filter(
              (status) => status.state === "failure" || status.state === "error",
            );
            if (failedStatuses.length > 0) {
              failure = `GitHub build statuses failed: ${failedStatuses
                .map((status) => `${status.context}${status.description ? ` (${status.description})` : ""}`)
                .join(", ")}.`;
            }
          }
        }
        if (failure) {
          const issueNumber = await reportPullRequestMergeFailure({
            pullRequest: record,
            repository: workspace.repository,
            accessToken: githubAccount.accessToken,
            details: failure,
          });
          if (issueNumber !== null) record.mergeFailureIssueNumber = String(issueNumber);
        }
      } catch (error) {
        syncError = error instanceof Error ? error.message : "Pull request details could not be refreshed.";
        console.error("Could not sync pull request status.", { pullRequestNumber: record.number, error });
      }
    }
  } else if (records.length > 0) {
    syncError = "Reconnect GitHub to refresh pull request status or merge a pull request.";
  }

  return NextResponse.json({
    pullRequests: records.map((record) => ({
      id: record.id,
      number: Number(record.number),
      title: record.title,
      url: record.url,
      branchName: record.branchName,
      state: record.state,
      mergeMode: record.mergeMode,
      mergeFailureIssueNumber: record.mergeFailureIssueNumber === null ? null : Number(record.mergeFailureIssueNumber),
      createdAt: record.createdAt.toISOString(),
    })),
    syncError,
  });
}
