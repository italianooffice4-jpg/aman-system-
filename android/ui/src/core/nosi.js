// غراء رسايل الهيئة (NOSI) —
// Vue تستدعي النواة (window.amanCore) والعموميات القديمة (S/lg/save)؛
// بلا منطق جديد هنا: التحليل والمطابقة والمعاينة والتطبيق في
// packages/aman-core/src/nosi.js.
// كل قراءة محمية بـ try/catch فتعيد فراغاً آمناً لا استثناءً؛
// والتطبيق الوحيد الذي يكتب يمر عبر save()+lg() فيُسجَّل في Outbox
// عبر المرآة وفي سجل العمليات كإجراء «رسايل الهيئة» — لا تعديل صامت.
// استقبال SMS (أندرويد فقط) عبر plugin مخصص «NosiSms» (Capacitor)؛
// وعلى الديسكتوب كل دوال SMS تعيد { supported: false } بأمان.
import { notify } from './notify.js';

const core = () => {
  try {
    const c = (typeof window !== 'undefined' && window.amanCore) || null;
    return c && typeof c.parseNosiMessage === 'function' ? c : null;
  } catch (e) { return null; }
};
export function nosiCoreReady() { return !!core(); }
const dayStr = () => {
  try { return (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10)); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
};
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

// ---------- مخزن رسايل الهيئة (S.nosi — مفتاح جديد في بيانات السحابة) ----------
// ⚠️ يُتحقق صباحاً أن المزامنة/الدمج تحافظ على مفتاح علوي جديد.
// إن كانت تمسحه، البديل localStorage (انظر DESIGN.md §4.2).
export function nosiStore() {
  try {
    if (typeof S === 'undefined' || !S) return { cancelled: [], unknown: [], processed: [], ambiguous: [] };
    if (!S.nosi || typeof S.nosi !== 'object') S.nosi = { cancelled: [], unknown: [], processed: [], ambiguous: [] };
    if (!Array.isArray(S.nosi.cancelled)) S.nosi.cancelled = [];
    if (!Array.isArray(S.nosi.unknown)) S.nosi.unknown = [];
    if (!Array.isArray(S.nosi.processed)) S.nosi.processed = [];
    // (15.11.14) قايمة دائمة للأرقام الغامضة — تُنقّى تلقائياً
    // لما الرقم يطابق طلب دخول/خروج موظف (pruneNosiReview).
    if (!Array.isArray(S.nosi.ambiguous)) S.nosi.ambiguous = [];
    return S.nosi;
  } catch (e) { return { cancelled: [], unknown: [], processed: [], ambiguous: [] }; }
}
export function nosiLists() {
  try {
    const s = nosiStore();
    // تنقية فورية عند فتح الشاشة: أي رقم في «تحتاج مراجعة»/«مش
    // موجودة» بقى عند موظف (دخول أو خروج) يتشال فوراً، والحفظ
    // بس لو حصل حذف فعلي — بلا حلقة حفظ (save مش بينادي nosiLists).
    try {
      const c = core();
      if (c && typeof c.pruneNosiReview === 'function' && typeof S !== 'undefined' && S && Array.isArray(S.emps)) {
        const r = c.pruneNosiReview(S.emps, s);
        if (r && r.removed > 0 && typeof save === 'function') save();
      }
    } catch (e) { /* التنقية أفضل جهد — العرض يكمل */ }
    return {
      cancelled: s.cancelled || [], unknown: s.unknown || [],
      processed: s.processed || [], ambiguous: s.ambiguous || [],
      cancelledCount: (s.cancelled || []).length, unknownCount: (s.unknown || []).length,
      processedCount: (s.processed || []).length, ambiguousCount: (s.ambiguous || []).length,
    };
  } catch (e) { return { cancelled: [], unknown: [], processed: [], ambiguous: [], cancelledCount: 0, unknownCount: 0, processedCount: 0, ambiguousCount: 0 }; }
}

