// غراء لوحة جودة البيانات وصفحة صحة النظام (الموجة 5، المرحلة 5-4) —
// Vue تستدعي النواة (window.amanCore) والعموميات القديمة
// (S/reconAll/PY/audit/matchReviewState/__amanRel/__amanSync)؛ بلا منطق
// جديد هنا: العدّ والمعاينة والتطبيق في packages/aman-core/src/quality.js.
// كل قراءة محمية بـ try/catch فتعيد اللوحة فراغاً آمناً لا استثناءً؛
// والإصلاح الوحيد الذي يكتب يمر عبر save()+lg() فيُسجَّل في Outbox
// عبر المرآة وفي audit_log كإجراء «إصلاح جودة» — لا تعديل صامت.
import { audit } from './contra.js';

const core = () => {
  try { const c = (typeof window !== 'undefined' && window.amanCore) || null; return c && typeof c.buildQualityBoard === 'function' ? c : null; } catch (e) { return null; }
};
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const dayStr = () => { try { return (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10)); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const newId = () => { try { return (typeof uid === 'function' ? uid() : 'q' + Date.now().toString(36)); } catch (e) { return 'q' + Date.now().toString(36); } };

// تخزين مؤقت لنتيجة فحص المرآة (~60 ثانية): اللوحة والصحة
// تستدعيان verifyLiveNow معاً، والفحص الكامل مكلف فلا يُعاد
// قبل انقضاء المهلة. يُفضَّل G.verifyLiveCached من المرآة نفسها
// عند توفرها، وإلا ذاكرة محلية هنا.
const VERIFY_CACHE_MS = 60000;
let mirrorCache = { at: 0, val: null };
function cachedMirror() {
  try {
    const R = (typeof window !== 'undefined' && window.__amanRel) || null;
    if (R && typeof R.verifyLiveCached === 'function') {
      const c = R.verifyLiveCached(VERIFY_CACHE_MS);
      if (c) return c;
    }
    const now = Date.now();
    if (mirrorCache.val && (now - mirrorCache.at) < VERIFY_CACHE_MS) return mirrorCache.val;
    const v = (R && typeof R.verifyLiveNow === 'function') ? R.verifyLiveNow() : null;
    if (v) mirrorCache = { at: now, val: v };
    return v;
  } catch (e) { return null; }
}

// المفتاح L1: ins_ai_quality افتراضياً مغلق — اللوحة والصحة غائبتان تماماً دونه.
export function qualityEnabled() { try { return localStorage.getItem('ins_ai_quality') === '1'; } catch (e) { return false; } }
export function qualityCoreReady() { return !!core(); }

export function latestPayrollMonth() {
  try { const ms = [...new Set(PY().map((b) => b.month))].sort().reverse(); return ms[0] || ''; } catch (e) { return ''; }
}

// اللوحة تحسب reconAll مرة واحدة وتمررها لـ audit وmatchReviewState
// (قبلها كان كل منهما يعيد حسابها منفرداً)؛ وpreRecon نتيجة محسوبة
// مسبقاً تُعاد استخدامها عند توفرها.
export function qualityBoard(preRecon) {
  const c = core();
  if (!c) return { unavailable: true, month: '', checks: [], totalViolations: 0 };
  try {
    const month = latestPayrollMonth();
    const recon = preRecon || ((month && typeof reconAll === 'function') ? reconAll(month) : { it: [], bs: [] });
    const sheets = month ? PY().filter((b) => b.month === month) : [];
    let groups = [];
    try { groups = audit({ recon, month }).groups || []; } catch (e) { groups = []; }
    let review = null;
    try { review = (month && typeof matchReviewState === 'function') ? matchReviewState(month, recon).report : null; } catch (e) { review = null; }
    let mirror = null;
    try { mirror = cachedMirror(); } catch (e) { mirror = null; }
    return c.buildQualityBoard({ month, recon, companies: S.companies || [], emps: S.emps || [], sheets, auditGroups: groups, reviewReport: review, mirror });
  } catch (e) { return { unavailable: true, month: '', checks: [], totalViolations: 0 }; }
}

function updateVersion() {
  try {
    const u = window.amanUpdate;
    if (!u) return '';
    const v = u.version;
    return typeof v === 'function' ? (v() || '') : (v || '');
  } catch (e) { return ''; }
}

export function healthSnapshot() {
  const c = core();
  if (!c) return { unavailable: true, rows: [] };
  try {
    const emps = (S.emps || []).filter((e) => !e.settlement);
    const tables = {
      companies: (S.companies || []).length, emps: emps.length,
      empsActive: emps.filter((e) => e.status === 'active').length,
      empsResigned: emps.filter((e) => e.status !== 'active').length,
      reqs: (S.reqs || []).length, paySheets: (S.pay || []).length,
      payRows: (S.pay || []).reduce((a, b) => a + (b.rows ? b.rows.length : 0), 0),
      tasks: (S.tasks || []).length, cars: (S.cars || []).length,
    };
    const backup = c.parseBackupRecord(lsGet('ins_last_backup'));
    let mirror = null;
    try { mirror = cachedMirror(); } catch (e) { mirror = null; }
    const sync = { enabled: false, pending: 0, conflicts: 0, docsPending: 0, docsEnabled: false, protocol: 'v7' };
    try {
      if (window.__amanSync) {
        sync.enabled = !!__amanSync.enabled();
        sync.pending = __amanSync.pendingOps();
        sync.conflicts = __amanSync.openConflicts();
        sync.docsPending = __amanSync.pendingDocs();
        sync.docsEnabled = __amanSync.docsEnabled();
        sync.protocol = __amanSync.v8Enabled() ? 'v8' : 'v7';
      }
    } catch (e) { /* تبقى القيم الصفرية */ }
    const quota = c.readAiQuota(localStorage, dayStr());
    return c.buildHealthSnapshot({ tables, backup, mirror, sync, quota, update: { version: updateVersion() } });
  } catch (e) { return { unavailable: true, rows: [] }; }
}

function findItem(board, checkId, key) {
  for (const ch of board.checks || []) {
    if (ch.id !== checkId) continue;
    const it = (ch.items || []).find((i) => i.key === key);
    if (it) return it;
  }
  return null;
}
function fixCtx(targetEmpId) {
  return {
    emps: S.emps, pay: S.pay, tasks: S.tasks, companies: S.companies,
    cfgMin: (S.cfg && +S.cfg.min) || 0, month: latestPayrollMonth(), today: dayStr(),
    newId, targetEmpId: targetEmpId || '',
  };
}

export function previewQualityFix(checkId, itemKey, targetEmpId) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  const board = qualityBoard();
  const item = findItem(board, checkId, itemKey);
  if (!item) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
  try { return c.previewFix(checkId, item, fixCtx(targetEmpId)); } catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}

