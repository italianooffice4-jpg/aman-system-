ALTER TABLE `insurance_rules` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `insurance_rules` ADD `version` integer DEFAULT 1 NOT NULL;