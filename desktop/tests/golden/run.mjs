#!/usr/bin/env node
// اختبارات ذهبية لمطابقة كشوف المرتبات — الموجة 0 (بوابة الموجة 2).
// الفكرة: محرك المطابقة يعيش داخل سكربت index.html (reconAll/calc/insIn)،
// فالمشغّل يستخرج نص المصدر الحقيقي حرفيًا من desktop/index.html وandroid/index.html
// ويشغّله في node على حالات ثابتة اصطناعية تمامًا (cases.json) ويقارن الناتج
// بالمخرجات المتوقعة المحفوظة (expected.json). بلا متصفح وبلا اعتماديات.
// الاستخدام (من مجلد desktop):  node tests/golden/run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد expected.json من الكود الحالي — راجع الفرق قبل تثبيته.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const updateMode = args.includes('--update');
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');
const CASES_PATH = path.join(HERE, 'cases.json');
const EXPECTED_PATH = path.join(HERE, 'expected.json');

// نصف قرش — يغطي خطأ الفاصلة العائمة فقط (القيم المتوقعة كلها بقرشين).
const EPS = 0.005;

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

// ---------- استخراج نص المصدر الحقيقي ----------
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

// اشتقاق حالة رسالة التأكيد من filings.js (يعتمد على CFS فقط، لا على QS).
function extractFilings(js, file) {
  const strip = (s) => s.replace(/^export /gm, '');
  const parts = {
    cols: mustFind(js, /export const COLS = \[\[[^\n]*\];/, 'COLS', file),
    f: mustFind(js, /const F = \(kind\) =>[^\n]*\n/, 'F', file),
    inScope: mustFind(js, /export const inScope = \(e, kind\) =>[^\n]*\n/, 'inScope', file),
    stateOf: mustFind(js, /export function stateOf\(e, kind\) \{[\s\S]*?\n\}/, 'stateOf', file),
    hasProblem: mustFind(js, /export const hasProblem = \(e, kind\) =>[^\n]*\n/, 'hasProblem', file),
    recent: mustFind(js, /const recent = \(e, kind, days\) => \{[\s\S]*?\n\};/, 'recent', file),
    board: mustFind(js, /export function board\(kind, \{[\s\S]*?\n\}/, 'board', file),
  };
  const src = Object.values(parts).map(strip).join('\n');
  const factory = new Function('CFS', `${src}\n;return { COLS, stateOf, hasProblem, inScope };`);
  const boardSrc = [parts.f, parts.inScope, parts.stateOf, parts.hasProblem, parts.recent, parts.board].map(strip).join('\n');
  return { factory, src, boardSrc };
}

// ---------- بناء الحالة من الحالات الثابتة ----------
function buildState(fx) {
  return {
    cfg: { ...fx.cfg },
    companies: fx.companies.map((c) => ({ ...c })),
    emps: fx.employees.map((e) => ({ ...e })),
    reqs: (fx.reqs || []).map((r) => ({ ...r })),
    pay: fx.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
    log: [],
  };
}

// إسقاط نتيجة reconAll على الحقول الذهبية فقط (التصنيف والأرقام والرسالة).
function project(r) {
  return r.it.map((i) => {
    const o = i.e || i.ps[0] || {};
    return { code: o.code || '', name: o.name || '', t: i.t, exp: i.exp, ded: i.ded, pw: i.pw, pcs: i.pcs, m: i.m };
  });
}

// ---------- المقارنة ----------
function numEq(a, b) {
  return Math.abs(a - b) <= EPS;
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
    if (typeof actual !== 'number' || !numEq(actual, expected)) out.push(`${where}: ${actual} بدل ${expected}`);
    return;
  }
  if (actual !== expected) out.push(`${where}: ${JSON.stringify(actual)} بدل ${JSON.stringify(expected)}`);
}

// ---------- التشغيل ----------
const cases = JSON.parse(readFileSync(CASES_PATH, 'utf-8'));
const expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf-8'));
if (cases.month !== expected.meta.month) throw new Error('cases.json وexpected.json لشهرين مختلفين');

const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf-8');
const andrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf-8');
const deskFilings = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'filings.js'), 'utf-8');
const andrFilings = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'filings.js'), 'utf-8');

