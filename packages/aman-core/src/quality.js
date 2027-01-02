// لوحة جودة البيانات + صفحة صحة النظام — الموجة 5، المرحلة 5-4 (W5-6، E6).
// دوال نقية فوق نتيجة reconAll + فحوص السجلات (contra.audit) + فحص
// السلامة (verifyLive) — لا تمس محرك المطابقة ولا أي فحص قائم إطلاقاً:
// اللوحة تعرض جرد فحوص التناقض C1–C16 من business-rules.md §15 كما هو،
// وتضيف الإصلاح بضغطة بعد معاينة إجبارية؛ والإصلاح نفسه يطبَّق على
// نسخة الحالة التي يمررها الغراء ثم يحفظها الغراء عبر save()+lg()،
// فيُسجَّل في Outbox عبر المرآة (الموجة 4) وفي audit_log كإجراء
// «إصلاح جودة» (quality.fix) — لا تعديل صامت أبداً، ولا إصلاح بلا
// معاينة، ولا إعادة تطبيق لبند انتهت صلاحيته (يُعاد حساب المعاينة
// عند التطبيق ويرفض إن تغيرت البيانات تحته).
// بلا Node وبلا DOM وبلا localStorage وبلا شبكة — النواة نقية أو لا شيء.
import { isMonthEnd, firstOfNextMonth } from './form2.js';
import { setWagePeriod } from './rules.js';
// عرض فقط يوم/شهر/سنة — القيم الداخلية (payload/op/changes) ISO كما هي.
const dmy = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); };

export const QUALITY_GATE_KEY = 'ins_ai_quality';
export const QUALITY_LOG_ACTION = 'إصلاح جودة';
export const AI_QUOTA_KEY = 'ins_ai_quota_day';
export const AI_DAILY_CAP_KEY = 'ins_ai_daily_cap';
export const AI_DAILY_CAP_DEFAULT = 400;
export const AI_QUOTA_MAX = 500;
export const BACKUP_KEY = 'ins_last_backup';

// جرد فحوص التناقض القائمة (business-rules.md §15، جدول C1–C16) —
// المصدر الوحيد لحقيقة ما تعرضه اللوحة؛ لا فحص جديد قبل هذا الجرد.
// kind: مصدر العدد. fix: نوع الإصلاح بضغطة (none = بلا زر إصلاح).
export const QUALITY_CHECKS = [
  { id: 'C1', title: 'مؤمن عليه ولم يرد اسمه في أي كشف من الكشوف المرفوعة', source: 'reconAll', kind: 'recon', fix: 'task' },
  { id: 'C2', title: 'موجود في الكشوف لكن لم يُخصم له تأمين', source: 'reconAll', kind: 'recon', fix: 'task' },
  { id: 'C3', title: 'خصم تأميني مكرر في أكثر من كشف', source: 'reconAll', kind: 'recon', fix: 'dedup-rows' },
  { id: 'C4', title: 'فرق الخصم عن المستحق (هامش التسامح 1 جنيه)', source: 'reconAll', kind: 'recon', fix: 'task' },
  { id: 'C5', title: 'الأجر في الكشف يختلف عن السجل', source: 'reconAll', kind: 'recon', fix: 'sync-wage' },
  { id: 'C6', title: 'خصم تأميني على موظف غير مؤمن عليه في هذا الشهر', source: 'reconAll', kind: 'recon', fix: 'task' },
  { id: 'C7', title: 'خصم تأميني على اسم غير مسجل في سجلات الموظفين', source: 'reconAll', kind: 'recon', fix: 'link-row' },
  { id: 'C8', title: 'مطابق (الخصم = المستحق والأجر مطابق)', source: 'reconAll', kind: 'recon', fix: 'none' },
  { id: 'C9', title: 'شركة لم يُرفع لها كشف في الشهر', source: 'R.rec (قائمة miss)', kind: 'recon', fix: 'task' },
  { id: 'C10', title: 'مطابقة النطاق في لوحة التحكم مقابل المطابقة الشاملة', source: 'dash.js (scoped) مقابل reconAll', kind: 'info', fix: 'none' },
  { id: 'C11', title: 'ثقة المطابقة: ما دون عتبة التلقائي في طابور المراجعة', source: 'matching.js + ins_match_conf (4-3، ADR-036)', kind: 'review', fix: 'none' },
  { id: 'C12', title: 'رقم قومي/تأميني مكرر بين الموظفين', source: 'empform.js (dupInfo) + contra.audit', kind: 'records', fix: 'task' },
  { id: 'C13', title: 'أجر أقل من الحد الأدنى', source: 'R-W5 (calc + علامة في الواجهة)', kind: 'records', fix: 'raise-wage-min' },
  { id: 'C14', title: 'نظاما حالات التأكيد QS وCFS مستقلان وقد يتعارضان ظاهرياً', source: 'business-rules.md §3', kind: 'info', fix: 'none' },
  { id: 'C15', title: 'سلامة المرآة مقابل JSON', source: 'verifyLive (الموجة 2ب)', kind: 'safety', fix: 'none' },
  { id: 'C16', title: 'تاريخ التحاق في آخر يوم من الشهر — محتمل أن يكون أول الشهر التالي', source: 'سجلات الموظفين (e.start)', kind: 'records', fix: 'shift-start' },
];
export const QUALITY_FIX_LABELS = {
  task: 'إنشاء مهمة متابعة',
  'dedup-rows': 'اعتماد أول خصم وحذف الصفوف المكررة من الكشف',
  'sync-wage': 'تحديث أجر السجل إلى أجر الكشف',
  'link-row': 'ربط صف الكشف بموظف',
  'raise-wage-min': 'رفع الأجر إلى الحد الأدنى التأميني',
  'shift-start': 'نقل تاريخ الالتحاق إلى أول الشهر التالي',
  'clear-dup-exit': 'مسح رقم وتاريخ طلب الاستقالة المكرر',
  'bank-code-phone': 'تحديث الأكواد البنكية والتليفونات من ملف المطابقة',
};
const CHECK_BY_ID = Object.fromEntries(QUALITY_CHECKS.map((c) => [c.id, c]));
const RECON_TYPES = ['missing', 'nod', 'dup', 'diff', 'wage', 'extra', 'unk', 'ok'];
const RECON_CHECK = { missing: 'C1', nod: 'C2', dup: 'C3', diff: 'C4', wage: 'C5', extra: 'C6', unk: 'C7', ok: 'C8' };