// ---------- إعدادات الجهاز (localStorage) ----------
// ins_nosi_auto: '1' = تطبيق تلقائي عند وصول رسالة جديدة (الافتراضي
// بعد منح الإذن)؛ '0' = تجميع في «بانتظار المراجعة» وتطبيق يدوي.
export const NOSI_AUTO_KEY = 'ins_nosi_auto';
export const NOSI_LAST_SCAN_KEY = 'ins_nosi_last_scan';
export function nosiAuto() { try { return lsGet(NOSI_AUTO_KEY) !== '0'; } catch (e) { return true; } }
export function setNosiAuto(v) { return lsSet(NOSI_AUTO_KEY, v ? '1' : '0'); }
export function nosiLastScan() { try { return lsGet(NOSI_LAST_SCAN_KEY) || ''; } catch (e) { return ''; } }
function setNosiLastScan() { lsSet(NOSI_LAST_SCAN_KEY, new Date().toISOString()); }

// ---------- معاينة وتطبيق (نفس مسار C13/C16) ----------
// messages: [{ text, at?, sender?, id? }]. المعاينة قراءة فقط؛
// والتطبيق يعيد الحساب من البيانات الحية ويسجل lg + save.
export function previewNosiMessages(messages, selectedEmpIds) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.previewNosiMessages(S.emps || [], messages || [], nosiStore(), selectedEmpIds); }
  catch (e) { return { ok: false, error: 'تعذرت المعاينة' }; }
}
export function applyNosiMessages(messages, selectedEmpIds) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  let res;
  try { res = c.applyNosiMessages(S.emps || [], nosiStore(), messages || [], { today: dayStr(), selectedEmpIds }); }
  catch (e) { return { ok: false, error: 'تعذر التطبيق' }; }
  if (!res || !res.ok) return res || { ok: false, error: 'تعذر التطبيق' };
  try { if (typeof lg === 'function') lg(res.log.action, res.log.detail, res.log.eid); } catch (e) { /* لا شيء */ }
  try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
  return res;
}
// فحص رسالة واحدة (خانة اللصق) — بلا تطبيق.
export function inspectNosiMessage(text) {
  const c = core();
  if (!c) return { ok: false, error: 'الحزمة غير محدَّثة — أعد بناء التطبيق' };
  try { return c.inspectNosiMessage(text, S.emps || [], nosiStore()); }
  catch (e) { return { ok: false, error: 'تعذر التحليل' }; }
}

// إضافة رقم طلب من بطاقة «أرقام تحتاج مراجعة» لموظف اختاره
// المستخدم بنفسه (بحث + اختيار): الرقم وتاريخ الطلب يتسجلوا في
// خانة الدخول/الخروج، وحالة التأكيد تتظبط من رسالة الهيئة اللي
// وصلت أصلاً (إضافة/اكتمال → «تم التأكيد»، قيد المراجعة → «بها
// مشكلة»، غير مفهوم → «غير مفهوم»)، وبعدها pruneNosiReview في
// nosiLists بيشيل الرقم من البطاقة تلقائياً. لا كتابة فوق رقم طلب
// مختلف موجود، ولا تكرار لنفس الرقم عند موظف تاني.
export function assignNosiReqToEmp(item, empId, kind) {
  try {
    const reqNo = String((item && item.reqNo) || '').trim();
    if (!reqNo || typeof S === 'undefined' || !S || !Array.isArray(S.emps)) return { ok: false, error: 'بيانات غير جاهزة' };
    const emp = S.emps.find((e) => e && String(e.id) === String(empId));
    if (!emp) return { ok: false, error: 'الموظف غير موجود' };
    const k = kind === 'out' ? 'out' : 'in';
    const numF = k === 'out' ? 'reqOut' : 'reqIn';
    const dateF = k === 'out' ? 'reqOutDate' : 'reqInDate';
    const stF = k === 'out' ? 'outSt' : 'inSt';
    const dtF = k === 'out' ? 'outDt' : 'inDt';
    const cur = String(emp[numF] || '').trim();
    if (cur && cur !== reqNo) return { ok: false, error: `عند ${emp.name || 'الموظف'} رقم طلب ${k === 'out' ? 'خروج' : 'دخول'} تاني (${cur}) — عدّله من ملفه الأول` };
    const dup = S.emps.find((e) => e && String(e.id) !== String(empId) && (String(e.reqIn || '').trim() === reqNo || String(e.reqOut || '').trim() === reqNo));
    if (dup) return { ok: false, error: `الرقم ${reqNo} مسجل أصلاً عند ${dup.name || 'موظف تاني'}` };
    emp[numF] = reqNo;
    if (item.reqDate) emp[dateF] = item.reqDate;
    const st = String(item.status || '');
    if (st === 'added' || st === 'completed') { emp[stF] = 'تم التأكيد'; emp[dtF] = dayStr(); }
    else if (st === 'review') { emp[stF] = 'بها مشكلة'; emp[dtF] = ''; }
    else if (st === 'ununderstood') { emp[stF] = 'غير مفهوم'; emp[dtF] = ''; }
    else if (!emp[stF]) emp[stF] = 'بانتظار التأكيد';
    try { if (typeof lg === 'function') lg('رسايل الهيئة', `أُضيف طلب ${reqNo} (${k === 'out' ? 'خروج' : 'دخول'}) إلى ${emp.name || ''} من بطاقة أرقام تحتاج مراجعة`, emp.id); } catch (e) { /* لا شيء */ }
    try { if (typeof save === 'function') save(); } catch (e) { /* لا شيء */ }
    return { ok: true, empName: emp.name || '', kind: k, status: emp[stF] || '' };
  } catch (e) { return { ok: false, error: 'تعذرت إضافة الرقم للموظف' }; }
}