export function applyQualityFix(checkId, itemKey, targetEmpId) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  const board = qualityBoard();
  const item = findItem(board, checkId, itemKey);
  if (!item) return { ok: false, error: 'انتهت صلاحية هذا البند — أعد فتح اللوحة' };
  let res;
  try { res = c.applyFix(checkId, item, fixCtx(targetEmpId)); } catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  // الحفظ والتسجيل هما ما يجعل الإصلاح «عملية Outbox مسجلة»:
  // save() يمرر التغيير للمرآة (فتسجله Outbox عند تفعيلها)، وlg()
  // يضع مدخل «إصلاح جودة» في السجل فيصل إلى audit_log (quality.fix).
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}

// ---------- الرفع الجماعي للحد الأدنى (C13 — زرار الإعدادات) ----------
// نفس مسار الإصلاح الفردي (معاينة من النواة، ثم تطبيق + lg + save)
// بلا منطق جديد هنا؛ والموافقة (معاينة + تأكيد ثانٍ بكتابة «تأكيد»)
// تتم في الواجهة عبر __amanRules.requestApproval قبل الاستدعاء.
export function previewBulkRaiseMin() {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.previewBulkRaiseMin(S.emps || [], (S.cfg && +S.cfg.min) || 0); } catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}

export function applyBulkRaiseMin() {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  let res;
  try { res = c.applyBulkRaiseMin(S.emps || [], (S.cfg && +S.cfg.min) || 0); } catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}

// ---------- التصحيح الجماعي لتواريخ آخر الشهر (C16) ----------
// نفس مسار الرفع الجماعي (C13): معاينة من النواة، ثم تطبيق + lg + save؛
// والموافقة (معاينة + تأكيد ثانٍ بكتابة «تأكيد») تتم في الواجهة عبر
// __amanRules.requestApproval قبل الاستدعاء.
export function previewBulkShiftStart(companyId, from) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.previewBulkShiftStart(S.emps || [], companyId, from); } catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}

export function applyBulkShiftStart(companyId, from, selectedIds) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  let res;
  try { res = c.applyBulkShiftStart(S.emps || [], companyId, from, selectedIds); } catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}

// ---------- التصحيح الجماعي لأرقام الاستقالة المكررة ----------
// نفس مسار الرفع الجماعي (C13) وC16: معاينة من النواة، ثم تطبيق + lg + save؛
// والموافقة (معاينة + تأكيد ثانٍ بكتابة «تأكيد») تتم في الواجهة عبر
// __amanRules.requestApproval قبل الاستدعاء.
export function previewBulkDupExitReq() {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.previewBulkDupExitReq(S.emps || []); } catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}

export function applyBulkDupExitReq(selectedIds) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  let res;
  try { res = c.applyBulkDupExitReq(S.emps || [], selectedIds); } catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}

// جرد مجموعات تواريخ آخر الشهر بلا لوحة جودة: يُحسب عند الطلب من
// سجلات الموظفين أنفسهم — الإعدادات تعرض زر التصحيح الجماعي دون
// تشغيل اللوحة.
export function listMonthEndStartGroups() {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return { ok: true, groups: c.listMonthEndStartGroups(S.emps || [], S.companies || []) }; } catch (e) { return { ok: false, error: 'تعذر حساب المجموعات' }; }
}

// ---------- تحديث الأكواد البنكية والتليفونات من ملف المطابقة ----------
// نفس مسار التصحيحات الجماعية: معاينة من النواة على صفوف الملف، ثم
// تطبيق + lg + save؛ والموافقة بكتابة «تأكيد» في الواجهة قبل الاستدعاء.
export function previewBankCodePhone(rows) {
  const c = core();
  if (!c || typeof c.previewBankCodePhone !== 'function') return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.previewBankCodePhone(S.emps || [], rows || []); } catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}

export function applyBankCodePhone(rows, selectedIds) {
  const c = core();
  if (!c || typeof c.applyBankCodePhone !== 'function') return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  let res;
  try { res = c.applyBankCodePhone(S.emps || [], rows || [], selectedIds, Date.now()); } catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}
