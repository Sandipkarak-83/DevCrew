"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  ExternalLink,
  Github,
  GitBranch,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  Plus,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";

type Repository = {
  id: string;
  fullName: string;
  url: string;
  description: string | null;
  isPrivate: boolean;
  updatedAt: string;
};

type CreateWorkspaceFormProps = {
  githubConfigured: boolean;
};

const workspaceIcons = ["🚀", "⚡", "🌱", "🎨", "🧭", "💡", "🛠️", "🌙"];

export function CreateWorkspaceForm({ githubConfigured }: CreateWorkspaceFormProps) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(workspaceIcons[0]);
  const [logo, setLogo] = useState("");
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositoryId, setRepositoryId] = useState("");
  const [githubConnected, setGithubConnected] = useState(false);
  const [isLoadingRepositories, setIsLoadingRepositories] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [createdWorkspace, setCreatedWorkspace] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadRepositories() {
    setIsLoadingRepositories(true);
    setError("");

    try {
      const response = await fetch("/api/github/repos", { cache: "no-store" });
      const result = (await response.json()) as {
        repositories?: Repository[];
        error?: string;
        connected?: boolean;
      };

      if (!response.ok) {
        setGithubConnected(result.connected ?? false);
        setError(result.error || "Could not load GitHub repositories.");
        return;
      }

      setGithubConnected(true);
      setRepositories(result.repositories || []);
      if (result.repositories?.length === 0) {
        setNotice("No repositories were found for this GitHub account.");
      } else {
        setNotice("");
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not load GitHub repositories. Please try again.",
      );
    } finally {
      setIsLoadingRepositories(false);
    }
  }

  useEffect(() => {
    if (githubConfigured) {
      void loadRepositories();
    }
    // Load the linked repositories once when the workspace setup screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [githubConfigured]);

  async function connectGitHub() {
    setError("");
    setIsConnecting(true);

    try {
      const result = await authClient.linkSocial({
        provider: "github",
        callbackURL: "/workspace/new?github=connected",
      });

      if (result.error) {
        setError(result.error.message || "Could not start GitHub account connection.");
        setIsConnecting(false);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not start GitHub account connection.",
      );
      setIsConnecting(false);
    }
  }

  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Choose a PNG, JPG, or WebP image.");
      event.target.value = "";
      return;
    }
    if (file.size > 500 * 1024) {
      setError("Your logo must be smaller than 500 KB.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogo(reader.result);
      } else {
        setError("We couldn't read that image. Please choose another file.");
      }
    };
    reader.onerror = () => setError("We couldn't read that image. Please choose another file.");
    reader.readAsDataURL(file);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!githubConnected) {
      setError("Connect your GitHub account before continuing.");
      return;
    }
    if (!repositoryId) {
      setError("Choose the GitHub repository for this workspace.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, icon, logo: logo || null, repositoryId }),
      });
      const result = (await response.json()) as { id?: string; name?: string; error?: string };

      if (!response.ok || !result.id || !result.name) {
        setError(result.error || "We couldn't create your workspace. Please try again.");
        return;
      }

      setCreatedWorkspace({ id: result.id, name: result.name });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We couldn't create your workspace. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (createdWorkspace) {
    return (
      <main className="workspace-onboarding-shell">
        <section className="workspace-success-card">
          <div className="workspace-success-icon"><Check size={26} /></div>
          <span className="workspace-kicker">ALL SET</span>
          <h1>{createdWorkspace.name} is ready.</h1>
          <p>Your workspace and GitHub repository are connected. Head to your dashboard to get started.</p>
          <button
            className="workspace-primary-button"
            type="button"
            onClick={() => router.push(`/dashboard?workspace=${encodeURIComponent(createdWorkspace.id)}`)}
          >
            Next <ArrowRight size={17} />
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="workspace-onboarding-shell">
      <header className="workspace-onboarding-header">
        <Link className="dashboard-brand" href="/workspace">
          <span className="auth-brand-mark"><Code2 size={19} strokeWidth={2.5} /></span>
          <span>devcrew</span>
        </Link>
        <Link className="workspace-back-link" href="/workspace">
          <ArrowLeft size={15} /> Back to workspaces
        </Link>
      </header>

      <section className="workspace-create-layout">
        <div className="workspace-create-intro">
          <span className="workspace-kicker">YOUR TEAM STARTS HERE</span>
          <h1>Create a workspace</h1>
          <p>Give your crew a home and connect the repository you’ll build together.</p>
          <div className="workspace-step-indicator">
            <span className="workspace-step-number">01</span>
            <span>Create your workspace</span>
            <span className="workspace-step-line" />
            <span className="workspace-step-next">02&nbsp; Dashboard</span>
          </div>
        </div>

        <form className="workspace-create-card" onSubmit={handleCreate}>
          <div className="workspace-card-heading">
            <span className="workspace-card-icon"><Plus size={18} /></span>
            <div>
              <h2>Workspace details</h2>
              <p>Set up the basics. You can update these later.</p>
            </div>
          </div>

          <label className="workspace-field">
            <span>Workspace name</span>
            <input
              autoComplete="organization"
              maxLength={60}
              minLength={2}
              placeholder="e.g. Acme Studio"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <small>A name your whole team will recognize.</small>
          </label>

          <div className="workspace-field">
            <span>Choose an icon</span>
            <div className="workspace-icon-options" role="group" aria-label="Workspace icon">
              {workspaceIcons.map((option) => (
                <button
                  aria-label={`Use ${option} as workspace icon`}
                  aria-pressed={icon === option}
                  className={icon === option ? "workspace-icon-option is-selected" : "workspace-icon-option"}
                  key={option}
                  onClick={() => setIcon(option)}
                  type="button"
                >
                  {option}
                </button>
              ))}
              <button
                className="workspace-upload-button"
                onClick={() => fileInput.current?.click()}
                type="button"
              >
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="Workspace logo preview" />
                ) : (
                  <><ImagePlus size={16} /> Upload logo</>
                )}
              </button>
              <input
                accept="image/png,image/jpeg,image/webp"
                className="workspace-file-input"
                onChange={handleLogoChange}
                ref={fileInput}
                type="file"
              />
            </div>
            <small>PNG, JPG, or WebP · up to 500 KB</small>
          </div>

          <div className="workspace-field workspace-github-field">
            <div className="workspace-field-label-row">
              <span>GitHub repository</span>
              <span className={githubConnected ? "workspace-connection-status is-connected" : "workspace-connection-status"}>
                <span /> {githubConnected ? "Connected" : "Required"}
              </span>
            </div>

            {githubConnected ? (
              <div className="workspace-repository-select">
                <Github size={17} aria-hidden="true" />
                <select
                  aria-label="Select GitHub repository"
                  required
                  value={repositoryId}
                  onChange={(event) => setRepositoryId(event.target.value)}
                >
                  <option value="">
                    {isLoadingRepositories ? "Loading repositories…" : "Select a repository"}
                  </option>
                  {repositories.map((repository) => (
                    <option key={repository.id} value={repository.id}>
                      {repository.fullName}{repository.isPrivate ? " · Private" : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown className="workspace-select-chevron" size={16} aria-hidden="true" />
              </div>
            ) : (
              <button
                className="workspace-github-connect"
                disabled={!githubConfigured || isConnecting}
                onClick={connectGitHub}
                type="button"
              >
                {isConnecting ? (
                  <LoaderCircle className="auth-spinner" size={17} />
                ) : (
                  <Github size={17} />
                )}
                {isConnecting ? "Connecting…" : "Connect GitHub"}
                {githubConfigured && <ExternalLink size={14} />}
              </button>
            )}

            {!githubConfigured && (
              <small className="workspace-github-help">
                GitHub connection isn’t configured. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to
                your local environment to continue.
              </small>
            )}
            {githubConnected && repositories.length > 0 && (
              <small><LockKeyhole size={12} /> Choose one repository to attach to this workspace.</small>
            )}
            {githubConnected && repositories.length === 0 && !isLoadingRepositories && (
              <button
                className="workspace-inline-action"
                onClick={() => void loadRepositories()}
                type="button"
              >
                <ArrowRight size={13} /> Try loading repositories again
              </button>
            )}
            {notice && <small className="workspace-notice">{notice}</small>}
          </div>

          {error && <p className="workspace-form-error" role="alert">{error}</p>}

          <button
            className="workspace-primary-button"
            disabled={isSaving || isLoadingRepositories || !githubConnected || repositories.length === 0}
            type="submit"
          >
            {isSaving ? (
              <><LoaderCircle className="auth-spinner" size={17} /> Creating workspace…</>
            ) : (
              <>Create workspace <ArrowRight size={17} /></>
            )}
          </button>
          <p className="workspace-security-note">
            <LockKeyhole size={13} /> Your GitHub repository access stays private to your workspace.
          </p>
        </form>

        <div className="workspace-repository-note">
          <span className="workspace-repository-note-icon"><GitBranch size={16} /></span>
          <p><strong>One repository, one focused crew.</strong> Each workspace is linked to a single GitHub project.</p>
        </div>
      </section>
    </main>
  );
}
