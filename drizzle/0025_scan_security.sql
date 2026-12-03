-- The automatic passive security check of a scan: one row per scan, started beside it on every plan. Results are stored masked.
CREATE TABLE IF NOT EXISTS "scan_security" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "scan_id" uuid NOT NULL REFERENCES "scans"("id") ON DELETE cascade,
  "status" text DEFAULT 'queued' NOT NULL,
  "reason" text,
  "message" text,
  "results" jsonb,
  "tracks" jsonb,
  "claimed_by" text,
  "claimed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "scan_security_scan" ON "scan_security" ("scan_id");