// ---------- استقبال SMS (أندرويد فقط — plugin «NosiSms») ----------
// الوصول للـ plugin آمن على الديسكتوب (window.Capacitor غير موجود
// فيرجع null وكل الدوال تعيد supported:false).
// الحقيقة الأصلية: isPluginAvailable يقرأ PluginHeaders الأصلية،
// فبيرجع true بس لو الـ plugin مسجّل أصلياً فعلاً. proxy بتاع
// registerPlugin إيجابي كاذب — بيرجع كائن حتى والـ native غايب
// (15.11.12: كان بيخفي أن التسجيل الأصلي مكسور). فالفحص بـ
// isPluginAvailable أولاً، وقبل أي registerPlugin (عشان ما يلوّثش
// السجل)، ولو رجّع false يبقى الـ plugin غايب فعلاً.
function nosiPlugin() {
  try {
    const Cap = (typeof window !== 'undefined' && window.Capacitor) || null;
    if (!Cap) return null;
    if (typeof Cap.isPluginAvailable === 'function') {
      let avail = false;
      try { avail = !!Cap.isPluginAvailable('NosiSms'); } catch (e) { avail = false; }
      if (!avail) return null;
    }
    if (Cap.Plugins && Cap.Plugins.NosiSms) return Cap.Plugins.NosiSms;
    if (typeof Cap.registerPlugin === 'function') {
      const p = Cap.registerPlugin('NosiSms');
      return p || null;
    }
    return null;
  } catch (e) { return null; }
}
export function nosiSmsSupported() {
  const p = nosiPlugin();
  if (!p) return { supported: false, reason: 'استقبال الرسايل متاح على أندرويد فقط' };
  return { supported: true };
}
export async function nosiSmsPermissions() {
  const p = nosiPlugin();
  if (!p) return { supported: false, receive: 'denied', read: 'denied', notify: 'denied' };
  try {
    const r = await p.checkPermissions();
    return { supported: true, receive: String((r && r.receive) || 'prompt'), read: String((r && r.read) || 'prompt'), notify: String((r && r.notify) || 'prompt') };
  } catch (e) { return { supported: true, receive: 'prompt', read: 'prompt', notify: 'prompt' }; }
}
export async function requestNosiSmsPermissions() {
  const p = nosiPlugin();
  if (!p) return { supported: false, receive: 'denied', read: 'denied', notify: 'denied' };
  try {
    const r = await p.requestPermissions();
    return { supported: true, receive: String((r && r.receive) || 'denied'), read: String((r && r.read) || 'denied'), notify: String((r && r.notify) || 'denied') };
  } catch (e) { return { supported: false, receive: 'denied', read: 'denied', notify: 'denied' }; }
}
// (15.11.16) هل فُتح التطبيق من إشعار رسالة هيئة؟ الـ plugin يقرأ
// علم open_nosi (ينسخه MainActivity من extra الإشعار) ويمسحه —
// مرة واحدة لكل فتحة.
export async function consumeLaunchNosi() {
  const p = nosiPlugin();
  if (!p || typeof p.consumeLaunchNosi !== 'function') return { openNosi: false };
  try {
    const r = await p.consumeLaunchNosi();
    return { openNosi: !!(r && r.openNosi) };
  } catch (e) { return { openNosi: false }; }
}
// فحص صندوق الرسايل (backfill): يرجع رسايل الهيئة القديمة مرتبة
// من الأقدم للأحدث (الأحدث يكسب لنفس الطلب). days > 0 = نطاق أيام؛
// وغيابه/صفر = التاريخ الكامل بلا حد (15.11.13 — طلب المستخدم).
export async function scanNosiInbox(days) {
  const p = nosiPlugin();
  if (!p) return { ok: false, error: 'فحص صندوق الرسايل متاح على أندرويد فقط' };
  try {
    const r = await p.getInboxNosiMessages({ days: Number(days) > 0 ? Number(days) : 0 });
    // (15.11.12) شكل الـ plugin الحقيقي {id, sender, body, at} —
    // يُحوَّل لشكل النواة {text, ...} هنا عند الحدود؛ والفحص كان يمرّر
    // body زي ما هو فكانت النواة تقرأ text فاضياً وتتخطى كل الرسايل
    // («لا توجد رسائل قابلة للتطبيق»).
    const messages = (Array.isArray(r && r.messages) ? r.messages : [])
      .map((m) => ({ id: m.id, sender: m.sender, text: m.body, at: m.at }));
    setNosiLastScan();
    return { ok: true, count: messages.length, messages };
  } catch (e) { return { ok: false, error: 'تعذرت قراءة صندوق الرسايل — تحقق من إذن قراءة الرسايل' }; }
}
// الاشتراك في رسالة جديدة تصل (أوتوماتيك). يعيد دالة إلغاء الاشتراك.
// الـ cb تستقبل { sender, body, at }.
export async function onNosiSms(cb) {
  const p = nosiPlugin();
  if (!p || typeof p.addListener !== 'function') return () => {};
  try {
    const h = await p.addListener('nosiSms', (ev) => {
      try { if (typeof cb === 'function') cb(ev || {}); } catch (e) { /* لا شيء */ }
    });
    return () => { try { if (h && typeof h.remove === 'function') h.remove(); } catch (e) { /* لا شيء */ } };
  } catch (e) { return () => {}; }
}
// معالجة رسالة وصلت للتو: إن كان التطبيق التلقائي مفعّلاً تُطبَّق
// فوراً (معاينة داخلية + تطبيق + lg + save)، وإلا ترجع «pending»
// لتتجمع في «بانتظار المراجعة» في الشاشة.
// تُرجع معها info (رقم الطلب/الحالة/الموظف) لنص الإشعار.
export function handleIncomingNosiSms(ev) {
  const body = String((ev && (ev.body || ev.text)) || '');
  const at = String((ev && ev.at) || new Date().toISOString());
  const sender = String((ev && ev.sender) || '');
  if (!body) return { ok: false, error: 'رسالة فارغة' };
  // تحليل الرسالة مرة واحدة — يُستخدم لمنع التكرار ولنص الإشعار.
  let insp = null;
  try { insp = inspectNosiMessage(body); } catch (e) { insp = null; }
  const info = (insp && insp.ok) ? { reqNo: insp.reqNo || '', statusAr: insp.statusAr || '', outcome: insp.outcome || '', empName: insp.empName || '' } : {};
  // رسالة سبق معالجتها — تُتجاهل بصمت (ليست خطأً).
  if (insp && insp.ok && insp.already) return { ok: true, duplicate: true, body, at, sender, ...info };
  if (!nosiAuto()) return { ok: true, pending: true, body, at, sender, ...info };
  const res = applyNosiMessages([{ text: body, at, sender }]);
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'تعذرت المعالجة', body, at, sender, ...info };
  return { ok: true, applied: true, result: res, body, at, sender, ...info };
}

