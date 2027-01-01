#!/usr/bin/env node
// اختبارات ذهبية للنواة والمخطط — الموجة 2أ (بلا هجرة بيانات).
// الفكرة: حزمة aman-core (قواعد نقية + مخطط من مصدر واحد + تحويل تجريبي)
// تُختبر هنا في node فقط، بلا متصفح — عدا G-7 التي تستخدم sql.js الحقيقية
// (اعتماد desktop القائم) لتحميل الصفوف في SQLite وإعادة المطابقة فوقها.
// المجموعات الثماني (G-1..G-8) من مسودة التصميم §7.2:
//   G-1 تطابق المخطط (DDL الهجتين)، G-2 تغطية الحقول، G-3 التحويل
//   ذهابًا وإيابًا، G-4 القروش (معيار القرش الواحد)، G-5 الحذف الناعم،
//   G-6 القواعد المؤرخة، G-7 المطابقة فوق SQLite، G-8 سلسلة التدقيق.
// الاستخدام (من مجلد desktop):  node tests/golden/wave2a-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave2a-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها. خريطة المخطط (schema) وخريطة التغطية
// (coverage) مؤلَّفتان يدويًا من المسودة ولا يعيد --update توليدهما:
// أي اختلاف عن SQL المولَّد = فشل يجب إصلاحه لا تثبيته.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const updateMode = args.includes('--update');
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');
const CASES_PATH = path.join(HERE, 'wave2a-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave2a-expected.json');
const MATCH_CASES_PATH = path.join(HERE, 'cases.json');
const MATCH_EXPECTED_PATH = path.join(HERE, 'expected.json');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) {
    pass++;
    console.log(`✔ ${name}`);
  } else {
    fail++;
    console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`);
  }
  return ok;
}

// ---------- أدوات مساعدة ----------
function sha256Hex(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
function diffs(actual, expected, where, out) {
  diffsTol(actual, expected, where, out, 1e-9);
}
function diffsTol(actual, expected, where, out, tol) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      out.push(`${where}: الطول ${Array.isArray(actual) ? actual.length : typeof actual} بدل ${expected.length}`);
      return;
    }
    expected.forEach((e, i) => diffsTol(actual[i], e, `${where}[${i}]`, out, tol));
    return;
  }
  if (expected !== null && typeof expected === 'object') {
    for (const k of Object.keys(expected)) diffsTol(actual ? actual[k] : undefined, expected[k], `${where}.${k}`, out, tol);
    return;
  }
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || Math.abs(actual - expected) > tol) out.push(`${where}: ${actual} بدل ${expected}`);
    return;
  }
  if (actual !== expected) out.push(`${where}: ${JSON.stringify(actual)} بدل ${JSON.stringify(expected)}`);
}
const sortDeep = (v) => {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v !== null && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
  }
  return v;
};

// ---------- تحليل SQL المولَّد (G-1/G-2) ----------
// يقسم ملف الهجرة على '--> statement-breakpoint' ويستخرج: الجداول
// (الأعمدة وأنواعها الفيزيائية)، والفهارس، والمفاتيح الخارجية، والقيود.
function splitTopLevel(body) {
  const parts = [];
  let depth = 0, cur = '', inStr = null;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      cur += ch;
      if (ch === inStr && body[i - 1] !== '\\') inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"') { inStr = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}
function unq(s) {
  return s.trim().replace(/^["`]/, '').replace(/["`]$/, '');
}
function parseMigration(sqlText) {
  const tables = {};
  const indexes = [];
  const statements = sqlText.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean);
  for (const st of statements) {
    // هجرة 0001 (الموجة 2ب): ALTER TABLE ADD COLUMN — تُطبَّق على الجدول
    // المعرَّف في 0000 حتى يراها فحص تطابق المخطط G-1.
    const addCol = st.match(/^ALTER TABLE\s+["`]([^"`]+)["`]\s+ADD\s+(?:COLUMN\s+)?["`]([^"`]+)["`]\s+(.+?)\s*;?$/i);
    if (addCol) {
      const t = tables[addCol[1]];
      if (t) t.columns[addCol[2]] = addCol[3].replace(/\s+/g, ' ').trim().toLowerCase();
      continue;
    }
    const createTable = st.match(/^CREATE TABLE\s+["`]([^"`]+)["`]\s*\(([\s\S]*)\)\s*;?$/);
    if (createTable) {
      const [, name, body] = createTable;
      const cols = {};
      const fks = [];
      const checks = [];
      for (const part of splitTopLevel(body)) {
        const p = part.trim();
        if (!p) continue;
        const fk = p.match(/^FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES\s+["`]?([^"`\s(]+)["`]?\s*\(([^)]+)\)/i);
        if (fk) {
          fks.push({ columns: fk[1].split(',').map((x) => unq(x)), refTable: unq(fk[2].replace(/^public\./, '')), refColumns: fk[3].split(',').map((x) => unq(x)) });
          continue;
        }
        const ck = p.match(/^CONSTRAINT\s+["`]([^"`]+)["`]\s+CHECK\s*\(([\s\S]*)\)$/i);
        if (ck) {
          checks.push({ name: ck[1], expr: ck[2].replace(/\s+/g, ' ').trim() });
          continue;
        }
        const col = p.match(/^["`]([^"`]+)["`]\s+(.+)$/s);
        if (col) cols[col[1]] = col[2].replace(/\s+/g, ' ').trim().toLowerCase();
      }
      tables[name] = { columns: cols, fks, checks };
      continue;
    }
    const idx = st.match(/^CREATE\s+(UNIQUE\s+)?INDEX\s+["`]([^"`]+)["`]\s+ON\s+["`]?([^"`\s(]+)["`]?\s*(?:USING\s+\w+\s*)?\(([^)]*)\)\s*(WHERE\s+([\s\S]*?))?\s*;?$/i);
    if (idx) {
      const where = idx[6] ? idx[6].replace(/\s+/g, ' ').trim().replace(/;$/, '') : null;
      indexes.push({ name: idx[2], table: unq(idx[3]), unique: !!idx[1], columns: idx[4] ? idx[4].split(',').map((x) => unq(x)).filter(Boolean) : [], where });
      continue;
    }
    const alterFk = st.match(/^ALTER TABLE\s+["`]([^"`]+)["`]\s+ADD CONSTRAINT\s+["`]([^"`]+)["`]\s+FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES\s+(?:"public"\.)?["`]?([^"`\s(.]+)["`]?\s*\(([^)]+)\)/i);
    if (alterFk) {
      const t = tables[alterFk[1]];
      if (t) {
        t.fks.push({ columns: alterFk[3].split(',').map((x) => unq(x)), refTable: unq(alterFk[4].replace(/^public\./, '')), refColumns: alterFk[5].split(',').map((x) => unq(x)) });
      }
      continue;
    }
  }
  return { tables, indexes };
}

