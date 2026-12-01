// التحديثات المتدرجة بتقوية التراجع — الموجة 4، الخطوة 4-5أ (§4.8 من
// مسودة الموجة 4 + ADR-039 + R10).
// دوال نقية بلا DOM وبلا شبكة وبلا قراءة localStorage: الغراء
// (aman-update.js / aman-update-android.js / updater.js) يقرأ الإعدادات
// والبيانات الحية ويمررها هنا، والحزمة الذهبية W4-7 تختبر هذا الملف
// مباشرة بمعرّفات أجهزة اصطناعية وبيانات إصدار اصطناعية.
//
// القواعد:
//   1. التدرج: قناة إصدار بالنسبة المئوية في بيانات الإصدار
//      (update.json: `rollout` 0..100 + `rolloutPaused`)؛ والجهاز في
//      القناة إن كانت شريحته (تجزئة FNV-1a الحتمية من `device_id`
//      ‏% 100) أقل من النسبة. المراحل المقترحة: 10 ثم 50 ثم 100
//      (UPD_ROLLOUT_STAGES) — يرفعها الناشر بأمر make-release
//      ‏--rollout، لا الكود.
//   2. قاعدة R10 (الموثقة في §4.8): قناة المستخدم نفسه آخر من يصله
//      التدرج — الجهاز المعلَّم «جهازي الرئيسي»
//      (‏`ins_upd_owner_device` = معرّف الجهاز نفسه) لا يصله التحديث
//      إلا عند اكتمال التدرج (100%). المستخدم وحده فلا يكون حقل
//      تجارب التحديثات.
//   3. تقرير التشغيل: نجاح/فشل بلا أي بيانات شخصية — الإصدار +
//      النتيجة + فئة سبب ثابتة + الطابع الزمني فقط؛ بلا معرّف جهاز
//      وبلا بيانات عمل إطلاقاً. التقارير تُجمَّع عند النشر
//      (‏make-release --reports) فيوقف التدرج تلقائياً عند تجاوز
//      عتبة الفشل (4 تقارير فأكثر ونسبة فشل > 25%) — انظر ADR-039
//      لسبب عدم وجود نقطة إرسال حية (لا خادم قياس عن بُعد في
//      الموجة 4، والتقارير تُجمَع خارج النطاق من سجل الجهاز).
//   4. فحص السلامة الموسَّع بعد التحديث (بدل عدّ الأخطاء فقط):
//      أخطاء غير ملتقطة + الواجهة مرسومة فعلاً + المرآة سليمة
//      (‏verifyLive)؛ وأي فشل يرجع للإصدار السابق تلقائياً ويُسجَّل
//      السبب في S.log (الغراء يفعل ذلك عبر updFail).
//   5. التوقيع (4-5ب): لا يبدأ إطلاقاً في هذه الخطوة — مقيَّد بقرار
//      التوقيع (مفاتيح التوقيع الأربعة غير موجودة، بند موجة 0).
//      لا مفتاح مؤقت ولا توقيع ذاتي يُقدَّم كتوقيع حقيقي.
//      التحقق الوحيد هنا هو sha256 من update.json كما كان — وهو
//      تحقق سلامة ملف لا توقيع هوية ناشر.
//   6. المفتاح: كل شيء خلف `ins_sync_upd` (افتراضياً مغلق) —
//      والمغلق = سلوك المحدِّث كما هو اليوم (بلا تدرج).
export const UPD_KEYS = {
  upd: 'ins_sync_upd', // مفتاح القلب (4-5أ) — افتراضياً مغلق
  deviceId: 'ins_upd_device_id', // معرّف ثابت لكل جهاز (يُولَّد مرة واحدة)
  ownerDevice: 'ins_upd_owner_device', // = معرّف الجهاز إن كان «جهازي الرئيسي»
};
export const UPD_ROLLOUT_STAGES = [10, 50, 100];
export const UPD_FAIL_MIN_REPORTS = 4; // أقل عدد تقارير يُوقف التدرج
export const UPD_FAIL_MAX_RATE = 0.25; // نسبة فشل فوقها يُوقف (> 25%)
export const UPD_REPORT_CAP = 20; // تقارير محفوظة محلياً كحد أقصى
export const UPD_HEALTH_REASONS = ['ui-errors', 'ui-missing', 'mirror-drift', 'verify-live', 'boot-timeout'];
export const UPD_ELIGIBILITY_REASONS = ['ok', 'paused', 'not-in-channel', 'owner-last', 'no-device-id'];

