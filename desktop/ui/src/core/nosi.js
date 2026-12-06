// غراء رسايل الهيئة (NOSI) —
// Vue تستدعي النواة (window.amanCore) والعموميات القديمة (S/lg/save)؛
// بلا منطق جديد هنا: التحليل والمطابقة والمعاينة والتطبيق في
// packages/aman-core/src/nosi.js.
// كل قراءة محمية بـ try/catch فتعيد فراغاً آمناً لا استثناءً؛
// والتطبيق الوحيد الذي يكتب يمر عبر save()+lg() فيُسجَّل في Outbox
// عبر المرآة وفي سجل العمليات كإجراء «رسايل الهيئة» — لا تعديل صامت.
// استقبال SMS (أندرويد فقط) عبر plugin مخصص «NosiSms» (Capacitor)؛
// وعلى الديسكتوب كل دوال SMS تعيد { supported: false } بأمان.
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
    if (typeof S === 'undefined' || !S) return { cancelled: [], unknown: [], processed: [] };
    if (!S.nosi || typeof S.nosi !== 'object') S.nosi = { cancelled: [], unknown: [], processed: [] };
    if (!Array.isArray(S.nosi.cancelled)) S.nosi.cancelled = [];
    if (!Array.isArray(S.nosi.unknown)) S.nosi.unknown = [];
    if (!Array.isArray(S.nosi.processed)) S.nosi.processed = [];
    return S.nosi;
  } catch (e) { return { cancelled: [], unknown: [], processed: [] }; }
}
export function nosiLists() {
  try {
    const s = nosiStore();
    return {
      cancelled: s.cancelled || [], unknown: s.unknown || [],
      processed: s.processed || [],
      cancelledCount: (s.cancelled || []).length, unknownCount: (s.unknown || []).length,
      processedCount: (s.processed || []).length,
    };
  } catch (e) { return { cancelled: [], unknown: [], processed: [], cancelledCount: 0, unknownCount: 0, processedCount: 0 }; }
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
  if (!p) return { supported: false, receive: 'denied', read: 'denied' };
  try {
    const r = await p.checkPermissions();
    return { supported: true, receive: String((r && r.receive) || 'prompt'), read: String((r && r.read) || 'prompt') };
  } catch (e) { return { supported: true, receive: 'prompt', read: 'prompt' }; }
}
export async function requestNosiSmsPermissions() {
  const p = nosiPlugin();
  if (!p) return { supported: false, receive: 'denied', read: 'denied' };
  try {
    const r = await p.requestPermissions();
    return { supported: true, receive: String((r && r.receive) || 'denied'), read: String((r && r.read) || 'denied') };
  } catch (e) { return { supported: false, receive: 'denied', read: 'denied' }; }
}
// فحص صندوق الرسايل (backfill): يرجع رسايل الهيئة القديمة مرتبة
// من الأقدم للأحدث (الأحدث يكسب لنفس الطلب). days = نطاق الأيام.
export async function scanNosiInbox(days) {
  const p = nosiPlugin();
  if (!p) return { ok: false, error: 'فحص صندوق الرسايل متاح على أندرويد فقط' };
  try {
    const r = await p.getInboxNosiMessages({ days: Number(days) > 0 ? Number(days) : 180 });
    const messages = Array.isArray(r && r.messages) ? r.messages : [];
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
export function handleIncomingNosiSms(ev) {
  const body = String((ev && (ev.body || ev.text)) || '');
  const at = String((ev && ev.at) || new Date().toISOString());
  const sender = String((ev && ev.sender) || '');
  if (!body) return { ok: false, error: 'رسالة فارغة' };
  // رسالة سبق معالجتها — تُتجاهل بصمت (ليست خطأً).
  try {
    const insp = inspectNosiMessage(body);
    if (insp && insp.ok && insp.already) return { ok: true, duplicate: true, body, at, sender };
  } catch (e) { /* لا شيء */ }
  if (!nosiAuto()) return { ok: true, pending: true, body, at, sender };
  const res = applyNosiMessages([{ text: body, at, sender }]);
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'تعذرت المعالجة', body, at, sender };
  return { ok: true, applied: true, result: res, body, at, sender };
}
