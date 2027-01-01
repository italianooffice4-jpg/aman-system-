// رسايل الهيئة (NOSI) — تحليل رسايل SMS من الهيئة القومية للتأمين
// الاجتماعي وتطبيق قواعدها على الموظفين.
// دوال نقية فوق سجلات الموظفين — بلا Node وبلا DOM وبلا localStorage
// وبلا شبكة — النواة نقية أو لا شيء (نفس نمط quality.js).
//
// القواعد (من المستخدم 2026-12-05):
//   «تم إضافة المؤمن عليه» → رسالة التأكيد «تم التأكيد»
//   الاستقالة «تم اكتمال الطلب» → رسالة التأكيد «تم التأكيد»
//   «قيد المراجعة» → رسالة التأكيد «بها مشكلة»
//   صيغة غير مفهومة وفيها رقم CS- → رسالة التأكيد «غير مفهوم»
//     (CFS[3]) على طلب الموظف المرتبط، ويمسح تاريخ التأكيد؛
//     بلا موظف → كشف «غير موجودة» بحالة «غير مفهوم»، وغامض →
//     كشف «تحتاج مراجعة» كالمعتاد. لا تُتجاهل أبداً.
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
  ununderstood: 'ununderstood', // رقم CS- موجود والصيغة غير مفهومة
};
export const NOSI_STATUS_AR = {
  added: 'تم إضافة المؤمن عليه',
  completed: 'تم اكتمال الطلب',
  review: 'قيد المراجعة',
  cancelled: 'تم الغاء الطلب',
  ununderstood: 'غير مفهوم',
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
// رقم CS- موجود والصيغة غير معروفة (detectNosiStatus فارغة) ←
// status = ununderstood: الرسالة تُعالَج وتُعلَّم «غير مفهوم» على
// طلب الموظف المرتبط بدل تجاهلها كـ «متخطَّاة».
export function parseNosiMessage(text) {
  const raw = String(text || '');
  const cs = parseCsNumber(raw);
  if (!cs) return { ok: false, error: 'لا يوجد رقم طلب (CS-) في الرسالة', raw };
  const status = detectNosiStatus(raw) || NOSI_STATUS.ununderstood;
  return {
    ok: true, raw,
    cs: cs.cs, reqNo: cs.reqNo, reqDate: cs.reqDate,
    status, statusAr: NOSI_STATUS_AR[status] || '',
  };
}

// ---------- مطابقة الموظف برقم الطلب ----------
const reqNoOf = (v) => String(v == null ? '' : v).trim();
// حل نوع الطلب (دخول/خروج) لموظف واحد عنده الرقم في الخانتين:
// (أ) تاريخ CS مقابل reqInDate/reqOutDate — اللي يطابق هو النوع؛
// (ب) حالة الموظف (نشط ← دخول، مستقيل ← خروج)؛
// (ج) حالة الرسالة (added ← دخول، completed ← خروج).
// '' = لسه غامض.
function resolveSameEmpKind(emp, reqDate, status) {
  const inD = String((emp && emp.reqInDate) || '').trim();
  const outD = String((emp && emp.reqOutDate) || '').trim();
  const rd = String(reqDate || '').trim();
  if (rd) {
    const inOk = inD === rd;
    const outOk = outD === rd;
    if (inOk && !outOk) return 'in';
    if (outOk && !inOk) return 'out';
  }
  if (emp && emp.status === 'active') return 'in';
  if (emp && emp.status === 'resigned') return 'out';
  if (status === NOSI_STATUS.added) return 'in';
  if (status === NOSI_STATUS.completed) return 'out';
  return '';
}

// مطابقة الموظف برقم الطلب — بإلغاء التكرار حسب الموظف.
// (15.11.14: المطابقة القديمة كانت تعدّ السجلات لا الموظفين: موظف
// واحد عنده الرقم في reqIn وreqOut مع بعض كان يطلع مطابقتين
// فيتعلم «لأكثر من موظف» — فظهر ~100 مكرر كاذب. الآن المطابقات
// تتجمع حسب الموظف نفسه؛ ولو كلها لنفس الموظف فهي مطابقة واحدة،
// ويُحل نوعها (دخول/خروج) بقواعد resolveSameEmpKind. المكرر
// الحقيقي بس هو نفس الرقم عند موظفين مختلفين فعلاً.)
function findEmpByReqNo(emps, reqNo, opts = {}) {
  const n = reqNoOf(reqNo);
  if (!n) return null;
  const matches = [];
  for (const e of emps || []) {
    if (!e) continue;
    if (reqNoOf(e.reqIn) === n) matches.push({ emp: e, kind: 'in' });
    if (reqNoOf(e.reqOut) === n) matches.push({ emp: e, kind: 'out' });
  }
  if (!matches.length) return null;
  // تجميع حسب الموظف نفسه (مرجع الكائن — أدق من المعرّف).
  const byEmp = new Map();
  for (const m of matches) {
    if (!byEmp.has(m.emp)) byEmp.set(m.emp, []);
    byEmp.get(m.emp).push(m);
  }
  if (byEmp.size === 1) {
    const list = [...byEmp.values()][0];
    const emp = list[0].emp;
    if (list.length === 1) return { emp, kind: list[0].kind, ambiguous: false };
    const kind = resolveSameEmpKind(emp, opts.reqDate, opts.status);
    if (kind) return { emp, kind, ambiguous: false };
    return {
      emp: null, kind: '', ambiguous: true, reason: 'same-emp',
      employees: list.map((m) => ({ empId: m.emp.id || '', name: m.emp.name || '', code: m.emp.code || '', kind: m.kind })),
    };
  }
  return {
    emp: null, kind: '', ambiguous: true, reason: 'multi-emp',
    employees: matches.map((m) => ({ empId: m.emp.id || '', name: m.emp.name || '', code: m.emp.code || '', kind: m.kind })),
  };
}
const F = (kind) => (kind === 'out'
  ? { num: 'reqOut', date: 'reqOutDate', st: 'outSt', dt: 'outDt' }
  : { num: 'reqIn', date: 'reqInDate', st: 'inSt', dt: 'inDt' });
export const nosiConfirmValue = () => CFS[1]; // «تم التأكيد»
export const nosiProblemValue = () => CFS[2]; // «بها مشكلة»
export const nosiUnunderstoodValue = () => CFS[3]; // «غير مفهوم»

// تصنيف رسالة محللة واحدة مقابل سجلات الموظفين.
// outcome: confirm | problem | ununderstood | cancelled | unknown |
//          ambiguous | invalid
// status فارغة (مُحلِّل قديم) تُعامل كـ ununderstood لا كمتخطَّاة.
export function classifyNosiMessage(parsed, emps) {
  if (!parsed || !parsed.ok) return { outcome: 'invalid', error: (parsed && parsed.error) || 'رسالة غير صالحة' };
  const { reqNo, reqDate } = parsed;
  const status = parsed.status || NOSI_STATUS.ununderstood;
  if (status === NOSI_STATUS.cancelled) {
    // الملغي كشف فقط — بلا تغيير في أي موظف.
    return { outcome: 'cancelled', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status] };
  }
  const m = findEmpByReqNo(emps, reqNo, { reqDate, status });
  if (m && m.ambiguous) {
    const reason = m.reason === 'same-emp'
      ? 'رقم الطلب في دخول وخروج نفس الموظف — النوع غير محسوم'
      : 'رقم الطلب يطابق أكثر من موظف';
    return { outcome: 'ambiguous', reason, reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status], employees: m.employees || [] };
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
  // review → «بها مشكلة»؛ ununderstood → «غير مفهوم» (CFS[3]).
  // كلاهما يمسح تاريخ التأكيد (الطلب غير مؤكَّد).
  const un = status === NOSI_STATUS.ununderstood;
  return {
    outcome: un ? 'ununderstood' : 'problem', kind: m.kind, empId: emp.id || '', empName: emp.name || '—',
    companyId: emp.cid || '', reqNo, reqDate, status, statusAr: NOSI_STATUS_AR[status],
    field: f.st, dateField: f.dt, from, to: un ? CFS[3] : CFS[2],
  };
}

