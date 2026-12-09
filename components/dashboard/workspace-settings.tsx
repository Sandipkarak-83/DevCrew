"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, LoaderCircle, Settings2 } from "lucide-react";

type Settings = {
  todoMode: "manual" | "automatic";
  pullRequestMergeMode: "manual" | "automatic";
  maxTurns: { analyst: number; developer: number; reviewer: number; tester: number };
};

const initialSettings: Settings = {
  todoMode: "manual",
  pullRequestMergeMode: "manual",
  maxTurns: { analyst: 2, developer: 4, reviewer: 3, tester: 2 },
};

const agents = [
  { key: "analyst", name: "Analyst" },
  { key: "developer", name: "Developer" },
  { key: "reviewer", name: "Reviewer" },
  { key: "tester", name: "Tester" },
] as const;

function isSettings(value: unknown): value is Settings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  if (
    (settings.todoMode !== "manual" && settings.todoMode !== "automatic") ||
    (settings.pullRequestMergeMode !== "manual" && settings.pullRequestMergeMode !== "automatic") ||
    typeof settings.maxTurns !== "object" ||
    settings.maxTurns === null
  ) return false;
  const turns = settings.maxTurns as Record<string, unknown>;
  return agents.every(
    ({ key }) => Number.isInteger(turns[key]) && Number(turns[key]) >= 1 && Number(turns[key]) <= 8,
  );
}

export function WorkspaceSettings({ workspaceId }: { workspaceId: string }) {
  const [settings, setSettings] = useState(initialSettings);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/workflow-settings`, {
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok || !isSettings(payload)) {
          throw new Error(
            typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Workflow settings could not be loaded.",
          );
        }
        if (active) setSettings(payload);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Workflow settings could not be loaded.");
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [workspaceId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/workflow-settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const payload: unknown = await response.json();
      if (!response.ok || !isSettings(payload)) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Workflow settings could not be saved.",
        );
      }
      setSettings(payload);
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Workflow settings could not be saved.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="workspace-settings" aria-label="Agent workflow settings">
      <header className="workspace-settings-heading">
        <span className="ai-team-panel-icon"><Settings2 size={18} /></span>
        <div>
          <span className="workspace-kicker">KANBAN AUTOMATION</span>
          <h2>Agent workflow</h2>
          <p>Choose when Todo issues enter the agent workflow and how newly created pull requests are merged.</p>
        </div>
      </header>
      <form onSubmit={(event) => void save(event)}>
        <fieldset className="workspace-settings-options" disabled={isLoading || isSaving}>
          <legend>Todo tasks</legend>
          <label>
            <input
              checked={settings.todoMode === "manual"}
              name="todoMode"
              onChange={() => setSettings({ ...settings, todoMode: "manual" })}
              type="radio"
            />
            <span><strong>Manual trigger</strong><small>Review a Todo issue and start Analyst when you choose. Recommended for development.</small></span>
          </label>
          <label>
            <input
              checked={settings.todoMode === "automatic"}
              name="todoMode"
              onChange={() => setSettings({ ...settings, todoMode: "automatic" })}
              type="radio"
            />
            <span><strong>Automatically pick Todo tasks</strong><small>Start the workflow for open Todo issues that are not already being processed.</small></span>
          </label>
        </fieldset>
        <fieldset className="workspace-settings-options" disabled={isLoading || isSaving}>
          <legend>Pull request merging</legend>
          <label>
            <input
              checked={settings.pullRequestMergeMode === "manual"}
              name="mergeMode"
              onChange={() => setSettings({ ...settings, pullRequestMergeMode: "manual" })}
              type="radio"
            />
            <span><strong>Manual merge</strong><small>New pull requests wait for you to review and merge them on GitHub.</small></span>
          </label>
          <label>
            <input
              checked={settings.pullRequestMergeMode === "automatic"}
              name="mergeMode"
              onChange={() => setSettings({ ...settings, pullRequestMergeMode: "automatic" })}
              type="radio"
            />
            <span><strong>Auto merge</strong><small>Ask GitHub to merge new pull requests after required checks and branch protections pass.</small></span>
          </label>
        </fieldset>
        <fieldset className="workspace-settings-turns" disabled={isLoading || isSaving}>
          <legend>Agent max turns</legend>
          <p>Caps each agent at 1–8 turns. Each background workflow also has a 10-turn total safety limit.</p>
          <div>
            {agents.map(({ key, name }) => (
              <label key={key}>
                <span>{name}</span>
                <input
                  aria-label={`${name} max turns`}
                  max={8}
                  min={1}
                  onChange={(event) => setSettings({
                    ...settings,
                    maxTurns: { ...settings.maxTurns, [key]: Number(event.target.value) },
                  })}
                  type="number"
                  value={settings.maxTurns[key]}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p className="workspace-settings-error" role="alert">{error}</p>}
        {saved && <p className="workspace-settings-saved" role="status"><Check size={14} /> Settings saved.</p>}
        <button className="workspace-settings-save" disabled={isLoading || isSaving} type="submit">
          {isSaving ? <LoaderCircle className="kanban-spin" size={15} /> : <Check size={15} />}
          {isSaving ? "Saving…" : "Save workflow settings"}
        </button>
      </form>
    </section>
  );
}
