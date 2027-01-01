CREATE TABLE `app_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`ts` integer NOT NULL,
	`actor_u` text,
	`actor_name` text,
	`actor_role` text,
	`device` text,
	`action` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`company_id` text,
	`before` text,
	`after` text,
	`meta` text,
	`result` text,
	`hash_prev` text NOT NULL,
	`hash` text NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "audit_log_result_check" CHECK(result IN ('ok', 'denied'))
);
--> statement-breakpoint
CREATE INDEX `audit_log_ts_idx` ON `audit_log` (`ts`);--> statement-breakpoint
CREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_log_action_idx` ON `audit_log` (`action`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `companies_name_idx` ON `companies` (`name`);--> statement-breakpoint
CREATE TABLE `employee_moves` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`from_company_id` text,
	`to_company_id` text,
	`from_name` text,
	`to_name` text,
	`move_date` text NOT NULL,
	`note` text,
	`by_user` text,
	`created_at_ms` integer NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `employee_moves_employee_idx` ON `employee_moves` (`employee_id`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text,
	`name` text NOT NULL,
	`job` text,
	`company_id` text,
	`insno` text,
	`nid` text,
	`start_date` text,
	`wage_piasters` integer DEFAULT 0 NOT NULL,
	`status` text,
	`end_date` text,
	`req_in` text,
	`req_in_date` text,
	`req_out` text,
	`req_out_date` text,
	`rtype` text,
	`phone` text,
	`nat` text,
	`qual` text,
	`ptype` text,
	`addr_b` text,
	`addr_d` text,
	`addr_g` text,
	`addr_s` text,
	`addr_v` text,
	`sector` text,
	`subcode` text,
	`dep` text,
	`in_st` text,
	`in_dt` text,
	`in_note` text,
	`out_st` text,
	`out_dt` text,
	`out_note` text,
	`notes` text,
	`nid_exp` text,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "employees_status_check" CHECK(status IN ('active', 'resigned'))
);
--> statement-breakpoint
CREATE INDEX `employees_company_id_idx` ON `employees` (`company_id`);--> statement-breakpoint
CREATE INDEX `employees_nid_idx` ON `employees` (`nid`);--> statement-breakpoint
CREATE INDEX `employees_code_idx` ON `employees` (`code`);--> statement-breakpoint
CREATE INDEX `employees_insno_idx` ON `employees` (`insno`);--> statement-breakpoint
CREATE INDEX `employees_status_idx` ON `employees` (`status`);--> statement-breakpoint
CREATE INDEX `employees_status_company_idx` ON `employees` (`status`,`company_id`);--> statement-breakpoint
CREATE INDEX `employees_updated_at_idx` ON `employees` (`updated_at_ms`);--> statement-breakpoint
CREATE TABLE `entry_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text,
	`job` text,
	`hdate` text,
	`cname` text,
	`company_id` text,
	`status` text,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "entry_requests_status_check" CHECK(status IN ('قيد الانتظار', 'معتمد', 'مرفوض'))
);
--> statement-breakpoint
CREATE INDEX `entry_requests_status_idx` ON `entry_requests` (`status`);--> statement-breakpoint
CREATE TABLE `insurance_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`effective_from` text NOT NULL,
	`effective_to` text,
	`min_piasters` integer NOT NULL,
	`max_piasters` integer NOT NULL,
	`emp_bp` integer NOT NULL,
	`er_bp` integer NOT NULL,
	`note` text,
	`created_at_ms` integer
);
--> statement-breakpoint
CREATE TABLE `payroll_items` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`nid` text,
	`code` text,
	`name` text,
	`wage_piasters` integer,
	`ded_piasters` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `payroll_runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payroll_items_run_idx` ON `payroll_items` (`run_id`);--> statement-breakpoint
CREATE INDEX `payroll_items_nid_idx` ON `payroll_items` (`nid`);--> statement-breakpoint
CREATE INDEX `payroll_items_code_idx` ON `payroll_items` (`code`);--> statement-breakpoint
CREATE TABLE `payroll_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`file_name` text,
	`label` text,
	`company_id` text,
	`uploaded_at_ms` integer,
	`row_count` integer,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payroll_runs_month_idx` ON `payroll_runs` (`month`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`notes` text,
	`due_date` text,
	`time` text,
	`priority` text,
	`rem` text,
	`rep` text,
	`done` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `tasks_due_done_idx` ON `tasks` (`due_date`,`done`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`name` text,
	`salt` text NOT NULL,
	`hash` text NOT NULL,
	`role` text DEFAULT 'مدير' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer,
	CONSTRAINT "users_status_check" CHECK(status IN ('active', 'disabled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`plate` text NOT NULL,
	`type` text,
	`model` text,
	`color` text,
	`owner` text,
	`chassis` text,
	`lic_no` text,
	`lic_issue` text,
	`licence_exp` text,
	`insurance_exp` text,
	`inspection_exp` text,
	`office` text,
	`notes` text,
	`deleted_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_ms` integer,
	`updated_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `vehicles_licence_exp_idx` ON `vehicles` (`licence_exp`);