ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "alert_webhook_url" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journey_watches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "flow_id" uuid NOT NULL REFERENCES "flows"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "status" text DEFAULT 'active' NOT NULL,
  "interval_ms" integer NOT NULL,
  "next_check_at" timestamp with time zone NOT NULL,
  "last_run_id" uuid,
  "last_outcome" text,
  "last_checked_at" timestamp with time zone,
  "claimed_by" text,
  "claimed_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "paused_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journey_watches_flow" ON "journey_watches" ("flow_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journey_watches_due" ON "journey_watches" ("status", "next_check_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journey_outcomes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "flow_id" uuid NOT NULL REFERENCES "flows"("id") ON DELETE CASCADE,
  "version" integer NOT NULL,
  "environment" text NOT NULL,
  "run_id" uuid,
  "outcome" text NOT NULL,
  "release_id" text,
  "why" text,
  "at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journey_outcomes_scope" ON "journey_outcomes" ("flow_id", "version", "environment", "at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journey_incidents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "flow_id" uuid NOT NULL REFERENCES "flows"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "version" integer NOT NULL,
  "environment" text NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "kind" text NOT NULL,
  "release_id" text,
  "opened_run_id" uuid,
  "opened_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_run_id" uuid,
  "last_checked_at" timestamp with time zone,
  "failed_step" text,
  "expected" text,
  "observed" text,
  "evidence" jsonb,
  "failures" integer DEFAULT 1 NOT NULL,
  "inconclusive_runs" integer DEFAULT 0 NOT NULL,
  "recovered_at" timestamp with time zone,
  "recovered_run_id" uuid,
  "recovery_release_id" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journey_incidents_open" ON "journey_incidents" ("flow_id", "version", "environment") WHERE "status" = 'open';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journey_incidents_project" ON "journey_incidents" ("project_id", "opened_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "alert_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "incident_id" uuid NOT NULL REFERENCES "journey_incidents"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "channel" text DEFAULT 'webhook' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "claimed_by" text,
  "claimed_at" timestamp with time zone,
  "sent_at" timestamp with time zone,
  "last_error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "alert_deliveries_once" ON "alert_deliveries" ("incident_id", "kind");
