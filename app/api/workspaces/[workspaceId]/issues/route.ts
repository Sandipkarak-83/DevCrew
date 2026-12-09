import { and, desc, eq } from "drizzle-orm";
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

type GitHubIssue = {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  html_url: string;
  created_at: string;
  updated_at: string;
  labels: { name: string }[];
  assignees: { login: string }[];
  pull_request?: unknown;
};

const maxIssuePages = 10;

function isGitHubIssue(value: unknown): value is GitHubIssue {
  if (typeof value !== "object" || value === null) return false;
  const issue = value as Record<string, unknown>;

  return (
    typeof issue.id === "number" &&
    typeof issue.number === "number" &&
    typeof issue.title === "string" &&
    (issue.body === null || typeof issue.body === "string") &&
    (issue.state === "open" || issue.state === "closed") &&
    typeof issue.html_url === "string" &&
    typeof issue.created_at === "string" &&
    typeof issue.updated_at === "string" &&
    Array.isArray(issue.labels) &&
    Array.isArray(issue.assignees)
  );
}

function getPriority(labels: string[]): "Low" | "Medium" | "High" | "Urgent" {
  const normalized = labels.map((label) => label.toLowerCase());
  if (normalized.some((label) => label.includes("urgent") || label.includes("critical"))) return "Urgent";
  if (normalized.some((label) => label.includes("high"))) return "High";
  if (normalized.some((label) => label.includes("low"))) return "Low";
  return "Medium";
}

function toBoardIssue(issue: GitHubIssue) {
  const labels = issue.labels
    .map((label) => label?.name)
    .filter((label): label is string => typeof label === "string");
  const normalizedLabels = labels.map((label) => label.trim().toLowerCase());
  const type = normalizedLabels.some((label) => label === "bug" || label.includes("bug"))
    ? "Bug"
    : normalizedLabels.some((label) => label === "feature" || label.includes("enhancement"))
      ? "Feature"
      : "Issue";

  return {
    id: issue.id,
    number: issue.number,
    title: issue.title,
    description: issue.body ?? "",
    type,
    priority: getPriority(labels),
    status: issue.state === "closed" ? "done" : "todo",
    assignees: issue.assignees
      .map((assignee) => assignee?.login)
      .filter((login): login is string => typeof login === "string"),
    labels,
    url: issue.html_url,
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to view GitHub issues." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const [workspace] = await db
    .select({
      repository: workspaces.githubRepository,
    })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);

  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);

  if (!githubAccount?.accessToken) {
    return NextResponse.json(
      {
        error: "Your GitHub connection needs to be authorized again.",
        reconnect: true,
      },
      { status: 409 },
    );
  }

  const [owner, repository] = workspace.repository.split("/");
  if (!owner || !repository || workspace.repository.split("/").length !== 2) {
    console.error("Workspace has an invalid GitHub repository identifier.");
    return NextResponse.json({ error: "This workspace has an invalid GitHub repository." }, { status: 500 });
  }

  const issues: GitHubIssue[] = [];
  let hasNextPage = false;

  try {
    for (let page = 1; page <= maxIssuePages; page += 1) {
      const url = new URL(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/issues`,
      );
      url.searchParams.set("state", "all");
      url.searchParams.set("sort", "created");
      url.searchParams.set("direction", "desc");
      url.searchParams.set("per_page", "100");
      url.searchParams.set("page", String(page));

      const response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${githubAccount.accessToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const status = response.status === 401 ? 401 : response.status === 404 ? 404 : 502;
        const message =
          response.status === 401
            ? "Your GitHub connection expired. Please reconnect your account."
            : response.status === 404
              ? "GitHub could not find this repository or your account cannot access it."
              : response.status === 403
                ? "GitHub denied the request or the API rate limit was reached. Try again shortly."
                : "GitHub issues could not be loaded. Please try again.";
        return NextResponse.json(
          { error: message, reconnect: response.status === 401 },
          { status },
        );
      }

      const payload: unknown = await response.json();
      if (!Array.isArray(payload) || !payload.every(isGitHubIssue)) {
        console.error("GitHub returned an invalid issues response.");
        return NextResponse.json({ error: "GitHub returned an unexpected issues response." }, { status: 502 });
      }

      issues.push(...payload.filter((issue) => !issue.pull_request));
      hasNextPage = response.headers.get("link")?.includes('rel="next"') ?? false;
      if (!hasNextPage) break;
    }
  } catch (error) {
    console.error("Failed to fetch GitHub issues.", error);
    return NextResponse.json(
      { error: "GitHub issues could not be reached. Check your connection and try again." },
      { status: 502 },
    );
  }

  const [workflows, details, settings] = await Promise.all([
    db
      .select()
      .from(workspaceAgentWorkflows)
      .where(eq(workspaceAgentWorkflows.workspaceId, workspaceId))
      .orderBy(desc(workspaceAgentWorkflows.createdAt))
      .limit(500),
    db
      .select()
      .from(workspaceIssueDetails)
      .where(eq(workspaceIssueDetails.workspaceId, workspaceId)),
    db
      .select({ todoMode: workspaceWorkflowSettings.todoMode })
      .from(workspaceWorkflowSettings)
      .where(eq(workspaceWorkflowSettings.workspaceId, workspaceId))
      .limit(1),
  ]);
  const latestWorkflows = new Map<string, (typeof workflows)[number]>();
  for (const workflow of workflows) {
    if (!latestWorkflows.has(workflow.issueNumber)) latestWorkflows.set(workflow.issueNumber, workflow);
  }
  const issueDetails = new Map(details.map((detail) => [detail.issueNumber, detail]));

  return NextResponse.json({
    issues: issues.map((issue) => {
      const workflow = latestWorkflows.get(String(issue.number));
      const savedDetails = issueDetails.get(String(issue.number));
      const boardIssue = toBoardIssue(issue);
      const workflowStatus = workflow
        ? workflow.status === "queued" || workflow.status === "running"
          ? workflow.stage === "review"
            ? "review"
            : workflow.stage === "testing"
              ? "testing"
              : "development"
          : workflow.status === "completed" && workflow.pullRequestUrl
            ? "review"
            : boardIssue.status
        : boardIssue.status;
      return {
        ...boardIssue,
        type: savedDetails?.type ?? boardIssue.type,
        priority: savedDetails?.priority ?? boardIssue.priority,
        status: issue.state === "closed"
          ? "done"
          : workflow && (workflow.status === "queued" || workflow.status === "running")
            ? workflowStatus
            : savedDetails?.status ?? workflowStatus,
        estimate: savedDetails?.estimate ?? null,
        dueDate: savedDetails?.dueDate ?? null,
        workflow: workflow
          ? {
              id: workflow.id,
              status: workflow.status,
              stage: workflow.stage,
              assignedAgent: workflow.assignedAgent,
              branchName: workflow.branchName,
              pullRequestNumber: workflow.pullRequestNumber === null ? null : Number(workflow.pullRequestNumber),
              pullRequestUrl: workflow.pullRequestUrl,
              error: workflow.error,
            }
          : null,
      };
    }),
    todoMode: settings[0]?.todoMode ?? "manual",
    truncated: hasNextPage,
  });
}
