import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { accounts, db, workspaceIssueDetails, workspaces } from "@/db";
import { auth } from "@/lib/auth";
import { githubRequest } from "@/lib/github-workflow";

const issueTypes = ["Issue", "Bug", "Feature"] as const;
const priorities = ["Low", "Medium", "High", "Urgent"] as const;
const boardStatuses = ["todo", "development", "review", "testing", "done"] as const;
const estimates = ["1", "2", "3", "5", "8"] as const;

type IssueUpdate = {
  title: string;
  description: string;
  type: (typeof issueTypes)[number];
  priority: (typeof priorities)[number];
  status: (typeof boardStatuses)[number];
  estimate: (typeof estimates)[number] | null;
  dueDate: string | null;
};

function isIssueUpdate(value: unknown): value is IssueUpdate {
  if (typeof value !== "object" || value === null) return false;
  const update = value as Record<string, unknown>;
  const dueDateIsValid = update.dueDate === null ||
    (typeof update.dueDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(update.dueDate) &&
      !Number.isNaN(Date.parse(`${update.dueDate}T00:00:00.000Z`)) &&
      new Date(`${update.dueDate}T00:00:00.000Z`).toISOString().slice(0, 10) === update.dueDate);

  return (
    typeof update.title === "string" &&
    update.title.trim().length > 0 &&
    update.title.length <= 120 &&
    typeof update.description === "string" &&
    update.description.length <= 50_000 &&
    typeof update.type === "string" &&
    issueTypes.includes(update.type as (typeof issueTypes)[number]) &&
    typeof update.priority === "string" &&
    priorities.includes(update.priority as (typeof priorities)[number]) &&
    typeof update.status === "string" &&
    boardStatuses.includes(update.status as (typeof boardStatuses)[number]) &&
    (update.estimate === null ||
      (typeof update.estimate === "string" &&
        estimates.includes(update.estimate as (typeof estimates)[number]))) &&
    dueDateIsValid
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string; issueNumber: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to edit this issue." }, { status: 401 });
  }

  const { workspaceId, issueNumber: issueNumberParam } = await params;
  const issueNumber = Number(issueNumberParam);
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) {
    return NextResponse.json({ error: "Provide a valid GitHub issue number." }, { status: 400 });
  }

  const [workspace] = await db
    .select({ repository: workspaces.githubRepository })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, session.user.id)))
    .limit(1);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isIssueUpdate(payload)) {
    return NextResponse.json({ error: "Issue details are invalid. Check the title, description, type, priority, column, estimate, and due date." }, { status: 400 });
  }

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);
  if (!githubAccount?.accessToken) {
    return NextResponse.json({ error: "Reconnect GitHub before editing this issue.", reconnect: true }, { status: 409 });
  }

  const [owner, repository] = workspace.repository.split("/");
  if (!owner || !repository || workspace.repository.split("/").length !== 2) {
    return NextResponse.json({ error: "This workspace has an invalid GitHub repository." }, { status: 500 });
  }

  try {
    await githubRequest(
      githubAccount.accessToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/issues/${issueNumber}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: payload.title.trim(),
          body: payload.description,
          state: payload.status === "done" ? "closed" : "open",
        }),
      },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "GitHub could not save this issue." },
      { status: 502 },
    );
  }

  try {
    await db
      .insert(workspaceIssueDetails)
      .values({
        workspaceId,
        issueNumber: String(issueNumber),
        type: payload.type,
        priority: payload.priority,
        status: payload.status,
        estimate: payload.estimate,
        dueDate: payload.dueDate,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [workspaceIssueDetails.workspaceId, workspaceIssueDetails.issueNumber],
        set: {
          type: payload.type,
          priority: payload.priority,
          status: payload.status,
          estimate: payload.estimate,
          dueDate: payload.dueDate,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error("GitHub issue updated, but board issue details could not be saved.", error);
    return NextResponse.json(
      { error: "GitHub was updated, but board-only fields could not be saved. Please try saving again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ saved: true });
}
