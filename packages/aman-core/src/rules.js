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
  const w = Math.min(Math.max(+e.wage, minWageFor(e, rules)), rules.max);
  return { w, a: (w * rules.emp) / 100, b: (w * rules.er) / 100 };
}

// --- حرفي من index.html:197 (مع emps وrules بدل S) ---
export function stats(emps, cid, rules = DEFAULT_RULES, date) {
  const l = emps.filter((e) => !e.settlement && (!cid || e.cid == cid));
  const ac = l.filter((e) => e.status == 'active');
  let w = 0, a = 0, b = 0, tot = 0;
  ac.forEach((e) => {
    const r = date ? calcAt(e, rules, date) : calc(e, rules);
    w += r.w; a += r.a; b += r.b;
    // الأجر الشامل بجانب أجر الاشتراك المحصور: اليدوي كما هو،
    // والتلقائي من الأجر المحصور نفسه (×1.3 لأقرب 10).
    tot += r.totalMode === 'manual' && r.total > 0 ? r.total : totalWageOf(r.w);
  });
  return { n: l.length, act: ac.length, res: l.length - ac.length, w, a, b, t: a + b, tot };
}

// --- حرفي من index.html:198 ---
export const insIn = (e, mo) => !e.settlement && (!e.start || e.start <= mo + '-31') && (e.status == 'active' || (e.end && e.end >= mo + '-01'));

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
  const reconDate = monthEndIso(mo);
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
    const ins = insIn(e, mo), exp = ins ? calcAt(e, rules, reconDate).a : 0, ded = ps.reduce((a, p) => a + p.ded, 0), pw = ps.reduce((a, p) => Math.max(a, p.wage), 0), pcs = [...new Set(ps.map((p) => p.pc))], add = (t, m) => it.push({ t, e, ps, exp, ded, m, pcs, pw });
    if (ins) {
      n++; ex += exp;
      if (!ps.length) add('missing', 'مؤمن عليه ولم يرد اسمه في أي كشف من الكشوف المرفوعة');
      else if (!(ded > 0)) add('nod', 'موجود في الكشوف لكن لم يُخصم له تأمين');
      else if (ps.filter((p) => p.ded > 0).length > 1) add('dup', 'خصم تأميني مكرر في أكثر من كشف');
      else if (Math.abs(ded - exp) > TOL) add('diff', ded > exp ? 'الخصم في الكشف أكبر من المستحق' : 'الخصم في الكشف أقل من المستحق');
      else if (pw > 0 && Math.abs(pw - wageAt(e, reconDate).wage) > TOL) add('wage', 'الأجر في الكشف يختلف عن السجل');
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

// ── القواعد المؤرخة وسجل الأجر (يناير 2027 وما بعده) ─────────────
// نموذج واحد عام: cfg.rules فترات سريان، وemp.wageHist فترات أجر.
// cfg.min/max/emp/er وemp.wage يبقون مرآة للقيمة السارية اليوم للتوافق.
// حد أدنى حسب الوظيفة (أجر اشتراك لا شامل؛ الشامل = ×1.3 لأقرب 10):
// سائق درجة أولى 3,680 وسائق درجة ثانية 3,520، ودول بس — الباقي على
// الحد الأدنى العام للقاعدة (3,200 في يناير 2027). الحدود دي مربوطة
// بقاعدة يناير 2027 فلا تغيّر حساب ديسمبر 2026 وما قبله.
export const JOB_MIN_WAGES_2027 = [
  { key: 'driver1', label: 'سائق درجة أولى', min: 3680 },
  { key: 'driver2', label: 'سائق درجة ثانية', min: 3520 },
];
const normJob = (j) => String(j || '').replace(/[\s\u064B-\u065F]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
// مفتاح حد الوظيفة من نص الوظيفة الحر، أو '' لغير السائقين بدرجة.
export function jobMinKey(job) {
  const j = normJob(job);
  if (!j.includes('سائق')) return '';
  if (/(اولي|الاولي|درجه1|درجة1|1$|١)/.test(j)) return 'driver1';
  if (/(ثانيه|تانيه|الثانيه|التانيه|درجه2|درجة2|2$|٢)/.test(j)) return 'driver2';
  return '';
}
const jobMinsOf = (r) => {
  const src = r && Array.isArray(r.jobMins) ? r.jobMins : null;
  if (!src) return undefined;
  const out = src.filter((x) => x && x.key && +x.min > 0).map((x) => ({ key: String(x.key), label: String(x.label || x.key), min: +x.min }));
  return out.length ? out : undefined;
};
// الحد الأدنى الساري على موظف بعينه في قاعدة بعينها.
export function minWageFor(emp, rule) {
  const base = +(rule && rule.min) || 0;
  const key = jobMinKey(emp && emp.job);
  const hit = key && rule && Array.isArray(rule.jobMins) ? rule.jobMins.find((x) => x.key === key) : null;
  return hit ? Math.max(base, +hit.min || 0) : base;
}
export const RULES_2027 = { from: '2027-01-01', min: 3200, max: 19300, emp: 11.5, er: 19.25, jobMins: JOB_MIN_WAGES_2027.map((x) => ({ ...x })), source: 'منشور الهيئة — قواعد يناير 2027' };
export const isoDay = (d) => { const x = String(d || '').slice(0, 10); return /^\d{4}-\d{2}$/.test(x) ? monthEndIso(x) : x; };
export function addDaysIso(iso, n) { const d = new Date(isoDay(iso) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const monthEndIso = (mo) => { const [y, m] = String(mo).slice(0, 7).split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export const totalWageOf = (wage, mode, total) => mode === 'manual' && +total > 0 ? Math.round(+total) : Math.round(((+wage || 0) * 1.3) / 10) * 10;
const ruleVals = (r) => ({ min: +r.min || 0, max: +r.max || 0, emp: +r.emp || 0, er: +r.er || 0 });
export function normalizeRules(cfg, today) {
  const c = cfg || {}; const td = isoDay(today) || new Date().toISOString().slice(0, 10);
  let rows = Array.isArray(c.rules) ? c.rules.filter((r) => r && isoDay(r.from)).map((r) => ({ id: r.id || ('rule-' + isoDay(r.from)), from: isoDay(r.from), to: isoDay(r.to), ...ruleVals(r), jobMins: jobMinsOf(r), source: r.source || '' })) : [];
  // قواعد محفوظة قبل حدود السائقين: تُلحق بقاعدة يناير 2027 وحدها.
  rows.forEach((r) => { if (!r.jobMins && r.from === RULES_2027.from) r.jobMins = JOB_MIN_WAGES_2027.map((x) => ({ ...x })); });
  if (!rows.length) {
    const cur = ruleVals(c); const is27 = cur.min === RULES_2027.min && cur.max === RULES_2027.max && cur.emp === RULES_2027.emp && cur.er === RULES_2027.er;
    const before = is27 && td >= RULES_2027.from ? { min: 2700, max: 16700, emp: 11, er: 18.75 } : (cur.min || cur.max ? cur : { min: 2700, max: 16700, emp: 11, er: 18.75 });
    rows = [
      { id: 'rule-before-2027', from: '2000-01-01', to: '2026-12-31', ...before, source: 'القاعدة السارية قبل يناير 2027' },
      { id: 'rule-2027', ...RULES_2027, to: '' },
    ];
  }
  rows.sort((a, b) => a.from.localeCompare(b.from));
  rows.forEach((r, i) => { if (!r.to) r.to = rows[i + 1] ? addDaysIso(rows[i + 1].from, -1) : ''; });
  return rows;
}
const _ruleCache = new WeakMap();
export function ruleForDate(cfg, date, today) {
  const d = isoDay(date) || isoDay(today) || new Date().toISOString().slice(0, 10);
  let rows = null;
  if (cfg && typeof cfg === 'object') {
    const sig = JSON.stringify(cfg.rules || null) + '|' + cfg.min + '|' + cfg.max + '|' + cfg.emp + '|' + cfg.er;
    const hit = _ruleCache.get(cfg);
    if (hit && hit.sig === sig) rows = hit.rows;
    else { rows = normalizeRules(cfg, today); _ruleCache.set(cfg, { sig, rows }); }
  } else rows = normalizeRules(cfg, today);
  return rows.find((r) => r.from <= d && (!r.to || r.to >= d)) || (d < rows[0].from ? rows[0] : rows[rows.length - 1]);
}
export function ensureDatedRules(cfg, today) {
  const c = cfg || {}; c.rules = normalizeRules(c, today);
  const r = ruleForDate(c, today || new Date().toISOString().slice(0, 10), today);
  Object.assign(c, ruleVals(r)); c.jobMins = jobMinsOf(r); return c;
}
function insertPeriod(rows, row) {
  const from = isoDay(row.from); const next = rows.filter((r) => isoDay(r.from) > from).sort((a, b) => a.from.localeCompare(b.from))[0];
  const out = [];
  for (const r of rows) {
    if (isoDay(r.from) === from) continue;
    if (isoDay(r.from) < from && (!r.to || isoDay(r.to) >= from)) out.push({ ...r, to: addDaysIso(from, -1) });
    else out.push({ ...r });
  }
  out.push({ ...row, from, to: next ? addDaysIso(next.from, -1) : '' });
  return out.sort((a, b) => a.from.localeCompare(b.from));
}
export function addRulePeriod(cfg, rule, today) {
  const c = ensureDatedRules(cfg, today);
  const prev = ruleForDate(c, addDaysIso(isoDay(rule.from) || RULES_2027.from, -1), today);
  const row = { id: rule.id || ('rule-' + isoDay(rule.from) + '-' + Date.now().toString(36)), from: isoDay(rule.from), ...ruleVals(rule), jobMins: jobMinsOf(rule) || jobMinsOf(prev), source: rule.source || '' };
  if (!row.from || row.min < 0 || row.max < row.min || row.emp < 0 || row.er < 0) throw new Error('قاعدة غير صالحة');
  c.rules = insertPeriod(c.rules, row); return ensureDatedRules(c, today);
}
export function correctRulePeriod(cfg, id, patch, today) {
  const c = ensureDatedRules(cfg, today); const r = c.rules.find((x) => x.id === id);
  if (!r) throw new Error('القاعدة غير موجودة');
  Object.assign(r, ruleVals({ ...r, ...patch })); if (patch.source != null) r.source = patch.source;
  if (patch.jobMins !== undefined) r.jobMins = jobMinsOf(patch);
  return ensureDatedRules(c, today);
}
export function ensureWageHist(emp, baseDate) {
  const e = emp || {}; let rows = Array.isArray(e.wageHist) ? e.wageHist.filter((r) => r && isoDay(r.from)).map((r) => ({ from: isoDay(r.from), to: isoDay(r.to), wage: +r.wage || 0, totalMode: r.totalMode === 'manual' ? 'manual' : 'auto', total: totalWageOf(r.wage, r.totalMode, r.total), reason: r.reason || '', source: r.source || '' })) : [];
  if (!rows.length) {
    const from = e.start && e.start > (baseDate || '2026-12-01') ? isoDay(e.start) : (baseDate || '2026-12-01');
    rows = [{ from, to: '', wage: +e.wage || 0, totalMode: 'auto', total: totalWageOf(e.wage), reason: 'الأجر المعروف عند بدء سجل الأجر', source: 'ترحيل ديسمبر 2026' }];
  }
  rows.sort((a, b) => a.from.localeCompare(b.from));
  rows.forEach((r, i) => { if (!r.to && rows[i + 1]) r.to = addDaysIso(rows[i + 1].from, -1); });
  e.wageHist = rows; return e;
}
export function wageAt(emp, date, today) {
  const e = ensureWageHist(emp); const d = isoDay(date) || isoDay(today) || new Date().toISOString().slice(0, 10);
  const hit = e.wageHist.find((r) => r.from <= d && (!r.to || r.to >= d));
  if (hit) return { ...hit, known: true };
  const fallback = d < e.wageHist[0].from ? e.wageHist[0] : e.wageHist[e.wageHist.length - 1];
  return { ...fallback, known: false };
}
export function setWagePeriod(emp, period, today) {
  const e = ensureWageHist(emp); const from = isoDay(period.from);
  if (!from || !(+period.wage >= 0)) throw new Error('فترة أجر غير صالحة');
  const row = { from, wage: +period.wage || 0, totalMode: period.totalMode === 'manual' ? 'manual' : 'auto', total: totalWageOf(period.wage, period.totalMode, period.total), reason: period.reason || '', source: period.source || '' };
  e.wageHist = insertPeriod(e.wageHist, row);
  e.wage = wageAt(e, today || new Date().toISOString().slice(0, 10), today).wage;
  return e;
}
export function calcAt(emp, cfg, date, today) {
  const d = isoDay(date) || isoDay(today) || new Date().toISOString().slice(0, 10);
  const wp = wageAt(emp, d, today); const rule = ruleForDate(cfg, d, today);
  const minApplied = minWageFor(emp, rule);
  const w = Math.min(Math.max(wp.wage, minApplied), rule.max || wp.wage);
  return { w, a: w * rule.emp / 100, b: w * rule.er / 100, rawWage: wp.wage, minApplied, jobMinKey: jobMinKey(emp && emp.job), total: wp.total, totalMode: wp.totalMode, wageFrom: wp.from, wageKnown: wp.known, wageReason: wp.reason, wageSource: wp.source, rule, date: d };
}
export function transitionPreview(emps, cfg, fromDate, today) {
  const from = isoDay(fromDate) || RULES_2027.from; const beforeDate = addDaysIso(from, -1);
  const rows = (emps || []).filter((e) => e.status === 'active' || (!e.end || e.end >= from)).map((e) => {
    const before = calcAt(e, cfg, beforeDate, today), after = calcAt(e, cfg, from, today);
    return { e, before, after, diff: (after.a + after.b) - (before.a + before.b), targetMin: after.minApplied, belowMin: after.rawWage < after.minApplied };
  });
  const affected = rows.filter((r) => r.belowMin);
  return { from, rows, affected, beforeTotal: rows.reduce((s, r) => s + r.before.a + r.before.b, 0), afterTotal: rows.reduce((s, r) => s + r.after.a + r.after.b, 0), diff: rows.reduce((s, r) => s + r.diff, 0) };
}
// رفع جماعي من تاريخ سريان القاعدة: كل محدد يُرفع لحدّه الأدنى حسب
// وظيفته، أو لأجر مخصص أعلى من الحد إن كُتب له (selections عناصرها
// id أو {id, wage}). أجر مخصص لا يتجاوز الحد يُرفض ويُبلَّغ، لا يُرفع
// صامتاً للحد. ديسمبر لا يتغير: الفترة الجديدة من `from` والسابقة
// تُغلق قبلها بيوم (insertPeriod في setWagePeriod).
export function bulkRaiseToRuleMin(emps, cfg, fromDate, selectedIds, today) {
  const from = isoDay(fromDate) || RULES_2027.from;
  const rule = ruleForDate(cfg, from, today);
  const sel = selectedIds ? new Map(selectedIds.map((x) => (x && typeof x === 'object' ? [x.id, +x.wage || 0] : [x, 0]))) : null;
  const raised = [], rejected = [];
  for (const e of emps || []) {
    if (e.status !== 'active' || (e.end && e.end < from)) continue;
    if (sel && !sel.has(e.id)) continue;
    const targetMin = minWageFor(e, rule);
    const cur = wageAt(e, from, today);
    if (!(cur.wage < targetMin)) continue;
    const custom = sel ? sel.get(e.id) : 0;
    if (custom && custom <= targetMin) { rejected.push({ id: e.id, name: e.name, wage: custom, targetMin, reason: 'الأجر المخصص لا يتجاوز الحد الأدنى' }); continue; }
    const newWage = custom || targetMin;
    setWagePeriod(e, { from, wage: newWage, totalMode: 'auto', reason: custom ? 'رفع جماعي لأجر مخصص فوق الحد الأدنى' : 'رفع جماعي للحد الأدنى الجديد', source: rule.source || ('قاعدة من ' + from) }, today);
    raised.push({ id: e.id, name: e.name, oldWage: cur.wage, newWage, targetMin, custom: !!custom, from });
  }
  return { from, min: rule.min, count: raised.length, raised, rejected };
}
export function importPayrollWageHistory(emps, pay, today) {
  let added = 0, matched = 0, skipped = 0;
  const byNid = new Map(); (emps || []).forEach((e) => { const n = String(e.nid || '').replace(/\D/g, ''); if (n) byNid.set(n, [...(byNid.get(n) || []), e]); });
  const sheets = [...(pay || [])].sort((a, b) => String(a.month).localeCompare(String(b.month)));
  for (const sheet of sheets) {
    if (!/^\d{4}-\d{2}/.test(String(sheet.month || ''))) continue;
    for (const row of sheet.rows || []) {
      const nid = String(row.nid || '').replace(/\D/g, ''); const list = nid ? byNid.get(nid) : null;
      if (!list || list.length !== 1 || !(+row.wage > 0)) { skipped++; continue; }
      const e = list[0]; matched++; const from = String(sheet.month).slice(0, 7) + '-01'; const cur = wageAt(e, from, today);
      if (cur.known && cur.wage === +row.wage) { skipped++; continue; }
      setWagePeriod(e, { from, wage: +row.wage, totalMode: 'auto', reason: 'استيراد تاريخي من كشف مرتبات', source: 'كشف مرتبات ' + String(sheet.month).slice(0, 7) }, today); added++;
    }
  }
  return { added, matched, skipped };
}
export function ensureDatedData(data, today) {
  const d = data || {}; d.cfg = ensureDatedRules(d.cfg || {}, today);
  const td = isoDay(today) || new Date().toISOString().slice(0, 10);
  (d.emps || []).forEach((e) => {
    ensureWageHist(e);
    if (e._ws !== undefined && +e.wage !== +e._ws) setWagePeriod(e, { from: td, wage: +e.wage || 0, totalMode: 'auto', reason: 'تعديل أجر' }, td);
    e.wage = wageAt(e, td, td).wage; e._ws = e.wage;
  });
  return d;
}