// ---------- قائمة انتظار دائمة + صندوق وارد محلي (localStorage) ----------
// «بانتظار المراجعة» كانت ref محلية في الشاشة فتضيع عند إغلاقها؛
// الآن دائمة في localStorage فتبقى حتى لو وصلت الرسالة والتطبيق
// مقفول أو على شاشة تانية. وصندوق الوارد المحلي يحفظ رسايل وصلت
// والبيانات لسه مش جاهزة (بلا فقدان وبلا تنفيذ على بيانات ناقصة).
export const NOSI_PENDING_KEY = 'ins_nosi_pending';
export const NOSI_INBOX_KEY = 'ins_nosi_inbox';
function readMsgList(key) {
  try {
    const raw = lsGet(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.body === 'string' && x.body) : [];
  } catch (e) { return []; }
}
function writeMsgList(key, list) {
  try { lsSet(key, JSON.stringify(Array.isArray(list) ? list : [])); return true; } catch (e) { return false; }
}
export function nosiPendingStored() { return readMsgList(NOSI_PENDING_KEY); }
export function addNosiPending(msg) {
  try {
    const list = nosiPendingStored();
    const body = String(msg && msg.body || '');
    const at = String(msg && msg.at || '');
    if (!body) return false;
    if (list.some((x) => x.body === body && x.at === at)) return false;
    list.push({ body, at, sender: String(msg && msg.sender || '') });
    return writeMsgList(NOSI_PENDING_KEY, list);
  } catch (e) { return false; }
}
export function takeNosiPending() {
  const list = nosiPendingStored();
  writeMsgList(NOSI_PENDING_KEY, []);
  return list;
}
function stashNosiInbox(msg) {
  try {
    const list = readMsgList(NOSI_INBOX_KEY);
    const body = String(msg && msg.body || '');
    const at = String(msg && msg.at || '');
    if (!body) return false;
    if (list.some((x) => x.body === body && x.at === at)) return false;
    list.push({ body, at, sender: String(msg && msg.sender || '') });
    return writeMsgList(NOSI_INBOX_KEY, list);
  } catch (e) { return false; }
}
function takeNosiInbox() {
  const list = readMsgList(NOSI_INBOX_KEY);
  writeMsgList(NOSI_INBOX_KEY, []);
  return list;
}
const normMsg = (m) => ({ body: String((m && (m.body || m.text)) || ''), at: String((m && m.at) || ''), sender: String((m && m.sender) || '') });
const storeReady = () => {
  try { return typeof S !== 'undefined' && !!S && Array.isArray(S.emps); } catch (e) { return false; }
};

