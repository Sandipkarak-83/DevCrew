CREATE TABLE "agent_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_key" text NOT NULL,
	"status" text NOT NULL,
	"reserved_usd" numeric(12, 6) NOT NULL,
	"actual_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"input_tokens" numeric(12, 0) DEFAULT '0' NOT NULL,
	"output_tokens" numeric(12, 0) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "workspace_agent_configs" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_key" text NOT NULL,
	"description" text NOT NULL,
	"instructions" text NOT NULL,
	"skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"monthly_budget_usd" numeric(12, 4) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_usage" ADD CONSTRAINT "agent_usage_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_agent_configs" ADD CONSTRAINT "workspace_agent_configs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_usage_workspace_agent_created_idx" ON "agent_usage" USING btree ("workspace_id","agent_key","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_agent_configs_workspace_agent_unique" ON "workspace_agent_configs" USING btree ("workspace_id","agent_key");--> statement-breakpoint
CREATE INDEX "workspace_agent_configs_workspace_idx" ON "workspace_agent_configs" USING btree ("workspace_id");