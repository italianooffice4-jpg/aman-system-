#!/usr/bin/env node
// اختبارات ذهبية للقراءة من الجديد بوضع ظل — الموجة 2ج.
// تُختبر هنا في node فقط، بلا متصفح، على sql.js الحقيقية (الرسمية +
// البناء المخصص بفتس5) + الحزمة الملتزمة window.amanCore (تُحمَّل في vm).
// المجموعات التسع (C-1..C-9) من مسودة التصميم §8:
//   C-1 تكافؤ القراءة (قارئ SQL مقابل سطح JSON — EL/byRecent/tsort/qc/
//       cworst + المطابقة + السجل + القواعد)، C-2 المُطبِّع + search_text،
//   C-3 لوحة التحكم (dx حرفياً + G1)، C-4 فتس5 ⊇ hay() + مسار LIKE،
//   C-5 وضع الظل (compareOutputs + مفاتيح القلب + التقارير)،
//   C-6 الحزمة والهجرات (بوابة فتس5)، C-7 العقد (لقطة التوافق +
//       التراجع)، C-8 الأداء والترحيل الكسول (بيانات اصطناعية فقط)،
//   C-9 حراس إصلاح انحراف الظل (بيانات drift المسبّبة — dep كائن،
//       notes مصفوفة، comReg/taxReg، photo/hist، nf/doneAt، pay.at،
//       و_u مخلوطة الترتيب).
// الاستخدام (من مجلد desktop):  node tests/golden/wave2c-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave2c-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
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
const CASES_PATH = path.join(HERE, 'wave2c-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave2c-expected.json');
const BUNDLE_DESKTOP = path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js');
const BUNDLE_ANDROID = path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js');
const DX_SRC = path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v9.js');
const INDEX_HTML = path.join(ROOT, 'desktop', 'index.html');
const VENDOR_DIR = path.join(ROOT, 'desktop', 'src', 'vendor', 'sqljs-fts5');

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
const TODAY = cases.today || '2026-11-30';

