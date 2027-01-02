// التنبيهات المجدولة والتقارير الدورية — الموجة 4، الخطوة 4-4 (§4.7).
// غراء رفيع فوق window.amanCore (النواة النقية alerts.js): يجمع
// البيانات الحية (S) ويمررها للنواة، ويدفع نتائجها إلى alerts()
// فيُرى التنبيه المجدول في مركز التنبيهات نفسه (بطاقة لوحة التحكم
// «التنبيهات والمتابعة» + نافذة الجرس) وتُحدَّث شارة العدد في
// الشريط العلوي. التنبيه لا يحجب العمل أبداً: لا نوافذ قسرية،
// والفحص المجدول يحدّث الشارة فقط — أما إعادة رسم لوحة التحكم
// فتبقى على التنقل (alerts() تُحسب عند كل go) وعلى التحديث
// التلقائي في واجهة Vue.
// كل شيء خلف مفتاح ins_sync_alerts (افتراضياً مغلق) — والمغلق =
// لا تنبيهات مجدولة ولا تذكيرات تقارير ولا فاصل يعمل.
// الملف متطابق بين سطح المكتب وأندرويد (على نمط aman-v19-sync.js).
// يعتمد على عموميات index.html وقت التشغيل فقط: S/CS/PY/reconAll/
// GOOD/alerts/go/toast — كلها تُقرأ بحذر (typeof) فلا يرمي الغراء
// أبداً خارج try.
// انحراف موثق عن §4.7: «فاصل في العملية الرئيسية» يُنفَّذ هنا
// بفاصل في الـ renderer (setInterval كل 15 دقيقة + فحص عند الفتح)
// لا في عملية Electron الرئيسية — لأن الرئيسية لا تملك S أصلاً،
// وكل مؤقتات التطبيق (cloudSync كل 45 ثانية، tick للمهام) تعيش
// في الـ renderer بالنمط نفسه. الفحص عند الفتح يغطي أندرويد
// (لا عملية رئيسية فيه أصلاً) وسطح المكتب معاً.
// والتوليد الدوري تذكير لا حفظ صامت: desk.pdf يعرض حوار حفظ
// دائماً وgetDL ينزّل بنقرة — فلا مسار حفظ صامت اليوم؛ والتذكير
// يفتح منشئ التقارير (rpx) والتوليد فيه بنقرة واحدة PDF/Excel
// (انظر ADR-038).
(function () {
  'use strict';
  if (window.__amanAlerts) return;
  var G = window.__amanAlerts = {};
  var log = function () { try { console.log.apply(console, ['[alerts]'].concat([].slice.call(arguments))); } catch (e) {} };
  function core() { try { return window.amanCore || null; } catch (e) { return null; } }
  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (e) {} }
  var KEYS = { alerts: 'ins_sync_alerts', confirmDays: 'ins_alert_confirm_days', payDays: 'ins_alert_pay_days', licenseDays: 'ins_alert_license_days', reportFreq: 'ins_report_freq', reportLastWeekly: 'ins_report_last_weekly', reportLastMonthly: 'ins_report_last_monthly', lastCheck: 'ins_alerts_last_check' };

  // مفعّلة؟ (ins_sync_alerts='1' — افتراضياً مغلق).
  G.enabled = function () {
    try { return lsGet(KEYS.alerts) === '1'; } catch (e) { return false; }
  };
  // إعدادات كاملة بتسامح النواة (الغائب/الفاسد يعود للافتراضي).
  G.settings = function () {
    var c = core();
    var raw = {};
    Object.keys(KEYS).forEach(function (k) { raw[KEYS[k]] = lsGet(KEYS[k]); });
    try { if (c && c.parseAlertSettings) return c.parseAlertSettings(raw); } catch (e) {}
    return { enabled: false, confirmDays: 7, payDays: 7, licenseDays: 30, reportFreq: 'monthly', reportLastWeekly: 0, reportLastMonthly: 0 };
  };
  // عدد الصفوف غير المطابقة لكل شهر — من reconAll نفسه (المحرك،
  // بلا إعادة مطابقة): GOOD معروفة في index.html.
  function unmatchedByMonth() {
    var out = {};
    try {
      if (typeof reconAll !== 'function') return out;
      var months = [];
      try {
        var pay = (typeof PY === 'function') ? PY() : [];
        pay.forEach(function (b) { if (b && b.month && months.indexOf(b.month) < 0) months.push(b.month); });
      } catch (e) {}
      var good = (typeof GOOD !== 'undefined' && GOOD) ? GOOD : ['ok'];
      months.forEach(function (m) {
        try {
          var r = reconAll(m);
          var n = 0;
          (r.it || []).forEach(function (i) { if (good.indexOf(i.t) < 0) n++; });
          out[m] = n;
        } catch (e) {}
      });
    } catch (e) {}
    return out;
  }
  // مدخل النواة من البيانات الحية.
  function collectInput() {
    var cars = [], emps = [], pay = [];
    try { cars = (typeof CS === 'function') ? CS() : []; } catch (e) {}
    try { emps = (typeof S !== 'undefined' && S && S.emps) ? S.emps : []; } catch (e) {}
    try { pay = (typeof PY === 'function') ? PY() : []; } catch (e) {}
    return { cars: cars, emps: emps, pay: pay, unmatchedByMonth: unmatchedByMonth() };
  }
  // حساب واحد (النواة) — يعيد {license, confirm, pay, reports} أو
  // الكل فارغاً عند إغلاق المفتاح أو غياب النواة. لا يرمي أبداً.
  G.compute = function () {
    var c = core();
    var st = G.settings();
    if (!st.enabled || !c || !c.computeScheduledAlerts) return { license: [], confirm: [], pay: [], reports: [] };
    try { return c.computeScheduledAlerts(collectInput(), st, Date.now()); } catch (e) { log('compute:', e && e.message); return { license: [], confirm: [], pay: [], reports: [] }; }
  };
  // دفع التنبيهات المجدولة إلى قائمة alerts() (تُستدعى من alerts()
  // نفسها بعد xal/xal2). قواعد منع التكرار:
  // - الرخصة: تُتخطى إن وُجد تنبيه سيارات أصلاً (xal يغطي الرخصة
  //   ضمن «ترخيص أو تأمين أو فحص» — والقاعدة نفسها تُختبر في
  //   النواة W4-6؛ والغراء يمنع ظهور التنبيه مرتين).
  // - التأكيد: نص «منذ أكثر من N يوماً» يميّزه عن عدّاد xal2 العام.
  // - الكشوف: عنصر لكل شهر (يحمل month فيفتح المطابقة على الشهر).
  // - التقارير: تذكير يفتح منشئ التقارير (g='rpx').
  G.pushScheduled = function (list) {
    if (!list || !G.enabled()) return list;
    var r = G.compute();
    var hasCars = list.some(function (a) { return a && a.g === 'cars'; });
    if (r.license.length && !hasCars) {
      var worst = r.license.some(function (x) { return x.severity === 'r'; }) ? 'r' : 'w';
      var n = r.license.length;
      list.push({ s: worst, i: 'car', t: n === 1 ? 'رخصة السيارة ' + (r.license[0].plate || '') + ' ' + (r.license[0].daysLeft < 0 ? 'منتهية منذ ' + r.license[0].daysLeft * -1 + ' يوم' : r.license[0].daysLeft === 0 ? 'تنتهي اليوم' : 'تنتهي خلال ' + r.license[0].daysLeft + ' يوم') : n + ' رخصة سيارة تنتهي خلال ' + G.settings().licenseDays + ' يوماً', g: 'cars', cf: 'w', k: 'w4-lic' });
    }
    if (r.confirm.length) {
      var mx = Math.max.apply(null, r.confirm.map(function (x) { return x.waitedDays; }));
      list.push({ s: 'w', i: 'clock', t: r.confirm.length === 1 ? '«' + r.confirm[0].name + '» بانتظار رسالة تأكيد منذ أكثر من ' + G.settings().confirmDays + ' أيام' : r.confirm.length + ' موظفين بانتظار رسالة تأكيد منذ أكثر من ' + G.settings().confirmDays + ' أيام (أقدمهم ' + mx + ' يوماً)', g: 'emp', x: 'cfp', k: 'w4-cf' });
    }
    r.pay.forEach(function (p) {
      list.push({ s: 'w', i: 'layers', t: 'كشف شهر ' + (typeof my === 'function' ? my(p.month) : p.month) + ' به ' + p.unmatched + ' صف غير مطابق منذ ' + p.waitedDays + ' يوماً', g: 'rec', month: p.month, k: 'w4-pay-' + p.month });
    });
    r.reports.forEach(function (rep) {
      list.push({ s: 'i', i: 'sheet', t: (rep.kind === 'weekly' ? 'التقرير الأسبوعي' : 'التقرير الشهري') + ' مستحق — اضغط لتوليده من منشئ التقارير', g: 'rpx', k: 'w4-rpt-' + rep.kind });
    });
    return list;
  };
  // تحديث شارة الجرس في الشريط العلوي (نفس سطر go() حرفياً).
  G.refreshBadge = function () {
    try {
      if (typeof alerts !== 'function' || typeof $ !== 'function') return;
      var bell = $('bell');
      if (!bell) return;
      var n = alerts().length;
      bell.innerHTML = ic('bell', 18) + (n ? '<span class=dot>' + n + '</span>' : '');
    } catch (e) {}
  };
  // فحص مجدول واحد: يعيد الحساب، ويسجّل وقت الفحص، ويحدّث الشارة.
  // لا يعيد رسم الصفحة ولا يفتح أي نافذة — التنبيه لا يحجب العمل.
  G.check = function () {
    if (!G.enabled()) return null;
    var r = null;
    try { r = G.compute(); } catch (e) { log('check:', e && e.message); }
    try { lsSet(KEYS.lastCheck, Date.now()); } catch (e) {}
    try { G.refreshBadge(); } catch (e) {}
    try { G.hookReportGeneration(); } catch (e) {}
    return r;
  };
  // تسجيل توليد تقرير (PDF) كآخر توليد للنوع المستحق حالياً — فيختفي
  // التذكير حتى الفترة التالية. يُغلَّف AmanRpt.doPdf مرة واحدة
  // (idempotent)؛ وإن لم يوجد AmanRpt بعد يُعاد المحاولة عند كل فحص.
  var hookedPdf = false;
  G.hookReportGeneration = function () {
    if (hookedPdf) return;
    try {
      if (!window.AmanRpt || typeof window.AmanRpt.doPdf !== 'function') return;
      var orig = window.AmanRpt.doPdf;
      window.AmanRpt.doPdf = function () {
        var res = orig.apply(this, arguments);
        try {
          if (res && typeof res.then === 'function') {
            res.then(function (r) {
              if (!r || r.ok === false) return;
              G.markReportGenerated();
            }).catch(function () {});
          } else { G.markReportGenerated(); }
        } catch (e) {}
        return res;
      };
      hookedPdf = true;
    } catch (e) {}
  };
  // علّم الأنواع المستحقة حالياً كمُولَّدة الآن.
  G.markReportGenerated = function () {
    try {
      var st = G.settings();
      if (!st.enabled) return;
      var now = Date.now();
      var c = core();
      if (!c || !c.reportDue) return;
      if (st.reportFreq === 'weekly' && c.reportDue('weekly', st.reportLastWeekly, now).due) lsSet(KEYS.reportLastWeekly, now);
      if (st.reportFreq === 'monthly' && c.reportDue('monthly', st.reportLastMonthly, now).due) lsSet(KEYS.reportLastMonthly, now);
    } catch (e) {}
  };
  // المجدول: فحص عند الفتح + فاصل كل 15 دقيقة. يبدأ مرة واحدة فقط،
  // ولا يبدأ إطلاقاً والمفتاح مغلق (فيُعاد فحص المفتاح عند كل بدء).
  var started = false;
  G.startScheduler = function () {
    if (started) return;
    started = true;
    try { G.check(); } catch (e) {}
    try {
      var c = core();
      var ms = (c && c.ALERT_CHECK_MS) || 15 * 60 * 1000;
      setInterval(function () { try { G.check(); } catch (e) {} }, ms);
    } catch (e) {}
  };
  // بدء تلقائي عند تحميل الملف (بعد كل سكربتات index.html).
  try { G.startScheduler(); } catch (e) {}
})();
