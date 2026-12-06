// رسايل الهيئة (NOSI) — تحليل رسايل SMS من الهيئة القومية للتأمين
// الاجتماعي وتطبيق قواعدها على الموظفين.
// دوال نقية فوق سجلات الموظفين — بلا Node وبلا DOM وبلا localStorage
// وبلا شبكة — النواة نقية أو لا شيء (نفس نمط quality.js).
//
// القواعد (من المستخدم 2026-12-05):
//   «تم إضافة المؤمن عليه» → رسالة التأكيد «تم التأكيد»
//   الاستقالة «تم اكتمال الطلب» → رسالة التأكيد «تم التأكيد»
//   «قيد المراجعة» → رسالة التأكيد «بها مشكلة»
//   «تم الغاء الطلب» → كشف «طلبات ملغاة» (بلا تغيير في الموظف)
//   رقم طلب غير موجود في أمان → كشف «طلبات مش موجودة»
//     (برقم الطلب + تاريخ الطلب المكتوب في الرسالة نفسها، لا تاريخ الوصول)
//
// رسالة التأكيد هي inSt (دخول) / outSt (خروج) من CFS في rules.js.
// نوع الطلب (دخول/خروج) لا يُستنتج من نص الرسالة، بل من مطابقة رقم
// الطلب: لو طابق reqIn → دخول، ولو طابق reqOut → خروج.
// تاريخ الطلب في الكشوف = تاريخ YYYYMMDD اللي في رقم CS- نفسه.
//
// المعاينة قراءة فقط؛ والتطبيق يعيد حساب المعاينة نفسها أولاً ويرفض
// إن تغيرت البيانات تحته. التطبيق يكتب سجل عمليات «رسايل الهيئة»
// عبر الغراء (lg + save) — لا تعديل صامت أبداً.
// منع التكرار: مفتاح الرسالة reqNo|status|reqDate؛ رسالة سبق
// معالجتها تتخطَّى وتتسجل «متخطَّى».
import { CFS } from './rules.js';

export const NOSI_LOG_ACTION = 'رسايل الهيئة';
export const NOSI_CS_RE = /CS-(\d{8})-(\d{1,12})/;

// حالات الرسالة كما ترد من الهيئة (بعد التطبيع العربي).
export const NOSI_STATUS = {
  added: 'added', // «تم إضافة المؤمن عليه»
  completed: 'completed', // «تم اكتمال الطلب» (استقالة — أو أي طلب اكتمل)
  review: 'review', // «قيد المراجعة»
  cancelled: 'cancelled', // «تم الغاء الطلب»
};
export const NOSI_STATUS_AR = {
  added: 'تم إضافة المؤمن عليه',
  completed: 'تم اكتمال الطلب',
  review: 'قيد المراجعة',
  cancelled: 'تم الغاء الطلب',
};