// ---------- المحركان: الرسمي (بلا فتس5) والمخصص (بفتس5) ----------
const sqlJsPath = path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', 'sql-wasm.js');
const initSqlJsOfficial = (await import(pathToFileURL(sqlJsPath).href)).default;
const SQLOfficial = await initSqlJsOfficial({ locateFile: (f) => path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', f) });
const vendorJsPath = path.join(VENDOR_DIR, 'sql-wasm.js');
const initSqlJsFts5 = (await import(pathToFileURL(vendorJsPath).href)).default;
const SQLFts5 = await initSqlJsFts5({ locateFile: () => path.join(VENDOR_DIR, 'sql-wasm.wasm') });

const sqlDir = path.join(ROOT, 'packages', 'aman-core', 'drizzle', 'sqlite');
const migrationFiles = readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
const migrations = migrationFiles.map((f) => ({ tag: f.slice(0, 4), sql: readFileSync(path.join(sqlDir, f), 'utf8') }));
const bundleSourceHash = sha256Hex(JSON.stringify(migrations)).slice(0, 16);

// ساعة حتمية للاختبارات (تتقدّم يدويًا حيث يلزم اختلاف الطوابع).
let clock = 1796000000000;
const now = () => clock;
const advance = (ms) => { clock += ms; };
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- مولّد بيانات مجهَّلة حتمي (555 / 5000 — §8) ----------
// mulberry32 ببذرة ثابتة من wave2c-cases.json. أسماء وأرقام قومية وهمية.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const COMPANY_NAMES = ['ايطاليانو اتش تى', 'ابو ستة', 'سيليو', 'الهانوفيل', 'العينات', 'التطريز', 'مكتب التالتة'];
const FIRST = ['أحمد', 'محمد', 'علي', 'حسن', 'خالد', 'إبراهيم', 'سارة', 'منى', 'فاطمة', 'يوسف'];
const SECOND = ['محمد', 'أحمد', 'السيد', 'عبد الله', 'حسن', 'علي', 'مصطفى', 'إبراهيم', 'خالد', 'عمر'];
const THIRD = ['السيد', 'حسن', 'علي', 'إبراهيم', 'محمود', 'عبد الله', 'كامل', 'سعيد', 'فؤاد', 'نصر'];
const JOBS = ['عامل', 'عاملة', 'سائق', 'فني', 'محاسب', 'مشرف'];
function genN(n, active) {
  const g = cases.gen555;
  const rnd = mulberry32(g.seed + n);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const companies = COMPANY_NAMES.map((name, i) => ({
    id: `gc${i + 1}`, name, no: String(3000000 + i * 111111), sector: i % 2 ? 'ملابس جاهزة' : 'صناعات غذائية', addr: pick(['برج العرب', 'مرغم', 'العامرية']), _u: 1796000000000 + i,
  }));
  const emps = [];
  for (let i = 0; i < n; i++) {
    const resigned = i >= active;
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

// ---------- الطرف القديم (نسخ حرفية من index.html) ----------
// أي اختلاف هنا عن الكود الحقيقي يجعل الاختبار يقيس نفسه لا الكود —
// فراجع أرقام الأسطر في التعليقات عند كل تغيير في index.html.
const nz = core.normalizeSearchText;
const dmy = core.dmy;
const HSK = ['id', 'docs', '_u', 'photo', 'hist', 'nf', 'rows', 'sn'];
function hayOld(o, cn) {
  const p = [];
  for (const k in o) {
    const v = o[k];
    if (HSK.includes(k) || v === '' || v == null || typeof v === 'object') continue;
    p.push(/^\d{4}-\d\d-\d\d$/.test(v) ? v + ' ' + dmy(v) : v);
  }
  if (o.cid) p.push(cn(o.cid));
  if (o.status == 'active') p.push('مؤمن عليه');
  else if (o.status == 'resigned') p.push('مستقيل');
  return nz(p.join(' '));
}
const byRecent = (a) => a.map((x, i) => [x, i]).sort((p, q) => ((q[0]._u || 0) - (p[0]._u || 0)) || (q[1] - p[1])).map((x) => x[0]);
const XF2 = {
  noins: (e) => e.status == 'active' && !e.insno,
  low: (e, S) => e.status == 'active' && e.wage < S.cfg.min,
  noout: (e) => e.status == 'resigned' && !e.reqOut,
};
// EL() حرفياً من index.html:281 — بمعاملات بدل المتغيرات العامة.
function ELOld(S, flt, es, cn) {
  const FNM = core.fileNumberMap;
  const FQ = () => core.parseFileQuery(flt.q || '');
  const q = nz(flt.q || '');
  const pn = !FQ() && /^\d+$/.test(q) ? +q : 0;
  const fnm = FNM(S);
  const l = S.emps.filter((e) =>
    (!flt.c || e.cid == flt.c) && (!flt.s || e.status == flt.s) && (!flt.x || XF2[flt.x](e, S)) &&
    (!flt.k || core.cfOf(e).st == flt.k) && (!flt.fn || fnm.get(e.id) == +flt.fn) &&
    (!FQ() || fnm.get(e.id) == FQ()) && (!flt.q || FQ() || hayOld(e, cn).includes(q) || (pn && fnm.get(e.id) == pn)));
  const k = es.k;
  let r;
  if (k == '_u') { const b = byRecent(l); r = es.d < 0 ? b : b.reverse(); }
  else if (k == 'fno') {
    l.sort((a, b) => cn(a.cid).localeCompare(cn(b.cid), 'ar') || fnm.get(a.id) - fnm.get(b.id));
    r = es.d < 0 ? l.reverse() : l;
  }
  else if (k == 'cf') { l.sort((a, b) => core.cfRank(a) - core.cfRank(b)); r = es.d < 0 ? l.reverse() : l; }
  else { l.sort((a, b) => String(a[k] ?? '').localeCompare(String(b[k] ?? ''), 'ar', { numeric: true }) * es.d); r = l; }
  if (pn) r = [...r.filter((e) => fnm.get(e.id) == pn), ...r.filter((e) => fnm.get(e.id) != pn)];
  return r;
}
const tsort = (a, b) => ((a.due || '9') + (a.time || '')).localeCompare((b.due || '9') + (b.time || ''));
function QOld(S, qf, cn) {
  return byRecent((S.reqs || []).filter((q) => (!qf.c || (q.cname || cn(q.cid)) == qf.c) && (!qf.q || hayOld(q, cn).includes(nz(qf.q)))));
}
function dstOld(d, todayStr) {
  if (!d) return ['—', ''];
  const n = Math.ceil((new Date(d + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 864e5);
  return n < 0 ? ['منتهية منذ ' + fm(-n) + ' يوم', 'r'] : n <= 30 ? ['متبقي ' + fm(n) + ' يوم', 'w'] : ['سارية (' + fm(n) + ' يوم)', 'a'];
}
const cworstOld = (c, todayStr) => {
  const a = [c.licExp, c.insExp, c.inspExp].map((d) => dstOld(d, todayStr)[1]);
  return a.includes('r') ? 'r' : a.includes('w') ? 'w' : 'a';
};
function CSOld(S, cf) {
  return byRecent((S.cars || []).filter((c) => !cf || cworstOld(c, TODAY) == cf));
}
function TSOld(S) { return (S.tasks || []).slice().sort(tsort); }
function gsOld(S, q, cn) {
  if (!nz(q)) return { employees: [], companies: [], requests: [], vehicles: [], tasks: [] };
  const fq = core.parseFileQuery(q);
  const FNM = core.fileNumberMap(S);
  let emps;
  if (fq) emps = byRecent(S.emps.filter((e) => FNM.get(e.id) == fq)).slice(0, 8);
  else emps = byRecent(S.emps.filter((e) => hayOld(e, cn).includes(nz(q)))).slice(0, 8);
  return {
    employees: emps,
    companies: (S.companies || []).filter((c) => hayOld(c, cn).includes(nz(q))),
    requests: byRecent((S.reqs || []).filter((r) => hayOld(r, cn).includes(nz(q)))).slice(0, 5),
    vehicles: (S.cars || []).filter((c) => hayOld(c, cn).includes(nz(q))).slice(0, 5),
    tasks: (S.tasks || []).filter((x) => hayOld(x, cn).includes(nz(q))).slice(0, 5),
  };
}
function logOld(S) {
  return (S.log || []).map((l) => ({ t: l.t, a: core.mapAction(l.a), d: core.maskNidInText(l.d || ''), eid: l.eid ?? null, u: l.u || '' }));
}
const fm = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
const mny = (n) => fm(n) + ' ج.م';

// ---------- dx القديم: استخراج مستقل من aman-v9.js في vm ----------
// الاستخراج هنا مستقل عن مولّد packages/aman-core/scripts/extract-dx.mjs:
// يبحث عن كل دالة بالاسم ويمسح جملتها بمتتبع أقواس — فأي اختلاف في
// الاستخراجين يظهر فوراً في C-3.2.
const DX_NAMES = ['N', 'pad', 'isoD', 'mon6', 'mlab', 'series', 'monN', 'mlabY', 'mlabL', 'monthKey', 'payMo', 'compact', 'niceStep', 'CHM', 'activeIn', 'moData', 'delta', 'mlabC', 'dFmt', 'dtxt', 'greet'];
function extractStatement(src, name) {
  const re = new RegExp(`(?:^|\\n)const ${name}=`);
  const m = re.exec(src);
  if (!m) throw new Error('لم أجد ' + name + ' في aman-v9.js');
  let i = src.indexOf('=', m.index) + 1;
  let depth = 0, inStr = null, esc = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === inStr) inStr = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i++; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (ch === ';' && depth === 0) return src.slice(m.index, i + 1);
  }
  throw new Error('لم تنته جملة ' + name);
}
function loadOldDx(S) {
  const src = readFileSync(DX_SRC, 'utf8');
  const code = DX_NAMES.map((n) => extractStatement(src, n)).join('\n');
  const rulesCfg = { emp: S.cfg.emp, er: S.cfg.er, min: S.cfg.min, max: S.cfg.max };
  const ctx = {
    S,
    calc: (e) => core.calc(e, rulesCfg),
    insIn: core.insIn,
    PY: () => S.pay || [],
    fm, mny,
    A: { pass() {}, chState: {}, dx: null },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return vm.runInContext('({monN, moData, CHM, compact, niceStep, delta, mlabC, mlabL, series, dtxt, greet})', ctx);
}

// ---------- بناء الخدمة (مرآة + DataService + قارئ) ----------
function makeService(S0, SQL, opts = {}) {
  let cur = S0;
  let users = opts.users || [];
  const order = [];
  let jsonWritten = null;
  const events = [];
  const mem = new Map();
  const ds = core.createDataService({
    getStore: () => { order.push('store-read'); return cur; },
    getUsers: () => users,
    SQL, migrations, hashFn: sha256Hex, now: opts.now || now, device: 'test',
    storage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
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
    today: () => TODAY,
  });
  return {
    ds,
    order,
    events,
    get jsonWritten() { return jsonWritten; },
    replaceStore: (next) => { cur = next; },
    setUsers: (list) => { users = list; },
    get users() { return users; },
    get store() { return cur; },
  };
}
function openFresh(svc) {
  const r = svc.ds.open(null);
  if (!r.ok) throw new Error('open failed: ' + JSON.stringify(r));
  const b = svc.ds.backfill();
  if (!b.ok) throw new Error('backfill failed: ' + JSON.stringify(b));
  return r;
}
// مقارنة قديم/جديد عبر compareOutputs — تُعيد {ok, diffs} (لا تملأ مصفوفة).
function eqCheck(name, oldOut, newOut, n = 3) {
  const r = core.compareOutputs(oldOut, newOut, '');
  return check(name, r.ok, r.diffs.slice(0, n).map((d) => `${d.path}: ${JSON.stringify(d.old)} ≠ ${JSON.stringify(d.new)} (${d.kind})`).join(' | '));
}
const cnOf = (S) => {
  const m = new Map((S.companies || []).map((c) => [c.id, c.name]));
  return (id) => m.get(id) || '—';
};
// تطبيع مخرجات moData للمقارنة: قوائم hires/leaves تُستبدل بمعرفاتها.
const moDataNorm = (D) => D.map((x) => ({ ...x, hires: (x.hires || []).map((e) => e.id), leaves: (x.leaves || []).map((e) => e.id) }));
// تطبيع مخرجات المطابقة: كائن الموظف المحمول يُستبدل بمعرفه.
const matchNorm = (r) => ({
  s: r.s,
  bs: (r.bs || []).map((b) => b.id),
  it: (r.it || []).map((x) => ({ t: x.t, eid: x.e ? x.e.id : null, exp: x.exp, ded: x.ded, m: x.m, pcs: x.pcs, pw: x.pw })),
});

// ---------- المجموعات ----------
const S = clone(cases.small);
const cn = cnOf(S);
const S555 = genN(555, 445);
const cn555 = cnOf(S555);
const computed = {};
const upd = (key, value) => { computed[key] = value; };

// ===== C-1: تكافؤ القراءة =====
{
  const svc = makeService(clone(S), SQLFts5);
  openFresh(svc);
  const sql = svc.ds.sql;
  const oldLog = logOld(S);
  // toJSON يعيد log: [] عمداً — السجل يعيش في audit_log ويُقارن في C-1.8.
  const normS = clone(S);
  normS.log = [];
  const rt = core.toJSON(core.toRows(S));
  eqCheck('C-1.1 تحويل JSON↔صفوف ذهاباً وإياباً مطابق', normS, rt);
  const el0 = ELOld(S, { c: '', s: '', q: '', x: '', k: '', fn: '' }, { k: '_u', d: -1 }, cn);
  eqCheck('C-1.2 قائمة الموظفين الافتراضية = EL()', el0, sql.employees.list({}));
  for (const sort of ['name', 'code', 'wage', 'start', 'fno', 'cf', '_u']) {
    for (const dir of [-1, 1]) {
      const o = ELOld(S, { c: '', s: '', q: '', x: '', k: '', fn: '' }, { k: sort, d: dir }, cn);
      const n = sql.employees.list({ sort, dir });
      eqCheck(`C-1.3 فرز الموظفين ${sort} ${dir > 0 ? '↑' : '↓'} = EL()`, o, n, 2);
    }
  }
  const filterCases = [
    ['شركة c1', { companyId: 'c1' }, { c: 'c1', s: '', q: '', x: '', k: '', fn: '' }],
    ['مستقيلون', { status: 'resigned' }, { c: '', s: 'resigned', q: '', x: '', k: '', fn: '' }],
    ['بلا رقم تأميني', { xf: 'noins' }, { c: '', s: '', q: '', x: 'noins', k: '', fn: '' }],
    ['أجر أقل من الحد', { xf: 'low' }, { c: '', s: '', q: '', x: 'low', k: '', fn: '' }],
    ['مستقيل بلا طلب', { xf: 'noout' }, { c: '', s: '', q: '', x: 'noout', k: '', fn: '' }],
    ['بانتظار التأكيد', { cfs: 'بانتظار التأكيد' }, { c: '', s: '', q: '', x: '', k: 'بانتظار التأكيد', fn: '' }],
    ['بها مشكلة', { cfs: 'بها مشكلة' }, { c: '', s: '', q: '', x: '', k: 'بها مشكلة', fn: '' }],
    ['رقم ملف 2', { fileNo: 2 }, { c: '', s: '', q: '', x: '', k: '', fn: 2 }],
    ['بحث نصي «أحمد»', { q: 'أحمد' }, { c: '', s: '', q: 'أحمد', x: '', k: '', fn: '' }],
    ['استعلام «ملف 2»', { q: 'ملف 2' }, { c: '', s: '', q: 'ملف 2', x: '', k: '', fn: '' }],
    ['استعلام «#2»', { q: '#2' }, { c: '', s: '', q: '#2', x: '', k: '', fn: '' }],
    ['بحث برقم مجرد «2» = رقم ملف أولاً', { q: '2' }, { c: '', s: '', q: '2', x: '', k: '', fn: '' }],
    ['مجمّع شركة+بحث', { companyId: 'c1', q: 'أحمد' }, { c: 'c1', s: '', q: 'أحمد', x: '', k: '', fn: '' }],
  ];
  for (const [name, nopts, fopts] of filterCases) {
    const o = ELOld(S, fopts, { k: '_u', d: -1 }, cn);
    const n = sql.employees.list(nopts);
    eqCheck(`C-1.4 فلتر الموظفين ${name}`, o, n, 2);
  }
  eqCheck('C-1.5a قائمة الشركات = byRecent', byRecent(S.companies.slice()), sql.companies.list(), 2);
  eqCheck('C-1.5b قائمة الطلبات = byRecent + qc', QOld(S, { c: '', q: '' }, cn), sql.requests.list({}), 2);
  eqCheck('C-1.5c فلتر الطلبات بالشركة (بالاسم)', QOld(S, { c: 'ابو ستة', q: '' }, cn), sql.requests.list({ company: 'ابو ستة' }), 2);
  eqCheck('C-1.5d قائمة السيارات = byRecent', CSOld(S, ''), sql.vehicles.list({}), 2);
  eqCheck('C-1.5e فلتر السيارات منتهية (cworst=r)', CSOld(S, 'r'), sql.vehicles.list({ worst: 'r', today: TODAY }), 2);
  eqCheck('C-1.5f قائمة المهام = tsort', TSOld(S), sql.tasks.list(), 2);
  eqCheck('C-1.5g مهام اليوم', TSOld(S).filter((x) => x.due === TODAY && !x.done), sql.tasks.today(TODAY), 2);
  const ruleCfg = { emp: S.cfg.emp, er: S.cfg.er, min: S.cfg.min, max: S.cfg.max };
  for (const mo of ['2026-09', '2026-10']) {
    const o = core.reconAll({ emps: S.emps.slice(), pay: S.pay, companies: S.companies }, mo, ruleCfg);
    const n = sql.payroll.match(mo);
    eqCheck(`C-1.6a مطابقة ${mo} = reconAll`, matchNorm(o), matchNorm(n));
    const scopedEmps = S.emps.filter((e) => e.cid === 'c1');
    const nids = new Set(scopedEmps.map((e) => String(e.nid || '')).filter(Boolean));
    const codes = new Set(scopedEmps.map((e) => String(e.code || '')).filter(Boolean));
    const scopedPay = S.pay.map((b) => ({ ...b, rows: (b.rows || []).filter((r) => (r.nid && nids.has(String(r.nid))) || (r.code && codes.has(String(r.code)))) }));
    const o2 = core.reconAll({ emps: scopedEmps, pay: scopedPay, companies: S.companies }, mo, ruleCfg);
    const n2 = sql.payroll.match(mo, 'c1');
    eqCheck(`C-1.6b مطابقة ${mo} لنطاق شركة c1 = scoped()`, matchNorm(o2), matchNorm(n2));
  }
  { const a = { ...S.emps.find((e) => e.id === 'e9') }; delete a.wageHist; eqCheck('C-1.7 موظف واحد مع moves = JSON (سجل الأجر خارج الظل)', a, sql.employees.get('e9'), 2); }
  eqCheck('C-1.8 سجل العمليات = S.log (بأسماء جديدة + إخفاء قومي)', oldLog, sql.audit.list({}));
  const rCalc = sql.rules.calc(TODAY);
  check('C-1.9 القاعدة السارية = cfg', rCalc && rCalc.emp === 11 && rCalc.er === 18.75 && rCalc.min === 2700 && rCalc.max === 16700, JSON.stringify(rCalc));
  const rAt = sql.rules.at(TODAY);
  check('C-1.9b صف القاعدة المؤرخة موجود', rAt && rAt.id === 'seed' && rAt.effective_from === '2000-01-01', JSON.stringify(rAt));
  const st = sql.companies.stats();
  upd('c1stats', { total: core.stats(S.emps), c1: core.stats(S.emps, 'c1'), c2: core.stats(S.emps, 'c2'), c3: core.stats(S.emps, 'c3') });
  eqCheck('C-1.10 إحصاءات الشركات (SQL = JS)', core.stats(S.emps), st);
}

// ===== C-2: المُطبِّع + search_text =====
{
  for (const [input, want] of cases.normalizeCases) {
    check(`C-2.1 تطبيع «${input}»`, core.normalizeSearchText(input) === want, core.normalizeSearchText(input));
  }
  const svc = makeService(clone(S), SQLFts5);
  openFresh(svc);
  const db = svc.ds.getDb();
  const q = (sql, p = []) => db.exec(sql, p)[0]?.values || [];
  // search_text = كيس كلمات: ترتيب الحقول يختلف بين كائن S (مفاتيحه
  // أبجدية في JSON) وكائن fromRow (ترتيب تعريف الحقول) — فالمقارنة
  // بمجموعة الكلمات المرتبة لا بالسلسلة الحرفية. فتس5 وLIKE غير
  // حساسين للترتيب أصلاً (AND-of-words)، فالنتائج متطابقة.
  const wordsOf = (t) => (t || '').split(' ').filter(Boolean).sort();
  const sameWords = (a, b) => JSON.stringify(wordsOf(a)) === JSON.stringify(wordsOf(b));
  let allOk = true;
  const bad = [];
  const rows = core.toRows(S);
  const byTable = { employees: rows.employees, companies: rows.companies, entry_requests: rows.entry_requests, vehicles: rows.vehicles, tasks: rows.tasks };
  for (const [table, list, fromRow] of [
    ['employees', S.emps, core.empFromRow],
    ['companies', S.companies, core.companyFromRow],
    ['entry_requests', S.reqs, core.requestFromRow],
    ['vehicles', S.cars, core.vehicleFromRow],
    ['tasks', S.tasks, core.taskFromRow],
  ]) {
    for (const r of list) {
      const want = hayOld(r, cn);
      const got = q(`SELECT search_text FROM ${table} WHERE id = ?`, [r.id])[0]?.[0];
      if (!sameWords(got, want)) { allOk = false; bad.push(`${table}:${r.id}`); }
      const rowObj = byTable[table].find((x) => x.id === r.id);
      const built = core.hayText(fromRow(rowObj), cn(r.cid));
      if (!sameWords(built, want)) { allOk = false; bad.push(`${table}:${r.id} (hayText)`); }
    }
  }
  check('C-2.2 search_text في القاعدة = hay() لكل سجل', allOk, bad.slice(0, 5).join(', '));
  const stSql = svc.ds.sql.companies.stats();
  const stJs = core.stats(S.emps);
  eqCheck('C-2.3 إحصاءات SQL = stats() خلال قرش', stJs, stSql, 2);
  // إعادة بناء بعد تغيير اسم: search_text + فهرس فتس5 يتحدثان.
  const S2 = clone(S);
  S2.emps[0].name = 'أحمد محمد عبد الرحمن';
  advance(1000);
  svc.replaceStore(S2);
  const r2 = svc.ds.mirrorSaveOnly();
  check('C-2.4 حفظة بعد تغيير الاسم', r2.ok === true, JSON.stringify(r2));
  const st2 = q(`SELECT search_text FROM employees WHERE id = 'e1'`)[0]?.[0] || '';
  check('C-2.5 search_text تحدّث بعد التغيير', st2.includes('عبد الرحمن') && !st2.includes('السيد'), st2);
  const fts = svc.ds.sql.search.global('عبد الرحمن');
  check('C-2.6 فتس5 يجد الاسم الجديد', fts.employees.some((e) => e.id === 'e1'), fts.employees.map((e) => e.id).join(','));
  const ftsOld = svc.ds.sql.search.global('السيد');
  check('C-2.7 فتس5 لا يجد الاسم القديم', !ftsOld.employees.some((e) => e.id === 'e1'), ftsOld.employees.map((e) => e.id).join(','));
}

// ===== C-3: لوحة التحكم (dx + G1) =====
{
  const dxJs = readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'dx.js'), 'utf8');
  check('C-3.1a مولّد dx يثبّت المصدر main 7f009ba9', dxJs.includes('7f009ba9'), 'الترويسة بلا مرجع المصدر');
  const v9 = readFileSync(DX_SRC, 'utf8');
  const m = v9.match(/A\.dx=\{([^}]+)\}/);
  const exportedKeys = m ? m[1].split(',').map((s) => s.trim()) : [];
  check('C-3.1b مفاتيح dx المصدَّرة = A.dx في aman-v9.js:170', JSON.stringify([...exportedKeys].sort()) === JSON.stringify([...core.DX_EXPORTED].sort()), exportedKeys.join(','));
  const oldDx = loadOldDx(S);
  const newDx = core.createDx({ S, calc: (e) => core.calc(e, { emp: S.cfg.emp, er: S.cfg.er, min: S.cfg.min, max: S.cfg.max }), insIn: core.insIn, PY: () => S.pay || [] });
  const months = ['2026-09', '2026-10', '2026-11'];
  eqCheck('C-3.2a moData القديم = الجديد (3 أشهر)', moDataNorm(oldDx.moData(months)), moDataNorm(newDx.moData(months)));
  eqCheck('C-3.2b series القديم = الجديد', oldDx.series(), newDx.series(), 2);
  const svc = makeService(clone(S), SQLFts5);
  openFresh(svc);
  eqCheck('C-3.3a monthData من القارئ = dx القديم', moDataNorm(oldDx.moData(months)), moDataNorm(svc.ds.sql.dashboard.monthData(months)));
  eqCheck('C-3.3b series من القارئ = dx القديم', oldDx.series(), svc.ds.sql.dashboard.series(), 2);
  const scopedS = { ...S, emps: S.emps.filter((e) => e.cid === 'c1'), pay: S.pay.map((b) => ({ ...b, rows: (b.rows || []).filter((r) => ['1001', '1002', '1005', '1008', '1010'].includes(r.code)) })) };
  const oldDxC = loadOldDx(scopedS);
  eqCheck('C-3.3c monthData لنطاق c1 = scoped() القديم', moDataNorm(oldDxC.moData(months)), moDataNorm(svc.ds.sql.dashboard.monthData(months, 'c1')));
  for (const [input, want] of cases.dxCases.compact) check(`C-3.4a compact(${input})`, newDx.compact(input) === want, newDx.compact(input));
  for (const [c, p, money, want] of cases.dxCases.delta) check(`C-3.4b delta(${c},${p})`, newDx.delta(c, p, money).t === want, newDx.delta(c, p, money).t);
  for (const [input, want] of cases.dxCases.monthKey) check(`C-3.4c monthKey(${JSON.stringify(input)})`, newDx.monthKey(input) === want, newDx.monthKey(input));
  for (const [input, want] of cases.dxCases.niceStep) check(`C-3.4d niceStep(${input})`, newDx.niceStep(input) === want, String(newDx.niceStep(input)));
  for (const [input, want] of cases.dxCases.payMo) check(`C-3.4e payMo(${input})`, newDx.payMo(input) === want, newDx.payMo(input));
  check('C-3.4f mlabL يحمل اسم الشهر العربي', newDx.mlabL('2026-09').includes('سبتمبر'), newDx.mlabL('2026-09'));
  check('C-3.4g dFmt للمال', newDx.dFmt(5000, 1) === '٥٬٠٠٠ ج.م', newDx.dFmt(5000, 1));
  const br = readFileSync(path.join(ROOT, 'docs', 'wave-0', 'business-rules.md'), 'utf8');
  check('C-3.5 business-rules.md يغلق G1 بمرجع aman-v9.js:170', br.includes('aman-v9.js:170') && /G1.*(حُل|مغلق|مغلقة|SOLVED|مصحح)/s.test(br), 'لا تصحيح لـ G1 في الوثيقة');
}

// ===== C-4: فتس5 ⊇ hay() + مسار LIKE =====
{
  const svcF = makeService(clone(S), SQLFts5);
  const openF = openFresh(svcF);
  const svcO = makeService(clone(S), SQLOfficial);
  const openO = openFresh(svcO);
  check('C-4.1a محرك فتس5: compileoption=1', svcF.ds.sqlEngine().fts5 === true, JSON.stringify(svcF.ds.sqlEngine()));
  check('C-4.1b محرك فتس5: المخطط 0007 (0005 + هجرة Outbox 0006 + هجرة base_payload 0007)', svcF.ds.sqlEngine().schemaVersion === '0007', svcF.ds.sqlEngine().schemaVersion);
  check('C-4.1c الرسمي: بلا فتس5 لكن المرآة مفتوحة', svcO.ds.sqlEngine().fts5 === false && openO.ok === true, JSON.stringify(svcO.ds.sqlEngine()));
  check('C-4.1d الرسمي: المخطط 0007 (تُخطَّت 0005؛ و0006 و0007 بلا FTS5)', svcO.ds.sqlEngine().schemaVersion === '0007', svcO.ds.sqlEngine().schemaVersion);
  check('C-4.1e الرسمي: محرك البحث like', svcO.ds.sqlEngine().searchEngine === 'like', svcO.ds.sqlEngine().searchEngine);
  const ids = (r) => ({ employees: r.employees.map((e) => e.id), companies: r.companies.map((c) => c.id), requests: r.requests.map((x) => x.id), vehicles: r.vehicles.map((v) => v.id), tasks: r.tasks.map((t) => t.id) });
  let supOk = true; let supBad = '';
  let eqOk = true; let eqBad = '';
  for (const q of cases.searchQueries) {
    const oldR = gsOld(S, q, cn);
    const newF = svcF.ds.sql.search.global(q);
    const newO = svcO.ds.sql.search.global(q);
    const o = ids(oldR), f = ids(newF), l = ids(newO);
    for (const k of Object.keys(o)) {
      for (const id of o[k]) if (!f[k].includes(id)) { supOk = false; supBad = `${q} → ${k}:${id} في hay() غائب عن فتس5`; }
      for (const id of o[k]) if (!l[k].includes(id)) { supOk = false; supBad = `${q} → ${k}:${id} في hay() غائب عن LIKE`; }
      if (JSON.stringify([...f[k]].sort()) !== JSON.stringify([...l[k]].sort())) { eqOk = false; eqBad = `${q} → ${k}: فتس5 ${f[k]} ≠ LIKE ${l[k]}`; }
    }
  }
  check('C-4.2 فتس5 ⊇ hay() وLIKE ⊇ hay() لكل استعلام', supOk, supBad);
  check('C-4.3 فتس5 = LIKE (نفس النتائج) لكل استعلام', eqOk, eqBad);
  const mid = svcF.ds.sql.search.global('حمد');
  check('C-4.4a trigram يجد وسط الكلمة: «حمد» في «محمد»', mid.employees.some((e) => e.id === 'e1') && mid.employees.some((e) => e.id === 'e2'), mid.employees.map((e) => e.id).join(','));
  const mig5 = readFileSync(path.join(sqlDir, migrationFiles.find((f) => f.startsWith('0005'))), 'utf8');
  check('C-4.4b الهجرة 0005 بـ trigram', mig5.includes("tokenize='trigram'"), 'لا trigram في 0005');
  const short = svcF.ds.sql.search.global('أ');
  check('C-4.5 استعلام قصير (<3) يعمل عبر LIKE', Array.isArray(short.employees), 'فشل الاستعلام القصير');
  // حذف ناعم: موظف محذوف لا يظهر في البحث.
  const S3 = clone(S);
  S3.emps = S3.emps.filter((e) => e.id !== 'e2');
  advance(1000);
  svcF.replaceStore(S3);
  const r3 = svcF.ds.mirrorSaveOnly();
  check('C-4.6 حفظة بعد حذف موظف', r3.ok === true, JSON.stringify(r3));
  const afterDel = svcF.ds.sql.search.global('محمد أحمد حسن');
  check('C-4.7 المحذوف ناعماً لا يظهر في البحث', !afterDel.employees.some((e) => e.id === 'e2'), afterDel.employees.map((e) => e.id).join(','));
}

// ===== C-5: وضع الظل =====
{
  const cmp = core.compareOutputs;
  check('C-5.1a تسامح قرش واحد (0.01)', cmp({ w: 100 }, { w: 100.01 }, '').ok === true, JSON.stringify(cmp({ w: 100 }, { w: 100.01 }, '').diffs));
  check('C-5.1b فرق قرشين يُرفض', cmp({ w: 100 }, { w: 100.02 }, '').diffs.length === 1, JSON.stringify(cmp({ w: 100 }, { w: 100.02 }, '').diffs));
  check('C-5.1c غائب ≡ فارغ', cmp({ a: undefined, b: '' }, { a: '', b: undefined }, '').ok === true, JSON.stringify(cmp({ a: undefined, b: '' }, { a: '', b: undefined }, '').diffs));
  check('C-5.1d يكشف الحقول الزائدة', cmp({ a: 1 }, { a: 1, b: 2, c: 3 }, '').diffs.length === 2, JSON.stringify(cmp({ a: 1 }, { a: 1, b: 2, c: 3 }, '').diffs));
  const big1 = {}, big2 = {};
  for (let i = 0; i < 30; i++) { big1['k' + i] = i; big2['k' + i] = i + 1; }
  check('C-5.1e سقف الفروق 20', cmp(big1, big2, '').diffs.length === 20, String(cmp(big1, big2, '').diffs.length));
  const svc = makeService(clone(S), SQLFts5);
  openFresh(svc);
  const sh = svc.ds.shadow;
  check('C-5.2a القلب الافتراضي json لكل شاشة', core.SHADOW_SCREENS.every((s) => sh.readFlip(s) === 'json'), core.SHADOW_SCREENS.map((s) => sh.readFlip(s)).join(','));
  sh.setFlip('emp', 'sql');
  check('C-5.2b setFlip/readFlip', sh.readFlip('emp') === 'sql', sh.readFlip('emp'));
  sh.setFlip('emp', 'bogus');
  check('C-5.2c قيمة غير صالحة تعود json', sh.readFlip('emp') === 'json', sh.readFlip('emp'));
  check('C-5.2d شاشة غير معروفة تعود json', sh.readFlip('nope') === 'json', sh.readFlip('nope'));
  const rep = sh.report;
  check('C-5.3a تقرير الظل يبدأ فارغاً', rep.entries().length === 0 && rep.summary().total === 0, JSON.stringify(rep.summary()));
  const rEmp = sh.compare('emp', 'list', ELOld(S, { c: '', s: '', q: '', x: '', k: '', fn: '' }, { k: '_u', d: -1 }, cn), svc.ds.sql.employees.list({}));
  check('C-5.3b مقارنة ظل لشاشة الموظفين تمر', rEmp.ok === true, JSON.stringify(rEmp.diffs.slice(0, 2)));
  const rep2 = sh.report;
  check('C-5.3c التقرير يسجّل المقارنة', rep2.entries().length === 1 && rep2.summary().total === 1 && rep2.summary().ok === 1, JSON.stringify(rep2.summary()));
  check('C-5.3d screenOk للموظفين', sh.report.screenOk('emp') === true, String(sh.report.screenOk('emp')));
  // مقارنة سلبية: فساد حقيقي يُكتشف بالمسار الصحيح.
  const svc2 = makeService(clone(S), SQLFts5);
  openFresh(svc2);
  svc2.ds.getDb().exec("UPDATE employees SET wage_piasters = 999999 WHERE id = 'e1'");
  const bad = svc2.ds.shadow.compare('emp', 'list', ELOld(S, { c: '', s: '', q: '', x: '', k: '', fn: '' }, { k: '_u', d: -1 }, cn), svc2.ds.sql.employees.list({}));
  check('C-5.4 فساد الأجر يُكتشف بالمسار الصحيح', bad.ok === false && bad.diffs.some((d) => d.path.includes('wage')), JSON.stringify(bad.diffs.slice(0, 2)));
}

// ===== C-6: الحزمة والهجرات =====
{
  const bD = readFileSync(BUNDLE_DESKTOP, 'utf8');
  const bA = readFileSync(BUNDLE_ANDROID, 'utf8');
  check('C-6.1a الحزمة متطابقة ديسكتوب/أندرويد', sha256Hex(bD) === sha256Hex(bA), 'اختلاف بين المنصتين');
  for (const sym of ['createSqlReader', 'createDx', 'compareOutputs', 'normalizeSearchText', 'fts5Available', 'SHADOW_SCREENS', 'createShadowReport']) {
    check(`C-6.1b الحزمة تصدر ${sym}`, bD.includes(sym), sym + ' غائب');
  }
  check('C-6.1c الحزمة تحمل هجرات 0004+0005', bD.includes('0004_rainy_talkback') && bD.includes('0005_fts5_trigram'), 'هجرة غائبة من الحزمة');
  check('C-6.1d هاش مصدر الهجرات مطابق', bD.includes('MIGRATIONS_SOURCE_HASH ' + bundleSourceHash) || bD.includes(bundleSourceHash), bundleSourceHash);
  const mig5 = readFileSync(path.join(sqlDir, migrationFiles.find((f) => f.startsWith('0005'))), 'utf8');
  check('C-6.2a الهجرة 0005 تحمل علامة aman:requires-fts5', mig5.includes('aman:requires-fts5'), 'العلامة غائبة');
  const ftsCount = (mig5.match(/CREATE VIRTUAL TABLE/g) || []).length;
  const trgCount = (mig5.match(/CREATE TRIGGER/g) || []).length;
  check('C-6.2b خمسة جداول فتس5', ftsCount === 5, String(ftsCount));
  check('C-6.2c خمسة عشر محفزاً', trgCount === 15, String(trgCount));
  // الحزمة في vm: تعمل على المحركين.
  const ctx = { console, TextEncoder, TextDecoder };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(bD, ctx);
  const bundleCore = ctx.window.amanCore;
  check('C-6.3a الحزمة تُحمَّل في vm', !!bundleCore && typeof bundleCore.createDataService === 'function', 'window.amanCore غائب');
  const svcB = makeService(clone(S), SQLFts5);
  openFresh(svcB);
  check('C-6.3b حزمة النواة تفتح المرآة على فتس5 (المخطط 0007)', svcB.ds.sqlEngine().schemaVersion === '0007', svcB.ds.sqlEngine().schemaVersion);
  const vD = readFileSync(path.join(VENDOR_DIR, 'sql-wasm.js'));
  const vA = readFileSync(path.join(ROOT, 'android', 'src', 'vendor', 'sqljs-fts5', 'sql-wasm.js'));
  check('C-6.4a بائع فتس5 متطابق ديسكتوب/أندرويد', sha256Hex(vD) === sha256Hex(vA), 'اختلاف البائع بين المنصتين');
  check('C-6.4b ملف wasm موجود في البائع', existsSync(path.join(VENDOR_DIR, 'sql-wasm.wasm')), 'wasm غائب');
  check('C-6.4c توثيق مصدر البناء موجود', existsSync(path.join(VENDOR_DIR, 'README.md')), 'README غائب');
  const prep = readFileSync(path.join(ROOT, 'android', 'scripts', 'prepare-www.mjs'), 'utf8');
  check('C-6.5 prepare-www يتحقق من ملفي البائع', prep.includes('sqljs-fts5/sql-wasm.js') && prep.includes('sqljs-fts5/sql-wasm.wasm'), 'البائع غير مدرج في التحقق');
}

// ===== C-7: العقد =====
{
  const svc = makeService(clone(S), SQLFts5);
  openFresh(svc);
  const snap = svc.ds.compatSnapshot();
  check('C-7.1a لقطة التوافق تمر على البيانات الصغيرة', snap.ok === true, JSON.stringify(snap.problems.slice(0, 2)));
  const svc5 = makeService(clone(S555), SQLFts5);
  openFresh(svc5);
  const snap5 = svc5.ds.compatSnapshot();
  check('C-7.1b لقطة التوافق تمر على 555', snap5.ok === true, JSON.stringify(snap5.problems.slice(0, 2)));
  const SBad = clone(S);
  SBad.emps[0].wage = 7777;
  svc.replaceStore(SBad);
  const snapBad = svc.ds.compatSnapshot();
  check('C-7.2 لقطة التوافق تكشف انحرافاً', snapBad.ok === false, 'لم تكشف الانحراف');
  // التراجع L1: إيقاف الكتابة المزدوجة يترك SQL على آخر حالة.
  svc.ds.getDb().exec("UPDATE employees SET wage_piasters = 500000 WHERE id = 'e1'");
  svc.replaceStore(SBad);
  const rL1 = svc.ds.rollback(1);
  const mL1 = svc.ds.mirrorSaveOnly();
  const wageAfter = svc.ds.getDb().exec("SELECT wage_piasters FROM employees WHERE id = 'e1'")[0].values[0][0];
  check('C-7.3a تراجع L1: SQL لا يتغير بعد الإيقاف', rL1.ok === true && mL1.skipped === 'disabled' && wageAfter === 500000, String(wageAfter));
  const rL2 = svc.ds.rollback(2);
  const wageAfter2 = svc.ds.getDb().exec("SELECT wage_piasters FROM employees WHERE id = 'e1'")[0].values[0][0];
  check('C-7.3b تراجع L2: الترحيل الأولي يعيد الحالة', rL2.ok === true && wageAfter2 === 777700, String(wageAfter2));
  // مفاتيح حالة الواجهة لا تؤثر في القراءة.
  const SUi = clone(S);
  SUi.app = { view: 'emp', tab: 2 };
  SUi.fm = { modes: {}, cal: {} };
  const svcU = makeService(SUi, SQLFts5);
  openFresh(svcU);
  const svcBase = makeService(clone(S), SQLFts5);
  openFresh(svcBase);
  eqCheck('C-7.4 مفاتيح حالة الواجهة لا تغيّر القراءة', svcBase.ds.sql.employees.list({}), svcU.ds.sql.employees.list({}), 2);
  const runbook = readFileSync(path.join(ROOT, 'docs', 'wave-2', 'wave-2c-contract.md'), 'utf8');
  check('C-7.5 وثيقة العقد توثق الخطوات الأربع والتراجع', runbook.includes('الخطوة 1') && runbook.includes('الخطوة 4') && runbook.includes('L1') && runbook.includes('L4'), 'وثيقة العقد ناقصة');
}

// ===== C-8: الأداء (بيانات اصطناعية فقط — بلا بيانات حية) =====
{
  const timed = (fn) => { const t0 = Date.now(); const r = fn(); return { r, ms: Date.now() - t0 }; };
  const run = (label, S0) => {
    const svc = makeService(clone(S0), SQLFts5);
    const tOpen = timed(() => openFresh(svc));
    const tList = timed(() => svc.ds.sql.employees.list({ pageSize: 50, page: 0 }));
    const tSearch = timed(() => svc.ds.sql.search.global('أحمد'));
    const tStats = timed(() => svc.ds.sql.companies.stats());
    const tMatch = timed(() => svc.ds.sql.payroll.match('2026-09'));
    const tMo = timed(() => svc.ds.sql.dashboard.monthData(['2026-09', '2026-10', '2026-11']));
    // خدمة LIKE تُفتح خارج المؤقّت (كما فُتحت خدمة FTS5) — فالمؤقّت
    // يقيس البحث وحده لا الفتح + الترحيل الأولي (كان يضيف ~100ms).
    const sLike = makeService(clone(S0), SQLOfficial);
    openFresh(sLike);
    const tLike = timed(() => sLike.ds.sql.search.global('أحمد'));
    const out = { open: tOpen.ms, list50: tList.ms, searchFts5: tSearch.ms, searchLike: tLike.ms, stats: tStats.ms, match: tMatch.ms, moData: tMo.ms };
    upd('c8' + label, out);
    return out;
  };
  const t555 = run('555', S555);
  check('C-8.1a فتح 555 < 5000ms', t555.open < 5000, String(t555.open));
  check('C-8.1b صفحة 50 من 555 < 100ms', t555.list50 < 100, String(t555.list50));
  check('C-8.1c بحث فتس5 في 555 < 100ms', t555.searchFts5 < 100, String(t555.searchFts5));
  check('C-8.1d بحث LIKE في 555 < 100ms', t555.searchLike < 100, String(t555.searchLike));
  check('C-8.1e إحصاءات 555 < 50ms', t555.stats < 50, String(t555.stats));
  check('C-8.1f مطابقة 555 < 500ms', t555.match < 500, String(t555.match));
  check('C-8.1g لوحة 555 < 200ms', t555.moData < 200, String(t555.moData));
  const S5000 = genN(5000, 4000);
  const t5000 = run('5000', S5000);
  check('C-8.2a فتح 5000 < 15000ms', t5000.open < 15000, String(t5000.open));
  check('C-8.2b صفحة 50 من 5000 < 200ms', t5000.list50 < 200, String(t5000.list50));
  check('C-8.2c بحث فتس5 في 5000 < 200ms', t5000.searchFts5 < 200, String(t5000.searchFts5));
  check('C-8.2d مطابقة 5000 < 2000ms', t5000.match < 2000, String(t5000.match));
  const svc = makeService(clone(S555), SQLFts5);
  openFresh(svc);
  const p0 = svc.ds.sql.employees.list({ pageSize: 50, page: 0 });
  const p1 = svc.ds.sql.employees.list({ pageSize: 50, page: 1 });
  const total = svc.ds.sql.employees.count({});
  check('C-8.3a الترحيل الكسول: صفحتان مختلفتان', p0.length === 50 && p1.length === 50 && p0[0].id !== p1[0].id, `${p0.length}/${p1.length}`);
  check('C-8.3b العدد الإجمالي 555', total === 555, String(total));
  check('C-8.4 إجراء القياس M1–M9 موجود كملفات', existsSync(path.join(ROOT, 'docs', 'wave-2', 'measure-m1-m9.md')) && existsSync(path.join(ROOT, 'desktop', 'scripts', 'measure-device.mjs')), 'ملفات القياس غائبة');
}

// ===== C-9: حراس إصلاح انحراف الظل (الموجة 2ج) =====
// بيانات drift تحمل كل الحقول المسبّبة لانحراف الظل الحي (dep كائن،
// notes مصفوفة، comReg/taxReg، photo/hist، nf/doneAt، pay.at، و_u
// مخلوطة الترتيب عكس الإدخال) — فكل حارس هنا يفشل على الكود القديم
// وينجح على الجديد. (C-1.6a/C-1.6b صُحّح طرفهما القديم لترتيب
// الإدخال مع الإصلاح — انظر أعلاه.)
{
  const D = clone(cases.drift);
  const ruleCfg = { emp: D.cfg.emp, er: D.cfg.er, min: D.cfg.min, max: D.cfg.max };
  const rows = core.toRows(D);
  // C-9.1: _u يُحفظ للطلبات/المهام/السيارات ويعود في fromRow.
  check('C-9.1a toRows يحفظ _u للطلبات', rows.entry_requests.every((r) => r.updated_at_ms !== null), JSON.stringify(rows.entry_requests.map((r) => r.updated_at_ms)));
  check('C-9.1b toRows يحفظ _u للمهام', rows.tasks.every((r) => r.updated_at_ms !== null), JSON.stringify(rows.tasks.map((r) => r.updated_at_ms)));
  check('C-9.1c toRows يحفظ _u للسيارات', rows.vehicles.every((r) => r.updated_at_ms !== null), JSON.stringify(rows.vehicles.map((r) => r.updated_at_ms)));
  const rt = core.toJSON(rows);
  check('C-9.1d fromRow يعيد _u للطلبات/المهام/السيارات', rt.reqs.every((q) => q._u !== undefined) && rt.tasks.every((x) => x._u !== undefined) && rt.cars.every((c) => c._u !== undefined), JSON.stringify({ reqs: rt.reqs.map((q) => q._u), tasks: rt.tasks.map((x) => x._u), cars: rt.cars.map((c) => c._u) }));
  const svc = makeService(clone(D), SQLFts5);
  openFresh(svc);
  const sql = svc.ds.sql;
  const cmpD = (name, oldOut, newOut, label) => {
    const r = core.compareOutputs(oldOut, newOut, label);
    return check(name, r.ok, r.diffs.slice(0, 2).map((d) => `${d.path}: ${JSON.stringify(d.old)} ≠ ${JSON.stringify(d.new)} (${d.kind})`).join(' | '));
  };
  cmpD('C-9.1e قائمة الطلبات = byRecent', byRecent(D.reqs.slice()), sql.requests.list({}), 'req');
  cmpD('C-9.1f قائمة السيارات = byRecent', CSOld(D, ''), sql.vehicles.list({}), 'cars');
  cmpD('C-9.1g قائمة المهام = tsort', TSOld(D), sql.tasks.list(), 'tasks');
  // C-9.2: dep الكائن وnotes المصفوفة في ذهاب وإياب دون "[object Object]".
  const e1rt = rt.emps.find((e) => e.id === 'e1');
  const e2rt = rt.emps.find((e) => e.id === 'e2');
  check('C-9.2a dep الكائن يعود كما هو', JSON.stringify(e1rt.dep) === JSON.stringify(D.emps.find((e) => e.id === 'e1').dep), JSON.stringify(e1rt.dep));
  check('C-9.2b notes المصفوفة تعود كما هي', JSON.stringify(e2rt.notes) === JSON.stringify(D.emps.find((e) => e.id === 'e2').notes), JSON.stringify(e2rt.notes));
  const db = svc.ds.getDb();
  const st1 = db.exec("SELECT search_text FROM employees WHERE id = 'e1'")[0]?.values[0][0] || '';
  const st2 = db.exec("SELECT search_text FROM employees WHERE id = 'e2'")[0]?.values[0][0] || '';
  check('C-9.2c search_text بلا "[object Object]"', !st1.toLowerCase().includes('[object object]') && !st2.toLowerCase().includes('[object object]'), st1 + ' / ' + st2);
  // C-9.3: normalizeS يكشف فساد مرآة قديمة خزّنت "[object Object]".
  const rowsOld = core.toRows(D);
  rowsOld.employees.find((r) => r.id === 'e1').dep = '[object Object]';
  const vOld = core.verify(D, rowsOld);
  check('C-9.3a verify يكشف فساد "[object Object]" في مرآة قديمة', vOld.ok === false, JSON.stringify(vOld.problems.slice(0, 2)));
  const vClean = core.verify(D, core.toRows(D));
  check('C-9.3b verify يمر على بيانات drift السليمة', vClean.ok === true, JSON.stringify(vClean.problems.slice(0, 2)));
  // C-9.4: compareOutputs يستثني الحقول الموثقة خارج المخطط.
  const cmp = core.compareOutputs;
  check('C-9.4a comReg/taxReg يُستثنيان (comp)', cmp([{ id: 'c1', comReg: '1', taxReg: '2' }], [{ id: 'c1' }], 'comp').ok === true, '');
  check('C-9.4b nf/doneAt يُستثنيان (tasks)', cmp([{ id: 't1', nf: {}, doneAt: 1 }], [{ id: 't1' }], 'tasks').ok === true, '');
  check('C-9.4c photo/hist يُستثنيان (cars)', cmp([{ id: 'v1', photo: 'data:x', hist: [] }], [{ id: 'v1' }], 'cars').ok === true, '');
  check('C-9.4d docs تُستثنى (emp)', cmp([{ id: 'e1', docs: [{ a: 1 }] }], [{ id: 'e1' }], 'emp').ok === true, '');
  check('C-9.4e at تُستثنى (rec)', cmp({ runs: [{ id: 'p1', at: '2026-12-01' }] }, { runs: [{ id: 'p1' }] }, 'rec').ok === true, '');
  check('C-9.4f فرق حقيقي ما زال مرفوضاً', cmp({ a: 1 }, { a: 2 }, 'comp').ok === false, '');
  check('C-9.4g الاستثناء لا يسري بلا label', cmp([{ id: 'c1', comReg: '1' }], [{ id: 'c1' }], '').ok === false, '');
  // C-9.5: لوحة ومطابقة على _u مخلوطة الترتيب (عكس الإدخال).
  const oldDx = loadOldDx(D);
  const months = ['2026-09', '2026-10', '2026-11'];
  eqCheck('C-9.5a monthData على _u مخلوطة = dx القديم', moDataNorm(oldDx.moData(months)), moDataNorm(sql.dashboard.monthData(months)));
  eqCheck('C-9.5b مطابقة 2026-09 على _u مخلوطة = reconAll', matchNorm(core.reconAll({ emps: D.emps.slice(), pay: D.pay, companies: D.companies }, '2026-09', ruleCfg)), matchNorm(sql.payroll.match('2026-09')));
  // C-9.6: السجل — طابع زمني واحد، وتدقيق مدخلات الانحراف.
  // ساعة متقدمة (1ms لكل استدعاء) حتى يفشل الحارس على الكود القديم
  // الذي يستدعي now() مرتين (الساعة الحتمية المجمدة لا تفرّق بينهما).
  let tick = 1796000100000;
  const svc6 = makeService(clone(D), SQLFts5, { now: () => tick++ });
  openFresh(svc6);
  const entry = svc6.ds.log('تعديل موظف', 'تفصيل اختبار', 'e1');
  check('C-9.6a log() ينتج t === ts', entry.ts === svc6.store.log[0].t, `${entry.ts} vs ${svc6.store.log[0].t}`);
  svc6.ds.flushAudit();
  const auditList = svc6.ds.sql.audit.list({ pageSize: 50 });
  check('C-9.6b مدخل log يظهر في sql.audit.list', auditList.some((a) => a.t === entry.ts && a.a === 'employee.update'), JSON.stringify(auditList.slice(0, 2)));
  // حدث انحراف حقيقي: ترحيل أولي بحركة بلا id يفشل تحققه فيسجَّل الانحراف.
  const SBad = clone(D);
  SBad.emps[0].moves = [{ t: 1796000000000, date: '2023-05-01', from: 'c1', to: 'c2', fromName: 'ايطاليانو اتش تى', toName: 'ابو ستة', note: '', u: 'المدير' }];
  svc6.replaceStore(SBad);
  const bfBad = svc6.ds.backfill();
  check('C-9.6c ترحيل بحركة بلا id يفشل تحققه', bfBad.ok === false, JSON.stringify(bfBad).slice(0, 200));
  svc6.ds.flushAudit();
  const auditList2 = svc6.ds.sql.audit.list({ pageSize: 50 });
  check('C-9.6d حدث انحراف يُدقَّق في audit_log', auditList2.some((a) => a.a === 'mirror.drift'), JSON.stringify(auditList2.map((a) => a.a).slice(0, 6)));
  check('C-9.6e حدث انحراف يُسجَّل في S.log', svc6.store.log.some((l) => l.a === 'انحراف المرآة'), JSON.stringify(svc6.store.log.slice(0, 2)));
  // C-9.7: formatShadowDiffs — أول 3 فروق لكل شاشة فاشلة فقط.
  // (الحارس الدفاعي: على الكود القديم الدالة غائبة أصلاً فيفشل
  // الفحص بدل أن يُسقط تشغيل الحزمة كلها.)
  const rep = core.createShadowReport();
  rep.record('emp', 'list', { ok: false, diffs: [
    { path: 'emp[0].name', old: 'أ', new: 'ب', kind: 'value' },
    { path: 'emp[1].name', old: 'ج', new: 'د', kind: 'value' },
    { path: 'emp[2].name', old: 'هـ', new: 'و', kind: 'value' },
    { path: 'emp[3].name', old: 'ز', new: 'ح', kind: 'value' },
  ] });
  rep.record('comp', 'list', { ok: true, diffs: [] });
  const f = typeof core.formatShadowDiffs === 'function' ? core.formatShadowDiffs(rep) : null;
  check('C-9.7a أول 3 فروق فقط لكل شاشة', f !== null && f.includes('emp[0]') && f.includes('emp[2]') && !f.includes('emp[3]'), f || 'formatShadowDiffs غائبة');
  check('C-9.7b الشاشة السليمة بلا تفصيل', f !== null && !f.includes('comp:'), f || 'formatShadowDiffs غائبة');
  check('C-9.7c تقرير فارغ يعيد سلسلة فارغة', typeof core.formatShadowDiffs === 'function' && core.formatShadowDiffs(core.createShadowReport()) === '', typeof core.formatShadowDiffs);
  // C-9.8: تصفير التقرير + stageLog بطابع lg نفسه وباسم المستخدم.
  // (انحراف «2 من 18» الحي 2026-12-15: actor فارغ + تراكم التقرير.)
  const rep8 = core.createShadowReport();
  rep8.record('log', 'list(50)', { ok: false, diffs: [{ path: 'log[0].u', old: 'ashraf', new: '', kind: 'value' }] });
  if (typeof rep8.reset === 'function') rep8.reset();
  check('C-9.8a reset يصفّر التقرير', rep8.summary().total === 0, JSON.stringify(rep8.summary()));
  let tick8 = 1796000200000;
  const svc8 = makeService(clone(D), SQLFts5, { now: () => tick8++ });
  openFresh(svc8);
  const lgT = 1796000250000;
  svc8.ds.stageLog('تعديل موظف', 'تفصيل stageLog', 'e1', { ts: lgT });
  svc8.ds.flushAudit();
  const a8 = svc8.ds.sql.audit.list({ pageSize: 5 })[0];
  check('C-9.8b stageLog يحفظ ts الممرَّر واسم المستخدم', !!a8 && a8.t === lgT && a8.u === 'المدير', JSON.stringify(a8));
  check('C-9.8c shadow.reset مكشوفة في الخدمة', typeof svc8.ds.shadow.reset === 'function', typeof svc8.ds.shadow.reset);
}

// ---------- الملخص ----------
if (updateMode) {
  const merged = { ...expected, ...computed };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  console.log('\n--update: كتبت ' + EXPECTED_PATH);
}
console.log(`\n${pass} ناجح • ${fail} فاشل`);
if (fail > 0) process.exit(1);
