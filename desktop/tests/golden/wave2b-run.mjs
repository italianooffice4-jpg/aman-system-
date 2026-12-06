#!/usr/bin/env node
// اختبارات ذهبية للكتابة المزدوجة — الموجة 2ب (DataService + المرآة).
// تُختبر هنا في node فقط، بلا متصفح، على sql.js الحقيقية (اعتماد
// desktop القائم) + الحزمة الملتزمة window.amanCore (تُحمَّل في vm).
// المجموعات الثماني (W-1..W-8) من مسودة التصميم §8:
//   W-1 ترتيب الكتابة + مصفوفة الفشل (§4.2)، W-2 المرآة التدريجية
//   (§4.3)، W-3 الترحيل الأولي على مجهَّلة (§6)، W-4 الانحراف
//   والإصلاح (§4.4)، W-5 التراجع + فخ S (§7/§2.5)، W-6 ترحيل
//   السجل (§6.3)، W-7 الهجرات (§5)، W-8 الديمومة والشفاء الذاتي
//   (§4.5 + الحزمة).
// الاستخدام (من مجلد desktop):  node tests/golden/wave2b-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave2b-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { TextEncoder, TextDecoder } from 'node:util';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const updateMode = args.includes('--update');
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');
const CASES_PATH = path.join(HERE, 'wave2b-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave2b-expected.json');
const BUNDLE_DESKTOP = path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js');
const BUNDLE_ANDROID = path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js');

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
const bundleSourceHash = sha256Hex(JSON.stringify(migrations)).slice(0, 16);

// ساعة حتمية للاختبارات (تتقدّم يدويًا حيث يلزم اختلاف الطوابع).
let clock = 1796000000000;
const now = () => clock;
const advance = (ms) => { clock += ms; };