// تجزئة FNV-1a ‏32-بت (حتمية، مستقرة عبر المنصات، بلا اعتماديات):
// نفس المعرّف = نفس الشريحة دائماً على أي جهاز. تُستخدم هنا وفي
// updater.js (نسخة CJS مطابقة) — والحزمة الذهبية W4-7 تثبّت تطابقهما.
export function fnv1a32(str) {
  let h = 0x811c9dc5;
  const s = String(str == null ? '' : str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// شريحة الجهاز 0..99 من معرّفه؛ والفارغ/الغائب = null (مجهول —
// لا يدخل أي تدرج جزئي، ويدخل فقط عند 100%).
export function deviceBucket(deviceId) {
  if (deviceId == null) return null;
  const id = String(deviceId).trim();
  if (!id) return null;
  return fnv1a32(id) % 100;
}

// نسبة التدرج من بيانات الإصدار: عدد صحيح 0..100؛ والغائب أو
// الفاسد أو خارج النطاق يُقصّ إلى النطاق، وغير الرقم إطلاقاً = 100
// (إصدار قديم بلا حقل rollout يُعامَل كتدرج مكتمل — لا يُحجب
// تحديث منشور قبل التدرج).
export function parseRolloutPct(raw, fallback = 100) {
  if (raw == null) return fallback; // الغائب ليس صفراً
  if (typeof raw === 'string' && raw.trim() === '') return fallback; // '' ليست صفراً — بل غياب
  const v = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (!Number.isFinite(v)) return fallback;
  const n = Math.floor(v);
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

// حقول التدرج من بيانات الإصدار (update.json): غائبة = مكتمل
// وغير موقوف — إصدار ما قبل التدرج يبقى متاحاً للكل.
export function parseManifestRollout(manifest) {
  const m = manifest && typeof manifest === 'object' ? manifest : {};
  return {
    rolloutPct: parseRolloutPct(m.rollout, 100),
    rolloutPaused: m.rolloutPaused === true,
  };
}

// هل التدرج مفعَّل؟ (ins_sync_upd='1' — افتراضياً مغلق).
export function updatesEnabled(raw) {
  return raw === '1' || raw === 1 || raw === true;
}

// إعدادات كاملة من خريطة خام (localStorage أو اختبار): الغائب/
// الفاسد يعود للافتراضي — لا يرمي أبداً.
export function parseUpdSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const deviceId = typeof r[UPD_KEYS.deviceId] === 'string' ? r[UPD_KEYS.deviceId].trim() : '';
  const ownerDeviceId = typeof r[UPD_KEYS.ownerDevice] === 'string' ? r[UPD_KEYS.ownerDevice].trim() : '';
  return {
    enabled: updatesEnabled(r[UPD_KEYS.upd]),
    deviceId,
    ownerDeviceId,
    bucket: deviceBucket(deviceId),
    isOwner: deviceId !== '' && ownerDeviceId !== '' && deviceId === ownerDeviceId,
  };
}

// هل هذا الجهاز هو «جهاز المستخدم الرئيسي» (قاعدة R10)؟
export function isOwnerDevice(deviceId, ownerDeviceId) {
  const d = String(deviceId == null ? '' : deviceId).trim();
  const o = String(ownerDeviceId == null ? '' : ownerDeviceId).trim();
  return d !== '' && o !== '' && d === o;
}

// أهلية الجهاز للتحديث عند نسبة تدرج معطاة.
// تُرجع {eligible, reason, bucket} حيث reason واحد من:
//   'ok' — في القناة.
//   'paused' — التدرج موقوف (يدوياً من الناشر أو تلقائياً بتقارير فشل).
//   'not-in-channel' — شريحة الجهاز خارج النسبة الحالية.
//   'owner-last' — جهاز المستخدم الرئيسي ينتظر اكتمال التدرج (100%).
//   'no-device-id' — بلا معرّف جهاز ونسبة جزئية (لا يُخاطَر به).
export function updateEligible({ deviceId, ownerDeviceId, rolloutPct, rolloutPaused }) {
  const pct = parseRolloutPct(rolloutPct, 100);
  const bucket = deviceBucket(deviceId);
  if (rolloutPaused === true) return { eligible: false, reason: 'paused', bucket };
  if (isOwnerDevice(deviceId, ownerDeviceId) && pct < 100) {
    return { eligible: false, reason: 'owner-last', bucket };
  }
  if (bucket === null) {
    return pct >= 100
      ? { eligible: true, reason: 'ok', bucket }
      : { eligible: false, reason: 'no-device-id', bucket };
  }
  return bucket < pct
    ? { eligible: true, reason: 'ok', bucket }
    : { eligible: false, reason: 'not-in-channel', bucket };
}

// تقرير تشغيل واحد — بلا بيانات شخصية بالبناء: الإصدار + النتيجة
// + فئة سبب ثابتة + الطابع الزمني فقط. أي حقل إضافي يُمرَّر
// (معرّف جهاز، بيانات عمل) يُسقَط عمداً هنا لا في المتصل.
export function makeRunReport({ version, ok, reason, at }) {
  const v = String(version == null ? '' : version).slice(0, 64);
  const code = UPD_HEALTH_REASONS.includes(reason) ? reason : ok ? 'ok' : 'unknown';
  const ts = Number.isFinite(Number(at)) ? Math.floor(Number(at)) : 0;
  return { v, ok: ok === true, reason: code, at: ts };
}

// تجميع التقارير: الإجمالي والناجح والفاشل ونسبة الفشل.
export function aggregateReports(reports) {
  const list = Array.isArray(reports) ? reports : [];
  const total = list.length;
  const failed = list.filter((r) => r && r.ok === false).length;
  const ok = total - failed;
  return { total, ok, failed, failRate: total > 0 ? failed / total : 0 };
}

// هل يُوقف التدرج تلقائياً؟ نعم عند بلوغ الحد الأدنى من التقارير
// وتجاوز نسبة الفشل العتبة (فشل واحد مبكر لا يوقف إصداراً كاملاً،
// والعتبة نفسها ثابتة هنا لا في الإعدادات — قرار نشر لا تفضيل
// جهاز؛ انظر ADR-039).
export function shouldPauseRollout(reports, opts = {}) {
  const min = Number.isFinite(opts.minReports) ? Math.floor(opts.minReports) : UPD_FAIL_MIN_REPORTS;
  const maxRate = Number.isFinite(opts.maxFailRate) ? opts.maxFailRate : UPD_FAIL_MAX_RATE;
  const agg = aggregateReports(reports);
  return agg.total >= min && agg.failRate > maxRate;
}

// فحص السلامة الموسَّع بعد التحديث (بدل عدّ الأخطاء فقط).
// env: { errors (عدد الأخطاء غير الملتقطة), uiOk (الواجهة مرسومة
// فعلاً: body بمحتوى), mirror (null = المرآة غير جاهزة بعد فتُتخطى
// لا تُفشِل؛ وإلا {ok, problems}) }.
// تُرجع {ok, failures: [فئات أسباب ثابتة]}.
export function runUpdateHealthCheck(env) {
  const e = env && typeof env === 'object' ? env : {};
  const failures = [];
  if (Number(e.errors || 0) > 0) failures.push('ui-errors');
  if (e.uiOk === false) failures.push('ui-missing');
  const m = e.mirror;
  if (m !== null && m !== undefined) {
    if (m.ok === false) {
      const probs = Array.isArray(m.problems) ? m.problems : [];
      const drift = probs.some((p) => String(p).includes('انحراف'));
      failures.push(drift ? 'mirror-drift' : 'verify-live');
    }
  }
  return { ok: failures.length === 0, failures };
}
