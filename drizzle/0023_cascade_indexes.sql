-- Deleting a scan cascades into these four tables by scan_id, which none of them could look up without reading the whole table.
CREATE INDEX IF NOT EXISTS "issue_instances_scan_idx" ON "issue_instances" ("scan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "finding_evidence_scan_idx" ON "finding_evidence" ("scan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "rule_evidence_scan_idx" ON "rule_evidence" ("scan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "knowledge_scan_idx" ON "knowledge" ("scan_id");
