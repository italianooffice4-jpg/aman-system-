#!/usr/bin/env node
// اختبارات ذهبية للأسس — الموجة 4، الخطوة 4-0 (Outbox + قفل version).
// node فقط بلا متصفح وبلا شبكة: جهازان محاكيان = نسختان من المرآة +
// طابورين + خادم محاكى بنفس منطق aman-sync (فحص version + عدم تكرار
// بالـ op_id). المجموعات (من مسودة الموجة 4 §6):
//   W4-0 الأسس (هجرة 0006 + الحزمة + المفاتيح + الغراء + cloudStat)
//   W4-1 الطابور والترتيب (تسجيل داخل المعاملة + إعادة تشغيل + عدم تكرار)
//   W4-2 قفل version والتعارض (قواعد §4.4 الحتمية + سجل التعارضات)
//   W4-3 بلا اتصال ثم دمج (عمل دون اتصال ثم اتصال + احتفاظ + إيقاف المفتاح)
//   W4-4 الفحص الثابت (لا UPDATE بلا version+1 في المرآة)
// الاستخدام (من مجلد desktop):  node tests/golden/wave4-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave4-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها.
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
const CASES_PATH = path.join(HERE, 'wave4-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave4-expected.json');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
function sha256Hex(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
function diffs(actual, expected, where, out) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      out.push(`${where}: الطول ${Array.isArray(actual) ? actual.length : typeof actual} بدل ${expected.length}`);
      return;
    }
    expected.forEach((e, i) => diffs(actual[i], e, `${where}[${i}]`, out));
    return;
  }
  if (expected !== null && typeof expected === 'object') {
    for (const k of Object.keys(expected)) diffs(actual ? actual[k] : undefined, expected[k], `${where}.${k}`, out);
    return;
  }
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || Math.abs(actual - expected) > 1e-9) out.push(`${where}: ${actual} بدل ${expected}`);
    return;
  }
  if (actual !== expected) out.push(`${where}: ${JSON.stringify(actual)} بدل ${JSON.stringify(expected)}`);
}

