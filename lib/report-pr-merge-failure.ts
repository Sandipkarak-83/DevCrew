import "server-only";

import { and, eq } from "drizzle-orm";
import { db, workspaceAgentWorkflows, workspacePullRequests } from "@/db";
import { createMergeFailureIssue } from "@/lib/merge-failure";

export async function reportPullRequestMergeFailure({
  pullRequest,
  repository,
  accessToken,
  details,
}: {
  pullRequest: typeof workspacePullRequests.$inferSelect;
  repository: string;
  accessToken: string;
  details: string;
}) {
  const [claimed] = await db
    .update(workspacePullRequests)
    .set({ mergeFailureReported: true, updatedAt: new Date() })
    .where(
      and(
        eq(workspacePullRequests.id, pullRequest.id),
        eq(workspacePullRequests.mergeFailureReported, false),
      ),
    )
    .returning({ id: workspacePullRequests.id });
  if (!claimed || pullRequest.mergeFailureReported) {
    const [current] = await db
      .select({ issueNumber: workspacePullRequests.mergeFailureIssueNumber })
      .from(workspacePullRequests)
      .where(eq(workspacePullRequests.id, pullRequest.id))
      .limit(1);
    return current?.issueNumber ? Number(current.issueNumber) : null;
  }

  try {
    const [workflow] = await db
      .select({
        issueNumber: workspaceAgentWorkflows.issueNumber,
        issueTitle: workspaceAgentWorkflows.issueTitle,
      })
      .from(workspaceAgentWorkflows)
      .where(eq(workspaceAgentWorkflows.id, pullRequest.workflowId))
      .limit(1);
    const issueNumber = await createMergeFailureIssue({
      accessToken,
      repository,
      workspaceId: pullRequest.workspaceId,
      issueNumber: Number(workflow?.issueNumber ?? pullRequest.number),
      issueTitle: workflow?.issueTitle ?? pullRequest.title,
      pullRequestUrl: pullRequest.url,
      branchName: pullRequest.branchName,
      details,
    });
    await db
      .update(workspacePullRequests)
      .set({ mergeFailureIssueNumber: String(issueNumber), updatedAt: new Date() })
      .where(eq(workspacePullRequests.id, pullRequest.id));
    return issueNumber;
  } catch (error) {
    await db
      .update(workspacePullRequests)
      .set({ mergeFailureReported: false, updatedAt: new Date() })
      .where(eq(workspacePullRequests.id, pullRequest.id));
    throw error;
  }
}
