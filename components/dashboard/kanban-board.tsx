"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  Check,
  CircleDot,
  ExternalLink,
  Github,
  LoaderCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type WorkItemType = "Issue" | "Bug" | "Feature";
type Priority = "Low" | "Medium" | "High" | "Urgent";
type BoardStatus = "todo" | "development" | "review" | "testing" | "done";
type TypeFilter = "All items" | WorkItemType;

type WorkItem = {
  id: number;
  number: number;
  title: string;
  description: string;
  type: WorkItemType;
  priority: Priority;
  status: BoardStatus;
  estimate: string | null;
  dueDate: string | null;
  assignees: string[];
  labels: string[];
  url: string;
  createdAt: string;
  updatedAt: string;
  workflow: {
    id: string;
    status: string;
    stage: string;
    assignedAgent: string | null;
    branchName: string | null;
    pullRequestNumber: number | null;
    pullRequestUrl: string | null;
    error: string | null;
  } | null;
};

type IssueDraft = {
  title: string;
  description: string;
  type: WorkItemType;
  priority: Priority;
  status: BoardStatus;
  estimate: string;
  dueDate: string;
};

type IssuesResponse = {
  issues?: WorkItem[];
  todoMode?: "manual" | "automatic";
  truncated?: boolean;
  error?: string;
  reconnect?: boolean;
};

const columns: { id: BoardStatus; title: string; tone: string }[] = [
  { id: "todo", title: "Todo", tone: "todo" },
  { id: "development", title: "In Development", tone: "development" },
  { id: "review", title: "In Review", tone: "review" },
  { id: "testing", title: "Testing", tone: "testing" },
  { id: "done", title: "Done", tone: "done" },
];

const typeOptions: WorkItemType[] = ["Issue", "Bug", "Feature"];
const filterOptions: TypeFilter[] = ["All items", ...typeOptions];
const workflowSteps = [
  { stage: "analyst", title: "Analyst triage", description: "Classifies the issue and routes the work." },
  { stage: "development", title: "Development", description: "Implements the requested changes on a task branch." },
  { stage: "review", title: "Code review", description: "Reviews the proposed changes before they are committed." },
  { stage: "testing", title: "Verification", description: "Checks the task branch and committed files; it does not run test suites." },
  { stage: "pull-request", title: "Pull request", description: "Opens a pull request with the verified changes." },
] as const;

function getWorkflowStepIndex(stage: string) {
  if (stage === "analyst") return 0;
  if (stage === "development" || stage === "developer") return 1;
  if (stage === "review" || stage === "reviewer") return 2;
  if (stage === "testing" || stage === "tester") return 3;
  if (stage === "pull-request") return 4;
  return -1;
}

function TypeIcon({ type }: { type: WorkItemType }) {
  if (type === "Bug") return <Bug size={13} />;
  if (type === "Feature") return <Sparkles size={13} />;
  return <CircleDot size={13} />;
}

function formatRelativeDate(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Recently updated";
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return "Updated today";
  if (days === 1) return "Updated yesterday";
  if (days < 30) return `Updated ${days} days ago`;
  return `Updated ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(timestamp)}`;
}