// تطبيع عربي للمطابقة (نفس nm في quality.js): إزالة التشكيل،
// وتوحيد الألف والياء والتاء المربوطة — فيطابق «إلغاء» و«الغاء»،
// و«إضافة» و«اضافه»، بلا حساسية للهمزات.
export function normalizeAr(s) {
  return String(s || '')
    .replace(/[\s\u064B-\u065F]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

// ---------- تحليل رقم الطلب CS- ----------
function validCsDate(yyyymmdd) {
  if (!/^\d{8}$/.test(yyyymmdd)) return '';
  const y = +yyyymmdd.slice(0, 4);
  const m = +yyyymmdd.slice(4, 6);
  const d = +yyyymmdd.slice(6, 8);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}
export function parseCsNumber(text) {
  const m = NOSI_CS_RE.exec(String(text || ''));
  if (!m) return null;
  const reqDate = validCsDate(m[1]);
  if (!reqDate) return null;
  return { cs: `CS-${m[1]}-${m[2]}`, reqNo: String(m[2]), reqDate };
}

// ---------- كشف حالة الرسالة ----------
export function detectNosiStatus(text) {
  const n = normalizeAr(text);
  if (!n) return '';
  // الملغي أولاً (أخصّ)، ثم المضافة، ثم المكتمل، ثم قيد المراجعة.
  if (n.includes(normalizeAr('تم الغاء الطلب')) || n.includes(normalizeAr('تم إلغاء الطلب'))) return NOSI_STATUS.cancelled;
  if (n.includes(normalizeAr('تم إضافة المؤمن عليه'))) return NOSI_STATUS.added;
  if (n.includes(normalizeAr('تم اكتمال الطلب'))) return NOSI_STATUS.completed;
  if (n.includes(normalizeAr('قيد المراجعة'))) return NOSI_STATUS.review;
  return '';
}

// تحليل رسالة كاملة: رقم الطلب + تاريخ الطلب + الحالة.
// ok:false إن لم يوجد رقم CS- صالح (ليست رسالة هيئة قابلة للمعالجة).
export function parseNosiMessage(text) {
  const raw = String(text || '');
  const cs = parseCsNumber(raw);
  if (!cs) return { ok: false, error: 'لا يوجد رقم طلب (CS-) في الرسالة', raw };
  const status = detectNosiStatus(raw);
  return {
    ok: true, raw,
    cs: cs.cs, reqNo: cs.reqNo, reqDate: cs.reqDate,
    status, statusAr: status ? NOSI_STATUS_AR[status] : '',
  };
}

// ---------- مطابقة الموظف برقم الطلب ----------
const reqNoOf = (v) => String(v == null ? '' : v).trim();
function findEmpByReqNo(emps, reqNo) {
  const n = reqNoOf(reqNo);
  if (!n) return null;
  let inMatch = null;
  let outMatch = null;
  for (const e of emps || []) {
    if (!e) continue;
    if (!inMatch && reqNoOf(e.reqIn) === n) inMatch = e;
    if (!outMatch && reqNoOf(e.reqOut) === n) outMatch = e;
  }
  if (inMatch && outMatch) {
    // نفس الرقم في دخول موظف وخروج آخر (أو نفس الموظف) — غموض:
    // لا نخمّن، تُراجَع يدوياً.
    return { emp: null, kind: '', ambiguous: true, inMatch, outMatch };
  }
  if (inMatch) return { emp: inMatch, kind: 'in', ambiguous: false };
  if (outMatch) return { emp: outMatch, kind: 'out', ambiguous: false };
  return null;
}
const F = (kind) => (kind === 'out'
  ? { num: 'reqOut', date: 'reqOutDate', st: 'outSt', dt: 'outDt' }
  : { num: 'reqIn', date: 'reqInDate', st: 'inSt', dt: 'inDt' });
export const nosiConfirmValue = () => CFS[1]; // «تم التأكيد»
export const nosiProblemValue = () => CFS[2]; // «بها مشكلة»

// تصنيف رسالة محللة واحدة مقابل سجلات الموظفين.
// outcome: confirm | problem | cancelled | unknown | ambiguous | skipped | invalid
export function classifyNosiMessage(parsed, emps) {
  if (!parsed || !parsed.ok) return { outcome: 'invalid', error: (parsed && parsed.error) || 'رسالة غير صالحة' };
  const { reqNo, reqDate, status } = parsed;
  if (!status) return { outcome: 'skipped', reason: 'الحالة غير معروفة — تُراجَع يدوياً', reqNo, reqDate, status: '' };
  if (status === NOSI_STATUS.cancelled) {
    // الملغي كشف فقط — بلا تغيير في أي موظف.
    return { outcome: 'cancelled', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status] };
  }
  const m = findEmpByReqNo(emps, reqNo);
  if (m && m.ambiguous) {
    return { outcome: 'ambiguous', reason: 'رقم الطلب يطابق أكثر من موظف — يُراجَع يدوياً', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status] };
  }
  if (!m) {
    return { outcome: 'unknown', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status] };
  }
  const f = F(m.kind);
  const emp = m.emp;
  const from = String(emp[f.st] || '');
  if (status === NOSI_STATUS.added || status === NOSI_STATUS.completed) {
    return {
      outcome: 'confirm', kind: m.kind, empId: emp.id || '', empName: emp.name || '—',
      companyId: emp.cid || '', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status],
      field: f.st, dateField: f.dt, from, to: CFS[1],
    };
  }
  // review → «بها مشكلة»، ويمسح تاريخ التأكيد (الطلب غير مؤكَّد).
  return {
    outcome: 'problem', kind: m.kind, empId: emp.id || '', empName: emp.name || '—',
    companyId: emp.cid || '', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status],
    field: f.st, dateField: f.dt, from, to: CFS[2],
  };
}