// الخريطة الفيزيائية ← المنطقية (§3.3): لكل لهجة، الأنواع الفيزيائية
// المسموحة لكل نوع منطقي. ملاحظة: text في SQLite قد تكون date أو json
// أو uuid — التمييز يأتي من خريطة expected.json المؤلَّفة، لا من SQL وحده.
const PHYS = {
  pg: {
    text: ['text'],
    int: ['integer'],
    money: ['integer'],
    bool: ['boolean'],
    ms: ['timestamp with time zone'],
    date: ['date'],
    json: ['jsonb'],
    uuid: ['uuid'],
  },
  sqlite: {
    text: ['text'],
    int: ['integer'],
    money: ['integer'],
    bool: ['integer'],
    ms: ['integer'],
    date: ['text'],
    json: ['text'],
    uuid: ['text'],
  },
};
function physicalBase(typeSql) {
  // يجرّد القيد والافتراضي: 'integer default 0 not null' ← 'integer'.
  const m = typeSql.match(/^(timestamp with time zone|double precision|[a-z ]+?)(?:\s+(?:default|not null|primary key|unique|check|references|generated).*|\(.*)?$/);
  return (m ? m[1] : typeSql).trim();
}

// ---------- تحميل البيانات ----------
const cases = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
const matchCases = JSON.parse(readFileSync(MATCH_CASES_PATH, 'utf8'));
const matchExpected = JSON.parse(readFileSync(MATCH_EXPECTED_PATH, 'utf8'));
let expected = {};
try {
  expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8'));
} catch { expected = {}; }
const freshExpected = {};

// ملفات الهجرة لكل لهجة (مرتبة بالاسم: 0000 ثم 0001…) — تُقرأ كلها
// متسلسلة: من الموجة 2ب صار لكل لهجة أكثر من ملف هجرة واحد.
// تُستثنى الهجرات اليدوية التي تحمل العلامة `aman:requires-fts5`
// (الموجة 2ج، 0005) أو `aman:handwritten` (الموجة 4، 0006): فهي
// ليست DDL مولَّداً من Drizzle، وعقد هذه الحزمة هو «المخطط المولَّد
// = المخطط المؤلَّف»؛ و0005 تُختبَر في حزمة wave2c (C-6) و0006 في
// حزمة wave4 (W4-0.3) لا هنا.
function migrationSql(dialect) {
  const dir = path.join(ROOT, 'packages', 'aman-core', 'drizzle', dialect);
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .filter((f) => {
      const text = readFileSync(path.join(dir, f), 'utf8');
      return !text.includes('aman:requires-fts5') && !text.includes('aman:handwritten');
    });
  if (!files.length) throw new Error(`لا توجد ملفات هجرة في drizzle/${dialect}`);
  return files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n--> statement-breakpoint\n');
}
const pgSql = migrationSql('pg');
const sqliteSql = migrationSql('sqlite');
const pg = parseMigration(pgSql);
const lite = parseMigration(sqliteSql);

// ================= G-1: تطابق المخطط =================
console.log('\n— G-1: تطابق المخطط (DDL الهجتين) —');
{
  const expSchema = expected.schema || {};
  const out = [];
  for (const [table, cols] of Object.entries(expSchema)) {
    for (const [col, logical] of Object.entries(cols)) {
      for (const [dialect, parsed] of [['pg', pg], ['sqlite', lite]]) {
        const t = parsed.tables[table];
        if (!t) { out.push(`${table}: الجدول غائب في ${dialect}`); continue; }
        const phys = t.columns[col];
        if (phys === undefined) { out.push(`${table}.${col}: العمود غائب في ${dialect}`); continue; }
        const base = physicalBase(phys);
        if (!PHYS[dialect][logical].includes(base)) {
          out.push(`${table}.${col}: النوع الفيزيائي في ${dialect} هو '${base}' وليس من ${JSON.stringify(PHYS[dialect][logical])} (المنطقي ${logical})`);
        }
      }
    }
  }
  // بلا جداول/أعمدة زائدة عن الخريطة المؤلَّفة.
  for (const [dialect, parsed] of [['pg', pg], ['sqlite', lite]]) {
    for (const [table, t] of Object.entries(parsed.tables)) {
      if (!expSchema[table]) out.push(`${table}: جدول زائد في ${dialect} عن الخريطة`);
      else for (const col of Object.keys(t.columns)) {
        if (!expSchema[table][col]) out.push(`${table}.${col}: عمود زائد في ${dialect} عن الخريطة`);
      }
    }
  }
  check('G-1.1: كل جدول/عمود في الخريطة المؤلَّفة موجود بالنوع الصحيح في الهجتين وبلا زوائد', out.length === 0, out.slice(0, 8).join(' | '));

  // الفهارس: نفس المجموعة في الهجتين عدا الفهرس الجزئي المصرح به.
  const allowed = new Set(expected.allowedDiffs?.indexesPgOnly || []);
  const key = (i) => `${i.table}.${i.name}(${i.columns.join(',')})${i.unique ? ' unique' : ''}${i.where ? ' where ' + i.where : ''}`;
  const pgIdx = new Set(pg.indexes.filter((i) => !allowed.has(i.name)).map(key));
  const liteIdx = new Set(lite.indexes.map(key));
  const idxOut = [];
  for (const k of pgIdx) if (!liteIdx.has(k)) idxOut.push(`فهرس في pg فقط: ${k}`);
  for (const k of liteIdx) if (!pgIdx.has(k)) idxOut.push(`فهرس في sqlite فقط: ${k}`);
  check('G-1.2: الفهارس متطابقة بين الهجتين عدا الفرق المصرح به (insurance_rules_open_unique في pg فقط)', idxOut.length === 0, idxOut.slice(0, 5).join(' | '));
  check('G-1.3: الفهرس الجزئي insurance_rules_open_unique موجود في pg فعلًا', pg.indexes.some((i) => i.name === 'insurance_rules_open_unique' && i.where === 'effective_to IS NULL'));

  // المفاتيح الخارجية: نفس المجموعة في الهجتين.
  const fkKey = (t, f) => `${t}:(${f.columns.join(',')})->${f.refTable}(${f.refColumns.join(',')})`;
  const pgFk = new Set(Object.entries(pg.tables).flatMap(([t, tb]) => tb.fks.map((f) => fkKey(t, f))));
  const liteFk = new Set(Object.entries(lite.tables).flatMap(([t, tb]) => tb.fks.map((f) => fkKey(t, f))));
  const fkOut = [];
  for (const k of pgFk) if (!liteFk.has(k)) fkOut.push(`FK في pg فقط: ${k}`);
  for (const k of liteFk) if (!pgFk.has(k)) fkOut.push(`FK في sqlite فقط: ${k}`);
  check('G-1.4: المفاتيح الخارجية متطابقة بين الهجتين', fkOut.length === 0, fkOut.slice(0, 5).join(' | '));

  // القيود CHECK: نفس المجموعة في الهجتين (نصًا بعد التطبيع).
  const ckKey = (t, c) => `${t}:${c.name}:${c.expr}`;
  const pgCk = new Set(Object.entries(pg.tables).flatMap(([t, tb]) => tb.checks.map((c) => ckKey(t, c))));
  const liteCk = new Set(Object.entries(lite.tables).flatMap(([t, tb]) => tb.checks.map((c) => ckKey(t, c))));
  const ckOut = [];
  for (const k of pgCk) if (!liteCk.has(k)) ckOut.push(`CHECK في pg فقط: ${k}`);
  for (const k of liteCk) if (!pgCk.has(k)) ckOut.push(`CHECK في sqlite فقط: ${k}`);
  check('G-1.5: قيود CHECK متطابقة بين الهجتين', ckOut.length === 0, ckOut.slice(0, 5).join(' | '));

  check('G-1.6: 12 جدولًا بالضبط في كل لهجة', Object.keys(pg.tables).length === 12 && Object.keys(lite.tables).length === 12, `pg=${Object.keys(pg.tables).length} sqlite=${Object.keys(lite.tables).length}`);
}

// ================= G-2: تغطية الحقول =================
console.log('\n— G-2: تغطية الحقول —');
{
  const cov = expected.coverage || [];
  const out = [];
  for (const c of cov) {
    for (const [dialect, parsed] of [['pg', pg], ['sqlite', lite]]) {
      const t = parsed.tables[c.table];
      if (!t || t.columns[c.column] === undefined) out.push(`${c.json} ← ${c.table}.${c.column} غائب في ${dialect}`);
    }
  }
  check(`G-2.1: كل مسار JSON في خريطة التغطية (${cov.length} مسارًا) له عمود في الهجتين`, out.length === 0, out.slice(0, 8).join(' | '));
  // حقول JSON الموثقة في §3.2 بلا عمود = ثغرة تغطية.
  const docFields = ['emps.id', 'emps.code', 'emps.name', 'emps.job', 'emps.cid', 'emps.insno', 'emps.nid', 'emps.start', 'emps.wage', 'emps.status', 'emps.end', 'emps.reqIn', 'emps.reqOut', 'emps.phone', 'emps._u', 'emps.moves', 'reqs.id', 'reqs.name', 'reqs.code', 'reqs.job', 'reqs.hdate', 'reqs.cname', 'reqs.status', 'pay.id', 'pay.month', 'pay.file', 'pay.lbl', 'pay.rows[].nid', 'pay.rows[].code', 'pay.rows[].name', 'pay.rows[].wage', 'pay.rows[].ded', 'cars.plate', 'cars.type', 'cars.model', 'cars.color', 'cars.owner', 'cars.chassis', 'cars.licNo', 'cars.licExp', 'cars.insExp', 'cars.inspExp', 'tasks.title', 'tasks.notes', 'tasks.due', 'tasks.pri', 'tasks.done'];
  const covered = new Set(cov.map((c) => c.json));
  const missing = docFields.filter((f) => !covered.has(f));
  check('G-2.2: كل حقل JSON موثَّق في §3.2 مغطى بعمود', missing.length === 0, missing.join(', '));
}

// ================= G-3: التحويل ذهابًا وإيابًا =================
console.log('\n— G-3: التحويل ذهابًا وإيابًا —');
const S = { cfg: cases.cfg, companies: cases.companies, emps: cases.employees, reqs: cases.reqs, pay: cases.pay, tasks: cases.tasks, cars: cases.cars, log: [] };
let rows;
{
  rows = core.toRows(S, { users: cases.users });
  const counts = {};
  for (const [k, v] of Object.entries(rows)) counts[k] = v.length;
  freshExpected.conversion = { counts };
  const expCounts = expected.conversion?.counts;
  const out = [];
  if (expCounts) diffs(counts, expCounts, 'counts', out);
  check('G-3.1: أعداد الصفوف المولَّدة مطابقة للمتوقع', out.length === 0, out.join(' | '));
  check('G-3.2: صف كشف بلا nid ولا code ولا اسم يُسقط (R-M1) — صف واحد من 6', rows.payroll_items.length === 5, `items=${rows.payroll_items.length}`);
  const back = core.toJSON(rows);
  const report = core.verify(S, rows);
  check('G-3.3: تحويل ذهابًا وإيابًا كامل (أعداد + تطابق سجل + تطابق كامل)', report.ok, report.problems.slice(0, 5).join(' | '));
  const svc = core.createDataService(S);
  check('G-3.4: DataService تقرأ فوق S (6 موظفين، 2 شركتين، 6 صفوف كشف في S — الساقط يُحذف في toRows لا في S)', svc.employees.list().length === 6 && svc.companies.list().length === 2 && svc.payroll.items('p1').length === 6);
  check('G-3.5: DataService.rules.at تعيد قاعدة البذرة للشهر الحالي', svc.rules.at('2026-09-01').emp_bp === 1100 && svc.rules.at('2026-09-01').er_bp === 1875);
}

// ================= G-4: القروش =================
console.log('\n— G-4: القروش (معيار القرش الواحد) —');
{
  const rule = core.SEED_RULE_ROW;
  const edge = {};
  for (const e of cases.employees) {
    const r = core.calcPiasters(e, rule);
    edge[e.id] = r;
  }
  freshExpected.piasters = { edge };
  const out = [];
  if (expected.piasters?.edge) diffs(edge, expected.piasters.edge, 'piasters.edge', out);
  check('G-4.1: حساب القروش للحالات الحدّية مطابق للمتوقع', out.length === 0, out.join(' | '));
  // نصف لأعلى: 2700.005 جنيه ← 270001 قرش (وليس 270000).
  check('G-4.2: تقريب نصف لأعلى على حد النصف (2700.005 ← 270001)', core.toPiasters(2700.005) === 270001 && core.roundHalfUp(2.5) === 3);
  // معيار القرش الواحد: على حالات المطابقة الحقيقية (PR 27) لا يختلف
  // حساب القروش عن الحساب العائم بأكثر من قرش واحد لكل موظف/شهر.
  let worst = 0;
  for (const e of matchCases.employees) {
    const fl = core.calc(e, core.DEFAULT_RULES);
    const pi = core.calcPiasters(e, rule);
    worst = Math.max(worst, Math.abs(fl.a * 100 - pi.a), Math.abs(fl.b * 100 - pi.b));
  }
  check('G-4.3: معيار القرش الواحد — أقصى فرق بين العائم والقروش على حالات PR 27 ≤ قرش واحد', worst <= 1, `worst=${worst}`);
  // نفس المعيار على كل أجر صحيح في [0..25000] بفاصل 37 جنيهًا.
  let worstSweep = 0;
  for (let w = 0; w <= 25000; w += 37) {
    const fl = core.calc({ wage: w }, core.DEFAULT_RULES);
    const pi = core.calcPiasters({ wage: w }, rule);
    worstSweep = Math.max(worstSweep, Math.abs(fl.a * 100 - pi.a), Math.abs(fl.b * 100 - pi.b));
  }
  check('G-4.4: مسح الأجور 0..25000: الفرق ≤ قرش واحد', worstSweep <= 1, `worst=${worstSweep}`);
}

// ================= G-5: الحذف الناعم =================
console.log('\n— G-5: الحذف الناعم —');
{
  const r2 = core.toRows(S);
  const before = core.visibleRows(r2, 'employees').length;
  const okDel = core.softDelete(r2, 'employees', 'e1', 1790000007000);
  const afterDel = core.visibleRows(r2, 'employees').length;
  const row = r2.employees.find((x) => x.id === 'e1');
  check('G-5.1: softDelete يضبط deleted_at ولا يمحو الصف', okDel && row.deleted_at === 1790000007000 && r2.employees.length === before, `visible=${afterDel}`);
  const back = core.toJSON(r2);
  check('G-5.2: الموظف المحذوف يستثنى من العرض الحي (5 بدل 6)', back.emps.length === 5 && !back.emps.some((e) => e.id === 'e1'), `emps=${back.emps.length}`);
  const stats = core.stats(back.emps);
  check('G-5.3: الموظف المحذوف يستثنى من stats (المؤمن عليهم 4 بدل 5)', stats.act === 4, `act=${stats.act}`);
  const rec = core.reconAll(back, '2026-09', back.cfg);
  // سلوك صحيح موثَّق: صف الكشف الخاص بالموظف المحذوف لم يعد له صاحب،
  // فيظهر كبند 'unk' (خصم على اسم غير مسجل) — لا يُفقد بصمت.
  check('G-5.4: الموظف المحذوف يستثنى من reconAll، وصف كشفه يظهر unk (6 بنود: 4 للموظفين + unk للاسم الغريب + unk لصف المحذوف)', !rec.it.some((it) => it.e?.id === 'e1') && rec.it.length === 6 && rec.it.some((it) => it.t === 'unk' && it.ps[0]?.code === 'E-1'), `items=${rec.it.length}`);
  const okRestore = core.restoreRow(r2, 'employees', 'e1');
  const back2 = core.toJSON(r2);
  check('G-5.5: الاستعادة تعيد الموظف للعرض الحي (6)', okRestore && back2.emps.length === 6);
  freshExpected.softDelete = { before, afterDelete: afterDel, afterRestore: back2.emps.length };
}

// ================= G-6: القواعد المؤرخة =================
console.log('\n— G-6: القواعد المؤرخة —');
{
  const rules = cases.rules;
  const at = {
    at2024: core.ruleAt(rules, '2024-06-15')?.id ?? null,
    at2026: core.ruleAt(rules, '2026-09-01')?.id ?? null,
    atBefore: core.ruleAt(rules, '2019-01-01')?.id ?? null,
  };
  freshExpected.rules = { at, validateOk: true };
  const out = [];
  if (expected.rules) {
    diffs(at, expected.rules.at, 'rules.at', out);
    check('G-6.1: ruleAt تعيد الصف الساري لكل تاريخ (2024 ← القديمة، 2026 ← البذرة، 2019 ← لا شيء)', out.length === 0, out.join(' | '));
  } else {
    check('G-6.1: ruleAt تعيد الصف الساري لكل تاريخ (2024 ← القديمة، 2026 ← البذرة، 2019 ← لا شيء)', at.at2024 === 'r-old' && at.at2026 === 'seed' && at.atBefore === null, JSON.stringify(at));
  }
  const okProblems = core.validateRules(rules);
  check('G-6.2: مجموعة القواعد (قديمة + بذرة) سليمة: صف مفتوح واحد وبلا تداخل ولا فجوة', okProblems.length === 0, okProblems.join(' | '));
  const piOld = core.calcPiasters({ wage: 5000 }, core.ruleAt(rules, '2024-06-15'));
  const piNew = core.calcPiasters({ wage: 5000 }, core.ruleAt(rules, '2026-09-01'));
  check('G-6.3: حساب الشهر القديم بالقاعدة القديمة (5000 ← 50000 قرش حصة موظف) والجديد بالجديدة (55000)', piOld.a === 50000 && piOld.b === 90000 && piNew.a === 55000 && piNew.b === 93750, `old=${piOld.a}/${piOld.b} new=${piNew.a}/${piNew.b}`);
  const bad = [...rules, { id: 'r-bad', effective_from: '2026-06-01', effective_to: null, min_piasters: 270000, max_piasters: 1670000, emp_bp: 1100, er_bp: 1875, note: 'مفتوح ثانٍ', created_at_ms: null }];
  const badProblems = core.validateRules(bad);
  check('G-6.4: validateRules يكشف صفين مفتوحين', badProblems.some((p) => p.includes('صفوف مفتوحة')), badProblems.join(' | '));
}

// ================= G-7: المطابقة فوق SQLite =================
console.log('\n— G-7: المطابقة فوق SQLite —');
{
  // (أ) إثبات الاستخراج الحرفي: محرك index.html الأصلي مقابل النواة،
  // على حالات المطابقة الحقيقية (PR 27) — يجب أن يتطابقا حرفيًا.
  // نفس طريقة الاستخراج في run.mjs (PR 27): النص الحرفي من index.html.
  function mustFind(src, re, what, file) {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من ${file} — تغيّر شكل الكود؟`);
    return m[0];
  }
  function extractMatching(html, file) {
    const parts = {
      qpy: mustFind(html, /const Q=\(\)=>[^\n]*,TOL=[0-9.]+;/, 'Q/PY/TOL', file),
      cn: mustFind(html, /const cn=id=>[^\n]*\n/, 'cn', file),
      bl: mustFind(html, /function bl\(b\)\{[^\n]*\n/, 'bl', file),
      calc: mustFind(html, /function calc\(e,date\)\{[^\n]*\n/, 'calc', file),
      insIn: mustFind(html, /const insIn=\(e,mo\)=>[^\n]*\n/, 'insIn', file),
      reconAll: mustFind(html, /function reconAll\(mo\)\{[\s\S]*?return\{it,bs,s:\{n,exp:ex,ded:rows\.reduce\(\(a,p\)=>a\+p\.ded,0\)\}\}\}\n/, 'reconAll', file),
      tt: mustFind(html, /const TT=\{[^\n]*?,GOOD=\['ok'\];\n/, 'TT/GOOD', file),
    };
    const src = Object.values(parts).join('\n');
    const factory = new Function('S', `${src}\n;return { reconAll, calc, insIn, TT, GOOD, TOL };`);
    return { factory, src };
  }
  function projectOrig(r) {
    return r.it.map((i) => {
      const o = i.e || i.ps[0] || {};
      return { code: o.code || '', name: o.name || '', t: i.t, exp: i.exp, ded: i.ded, pw: i.pw, pcs: i.pcs, m: i.m };
    });
  }
  const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const desk = extractMatching(deskHtml, 'desktop/index.html');
  const andr = extractMatching(andrHtml, 'android/index.html');
  check('G-7.0: مصدر محرك المطابقة متطابق بين الديسكتوب والأندرويد', desk.src === andr.src);
  const mData = {
    cfg: { ...matchCases.cfg },
    companies: matchCases.companies.map((c) => ({ ...c })),
    emps: matchCases.employees.map((e) => ({ ...e })),
    reqs: (matchCases.reqs || []).map((r) => ({ ...r })),
    pay: matchCases.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
    tasks: [], cars: [], log: [],
  };
  const engD = desk.factory(mData);
  const origRec = engD.reconAll(matchCases.month);
  const coreRec = core.reconAll(mData, matchCases.month, matchCases.cfg);
  const out = [];
  diffs(projectOrig(coreRec), projectOrig(origRec), 'items', out);
  diffs(coreRec.s, origRec.s, 'summary', out);
  check('G-7.1: reconAll في النواة = reconAll الأصلية في index.html على حالات PR 27 (نفس البنود والملخص)', out.length === 0, out.slice(0, 4).join(' | '));
  const outG72 = [];
  diffs(projectOrig(coreRec), matchExpected.items, 'items', outG72);
  diffs(coreRec.s, matchExpected.summary, 'summary', outG72);
  check('G-7.2: نواة المطابقة تعيد المتوقع الذهبي لـ PR 27', outG72.length === 0, outG72.slice(0, 4).join(' | '));

  // (ب) المطابقة فوق SQLite حقيقية: DDL المولَّد + الصفوف المولَّدة
  // تُحمَّل في sql.js، وتُقرأ من جديد، ثم تُطابَق فوقها.
  const sqlJsPath = path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', 'sql-wasm.js');
  const initSqlJs = (await import(pathToFileURL(sqlJsPath).href)).default;
  const SQL = await initSqlJs({ locateFile: (f) => path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', f) });
  const db = new SQL.Database();
  for (const st of sqliteSql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
    db.run(st);
  }
  check('G-7.3: DDL المولَّد لـ SQLite يعمل حرفيًا في sql.js (12 جدولًا + فهارس)', db.exec("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0].values[0][0] === 12);
  const insert = (table, row) => {
    const keys = Object.keys(row);
    const vals = keys.map((k) => {
      const v = row[k];
      if (v === null || v === undefined) return null;
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    });
    db.run(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`, vals);
  };
  for (const [table, list] of Object.entries(rows)) {
    for (const row of list) insert(table, row);
  }
  const readBack = (table) => db.exec(`SELECT * FROM "${table}"`)[0]?.values.map((vals) => Object.fromEntries(db.exec(`SELECT * FROM "${table}"`)[0].columns.map((c, i) => [c, vals[i]]))) ?? [];
  const backRows = {};
  for (const table of Object.keys(rows)) {
    backRows[table] = readBack(table).map((r) => {
      // فك JSON النصي في sqlite وإعادة الأنواع.
      const out2 = {};
      for (const [k, v] of Object.entries(r)) {
        if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
          try { out2[k] = JSON.parse(v); continue; } catch { /* ليس JSON */ }
        }
        out2[k] = v;
      }
      return out2;
    });
  }
  const backS = core.toJSON(backRows);
  const report = core.verify(S, backRows);
  check('G-7.4: دورة JSON ← SQLite ← JSON كاملة (نفس البيانات)', report.ok, report.problems.slice(0, 5).join(' | '));
  const recSqlite = core.reconAll(backS, '2026-09', backS.cfg);
  const recDirect = core.reconAll(S, '2026-09', S.cfg);
  const out2 = [];
  // تسامح قرش واحد (0.01 ج.م): التحويل بالقروش يفقد ما دون القرش —
  // مثلًا أجر 2700.005 يعود 2700.01 — فالفرق دون القرش مقبول هنا
  // (معيار القرش الواحد من G-4 نفسه).
  diffsTol(projectOrig(recSqlite), projectOrig(recDirect), 'items', out2, 0.01);
  diffsTol(recSqlite.s, recDirect.s, 'summary', out2, 0.01);
  check('G-7.5: المطابقة فوق SQLite = المطابقة فوق JSON (بتسامح قرش واحد)', out2.length === 0, out2.slice(0, 4).join(' | '));
  db.close();
}

