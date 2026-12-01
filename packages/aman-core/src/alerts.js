// التنبيهات المجدولة والتقارير الدورية — الموجة 4، الخطوة 4-4 (§4.7 من
// مسودة الموجة 4 + ADR-038).
// دوال نقية فوق بيانات المتجر (S) — بلا DOM وبلا شبكة وبلا قراءة
// localStorage: الغراء (aman-v20-alerts.js) يقرأ الإعدادات والبيانات
// الحية ويمررها هنا، والحزمة الذهبية W4-6 تختبر هذا الملف مباشرة
// بمؤقتات وهمية (ساعة محقونة) وبيانات اصطناعية.
//
// القواعد الثلاث (الافتراضيات في الإعدادات لا في الكود — القيم أدناه
// هي ما يُستخدم عند غياب الإعداد أو فساده):
//   1. رخصة سيارة تنتهي خلال 30 يوماً (ins_alert_license_days) —
//      حقل licExp فقط (الرخصة نفسها، لا التأمين ولا الفحص)؛ والمنتهية
//      أصلاً (أيام سالبة) تدخل أيضاً بشدة 'r' لأنها أخطر من القريبة.
//   2. طلب دخول/خروج بانتظار رسالة تأكيد أكثر من N يوماً
//      (ins_alert_confirm_days، افتراضي 7) — الحالة هي «بانتظار
//      التأكيد» (cfOf: inSt/outSt)، وتاريخ الانتظار هو تاريخ طلب
//      الالتحاق/الاستقالة (reqInDate/reqOutDate) ثم تاريخ البدء/
//      الانتهاء (start/end)؛ وبلا أي تاريخ لا يمكن تقدير المدة
//      فيُستبعد السجل (لا يُخمن تاريخاً).
//   3. كشف مرتبات بصفوف غير مطابقة بعد M يوماً (ins_alert_pay_days،
//      افتراضي 7) — تاريخ الرفع هو batch.at (impP يحفظه يوم الرفع)،
//      وعدد غير المطابق يُحسب خارجاً بـ reconAll (المحرك نفسه —
//      هذه الطبقة لا تعيد المطابقة) ويُمرَّر كخريطة شهر ← عدد.
// التقارير الدورية (أسبوعي/شهري — ins_report_freq، افتراضي
// 'monthly'): استحقاق تقويمي خالص — الأسبوعي بعد 7 أيام من آخر
// توليد مسجل، والشهري عند تغير الشهر عن آخر توليد مسجل؛ و«لا توليد
// مسجل أبداً» = مستحق (تقرير الأساس الأول). التوليد نفسه تذكير
// في مركز التنبيهات لا إرسال تلقائي (ADR-038): لا بريد ولا رسائل،
// والحفظ الصامت غير ممكن اليوم لأن desk.pdf يعرض حوار حفظ دائماً
// وgetDL ينزّل بنقرة — فالتذكير يفتح منشئ التقارير (rpx) والتوليد
// فيه بنقرة واحدة (PDF/Excel).
//
// ملاحظة عن التوقيت: كل التواريخ ISO (YYYY-MM-DD) وتُقارن بأيام
// تقويمية (UTC منتصف الليل) لا بطوابع ميلي ثانية — فلا يهم اختلاف
// ساعة الجهاز؛ و«أكثر من N يوماً» تعني waitedDays > N حصراً
// (N نفسه لا يُنبّه)، و«خلال 30 يوماً» تعني daysLeft <= 30
// (30 نفسها تُنبّه).
export const ALERT_CONFIRM_PENDING = 'بانتظار التأكيد';
export const ALERT_LICENSE_DAYS_DEFAULT = 30;
export const ALERT_CONFIRM_DAYS_DEFAULT = 7;
export const ALERT_PAY_DAYS_DEFAULT = 7;
export const ALERT_REPORT_FREQ_DEFAULT = 'monthly';
export const ALERT_CHECK_MS = 15 * 60 * 1000; // فاصل المجدول: 15 دقيقة
export const ALERT_KEYS = {
  alerts: 'ins_sync_alerts', // مفتاح القلب (4-4) — افتراضياً مغلق
  confirmDays: 'ins_alert_confirm_days', // N — افتراضي 7
  payDays: 'ins_alert_pay_days', // M — افتراضي 7
  licenseDays: 'ins_alert_license_days', // نافذة الرخصة — افتراضي 30
  reportFreq: 'ins_report_freq', // off | weekly | monthly — افتراضي monthly
  reportLastWeekly: 'ins_report_last_weekly', // ميلي ثانية — آخر توليد أسبوعي
  reportLastMonthly: 'ins_report_last_monthly', // ميلي ثانية — آخر توليد شهري
  lastCheck: 'ins_alerts_last_check', // ميلي ثانية — آخر فحص مجدول
};
export const ALERT_REPORT_FREQS = ['off', 'weekly', 'monthly'];

