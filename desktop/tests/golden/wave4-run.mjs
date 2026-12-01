#!/usr/bin/env node
// اختبارات ذهبية لقلب المزامنة — الموجة 4، الخطوة 4-1 (بروتوكول v8).
// node فقط بلا متصفح وبلا شبكة: جهازان محاكيان = نسختان من المرآة +
// طابورين + خادم محاكى يشغّل applySyncBatch نفسه (المرجع النقي الذي
// تنقله دالة aman-sync حرفياً). المجموعات (من مسودة الموجة 4 §6):
//   W4-0 الأسس (هجرة 0007 + الحزمة + المفاتيح + الغراء + cloudStat +
//         حفظ الإصدار عند السحب + تحويل السلك)
//   W4-1 الطابور والترتيب (تسجيل داخل المعاملة + إعادة تشغيل + عدم تكرار)
//   W4-2 قفل version والتعارض (قواعد §4.4 الحتمية + سجل التعارضات +
//         حسم الخادم التلقائي + حسم الواجهة + _u + احتياطي المحتوى)
//   W4-3 بلا اتصال ثم دمج (عمل دون اتصال ثم اتصال + احتفاظ + إيقاف المفتاح)
//   W4-4 الفحص الثابت (لا UPDATE بلا version+1 في المرآة)
//   E1/E2/E3 سيناريوهات جهازين كاملة (§6 من المسودة)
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
    syncSeq: 0,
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

// ---------- خادم محاكى: applySyncBatch نفسه (المرجع النقي) ----------
// البذرة بشكل JSON المخزَّن (لا شكل المرآة)؛ والرد كما في عقد الدالة
// (data بلا _sync). clearApplied يمحو ذاكرة عدم التكرار لاختبار
// احتياطي المحتوى (W4-2.8).
function createSimServer(seedS) {
  let data = clone(seedS || {});
  async function send(request) {
    const result = core.applySyncBatch(data, request || {});
    data = result.data;
    return {
      acked: result.acked,
      conflicts: result.conflicts,
      rejected: result.rejected,
      remote_ops: result.remote_ops,
      data: result.publicData,
      updated_at: '2026-12-01T00:00:00.000Z',
      seq: result.seq,
    };
  }
  return {
    send,
    getData: () => data,
    clearApplied: () => { if (data._sync) data._sync.applied = []; },
  };
}
// تطبيق بيانات مسحوبة كما يفعل applySyncResponse في aman-v19-sync.js:
// استبدال المخزن بالبيانات الواردة ثم إعادة بناء المرآة بلا تسجيل
// عمليات (الصفوف الواردة ليست تعديلات محلية).
function applyRemoteData(svc, data) {
  if (!data || typeof data !== 'object') return;
  const cur = svc.getS();
  for (const k of Object.keys(cur)) delete cur[k];
  for (const k of Object.keys(data)) cur[k] = clone(data[k]);
  svc.ds.mirrorSaveOnly({ recordOps: false, exactVersion: true });
}
// خيارات إعادة التشغيل لجهاز اختباري: سجله وآخر seq + تطبيق الرد.
function replayOpts(svc, extra = {}) {
  return {
    requestMeta: { log: svc.getS().log || [], lastSeq: svc.syncSeq || 0 },
    onResponse: async (res) => {
      applyRemoteData(svc, res.data);
      if (typeof res.seq === 'number') svc.syncSeq = res.seq;
    },
    pullWhenEmpty: !!extra.pull,
  };
}
// سحب صامت (بلا عمليات معلقة) — كيف يتعلم الجهاز الساكن تغييرات الآخر.
async function pull(svc, server) {
  return svc.ds.sync.replay(server.send, replayOpts(svc, { pull: true }));
}

