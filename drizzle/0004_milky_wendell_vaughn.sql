CREATE TABLE "workspace_agent_workflows" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"issue_number" numeric(10, 0) NOT NULL,
	"issue_title" text NOT NULL,
	"issue_url" text NOT NULL,
	"additional_instructions" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"stage" text DEFAULT 'analyst' NOT NULL,
	"assigned_agent" text,
	"branch_name" text,
	"pull_request_number" numeric(10, 0),
	"pull_request_url" text,
	"report" jsonb,
	"error" text,
	"callback_token_hash" text,
	"cloudhike_job_id" text,
	"started_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"finished_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_pull_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"workflow_id" text NOT NULL,
	"number" numeric(10, 0) NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"branch_name" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"merge_mode" text DEFAULT 'manual' NOT NULL,
	"merge_failure_reported" boolean DEFAULT false NOT NULL,
	"merge_failure_issue_number" numeric(10, 0),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_workflow_settings" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"todo_mode" text DEFAULT 'manual' NOT NULL,
	"pull_request_merge_mode" text DEFAULT 'manual' NOT NULL,
	"analyst_max_turns" numeric(2, 0) DEFAULT '2' NOT NULL,
	"developer_max_turns" numeric(2, 0) DEFAULT '4' NOT NULL,
	"reviewer_max_turns" numeric(2, 0) DEFAULT '3' NOT NULL,
	"tester_max_turns" numeric(2, 0) DEFAULT '2' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_agent_workflows" ADD CONSTRAINT "workspace_agent_workflows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_agent_workflows" ADD CONSTRAINT "workspace_agent_workflows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_pull_requests" ADD CONSTRAINT "workspace_pull_requests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_pull_requests" ADD CONSTRAINT "workspace_pull_requests_workflow_id_workspace_agent_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workspace_agent_workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_workflow_settings" ADD CONSTRAINT "workspace_workflow_settings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_agent_workflows_workspace_status_idx" ON "workspace_agent_workflows" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "workspace_agent_workflows_workspace_issue_created_idx" ON "workspace_agent_workflows" USING btree ("workspace_id","issue_number","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_pull_requests_workspace_number_unique" ON "workspace_pull_requests" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE INDEX "workspace_pull_requests_workspace_state_idx" ON "workspace_pull_requests" USING btree ("workspace_id","state");