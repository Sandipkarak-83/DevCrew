CREATE TABLE "switch_agent_scans" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"agent_key" text NOT NULL,
	"switch_agent_id" text NOT NULL,
	"agent_evaluation_id" text NOT NULL,
	"cloudhike_job_id" text,
	"evaluation_run_id" text,
	"callback_token_hash" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"progress" numeric(5, 2),
	"score" numeric(5, 2),
	"report" jsonb,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"finished_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "switch_agent_scans" ADD CONSTRAINT "switch_agent_scans_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "switch_agent_scans" ADD CONSTRAINT "switch_agent_scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "switch_agent_scans_workspace_agent_created_idx" ON "switch_agent_scans" USING btree ("workspace_id","agent_key","created_at");--> statement-breakpoint
CREATE INDEX "switch_agent_scans_job_id_idx" ON "switch_agent_scans" USING btree ("cloudhike_job_id");