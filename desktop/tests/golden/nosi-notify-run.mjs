#!/usr/bin/env node
// اختبارات ذهبية لإشعار رسايل الهيئة الفوري والتطبيق مقفول (2026-12-08، 15.11.16).
// (15.11.19) القرار يعتمد على طابع الواجهة لا نبضة حياة العملية:
// رسالة 16:24 في 2026-12-08 وصلت والتطبيق في الخلفية (عملية حية)
// بلا إشعار لأن النبضة القديمة كانت حديثة — فالآن التطبيق في
// الخلفية يُنبَّه كالمقفول تماماً، ويُتخطَّى الإشعار فقط والتطبيق
// في الواجهة فعلاً.
// الفكرة: الـ receiver الأصلي (جافا) لا يعمل في الـ VM، فالاختبار
// ينمذج منطق قراره بأمانة من مصدر الجافا نفسه (نفس التطبيع ونفس
// رقم CS- ونفس أولوية الحالة ونفس مفتاح منع التكرار ونفس نافذة
// الواجهة 60 ثانية) — ويقيسه مقابل النواة الحقيقية
// (`packages/aman-core/src/nosi.js`) على بيانات اصطناعية تماماً:
//   أ (مقفول): رسالة دخول CS-20261123-18119844 → إشعار نظام واحد
//     بالضبط (الحالة + رقم الطلب) + تخزين؛ ثم التفريغ عند التشغيل
//     يحوّل الرسالة لشكل النواة {text: body} (نفس تحويل الغراء)
//     فيطبّقها النواة (تأكيد إيمان اختبار) + بلا إشعار نظام ثانٍ.
//   ب (تكرار): نفس الرسالة مرتين للـ receiver → إشعار واحد؛
//     والتفريغ يطبّق مرة واحدة (الثانية متخطَّاة كمكررة).
//   ج (واجهة): طابع واجهة حديث → صفر إشعارات نظام؛ والمسار الديناميكي
//     (تطبيق النواة مباشرة) يطبّق بلا إشعار نظام.
//   د (ملغي): «تم الغاء الطلب» → إشعار نظام + يُسجَّل في كشف
//     الملغي بلا تغيير في أي موظف.
//   هـ (خلفية — انحدار 16:24): عملية حية (نبضة حديثة) لكن طابع
//     الواجهة غائب → إشعار نظام واحد بالضبط؛ نبضة العملية لا
//     تمنع الإشعار.
// + حراس ساكنة على البنى المطلوبة في الجافا والغراء والشاشة،
// + الحزمتان المبنيتان متطابقتان وتحويان الغراء الجديد،
// + النواة بلا تغيير (بلا إعادة بناء للحزمة).
// الاستخدام (من مجلد desktop):  node tests/golden/nosi-notify-run.mjs [--root <جذر المستودع>]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}

// ---------- بيانات اختبار اصطناعية تماماً ----------
const EMPS = [
  { id: 'e-iman', cid: 'c1', name: 'إيمان اختبار', insno: '100000044', nid: '29001011234567', start: '2026-11-12', reqIn: '18119844', reqInDate: '2026-11-23', status: 'active', inSt: '' },
  { id: 'e-islam', cid: 'c1', name: 'إسلام اختبار', insno: '100000022', nid: '29002021234567', start: '2026-11-12', reqIn: '18119822', reqInDate: '2026-11-23', status: 'active', inSt: '' },
];
const MSG_A = 'طلبكم رقم: CS-20261123-18119844. تم إضافة المؤمن عليه';
const MSG_A2 = 'طلبكم رقم: CS-20261123-18119822. تم إضافة المؤمن عليه';
const MSG_D = 'طلبكم رقم: CS-20261123-18119900. تم الغاء الطلب';
const MSG_D_HAMZA = 'طلبكم رقم: CS-20261123-18119901. تم إلغاء الطلب';
const TODAY = '2026-12-08';

