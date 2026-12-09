"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Code2,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  LayoutDashboard,
  MessageSquare,
  Plus,
  Settings,
  Sparkles,
  Timer,
  UserRound,
  X,
  KanbanSquare,
  CircleDot,
} from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AiTeam } from "@/components/dashboard/ai-team";
import { KanbanBoard } from "@/components/dashboard/kanban-board";
import { PullRequests } from "@/components/dashboard/pull-requests";
import { WorkspaceSettings } from "@/components/dashboard/workspace-settings";

export type DashboardWorkspace = {
  id: string;
  name: string;
  icon: string;
  logo: string | null;
  githubRepository: string;
  githubRepositoryUrl: string;
};

type DashboardTab = "overview" | "board" | "ai-team" | "pull-requests" | "activity" | "settings";

type DashboardShellProps = {
  workspace: DashboardWorkspace;
  workspaces: Pick<DashboardWorkspace, "id" | "name" | "icon" | "logo">[];
  user: {
    name: string;
    email: string;
    image: string | null;
  };
  activeTab: DashboardTab;
};

const navigation: {
  id: Exclude<DashboardTab, "settings">;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "board", label: "Board", icon: KanbanSquare },
  { id: "ai-team", label: "AI Team", icon: Bot },
  { id: "pull-requests", label: "Pull Requests", icon: GitPullRequest },
  { id: "activity", label: "Activity", icon: Activity },
];

const overviewStats = [
  {
    label: "Open Tasks",
    value: "12",
    detail: "Across this workspace",
    icon: CircleDot,
    tone: "indigo",
  },
  {
    label: "In Progress",
    value: "4",
    detail: "Being worked on now",
    icon: Timer,
    tone: "coral",
  },
  {
    label: "PR Ready",
    value: "2",
    detail: "Ready for your review",
    icon: GitPullRequest,
    tone: "success",
  },
] as const;

const upcomingTasks = [
  {
    title: "Refine onboarding flow",
    detail: "Improve workspace setup and empty states",
    due: "Today",
    status: "In Progress",
    statusClass: "in-progress",
  },
  {
    title: "Add repository activity feed",
    detail: "Surface commits and pull request updates",
    due: "Tomorrow",
    status: "Open",
    statusClass: "open",
  },
  {
    title: "Review authentication changes",
    detail: "Check session handling across the app",
    due: "In 2 days",
    status: "PR Ready",
    statusClass: "ready",
  },
  {
    title: "Update project documentation",
    detail: "Document setup and contributor workflows",
    due: "Next week",
    status: "Open",
    statusClass: "open",
  },
] as const;

const recentActivity = [
  {
    initials: "N",
    actor: "Nova",
    action: "opened pull request",
    target: "Add workspace activity feed",
    time: "12 min ago",
    icon: GitPullRequest,
    tone: "rose",
  },
  {
    initials: "M",
    actor: "Maya Chen",
    action: "completed task",
    target: "Set up dashboard navigation",
    time: "1 hour ago",
    icon: CheckCircle2,
    tone: "success",
  },
  {
    initials: "A",
    actor: "Atlas",
    action: "pushed updates to",
    target: "feature/onboarding-flow",
    time: "3 hours ago",
    icon: GitCommitHorizontal,
    tone: "indigo",
  },
  {
    initials: "Y",
    actor: "You",
    action: "left a comment on",
    target: "Refine onboarding flow",
    time: "Yesterday",
    icon: MessageSquare,
    tone: "coral",
  },
] as const;

function Avatar({ name, image, className = "" }: { name: string; image: string | null; className?: string }) {
  if (image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={`dashboard-avatar ${className}`} src={image} alt="" />
    );
  }

  return (
    <span className={`dashboard-avatar dashboard-avatar-fallback ${className}`} aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || <UserRound size={16} />}
    </span>
  );
}

function WorkspaceMark({ workspace }: { workspace: Pick<DashboardWorkspace, "icon" | "logo"> }) {
  if (workspace.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="dashboard-workspace-mark" src={workspace.logo} alt="" />
    );
  }

  return <span className="dashboard-workspace-mark dashboard-workspace-mark-emoji">{workspace.icon}</span>;
}

