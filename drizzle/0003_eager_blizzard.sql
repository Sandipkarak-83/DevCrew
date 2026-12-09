CREATE TABLE "workspace_switch_trust_connections" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"encrypted_api_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_switch_trust_connections" ADD CONSTRAINT "workspace_switch_trust_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;