// ---------- عدّاد الحصة اليومي (R-K1–R-K2 — محلي فقط، بلا استدعاء سحابي) ----------
// السقف الافتراضي 400 من حصة 500؛ والعدّاد يزيد مع كل محاولة استدعاء
// ذكاء (حتى الفاشلة) لأنه عدّاد محلي تقديري لا فاتورة — يُقرأ في صفحة
// الصحة ويُصفَّر تلقائياً بتغيّر اليوم، بلا زر تصفير يدوي.
export function parseAiDailyCap(raw, fallback = AI_DAILY_CAP_DEFAULT) {
  const v = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (!Number.isFinite(v) || !Number.isInteger(v) || v < 1 || v > AI_QUOTA_MAX) return fallback;
  return v;
}
function readStore(storage, key) {
  try { return storage && typeof storage.getItem === 'function' ? storage.getItem(key) : null; } catch { return null; }
}
function writeStore(storage, key, value) {
  try { if (storage && typeof storage.setItem === 'function') { storage.setItem(key, value); return true; } } catch { /* لا شيء */ }
  return false;
}
export function readAiQuota(storage, todayStr) {
  const cap = parseAiDailyCap(readStore(storage, AI_DAILY_CAP_KEY));
  let used = 0;
  try {
    const rec = JSON.parse(readStore(storage, AI_QUOTA_KEY) || 'null');
    if (rec && rec.day === todayStr && Number.isFinite(+rec.used) && +rec.used >= 0) used = Math.floor(+rec.used);
  } catch { used = 0; }
  const remaining = Math.max(0, cap - used);
  return { day: todayStr, used, cap, remaining, over: used >= cap };
}
export function bumpAiQuota(storage, todayStr) {
  const cur = readAiQuota(storage, todayStr);
  const next = { ...cur, used: cur.used + 1, remaining: Math.max(0, cur.cap - cur.used - 1), over: cur.used + 1 >= cur.cap };
  writeStore(storage, AI_QUOTA_KEY, JSON.stringify({ day: todayStr, used: next.used }));
  return next;
}
export function aiQuotaStatus(storage, todayStr) { return readAiQuota(storage, todayStr); }
export function qualityEnabled(storage) {
  try { return readStore(storage, QUALITY_GATE_KEY) === '1'; } catch { return false; }
}

// ---------- سجل آخر نسخة احتياطية (يكتبه bk() في index.html المنصتين) ----------
export function parseBackupRecord(raw) {
  try {
    const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!r || typeof r.at !== 'string' || !r.at || !Number.isFinite(+r.size) || +r.size < 0) return null;
    return { at: r.at, size: Math.floor(+r.size), file: typeof r.file === 'string' ? r.file : '' };
  } catch { return null; }
}

// ---------- عدّ فحوص المطابقة ----------
export function latestPayrollMonth(pay) {
  const months = [...new Set((pay || []).map((b) => b && b.month).filter(Boolean))].sort().reverse();
  return months[0] || '';
}
export function missingSheetCompanies(companies, sheets) {
  const have = new Set((sheets || []).map((b) => b && b.cid).filter(Boolean));
  return (companies || []).filter((c) => c && !have.has(c.id));
}
export function countRecon(recon) {
  const out = { missing: 0, nod: 0, dup: 0, diff: 0, extra: 0, unk: 0, wage: 0, ok: 0, bad: 0, total: 0 };
  for (const item of (recon && recon.it) || []) {
    if (!item || !RECON_TYPES.includes(item.t)) continue;
    out[item.t]++;
    out.total++;
    if (item.t !== 'ok') out.bad++;
  }
  return out;
}
const empLabel = (item) => (item && item.e && item.e.name) || (item && item.ps && item.ps[0] && item.ps[0].name) || '—';
const empCompany = (item, companies) => {
  const cid = item && item.e && item.e.cid;
  if (!cid) return '';
  const c = (companies || []).find((x) => x && x.id === cid);
  return c ? String(c.name || '') : '';
};
const rowKey = (row) => `${String(row.nid || '')}|${String(row.code || '').trim()}|${String(row.name || '')}|${Number(row.wage) || 0}|${Number(row.ded) || 0}`;
const fmtSigned = (n) => (n > 0 ? '+' : '') + String(n);

