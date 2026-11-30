// التعريف القانوني الواحد للمخطط العلائقي — الموجة 2أ.
// هذا الملف هو «المصدر الواحد»: كل جدول معرَّف هنا كبيانات (اسم + أعمدة
// بالنوع المنطقي + فهارس + قواعد) — بلا أي استيراد من pg-core أو sqlite-core.
// المحوّلان الرقيقان schema-pg.ts وschema-sqlite.ts يترجمانه إلى جداول
// Drizzle لكل لهجة، وdrizzle-kit يولّد ملفات الهجرة SQL منهما.
// الخريطة القانونية للأنواع (§3.3 في مسودة التصميم):
//   text→text/TEXT، int→integer/INTEGER، money→integer/INTEGER (قروش)،
//   bool→boolean/INTEGER 0/1، ms→timestamptz/INTEGER (epoch ms)،
//   date→date/TEXT 'YYYY-MM-DD'، json→jsonb/TEXT، uuid→uuid/TEXT.
// ملاحظات التصحيح مقابل المسودة (§3.2) بعد قراءة الكود عند adb1ad73:
//   - entry_requests: بلا nid (لا يوجد حقل رقم قومي في editQ/impQ)،
//     وأُضيف hdate (تاريخ التعيين) وcname (شركة نص حر)؛ وcid يُمسح دائمًا
//     عند الحفظ (v.cid='') فـ company_id يبقى NULL عمليًا.
//   - vehicles: أُضيفت حقول CFL كاملة: type/model/color/owner/chassis/
//     licNo/licIssue/office/notes (photo/docs خارج المخطط — مستندات).
//   - tasks: أُضيفت notes/time/rem/rep؛ وpri في JSON ← priority هنا.

export type LogicalType = 'text' | 'int' | 'money' | 'bool' | 'ms' | 'date' | 'json' | 'uuid';

export interface ColumnDef {
  name: string;
  type: LogicalType;
  pk?: boolean;
  notNull?: boolean;
  unique?: boolean;
  defaultValue?: string | number | boolean;
  references?: { table: string; column: string };
}

export interface CheckDef {
  name: string;
  expr: string;
}

export interface IndexDef {
  name: string;
  columns: string[];
  unique?: boolean;
  where?: string | null;
  only?: 'pg' | 'sqlite';
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
  checks?: CheckDef[];
  indexes?: IndexDef[];
}

export const SCHEMA_VERSION = '2b.1';

const ms = (name: string, notNull = false): ColumnDef => ({ name, type: 'ms', notNull });
const ver = (): ColumnDef => ({ name: 'version', type: 'int', notNull: true, defaultValue: 1 });
const del = (): ColumnDef => ({ name: 'deleted_at', type: 'ms' });
const created = (): ColumnDef => ({ name: 'created_at_ms', type: 'ms' });
const updated = (): ColumnDef => ({ name: 'updated_at_ms', type: 'ms' });
const t = (name: string, notNull = false): ColumnDef => ({ name, type: 'text', notNull });
const d = (name: string): ColumnDef => ({ name, type: 'date' });

