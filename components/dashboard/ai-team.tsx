"use client";

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import {
  Activity,
  Bot,
  Check,
  Clock3,
  Code2,
  DollarSign,
  LoaderCircle,
  FlaskConical,
  Gauge,
  GitPullRequest,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  TestTube2,
  UserRound,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { defaultAgentConfigurations, openAiTools } from "@/lib/ai-agent-defaults";

type AgentStatus = "Idle";

type Agent = {
  id: string;
  name: string;
  title: string;
  avatar: string;
  color: string;
  status: AgentStatus;
  description: string;
  instructions: string;
  skills: string[];
  budget: number;
  spent: number;
  reserved: number;
  completedRuns: number;
  createdAt: string;
  updatedAt: string;
  activity: { id: string; title: string; detail: string; time: string; occurredAt: string; tone: string }[];
};

type AgentDraft = Pick<Agent, "description" | "instructions" | "skills" | "budget">;
type TrustScan = {
  id: string;
  agentKey: string;
  status: string;
  progress: number | null;
  score: number | null;
  report: unknown;
  error: string | null;
  evaluationRunId: string | null;
  createdAt: string;
  finishedAt: string | null;
};
type TrustScanResponse = { scans: TrustScan[]; refreshError?: string | null };
type TrustConnectionResponse = { connected: boolean; error?: string };

const availableSkills = [
  "Issue triage",
  "Repository analysis",
  "Codebase search",
  "Test strategy",
  "Security review",
  "Pull request review",
  "Regression testing",
  "Documentation",
];

const agentPresentation = {
  analyst: { avatar: "AN", color: "indigo" },
  developer: { avatar: "DV", color: "rose" },
  reviewer: { avatar: "RV", color: "sunshine" },
  tester: { avatar: "TS", color: "success" },
} as const;

const defaultAgents: Agent[] = defaultAgentConfigurations.map((agent) => ({
  id: agent.agentKey,
  name: agent.name,
  title: agent.title,
  ...agentPresentation[agent.agentKey],
  status: "Idle",
  description: agent.description,
  instructions: agent.instructions,
  skills: agent.skills,
  budget: agent.monthlyBudgetUsd,
  spent: 0,
  reserved: 0,
  completedRuns: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  activity: [],
}));

type AgentConfigurationResponse = {
  agents?: {
    agentKey: string;
    description: string;
    instructions: string;
    skills: string[];
    monthlyBudgetUsd: number;
    spentUsd: number;
    reservedUsd: number;
    completedRuns: number;
    createdAt: string;
    updatedAt: string;
    activity: Agent["activity"];
  }[];
  error?: string;
};

function isAgentConfigurationResponse(value: unknown): value is AgentConfigurationResponse {
  if (typeof value !== "object" || value === null || !("agents" in value) || !Array.isArray(value.agents)) {
    return false;
  }
  return value.agents.every(
    (agent) =>
      typeof agent === "object" &&
      agent !== null &&
      "agentKey" in agent &&
      typeof agent.agentKey === "string" &&
      "description" in agent &&
      typeof agent.description === "string" &&
      "instructions" in agent &&
      typeof agent.instructions === "string" &&
      "skills" in agent &&
      Array.isArray(agent.skills) &&
      "monthlyBudgetUsd" in agent &&
      typeof agent.monthlyBudgetUsd === "number" &&
      "spentUsd" in agent &&
      typeof agent.spentUsd === "number" &&
      "reservedUsd" in agent &&
      typeof agent.reservedUsd === "number" &&
      "completedRuns" in agent &&
      typeof agent.completedRuns === "number" &&
      "createdAt" in agent &&
      typeof agent.createdAt === "string" &&
      "updatedAt" in agent &&
      typeof agent.updatedAt === "string" &&
      "activity" in agent &&
      Array.isArray(agent.activity),
  );
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(value);
}

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown";
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSeconds < 60) return "just now";
  if (elapsedSeconds < 3600) {
    const minutes = Math.floor(elapsedSeconds / 60);
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  }
  if (elapsedSeconds < 86_400) {
    const hours = Math.floor(elapsedSeconds / 3600);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  const days = Math.floor(elapsedSeconds / 86_400);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function isTrustScanResponse(value: unknown): value is TrustScanResponse {
  if (typeof value !== "object" || value === null || !("scans" in value) || !Array.isArray(value.scans)) {
    return false;
  }
  if ("refreshError" in value && value.refreshError !== null && typeof value.refreshError !== "string") {
    return false;
  }
  return value.scans.every(
    (scan) =>
      typeof scan === "object" &&
      scan !== null &&
      "id" in scan &&
      typeof scan.id === "string" &&
      "agentKey" in scan &&
      typeof scan.agentKey === "string" &&
      "status" in scan &&
      typeof scan.status === "string" &&
      "progress" in scan &&
      (typeof scan.progress === "number" || scan.progress === null) &&
      "score" in scan &&
      (typeof scan.score === "number" || scan.score === null) &&
      "report" in scan &&
      "error" in scan &&
      (typeof scan.error === "string" || scan.error === null) &&
      "evaluationRunId" in scan &&
      (typeof scan.evaluationRunId === "string" || scan.evaluationRunId === null) &&
      "createdAt" in scan &&
      typeof scan.createdAt === "string" &&
      "finishedAt" in scan &&
      (typeof scan.finishedAt === "string" || scan.finishedAt === null),
  );
}

export function AiTeam({ workspaceId, workspaceName }: { workspaceId: string; workspaceName: string }) {
  const [agents, setAgents] = useState(defaultAgents);
  const [isLoadingAgents, setIsLoadingAgents] = useState(true);
  const [pageError, setPageError] = useState("");
  const [trustScanError, setTrustScanError] = useState("");
  const [trustScans, setTrustScans] = useState<TrustScan[]>([]);
  const [trustConnected, setTrustConnected] = useState(false);
  const [trustApiKey, setTrustApiKey] = useState("");
  const [isSavingTrust, setIsSavingTrust] = useState(false);
  const [trustConnectionMessage, setTrustConnectionMessage] = useState("");
  const [startingScanAgentId, setStartingScanAgentId] = useState<string | null>(null);
  const [reportAgentId, setReportAgentId] = useState<string | null>(null);
  const [configuredAgentId, setConfiguredAgentId] = useState<string | null>(null);
  const [activityAgentId, setActivityAgentId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [runningAgentId, setRunningAgentId] = useState<string | null>(null);
  const [runPrompt, setRunPrompt] = useState("");
  const [runOutput, setRunOutput] = useState("");
  const [runError, setRunError] = useState("");
  const [isRunning, setIsRunning] = useState(false);

  const configuredAgent = agents.find((agent) => agent.id === configuredAgentId) ?? null;
  const activityAgent = agents.find((agent) => agent.id === activityAgentId) ?? null;
  const reportAgent = agents.find((agent) => agent.id === reportAgentId) ?? null;
  const latestScanByAgent = useMemo(
    () => new Map(trustScans.map((scan) => [scan.agentKey, scan])),
    [trustScans],
  );
  const scoredAgents = trustScans.filter((scan) => scan.status === "completed" && scan.score !== null);
  const scanScore =
    scoredAgents.length > 0
      ? Math.round(scoredAgents.reduce((total, scan) => total + (scan.score ?? 0), 0) / scoredAgents.length)
      : null;
  const lastTrustScan = trustScans.reduce<TrustScan | null>(
    (latest, scan) => !latest || scan.createdAt > latest.createdAt ? scan : latest,
    null,
  );
  const monthlySpend = agents.reduce((total, agent) => total + agent.spent + agent.reserved, 0);
  const monthlyBudget = agents.reduce((total, agent) => total + agent.budget, 0);
  const activeAgents = isRunning ? 1 : 0;
  const spendPercent =
    monthlyBudget > 0 ? Math.min(100, (monthlySpend / monthlyBudget) * 100) : monthlySpend > 0 ? 100 : 0;

  const spendingBreakdown = useMemo(
    () => [...agents].sort((a, b) => b.spent + b.reserved - a.spent - a.reserved),
    [agents],
  );
  const activityTimeline = useMemo(() => {
    if (!activityAgent) return [];

    const events: {
      id: string;
      title: string;
      detail: string;
      occurredAt: string;
      tone: string;
    }[] = activityAgent.activity.map((item) => ({
      id: item.id,
      title: item.title,
      detail: item.detail,
      occurredAt: item.occurredAt,
      tone: item.tone,
    }));

    if (new Date(activityAgent.updatedAt).getTime() - new Date(activityAgent.createdAt).getTime() > 1000) {
      events.push({
        id: "configuration-updated",
        title: "Configuration updated",
        detail: `Changed instructions, skills, or budget (${formatCurrency(activityAgent.budget)}/month).`,
        occurredAt: activityAgent.updatedAt,
        tone: "indigo",
      });
    }

    events.push({
      id: "joined-team",
      title: `${activityAgent.name} joined the team`,
      detail: "Configured with the default instructions, skills and budget.",
      occurredAt: activityAgent.createdAt,
      tone: "success",
    });

    return events.sort(
      (left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime(),
    );
  }, [activityAgent]);
  const activityLastActive = activityAgent
    ? formatRelativeTime(
        [activityAgent.createdAt, activityAgent.updatedAt, ...activityAgent.activity.map((item) => item.occurredAt)]
          .sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0],
      )
    : "";

  useEffect(() => {
    let active = true;
    async function loadAgents() {
      try {
        const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agents`, {
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Agent budgets could not be loaded.",
          );
        }
        if (!isAgentConfigurationResponse(payload)) {
          throw new Error("The agent configuration response is invalid.");
        }
        if (!active) return;
        const configurations = new Map(payload.agents?.map((agent) => [agent.agentKey, agent]));
        const loadedAgents = defaultAgents.map((agent) => {
          const config = configurations.get(agent.id);
          return config
            ? {
                ...agent,
                description: config.description,
                instructions: config.instructions,
                skills: config.skills,
                budget: config.monthlyBudgetUsd,
                spent: config.spentUsd,
                reserved: config.reservedUsd,
                completedRuns: config.completedRuns,
                createdAt: config.createdAt,
                updatedAt: config.updatedAt,
                activity: config.activity,
              }
            : agent;
        });
        setAgents(loadedAgents);
        const connectionResponse = await fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/switch-trust`,
          { cache: "no-store" },
        );
        const connectionPayload: unknown = await connectionResponse.json();
        if (
          !connectionResponse.ok ||
          typeof connectionPayload !== "object" ||
          connectionPayload === null ||
          !("connected" in connectionPayload) ||
          typeof connectionPayload.connected !== "boolean"
        ) {
          throw new Error(
            typeof connectionPayload === "object" &&
            connectionPayload !== null &&
            "error" in connectionPayload &&
            typeof connectionPayload.error === "string"
              ? connectionPayload.error
              : "Switch Trust connection status could not be loaded.",
          );
        }
        setTrustConnected(connectionPayload.connected);
        const scanResponse = await fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/trust-scan`,
          { cache: "no-store" },
        );
        const scanPayload: unknown = await scanResponse.json();
        if (!scanResponse.ok || !isTrustScanResponse(scanPayload)) {
          throw new Error(
            typeof scanPayload === "object" &&
            scanPayload !== null &&
            "error" in scanPayload &&
            typeof scanPayload.error === "string"
              ? scanPayload.error
              : "Switch Trust scan history could not be loaded.",
          );
        }
        setTrustScans(scanPayload.scans);
        setTrustScanError(scanPayload.refreshError ?? "");
        setPageError("");
      } catch (error) {
        if (active) {
          setPageError(error instanceof Error ? error.message : "Agent budgets could not be loaded.");
        }
      } finally {
        if (active) setIsLoadingAgents(false);
      }
    }

    void loadAgents();
    return () => {
      active = false;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!trustScans.some((scan) => scan.status === "queued" || scan.status === "running")) return;
    const intervalId = window.setInterval(async () => {
      try {
        const response = await fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/trust-scan`,
          { cache: "no-store" },
        );
        const payload: unknown = await response.json();
        if (!response.ok || !isTrustScanResponse(payload)) {
          throw new Error("Switch Trust scan status could not be refreshed.");
        }
        setTrustScans(payload.scans);
        setTrustScanError(payload.refreshError ?? "");
      } catch (error) {
        setTrustScanError(error instanceof Error ? error.message : "Switch Trust scan status could not be refreshed.");
      }
    }, 5_000);
    return () => window.clearInterval(intervalId);
  }, [trustScans, workspaceId]);

  async function refreshTrustScans() {
    const response = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/trust-scan`,
      { cache: "no-store" },
    );
    const payload: unknown = await response.json();
    if (!response.ok || !isTrustScanResponse(payload)) {
      throw new Error(
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "Switch Trust scan history could not be loaded.",
      );
    }
    setTrustScans(payload.scans);
    setTrustScanError(payload.refreshError ?? "");
  }

  async function startSwitchScan(agent: Agent) {
    setStartingScanAgentId(agent.id);
    setTrustScanError("");
    try {
      const response = await fetch(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/${encodeURIComponent(agent.id)}/trust-scan`,
        { method: "POST" },
      );
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : `${agent.name} could not be scanned.`,
        );
      }
      await refreshTrustScans();
    } catch (error) {
      setTrustScanError(error instanceof Error ? error.message : `${agent.name} could not be scanned.`);
    } finally {
      setStartingScanAgentId(null);
    }
  }

  async function queueAllTrustScans() {
    const activeScans = new Set(
      trustScans
        .filter((scan) => scan.status === "queued" || scan.status === "running")
        .map((scan) => scan.agentKey),
    );
    let queuedCount = 0;
    const errors: string[] = [];

    for (const agent of agents) {
      if (activeScans.has(agent.id)) continue;
      setStartingScanAgentId(agent.id);
      try {
        const response = await fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/${encodeURIComponent(agent.id)}/trust-scan`,
          { method: "POST" },
        );
        const payload: unknown = await response.json();
        if (!response.ok) {
          errors.push(
            typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
              ? `${agent.name}: ${payload.error}`
              : `${agent.name}: scan could not be queued.`,
          );
        } else {
          queuedCount += 1;
        }
      } catch (error) {
        errors.push(`${agent.name}: ${error instanceof Error ? error.message : "scan could not be queued."}`);
      }
    }

    await refreshTrustScans();
    return { queuedCount, skippedCount: activeScans.size, errors };
  }

  function reportTrustScanQueue(result: Awaited<ReturnType<typeof queueAllTrustScans>>) {
    setTrustConnectionMessage(
      `${result.queuedCount} agent ${result.queuedCount === 1 ? "scan" : "scans"} queued` +
        (result.skippedCount > 0 ? `; ${result.skippedCount} already running` : "") +
        ".",
    );
    if (result.errors.length > 0) setTrustScanError(result.errors.join(" "));
  }

  async function scanAllTrustAgain() {
    if (!trustConnected) {
      setTrustScanError("Connect Switch Trust before scanning agents.");
      return;
    }

    setIsSavingTrust(true);
    setTrustScanError("");
    setTrustConnectionMessage("");
    try {
      const result = await queueAllTrustScans();
      reportTrustScanQueue(result);
    } catch (error) {
      setTrustScanError(error instanceof Error ? error.message : "Switch Trust scans could not be queued.");
    } finally {
      setStartingScanAgentId(null);
      setIsSavingTrust(false);
    }
  }

  async function saveAndScanTrust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const apiKey = trustApiKey.trim();
    if (!apiKey && !trustConnected) {
      setTrustScanError("Enter your Switch Trust API key to connect.");
      return;
    }

    setIsSavingTrust(true);
    setTrustScanError("");
    setTrustConnectionMessage("");
    try {
      if (apiKey) {
        const response = await fetch(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/switch-trust`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ apiKey }),
          },
        );
        const payload: unknown = await response.json();
        if (
          !response.ok ||
          typeof payload !== "object" ||
          payload === null ||
          !("connected" in payload) ||
          payload.connected !== true
        ) {
          throw new Error(
            typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Switch Trust could not be connected.",
          );
        }
        setTrustConnected(true);
        setTrustApiKey("");
      }

      reportTrustScanQueue(await queueAllTrustScans());
    } catch (error) {
      setTrustScanError(error instanceof Error ? error.message : "Switch Trust could not be connected.");
    } finally {
      setStartingScanAgentId(null);
      setIsSavingTrust(false);
    }
  }

  function openConfiguration(agent: Agent) {
    setDraft({
      description: agent.description,
      instructions: agent.instructions,
      skills: [...agent.skills],
      budget: agent.budget,
    });
    setConfiguredAgentId(agent.id);
  }

  async function saveConfiguration() {
    if (!configuredAgent || !draft) return;
    setIsSaving(true);
    setPageError("");
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agents`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentKey: configuredAgent.id,
          description: draft.description,
          instructions: draft.instructions,
          skills: draft.skills,
          monthlyBudgetUsd: draft.budget,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Agent configuration could not be saved.",
        );
      }

      const updatedAgents = agents.map((agent) =>
        agent.id === configuredAgent.id
          ? { ...agent, ...draft, updatedAt: new Date().toISOString() }
          : agent,
      );
      setAgents(updatedAgents);
      setConfiguredAgentId(null);
      setDraft(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Agent configuration could not be saved.");
    } finally {
      setIsSaving(false);
    }
  }

  function openRunDialog(agent: Agent) {
    setRunningAgentId(agent.id);
    setRunPrompt("");
    setRunOutput("");
    setRunError("");
  }

  async function runAgent() {
    if (!runningAgentId || !runPrompt.trim()) return;
    setIsRunning(true);
    setRunError("");
    setRunOutput("");
    try {
      const response = await fetch(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/${encodeURIComponent(runningAgentId)}/run`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: runPrompt }),
        },
      );
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "The agent could not complete this run.";
        throw new Error(message);
      }
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("output" in payload) ||
        typeof payload.output !== "string" ||
        !("costUsd" in payload) ||
        typeof payload.costUsd !== "number"
      ) {
        throw new Error("The agent returned an invalid run response.");
      }
      setRunOutput(payload.output);
      const refreshResponse = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agents`, {
        cache: "no-store",
      });
      const refreshPayload: unknown = await refreshResponse.json();
      if (!refreshResponse.ok || !isAgentConfigurationResponse(refreshPayload)) {
        throw new Error("The run completed, but updated budget usage could not be loaded.");
      }
      const configurations = new Map(refreshPayload.agents?.map((agent) => [agent.agentKey, agent]));
      setAgents((current) =>
        current.map((agent) => {
          const config = configurations.get(agent.id);
          return config
            ? {
                ...agent,
                description: config.description,
                instructions: config.instructions,
                skills: config.skills,
                budget: config.monthlyBudgetUsd,
                spent: config.spentUsd,
                reserved: config.reservedUsd,
                completedRuns: config.completedRuns,
                createdAt: config.createdAt,
                updatedAt: config.updatedAt,
                activity: config.activity,
              }
            : agent;
        }),
      );
    } catch (error) {
      setRunError(error instanceof Error ? error.message : "The agent could not complete this run.");
      if (error instanceof Error && error.message.includes("remaining monthly budget")) {
        try {
          const refreshResponse = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/agents`, {
            cache: "no-store",
          });
          const refreshPayload: unknown = await refreshResponse.json();
          if (refreshResponse.ok && isAgentConfigurationResponse(refreshPayload)) {
            const configurations = new Map(refreshPayload.agents?.map((agent) => [agent.agentKey, agent]));
            setAgents((current) =>
              current.map((agent) => {
                const config = configurations.get(agent.id);
                return config ? { ...agent, spent: config.spentUsd, reserved: config.reservedUsd } : agent;
              }),
            );
          }
        } catch (refreshError) {
          console.error("Could not refresh the budget after a rejected run.", refreshError);
        }
      }
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <section className="ai-team-page" aria-label={`${workspaceName} AI team`}>
      <div className="dashboard-page-heading ai-team-heading">
        <div>
          <span className="workspace-kicker">{workspaceName.toUpperCase()} · YOUR AI WORKFORCE</span>
          <h1>AI Team</h1>
          <p>Set up specialized teammates, review their budgets, and tune how they work.</p>
        </div>
        <span className="ai-team-preview-badge"><ShieldCheck size={13} /> Workspace budgets enforced</span>
      </div>

      <div className="ai-team-notice" role="note">
        <Bot size={17} />
        <p><strong>Monthly budgets are enforced before every OpenAI run.</strong> Usage and agent settings are stored for this workspace. Configure the server’s OpenAI model, key, and token pricing to enable runs. If a provider response is lost, its reservation stays held to avoid untracked spend.</p>
      </div>
      {pageError && <p className="ai-team-page-error" role="alert">{pageError}</p>}

      <section className="ai-team-stats" aria-label="Agent team statistics">
        <article className="ai-team-stat-card">
          <span className="ai-team-stat-icon is-indigo"><Bot size={19} /></span>
          <div><span>Active Agents</span><strong>{activeAgents}<small> / {agents.length}</small></strong><p>Live runs in this session</p></div>
          <span className="ai-team-stat-tag">Now</span>
        </article>
        <article className="ai-team-stat-card">
          <span className="ai-team-stat-icon is-success"><ShieldCheck size={19} /></span>
          <div><span>Switch Trust Score</span><strong>{scanScore ?? "—"}<small>{scanScore === null ? "" : " / 100"}</small></strong><p>{scoredAgents.length} of {agents.length} agents evaluated</p></div>
          <span className="ai-team-stat-tag">On demand</span>
        </article>
        <article className="ai-team-stat-card">
          <span className="ai-team-stat-icon is-coral"><DollarSign size={19} /></span>
          <div><span>Monthly Spending</span><strong>{formatCurrency(monthlySpend)}</strong><p>Actual + reserved · {formatCurrency(monthlyBudget)} total budget</p></div>
          <span className="ai-team-stat-tag">USD · UTC month</span>
        </article>
      </section>

      <section className="ai-team-connect-panel" aria-label="Connect SwitchAgent Trust">
        <div className="ai-team-connect-copy">
          <span className="ai-team-panel-icon"><ShieldCheck size={18} /></span>
          <div>
            <span className="workspace-kicker">AGENT SAFETY</span>
            <h2>Connect SwitchAgent Trust</h2>
            <p>Add your API key and SwitchAgent tests each agent with hostile prompts, then gives it a trust score. Scans run in the background, and you can run one again whenever you change an agent.</p>
          </div>
        </div>
        <form className="ai-team-connect-form" onSubmit={(event) => void saveAndScanTrust(event)}>
          <label htmlFor="switch-trust-api-key">API key</label>
          <div className="ai-team-connect-input-row">
            <input
              autoComplete="new-password"
              id="switch-trust-api-key"
              onChange={(event) => setTrustApiKey(event.target.value)}
              placeholder={trustConnected ? "Connected · enter a new key to replace" : "sk_..."}
              type="password"
              value={trustApiKey}
            />
            <button disabled={isLoadingAgents || isSavingTrust} type="submit">
              {isSavingTrust
                ? <LoaderCircle className="kanban-spin" size={15} />
                : trustConnected
                  ? <ScanLine size={15} />
                  : <ShieldCheck size={15} />}
              {isSavingTrust ? "Saving and scanning…" : "Save and scan"}
            </button>
          </div>
          <p className="ai-team-connect-help">
            Create a key in SwitchAgent Trust under Settings → API keys. It&apos;s stored encrypted and only used by the server.
            Set <code>NEXT_PUBLIC_APP_URL</code> to a public HTTPS URL, such as a tunnel to your dev server, so SwitchAgent can reach this app. Agent/evaluation mappings and CloudHike job credentials must also be configured on the server.
          </p>
          {trustConnected && (
            <p className="ai-team-connect-status"><Check size={14} /> SwitchAgent Trust is connected.</p>
          )}
          {trustConnectionMessage && (
            <p className="ai-team-connect-status" role="status">{trustConnectionMessage} Results update in the background.</p>
          )}
        </form>
      </section>

      <section className="ai-team-trust-panel" aria-label="Trust score and spending details">
        <div className="ai-team-trust-copy">
          <span className="ai-team-panel-icon"><Gauge size={18} /></span>
          <div>
            <span className="workspace-kicker">SWITCH TRUST · AGENT EVALUATIONS</span>
            <h2>Trust &amp; ROI</h2>
            <p>Run assigned Switch Trust evaluations for one or all agents. Results are processed in the background.</p>
            <div className="ai-team-trust-meta">
              <small><Clock3 size={12} /> Last scan: {lastTrustScan ? formatRelativeTime(lastTrustScan.createdAt) : "Not scanned yet"}</small>
              <button
                className="ai-team-scan-button"
                disabled={isLoadingAgents || isSavingTrust || !trustConnected}
                onClick={() => void scanAllTrustAgain()}
                title={trustConnected ? "Queue Switch Trust scans for all agents" : "Connect Switch Trust before scanning"}
                type="button"
              >
                {isSavingTrust ? <LoaderCircle className="kanban-spin" size={13} /> : <ScanLine size={13} />}
                {isSavingTrust ? "Scanning…" : "Scan Again"}
              </button>
            </div>
          </div>
        </div>
        <div className="ai-team-trust-meter" aria-label={scanScore === null ? "No Switch Trust scores yet" : `Average Switch Trust health ${scanScore} out of 100`}>
          <div className="ai-team-trust-ring" style={{ "--trust-score": `${scanScore ?? 0}%` } as CSSProperties}>
            <strong>{scanScore ?? "—"}<small>{scanScore === null ? "" : "/100"}</small></strong>
          </div>
          <span>{scanScore === null ? "No results yet" : "Average agent health"}</span>
        </div>
        <div className="ai-team-spend-panel">
          <div className="ai-team-spend-heading"><span><DollarSign size={15} /> Local ROI · spending details</span><small>UTC calendar month</small></div>
          <div className="ai-team-spend-total"><strong>{formatCurrency(monthlySpend)}</strong><span>of {formatCurrency(monthlyBudget)} budget</span></div>
          <div className="ai-team-spend-track" aria-label={`${Math.round(spendPercent)} percent of monthly budget used`}>
            <span style={{ width: `${spendPercent}%` }} />
          </div>
          <ul className="ai-team-spend-list">
            {spendingBreakdown.map((agent) => (
              <li key={agent.id}>
                <span className={`ai-team-mini-avatar is-${agent.color}`}>{agent.avatar}</span>
                <span>{agent.name}</span>
                <strong>{formatCurrency(agent.spent + agent.reserved)} <small>/ {formatCurrency(agent.budget)}</small></strong>
              </li>
            ))}
          </ul>
          <p className="ai-team-roi-source">Local token costs are tracked here. Switch ROI costs appear when model traffic is reported to Switch Trust.</p>
        </div>
      </section>
      {trustScanError && <p className="ai-team-page-error" role="alert">{trustScanError}</p>}

      <div className="ai-team-section-heading">
        <div><span className="workspace-kicker">SPECIALISTS</span><h2>Your agents</h2><p>Each agent has a focused role, its own budget, and a tailored instruction set.</p></div>
        <span className="ai-team-count">{isLoadingAgents ? "Loading budgets…" : `${agents.length} agents · persisted`}</span>
      </div>

      <div className="ai-team-agent-grid">
        {agents.map((agent) => {
          const usedBudget = agent.spent + agent.reserved;
          const budgetPercent = agent.budget > 0
            ? Math.min(100, (usedBudget / agent.budget) * 100)
            : usedBudget > 0 ? 100 : 0;
          const budgetRemaining = Math.max(0, agent.budget - usedBudget);
          const trustScan = latestScanByAgent.get(agent.id) ?? null;
          const isTrustScanRunning = trustScan?.status === "queued" || trustScan?.status === "running";
          const RoleIcon = agent.id === "analyst"
            ? Search
            : agent.id === "developer"
              ? Code2
              : agent.id === "reviewer"
                ? GitPullRequest
                : TestTube2;
          return (
            <article className="ai-agent-card" key={agent.id}>
              <div className="ai-agent-card-content">
                <div className="ai-agent-card-top">
                  <span className={`ai-agent-avatar is-${agent.color}`}><RoleIcon size={20} /><span>{agent.avatar}</span></span>
                  <span className="ai-agent-status"><i />{runningAgentId === agent.id && isRunning ? "Working" : agent.status}</span>
                </div>
                <div className="ai-agent-title"><div><h3>{agent.name}</h3><span>{agent.title}</span></div><Sparkles size={16} /></div>
                <p className="ai-agent-description">{agent.description}</p>
                <div className="ai-agent-budget">
                  <div><strong>Monthly budget</strong><span>{formatCurrency(usedBudget)} <small>of {formatCurrency(agent.budget)}</small></span></div>
                  <div className="ai-agent-budget-track" aria-label={`${Math.round(budgetPercent)} percent of budget used`}><span style={{ width: `${budgetPercent}%` }} /></div>
                  <small className={`ai-agent-budget-caption${budgetRemaining === 0 ? " is-exhausted" : budgetPercent >= 80 ? " is-near-limit" : ""}`}>
                    {budgetRemaining === 0 ? "Monthly budget reached" : `${formatCurrency(budgetRemaining)} remaining`}
                    {agent.reserved > 0 ? ` · ${formatCurrency(agent.reserved)} reserved` : ""}
                  </small>
                </div>
                <div className="ai-agent-skills">
                  {agent.skills.slice(0, 3).map((skill) => <span key={skill}>{skill}</span>)}
                  {agent.skills.length > 3 && <span>+{agent.skills.length - 3}</span>}
                </div>
                <div className="ai-agent-tools" aria-label={`${agent.name} default OpenAI tool catalog`}>
                  {openAiTools.map((tool) => <span className="ai-agent-tool-chip" key={tool}>{tool}</span>)}
                </div>
              </div>
                <div className="ai-agent-trust-result" aria-live="polite">
                  <span><ShieldCheck size={13} /> Switch Trust</span>
                  {isTrustScanRunning
                    ? <span>{trustScan?.status === "queued" ? "Queued" : `Scanning${trustScan?.progress === null ? "" : ` · ${Math.round(trustScan?.progress ?? 0)}%`}`}</span>
                    : trustScan?.status === "completed" && trustScan.score !== null
                      ? <span>Trust score <strong>{Math.round(trustScan.score)}/100</strong></span>
                      : trustScan?.status === "failed"
                        ? <span className="is-error">Scan failed</span>
                        : <span>Not scanned</span>}
                </div>
                <div className="ai-agent-actions">
                  <button className="ai-agent-run-button" disabled={budgetRemaining <= 0 || isLoadingAgents} onClick={() => openRunDialog(agent)} type="button"><Bot size={14} /> Run</button>
                  <button className="ai-agent-configure-button" onClick={() => openConfiguration(agent)} type="button"><Sparkles size={14} /> Configure</button>
                  <button className="ai-agent-activity-button" onClick={() => setActivityAgentId(agent.id)} type="button"><Activity size={14} /> View activity</button>
                  <button
                    className="ai-agent-trust-scan-button"
                    disabled={isLoadingAgents || isSavingTrust || isTrustScanRunning || startingScanAgentId === agent.id}
                    onClick={() => void startSwitchScan(agent)}
                    type="button"
                  >
                    {startingScanAgentId === agent.id ? <LoaderCircle className="kanban-spin" size={14} /> : <ScanLine size={14} />}
                    {startingScanAgentId === agent.id ? "Queuing…" : isTrustScanRunning ? "Scanning…" : "SwitchAgent Scan"}
                  </button>
                </div>
                {trustScan?.status === "completed" && (
                  <button className="ai-agent-trust-report-button" onClick={() => setReportAgentId(agent.id)} type="button">
                    View latest Trust report
                  </button>
                )}
                {trustScan?.status === "failed" && trustScan.error && (
                  <p className="ai-agent-trust-error" role="status">{trustScan.error}</p>
                )}
                <p className="ai-agent-preview-note">OpenAI token usage · USD calendar month</p>
            </article>
          );
        })}
      </div>

      <section className="ai-office-placeholder" aria-labelledby="ai-office-title">
        <div className="ai-office-art" aria-hidden="true"><span><Bot size={27} /></span><i /><i /><i /></div>
        <div className="ai-office-copy">
          <span className="workspace-kicker">COMING SOON</span>
          <h2 id="ai-office-title">Live Agent Office Workspace</h2>
          <p>A shared live view of agent runs, handoffs, and collaboration will be built here next.</p>
        </div>
        <span className="ai-office-coming-soon"><FlaskConical size={14} /> Under construction</span>
      </section>

      <Dialog open={configuredAgent !== null} onOpenChange={(open) => { if (!open) { setConfiguredAgentId(null); setDraft(null); } }}>
        <DialogContent className="ai-agent-config-dialog">
          {configuredAgent && draft && (
            <>
              <DialogHeader className="ai-agent-dialog-header">
                <span className={`ai-agent-avatar is-${configuredAgent.color}`}><Bot size={20} /><span>{configuredAgent.avatar}</span></span>
                <div><DialogTitle>Configure {configuredAgent.name}</DialogTitle><DialogDescription>Customize this agent’s role, skills, and monthly budget.</DialogDescription></div>
              </DialogHeader>
              <div className="ai-agent-config-body">
                <label className="ai-agent-field"><span>Agent description</span><textarea rows={2} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
                <label className="ai-agent-field"><span>Instructions</span><textarea className="is-instructions" rows={8} value={draft.instructions} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} /><small>Role-specific default instructions are included. Keep instructions specific and verifiable.</small></label>
                <fieldset className="ai-agent-field ai-agent-skill-field"><legend>Attached skills</legend><div className="ai-agent-skill-options">{availableSkills.map((skill) => {
                  const attached = draft.skills.includes(skill);
                  return <button aria-pressed={attached} className={attached ? "is-attached" : ""} key={skill} onClick={() => setDraft({ ...draft, skills: attached ? draft.skills.filter((item) => item !== skill) : [...draft.skills, skill] })} type="button">{attached ? <Check size={12} /> : <Sparkles size={12} />}{skill}</button>;
                })}</div></fieldset>
                <div className="ai-agent-field"><span className="ai-agent-field-label">Default OpenAI tools</span><div className="ai-agent-tool-options">{openAiTools.map((tool) => <span className="ai-agent-tool-chip" key={tool}><Check size={11} />{tool}</span>)}</div><small>These chips show the default tool catalog. This app’s run endpoint currently supports text responses only; tool execution needs additional runtime setup.</small></div>
                <label className="ai-agent-field ai-agent-budget-input"><span>Monthly budget (USD)</span><div><span>$</span><input min="0" step="1" type="number" value={draft.budget} onChange={(event) => setDraft({ ...draft, budget: Math.max(0, Number(event.target.value)) })} /></div></label>
              </div>
              <DialogFooter className="ai-agent-dialog-footer">
                <button className="ai-agent-cancel-button" onClick={() => { setConfiguredAgentId(null); setDraft(null); }} type="button">Cancel</button>
                <button className="ai-agent-save-button" disabled={isSaving || !draft.description.trim() || !draft.instructions.trim()} onClick={() => void saveConfiguration()} type="button">{isSaving ? <LoaderCircle className="kanban-spin" size={15} /> : <Check size={15} />}{isSaving ? "Saving…" : "Save configuration"}</button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={runningAgentId !== null} onOpenChange={(open) => { if (!open && !isRunning) setRunningAgentId(null); }}>
        <DialogContent className="ai-agent-run-dialog">
          <DialogHeader>
            <DialogTitle>Run {agents.find((agent) => agent.id === runningAgentId)?.name ?? "agent"}</DialogTitle>
            <DialogDescription>Each run reserves budget before calling OpenAI and records the actual token cost afterward.</DialogDescription>
          </DialogHeader>
          <label className="ai-agent-field"><span>Task for this agent</span><textarea rows={5} maxLength={8000} placeholder="Describe the task you want the agent to work on…" value={runPrompt} onChange={(event) => setRunPrompt(event.target.value)} /><small>Up to 8,000 characters · Output is limited to 1,024 tokens per run.</small></label>
          {runError && <p className="ai-agent-run-error" role="alert">{runError}</p>}
          {runOutput && <div className="ai-agent-run-output"><strong>Agent response</strong><pre>{runOutput}</pre></div>}
          <DialogFooter className="ai-agent-dialog-footer">
            <button className="ai-agent-cancel-button" disabled={isRunning} onClick={() => setRunningAgentId(null)} type="button">Close</button>
            <button className="ai-agent-save-button" disabled={isRunning || !runPrompt.trim()} onClick={() => void runAgent()} type="button">{isRunning ? <LoaderCircle className="kanban-spin" size={15} /> : <Bot size={15} />}{isRunning ? "Running…" : "Run agent"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reportAgent !== null} onOpenChange={(open) => { if (!open) setReportAgentId(null); }}>
        <DialogContent className="ai-agent-trust-report-dialog">
          {reportAgent && (
            <>
              <DialogHeader>
                <DialogTitle>{reportAgent.name} · Switch Trust report</DialogTitle>
                <DialogDescription>
                  One assigned evaluation · Score {latestScanByAgent.get(reportAgent.id)?.score ?? "—"}/100
                </DialogDescription>
              </DialogHeader>
              <pre>{JSON.stringify(latestScanByAgent.get(reportAgent.id)?.report ?? {}, null, 2)}</pre>
              <DialogFooter className="ai-agent-dialog-footer">
                <button className="ai-agent-cancel-button" onClick={() => setReportAgentId(null)} type="button">Close report</button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Sheet open={activityAgent !== null} onOpenChange={(open) => { if (!open) setActivityAgentId(null); }}>
        <SheetContent className="ai-agent-activity-drawer" side="right">
          {activityAgent && (
            <>
              <SheetHeader className="ai-agent-activity-header">
                <span className={`ai-agent-avatar is-${activityAgent.color}`}><Bot size={20} /><span>{activityAgent.avatar}</span></span>
                <div>
                  <SheetTitle>{activityAgent.name} activity</SheetTitle>
                  <SheetDescription>Everything {activityAgent.name} did, newest first.</SheetDescription>
                  <span className="ai-agent-activity-status"><i />{runningAgentId === activityAgent.id && isRunning ? "Working" : "Idle"}</span>
                </div>
              </SheetHeader>
              <p className="ai-agent-activity-last-active"><Clock3 size={13} />Last active {activityLastActive}</p>
              <div className="ai-agent-activity-stats" aria-label={`${activityAgent.name} usage summary`}>
                <div><span>Spent</span><strong>{formatCurrency(activityAgent.spent)}</strong></div>
                <div><span>Runs</span><strong>{activityAgent.completedRuns}</strong></div>
                <div>
                  <span>Budget used</span>
                  <strong>{activityAgent.budget > 0
                    ? `${Math.min(100, Math.round(((activityAgent.spent + activityAgent.reserved) / activityAgent.budget) * 100))}%`
                    : activityAgent.spent + activityAgent.reserved > 0 ? "100%" : "0%"}</strong>
                </div>
              </div>
              <div className="ai-agent-activity-note"><Activity size={14} /> Spent and budget usage reflect this month’s actual and reserved token usage.</div>
              <ol className="ai-agent-activity-list">
                {activityTimeline.map((item) => (
                  <li key={item.id}>
                    <span className={`ai-agent-activity-marker is-${item.tone}`}><Sparkles size={13} /></span>
                    <div><strong>{item.title}</strong><p>{item.detail}</p><time>{formatRelativeTime(item.occurredAt)}</time></div>
                  </li>
                ))}
              </ol>
              {activityAgent.completedRuns === 0 && (
                <div className="ai-agent-activity-empty">
                  <UserRound size={17} />
                  <div>
                    <strong>No runs yet</strong>
                    <span>{activityAgent.name} hasn’t worked on a task yet. Runs will appear here after the agent completes work.</span>
                  </div>
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