// ================= W4-0: الأسس =================
console.log('\n— W4-0: الأسس (هجرة 0007 + الحزمة + المفاتيح + الغراء) —');
{
  const svc = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(svc);
  check('W4-0.1: المخطط بعد الفتح 0007', svc.ds.status().schemaVersion === '0007', svc.ds.status().schemaVersion);
  check('W4-0.2: LATEST_MIGRATION_TAG = 0007', core.LATEST_MIGRATION_TAG === '0007', core.LATEST_MIGRATION_TAG);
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
  check('W4-0.4d: الحزمة تحمل هجرة 0007 (base_payload)', bundleD.includes('0007_outbox_base.sql') && bundleD.includes('base_payload'));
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
    const on2 = run({ CL: { get: () => ({ at: 1, email: 'a@b.c' }) }, cs: { msg: '', t: 0 }, esc: (s) => String(s ?? ''), window: { __amanSync: { pendingOps: () => 0, openConflicts: () => 2 } } });
    check(`W4-0.6e: cloudStat (${plat}) — غير متصل/متصل/3 عمليات معلقة/2 تعارض`, off.includes('غير متصل') && on.includes('متصل: a@b.c') && on3.includes('3 عملية معلقة') && on2.includes('2 تعارض يحتاج مراجعتك'), `${off} | ${on} | ${on3} | ${on2}`);
  }
  // save() تبقى متزامنة بالكامل (بلا Promise).
  const r = svc.ds.save();
  check('W4-0.7: save() متزامنة (لا Promise)', !(r && typeof r.then === 'function'));
  // الترحيل الأولي نفسه لا يولّد عمليات.
  check('W4-0.8: backfill بلا عمليات Outbox', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  // سحب صف بإصدار أعلى: المرآة تقفز إليه، والتعديل التالي أساسه صحيح.
  {
    const s9 = makeService(clone(w2bCases.small), cases.devices.B);
    openFresh(s9);
    const e1 = s9.getS().emps.find((x) => x.id === 'e1');
    e1.version = 5; e1.wage = 9000;
    s9.ds.mirrorSaveOnly({ recordOps: false, exactVersion: true });
    const mE1 = s9.ds.mirror.readRows('employees').find((r) => r.id === 'e1');
    check('W4-0.9a: سحب صف v5 يرفع إصدار المرآة إلى 5', mE1 && mE1.version === 5, JSON.stringify(mE1 && mE1.version));
    s9.enableOutbox();
    s9.ds.repos.employees.setWage('e1', 9100);
    s9.touch('employees', 'e1');
    s9.ds.save();
    const op = s9.ds.sync.listPending()[0];
    check('W4-0.9b: التعديل التالي أساسه 5 وجديده 6', op && op.base_version === 5 && op.new_version === 6, JSON.stringify(op && [op.base_version, op.new_version]));
  }
  // تحويل السلك (mirror → JSON): بلا مجموعات متداخلة، وusers يرمي.
  {
    const mE1 = svc.ds.mirror.readRows('employees').find((r) => r.id === 'e1');
    const wE1 = core.mirrorRowToJson('employees', mE1);
    check('W4-0.10a: سلك الموظف بالجنيه وبلا moves', wE1.wage === 5000 && !('moves' in wE1) && !('wage_piasters' in wE1), JSON.stringify(wE1.wage));
    const run = svc.ds.mirror.readRows('payroll_runs')[0];
    const wRun = core.mirrorRowToJson('payroll_runs', run);
    check('W4-0.10b: سلك الكشف بلا rows', !('rows' in wRun), JSON.stringify(Object.keys(wRun)));
    const item = svc.ds.mirror.readRows('payroll_items')[0];
    const wItem = core.mirrorRowToJson('payroll_items', item);
    check('W4-0.10c: سلك صف الكشف يحمل run_id', typeof wItem.run_id === 'string' && wItem.run_id.length > 0, JSON.stringify(wItem.run_id));
    let threwUsers = false;
    try { core.mirrorRowToJson('users', { id: 'u1' }); } catch { threwUsers = true; }
    check('W4-0.10d: تحويل users يرمي (لا تُزامَن)', threwUsers);
    let threwWire = false;
    try { core.wireOp({ op_id: 'x', table_name: 'users', op: 'update', row_id: 'u1', base_version: 0, new_version: 1, payload: {}, device_id: 'd' }); } catch { threwWire = true; }
    check('W4-0.10e: wireOp لجدول خارج SYNC_DATA_KEYS يرمي', threwWire);
  }
  // سحب بإصدار أعلى ومحتوى مطابق: يحدَّث الإصدار بلا عملية وهمية.
  {
    const s11 = makeService(clone(w2bCases.small), cases.devices.C);
    openFresh(s11);
    s11.enableOutbox();
    const e1 = s11.getS().emps.find((x) => x.id === 'e1');
    e1.version = 4;
    s11.ds.save();
    const mE1 = s11.ds.mirror.readRows('employees').find((r) => r.id === 'e1');
    check('W4-0.11: سحب إصدار فقط يحدّث المرآة بلا عملية Outbox', mE1 && mE1.version === 4 && s11.ds.sync.pendingCount() === 0, `${mE1 && mE1.version}/${s11.ds.sync.pendingCount()}`);
  }
  // سحب صف بنفس إصدار المرآة ومحتوى مختلف: الإصدار يُضبط حرفياً
  // (لا +1 زوراً) فتبقى base_version للتعديل التالي صحيحة.
  {
    const s12 = makeService(clone(w2bCases.small), cases.devices.A);
    openFresh(s12);
    s12.enableOutbox();
    s12.ds.repos.employees.setWage('e1', 7000);
    s12.touch('employees', 'e1');
    s12.ds.save();
    const e1 = s12.getS().emps.find((x) => x.id === 'e1');
    e1.wage = 6000; e1.version = 2; // قيمة الخادم — نفس الإصدار 2 بمحتوى مختلف
    s12.ds.mirrorSaveOnly({ recordOps: false, exactVersion: true });
    const mE1 = s12.ds.mirror.readRows('employees').find((r) => r.id === 'e1');
    check('W4-0.12a: سحب بنفس الإصدار يضبط المرآة على 2 لا 3', mE1 && mE1.version === 2 && mE1.wage_piasters === 600000, `${mE1 && mE1.version}/${mE1 && mE1.wage_piasters}`);
    s12.ds.repos.employees.setWage('e1', 6500);
    s12.touch('employees', 'e1');
    s12.ds.save();
    const op = s12.ds.sync.listPending().find((o) => o.new_version === 3);
    check('W4-0.12b: التعديل التالي أساسه 2 (إصدار الخادم) لا 3', op && op.base_version === 2 && op.new_version === 3, JSON.stringify(op && [op.base_version, op.new_version]));
  }
}

