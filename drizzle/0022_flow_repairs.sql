ALTER TABLE "journey_repairs" ALTER COLUMN "journey_run_id" DROP NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journey_repairs_flow_one_running" ON "journey_repairs" ("flow_id") WHERE "status" = 'running' AND "journey_run_id" IS NULL;
