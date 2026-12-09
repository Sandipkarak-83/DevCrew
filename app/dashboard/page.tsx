import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardShell, type DashboardWorkspace } from "@/components/dashboard/dashboard-shell";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { auth } from "@/lib/auth";

type DashboardPageProps = {
  searchParams: Promise<{ workspace?: string; tab?: string }>;
};

const dashboardTabs = new Set([
  "overview",
  "board",
  "ai-team",
  "pull-requests",
  "activity",
  "settings",
]);

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { workspace: workspaceId, tab } = await searchParams;
  const userWorkspaces = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      icon: workspaces.icon,
      logo: workspaces.logo,
      githubRepository: workspaces.githubRepository,
      githubRepositoryUrl: workspaces.githubRepositoryUrl,
    })
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, session.user.id))
    .orderBy(asc(workspaces.createdAt));

  if (userWorkspaces.length === 0) redirect("/workspace/new");

  const workspace = workspaceId
    ? userWorkspaces.find((item) => item.id === workspaceId)
    : userWorkspaces[0];
  if (!workspace) redirect("/workspace");

  const activeTab = dashboardTabs.has(tab ?? "")
    ? (tab as "overview" | "board" | "ai-team" | "pull-requests" | "activity" | "settings")
    : "overview";

  return (
    <DashboardShell
      activeTab={activeTab}
      user={{
        name: session.user.name || session.user.email,
        email: session.user.email,
        image: session.user.image ?? null,
      }}
      workspace={workspace satisfies DashboardWorkspace}
      workspaces={userWorkspaces}
    />
  );
}