// ---------- نموذج الـ receiver — مرآة أمينة لجافا NosiSmsReceiver ----------
// نفس التطبيع (إزالة التشكيل والمسافات، توحيد الألف والياء والتاء
// المربوطة)، نفس CS-، نفس أولوية الحالة (ملغي ← مضافة ← مكتمل ←
// قيد المراجعة)، نفس مفتاح منع التكرار reqNo|status|reqDate، نفس
// نافذة الواجهة 60 ثانية. الحارس الساكن أدناه يثبت أن مصدر الجافا
// يحوي البنى نفسها حرفياً (قناة nosi، notify، nosi_fg_at،
// notified، مفتاح msgKey).
function normalizeAr(s) {
  return String(s || '')
    .replace(/[\s\u064B-\u065F]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}
const CS_RE = /CS-(\d{8})-(\d{1,12})/;
function parseCs(text) {
  const m = CS_RE.exec(String(text || ''));
  if (!m) return null;
  const ymd = m[1];
  const y = +ymd.slice(0, 4), mo = +ymd.slice(4, 6), d = +ymd.slice(6, 8);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { reqNo: m[2], reqDate: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}` };
}
const STATUS_AR = { added: 'تم إضافة المؤمن عليه', completed: 'تم اكتمال الطلب', review: 'قيد المراجعة', cancelled: 'تم الغاء الطلب' };
function detectStatus(text) {
  const n = normalizeAr(text);
  if (!n) return '';
  if (n.includes(normalizeAr('تم الغاء الطلب')) || n.includes(normalizeAr('تم إلغاء الطلب'))) return 'cancelled';
  if (n.includes(normalizeAr('تم إضافة المؤمن عليه'))) return 'added';
  if (n.includes(normalizeAr('تم اكتمال الطلب'))) return 'completed';
  if (n.includes(normalizeAr('قيد المراجعة'))) return 'review';
  return '';
}
// String.hashCode في جافا (وحدات UTF-16 — نفس charCodeAt).
function javaHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
// (15.11.19) القرار يعتمد على طابع الواجهة fgAt فقط — لا على نبضة
// حياة العملية: نبضة عملية حديثة والتطبيق في الخلفية لا تمنع
// الإشعار. aliveAt تُسجَّل هنا فقط لإثبات أنها لا تؤثر في القرار.
function makeReceiverModel({ fgAtMs = 0, aliveAtMs = 0 } = {}) {
  const notified = new Set();
  const stored = [];
  const posted = [];
  let fgAt = fgAtMs;
  let aliveAt = aliveAtMs; // مسجَّلة فقط — القرار لا يقرأها أبداً.
  return {
    setFgAt(ms) { fgAt = ms; },
    setAliveAt(ms) { aliveAt = ms; },
    get aliveAt() { return aliveAt; },
    get posted() { return posted; },
    get storedCount() { return stored.length; },
    // مرآة onReceive: فلتر CS- + تخزين + maybeNotify.
    receive(text) {
      if (!text || !text.includes('CS-')) return { stored: false };
      stored.push({ sender: 'NOSI', body: text, at: new Date().toISOString() });
      const cs = parseCs(text);
      if (!cs) return { stored: true, notified: false };
      const status = detectStatus(text);
      const key = `${cs.reqNo}|${status}|${cs.reqDate}`;
      if (notified.has(key)) return { stored: true, notified: false, key };
      if (fgAt > 0 && (Date.now() - fgAt) < 60000) return { stored: true, notified: false, key };
      const statusText = STATUS_AR[status] || '';
      const body = statusText ? `${statusText} (طلب ${cs.reqNo})` : 'وصلت رسالة هيئة جديدة — افتح أمان لمراجعتها';
      posted.push({ id: javaHash(`nosi|${key}`), title: 'رسالة هيئة جديدة', body, key });
      notified.add(key);
      return { stored: true, notified: true, key };
    },
    // مرآة drainStoredMessages: قراءة + مسح، بنفس شكل الـ plugin.
    drain() { const out = stored.slice(); stored.length = 0; return out; },
  };
}
// تحويل الغراء عند الحدود: شكل الـ plugin {sender, body, at} →
// شكل النواة {text, ...} (درس 15.11.12: body لا text).
const toCore = (msgs) => msgs.map((m) => ({ text: m.body, at: m.at, sender: m.sender }));

// ---------- النواة تصدّر دوال رسايل الهيئة ----------
check('النواة تصدّر parseNosiMessage وapplyNosiMessages وpreviewNosiMessages وinspectNosiMessage', typeof core.parseNosiMessage === 'function' && typeof core.applyNosiMessages === 'function' && typeof core.previewNosiMessages === 'function' && typeof core.inspectNosiMessage === 'function');

// ---------- مطابقة النموذج مع النواة الحقيقية (دقة مرآة الجافا) ----------
{
  const cases = [
    [MSG_A, '18119844', '2026-11-23', 'added'],
    [MSG_A2, '18119822', '2026-11-23', 'added'],
    [MSG_D, '18119900', '2026-11-23', 'cancelled'],
    [MSG_D_HAMZA, '18119901', '2026-11-23', 'cancelled'],
    ['طلبكم رقم: CS-20261123-18119902. تم اكتمال الطلب', '18119902', '2026-11-23', 'completed'],
    ['طلبكم رقم: CS-20261123-18119903. قيد المراجعة', '18119903', '2026-11-23', 'review'],
    ['طلبكم رقم: CS-20261123-18119904. تم إضافة المؤمن عليه', '18119904', '2026-11-23', 'added'],
  ];
  let okAll = true;
  const bad = [];
  for (const [text, reqNo, reqDate, status] of cases) {
    const p = core.parseNosiMessage(text);
    const cs = parseCs(text);
    const st = detectStatus(text);
    if (!p.ok || p.reqNo !== reqNo || p.reqDate !== reqDate || p.status !== status || !cs || cs.reqNo !== reqNo || cs.reqDate !== reqDate || st !== status) {
      okAll = false; bad.push(`${reqNo}/${status}`);
    }
  }
  check('مرآة الجافا تطابق النواة حرفياً على 7 رسايل (رقم/تاريخ/حالة — بهمزتي الإلغاء)', okAll, bad.join(', '));
  const noCs = core.parseNosiMessage('رسالة عادية بلا رقم طلب');
  check('رسالة بلا CS- تُرفض من النواة والنموذج معاً', noCs.ok === false && parseCs('رسالة عادية بلا رقم طلب') === null);
}

// ---------- أ (مقفول): إشعار واحد → تفريغ → تطبيق بلا إشعار ثانٍ ----------
{
  const emps = structuredClone(EMPS);
  const store = {};
  const rx = makeReceiverModel({ fgAtMs: 0 });
  const r = rx.receive(MSG_A);
  check('أ: التطبيق مقفول (بلا طابع واجهة) → الرسالة تُخزَّن ويُبعت إشعار نظام واحد', r.stored === true && r.notified === true && rx.posted.length === 1, JSON.stringify(r));
  check('أ: الإشعار يحمل الحالة ورقم الطلب، ومعرّفه hashCode("nosi|key") كما في الجافا', rx.posted[0].body === 'تم إضافة المؤمن عليه (طلب 18119844)' && rx.posted[0].title === 'رسالة هيئة جديدة' && rx.posted[0].id === javaHash('nosi|18119844|added|2026-11-23'), JSON.stringify(rx.posted[0]));
  const stored = rx.drain();
  check('أ: التفريغ يرجع الرسالة المخزنة بشكل الـ plugin الحقيقي {sender, body, at}', stored.length === 1 && stored[0].sender === 'NOSI' && stored[0].body === MSG_A && typeof stored[0].at === 'string');
  const res = core.applyNosiMessages(emps, store, toCore(stored), { today: TODAY });
  check('أ: النواة تطبّق الرسالة المفرَّغة (تأكيد إيمان اختبار)', res.ok === true && res.applied === 1 && emps[0].inSt === 'تم التأكيد', JSON.stringify(res && { ok: res.ok, applied: res.applied, inSt: emps[0].inSt }));
  check('أ: مفتاح منع التكرار يُسجَّل في processed (18119844|added|2026-11-23)', store.processed.length === 1 && store.processed[0].key === '18119844|added|2026-11-23', JSON.stringify(store.processed));
  check('أ: التفريغ لا يبعت إشعار نظام ثانياً — الإجمالي للرسالة إشعار واحد بالضبط', rx.posted.length === 1);
}

// ---------- ب (تكرار): نفس الرسالة مرتين → إشعار واحد وتطبيق واحد ----------
{
  const emps = structuredClone(EMPS);
  const store = {};
  const rx = makeReceiverModel({ fgAtMs: 0 });
  rx.receive(MSG_A);
  const r2 = rx.receive(MSG_A);
  check('ب: إعادة بث نفس الرسالة تُخزَّن لكن لا تنبّه ثانيةً', r2.stored === true && r2.notified === false && rx.posted.length === 1, JSON.stringify(r2));
  const res = core.applyNosiMessages(emps, store, toCore(rx.drain()), { today: TODAY });
  check('ب: التفريغ يطبّق مرة واحدة — الثانية متخطَّاة كمكررة في نفس الدفعة', res.ok === true && res.applied === 1 && store.processed.length === 1 && emps[0].inSt === 'تم التأكيد', JSON.stringify({ applied: res.applied, processed: store.processed.length }));
}

// ---------- ج (واجهة): طابع واجهة حديث → صفر إشعارات نظام ----------
{
  const emps = structuredClone(EMPS);
  const store = {};
  const rx = makeReceiverModel({ fgAtMs: Date.now() });
  const r = rx.receive(MSG_A2);
  check('ج: التطبيق في الواجهة (طابع واجهة حديث) → الرسالة تُخزَّن بلا إشعار نظام', r.stored === true && r.notified === false && rx.posted.length === 0, JSON.stringify(r));
  const res = core.applyNosiMessages(emps, store, toCore(rx.drain()), { today: TODAY });
  check('ج: المسار الديناميكي يطبّق (تأكيد إسلام اختبار) بلا أي إشعار نظام', res.ok === true && res.applied === 1 && emps[1].inSt === 'تم التأكيد' && rx.posted.length === 0);
}

// ---------- هـ (خلفية — انحدار 16:24 في 2026-12-08): عملية حية لكن التطبيق في الخلفية → إشعار واحد ----------
{
  const emps = structuredClone(EMPS);
  const store = {};
  // نبضة عملية حديثة (التطبيق فُتح 15:43 والعملية حية) لكن طابع
  // الواجهة غائب (لا نشاط مستأنَف) — نفس حالة 16:24 بالضبط.
  const rx = makeReceiverModel({ fgAtMs: 0, aliveAtMs: Date.now() });
  const r = rx.receive(MSG_A2);
  check('هـ: التطبيق في الخلفية (نبضة عملية حديثة لكن بلا طابع واجهة) → إشعار نظام واحد', r.stored === true && r.notified === true && rx.posted.length === 1, JSON.stringify(r));
  check('هـ: نبضة العملية الحديثة لا تمنع الإشعار — القرار يقرأ طابع الواجهة فقط', rx.aliveAt > 0 && (Date.now() - rx.aliveAt) < 60000 && rx.posted.length === 1);
  const res = core.applyNosiMessages(emps, store, toCore(rx.drain()), { today: TODAY });
  check('هـ: التفريغ يطبّق الرسالة (تأكيد إسلام اختبار) بلا إشعار نظام ثانٍ', res.ok === true && res.applied === 1 && emps[1].inSt === 'تم التأكيد' && rx.posted.length === 1);
}

// ---------- د (ملغي): إشعار + كشف ملغي بلا تغيير في موظف ----------
{
  const emps = structuredClone(EMPS);
  const store = {};
  const rx = makeReceiverModel({ fgAtMs: 0 });
  const r = rx.receive(MSG_D);
  check('د: رسالة الإلغاء والتطبيق مقفول → إشعار نظام بالحالة ورقم الطلب', r.notified === true && rx.posted.length === 1 && rx.posted[0].body === 'تم الغاء الطلب (طلب 18119900)', JSON.stringify(rx.posted[0]));
  const res = core.applyNosiMessages(emps, store, toCore(rx.drain()), { today: TODAY });
  check('د: التفريغ يسجّل الطلب في كشف الملغي بلا تغيير في أي موظف', res.ok === true && res.cancelled === 1 && store.cancelled.length === 1 && store.cancelled[0].reqNo === '18119900' && emps.every((e) => e.inSt === ''), JSON.stringify({ cancelled: res.cancelled, inSt: emps.map((e) => e.inSt) }));
}

// ---------- حراس ساكنة: الجافا ----------
{
  const recv = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsReceiver.java'), 'utf8');
  const plug = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsPlugin.java'), 'utf8');
  const init = readFileSync(path.join(ROOT, 'android', 'scripts', 'android-init.mjs'), 'utf8');
  check('الجافا (receiver): قناة nosi عالية الأهمية + NotificationManager.notify + طابع الواجهة nosi_fg_at + مجموعة notified + فتح aman_nosi_open، وبلا أثر لنبضة الحياة القديمة', recv.includes('new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH)') && recv.includes('"nosi"') && recv.includes('NotificationManager nm') && recv.includes('nm.notify(') && recv.includes('nosi_fg_at') && !recv.includes('nosi_alive_at') && recv.includes('NOTIFIED_KEY') && recv.includes('aman_nosi_open') && recv.includes('MainActivity'));
  check('الجافا (receiver): مفتاح منع التكرار reqNo|status|reqDate بنفس صيغة النواة + معرّف الإشعار hashCode("nosi|key")', recv.includes('reqNo|status|reqDate') && recv.includes('msgKey(') && recv.includes('("nosi|" + key).hashCode()') && recv.includes('FG_WINDOW_MS') && recv.includes('60_000L'));
  check('الجافا (receiver): التخزين الأصلي بلا تغيير (store قبل الإشعار، والفلتر NOSI + CS-)', recv.includes('store(context, sender, text);') && recv.indexOf('store(context, sender, text);') < recv.indexOf('maybeNotify(context, text);') && recv.includes('NOSI_SENDER.equalsIgnoreCase(sender)'));
  check('الجافا (plugin): إذن POST_NOTIFICATIONS معلَن + تتبّع الواجهة (ActivityLifecycleCallbacks + onActivityResumed/onActivityPaused + fgResumedCount) + نبضة مغلَّفة بالواجهة (fgResumedCount > 0) + consumeLaunchNosi يقرأ ويمسح open_nosi، وبلا أثر لنبضة الحياة القديمة', plug.includes('POST_NOTIFICATIONS') && plug.includes('@Permission(alias = "notify"') && plug.includes('20_000L') && plug.includes('nosi_fg_at') && !plug.includes('nosi_alive_at') && plug.includes('ActivityLifecycleCallbacks') && plug.includes('onActivityResumed') && plug.includes('onActivityPaused') && plug.includes('fgResumedCount') && plug.includes('fgResumedCount > 0') && plug.includes('consumeLaunchNosi') && plug.includes('open_nosi') && plug.includes('remove(OPEN_NOSI_KEY)'));
  check('الجافا (plugin): notify في check/request مع حارس SDK ≥ 33 (قبلها granted افتراضياً)', plug.includes('ret.put("notify", notifyState())') && plug.includes('Build.VERSION.SDK_INT >= 33') && plug.includes('Build.VERSION.SDK_INT < 33'));
  check('الحقن (android-init.mjs): POST_NOTIFICATIONS في الـ manifest + نسخ extra aman_nosi_open إلى open_nosi في MainActivity', init.includes('android.permission.POST_NOTIFICATIONS') && init.includes('aman_nosi_open') && init.includes('open_nosi') && init.includes('registerPlugin(NosiSmsPlugin.class);'));
}

// ---------- حراس ساكنة: الغراء والشاشة (متطابقان بايتاً بايتاً) ----------
{
  const glueD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
  const glueA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
  const pageD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'NosiPage.vue'), 'utf8');
  const pageA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'NosiPage.vue'), 'utf8');
  check('الغراء: الديسكتوب والأندرويد متطابقان', glueD === glueA);
  check('الغراء: notify في nosiSmsPermissions وrequestNosiSmsPermissions + consumeLaunchNosi + تنقّل amanGoVue(\'nosi\') بعد التفريغ', glueD.includes("notify: String((r && r.notify)") && glueD.includes('consumeLaunchNosi') && glueD.includes("amanGoVue('nosi')") && glueD.includes('checkLaunchNosi') && glueD.includes('drainStoredNosiMessages'));
  check('الغراء: الفحص والتحويل والتطبيق بلا تغيير (body → text عند الحدود)', glueD.includes('text: m.body') && glueD.includes('scanNosiInbox') && glueD.includes('handleIncomingNosiSms'));
  check('الشاشة: الديسكتوب والأندرويد متطابقتان', pageD === pageA);
  check('الشاشة: صف الإشعارات (الحالة + زر التفعيل + الشرح + إرشاد الإعدادات عند الرفض)', pageD.includes('إذن الإشعارات:') && pageD.includes('perm.notify') && pageD.includes('تفعيل إشعارات رسايل الهيئة') && pageD.includes('عشان يوصلك تنبيه فوراً لما توصل رسالة هيئة والتطبيق مقفول') && pageD.includes('الإشعارات مرفوضة — فعّلها من إعدادات الهاتف'));
}

// ---------- النواة بلا تغيير + الحزم الملتزمة تحوي الدوال ----------
{
  const coreSrc = readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'nosi.js'), 'utf8');
  check('النواة بلا تغيير: لا POST_NOTIFICATIONS ولا consumeLaunchNosi في nosi.js، ودوالها الأصلية موجودة', !coreSrc.includes('POST_NOTIFICATIONS') && !coreSrc.includes('consumeLaunchNosi') && coreSrc.includes('export function applyNosiMessages') && coreSrc.includes('export function parseNosiMessage') && coreSrc.includes("String(reqNo || '')}|${String(status || '')}"));
  const bundleD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  const bundleA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
  check('الحزمة: الديسكتوب والأندرويد متطابقان وتحويان parseNosiMessage/applyNosiMessages (حارس ضد 15.11.10)', bundleD === bundleA && bundleD.includes('parseNosiMessage') && bundleD.includes('applyNosiMessages'));
  const uiD = readFileSync(path.join(ROOT, 'desktop', 'src', 'ui', 'aman-ui.js'), 'utf8');
  const uiA = readFileSync(path.join(ROOT, 'android', 'src', 'ui', 'aman-ui.js'), 'utf8');
  check('حزمة الواجهة: الديسكتوب والأندرويد متطابقتان وتحويان الغراء الجديد (consumeLaunchNosi + صف الإشعارات)', uiD === uiA && uiD.includes('consumeLaunchNosi') && uiD.includes('تفعيل إشعارات رسايل الهيئة'));
}

// ---------- حراس البيانات الاصطناعية ----------
check('بيانات الاختبار اصطناعية: لا رقم شغل ولا تليفونات حقيقية', JSON.stringify(EMPS).indexOf('01201087984') === -1 && !/01[0125]\d{8}/.test(JSON.stringify(EMPS).replace(/\d{14}/g, '#')));

console.log(`== golden-nosi-notify: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
