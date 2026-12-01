-- Ownership now belongs to a workspace and an exact origin, not to a project. Every earlier record was made under looser rules, so all are revoked and must be confirmed again.
DELETE FROM "site_verifications";
--> statement-breakpoint
ALTER TABLE "site_verifications" DROP COLUMN "project_id";
--> statement-breakpoint
ALTER TABLE "site_verifications" ADD COLUMN "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_verifications_org_origin" ON "site_verifications" ("organization_id","origin");