// ---------- مخزن رسايل الهيئة (S.nosi) ----------
export function ensureNosiStore(store) {
  const s = (store && typeof store === 'object') ? store : {};
  if (!Array.isArray(s.cancelled)) s.cancelled = [];
  if (!Array.isArray(s.unknown)) s.unknown = [];
  if (!Array.isArray(s.processed)) s.processed = [];
  return s;
}
export function nosiLists(store) {
  const s = ensureNosiStore(store);
  return { cancelled: s.cancelled, unknown: s.unknown, processed: s.processed };
}
const msgKey = (reqNo, status, reqDate) => `${String(reqNo || '')}|${String(status || '')}|${String(reqDate || '')}`;
const processedKeys = (store) => new Set(ensureNosiStore(store).processed.map((p) => String(p && p.key || '')));

// ---------- المعاينة (قراءة فقط) ----------
// messages: [{ text, at?, sender?, id? }] — at = تاريخ الوصول (للعرض
// فقط؛ تاريخ الطلب يُؤخذ من CS- نفسه). تُعالَج بالترتيب المعطى؛
// والـ backfill يمررها من الأقدم للأحدث فيكسب الأحدث لنفس الطلب.
// selectedEmpIds: قائمة اختيار الموظفين (نمط C16)؛ بلا قائمة = الكل.
export function previewNosiMessages(emps, messages, store, selectedEmpIds) {
  const s = ensureNosiStore(store);
  const done = processedKeys(s);
  const sel = Array.isArray(selectedEmpIds) ? new Set(selectedEmpIds.map(String)) : null;
  const changes = [];
  const ops = [];
  const cancelled = [];
  const unknown = [];
  const skipped = [];
  const seenInBatch = new Set();
  // تسلسل from لنفس الموظف+الحقل داخل الدفعة: رسالتان لنفس الموظف
  // (مثال: «قيد المراجعة» ثم «تم إضافة») تُطبَّقان بالترتيب،
  // فـ from الثانية = to الأولى — وإلا رفض فحص الصلاحية لحظة
  // التطبيق العملية الثانية.
  const expectedByEmpField = new Map();
  let confirmCount = 0;
  let problemCount = 0;
  for (const m of messages || []) {
    const text = (m && typeof m.text === 'string') ? m.text : String((m && m.raw) || '');
    const at = (m && m.at) || '';
    const parsed = parseNosiMessage(text);
    if (!parsed.ok) { skipped.push({ reqNo: '', reason: parsed.error, at }); continue; }
    const key = msgKey(parsed.reqNo, parsed.status, parsed.reqDate);
    if (done.has(key)) { skipped.push({ reqNo: parsed.reqNo, reqDate: parsed.reqDate, statusAr: parsed.statusAr, reason: 'سبق معالجتها', at }); continue; }
    if (seenInBatch.has(key)) { skipped.push({ reqNo: parsed.reqNo, reqDate: parsed.reqDate, statusAr: parsed.statusAr, reason: 'مكررة في نفس الدفعة', at }); continue; }
    seenInBatch.add(key);
    const c = classifyNosiMessage(parsed, emps);
    if (c.outcome === 'confirm' || c.outcome === 'problem') {
      const fkey = `${c.empId}|${c.field}`;
      const fromChained = expectedByEmpField.has(fkey) ? expectedByEmpField.get(fkey) : c.from;
      expectedByEmpField.set(fkey, c.to);
      // تغيير شكلي: القيمة الحالية نفسها (مثال: «تم التأكيد» ← «تم التأكيد») —
      // يُتخطى في المعاينة ولا يظهر كتغيير (درس 15.11.12: رسالة ريهام
      // 18119827 اتأكدت يدوياً فكانت تظهر كتغيير وهمي في كل فحص).
      if (String(fromChained || '') === String(c.to || '')) {
        skipped.push({ reqNo: c.reqNo, reqDate: c.reqDate, statusAr: c.statusAr, reason: 'الحالة الحالية نفسها — لا تغيير', at });
        continue;
      }
      const picked = !sel || sel.has(String(c.empId));
      const ch = {
        label: c.empName + (c.kind === 'out' ? ' (استقالة)' : ''),
        from: fromChained || '—', to: c.to, empId: c.empId, reqNo: c.reqNo, reqDate: c.reqDate,
        msgStatus: c.statusAr, kind: c.kind, picked,
      };
      changes.push(ch);
      if (picked) {
        ops.push({ kind: c.outcome, empId: c.empId, field: c.field, dateField: c.dateField, from: fromChained, to: c.to, reqNo: c.reqNo, reqDate: c.reqDate, status: c.status, msgKey: key, at });
        if (c.outcome === 'confirm') confirmCount++;
        else problemCount++;
      } else {
        skipped.push({ reqNo: c.reqNo, reqDate: c.reqDate, statusAr: c.statusAr, reason: 'ألغيت من القائمة', at });
      }
    } else if (c.outcome === 'cancelled') {
      cancelled.push({ reqNo: c.reqNo, reqDate: c.reqDate, statusAr: c.statusAr, at });
      ops.push({ kind: 'cancelled', reqNo: c.reqNo, reqDate: c.reqDate, status: c.status, msgKey: key, at });
    } else if (c.outcome === 'unknown') {
      unknown.push({ reqNo: c.reqNo, reqDate: c.reqDate, statusAr: c.statusAr, at });
      ops.push({ kind: 'unknown', reqNo: c.reqNo, reqDate: c.reqDate, status: c.status, msgKey: key, at });
    } else {
      skipped.push({ reqNo: c.reqNo || '', reqDate: c.reqDate || '', statusAr: c.statusAr || '', reason: c.reason || c.error || 'تُخطَّى', at });
    }
  }
  const empUpdates = confirmCount + problemCount;
  if (!empUpdates && !cancelled.length && !unknown.length) {
    return {
      ok: false, error: skipped.length ? 'لا توجد رسائل قابلة للتطبيق في هذه الدفعة' : 'لا توجد رسائل هيئة في هذه الدفعة',
      changes, cancelled, unknown, skipped, ops: [],
    };
  }
  const parts = [];
  if (confirmCount) parts.push(`تأكيد ${confirmCount} موظفاً`);
  if (problemCount) parts.push(`«بها مشكلة» لـ ${problemCount} موظفاً`);
  if (cancelled.length) parts.push(`${cancelled.length} طلب ملغي في الكشف`);
  if (unknown.length) parts.push(`${unknown.length} طلب غير موجود في الكشف`);
  if (skipped.length) parts.push(`${skipped.length} رسالة متخطَّاة`);
  return {
    ok: true, title: 'رسايل الهيئة',
    summary: `معالجة رسايل الهيئة: ${parts.join('، ')}.`,
    count: empUpdates, confirmCount, problemCount,
    cancelledCount: cancelled.length, unknownCount: unknown.length, skippedCount: skipped.length,
    changes, cancelled, unknown, skipped, ops,
  };
}