// عدد صحيح موجب من الإعدادات (نص أو عدد)؛ وأي قيمة أخرى تعود للافتراضي.
export function parseAlertDays(raw, fallback) {
  const v = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (!Number.isFinite(v)) return fallback;
  const n = Math.floor(v);
  if (n < 0 || n > 3650) return fallback;
  return n;
}

// تردد التقارير من الإعدادات: قيمة معروفة فقط، وإلا الافتراضي.
export function parseReportFreq(raw, fallback = ALERT_REPORT_FREQ_DEFAULT) {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
  if (ALERT_REPORT_FREQS.includes(v)) return v;
  return fallback;
}

// هل التنبيهات المجدولة مفعّلة؟ (ins_sync_alerts='1' — افتراضياً مغلق).
export function alertsEnabled(raw) {
  return raw === '1' || raw === 1 || raw === true;
}

// إعدادات كاملة من خريطة خام (localStorage أو اختبار): كل حقل يُحلَّل
// بتسامح، والغائب/الفاسد يعود للافتراضي — لا يرمي أبداً.
export function parseAlertSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: alertsEnabled(r[ALERT_KEYS.alerts]),
    confirmDays: parseAlertDays(r[ALERT_KEYS.confirmDays], ALERT_CONFIRM_DAYS_DEFAULT),
    payDays: parseAlertDays(r[ALERT_KEYS.payDays], ALERT_PAY_DAYS_DEFAULT),
    licenseDays: parseAlertDays(r[ALERT_KEYS.licenseDays], ALERT_LICENSE_DAYS_DEFAULT),
    reportFreq: parseReportFreq(r[ALERT_KEYS.reportFreq]),
    reportLastWeekly: Number(r[ALERT_KEYS.reportLastWeekly]) || 0,
    reportLastMonthly: Number(r[ALERT_KEYS.reportLastMonthly]) || 0,
  };
}

