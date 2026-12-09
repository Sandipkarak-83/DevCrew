import "server-only";

import type { AgentKey } from "@/lib/ai-agent-defaults";
import { createGitHubIssue } from "@/lib/github-workflow";
import { runWorkflowAgentTurn } from "@/lib/workflow-agent-turn";

export async function createMergeFailureIssue({
  accessToken,
  repository,
  workspaceId,
  issueNumber,
  issueTitle,
  pullRequestUrl,
  branchName,
  details,
}: {
  accessToken: string;
  repository: string;
  workspaceId: string;
  issueNumber: number;
  issueTitle: string;
  pullRequestUrl: string;
  branchName: string;
  details: string;
}) {
  let title = `Merge failure for ${issueTitle}`;
  let body = [
    `The pull request for issue #${issueNumber} encountered a merge or build failure.`,
    "",
    `Pull request: ${pullRequestUrl}`,
    `Branch: ${branchName}`,
    "",
    "Failure details:",
    details,
    "",
    "Next steps: resolve the reported conflict or build failure, then update the pull request.",
  ].join("\n");
  try {
    const result = await runWorkflowAgentTurn({
      workspaceId,
      agentKey: "tester" satisfies AgentKey,
      prompt: [
        "Create an actionable GitHub issue for the pull-request merge or build failure described below.",
        "Return only JSON: {\"title\":\"...\",\"body\":\"...\"}. Include the error, source task, pull request, branch, and concrete next steps.",
        `Source issue: #${issueNumber} ${issueTitle}`,
        `Pull request: ${pullRequestUrl}`,
        `Branch: ${branchName}`,
        `Failure details: ${details}`,
      ].join("\n\n"),
      maxOutputTokens: 1_200,
    });
    const firstBrace = result.output.indexOf("{");
    const lastBrace = result.output.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const draft: unknown = JSON.parse(result.output.slice(firstBrace, lastBrace + 1));
        if (typeof draft === "object" && draft !== null) {
          if ("title" in draft && typeof draft.title === "string" && draft.title.trim()) title = draft.title;
          if ("body" in draft && typeof draft.body === "string" && draft.body.trim()) body = draft.body;
        }
      } catch (error) {
        console.warn("Tester output was not valid JSON; using the failure details as the issue.", error);
      }
    }
  } catch (error) {
    console.error("Tester could not draft the merge-failure issue; using a deterministic report.", error);
  }
  const issue = await createGitHubIssue(accessToken, repository, title, body);
  return issue.number;
}