// ---------- التطبيق ----------
// يعيد حساب المعاينة نفسها أولاً ويرفض إن تغيرت البيانات تحته
// (نفس نمط C13/C16). يكتب في الموظفين وفي مخزن nosi الممرر.
// today: تاريخ اليوم YYYY-MM-DD (يمرره الغراء؛ لا يُحسب هنا افتراضياً
// إلا عند غيابه).
export function nosiLogToken(kind, key) {
  return `[nosi|${kind}|${key}]`;
}
export function applyNosiMessages(emps, store, messages, opts = {}) {
  const s = ensureNosiStore(store);
  const today = String(opts.today || new Date().toISOString().slice(0, 10));
  const pv = previewNosiMessages(emps, messages, s, opts.selectedEmpIds);
  if (!pv.ok) return pv;
  const findEmp = (id) => (emps || []).find((e) => e && String(e.id) === String(id)) || null;
  let applied = 0;
  let cancelledN = 0;
  let unknownN = 0;
  const appliedKeys = [];
  for (const op of pv.ops) {
    if (op.kind === 'confirm' || op.kind === 'problem') {
      const emp = findEmp(op.empId);
      if (!emp) continue;
      // إعادة التحقق لحظة التطبيق: لا تطبيق على بيانات تغيرت تحت المعاينة.
      if (String(emp[op.field] || '') !== String(op.from || '')) continue;
      emp[op.field] = op.to;
      emp[op.dateField] = op.kind === 'confirm' ? today : '';
      applied++;
      appliedKeys.push({ key: op.msgKey, reqNo: op.reqNo, status: op.status, reqDate: op.reqDate, at: today, empId: op.empId, outcome: op.kind });
    } else if (op.kind === 'cancelled') {
      if (!s.cancelled.some((x) => x && msgKey(x.reqNo, 'cancelled', x.reqDate) === op.msgKey)) {
        s.cancelled.push({ reqNo: op.reqNo, reqDate: op.reqDate, statusAr: NOSI_STATUS_AR.cancelled, at: op.at || today });
      }
      cancelledN++;
      appliedKeys.push({ key: op.msgKey, reqNo: op.reqNo, status: op.status, reqDate: op.reqDate, at: today, empId: '', outcome: 'cancelled' });
    } else if (op.kind === 'unknown') {
      if (!s.unknown.some((x) => x && msgKey(x.reqNo, x.status || '', x.reqDate) === op.msgKey)) {
        s.unknown.push({ reqNo: op.reqNo, reqDate: op.reqDate, status: op.status, statusAr: op.status ? NOSI_STATUS_AR[op.status] : '', at: op.at || today });
      }
      unknownN++;
      appliedKeys.push({ key: op.msgKey, reqNo: op.reqNo, status: op.status, reqDate: op.reqDate, at: today, empId: '', outcome: 'unknown' });
    }
  }
  // سجل منع التكرار: يُسجَّل فقط ما طُبِّق فعلاً.
  for (const p of appliedKeys) {
    if (!s.processed.some((x) => x && String(x.key || '') === p.key)) s.processed.push(p);
  }
  if (!applied && !cancelledN && !unknownN) {
    return { ok: false, error: 'انتهت صلاحية المعاينة — تغيّرت البيانات تحتها' };
  }
  const bits = [];
  if (applied) bits.push(`حُدِّثت رسالة التأكيد لـ ${applied} موظفاً`);
  if (cancelledN) bits.push(`أُضيف ${cancelledN} طلباً ملغياً إلى الكشف`);
  if (unknownN) bits.push(`أُضيف ${unknownN} طلباً غير موجود إلى الكشف`);
  const detail = `رسايل الهيئة: ${bits.join('، ')}. ${nosiLogToken('bulk', `a${applied}c${cancelledN}u${unknownN}`)}`;
  return {
    ok: true, title: 'رسايل الهيئة', applied, count: applied,
    cancelled: cancelledN, unknown: unknownN,
    log: { action: NOSI_LOG_ACTION, detail, eid: '' },
  };
}

// ---------- تحليل رسالة واحدة للعرض (خانة اللصق) ----------
// يرجع نفس تصنيف المعاينة لرسالة واحدة، بلا تطبيق.
export function inspectNosiMessage(text, emps, store) {
  const parsed = parseNosiMessage(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const s = ensureNosiStore(store);
  const key = msgKey(parsed.reqNo, parsed.status, parsed.reqDate);
  if (processedKeys(s).has(key)) {
    return { ok: true, already: true, reqNo: parsed.reqNo, reqDate: parsed.reqDate, statusAr: parsed.statusAr, note: 'سبق معالجة هذه الرسالة' };
  }
  const c = classifyNosiMessage(parsed, emps);
  return { ok: true, already: false, ...c };
}
