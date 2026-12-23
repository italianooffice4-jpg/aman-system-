// قواعد الشغل النقية — الموجة 2أ (aman-core).
// استخراج حرفي من `desktop/index.html` و`desktop/ui/src/core/filings.js`
// و`desktop/ui/src/core/query.js` عند adb1ad73، مع تغييرين بنيويين فقط
// موثقين هنا (لا تغيير سلوك):
//   1) S.cfg العام ← معامل `rules` يُمرَّر صراحةً (calc/stats/clampW)؛
//      وS العام ← معامل `data` يُمرَّر صراحةً (reconAll/stats/chk).
//   2) دوال جديدة بالقروش الصحيحة (calcPiasters/roundHalfUp) بجانب
//      العائم الحالي — لا تحل محله في 2أ.
// بلا Node وبلا DOM وبلا localStorage — النواة نقية أو لا شيء.
// المصادر (أرقام الأسطر عند adb1ad73):
//   calc :196، stats :197، insIn :198، TOL :189 (Q/PY)، reconAll :390-398،
//   nm :391 (داخل reconAll)، TT/GOOD :399، chk :250، cfOf :886،
//   CFS :884، clampW في query.js:67، stateOf/hasProblem/inScope في filings.js:15-21.

export const TOL = 1;

// الفهارس 0-2 ثابتة تاريخياً؛ «غير مفهوم» رابعة (رسالة هيئة برقم
// طلب CS- وصيغة لا تُفهم — تُعلَّم على الطلب بدل تجاهلها).
export const CFS = ['بانتظار التأكيد', 'تم التأكيد', 'بها مشكلة', 'غير مفهوم'];

// إعدادات الاشتراك الافتراضية كما في بذرة البرنامج (index.html:185).
export const DEFAULT_RULES = { emp: 11, er: 18.75, min: 2700, max: 16700 };

// صف قاعدة البذرة في جدول insurance_rules (من cfg الحالية).
export const SEED_RULE_ROW = {
  id: 'seed',
  effective_from: '2000-01-01',
  effective_to: null,
  min_piasters: 270000,
  max_piasters: 1670000,
  emp_bp: 1100,
  er_bp: 1875,
  note: 'إعدادات البرنامج الحالية',
  created_at_ms: null,
};

// --- حرفي من index.html:196 (مع rules بدل S.cfg) ---
export function calc(e, rules = DEFAULT_RULES) {
  const w = Math.min(Math.max(+e.wage, rules.min), rules.max);
  return { w, a: (w * rules.emp) / 100, b: (w * rules.er) / 100 };
}

// --- حرفي من index.html:197 (مع emps وrules بدل S) ---
export function stats(emps, cid, rules = DEFAULT_RULES) {
  const l = emps.filter((e) => !cid || e.cid == cid);
  const ac = l.filter((e) => e.status == 'active');
  let w = 0, a = 0, b = 0;
  ac.forEach((e) => {
    const r = calc(e, rules);
    w += r.w; a += r.a; b += r.b;
  });
  return { n: l.length, act: ac.length, res: l.length - ac.length, w, a, b, t: a + b };
}

// --- حرفي من index.html:198 ---
export const insIn = (e, mo) => (!e.start || e.start <= mo + '-31') && (e.status == 'active' || (e.end && e.end >= mo + '-01'));

