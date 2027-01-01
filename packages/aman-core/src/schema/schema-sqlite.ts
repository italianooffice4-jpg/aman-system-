// ترجمة التعريف القانوني (schema-core.ts) إلى جداول Drizzle لـ SQLite.
// محوّل رقيق: بلا منطق شغل — كل قرار نوعي يعيش في schema-core.ts والخريطة §3.3.
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/sqlite-core';
import { TABLES } from './schema-core.js';
import type { ColumnDef, TableDef } from './schema-core.js';

type AnyCol = ReturnType<typeof text>;

function sqliteColumn(c: ColumnDef, tables: Record<string, unknown>): AnyCol {
  let col: AnyCol;
  switch (c.type) {
    case 'text':
      col = text(c.name);
      break;
    case 'int':
    case 'money':
      col = integer(c.name);
      break;
    case 'bool':
      col = integer(c.name, { mode: 'boolean' });
      break;
    case 'ms':
      col = integer(c.name, { mode: 'number' });
      break;
    case 'date':
      col = text(c.name);
      break;
    case 'json':
      col = text(c.name, { mode: 'json' });
      break;
    case 'uuid':
      col = text(c.name);
      break;
    default:
      throw new Error(`نوع منطقي غير معروف: ${c.type}`);
  }
  if (c.pk) col = col.primaryKey();
  if (c.notNull) col = col.notNull();
  if (c.unique) col = col.unique();
  if (c.defaultValue !== undefined) col = col.default(c.defaultValue as never);
  if (c.references) {
    const target = tables[c.references.table] as Record<string, AnyCol> | undefined;
    if (!target) throw new Error(`جدول مرجعي غير مبني بعد: ${c.references.table}`);
    const targetCol = target[c.references.column];
    if (!targetCol) throw new Error(`عمود مرجعي غير موجود: ${c.references.table}.${c.references.column}`);
    col = col.references(() => targetCol);
  }
  return col;
}

function buildSqliteTable(def: TableDef, tables: Record<string, unknown>) {
  const cols: Record<string, AnyCol> = {};
  for (const c of def.columns) cols[c.name] = sqliteColumn(c, tables);
  const table = sqliteTable(
    def.name,
    cols,
    (t) => {
      const extra: Record<string, unknown> = {};
      for (const chk of def.checks ?? []) extra[chk.name] = check(chk.name, sql.raw(chk.expr));
      for (const idx of def.indexes ?? []) {
        if (idx.only && idx.only !== 'sqlite') continue;
        const colsOf = idx.columns.map((name) => (t as Record<string, AnyCol>)[name]);
        if (idx.columns.length === 0) {
          const b = (idx.unique ? uniqueIndex(idx.name) : index(idx.name)).on(sql`1`);
          extra[idx.name] = idx.where ? b.where(sql.raw(idx.where)) : b;
        } else {
          const b = (idx.unique ? uniqueIndex(idx.name) : index(idx.name)).on(...colsOf);
          extra[idx.name] = idx.where ? b.where(sql.raw(idx.where)) : b;
        }
      }
      return extra;
    },
  );
  return table;
}

const tables: Record<string, unknown> = {};
for (const def of TABLES) tables[def.name] = buildSqliteTable(def, tables);

export const companies = tables.companies;
export const employees = tables.employees;
export const employeeMoves = tables.employee_moves;
export const entryRequests = tables.entry_requests;
export const payrollRuns = tables.payroll_runs;
export const payrollItems = tables.payroll_items;
export const insuranceRules = tables.insurance_rules;
export const vehicles = tables.vehicles;
export const tasks = tables.tasks;
export const users = tables.users;
export const auditLog = tables.audit_log;
export const appMeta = tables.app_meta;
export const schema = tables;
