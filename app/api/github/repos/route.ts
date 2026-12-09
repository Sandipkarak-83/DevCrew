import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { accounts } from "@/db/schema";
import { db } from "@/db";
import { auth } from "@/lib/auth";

type GitHubRepository = {
  id: number;
  full_name: string;
  html_url: string;
  description: string | null;
  private: boolean;
  updated_at: string;
};

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }

  const [githubAccount] = await db
    .select({ accessToken: accounts.accessToken })
    .from(accounts)
    .where(and(eq(accounts.userId, session.user.id), eq(accounts.providerId, "github")))
    .limit(1);

  if (!githubAccount?.accessToken) {
    return NextResponse.json(
      { error: "Connect your GitHub account to choose a repository.", connected: false },
      { status: 409 },
    );
  }

  const response = await fetch(
    "https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=100",
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubAccount.accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    },
  );

  if (!response.ok) {
    return NextResponse.json(
      {
        error:
          response.status === 401
            ? "Your GitHub connection expired. Please reconnect your account."
            : "GitHub could not load your repositories. Please try again.",
        reconnect: response.status === 401,
        connected: response.status !== 401,
      },
      { status: response.status === 401 ? 401 : 502 },
    );
  }

  const repositories = (await response.json()) as GitHubRepository[];

  return NextResponse.json({
    repositories: repositories.map((repository) => ({
      id: String(repository.id),
      fullName: repository.full_name,
      url: repository.html_url,
      description: repository.description,
      isPrivate: repository.private,
      updatedAt: repository.updated_at,
    })),
  });
}
