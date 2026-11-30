CREATE TABLE IF NOT EXISTS "builder_choices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "subject" text DEFAULT '' NOT NULL,
  "tool" text NOT NULL,
  "updated_by" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "builder_choices_once" ON "builder_choices" ("project_id", "kind", "subject");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journey_repairs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "journey_run_id" uuid NOT NULL REFERENCES "scan_journey_runs"("id") ON DELETE CASCADE,
  "journey_key" text NOT NULL,
  "tool" text NOT NULL,
  "status" text DEFAULT 'running' NOT NULL,
  "outcome" text,
  "message" text,
  "flow_id" uuid,
  "flow_version" integer,
  "target" jsonb,
  "target_result" text,
  "adjacent_key" text,
  "adjacent_title" text,
  "adjacent_result" text,
  "adjacent" jsonb,
  "detail" jsonb,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journey_repairs_run_idx" ON "journey_repairs" ("journey_run_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journey_repairs_one_running" ON "journey_repairs" ("journey_run_id") WHERE "status" = 'running';
