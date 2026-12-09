import "server-only";

type GitHubRepository = {
  default_branch: string;
};

type GitHubGitReference = {
  object: { sha: string };
};

type GitHubCommit = {
  tree: { sha: string };
  parents?: { sha: string }[];
};

type GitHubTreeEntry = {
  path: string;
  type: string;
  sha: string;
};

type GitHubTree = {
  tree: GitHubTreeEntry[];
};

export type GitHubChange = {
  path: string;
  content: string;
};

export type GitHubBranchSnapshot = {
  owner: string;
  repository: string;
  defaultBranch: string;
  baseCommitSha: string;
  baseTreeSha: string;
  branchName: string;
  allowedPaths: Set<string>;
  sourceFiles: Map<string, string>;
};

type GitHubPullRequest = {
  number: number;
  id: number;
  node_id: string;
  title: string;
  html_url: string;
  head: { sha: string };
  mergeable_state?: string;
};

const githubApiBaseUrl = "https://api.github.com";
const maximumSourceFiles = 12;
const maximumSourceFileCharacters = 12_000;
const maximumSourceCharacters = 55_000;
const maximumChangedFiles = 12;
const maximumChangedFileCharacters = 40_000;
const maximumChangedCharacters = 100_000;
const forbiddenPath = /(^|\/)(?:\.git|\.env(?:\..*)?|node_modules|vendor|dist|build|coverage)(?:\/|$)/i;