// ---------- أحداث واجهة (لإعادة رسم الشاشة فقط — بلا معالجة) ----------
// الشاشة تشترك هنا لتحديث عرضها عند وصول رسالة؛ والمعالجة نفسها عامة
// (initNosiGlobal) ولا تعتمد على الشاشة أبداً.
const nosiEventListeners = new Set();
export function onNosiEvent(cb) {
  if (typeof cb !== 'function') return () => {};
  nosiEventListeners.add(cb);
  return () => { nosiEventListeners.delete(cb); };
}
function emitNosiEvent(ev) {
  nosiEventListeners.forEach((cb) => { try { cb(ev || {}); } catch (e) { /* لا شيء */ } });
}

// نص إشعار التنفيذ (الاسم/رقم الطلب/الحالة الجديدة).
function nosiAppliedText(r) {
  const req = r.reqNo ? ` (طلب ${r.reqNo})` : '';
  if (r.outcome === 'problem') return `رسالة هيئة: «بها مشكلة» لـ ${r.empName || 'موظف'}${req}`;
  if (r.outcome === 'cancelled') return `رسالة هيئة: طلب ${r.reqNo || ''} ملغي — أُضيف لكشف الملغي`;
  if (r.outcome === 'unknown') return `رسالة هيئة: طلب ${r.reqNo || ''} غير موجود في أمان — أُضيف للكشف`;
  if (r.empName) return `رسالة هيئة: تم تأكيد ${r.empName}${req}`;
  return 'رسالة هيئة: تم تطبيق رسالة واردة';
}