const desk = extractMatching(deskHtml, 'desktop/index.html');
const andr = extractMatching(andrHtml, 'android/index.html');
const deskF = extractFilings(deskFilings, 'desktop/ui/src/core/filings.js');
const andrF = extractFilings(andrFilings, 'android/ui/src/core/filings.js');

// محركا المنصتين يجب أن يكونا نصًا واحدًا (المنطق متطابق بين المنصتين).
check('مصدر محرك المطابقة متطابق بين الديسكتوب والأندرويد', desk.src === andr.src);
check('مصدر filings.js متطابق بين الديسكتوب والأندرويد', deskF.src === andrF.src);

const CFS = desk.cfs;
const engD = desk.factory(buildState(cases));
const engA = andr.factory(buildState(cases));
const filD = deskF.factory(CFS);

// التسامح كما في الكود.
check(`TOL = ${expected.meta.tol} (R-M6/G7)`, engD.TOL === expected.meta.tol);

// جدول التصنيفات كما في الكود.
{
  const out = [];
  diffs(engD.TT, expected.tt, 'TT', out);
  check('جدول تصنيفات TT كما في الكود (R-M6)', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 1) مطابقة الشهر كاملة على المنصتين ----------
function runRecon(engine) {
  const r = engine.reconAll(cases.month);
  return { items: project(r), summary: r.s };
}
const gotD = runRecon(engD);
const gotA = runRecon(engA);
{
  const out = [];
  diffs(gotD.items, expected.items, 'items', out);
  diffs(gotD.summary, expected.summary, 'summary', out);
  check(`[desktop] reconAll ${cases.month}: ${expected.items.length} بندًا + الإجماليات`, out.length === 0, out.slice(0, 3).join(' | '));
}
{
  const out = [];
  diffs(gotA.items, expected.items, 'items', out);
  diffs(gotA.summary, expected.summary, 'summary', out);
  check(`[android] reconAll ${cases.month}: ${expected.items.length} بندًا + الإجماليات`, out.length === 0, out.slice(0, 3).join(' | '));
}
{
  const out = [];
  diffs(gotA.items, gotD.items, 'items', out);
  diffs(gotA.summary, gotD.summary, 'summary', out);
  check('مخرجات المطابقة متطابقة بين المنصتين (R-M8)', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 2) calc مباشرة: التقنين والحصتان ----------
{
  const out = [];
  expected.calc.forEach((c, i) => {
    const got = engD.calc({ wage: c.wage });
    diffs(got, { w: c.w, a: c.a, b: c.b }, `calc[${i}] wage=${c.wage}`, out);
  });
  check(`calc: تقنين الأجر (${expected.meta.cfg.min}–${expected.meta.cfg.max}) وحصتا 11% / 18.75% (R-W1/R-W4)`, out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 3) insIn مباشرة: الاستحقاق الشهري ----------
{
  const out = [];
  expected.insIn.forEach((c, i) => {
    // insIn يعيد قيمة صدقية (truthy/falsy) لا بوليانًا صارمًا — مثلًا "" عند
    // end فارغ؛ العقد الذهبي هو «مستحق أم لا»، فقارن بعد التحويل لبوليان.
    const got = !!engD.insIn(c.e, cases.month);
    if (got !== c.expected) out.push(`insIn[${i}]: ${got} بدل ${c.expected}`);
  });
  check('insIn: الاستحقاق بلا تنسيب (R-M4/G6)', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 4) الرقم التأميني لا يُستخدم إطلاقًا في المطابقة ----------
{
  const src = [desk.src].join('\n');
  const staticOk = !src.includes('insno');
  const mutated = buildState(cases);
  mutated.emps.forEach((e, i) => {
    e.insno = `X${1000 + i}`;
  });
  const engM = desk.factory(mutated);
  const rM = engM.reconAll(cases.month);
  const out = [];
  diffs(project(rM), gotD.items, 'items', out);
  diffs(rM.s, gotD.summary, 'summary', out);
  check('الرقم التأميني (insno) لا يؤثر في المطابقة إطلاقًا (R-M2/R-M10)', staticOk && out.length === 0, !staticOk ? 'insno يظهر في مصدر المطابقة' : out.slice(0, 3).join(' | '));
}

// ---------- 5) استقلالية QS وCFS عن المطابقة ----------
{
  const src = desk.src;
  const staticOk = !src.includes('QS') && !src.includes('CFS');
  const mutated = buildState(cases);
  const cfsVals = ['بانتظار التأكيد', 'تم التأكيد', 'بها مشكلة', ''];
  mutated.emps.forEach((e, i) => {
    e.inSt = cfsVals[i % cfsVals.length];
    e.outSt = cfsVals[(i + 1) % cfsVals.length];
  });
  mutated.reqs = [
    { id: 'q1', status: 'قيد الانتظار' },
    { id: 'q2', status: 'معتمد' },
    { id: 'q3', status: 'مرفوض' },
  ];
  const engM = desk.factory(mutated);
  const rM = engM.reconAll(cases.month);
  const out = [];
  diffs(project(rM), gotD.items, 'items', out);
  diffs(rM.s, gotD.summary, 'summary', out);
  check('حالتا QS وCFS لا تؤثران في المطابقة إطلاقًا (G8)', staticOk && out.length === 0, !staticOk ? 'QS/CFS يظهران في مصدر المطابقة' : out.slice(0, 3).join(' | '));
}

// ---------- 6) اشتقاق حالة رسالة التأكيد (filings.js) من CFS فقط ----------
{
  const out = [];
  expected.stateOf.forEach((c, i) => {
    const got = filD.stateOf(c.e, c.kind);
    const prob = filD.hasProblem(c.e, c.kind);
    if (got !== c.state) out.push(`stateOf[${i}]: ${got} بدل ${c.state}`);
    if (prob !== c.problem) out.push(`hasProblem[${i}]: ${prob} بدل ${c.problem}`);
  });
  expected.inScope.forEach((c, i) => {
    const got = filD.inScope(c.e, c.kind);
    if (got !== c.expected) out.push(`inScope[${i}]: ${got} بدل ${c.expected}`);
  });
  check('stateOf/hasProblem/inScope من حقول CFS فقط (R-C6/R-C7)', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 7) ترقيم لوحة متابعة التقديم (board) — 50 بطاقة لكل عمود ----------
// (التنقل: اللوحة كانت ترسم كل البطاقات دفعة واحدة — 406 بطاقات و6807 عقدة DOM
// في تبويب «متابعة التقديم» — فتجمّد التركيب ~0.5–0.9 ثانية.)
{
  const boardFn = new Function('S', 'CFS', 'cn', 'nz', 'hay', `${deskF.boardSrc}\n;return { board };`);
  const dmy = (d) => d.toISOString().slice(0, 10);
  const now = new Date();
  const old = new Date(Date.now() - 60 * 864e5);
  const emps = [];
  for (let i = 0; i < 120; i++) emps.push({ id: 'd' + i, status: 'active', cid: 'c1', name: 'م' + String(i).padStart(3, '0'), code: 'E' + i, job: 'عامل', start: '2026-01-' + String((i % 28) + 1).padStart(2, '0') });
  for (let i = 0; i < 60; i++) emps.push({ id: 's' + i, status: 'active', cid: 'c1', name: 'ق' + String(i).padStart(3, '0'), code: 'S' + i, job: 'عامل', start: '2026-02-' + String((i % 28) + 1).padStart(2, '0'), reqIn: '100' + i, inSt: CFS[0] });
  for (let i = 0; i < 5; i++) emps.push({ id: 'c' + i, status: 'active', cid: 'c1', name: 'ك' + i, code: 'C' + i, job: 'عامل', start: '2025-12-0' + (i + 1), reqIn: '200' + i, inSt: CFS[1], inDt: dmy(now) });
  for (let i = 0; i < 10; i++) emps.push({ id: 'o' + i, status: 'active', cid: 'c1', name: 'و' + i, code: 'O' + i, job: 'عامل', start: '2025-06-0' + (i + 1), reqIn: '300' + i, inSt: CFS[1], inDt: dmy(old) });
  const st = { companies: [{ id: 'c1', name: 'شركة' }], emps };
  const b = boardFn(st, CFS, () => 'شركة', (s) => String(s ?? ''), (o) => JSON.stringify(o)).board;
  const out = [];
  const b0 = b('in', {});
  if (b0.cols.draft.length !== 50) out.push(`draft: ${b0.cols.draft.length} بدل 50`);
  if (b0.cols.submitted.length !== 50) out.push(`submitted: ${b0.cols.submitted.length} بدل 50`);
  if (b0.cols.confirmed.length !== 5) out.push(`confirmed: ${b0.cols.confirmed.length} بدل 5`);
  if (b0.total.draft !== 120 || b0.total.submitted !== 60 || b0.total.confirmed !== 15) out.push(`total: ${JSON.stringify(b0.total)} بدل 120/60/15`);
  if (b0.avail.draft !== 120 || b0.avail.submitted !== 60 || b0.avail.confirmed !== 5) out.push(`avail: ${JSON.stringify(b0.avail)} بدل 120/60/5`);
  const b1 = b('in', { limits: { draft: 120, submitted: 60 } });
  if (b1.cols.draft.length !== 120 || b1.cols.submitted.length !== 60) out.push(`رفع الحد: ${b1.cols.draft.length}/${b1.cols.submitted.length} بدل 120/60`);
  const b2 = b('in', { all: true });
  if (b2.cols.confirmed.length !== 15 || b2.avail.confirmed !== 15) out.push(`all: مؤكد ${b2.cols.confirmed.length}/${b2.avail.confirmed} بدل 15/15`);
  if (b0.cols.draft[0].since !== '2026-01-28') out.push(`أول مسودة: ${b0.cols.draft[0].since} بدل 2026-01-28`);
  check('لوحة المتابعة ترسم 50 بطاقة كحد أقصى لكل عمود (والحد يُرفع، والمؤكد القديم مستثنى من avail)', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- وضع التحديث ----------
// يعيد توليد expected.json من الكود الحالي بعد التأكد أن المنصتين متفقتان.
// يُستخدم فقط عند تغيير سلوك مقصود وموثق — ويطبع الفروق التي يباركها لمراجعتها.
if (updateMode) {
  const out = [];
  diffs(gotA.items, gotD.items, 'items', out);
  diffs(gotA.summary, gotD.summary, 'summary', out);
  if (out.length > 0) {
    console.log('رفض التحديث: مخرجات المنصتين غير متطابقة — أصلح الاختلاف أولًا');
    process.exit(1);
  }
  const fresh = {
    meta: expected.meta,
    items: gotD.items,
    summary: gotD.summary,
    calc: expected.calc.map((c) => ({ wage: c.wage, ...engD.calc({ wage: c.wage }) })),
    insIn: expected.insIn.map((c) => ({ e: c.e, expected: !!engD.insIn(c.e, cases.month) })),
    stateOf: expected.stateOf.map((c) => ({
      e: c.e,
      kind: c.kind,
      state: filD.stateOf(c.e, c.kind),
      problem: filD.hasProblem(c.e, c.kind),
    })),
    inScope: expected.inScope.map((c) => ({ e: c.e, kind: c.kind, expected: filD.inScope(c.e, c.kind) })),
    tt: engD.TT,
  };
  const review = [];
  diffs(fresh.items, expected.items, 'items', review);
  diffs(fresh.summary, expected.summary, 'summary', review);
  diffs(fresh.calc, expected.calc, 'calc', review);
  diffs(fresh.tt, expected.tt, 'tt', review);
  // ترتيب المفاتيح أبجديًا بعمق حتى يبقى ملف expected.json مستقرًا بين التحديثات.
  const sortDeep = (v) => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
    }
    return v;
  };
  writeFileSync(EXPECTED_PATH, `${JSON.stringify(sortDeep(fresh), null, 2)}\n`, 'utf-8');
  if (review.length === 0) console.log('expected.json أُعيد توليده — بلا أي فرق عن السابق');
  else console.log(`expected.json أُعيد توليده — راجع هذه الفروق قبل تثبيتها:\n${review.map((r) => `  • ${r}`).join('\n')}`);
  console.log(`== golden: ${pass} passed • ${fail} failed (وضع التحديث)`);
  process.exit(0);
}

console.log(`== golden: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