export async function githubRequest<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${githubApiBaseUrl}${path}`, {
    ...init,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(10_000),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`GitHub returned an invalid response (${response.status}).`);
  }
  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : `GitHub request failed (${response.status}).`;
    throw new Error(`GitHub ${response.status}: ${message}`);
  }
  return payload as T;
}

function isSafeRepositoryPath(path: string) {
  return (
    path.length > 0 &&
    path.length <= 240 &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !path.split("/").some((part) => part === "." || part === "..") &&
    !forbiddenPath.test(path)
  );
}

function isTextFile(path: string) {
  return /\.(?:[cm]?[jt]sx?|py|java|kt|go|rs|cs|fs|vb|php|rb|swift|scala|sh|sql|md|mdx|json|ya?ml|toml|xml|html|css|scss|less|txt|properties|gradle|dockerfile|config|example)$/i.test(path) ||
    /(^|\/)(?:Dockerfile|Makefile|Procfile|Justfile|\.gitignore|\.editorconfig)$/i.test(path);
}

function decodeContent(encoded: string) {
  return Buffer.from(encoded.replace(/\s/g, ""), "base64").toString("utf8");
}

export async function createGitHubBranchSnapshot(
  accessToken: string,
  repositoryFullName: string,
  issueNumber: number,
  issueTitle: string,
  preferredPaths: string[],
  createBranch = true,
): Promise<GitHubBranchSnapshot> {
  const [owner, repository] = repositoryFullName.split("/");
  if (!owner || !repository || repositoryFullName.split("/").length !== 2) {
    throw new Error("The connected GitHub repository identifier is invalid.");
  }
  const encodedRepo = `${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
  const repo = await githubRequest<GitHubRepository>(accessToken, `/repos/${encodedRepo}`);
  if (!repo.default_branch) throw new Error("GitHub did not return this repository’s default branch.");
  const defaultBranch = repo.default_branch;
  const baseRef = await githubRequest<GitHubGitReference>(
    accessToken,
    `/repos/${encodedRepo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
  );
  const baseCommit = await githubRequest<GitHubCommit>(
    accessToken,
    `/repos/${encodedRepo}/git/commits/${encodeURIComponent(baseRef.object.sha)}`,
  );
  const tree = await githubRequest<GitHubTree>(
    accessToken,
    `/repos/${encodedRepo}/git/trees/${encodeURIComponent(baseCommit.tree.sha)}?recursive=1`,
  );
  if (!Array.isArray(tree.tree)) throw new Error("GitHub returned an invalid repository tree.");
  const availablePaths = new Set(
    tree.tree
      .filter((entry) => entry.type === "blob" && isSafeRepositoryPath(entry.path) && isTextFile(entry.path))
      .map((entry) => entry.path),
  );
  const normalizedPreferred = preferredPaths
    .filter((path) => typeof path === "string" && isSafeRepositoryPath(path) && availablePaths.has(path));
  const sourceCandidates = [
    ...new Set([
      ...normalizedPreferred,
      ...tree.tree
        .filter((entry) => entry.type === "blob" && availablePaths.has(entry.path))
        .map((entry) => entry.path)
        .filter((path) => /(^|\/)(src|app|pages|components|lib|test|tests|spec|specs)(\/|$)|(^|\/)(package\.json|pyproject\.toml|pom\.xml|build\.gradle|Cargo\.toml)$/i.test(path)),
    ]),
  ].slice(0, maximumSourceFiles);

  const sourceFiles = new Map<string, string>();
  const fetchedFiles = await Promise.all(
    sourceCandidates.map(async (path): Promise<[string, string | null]> => {
      try {
        const file = await githubRequest<{ content?: string; encoding?: string }>(
          accessToken,
          `/repos/${encodedRepo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(defaultBranch)}`,
        );
        if (file.encoding !== "base64" || typeof file.content !== "string") return [path, null];
        return [path, decodeContent(file.content).slice(0, maximumSourceFileCharacters)];
      } catch (error) {
        console.warn("Skipping an unreadable repository file during agent analysis.", {
          path,
          error: error instanceof Error ? error.message : "Unknown GitHub error.",
        });
        return [path, null];
      }
    }),
  );
  let totalCharacters = 0;
  for (const [path, content] of fetchedFiles) {
    if (totalCharacters >= maximumSourceCharacters) break;
    if (content === null || totalCharacters + content.length > maximumSourceCharacters) continue;
    sourceFiles.set(path, content);
    totalCharacters += content.length;
  }

  const suffix = issueTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36) || "task";
  const branchName = `devcrew/issue-${issueNumber}-${suffix}-${Date.now().toString(36)}`;
  const snapshot = {
    owner,
    repository,
    defaultBranch,
    baseCommitSha: baseRef.object.sha,
    baseTreeSha: baseCommit.tree.sha,
    branchName,
    allowedPaths: availablePaths,
    sourceFiles,
  };
  if (createBranch) await createGitHubBranch(accessToken, snapshot);
  return snapshot;
}

export async function createGitHubBranch(
  accessToken: string,
  snapshot: GitHubBranchSnapshot,
) {
  const repoPath = `/repos/${encodeURIComponent(snapshot.owner)}/${encodeURIComponent(snapshot.repository)}`;
  await githubRequest(accessToken, `${repoPath}/git/refs`, {
    method: "POST",
    body: JSON.stringify({
      ref: `refs/heads/${snapshot.branchName}`,
      sha: snapshot.baseCommitSha,
    }),
  });
}

export function validateGitHubChanges(
  changes: GitHubChange[],
  allowedPaths: Set<string>,
) {
  if (changes.length === 0 || changes.length > maximumChangedFiles) {
    throw new Error(`The Developer must propose between 1 and ${maximumChangedFiles} changed files.`);
  }
  let totalCharacters = 0;
  const seenPaths = new Set<string>();
  for (const change of changes) {
    if (
      typeof change.path !== "string" ||
      typeof change.content !== "string" ||
      !isSafeRepositoryPath(change.path) ||
      !isTextFile(change.path) ||
      seenPaths.has(change.path) ||
      change.content.length > maximumChangedFileCharacters
    ) {
      throw new Error("The Developer proposed an invalid or unsafe repository file change.");
    }
    if (!allowedPaths.has(change.path) && !change.path.includes("/")) {
      throw new Error("The Developer proposed a new file outside the repository source tree.");
    }
    seenPaths.add(change.path);
    totalCharacters += change.content.length;
  }
  if (totalCharacters > maximumChangedCharacters) {
    throw new Error("The proposed code changes exceed the 100,000 character safety limit.");
  }
}

export async function commitGitHubChanges(
  accessToken: string,
  snapshot: GitHubBranchSnapshot,
  changes: GitHubChange[],
  commitMessage: string,
) {
  const repoPath = `/repos/${encodeURIComponent(snapshot.owner)}/${encodeURIComponent(snapshot.repository)}`;
  const treeEntries = await Promise.all(
    changes.map(async ({ path, content }) => {
      const blob = await githubRequest<{ sha: string }>(accessToken, `${repoPath}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({ content, encoding: "utf-8" }),
      });
      return { path, mode: "100644", type: "blob", sha: blob.sha };
    }),
  );
  const tree = await githubRequest<{ sha: string }>(accessToken, `${repoPath}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: snapshot.baseTreeSha, tree: treeEntries }),
  });
  const commit = await githubRequest<{ sha: string }>(accessToken, `${repoPath}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message: commitMessage.slice(0, 200),
      tree: tree.sha,
      parents: [snapshot.baseCommitSha],
    }),
  });
  await githubRequest(accessToken, `${repoPath}/git/refs/heads/${encodeURIComponent(snapshot.branchName)}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });
  return commit.sha;
}

export async function verifyGitHubBranch(
  accessToken: string,
  snapshot: GitHubBranchSnapshot,
  changes: GitHubChange[],
) {
  const repoPath = `/repos/${encodeURIComponent(snapshot.owner)}/${encodeURIComponent(snapshot.repository)}`;
  const ref = await githubRequest<GitHubGitReference>(
    accessToken,
    `${repoPath}/git/ref/heads/${encodeURIComponent(snapshot.branchName)}`,
  );
  if (!ref.object.sha || ref.object.sha === snapshot.baseCommitSha) {
    throw new Error("Tester verification failed: the task branch does not contain a new commit.");
  }
  const commit = await githubRequest<GitHubCommit>(
    accessToken,
    `${repoPath}/git/commits/${encodeURIComponent(ref.object.sha)}`,
  );
  if (!commit.parents?.some((parent) => parent.sha === snapshot.baseCommitSha)) {
    throw new Error(`Tester verification failed: the task commit is not based on ${snapshot.defaultBranch}.`);
  }
  const tree = await githubRequest<GitHubTree>(
    accessToken,
    `${repoPath}/git/trees/${encodeURIComponent(commit.tree.sha)}?recursive=1`,
  );
  const paths = new Set(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
  const missing = changes.map((change) => change.path).filter((path) => !paths.has(path));
  if (missing.length > 0) {
    throw new Error(`Tester verification failed: committed files are missing (${missing.join(", ")}).`);
  }
  return ref.object.sha;
}

export async function createGitHubPullRequest(
  accessToken: string,
  snapshot: GitHubBranchSnapshot,
  issueNumber: number,
  issueTitle: string,
  summary: string,
) {
  return githubRequest<GitHubPullRequest>(
    accessToken,
    `/repos/${encodeURIComponent(snapshot.owner)}/${encodeURIComponent(snapshot.repository)}/pulls`,
    {
      method: "POST",
      body: JSON.stringify({
        title: `Issue #${issueNumber}: ${issueTitle}`.slice(0, 250),
        head: snapshot.branchName,
        base: snapshot.defaultBranch,
        body: `${summary.slice(0, 8_000)}\n\nCloses #${issueNumber}\n\nImplemented by DevCrew agents.`,
        draft: false,
      }),
    },
  );
}

