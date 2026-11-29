CREATE TABLE IF NOT EXISTS "scan_journey_checks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "scan_id" uuid NOT NULL REFERENCES "scans"("id") ON DELETE CASCADE,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE CASCADE,
  "status" text DEFAULT 'queued' NOT NULL,
  "reason" text,
  "message" text,
  "discovery_id" uuid,
  "journey" jsonb,
  "candidates" jsonb,
  "skipped_links" jsonb,
  "result" jsonb,
  "verdict" text,
  "verified" jsonb,
  "untested" jsonb,
  "busy_retries" integer DEFAULT 0 NOT NULL,
  "saved_flow_id" uuid,
  "claimed_by" text,
  "claimed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "scan_journey_checks_scan" ON "scan_journey_checks" ("scan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scan_journey_checks_project" ON "scan_journey_checks" ("project_id", "created_at");