// ---------- لوحة الجودة ----------
export function buildQualityBoard(input = {}) {
  const month = input.month || '';
  const recon = input.recon || { it: [], bs: [] };
  const companies = input.companies || [];
  const sheets = input.sheets || [];
  const counts = countRecon(recon);
  const groups = input.auditGroups || [];
  const groupById = (id) => groups.find((g) => g && g.id === id) || { id, items: [] };
  const review = input.reviewReport || null;
  const mirror = input.mirror || null;
  const items = [];
  const reconItems = (recon.it || []).filter((i) => i && RECON_TYPES.includes(i.t));
  reconItems.forEach((item, idx) => {
    const checkId = RECON_CHECK[item.t];
    const empId = (item.e && item.e.id) || '';
    items.push({
      key: item.t === 'unk' ? `${month}#unk#row${idx}` : `${month}#${item.t}#${empId}`,
      checkId,
      label: empLabel(item),
      detail: item.m || '',
      empId,
      empName: empLabel(item),
      company: empCompany(item, companies),
      payload: {
        t: item.t, empId, exp: Number(item.exp) || 0, ded: Number(item.ded) || 0, pw: Number(item.pw) || 0,
        pc: (item.ps && item.ps[0] && item.ps[0].pc) || '',
        rows: (item.ps || []).map((p) => ({ nid: String(p.nid || ''), code: String(p.code || '').trim(), name: String(p.name || ''), wage: Number(p.wage) || 0, ded: Number(p.ded) || 0, pc: String(p.pc || '') })),
      },
    });
  });
  for (const c of missingSheetCompanies(companies, sheets)) {
    items.push({
      key: `${month}#C9#${c.id}`, checkId: 'C9', label: c.name || '', detail: `لم يُرفع كشف لشركة ${c.name || ''} في شهر ${month}`,
      empId: '', empName: '', company: c.name || '',
      payload: { t: 'miss', companyId: c.id, companyName: c.name || '' },
    });
  }
  for (const g of [groupById('dup_nid'), groupById('dup_insno')]) {
    for (const it of g.items || []) {
      items.push({
        key: `C12#${g.id}#${it.eid || ''}`, checkId: 'C12', label: it.name || '—', detail: it.text || '',
        empId: it.eid || '', empName: it.name || '', company: it.company || '',
        payload: { t: 'dup-id', group: g.id, eid: it.eid || '', empId: it.eid || '' },
      });
    }
  }
  for (const it of (groupById('wage_min').items || [])) {
    items.push({
      key: `C13#${it.eid || ''}`, checkId: 'C13', label: it.name || '—', detail: it.text || '',
      empId: it.eid || '', empName: it.name || '', company: it.company || '',
      payload: { t: 'wage-min', eid: it.eid || '', empId: it.eid || '' },
    });
  }
  // C16: تاريخ التحاق في آخر يوم من الشهر — خلل نقل قديم أرجع تواريخ
  // أول الشهر إلى آخر يوم في الشهر السابق؛ يُراجَع يدوياً لأن الالتحاق
  // في آخر يوم قد يكون صحيحاً فعلاً لبعض الموظفين.
  for (const e of (input.emps || [])) {
    if (!e || !e.start || !isMonthEnd(e.start)) continue;
    const proposed = firstOfNextMonth(e.start);
    const co = (companies || []).find((x) => x && x.id === e.cid);
    items.push({
      key: `C16#${e.id}`, checkId: 'C16', label: e.name || '—',
      detail: `تاريخ الالتحاق ${dmy(e.start)} هو آخر يوم في الشهر — المقترح ${dmy(proposed)} (أول الشهر التالي)`,
      empId: e.id || '', empName: e.name || '', company: co ? String(co.name || '') : '',
      status: e.status || '',
      payload: { t: 'month-end-start', empId: e.id || '', start: String(e.start), proposed, companyId: e.cid || '' },
    });
  }
  const byCheck = (id) => items.filter((i) => i.checkId === id);
  const mirrorProblems = mirror && Array.isArray(mirror.problems) ? mirror.problems : [];
  const checks = QUALITY_CHECKS.map((c) => {
    let count = null;
    let note = '';
    if (c.kind === 'recon') {
      if (c.id === 'C9') count = byCheck('C9').length;
      else count = counts[RECON_TYPES.find((t) => RECON_CHECK[t] === c.id)] || 0;
    } else if (c.id === 'C11') {
      count = review && Number.isFinite(+review.pending) ? +review.pending : null;
      note = 'القرارات نفسها في شاشة المطابقة (طابور المراجعة)؛ اللوحة تعرض العدد فقط.';
    } else if (c.id === 'C12') count = byCheck('C12').length;
    else if (c.id === 'C13') count = byCheck('C13').length;
    else if (c.id === 'C16') count = byCheck('C16').length;
    else if (c.id === 'C15') {
      count = mirror ? mirrorProblems.length : null;
      note = mirror ? (mirror.ok ? 'المرآة مطابقة لـ JSON.' : `مشكلة في السلامة: ${mirrorProblems[0] || ''}`) : 'المرآة متوقفة — فحص السلامة غير متاح.';
    } else if (c.id === 'C10') note = 'غموض موثق G3 — نطاقان مختلفان عمداً (لوحة التحكم بـ nid/code فقط، والمطابقة الشاملة بالاسم أيضاً)؛ بلا عدّ آلي.';
    else if (c.id === 'C14') note = 'غموض موثق G8 — بلا فحص آلي؛ النظامان مستقلان وقد يتعارضان ظاهرياً.';
    if (c.id === 'C8') note = 'ليس مخالفة — يُعرض للاكتمال فقط.';
    return { id: c.id, title: c.title, source: c.source, kind: c.kind, fix: c.fix, count, items: byCheck(c.id), note };
  });
  const totalViolations = checks
    .filter((c) => ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C9', 'C12', 'C13', 'C15', 'C16'].includes(c.id))
    .reduce((a, c) => a + (typeof c.count === 'number' ? c.count : 0), 0);
  return { month, at: input.at || new Date().toISOString(), checks, totalViolations };
}

// ---------- المعاينة والتطبيق ----------
// المعاينة لا تغيّر أي حالة إطلاقاً (تُحسب من نسخة الحالة الممررة)؛
// والتطبيق يعيد حساب المعاينة نفسها أولاً ويرفض إن تغيرت البيانات.
function findEmp(emps, id) { return (emps || []).find((e) => e && e.id === id) || null; }
function findSheet(pay, month, pc, companies) {
  const labelOf = (b) => {
    if (b.lbl) return b.lbl;
    const c = (companies || []).find((x) => x && x.id === b.cid);
    return c ? String(c.name || '') : '';
  };
  return (pay || []).find((b) => b && b.month === month && labelOf(b) === pc) || null;
}
function empMatchesRow(emp, row) {
  if (!emp || !row) return false;
  const nm = (s) => String(s || '').replace(/[\s\u064B-\u065F]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (emp.nid && String(row.nid || '') && String(row.nid) === String(emp.nid)) return true;
  if (emp.code && String(row.code || '').trim() && String(row.code).trim() === String(emp.code).trim()) return true;
  return !!nm(row.name) && nm(row.name) === nm(emp.name);
}
function taskTitle(checkId, item, month) {
  const n = item.empName || item.label || '—';
  switch (checkId) {
    case 'C1': return `متابعة موظف مفقود من الكشوف: ${n} — شهر ${month}`;
    case 'C2': return `متابعة خصم مفقود: ${n} — شهر ${month}`;
    case 'C4': return `مراجعة فرق الخصم: ${n} — شهر ${month} (الفرق ${fmtSigned((item.payload && item.payload.ded || 0) - (item.payload && item.payload.exp || 0))})`;
    case 'C6': return `مراجعة خصم على غير مؤمن: ${n} — شهر ${month}`;
    case 'C9': return `رفع كشف مرتبات شركة ${item.payload.companyName || item.company || ''} — شهر ${month}`;
    case 'C12': return `مراجعة رقم مكرر: ${n} — ${item.detail || ''}`;
    default: return `متابعة جودة بيانات: ${n} — شهر ${month}`;
  }
}
export function previewFix(checkId, item, ctx = {}) {
  const check = CHECK_BY_ID[checkId];
  if (!check) return { ok: false, error: 'فحص غير معروف' };
  if (!check.fix || check.fix === 'none') return { ok: false, error: 'هذا الفحص بلا إصلاح بضغطة — يُراجع يدوياً' };
  if (!item || item.checkId !== checkId) return { ok: false, error: 'بند غير صالح لهذا الفحص' };
  const month = ctx.month || '';
  const title = QUALITY_FIX_LABELS[check.fix];
  if (check.fix === 'task') {
    const t = taskTitle(checkId, item, month);
    return { ok: true, checkId, title, summary: `تُضاف مهمة متابعة بموعد ${ctx.today || ''} — بلا تغيير في أي سجل قائم.`, changes: [{ label: 'مهمة جديدة', from: '—', to: t }], op: { kind: 'task', title: t, due: ctx.today || '' } };
  }
  if (check.fix === 'dedup-rows') {
    const emp = findEmp(ctx.emps, item.payload.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const sheet = findSheet(ctx.pay, month, item.payload.pc, ctx.companies);
    if (!sheet) return { ok: false, error: 'انتهت صلاحية هذا البند — الكشف غير موجود' };
    const dups = (sheet.rows || []).filter((r) => empMatchesRow(emp, r) && (Number(r.ded) || 0) > 0);
    if (dups.length < 2) return { ok: false, error: 'انتهت صلاحية هذا البند — لم يعد الخصم مكرراً' };
    const remove = dups.slice(1);
    return {
      ok: true, checkId, title,
      summary: `يُعتمد أول خصم (${dups[0].ded}) ويُحذف ${remove.length} صف مكرر من كشف «${item.payload.pc}» — شهر ${month}.`,
      changes: remove.map((r, i) => ({ label: `صف مكرر ${i + 1}`, from: `خصم ${r.ded} — ${r.name || ''}`, to: 'يُحذف من الكشف' })),
      op: { kind: 'dedup-rows', month, pc: item.payload.pc, empId: emp.id, removeKeys: remove.map(rowKey) },
    };
  }
  if (check.fix === 'sync-wage') {
    const emp = findEmp(ctx.emps, item.payload.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const to = Number(item.payload.pw) || 0;
    if (!(to > 0) || Number(emp.wage) === to) return { ok: false, error: 'انتهت صلاحية هذا البند — الأجر مطابق الآن' };
    return {
      ok: true, checkId, title,
      summary: `يُحدَّث أجر «${emp.name || ''}» في السجل إلى أجر الكشف — ويُعاد حساب المستحق في المطابقة التالية.`,
      changes: [{ label: 'أجر الموظف', from: String(emp.wage), to: String(to) }],
      op: { kind: 'sync-wage', empId: emp.id, from: Number(emp.wage) || 0, to },
    };
  }
  if (check.fix === 'link-row') {
    const row = (item.payload.rows && item.payload.rows[0]) || null;
    if (!row) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const emp = findEmp(ctx.emps, ctx.targetEmpId);
    if (!emp) return { ok: false, error: 'اختر موظفاً أولاً' };
    return {
      ok: true, checkId, title,
      summary: `يُربط صف الكشف «${row.name || ''}» بالموظف «${emp.name || ''}» — فيُطابق به في المطابقة التالية.`,
      changes: [
        { label: 'الرقم القومي في الصف', from: String(row.nid || '—'), to: String(emp.nid || '—') },
        { label: 'الكود في الصف', from: String(row.code || '—'), to: String(emp.code || '—') },
      ],
      op: { kind: 'link-row', month, pc: row.pc || item.payload.pc || '', rowKey: rowKey(row), empId: emp.id },
    };
  }
  if (check.fix === 'raise-wage-min') {
    const emp = findEmp(ctx.emps, item.payload.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const min = Number(ctx.cfgMin) || 0;
    if (!(min > 0) || Number(emp.wage) >= min) return { ok: false, error: 'انتهت صلاحية هذا البند — الأجر فوق الحد الأدنى الآن' };
    return {
      ok: true, checkId, title,
      summary: `يُرفع أجر «${emp.name || ''}» إلى الحد الأدنى التأميني — ويُعاد حساب المستحق في المطابقة التالية.`,
      changes: [{ label: 'أجر الموظف', from: String(emp.wage), to: String(min) }],
      op: { kind: 'raise-wage-min', empId: emp.id, from: Number(emp.wage) || 0, to: min },
    };
  }
  if (check.fix === 'shift-start') {
    const emp = findEmp(ctx.emps, item.payload.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const to = String(item.payload.proposed || '');
    if (!to || String(emp.start) !== String(item.payload.start)) return { ok: false, error: 'انتهت صلاحية هذا البند — تغيّر تاريخ الالتحاق' };
    return {
      ok: true, checkId, title,
      summary: `يُنقل تاريخ التحاق «${emp.name || ''}» من ${dmy(item.payload.start)} (آخر يوم في الشهر) إلى ${dmy(to)} (أول الشهر التالي).`,
      changes: [{ label: 'تاريخ الالتحاق', from: String(item.payload.start), to }],
      op: { kind: 'shift-start', empId: emp.id, from: String(item.payload.start), to },
    };
  }
  return { ok: false, error: 'نوع إصلاح غير معروف' };
}
export function qualityFixLogToken(checkId, key, kind) {
  return `[qfix|${checkId}|${key}|${kind}]`;
}
const QFIX_TOKEN_RE = /\[qfix\|([^\]|]+)\|([^\]|]+)\|([^\]]*)\]/;
export function parseQualityFixLog(logEntries) {
  const out = {};
  for (const e of logEntries || []) {
    if (!e || e.a !== QUALITY_LOG_ACTION || typeof e.d !== 'string') continue;
    const m = QFIX_TOKEN_RE.exec(e.d);
    if (!m) continue;
    out[m[2]] = { checkId: m[1], kind: m[3] || '', by: e.u || '', at: typeof e.t === 'number' ? e.t : 0 };
  }
  return out;
}
export function applyFix(checkId, item, ctx = {}) {
  const pv = previewFix(checkId, item, ctx);
  if (!pv.ok) return pv;
  const op = pv.op;
  const newId = typeof ctx.newId === 'function' ? ctx.newId : () => `qfix-${Date.now()}`;
  if (op.kind === 'task') {
    (ctx.tasks = ctx.tasks || []).push({ id: newId(), title: op.title, notes: '', due: op.due || '', time: '', pri: 'عادية', rem: '10', rep: '', done: false, nf: {} });
  } else if (op.kind === 'dedup-rows') {
    const sheet = findSheet(ctx.pay, op.month, op.pc, ctx.companies);
    if (!sheet) return { ok: false, error: 'انتهت صلاحية هذا البند — الكشف غير موجود' };
    const emp = findEmp(ctx.emps, op.empId);
    let kept = 0;
    sheet.rows = (sheet.rows || []).filter((r) => {
      if (!empMatchesRow(emp, r) || (Number(r.ded) || 0) <= 0) return true;
      if (kept === 0) { kept++; return true; }
      return !op.removeKeys.includes(rowKey(r));
    });
  } else if (op.kind === 'sync-wage' || op.kind === 'raise-wage-min') {
    const emp = findEmp(ctx.emps, op.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    setWagePeriod(emp, { from: new Date().toISOString().slice(0,10), wage: op.to, reason: 'إصلاح جودة البيانات', source: op.kind });
  } else if (op.kind === 'shift-start') {
    const emp = findEmp(ctx.emps, op.empId);
    if (!emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    emp.start = op.to;
  } else if (op.kind === 'link-row') {
    const sheet = findSheet(ctx.pay, op.month, op.pc, ctx.companies);
    const emp = findEmp(ctx.emps, op.empId);
    if (!sheet || !emp) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
    const row = (sheet.rows || []).find((r) => rowKey(r) === op.rowKey);
    if (!row) return { ok: false, error: 'انتهت صلاحية هذا البند — الصف غير موجود' };
    row.nid = String(emp.nid || '');
    row.code = String(emp.code || '').trim();
  }
  const detail = `${pv.title} — ${item.label || ''} (${checkId}): ${pv.summary} ${qualityFixLogToken(checkId, item.key, op.kind)}`;
  return { ok: true, checkId, title: pv.title, applied: op, log: { action: QUALITY_LOG_ACTION, detail, eid: item.empId || '' } };
}

// ---------- الرفع الجماعي للحد الأدنى (C13 — زرار «رفع الكل للحد الأدنى») ----------
// نفس شرط مجموعة wage_min في contra.audit: نشط + أجر موجب + تحت الحد
// الأدنى المحفوظ في الإعدادات (S.cfg.min — لا رقم ثابت في الكود).
// المعاينة قراءة فقط؛ والتطبيق يعيد حساب المستهدفين من البيانات
// الحية نفسها أولاً فيتخطى من تغيّر أجره تحته — لا تطبيق على بيانات قديمة.
export function bulkRaiseMinTargets(emps, cfgMin) {
  const min = Number(cfgMin) || 0;
  if (!(min > 0)) return [];
  return (emps || [])
    .filter((e) => e && e.status === 'active' && +e.wage > 0 && +e.wage < min)
    .map((e) => ({ id: e.id, name: e.name || '—', wage: Number(e.wage) || 0 }));
}
export function previewBulkRaiseMin(emps, cfgMin) {
  const min = Number(cfgMin) || 0;
  if (!(min > 0)) return { ok: false, error: 'الحد الأدنى غير مضبوط في الإعدادات' };
  const targets = bulkRaiseMinTargets(emps, min);
  if (!targets.length) return { ok: false, error: 'لا يوجد موظفون نشطون أجرهم أقل من الحد الأدنى' };
  return {
    ok: true, checkId: 'C13', title: QUALITY_FIX_LABELS['raise-wage-min'],
    summary: `يُرفع أجر ${targets.length} موظفاً نشطاً إلى الحد الأدنى التأميني (${min}) — ويُعاد حساب المستحق في المطابقة التالية.`,
    count: targets.length, min,
    changes: targets.map((t) => ({ label: t.name, from: String(t.wage), to: String(min) })),
    ops: targets.map((t) => ({ kind: 'raise-wage-min', empId: t.id, from: t.wage, to: min })),
  };
}
export function applyBulkRaiseMin(emps, cfgMin) {
  const pv = previewBulkRaiseMin(emps, cfgMin);
  if (!pv.ok) return pv;
  let applied = 0;
  for (const op of pv.ops) {
    const emp = findEmp(emps, op.empId);
    if (!emp || Number(emp.wage) >= pv.min) continue;
    setWagePeriod(emp, { from: new Date().toISOString().slice(0,10), wage: op.to, reason: 'رفع جماعي للحد الأدنى', source: 'إعدادات أمان' });
    applied++;
  }
  if (!applied) return { ok: false, error: 'انتهت صلاحية المعاينة — الأجور فوق الحد الأدنى الآن' };
  const detail = `${pv.title} — رفع جماعي (C13): رُفع أجر ${applied} موظفاً نشطاً إلى الحد الأدنى ${pv.min}. ${qualityFixLogToken('C13', 'bulk', 'raise-wage-min')}`;
  return { ok: true, checkId: 'C13', title: pv.title, applied, count: applied, log: { action: QUALITY_LOG_ACTION, detail, eid: '' } };
}

// ---------- التصحيح الجماعي لتواريخ آخر الشهر (C16) ----------
// نفس نمط «رفع الكل للحد الأدنى» (C13): أهداف + معاينة قراءة فقط +
// تطبيق يعيد الحساب من البيانات الحية فيتخطى من تغيّر تحته.
// الفرق عن C13: المجموعة تُحدَّد بالشركة + التاريخ (لا بالحد الأدنى)،
// وتشمل المستقيلين أيضاً — تاريخ الالتحاق سجل تاريخي يصحَّح للجميع،
// والإصلاح الفردي (shift-start) نفسه لا يفرّق بالحالة. المقترح أول
// الشهر التالي دائماً (firstOfNextMonth)؛ بلا تاريخ مكتوب في الكود.
export function bulkShiftStartTargets(emps, companyId, from) {
  const cid = String(companyId || '');
  const f = String(from || '');
  if (!cid || !isMonthEnd(f)) return [];
  return (emps || [])
    .filter((e) => e && e.cid === cid && String(e.start || '') === f)
    .map((e) => ({ id: e.id, name: e.name || '—', status: e.status || '', start: f }));
}
// جرد مجموعات تواريخ آخر الشهر (C16 — بلا لوحة): تُحسب عند الطلب من
// سجلات الموظفين أنفسهم، لا تعتمد على مفتاح لوحة الجودة ولا على شهر
// كشوف. كل مجموعة = شركة + تاريخ آخر شهر، مرتبة بالأكثر عدداً أولاً؛
// تستعملها الإعدادات لعرض زر التصحيح الجماعي دون تشغيل اللوحة.
export function listMonthEndStartGroups(emps, companies) {
  const byKey = new Map();
  for (const e of (emps || [])) {
    if (!e || !e.start || !isMonthEnd(e.start)) continue;
    const cid = e.cid || '';
    const key = `${cid}|${e.start}`;
    let g = byKey.get(key);
    if (!g) {
      const co = (companies || []).find((x) => x && x.id === cid);
      g = { key, companyId: cid, company: co ? String(co.name || '') : '', from: String(e.start), to: firstOfNextMonth(e.start), count: 0, active: 0, resigned: 0 };
      byKey.set(key, g);
    }
    g.count++;
    if (e.status && e.status !== 'active') g.resigned++;
    else g.active++;
  }
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return [...byKey.values()].sort((a, b) => b.count - a.count || cmp(a.company, b.company) || cmp(a.from, b.from));
}
export function previewBulkShiftStart(emps, companyId, from) {
  const cid = String(companyId || '');
  const f = String(from || '');
  if (!cid) return { ok: false, error: 'اختر شركة أولاً' };
  if (!isMonthEnd(f)) return { ok: false, error: 'التاريخ ليس آخر يوم في الشهر' };
  const targets = bulkShiftStartTargets(emps, cid, f);
  if (!targets.length) return { ok: false, error: 'لا يوجد موظفون بهذا التاريخ في هذه الشركة' };
  const to = firstOfNextMonth(f);
  return {
    ok: true, checkId: 'C16', title: QUALITY_FIX_LABELS['shift-start'],
    summary: `يُنقل تاريخ التحاق ${targets.length} موظفاً من ${dmy(f)} (آخر يوم في الشهر) إلى ${dmy(to)} (أول الشهر التالي).`,
    count: targets.length, companyId: cid, from: f, to,
    changes: targets.map((t) => ({ label: t.name + (t.status && t.status !== 'active' ? ' (مستقيل)' : ''), from: f, to, empId: t.id })),
    ops: targets.map((t) => ({ kind: 'shift-start', empId: t.id, from: f, to })),
  };
}
export function applyBulkShiftStart(emps, companyId, from, selectedIds) {
  const pv = previewBulkShiftStart(emps, companyId, from);
  if (!pv.ok) return pv;
  // قائمة الاختيار من المعاينة: إن مُررت تُصحَّح المحددة فقط؛ وقائمة
  // فارغة تُرفض (لا تطبيق بلا تحديد)؛ وبلا قائمة تُصحَّح كل الأهداف.
  const sel = Array.isArray(selectedIds) ? new Set(selectedIds.map(String)) : null;
  if (sel && sel.size === 0) return { ok: false, error: 'لم تختر أي موظف — حدّد موظفاً واحداً على الأقل' };
  let applied = 0;
  for (const op of pv.ops) {
    if (sel && !sel.has(String(op.empId))) continue;
    const emp = findEmp(emps, op.empId);
    if (!emp || String(emp.start || '') !== pv.from) continue;
    emp.start = op.to;
    applied++;
  }
  if (!applied) return { ok: false, error: 'انتهت صلاحية المعاينة — تغيّرت التواريخ تحتها' };
  const detail = `${pv.title} — تصحيح جماعي (C16): نُقل تاريخ التحاق ${applied} موظفاً من ${dmy(pv.from)} إلى ${dmy(pv.to)}. ${qualityFixLogToken('C16', 'bulk', 'shift-start')}`;
  return { ok: true, checkId: 'C16', title: pv.title, applied, count: applied, log: { action: QUALITY_LOG_ACTION, detail, eid: '' } };
}

// ---------- التصحيح الجماعي لأرقام الاستقالة المكررة (بلا لوحة جودة) ----------
// نفس نمط «رفع الكل للحد الأدنى» (C13) وC16: أهداف + معاينة قراءة فقط +
// تطبيق يعيد الحساب من البيانات الحية فيتخطى من تغيّر تحته.
// الهدف: موظف نشط رقم طلب استقالته هو نفسه رقم طلب التحاقه (وتاريخ
// الطلب منسوخ أيضاً) — غلطة نسخ قديمة، وطلب الاستقالة نفسه غير حقيقي.
// المستقيلون لا يُمسّوا إطلاقاً: استقالتهم قد تكون حقيقية ولو تطابق
// الرقم. يُمسح رقم وتاريخ طلب الاستقالة فقط؛ لا يُمسّ تاريخ الالتحاق
// ولا الرقم التأميني ولا أي حقل آخر.
export function bulkDupExitReqTargets(emps) {
  return (emps || [])
    .filter((e) => e && e.status === 'active' && String(e.reqIn || '').trim() && String(e.reqIn) === String(e.reqOut))
    .map((e) => ({ id: e.id, name: e.name || '—', insno: String(e.insno || ''), req: String(e.reqIn), reqInDate: String(e.reqInDate || ''), reqOutDate: String(e.reqOutDate || '') }));
}
export function previewBulkDupExitReq(emps) {
  const targets = bulkDupExitReqTargets(emps);
  if (!targets.length) return { ok: false, error: 'لا يوجد موظفون نشطون رقم طلب استقالتهم هو نفسه رقم طلب التحاقهم' };
  return {
    ok: true, checkId: 'dup-exit', title: QUALITY_FIX_LABELS['clear-dup-exit'],
    summary: `يُمسح رقم وتاريخ طلب الاستقالة من ${targets.length} موظفاً نشطاً رقم طلب استقالتهم هو نفسه رقم طلب التحاقهم — طلب الاستقالة نفسه غير حقيقي (غلطة نسخ). المستقيلون لا يتأثرون.`,
    count: targets.length,
    changes: targets.map((t) => ({ label: `${t.name} — تأميني ${t.insno || '—'} — طلب ${t.req}`, from: `استقالة: ${t.req} (${t.reqOutDate ? dmy(t.reqOutDate) : 'بلا تاريخ'})`, to: 'يُمسح', empId: t.id })),
    ops: targets.map((t) => ({ kind: 'clear-dup-exit', empId: t.id })),
  };
}
export function applyBulkDupExitReq(emps, selectedIds) {
  const pv = previewBulkDupExitReq(emps);
  if (!pv.ok) return pv;
  // قائمة الاختيار من المعاينة: إن مُررت تُصحَّح المحددة فقط؛ وقائمة
  // فارغة تُرفض (لا تطبيق بلا تحديد)؛ وبلا قائمة تُصحَّح كل الأهداف.
  const sel = Array.isArray(selectedIds) ? new Set(selectedIds.map(String)) : null;
  if (sel && sel.size === 0) return { ok: false, error: 'لم تختر أي موظف — حدّد موظفاً واحداً على الأقل' };
  let applied = 0;
  for (const op of pv.ops) {
    if (sel && !sel.has(String(op.empId))) continue;
    const emp = findEmp(emps, op.empId);
    if (!emp || emp.status !== 'active' || !String(emp.reqIn || '').trim() || String(emp.reqIn) !== String(emp.reqOut)) continue;
    emp.reqOut = '';
    emp.reqOutDate = '';
    applied++;
  }
  if (!applied) return { ok: false, error: 'انتهت صلاحية المعاينة — تغيّرت البيانات تحتها' };
  const detail = `${pv.title} — تصحيح جماعي: مُسح رقم وتاريخ طلب الاستقالة من ${applied} موظفاً نشطاً (الرقم كان نفسه رقم طلب الالتحاق). ${qualityFixLogToken('dup-exit', 'bulk', 'clear-dup-exit')}`;
  return { ok: true, checkId: 'dup-exit', title: pv.title, applied, count: applied, log: { action: QUALITY_LOG_ACTION, detail, eid: '' } };
}


// ---------- تحديث الأكواد البنكية والتليفونات من ملف المطابقة ----------
// المطابقة بالرقم القومي فقط (14 رقماً) مع الموظفين النشطين؛ الكود
// الجديد هو Client_No من الشيت ويوضع في code، والتليفون الصالح في
// phone. المعاينة قراءة فقط وتفصل المستبعدين بأسبابهم: رقم قومي غير
// صالح/مكرر في الملف، غير موجود أو مستقيل، كود فارغ، أو كود يصطدم
// بكود موظف آخر (حالياً أو داخل الملف نفسه). التليفون الفارغ/غير
// الصالح لا يمسح رقماً موجوداً، ورقم شغل صاحب النظام لا يُكتب أبداً.
// التطبيق يعيد حساب المعاينة من البيانات الحية فلا يكتب على قديم،
// ويغيّر code وphone و_u فقط.
const BANK_WORK_PHONE = '0120' + '1087984';
const digitsOnly = (v) => String(v == null ? '' : v)
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/\D/g, '');
export function normalizeBankPhone(v) {
  let d = digitsOnly(v);
  if (d.startsWith('0020')) d = '0' + d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  if (!/^01[0125]\d{8}$/.test(d)) return '';
  return d === BANK_WORK_PHONE ? '' : d;
}
export function previewBankCodePhone(emps, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return { ok: false, error: 'الملف لا يحمل صفوفاً' };
  const byNid = new Map();
  for (const e of (emps || [])) {
    if (!e) continue;
    const nid = digitsOnly(e.nid);
    if (nid.length === 14 && !byNid.has(nid)) byNid.set(nid, e);
  }
  const codeOwner = new Map();
  for (const e of (emps || [])) {
    const c = String((e && e.code) || '').trim();
    if (c && !codeOwner.has(c)) codeOwner.set(c, e);
  }
  const nidCount = new Map();
  const newCodeCount = new Map();
  for (const r of list) {
    const nid = digitsOnly(r && r.nid);
    if (nid) nidCount.set(nid, (nidCount.get(nid) || 0) + 1);
    const c = String((r && r.code) || '').trim();
    if (c) newCodeCount.set(c, (newCodeCount.get(c) || 0) + 1);
  }
  const changes = [];
  const excluded = [];
  for (const r of list) {
    const name = String((r && r.name) || '').trim();
    const nid = digitsOnly(r && r.nid);
    const newCode = String((r && r.code) || '').trim();
    const rawPhone = String((r && r.phone) || '').trim();
    const newPhone = normalizeBankPhone(rawPhone);
    const ex = (reason) => excluded.push({ name: name || '—', nid, code: newCode, phone: rawPhone, reason });
    if (nid.length !== 14) { ex('رقم قومي غير صالح'); continue; }
    if (nidCount.get(nid) > 1) { ex('رقم قومي مكرر في الملف'); continue; }
    const emp = byNid.get(nid);
    if (!emp) { ex('غير موجود في أمان'); continue; }
    if (emp.status !== 'active') { ex('موجود لكنه مستقيل'); continue; }
    if (!newCode) { ex('الكود البنكي فارغ'); continue; }
    if (newCodeCount.get(newCode) > 1) { ex('الكود البنكي مكرر في الملف'); continue; }
    const owner = codeOwner.get(newCode);
    if (owner && String(owner.id) !== String(emp.id)) { ex(`الكود يصطدم بكود موظف آخر (${owner.name || '—'})`); continue; }
    const oldCode = String(emp.code || '').trim();
    const oldPhone = String(emp.phone || '').trim();
    const phoneToWrite = newPhone && newPhone !== normalizeBankPhone(oldPhone) ? newPhone : '';
    changes.push({
      empId: emp.id, name: emp.name || name || '—', nid,
      oldCode, newCode, codeChanged: oldCode !== newCode,
      oldPhone, newPhone: phoneToWrite || oldPhone, phoneChanged: !!phoneToWrite,
      phoneNote: rawPhone && !newPhone ? 'تليفون الشيت غير صالح — لن يُكتب' : '',
    });
  }
  const toUpdate = changes.filter((c) => c.codeChanged || c.phoneChanged);
  return {
    ok: true, checkId: 'bank-code-phone', title: QUALITY_FIX_LABELS['bank-code-phone'],
    summary: `من ${list.length} صفاً: ${changes.length} مطابق نشط، سيتحدّث فعلياً ${toUpdate.length} (كود ${changes.filter((c) => c.codeChanged).length}، تليفون ${changes.filter((c) => c.phoneChanged).length})، ومستبعد ${excluded.length}.`,
    count: toUpdate.length, matched: changes.length, total: list.length,
    codeCount: changes.filter((c) => c.codeChanged).length,
    phoneCount: changes.filter((c) => c.phoneChanged).length,
    changes, excluded,
    ops: toUpdate.map((c) => ({ kind: 'bank-code-phone', empId: c.empId, nid: c.nid, code: c.newCode, phone: c.phoneChanged ? c.newPhone : '' })),
  };
}
export function applyBankCodePhone(emps, rows, selectedIds, now) {
  const pv = previewBankCodePhone(emps, rows);
  if (!pv.ok) return pv;
  const sel = Array.isArray(selectedIds) ? new Set(selectedIds.map(String)) : null;
  if (sel && sel.size === 0) return { ok: false, error: 'لم تختر أي موظف — حدّد موظفاً واحداً على الأقل' };
  const stamp = Number(now) > 0 ? Number(now) : Date.now();
  let applied = 0; let codes = 0; let phones = 0;
  for (const op of pv.ops) {
    if (sel && !sel.has(String(op.empId))) continue;
    const emp = findEmp(emps, op.empId);
    if (!emp || emp.status !== 'active' || digitsOnly(emp.nid) !== op.nid) continue;
    let touched = false;
    if (String(emp.code || '').trim() !== op.code) { emp.code = op.code; codes++; touched = true; }
    if (op.phone && normalizeBankPhone(emp.phone) !== op.phone) { emp.phone = op.phone; phones++; touched = true; }
    if (touched) { emp._u = stamp; applied++; }
  }
  if (!applied) return { ok: false, error: 'لا تغييرات قابلة للتطبيق — راجع المعاينة والمستبعدين' };
  const detail = `${pv.title} — تحديث جماعي: حُدّث ${applied} موظفاً نشطاً (أكواد بنكية ${codes}، تليفونات ${phones}) بالمطابقة بالرقم القومي من ملف المطابقة. ${qualityFixLogToken('bank-code-phone', 'bulk', 'bank-code-phone')}`;
  return { ok: true, checkId: 'bank-code-phone', title: pv.title, applied, codes, phones, count: applied, excluded: pv.excluded.length, log: { action: QUALITY_LOG_ACTION, detail, eid: '' } };
}

// ---------- صفحة صحة النظام (قراءة واحدة — بلا أفعال مؤثرة) ----------
const fmtDate = (iso) => String(iso || '').slice(0, 10) + ' ' + String(iso || '').slice(11, 16);
const fmtSize = (bytes) => {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} بايت`;
};
export function buildHealthSnapshot(input = {}) {
  const t = input.tables || {};
  const n = (v) => (Number.isFinite(+v) ? +v : 0);
  const backup = input.backup || null;
  const mirror = input.mirror || null;
  const sync = input.sync || {};
  const quota = input.quota || { used: 0, cap: AI_DAILY_CAP_DEFAULT, remaining: AI_DAILY_CAP_DEFAULT, over: false };
  const update = input.update || {};
  const rows = [];
  rows.push({ id: 'db-companies', label: 'الشركات', value: String(n(t.companies)), state: 'info' });
  rows.push({ id: 'db-emps', label: 'الموظفون', value: `${n(t.emps)} موظف (${n(t.empsActive)} مؤمن عليهم، ${n(t.empsResigned)} مستقيلون)`, state: 'info' });
  rows.push({ id: 'db-reqs', label: 'طلبات الدخول', value: String(n(t.reqs)), state: 'info' });
  rows.push({ id: 'db-pay', label: 'كشوف المرتبات', value: `${n(t.paySheets)} كشف · ${n(t.payRows)} سطر`, state: 'info' });
  rows.push({ id: 'db-tasks', label: 'المهام', value: String(n(t.tasks)), state: 'info' });
  rows.push({ id: 'db-cars', label: 'السيارات والرخص', value: String(n(t.cars)), state: 'info' });
  if (backup) rows.push({ id: 'backup', label: 'آخر نسخة احتياطية', value: `${fmtDate(backup.at)} · ${fmtSize(backup.size)}`, state: 'ok' });
  else rows.push({ id: 'backup', label: 'آخر نسخة احتياطية', value: 'لا يوجد سجل — خذ نسخة من الإعدادات', state: 'warn' });
  if (!mirror) rows.push({ id: 'mirror', label: 'فحص سلامة المرآة', value: 'المرآة متوقفة — فحص السلامة غير متاح', state: 'off' });
  else if (mirror.ok) rows.push({ id: 'mirror', label: 'فحص سلامة المرآة', value: 'مطابق', state: 'ok' });
  else rows.push({ id: 'mirror', label: 'فحص سلامة المرآة', value: `مشكلة: ${(mirror.problems && mirror.problems[0]) || ''}`, state: 'bad' });
  if (!sync.enabled) rows.push({ id: 'sync', label: 'المزامنة', value: 'متوقفة — v7 كما هو', state: 'off' });
  else {
    const docs = n(sync.docsPending) > 0 ? ` · ${n(sync.docsPending)} مستند بانتظار الرفع` : '';
    rows.push({ id: 'sync', label: 'المزامنة', value: `${n(sync.pending)} عملية معلقة · ${n(sync.conflicts)} تعارض${docs} (${sync.protocol || 'v8'})`, state: (n(sync.conflicts) > 0 || n(sync.pending) > 0) ? 'warn' : 'ok' });
  }
  rows.push({ id: 'quota', label: 'حصة Gemini اليوم', value: `${n(quota.used)} / ${n(quota.cap)} طلب (متبقٍ ${n(quota.remaining)})`, state: quota.over ? 'bad' : (n(quota.used) / Math.max(1, n(quota.cap)) >= 0.8 ? 'warn' : 'ok') });
  if (update.version) rows.push({ id: 'update', label: 'الإصدار المطبَّق', value: `v${update.version}`, state: 'ok' });
  else rows.push({ id: 'update', label: 'الإصدار المطبَّق', value: 'غير معروف', state: 'warn' });
  return { rows };
}