// ---------- مولّد بيانات مجهَّلة حتمي (555 موظفًا — §8) ----------
// mulberry32 ببذرة ثابتة من wave2b-cases.json. أسماء وأرقام قومية وهمية
// تمامًا؛ ولا يظهر رقم شغل المستخدم (01201087984) أبدًا.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const FIRST = ['أحمد', 'محمد', 'منى', 'خالد', 'سارة', 'عمر', 'فاطمة', 'حسن', 'نور', 'إبراهيم', 'هدى', 'مصطفى', 'رضوى', 'فرج', 'ياسمين', 'طه'];
const SECOND = ['محمد', 'علي', 'حسن', 'إبراهيم', 'أحمد', 'محمود', 'عبد الله', 'سيد', 'حسين', 'طه'];
const THIRD = ['أحمد', 'محمد', 'علي', 'حسن', 'إبراهيم', 'عبد الرحمن', 'مصطفى', 'سليم'];
const JOBS = ['عامل', 'عاملة', 'سائق', 'مشرف', 'محاسب', 'فني', 'أمين مخزن'];
const COMPANY_NAMES = ['ايطاليانو', 'ابو ستة', 'سيليو', 'الهانوفيل', 'العينات', 'التطريز', 'مكتب التالتة'];
function gen555() {
  const g = cases.gen555;
  const rnd = mulberry32(g.seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const companies = COMPANY_NAMES.map((name, i) => ({
    id: `gc${i + 1}`, name, no: String(3000000 + i * 111111), sector: i % 2 ? 'ملابس جاهزة' : 'صناعات غذائية', addr: pick(['برج العرب', 'مرغم', 'العامرية']), _u: 1796000000000 + i,
  }));
  const emps = [];
  for (let i = 0; i < g.employees; i++) {
    const resigned = i >= g.active;
    const cid = companies[Math.floor(rnd() * companies.length)].id;
    const wage = Math.round((2700 + rnd() * 14000) * 100) / 100;
    const e = {
      id: `ge${i + 1}`, code: String(60000 + i), name: `${pick(FIRST)} ${pick(SECOND)} ${pick(THIRD)}`,
      job: pick(JOBS), cid, insno: String(100000 + i),
      nid: `2${String(80 + Math.floor(rnd() * 20))}${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}1234567`,
      start: `20${10 + Math.floor(rnd() * 15)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-01`,
      wage, status: resigned ? 'resigned' : 'active', _u: 1796000000000 + i * 1000,
    };
    if (resigned) { e.end = '2025-12-01'; e.rtype = pick(['استقالة', 'وفاة', 'انقطاع عن العمل', 'بلوغ السن']); }
    if (i % 37 === 0) e.moves = [{ id: `gm${i}`, t: 1796000000000 + i, date: '2023-05-01', from: companies[0].id, to: cid, fromName: companies[0].name, toName: companies.find((c) => c.id === cid).name, note: '', u: 'المدير' }];
    if (i % 32 === 0) e.phone = `010${String(10000000 + Math.floor(rnd() * 89999999))}`;
    emps.push(e);
  }
  const reqs = [];
  for (let i = 0; i < g.reqs; i++) {
    reqs.push({ id: `gq${i + 1}`, name: `${pick(FIRST)} ${pick(SECOND)} ${pick(THIRD)}`, code: String(70000 + i), job: pick(JOBS), hdate: '2026-09-01', cname: pick(COMPANY_NAMES), cid: companies[i % companies.length].id, status: pick(['قيد الانتظار', 'قيد الانتظار', 'معتمد', 'مرفوض']) });
  }
  const pay = [];
  for (let s = 0; s < g.paySheets; s++) {
    const rows = emps.slice(s * 200, s * 200 + 200).map((e) => ({ nid: e.nid, code: e.code, name: e.name, wage: e.wage, ded: Math.round(e.wage * 0.11 * 100) / 100 }));
    pay.push({ id: `gp${s + 1}`, month: g.payMonth, file: `كشف-${g.payMonth}-${s + 1}.xlsx`, lbl: `كشف ${g.payMonth} (${s + 1})`, cid: companies[s].id, rows });
  }
  const tasks = [];
  for (let i = 0; i < g.tasks; i++) {
    tasks.push({ id: `gt${i + 1}`, title: `مهمة ${i + 1}`, notes: '', due: '2026-09-30', time: '', pri: i % 3 ? 'low' : 'high', rem: '', rep: '', done: i % 4 === 0 });
  }
  const cars = [];
  for (let i = 0; i < g.cars; i++) {
    cars.push({ id: `gv${i + 1}`, plate: `س ع ${1000 + i}`, type: 'ملاكي', model: 'تويوتا', color: 'أبيض', owner: 'الشركة', chassis: `CH${i}`, licNo: `L${i}`, licIssue: '2025-01-01', licExp: '2026-01-01', insExp: '2026-02-01', inspExp: '2026-03-01', office: 'برج العرب', notes: '' });
  }
  const log = [];
  for (let i = 0; i < g.logEntries; i++) {
    log.push({ t: 1796000000000 + i * 1000, a: ['إضافة موظف', 'تعديل موظف', 'تصدير Excel', 'طباعة تقرير'][i % 4], d: `مدخل ${i + 1}`, u: 'المدير' });
  }
  return { cfg: { min: 2700, max: 16700, emp: 11, er: 18.75 }, companies, emps, reqs, pay, tasks, cars, log };
}

// ---------- مصنع خدمة اختبارية ----------
// getStore دالة فوق متغير قابل للاستبدال (W-5.1)؛ وhooks.save يسجّل
// ترتيب الكتابة (W-1.1) ويكتب JSON في ذاكرة (لا localStorage).
function makeService(S0, opts = {}) {
  let cur = S0;
  let users = opts.users || [];
  const order = [];
  let jsonWritten = null;
  const events = [];
  const ds = core.createDataService({
    getStore: () => { order.push('store-read'); return cur; },
    getUsers: () => users,
    SQL, migrations, hashFn: sha256Hex, now, device: 'test',
    hooks: {
      save: () => {
        if (opts.failJson) throw new Error('فشل JSON مصطنع');
        order.push('json');
        jsonWritten = JSON.parse(JSON.stringify(cur));
      },
      saveUsers: (list) => { users = list; },
      setDualWrite: (v) => { ds._dualWrite = v; },
      deleteFile: () => {},
    },
    getActor: () => ({ u: 'admin', name: 'المدير', role: 'مدير' }),
    onEvent: (ev) => events.push(ev),
    idFn: (() => { let n = 0; return () => `test-audit-${++n}`; })(),
  });
  return {
    ds,
    order,
    events,
    get jsonWritten() { return jsonWritten; },
    replaceStore: (next) => { cur = next; },
    setUsers: (list) => { users = list; },
    get users() { return users; },
  };
}
function openFresh(svc) {
  const r = svc.ds.open(null);
  if (!r.ok) throw new Error('open failed: ' + JSON.stringify(r));
  return r;
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// ================= W-1: ترتيب الكتابة + مصفوفة الفشل (§4.2) =================
console.log('\n— W-1: ترتيب الكتابة + مصفوفة الفشل —');
{
  // W-1.1: JSON أولاً — الترتيب المسجل [json, store-read].
  const svc = makeService(clone(cases.small));
  openFresh(svc);
  svc.ds.backfill();
  svc.ds.repos.employees.setWage('e2', 7100);
  svc.order.length = 0; // قراءة المستودع لـ S قبل الحفظة ليست جزءًا منها
  svc.ds.save();
  check('W-1.1: JSON تُكتب قبل قراءة المرآة لـ S (الترتيب [json, store-read])', svc.order[0] === 'json' && svc.order[1] === 'store-read', svc.order.join(','));

  // W-1.2: فشل JSON يمنع المرآة تمامًا (تُرمى ولا تُستدعى).
  const svc2 = makeService(clone(cases.small), { failJson: true });
  openFresh(svc2);
  let threw = false;
  try { svc2.ds.save(); } catch { threw = true; }
  check('W-1.2: فشل JSON يرمي ويمنع المرآة (0 شركة في المرآة)', threw && svc2.ds.status().counts.companies === 0, `threw=${threw} companies=${svc2.ds.status().counts.companies}`);

  // W-1.3: فشل المرآة لا يُسقط الحفظة — JSON تُكتب، ويسجل انحراف.
  // (مرآة سليمة أولاً بالترحيل، ثم إفساد S مباشرةً متجاوزًا المستودعات.)
  const bad = clone(cases.small);
  bad.emps.push({ id: 'ebad', code: '9999', name: 'موظف فاسد', job: 'عامل', cid: 'c1', insno: '', nid: '', start: '2026-01-01', wage: 3000, status: 'bogus', _u: 1796000009000 });
  const svc3b = makeService(clone(cases.small));
  openFresh(svc3b);
  svc3b.ds.backfill();
  svc3b.replaceStore(bad);
  const r3b = svc3b.ds.save();
  check('W-1.3: فشل المرآة لا يُسقط الحفظة (json:true + mirror.ok:false + drift)', r3b.json === true && r3b.mirror.ok === false && svc3b.ds.drift.count === 1, JSON.stringify(r3b.mirror).slice(0, 120));
  check('W-1.3b: الانحراف يُسجَّل في S.log («انحراف المرآة») وفي app_meta', svc3b.ds.mirror.getMeta('drift') === '1' && svc3b.ds.mirror.getMeta('drift_count') === '1', `drift=${svc3b.ds.mirror.getMeta('drift')}`);

  // W-1.4: فشل جزئي مستحيل — صف صالح + صف فاسد في حفظة واحدة:
  // المعاملة تتراجع كاملةً فلا يُكتب الصالح أيضًا.
  const svc4 = makeService(clone(cases.small));
  openFresh(svc4);
  svc4.ds.backfill();
  const S4 = clone(cases.small);
  S4.emps.push({ id: 'egood', code: '9998', name: 'موظف صالح', job: 'عامل', cid: 'c1', insno: '', nid: '', start: '2026-01-01', wage: 3000, status: 'active', _u: 1796000009000 });
  S4.emps.push({ id: 'ebad2', code: '9999', name: 'موظف فاسد', job: 'عامل', cid: 'c1', insno: '', nid: '', start: '2026-01-01', wage: 3000, status: 'bogus', _u: 1796000009000 });
  svc4.replaceStore(S4);
  const r4 = svc4.ds.save();
  const rows4 = svc4.ds.mirror.readRows('employees');
  check('W-1.4: لا كتابة جزئية — الصالح لم يُكتب مع الفاسد (معاملة واحدة)', r4.mirror.ok === false && !rows4.some((x) => x.id === 'egood') && !rows4.some((x) => x.id === 'ebad2'), `egood in mirror: ${rows4.some((x) => x.id === 'egood')}`);
}

// ================= W-2: المرآة التدريجية (§4.3) =================
console.log('\n— W-2: المرآة التدريجية —');
{
  const svc = makeService(clone(cases.small));
  openFresh(svc);
  svc.ds.backfill();

  // W-2.1: حفظة بلا تغيير لا تكتب شيئًا.
  const r0 = svc.ds.save();
  check('W-2.1: حفظة بلا تغيير — changed فارغة', r0.mirror.ok === true && r0.mirror.changed.length === 0, JSON.stringify(r0.mirror.changed));

  // W-2.2: تغيير موظف واحد يكتب مجموعة employees فقط.
  svc.ds.repos.employees.setWage('e2', 7200);
  const r1 = svc.ds.save();
  check('W-2.2: تغيير موظف واحد يكتب employees فقط', r1.mirror.ok === true && r1.mirror.changed.length === 1 && r1.mirror.changed[0] === 'employees', JSON.stringify(r1.mirror.changed));

  // W-2.3: حذف موظف → deleted_at في المرآة (لا حذف فعلي) + حركته أيضًا.
  svc.ds.repos.employees.delete('e1');
  const r2 = svc.ds.save();
  const emps2 = svc.ds.mirror.readRows('employees');
  const e1row = emps2.find((x) => x.id === 'e1');
  const mv1 = svc.ds.mirror.readRows('employee_moves').find((x) => x.id === 'm1');
  const v2 = svc.ds.verifyLive();
  check('W-2.3: حذف موظف = deleted_at لا حذف فعلي (وحركته أيضًا) + verifyLive سليم', r2.mirror.ok === true && e1row && e1row.deleted_at !== null && mv1 && mv1.deleted_at !== null && v2.ok === true, `e1.deleted_at=${e1row && e1row.deleted_at} verify=${v2.ok} ${v2.problems.slice(0, 2).join('|')}`);

  // W-2.4: تغيير القواعد → إغلاق الصف المفتوح + فتح جديد (مؤرخ).
  svc.ds.repos.rules.update({ min: 3000 });
  const r3 = svc.ds.save();
  const rules3 = svc.ds.mirror.readRows('insurance_rules');
  const open3 = rules3.filter((x) => x.effective_to === null || x.effective_to === undefined || x.effective_to === '');
  const closed3 = rules3.filter((x) => x.effective_to !== null && x.effective_to !== undefined && x.effective_to !== '');
  check('W-2.4: تغيير القواعد يغلق القديم ويفتح جديدًا (صفان: مغلق + مفتوح بالقيم الجديدة)', r3.mirror.ok === true && rules3.length === 2 && open3.length === 1 && closed3.length === 1 && open3[0].min_piasters === 300000 && closed3[0].min_piasters === 270000, `rows=${rules3.length} open.min=${open3[0] && open3[0].min_piasters}`);

  // W-2.5: إعادة استيراد كشف (Q5) — القديمة تُحذف ناعمًا والجديدة حية.
  const imp = svc.ds.repos.payroll.import({ month: '2026-09', file: 'كشف-09-ألفا.xlsx', lbl: 'كشف سبتمبر ألفا', rows: [{ nid: '29001011234567', code: '1001', name: 'أحمد محمد أحمد', wage: 5100, ded: 561 }] });
  const r4 = svc.ds.save();
  const runs4 = svc.ds.mirror.readRows('payroll_runs');
  const oldRun = runs4.find((x) => x.id === 'p1');
  const newRun = runs4.find((x) => x.id === imp.id);
  const items4 = svc.ds.mirror.readRows('payroll_items');
  const oldItems = items4.filter((x) => x.run_id === 'p1');
  const v4 = svc.ds.verifyLive();
  check('W-2.5: إعادة استيراد كشف — التشغيلة القديمة محذوفة ناعمًا والجديدة حية + verifyLive سليم', r4.mirror.ok === true && oldRun && oldRun.deleted_at !== null && newRun && newRun.deleted_at === null && oldItems.length > 0 && oldItems.every((x) => x.deleted_at !== null) && v4.ok === true, `old.deleted_at=${oldRun && oldRun.deleted_at} new=${!!newRun} verify=${v4.ok}`);
}

// ================= W-3: الترحيل الأولي على مجهَّلة (§6) =================
console.log('\n— W-3: الترحيل الأولي —');
{
  // W-3.1: backfill على 555 مولدة من بذرة ثابتة.
  const S555 = gen555();
  const svc = makeService(S555);
  openFresh(svc);
  const t0 = Date.now();
  const bf = svc.ds.backfill();
  const ms = Date.now() - t0;
  const v = svc.ds.verifyLive();
  const out31 = [];
  diffs(bf.counts, expected.backfillCounts555 || {}, 'counts555', out31);
  check('W-3.1: ترحيل 555 موظفًا — الأعداد مطابقة + verifyLive سليم + أقل من 5 ثوانٍ', bf.ok === true && out31.length === 0 && v.ok === true && ms < 5000, `ok=${bf.ok} ms=${ms} verify=${v.ok} ${out31.slice(0, 3).join('|')} ${v.problems.slice(0, 2).join('|')}`);
  freshExpected.backfillCounts555 = bf.counts;
  freshExpected.backfill555ms = ms;

  // W-3.1b: backfill على الفيكسة الصغيرة.
  const svcS = makeService(clone(cases.small));
  openFresh(svcS);
  const bfS = svcS.ds.backfill();
  const outS = [];
  diffs(bfS.counts, expected.backfillCountsSmall || {}, 'countsSmall', outS);
  check('W-3.1b: ترحيل الفيكسة الصغيرة — الأعداد مطابقة', bfS.ok === true && outS.length === 0, outS.slice(0, 3).join('|'));
  freshExpected.backfillCountsSmall = bfS.counts;

  // W-3.2: الجرد — كل حقل إما له عمود (عبر normalizeS) أو استثناء موثق.
  const checkInventory = (S, label) => {
    const inv = core.inventoryS(S);
    const norm = core.normalizeS(S);
    const problems = [];
    const excluded = core.EXCLUDED_FROM_VERIFY;
    // حقول يقرؤها toRows مباشرةً (عمود updated_at_ms) دون أن تظهر في
    // خريطة normalizeS الصريحة — قرارها: عمود updated_at_ms.
    const READ_BY_TOROWS = { companies: ['_u'] };
    for (const [group, fields] of Object.entries(inv.fields)) {
      if (group === 'log') continue; // السجل له تحويله الخاص convertLog — مغطى في W-6.
      const known = new Set(READ_BY_TOROWS[group] || []);
      const normGroup = norm[group];
      if (Array.isArray(normGroup)) normGroup.forEach((it) => Object.keys(it).forEach((f) => known.add(f)));
      else if (normGroup && typeof normGroup === 'object') Object.keys(normGroup).forEach((f) => known.add(f));
      const exKey = group === 'tasks' ? 'tasks[]' : group === 'emps' ? 'emps[]' : null;
      const ex = new Set(exKey ? (excluded[exKey] || []) : []);
      // حقول المستوى الأعلى app/fm مستثناة كاملةً:
      if (group === 'app' || group === 'fm') continue;
      for (const f of fields) {
        if (f === '<scalar>') continue;
        if (!known.has(f) && !ex.has(f)) problems.push(`${label}.${group}.${f}`);
      }
    }
    // مفاتيح المستوى الأعلى بلا عمود يجب أن تكون في الاستثناءات؛
    // 'log' له تحويله الخاص convertLog (مغطى في W-6) لا normalizeS.
    for (const k of inv.topKeys) {
      if (k === 'log') continue;
      if (!norm[k] && !(excluded.top || []).includes(k)) problems.push(`${label}.top.${k}`);
    }
    return problems;
  };
  const invProblems = [...checkInventory(S555, '555'), ...checkInventory(clone(cases.small), 'small')];
  check('W-3.2: الجرد — كل حقل إما له عمود أو استثناء موثق (بلا حقول بلا قرار)', invProblems.length === 0, invProblems.slice(0, 5).join(' | '));

  // W-3.3: ترحيل S.log → audit_log (ترتيب زمني + سلسلة + genesis + تقنيع).
  const conv = core.convertLog(cases.small.log, { hashFn: sha256Hex, device: 'test', idFn: (() => { let n = 0; return () => `w3-${++n}`; })() });
  const chain = core.verifyAuditChain(conv.rows, sha256Hex);
  const chrono = conv.rows.every((r, i, a) => i === 0 || a[i - 1].ts <= r.ts);
  const masked = conv.rows.find((r) => r.action === 'employee.update');
  const legacy = conv.rows.find((r) => r.meta.d.includes('يجب ألا يسقط'));
  const denied = conv.rows.find((r) => r.action === 'auth.login_failed');
  const out33 = [];
  diffs(conv.genesis, expected.genesisSmall || {}, 'genesis', out33);
  check('W-3.3: ترحيل S.log — سلسلة سليمة + ترتيب زمني + genesis + تقنيع الرقم القومي + legacy + denied', chain.ok === true && chrono === true && out33.length === 0 && masked && !masked.meta.d.includes('29502021234567') && masked.meta.d.includes('295****4567') && legacy && legacy.action.startsWith('legacy.') && denied && denied.result === 'denied', `chain=${chain.ok} chrono=${chrono} genesis=${JSON.stringify(conv.genesis)} masked=${masked && masked.meta.d}`);
  freshExpected.genesisSmall = conv.genesis;

  // W-3.4: حقل بلا قرار = فرق غير مفسَّر يُكتشف بالجرد.
  const tampered = clone(cases.small);
  tampered.emps[0].foo = 'حقل جديد بلا عمود';
  tampered.tasks[0].bar = 1;
  const invT = core.inventoryS(tampered);
  const unknownFields = [...(invT.fields.emps || []).filter((f) => !Object.keys(core.normalizeS(tampered).emps[0]).includes(f)), ...(invT.fields.tasks || []).filter((f) => !Object.keys(core.normalizeS(tampered).tasks[0]).includes(f))];
  check('W-3.4: حقل بلا قرار يُكتشف بالجرد (foo/bar بلا عمود ولا استثناء)', unknownFields.includes('foo') && unknownFields.includes('bar'), unknownFields.join(','));
}

// ================= W-4: الانحراف والإصلاح (§4.4) =================
console.log('\n— W-4: الانحراف والإصلاح —');
{
  const badS = () => {
    const S = clone(cases.small);
    S.emps.push({ id: 'ebad', code: '9999', name: 'موظف فاسد', job: 'عامل', cid: 'c1', insno: '', nid: '', start: '2026-01-01', wage: 3000, status: 'bogus', _u: 1796000009000 });
    return S;
  };
  // W-4.1: 3 انحرافات متتالية في نفس المجموعة توقف الخطاف تلقائيًا.
  const svc = makeService(clone(cases.small));
  openFresh(svc);
  svc.ds.backfill();
  svc.replaceStore(badS());
  svc.ds.save();
  svc.ds.save();
  const r3 = svc.ds.save();
  check('W-4.1: بعد 3 انحرافات متتالية في employees يتوقف الخطاف (enabled=false)', svc.ds.enabled === false && r3.mirror.ok === false, `enabled=${svc.ds.enabled} drift=${svc.ds.drift.count}`);
  const r4 = svc.ds.save();
  check('W-4.1b: بعد الإيقاف التلقائي تُتخطى المرآة (skipped=disabled) وJSON تُكتب', r4.mirror.skipped === 'disabled' && r4.json === true, JSON.stringify(r4.mirror));

  // W-4.2: أول verifyLive ناجح يمسح الانحراف.
  const svc2 = makeService(clone(cases.small));
  openFresh(svc2);
  svc2.ds.backfill();
  svc2.replaceStore(badS());
  svc2.ds.save();
  const driftBefore = svc2.ds.drift.count;
  svc2.replaceStore(clone(cases.small));
  const fixSave = svc2.ds.save();
  const vAfter = svc2.ds.verifyLive();
  check('W-4.2: إصلاح البيانات + حفظة + verifyLive ناجح يمسح الانحراف', driftBefore === 1 && fixSave.mirror.ok === true && vAfter.ok === true && svc2.ds.drift.count === 0, `driftBefore=${driftBefore} driftAfter=${svc2.ds.drift.count} verify=${vAfter.ok}`);

  // W-4.3: الانحراف مسجَّل في app_meta (drift/drift_count/drift_last_reason).
  const svc3 = makeService(clone(cases.small));
  openFresh(svc3);
  svc3.ds.backfill();
  svc3.replaceStore(badS());
  svc3.ds.save();
  check('W-4.3: الانحراف في app_meta (drift=1 + count + reason) وفي S.log', svc3.ds.mirror.getMeta('drift') === '1' && svc3.ds.mirror.getMeta('drift_count') === '1' && String(svc3.ds.mirror.getMeta('drift_last_reason') || '').length > 0, `reason=${svc3.ds.mirror.getMeta('drift_last_reason')}`);
}

// ================= W-5: التراجع + فخ S (§7/§2.5) =================
console.log('\n— W-5: التراجع + فخ S —');
{
  // W-5.1: فخ المرجعية — استبدال S كاملًا (نمط resetAll) ثم كتابة:
  // المرآة تتبع الكائن الجديد لأن getStore دالة.
  const S0 = clone(cases.small);
  const svc = makeService(S0);
  openFresh(svc);
  svc.ds.backfill();
  const S1 = clone(cases.small);
  S1.emps.push({ id: 'enew', code: '1009', name: 'موظف جديد بعد الاستبدال', job: 'عامل', cid: 'c2', insno: '', nid: '', start: '2026-10-01', wage: 4000, status: 'active', _u: 1796000010000 });
  svc.replaceStore(S1);
  const add = svc.ds.repos.employees.setWage('enew', 4100);
  const r1 = svc.ds.save();
  const v1 = svc.ds.verifyLive();
  check('W-5.1: استبدال S كاملًا ثم كتابة — المرآة تتبع الجديد (getStore دالة) والقديم بلا مساس', add.ok === true && r1.mirror.ok === true && v1.ok === true && S0.emps.length === 3 && svc.ds.mirror.readRows('employees').some((x) => x.id === 'enew'), `oldLen=${S0.emps.length} verify=${v1.ok}`);

  // W-5.2: تمرير الكائن نفسه كـ getStore يُرفض بخطأ صريح.
  let threw52 = false;
  try { core.createDataService({ getStore: clone(cases.small), SQL, migrations, hashFn: sha256Hex }); } catch (e) { threw52 = /getStore/.test(e.message); }
  check('W-5.2: getStore كائن (لا دالة) يُرفض بخطأ صريح', threw52 === true, '');

  // W-5.3: L1 — إيقاف ثم إعادة تفعيل + backfill تعيد المطابقة.
  const svc3 = makeService(clone(cases.small));
  openFresh(svc3);
  svc3.ds.backfill();
  const rb = svc3.ds.rollback(1);
  svc3.ds.repos.employees.setWage('e2', 8000);
  const during = svc3.ds.save();
  const stale = svc3.ds.mirror.readRows('employees').find((x) => x.id === 'e2');
  svc3.ds.enable();
  const bf3 = svc3.ds.backfill();
  const v3 = svc3.ds.verifyLive();
  check('W-5.3: L1 يوقف المرآة (JSON فقط أثناء الإيقاف) وإعادة التفعيل + backfill تعيد المطابقة', rb.ok === true && rb.level === 1 && during.mirror.skipped === 'disabled' && stale && stale.wage_piasters === 700050 && bf3.ok === true && v3.ok === true, `staleWage=${stale && stale.wage_piasters} verify=${v3.ok}`);

  // W-5.4: L2 عبر البايتات — export ثم import في مرآة جديدة = مطابقة.
  const svc4 = makeService(clone(cases.small));
  openFresh(svc4);
  svc4.ds.backfill();
  const bytes = svc4.ds.exportBytes();
  const svc4b = makeService(clone(cases.small));
  svc4b.ds.open(bytes);
  const v4 = svc4b.ds.verifyLive();
  check('W-5.4: exportBytes → importBytes في مرآة جديدة = verifyLive سليم', bytes && bytes.length > 1000 && v4.ok === true, `bytes=${bytes && bytes.length} verify=${v4.ok} ${v4.problems.slice(0, 2).join('|')}`);

  // W-5.5: سيناريو §7.3 كامل: 10 حفظات + verify + تعطيل + 5 حفظات + إعادة تفعيل + backfill.
  const svc5 = makeService(clone(cases.small));
  openFresh(svc5);
  svc5.ds.backfill();
  for (let i = 0; i < 10; i++) { svc5.ds.repos.employees.setWage('e2', 7100 + i); svc5.ds.save(); }
  const vMid = svc5.ds.verifyLive();
  svc5.ds.rollback(1);
  for (let i = 0; i < 5; i++) { svc5.ds.repos.employees.setWage('e2', 7200 + i); svc5.ds.save(); }
  const staleCount = svc5.ds.mirror.readRows('employees').find((x) => x.id === 'e2').wage_piasters;
  svc5.ds.enable();
  const bf5 = svc5.ds.backfill();
  const v5 = svc5.ds.verifyLive();
  check('W-5.5: سيناريو §7.3 (10 حفظات + تعطيل + 5 حفظات + إعادة تفعيل + backfill) ينتهي مطابقًا', vMid.ok === true && staleCount === 710900 && bf5.ok === true && v5.ok === true, `stale=${staleCount} verify=${v5.ok}`);
}

// ================= W-6: ترحيل السجل (§6.3) =================
console.log('\n— W-6: ترحيل السجل —');
{
  // W-6.1: mapAction يغطي كل استدعاء lg() في index.html (المنصتان).
  const extractLg = (html) => {
    const lits = [];
    const re = /lg\(\s*'((?:[^'\\]|\\.)*)'/g;
    let m;
    while ((m = re.exec(html))) lits.push(m[1]);
    const calls = (html.match(/lg\(/g) || []).length;
    return { lits, calls };
  };
  const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const d = extractLg(deskHtml);
  const a = extractLg(andHtml);
  const unmapped = [...new Set([...d.lits, ...a.lits])].filter((s) => core.mapAction(s).startsWith('legacy.'));
  const out61 = [];
  diffs({ desktop: d.calls, android: a.calls }, expected.lgCalls || {}, 'lgCalls', out61);
  check('W-6.1: كل إجراء lg() حرفي في index.html له ترجمة (بلا legacy) — المنصتان', unmapped.length === 0 && d.calls >= 40 && a.calls >= 40 && out61.length === 0, `unmapped=${unmapped.join('|')} calls=${d.calls}/${a.calls} ${out61.join('|')}`);
  freshExpected.lgCalls = { desktop: d.calls, android: a.calls };
  check('W-6.1b: البادئات الديناميكية (تجديد/تحديث/تسجيل) تُترجم', core.mapAction('تجديد رخصة سيارة') === 'vehicles.renew' && core.mapAction('تحديث 5 طلب') === 'requests.bulk_update' && core.mapAction('تسجيل استقالة') === 'employees.resign', `${core.mapAction('تجديد رخصة سيارة')}/${core.mapAction('تحديث 5 طلب')}/${core.mapAction('تسجيل استقالة')}`);

  // W-6.2: 400 مدخل (الحد الأقصى) — سلسلة سليمة + ترتيب زمني.
  const big = [];
  // S.log مرتب الأحدث أولًا (unshift) — يُبنى من الأحدث إلى الأقدم.
  for (let i = 399; i >= 0; i--) big.push({ t: 1796000000000 + i * 1000, a: i % 2 ? 'تعديل موظف' : 'تصدير Excel', d: `مدخل ${i + 1}`, u: 'المدير' });
  const conv400 = core.convertLog(big, { hashFn: sha256Hex, device: 'test', idFn: (() => { let n = 0; return () => `w6-${++n}`; })() });
  const chain400 = core.verifyAuditChain(conv400.rows, sha256Hex);
  check('W-6.2: ترحيل 400 مدخل (سقف S.log) — سلسلة سليمة + genesis يسجل 400', chain400.ok === true && conv400.genesis.migrated === 400 && conv400.genesis.truncated_before === 1796000000000, `migrated=${conv400.genesis.migrated} truncated_before=${conv400.genesis.truncated_before}`);

  // W-6.3: sha256Sync مطابق لـ node:crypto على 7 متجهات (عربي/طويل/فارغ).
  const vectors = ['', 'abc', 'hello world', 'حذف موظف', 'تصدير Excel — تقرير 2026-09', 'x'.repeat(200), '29101011234567'];
  const bad63 = vectors.filter((s) => core.sha256Sync(s) !== sha256Hex(s));
  check('W-6.3: sha256Sync المتزامن مطابق لـ node:crypto (7 متجهات)', bad63.length === 0, bad63.join('|'));

  // W-6.4: إجراء بلا ترجمة لا يُسقط الترحيل أبدًا (legacy. + سلسلة سليمة).
  const convX = core.convertLog([{ t: 1796000000000, a: 'إجراء من المستقبل', d: 'x', u: 'المدير' }], { hashFn: sha256Hex, device: 'test', idFn: () => 'w6-x' });
  check('W-6.4: إجراء مجهول يُرحَّل ببادئة legacy. ولا يكسر السلسلة', convX.rows.length === 1 && convX.rows[0].action === 'legacy.إجراء من المستقبل' && core.verifyAuditChain(convX.rows, sha256Hex).ok === true, convX.rows[0] && convX.rows[0].action);
}

// ================= W-7: الهجرات (§5) =================
console.log('\n— W-7: الهجرات —');
{
  // W-7.1: 0000+0001+0002+0003+0004+0006+0007 في معاملة واحدة → schema_version=0007
  //؛ و0005 (FTS5، علامة aman:requires-fts5) تُتخطَّى على المحرك الرسمي
  // بلا FTS5 (الموجة 2ج) — وmeta `fts5` = 'unavailable'.
  // (الموجة 4: أُضيفت 0006 يدوياً بعد 0005، و0007 في الخطوة 4-1؛ والهجرات السبع تُطبَّق.)
  const svc = makeService(clone(cases.small));
  const o = svc.ds.open(null);
  check('W-7.1: الهجرات السبع تُطبَّق (schema_version=0007 + 0005 متخطاة بلا FTS5)', o.ok === true && o.schemaVersion === '0007' && svc.ds.status().counts.companies === 0 && svc.ds.mirror.getMeta('fts5') === 'unavailable', `schema=${o.schemaVersion} fts5=${svc.ds.mirror.getMeta('fts5')}`);

  // W-7.2: هجرة فاسدة في المنتصف → ROLLBACK كامل (بلا مخطط نصف مطبَّق).
  const badMigrations = [migrations[0], { tag: '000X', sql: 'CREATE TABLE broken (x INVALIDTYPE' }, migrations[2]];
  const svc2 = makeService(clone(cases.small));
  const ds2 = core.createDataService({ getStore: () => clone(cases.small), getUsers: () => [], SQL, migrations: badMigrations, hashFn: sha256Hex, now });
  let threw72 = false;
  try { ds2.open(null); } catch { threw72 = true; }
  let noPartial = false;
  try { ds2.mirror.readRows('companies'); } catch { noPartial = true; }
  check('W-7.2: هجرة فاسدة في المنتصف → ROLLBACK كامل (open يرمي + بلا جداول)', threw72 === true && noPartial === true && ds2.mirror.getMeta('schema_version') === null, `threw=${threw72} noPartial=${noPartial}`);

  // W-7.3: مخطط أحدث من المعروف → المرآة تتوقف (schema_newer).
  // تُبنى القاعدة الخام من الهجرات المولَّدة فقط (تُستثنى 0005
  // بعلامة aman:requires-fts5 — فالمحرك الرسمي هنا بلا FTS5،
  // والغرض من التجهيزة هو schema_version=9999 فقط).
  const rawDb = new SQL.Database();
  for (const m of migrations.filter((m) => !m.sql.includes('aman:requires-fts5'))) for (const st of m.sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) rawDb.run(st);
  rawDb.run("INSERT INTO app_meta (key, value) VALUES ('schema_version', '9999')");
  const bytes73 = rawDb.export();
  rawDb.close();
  const events73 = [];
  const ds3 = core.createDataService({ getStore: () => clone(cases.small), getUsers: () => [], SQL, migrations, hashFn: sha256Hex, now, onEvent: (ev) => events73.push(ev) });
  const o3 = ds3.open(bytes73);
  check('W-7.3: مخطط أحدث (9999) → المرآة تتوقف ولا تنزّل الإصدار', o3.enabled === false && ds3.enabled === false && events73.some((e) => e.type === 'schema_newer'), `enabled=${o3.enabled} events=${events73.map((e) => e.type).join(',')}`);

  // W-7.4: ملف RLS موجود وسليم نصيًا (بلا خادم Postgres).
  const rls = readFileSync(path.join(ROOT, 'supabase', 'migrations', '0004_rls.sql'), 'utf8');
  const tables11 = ['companies', 'employees', 'employee_moves', 'entry_requests', 'payroll_runs', 'payroll_items', 'insurance_rules', 'tasks', 'vehicles', 'users', 'audit_log'];
  const missingTables = tables11.filter((t) => !rls.includes(`public.${t}`));
  // أسطر DROP POLICY تنظيفٌ يضمن غياب السياستين؛ الممنوع هو CREATE فقط.
  const auditNoDelete = !/CREATE POLICY owner_delete ON public\.audit_log/.test(rls) && !/CREATE POLICY owner_update ON public\.audit_log/.test(rls);
  check('W-7.4: ملف 0004_rls.sql يغطي الجداول الـ 11 + audit_log بلا حذف/تعديل', missingTables.length === 0 && rls.includes('ENABLE ROW LEVEL SECURITY') && rls.includes('owner_id') && auditNoDelete === true, `missing=${missingTables.join(',')} auditNoDelete=${auditNoDelete}`);
}

// ================= W-8: الديمومة والشفاء الذاتي (§4.5 + الحزمة) =================
console.log('\n— W-8: الديمومة والشفاء الذاتي —');
{
  // W-8.1: الديمومة — export/import يحفظ المطابقة.
  const svc = makeService(clone(cases.small));
  openFresh(svc);
  svc.ds.backfill();
  const bytes = svc.ds.exportBytes();
  const svcB = makeService(clone(cases.small));
  svcB.ds.open(bytes);
  const vB = svcB.ds.verifyLive();
  check('W-8.1: الديمومة — exportBytes ثم open في مرآة جديدة = verifyLive سليم', bytes && bytes.length > 1000 && vB.ok === true, `bytes=${bytes && bytes.length}`);

  // W-8.2: الشفاء الذاتي — ملف أقدم من S يُكتشف ويُعاد.
  const svc2 = makeService(clone(cases.small));
  openFresh(svc2);
  svc2.ds.backfill();
  advance(60000);
  const S2 = clone(cases.small);
  S2.emps[0]._u = now();
  svc2.replaceStore(S2);
  const need = svc2.ds.needsRemirror();
  const m2 = svc2.ds.mirrorSaveOnly();
  const v2 = svc2.ds.verifyLive();
  check('W-8.2: الشفاء الذاتي — needsRemirror يكتشف الملف الأقدم ويعيد المطابقة', need === true && m2.ok === true && v2.ok === true && svc2.ds.needsRemirror() === false, `need=${need} verify=${v2.ok}`);

  // W-8.3: الحزمة الملتزمة حديثة (بصمة المصدر + متطابقة بين المنصتين).
  const bundleD = readFileSync(BUNDLE_DESKTOP, 'utf8');
  const bundleA = readFileSync(BUNDLE_ANDROID, 'utf8');
  const sandbox = { window: {}, console, TextEncoder, TextDecoder };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bundleD, sandbox);
  const embeddedHash = sandbox.window.amanCore.MIGRATIONS_SOURCE_HASH;
  const out83 = [];
  diffs(embeddedHash, expected.bundleSourceHash || '', 'bundleSourceHash', out83);
  check('W-8.3: بصمة مصدر الحزمة = بصمة الهجرات الحالية + متطابقة بين المنصتين', embeddedHash === bundleSourceHash && bundleD === bundleA && out83.length === 0, `embedded=${embeddedHash} computed=${bundleSourceHash} identical=${bundleD === bundleA}`);
  freshExpected.bundleSourceHash = bundleSourceHash;

  // W-8.3b: تغطية صادرات الحزمة — كل تصدير في packages/aman-core/src/index.js
  // موجود في الحزمة الملتزمة (درس 15.11.10: الحزمة كانت قديمة بلا دوال NOSI
  // وبصمة الهجرات لم تلتقط ذلك لأن nosi.js إضافة JS خالصة بلا migration).
  const coreNames = Object.keys(core);
  const bundleCore = sandbox.window.amanCore;
  const missingInBundle = coreNames.filter((n) => typeof bundleCore[n] === 'undefined');
  check('W-8.3b: صادرات الحزمة تغطي كل صادرات index.js (بلا دالة ناقصة)', missingInBundle.length === 0, `names=${coreNames.length} missing=${missingInBundle.join(',') || '—'}`);

  // W-8.3c: تسجيل plugin رسايل الهيئة (NOSI) واكتشافه (درس 15.11.11:
  // الشاشة اترسمت بس زرار الفحص كان مخفي لأن الـ plugin متسجلش أصلاً
  // في خريطة الـ Bridge — Capacitor 8 مفيهوش اكتشاف تلقائي، وcap sync
  // بيملا capacitor.plugins.json من حزم npm بس، وNosiSms مش حزمة npm).
  const initMjs = readFileSync(path.join(ROOT, 'android', 'scripts', 'android-init.mjs'), 'utf8');
  const initReg = initMjs.includes('MainActivity.java') && initMjs.includes('import com.aman.system.NosiSmsPlugin') && initMjs.includes('registerPlugin(NosiSmsPlugin.class)') && initMjs.includes('super.onCreate');
  const nosiGlueD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
  const nosiGlueA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
  const availIdxD = nosiGlueD.indexOf("isPluginAvailable('NosiSms')");
  const regIdxD = nosiGlueD.indexOf("registerPlugin('NosiSms')");
  const glueOk = nosiGlueD === nosiGlueA && availIdxD >= 0 && regIdxD > availIdxD;
  const nosiPageD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'NosiPage.vue'), 'utf8');
  const nosiPageA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'NosiPage.vue'), 'utf8');
  const pageOk = nosiPageD === nosiPageA && nosiPageD.includes('refreshPerm()') && nosiPageD.includes('setTimeout');
  check('W-8.3c: plugin رسايل الهيئة مسجّل في MainActivity والاكتشاف بـ isPluginAvailable قبل registerPlugin + إعادة فحص Capacitor', initReg && glueOk && pageOk, `init=${initReg} glue=${glueOk} page=${pageOk}`);

  // W-8.3d: receiver رسايل الهيئة في الـ manifest + تفريغ المخزّن
  // (درس 15.11.12: الاستقبال التلقائي كان يشتغل بس والتطبيق مفتوح
  // على شاشة رسايل الهيئة — مفيش receiver في الـ manifest أصلاً،
  // ومستمع الـ JS مربوط بالشاشة بس).
  const initMjsD = readFileSync(path.join(ROOT, 'android', 'scripts', 'android-init.mjs'), 'utf8');
  const recvD = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsReceiver.java'), 'utf8');
  const plugD = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsPlugin.java'), 'utf8');
  const recvOk = initMjsD.includes('NosiSmsReceiver') && initMjsD.includes('android.provider.Telephony.SMS_RECEIVED') && initMjsD.includes('android:permission="android.permission.BROADCAST_SMS"') && initMjsD.includes('</application>') && recvD.includes('extends BroadcastReceiver') && recvD.includes('getMessagesFromIntent') && recvD.includes('SharedPreferences');
  const drainOk = plugD.includes('drainStoredMessages') && plugD.includes('STORED_PREFS') && plugD.includes('"nosi_sms"');
  check('W-8.3d: receiver رسايل الهيئة في الـ manifest (android-init) + تفريغ المخزّن في الـ plugin', recvOk && drainOk, `recv=${recvOk} drain=${drainOk}`);

  // W-8.4: الحزمة تعمل حرفيًا عبر window.amanCore (backfill + verifyLive).
  const svc4 = sandbox.window.amanCore.createDataService({
    getStore: () => clone(cases.small), getUsers: () => [], SQL,
    migrations: sandbox.window.amanCore.MIGRATIONS, hashFn: sandbox.window.amanCore.sha256Sync, hooks: { save: () => {} },
  });
  svc4.open(null);
  const bf4 = svc4.backfill();
  const v4 = svc4.verifyLive();
  check('W-8.4: الحزمة الملتزمة تعمل حرفيًا (backfill + verifyLive عبر window.amanCore)', bf4.ok === true && v4.ok === true, `bf=${bf4.ok} verify=${v4.ok} ${v4.problems.slice(0, 2).join('|')}`);

  // W-8.5: سلامة القاعدة بعد كل العمليات أعلاه.
  const integ = svc.ds.verifyLive();
  check('W-8.5: سلامة القاعدة (integrity_check = ok) بعد العمليات', integ.ok === true && integ.integrity === 'ok', `integrity=${integ.integrity} problems=${integ.problems.slice(0, 2).join('|')}`);
}

// ================= --update =================
freshExpected.migrations = migrationFiles;
if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  console.log('\n--update: كتبت ' + EXPECTED_PATH);
}

console.log(`\nالمجموع: ${pass} ناجح • ${fail} فاشل`);
process.exit(fail ? 1 : 0);