// ---------- مخزن رسايل الهيئة (S.nosi) ----------
export function ensureNosiStore(store) {
  const s = (store && typeof store === 'object') ? store : {};
  if (!Array.isArray(s.cancelled)) s.cancelled = [];
  if (!Array.isArray(s.unknown)) s.unknown = [];
  if (!Array.isArray(s.processed)) s.processed = [];
  // (15.11.14) قايمة دائمة للأرقام الغامضة: أي رسالة مينفعش تتطبق
  // بشكل قاطع (مكرر حقيقي أو دخول/خروج غير محسوم) بتتسجل هنا
  // وتفضل ظاهرة في الشاشة عبر الجلسات — لحد ما رقمها يطابق طلب
  // دخول/خروج موظف فتتنقى تلقائياً (pruneNosiReview).
  if (!Array.isArray(s.ambiguous)) s.ambiguous = [];
  return s;
}
export function nosiLists(store) {
  const s = ensureNosiStore(store);
  return { cancelled: s.cancelled, unknown: s.unknown, processed: s.processed, ambiguous: s.ambiguous };
}
// تنقية كشوف المراجعة: عنصر unknown رقمه بقى موجود عند موظف
// (reqIn أو reqOut — مطابقة دخول وخروج معاً، بتجاهل الفراغات)
// يُحذف تلقائياً: الرقم اتضاف لموظف خلاص فمفيش داعي يفضل في
// بطاقة «مش موجودة» (عيب المستخدم: أضاف الرقم لموظف وبقي في
// البطاقة). وعنصر ambiguous يُحذف فقط لو المطابقة بقت محسومة
// لموظف واحد ونوع واحد — الغامض الحقيقي (نفس الرقم عند أكثر من
// موظف، أو دخول وخروج نفس الموظف بلا حسم) يفضل ظاهراً للمراجعة
// ولا يختفي لمجرد إنه يطابق موظفاً. cancelled وprocessed لا
// يُمسّان أبداً. يرجع عدد المحذوف وأرقامه (لكل قائمة وللكل).
export function pruneNosiReview(emps, store) {
  const s = ensureNosiStore(store);
  const known = new Set();
  for (const e of emps || []) {
    if (!e) continue;
    const i = reqNoOf(e.reqIn);
    const o = reqNoOf(e.reqOut);
    if (i) known.add(i);
    if (o) known.add(o);
  }
  const reqNos = [];
  const ambBefore = s.ambiguous.length;
  const unkBefore = s.unknown.length;
  if (known.size) {
    s.ambiguous = s.ambiguous.filter((x) => {
      const n = reqNoOf(x && x.reqNo);
      if (!n || !known.has(n)) return true;
      const m = findEmpByReqNo(emps, n, { reqDate: (x && x.reqDate) || '', status: (x && x.status) || '' });
      if (m && !m.ambiguous) { reqNos.push(n); return false; }
      return true;
    });
    s.unknown = s.unknown.filter((x) => {
      const n = reqNoOf(x && x.reqNo);
      if (n && known.has(n)) { reqNos.push(n); return false; }
      return true;
    });
  }
  const ambiguousRemoved = ambBefore - s.ambiguous.length;
  const unknownRemoved = unkBefore - s.unknown.length;
  return { removed: ambiguousRemoved + unknownRemoved, ambiguousRemoved, unknownRemoved, reqNos };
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
  const ambiguous = [];
  const skipped = [];
  const seenInBatch = new Set();
  // تسلسل from لنفس الموظف+الحقل داخل الدفعة: رسالتان لنفس الموظف
  // (مثال: «قيد المراجعة» ثم «تم إضافة») تُطبَّقان بالترتيب،
  // فـ from الثانية = to الأولى — وإلا رفض فحص الصلاحية لحظة
  // التطبيق العملية الثانية.
  const expectedByEmpField = new Map();
  let confirmCount = 0;
  let problemCount = 0;
  let ununderstoodCount = 0;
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
    if (c.outcome === 'confirm' || c.outcome === 'problem' || c.outcome === 'ununderstood') {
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
        else if (c.outcome === 'ununderstood') ununderstoodCount++;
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
    } else if (c.outcome === 'ambiguous') {
      // (15.11.14) الغامض مش «متخطَّى» يضيع: بيتسجل في قايمة دائمة
      // (S.nosi.ambiguous) عند التطبيق — وبيظهر في المعاينة هنا.
      ambiguous.push({ reqNo: c.reqNo, reqDate: c.reqDate, status: c.status, statusAr: c.statusAr, reason: c.reason, employees: c.employees || [], at });
      ops.push({ kind: 'ambiguous', reqNo: c.reqNo, reqDate: c.reqDate, status: c.status, msgKey: key, at, reason: c.reason, employees: c.employees || [] });
    } else {
      skipped.push({ reqNo: c.reqNo || '', reqDate: c.reqDate || '', statusAr: c.statusAr || '', reason: c.reason || c.error || 'تُخطَّى', at });
    }
  }
  const empUpdates = confirmCount + problemCount + ununderstoodCount;
  if (!empUpdates && !cancelled.length && !unknown.length && !ambiguous.length) {
    return {
      ok: false, error: skipped.length ? 'لا توجد رسائل قابلة للتطبيق في هذه الدفعة' : 'لا توجد رسائل هيئة في هذه الدفعة',
      changes, cancelled, unknown, ambiguous, skipped, ops: [],
    };
  }
  const parts = [];
  if (confirmCount) parts.push(`تأكيد ${confirmCount} موظفاً`);
  if (problemCount) parts.push(`«بها مشكلة» لـ ${problemCount} موظفاً`);
  if (ununderstoodCount) parts.push(`«غير مفهوم» لـ ${ununderstoodCount} موظفاً`);
  if (cancelled.length) parts.push(`${cancelled.length} طلب ملغي في الكشف`);
  if (unknown.length) parts.push(`${unknown.length} طلب غير موجود في الكشف`);
  if (ambiguous.length) parts.push(`${ambiguous.length} رقم يحتاج مراجعة`);
  if (skipped.length) parts.push(`${skipped.length} رسالة متخطَّاة`);
  return {
    ok: true, title: 'رسايل الهيئة',
    summary: `معالجة رسايل الهيئة: ${parts.join('، ')}.`,
    count: empUpdates, confirmCount, problemCount, ununderstoodCount,
    cancelledCount: cancelled.length, unknownCount: unknown.length, ambiguousCount: ambiguous.length, skippedCount: skipped.length,
    changes, cancelled, unknown, ambiguous, skipped, ops,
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
  let ununderstoodN = 0;
  let cancelledN = 0;
  let unknownN = 0;
  let ambiguousN = 0;
  const appliedKeys = [];
  for (const op of pv.ops) {
    if (op.kind === 'confirm' || op.kind === 'problem' || op.kind === 'ununderstood') {
      const emp = findEmp(op.empId);
      if (!emp) continue;
      // إعادة التحقق لحظة التطبيق: لا تطبيق على بيانات تغيرت تحت المعاينة.
      if (String(emp[op.field] || '') !== String(op.from || '')) continue;
      emp[op.field] = op.to;
      // «غير مفهوم» مثل «بها مشكلة»: يمسح تاريخ التأكيد.
      emp[op.dateField] = op.kind === 'confirm' ? today : '';
      applied++;
      if (op.kind === 'ununderstood') ununderstoodN++;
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
    } else if (op.kind === 'ambiguous') {
      // (15.11.14) الغامض بيتسجل في قايمة دائمة: التطبيق اللي بعده
      // لتصحيحات تانية مش بيمسحه، وإعادة الفحص مش بتكرره — والحذف
      // الوحيد تنقية pruneNosiReview لما الرقم يطابق طلب موظف.
      // (منع التكرار بمفتاح الرسالة — وبيتسجل processed عشان الفحص
      // اللي بعده يتخطاه كـ «سبق معالجتها» بدل ما يظهر متخطَّى كل مرة).
      if (!s.ambiguous.some((x) => x && msgKey(x.reqNo, x.status || '', x.reqDate) === op.msgKey)) {
        s.ambiguous.push({ reqNo: op.reqNo, reqDate: op.reqDate, status: op.status, statusAr: op.status ? NOSI_STATUS_AR[op.status] : '', at: op.at || today, reason: op.reason || '', employees: op.employees || [] });
      }
      ambiguousN++;
      appliedKeys.push({ key: op.msgKey, reqNo: op.reqNo, status: op.status, reqDate: op.reqDate, at: today, empId: '', outcome: 'ambiguous' });
    }
  }
  // سجل منع التكرار: يُسجَّل فقط ما طُبِّق فعلاً.
  for (const p of appliedKeys) {
    if (!s.processed.some((x) => x && String(x.key || '') === p.key)) s.processed.push(p);
  }
  // تنقية فورية: أي رقم مراجعة/غير موجود بقى عند موظف يتشال من
  // الكشوف في نفس التطبيق (الغراء بيحفظ عند نجاح التطبيق).
  const pruned = pruneNosiReview(emps, s);
  if (!applied && !cancelledN && !unknownN && !ambiguousN && !pruned.removed) {
    return { ok: false, error: 'انتهت صلاحية المعاينة — تغيّرت البيانات تحتها' };
  }
  const bits = [];
  if (applied) bits.push(`حُدِّثت رسالة التأكيد لـ ${applied} موظفاً`);
  if (ununderstoodN) bits.push(`منها ${ununderstoodN} «غير مفهوم»`);
  if (cancelledN) bits.push(`أُضيف ${cancelledN} طلباً ملغياً إلى الكشف`);
  if (unknownN) bits.push(`أُضيف ${unknownN} طلباً غير موجود إلى الكشف`);
  if (ambiguousN) bits.push(`سُجِّل ${ambiguousN} رقماً يحتاج مراجعة`);
  if (pruned.removed) bits.push(`حُذف ${pruned.removed} رقماً من كشوف المراجعة لمطابقته طلب موظف`);
  const detail = `رسايل الهيئة: ${bits.join('، ')}. ${nosiLogToken('bulk', `a${applied}c${cancelledN}u${unknownN}`)}`;
  return {
    ok: true, title: 'رسايل الهيئة', applied, count: applied, ununderstood: ununderstoodN,
    cancelled: cancelledN, unknown: unknownN, ambiguous: ambiguousN,
    pruned: pruned.removed, prunedReqNos: pruned.reqNos,
    log: { action: NOSI_LOG_ACTION, detail, eid: '' },
  };
}

