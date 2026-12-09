import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Code2, Plus } from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { auth } from "@/lib/auth";

export default async function WorkspacePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const userWorkspaces = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, session.user.id))
    .orderBy(asc(workspaces.createdAt));

  if (userWorkspaces.length === 0) {
    redirect("/workspace/new");
  }

  return (
    <main className="workspace-shell">
      <header className="workspace-header">
        <Link className="dashboard-brand" href="/workspace">
          <span className="auth-brand-mark"><Code2 size={19} strokeWidth={2.5} /></span>
          <span>devcrew</span>
        </Link>
        <div className="workspace-header-actions">
          <Link className="workspace-secondary-button" href="/workspace/new">
            <Plus size={16} /> New workspace
          </Link>
          <SignOutButton />
        </div>
      </header>

      <section className="workspace-content">
        <p className="workspace-kicker">YOUR DEV CREW</p>
        <h1>Choose a workspace</h1>
        <p className="workspace-intro">Pick up where your team left off.</p>
        <div className="workspace-list">
          {userWorkspaces.map((workspace) => (
            <Link
              className="workspace-list-card"
              href={`/dashboard?workspace=${encodeURIComponent(workspace.id)}`}
              key={workspace.id}
            >
              <span className="workspace-list-icon">
                {workspace.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={workspace.logo} alt="" />
                ) : (
                  workspace.icon
                )}
              </span>
              <span className="workspace-list-copy">
                <strong>{workspace.name}</strong>
                <span>{workspace.githubRepository}</span>
              </span>
              <ArrowRight size={18} />
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