// ================= W4-1: الطابور والترتيب =================
console.log('\n— W4-1: الطابور والترتيب —');
{
  clock = 1796000000000;
  const svc = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(svc);
  const baseS = clone(svc.getS());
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
  const server = createSimServer(baseS);
  const sent = await svc.ds.sync.replay(server.send, replayOpts(svc));
  check('W4-1.6a: الإرسال يؤكد العمليات الثلاث', sent.ok && sent.acked === 3 && sent.conflicts === 0, JSON.stringify(sent));
  check('W4-1.6b: المعلقة تصفر بعد التأكيد', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  const srvData = server.getData();
  const srvE1 = srvData.emps.find((e) => e.id === 'e1');
  const srvE9 = srvData.emps.find((e) => e.id === 'e9');
  const srvE3 = srvData.emps.find((e) => e.id === 'e3');
  check('W4-1.6c: الخادم يحمل الأجر الجديد (6000 جنيه، v2)', srvE1 && srvE1.wage === 6000 && srvE1.version === 2, JSON.stringify(srvE1 && srvE1.wage));
  check('W4-1.6d: الخادم يحمل الموظف الجديد (v1)', !!srvE9 && srvE9.version === 1, JSON.stringify(srvE9 && srvE9.version));
  check('W4-1.6e: الخادم يحمل الحذف (الصف غائب، وإصداره في _sync.versions)', !srvE3 && srvData._sync.versions['employees:e3'] === 2, JSON.stringify(srvData._sync.versions));
  check('W4-1.6f: البيانات المسحوبة بلا _sync (المحاسبة لا تصل العميل)', !('_sync' in svc.getS()), JSON.stringify(Object.keys(svc.getS())));
  // عدم التكرار: إعادة إرسال الدفعة نفسها تُؤكَّد بلا إعادة تطبيق.
  const again = await server.send({ device_id: cases.devices.A, ops: ops.map((o) => core.wireOp(o)), log: [], last_seq: 0 });
  check('W4-1.7: إعادة إرسال الدفعة نفسها تُعاد تأكيداً بلا تطبيق (op_id)', again.acked.length === 3 && server.getData().emps.find((e) => e.id === 'e1').version === 2, JSON.stringify(again.acked));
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
    return { a, b, base: seedRows(a), baseS: clone(a.getS()) };
  };
  {
    const { a, b, base, baseS } = mkPair();
    const baseE1 = core.mirrorRowToJson('employees', base.employees.find((r) => r.id === 'e1'));
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.update('e1', { job: 'سائق' }); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(baseS);
    const ra = await a.ds.sync.replay(server.send, replayOpts(a));
    check('W4-2.2a: إرسال A أولاً يؤكد (الخادم v2)', ra.ok && ra.acked === 1, JSON.stringify(ra));
    const rb = await b.ds.sync.replay(server.send, replayOpts(b));
    check('W4-2.2b: إرسال B يتعارض لكن الخادم يدمجه تلقائياً (merged)', rb.ok && rb.acked === 1 && rb.conflicts === 1, JSON.stringify(rb));
    check('W4-2.2c: التعارض مسجَّل مفتوحاً في sync_conflicts', b.ds.sync.openConflicts() === 1, String(b.ds.sync.openConflicts()));
    const rec = b.ds.sync.listConflicts('open')[0];
    check('W4-2.2d: سجل التعارض يحمل النسختين كاملتين (شكل JSON)', rec.local_payload.job === 'سائق' && rec.server_payload.wage === 6000, JSON.stringify(rec.local_payload.job));
    check('W4-2.2e: التعارض يظهر في السجل (log) كحدث', b.getS().log.some((x) => x.a === 'تعارض مزامنة'), JSON.stringify(b.getS().log.slice(0, 2).map((x) => x.a)));
    check('W4-2.2f: الدمج التلقائي يؤكد عملية B (لا تبقى sent) ويبقي السجل مفتوحاً للمراجعة', b.ds.sync.pendingCount() === 0 && rec.resolution === 'merged', JSON.stringify({ p: b.ds.sync.pendingCount(), r: rec.resolution }));
    const merged = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    freshExpected.mergedDisjoint = { outcome: merged.outcome, wage: merged.row.wage, job: merged.row.job, version: merged.row.version };
    if (expected.mergedDisjoint) {
      const d = [];
      diffs({ outcome: merged.outcome, wage: merged.row.wage, job: merged.row.job, version: merged.row.version }, expected.mergedDisjoint, 'mergedDisjoint', d);
      check('W4-2.2g: الحسم الحتمي يدمج الحقلين (أجر A + وظيفة B، v3)', d.length === 0, d.join(' | '));
    } else check('W4-2.2g: الحسم الحتمي يدمج الحقلين (يُولَّد في --update)', true);
    const srvE1 = server.getData().emps.find((e) => e.id === 'e1');
    check('W4-2.2h: الخادم يحمل الصف المدمج (أجر 6000 + وظيفة سائق، v3)', srvE1 && srvE1.wage === 6000 && srvE1.job === 'سائق' && srvE1.version === 3, JSON.stringify(srvE1));
    check('W4-2.2i: B تقاربت بعد السحب (الصف المدمج في مخزنها)', b.getS().emps.find((e) => e.id === 'e1').wage === 6000 && b.getS().emps.find((e) => e.id === 'e1').job === 'سائق', JSON.stringify(b.getS().emps.find((e) => e.id === 'e1')));
  }
  // W4-2.3: نفس الحقل بقيمتين وversion متساوٍ → مراجعة بشرية، بلا فائز.
  {
    const { a, b, base, baseS } = mkPair();
    const baseE1 = core.mirrorRowToJson('employees', base.employees.find((r) => r.id === 'e1'));
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(baseS);
    await a.ds.sync.replay(server.send, replayOpts(a));
    const rb = await b.ds.sync.replay(server.send, replayOpts(b));
    check('W4-2.3a: نفس الحقل بقيمتين يتعارض بلا حسم (review)', rb.conflicts === 1 && rb.acked === 0, JSON.stringify(rb));
    const rec = b.ds.sync.listConflicts('open')[0];
    const r = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    check('W4-2.3b: تساوي version مع اختلاف المحتوى → مراجعة بلا فائز', r.outcome === 'review' && r.row === null, r.outcome);
    check('W4-2.3c: الخاسرة محفوظة كاملة (أجر B = 7000 جنيه)', rec.local_payload.wage === 7000 && rec.server_payload.wage === 6000, JSON.stringify(rec.local_payload.wage));
    check('W4-2.3d: عملية B المتعارضة تبقى sent بانتظار حسم بشري (انحراف 4-0)', b.ds.mirror.getOutbox().countByStatus().sent === 1, JSON.stringify(b.ds.mirror.getOutbox().countByStatus()));
    check('W4-2.3e: سجل التعارض يحمل review', rec.resolution === 'review', JSON.stringify(rec.resolution));
  }
  // W4-2.4: نفس الحقل — الأعلى version يفوز (A عدّل مرتين).
  {
    const { a, b, base, baseS } = mkPair();
    const baseE1 = core.mirrorRowToJson('employees', base.employees.find((r) => r.id === 'e1'));
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    a.ds.repos.employees.setWage('e1', 6500); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    check('W4-2.4a: A سجّل عمليتين (v2 ثم v3)', a.ds.sync.listPending().length === 2, String(a.ds.sync.listPending().length));
    const server = createSimServer(baseS);
    await a.ds.sync.replay(server.send, replayOpts(a));
    check('W4-2.4b: الخادم عند v3 بعد إرسال A', server.getData().emps.find((e) => e.id === 'e1').version === 3, String(server.getData().emps.find((e) => e.id === 'e1').version));
    const rb = await b.ds.sync.replay(server.send, replayOpts(b));
    const rec = b.ds.sync.listConflicts('open')[0];
    const r = core.resolveConflict(baseE1, rec.local_payload, rec.server_payload);
    check('W4-2.4c: الأعلى version (الخادم v3) يفوز والخاسرة محفوظة', r.outcome === 'server-wins' && r.row.wage === 6500 && r.loser.wage === 7000, `${r.outcome} ${r.row && r.row.wage}`);
    check('W4-2.4d: فوز الخادم يؤكد عملية B ويبقي السجل مفتوحاً', rb.acked === 1 && rec.resolution === 'server-wins', JSON.stringify(rb));
    check('W4-2.4e: B تقاربت على أجر الفائز (6500)', b.getS().emps.find((e) => e.id === 'e1').wage === 6500, JSON.stringify(b.getS().emps.find((e) => e.id === 'e1').wage));
  }
  // W4-2.6: حسم التعارض من الواجهة — الاختيار نفسه عملية Outbox جديدة.
  {
    // (أ) تعديل السجل بعد التعارض يرفض الحسم حتى تُزامَن أولاً.
    const { a, b, baseS } = mkPair();
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(baseS);
    await a.ds.sync.replay(server.send, replayOpts(a));
    await b.ds.sync.replay(server.send, replayOpts(b));
    const recA = b.ds.sync.listConflicts('open')[0];
    b.ds.repos.employees.setWage('e1', 7500); b.touch('employees', 'e1'); b.ds.save();
    const refused = b.ds.sync.resolveConflictChoice(recA.id, { mode: 'local' });
    check('W4-2.6a: تعديل بعد التعارض يرفض الحسم', refused.ok === false && /زامِن أولاً/.test(refused.error || ''), JSON.stringify(refused));
  }
  {
    // (ب) اختيار «نسختي» (7000): عملية جديدة أساسها إصدار الخادم (2).
    const { a, b, baseS } = mkPair();
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.setWage('e1', 7000); b.touch('employees', 'e1'); b.ds.save();
    const server = createSimServer(baseS);
    await a.ds.sync.replay(server.send, replayOpts(a));
    await b.ds.sync.replay(server.send, replayOpts(b));
    const rec = b.ds.sync.listConflicts('open')[0];
    const chose = b.ds.sync.resolveConflictChoice(rec.id, { mode: 'local' });
    check('W4-2.6b: حسم «نسختي» ينجح ويسجَّل', chose.ok === true, JSON.stringify(chose));
    b.ds.save();
    const resOp = b.ds.sync.listPending()[0];
    check('W4-2.6c: الحسم عملية جديدة (أساس 2 → جديد 3، أجر 7000)', resOp && resOp.base_version === 2 && resOp.new_version === 3 && resOp.payload.wage_piasters === 700000, JSON.stringify(resOp && [resOp.base_version, resOp.new_version]));
    const rr = await b.ds.sync.replay(server.send, replayOpts(b));
    check('W4-2.6d: إرسال الحسم يؤكد ويقارب الخادم على 7000 (v3)', rr.ok && rr.acked === 1 && server.getData().emps.find((e) => e.id === 'e1').wage === 7000 && server.getData().emps.find((e) => e.id === 'e1').version === 3, JSON.stringify(rr));
    check('W4-2.6e: التعارض صار محسوماً', b.ds.sync.openConflicts() === 0, String(b.ds.sync.openConflicts()));
    // (ج) الطرف الآخر يسحب فيتقارب.
    await pull(a, server);
    check('W4-2.6f: A تقارب بعد السحب (أجر 7000)', a.getS().emps.find((e) => e.id === 'e1').wage === 7000, JSON.stringify(a.getS().emps.find((e) => e.id === 'e1').wage));
    // (د) اختيار الفائز المطبَّق أصلاً بعد السحب = بلا عملية جديدة.
    const { a: a2, b: b2, baseS: baseS2 } = mkPair();
    a2.ds.repos.employees.setWage('e1', 6000); a2.touch('employees', 'e1'); a2.ds.save();
    a2.ds.repos.employees.setWage('e1', 6500); a2.touch('employees', 'e1'); a2.ds.save();
    b2.ds.repos.employees.setWage('e1', 7000); b2.touch('employees', 'e1'); b2.ds.save();
    const server2 = createSimServer(baseS2);
    await a2.ds.sync.replay(server2.send, replayOpts(a2));
    await b2.ds.sync.replay(server2.send, replayOpts(b2));
    const recB2 = b2.ds.sync.listConflicts('open')[0];
    const choseServer = b2.ds.sync.resolveConflictChoice(recB2.id, { mode: 'server' });
    b2.ds.save();
    check('W4-2.6g: اختيار الفائز المطبَّق أصلاً بلا عملية جديدة', choseServer.ok === true && b2.ds.sync.pendingCount() === 0 && b2.getS().emps.find((e) => e.id === 'e1').wage === 6500, JSON.stringify({ ok: choseServer.ok, p: b2.ds.sync.pendingCount() }));
  }
  // W4-2.7: _u (طابع عرض) لا يمنع الدمج الحقلي.
  {
    const { a, b, baseS } = mkPair();
    a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
    b.ds.repos.employees.update('e1', { job: 'سائق' }); b.touch('employees', 'e1'); b.ds.save();
    // كلا الجهازين ختم _u بقيم مختلفة — ومع ذلك الحقول منفصلة.
    const server = createSimServer(baseS);
    await a.ds.sync.replay(server.send, replayOpts(a));
    const rb = await b.ds.sync.replay(server.send, replayOpts(b));
    check('W4-2.7: اختلاف _u وحده لا يمنع الدمج الحقلي', rb.acked === 1 && rb.conflicts === 1 && b.ds.sync.listConflicts('open')[0].resolution === 'merged', JSON.stringify(rb));
  }
  // W4-2.8: احتياطي المحتوى بعد سقوط op_id من ذاكرة عدم التكرار.
  {
    clock = 1796000000000;
    const svc = makeService(clone(w2bCases.small), cases.devices.A);
    openFresh(svc);
    const baseS = clone(svc.getS());
    svc.enableOutbox();
    svc.ds.repos.employees.setWage('e1', 6000);
    svc.touch('employees', 'e1');
    svc.ds.repos.employees.add({ ...cases.newEmp, _u: ++clock }, {});
    const delR = svc.ds.repos.employees.delete('e3');
    if (!delR.ok) throw new Error('delete e3 failed: ' + delR.error);
    svc.ds.save();
    const ops = svc.ds.sync.listPending();
    const server = createSimServer(baseS);
    const sent = await svc.ds.sync.replay(server.send, replayOpts(svc));
    check('W4-2.8a: الإرسال الأول يؤكد الثلاث', sent.ok && sent.acked === 3, JSON.stringify(sent));
    const seqBefore = server.getData()._sync.seq;
    const logBefore = server.getData()._sync.log.length;
    server.clearApplied();
    const again = await server.send({ device_id: cases.devices.A, ops: ops.map((o) => core.wireOp(o)), log: [], last_seq: 0 });
    check('W4-2.8b: بعد سقوط المعرفات تُؤكَّد بالمحتوى بلا إعادة تطبيق', again.acked.length === 3 && again.conflicts.length === 0, JSON.stringify(again));
    check('W4-2.8c: الخادم بلا تغيير (الإصدار والسجل كما هما)', server.getData().emps.find((e) => e.id === 'e1').version === 2 && server.getData()._sync.seq === seqBefore && server.getData()._sync.log.length === logBefore, `${server.getData()._sync.seq}/${seqBefore}`);
  }
}