export const TABLES: TableDef[] = [
  {
    name: 'companies',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('name', true),
      // الموجة 2ب (هجرة 0001): حقول الشركة الإضافية — مثبَت وجودها في
      // البيانات الحية (قراءة aman-read 2026-11-30: كل الشركات السبع
      // تحمل no وsector وaddr)، فإسقاطها كان فرقًا غير مفسَّر.
      t('no'),
      t('sector'),
      t('addr'),
      // الموجة 2ج: نص البحث المطبَّع (hay) — مخزَّن لا محسوب (§5.2)،
      // تُعبئه المرآة عند الكتابة وتفهرسه جداول FTS5 (هجرة 0005).
      t('search_text'),
      del(),
      ver(),
      created(),
      updated(),
    ],
    indexes: [{ name: 'companies_name_idx', columns: ['name'] }],
  },
  {
    name: 'employees',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('code'),
      t('name', true),
      t('job'),
      { name: 'company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      t('insno'),
      t('nid'),
      d('start_date'),
      { name: 'wage_piasters', type: 'money', notNull: true, defaultValue: 0 },
      t('status'),
      d('end_date'),
      t('req_in'),
      d('req_in_date'),
      t('req_out'),
      d('req_out_date'),
      t('rtype'),
      t('phone'),
      t('nat'),
      t('qual'),
      t('ptype'),
      t('addr_b'),
      t('addr_d'),
      t('addr_g'),
      t('addr_s'),
      t('addr_v'),
      t('sector'),
      t('subcode'),
      t('dep'),
      t('in_st'),
      d('in_dt'),
      t('in_note'),
      t('out_st'),
      d('out_dt'),
      t('out_note'),
      t('notes'),
      d('nid_exp'),
      // الموجة 2ج: نص البحث المطبَّع (hay) — مخزَّن لا محسوب (§5.2).
      t('search_text'),
      del(),
      ver(),
      created(),
      updated(),
    ],
    checks: [{ name: 'employees_status_check', expr: `status IN ('active', 'resigned')` }],
    indexes: [
      { name: 'employees_company_id_idx', columns: ['company_id'] },
      { name: 'employees_nid_idx', columns: ['nid'] },
      { name: 'employees_code_idx', columns: ['code'] },
      { name: 'employees_insno_idx', columns: ['insno'] },
      { name: 'employees_status_idx', columns: ['status'] },
      { name: 'employees_status_company_idx', columns: ['status', 'company_id'] },
      { name: 'employees_updated_at_idx', columns: ['updated_at_ms'] },
    ],
  },
  {
    name: 'employee_moves',
    columns: [
      { name: 'id', type: 'text', pk: true },
      { name: 'employee_id', type: 'text', notNull: true, references: { table: 'employees', column: 'id' } },
      { name: 'from_company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      { name: 'to_company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      t('from_name'),
      t('to_name'),
      { name: 'move_date', type: 'date', notNull: true },
      t('note'),
      t('by_user'),
      ms('created_at_ms', true),
      // الموجة 2ب (هجرة 0001): الحذف الناعم يشمل الحركات — حركة تُزال من
      // S.emps[].moves يجب أن تُحذف ناعمًا لا فعليًا (E5).
      del(),
      ver(),
    ],
    indexes: [{ name: 'employee_moves_employee_idx', columns: ['employee_id'] }],
  },
  {
    name: 'entry_requests',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('name', true),
      t('code'),
      t('job'),
      d('hdate'),
      t('cname'),
      { name: 'company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      t('status'),
      // الموجة 2ج: نص البحث المطبَّع (hay) — مخزَّن لا محسوب (§5.2).
      t('search_text'),
      del(),
      ver(),
      created(),
      updated(),
    ],
    checks: [{ name: 'entry_requests_status_check', expr: `status IN ('قيد الانتظار', 'معتمد', 'مرفوض')` }],
    indexes: [{ name: 'entry_requests_status_idx', columns: ['status'] }],
  },
  {
    name: 'payroll_runs',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('month', true),
      t('file_name'),
      t('label'),
      { name: 'company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      ms('uploaded_at_ms'),
      { name: 'row_count', type: 'int' },
      del(),
      ver(),
    ],
    indexes: [{ name: 'payroll_runs_month_idx', columns: ['month'] }],
  },
  {
    name: 'payroll_items',
    columns: [
      { name: 'id', type: 'text', pk: true },
      { name: 'run_id', type: 'text', notNull: true, references: { table: 'payroll_runs', column: 'id' } },
      t('nid'),
      t('code'),
      t('name'),
      { name: 'wage_piasters', type: 'money' },
      { name: 'ded_piasters', type: 'money', notNull: true },
      del(),
      ver(),
    ],
    indexes: [
      { name: 'payroll_items_run_idx', columns: ['run_id'] },
      { name: 'payroll_items_nid_idx', columns: ['nid'] },
      { name: 'payroll_items_code_idx', columns: ['code'] },
    ],
  },
  {
    name: 'insurance_rules',
    columns: [
      { name: 'id', type: 'text', pk: true },
      { name: 'effective_from', type: 'date', notNull: true },
      d('effective_to'),
      { name: 'min_piasters', type: 'money', notNull: true },
      { name: 'max_piasters', type: 'money', notNull: true },
      { name: 'emp_bp', type: 'int', notNull: true },
      { name: 'er_bp', type: 'int', notNull: true },
      t('note'),
      ms('created_at_ms'),
      // تصحيح 2ب (كشفته الحزمة الذهبية wave2b): العمودان كانا غائبين في
      // 0000 ففشل UPDATE ... version=version+1 في applyRulesGroup.
      del(),
      ver(),
    ],
    indexes: [
      // فهرس فريد جزئي على الصف المفتوح — Postgres فقط (§3.4): في SQLite
      // يُفرض «صف مفتوح واحد» في المستودع. هذا فرق مصرَّح به في E1.
      { name: 'insurance_rules_open_unique', columns: [], unique: true, where: 'effective_to IS NULL', only: 'pg' },
    ],
  },
  {
    name: 'vehicles',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('plate', true),
      t('type'),
      t('model'),
      t('color'),
      t('owner'),
      t('chassis'),
      t('lic_no'),
      d('lic_issue'),
      d('licence_exp'),
      d('insurance_exp'),
      d('inspection_exp'),
      t('office'),
      t('notes'),
      // الموجة 2ج: نص البحث المطبَّع (hay) — مخزَّن لا محسوب (§5.2).
      t('search_text'),
      del(),
      ver(),
      created(),
      updated(),
    ],
    indexes: [{ name: 'vehicles_licence_exp_idx', columns: ['licence_exp'] }],
  },
  {
    name: 'tasks',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('title', true),
      t('notes'),
      d('due_date'),
      t('time'),
      t('priority'),
      t('rem'),
      t('rep'),
      // الموجة 2ج: نص البحث المطبَّع (hay) — مخزَّن لا محسوب (§5.2).
      t('search_text'),
      { name: 'done', type: 'bool', notNull: true, defaultValue: false },
      del(),
      ver(),
      created(),
      updated(),
    ],
    indexes: [{ name: 'tasks_due_done_idx', columns: ['due_date', 'done'] }],
  },
  {
    name: 'users',
    columns: [
      { name: 'id', type: 'text', pk: true },
      t('username', true),
      t('name'),
      t('salt', true),
      t('hash', true),
      { name: 'role', type: 'text', notNull: true, defaultValue: 'مدير' },
      { name: 'status', type: 'text', notNull: true, defaultValue: 'active' },
      created(),
      updated(),
      // الموجة 2ب (هجرة 0001): الحذف الناعم يشمل المستخدمين — مستخدم
      // يُحذف من ins_users يُحذف ناعمًا في المرآة لا فعليًا (E5).
      del(),
      ver(),
    ],
    checks: [{ name: 'users_status_check', expr: `status IN ('active', 'disabled')` }],
    indexes: [{ name: 'users_username_unique', columns: ['username'], unique: true }],
  },
  {
    name: 'audit_log',
    columns: [
      { name: 'id', type: 'uuid', pk: true },
      ms('ts', true),
      t('actor_u'),
      t('actor_name'),
      t('actor_role'),
      t('device'),
      t('action', true),
      t('entity_type'),
      t('entity_id'),
      { name: 'company_id', type: 'text', references: { table: 'companies', column: 'id' } },
      { name: 'before', type: 'json' },
      { name: 'after', type: 'json' },
      { name: 'meta', type: 'json' },
      t('result'),
      t('hash_prev', true),
      t('hash', true),
    ],
    checks: [{ name: 'audit_log_result_check', expr: `result IN ('ok', 'denied')` }],
    indexes: [
      { name: 'audit_log_ts_idx', columns: ['ts'] },
      { name: 'audit_log_entity_idx', columns: ['entity_type', 'entity_id'] },
      { name: 'audit_log_action_idx', columns: ['action'] },
    ],
  },
  {
    name: 'app_meta',
    columns: [
      { name: 'key', type: 'text', pk: true },
      t('value'),
    ],
  },
];

export const TABLE_NAMES: string[] = TABLES.map((t) => t.name);

export function tableDef(name: string): TableDef {
  const def = TABLES.find((t) => t.name === name);
  if (!def) throw new Error(`جدول غير معروف في المخطط القانوني: ${name}`);
  return def;
}
