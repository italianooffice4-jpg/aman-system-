ALTER TABLE "insurance_rules" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "insurance_rules" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;