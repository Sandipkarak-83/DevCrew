import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { accounts, workspaces } from "@/db/schema";
import { db } from "@/db";
import { auth } from "@/lib/auth";

const allowedIcons = new Set(["🚀", "⚡", "🌱", "🎨", "🧭", "💡", "🛠️", "🌙"]);
const maxLogoLength = 700_000;

type CreateWorkspacePayload = {
  name?: unknown;
  icon?: unknown;
  logo?: unknown;
  repositoryId?: unknown;
};

type GitHubRepositoryResponse = {
  id: number;
  full_name: string;
  html_url: string;
};

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    return NextResponse.json({ error: "Please sign in to create a workspace." }, { status: 401 });
  }

  let payload: CreateWorkspacePayload;
  try {
    payload = (await request.json()) as CreateWorkspacePayload;
  } catch {
    return NextResponse.json({ error: "The workspace details are invalid." }, { status: 400 });
  }

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const icon = typeof payload.icon === "string" ? payload.icon : "";
  const repositoryId =
    typeof payload.repositoryId === "string" ? payload.repositoryId.trim() : "";
  const logo = typeof payload.logo === "string" ? payload.logo : null;

  if (name.length < 2 || name.length > 60) {
    return NextResponse.json(
      { error: "Workspace name must be between 2 and 60 characters." },
      { status: 400 },
    );
  }

  if (!allowedIcons.has(icon)) {
    return NextResponse.json({ error: "Choose one of the available workspace icons." }, { status: 400 });
  }

  if (!/^\d{1,20}$/.test(repositoryId)) {
    return NextResponse.json({ error: "Select a valid GitHub repository." }, { status: 400 });
  }

  if (
    logo &&
    (logo.length > maxLogoLength ||
      !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo))
  ) {
    return NextResponse.json(
      { error: "Use a PNG, JPG, or WebP logo smaller than 500 KB." },
      { status: 400 },
    );
  }

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);

  if (!githubAccount?.accessToken) {
    return NextResponse.json(
      { error: "Connect your GitHub account before creating a workspace." },
      { status: 409 },
    );
  }

  const repositoryResponse = await fetch(
    `https://api.github.com/repositories/${encodeURIComponent(repositoryId)}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubAccount.accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    },
  );

  if (!repositoryResponse.ok) {
    return NextResponse.json(
      {
        error:
          repositoryResponse.status === 401
            ? "Your GitHub connection expired. Please reconnect and try again."
            : "That repository is no longer available to your GitHub account.",
      },
      { status: repositoryResponse.status === 401 ? 401 : 400 },
    );
  }

  const repository = (await repositoryResponse.json()) as GitHubRepositoryResponse;
  const now = new Date();
  const id = randomUUID();

  try {
    await db.insert(workspaces).values({
      id,
      name,
      icon,
      logo,
      githubRepositoryId: String(repository.id),
      githubRepository: repository.full_name,
      githubRepositoryUrl: repository.html_url,
      ownerUserId: session.user.id,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      return NextResponse.json(
        { error: "You already have a workspace with that name." },
        { status: 409 },
      );
    }

    console.error("Failed to create workspace.", error);
    return NextResponse.json(
      { error: "We couldn't save your workspace. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ id, name, icon, repository: repository.full_name }, { status: 201 });
}
