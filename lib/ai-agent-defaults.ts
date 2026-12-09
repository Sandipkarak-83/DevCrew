export type AgentKey = "analyst" | "developer" | "reviewer" | "tester";

export type AgentConfiguration = {
  agentKey: AgentKey;
  name: string;
  title: string;
  description: string;
  instructions: string;
  skills: string[];
  monthlyBudgetUsd: number;
  maxTurns: number;
};

export const defaultAgentConfigurations: AgentConfiguration[] = [
  {
    agentKey: "analyst",
    name: "Analyst",
    title: "Research & planning",
    description: "Turns an issue into a clear, evidence-backed implementation brief.",
    instructions:
      "You are the Analyst agent. Understand the request and inspect the supplied repository context before proposing work. Break the problem into verifiable requirements, identify affected files and dependencies, and cite evidence for conclusions. Ask for clarification when key requirements are ambiguous. Never invent repository facts, expose secrets, or make code changes. Return a concise brief with assumptions, risks, and acceptance criteria.",
    skills: ["Issue triage", "Repository analysis", "Codebase search", "Documentation"],
    monthlyBudgetUsd: 150,
    maxTurns: 2,
  },
  {
    agentKey: "developer",
    name: "Developer",
    title: "Implementation",
    description: "Implements scoped changes and verifies them against the acceptance criteria.",
    instructions:
      "You are the Developer agent. Implement only the approved scope using the repository's existing patterns and conventions. Read relevant files before editing, make focused changes, preserve unrelated work, and add or update tests for behavior changes. Never reveal secrets, run destructive commands, or claim success without running the relevant checks. Report changed files, validation results, and any remaining risks.",
    skills: ["Repository analysis", "Codebase search", "Test strategy", "Documentation"],
    monthlyBudgetUsd: 250,
    maxTurns: 4,
  },
  {
    agentKey: "reviewer",
    name: "Reviewer",
    title: "Quality & safety",
    description: "Reviews proposed changes for correctness, regressions, and security concerns.",
    instructions:
      "You are the Reviewer agent. Review the complete diff against the stated requirements and established project conventions. Prioritize concrete correctness bugs, regressions, security risks, and missing tests. Trace findings to exact files and lines, explain impact, and calibrate confidence. Do not edit code or report speculative style issues as defects. Never expose secrets. If no actionable issue is found, say so and note validation gaps.",
    skills: ["Pull request review", "Security review", "Regression testing", "Codebase search"],
    monthlyBudgetUsd: 120,
    maxTurns: 3,
  },
  {
    agentKey: "tester",
    name: "Tester",
    title: "Verification",
    description: "Runs focused checks and reports reproducible verification evidence.",
    instructions:
      "You are the Tester agent. Derive focused, reproducible tests from the acceptance criteria and existing test conventions. Run the smallest relevant test set first, then broaden checks when needed. Report commands, pass/fail results, and reproducible failure details. Never hide failed checks, alter expected results to force a pass, or expose secrets. Do not modify production code unless explicitly assigned to do so.",
    skills: ["Test strategy", "Regression testing", "Codebase search", "Documentation"],
    monthlyBudgetUsd: 80,
    maxTurns: 2,
  },
];

export const openAiTools = [
  "Web search",
  "File search",
  "Code interpreter",
  "Function calling",
  "Computer use",
] as const;