// معالجة رسالة واردة بعد التأكد أن البيانات جاهزة: تطبيق (أو انتظار)
// + إشعار في التنبيهات عند التنفيذ + حدث واجهة لإعادة الرسم.
function processIncomingNosiReady(msg) {
  const r = handleIncomingNosiSms(msg);
  if (r && r.ok && r.applied) {
    try { notify(nosiAppliedText(r), 'success'); } catch (e) { /* لا شيء */ }
    emitNosiEvent({ type: 'applied', reqNo: r.reqNo || '', empName: r.empName || '', outcome: r.outcome || '' });
  } else if (r && r.ok && r.pending) {
    addNosiPending(msg);
    emitNosiEvent({ type: 'pending', reqNo: r.reqNo || '' });
  } else if (r && r.ok && r.duplicate) {
    emitNosiEvent({ type: 'duplicate', reqNo: r.reqNo || '' });
  } else if (r && !r.ok) {
    emitNosiEvent({ type: 'error', error: r.error || '' });
  }
  return r;
}

// نقطة الدخول الواحدة لكل رسالة واردة (مباشرة أو مخزّنة): لو البيانات
// أو النواة لسه مش جاهزة (حزمة aman-core.bundle.js بتتحمل بعد aman-ui.js
// فالنواة مش موجودة لحظة تشغيل التطبيق) تُحفظ في صندوق الوارد المحلي
// وتُعالج عند التفريغ — بلا فقدان وبلا تنفيذ على بيانات ناقصة.
export function processIncomingNosi(ev) {
  const msg = normMsg(ev || {});
  if (!msg.body) return { ok: false, error: 'رسالة فارغة' };
  if (!storeReady() || !nosiCoreReady()) {
    stashNosiInbox(msg);
    return { ok: true, queued: true, ...msg };
  }
  return processIncomingNosiReady(msg);
}

// تفريغ الرسايل المخزّنة من الـ receiver (التطبيق كان مقفولاً) +
// صندوق الوارد المحلي: قراءة → تنفيذ → إشعار. يُستدعى عند التشغيل.
// التكرار مع الاستقبال المباشر مقصود: المعالجة الثانية لنفس الرسالة
// تُتخطى كـ duplicate بمفتاح الرسالة (بلا تطبيق مزدوج وبلا إشعار مكرر).
export async function drainStoredNosiMessages() {
  const p = nosiPlugin();
  if (!p) return { ok: false, skipped: true, applied: 0, pending: 0, total: 0 };
  // النواة لسه مش جاهزة (حزمة aman-core.bundle.js بتتحمل بعد aman-ui.js)
  // — لا تفرّغ المخزّن لسه، لأن التفريغ بيمسح المخزن (قراءة + مسح)؛
  // أجّل للمحاولة التالية (التفريغ يعيد المحاولة لو queued).
  if (!nosiCoreReady()) return { ok: true, queued: true, applied: 0, pending: 0, total: 0 };
  let stored = [];
  try {
    if (typeof p.drainStoredMessages !== 'function') return { ok: false, skipped: true, applied: 0, pending: 0, total: 0 };
    const r = await p.drainStoredMessages();
    stored = Array.isArray(r && r.messages) ? r.messages : [];
  } catch (e) { return { ok: false, error: 'تعذر تفريغ الرسايل المخزنة' }; }
  const stashed = takeNosiInbox();
  const all = [...stored, ...stashed];
  if (!all.length) return { ok: true, applied: 0, pending: 0, total: 0 };
  if (!storeReady()) {
    for (const m of all) stashNosiInbox(normMsg(m));
    return { ok: true, queued: true, applied: 0, pending: 0, total: all.length };
  }
  let applied = 0, pending = 0, dup = 0;
  for (const m of all) {
    const r = processIncomingNosiReady(normMsg(m));
    if (r && r.ok && r.applied) applied++;
    else if (r && r.ok && r.pending) pending++;
    else if (r && r.ok && r.duplicate) dup++;
  }
  return { ok: true, applied, pending, duplicate: dup, total: all.length };
}

