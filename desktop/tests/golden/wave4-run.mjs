#!/usr/bin/env node
// اختبارات ذهبية لقلب المزامنة — الموجة 4، الخطوات 4-1 (بروتوكول v8)
// و4-2 (المستندات بالبصمة) و4-3 (ثقة المطابقة وطابور المراجعة)
// و4-4 (التنبيهات المجدولة والتقارير الدورية)
// و4-5أ (التحديثات المتدرجة وتقوية التراجع — بلا توقيع).
// node فقط بلا متصفح وبلا شبكة: جهازان محاكيان = نسختان من المرآة +
// طابورين + خادم محاكى يشغّل applySyncBatch نفسه (المرجع النقي الذي
// تنقله دالة aman-sync حرفياً) + مخزن مستندات محاكى (المسار = البصمة).
// المجموعات (من مسودة الموجة 4 §6):
//   W4-0 الأسس (هجرة 0007 + الحزمة + المفاتيح + الغراء + cloudStat +
//         حفظ الإصدار عند السحب + تحويل السلك)
//   W4-1 الطابور والترتيب (تسجيل داخل المعاملة + إعادة تشغيل + عدم تكرار)
//   W4-2 قفل version والتعارض (قواعد §4.4 الحتمية + سجل التعارضات +
//         حسم الخادم التلقائي + حسم الواجهة + _u + احتياطي المحتوى)
//   W4-3 بلا اتصال ثم دمج (عمل دون اتصال ثم اتصال + احتفاظ + إيقاف المفتاح)
//   W4-4 الفحص الثابت (لا UPDATE بلا version+1 في المرآة)
//   W4-4D المستندات بالبصمة (§4.5 — الخطوة 4-2: البصمة + الطابور +
//         الرفع بإزالة التكرار + السحب عند الطلب + الحذف الناعم)
//   E1/E2/E3 سيناريوهات جهازين كاملة (§6 من المسودة)
//   E5 المستندات ببصمة — سيناريو جهازين كامل (§1.2 من المسودة)
//   W4-5 ثقة المطابقة (§4.6 — الخطوة 4-3: الدرجات والعتبات والطابور
//         والقرارات وتقرير الفروقات والمفتاح والغراء والواجهة)
//   E4 مطابقة في دقائق بتقرير فروقات (§1.2 — البذرة الذهبية نفسها)
//   W4-6 التنبيهات والتقارير (§4.7 — الخطوة 4-4: الرخصة ≤ 30 يوماً
//         والتأكيد > N يوماً والكشف غير المطابق بعد M يوماً
//         واستحقاق التقارير والمفتاح والغراء والإعدادات)
//   W4-7 التدرج والتراجع (§4.8 — الخطوة 4-5أ: القنوات + R10 +
//         تقارير التشغيل بلا بيانات شخصية + فحص السلامة الموسَّع +
//         محاكاة Updater كاملة + الغراء والإعدادات والنشر)
//   W4-7.9 التوقيع (§4.8 — الخطوة 4-5ب: توقيع البيان Ed25519 +
//         السلسلة القانونية + التطابق CJS/ESM + بوابة check/stage)
//   W4-8 PWA بلا ازدواج (§2.8 + Q3 + §6 — الخطوة 4-6: البيان +
//         Service Worker + الغراء خلف ins_sync_pwa + الكود المشترك
//         فعلاً مشترك بلا منطق مكرر بين المنصتين).
//   E7 (مكتمل) الأتمتة تعمل (§1.2 — تحديث متدرج يتراجع آلياً عند
//         فشل التشغيل، على بيانات اصطناعية وبيئة اختبار)
//   E7 (جزئياً) الأتمتة تعمل (§1.2 — تنبيه يظهر في موعده بتقديم
//         الساعة الوهمية؛ وتقرير دوري يستحق ثم يختفي بعد التوليد)
// الاستخدام (من مجلد desktop):  node tests/golden/wave4-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave4-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها.
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, generateKeyPairSync, createPublicKey, sign as nodeSign, verify as nodeVerify } from 'node:crypto';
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
    enableDocs: () => storage.setItem('ins_sync_docs', '1'),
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
// ---------- مخزن مستندات محاكى (§4.5 — الخطوة 4-2) ----------
// يحاكي Supabase Storage `aman-docs`: المسار = البصمة؛ وput لا يكتب
// مرتين (إزالة تكرار)؛ وreads تُحصى لإثبات «السحب عند الطلب فقط».
function createFakeDocStore() {
  const blobs = new Map();
  const store = {
    blobs, writes: 0, reads: 0,
    has: (sha) => blobs.has(sha),
    put(sha, bytes) { if (blobs.has(sha)) return false; blobs.set(sha, bytes); store.writes++; return true; },
    get(sha) { store.reads++; return blobs.get(sha); },
    delete: (sha) => blobs.delete(sha),
  };
  return store;
}
// رفع المعلقة (محاكاة G.uploadPendingDocs): لكل صف doc_sync بحالة
// pending — الموجود في المخزن يُعلَّم uploaded بلا رفع؛ والغائب
// يُرفع من الثنائيات المحلية (binaries: docId ← بايتات وهمية).
function uploadPendingSim(svc, store, binaries) {
  const out = { uploaded: 0, skipped: 0, failed: 0 };
  for (const row of svc.ds.sync.docListPending()) {
    let docId = null;
    for (const list of [svc.getS().emps || [], svc.getS().cars || []]) {
      for (const owner of list) for (const d of owner.docs || []) if (d.sha256 === row.sha256) docId = d.id;
    }
    if (!docId || !binaries.has(docId)) { out.failed++; continue; }
    if (store.has(row.sha256)) { svc.ds.sync.docMarkUploaded(row.sha256); out.skipped++; continue; }
    store.put(row.sha256, binaries.get(docId));
    svc.ds.sync.docMarkUploaded(row.sha256);
    out.uploaded++;
  }
  return out;
}
// تنزيل عند الطلب (محاكاة G.fetchDoc): المحلي أولاً؛ وإن غاب نُزّل
// من المخزن وحُفظ محلياً (localBinaries: docId ← بايتات).
function downloadOnDemandSim(svc, store, ownerTable, ownerId, docId, localBinaries) {
  if (localBinaries.has(docId)) return { ok: true, from: 'local' };
  const list = ownerTable === 'employees' ? svc.getS().emps : svc.getS().cars;
  const owner = (list || []).find((r) => r.id === ownerId);
  const meta = owner && (owner.docs || []).find((d) => d.id === docId);
  if (!meta || !meta.sha256) return { ok: false };
  const bytes = store.get(meta.sha256);
  if (bytes === undefined) return { ok: false };
  localBinaries.set(docId, bytes);
  svc.ds.sync.docMarkDownloaded(meta.sha256);
  return { ok: true, from: 'store' };
}
// تنظيف ما بعد تأكيد الحذف (محاكاة G.cleanupDeletedDocs): الثنائية
// المحلية للمحذوف تُحذف دائماً؛ وكائن المخزن يُحذف فقط إن لم يبقَ
// أي مستند يشير إلى البصمة نفسها.
function sweepDeletedSim(svc, store, localBinaries) {
  const out = { removed: 0, kept: 0, localRemoved: 0 };
  for (const op of svc.ds.sync.listDocOps({ op: 'doc-delete', status: 'acked' })) {
    const sha = (op.payload && op.payload.sha256) || null;
    const docId = (op.payload && op.payload.doc_id) || null;
    // سبق تنظيفها (doc_sync بحالة deleted) — تُتخطى (مطابِق).
    if (sha && (svc.ds.mirror.getOutbox().docGet(sha) || {}).status === 'deleted') continue;
    let referenced = false;
    if (sha) {
      for (const list of [svc.getS().emps || [], svc.getS().cars || []]) {
        for (const owner of list) for (const d of owner.docs || []) if (d.sha256 === sha) referenced = true;
      }
    }
    if (docId && localBinaries.has(docId)) { localBinaries.delete(docId); out.localRemoved++; }
    if (!sha) { out.removed++; continue; }
    if (referenced) { out.kept++; continue; }
    if (store.has(sha)) store.delete(sha);
    svc.ds.sync.docMarkDeleted(sha);
    out.removed++;
  }
  return out;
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

// ================= W4-4: المستندات بالبصمة (§4.5 — الخطوة 4-2) =================
console.log('\n— W4-4: المستندات بالبصمة (§4.5) —');
{
  const docA = cases.docs.fakeA;
  const docB = cases.docs.fakeB;
  const shaA = sha256Hex(docA.bytes);
  const shaB = sha256Hex(docB.bytes);
  check('W4-4D.1a: بصمة الثنائية الوهمية A = المتوقعة', shaA === docA.sha256, shaA);
  check('W4-4D.1b: بصمة الثنائية الوهمية B = المتوقعة', shaB === docB.sha256, shaB);
  check('W4-4D.1c: حد حجم المستند مفتوح (DOC_MAX_BYTES لا نهائي عملياً)', core.DOC_MAX_BYTES === Number.MAX_SAFE_INTEGER, String(core.DOC_MAX_BYTES));
  // التحقق من البيانات الوصفية (بلا بصمة صالحة لا عملية أبداً).
  let threwBad = false;
  try { core.validateDocMeta({ id: 'd1', name: 'x', sha256: 'xyz', size: 10 }); } catch { threwBad = true; }
  check('W4-4D.2a: بصمة غير صالحة تُرفض', threwBad);
  let threwBig = false;
  try { core.validateDocMeta({ id: 'd1', name: 'x', sha256: docA.sha256, size: 30000000 }); } catch { threwBig = true; }
  check('W4-4D.2b: حجم 30MB يُقبل (الحد مفتوح)', !threwBig);
  let threwNoId = false;
  try { core.validateDocMeta({ name: 'x', sha256: docA.sha256, size: 10 }); } catch { threwNoId = true; }
  check('W4-4D.2c: مستند بلا معرّف يُرفض', threwNoId);
  // ترحيل 3 عمليات وتفريغها داخل الحفظة (البيانات + العملية معاً).
  clock = 1796000000000;
  const svc = makeService(clone(w2bCases.small), cases.devices.A);
  openFresh(svc);
  const baseS = clone(svc.getS()); // بذرة الخادم — قبل إضافة أي مستند
  svc.enableOutbox(); svc.enableDocs();
  const metaA = { id: 'doc-a1', name: docA.name, kind: 'التحاق', type: docA.type, size: docA.size, sha256: docA.sha256 };
  const metaA2 = { id: 'doc-a2', name: 'نسخة ثانية من البطاقة', kind: 'التحاق', type: docA.type, size: docA.size, sha256: docA.sha256 };
  const metaB = { id: 'doc-b1', name: docB.name, kind: 'استقالة', type: docB.type, size: docB.size, sha256: docB.sha256 };
  svc.getS().emps.find((x) => x.id === 'e1').docs = [metaA, metaA2, metaB];
  const st1 = svc.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: metaA });
  const st2 = svc.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: metaA2 });
  const st3 = svc.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: metaB });
  check('W4-4D.3a: ترحيل 3 عمليات مستند ينجح', st1.ok && st2.ok && st3.ok, JSON.stringify([st1, st2, st3]));
  svc.ds.save();
  const docOps = svc.ds.sync.listDocOps({ op: 'doc' });
  check('W4-4D.3b: الحفظة تفرّغ 3 عمليات doc في الطابور', docOps.length === 3, String(docOps.length));
  check('W4-4D.3c: عملية doc تحمل البصمة لا الثنائية', docOps[0].payload.sha256 === docA.sha256 && !('bytes' in docOps[0].payload) && !('data' in docOps[0].payload), JSON.stringify(docOps[0].payload));
  const pendingDocs = svc.ds.sync.docListPending();
  check('W4-4D.3d: نفس المحتوى مرتين = صف doc_sync واحد (بصمتان معلقتان لا ثلاث)', pendingDocs.length === 2, JSON.stringify(pendingDocs.map((r) => r.sha256)));
  const saveR = svc.ds.save();
  check('W4-4D.3e: save() تبقى متزامنة مع عمليات المستندات', !(saveR && typeof saveR.then === 'function'));
  // السلك يمرّر البيانات الوصفية كما هي (بلا تحويل مرآة).
  const wDoc = core.wireOp(docOps[0]);
  check('W4-4D.4a: wireOp للـ doc يمرّر الحمولة بلا تحويل مرآة', wDoc.payload.sha256 === docA.sha256 && wDoc.payload.name === docA.name && wDoc.base === null, JSON.stringify(wDoc.payload));
  let threwWireDoc = false;
  try { core.wireOp({ op_id: 'x', table_name: 'employees', op: 'doc', row_id: 'e1', base_version: 0, new_version: 1, payload: { id: 'd', name: 'x', sha256: 'bad', size: 1 }, device_id: 'd' }); } catch { threwWireDoc = true; }
  check('W4-4D.4b: wireOp لبصمة فاسدة يرمي (تُرفَض محلياً بلا إرسال)', threwWireDoc);
  // الإرسال + الرفع بإزالة التكرار (نفس المحتوى = رفع واحد).
  const store = createFakeDocStore();
  const binaries = new Map([['doc-a1', docA.bytes], ['doc-a2', docA.bytes], ['doc-b1', docB.bytes]]);
  const server = createSimServer(baseS);
  const sent = await svc.ds.sync.replay(server.send, replayOpts(svc));
  check('W4-4D.5a: إرسال عمليات المستندات الثلاث يؤكد', sent.ok && sent.acked === 3 && sent.conflicts === 0, JSON.stringify(sent));
  const srvE1 = server.getData().emps.find((e) => e.id === 'e1');
  check('W4-4D.5b: الخادم يحمل البيانات الوصفية الثلاث (بالبصمات)', srvE1 && srvE1.docs && srvE1.docs.length === 3 && srvE1.docs.every((d) => d.sha256), JSON.stringify(srvE1 && srvE1.docs));
  const up1 = uploadPendingSim(svc, store, binaries);
  check('W4-4D.5c: الرفع الأول يكتب بصمتين فقط (A مرة واحدة + B)', up1.uploaded === 2 && store.writes === 2, JSON.stringify(up1));
  check('W4-4D.5d: بعد الرفع لا معلقة في doc_sync', svc.ds.sync.docPendingCount() === 0, String(svc.ds.sync.docPendingCount()));
  const up2 = uploadPendingSim(svc, store, binaries);
  check('W4-4D.5e: إعادة الرفع بلا كتابة جديدة (الموجود يُعلَّم بلا رفع)', up2.uploaded === 0 && up2.skipped === 0 && store.writes === 2, JSON.stringify(up2));
  // الجهاز الثاني: سحب البيانات الوصفية فقط، والثنائية عند الطلب.
  const b = makeService(clone(w2bCases.small), cases.devices.B);
  openFresh(b); b.enableOutbox(); b.enableDocs();
  const bBinaries = new Map();
  await pull(b, server);
  const bE1 = b.getS().emps.find((e) => e.id === 'e1');
  check('W4-4D.6a: B سحب البيانات الوصفية (3 مستندات)', bE1.docs && bE1.docs.length === 3, JSON.stringify(bE1.docs && bE1.docs.length));
  check('W4-4D.6b: السحب metadata فقط — لا ثنائيات على B قبل الفتح', bBinaries.size === 0 && store.reads === 0, `binaries=${bBinaries.size} reads=${store.reads}`);
  const dl = downloadOnDemandSim(b, store, 'employees', 'e1', 'doc-a1', bBinaries);
  check('W4-4D.6c: التنزيل عند الطلب يعيد الثنائية مطابقة بايتاً', dl.ok && dl.from === 'store' && bBinaries.get('doc-a1') === docA.bytes, JSON.stringify(dl));
  check('W4-4D.6d: بصمة المنزَّل = البصمة المتوقعة', sha256Hex(bBinaries.get('doc-a1')) === docA.sha256, sha256Hex(bBinaries.get('doc-a1') || ''));
  check('W4-4D.6e: التنزيل يُسجَّل في doc_sync على B (downloaded)', (b.ds.mirror.getOutbox().docGet(docA.sha256) || {}).status === 'downloaded', JSON.stringify(b.ds.mirror.getOutbox().docGet(docA.sha256)));
  const readsAfterFirst = store.reads;
  const dlAgain = downloadOnDemandSim(b, store, 'employees', 'e1', 'doc-a1', bBinaries);
  check('W4-4D.6f: فتح ثانٍ يقرأ محلياً بلا تنزيل جديد', dlAgain.from === 'local' && store.reads === readsAfterFirst, `reads=${store.reads}/${readsAfterFirst}`);
  // حذف مستند: حذف ناعم أولاً، والكائن يبقى ما دامت إشارة إليه.
  svc.getS().emps.find((x) => x.id === 'e1').docs = svc.getS().emps.find((x) => x.id === 'e1').docs.filter((d) => d.id !== 'doc-a2');
  const stDel = svc.ds.sync.stageDocOp({ kind: 'delete', ownerTable: 'employees', ownerId: 'e1', docId: 'doc-a2', sha256: docA.sha256 });
  svc.ds.save();
  const delOps = svc.ds.sync.listDocOps({ op: 'doc-delete' });
  check('W4-4D.7a: حذف مستند يسجَّل عملية doc-delete', stDel.ok && delOps.length === 1, JSON.stringify([stDel, delOps.length]));
  const rDel = await svc.ds.sync.replay(server.send, replayOpts(svc));
  check('W4-4D.7b: إرسال الحذف يؤكد', rDel.ok && rDel.acked === 1, JSON.stringify(rDel));
  const sweep1 = sweepDeletedSim(svc, store, binaries);
  check('W4-4D.7c: كائن المخزن يبقى ما دام مستند آخر يشير للبصمة نفسها', sweep1.kept === 1 && sweep1.removed === 0 && store.has(docA.sha256), JSON.stringify(sweep1));
  check('W4-4D.7d: الثنائية المحلية للمحذوف تُحذف بعد التأكيد', !binaries.has('doc-a2') && sweep1.localRemoved === 1, JSON.stringify(sweep1));
  // حذف آخر إشارة للبصمة نفسها: الكائن يُحذف فعلياً بعد التأكيد.
  svc.getS().emps.find((x) => x.id === 'e1').docs = svc.getS().emps.find((x) => x.id === 'e1').docs.filter((d) => d.id !== 'doc-a1');
  svc.ds.sync.stageDocOp({ kind: 'delete', ownerTable: 'employees', ownerId: 'e1', docId: 'doc-a1', sha256: docA.sha256 });
  svc.ds.save();
  const rDel2 = await svc.ds.sync.replay(server.send, replayOpts(svc));
  check('W4-4D.7e: إرسال حذف آخر إشارة يؤكد', rDel2.ok && rDel2.acked === 1, JSON.stringify(rDel2));
  const sweep2 = sweepDeletedSim(svc, store, binaries);
  check('W4-4D.7f: بعد زوال آخر إشارة يُحذف كائن المخزن ويُعلَّم deleted', sweep2.removed === 1 && !store.has(docA.sha256) && (svc.ds.mirror.getOutbox().docGet(docA.sha256) || {}).status === 'deleted', JSON.stringify(sweep2));
  await pull(b, server);
  const bE1After = b.getS().emps.find((e) => e.id === 'e1');
  check('W4-4D.7g: B سحب الحذفين (بقي مستند B وحده)', bE1After.docs && bE1After.docs.length === 1 && bE1After.docs[0].id === 'doc-b1', JSON.stringify(bE1After.docs));
  // doc لمالك غائب: مراجعة بلا تطبيق ولا فقد صامت.
  {
    const sX = makeService(clone(w2bCases.small), cases.devices.C);
    openFresh(sX); sX.enableOutbox(); sX.enableDocs();
    const serverX = createSimServer(clone(sX.getS()));
    sX.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e-ghost', doc: { id: 'doc-g1', name: 'شبح', kind: 'التحاق', type: 'image/jpeg', size: 10, sha256: docA.sha256 } });
    sX.ds.save();
    const rX = await sX.ds.sync.replay(serverX.send, replayOpts(sX));
    check('W4-4D.8a: doc لمالك غائب يتعارض بلا تطبيق (review)', rX.conflicts === 1 && rX.acked === 0, JSON.stringify(rX));
    check('W4-4D.8b: التعارض مسجَّل مفتوحاً للمراجعة', sX.ds.sync.openConflicts() === 1, String(sX.ds.sync.openConflicts()));
    check('W4-4D.8c: العملية المتعارضة بلا حسم تبقى sent (انحراف 4-0)', sX.ds.mirror.getOutbox().countByStatus().sent === 1, JSON.stringify(sX.ds.mirror.getOutbox().countByStatus()));
    sX.ds.sync.stageDocOp({ kind: 'delete', ownerTable: 'employees', ownerId: 'e-ghost', docId: 'doc-g1', sha256: docA.sha256 });
    sX.ds.save();
    const rX2 = await sX.ds.sync.replay(serverX.send, replayOpts(sX));
    check('W4-4D.8d: doc-delete لمالك غائب تُؤكَّد بلا عمل (حذف مطابِق)', rX2.acked === 1, JSON.stringify(rX2));
  }
  // المفتاح مغلق: لا ترحيل ولا تسجيل — سلوك v7 كما هو.
  {
    const sOff = makeService(clone(w2bCases.small), cases.devices.A);
    openFresh(sOff);
    sOff.enableOutbox(); // docs off
    const r = sOff.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: { id: 'doc-o1', name: 'x', kind: 'التحاق', type: 'image/jpeg', size: 10, sha256: docA.sha256 } });
    check('W4-4D.9a: المفتاح مغلق → الترحيل مرفوض بلا تسجيل', r.ok === false && r.skipped === 'docs-off', JSON.stringify(r));
    sOff.ds.save();
    check('W4-4D.9b: بلا عملية doc وبلا صف doc_sync', sOff.ds.sync.listDocOps({ op: 'doc' }).length === 0 && sOff.ds.sync.docPendingCount() === 0, `${sOff.ds.sync.listDocOps({ op: 'doc' }).length}/${sOff.ds.sync.docPendingCount()}`);
    check('W4-4D.9c: docsEnabled() false افتراضياً', !sOff.ds.sync.docsEnabled(), String(sOff.ds.sync.docsEnabled()));
  }
  // المصالحة عند البدء: مستند ببصمة فاته الترحيل يُرحَّل من جديد.
  {
    const sR = makeService(clone(w2bCases.small), cases.devices.B);
    openFresh(sR); sR.enableOutbox(); sR.enableDocs();
    const e1r = sR.getS().emps.find((x) => x.id === 'e1');
    e1r.docs = [{ id: 'doc-r1', name: docA.name, kind: 'التحاق', type: docA.type, size: docA.size, sha256: docA.sha256 }];
    const rc = sR.ds.sync.reconcileDocs([{ ownerTable: 'employees', ownerId: 'e1', doc: e1r.docs[0] }]);
    check('W4-4D.10a: المصالحة ترحّل المستند الفائت', rc.ok && rc.staged === 1, JSON.stringify(rc));
    sR.ds.save();
    check('W4-4D.10b: العملية ظهرت بعد الحفظة', sR.ds.sync.listDocOps({ op: 'doc' }).length === 1, String(sR.ds.sync.listDocOps({ op: 'doc' }).length));
    const rc2 = sR.ds.sync.reconcileDocs([{ ownerTable: 'employees', ownerId: 'e1', doc: e1r.docs[0] }]);
    check('W4-4D.10c: المصالحة الثانية لا تكرر (المعرّف معروف)', rc2.staged === 0, JSON.stringify(rc2));
  }
  // الغراء والتطبيق: دوال المستندات موجودة ومتطابقة؛ وaddDocs تحسب البصمة.
  {
    const v19D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v19-sync.js'), 'utf8');
    const v19A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v19-sync.js'), 'utf8');
    check('W4-4D.11a: aman-v19-sync.js متطابق بايتاً بين المنصتين', v19D === v19A);
    check('W4-4D.11b: الغراء يحمل دوال المستندات', ['sha256Hex', 'uploadPendingDocs', 'fetchDoc', 'downloadAllDocs', 'cleanupDeletedDocs', 'mergeDocsIntoStore', 'docsEnabled'].every((f) => v19D.includes(f)), 'دالة ناقصة');
    check('W4-4D.11c: الغراء يشير لمخزن aman-docs والمسار = البصمة', v19D.includes('aman-docs') && v19D.includes('encodeURIComponent(sha256)'), 'لا مخزن/لا مسار بالبصمة');
    for (const plat of ['desktop', 'android']) {
      const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
      check(`W4-4D.11d: addDocs تحسب SHA-256 وترحّل العملية (${plat})`, html.includes('sha256Hex') && html.includes("stageDoc({kind:'add'"));
      check(`W4-4D.11e: vd/vcd تنزّلان عند الطلب (${plat})`, html.includes('fetchDoc'));
      check(`W4-4D.11f: dd/cdd يرحّلان الحذف (${plat})`, html.includes("stageDoc({kind:'delete'"));
    }
    const syncFn = readFileSync(path.join(ROOT, 'supabase', 'functions', 'aman-sync', 'index.ts'), 'utf8');
    check('W4-4D.11g: دالة aman-sync تقبل doc/doc-delete (لا رفض 4-1)', syncFn.includes('op.op === "doc"') && !syncFn.includes('غير مدعومة في 4-1'), 'الدالة ما زالت ترفض المستندات');
    const v18D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    const v18A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    check('W4-4D.11h: aman-v18-relational.js متطابق بايتاً ويحمل جسر المستندات', v18D === v18A && v18D.includes('stageDoc') && v18D.includes('reconcileDocsOnce'), 'الجسر ناقص/غير متطابق');
  }
}