// ---------- إعادة معالجة الغامضة ----------
// بعد تصحيح البيانات (مثال: إزالة رقم طلب مكرر من موظف) تُعاد
// معالجة عناصر S.nosi.ambiguous: تُزال مفاتيح processed الخاصة
// بها (وإلا تخطّاها التطبيق كـ «سبق معالجتها»)، ويُركَّب نص رسالة
// من reqNo/status/reqDate (أو statusAr) ويُمرَّر لـ applyNosiMessages
// مروراً واحداً على لقطة من القائمة — بلا حلقة وبلا استدعاء ذاتي،
// فما ظل غامضاً يبقى في القائمة (ويُسجَّل processed من جديد فلا
// يتكرر في كل فحص) وما حُسم (تأكيد/مشكلة/غير مفهوم/غير موجود/
// ملغي) يُزال منها. إن فشل التطبيق كله تُستعاد مفاتيح processed
// المزالة فلا تضيع حالة «سبق معالجتها».
// يرجع { ok, reprocessed, resolved, remaining, skippedItems,
//         removedKeys, apply } — apply نتيجة applyNosiMessages أو null.
export function reprocessAmbiguous(emps, store, opts = {}) {
  const s = ensureNosiStore(store);
  // تنقية أولاً: اللي رقمه بقى عند موظف يتشال من ambiguous/unknown
  // مباشرة، واللي يفضل (مش عند أي موظف) هو اللي يتعاد معالجته.
  const pruned = pruneNosiReview(emps, s);
  const items = s.ambiguous.slice(); // لقطة — التطبيق قد يضيف للقائمة
  if (!items.length) {
    return { ok: true, reprocessed: 0, resolved: 0, remaining: 0, skippedItems: 0, removedKeys: 0, pruned: pruned.removed, prunedReqNos: pruned.reqNos, apply: null };
  }
  const seen = new Set();
  const targets = []; // { item, key, text }
  let skippedItems = 0;
  for (const item of items) {
    const reqNo = reqNoOf(item && item.reqNo);
    const reqDate = String((item && item.reqDate) || '').trim();
    const status = String((item && item.status) || '');
    const key = msgKey(reqNo, status, reqDate);
    // بلا رقم/تاريخ صالح لا يمكن تركيب CS- — يبقى العنصر كما هو.
    if (!reqNo || !/^\d{4}-\d{2}-\d{2}$/.test(reqDate) || seen.has(key)) { skippedItems++; continue; }
    seen.add(key);
    const phrase = NOSI_STATUS_AR[status] || String((item && item.statusAr) || '');
    targets.push({ item, key, status, text: `CS-${reqDate.replace(/-/g, '')}-${reqNo}${phrase ? ' ' + phrase : ''}` });
  }
  if (!targets.length) {
    return { ok: true, reprocessed: 0, resolved: 0, remaining: s.ambiguous.length, skippedItems, removedKeys: 0, pruned: pruned.removed, prunedReqNos: pruned.reqNos, apply: null };
  }
  const targetKeys = new Set(targets.map((t) => t.key));
  const removed = [];
  s.processed = s.processed.filter((p) => {
    const hit = p && (targetKeys.has(String(p.key || ''))
      || (p.outcome === 'ambiguous' && targets.some((t) => String(p.reqNo || '') === reqNoOf(t.item.reqNo) && String(p.reqDate || '') === String(t.item.reqDate || ''))));
    if (hit) removed.push(p);
    return !hit;
  });
  const messages = targets.map((t) => ({ text: t.text, at: (t.item && t.item.at) || '' }));
  const apply = applyNosiMessages(emps, s, messages, opts);
  if (!apply.ok) {
    // لا شيء طُبِّق — استعد مفاتيح منع التكرار كما كانت.
    for (const p of removed) {
      if (!s.processed.some((x) => x && String(x.key || '') === String(p.key || ''))) s.processed.push(p);
    }
    return { ok: false, error: apply.error || 'تعذرت إعادة المعالجة', reprocessed: targets.length, resolved: 0, remaining: s.ambiguous.length, skippedItems, removedKeys: 0, pruned: pruned.removed, prunedReqNos: pruned.reqNos, apply };
  }
  // الحسم = processed جديد لنفس المفتاح بنتيجة غير ambiguous
  // (أو بمفتاح الحالة الفعلية إن اختلفت عن المخزنة، مثال status
  // فارغة قديمة صارت ununderstood عند التركيب).
  const doneByKey = new Map(s.processed.map((p) => [String((p && p.key) || ''), p]));
  const resolvedItems = new Set();
  for (const t of targets) {
    const effStatus = t.status || NOSI_STATUS.ununderstood;
    const p = doneByKey.get(t.key) || doneByKey.get(msgKey(reqNoOf(t.item.reqNo), effStatus, t.item.reqDate));
    if (p && p.outcome && p.outcome !== 'ambiguous') resolvedItems.add(t.item);
  }
  if (resolvedItems.size) s.ambiguous = s.ambiguous.filter((x) => !resolvedItems.has(x));
  return {
    ok: true, reprocessed: targets.length, resolved: resolvedItems.size,
    remaining: s.ambiguous.length, skippedItems, removedKeys: removed.length,
    pruned: pruned.removed + ((apply && apply.pruned) || 0),
    prunedReqNos: [...pruned.reqNos, ...((apply && apply.prunedReqNos) || [])], apply,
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