// ---------- الاشتراك العام (مرة واحدة عند تشغيل التطبيق) ----------
// (15.11.13 — الاستقبال التلقائي الكامل.) الاشتراك هنا، في تهيئة
// التطبيق العامة (main.js)، لا في onMounted بتاع الشاشة: فالرسالة
// تُلقط وتُعالج سواء كان التطبيق مفتوحاً على أي شاشة أو في الخلفية
// (طالما العملية حية) — بلا شرط على الشاشة المعروضة ولا على حالة
// التطبيق. والتطبيق المقفول يغطيه الـ receiver في الـ manifest +
// التفريغ عند التشغيل. ممنوع تقييد الاستقبال بحالة واحدة.
// على الديسكتوب لا يوجد plugin فيُتجاهل بصمت.
let nosiGlobalStarted = false;
let nosiGlobalSub = null;
export function initNosiGlobal() {
  if (nosiGlobalStarted) return false;
  nosiGlobalStarted = true;
  // الاشتراك — مع إعادة محاولة لو Capacitor لسه مظهرش (الحقن قد
  // يتأخر مع Service Worker/كاش)؛ وبلا إعادة على الديسكتوب أصلاً.
  let tries = 0;
  const trySub = async () => {
    if (nosiGlobalSub) return;
    let ok = false;
    try { ok = nosiSmsSupported().supported; } catch (e) { ok = false; }
    if (ok) {
      try { nosiGlobalSub = await onNosiSms((ev) => { try { processIncomingNosi(ev || {}); } catch (e) { /* لا شيء */ } }); } catch (e) { nosiGlobalSub = null; }
      return;
    }
    try { if (typeof window === 'undefined' || !window.Capacitor) return; } catch (e) { return; }
    if (tries++ < 30) setTimeout(trySub, 1000);
  };
  trySub();
  // تفريغ المخزّن — مع إعادة محاولة لو البيانات/النواة لسه مش جاهزة
  // (أو لو حصل خطأ عابر — بلا فقدان: التفريغ لا يمسح المخزن إلا
  // بعد التأكد أن النواة جاهزة).
  let dtries = 0;
  const tick = async () => {
    let r = null;
    try { r = await drainStoredNosiMessages(); } catch (e) { r = null; }
    if (!r) { if (dtries++ < 30) setTimeout(tick, 2000); return; }
    if (r.skipped) return; // غير مدعوم (ديسكتوب) — لا إعادة.
    if (r.queued && dtries++ < 30) { setTimeout(tick, 2000); return; }
    // التفريغ تم (أو استنفدت المحاولات): إن كان التطبيق فُتح من
    // إشعار رسالة هيئة، انتقل لشاشة رسايل الهيئة مباشرة.
    checkLaunchNosi();
  };
  tick();
  return true;
}

// (15.11.16) فتح من إشعار رسالة هيئة: بعد التفريغ، إن كان التطبيق
// فُتح من الإشعار، انتقل لشاشة رسايل الهيئة مباشرة؛ والرجوع
// للتنبيهات إن تعذّر التنقل. مرة واحدة لكل تشغيل.
let launchNosiChecked = false;
async function checkLaunchNosi() {
  if (launchNosiChecked) return;
  launchNosiChecked = true;
  let open = false;
  try { const r = await consumeLaunchNosi(); open = !!(r && r.openNosi); } catch (e) { open = false; }
  if (!open) return;
  try { if (typeof window !== 'undefined' && typeof window.amanGoVue === 'function' && window.amanGoVue('nosi')) return; } catch (e) { /* جرّب البديل */ }
  try { if (typeof window !== 'undefined' && window.AmanUI && typeof window.AmanUI.showPage === 'function') { window.AmanUI.showPage('nosi'); return; } } catch (e) { /* رجوع للتنبيه */ }
  try { notify('وصلت رسالة هيئة جديدة — راجع شاشة رسايل الهيئة', 'info'); } catch (e) { /* لا شيء */ }
}
