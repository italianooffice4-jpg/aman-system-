// قواعد تنبيه بلا كود + مسارات موافقة — الموجة 5، المرحلة 5-3 (§4.4 من
// مسودة الموجة 5 + ADR-046).
// دوال نقية فوق بيانات المتجر (S) — بلا DOM وبلا شبكة وبلا قراءة
// localStorage: الغراء (aman-v21-rules.js) يقرأ الإعدادات والبيانات
// الحية ويمررها هنا، والحزمة الذهبية W5-5 تختبر هذا الملف مباشرة.
//
// القواعد: المستخدم يضيف قاعدة من الواجهة بلا كود — «إذا [شرط على
// حقل] فـ [نبّهني / أضف مهمة / أظهر في لوحة التحكم]» — والشروط على
// الحقول المعروفة نفسها من الموجة 4 (4-4): تاريخ انتهاء رخصة، وطلب
// بلا تأكيد أكثر من N يوماً، وكشف بصفوف غير مطابقة. القاعدة تُحفظ
// في الإعدادات (ins_alert_rules) وتُقيَّم في المجدول داخل التطبيق
// (من 4-4) — لا خادم مجدول. القاعدة تُعاين قبل التفعيل (معاينة على
// بيانات حية لا على بيانات اصطناعية — المعاينة قراءة فقط لا تفعّل
// شيئاً)، وإيقاف منفرد بمفتاح (enabled لكل قاعدة) فوق مفتاح القلب
// العام (ins_ai_rules، افتراضياً مغلق).
//
// الموافقة: أي فعل مؤثر (حذف موظف، تعديل أجر، تعديل جماعي، تطبيق
// مطابقة تلقائية، إرسال تقرير) يمر بخطوة تأكيد واحدة من المستخدم
// نفسه قبل التنفيذ، مع عرض المعاينة (ما الذي سيتغير بالضبط)؛
// والموافقة أو الرفض يُسجَّلان في audit_log (عبر lg() في الغراء،
// وهو المسار نفسه الذي تسلكه قرارات طابور المراجعة في 4-3)؛ ولا
// فعل مؤثر بلا تأكيد — هذه قاعدة الموجة لا خيار. والتأكيد الثاني
// (كتابة كلمة «تأكيد») للحذف والتعديل الجماعي فقط (مسودة الموجة 5
// Q4 — الافتراضي المتفق عليه). المستخدم وحده («انا بس») — لا
// موافقات بين أشخاص ولا تسلسل هرمي؛ «مسار الموافقة» هنا هو خطوة
// التأكيد الواحدة، لا نظام صلاحيات جديد.
//
// الفشل الآمن في كل مكان: قاعدة فاسدة تُسقَط لا تُقيَّم؛ وفعل مؤثر
// بلا قرار موافقة لا يُنفَّذ أبداً (البوابة ترجع قبل المنفِّذ)؛
// وقرار بلا كلمة التأكيد الثانية (حيث تلزم) لا يصرّح بالتنفيذ.
import { licenseAlerts, confirmAlerts, payAlerts, parseAlertDays } from './alerts.js';

export const AI_RULES_KEYS = {
  rules: 'ins_ai_rules', // مفتاح القلب (5-3) — افتراضياً مغلق
  store: 'ins_alert_rules', // JSON: مصفوفة قواعد [{id, field, days, action, enabled}]
  lastCheck: 'ins_ai_rules_last_check', // ميلي ثانية — آخر تقييم مجدول
};

// الحقول المعروفة التي تُبنى عليها الشروط (من 4-4 حصراً — لا حقول
// جديدة هنا)؛ والإجراءات المعروفة التي تنفذها القاعدة.
export const ALERT_RULE_FIELDS = ['license', 'confirm', 'pay'];
export const ALERT_RULE_ACTIONS = ['notify', 'task', 'dashboard'];
export const ALERT_RULE_FIELD_LABELS = {
  license: 'رخصة تنتهي خلال N يوماً',
  confirm: 'طلب بلا تأكيد أكثر من N يوماً',
  pay: 'كشف بصفوف غير مطابقة بعد N يوماً',
};
export const ALERT_RULE_ACTION_LABELS = {
  notify: 'نبّهني',
  task: 'أضف مهمة',
  dashboard: 'أظهر في لوحة التحكم',
};

