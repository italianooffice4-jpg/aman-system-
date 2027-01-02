// قواعد تنبيه بلا كود + مسارات موافقة — الموجة 5، المرحلة 5-3 (§4.4 +
// ADR-046).
// غراء رفيع فوق window.amanCore (النواة النقية ai-rules.js): يجمع
// البيانات الحية (S) ويمررها للنواة، ويدفع نتائج القواعد إلى
// alerts() فيُرى تنبيه القاعدة في مركز التنبيهات نفسه (بطاقة لوحة
// التحكم «التنبيهات والمتابعة» + نافذة الجرس) — فإجراءا «نبّهني»
// و«أظهر في لوحة التحكم» يدفعان إلى القائمة نفسها لأن البطاقة
// والجرس يقرآن alerts() نفسها؛ وإجراء «أضف مهمة» يضيف مهمة فعلية
// إلى S.tasks (بلا تكرار بالمعرّف) مع إشعار في المركز.
// وخطوة الموافقة: أي فعل مؤثر يمر بـ requestApproval قبل تنفيذه —
// معاينة ما سيتغير بالضبط، وتأكيد واحد، وتأكيد ثانٍ بكتابة كلمة
// «تأكيد» للحذف والتعديل الجماعي فقط، والقرار (موافقة/رفض) يُسجَّل
// في سجل التدقيق عبر lg() (المسار نفسه الذي تسلكه قرارات طابور
// المراجعة في 4-3 — S.log + stageLog إلى المرآة).
// كل شيء خلف مفتاح ins_ai_rules (افتراضياً مغلق) — والمغلق = لا
// تقييم قواعد ولا تنبيهات قواعد ولا فاصل يعمل. القاعدة المعطلة
// منفردة (enabled:false) لا تُقيَّم حتى والمفتاح العام مفتوح.
// الملف متطابق بين سطح المكتب وأندرويد (على نمط aman-v20-alerts.js).
// يعتمد على عموميات index.html وقت التشغيل فقط: S/CS/PY/reconAll/
// GOOD/alerts/go/toast/lg/save/openM/closeM/esc/$ — كلها تُقرأ
// بحذر (typeof) فلا يرمي الغراء أبداً خارج try.
(function () {
  'use strict';
  if (window.__amanRules) return;
  var G = window.__amanRules = {};
  var log = function () { try { console.log.apply(console, ['[rules]'].concat([].slice.call(arguments))); } catch (e) {} };
  function core() { try { return window.amanCore || null; } catch (e) { return null; } }
  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (e) {} }
  var KEYS = { rules: 'ins_ai_rules', store: 'ins_alert_rules', lastCheck: 'ins_ai_rules_last_check' };
  var CONFIRM_WORD = 'تأكيد';
  // مطابقة كلمة التأكيد الثانية (تخفيف 15.11.12): الهمزة والتشكيل
  // لا يفرّقان — «تاكيد» و«تأكيد» و«تَأكِيد» كلها مقبولة. النواة
  // (window.amanCore.matchesConfirmWord) هي المرجع عند توفرها؛
  // وإلا نسخة محلية بنفس المنطق (لنواة قديمة). نص العرض للمستخدم
  // يفضل «تأكيد» — الترخية في المطابقة فقط.
  function confirmWordMatches(word) {
    try {
      var c = core();
      if (c && typeof c.matchesConfirmWord === 'function') return c.matchesConfirmWord(word);
    } catch (e) {}
    if (typeof word !== 'string') return false;
    var n = word.replace(/[ًٌٍَُِّْٰ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
    return n !== '' && n === 'تاكيد';
  }

  // مفعّلة؟ (ins_ai_rules='1' — افتراضياً مغلق).
  G.enabled = function () {
    try { return lsGet(KEYS.rules) === '1'; } catch (e) { return false; }
  };
  // القواعد المحفوظة بتسامح النواة (الفاسد يُسقَط، والمكرر يُحفظ أوله).
  G.rules = function () {
    var c = core();
    var raw = lsGet(KEYS.store);
    try { if (c && c.parseAlertRules) return c.parseAlertRules(raw); } catch (e) {}
    try { var a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  };
  // حفظ القواعد (بعد تطبيع النواة) — يعيد المحفوظة فعلاً.
  G.saveRules = function (rules) {
    var c = core();
    var kept = rules;
    try { if (c && c.parseAlertRules) kept = c.parseAlertRules(rules); } catch (e) {}
    try { lsSet(KEYS.store, JSON.stringify(kept || [])); } catch (e) {}
    return kept || [];
  };
  // عدد الصفوف غير المطابقة لكل شهر — من reconAll نفسه (المحرك،
  // بلا إعادة مطابقة): نسخة الغراء في aman-v20-alerts.js نفسها.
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
  // تقييم واحد (النواة) — يعيد [{ruleId, field, action, count,
  // matches}] أو [] عند إغلاق المفتاح أو غياب النواة. لا يرمي أبداً.
  G.compute = function () {
    var c = core();
    if (!G.enabled() || !c || !c.evaluateAlertRules) return [];
    try { return c.evaluateAlertRules(G.rules(), collectInput(), Date.now()); } catch (e) { log('compute:', e && e.message); return []; }
  };
  // معاينة قاعدة (مسودة أو معطلة) على البيانات الحية — قراءة فقط،
  // لا تفعّل ولا تنبّه ولا تضيف مهمة. تعيد {ok, rule, count, sample}.
  G.preview = function (rule) {
    var c = core();
    if (!c || !c.previewAlertRule) return { ok: false, reason: 'no-core' };
    try { return c.previewAlertRule(rule, collectInput(), Date.now()); } catch (e) { return { ok: false, reason: 'error' }; }
  };
  // نص تنبيه واحد لنتيجة قاعدة (عربي مختصر كما في 4-4).
  function alertText(res) {
    var n = res.count;
    if (res.field === 'license') {
      if (n === 1) {
        var x = res.matches[0];
        return 'قاعدة «' + res.ruleId + '»: رخصة السيارة ' + (x.plate || '') + ' ' + (x.daysLeft < 0 ? 'منتهية منذ ' + (x.daysLeft * -1) + ' يوم' : x.daysLeft === 0 ? 'تنتهي اليوم' : 'تنتهي خلال ' + x.daysLeft + ' يوم');
      }
      return 'قاعدة «' + res.ruleId + '»: ' + n + ' رخصة سيارة تنتهي قريباً';
    }
    if (res.field === 'confirm') {
      if (n === 1) return 'قاعدة «' + res.ruleId + '»: «' + (res.matches[0].name || '') + '» بانتظار رسالة تأكيد منذ أكثر من ' + res.matches[0].waitedDays + ' أيام';
      var mx = Math.max.apply(null, res.matches.map(function (m) { return m.waitedDays; }));
      return 'قاعدة «' + res.ruleId + '»: ' + n + ' موظفين بانتظار رسالة تأكيد (أقدمهم ' + mx + ' يوماً)';
    }
    if (n === 1) {
      var p = res.matches[0];
      return 'قاعدة «' + res.ruleId + '»: كشف شهر '  + (typeof my === 'function' ? my(p.month) : p.month) + ' به ' + p.unmatched + ' صف غير مطابق منذ ' + p.waitedDays + ' يوماً';
    }
    return 'قاعدة «' + res.ruleId + '»: ' + n + ' كشوف بصفوف غير مطابقة';
  }
  function alertTarget(res) {
    return res.field === 'license' ? 'cars' : res.field === 'confirm' ? 'emp' : 'rec';
  }
  function alertSeverity(res) {
    if (res.field === 'license' && res.matches.some(function (x) { return x.daysLeft < 0; })) return 'r';
    return 'w';
  }
  // إضافة مهمة من قاعدة (إجراء «أضف مهمة»): بلا تكرار بالمعرّف
  // 'rule-<ruleId>-<key>'، والعنوان من نص التنبيه نفسه. تعيد true
  // إن أُضيفت مهمة جديدة فعلاً.
  function addRuleTask(res, match) {
    try {
      var key = match.carId || match.empId || match.month || 'x';
      var id = 'rule-' + res.ruleId + '-' + key;
      var tasks = (typeof TS === 'function') ? TS() : [];
      if (tasks.some(function (t) { return t && t.id === id; })) return false;
      var today = new Date().toISOString().slice(0, 10);
      tasks.push({ id: id, title: alertText({ ruleId: res.ruleId, field: res.field, action: 'task', count: 1, matches: [match] }), due: today, done: false });
      if (typeof save === 'function') save();
      return true;
    } catch (e) { return false; }
  }
  // دفع نتائج القواعد إلى قائمة alerts() (تُستدعى من alerts()
  // نفسها بعد pushScheduled). إجراء «أضف مهمة» يضيف مهمة لكل
  // مطابقة (بلا تكرار) + إشعار واحد في المركز؛ وإجراءا «نبّهني»
  // و«أظهر في لوحة التحكم» يدفعان إشعاراً في المركز (والبطاقة
  // والجرس يقرآن القائمة نفسها).
  G.pushRuleAlerts = function (list) {
    if (!list || !G.enabled()) return list;
    var res = G.compute();
    res.forEach(function (r) {
      if (r.action === 'task') {
        var added = 0;
        r.matches.forEach(function (m) { if (addRuleTask(r, m)) added++; });
        list.push({ s: alertSeverity(r), i: 'clip', t: alertText(r) + (added ? ' — أُضيفت ' + added + ' مهمة' : ' — المهمة موجودة أصلاً'), g: alertTarget(r), k: 'w5-rule-' + r.ruleId });
      } else {
        if (r.field === 'pay') {
          r.matches.forEach(function (p) {
            list.push({ s: 'w', i: 'layers', t: alertText({ ruleId: r.ruleId, field: 'pay', action: r.action, count: 1, matches: [p] }), g: 'rec', month: p.month, k: 'w5-rule-' + r.ruleId + '-' + p.month });
          });
        } else {
          list.push({ s: alertSeverity(r), i: 'bell', t: alertText(r), g: alertTarget(r), k: 'w5-rule-' + r.ruleId });
        }
      }
    });
    return list;
  };
  // ---------- خطوة الموافقة ----------
  // بناء HTML نافذة الموافقة (بلا DOM — يُختبر في الحزمة الذهبية):
  // المعاينة (ما الذي سيتغير بالضبط) + زرّا تأكيد/رفض؛ وإن لزم
  // تأكيد ثانٍ يُطلب في الخطوة نفسها بحقل كتابة كلمة «تأكيد».
  G.buildApprovalDialog = function (approval) {
    if (!approval) return '';
    var escFn = (typeof esc === 'function') ? esc : function (s) { return String(s == null ? '' : s); };
    var lines = (approval.previewLines || []).map(function (l) { return '<div style="padding:6px 0;border-bottom:1px solid var(--bd)">' + escFn(l) + '</div>'; }).join('');
    var second = approval.needsSecond
      ? '<p class="mut" style="margin-top:10px">هذا فعل خطر (حذف أو تعديل جماعي) — للتأكيد الثاني اكتب كلمة <b>«' + CONFIRM_WORD + '»</b> في الحقل أدناه:</p><input id="w5apSecond" placeholder="اكتب «' + CONFIRM_WORD + '»" autocomplete="off">'
      : '';
    return '<h3>تأكيد قبل التنفيذ</h3><p><b>' + escFn(approval.kindLabel || approval.kind) + '</b> — ' + escFn(approval.targetLabel || approval.target) + '</p><p class="mut">ما الذي سيتغير بالضبط:</p>' + lines + second + '<div class="row" style="margin-top:12px"><button class="btn d" id="w5apYes">نعم، نفّذ</button><button class="btn s" onclick="closeM()">رفض</button></div>';
  };
  // تسجيل قرار موافقة في سجل التدقيق (S.log + المرآة عبر lg —
  // المسار نفسه الذي تسلكه قرارات طابور المراجعة) + حفظ.
  function logDecision(approval, decision) {
    try {
      var c = core();
      var detail = (c && c.approvalLogDetail) ? c.approvalLogDetail(approval, decision) : ((decision && decision.verdict === 'approved' ? 'موافقة' : 'رفض') + ' على ' + (approval.kindLabel || approval.kind));
      if (typeof lg === 'function') lg(decision && decision.verdict === 'approved' ? 'موافقة على فعل مؤثر' : 'رفض فعل مؤثر', detail, approval.target);
      if (typeof save === 'function') save();
    } catch (e) {}
  }
  // معالجة قرار بلا DOM: تُمرَّر عبر البوابة، وتُسجَّل، ويُستدعى
  // المنفِّذ مرة واحدة فقط عند التصريح. تعيد نتيجة executeImpactful.
  G.decideApproval = function (approval, decision, onApproved) {
    var c = core();
    if (!c || !c.executeImpactful) return { ok: false, reason: 'no-core', executed: false };
    var res = c.executeImpactful(approval, decision, function () {
      if (typeof onApproved === 'function') return onApproved();
      return true;
    });
    try { logDecision(approval, decision); } catch (e) {}
    return res;
  };
  // خطوة الموافقة الكاملة (نافذة): تعرض المعاينة، وتجمع القرار
  // (مع كلمة التأكيد الثانية حيث تلزم)، ثم تمرره للبوابة. بلا
  // نافذة متاحة (openM) ترفض آمناً: لا تنفيذ بلا عرض معاينة.
  G.requestApproval = function (action, onApproved) {
    var c = core();
    if (!c || !c.buildApproval) return false;
    var approval = null;
    try { approval = c.buildApproval(action); } catch (e) {}
    if (!approval) return false;
    if (typeof openM !== 'function') { try { logDecision(approval, { verdict: 'rejected' }); } catch (e) {} return false; }
    try {
      openM(G.buildApprovalDialog(approval), 520);
      var yesBtn = (typeof $ === 'function') ? $('w5apYes') : null;
      if (!yesBtn) return false;
      yesBtn.onclick = function () {
        var decision = { verdict: 'approved' };
        if (approval.needsSecond) {
          var inp = (typeof $ === 'function') ? $('w5apSecond') : null;
          decision.second = inp ? inp.value : '';
          if (!confirmWordMatches(decision.second)) {
            try { if (typeof toast === 'function') toast('للتأكيد الثاني اكتب كلمة «' + CONFIRM_WORD + '» بالضبط'); } catch (e) {}
            return;
          }
        }
        try { if (typeof closeM === 'function') closeM(); } catch (e) {}
        var res = G.decideApproval(approval, decision, onApproved);
        try { if (typeof toast === 'function') toast(res.ok ? 'تم التنفيذ بعد موافقتك' : 'لم يُنفَّذ: ' + res.reason, res.ok ? 1 : 0); } catch (e) {}
      };
    } catch (e) { log('requestApproval:', e && e.message); return false; }
    return true;
  };
  // تحديث شارة الجرس (عبر __amanAlerts حيث يوجد، وإلا مباشرة).
  G.refreshBadge = function () {
    try {
      if (window.__amanAlerts && typeof window.__amanAlerts.refreshBadge === 'function') { window.__amanAlerts.refreshBadge(); return; }
      if (typeof alerts !== 'function' || typeof $ !== 'function') return;
      var bell = $('bell');
      if (!bell) return;
      bell.innerHTML = ic('bell', 18) + (alerts().length ? '<span class=dot>' + alerts().length + '</span>' : '');
    } catch (e) {}
  };
  // فحص مجدول واحد: يعيد التقييم، ويسجّل وقت الفحص، ويحدّث الشارة.
  // لا يعيد رسم الصفحة ولا يفتح أي نافذة — التنبيه لا يحجب العمل.
  G.check = function () {
    if (!G.enabled()) return null;
    var r = null;
    try { r = G.compute(); } catch (e) { log('check:', e && e.message); }
    try { lsSet(KEYS.lastCheck, Date.now()); } catch (e) {}
    try { G.refreshBadge(); } catch (e) {}
    return r;
  };
  // المجدول: فحص عند الفتح + فاصل كل 15 دقيقة (فاصل 4-4 نفسه).
  // يبدأ مرة واحدة فقط، ولا يبدأ إطلاقاً والمفتاح مغلق.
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
