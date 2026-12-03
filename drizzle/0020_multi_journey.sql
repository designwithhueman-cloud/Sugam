ALTER TABLE "scan_journey_checks" ADD COLUMN IF NOT EXISTS "coverage" jsonb;
--> statement-breakpoint
ALTER TABLE "scan_journey_checks" ADD COLUMN IF NOT EXISTS "start_url" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "scan_journey_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "check_id" uuid NOT NULL REFERENCES "scan_journey_checks"("id") ON DELETE CASCADE,
  "journey_key" text NOT NULL,
  "position" integer NOT NULL,
  "journey" jsonb NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "reason" text,
  "message" text,
  "result" jsonb,
  "verdict" text,
  "verified" jsonb,
  "untested" jsonb,
  "saved_flow_id" uuid,
  "flow_version" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "scan_journey_runs_once" ON "scan_journey_runs" ("check_id", "journey_key");