export function DashboardShell({
  workspace,
  workspaces,
  user,
  activeTab,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [headerProfileOpen, setHeaderProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const pageTitle =
    activeTab === "ai-team"
      ? "AI Team"
      : activeTab === "pull-requests"
        ? "Pull Requests"
        : activeTab.charAt(0).toUpperCase() + activeTab.slice(1);

  return (
    <div className={collapsed ? "dashboard-app is-collapsed" : "dashboard-app"}>
      <aside className="dashboard-sidebar" aria-label="Workspace navigation">
        <Link className="dashboard-sidebar-brand" href="/workspace" title="DevCrew workspaces">
          <span className="auth-brand-mark"><Code2 size={19} strokeWidth={2.5} /></span>
          <span className="dashboard-brand-name">devcrew</span>
        </Link>

        <div className="dashboard-sidebar-section-label">WORKSPACE</div>
        <div className="dashboard-switcher">
          <button
            aria-expanded={workspaceMenuOpen}
            aria-haspopup="menu"
            className="dashboard-switcher-trigger"
            onClick={() => setWorkspaceMenuOpen((open) => !open)}
            title={workspace.name}
            type="button"
          >
            <WorkspaceMark workspace={workspace} />
            <span className="dashboard-switcher-copy">
              <span className="dashboard-switcher-label">Current workspace</span>
              <strong>{workspace.name}</strong>
            </span>
            <ChevronDown className="dashboard-switcher-chevron" size={15} />
          </button>
          {workspaceMenuOpen && (
            <div className="dashboard-popover dashboard-workspace-menu" role="menu">
              <span className="dashboard-popover-label">SWITCH WORKSPACE</span>
              {workspaces.map((item) => (
                <Link
                  aria-current={item.id === workspace.id ? "page" : undefined}
                  className="dashboard-menu-item"
                  href={`/dashboard?workspace=${encodeURIComponent(item.id)}`}
                  key={item.id}
                  onClick={() => setWorkspaceMenuOpen(false)}
                  role="menuitem"
                >
                  <WorkspaceMark workspace={item} />
                  <span>{item.name}</span>
                  {item.id === workspace.id && <Check size={15} />}
                </Link>
              ))}
              <Link
                className="dashboard-menu-item dashboard-menu-create"
                href="/workspace/new"
                onClick={() => setWorkspaceMenuOpen(false)}
                role="menuitem"
              >
                <Plus size={16} />
                <span>Create new workspace</span>
              </Link>
            </div>
          )}
        </div>

        <div className="dashboard-sidebar-section-label dashboard-nav-label">MENU</div>
        <nav className="dashboard-nav">
          {navigation.map(({ id, label, icon: Icon }) => (
            <Link
              aria-current={activeTab === id ? "page" : undefined}
              className={activeTab === id ? "dashboard-nav-link is-active" : "dashboard-nav-link"}
              href={`/dashboard?workspace=${encodeURIComponent(workspace.id)}&tab=${id}`}
              key={id}
              title={collapsed ? label : undefined}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === "ai-team" && <Sparkles className="dashboard-nav-sparkle" size={13} />}
            </Link>
          ))}
        </nav>

        <div className="dashboard-sidebar-spacer" />
        <div className="dashboard-sidebar-divider" />
        <div className="dashboard-profile-wrap">
          {profileMenuOpen && (
            <div className="dashboard-popover dashboard-profile-menu" role="menu">
              <div className="dashboard-profile-menu-person">
                <Avatar name={user.name} image={user.image} />
                <span>
                  <strong>{user.name}</strong>
                  <small>{user.email}</small>
                </span>
              </div>
              <Link
                className="dashboard-menu-item"
                href={`/dashboard?workspace=${encodeURIComponent(workspace.id)}&tab=settings`}
                onClick={() => setProfileMenuOpen(false)}
                role="menuitem"
              >
                <Settings size={16} />
                <span>Settings</span>
              </Link>
              <div className="dashboard-profile-signout"><SignOutButton /></div>
            </div>
          )}
          <button
            aria-expanded={profileMenuOpen}
            aria-haspopup="menu"
            className="dashboard-sidebar-profile"
            onClick={() => setProfileMenuOpen((open) => !open)}
            title={user.name}
            type="button"
          >
            <Avatar name={user.name} image={user.image} />
            <span className="dashboard-profile-copy">
              <strong>{user.name}</strong>
              <small>View profile & settings</small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>

      <div className="dashboard-main-column">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-left">
            <button
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="dashboard-collapse-button"
              onClick={() => setCollapsed((value) => !value)}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              type="button"
            >
              {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
            </button>
            <span className="dashboard-topbar-divider" />
            <span className="dashboard-breadcrumb-workspace">{workspace.name}</span>
            <span className="dashboard-breadcrumb-separator">/</span>
            <span className="dashboard-breadcrumb-current">{pageTitle}</span>
          </div>

          <div className="dashboard-topbar-actions">
            <a
              aria-label={`Open ${workspace.githubRepository} on GitHub`}
              className="dashboard-icon-button dashboard-repo-shortcut"
              href={workspace.githubRepositoryUrl}
              rel="noreferrer"
              target="_blank"
              title={workspace.githubRepository}
            >
              <GitBranch size={17} />
            </a>
            <div className="dashboard-notification-wrap">
              <button
                aria-expanded={notificationsOpen}
                aria-haspopup="dialog"
                aria-label="Notifications"
                className="dashboard-icon-button dashboard-notification-button"
                onClick={() => setNotificationsOpen((open) => !open)}
                type="button"
              >
                <Bell size={18} />
                <span className="dashboard-notification-dot" />
              </button>
              {notificationsOpen && (
                <section className="dashboard-popover dashboard-notifications" aria-label="Notifications">
                  <div className="dashboard-popover-heading">
                    <strong>Notifications</strong>
                    <button
                      aria-label="Close notifications"
                      className="dashboard-close-button"
                      onClick={() => setNotificationsOpen(false)}
                      type="button"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="dashboard-notifications-empty">
                    <span><Bell size={17} /></span>
                    <strong>You’re all caught up</strong>
                    <p>New updates for this workspace will show up here.</p>
                  </div>
                </section>
              )}
            </div>
            <span className="dashboard-topbar-divider dashboard-topbar-divider-short" />
            <div className="dashboard-topbar-profile-wrap">
              <button
                aria-expanded={headerProfileOpen}
                aria-haspopup="menu"
                aria-label="Open profile and settings"
                className="dashboard-topbar-profile"
                onClick={() => setHeaderProfileOpen((open) => !open)}
                type="button"
              >
                <Avatar name={user.name} image={user.image} />
                <ChevronDown size={14} />
              </button>
              {headerProfileOpen && (
                <div className="dashboard-popover dashboard-header-profile-menu" role="menu">
                  <div className="dashboard-profile-menu-person">
                    <Avatar name={user.name} image={user.image} />
                    <span>
                      <strong>{user.name}</strong>
                      <small>{user.email}</small>
                    </span>
                  </div>
                  <Link
                    className="dashboard-menu-item"
                    href={`/dashboard?workspace=${encodeURIComponent(workspace.id)}&tab=settings`}
                    onClick={() => setHeaderProfileOpen(false)}
                    role="menuitem"
                  >
                    <Settings size={16} />
                    <span>Settings</span>
                  </Link>
                  <div className="dashboard-profile-signout"><SignOutButton /></div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="dashboard-content">
          {activeTab === "overview" ? (
            <>
              <div className="dashboard-page-heading">
                <div>
                  <span className="workspace-kicker">WORKSPACE OVERVIEW · SAMPLE DATA</span>
                  <h1>Welcome back, {user.name.split(" ")[0] || "there"}</h1>
                  <p>Here’s what’s happening across your workspace.</p>
                </div>
                <a
                  className="dashboard-open-repository"
                  href={workspace.githubRepositoryUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLink size={15} /> Open repository
                </a>
              </div>

              <section className="dashboard-overview-stats" aria-label="Workspace task statistics">
                {overviewStats.map(({ label, value, detail, icon: Icon, tone }) => (
                  <article className="dashboard-stat-card" key={label}>
                    <span className={`dashboard-stat-icon is-${tone}`}><Icon size={19} strokeWidth={1.9} /></span>
                    <div className="dashboard-stat-copy">
                      <span>{label}</span>
                      <strong>{value}</strong>
                      <small>{detail}</small>
                    </div>
                    <ArrowUpRight className="dashboard-stat-trend" size={16} aria-hidden="true" />
                  </article>
                ))}
              </section>

              <div className="dashboard-overview-grid">
                <section className="dashboard-overview-card dashboard-upcoming-card" aria-labelledby="upcoming-tasks-title">
                  <div className="dashboard-section-heading">
                    <div>
                      <span className="workspace-kicker">YOUR QUEUE</span>
                      <h2 id="upcoming-tasks-title">Upcoming Tasks</h2>
                    </div>
                    <CalendarDays size={18} aria-hidden="true" />
                  </div>
                  <ul className="dashboard-task-list">
                    {upcomingTasks.map((task) => (
                      <li className="dashboard-task-row" key={task.title}>
                        <span className={`dashboard-task-marker is-${task.statusClass}`} aria-hidden="true" />
                        <div className="dashboard-task-copy">
                          <strong>{task.title}</strong>
                          <span>{task.detail}</span>
                        </div>
                        <div className="dashboard-task-meta">
                          <span className={`dashboard-task-status is-${task.statusClass}`}>{task.status}</span>
                          <small>{task.due}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="dashboard-overview-card dashboard-office-card" aria-labelledby="agent-office-title">
                  <div className="dashboard-section-heading">
                    <div>
                      <span className="workspace-kicker">COMING SOON</span>
                      <h2 id="agent-office-title">AI Agent Office Space</h2>
                    </div>
                    <Bot size={18} aria-hidden="true" />
                  </div>
                  <div className="dashboard-office-placeholder">
                    <span className="dashboard-office-placeholder-icon"><Bot size={24} /></span>
                    <strong>Your AI team’s space is taking shape</strong>
                    <p>The office space will appear here.</p>
                  </div>
                </section>
              </div>

              <section className="dashboard-overview-card dashboard-activity-card" aria-labelledby="recent-activity-title">
                <div className="dashboard-section-heading">
                  <div>
                    <span className="workspace-kicker">THE LATEST</span>
                    <h2 id="recent-activity-title">Recent Activity</h2>
                  </div>
                  <Activity size={18} aria-hidden="true" />
                </div>
                <ul className="dashboard-activity-list">
                  {recentActivity.map(({ initials, actor, action, target, time, icon: Icon, tone }) => (
                    <li className="dashboard-activity-row" key={`${actor}-${target}`}>
                      <span className={`dashboard-activity-avatar is-${tone}`} aria-hidden="true">{initials}</span>
                      <p>
                        <strong>{actor}</strong> {action} <span>{target}</span>
                      </p>
                      <time>{time}</time>
                      <span className={`dashboard-activity-kind is-${tone}`} aria-hidden="true"><Icon size={14} /></span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : activeTab === "board" ? (
            <KanbanBoard
              key={workspace.id}
              workspaceId={workspace.id}
              workspaceName={workspace.name}
              repository={workspace.githubRepository}
            />
          ) : activeTab === "ai-team" ? (
            <AiTeam key={workspace.id} workspaceId={workspace.id} workspaceName={workspace.name} />
          ) : activeTab === "settings" ? (
            <div className="workspace-settings-page">
              <div className="dashboard-page-heading">
                <div>
                  <span className="workspace-kicker">PREFERENCES</span>
                  <h1>Settings</h1>
                  <p>Manage agent automation and pull request behavior.</p>
                </div>
              </div>
              <WorkspaceSettings key={workspace.id} workspaceId={workspace.id} />
            </div>
          ) : activeTab === "pull-requests" ? (
            <PullRequests
              key={workspace.id}
              workspaceId={workspace.id}
              workspaceName={workspace.name}
              repository={workspace.githubRepository}
            />
          ) : (
            <div className="dashboard-page-heading">
              <div>
                <span className="workspace-kicker">{workspace.name.toUpperCase()}</span>
                <h1>{pageTitle}</h1>
                <p>
                  {activeTab === "activity" && "Recent changes and updates in this workspace."}
                </p>
                <div className="dashboard-feature-placeholder">
                  <span className="dashboard-feature-placeholder-icon">
                    {activeTab === "activity" && <Activity size={20} />}
                  </span>
                  <strong>{pageTitle} will appear here</strong>
                  <span>This section is ready for your workspace.</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