// ================= G-8: سلسلة التدقيق =================
console.log('\n— G-8: سلسلة التدقيق —');
{
  const entries = [];
  const evs = [
    { kind: 'login', at: 1790000000000, actor: 'admin', note: 'دخول' },
    { kind: 'export', at: 1790000001000, actor: 'admin', note: 'تصدير كشف' },
    { kind: 'edit', at: 1790000002000, actor: 'admin', note: 'تعديل أجر' },
    { kind: 'delete', at: 1790000003000, actor: 'admin', note: 'حذف موظف' },
  ];
  for (const ev of evs) entries.push(core.appendAudit(entries, ev, sha256Hex));
  const okChain = core.verifyAuditChain(entries, sha256Hex);
  check('G-8.1: سلسلة التدقيق السليمة تتحقق', okChain.ok, okChain.problems.join(' | '));
  const tampered = structuredClone(entries);
  tampered[1].note = 'تصدير كشف آخر';
  const t1 = core.verifyAuditChain(tampered, sha256Hex);
  const deleted = structuredClone(entries);
  deleted.splice(2, 1);
  const t2 = core.verifyAuditChain(deleted, sha256Hex);
  const inserted = structuredClone(entries);
  inserted.splice(1, 0, { ...entries[1], note: 'مُدخل خفي' });
  const t3 = core.verifyAuditChain(inserted, sha256Hex);
  check('G-8.2: التعديل في المنتصف يُكتشف', !t1.ok, t1.problems.join(' | '));
  check('G-8.3: الحذف من المنتصف يُكتشف', !t2.ok, t2.problems.join(' | '));
  check('G-8.4: الإدراج في المنتصف يُكتشف', !t3.ok, t3.problems.join(' | '));
  check('G-8.5: إخفاء الرقم القومي (أول 3 + آخر 4)', core.maskNid('29101011234567') === '291****4567' && core.maskNid('') === '' && core.maskNid(null) === '');
  freshExpected.audit = { chainOk: okChain.ok, tamperedDetected: !t1.ok, deletedDetected: !t2.ok, insertedDetected: !t3.ok };
}

// ================= --update =================
if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  console.log('\n--update: كتبت ' + EXPECTED_PATH);
}

console.log(`\nالمجموع: ${pass} ناجح • ${fail} فاشل`);
process.exit(fail ? 1 : 0);