// --- حرفي من index.html:391 (داخل reconAll) ---
export const nm = (s) =>
  String(s || '')
    .replace(/[\s\u064B-\u065F]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

// --- حرفي من query.js:67 (مع rules بدل S.cfg) ---
export const clampW = (w, rules = DEFAULT_RULES) => Math.min(Math.max(+w || 0, +rules.min || 0), +rules.max || 1e12);

// --- حرفي من index.html:250 (مع emps بدل S.emps) ---
export function chk(v, act, e, emps = []) {
  if (e.nid != v.nid && !/^\d{14}$/.test(v.nid)) return 'الرقم القومي يجب أن يتكون من 14 رقمًا';
  if (act) {
    const d = emps.find(
      (x) => x.id != e.id && x.status == 'active' && ((v.nid && x.nid == v.nid) || (v.insno && x.insno == v.insno)),
    );
    if (d) return (d.nid == v.nid ? 'الرقم القومي' : 'الرقم التأميني') + ' مسجل بالفعل للموظف المؤمن عليه «' + d.name + '»';
  }
}

// --- حرفي من index.html:886 ---
export const cfOf = (e) => {
  const o = e.status == 'resigned' ? 'out' : 'in';
  return { k: o, st: e[o + 'St'] || '', dt: e[o + 'Dt'] || '', note: e[o + 'Note'] || '' };
};

// --- حرفي من filings.js:15-21 (مع CFS كمعامل اختياري) ---
const F = (kind) =>
  kind === 'out'
    ? { num: 'reqOut', date: 'reqOutDate', st: 'outSt', dt: 'outDt' }
    : { num: 'reqIn', date: 'reqInDate', st: 'inSt', dt: 'inDt' };
export const inScope = (e, kind) => (kind === 'out' ? e.status !== 'active' : e.status === 'active');
export function stateOf(e, kind, cfs = CFS) {
  const f = F(kind);
  if (e[f.st] === cfs[1]) return 'confirmed';
  return String(e[f.num] || '').trim() ? 'submitted' : 'draft';
}
export const hasProblem = (e, kind, cfs = CFS) => e[F(kind).st] === cfs[2];

// --- حرفي من index.html:399 ---
export const TT = {
  missing: ['مفقود من الكشوف', 'r'],
  nod: ['بدون خصم تأميني', 'r'],
  dup: ['خصم مكرر', 'r'],
  diff: ['فرق في الخصم', 'w'],
  extra: ['خصم على غير مؤمن', 'r'],
  unk: ['غير مسجل بالسجلات', 'w'],
  wage: ['اختلاف الأجر', 'i'],
  ok: ['مطابق', 'a'],
};
export const GOOD = ['ok'];

// اسم الشركة ووسم الكشف — حرفي من cn (:194) وbl (:389) مع data بدل S.
export const companyName = (companies, id) => (companies.find((c) => c.id == id) || {}).name || '—';
export const sheetLabel = (sheet, companies) => sheet.lbl || companyName(companies, sheet.cid);

// --- حرفي من index.html:390-398 (مع data وrules بدل S وS.cfg) ---
// data = { emps, pay, companies }؛ وrules = إعدادات الاشتراك العائمة.
export function reconAll(data, mo, rules = DEFAULT_RULES) {
  const bs = (data.pay || []).filter((b) => b.month == mo), rows = [];
  bs.forEach((b) => b.rows.forEach((p) => rows.push({ ...p, pc: sheetLabel(b, data.companies || []) })));
  const bn = {}, bc = {}, bnm = {};
  rows.forEach((p) => {
    if (p.nid) (bn[p.nid] = bn[p.nid] || []).push(p);
    if (p.code) (bc[p.code] = bc[p.code] || []).push(p);
    if (p.name) (bnm[nm(p.name)] = bnm[nm(p.name)] || []).push(p);
  });
  const used = new Set(), it = [];
  let n = 0, ex = 0;
  (data.emps || []).forEach((e) => {
    const ps = (e.nid && bn[e.nid]) || (e.code && bc[e.code]) || bnm[nm(e.name)] || [];
    ps.forEach((p) => used.add(p));
    const ins = insIn(e, mo), exp = ins ? calc(e, rules).a : 0, ded = ps.reduce((a, p) => a + p.ded, 0), pw = ps.reduce((a, p) => Math.max(a, p.wage), 0), pcs = [...new Set(ps.map((p) => p.pc))], add = (t, m) => it.push({ t, e, ps, exp, ded, m, pcs, pw });
    if (ins) {
      n++; ex += exp;
      if (!ps.length) add('missing', 'مؤمن عليه ولم يرد اسمه في أي كشف من الكشوف المرفوعة');
      else if (!(ded > 0)) add('nod', 'موجود في الكشوف لكن لم يُخصم له تأمين');
      else if (ps.filter((p) => p.ded > 0).length > 1) add('dup', 'خصم تأميني مكرر في أكثر من كشف');
      else if (Math.abs(ded - exp) > TOL) add('diff', ded > exp ? 'الخصم في الكشف أكبر من المستحق' : 'الخصم في الكشف أقل من المستحق');
      else if (pw > 0 && Math.abs(pw - e.wage) > TOL) add('wage', 'الأجر في الكشف يختلف عن السجل');
      else add('ok', 'مطابق');
    } else if (ded > 0) add('extra', 'خصم تأميني على موظف غير مؤمن عليه في هذا الشهر');
  });
  rows.forEach((p) => {
    if (!used.has(p) && p.ded > 0) it.push({ t: 'unk', e: null, ps: [p], exp: 0, ded: p.ded, m: 'خصم تأميني على اسم غير مسجل في سجلات الموظفين', pcs: [p.pc], pw: p.wage });
  });
  return { it, bs, s: { n, exp: ex, ded: rows.reduce((a, p) => a + p.ded, 0) } };
}

// ---------- القروش الصحيحة (جديد في 2أ — بجانب العائم، لا بدلًا منه) ----------

// تقريب نصف لأعلى على مستوى القرش (Q5 — القيمة الافتراضية المعتمدة).
// الأجور والخصوم لا تكون سالبة (التحقق يرفض السالب)، فالصيغة آمنة هنا.
// يُنظَّف غبار الفاصلة العائمة أولًا (تقريب لـ 9 منازل عشرية) حتى لا
// يقلب 270000.49999999997 إلى 270000 بدل 270001.
export function roundHalfUp(x) {
  const cleaned = Math.round(x * 1e9) / 1e9;
  return Math.floor(cleaned + 0.5);
}

// جنيه عائم ← قروش صحيحة (بتقريب نصف لأعلى).
export function toPiasters(amountEGP) {
  return roundHalfUp((+amountEGP || 0) * 100);
}

// calc نفسها بالقروش الصحيحة ونقاط الأساس (rule = صف insurance_rules).
// تعيد {w, a, b} بالقروش.
export function calcPiasters(e, rule) {
  const w = Math.min(Math.max(toPiasters(e.wage), rule.min_piasters), rule.max_piasters);
  const a = roundHalfUp((w * rule.emp_bp) / 10000);
  const b = roundHalfUp((w * rule.er_bp) / 10000);
  return { w, a, b };
}

// صف القاعدة الساري في تاريخ معين (effective_from شاملة، effective_to حصرية).
// إن تداخلت صفوف يُختار الأحدث بدايةً — والتداخل نفسه ممنوع في المستودع.
export function ruleAt(rules, date) {
  const open = (rules || []).filter(
    (r) => r.effective_from <= date && (r.effective_to === null || r.effective_to === undefined || r.effective_to === '' || date < r.effective_to),
  );
  if (!open.length) return null;
  open.sort((a, b) => (a.effective_from < b.effective_from ? 1 : a.effective_from > b.effective_from ? -1 : 0));
  return open[0];
}

// قاعدة واحدة من إعدادات cfg الحالية (لـ DataService.rules.at في 2أ).
export function ruleFromCfg(cfg) {
  return {
    id: 'seed',
    effective_from: '2000-01-01',
    effective_to: null,
    min_piasters: toPiasters(cfg.min),
    max_piasters: toPiasters(cfg.max),
    emp_bp: Math.round(cfg.emp * 100),
    er_bp: Math.round(cfg.er * 100),
    note: 'إعدادات البرنامج الحالية',
    created_at_ms: null,
  };
}

// قاعدة مؤرخة (صف insurance_rules) ← قواعد calc بالجنيه
// {emp, er, min, max} — العكس الحرفي لـ ruleFromCfg. تُستخدم في
// read-sql.js (الموجة 2ج): القاعدة تُقرأ من القاعدة لا من S.cfg.
export function ruleRowToCalc(r) {
  if (!r) return { ...DEFAULT_RULES };
  return {
    emp: (r.emp_bp ?? 1100) / 100,
    er: (r.er_bp ?? 1875) / 100,
    min: (r.min_piasters ?? 270000) / 100,
    max: (r.max_piasters ?? 1670000) / 100,
  };
}

// التحقق من سلامة مجموعة قواعد مؤرخة: صف مفتوح واحد بالضبط، وبلا
// تداخل بين الفترات، وبلا فجوة بين صف مغلق والتالي. يعيد قائمة مشاكل.
export function validateRules(rules) {
  const problems = [];
  const rows = (rules || []).slice().sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1));
  const open = rows.filter((r) => r.effective_to === null || r.effective_to === undefined || r.effective_to === '');
  if (open.length === 0) problems.push('لا يوجد صف مفتوح (effective_to فارغ)');
  if (open.length > 1) problems.push(`يوجد ${open.length} صفوف مفتوحة بدل واحد`);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.effective_to !== null && r.effective_to !== undefined && r.effective_to !== '' && r.effective_to <= r.effective_from) {
      problems.push(`صف ${r.id}: effective_to (${r.effective_to}) ليس بعد effective_from (${r.effective_from})`);
    }
    if (i > 0) {
      const prev = rows[i - 1];
      const prevEnd = prev.effective_to === null || prev.effective_to === undefined || prev.effective_to === '' ? null : prev.effective_to;
      if (prevEnd !== null && prevEnd > r.effective_from) problems.push(`تداخل بين ${prev.id} و${r.id}`);
      if (prevEnd !== null && prevEnd < r.effective_from) problems.push(`فجوة بين ${prev.id} و${r.id}`);
    }
  }
  return problems;
}
