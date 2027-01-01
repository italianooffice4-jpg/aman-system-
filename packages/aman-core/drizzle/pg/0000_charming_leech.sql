CREATE TABLE "app_meta" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"actor_u" text,
	"actor_name" text,
	"actor_role" text,
	"device" text,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"company_id" text,
	"before" jsonb,
	"after" jsonb,
	"meta" jsonb,
	"result" text,
	"hash_prev" text NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "audit_log_result_check" CHECK (result IN ('ok', 'denied'))
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "employee_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"employee_id" text NOT NULL,
	"from_company_id" text,
	"to_company_id" text,
	"from_name" text,
	"to_name" text,
	"move_date" date NOT NULL,
	"note" text,
	"by_user" text,
	"created_at_ms" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"job" text,
	"company_id" text,
	"insno" text,
	"nid" text,
	"start_date" date,
	"wage_piasters" integer DEFAULT 0 NOT NULL,
	"status" text,
	"end_date" date,
	"req_in" text,
	"req_in_date" date,
	"req_out" text,
	"req_out_date" date,
	"rtype" text,
	"phone" text,
	"nat" text,
	"qual" text,
	"ptype" text,
	"addr_b" text,
	"addr_d" text,
	"addr_g" text,
	"addr_s" text,
	"addr_v" text,
	"sector" text,
	"subcode" text,
	"dep" text,
	"in_st" text,
	"in_dt" date,
	"in_note" text,
	"out_st" text,
	"out_dt" date,
	"out_note" text,
	"notes" text,
	"nid_exp" date,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone,
	CONSTRAINT "employees_status_check" CHECK (status IN ('active', 'resigned'))
);
--> statement-breakpoint
CREATE TABLE "entry_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"job" text,
	"hdate" date,
	"cname" text,
	"company_id" text,
	"status" text,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone,
	CONSTRAINT "entry_requests_status_check" CHECK (status IN ('قيد الانتظار', 'معتمد', 'مرفوض'))
);
--> statement-breakpoint
CREATE TABLE "insurance_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"min_piasters" integer NOT NULL,
	"max_piasters" integer NOT NULL,
	"emp_bp" integer NOT NULL,
	"er_bp" integer NOT NULL,
	"note" text,
	"created_at_ms" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payroll_items" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"nid" text,
	"code" text,
	"name" text,
	"wage_piasters" integer,
	"ded_piasters" integer NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"month" text NOT NULL,
	"file_name" text,
	"label" text,
	"company_id" text,
	"uploaded_at_ms" timestamp with time zone,
	"row_count" integer,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"due_date" date,
	"time" text,
	"priority" text,
	"rem" text,
	"rep" text,
	"done" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"name" text,
	"salt" text NOT NULL,
	"hash" text NOT NULL,
	"role" text DEFAULT 'مدير' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone,
	CONSTRAINT "users_status_check" CHECK (status IN ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"plate" text NOT NULL,
	"type" text,
	"model" text,
	"color" text,
	"owner" text,
	"chassis" text,
	"lic_no" text,
	"lic_issue" date,
	"licence_exp" date,
	"insurance_exp" date,
	"inspection_exp" date,
	"office" text,
	"notes" text,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at_ms" timestamp with time zone,
	"updated_at_ms" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_moves" ADD CONSTRAINT "employee_moves_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_moves" ADD CONSTRAINT "employee_moves_from_company_id_companies_id_fk" FOREIGN KEY ("from_company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_moves" ADD CONSTRAINT "employee_moves_to_company_id_companies_id_fk" FOREIGN KEY ("to_company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_requests" ADD CONSTRAINT "entry_requests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD CONSTRAINT "payroll_items_run_id_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_ts_idx" ON "audit_log" USING btree ("ts");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");--> statement-breakpoint
CREATE INDEX "companies_name_idx" ON "companies" USING btree ("name");--> statement-breakpoint
CREATE INDEX "employee_moves_employee_idx" ON "employee_moves" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "employees_company_id_idx" ON "employees" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "employees_nid_idx" ON "employees" USING btree ("nid");--> statement-breakpoint
CREATE INDEX "employees_code_idx" ON "employees" USING btree ("code");--> statement-breakpoint
CREATE INDEX "employees_insno_idx" ON "employees" USING btree ("insno");--> statement-breakpoint
CREATE INDEX "employees_status_idx" ON "employees" USING btree ("status");--> statement-breakpoint
CREATE INDEX "employees_status_company_idx" ON "employees" USING btree ("status","company_id");--> statement-breakpoint
CREATE INDEX "employees_updated_at_idx" ON "employees" USING btree ("updated_at_ms");--> statement-breakpoint
CREATE INDEX "entry_requests_status_idx" ON "entry_requests" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "insurance_rules_open_unique" ON "insurance_rules" USING btree (1) WHERE effective_to IS NULL;--> statement-breakpoint
CREATE INDEX "payroll_items_run_idx" ON "payroll_items" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "payroll_items_nid_idx" ON "payroll_items" USING btree ("nid");--> statement-breakpoint
CREATE INDEX "payroll_items_code_idx" ON "payroll_items" USING btree ("code");--> statement-breakpoint
CREATE INDEX "payroll_runs_month_idx" ON "payroll_runs" USING btree ("month");--> statement-breakpoint
CREATE INDEX "tasks_due_done_idx" ON "tasks" USING btree ("due_date","done");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_unique" ON "users" USING btree ("username");--> statement-breakpoint
CREATE INDEX "vehicles_licence_exp_idx" ON "vehicles" USING btree ("licence_exp");