// ================= E5: المستندات ببصمة — سيناريو جهازين كامل (§1.2) =================
console.log('\n— E5: المستندات ببصمة (جهازان) —');
{
  clock = 1796000000000;
  const docA = cases.docs.fakeA;
  const docB = cases.docs.fakeB;
  const a = makeService(clone(w2bCases.small), cases.devices.A);
  const b = makeService(clone(w2bCases.small), cases.devices.B);
  openFresh(a); openFresh(b);
  a.enableOutbox(); a.enableDocs(); b.enableOutbox(); b.enableDocs();
  const server = createSimServer(clone(a.getS()));
  const storeE5 = createFakeDocStore();
  const aBin = new Map();
  const bBin = new Map();
  // A يرفع المستند نفسه مرتين (مستندان ببصمة واحدة).
  const e1a = a.getS().emps.find((x) => x.id === 'e1');
  const m1 = { id: 'doc-e5-1', name: docA.name, kind: 'التحاق', type: docA.type, size: docA.size, sha256: docA.sha256 };
  const m2 = { id: 'doc-e5-2', name: 'نسخة ثانية', kind: 'التحاق', type: docA.type, size: docA.size, sha256: docA.sha256 };
  e1a.docs = [m1, m2];
  aBin.set('doc-e5-1', docA.bytes); aBin.set('doc-e5-2', docA.bytes);
  a.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: m1 });
  a.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: m2 });
  a.ds.save();
  const ra = await a.ds.sync.replay(server.send, replayOpts(a));
  const up = uploadPendingSim(a, storeE5, aBin);
  check('E5-a: إرسال البيانات الوصفية يؤكد العمليتين', ra.ok && ra.acked === 2, JSON.stringify(ra));
  check('E5-b: نفس المحتوى مرتين = رفع واحد في المخزن', up.uploaded === 1 && storeE5.writes === 1, JSON.stringify(up));
  await pull(b, server);
  const bE1 = b.getS().emps.find((e) => e.id === 'e1');
  check('E5-c: B سحب البيانات الوصفية بلا ثنائيات (سحب عند الطلب فقط)', bE1.docs && bE1.docs.length === 2 && bBin.size === 0 && storeE5.reads === 0, JSON.stringify(bE1.docs && bE1.docs.length));
  const dl = downloadOnDemandSim(b, storeE5, 'employees', 'e1', 'doc-e5-2', bBin);
  check('E5-d: فتح المستند على B ينزّله بمحتوى متطابق بايتاً', dl.ok && bBin.get('doc-e5-2') === docA.bytes && sha256Hex(bBin.get('doc-e5-2')) === docA.sha256, JSON.stringify(dl));
  // بصمة مختلفة = رفع ثانٍ (لا خلط بين المحتويات).
  const e1b = b.getS().emps.find((x) => x.id === 'e1');
  const mB = { id: 'doc-e5-b', name: docB.name, kind: 'استقالة', type: docB.type, size: docB.size, sha256: docB.sha256 };
  e1b.docs = [...(e1b.docs || []), mB];
  bBin.set('doc-e5-b', docB.bytes);
  b.ds.sync.stageDocOp({ kind: 'add', ownerTable: 'employees', ownerId: 'e1', doc: mB });
  b.ds.save();
  const rb = await b.ds.sync.replay(server.send, replayOpts(b));
  const upB = uploadPendingSim(b, storeE5, bBin);
  check('E5-e: بصمة مختلفة = رفع ثانٍ مستقل', rb.ok && rb.acked === 1 && upB.uploaded === 1 && storeE5.writes === 2, JSON.stringify({ rb, upB, writes: storeE5.writes }));
  await pull(a, server);
  const aE1After = a.getS().emps.find((e) => e.id === 'e1');
  check('E5-f: A سحب مستند B الوصفي (3 مستندات) بلا تنزيل ثنائياته', aE1After.docs && aE1After.docs.length === 3 && !aBin.has('doc-e5-b'), JSON.stringify(aE1After.docs && aE1After.docs.length));
}


// ================= W4-5/E4: استخراج محرك المطابقة الحقيقي =================
// reconAll يعيش في index.html (كالحزمة الذهبية للمطابقة run.mjs) —
// الاستخراج حرفي من هناك (نفس التعابير النمطية) فيُختبر المحرك
// الفعلي لا نسخة منه؛ وأي تغيير في شكله يكسر الاستخراج بصوت عالٍ.
function mustFind(src, re, what, file) {
  const m = src.match(re);
  if (!m) throw new Error(`تعذّر استخراج ${what} من ${file} — تغيّر شكل الكود؟ راجع tests/golden/run.mjs`);
  return m[0];
}

