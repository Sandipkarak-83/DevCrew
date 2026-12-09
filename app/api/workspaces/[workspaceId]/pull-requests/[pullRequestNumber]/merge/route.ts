import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { accounts, db, workspacePullRequests, workspaces } from "@/db";
import { auth } from "@/lib/auth";
import { githubRequest } from "@/lib/github-workflow";
import { reportPullRequestMergeFailure } from "@/lib/report-pr-merge-failure";

type GitHubMergeResponse = {
  merged: boolean;
  message: string;
};

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string; pullRequestNumber: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Please sign in to merge pull requests." }, { status: 401 });
  const { workspaceId, pullRequestNumber: rawNumber } = await params;
  const pullRequestNumber = Number(rawNumber);
  if (!Number.isSafeInteger(pullRequestNumber) || pullRequestNumber < 1) {
    return NextResponse.json({ error: "A valid pull request number is required." }, { status: 400 });
  }

  const [workspace] = await db
    .select({ id: workspaces.id, repository: workspaces.githubRepository })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  const [record] = await db
    .select()
    .from(workspacePullRequests)
    .where(
      and(
        eq(workspacePullRequests.workspaceId, workspaceId),
        eq(workspacePullRequests.number, String(pullRequestNumber)),
      ),
    )
    .limit(1);
  if (!record) return NextResponse.json({ error: "Pull request not found." }, { status: 404 });
  if (record.mergeMode !== "manual") {
    return NextResponse.json({ error: "This pull request is configured for GitHub auto merge." }, { status: 409 });
  }
  if (record.state !== "open") return NextResponse.json({ error: "Only open pull requests can be merged." }, { status: 409 });

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);
  if (!githubAccount?.accessToken) {
    return NextResponse.json({ error: "Reconnect GitHub to merge this pull request.", reconnect: true }, { status: 409 });
  }
  const [owner, repository] = workspace.repository.split("/");
  if (!owner || !repository) return NextResponse.json({ error: "The repository identifier is invalid." }, { status: 500 });

  try {
    const result = await githubRequest<GitHubMergeResponse>(
      githubAccount.accessToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${pullRequestNumber}/merge`,
      { method: "PUT", body: JSON.stringify({ merge_method: "squash" }) },
    );
    if (!result.merged) throw new Error(result.message || "GitHub declined to merge this pull request.");
  } catch (error) {
    const details = error instanceof Error ? error.message : "GitHub could not merge this pull request.";
    try {
      const issueNumber = await reportPullRequestMergeFailure({
        pullRequest: record,
        repository: workspace.repository,
        accessToken: githubAccount.accessToken,
        details,
      });
      return NextResponse.json(
        {
          error: "The pull request could not be merged. Tester added the failure details to a new Todo issue.",
          issueNumber,
        },
        { status: 409 },
      );
    } catch (issueError) {
      console.error("Could not create an issue for the pull request merge failure.", issueError);
      return NextResponse.json(
        { error: "The pull request could not be merged, and the Tester agent could not create a follow-up issue." },
        { status: 502 },
      );
    }
  }

  try {
    await db
      .update(workspacePullRequests)
      .set({ state: "merged", updatedAt: new Date() })
      .where(eq(workspacePullRequests.id, record.id));
  } catch (error) {
    console.error("GitHub merged the pull request but the local record could not be updated.", error);
    return NextResponse.json(
      { error: "GitHub merged the pull request, but its local status could not be updated. Refresh to sync it." },
      { status: 500 },
    );
  }
  return NextResponse.json({ merged: true, number: pullRequestNumber });
}
