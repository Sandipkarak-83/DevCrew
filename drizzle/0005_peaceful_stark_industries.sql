CREATE TABLE "workspace_issue_details" (
	"workspace_id" text NOT NULL,
	"issue_number" text NOT NULL,
	"type" text,
	"priority" text,
	"status" text,
	"estimate" text,
	"due_date" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_issue_details_workspace_id_issue_number_pk" PRIMARY KEY("workspace_id","issue_number")
);
--> statement-breakpoint
ALTER TABLE "workspace_issue_details" ADD CONSTRAINT "workspace_issue_details_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_issue_details_workspace_idx" ON "workspace_issue_details" USING btree ("workspace_id");