export async function enableGitHubAutoMerge(
  accessToken: string,
  repositoryFullName: string,
  pullRequestNodeId: string,
) {
  const response = await fetch(`${githubApiBaseUrl}/graphql`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({
      query: "mutation($pullRequestId:ID!){enablePullRequestAutoMerge(input:{pullRequestId:$pullRequestId,mergeMethod:SQUASH}){pullRequest{number}}}",
      variables: { pullRequestId: pullRequestNodeId },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const payload: unknown = await response.json();
  if (!response.ok || typeof payload !== "object" || payload === null || !("data" in payload)) {
    throw new Error("GitHub could not enable auto merge for this pull request.");
  }
  if ("errors" in payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
    const message = payload.errors
      .map((error) =>
        typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
          ? error.message
          : "",
      )
      .filter(Boolean)
      .join(" ");
    throw new Error(message || "GitHub could not enable auto merge for this pull request.");
  }
}

export async function createGitHubIssue(
  accessToken: string,
  repositoryFullName: string,
  title: string,
  body: string,
) {
  const [owner, repository] = repositoryFullName.split("/");
  if (!owner || !repository) throw new Error("The repository identifier is invalid.");
  return githubRequest<{ number: number; html_url: string }>(
    accessToken,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/issues`,
    {
      method: "POST",
      body: JSON.stringify({
        title: title.slice(0, 250),
        body: `${body.slice(0, 8_000)}\n\n_Reported by the DevCrew Tester agent._`,
      }),
    },
  );
}