const cases = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
let expected = {};
try { expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8')); } catch { expected = {}; }
const freshExpected = {};

// ---------- sql.js + الهجرات ----------
const sqlJsPath = path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', 'sql-wasm.js');
const initSqlJs = (await import(pathToFileURL(sqlJsPath).href)).default;
const SQL = await initSqlJs({ locateFile: (f) => path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', f) });
const sqlDir = path.join(ROOT, 'packages', 'aman-core', 'drizzle', 'sqlite');
const migrationFiles = readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
const migrations = migrationFiles.map((f) => ({ tag: f.slice(0, 4), sql: readFileSync(path.join(sqlDir, f), 'utf8') }));

// ساعة حتمية للاختبارات.
let clock = 1796000000000;
const now = () => clock;
const advance = (ms) => { clock += ms; };
const clone = (o) => JSON.parse(JSON.stringify(o));
const w2bCases = JSON.parse(readFileSync(path.join(HERE, 'wave2b-cases.json'), 'utf8'));

// ---------- مصنع خدمة اختبارية (جهاز محاكى) ----------
function makeService(S0, device) {
  let cur = S0;
  const storageMap = new Map();
  const storage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => { storageMap.set(k, String(v)); },
  };
  const ds = core.createDataService({
    getStore: () => cur,
    getUsers: () => [],
    SQL, migrations, hashFn: sha256Hex, now, device,
    storage,
    hooks: {
      save: () => {},
      saveUsers: () => {},
      setDualWrite: () => {},
      deleteFile: () => {},
    },
    getActor: () => ({ u: 'admin', name: 'المدير', role: 'مدير' }),
    onEvent: () => {},
    idFn: (() => { let n = 0; return () => `w4-${device}-${++n}`; })(),
    syncDeviceId: device,
    syncOpIdFn: (() => { let n = 0; return () => `${device}-op-${++n}`; })(),
  });
  // touch: ما يفعله stamp() في التطبيق — ختم _u عند تعديل سجل.
  const touch = (table, id) => {
    const list = cur[table === 'employees' ? 'emps' : table === 'tasks' ? 'tasks' : table] || [];
    const row = list.find((x) => x.id === id);
    if (row) row._u = ++clock;
  };
  return {
    ds, storage, touch,
    getS: () => cur,
    enableOutbox: () => storage.setItem('ins_sync_outbox', '1'),
    disableOutbox: () => storage.setItem('ins_sync_outbox', '0'),
  };
}
function openFresh(svc) {
  const r = svc.ds.open(null);
  if (!r.ok) throw new Error('open failed: ' + JSON.stringify(r));
  const b = svc.ds.backfill();
  if (!b.ok) throw new Error('backfill failed: ' + JSON.stringify(b));
}
function seedRows(svc) {
  // لقطة الأساس (قبل أي تعديل) لكل الجداول الستة — بذرة الخادم المحاكى.
  const out = {};
  for (const t of ['companies', 'employees', 'entry_requests', 'payroll_runs', 'payroll_items', 'tasks', 'vehicles']) {
    try { out[t] = svc.ds.mirror.readRows(t).map((r) => ({ ...r })); } catch { out[t] = []; }
  }
  return out;
}

// ---------- خادم محاكى بنفس منطق aman-sync (§4.3) ----------
// يطبّق عملية إن كان version الخادم == base_version؛ وإن كان أكبر
// يعيد تعارضاً (بلا تطبيق)؛ والمعرف المكرر يُتجاهل (عدم تكرار).
function createSimServer(seed) {
  const rows = new Map(); // table:id -> row
  const applied = new Set();
  for (const [table, list] of Object.entries(seed || {})) {
    for (const r of list) rows.set(`${table}:${r.id}`, { ...r });
  }
  async function send(batch) {
    const acked = [];
    const conflicts = [];
    for (const op of batch) {
      if (applied.has(op.op_id)) continue;
      const key = `${op.table_name}:${op.row_id}`;
      const cur = rows.get(key);
      const curV = cur ? (cur.version || 0) : 0;
      if (curV !== op.base_version) {
        conflicts.push({
          op_id: op.op_id,
          table_name: op.table_name,
          row_id: op.row_id,
          base_version: op.base_version,
          local_version: op.new_version,
          server_version: curV,
          local_payload: op.payload,
          server_payload: cur || null,
        });
        continue;
      }
      rows.set(key, { ...op.payload, version: op.new_version });
      applied.add(op.op_id);
      acked.push(op.op_id);
    }
    return { acked, conflicts };
  }
  return { rows, applied, send };
}

// ================= W4-0: الأسس =================
console.log('\n— W4-0: الأسس (هجرة 0006 + الحزمة + المفاتيح + الغراء) —');
{
  const svc = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(svc);
  check('W4-0.1: المخطط بعد الفتح 0006', svc.ds.status().schemaVersion === '0006', svc.ds.status().schemaVersion);
  check('W4-0.2: LATEST_MIGRATION_TAG = 0006', core.LATEST_MIGRATION_TAG === '0006', core.LATEST_MIGRATION_TAG);
  const db = svc.ds.getDb();
  const tableCols = (t) => {
    const res = db.exec(`PRAGMA table_info(${t})`);
    return res.length ? res[0].values.map((v) => v[1]) : [];
  };
  const d0 = [];
  diffs(tableCols('outbox'), cases.outboxColumns, 'outboxColumns', d0);
  check('W4-0.3a: جدول outbox بأعمدة §4.2', d0.length === 0, d0.join(' | '));
  const d0b = [];
  freshExpected.syncConflictColumns = tableCols('sync_conflicts');
  diffs(tableCols('sync_conflicts'), expected.syncConflictColumns, 'syncConflictColumns', d0b);
  check('W4-0.3b: جدول sync_conflicts بأعمدته', d0b.length === 0, d0b.join(' | '));
  const d0c = [];
  freshExpected.docSyncColumns = tableCols('doc_sync');
  diffs(tableCols('doc_sync'), expected.docSyncColumns, 'docSyncColumns', d0c);
  check('W4-0.3c: جدول doc_sync (محجوز لـ 4-2) بأعمدته', d0c.length === 0, d0c.join(' | '));
  // بصمة الهجرات = الحزمة الملتزمة (نمط wave2b W-8).
  const bundleSourceHash = sha256Hex(JSON.stringify(migrations)).slice(0, 16);
  freshExpected.bundleSourceHash = bundleSourceHash;
  const bundleD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  const bundleA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  const stampHash = /MIGRATIONS_SOURCE_HASH=([0-9a-f]+)/.exec(bundleD);
  check('W4-0.4a: بصمة الهجرات المحسوبة = المتوقعة', bundleSourceHash === expected.bundleSourceHash, `${bundleSourceHash} بدل ${expected.bundleSourceHash}`);
  check('W4-0.4b: الحزمة الملتزمة تحمل البصمة نفسها', !!stampHash && stampHash[1] === bundleSourceHash, stampHash && stampHash[1]);
  check('W4-0.4c: الحزمتان (سطح المكتب/أندرويد) متطابقتان', bundleD === bundleA);
  check('W4-0.4d: الحزمة تحمل هجرة 0006', bundleD.includes('0006_outbox.sql') && bundleD.includes('sync_conflicts'));
  // المفاتيح افتراضياً مغلقة — لا عمليات ولا تغيير سلوك.
  check('W4-0.5a: ins_sync_outbox افتراضياً مغلق', !svc.ds.sync.enabled());
  const dKeys = [];
  freshExpected.syncFlipKeys = core.SYNC_FLIP_KEYS;
  diffs(core.SYNC_FLIP_KEYS, expected.syncFlipKeys, 'syncFlipKeys', dKeys);
  check('W4-0.5b: مفاتيح القلب ins_sync_* الستة كما في §4.9', dKeys.length === 0, dKeys.join(' | '));
  // الغراء متطابق بين المنصتين + وسم السكربت + cloudStat.
  const v19D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v19-sync.js'), 'utf8');
  const v19A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v19-sync.js'), 'utf8');
  check('W4-0.6a: aman-v19-sync.js متطابق بايتاً بين المنصتين', v19D === v19A);
  const v18D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
  const v18A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
  check('W4-0.6b: aman-v18-relational.js متطابق بايتاً بين المنصتين', v18D === v18A);
  for (const plat of ['desktop', 'android']) {
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W4-0.6c: وسم aman-v19-sync.js في index.html (${plat})`, html.includes('<script src="src/merge/aman-v19-sync.js"></script>'));
    const m = html.match(/function cloudStat\(\)\{[^\n]*/);
    check(`W4-0.6d: cloudStat ما زال سطراً واحداً (${plat})`, !!m);
    const run = (ctx) => new Function('ctx', 'with(ctx){\n' + m[0] + '\nreturn cloudStat;\n}')(ctx)();
    const off = run({ CL: { get: () => null }, cs: {}, esc: (s) => String(s ?? '') });
    const on = run({ CL: { get: () => ({ at: 1, email: 'a@b.c' }) }, cs: { msg: 'تم', t: 0 }, esc: (s) => String(s ?? '') });
    const on3 = run({ CL: { get: () => ({ at: 1, email: 'a@b.c' }) }, cs: { msg: '', t: 0 }, esc: (s) => String(s ?? ''), window: { __amanSync: { pendingOps: () => 3 } } });
    check(`W4-0.6e: cloudStat (${plat}) — غير متصل/متصل/3 عمليات معلقة`, off.includes('غير متصل') && on.includes('متصل: a@b.c') && on3.includes('3 عملية معلقة'), `${off} | ${on} | ${on3}`);
  }
  // save() تبقى متزامنة بالكامل (بلا Promise).
  const r = svc.ds.save();
  check('W4-0.7: save() متزامنة (لا Promise)', !(r && typeof r.then === 'function'));
  // الترحيل الأولي نفسه لا يولّد عمليات.
  check('W4-0.8: backfill بلا عمليات Outbox', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
}

// ================= W4-1: الطابور والترتيب =================
console.log('\n— W4-1: الطابور والترتيب —');
{
  clock = 1796000000000;
  const svc = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(svc);
  const base = seedRows(svc);
  svc.enableOutbox();
  svc.ds.repos.employees.setWage('e1', 6000);
  svc.touch('employees', 'e1');
  svc.ds.repos.employees.add({ ...cases.newEmp, _u: ++clock }, {});
  const delR = svc.ds.repos.employees.delete('e3');
  if (!delR.ok) throw new Error('delete e3 failed: ' + delR.error);
  svc.ds.save();
  const ops = svc.ds.sync.listPending();
  const actualOps = ops.map((o) => ({ op: o.op, table: o.table_name, row: o.row_id, base: o.base_version, new: o.new_version, id: o.op_id }));
  freshExpected.opsW41 = actualOps;
  if (expected.opsW41) {
    const d1 = [];
    diffs(actualOps, expected.opsW41, 'opsW41', d1);
    check('W4-1.1: العمليات الثلاث بالترتيب (تعديل أجر/إضافة/حذف) بإصداراتها', d1.length === 0, d1.join(' | '));
  } else check('W4-1.1: العمليات الثلاث بالترتيب (يُولَّد في --update)', true);
  const e1op = ops.find((o) => o.row_id === 'e1');
  check('W4-1.2a: حمولة تعديل الأجر (قروش + version + updated_at_ms)', e1op.payload.wage_piasters === 600000 && e1op.payload.version === 2 && typeof e1op.payload.updated_at_ms === 'number', JSON.stringify(e1op.payload.wage_piasters));
  const e9op = ops.find((o) => o.row_id === 'e9');
  check('W4-1.2b: حمولة الإضافة (الاسم + version 1)', e9op.payload.name === 'اختبار جديد' && e9op.payload.version === 1, JSON.stringify(e9op.payload.name));
  const e3op = ops.find((o) => o.row_id === 'e3');
  check('W4-1.2c: حمولة الحذف (deleted_at + version 2)', typeof e3op.payload.deleted_at === 'number' && e3op.payload.version === 2, JSON.stringify(e3op.payload.deleted_at));
  check('W4-1.3: عدّاد المعلقة = 3', svc.ds.sync.pendingCount() === 3, String(svc.ds.sync.pendingCount()));
  // بلا مرسِل: الطابور لا يُلمس.
  const noSender = await svc.ds.sync.replay(null);
  check('W4-1.4: بلا مرسِل يعيد no-sender والمعلقة تبقى 3', noSender.reason === 'no-sender' && svc.ds.sync.pendingCount() === 3, JSON.stringify(noSender));
  // فشل الشبكة: العمليات تعود pending مع عدّ المحاولة (§4.3).
  const failed = await svc.ds.sync.replay(async () => { throw new Error('الشبكة مقطوعة'); });
  check('W4-1.5: فشل الإرسال يبقي العمليات معلقة (attempts=1)', failed.ok === false && svc.ds.sync.pendingCount() === 3 && svc.ds.sync.listPending().every((o) => o.attempts === 1), JSON.stringify(failed));
  // الإرسال الناجح: كل العمليات تصل بالترتيب بلا فقد.
  const server = createSimServer(base);
  const sent = await svc.ds.sync.replay(server.send);
  check('W4-1.6a: الإرسال يؤكد العمليات الثلاث', sent.ok && sent.acked === 3 && sent.conflicts === 0, JSON.stringify(sent));
  check('W4-1.6b: المعلقة تصفر بعد التأكيد', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  const srvE1 = server.rows.get('employees:e1');
  const srvE9 = server.rows.get('employees:e9');
  const srvE3 = server.rows.get('employees:e3');
  check('W4-1.6c: الخادم يحمل الأجر الجديد (600000 قرشاً، v2)', srvE1 && srvE1.wage_piasters === 600000 && srvE1.version === 2, JSON.stringify(srvE1 && srvE1.wage_piasters));
  check('W4-1.6d: الخادم يحمل الموظف الجديد (v1)', !!srvE9 && srvE9.version === 1, JSON.stringify(srvE9 && srvE9.version));
  check('W4-1.6e: الخادم يحمل الحذف الناعم (deleted_at، v2)', !!srvE3 && typeof srvE3.deleted_at === 'number' && srvE3.version === 2, JSON.stringify(srvE3 && srvE3.version));
  // عدم التكرار: إعادة إرسال الدفعة نفسها لا تطبّق مرتين.
  const again = await server.send(ops);
  check('W4-1.7: إعادة إرسال الدفعة نفسها لا تؤكد شيئاً جديداً (op_id)', again.acked.length === 0 && server.rows.get('employees:e1').version === 2, JSON.stringify(again));
  // تكرار op_id في التسجيل يرمي (قيد المفتاح الأساسي).
  let dupThrew = false;
  try { svc.ds.mirror.getOutbox().enqueue({ ...ops[0], payload: ops[0].payload }); } catch { dupThrew = true; }
  check('W4-1.8: تسجيل عملية بنفس op_id يرمي', dupThrew);
  // حفظة بلا تغييرات لا تولّد عمليات.
  svc.ds.save();
  check('W4-1.9: حفظة بلا تغييرات = صفر عمليات جديدة', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  // المرآة ما زالت مطابقة لـ JSON بعد كل ذلك.
  const v = svc.ds.verifyLive();
  check('W4-1.10: verifyLive مطابق بعد الطابور والإرسال', v.ok, (v.problems || []).join('؛ '));
}

// ================= W4-2: قفل version والتعارض =================
console.log('\n— W4-2: قفل version والتعارض —');
{
  // W4-2.1: قواعد §4.4 الحتمية كدوال نقية على حالات اصطناعية.
  const cf = cases.conflict;
  const unit = [
    ['disjoint', 'merged', cf.disjoint],
    ['localWins', 'local-wins', cf.localWins],
    ['serverWins', 'server-wins', cf.serverWins],
    ['review', 'review', cf.review],
    ['deleteWins', 'delete-wins', cf.deleteWins],
    ['deleteConflict', 'delete-conflict', cf.deleteConflict],
    ['bothDeleted', 'merged', cf.bothDeleted],
  ];
  for (const [name, outcome, c] of unit) {
    const r = core.resolveConflict(c.base, c.local, c.server);
    if (!freshExpected.conflictUnit) freshExpected.conflictUnit = {};
    freshExpected.conflictUnit[name] = { outcome: r.outcome, row: r.row };
    if (expected.conflictUnit && expected.conflictUnit[name]) {
      const d = [];
      diffs({ outcome: r.outcome, row: r.row }, expected.conflictUnit[name], `conflictUnit.${name}`, d);
      check(`W4-2.1-${name}: ${outcome}`, d.length === 0, d.join(' | '));
    } else check(`W4-2.1-${name}: ${outcome} (يُولَّد في --update)`, true);
  }
  // W4-2.2: جهازان يعدّلان حقولاً منفصلة في السجل نفسه → دمج حقلي.
  clock = 1796000000000;
  const mkPair = () => {
    const a = makeService(clone(w2bCases.small), cases.devices.A);
    const b = makeService(clone(w2bCases.small), cases.devices.B);
    openFresh(a); openFresh(b);
    a.enableOutbox(); b.enableOutbox();
    return { a, b, base: seedRows(a) };
  };
  {
    const { a, b, base } = mkPair();
    const baseE1 = base.employees.find((r) => r.id === 'e1');
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.update('e1', { job: 'سائق' }); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(base);
    const ra = await a.ds.sync.replay(server.send);
    check('W4-2.2a: إرسال A أولاً يؤكد (الخادم v2)', ra.ok && ra.acked === 1, JSON.stringify(ra));
    const rb = await b.ds.sync.replay(server.send);
    check('W4-2.2b: إرسال B يتعارض (الخادم أحدث من الأساس)', rb.ok && rb.acked === 0 && rb.conflicts === 1, JSON.stringify(rb));
    check('W4-2.2c: التعارض مسجَّل مفتوحاً في sync_conflicts', b.ds.sync.openConflicts() === 1, String(b.ds.sync.openConflicts()));
    const rec = b.ds.sync.listConflicts('open')[0];
    check('W4-2.2d: سجل التعارض يحمل النسختين كاملتين', rec.local_payload.job === 'سائق' && rec.server_payload.wage_piasters === 600000, JSON.stringify(rec.local_payload.job));
    check('W4-2.2e: التعارض يظهر في السجل (log) كحدث', b.getS().log.some((x) => x.a === 'تعارض مزامنة'), JSON.stringify(b.getS().log.slice(0, 2).map((x) => x.a)));
    check('W4-2.2f: عملية B المتعارضة تبقى sent (لا تُعاد ولا تُفقد)', b.ds.mirror.getOutbox().countByStatus().sent === 1, JSON.stringify(b.ds.mirror.getOutbox().countByStatus()));
    const merged = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    freshExpected.mergedDisjoint = { outcome: merged.outcome, wage: merged.row.wage_piasters, job: merged.row.job, version: merged.row.version };
    if (expected.mergedDisjoint) {
      const d = [];
      diffs({ outcome: merged.outcome, wage: merged.row.wage_piasters, job: merged.row.job, version: merged.row.version }, expected.mergedDisjoint, 'mergedDisjoint', d);
      check('W4-2.2g: الحسم الحتمي يدمج الحقلين (أجر A + وظيفة B، v3)', d.length === 0, d.join(' | '));
    } else check('W4-2.2g: الحسم الحتمي يدمج الحقلين (يُولَّد في --update)', true);
  }
  // W4-2.3: نفس الحقل بقيمتين وversion متساوٍ → مراجعة بشرية، بلا فائز.
  {
    const { a, b, base } = mkPair();
    const baseE1 = base.employees.find((r) => r.id === 'e1');
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(base);
    await a.ds.sync.replay(server.send);
    const rb = await b.ds.sync.replay(server.send);
    check('W4-2.3a: نفس الحقل بقيمتين يتعارض', rb.conflicts === 1, JSON.stringify(rb));
    const rec = b.ds.sync.listConflicts('open')[0];
    const r = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    check('W4-2.3b: تساوي version مع اختلاف المحتوى → مراجعة بلا فائز', r.outcome === 'review' && r.row === null, r.outcome);
    check('W4-2.3c: الخاسرة محفوظة كاملة (أجر B = 700000 قرشاً)', rec.local_payload.wage_piasters === 700000 && rec.server_payload.wage_piasters === 600000, JSON.stringify(rec.local_payload.wage_piasters));
  }
  // W4-2.4: نفس الحقل — الأعلى version يفوز (A عدّل مرتين).
  {
    const { a, b, base } = mkPair();
    const baseE1 = base.employees.find((r) => r.id === 'e1');
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    a.ds.repos.employees.setWage('e1', 6500); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    check('W4-2.4a: A سجّل عمليتين (v2 ثم v3)', a.ds.sync.listPending().length === 2, String(a.ds.sync.listPending().length));
    const server = createSimServer(base);
    await a.ds.sync.replay(server.send);
    check('W4-2.4b: الخادم عند v3 بعد إرسال A', server.rows.get('employees:e1').version === 3, String(server.rows.get('employees:e1').version));
    await b.ds.sync.replay(server.send);
    const rec = b.ds.sync.listConflicts('open')[0];
    const r = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    check('W4-2.4c: الأعلى version (الخادم v3) يفوز والخاسرة محفوظة', r.outcome === 'server-wins' && r.row.wage_piasters === 650000 && r.loser.wage_piasters === 700000, `${r.outcome} ${r.row && r.row.wage_piasters}`);
  }
  // W4-2.5: حذف مقابل تحديث بنفس الـ version → لا حذف صامت.
  {
    const { a, b, base } = mkPair();
    const baseE3 = base.employees.find((r) => r.id === 'e3');
    a.ds.repos.employees.delete('e3'); a.ds.save();
    b.ds.repos.employees.setWage('e3', 4800); b.touch('employees', 'e3'); b.ds.save();
    const server = createSimServer(base);
    await a.ds.sync.replay(server.send);
    check('W4-2.5a: الخادم يحمل حذف A (v2)', typeof server.rows.get('employees:e3').deleted_at === 'number', JSON.stringify(server.rows.get('employees:e3').deleted_at));
    await b.ds.sync.replay(server.send);
    const rec = b.ds.sync.listConflicts('open')[0];
    const r = core.resolveConflict(baseE3, rec.local_payload, rec.server_payload);
    check('W4-2.5b: حذف v2 مقابل تحديث v2 → تعارض (لا حذف صامت)', r.outcome === 'delete-conflict' && r.row === null, r.outcome);
  }
}

// ================= W4-3: بلا اتصال ثم دمج =================
console.log('\n— W4-3: بلا اتصال ثم دمج —');
{
  clock = 1796000000000;
  const svc = makeService(clone(w2bCases.small), cases.devices.C);
  openFresh(svc);
  const base = seedRows(svc);
  svc.enableOutbox();
  // دون اتصال: إضافة + تعديل أجر + حذف مهمة — كلها تُسجَّل محلياً.
  svc.ds.repos.employees.add({ ...cases.newEmp, _u: ++clock }, {});
  svc.ds.repos.employees.setWage('e1', 6000);
  svc.touch('employees', 'e1');
  const delT = svc.ds.repos.tasks.delete('t1');
  if (!delT.ok) throw new Error('delete t1 failed: ' + delT.error);
  svc.ds.save();
  check('W4-3.1: دون اتصال تُسجَّل 3 عمليات معلقة', svc.ds.sync.pendingCount() === 3, String(svc.ds.sync.pendingCount()));
  const offline = await svc.ds.sync.replay(null);
  check('W4-3.2: دون مرسِل تبقى العمليات معلقة', offline.reason === 'no-sender' && svc.ds.sync.pendingCount() === 3, JSON.stringify(offline));
  // عودة الاتصال: كل العمليات تصل بالترتيب بلا فقد ولا تكرار.
  const server = createSimServer(base);
  const sent = await svc.ds.sync.replay(server.send);
  check('W4-3.3a: بعد الاتصال تُؤكَّد العمليات الثلاث', sent.ok && sent.acked === 3 && sent.conflicts === 0, JSON.stringify(sent));
  check('W4-3.3b: المعلقة تصفر', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  check('W4-3.3c: الخادم يحمل الإضافة والتعديل والحذف معاً', !!server.rows.get('employees:e9') && server.rows.get('employees:e1').wage_piasters === 600000 && typeof server.rows.get('tasks:t1').deleted_at === 'number', JSON.stringify(server.rows.get('tasks:t1') && server.rows.get('tasks:t1').deleted_at));
  const again = await svc.ds.sync.replay(server.send);
  check('W4-3.3d: إعادة التشغيل بعد الدمج ترسل صفراً', again.sent === 0, JSON.stringify(again));
  // الاحتفاظ: المؤكدة تُحذف بعد 7 أيام فقط.
  advance(6 * 24 * 3600 * 1000);
  const prunedEarly = svc.ds.sync.pruneAcked();
  check('W4-3.4a: قبل 7 أيام لا يُحذف شيء', prunedEarly === 0, String(prunedEarly));
  advance(2 * 24 * 3600 * 1000);
  const pruned = svc.ds.sync.pruneAcked();
  check('W4-3.4b: بعد 7 أيام تُحذف المؤكدة الثلاث', pruned === 3, String(pruned));
  // المفتاح مغلق: نفس التعديلات بلا أي عملية — وسلوك v7 كما هو.
  clock = 1796000000000;
  const off = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(off);
  off.ds.repos.employees.setWage('e1', 6000);
  off.touch('employees', 'e1');
  off.ds.save();
  check('W4-3.5a: المفتاح مغلق → صفر عمليات', off.ds.sync.pendingCount() === 0, String(off.ds.sync.pendingCount()));
  const rowE1 = off.ds.mirror.readRows('employees').find((r) => r.id === 'e1');
  check('W4-3.5b: تثبيت version مستقل عن المفتاح (المرآة v2)', rowE1.version === 2 && rowE1.wage_piasters === 600000, `${rowE1.version}/${rowE1.wage_piasters}`);
  check('W4-3.5c: جهاز بلا مفتاح يعمل كما قبل 4-0', off.ds.verifyLive().ok, (off.ds.verifyLive().problems || []).join('؛ '));
}

// ================= W4-4: الفحص الثابت — رفع version =================
console.log('\n— W4-4: الفحص الثابت (لا UPDATE بلا version+1) —');
{
  const mirrorSrc = readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'mirror.js'), 'utf8');
  const norm = (s) => s.replace(/\s+/g, ' ');
  // كل سطر فيه UPDATE بأحرف كبيرة (SQL لا أسماء حقول — updated_at_ms
  // وسلسلة 'update' مستثناة لأنها صغيرة): إما app_meta (مخزن مفاتيح
  // بلا عمود version — الاستثناء الوحيد الموثق) أو يجب أن يحمل
  // version = version + 1.
  const updateLines = mirrorSrc.split('\n').filter((l) => (l.includes('UPDATE ') || l.includes('DO UPDATE SET')) && !l.trim().startsWith('//'));
  const bad = updateLines.filter((l) => !l.includes('app_meta') && !norm(l).includes('version = version + 1') && !norm(l).includes('version=version+1'));
  freshExpected.mirrorUpdateSites = updateLines.length;
  check('W4-4.1a: كل UPDATE في المرآة على جدول صفوف يرفع version', bad.length === 0, bad.join(' | '));
  check('W4-4.1b: عدد مواقع UPDATE في المرآة = المتوقع', updateLines.length === expected.mirrorUpdateSites, `${updateLines.length} بدل ${expected.mirrorUpdateSites}`);
  const softDel = updateLines.find((l) => l.includes('deleted_at = ?'));
  check('W4-4.1c: الحذف الناعم يختم updated_at_ms أيضاً', !!softDel && softDel.includes('updated_at_ms = ?'), softDel || '');
  // الحذف الفيزيائي الوحيد في المرآة: إعادة الترحيل الكامل (backfill).
  const deleteLines = mirrorSrc.split('\n').filter((l) => /DELETE FROM/i.test(l) && !l.trim().startsWith('//'));
  check('W4-4.2: الحذف الفيزيائي في المرآة محصور في backfill (سطران)', deleteLines.length === 2, deleteLines.join(' | '));
  // sync.js: لا UPDATE إطلاقاً على جداول الصفوف (بلا عمود version فيها
  // أصلاً) — تحديثاته على outbox/sync_conflicts فقط.
  const syncSrc = readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'sync.js'), 'utf8');
  const syncUpdates = [...syncSrc.matchAll(/UPDATE\s+(\w+)\s+SET/g)].map((m) => m[1]);
  const badSync = syncUpdates.filter((t) => core.SYNC_TABLES.includes(t));
  check('W4-4.3: لا UPDATE في sync.js على جداول الصفوف', badSync.length === 0 && syncUpdates.length > 0, syncUpdates.join(', '));
  // غلاف العملية يرفض new_version <= base_version.
  let threw = false;
  try { core.makeEnvelope({ op: 'update', table_name: 'employees', row_id: 'e1', base_version: 2, new_version: 2, payload: {}, device_id: 'd', op_id: 'x', created_at_ms: 1 }); } catch { threw = true; }
  check('W4-4.4: الغلاف يرفض new_version لا يفوق base_version', threw);
}

// ================= التحديث والخلاصة =================
if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n');
  console.log(`\n--update: حُدّث ${EXPECTED_PATH} (راجع الفروق قبل تثبيتها)`);
}
console.log(`\n== wave4: نجح ${pass} • فشل ${fail}`);
process.exit(fail > 0 ? 1 : 0);
