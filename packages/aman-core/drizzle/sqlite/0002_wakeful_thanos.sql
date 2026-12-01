ALTER TABLE `employee_moves` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `employee_moves` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `version` integer DEFAULT 1 NOT NULL;