// هل قواعد التنبيه بلا كود مفعّلة؟ (ins_ai_rules='1' — افتراضياً مغلق).
export function aiRulesEnabled(raw) {
  return raw === '1' || raw === 1 || raw === true;
}

// تطبيع قاعدة واحدة من أي مصدر خام؛ والفاسدة ترجع null (تُسقَط لا
// تُقيَّم). id نص غير فارغ (يولّده الغراء/الواجهة عند الإضافة)؛
// وdays عدد صحيح 0..3650 (نفس حدود 4-4)؛ وenabled افتراضياً true.
export function parseAlertRule(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (!ALERT_RULE_FIELDS.includes(raw.field)) return null;
  const days = parseAlertDays(raw.days, NaN);
  if (!Number.isFinite(days)) return null;
  if (!ALERT_RULE_ACTIONS.includes(raw.action)) return null;
  return {
    id: raw.id.trim(),
    field: raw.field,
    days,
    action: raw.action,
    enabled: raw.enabled !== false,
  };
}

// تطبيع مصفوفة قواعد من نص JSON أو مصفوفة خام؛ والفاسد يُسقَط،
// والمكرر بالمعرّف نفسه يُحفظ أوله فقط. لا يرمي أبداً.
export function parseAlertRules(raw) {
  let arr = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch (e) { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const r of arr) {
    const rule = parseAlertRule(r);
    if (!rule || seen.has(rule.id)) continue;
    seen.add(rule.id);
    out.push(rule);
  }
  return out;
}

// تسلسل القواعد المطبَّعة للحفظ في ins_alert_rules.
export function serializeAlertRules(rules) {
  return JSON.stringify(parseAlertRules(rules));
}

// وصف عربي لقاعدة واحدة — كما يظهر في قائمة الإعدادات.
export function ruleLabel(rule) {
  const r = parseAlertRule(rule);
  if (!r) return '';
  const field = ALERT_RULE_FIELD_LABELS[r.field].replace('N', String(r.days));
  return `إذا ${field} فـ ${ALERT_RULE_ACTION_LABELS[r.action]}`;
}

// ---------- تقييم القواعد ----------
// input: {cars, emps, pay, unmatchedByMonth} (نفس مدخل 4-4)؛
// وnowMs للساعة المحقونة (افتراضياً Date.now()).
// يعيد [{ruleId, field, action, count, matches}] — القواعد المفعّلة
// ذات مطابقة واحدة على الأقل فقط؛ والقاعدة المعطلة أو بلا مطابقة
// لا تظهر. المطابقات هي صفوف alerts.js نفسها (مرتبة كما هناك).
export function evaluateAlertRules(rules, input, nowMs) {
  const valid = parseAlertRules(rules).filter((r) => r.enabled);
  if (!valid.length) return [];
  const now = Number(nowMs) || Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const inp = input || {};
  const out = [];
  for (const rule of valid) {
    let matches = [];
    if (rule.field === 'license') matches = licenseAlerts(inp.cars, rule.days, today);
    else if (rule.field === 'confirm') matches = confirmAlerts(inp.emps, rule.days, today);
    else if (rule.field === 'pay') matches = payAlerts(inp.pay, inp.unmatchedByMonth, rule.days, today);
    if (matches.length) out.push({ ruleId: rule.id, field: rule.field, action: rule.action, count: matches.length, matches });
  }
  return out;
}