// ================= W4-3: بلا اتصال ثم دمج =================
console.log('\n— W4-3: بلا اتصال ثم دمج —');
{
  clock = 1796000000000;
  const svc = makeService(clone(w2bCases.small), cases.devices.C);
  openFresh(svc);
  const baseS = clone(svc.getS());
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
  const server = createSimServer(baseS);
  const sent = await svc.ds.sync.replay(server.send, replayOpts(svc));
  check('W4-3.3a: بعد الاتصال تُؤكَّد العمليات الثلاث', sent.ok && sent.acked === 3 && sent.conflicts === 0, JSON.stringify(sent));
  check('W4-3.3b: المعلقة تصفر', svc.ds.sync.pendingCount() === 0, String(svc.ds.sync.pendingCount()));
  const srvD = server.getData();
  check('W4-3.3c: الخادم يحمل الإضافة والتعديل والحذف معاً', !!srvD.emps.find((e) => e.id === 'e9') && srvD.emps.find((e) => e.id === 'e1').wage === 6000 && !srvD.tasks.find((t) => t.id === 't1') && srvD._sync.versions['tasks:t1'] === 2, JSON.stringify(srvD._sync.versions));
  const again = await svc.ds.sync.replay(server.send, replayOpts(svc));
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

// ================= E1/E2/E3: سيناريوهات جهازين كاملة (§6) =================
console.log('\n— E1/E2/E3: سيناريوهات جهازين —');
{
  // E1: جهازان يعدّلان صفوفاً مختلفة — بلا فقد وبلا تعارض، ويتقاربان.
  clock = 1796000000000;
  const a = makeService(clone(w2bCases.small), cases.devices.A);
  const b = makeService(clone(w2bCases.small), cases.devices.B);
  openFresh(a); openFresh(b);
  a.enableOutbox(); b.enableOutbox();
  const server = createSimServer(clone(a.getS()));
  a.ds.repos.employees.setWage('e1', 6000); a.touch('employees', 'e1'); a.ds.save();
  b.ds.repos.employees.add({ ...cases.newEmp, _u: ++clock }, {}); b.ds.save();
  const ra = await a.ds.sync.replay(server.send, replayOpts(a));
  const rb = await b.ds.sync.replay(server.send, replayOpts(b));
  check('E1-a: إرسال الجهازين يؤكد بلا تعارض', ra.ok && rb.ok && ra.conflicts === 0 && rb.conflicts === 0, JSON.stringify([ra, rb]));
  await pull(a, server);
  await pull(b, server);
  const aE1 = a.getS().emps.find((e) => e.id === 'e1');
  const aE9 = a.getS().emps.find((e) => e.id === 'e9');
  const bE1 = b.getS().emps.find((e) => e.id === 'e1');
  const bE9 = b.getS().emps.find((e) => e.id === 'e9');
  check('E1-b: الجهازان تقاربا (أجر 6000 + الموظف الجديد في كليهما)', aE1.wage === 6000 && !!aE9 && bE1.wage === 6000 && !!bE9, JSON.stringify([aE1.wage, !!aE9, bE1.wage, !!bE9]));
  check('E1-c: بلا تعارضات مفتوحة في أي جهاز', a.ds.sync.openConflicts() === 0 && b.ds.sync.openConflicts() === 0, `${a.ds.sync.openConflicts()}/${b.ds.sync.openConflicts()}`);
  check('E1-d: المرآتان مطابقتان بعد التقارب', a.ds.verifyLive().ok && b.ds.verifyLive().ok, `${(a.ds.verifyLive().problems || []).join('؛ ')} / ${(b.ds.verifyLive().problems || []).join('؛ ')}`);
  // E2: نفس الصف — النتائج الثلاث (دمج/فوز/مراجعة) والخاسرة محفوظة.
  {
    // (1) حقول منفصلة → دمج، ويتقارب الطرفان.
    const p1 = (() => {
      const x = makeService(clone(w2bCases.small), cases.devices.A);
      const y = makeService(clone(w2bCases.small), cases.devices.B);
      openFresh(x); openFresh(y); x.enableOutbox(); y.enableOutbox();
      return { x, y, s: createSimServer(clone(x.getS())) };
    })();
    p1.x.ds.repos.employees.setWage('e1', 6000); p1.x.touch('employees', 'e1'); p1.x.ds.save();
    p1.y.ds.repos.employees.update('e1', { job: 'سائق' }); p1.y.touch('employees', 'e1'); p1.y.ds.save();
    await p1.x.ds.sync.replay(p1.s.send, replayOpts(p1.x));
    await p1.y.ds.sync.replay(p1.s.send, replayOpts(p1.y));
    await pull(p1.x, p1.s);
    const m1 = p1.s.getData().emps.find((e) => e.id === 'e1');
    check('E2-1: حقول منفصلة → دمج v3 ويتقارب الطرفان', m1.wage === 6000 && m1.job === 'سائق' && m1.version === 3 && p1.x.getS().emps.find((e) => e.id === 'e1').job === 'سائق', JSON.stringify(m1));
    // (2) نفس الحقل بإصدار أعلى → الفائز يفوز، والخاسرة محفوظة كاملة.
    const p2 = (() => {
      const x = makeService(clone(w2bCases.small), cases.devices.A);
      const y = makeService(clone(w2bCases.small), cases.devices.B);
      openFresh(x); openFresh(y); x.enableOutbox(); y.enableOutbox();
      return { x, y, s: createSimServer(clone(x.getS())) };
    })();
    p2.x.ds.repos.employees.setWage('e1', 6000); p2.x.touch('employees', 'e1'); p2.x.ds.save();
    p2.x.ds.repos.employees.setWage('e1', 6500); p2.x.touch('employees', 'e1'); p2.x.ds.save();
    p2.y.ds.repos.employees.setWage('e1', 7000); p2.y.touch('employees', 'e1'); p2.y.ds.save();
    await p2.x.ds.sync.replay(p2.s.send, replayOpts(p2.x));
    await p2.y.ds.sync.replay(p2.s.send, replayOpts(p2.y));
    const rec2 = p2.y.ds.sync.listConflicts('open')[0];
    check('E2-2: الأعلى version يفوز والخاسرة (7000) محفوظة كاملة', p2.s.getData().emps.find((e) => e.id === 'e1').wage === 6500 && rec2.local_payload.wage === 7000 && rec2.server_payload.wage === 6500, JSON.stringify(rec2.local_payload.wage));
    await pull(p2.y, p2.s);
    check('E2-2b: الخاسر يتقارب على الفائز بعد السحب', p2.y.getS().emps.find((e) => e.id === 'e1').wage === 6500, JSON.stringify(p2.y.getS().emps.find((e) => e.id === 'e1').wage));
    // (3) تساوي الإصدار → مراجعة بشرية، ثم حسم يدوي يتقارب.
    const p3 = (() => {
      const x = makeService(clone(w2bCases.small), cases.devices.A);
      const y = makeService(clone(w2bCases.small), cases.devices.B);
      openFresh(x); openFresh(y); x.enableOutbox(); y.enableOutbox();
      return { x, y, s: createSimServer(clone(x.getS())) };
    })();
    p3.x.ds.repos.employees.setWage('e1', 6000); p3.x.touch('employees', 'e1'); p3.x.ds.save();
    p3.y.ds.repos.employees.setWage('e1', 7000); p3.y.touch('employees', 'e1'); p3.y.ds.save();
    await p3.x.ds.sync.replay(p3.s.send, replayOpts(p3.x));
    await p3.y.ds.sync.replay(p3.s.send, replayOpts(p3.y));
    const rec3 = p3.y.ds.sync.listConflicts('open')[0];
    check('E2-3a: تساوي الإصدار → مراجعة بلا تطبيق (الخادم 6000)', rec3.resolution === 'review' && p3.s.getData().emps.find((e) => e.id === 'e1').wage === 6000, JSON.stringify(rec3.resolution));
    const chose3 = p3.y.ds.sync.resolveConflictChoice(rec3.id, { mode: 'fields', fields: { wage: 'local' } });
    p3.y.ds.save();
    const rr3 = await p3.y.ds.sync.replay(p3.s.send, replayOpts(p3.y));
    await pull(p3.x, p3.s);
    check('E2-3b: الحسم الحقلي (أجر نسختي) يتقارب في الجهازين', chose3.ok === true && rr3.acked === 1 && p3.s.getData().emps.find((e) => e.id === 'e1').wage === 7000 && p3.x.getS().emps.find((e) => e.id === 'e1').wage === 7000, JSON.stringify(rr3));
  }
  // E3: دون اتصال (إضافة + تعديل أجر + حذف مهمة + مدخل سجل) → دفع → سحب.
  {
    clock = 1796000000000;
    const c = makeService(clone(w2bCases.small), cases.devices.C);
    const d = makeService(clone(w2bCases.small), cases.devices.A);
    openFresh(c); openFresh(d);
    c.enableOutbox(); d.enableOutbox();
    const server3 = createSimServer(clone(c.getS()));
    c.ds.repos.employees.add({ ...cases.newEmp, _u: ++clock }, {});
    c.ds.repos.employees.setWage('e1', 6000);
    c.touch('employees', 'e1');
    const delT = c.ds.repos.tasks.delete('t1');
    if (!delT.ok) throw new Error('delete t1 failed: ' + delT.error);
    c.getS().log.push({ t: ++clock, a: 'ملاحظة اختبار', d: 'e1', u: 'المدير' });
    c.ds.save();
    check('E3-a: دون اتصال تُسجَّل 3 عمليات معلقة', c.ds.sync.pendingCount() === 3, String(c.ds.sync.pendingCount()));
    const sent3 = await c.ds.sync.replay(server3.send, replayOpts(c));
    check('E3-b: الدفع يؤكد الثلاث بلا تعارض', sent3.ok && sent3.acked === 3 && sent3.conflicts === 0, JSON.stringify(sent3));
    await pull(d, server3);
    const dS = d.getS();
    check('E3-c: الجهاز الثاني سحب الإضافة والتعديل والحذف', !!dS.emps.find((e) => e.id === 'e9') && dS.emps.find((e) => e.id === 'e1').wage === 6000 && !dS.tasks.find((t) => t.id === 't1'), JSON.stringify([!!dS.emps.find((e) => e.id === 'e9'), dS.emps.find((e) => e.id === 'e1').wage, dS.tasks.length]));
    check('E3-d: السجل اتحاد (مدخل الجهاز الأول وصل)', dS.log.some((x) => x.a === 'ملاحظة اختبار'), JSON.stringify(dS.log.slice(-3).map((x) => x.a)));
    check('E3-e: بلا تعارضات ومرآة مطابقة في الجهازين', c.ds.sync.openConflicts() === 0 && d.ds.sync.openConflicts() === 0 && c.ds.verifyLive().ok && d.ds.verifyLive().ok, `${(c.ds.verifyLive().problems || []).join('؛ ')} / ${(d.ds.verifyLive().problems || []).join('؛ ')}`);
  }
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
  const bad = updateLines.filter((l) => !l.includes('app_meta') && !norm(l).includes('version = version + 1') && !norm(l).includes('version=version+1') && !norm(l).includes('version=MAX(version+1,') && !norm(l).includes('versionExpr'));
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