// محرك المطابقة من index.html: Q/PY/TOL وcn وbl وcalc وinsIn وreconAll وTT/GOOD.
function extractMatching(html, file) {
  const parts = {
    qpy: mustFind(html, /const Q=\(\)=>[^\n]*,TOL=[0-9.]+;/, 'Q/PY/TOL', file),
    cn: mustFind(html, /const cn=id=>[^\n]*\n/, 'cn', file),
    bl: mustFind(html, /function bl\(b\)\{[^\n]*\n/, 'bl', file),
    calc: mustFind(html, /function calc\(e,date\)\{[^\n]*\n/, 'calc', file),
    insIn: mustFind(html, /const insIn=\(e,mo\)=>[^\n]*\n/, 'insIn', file),
    reconAll: mustFind(
      html,
      /function reconAll\(mo\)\{[\s\S]*?return\{it,bs,s:\{n,exp:ex,ded:rows\.reduce\(\(a,p\)=>a\+p\.ded,0\)\}\}\}\n/,
      'reconAll',
      file,
    ),
    tt: mustFind(html, /const TT=\{[^\n]*?,GOOD=\['ok'\];\n/, 'TT/GOOD', file),
  };
  const cfsLit = mustFind(html, /const CFS=(\[[^\]]*\]);/, 'CFS', file)
    .replace('const CFS=', '')
    .replace(/;$/, '');
  const src = ["const today=()=>'2026-12-25';", parts.qpy, parts.cn, parts.bl, parts.calc, parts.insIn, parts.reconAll, parts.tt].join('\n');
  const factory = new Function('S', `${src}\n;return { reconAll, calc, insIn, TT, GOOD, TOL };`);
  const cfs = new Function(`return ${cfsLit};`)();
  return { factory, src, cfs };
}

// حالة المطابقة من بذرة الحزمة الذهبية للمطابقة (15 موظفاً + كشفان)
// مع كشفي الثقة الاختياريين من wave4-cases.json.
const mCases = JSON.parse(readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
function buildMatchingState(extraSheets = []) {
  return {
    cfg: { ...mCases.cfg },
    companies: mCases.companies.map((c) => ({ ...c })),
    emps: mCases.employees.map((e) => ({ ...e })),
    reqs: (mCases.reqs || []).map((r) => ({ ...r })),
    pay: [
      ...mCases.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
      ...extraSheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
    ],
    log: [],
  };
}
const matchCtx = (S, autoThreshold, decisions) => ({ month: mCases.month, companies: S.companies, autoThreshold, decisions });
const mDeskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
const mAndrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
const mDesk = extractMatching(mDeskHtml, 'desktop/index.html');
const mAndr = extractMatching(mAndrHtml, 'android/index.html');


// ================= W4-5: ثقة المطابقة (§4.6 — الخطوة 4-3) =================
console.log('\n— W4-5: ثقة المطابقة (§4.6) —');
{
  const S5 = buildMatchingState(cases.confidenceSheets || []);
  const engD = mDesk.factory(clone(S5));
  const engA = mAndr.factory(clone(S5));
  const rD = engD.reconAll(mCases.month);
  const rA = engA.reconAll(mCases.month);
  check('W4-5.0a: مصدر محرك المطابقة متطابق بين المنصتين (reconAll نفسه بلا تغيير)', mDesk.src === mAndr.src, '');
  check('W4-5.0b: مخرجات reconAll متطابقة بين المنصتين على حالات الثقة', JSON.stringify(rD.it.map((i) => [i.t, i.e && i.e.id, i.ded, i.exp])) === JSON.stringify(rA.it.map((i) => [i.t, i.e && i.e.id, i.ded, i.exp])), '');
  check('W4-5.0c: البذرة + كشفا الثقة = 16 بنداً (15 + موظف مستقيل بصف)', rD.it.length === 16, String(rD.it.length));

  // W4-5.1: درجات الثقة الأربع على البنود نفسها.
  const ann = core.annotateRecon(rD, matchCtx(S5, 0.95));
  const byCode = {};
  ann.items.forEach((i) => { byCode[i.code || 'unk'] = i; });
  check('W4-5.1a: الرقم القومي = 1.00 (e01 أحمد)', byCode['1001'].conf === 1 && byCode['1001'].status === 'auto', JSON.stringify(byCode['1001']));
  check('W4-5.1b: الكود = 0.95 (e04 فاطمة — بلا قومي في الكشف)', byCode['1004'].conf === 0.95 && byCode['1004'].status === 'auto', JSON.stringify(byCode['1004']));
  check('W4-5.1c: الاسم+الشركة = 0.70 (e07 مصطفى — كشف بتسمية شركته)', byCode['1007'].conf === 0.7 && byCode['1007'].status === 'review', JSON.stringify(byCode['1007']));
  check('W4-5.1d: الاسم فقط = 0.60 (e05 كريم — تطبيع ى/ي بلا شركة مطابقة)', byCode['1005'].conf === 0.6 && byCode['1005'].status === 'review', JSON.stringify(byCode['1005']));
  check('W4-5.1e: الاسم فقط = 0.60 (e15 حسن — مستقيل بكشف شركة أخرى)', byCode['1015'].conf === 0.6 && byCode['1015'].status === 'review', JSON.stringify(byCode['1015']));
  check('W4-5.1f: القومي يفوز رغم اختلاف الاسم والكود (e06 هدى — صف «اسم مختلف تماماً» بكود 9999)', byCode['1006'].conf === 1, JSON.stringify(byCode['1006']));
  check('W4-5.1g: كل بند في هذه الحالات له ثقة (بلا missing بعد كشفي الثقة)', ann.items.every((i) => i.status !== 'unscored'), JSON.stringify(ann.items.filter((i) => i.status === 'unscored')));

  // W4-5.2: العتبات في الإعدادات لا في الكود.
  check('W4-5.2a: parseMatchConf الافتراضي 0.95 (فارغ/نص/خارج النطاق)', core.parseMatchConf('') === 0.95 && core.parseMatchConf('x') === 0.95 && core.parseMatchConf('1.5') === 0.95 && core.parseMatchConf(null) === 0.95 && core.parseMatchConf(0) === 0.95, '');
  check('W4-5.2b: عتبة 0.70 من الإعدادات تجعل 0.70 تلقائياً وتبقي 0.60 مراجعة', (() => { const a70 = core.annotateRecon(rD, matchCtx(S5, 0.7)); return a70.report.auto === 13 && a70.report.review === 2 && a70.queue.length === 2; })(), JSON.stringify(core.annotateRecon(rD, matchCtx(S5, 0.7)).report));

  // W4-5.3: الطابور — المحتوى والترتيب والقبول الافتراضي.
  check('W4-5.3a: الطابور 3 بنود: 0.60 ثم 0.60 ثم 0.70 (الأدنى ثقة أولاً)', ann.queue.length === 3 && ann.queue[0].conf === 0.6 && ann.queue[1].conf === 0.6 && ann.queue[2].conf === 0.7, JSON.stringify(ann.queue.map((q) => [q.emp.code, q.conf])));
  check('W4-5.3b: القبول الافتراضي للـ 0.70 فقط (تمييز) لا للـ 0.60', ann.queue[2].defaultAccept === true && ann.queue[0].defaultAccept === false && ann.queue[1].defaultAccept === false, JSON.stringify(ann.queue.map((q) => q.defaultAccept)));
  check('W4-5.3c: كل بند يحمل الصف الأصلي والمرشح والثقة وسببها', ann.queue.every((q) => q.rows.length > 0 && q.rows[0].name && q.emp.id && typeof q.conf === 'number' && q.reason), JSON.stringify(ann.queue.map((q) => q.rows.length)));
  check('W4-5.3d: مفاتيح الطابور مستقرة ومميزة وبلا فاصل الرمز', new Set(ann.queue.map((q) => q.key)).size === 3 && ann.queue.every((q) => !q.key.includes('|') && !q.key.includes(']')), JSON.stringify(ann.queue.map((q) => q.key)));

  // W4-5.4: القرارات والتسجيل في السجل.
  const revLog = [];
  const store = core.createReviewStore({ logFn: (e) => revLog.push(e), now: () => 1796000001000, actor: 'المدير' });
  const q07 = ann.queue.find((q) => q.emp.id === 'e07');
  const q05 = ann.queue.find((q) => q.emp.id === 'e05');
  const q15 = ann.queue.find((q) => q.emp.id === 'e15');
  const badReassign = store.decide(q15, 'reassign');
  check('W4-5.4a: إعادة إسناد بلا موظف تُرفض', badReassign.ok === false, JSON.stringify(badReassign));
  const d07 = store.decide(q07, 'confirm');
  const d05 = store.decide(q05, 'reject');
  const d15 = store.decide(q15, 'reassign', { id: 'e02', name: 'منى حسن إبراهيم', code: '1002' });
  check('W4-5.4b: القرارات الثلاث تُقبل وتُسجَّل (3 مدخلات)', d07.ok && d05.ok && d15.ok && revLog.length === 3, JSON.stringify([d07.ok, d05.ok, d15.ok, revLog.length]));
  check('W4-5.4c: مدخل السجل يحمل الفعل والموظف والمراجع والوقت', revLog.every((e) => e.a === 'مراجعة مطابقة' && e.u === 'المدير' && e.t === 1796000001000 && e.eid), JSON.stringify(revLog.map((e) => e.eid)));
  check('W4-5.4d: التفصيل يحمل رمز القرار القابل للتحليل', revLog.every((e) => /\[rev\|[^\]]+\|(confirm|reject|reassign)\|/.test(e.d)), JSON.stringify(revLog.map((e) => e.d)));
  const parsed = core.parseReviewLog(revLog);
  check('W4-5.4e: parseReviewLog يسترجع القرارات الثلاث من السجل', parsed[q07.key] && parsed[q07.key].decision === 'confirm' && parsed[q05.key].decision === 'reject' && parsed[q15.key].decision === 'reassign' && parsed[q15.key].newEmpId === 'e02', JSON.stringify(parsed));
  const store2 = core.createReviewStore({ logFn: () => {}, now: () => 0, actor: '' });
  store2.mergeDecisions(parsed);
  check('W4-5.4f: دمج قرارات السجل يملأ مخزناً فارغاً بلا كتابة جديدة', Object.keys(store2.decisions).length === 3 && store2.decisions[q05.key].decision === 'reject', JSON.stringify(Object.keys(store2.decisions).length));

  // W4-5.5: تقرير الفروقات قبل القرارات وبعدها.
  check('W4-5.5a: التقرير قبل القرارات: تلقائي 12 · مراجعة 3 · بانتظار 3 · غير مسجل 1', ann.report.auto === 12 && ann.report.review === 3 && ann.report.pending === 3 && ann.report.decided === 0 && ann.report.unk === 1 && ann.report.total === 16, JSON.stringify(ann.report));
  const annAfter = core.annotateRecon(rD, matchCtx(S5, 0.95, store.decisions));
  check('W4-5.5b: التقرير بعد القرارات: بانتظار 0 · مؤكد 1 · مرفوض 1 · معاد إسناده 1', annAfter.report.pending === 0 && annAfter.report.confirmed === 1 && annAfter.report.rejected === 1 && annAfter.report.reassigned === 1 && annAfter.report.decided === 3, JSON.stringify(annAfter.report));

  // W4-5.6: المفتاح والترجمة.
  check('W4-5.6a: ins_sync_review محجوز في SYNC_FLIP_KEYS وافتراضياً مغلق', core.SYNC_FLIP_KEYS.review === 'ins_sync_review' && core.syncReviewEnabled({ getItem: () => null }) === false, core.SYNC_FLIP_KEYS.review);
  check('W4-5.6b: المفتاح = 1 يفعّل الطابور', core.syncReviewEnabled({ getItem: (k) => (k === 'ins_sync_review' ? '1' : null) }) === true, '');
  check('W4-5.6c: إجراء السجل يُترجم إلى payroll.review (كيان payroll_run)', core.mapAction('مراجعة مطابقة') === 'payroll.review', core.mapAction('مراجعة مطابقة'));

  // W4-5.7: فحوصات ثابتة — الغراء والواجهة.
  const revBlock = (html) => { const m = html.match(/\/\*== wave4-review:start ==\*\/[\s\S]*?\/\*== wave4-review:end ==\*\//); return m ? m[0] : ''; };
  check('W4-5.7a: غراء المراجعة في index.html متطابق بايتاً بين المنصتين ويسجل القرار', revBlock(mDeskHtml) === revBlock(mAndrHtml) && revBlock(mDeskHtml).includes("lg('مراجعة مطابقة'"), 'الغراء ناقص/غير متطابق');
  const recD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'RecPage.vue'), 'utf8');
  const recA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'RecPage.vue'), 'utf8');
  check('W4-5.7b: RecPage.vue متطابق ويحمل الطابور والتقرير والأزرار الثلاثة', recD === recA && recD.includes('طابور المراجعة') && recD.includes('تقرير الفروقات') && recD.includes('تأكيد') && recD.includes('رفض') && recD.includes('اختيار موظف آخر') && recD.includes('matchReviewState(') && recD.includes('reviewDecide('), 'RecPage ناقص/غير متطابق');
  const setD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  check('W4-5.7c: SetPage.vue متطابق ويحمل عتبة ins_match_conf ومفتاح ins_sync_review', setD === setA && setD.includes('ins_match_conf') && setD.includes('ins_sync_review') && setD.includes('مطابقة المرتبات'), 'SetPage ناقص/غير متطابق');
}

// ================= W4-6: التنبيهات والتقارير (§4.7 — الخطوة 4-4) =================
// النواة alerts.js نقية: الساعة محقونة (NOW46 = 2026-11-30 12:00Z)
// والبيانات اصطناعية من wave4-cases.json (alerts). الحدود حصراً:
// «أكثر من N يوماً» تعني waitedDays > N، و«خلال 30 يوماً» تعني
// daysLeft <= 30 (اليوم 30 نفسه يُنبّه).
console.log('\n— W4-6: التنبيهات المجدولة والتقارير الدورية (§4.7) —');
{
  const A46 = cases.alerts;
  const NOW46 = Date.parse('2026-11-30T12:00:00Z');
  const TODAY46 = core.isoDay(NOW46);
  check('W4-6.0a: اليوم الوهمي 2026-11-30', TODAY46 === '2026-11-30', TODAY46);
  check('W4-6.0b: فاصل المجدول 15 دقيقة', core.ALERT_CHECK_MS === 15 * 60 * 1000, String(core.ALERT_CHECK_MS));
  check('W4-6.0c: daysBetween يحسب فرق الأيام التقويمية', core.daysBetween('2026-11-20', '2026-11-30') === 10 && core.daysBetween('2026-11-30', '2026-11-30') === 0 && core.daysBetween('2026-12-15', '2026-11-30') === -15 && Number.isNaN(core.daysBetween('', '2026-11-30')), '');

  // W4-6.1: الإعدادات — الافتراضيات والتسامح.
  const stDef = core.parseAlertSettings({});
  check('W4-6.1a: الافتراضي: مغلق · 7/7/30 · شهري · بلا توليد مسجل', stDef.enabled === false && stDef.confirmDays === 7 && stDef.payDays === 7 && stDef.licenseDays === 30 && stDef.reportFreq === 'monthly' && stDef.reportLastWeekly === 0 && stDef.reportLastMonthly === 0, JSON.stringify(stDef));
  const stBad = core.parseAlertSettings({ ins_sync_alerts: '1', ins_alert_confirm_days: 'x', ins_alert_pay_days: '-3', ins_alert_license_days: '99999', ins_report_freq: 'daily' });
  check('W4-6.1b: الفاسد يعود للافتراضي (نص/سالب/خارج النطاق/تردد مجهول)', stBad.enabled === true && stBad.confirmDays === 7 && stBad.payDays === 7 && stBad.licenseDays === 30 && stBad.reportFreq === 'monthly', JSON.stringify(stBad));
  check('W4-6.1c: parseAlertDays يقبل النص والعدد ويرفض الصفر السالب', core.parseAlertDays('14', 7) === 14 && core.parseAlertDays(0, 7) === 0 && core.parseAlertDays(' 21 ', 7) === 21, '');
  check('W4-6.1d: parseReportFreq يحفظ off/weekly/monthly فقط', core.parseReportFreq('off') === 'off' && core.parseReportFreq('weekly') === 'weekly' && core.parseReportFreq('MONTHLY') === 'monthly' && core.parseReportFreq('') === 'monthly', '');
  check('W4-6.1e: alertsEnabled يقبل 1 فقط', core.alertsEnabled('1') === true && core.alertsEnabled('0') === false && core.alertsEnabled(null) === false && core.alertsEnabled('yes') === false, '');

  // W4-6.2: الرخصة — النافذة والحدود والترتيب.
  const lic = core.licenseAlerts(A46.cars, 30, TODAY46);
  check('W4-6.2a: 4 رخص في النافذة مرتبة بالأقرب انتهاءً (منتهية أولاً)', lic.length === 4 && lic[0].carId === 'car-2' && lic[1].carId === 'car-3' && lic[2].carId === 'car-1' && lic[3].carId === 'car-4', JSON.stringify(lic.map((x) => [x.carId, x.daysLeft])));
  check('W4-6.2b: الأيام المتبقية: -5 · 0 · 15 · 30 (اليوم 30 نفسه يُنبّه)', lic[0].daysLeft === -5 && lic[1].daysLeft === 0 && lic[2].daysLeft === 15 && lic[3].daysLeft === 30, JSON.stringify(lic.map((x) => x.daysLeft)));
  check('W4-6.2c: الشدة r للمنتهية فقط وw للقريبة', lic[0].severity === 'r' && lic.slice(1).every((x) => x.severity === 'w'), JSON.stringify(lic.map((x) => x.severity)));
  check('W4-6.2d: 31 يوماً خارج النافذة وبلا تاريخ مستبعد', lic.every((x) => x.carId !== 'car-5' && x.carId !== 'car-6'), JSON.stringify(lic.map((x) => x.carId)));
  const lic10 = core.licenseAlerts(A46.cars, 10, TODAY46);
  check('W4-6.2e: نافذة 10 أيام من الإعدادات تضيّق النتيجة لمنتهية واليوم', lic10.length === 2 && lic10[0].carId === 'car-2' && lic10[1].carId === 'car-3', JSON.stringify(lic10.map((x) => x.carId)));

  // W4-6.3: التأكيد — العمر والحد والأساس الاحتياطي.
  const cf = core.confirmAlerts(A46.emps, 7, TODAY46);
  check('W4-6.3a: 3 بانتظار التأكيد أكثر من 7 أيام مرتبة بالأقدم انتظاراً', cf.length === 3 && cf[0].empId === 'e-f' && cf[1].empId === 'e-d' && cf[2].empId === 'e-a', JSON.stringify(cf.map((x) => [x.empId, x.waitedDays])));
  check('W4-6.3b: الأيام: 20 · 15 · 10 (7 أيام بالظبط لا تُنبّه)', cf[0].waitedDays === 20 && cf[1].waitedDays === 15 && cf[2].waitedDays === 10, JSON.stringify(cf.map((x) => x.waitedDays)));
  check('W4-6.3c: النوع out للخروج (e-d) وin للدخول', cf[1].kind === 'out' && cf[0].kind === 'in' && cf[2].kind === 'in', JSON.stringify(cf.map((x) => x.kind)));
  check('W4-6.3d: المؤكَّد وبلا تاريخ مستبعدان', cf.every((x) => x.empId !== 'e-c' && x.empId !== 'e-e'), JSON.stringify(cf.map((x) => x.empId)));
  check('W4-6.3e: e-f بلا reqInDate يستخدم start احتياطياً (20 يوماً)', cf[0].empId === 'e-f' && cf[0].baseDate === '2026-11-10', JSON.stringify(cf[0]));
  const cf14 = core.confirmAlerts(A46.emps, 14, TODAY46);
  check('W4-6.3f: N=14 من الإعدادات يُبقي 20 و15 فقط', cf14.length === 2 && cf14[0].empId === 'e-f' && cf14[1].empId === 'e-d', JSON.stringify(cf14.map((x) => x.empId)));

  // W4-6.4: الكشوف — العمر وأقدم رفع والربط مع reconAll.
  const pay = core.payAlerts(A46.pay, A46.unmatchedByMonth, 7, TODAY46);
  check('W4-6.4a: شهر واحد منبّه: 2026-09 بـ 3 غير مطابق منذ 10 أيام (أقدم رفع)', pay.length === 1 && pay[0].month === '2026-09' && pay[0].unmatched === 3 && pay[0].waitedDays === 10 && pay[0].oldestAt === '2026-11-20', JSON.stringify(pay));
  check('W4-6.4b: 2026-10 (يومان) دون المهلة و2026-08 (صفر غير مطابق) مستبعدان', pay.every((x) => x.month !== '2026-10' && x.month !== '2026-08'), JSON.stringify(pay.map((x) => x.month)));
  const pay1 = core.payAlerts(A46.pay, A46.unmatchedByMonth, 1, TODAY46);
  check('W4-6.4c: M=1 من الإعدادات يُنبّه 2026-09 و2026-10 معاً', pay1.length === 2 && pay1[0].month === '2026-09' && pay1[1].month === '2026-10', JSON.stringify(pay1.map((x) => x.month)));
  // الربط: غير المطابق يُحسب من reconAll الحقيقي على البذرة الذهبية.
  const S46 = buildMatchingState();
  const eng46 = mDesk.factory(clone(S46));
  const r46 = eng46.reconAll(mCases.month);
  const bad46 = r46.it.filter((i) => !eng46.GOOD.includes(i.t)).length;
  const payReal = core.payAlerts([{ month: mCases.month, at: '2026-11-20' }], { [mCases.month]: bad46 }, 7, TODAY46);
  check('W4-6.4d: reconAll على البذرة يعطي غير مطابق > 0 فينبّه الكشف بعد 10 أيام', bad46 > 0 && payReal.length === 1 && payReal[0].unmatched === bad46, JSON.stringify([bad46, payReal]));

  // W4-6.5: التقارير — الاستحقاق التقويمي.
  check('W4-6.5a: أسبوعي بعد 8 أيام مستحق', core.reportDue('weekly', A46.reportLastWeekly, NOW46).due === true, '');
  check('W4-6.5b: أسبوعي بعد 6 أيام غير مستحق', core.reportDue('weekly', NOW46 - 6 * 86400000, NOW46).due === false, '');
  check('W4-6.5c: شهري بعد 40 يوماً (تغيّر الشهر) مستحق', core.reportDue('monthly', A46.reportLastMonthly, NOW46).due === true, '');
  check('W4-6.5d: شهري في الشهر نفسه غير مستحق', core.reportDue('monthly', NOW46 - 2 * 86400000, NOW46).due === false, '');
  check('W4-6.5e: بلا توليد مسجل أبداً = مستحق (تقرير الأساس الأول)', core.reportDue('weekly', 0, NOW46).due === true && core.reportDue('monthly', 0, NOW46).due === true, '');
  check('W4-6.5f: مفاتيح الفترات: أسبوع ISO وشهر تقويمي', core.reportDue('weekly', 0, NOW46).periodKey === '2026-W49' && core.reportDue('monthly', 0, NOW46).periodKey === '2026-11', JSON.stringify([core.reportDue('weekly', 0, NOW46).periodKey, core.reportDue('monthly', 0, NOW46).periodKey]));

  // W4-6.6: التجميع — الكل دفعة واحدة والمفتاح.
  const stOn = core.parseAlertSettings({ ins_sync_alerts: '1', ins_alert_confirm_days: '7', ins_alert_pay_days: '7', ins_alert_license_days: '30', ins_report_freq: 'monthly', ins_report_last_weekly: String(A46.reportLastWeekly), ins_report_last_monthly: String(A46.reportLastMonthly) });
  const agg = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stOn, NOW46);
  check('W4-6.6a: التجميع: 4 رخص · 3 تأكيد · 1 كشف · تقرير شهري واحد', agg.license.length === 4 && agg.confirm.length === 3 && agg.pay.length === 1 && agg.reports.length === 1 && agg.reports[0].kind === 'monthly', JSON.stringify({ l: agg.license.length, c: agg.confirm.length, p: agg.pay.length, r: agg.reports }));
  check('W4-6.6b: عدد الشارة الكلي 9', core.scheduledAlertCount(agg) === 9, String(core.scheduledAlertCount(agg)));
  const stWeekly = { ...stOn, reportFreq: 'weekly' };
  const aggW = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stWeekly, NOW46);
  check('W4-6.6c: التردد الأسبوعي يستبدل التذكير الشهري بالأسبوعي', aggW.reports.length === 1 && aggW.reports[0].kind === 'weekly' && aggW.reports[0].periodKey === '2026-W49', JSON.stringify(aggW.reports));
  const stOff = { ...stOn, reportFreq: 'off' };
  const aggOff = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stOff, NOW46);
  check('W4-6.6d: التردد off يلغي تذكير التقارير ويُبقي التنبيهات', aggOff.reports.length === 0 && aggOff.license.length === 4, JSON.stringify(aggOff.reports));
  const aggClosed = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stDef, NOW46);
  check('W4-6.6e: المفتاح المغلق يعيد الكل فارغاً', aggClosed.license.length === 0 && aggClosed.confirm.length === 0 && aggClosed.pay.length === 0 && aggClosed.reports.length === 0, JSON.stringify(aggClosed));
  // المتوقع الذهبي للتجميع (يُعاد توليده بـ --update بعد المراجعة).
  freshExpected.w46 = agg;
  const d46 = [];
  diffs(agg, expected.w46, 'w46', d46);
  check('W4-6.6f: التجميع الكامل يطابق المتوقع الذهبي', d46.length === 0, d46.join(' | '));

  // W4-6.7: E7 (جزئياً) — التنبيه يظهر في موعده بتقديم الساعة الوهمية.
  const at27 = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stOn, Date.parse('2026-11-27T12:00:00Z'));
  check('W4-6.7a: في 2026-11-27: أحمد (7 أيام بالظبط) لم يظهر بعد', at27.confirm.length === 2 && at27.confirm.every((x) => x.empId !== 'e-a'), JSON.stringify(at27.confirm.map((x) => x.empId)));
  const at28 = core.computeScheduledAlerts({ cars: A46.cars, emps: A46.emps, pay: A46.pay, unmatchedByMonth: A46.unmatchedByMonth }, stOn, Date.parse('2026-11-28T12:00:00Z'));
  check('W4-6.7b: في 2026-11-28: أحمد (8 أيام) يظهر في موعده', at28.confirm.length === 3 && at28.confirm.some((x) => x.empId === 'e-a'), JSON.stringify(at28.confirm.map((x) => x.empId)));
  const licNov1 = core.licenseAlerts(A46.cars, 30, '2026-11-01');
  check('W4-6.7c: في 2026-11-01: رخصة 2026-12-15 (44 يوماً) لم تدخل النافذة بعد', licNov1.every((x) => x.carId !== 'car-1'), JSON.stringify(licNov1.map((x) => x.carId)));
  const licNov15 = core.licenseAlerts(A46.cars, 30, '2026-11-15');
  check('W4-6.7d: في 2026-11-15: الرخصة نفسها (30 يوماً) تدخل النافذة في موعدها', licNov15.some((x) => x.carId === 'car-1' && x.daysLeft === 30), JSON.stringify(licNov15.map((x) => [x.carId, x.daysLeft])));
  // التقرير الدوري: يستحق أول نوفمبر ثم يختفي بعد التوليد.
  const oct31 = core.reportDue('monthly', Date.parse('2026-10-15T09:00:00Z'), Date.parse('2026-10-31T12:00:00Z'));
  const nov1 = core.reportDue('monthly', Date.parse('2026-10-15T09:00:00Z'), Date.parse('2026-11-01T12:00:00Z'));
  const nov1AfterGen = core.reportDue('monthly', Date.parse('2026-11-01T09:00:00Z'), Date.parse('2026-11-01T10:00:00Z'));
  check('W4-6.7e: التقرير الشهري: غير مستحق 31 أكتوبر · مستحق 1 نوفمبر · يختفي بعد التوليد', oct31.due === false && nov1.due === true && nov1AfterGen.due === false, JSON.stringify([oct31.due, nov1.due, nov1AfterGen.due]));

  // W4-6.8: فحوصات ثابتة — الغراء والإعدادات والواجهة.
  check('W4-6.8a: ins_sync_alerts محجوز في SYNC_FLIP_KEYS', core.SYNC_FLIP_KEYS.alerts === 'ins_sync_alerts', core.SYNC_FLIP_KEYS.alerts);
  const v20D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v20-alerts.js'), 'utf8');
  const v20A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v20-alerts.js'), 'utf8');
  check('W4-6.8b: aman-v20-alerts.js متطابق بايتاً بين المنصتين', v20D === v20A, '');
  check('W4-6.8c: الغراء يعرّف pushScheduled والفحص والمجدول والتوليد', v20D.includes('pushScheduled') && v20D.includes('startScheduler') && v20D.includes('setInterval') && v20D.includes('markReportGenerated') && v20D.includes('ins_sync_alerts'), 'الغراء ناقص');
  for (const plat of ['desktop', 'android']) {
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W4-6.8d: وسم aman-v20-alerts.js في index.html (${plat})`, html.includes('<script src="src/merge/aman-v20-alerts.js"></script>'));
    check(`W4-6.8e: alerts() تدفع المجدولة عبر __amanAlerts (${plat})`, html.includes('__amanAlerts.pushScheduled(a)'));
  }
  const setD6 = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setA6 = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  check('W4-6.8f: SetPage.vue متطابق ويحمل مفاتيح 4-4 الخمسة', setD6 === setA6 && setD6.includes('ins_sync_alerts') && setD6.includes('ins_alert_confirm_days') && setD6.includes('ins_alert_pay_days') && setD6.includes('ins_alert_license_days') && setD6.includes('ins_report_freq'), 'SetPage ناقص/غير متطابق');
}

// ================= E4: مطابقة في دقائق بتقرير فروقات (§1.2) =================
console.log('\n— E4: مطابقة في دقائق بتقرير فروقات (البذرة الذهبية) —');
{
  clock = 1796000000000;
  const S = buildMatchingState(); // البذرة وحدها: 15 موظفاً + كشفان.
  const engD = mDesk.factory(clone(S));
  const engA = mAndr.factory(clone(S));
  const rD = engD.reconAll(mCases.month);
  const rA = engA.reconAll(mCases.month);
  check('E4-a: البذرة نفسها: 15 بنداً على المنصتين بمخرجات متطابقة', rD.it.length === 15 && JSON.stringify(rD.it.map((i) => [i.t, i.e && i.e.id, i.ded, i.exp])) === JSON.stringify(rA.it.map((i) => [i.t, i.e && i.e.id, i.ded, i.exp])), String(rD.it.length));
  const ann = core.annotateRecon(rD, matchCtx(S, 0.95));
  check('E4-b: التقرير يفرّق التلقائي (12) عن المحال للمراجعة (1) وغير المسجل (1)', ann.report.auto === 12 && ann.report.review === 1 && ann.report.unk === 1 && ann.report.total === 15, JSON.stringify(ann.report));
  check('E4-c: المحال الوحيد هو e05 (اسم فقط 0.60 — تطبيع ى/ي) والـ missing بلا ثقة', ann.queue.length === 1 && ann.queue[0].emp.id === 'e05' && ann.queue[0].conf === 0.6 && ann.items.find((i) => i.code === '1007').status === 'unscored', JSON.stringify(ann.queue.map((q) => [q.emp.code, q.conf])));
  // قرار المراجعة الوحيد: تأكيد e05 (المطابقة صحيحة فعلاً — الخصم 660 = المستحق).
  const revLog = [];
  const store = core.createReviewStore({ logFn: (e) => revLog.push(e), now: () => ++clock, actor: 'المدير' });
  const d = store.decide(ann.queue[0], 'confirm');
  check('E4-d: تأكيد المراجعة يُسجَّل (قرار واحد)', d.ok === true && revLog.length === 1, JSON.stringify(d));
  const after = core.annotateRecon(rD, matchCtx(S, 0.95, store.decisions));
  check('E4-e: بعد القرار: بانتظار 0 · مؤكد 1 · والتلقائي ثابت 12', after.report.pending === 0 && after.report.confirmed === 1 && after.report.auto === 12, JSON.stringify(after.report));
  // القرار في audit_log: تحويل السجل + التحقق من السلسلة.
  const conv = core.convertLog(revLog, { hashFn: sha256Hex, device: 'test', idFn: (() => { let n = 0; return () => `e4-${++n}`; })() });
  const chain = core.verifyAuditChain(conv.rows, sha256Hex);
  check('E4-f: قرار المراجعة في audit_log بسلسلة سليمة (payroll.review)', conv.rows.length === 1 && conv.rows[0].action === 'payroll.review' && conv.rows[0].entity_type === 'payroll_run' && conv.rows[0].actor_name === 'المدير' && chain.ok === true, JSON.stringify(conv.rows.map((r) => [r.action, r.entity_type, r.actor_name])));
  check('E4-g: تفصيل القرار في audit_log يحمل الثقة والرمز', (conv.rows[0].meta.d || '').includes('0.6') && conv.rows[0].meta.d.includes('[rev|'), conv.rows[0].meta.d);
}

// ================= W4-7: التدرج والتراجع (§4.8 — الخطوة 4-5أ) =================
console.log('\n— W4-7: التحديثات المتدرجة وتقوية التراجع (§4.8 — 4-5أ + توقيع البيان 4-5ب) —');
const U47 = cases.updates;
const e7 = { stagedReached: false, outBlocked: false, autoRollback: false };
{
  // W4-7.1: الشريحة — تجزئة FNV-1a حتمية، وتطابق النواة مع updater.js.
  function fnv1a32Independent(str) { // إعادة تنفيذ مستقلة للتثبيت (لا تستورد النواة)
    let h = 0x811c9dc5;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  const indepBucket = (id) => (id == null || String(id).trim() === '' ? null : fnv1a32Independent(id) % 100);
  const bucketsMatch = U47.devices.every((d) => core.deviceBucket(d) === indepBucket(d));
  check('W4-7.1a: شريحة النواة تطابق إعادة تنفيذ FNV-1a المستقلة (10 معرّفات)', bucketsMatch, JSON.stringify(U47.devices.map((d) => [d, core.deviceBucket(d)])));
  check('W4-7.1b: شرائح ثابتة: dev-c=0 · dev-h=9 · dev-e=14 · dev-b=19 · dev-k=52 · dev-f=95', core.deviceBucket('dev-c') === 0 && core.deviceBucket('dev-h') === 9 && core.deviceBucket('dev-e') === 14 && core.deviceBucket('dev-b') === 19 && core.deviceBucket('dev-k') === 52 && core.deviceBucket('dev-f') === 95, JSON.stringify(U47.devices.map((d) => core.deviceBucket(d))));
  check('W4-7.1c: الفارغ/الغائب = null (مجهول — لا يدخل تدرجاً جزئياً)', core.deviceBucket('') === null && core.deviceBucket(null) === null && core.deviceBucket('   ') === null, '');
  check('W4-7.1d: حتمية — نفس المعرّف = نفس الشريحة دائماً', core.deviceBucket('owner-pc') === core.deviceBucket('owner-pc') && core.deviceBucket('owner-pc') === 26, '');
  const dist = new Set();
  for (let i = 0; i < 200; i++) dist.add(core.deviceBucket('w47-dev-' + i));
  check('W4-7.1e: التوزيع: 200 معرّفاً اصطناعياً تغطي ≥ 50 شريحة مختلفة (بلا تركيز)', dist.size >= 50 && [...dist].every((b) => b >= 0 && b <= 99), 'متميزة: ' + dist.size);

  // W4-7.2: تحليل نسبة التدرج وبيانات الإصدار.
  check('W4-7.2a: parseRolloutPct: نص/عدد يُقبلان والفاسد يعود 100', core.parseRolloutPct('10') === 10 && core.parseRolloutPct(50) === 50 && core.parseRolloutPct('abc') === 100 && core.parseRolloutPct('') === 100 && core.parseRolloutPct(null) === 100, '');
  check('W4-7.2b: خارج النطاق يُقصّ: 150 ← 100 و-5 ← 0', core.parseRolloutPct(150) === 100 && core.parseRolloutPct(-5) === 0, '');
  check('W4-7.2c: parseManifestRollout: غائب = مكتمل غير موقوف', JSON.stringify(core.parseManifestRollout({})) === JSON.stringify({ rolloutPct: 100, rolloutPaused: false }) && JSON.stringify(core.parseManifestRollout(U47.manifests.rPaused)) === JSON.stringify({ rolloutPct: 10, rolloutPaused: true }) && core.parseManifestRollout({ rollout: '50' }).rolloutPct === 50, JSON.stringify(core.parseManifestRollout(U47.manifests.rPaused)));
  check('W4-7.2d: مراحل التدرج المقترحة 10 ثم 50 ثم 100', JSON.stringify(core.UPD_ROLLOUT_STAGES) === JSON.stringify([10, 50, 100]), JSON.stringify(core.UPD_ROLLOUT_STAGES));

  // W4-7.3: الأهلية — القناة + قاعدة R10 (الجهاز الرئيسي أخيراً) + الإيقاف.
  const el = (deviceId, ownerDeviceId, rolloutPct, rolloutPaused) => core.updateEligible({ deviceId, ownerDeviceId, rolloutPct, rolloutPaused });
  check('W4-7.3a: التدرج 10%: الشريحتان 0 و9 داخل والشريحة 14 خارج', el('dev-c', '', 10).eligible === true && el('dev-h', '', 10).eligible === true && el('dev-e', '', 10).eligible === false && el('dev-e', '', 10).reason === 'not-in-channel', '');
  check('W4-7.3b: التدرج 50%: الشريحة 14 داخل والشريحة 52 خارج', el('dev-e', '', 50).eligible === true && el('dev-k', '', 50).eligible === false, '');
  check('W4-7.3c: التدرج 100%: الكل داخل (95 أيضاً)', el('dev-f', '', 100).eligible === true && el('dev-k', '', 100).eligible === true, '');
  check('W4-7.3d: R10 — الجهاز الرئيسي (owner-pc، الشريحة 26) ينتظر عند 50% ويدخل عند 100%', el('owner-pc', 'owner-pc', 50).eligible === false && el('owner-pc', 'owner-pc', 50).reason === 'owner-last' && el('owner-pc', 'owner-pc', 100).eligible === true, JSON.stringify([el('owner-pc', 'owner-pc', 50), el('owner-pc', 'owner-pc', 100)]));
  check('W4-7.3e: جهاز آخر غير الرئيسي لا يتأثر بقاعدة R10', el('dev-c', 'owner-pc', 10).eligible === true && el('owner-pc', 'owner-mob', 50).eligible === true, '');
  check('W4-7.3f: التدرج موقوف يمنع الكل حتى الشريحة 0', el('dev-c', '', 10, true).eligible === false && el('dev-c', '', 10, true).reason === 'paused' && el('dev-c', '', 100, true).reason === 'paused', '');
  check('W4-7.3g: بلا معرّف جهاز: خارج عند 10% وداخل عند 100% فقط', el('', '', 10).eligible === false && el('', '', 10).reason === 'no-device-id' && el('', '', 100).eligible === true, '');
  check('W4-7.3h: parseUpdSettings: مغلق افتراضياً + الجهاز الرئيسي يُكتشف', core.parseUpdSettings({}).enabled === false && core.parseUpdSettings({ ins_sync_upd: '1', ins_upd_device_id: 'owner-pc', ins_upd_owner_device: 'owner-pc' }).isOwner === true && core.parseUpdSettings({ ins_sync_upd: '1', ins_upd_device_id: 'dev-c', ins_upd_owner_device: 'owner-pc' }).isOwner === false, '');

  // W4-7.4: تقارير التشغيل — بلا بيانات شخصية بالبناء + عتبة الإيقاف.
  const rep = core.makeRunReport({ version: '99.0.0', ok: false, reason: 'verify-live', at: 1796000001000, deviceId: 'secret-id', data: { name: 'x' } });
  check('W4-7.4a: التقرير يحمل الإصدار والنتيجة والسبب والوقت فقط (معرّف الجهاز والبيانات يُسقَطان)', JSON.stringify(Object.keys(rep).sort()) === JSON.stringify(['at', 'ok', 'reason', 'v']) && rep.v === '99.0.0' && rep.ok === false, JSON.stringify(rep));
  check('W4-7.4b: سبب مجهول ← unknown، ونجاح بلا سبب ← ok', core.makeRunReport({ version: '9', ok: false, reason: 'bogus', at: 1 }).reason === 'unknown' && core.makeRunReport({ version: '9', ok: true, at: 1 }).reason === 'ok', '');
  const agg47 = core.aggregateReports(U47.reports);
  check('W4-7.4c: التجميع: 4 تقارير · 3 فاشلة · نسبة فشل 0.75', agg47.total === 4 && agg47.failed === 3 && agg47.ok === 1 && Math.abs(agg47.failRate - 0.75) < 1e-9, JSON.stringify(agg47));
  const oneFail = [{ v: '9', ok: false, reason: 'ui-errors', at: 1 }, { v: '9', ok: true, reason: 'ok', at: 2 }, { v: '9', ok: true, reason: 'ok', at: 3 }, { v: '9', ok: true, reason: 'ok', at: 4 }];
  const fewFail = [{ v: '9', ok: false, reason: 'ui-errors', at: 1 }, { v: '9', ok: false, reason: 'ui-errors', at: 2 }, { v: '9', ok: false, reason: 'ui-errors', at: 3 }];
  check('W4-7.4d: الإيقاف التلقائي: 3/4 فشل يُوقف · 1/4 لا يُوقف · 3 تقارير كلها فاشلة لا تكفي (دون الحد الأدنى 4)', core.shouldPauseRollout(U47.reports) === true && core.shouldPauseRollout(oneFail) === false && core.shouldPauseRollout(fewFail) === false && core.shouldPauseRollout([]) === false, '');
  check('W4-7.4e: عتبة الفشل 25%: 3/20 (15%) لا يُوقف و6/20 (30%) يُوقف', core.shouldPauseRollout([...Array(3)].map((_, i) => ({ v: '9', ok: false, reason: 'ui-errors', at: i })).concat([...Array(17)].map((_, i) => ({ v: '9', ok: true, reason: 'ok', at: 100 + i })))) === false && core.shouldPauseRollout([...Array(6)].map((_, i) => ({ v: '9', ok: false, reason: 'ui-errors', at: i })).concat([...Array(14)].map((_, i) => ({ v: '9', ok: true, reason: 'ok', at: 100 + i })))) === true, '');

  // W4-7.5: فحص السلامة الموسَّع بعد التحديث.
  const hc = (env) => core.runUpdateHealthCheck(env);
  check('W4-7.5a: سليم تماماً (بلا أخطاء + واجهة + مرآة غير جاهزة فتُتخطى) = ناجح', hc({ errors: 0, uiOk: true, mirror: null }).ok === true, '');
  check('W4-7.5b: أخطاء غير ملتقطة ← ui-errors', JSON.stringify(hc({ errors: 2, uiOk: true, mirror: null }).failures) === JSON.stringify(['ui-errors']), '');
  check('W4-7.5c: واجهة بلا محتوى ← ui-missing', JSON.stringify(hc({ errors: 0, uiOk: false, mirror: null }).failures) === JSON.stringify(['ui-missing']), '');
  check('W4-7.5d: انحراف المرآة ← mirror-drift والفشل العام ← verify-live', JSON.stringify(hc({ errors: 0, uiOk: true, mirror: { ok: false, problems: ['انحراف المرآة: employees 3 بدل 2'] } }).failures) === JSON.stringify(['mirror-drift']) && JSON.stringify(hc({ errors: 0, uiOk: true, mirror: { ok: false, problems: ['version غير صالح'] } }).failures) === JSON.stringify(['verify-live']), '');
  check('W4-7.5e: فشلان معاً يُبلَّغان معاً (أخطاء + واجهة)', JSON.stringify(hc({ errors: 1, uiOk: false, mirror: { ok: true } }).failures) === JSON.stringify(['ui-errors', 'ui-missing']), '');

  // W4-7.6: تطابق updater.js (العملية الرئيسية، CJS) مع النواة.
  const require = createRequire(import.meta.url);
  const updaterMod = require(path.join(ROOT, 'desktop', 'updater.js'));
  const crossIds = [...U47.devices];
  for (let i = 0; i < 200; i++) crossIds.push('w47-dev-' + i);
  check('W4-7.6a: شريحة updater.js تطابق النواة على 210 معرّفات', crossIds.every((d) => updaterMod.deviceBucket(d) === core.deviceBucket(d)), '');
  check('W4-7.6b: أهلية updater.js تطابق النواة (قناة + مالك + إيقاف)', crossIds.slice(0, 20).every((d) => JSON.stringify(updaterMod.updateEligible({ deviceId: d, ownerDeviceId: 'owner-pc', rolloutPct: 10, rolloutPaused: false })) === JSON.stringify(core.updateEligible({ deviceId: d, ownerDeviceId: 'owner-pc', rolloutPct: 10, rolloutPaused: false }))) && JSON.stringify(updaterMod.updateEligible({ deviceId: 'owner-pc', ownerDeviceId: 'owner-pc', rolloutPct: 50 })) === JSON.stringify(core.updateEligible({ deviceId: 'owner-pc', ownerDeviceId: 'owner-pc', rolloutPct: 50 })), '');
  check('W4-7.6c: parseRolloutPct في updater.js يطابق النواة', updaterMod.parseRolloutPct('10') === 10 && updaterMod.parseRolloutPct('abc') === 100 && updaterMod.parseRolloutPct(150) === 100, '');

  // W4-7.7: محاكاة Updater كاملة — تدرج + تراجع آلي (بلا شبكة حقيقية).
  function tarEntry(name, data) {
    const b = Buffer.alloc(512);
    b.write(name, 0, 100); b.write('0000644\0', 100); b.write('0000000\0', 108); b.write('0000000\0', 116);
    b.write(data.length.toString(8).padStart(11, '0') + '\0', 124); b.write('00000000000\0', 136);
    b.write('        ', 148); b.write('0', 156); b.write('ustar\0', 257); b.write('00', 263);
    let sum = 0; for (let i = 0; i < 512; i++) sum += b[i];
    b.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    return Buffer.concat([b, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
  }
  function makeUpdateTarball(version) {
    return gzipSync(Buffer.concat([
      tarEntry('index.html', Buffer.from('<html><body>' + 'x'.repeat(100) + '</body></html>', 'utf8')),
      tarEntry('version.json', Buffer.from(JSON.stringify({ version }), 'utf8')),
      Buffer.alloc(1024),
    ]));
  }
  function fakeUpdaterFetch(manifest, gzBuf) {
    const sha = createHash('sha256').update(gzBuf).digest('hex');
    const m = { ...manifest, asset: 'aman-web-' + manifest.version + '.tar.gz', sha256: sha, size: gzBuf.length };
    const rel = { tag_name: 'v' + manifest.version, body: 'ملاحظات', published_at: '2026-12-01T00:00:00Z', html_url: 'https://github.com/x/y/releases/tag/v' + manifest.version,
      assets: [{ name: 'update.json', browser_download_url: 'https://example.com/update.json' }, { name: m.asset, browser_download_url: 'https://example.com/' + m.asset, size: gzBuf.length }] };
    return async (url) => {
      if (String(url).includes('/releases/latest')) return { status: 200, ok: true, json: async () => rel };
      if (String(url).includes('update.json')) return { status: 200, ok: true, json: async () => m };
      return { status: 200, ok: true, headers: { get: () => String(gzBuf.length) }, arrayBuffer: async () => gzBuf };
    };
  }
  function makeUpdater(deviceId, fetchFn) {
    const dir = mkdtempSync(path.join(tmpdir(), 'w47-'));
    const root = path.join(dir, 'root');
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, 'version.json'), JSON.stringify({ version: '15.9.0', shellApi: 4 }));
    const upd = new updaterMod.Updater({ root, dataDir: path.join(dir, 'data'), shellApi: 4, repo: 'italianooffice4-jpg/aman-system-', fetch: fetchFn, deviceId });
    return upd;
  }
  const gz990 = makeUpdateTarball('99.0.0');
  const gz991 = makeUpdateTarball('99.0.1');
  const gz992 = makeUpdateTarball('99.0.2');
  const uA = makeUpdater('dev-c', fakeUpdaterFetch(U47.manifests.r10, gz990));
  const rA = await uA.check({ upd: true });
  check('W4-7.7a: التدرج 10%: الشريحة 0 يصلها التحديث (available)', rA.status === 'available' && rA.bucket === 0 && rA.rolloutPct === 10, JSON.stringify([rA.status, rA.bucket, rA.rolloutPct]));
  e7.stagedReached = rA.status === 'available';
  const uB = makeUpdater('dev-f', fakeUpdaterFetch(U47.manifests.r10, gz990));
  const rB = await uB.check({ upd: true });
  check('W4-7.7b: التدرج 10%: الشريحة 95 لا يصلها (notyet) — بلا تنزيل', rB.status === 'notyet' && rB.bucket === 95, JSON.stringify([rB.status, rB.bucket]));
  e7.outBlocked = rB.status === 'notyet';
  const uC = makeUpdater('dev-c', fakeUpdaterFetch(U47.manifests.rPaused, gz990));
  const rC = await uC.check({ upd: true });
  check('W4-7.7c: التدرج موقوف: الشريحة 0 نفسها لا يصلها (paused)', rC.status === 'paused', JSON.stringify([rC.status]));
  const uD = makeUpdater('owner-pc', fakeUpdaterFetch(U47.manifests.r50, gz990));
  const rD = await uD.check({ upd: true, ownerDeviceId: 'owner-pc' });
  check('W4-7.7d: R10 في المحدِّث: الجهاز الرئيسي لا يصله التدرج 50% (notyet + ownerLast)', rD.status === 'notyet' && rD.ownerLast === true, JSON.stringify([rD.status, rD.ownerLast]));
  uD.fetch = fakeUpdaterFetch(U47.manifests.r100, gz990);
  const rD2 = await uD.check({ upd: true, ownerDeviceId: 'owner-pc' });
  check('W4-7.7e: R10 في المحدِّث: الجهاز الرئيسي يصله التحديث عند 100%', rD2.status === 'available', JSON.stringify([rD2.status]));
  const uE = makeUpdater('dev-f', fakeUpdaterFetch(U47.manifests.r10, gz990));
  const rE = await uE.check({});
  check('W4-7.7f: المفتاح مغلق = سلوك ما قبل التدرج (الشريحة 95 يصلها)', rE.status === 'available' && rE.rolloutPct === 100, JSON.stringify([rE.status, rE.rolloutPct]));
  // دورة حياة كاملة: تنزيل + تفعيل + نجاح، ثم تحديث فاشل يتراجع آلياً.
  const uF = makeUpdater('dev-c', fakeUpdaterFetch(U47.manifests.r10, gz990));
  const rF = await uF.check({ upd: true });
  check('W4-7.7g: دورة الحياة: فحص ثم تنزيل ثم تفعيل 99.0.0 (pending)', rF.status === 'available' && (await uF.stage()).version === '99.0.0' && uF.activate() === '99.0.0' && uF.version() === '99.0.0', uF.version());
  check('W4-7.7h: تأكيد النجاح (markOk) يسجّل تقرير تشغيل ناجح', uF.markOk() === true && uF.info().reportTotal === 1 && uF.info().reportFailed === 0, JSON.stringify(uF.info().runReports));
  uF.fetch = fakeUpdaterFetch({ version: '99.0.1', rollout: 100 }, gz991);
  const rF2 = await uF.check({ upd: true });
  check('W4-7.7i: التحديث التالي 99.0.1 متاح ثم يُفعَّل (pending)', rF2.status === 'available' && (await uF.stage()).version === '99.0.1' && uF.activate() === '99.0.1' && uF.version() === '99.0.1', uF.version());
  const fail = uF.failHealth('verify-live', 'mirror drift in test');
  check('W4-7.7j: فشل فحص السلامة يرجع للإصدار السابق فوراً (99.0.0) ويسجّل السبب', fail.ok === true && fail.rolledBackTo === '99.0.0' && uF.version() === '99.0.0' && uF.info().rolledBack.from === '99.0.1' && uF.info().bad.includes('99.0.1'), JSON.stringify(fail));
  check('W4-7.7k: التراجع يسجّل تقرير فشل (إجمالي 2 · فاشل 1)', uF.info().reportTotal === 2 && uF.info().reportFailed === 1, JSON.stringify([uF.info().reportTotal, uF.info().reportFailed]));
  e7.autoRollback = uF.version() === '99.0.0' && uF.info().reportFailed === 1;
  uF.fetch = fakeUpdaterFetch({ version: '99.0.2', rollout: 100 }, gz992);
  const rF3 = await uF.check({ upd: true });
  check('W4-7.7l: تحديث 99.0.2 يُفعَّل بلا تأكيد (pending)', rF3.status === 'available' && (await uF.stage()).version === '99.0.2' && uF.activate() === '99.0.2' && uF.version() === '99.0.2', uF.version());
  // تشغيل جديد بلا تأكيد = فشل إقلاع → تراجع عند boot.
  const uF2 = new updaterMod.Updater({ root: uF.root, dataDir: uF.dir, shellApi: 4, repo: 'italianooffice4-jpg/aman-system-', fetch: uF.fetch, deviceId: 'dev-c' });
  uF2.boot(); uF2.boot();
  check('W4-7.7m0: مهلة تشغيلتين بلا تأكيد لا ترجع (15.11.37)', uF2.version() === '99.0.2' && uF2.info().pending === true, JSON.stringify([uF2.version(), uF2.info().pending]));
  uF2.boot();
  check('W4-7.7m: إقلاع بلا تأكيد يتراجع بعد المهلة (99.0.0) ويسجّل فشل إقلاع', uF2.version() === '99.0.0' && uF2.info().reportFailed === 2 && uF2.info().rolledBack.from === '99.0.2', JSON.stringify([uF2.version(), uF2.info().reportFailed]));
  check('W4-7.7n: failHealth بلا تحديث معلَّق يرفض (لا تراجع وهمي)', uF2.failHealth('ui-errors').ok === false, '');
  check('W4-7.7o: info يكشف معرّف الجهاز وشريحته وعلامة المالك', uF.info().deviceId === 'dev-c' && uF.info().bucket === 0 && uF.info().owner === false, JSON.stringify([uF.info().deviceId, uF.info().bucket]));

  // W4-7.8: فحوصات ثابتة — الغراء والإعدادات والنشر.
  check('W4-7.8a: ins_sync_upd محجوز في SYNC_FLIP_KEYS', core.SYNC_FLIP_KEYS.upd === 'ins_sync_upd', core.SYNC_FLIP_KEYS.upd);
  const updSrc = readFileSync(path.join(ROOT, 'desktop', 'updater.js'), 'utf8');
  check('W4-7.8b: updater.js يحمل التدرج والتراجع والتقارير والتوقيع', updSrc.includes('failHealth') && updSrc.includes('rolloutPaused') && updSrc.includes('notyet') && updSrc.includes('recordRunReport') && updSrc.includes('deviceId') && updSrc.includes('verifyManifestSignature') && updSrc.includes('checkManifestSignature') && updSrc.includes('sigKey'), 'updater.js ناقص');
  const mainSrc = readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  const preloadSrc = readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
  check('W4-7.8c: main.js + preload.js يعرّفان قناة updFail', mainSrc.includes('desk:updFail') && preloadSrc.includes('updFail'), '');
  const auD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-update.js'), 'utf8');
  check('W4-7.8d: aman-update.js: فحص موسَّع + تراجع فوري + تسجيل السبب في S.log', auD.includes('healthCheck') && auD.includes('verifyLiveNow') && auD.includes('updFail') && auD.includes('logRollbackOnce') && auD.includes('ins_sync_upd'), 'الغراء ناقص');
  for (const plat of ['desktop', 'android']) {
    const v18 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    check(`W4-7.8e: verifyLiveNow في aman-v18-relational.js (${plat})`, v18.includes('verifyLiveNow'));
  }
  const setD7 = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setA7 = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const dataD7 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  const dataA7 = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  check('W4-7.8f: شاشة البيانات والنسخ (المنصتان، متطابقتان) تحمل بطاقة التدرج (المفتاح + الجهاز الرئيسي)', dataD7 === dataA7 && dataD7.includes('ins_sync_upd') && dataD7.includes('ins_upd_owner_device') && dataD7.includes('التحديثات المتدرجة') && !setD7.includes('التحديثات المتدرجة'), 'بطاقة التدرج ناقصة/غير متطابقة');
  const auA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-update-android.js'), 'utf8');
  check('W4-7.8g: محدِّث الأندرويد: تدرج عبر update.json + معرّف جهاز + مالك + تحقق توقيع WebCrypto', auA.includes('rolloutOf') && auA.includes('ins_upd_device_id') && auA.includes('updateEligible') && auA.includes('ins_sync_upd') && auA.includes('verifyManifest') && auA.includes('crypto.subtle') && auA.includes('update-pubkey.json'), 'محدِّث الأندرويد ناقص');
  const mrSrc = readFileSync(path.join(ROOT, 'desktop', 'scripts', 'make-release.mjs'), 'utf8');
  check('W4-7.8h: make-release: خيارات التدرج + إيقاف تلقائي بالتقارير + توقيع البيان', mrSrc.includes('--rollout') && mrSrc.includes('shouldPauseRollout') && mrSrc.includes('rolloutPaused') && mrSrc.includes('--force-rollout') && mrSrc.includes('--sign') && mrSrc.includes('canonicalManifestString') && mrSrc.includes('sigKeyId'), 'make-release ناقص');
  const bD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  const bA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  check('W4-7.8i: حزمة النواة متطابقة بين المنصتين وتحمل updates.js والتوقيع', bD === bA && bD.includes('updateEligible') && bD.includes('runUpdateHealthCheck') && bD.includes('verifyManifestSignature') && bD.includes('canonicalManifestString'), '');
  // المتوقع الذهبي للتجميع (يُعاد توليده بـ --update بعد المراجعة).
  freshExpected.w47 = {
    buckets: Object.fromEntries(U47.devices.map((d) => [d, core.deviceBucket(d)])),
    eligible: { c10: el('dev-c', '', 10), e10: el('dev-e', '', 10), k50: el('dev-k', '', 50), owner50: el('owner-pc', 'owner-pc', 50), paused: el('dev-c', '', 10, true) },
    agg: agg47,
    sig: { canonical: core.canonicalManifestString(U47.manifests.sig), fields: [...core.UPD_SIG_FIELDS] },
  };
  const d47 = [];
  diffs(freshExpected.w47, expected.w47, 'w47', d47);
  check('W4-7.8j: التجميع الذهبي يطابق المتوقع (شرائح + أهلية + تقارير + سلسلة التوقيع)', d47.length === 0, d47.join(' | '));
  // الفحص يطلب نتيجة طازة كل مرة: في 15.11.1 قال الفحص اليدوي «أحدث إصدار»
  // خطأً رغم نشر android-v15.11.2، وبعد إعادة فتح التطبيق شاف التحديث —
  // قائمة الإصدارات جاءت من كاش WebView.
  check('W4-7.8k: محدِّث الأندرويد يطلب نتيجة طازة كل مرة (بلا كاش): قائمة الإصدارات + update.json', (auA.match(/cache: 'no-store'/g) || []).length === 2 && auA.includes("releases?per_page=30&_ts=' + Date.now()"), 'fetch بلا no-store أو بلا كاش-باستر');
  // (2026-12-03 — إصلاح التراجع المتكرر boot-timeout في 15.10.0 و15.11.1
  // و15.11.3: محاولة التأكيد الواحدة بعد 4 ثوانٍ كانت تموت بصمت لو رفض
  // استدعاء IPC لحظيًا أو ظهر خطأ مبكر قبل اكتمال النواة، فيبقى التحديث
  // pending ويتراجع عند الفتحة التالية رغم سلامته. صار التأكيد حلقة
  // إعادة محاولة من مسار التشغيل العادي — بلا نافذة تحديثات.)
  check('W4-7.8l: aman-update.js: التأكيد حلقة إعادة محاولة (أول محاولة 4 ثوانٍ ثم كل 15 ثانية حتى 12 محاولة) بدل setTimeout واحد', auD.includes('CONFIRM_FIRST_MS') && auD.includes('CONFIRM_RETRY_MS') && auD.includes('CONFIRM_MAX_ATTEMPTS') && auD.includes('scheduleConfirm') && !auD.includes('setTimeout(healthCheck, 4000)'), 'حلقة التأكيد ناقصة أو المحاولة الواحدة باقية');
  check('W4-7.8m: aman-update.js: فشل IPC لحظي أو رفض updOk/updFail يعيد المحاولة بدل الموت الصامت', auD.includes('.catch(() => { confirmDone = false; scheduleConfirm(); })') && auD.includes('.catch(() => { scheduleConfirm(); })'), 'إعادة المحاولة بعد فشل IPC ناقصة');
  check('W4-7.8n: aman-update.js: بديل استقرار عند غياب النواة (تأكيد عند استقرار عدد الأخطاء) + سطر سجل عند استنفاد المحاولات', auD.includes('lastErrs') && auD.includes('لم يكتمل تأكيد التحديث بعد') && auD.includes("lg('تأكيد التحديث'"), 'بديل الاستقرار أو سطر السجل ناقص');

  // W4-7.10: التنقل الدائم + ترقيم لوحة المتابعة (التنقل).
  // السبب: كل تنقلة كانت تنشئ تطبيق Vue جديداً (createApp + PrimeVue +
  // الثيم) بعد إفراغ #view وعرض «جارٍ تحميل...» فتظهر شاشة فاضية ~ثانية؛
  // وتبويب «متابعة التقديم» كان يرسم 406 بطاقات دفعة واحدة (مسودة 343 +
  // قُدِّم 60 + مؤكَّد 3) فيركّب في 490–870ms.
  {
    const mainD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'main.js'), 'utf8');
    const mainA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'main.js'), 'utf8');
    const glueD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    const glueA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    const reqD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'ReqPage.vue'), 'utf8');
    const reqA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'ReqPage.vue'), 'utf8');
    const htmlD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
    const htmlA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
    const fnOf = (src, name) => { const m = src.match(new RegExp('function ' + name + '\\([^{]*\\{[\\s\\S]*?\\n\\}')); return m ? m[0] : ''; };
    const goOf = (html) => { const m = html.match(/function go\(v\)\{[\s\S]*?anim\(\)\}/); return m ? m[0] : ''; };
    const showD = fnOf(mainD, 'showPage');
    check('W4-7.10a: main.js متطابق بين المنصتين ويحمل التطبيق الدائم (غلاف + showPage بلا createApp)', mainD === mainA && mainD.includes('AmanShell') && showD.length > 0 && !showD.includes('createApp(') && !showD.includes('PrimeVue'), `showPage: ${showD.length} حرف`);
    check('W4-7.10b: createApp ثلاث مرات فقط في main.js (الدائم + بطاقات الإعدادات + العام)', (mainD.match(/createApp\(/g) || []).length === 3, `تكرارات createApp: ${(mainD.match(/createApp\(/g) || []).length}`);
    check('W4-7.10c: الغراء متطابق بين المنصتين ويحمل amanGoVue ويعيد الفشل إلى #view', glueD === glueA && glueD.includes('window.amanGoVue') && glueD.includes("document.getElementById('view')") && !glueD.includes('el.innerHTML = legacy()'), 'الغراء ناقص/غير متطابق');
    check('W4-7.10d: go() متطابق بين المنصتين ويمرّر التنقل للتطبيق الدائم بلا إفراغ #view أولاً', goOf(htmlD) === goOf(htmlA) && goOf(htmlD).includes("amanGoVue(v)") && goOf(htmlD).includes('navGo(v)') && !goOf(htmlD).includes("$('nav').innerHTML"), 'go() ناقص/غير متطابق');
    check('W4-7.10e: الشريط الجانبي يُبنى مرة واحدة (navGo + dataset.built) في المنصتين', htmlD.includes('function navGo') && htmlA.includes('function navGo') && htmlD.includes('dataset.built') && htmlA.includes('dataset.built'), 'navGo ناقص');
    check('W4-7.10f: ReqPage.vue متطابق ويمرّر حد 50 لكل عمود مع زر «عرض المزيد»', reqD === reqA && reqD.includes('limits: lim.value') && reqD.includes('عرض المزيد') && reqD.includes('fb.avail'), 'ReqPage ناقص/غير متطابق');
  }

  // W4-7.9: توقيع البيان (4-5ب — ADR-042). كل المفاتيح هنا مولَّدة
  // داخل الاختبار فقط (اختبارية خالصة) — أبداً مفاتيح حقيقية.
  const { publicKey: sigPub, privateKey: sigPriv } = generateKeyPairSync('ed25519');
  const sigPubRaw = sigPub.export({ format: 'der', type: 'spki' }).subarray(-32);
  const sigPubHex = Buffer.from(sigPubRaw).toString('hex');
  const sigKeyId = createHash('sha256').update(sigPubRaw).digest('hex').slice(0, 8);
  const sigVerifyNode = ({ message, signature, publicKey: pk }) => {
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pk)]);
    const key = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    return nodeVerify(null, Buffer.from(message), key, Buffer.from(signature));
  };
  const sigPkReq = { ok: true, alg: 'ed25519', keyId: sigKeyId, publicKey: sigPubRaw, required: true };
  const sigPkOpt = { ...sigPkReq, required: false };
  const signManifest = (m) => {
    const sig = nodeSign(null, Buffer.from(core.canonicalManifestString(m), 'utf8'), sigPriv).toString('hex');
    return { ...m, signature: sig, sigAlg: 'ed25519', sigKeyId };
  };
  const sigBase = U47.manifests.sig;
  const sigSigned = signManifest(sigBase);
  check('W4-7.9a: السلسلة القانونية: حقولها بترتيب UPD_SIG_FIELDS الثابت', (() => { const s = core.canonicalManifestString(sigBase); const keys = Object.keys(JSON.parse(s)); return JSON.stringify(keys) === JSON.stringify(core.UPD_SIG_FIELDS.filter((f) => sigBase[f] !== undefined && sigBase[f] !== null)); })(), core.canonicalManifestString(sigBase));
  const sigCanonReordered = core.canonicalManifestString({ notes: sigBase.notes, rolloutPaused: sigBase.rolloutPaused, rollout: sigBase.rollout, files: sigBase.files, size: sigBase.size, sha256: sigBase.sha256, asset: sigBase.asset, date: sigBase.date, shellApi: sigBase.shellApi, version: sigBase.version });
  check('W4-7.9b: السلسلة القانونية: نفس البيان بأي ترتيب مفاتيح = نفس السلسلة', sigCanonReordered === core.canonicalManifestString(sigBase), sigCanonReordered);
  check('W4-7.9c: السلسلة القانونية تستبعد حقول التوقيع نفسها', core.canonicalManifestString(sigSigned) === core.canonicalManifestString(sigBase) && !core.canonicalManifestString(sigSigned).includes('signature'), '');
  check('W4-7.9d: السلسلة القانونية: بلا version صالح = null، والغائب null يُحذف', core.canonicalManifestString({}) === null && core.canonicalManifestString(null) === null && core.canonicalManifestString({ version: '9', notes: null, rollout: undefined }) === '{"version":"9"}', '');
  check('W4-7.9e: تحقق سليم (النواة + نسخة CJS + بدائي Node) يقبل بياناً موقَّعاً', core.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, sigVerifyNode).ok === true && updaterMod.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, sigVerifyNode).ok === true && updaterMod.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, updaterMod.ed25519VerifyNode).ok === true, '');
  check('W4-7.9f: بيان معدَّل بعد التوقيع (ملاحظات) يُرفض (invalid-signature)', core.verifyManifestSignature({ ...sigSigned, notes: 'معدَّلة' }, sigPkReq, sigSigned.signature, sigVerifyNode).reason === 'invalid-signature' && core.verifyManifestSignature({ ...sigSigned, rollout: 100 }, sigPkReq, sigSigned.signature, sigVerifyNode).ok === false, '');
  check('W4-7.9g: أسباب الرفض مميزة: keyId خاطئ ومفتاح خاطئ وخوارزمية وتوقيع مشوَّه وبلا توقيع وبلا مفتاح وبلا بدائي', core.verifyManifestSignature({ ...sigSigned, sigKeyId: 'deadbeef' }, sigPkReq, sigSigned.signature, sigVerifyNode).reason === 'mismatch-key' && core.verifyManifestSignature({ ...sigSigned, sigAlg: 'rsa' }, sigPkReq, sigSigned.signature, sigVerifyNode).reason === 'bad-alg' && core.verifyManifestSignature(sigSigned, sigPkReq, 'abcd', sigVerifyNode).reason === 'bad-signature' && core.verifyManifestSignature(sigBase, sigPkReq, '', sigVerifyNode).reason === 'no-signature' && core.verifyManifestSignature(sigSigned, null, sigSigned.signature, sigVerifyNode).reason === 'no-pubkey' && core.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, null).reason === 'no-verifier' && core.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, () => { throw new Error('x'); }).reason === 'verify-error', '');
  check('W4-7.9h: parseUpdatePubkey: صالح + keyId مشتق + required، والفاسد والغائب مرفوضان', (() => { const p = core.parseUpdatePubkey(JSON.stringify({ alg: 'ed25519', keyId: sigKeyId, publicKey: sigPubHex, required: true })); return p.ok === true && p.keyId === sigKeyId && p.required === true && p.publicKey.length === 32; })() && core.parseUpdatePubkey('{"publicKey":"zz"}').reason === 'bad-pubkey' && core.parseUpdatePubkey(null).reason === 'no-pubkey' && core.parseUpdatePubkey(JSON.stringify({ alg: 'rsa', publicKey: sigPubHex })).reason === 'bad-pubkey' && core.parseUpdatePubkey(JSON.stringify({ publicKey: sigPubHex })).required === false, '');
  check('W4-7.9i: تطابق CJS/ESM حرفياً: السلسلة والتحليل والتحقق على 3 بيانات', [sigBase, sigSigned, { ...sigSigned, notes: 'معدَّلة' }].every((m) => updaterMod.canonicalManifestString(m) === core.canonicalManifestString(m)) && (() => { const a = updaterMod.parseUpdatePubkey(JSON.stringify({ alg: 'ed25519', keyId: sigKeyId, publicKey: sigPubHex, required: true })); const b = core.parseUpdatePubkey(JSON.stringify({ alg: 'ed25519', keyId: sigKeyId, publicKey: sigPubHex, required: true })); return a.ok === b.ok && a.alg === b.alg && a.keyId === b.keyId && a.required === b.required && Buffer.from(a.publicKey).equals(Buffer.from(b.publicKey)); })() && updaterMod.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, sigVerifyNode).reason === core.verifyManifestSignature(sigSigned, sigPkReq, sigSigned.signature, sigVerifyNode).reason, '');
  // محاكاة Updater كاملة ببيان موقَّع: السلسلة الموقَّعة تحمل sha256
  // الفعلي للـ tarball (fakeUpdaterFetch يعيد حسابه من نفس الملف
  // فيبقى التوقيع صالحاً).
  const sha990 = createHash('sha256').update(gz990).digest('hex');
  const sigLiveBase = { version: '99.0.0', shellApi: 4, date: '2026-12-01T00:00:00Z', asset: 'aman-web-99.0.0.tar.gz', sha256: sha990, size: gz990.length, files: 3, rollout: 10, rolloutPaused: false, notes: 'ملاحظات موقعة' };
  const sigLive = signManifest(sigLiveBase);
  const writePubkey = (upd, required) => { writeFileSync(path.join(upd.root, 'update-pubkey.json'), JSON.stringify({ alg: 'ed25519', keyId: sigKeyId, publicKey: sigPubHex, required })); };
  const uS = makeUpdater('dev-c', fakeUpdaterFetch(sigLive, gz990));
  writePubkey(uS, true);
  const rS = await uS.check({ upd: true });
  check('W4-7.9j: بيان موقَّع + مفتاح إلزامي = متاح ومُتحقَّق منه (sigStatus verified)', rS.status === 'available' && rS.sigStatus === 'verified' && rS.sigKey === true && rS.sigKeyId === sigKeyId, JSON.stringify([rS.status, rS.sigStatus, rS.sigKey]));
  check('W4-7.9k: info يكشف المفتاح المضمّن والتوقيع الإلزامي', uS.info().sigKey === true && uS.info().sigRequired === true, JSON.stringify([uS.info().sigKey, uS.info().sigRequired]));
  check('W4-7.9l: stage ببيان موقَّع ينجح (تنزيل + تحقق)', (await uS.stage()).version === '99.0.0', '');
  const uT = makeUpdater('dev-c', fakeUpdaterFetch({ ...sigLive, notes: 'ملاحظات معدَّلة' }, gz990));
  writePubkey(uT, true);
  const rT = await uT.check({ upd: true });
  check('W4-7.9m: بيان معدَّل بعد التوقيع يُرفض عند الفحص (لا this.last ولا تنزيل)', rT.status === 'error' && /توقيع/.test(rT.message || ''), JSON.stringify([rT.status, rT.message]));
  let stageErr = '';
  try { await uT.stage(); } catch (e) { stageErr = e.message; }
  check('W4-7.9n: stage بعد فحص مرفوض يرفض أيضاً (لا تنزيل بلا فحص ناجح)', /توقيع|لا يوجد تحديث/.test(stageErr), stageErr);
  const uU = makeUpdater('dev-c', fakeUpdaterFetch(sigLiveBase, gz990));
  writePubkey(uU, true);
  const rU = await uU.check({ upd: true });
  check('W4-7.9o: بلا توقيع + مفتاح إلزامي = رفض صريح (لا متاح)', rU.status === 'error' && /بلا توقيع/.test(rU.message || ''), JSON.stringify([rU.status, rU.message]));
  const uU2 = makeUpdater('dev-c', fakeUpdaterFetch(sigLiveBase, gz990));
  writePubkey(uU2, false);
  const rU2 = await uU2.check({ upd: true });
  check('W4-7.9p: بلا توقيع + مفتاح غير إلزامي = متاح بسلوك اليوم (unsigned)', rU2.status === 'available' && rU2.sigStatus === 'unsigned' && rU2.sigKey === true, JSON.stringify([rU2.status, rU2.sigStatus]));
  const uN = makeUpdater('dev-c', fakeUpdaterFetch(sigLiveBase, gz990));
  const rN = await uN.check({ upd: true });
  check('W4-7.9q: بلا مفتاح مضمّن = سلوك اليوم (متاح + sigStatus none + sigKey false)', rN.status === 'available' && rN.sigStatus === 'none' && rN.sigKey === false && uN.info().sigKey === false, JSON.stringify([rN.status, rN.sigStatus, rN.sigKey]));
  uS.last.manifest.notes = 'عُبث به بعد الفحص';
  let stageErr2 = '';
  try { await uS.stage(); } catch (e) { stageErr2 = e.message; }
  check('W4-7.9r: stage يعيد التحقق من البيان المحفوظ — عبث بعد الفحص يُرفض', /توقيع/.test(stageErr2), stageErr2);
  const auUpd = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-update.js'), 'utf8');
  check('W4-7.9s: نافذة التحديثات تعرض حالة التوقيع (مفعَّل/غير مفعَّل + موقَّع ومُتحقَّق)', auUpd.includes('التحقق من التوقيع') && auUpd.includes('sigKey') && auUpd.includes('موقَّع ومُتحقَّق منه') && auUpd.includes('غير مفعَّل بعد'), 'نافذة التحديثات ناقصة');
  check('W4-7.9w: بلا شارة إصدار عائمة — aman-update.js بلا عنصر #au-chip وبلا paintChip، ونافذة التحديثات ما زالت تُفتح من window.amanUpdate.open (والبانر التلقائي باقٍ)', !auUpd.includes('#au-chip{') && !auUpd.includes("chip.id = 'au-chip'") && !auUpd.includes('paintChip') && auUpd.includes('window.amanUpdate = { open: openModal') && auUpd.includes("banner(r)"), 'الشارة العائمة ما زالت موجودة أو نافذة التحديثات بلا مدخل');
  const prepSrc = readFileSync(path.join(ROOT, 'android', 'scripts', 'prepare-www.mjs'), 'utf8');
  check('W4-7.9t: prepare-www ينسخ update-pubkey.json إن وُجد (اختياري — لا يفشل البناء بغيابه)', prepSrc.includes("update-pubkey.json") && prepSrc.includes('existsSync'), 'prepare-www ناقص');
  const embD = readFileSync(path.join(ROOT, 'desktop', 'update-pubkey.json'), 'utf8');
  const embA = readFileSync(path.join(ROOT, 'android', 'update-pubkey.json'), 'utf8');
  const embP = core.parseUpdatePubkey(embD);
  const uEmb = makeUpdater('dev-c', fakeUpdaterFetch(sigLiveBase, gz990));
  writeFileSync(path.join(uEmb.root, 'update-pubkey.json'), embD);
  const rEmb = await uEmb.check({ upd: true });
  check('W4-7.9u: المفتاح العام مضمَّن والتوقيع اختياري — update-pubkey.json موجود في المنصتين ومتطابق بايتاً وصالح (ed25519 + keyId + required: false)، وبيان بلا توقيع يُقبل (unsigned)', embD === embA && embP.ok === true && embP.required === false && embP.keyId !== null && embP.publicKey.length === 32 && rEmb.status === 'available' && rEmb.sigStatus === 'unsigned' && rEmb.sigKey === true, JSON.stringify([rEmb.status, rEmb.sigStatus]));
  const pkgD = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  check('W4-7.9v: build.files يدرج update-pubkey.json (يُشحَن مع المثبّت بجانب updater.js)', pkgD.build && Array.isArray(pkgD.build.files) && pkgD.build.files.includes('update-pubkey.json'), 'build.files لا يدرج المفتاح');
}

// ================= E7 (مكتمل): تحديث متدرج يتراجع آلياً عند فشل التشغيل =================
console.log('\n— E7 (مكتمل): تحديث متدرج يتراجع آلياً عند فشل التشغيل —');
{
  check('E7-a: التدرج 10% يصل للشريحة 0 فقط (99.0.0) ويحجب الشريحة 95', e7.stagedReached === true && e7.outBlocked === true, JSON.stringify(e7));
  check('E7-b: فشل التشغيل يرجع للإصدار السابق تلقائياً (محاكاة Updater كاملة)', e7.autoRollback === true, JSON.stringify(e7));
  const updSrc7 = readFileSync(path.join(ROOT, 'desktop', 'updater.js'), 'utf8');
  check('E7-c: التوقيع (4-5ب) اختياري — verifyManifestSignature في النواة والمحدِّث، والمفتاح العام مضمَّن في المنصتين ومتطابق بايتاً (required: false)', typeof core.verifyManifestSignature === 'function' && updSrc7.includes('verifyManifestSignature') && updSrc7.includes('checkManifestSignature') && readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'updates.js'), 'utf8').includes('4-5ب') && (() => { try { const d = readFileSync(path.join(ROOT, 'desktop', 'update-pubkey.json'), 'utf8'); const a = readFileSync(path.join(ROOT, 'android', 'update-pubkey.json'), 'utf8'); if (d !== a) return false; const p = core.parseUpdatePubkey(d); return p.ok === true && p.required === false; } catch (e) { return false; } })(), 'انظر ADR-042: المفتاح العام لم يُضمَّن بعد أو التوقيع ليس اختيارياً');
}
// ================= W4-8: PWA بلا ازدواج (§2.8 + Q3 + §6 — الخطوة 4-6) =================
console.log('\n— W4-8: PWA بلا ازدواج (الكود المشترك فعلاً مشترك) —');
{
  // W4-8.1: البيان.
  const pwaMan = JSON.parse(readFileSync(path.join(ROOT, 'android', 'manifest.webmanifest'), 'utf8'));
  check('W4-8.1a: البيان صالح: name/short_name/start_url/scope/display/lang/dir', !!pwaMan.name && !!pwaMan.short_name && pwaMan.start_url === 'index.html' && pwaMan.scope === '.' && pwaMan.display === 'standalone' && pwaMan.lang === 'ar' && pwaMan.dir === 'rtl', JSON.stringify({ start_url: pwaMan.start_url, scope: pwaMan.scope, display: pwaMan.display }));
  const iconOk = ['192x192', '512x512'].every((s) => (pwaMan.icons || []).some((i) => i.sizes === s)) && (pwaMan.icons || []).every((i) => typeof i.src === 'string' && !i.src.startsWith('/') && existsSync(path.join(ROOT, 'android', i.src)));
  check('W4-8.1b: أيقونتا 192 و512 بمسارات نسبية وملفاتهما موجودة في android/', iconOk, JSON.stringify(pwaMan.icons));
  check('W4-8.1c: ألوان الهوية الكحلية (#0B2D5B) في البيان', pwaMan.background_color === '#0B2D5B' && pwaMan.theme_color === '#0B2D5B', `${pwaMan.background_color}/${pwaMan.theme_color}`);

  // W4-8.2: Service Worker.
  const swSrc = readFileSync(path.join(ROOT, 'android', 'sw.js'), 'utf8');
  check('W4-8.2a: SW فيه install/activate/fetch واسم الكاش موسوم بالإصدار (__AMAN_VERSION__)', swSrc.includes("addEventListener('install'") && swSrc.includes("addEventListener('activate'") && swSrc.includes("addEventListener('fetch'") && swSrc.includes('__AMAN_VERSION__'), '');
  const navIdx = swSrc.indexOf("mode === 'navigate'");
  const fbCount = (swSrc.match(/caches\.match\('index\.html'\)/g) || []).length;
  check('W4-8.2b: بديل index.html للتنقل فقط (لا HTML لطلب سكربت — درس Spike 4-6)', navIdx >= 0 && fbCount === 1 && swSrc.indexOf("caches.match('index.html')") > navIdx, `navigate@${navIdx} · تكرارات البديل: ${fbCount}`);
  const preBlock = (swSrc.match(/var PRECACHE = \[([\s\S]*?)\];/) || [])[1] || '';
  const preFiles = [...preBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  // src/merge/aman-app-version.js مولَّد عند التجميع (prepare-www يكتبه في
  // www/) فلا يوجد في android/ — يُتحقق من توليده في W4-8.2e بدل وجوده.
  const GENERATED_PRECACHE = ['src/merge/aman-app-version.js'];
  const preMissing = preFiles.filter((f) => !GENERATED_PRECACHE.includes(f) && (f.startsWith('node_modules/') ? !existsSync(path.join(ROOT, 'desktop', f)) && !existsSync(path.join(ROOT, 'android', f)) : !existsSync(path.join(ROOT, 'android', f))));
  check('W4-8.2c: كل ملف في precache موجود (android/ أو node_modules المصدر)', preFiles.length > 0 && preMissing.length === 0, `ناقص: ${preMissing.join(', ')} (من ${preFiles.length})`);
  check('W4-8.2d: بلا clients.claim — التحديث يُطبَّق عند إعادة التحميل لا فوق الصفحة الحية', !swSrc.includes('clients.claim') && swSrc.includes('skipWaiting'), '');
  const prepSrc = readFileSync(path.join(ROOT, 'android', 'scripts', 'prepare-www.mjs'), 'utf8');
  check('W4-8.2e: prepare-www ينسخ البيان والـ SW ويحقن الإصدار في الكاش ويولّد aman-app-version.js', prepSrc.includes("cpSync(join(root, 'manifest.webmanifest')") && prepSrc.includes("cpSync(join(root, 'sw.js')") && prepSrc.includes('__AMAN_VERSION__') && prepSrc.includes('pkg.version') && prepSrc.includes("writeFileSync(join(www, 'src', 'merge', 'aman-app-version.js')"), '');

  // W4-8.3: الكود المشترك فعلاً مشترك.
  const bD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js'));
  const bA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js'));
  check('W4-8.3a: حزمة النواة متطابقة بايتاً بين المنصتين', bD.equals(bA), '');
  function walkHashes(dir, base = dir, out = {}) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkHashes(p, base, out);
      else out[path.relative(base, p)] = sha256Hex(readFileSync(p));
    }
    return out;
  }
  const uiA = walkHashes(path.join(ROOT, 'android', 'ui', 'src'));
  const uiD = walkHashes(path.join(ROOT, 'desktop', 'ui', 'src'));
  const uiDiff = [...new Set([...Object.keys(uiA), ...Object.keys(uiD)])].filter((k) => uiA[k] !== uiD[k]);
  check('W4-8.3b: ui/src متطابق بين المنصتين (قائمة + بايتات)', uiDiff.length === 0 && Object.keys(uiA).length > 0, `${uiDiff.slice(0, 5).join(', ')} (${Object.keys(uiA).length} ملفاً)`);
  const DIVERGENT_MERGE = { 'aman-update.js': 'محدِّث المنصة (Electron مقابل APK)', 'aman-v16-secure.js': 'جسر Gemini على أندرويد (desk.ai) — غير موجود على سطح المكتب', 'aman-v17-lock.js': 'تحديث زر القفل فور التفعيل (أندرويد)' };
  const ANDROID_ONLY_MERGE = { 'aman-android-back.js': 'زر الرجوع (Capacitor App)', 'aman-update-android.js': 'محدِّث APK (GitHub Releases)', 'aman-pwa.js': 'غراء PWA (متصفح فقط)' };
  const isFile = (d, f) => { try { return statSync(path.join(d, f)).isFile(); } catch { return false; } };
  const mergeDirA = path.join(ROOT, 'android', 'src', 'merge');
  const mergeDirD = path.join(ROOT, 'desktop', 'src', 'merge');
  const mergeA = readdirSync(mergeDirA).filter((f) => isFile(mergeDirA, f));
  const mergeD = readdirSync(mergeDirD).filter((f) => isFile(mergeDirD, f));
  const bothMerge = mergeA.filter((f) => mergeD.includes(f));
  const divergent = bothMerge.filter((f) => !readFileSync(path.join(mergeDirA, f)).equals(readFileSync(path.join(mergeDirD, f))));
  const onlyA = mergeA.filter((f) => !mergeD.includes(f));
  const onlyD = mergeD.filter((f) => !mergeA.includes(f));
  check('W4-8.3c: ملفات الدمج المشتركة متطابقة عدا قائمة الانحراف الموثقة', divergent.every((f) => f in DIVERGENT_MERGE) && Object.keys(DIVERGENT_MERGE).every((f) => divergent.includes(f)), `منحرف: ${divergent.join(', ')}`);
  check('W4-8.3d: ملفات أندرويد فقط = شيمات المنصة الموثقة، ولا ملفات سطح مكتب فقط', onlyA.every((f) => f in ANDROID_ONLY_MERGE) && Object.keys(ANDROID_ONLY_MERGE).every((f) => onlyA.includes(f)) && onlyD.length === 0, `أندرويد فقط: ${onlyA.join(', ')} · سطح مكتب فقط: ${onlyD.join(', ')}`);

  // W4-8.4: الحواجز والغراء والمفتاح.
  const capCandidates = [path.join(ROOT, 'android', 'index.html'), path.join(ROOT, 'android', 'android-shim.js'), ...mergeA.map((f) => path.join(mergeDirA, f))];
  const capFiles = capCandidates.filter((p) => { try { return readFileSync(p, 'utf8').includes('Capacitor'); } catch { return false; } }).map((p) => path.relative(path.join(ROOT, 'android'), p));
  const capBad = capFiles.filter((rel) => {
    let src = readFileSync(path.join(ROOT, 'android', rel), 'utf8');
    src = src.replace(/<!--[\s\S]*?-->/g, '');
    const rest = src.split('\n').filter((l) => !/!!\s*window\.Capacitor/.test(l)).join('\n');
    // كلمة Capacitor داخل نص واجهة (سلسلة نصية) ليست استخداماً لـ API —
    // مثلاً وصف بطاقة PWA في aman-v15-data.js («بلا غلاف Capacitor») —
    // فتُستبعد السلاسل النصية سطراً بسطر قبل الفحص، كما تُستبعد التعليقات.
    const noStrings = rest.split('\n').map((l) => l.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''")).join('\n');
    return noStrings.includes('Capacitor') && !noStrings.includes('isNativePlatform');
  });
  check('W4-8.4a: كل استخدام لـ Capacitor محروس بفحص isNativePlatform', capBad.length === 0 && capFiles.length > 0, `بلا حارس: ${capBad.join(', ')} (ملفات Capacitor: ${capFiles.join(', ')})`);
  for (const side of ['android', 'desktop']) {
    const html = readFileSync(path.join(ROOT, side, 'index.html'), 'utf8');
    const good = (html.match(/if\(!\(window\.desk&&desk\.scan\)\)return toast\('المسح/g) || []).length;
    const old = (html.match(/if\(!window\.desk\)return toast\('المسح/g) || []).length;
    check(`W4-8.4b-${side}: حارس scanDoc يفحص desk.scan (4 مواضع، بلا نمط قديم)`, good === 4 && old === 0, `صحيح: ${good} · قديم: ${old}`);
  }
  const pwaSrc = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-pwa.js'), 'utf8');
  check('W4-8.4c: غراء PWA خلف ins_sync_pwa (تسجيل SW والرجوع معاً)', (pwaSrc.match(/if \(!pwaOn\(\)\) return;/g) || []).length >= 2 && pwaSrc.includes("localStorage.getItem(KEY) === '1'"), '');
  check('W4-8.4d: الغراء يخرج مبكراً في Capacitor وسطح المكتب، ويسجّل SW ويعالج التثبيت والرجوع', pwaSrc.includes('isNativePlatform') && pwaSrc.includes("typeof window.desk.dbStatus === 'function'") && pwaSrc.includes("register('sw.js')") && pwaSrc.includes('beforeinstallprompt') && pwaSrc.includes("addEventListener('popstate'"), '');
  const htmlA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const htmlD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  check('W4-8.4e: أندرويد يربط البيان والغراء؛ وسطح المكتب بلا PWA', htmlA.includes('<link rel="manifest" href="manifest.webmanifest">') && htmlA.includes('<script src="src/merge/aman-pwa.js"></script>') && !htmlD.includes('manifest.webmanifest') && !htmlD.includes('aman-pwa.js'), '');
  const setA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const dataD8 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  const dataA8 = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  check('W4-8.4f: بطاقة PWA في شاشة البيانات والنسخ (المنصتان متطابقتان) بمفتاح ins_sync_pwa وزر تثبيت', dataD8 === dataA8 && dataD8.includes('ins_sync_pwa') && dataD8.includes('pwaInstall') && dataD8.includes('تثبيت التطبيق على هذا الجهاز') && !setD.includes('تثبيت التطبيق على هذا الجهاز'), '');
  const uiBundleA = readFileSync(path.join(ROOT, 'android', 'src', 'ui', 'aman-ui.js'), 'utf8');
  const uiBundleD = readFileSync(path.join(ROOT, 'desktop', 'src', 'ui', 'aman-ui.js'), 'utf8');
  check('W4-8.4g: مفتاح PWA في شاشة البيانات والنسخ (≥3 مواضع) والحزمتان المبنيتان متطابقتان', (dataD8.match(/ins_sync_pwa/g) || []).length >= 3 && uiBundleA === uiBundleD, `تكرارات ins_sync_pwa في البيانات والنسخ: ${(dataD8.match(/ins_sync_pwa/g) || []).length}`);
  // المسار الحي للمسح هو scanPages في aman-v10.js (تعريفات scanDoc في
  // index.html مظلَّلة بآخرها) — وحارسه يفحص desk.scan لا window.desk وحده.
  for (const side of ['android', 'desktop']) {
    const v10 = readFileSync(path.join(ROOT, side, 'src', 'merge', 'aman-v10.js'), 'utf8');
    check(`W4-8.4h-${side}: حارس scanPages الحي يفحص desk.scan (المسح الضوئي)`, v10.includes("if(!(window.desk&&desk.scan)){toast('المسح الضوئي متاح") && !v10.includes("if(!window.desk){toast('المسح الضوئي متاح"), '');
  }
}

if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n');
  console.log(`\n--update: حُدّث ${EXPECTED_PATH} (راجع الفروق قبل تثبيتها)`);
}
console.log(`\n== wave4: نجح ${pass} • فشل ${fail}`);
process.exit(fail > 0 ? 1 : 0);