// معاينة قاعدة (مسودة أو معطلة) قبل التفعيل: تُقيَّم على البيانات
// الممرَّرة وتعيد {ok, rule, count, sample} — والعيّنة أول 3
// مطابقات فقط. المعاينة قراءة فقط: لا تفعّل القاعدة ولا تنبّه ولا
// تضيف مهمة. القاعدة الفاسدة تعيد {ok:false, reason}.
export function previewAlertRule(rule, input, nowMs) {
  const r = parseAlertRule(rule);
  if (!r) return { ok: false, reason: 'invalid-rule' };
  const res = evaluateAlertRules([{ ...r, enabled: true }], input, nowMs);
  const hit = res[0] || { count: 0, matches: [] };
  return { ok: true, rule: r, count: hit.count, sample: hit.matches.slice(0, 3) };
}

// ---------- مسارات الموافقة (ADR-046) ----------
// الأفعال المؤثرة — القائمة مغلقة: ما ليس فيها ليس فعلاً مؤثراً
// ولا يمر بالبوابة (التنبيه وإضافة المهمة وعرض لوحة التحكم ليست
// أفعالاً مؤثرة — فهي مخرجات القواعد نفسها).
export const IMPACTFUL_KINDS = ['delete-emp', 'edit-wage', 'bulk-edit', 'apply-recon-auto', 'send-report'];
export const IMPACTFUL_KIND_LABELS = {
  'delete-emp': 'حذف موظف',
  'edit-wage': 'تعديل أجر',
  'bulk-edit': 'تعديل جماعي',
  'apply-recon-auto': 'تطبيق مطابقة تلقائية',
  'send-report': 'إرسال تقرير',
};
// التأكيد الثاني (كتابة كلمة التأكيد) للحذف والتعديل الجماعي فقط.
export const SECOND_CONFIRM_KINDS = ['delete-emp', 'bulk-edit'];
export const APPROVAL_CONFIRM_WORD = 'تأكيد';