// فرق الأيام التقويمية (b - a) لتاريخين ISO؛ وNaN إن كان أحدهما غير صالح.
export function daysBetween(aISO, bISO) {
  const a = Date.parse(String(aISO || '') + 'T00:00:00Z');
  const b = Date.parse(String(bISO || '') + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  return Math.round((b - a) / 86400000);
}

// «اليوم» كتاريخ ISO من طابع ميلي ثانية (للحقن في الاختبارات).
export function isoDay(ms) {
  const d = new Date(ms);
  return d.toISOString().slice(0, 10);
}

// ---------- القاعدة 1: رخصة تنتهي خلال النافذة ----------
// يعيد [{carId, plate, licExp, daysLeft, severity}] مرتبة بالأقرب
// انتهاءً؛ daysLeft سالب = منتهية. بلا licExp يُستبعد (لا يُخمن).
export function licenseAlerts(cars, licenseDays, todayISO) {
  const out = [];
  for (const c of cars || []) {
    if (!c || !c.licExp) continue;
    const daysLeft = daysBetween(todayISO, c.licExp);
    if (!Number.isFinite(daysLeft)) continue;
    if (daysLeft > licenseDays) continue;
    out.push({
      carId: c.id || '',
      plate: c.plate || '',
      licExp: c.licExp,
      daysLeft,
      severity: daysLeft < 0 ? 'r' : 'w',
    });
  }
  out.sort((a, b) => a.daysLeft - b.daysLeft);
  return out;
}

// حالة رسالة التأكيد لموظف (مرآة cfOf في index.html): دخول يستخدم
// inSt/inDt، وخروج (مستقيل) يستخدم outSt/outDt.
function confirmState(e) {
  const out = e.status === 'resigned';
  return {
    kind: out ? 'out' : 'in',
    st: out ? (e.outSt || '') : (e.inSt || ''),
    reqDate: out ? (e.reqOutDate || '') : (e.reqInDate || ''),
    fallDate: out ? (e.end || '') : (e.start || ''),
  };
}

// ---------- القاعدة 2: بانتظار رسالة تأكيد أكثر من N يوماً ----------
// يعيد [{empId, name, kind, waitedDays, baseDate}] مرتبة بالأقدم
// انتظاراً. waitedDays > N حصراً؛ وبلا تاريخ أساس يُستبعد.
export function confirmAlerts(emps, confirmDays, todayISO) {
  const out = [];
  for (const e of emps || []) {
    if (!e) continue;
    const s = confirmState(e);
    if (s.st !== ALERT_CONFIRM_PENDING) continue;
    const base = s.reqDate || s.fallDate;
    if (!base) continue;
    const waited = daysBetween(base, todayISO);
    if (!Number.isFinite(waited)) continue;
    if (waited <= confirmDays) continue;
    out.push({
      empId: e.id || '',
      name: e.name || '',
      kind: s.kind,
      waitedDays: waited,
      baseDate: base,
    });
  }
  out.sort((a, b) => b.waitedDays - a.waitedDays);
  return out;
}

// ---------- القاعدة 3: كشف بصفوف غير مطابقة بعد M يوماً ----------
// batches: صفوف S.pay ({month, at})؛ وunmatchedByMonth: خريطة
// شهر ← عدد الصفوف غير المطابقة (من reconAll خارجاً). يُجمَّع كل شهر
// بأقدم تاريخ رفع فيه؛ ويعيد [{month, unmatched, waitedDays,
// oldestAt}] مرتبة بالأقدم رفعاً.
export function payAlerts(batches, unmatchedByMonth, payDays, todayISO) {
  const byMonth = {};
  for (const b of batches || []) {
    if (!b || !b.month || !b.at) continue;
    const cur = byMonth[b.month];
    if (!cur || String(b.at) < String(cur)) byMonth[b.month] = String(b.at);
  }
  const out = [];
  for (const month of Object.keys(byMonth).sort()) {
    const unmatched = Number((unmatchedByMonth || {})[month]) || 0;
    if (unmatched <= 0) continue;
    const waited = daysBetween(byMonth[month], todayISO);
    if (!Number.isFinite(waited)) continue;
    if (waited <= payDays) continue;
    out.push({ month, unmatched, waitedDays: waited, oldestAt: byMonth[month] });
  }
  return out;
}

// ---------- التقارير الدورية: الاستحقاق التقويمي ----------
// kind: 'weekly' | 'monthly'؛ وlastRunMs: آخر توليد مسجل (0 = أبداً).
// يعيد {due, periodKey}: الأسبوعي مستحق بعد 7 أيام كاملة من آخر
// توليد (ومستحق فوراً إن لم يولَّد أبداً)؛ والشهري مستحق عند تغير
// الشهر التقويمي عن آخر توليد (ومستحق فوراً إن لم يولَّد أبداً).
// periodKey مفتاح الفترة الحالية لإزالة تكرار التذكير ('2026-W48'
// للأسبوعي ISO، 'YYYY-MM' للشهري).
export function reportDue(kind, lastRunMs, nowMs) {
  const now = new Date(nowMs);
  if (kind === 'weekly') {
    const periodKey = isoWeekKey(now);
    if (!lastRunMs) return { due: true, periodKey };
    const due = nowMs - lastRunMs >= 7 * 86400000;
    return { due, periodKey };
  }
  const periodKey = now.toISOString().slice(0, 7);
  if (!lastRunMs) return { due: true, periodKey };
  const last = new Date(lastRunMs).toISOString().slice(0, 7);
  return { due: last !== periodKey, periodKey };
}

// مفتاح أسبوع ISO (YYYY-Www) — الاثنين أول الأسبوع.
export function isoWeekKey(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return t.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

// ---------- التجميع: كل التنبيهات المجدولة دفعة واحدة ----------
// input: {cars, emps, pay, unmatchedByMonth}؛ وsettings من
// parseAlertSettings؛ وnowMs للساعة المحقونة (افتراضياً Date.now()).
// يعيد {license, confirm, pay, reports} حيث reports قائمة بكل نوع
// مستحق حسب التردد ({kind, periodKey}) — فارغة إن كان التردد 'off'.
// بلا إعدادات مفعّلة يعيد الكل فارغاً (المجدول لا يعمل والمفتاح مغلق).
export function computeScheduledAlerts(input, settings, nowMs) {
  const empty = { license: [], confirm: [], pay: [], reports: [] };
  if (!settings || !settings.enabled) return empty;
  const now = Number(nowMs) || Date.now();
  const today = isoDay(now);
  const inp = input || {};
  const license = licenseAlerts(inp.cars, settings.licenseDays, today);
  const confirm = confirmAlerts(inp.emps, settings.confirmDays, today);
  const pay = payAlerts(inp.pay, inp.unmatchedByMonth, settings.payDays, today);
  const reports = [];
  if (settings.reportFreq === 'weekly') {
    const r = reportDue('weekly', settings.reportLastWeekly, now);
    if (r.due) reports.push({ kind: 'weekly', periodKey: r.periodKey });
  } else if (settings.reportFreq === 'monthly') {
    const r = reportDue('monthly', settings.reportLastMonthly, now);
    if (r.due) reports.push({ kind: 'monthly', periodKey: r.periodKey });
  }
  return { license, confirm, pay, reports };
}

// عدد التنبيهات المجدولة الكلي (لشارة الشريط العلوي).
export function scheduledAlertCount(computed) {
  if (!computed) return 0;
  return (
    (computed.license || []).length +
    (computed.confirm || []).length +
    (computed.pay || []).length +
    (computed.reports || []).length
  );
}
