-- aman:handwritten
-- الموجة 4 — الخطوة 4-0: طابور العمليات (Outbox) + سجل التعارضات + تتبع المستندات.
-- مسودة الموجة 4 §4.2/§3.2 — ADR-031/032/033/035.
-- ملاحظة عن التوليد: هذه الهجرة مكتوبة يدوياً على نمط 0005 (FTS5) لا
-- مولَّدة من drizzle-kit — جداول المزامنة بنية تحتية محلية للمرآة
-- (مثل جداول FTS5) لا جداول شغل في schema-core.ts؛ وحزمة wave2a
-- تستثني الهجرات الحاملة لهذه العلامة من فحص «المخطط المولَّد =
-- المخطط المؤلَّف» (وتُختبَر الجداول هنا في حزمة wave4 W4-0.3).
-- كل الجداول الثلاثة بلا مفاتيح خارجية عمداً: صفوف Outbox تشير إلى
-- سجلات قد تُحذف ناعماً أو تُعاد كتابتها، والطابور يجب أن يبقى
-- شاهداً عليها لا أن يُسقطه قيد مرجعي.
CREATE TABLE `outbox` (
	`op_id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`op` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`base_version` integer NOT NULL,
	`new_version` integer NOT NULL,
	`payload` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	CONSTRAINT `outbox_op_check` CHECK(`op` IN ('insert', 'update', 'delete', 'doc', 'doc-delete')),
	CONSTRAINT `outbox_status_check` CHECK(`status` IN ('pending', 'sent', 'acked', 'failed'))
);--> statement-breakpoint
CREATE INDEX `outbox_pending_idx` ON `outbox` (`status`);--> statement-breakpoint
CREATE INDEX `outbox_row_idx` ON `outbox` (`table_name`, `row_id`);--> statement-breakpoint
CREATE TABLE `sync_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`op_id` text,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`device_id` text,
	`base_version` integer NOT NULL,
	`local_version` integer,
	`server_version` integer,
	`local_payload` text,
	`server_payload` text,
	`resolution` text,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at_ms` integer NOT NULL,
	`resolved_at_ms` integer,
	`resolved_by` text,
	CONSTRAINT `sync_conflicts_status_check` CHECK(`status` IN ('open', 'resolved')),
	CONSTRAINT `sync_conflicts_resolution_check` CHECK(`resolution` IS NULL OR `resolution` IN ('merged', 'local-wins', 'server-wins', 'review', 'delete-wins', 'delete-conflict'))
);--> statement-breakpoint
CREATE INDEX `sync_conflicts_open_idx` ON `sync_conflicts` (`status`);--> statement-breakpoint
CREATE INDEX `sync_conflicts_row_idx` ON `sync_conflicts` (`table_name`, `row_id`);--> statement-breakpoint
CREATE TABLE `doc_sync` (
	`sha256` text PRIMARY KEY NOT NULL,
	`name` text,
	`size` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at_ms` integer NOT NULL,
	`uploaded_at_ms` integer,
	CONSTRAINT `doc_sync_status_check` CHECK(`status` IN ('pending', 'uploaded', 'downloaded', 'deleted'))
);--> statement-breakpoint
CREATE INDEX `doc_sync_status_idx` ON `doc_sync` (`status`);--> statement-breakpoint
