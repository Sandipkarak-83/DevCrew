import {
  boolean,
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("🚀"),
    logo: text("logo"),
    githubRepositoryId: text("github_repository_id").notNull(),
    githubRepository: text("github_repository").notNull(),
    githubRepositoryUrl: text("github_repository_url").notNull(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspaces_owner_user_id_idx").on(table.ownerUserId),
    uniqueIndex("workspaces_owner_name_unique").on(table.ownerUserId, table.name),
  ],
);

export const workspaceSwitchTrustConnections = pgTable(
  "workspace_switch_trust_connections",
  {
    workspaceId: text("workspace_id")
      .primaryKey()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    encryptedApiKey: text("encrypted_api_key").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
);

export const workspaceAgentConfigs = pgTable(
  "workspace_agent_configs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentKey: text("agent_key").notNull(),
    description: text("description").notNull(),
    instructions: text("instructions").notNull(),
    skills: jsonb("skills").$type<string[]>().notNull().default([]),
    monthlyBudgetUsd: numeric("monthly_budget_usd", { precision: 12, scale: 4 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_agent_configs_workspace_agent_unique").on(
      table.workspaceId,
      table.agentKey,
    ),
    index("workspace_agent_configs_workspace_idx").on(table.workspaceId),
  ],
);

export const workspaceWorkflowSettings = pgTable("workspace_workflow_settings", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  todoMode: text("todo_mode").notNull().default("manual"),
  pullRequestMergeMode: text("pull_request_merge_mode").notNull().default("manual"),
  analystMaxTurns: numeric("analyst_max_turns", { precision: 2, scale: 0 }).notNull().default("2"),
  developerMaxTurns: numeric("developer_max_turns", { precision: 2, scale: 0 }).notNull().default("4"),
  reviewerMaxTurns: numeric("reviewer_max_turns", { precision: 2, scale: 0 }).notNull().default("3"),
  testerMaxTurns: numeric("tester_max_turns", { precision: 2, scale: 0 }).notNull().default("2"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const workspaceIssueDetails = pgTable(
  "workspace_issue_details",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    issueNumber: text("issue_number").notNull(),
    type: text("type"),
    priority: text("priority"),
    status: text("status"),
    estimate: text("estimate"),
    dueDate: text("due_date"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.issueNumber] }),
    index("workspace_issue_details_workspace_idx").on(table.workspaceId),
  ],
);

export const workspaceAgentWorkflows = pgTable(
  "workspace_agent_workflows",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    issueNumber: numeric("issue_number", { precision: 10, scale: 0 }).notNull(),
    issueTitle: text("issue_title").notNull(),
    issueUrl: text("issue_url").notNull(),
    additionalInstructions: text("additional_instructions"),
    status: text("status").notNull().default("queued"),
    stage: text("stage").notNull().default("analyst"),
    assignedAgent: text("assigned_agent"),
    branchName: text("branch_name"),
    pullRequestNumber: numeric("pull_request_number", { precision: 10, scale: 0 }),
    pullRequestUrl: text("pull_request_url"),
    report: jsonb("report").$type<unknown>(),
    error: text("error"),
    callbackTokenHash: text("callback_token_hash"),
    cloudHikeJobId: text("cloudhike_job_id"),
    startedAt: timestamp("started_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspace_agent_workflows_workspace_status_idx").on(table.workspaceId, table.status),
    index("workspace_agent_workflows_workspace_issue_created_idx").on(
      table.workspaceId,
      table.issueNumber,
      table.createdAt,
    ),
  ],
);

export const workspacePullRequests = pgTable(
  "workspace_pull_requests",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workspaceAgentWorkflows.id, { onDelete: "cascade" }),
    number: numeric("number", { precision: 10, scale: 0 }).notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    branchName: text("branch_name").notNull(),
    state: text("state").notNull().default("open"),
    mergeMode: text("merge_mode").notNull().default("manual"),
    mergeFailureReported: boolean("merge_failure_reported").notNull().default(false),
    mergeFailureIssueNumber: numeric("merge_failure_issue_number", { precision: 10, scale: 0 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_pull_requests_workspace_number_unique").on(table.workspaceId, table.number),
    index("workspace_pull_requests_workspace_state_idx").on(table.workspaceId, table.state),
  ],
);

export const agentUsage = pgTable(
  "agent_usage",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentKey: text("agent_key").notNull(),
    status: text("status").notNull(),
    reservedUsd: numeric("reserved_usd", { precision: 12, scale: 6 }).notNull(),
    actualUsd: numeric("actual_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    inputTokens: numeric("input_tokens", { precision: 12, scale: 0 }).notNull().default("0"),
    outputTokens: numeric("output_tokens", { precision: 12, scale: 0 }).notNull().default("0"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    completedAt: timestamp("completed_at"),
  },
  (table) => [
    index("agent_usage_workspace_agent_created_idx").on(
      table.workspaceId,
      table.agentKey,
      table.createdAt,
    ),
  ],
);

export const switchAgentScans = pgTable(
  "switch_agent_scans",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agentKey: text("agent_key").notNull(),
    switchAgentId: text("switch_agent_id").notNull(),
    agentEvaluationId: text("agent_evaluation_id").notNull(),
    cloudHikeJobId: text("cloudhike_job_id"),
    evaluationRunId: text("evaluation_run_id"),
    callbackTokenHash: text("callback_token_hash"),
    status: text("status").notNull().default("queued"),
    progress: numeric("progress", { precision: 5, scale: 2 }),
    score: numeric("score", { precision: 5, scale: 2 }),
    report: jsonb("report").$type<unknown>(),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
  },
  (table) => [
    index("switch_agent_scans_workspace_agent_created_idx").on(
      table.workspaceId,
      table.agentKey,
      table.createdAt,
    ),
    index("switch_agent_scans_job_id_idx").on(table.cloudHikeJobId),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type WorkspaceAgentConfig = typeof workspaceAgentConfigs.$inferSelect;
export type AgentUsage = typeof agentUsage.$inferSelect;
export type SwitchAgentScan = typeof switchAgentScans.$inferSelect;
