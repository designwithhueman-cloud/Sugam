-- The automatic security check can now run the ownership checks too, for a paid plan and a proved site. This records whether it did.
ALTER TABLE "scan_security" ADD COLUMN IF NOT EXISTS "active" boolean DEFAULT false NOT NULL;