// تطبيع كلمة التأكيد الثانية قبل المقارنة (تخفيف 15.11.12):
// المستخدم لا يركز في همزة وتشكيل — فـ «تاكيد» (ألف عادية) و«تأكيد»
// (ألف بهمزة) و«تَأكِيد» (بالتشكيل) كلها كلمة واحدة. التطبيع يشيل
// التشكيل ويوحّد صور الهمزة (أ إ آ ← ا) و(ى ← ي، ة ← ه) ويشيل
// المسافات الزيادة. الأمان لا يضعف: لازم يكتب الكلمة قصداً —
// الترخية في الهمزة والتشكيل فقط، وكلمة غلط تُرفض.
export function normalizeConfirmWord(word) {
  if (typeof word !== 'string') return '';
  return word
    .replace(/[ًٌٍَُِّْٰ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}
export function matchesConfirmWord(word) {
  if (typeof word !== 'string') return false;
  const n = normalizeConfirmWord(word);
  return n !== '' && n === normalizeConfirmWord(APPROVAL_CONFIRM_WORD);
}

export function requiresSecondConfirm(kind) {
  return SECOND_CONFIRM_KINDS.includes(kind);
}

// بناء طلب موافقة من فعل مؤثر: action = {kind, target, targetLabel,
// changes: [{label, from, to}]} — وchanges هي المعاينة (ما الذي
// سيتغير بالضبط). الفعل بلا نوع معروف أو بلا هدف أو بلا تغييرات
// يرجع null — لا موافقة على فعل بلا معاينة.
export function buildApproval(action) {
  if (!action || typeof action !== 'object') return null;
  if (!IMPACTFUL_KINDS.includes(action.kind)) return null;
  if (typeof action.target !== 'string' || !action.target.trim()) return null;
  if (!Array.isArray(action.changes) || !action.changes.length) return null;
  const changes = [];
  for (const c of action.changes) {
    if (!c || typeof c.label !== 'string' || !c.label.trim()) return null;
    changes.push({ label: c.label.trim(), from: String(c.from ?? ''), to: String(c.to ?? '') });
  }
  const previewLines = changes.map((c) => `${c.label}: من «${c.from}» إلى «${c.to}»`);
  return {
    kind: action.kind,
    kindLabel: IMPACTFUL_KIND_LABELS[action.kind],
    target: action.target.trim(),
    targetLabel: typeof action.targetLabel === 'string' ? action.targetLabel : action.target.trim(),
    changes,
    previewLines,
    needsSecond: requiresSecondConfirm(action.kind),
  };
}

// البوابة: هل يصرّح هذا القرار بتنفيذ الفعل؟ decision =
// {verdict: 'approved'|'rejected', second?: string}.
// بلا قرار = 'needs-confirmation'؛ ومرفوض = 'rejected'؛ ومقبول بلا
// كلمة ثانية حيث تلزم = 'needs-second'. لا ترمي أبداً.
export function gateImpactful(approval, decision) {
  if (!approval || typeof approval !== 'object' || !IMPACTFUL_KINDS.includes(approval.kind)) {
    return { authorized: false, reason: 'invalid-kind' };
  }
  if (!decision || typeof decision !== 'object') return { authorized: false, reason: 'needs-confirmation' };
  if (decision.verdict === 'rejected') return { authorized: false, reason: 'rejected' };
  if (decision.verdict !== 'approved') return { authorized: false, reason: 'needs-confirmation' };
  if (approval.needsSecond && !matchesConfirmWord(decision.second)) {
    return { authorized: false, reason: 'needs-second' };
  }
  return { authorized: true, reason: 'ok' };
}

// التنفيذ عبر البوابة: بلا تصريح لا يُستدعى المنفِّذ أبداً (ولا
// مرة واحدة)؛ ومع التصريح يُستدعى مرة واحدة وتُعاد نتيجته.
// executor ليس دالة = {ok:false, reason:'no-executor'}.
export function executeImpactful(approval, decision, executor) {
  const gate = gateImpactful(approval, decision);
  if (!gate.authorized) return { ok: false, reason: gate.reason, executed: false };
  if (typeof executor !== 'function') return { ok: false, reason: 'no-executor', executed: false };
  const result = executor();
  return { ok: true, reason: 'ok', executed: true, result };
}

// تفاصيل عربية لقرار موافقة — كما تُسجَّل في سجل التدقيق عبر lg()
// (المسار نفسه الذي تسلكه قرارات طابور المراجعة في 4-3).
export function approvalLogDetail(approval, decision) {
  if (!approval || typeof approval !== 'object') return '';
  const verdict = decision && decision.verdict === 'approved' ? 'موافقة' : 'رفض';
  const second = approval.needsSecond ? (decision && matchesConfirmWord(decision.second) ? ' — تأكيد ثانٍ: نعم' : ' — تأكيد ثانٍ: لا') : '';
  return `${verdict} على ${approval.kindLabel || approval.kind} (${approval.targetLabel || approval.target})${second} — المعاينة: ${approval.previewLines ? approval.previewLines.join('؛ ') : ''}`;
}

// مدخل سجل تدقيق لقرار موافقة — يُلحق بسلسلة التجزئة عبر appendAudit
// (audit.js)؛ وresult يتبع قيد المخطط: 'ok' للمقبول و'denied' للمرفوض.
// بلا أرقام قومية ولا أسرار إطلاقاً: الهدف معرّف داخلي فقط.
export function approvalAuditEntry(approval, decision, atMs) {
  if (!approval || typeof approval !== 'object' || !IMPACTFUL_KINDS.includes(approval.kind)) return null;
  const approved = !!(decision && decision.verdict === 'approved');
  return {
    ts: Number(atMs) || Date.now(),
    action: 'approval',
    entity_type: approval.kind,
    entity_id: approval.target,
    before: JSON.stringify((approval.changes || []).map((c) => ({ label: c.label, from: c.from }))),
    after: JSON.stringify((approval.changes || []).map((c) => ({ label: c.label, to: c.to }))),
    meta: JSON.stringify({ verdict: approved ? 'approved' : 'rejected', second: !!approval.needsSecond }),
    result: approved ? 'ok' : 'denied',
  };
}