export function KanbanBoard({
  workspaceId,
  workspaceName,
  repository,
}: {
  workspaceId: string;
  workspaceName: string;
  repository: string;
}) {
  const [items, setItems] = useState<WorkItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [error, setError] = useState("");
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const [todoMode, setTodoMode] = useState<"manual" | "automatic">("manual");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All items");
  const [selectedItem, setSelectedItem] = useState<WorkItem | null>(null);
  const [issueDraft, setIssueDraft] = useState<IssueDraft | null>(null);
  const [isSavingIssue, setIsSavingIssue] = useState(false);
  const [issueSaveError, setIssueSaveError] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [startingWorkflowIssue, setStartingWorkflowIssue] = useState<number | null>(null);
  const [workflowError, setWorkflowError] = useState("");
  const requestInFlight = useRef(false);

  function openIssue(item: WorkItem) {
    setSelectedItem(item);
    setIssueDraft({
      title: item.title,
      description: item.description,
      type: item.type,
      priority: item.priority,
      status: item.status,
      estimate: item.estimate ?? "",
      dueDate: item.dueDate ?? "",
    });
    setIssueSaveError("");
  }

  async function saveIssue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedItem || !issueDraft) return;
    setIsSavingIssue(true);
    setIssueSaveError("");

    try {
      const response = await fetch(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/issues/${selectedItem.number}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...issueDraft,
            estimate: issueDraft.estimate || null,
            dueDate: issueDraft.dueDate || null,
          }),
        },
      );
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Issue details could not be saved.",
        );
      }

      setItems((current) => current.map((item) => item.number === selectedItem.number
        ? {
            ...item,
            title: issueDraft.title.trim(),
            description: issueDraft.description,
            type: issueDraft.type,
            priority: issueDraft.priority,
            status: issueDraft.status,
            estimate: issueDraft.estimate || null,
            dueDate: issueDraft.dueDate || null,
          }
        : item));
      setSelectedItem(null);
      setIssueDraft(null);
      void refreshIssues(true);
    } catch (saveError) {
      setIssueSaveError(saveError instanceof Error ? saveError.message : "Issue details could not be saved.");
    } finally {
      setIsSavingIssue(false);
    }
  }

  const refreshIssues = useCallback(async (background = false) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    if (background) setIsRefreshing(true);
    else setIsLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues`, {
        cache: "no-store",
      });
      const result = (await response.json()) as IssuesResponse;

      if (!response.ok) {
        setNeedsReconnect(result.reconnect === true);
        throw new Error(result.error || "GitHub issues could not be loaded.");
      }

      if (!Array.isArray(result.issues)) {
        throw new Error("GitHub returned an unexpected issues response.");
      }

      setItems(result.issues);
      setTodoMode(result.todoMode === "automatic" ? "automatic" : "manual");
      setNeedsReconnect(false);
      setSelectedItem((current) =>
        current ? result.issues?.find((item) => item.id === current.id) ?? null : null,
      );
      setIsTruncated(result.truncated === true);
      setLastUpdated(new Date());
      if (result.todoMode === "automatic") {
        void triggerAutomaticTasks(result.issues);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "GitHub issues could not be loaded. Please try again.",
      );
    } finally {
      requestInFlight.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [workspaceId]);

  async function triggerAutomaticTasks(issues: WorkItem[]) {
    for (const issue of issues) {
      if (issue.status !== "todo" || issue.workflow) continue;
      try {
        const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agent-workflows`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ issueNumber: issue.number, source: "automatic" }),
        });
        const payload: unknown = await response.json();
        if (!response.ok || typeof payload !== "object" || payload === null || !("workflowId" in payload) || typeof payload.workflowId !== "string") {
          throw new Error(
            typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : `Automatic workflow could not start for issue #${issue.number}.`,
          );
        }
        if ("busy" in payload && payload.busy === true) return;
        const workflow = {
          id: payload.workflowId,
          status: "queued",
          stage: "analyst",
          assignedAgent: null,
          branchName: null,
          pullRequestNumber: null,
          pullRequestUrl: null,
          error: null,
        };
        setItems((current) => current.map((item) => item.number === issue.number ? { ...item, workflow } : item));
        return;
      } catch (requestError) {
        setWorkflowError(requestError instanceof Error ? requestError.message : `Automatic workflow could not start for issue #${issue.number}.`);
        return;
      }
    }
  }

  async function startWorkflow(
    issue: WorkItem,
    source: "manual" | "automatic" = "manual",
    instructions = additionalInstructions,
  ) {
    setStartingWorkflowIssue(issue.number);
    setWorkflowError("");
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agent-workflows`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueNumber: issue.number,
          additionalInstructions: instructions,
          source,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok || typeof payload !== "object" || payload === null || !("workflowId" in payload) || typeof payload.workflowId !== "string") {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : `Agent workflow could not start for issue #${issue.number}.`,
        );
      }
      const workflow = {
        id: payload.workflowId,
        status: "queued",
        stage: "analyst",
        assignedAgent: null,
        branchName: null,
        pullRequestNumber: null,
        pullRequestUrl: null,
        error: null,
      };
      setItems((current) => current.map((item) => item.number === issue.number ? { ...item, workflow } : item));
      setSelectedItem({ ...issue, workflow });
      setAdditionalInstructions("");
    } catch (requestError) {
      setWorkflowError(requestError instanceof Error ? requestError.message : `Agent workflow could not start for issue #${issue.number}.`);
    } finally {
      setStartingWorkflowIssue(null);
    }
  }

  async function reconnectGitHub() {
    setIsReconnecting(true);
    setError("");

    try {
      const result = await authClient.linkSocial({
        provider: "github",
        callbackURL: `/dashboard?workspace=${encodeURIComponent(workspaceId)}&tab=board`,
        errorCallbackURL: `/dashboard?workspace=${encodeURIComponent(workspaceId)}&tab=board`,
        scopes: ["read:user", "user:email", "repo"],
      });

      if (result.error) {
        setError(result.error.message || "Could not reconnect your GitHub account.");
        setIsReconnecting(false);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not reconnect your GitHub account. Please try again.",
      );
      setIsReconnecting(false);
    }
  }

  useEffect(() => {
    void refreshIssues();
    const intervalId = window.setInterval(
      () => void refreshIssues(true),
      items.some((item) => item.workflow?.status === "queued" || item.workflow?.status === "running")
        ? 5_000
        : 60_000,
    );
    return () => window.clearInterval(intervalId);
  }, [items, refreshIssues]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesType = typeFilter === "All items" || item.type === typeFilter;
      const matchesSearch =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        String(item.number).includes(query) ||
        item.labels.some((label) => label.toLowerCase().includes(query));
      return matchesType && matchesSearch;
    });
  }, [items, search, typeFilter]);

  const newIssueUrl = `https://github.com/${repository}/issues/new`;
  const relativeUpdated = lastUpdated ? formatRelativeDate(lastUpdated.toISOString()) : "";

  return (
    <section className="kanban-page" aria-label={`${workspaceName} GitHub issues board`}>
      <div className="dashboard-page-heading kanban-page-heading">
        <div>
          <span className="workspace-kicker">{workspaceName.toUpperCase()} · GITHUB ISSUES</span>
          <h1>Kanban board</h1>
          <p>Issues mirror <a className="kanban-repository-link" href={`https://github.com/${repository}`} rel="noreferrer" target="_blank">{repository}<ExternalLink size={12} /></a></p>
        </div>
        <div className="kanban-heading-actions">
          <button
            type="button"
            className="kanban-refresh-button"
            disabled={isLoading || isRefreshing}
            onClick={() => void refreshIssues(true)}
          >
            {isLoading || isRefreshing ? <LoaderCircle className="kanban-spin" size={15} /> : <RefreshCw size={15} />}
            {isLoading ? "Loading" : isRefreshing ? "Refreshing" : "Refresh"}
          </button>
          <a className="kanban-create-button" href={newIssueUrl} rel="noreferrer" target="_blank">
            <Plus size={16} /> New GitHub issue
          </a>
        </div>
      </div>

      <div className="kanban-toolbar">
        <label className="kanban-search">
          <Search size={16} aria-hidden="true" />
          <Input
            aria-label="Search issues"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search issues..."
            value={search}
          />
          {search && (
            <button aria-label="Clear search" onClick={() => setSearch("")} type="button">
              <X size={14} />
            </button>
          )}
        </label>
        <div className="kanban-type-filters" aria-label="Filter by issue type" role="group">
          {filterOptions.map((option) => (
            <button
              aria-pressed={typeFilter === option}
              className={typeFilter === option ? "is-active" : ""}
              key={option}
              onClick={() => setTypeFilter(option)}
              type="button"
            >
              {option}
            </button>
          ))}
        </div>
        <span className="kanban-board-count" aria-live="polite">
          {items.length} {items.length === 1 ? "issue" : "issues"}
        </span>
      </div>

      <div className="kanban-sync-info">
        <Github size={14} aria-hidden="true" />
        <span>Open issues appear in Todo; closed issues appear in Done. Todo agent handling: {todoMode === "automatic" ? "automatic" : "manual"}.</span>
        <span className="kanban-sync-divider" aria-hidden="true" />
        <span>{relativeUpdated ? `Last synced ${relativeUpdated.toLowerCase()}` : "Checking GitHub..."}</span>
        <span className="kanban-sync-auto">Auto-refreshes every minute</span>
      </div>

      {error && (
        <div className="kanban-error" role="alert">
          <span>{error}</span>
          {needsReconnect ? (
            <button disabled={isReconnecting} onClick={() => void reconnectGitHub()} type="button">
              {isReconnecting ? "Connecting..." : "Reconnect GitHub"}
            </button>
          ) : (
            <button onClick={() => void refreshIssues()} type="button">Try again</button>
          )}
        </div>
      )}
      {workflowError && (
        <div className="kanban-error" role="alert">
          <span>{workflowError}</span>
        </div>
      )}
      {isTruncated && (
        <p className="kanban-truncated-notice" role="status">
          Showing the latest 1,000 issues. Older issues are not included.
        </p>
      )}

      <div className="kanban-scroll-area">
        <div className="kanban-columns">
          {columns.map((column) => {
            const columnItems = visibleItems.filter((item) => item.status === column.id);
            return (
              <div
                aria-label={`${column.title} column, ${columnItems.length} issues`}
                className={`kanban-column is-${column.tone}`}
                key={column.id}
                role="region"
              >
                <header className="kanban-column-header">
                  <div className="kanban-column-title">
                    <span className="kanban-column-dot" aria-hidden="true" />
                    <h2>{column.title}</h2>
                    <span className="kanban-column-count">{columnItems.length}</span>
                  </div>
                </header>
                <div className="kanban-card-list">
                  {columnItems.map((item) => (
                    <article className="kanban-card-shell" key={item.id}>
                      <button
                        aria-haspopup="dialog"
                        className="kanban-card"
                        onClick={() => openIssue(item)}
                        type="button"
                      >
                        <div className="kanban-card-topline">
                          <span className={`kanban-type is-${item.type.toLowerCase()}`}>
                            <TypeIcon type={item.type} /> {item.type}
                          </span>
                          <span className="kanban-card-id">#{item.number}</span>
                        </div>
                        <h3>{item.title}</h3>
                        {item.description && <p className="kanban-card-description">{item.description}</p>}
                        <div className="kanban-card-footer">
                          <span className={`kanban-priority is-${item.priority.toLowerCase()}`}>
                            {item.priority === "High" || item.priority === "Urgent"
                              ? <ArrowUp size={12} />
                              : item.priority === "Low"
                                ? <ArrowDown size={12} />
                                : <span className="kanban-priority-dot" />}
                            {item.priority}
                          </span>
                          <span className="kanban-card-due">{formatRelativeDate(item.updatedAt)}</span>
                        </div>
                        <div className="kanban-card-bottom">
                          <span className={`kanban-assignee${item.assignees.length === 0 ? " is-unassigned" : ""}`}>
                            <span>{item.assignees[0]?.charAt(0).toUpperCase() ?? "+"}</span>
                            {item.assignees.length > 0 ? item.assignees.join(", ") : "Unassigned"}
                          </span>
                          <ExternalLink size={13} aria-hidden="true" />
                        </div>
                      </button>
                      <div className="kanban-card-actions" aria-label={`Actions for issue #${item.number}`}>
                        <button
                          aria-label={`Open issue #${item.number} details`}
                          onClick={() => openIssue(item)}
                          type="button"
                        >
                          <ExternalLink size={13} /> Open
                        </button>
                        <a
                          aria-label={`Edit issue #${item.number} on GitHub`}
                          href={`${item.url}/edit`}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <Pencil size={13} /> Edit
                        </a>
                        {item.status === "todo" && (
                          <button
                            aria-label={`${startingWorkflowIssue === item.number ? "Starting" : "Run"} workflow for issue #${item.number}`}
                            className="is-run"
                            disabled={
                              startingWorkflowIssue === item.number ||
                              item.workflow?.status === "queued" ||
                              item.workflow?.status === "running"
                            }
                            onClick={() => void startWorkflow(item, "manual", "")}
                            type="button"
                          >
                            {startingWorkflowIssue === item.number
                              ? <LoaderCircle className="kanban-spin" size={13} />
                              : <Play size={13} />}
                            {startingWorkflowIssue === item.number
                              ? "Starting"
                              : item.workflow?.status === "queued" || item.workflow?.status === "running"
                                ? "Running"
                                : "Run"}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {columnItems.length === 0 && (
                    <div className="kanban-empty-column">
                      <span>{column.id === "todo" || column.id === "done" ? <Check size={14} /> : <Github size={14} />}</span>
                      <p>
                        {isLoading
                          ? "Loading issues..."
                          : error
                            ? "Issues are unavailable"
                            : search || typeFilter !== "All items"
                              ? "No matching issues"
                              : column.id === "todo" || column.id === "done"
                                ? "No issues here"
                                : "GitHub status has no mapping"}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Dialog open={selectedItem !== null} onOpenChange={(open) => { if (!open) { setSelectedItem(null); setIssueDraft(null); } }}>
        <DialogContent className="kanban-dialog kanban-issue-dialog">
          {selectedItem && issueDraft && (
            <>
              <DialogHeader className="kanban-dialog-header">
                <span className="kanban-dialog-icon"><TypeIcon type={selectedItem.type} /></span>
                <DialogTitle>Issue details</DialogTitle>
                <DialogDescription>
                  #{selectedItem.number} · Synced from <a href={selectedItem.url} rel="noreferrer" target="_blank">GitHub issue</a>
                  {" · "}Updated {formatRelativeDate(selectedItem.updatedAt).toLowerCase()}
                </DialogDescription>
              </DialogHeader>
              <form className="kanban-issue-editor" onSubmit={(event) => void saveIssue(event)}>
                <p className="kanban-edit-sync-note">
                  Title and description save to GitHub. Type, priority, column, estimate, and due date are saved to this board.
                </p>
                {(selectedItem.workflow?.branchName || selectedItem.workflow?.pullRequestUrl) && (
                  <div className="kanban-issue-source-details">
                    {selectedItem.workflow.branchName && <code>{selectedItem.workflow.branchName}</code>}
                    {selectedItem.workflow.pullRequestUrl && (
                      <a href={selectedItem.workflow.pullRequestUrl} rel="noreferrer" target="_blank">
                        PR #{selectedItem.workflow.pullRequestNumber} · Open <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                )}
                <fieldset className="kanban-edit-fieldset">
                  <legend>Type</legend>
                  <div className="kanban-type-picker">
                    {typeOptions.map((type) => (
                      <button
                        aria-pressed={issueDraft.type === type}
                        className={`kanban-type-option${issueDraft.type === type ? " is-selected" : ""}`}
                        key={type}
                        onClick={() => setIssueDraft({ ...issueDraft, type })}
                        type="button"
                      >
                        <span><TypeIcon type={type} /></span>
                        <strong>{type}</strong>
                        <small>{type === "Issue" ? "A task or chore" : type === "Bug" ? "Something is broken" : "New functionality"}</small>
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="kanban-edit-field">
                  <span>Title</span>
                  <Input
                    maxLength={120}
                    onChange={(event) => setIssueDraft({ ...issueDraft, title: event.target.value })}
                    required
                    value={issueDraft.title}
                  />
                  <small>A short summary the team can scan. {issueDraft.title.length}/120</small>
                </label>
                <label className="kanban-edit-field">
                  <span>Description <small>(optional)</small></span>
                  <textarea
                    maxLength={50_000}
                    onChange={(event) => setIssueDraft({ ...issueDraft, description: event.target.value })}
                    rows={4}
                    value={issueDraft.description}
                  />
                </label>
                <fieldset className="kanban-edit-fieldset">
                  <legend>Priority</legend>
                  <div className="kanban-priority-picker">
                    {(["Urgent", "High", "Medium", "Low"] as const).map((priority) => (
                      <button
                        aria-pressed={issueDraft.priority === priority}
                        className={`kanban-priority-option is-${priority.toLowerCase()}${issueDraft.priority === priority ? " is-selected" : ""}`}
                        key={priority}
                        onClick={() => setIssueDraft({ ...issueDraft, priority })}
                        type="button"
                      >
                        {priority}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="kanban-edit-selects">
                  <label className="kanban-edit-field">
                    <span>Column</span>
                    <select
                      disabled={selectedItem.workflow?.status === "queued" || selectedItem.workflow?.status === "running"}
                      onChange={(event) => setIssueDraft({ ...issueDraft, status: event.target.value as BoardStatus })}
                      value={issueDraft.status}
                    >
                      {columns.map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
                    </select>
                    {(selectedItem.workflow?.status === "queued" || selectedItem.workflow?.status === "running") && (
                      <small>Column follows the active workflow.</small>
                    )}
                  </label>
                  <label className="kanban-edit-field">
                    <span>Estimate</span>
                    <select
                      onChange={(event) => setIssueDraft({ ...issueDraft, estimate: event.target.value })}
                      value={issueDraft.estimate}
                    >
                      <option value="">No estimate</option>
                      {["1", "2", "3", "5", "8"].map((estimate) => <option key={estimate} value={estimate}>{estimate} points</option>)}
                    </select>
                  </label>
                  <label className="kanban-edit-field">
                    <span>Due date</span>
                    <Input
                      onChange={(event) => setIssueDraft({ ...issueDraft, dueDate: event.target.value })}
                      type="date"
                      value={issueDraft.dueDate}
                    />
                  </label>
                </div>
                {issueSaveError && <p className="kanban-issue-save-error" role="alert">{issueSaveError}</p>}
                <div className="kanban-issue-editor-actions">
                  <button disabled={isSavingIssue} onClick={() => { setSelectedItem(null); setIssueDraft(null); }} type="button">
                    Cancel
                  </button>
                  <button className="is-save" disabled={isSavingIssue || !issueDraft.title.trim()} type="submit">
                    {isSavingIssue ? <LoaderCircle className="kanban-spin" size={14} /> : <Check size={14} />}
                    {isSavingIssue ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
              <div className="kanban-issue-context">
                <strong>Agent workflow</strong>
                {selectedItem.workflow ? (
                  <div className="kanban-workflow-status">
                    <span>
                      {selectedItem.workflow.status === "queued"
                        ? "Queued for Analyst"
                        : selectedItem.workflow.status === "running"
                          ? `${selectedItem.workflow.stage} in progress`
                          : selectedItem.workflow.status === "failed"
                            ? "Workflow failed"
                            : selectedItem.workflow.pullRequestUrl
                              ? "Pull request opened"
                              : "Analyst review complete"}
                    </span>
                    {selectedItem.workflow.pullRequestUrl && (
                      <a href={selectedItem.workflow.pullRequestUrl} rel="noreferrer" target="_blank">
                        PR #{selectedItem.workflow.pullRequestNumber} <ExternalLink size={12} />
                      </a>
                    )}
                    {selectedItem.workflow.branchName && <small>Branch: {selectedItem.workflow.branchName}</small>}
                    {selectedItem.workflow.error && <small className="kanban-workflow-error">{selectedItem.workflow.error}</small>}
                  </div>
                ) : <span>Not started</span>}
                <strong>Assignees</strong>
                <span>{selectedItem.assignees.length > 0 ? selectedItem.assignees.join(", ") : "Unassigned"}</span>
                <strong>Labels</strong>
                <div className="kanban-issue-labels">
                  {selectedItem.labels.length > 0
                    ? selectedItem.labels.map((label) => <span key={label}>{label}</span>)
                    : <span>No labels</span>}
                </div>
              </div>
              <section className="kanban-workflow-steps" aria-label="Agent workflow steps">
                <h3>Step-by-step workflow</h3>
                <ol>
                  {workflowSteps.map((step, index) => {
                    const workflow = selectedItem.workflow;
                    const currentIndex = workflow ? getWorkflowStepIndex(workflow.stage) : -1;
                    const isCompleted = workflow?.status === "completed"
                      ? Boolean(workflow.pullRequestUrl) || index === 0
                      : workflow?.status === "running" && currentIndex > index;
                    const isCurrent = workflow?.status === "queued"
                      ? index === 0
                      : (workflow?.status === "running" || workflow?.status === "failed") && currentIndex === index;
                    const isFailed = workflow?.status === "failed" && isCurrent;
                    const isSkipped = workflow?.status === "completed" && !workflow.pullRequestUrl && index > 0;
                    return (
                      <li
                        className={[
                          isCompleted ? "is-complete" : "",
                          isCurrent ? "is-current" : "",
                          isFailed ? "is-failed" : "",
                          isSkipped ? "is-skipped" : "",
                        ].filter(Boolean).join(" ")}
                        key={step.stage}
                      >
                        <span className="kanban-workflow-step-number">{isCompleted ? <Check size={12} /> : index + 1}</span>
                        <span>
                          <strong>{step.title}</strong>
                          <small>
                            {isFailed
                              ? "Stopped here; review the workflow error above."
                              : isCurrent && workflow?.status === "queued"
                                ? "Queued to start."
                                : isCurrent
                                  ? "In progress."
                                  : isSkipped
                                    ? "Skipped; no code changes were requested."
                                    : step.description}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
              {selectedItem.status === "todo" && selectedItem.workflow?.status !== "queued" && selectedItem.workflow?.status !== "running" && (
                <div className="kanban-workflow-trigger">
                  <label>
                    <span>Additional instructions for Analyst (optional)</span>
                    <textarea
                      maxLength={4_000}
                      onChange={(event) => setAdditionalInstructions(event.target.value)}
                      placeholder="Clarify scope, constraints, or implementation expectations…"
                      rows={3}
                      value={additionalInstructions}
                    />
                  </label>
                  <button
                    disabled={startingWorkflowIssue === selectedItem.number}
                    onClick={() => void startWorkflow(selectedItem)}
                    type="button"
                  >
                    {startingWorkflowIssue === selectedItem.number
                      ? <LoaderCircle className="kanban-spin" size={15} />
                      : <Sparkles size={15} />}
                    {startingWorkflowIssue === selectedItem.number ? "Starting workflow…" : selectedItem.workflow?.status === "failed" ? "Retry with Analyst" : "Run with Analyst"}
                  </button>
                </div>
              )}
              <div className="kanban-issue-links">
                <a className="kanban-open-issue" href={selectedItem.url} rel="noreferrer" target="_blank">
                  <Github size={15} /> Open issue on GitHub <ExternalLink size={13} />
                </a>
                <a className="kanban-open-issue" href={`${selectedItem.url}/edit`} rel="noreferrer" target="_blank">
                  <Pencil size={14} /> Edit issue <ExternalLink size={13} />
                </a>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
