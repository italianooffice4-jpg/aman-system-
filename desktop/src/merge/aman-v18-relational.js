// المرآة العلائقية — الموجة 2ب (DataService + الكتابة المزدوجة) + 2ج
// (القراءة من الجديد بوضع ظل + FTS5).
// غراء رفيع بين window.amanCore (الحزمة الملتزمة) والتطبيق (S/save/lg/sU).
// الملف متطابق بين سطح المكتب وأندرويد؛ المنصة تُكتشف داخليًا.
//   - سطح المكتب: المرآة فعّالة (sql.js في الـ renderer + ملف
//     aman-relational.db بجانب aman.db عبر IPC).
//   - أندرويد: المرآة خاملة افتراضيًا حتى قياسات الجهاز S-2/S-4 (Q2) —
//     التغليف فقط (sql.js + الحزمة) يصل الآن، والتفعيل قلب علامة لاحقًا.
//   - 2ج: محرك FTS5 المخصص (src/vendor/sqljs-fts5/) يُحمَّل أولاً؛ وإن
//     تعذّر فالحزمة الرسمية (node_modules) والقارئ يتحول لمسار LIKE.
//     القراءة من SQL في وضع ظل فقط (مفاتيح ins_read_<شاشة>، والافتراضي
//     json)؛ ولوحة التحكم أخيرة عمداً.
// القواعد (من مسودة §3.3/§4):
//   - الخطافات في index.html تستدعي G.mirrorSave() وG.stageLog() فقط؛
//     والغراء لا يرقّع save/lg/sU بنفسه أبدًا (هشاشة).
//   - mirrorSave() لا يرمي أبدًا — رميٌ داخل save() يكسر حفظة التطبيق.
//   - JSON أولاً دائماً: الغراء لا يكتب JSON؛ index.html كتبتها قبله.
//   - كتابة الملف مؤجلة 1500ms أو عند إخفاء الصفحة؛ وإن ضاع الملف
//     فـ JSON مصدر الحقيقة وتُعاد المرآة تلقائيًا (الشفاء الذاتي).
//   - L1: localStorage['ins_dualwrite']='0' يوقف المرآة بلا بناء.
(function () {
  'use strict';
  if (window.__amanRel) return;
  var G = window.__amanRel = {};
  var log = function () { try { console.log.apply(console, ['[rel]'].concat([].slice.call(arguments))); } catch (e) {} };
  var isDesktop = !!(window.desk && typeof window.desk.dbStatus === 'function');
  var isAndroid = !!window.Capacitor;
  var ds = null, ready = false, pendingMirror = false, fileDirty = false, writeTimer = null, pendingStageLogs = [];
  G.lastVerify = null;
  G.lastVerifyAt = 0;
  G.lastEvent = null;
  G.lastShadow = null;
  G.sqlEngine = null;

  // ---------- تحميل sql.js (2ج) ----------
  // بناء FTS5 المخصص أولاً (src/vendor/sqljs-fts5/)؛ وإن تعذّر التحميل
  // أو غاب FTS5 فالحزمة الرسمية المحملة في index.html. يُعاد
  // window.initSqlJs الأصلي محفوظًا قبل تحميل نسخة البائع حتى لا يضيع
  // الرجوع. لا يرمي أبدًا — يعيد null عند الفشل الكامل.
  function loadScript(src) {
    return new Promise(function (resolve) {
      try {
        var s = document.createElement('script');
        s.src = src;
        s.onload = function () { resolve(true); };
        s.onerror = function () { resolve(false); };
        document.head.appendChild(s);
      } catch (e) { resolve(false); }
    });
  }
  async function loadSqlJs() {
    var officialInit = window.initSqlJs || null;
    var probe = function (SQL) {
      try {
        var d = new SQL.Database();
        var r = d.exec("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS v");
        var ok = !!(r.length && r[0].values[0] && r[0].values[0][0] === 1);
        d.close();
        return ok;
      } catch (e) { return false; }
    };
    try {
      var vendorOk = await loadScript('src/vendor/sqljs-fts5/sql-wasm.js');
      if (vendorOk && window.initSqlJs) {
        try {
          var SQLv = await window.initSqlJs({ locateFile: function (f) { return 'src/vendor/sqljs-fts5/' + f; } });
          if (SQLv && probe(SQLv)) { G.sqlEngine = 'fts5'; return SQLv; }
          log('بناء FTS5 بلا FTS5 — الرجوع للحزمة الرسمية');
        } catch (e) { log('فشل بناء FTS5 — الرجوع للحزمة الرسمية:', e && e.message); }
      }
    } catch (e) { log('loadScript FTS5:', e && e.message); }
    if (officialInit) {
      try {
        var SQL = await officialInit({ locateFile: function (f) { return 'node_modules/sql.js/dist/' + f; } });
        G.sqlEngine = probe(SQL) ? 'fts5' : 'official';
        return SQL;
      } catch (e) { log('فشل sql.js الرسمي:', e && e.message); }
    }
    return null;
  }

  // ---------- الخطافات (تُستدعى من index.html) ----------
  // بعد save() — المرآة وحدها (JSON كُتبت قبلها في نفس السطر).
  // opts.recordOps=false عند تطبيق بيانات مسحوبة: applyData في
  // index.html يرفع راية window.__amanRemoteApply أثناء save() —
  // فالصفوف الواردة من الخادم ليست تعديلات محلية ولا تُسجَّل
  // عمليات (وإلا أعاد الجهاز إرسال تغييرات الآخر باسمه) — 4-1.
  G.mirrorSave = function (opts) {
    if (!ds || !ready) { pendingMirror = true; return { ok: false, skipped: 'not-ready' }; }
    try {
      var o = opts || {};
      if (window.__amanRemoteApply) o = { recordOps: false, exactVersion: true };
      var r = ds.mirrorSaveOnly(o);
      if (r && r.ok && r.changed && r.changed.length) markFileDirty();
      if (r && !r.ok && r.error) log('mirrorSave drift:', r.error);
      return r;
    } catch (e) { log('mirrorSave failed (JSON سليم):', e && e.message); return { ok: false, error: String(e && e.message || e) }; }
  };
  // بعد lg() — تجميع مدخل التدقيق فقط (S.log كُتبت قبلها).
  // الموجة 2ج — إصلاح الظل: قبل الجاهزية تُجمَّع المدخلات في طابور
  // بدل إسقاطها صامتاً (على نمط pendingMirror)، وتُفرَّغ عند الجاهزية.
  G.stageLog = function (a, d, eid, ts) {
    if (!ds || !ready) { pendingStageLogs.push([a, d, eid, ts]); return; }
    try { ds.stageLog(a, d, eid, { ts: ts }); scheduleFlush(); } catch (e) { log('stageLog failed:', e && e.message); }
  };
  function scheduleFlush() {
    if (writeTimer) return;
    writeTimer = setTimeout(function () { writeTimer = null; G.flush(); }, 1500);
  }
  // كتابة المدخلات المجمَّعة + الملف (مؤقت 1500ms / عند الإخفاء).
  G.flush = function () {
    if (!ds || !ready) return;
    try { ds.flushAudit(); } catch (e) { log('flushAudit failed:', e && e.message); }
    writeFileSoon();
  };
  function markFileDirty() { fileDirty = true; writeFileSoon(); }
  function writeFileSoon() {
    if (!isDesktop || !ds) return;
    if (writeTimer) return;
    writeTimer = setTimeout(function () { writeTimer = null; writeFileNow(); }, 1500);
  }
  async function writeFileNow() {
    if (!isDesktop || !ds || !fileDirty) return;
    try {
      var bytes = ds.exportBytes();
      if (!bytes) return;
      var r = await window.desk.saveRelationalFile({ bytes: bytes });
      if (r && r.ok) fileDirty = false; else log('saveRelationalFile:', r && r.err);
    } catch (e) { log('writeFile failed (تُعاد لاحقًا):', e && e.message); }
  }

  // ---------- الحالة والبطاقة ----------
  G.status = function () {
    if (!isDesktop) return { enabled: false, opened: false, dormant: 'android', note: 'المرآة خاملة على أندرويد حتى قياسات الجهاز (Q2)' };
    if (!ds) return { enabled: false, opened: false, dormant: 'not-ready' };
    try { return ds.status(); } catch (e) { return { enabled: false, opened: false, error: String(e && e.message || e) }; }
  };
  G.verifyNow = function () {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return; }
    try {
      var v = ds.verifyLive();
      G.lastVerify = v; G.lastVerifyAt = Date.now();
      toast(v.ok ? 'المرآة مطابقة لـ JSON تمامًا' : 'انحراف في المرآة: ' + (v.problems || []).slice(0, 2).join('؛ '), v.ok ? 1 : 0);
      if (window.go) go('set');
    } catch (e) { toast('تعذر التحقق: ' + (e && e.message), 0); }
  };
  // الموجة 4 — الخطوة 4-5أ: فحص سلامة برمجي بلا واجهة لفحص ما بعد
  // التحديث (aman-update.js): null = المرآة غير جاهزة بعد فتُتخطى
  // لا تُفشِل التحديث؛ وإلا نتيجة verifyLive كما هي. كل فحص جديد
  // يسجَّل في G.lastVerify وG.lastVerifyAt (يستخدمهما
  // verifyLiveCached وفحص الصحة عند 4 ثوانٍ).
  G.verifyLiveNow = function () {
    if (!ds || !ready) return null;
    try { var v = ds.verifyLive(); G.lastVerify = v; G.lastVerifyAt = Date.now(); return v; } catch (e) { var f = { ok: false, counts: {}, problems: ['تعذر فحص المرآة: ' + (e && e.message || e)] }; G.lastVerify = f; G.lastVerifyAt = Date.now(); return f; }
  };
  // نتيجة تحقق حديثة (أحدث من maxAgeMs، افتراضياً 60 ثانية) أو
  // null — لتفادي إعادة فحص المرآة كاملاً عند كل لوحة/صحة/فحص
  // تحديث خلال المهلة؛ فحصٌ جديد يُطلب صراحةً بـ verifyLiveNow.
  G.verifyLiveCached = function (maxAgeMs) {
    var max = (typeof maxAgeMs === 'number' && maxAgeMs > 0) ? maxAgeMs : 60000;
    if (G.lastVerify && G.lastVerifyAt && (Date.now() - G.lastVerifyAt) < max) return G.lastVerify;
    return null;
  };
  G.backfillNow = function () {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return; }
    try {
      var r = ds.backfill();
      if (r.ok) { markFileDirty(); toast('أُعيد الترحيل من JSON — ' + (r.counts ? r.counts.employees : 0) + ' موظف', 1); }
      else toast('فشل الترحيل: ' + (r.error || ''), 0);
      if (window.go) go('set');
    } catch (e) { toast('تعذر الترحيل: ' + (e && e.message), 0); }
  };
  G.rollbackL1 = function () {
    if (!ds) { toast('المرآة غير جاهزة بعد', 0); return; }
    try {
      var r = ds.rollback(1);
      toast(r.ok ? 'أُوقفت المرآة (L1) — JSON وحده مصدر الحقيقة' : (r.manual || 'تعذر الإيقاف'), r.ok ? 1 : 0);
      if (window.go) go('set');
    } catch (e) { toast('تعذر الإيقاف: ' + (e && e.message), 0); }
  };
  G.enableNow = function () {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return; }
    try {
      try { localStorage.setItem('ins_dualwrite', '1'); } catch (e) {}
      ds.enable();
      var r = ds.backfill();
      if (r.ok) { markFileDirty(); toast('أُعيد تفعيل المرآة وأُعيد الترحيل من JSON', 1); }
      else toast('فشل إعادة الترحيل: ' + (r.error || ''), 0);
      if (window.go) go('set');
    } catch (e) { toast('تعذر التفعيل: ' + (e && e.message), 0); }
  };
  // ---------- وضع الظل والقلب (الموجة 2ج، §4) ----------
  // shadowCheck: الفحص الذاتي عند البدء — يقارن مخرجات الشاشات التسع
  // (قديم S مقابل جديد SQL) ويسجل الملخص في G.lastShadow وفي S.log
  // (سطر واحد: مطابق/منحرف + عدد الفروق). لا يقلب أي شاشة أبداً.
  // shadow(screen): مقارنة شاشة واحدة عند الطلب (بنفس استعلاماتها
  // الافتراضية). flip(screen, 'sql'|'json'): قلب مفتاح شاشة واحدة
  // — لا يُستدعى إلا بعد مطابقة ظل نظيفة لتلك الشاشة (C-5).
  G.shadowCheck = function () {
    if (!ds || !ready || !ds.sql) return null;
    try {
      // المرآة تلحق أولاً (مدخلات سجل مجمّعة — ومنها سطر الفحص
      // السابق نفسه) والتقرير يبدأ من الصفر: الملخص لآخر فحص فقط.
      try { G.flush(); } catch (e) {}
      if (ds.shadow.reset) ds.shadow.reset();
      var rep = ds.shadow.report;
      var todayStr = new Date().toISOString().slice(0, 10);
      var mo = todayStr.slice(0, 7);
      // الطرف القديم دوال التطبيق نفسها (EL/byRecent/Q/CS/TS/tsort/
      // stats/reconAll عبر ds) بالفلاتر الحالية للشاشة؛ والطرف الجديد
      // القارئ SQL بنفس الفلاتر — فأي فرق هو فرق حقيقي لا فرق ترتيب.
      var checks = [
        ['dash', 'monthData(6)', function () { return ds.sql.dashboard.monthData(ds.sql.dashboard.dx().monN(6)); }, function () { var dx = window.a9 && window.a9.dx; return dx ? dx.moData(dx.monN(6)) : null; }],
        ['comp', 'list', function () { return ds.sql.companies.list(); }, function () { return (typeof byRecent === 'function') ? byRecent(S.companies.slice()) : ds.companies.list(); }],
        ['emp', 'list', function () { return ds.sql.employees.list({ companyId: (typeof flt !== 'undefined' && flt.c) || undefined, status: (typeof flt !== 'undefined' && flt.s) || undefined, xf: (typeof flt !== 'undefined' && flt.x) || undefined, cfs: (typeof flt !== 'undefined' && flt.k) || undefined, fileNo: (typeof flt !== 'undefined' && flt.fn) || undefined, q: (typeof flt !== 'undefined' && flt.q) || undefined, sort: (typeof es !== 'undefined' && es.k) || '_u', dir: (typeof es !== 'undefined' && es.d) || -1, pageSize: 0 }); }, function () { return (typeof EL === 'function') ? EL() : ds.employees.list({}); }],
        ['req', 'list', function () { return ds.sql.requests.list({ company: (typeof qf !== 'undefined' && qf.c) || undefined, q: (typeof qf !== 'undefined' && qf.q) || undefined }); }, function () { return (typeof byRecent === 'function' && typeof Q === 'function') ? byRecent(Q().filter(function (q) { return (!qf.c || qc(q) == qf.c) && (!qf.q || hay(q).includes(nz(qf.q))); })) : ds.requests.list(); }],
        ['rec', 'match(' + mo + ')', function () { return ds.sql.payroll.match(mo); }, function () { return ds.payroll.match(mo); }],
        ['fin', 'stats', function () { return ds.sql.employees.stats(); }, function () { return ds.employees.stats(); }],
        ['cars', 'list', function () { return ds.sql.vehicles.list({ worst: (typeof cf !== 'undefined' && cf) || undefined, today: todayStr }); }, function () { return (typeof byRecent === 'function' && typeof CS === 'function') ? byRecent(CS().filter(function (c) { return !cf || cworst(c) == cf; })) : ds.vehicles.list(); }],
        ['tasks', 'list', function () { return ds.sql.tasks.list(); }, function () { return (typeof TS === 'function' && typeof tsort === 'function') ? TS().slice().sort(tsort) : ds.tasks.list(); }],
        ['log', 'list(50)', function () { return ds.sql.audit.list({ pageSize: 50 }); }, function () {
          // المرآة تترجم الإجراء (mapAction) وتخفي الرقم القومي في
          // التفصيل (maskNidInText) — يُطبَّقان على القديم قبل المقارنة.
          var core = window.amanCore || {};
          return ds.audit.list({}).slice(0, 50).map(function (x) {
            var y = { t: x.t, a: x.a, d: x.d, eid: x.eid, u: x.u };
            try { if (core.mapAction) y.a = core.mapAction(x.a); } catch (e) {}
            try { if (core.maskNidInText) y.d = core.maskNidInText(x.d || ''); } catch (e) {}
            return y;
          });
        }],
      ];
      checks.forEach(function (c) {
        var screen = c[0], label = c[1], nw = c[2], old = c[3];
        try {
          var o = old(), n = nw();
          if (o === null || o === undefined) return; // الشاشة القديمة غير متاحة (dx مثلاً) — تُتخطَّى
          ds.shadow.compare(screen, label, o, n);
        } catch (e) { log('shadow', screen, 'error:', e && e.message); }
      });
      var s = rep.summary();
      G.lastShadow = s;
      try {
        // الموجة 2ج — إصلاح الظل: أول 3 فروق لكل شاشة فاشلة تُلحق
        // برسالة السجل (عبر formatShadowDiffs النقية في النواة) حتى
        // يظهر السبب في «آخر العمليات» بلا إعادة إنتاج.
        var detail = '';
        try { detail = (window.amanCore && typeof window.amanCore.formatShadowDiffs === 'function') ? window.amanCore.formatShadowDiffs(rep) : ''; } catch (e) { detail = ''; }
        var msg = s.allOk ? ('مطابق — ' + s.total + ' مقارنة') : ('انحراف في ' + (s.total - s.ok) + ' من ' + s.total + ' مقارنة');
        if (detail) msg += ' — ' + detail;
        if (window.lg) lg('فحص الظل (2ج)', msg, null);
        if (detail) log('shadow diffs:', detail);
      } catch (e) {}
      log('shadow:', JSON.stringify(s));
      return s;
    } catch (e) { log('shadowCheck failed:', e && e.message); return null; }
  };
  G.shadow = function (screen) {
    if (!ds || !ready || !ds.sql) { toast('المرآة غير جاهزة بعد', 0); return null; }
    try {
      var s = G.shadowCheck();
      toast(s && s.allOk ? 'الظل مطابق لكل الشاشات' : 'الظل: راجع السجل للتفاصيل', s && s.allOk ? 1 : 0);
      if (window.go) go('set');
      return s;
    } catch (e) { toast('تعذر فحص الظل: ' + (e && e.message), 0); return null; }
  };
  G.readFrom = function (screen) {
    if (!ds) return 'json';
    try { return ds.shadow.readFlip(screen); } catch (e) { return 'json'; }
  };
  G.flip = function (screen, value) {
    if (!ds) { toast('المرآة غير جاهزة بعد', 0); return 'json'; }
    try {
      if (value === 'sql' && !(G.lastShadow && ds.shadow.report.screenOk(screen))) {
        toast('لا تقلب ' + screen + ' قبل مطابقة ظل نظيفة لها — شغّل فحص الظل أولاً', 0);
        return ds.shadow.readFlip(screen);
      }
      var v = ds.shadow.setFlip(screen, value);
      toast('قراءة ' + screen + ' الآن من ' + (v === 'sql' ? 'SQL' : 'JSON'), 1);
      if (window.go) go('set');
      return v;
    } catch (e) { toast('تعذر القلب: ' + (e && e.message), 0); return 'json'; }
  };
  G.sqlEngineInfo = function () {
    if (!ds || !ds.sql) return { engine: G.sqlEngine || '—', fts5: false };
    try { return ds.sqlEngine(); } catch (e) { return { engine: G.sqlEngine || '—', fts5: false }; }
  };
  // ---------- المزامنة (الموجة 4 — الخطوة 4-0) ----------
  // واجهة رفيعة فوق ds.sync لملف aman-v19-sync.js وشريط الحالة.
  // كلها آمنة قبل الجاهزية (تعيد 0/false بلا رمي).
  G.syncEnabled = function () {
    try { return !!(ds && ds.sync && ds.sync.enabled()); } catch (e) { return false; }
  };
  G.syncPending = function () {
    try { return (ds && ds.sync) ? ds.sync.pendingCount() : 0; } catch (e) { return 0; }
  };
  G.syncConflicts = function () {
    try { return (ds && ds.sync) ? ds.sync.openConflicts() : 0; } catch (e) { return 0; }
  };
  G.syncListConflicts = function (status) {
    try { return (ds && ds.sync) ? ds.sync.listConflicts(status) : []; } catch (e) { return []; }
  };
  G.syncV8Enabled = function () {
    try { return !!(ds && ds.sync && ds.sync.v8Enabled && ds.sync.v8Enabled()); } catch (e) { return false; }
  };
  // حسم تعارض من الواجهة: يطبّق الصف المختار على S ثم save() العامة
  // (فتسجّل mergeGroup عملية Outbox جديدة بالاختيار). يعيد نتيجة
  // ds.sync.resolveConflictChoice — {ok} أو {ok:false, error}.
  G.syncResolveConflict = function (id, choice) {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return { ok: false, error: 'المرآة غير جاهزة' }; }
    try {
      var r = ds.sync.resolveConflictChoice(id, choice);
      if (r && r.ok) {
        try { if (typeof save === 'function') save(); } catch (e) { log('syncResolveConflict save:', e && e.message); }
      }
      return r;
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  };
  // إعادة إرسال يدوية: بلا مرسِل (4-1) تعيد no-sender — لا شبكة هنا.
  // sender: مرسِل aman-sync (من aman-v19)؛ وopts تُمرَّر لـ ds.sync.replay
  // ({requestMeta, onResponse, pullWhenEmpty, quiet}).
  G.syncReplay = async function (sender, opts) {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return null; }
    var quiet = !!(opts && opts.quiet);
    try {
      var r = await ds.sync.replay(sender || null, opts || {});
      if (!quiet) {
        if (r && r.reason === 'no-sender') toast('بلا مرسِل — فعّل بروتوكول v8 أولاً (ins_sync_v8=1 في localStorage)' + (r.pending ? ' — ' + r.pending + ' عملية معلقة' : ''), 1);
        else if (r && r.ok) toast('أُرسلت ' + r.acked + ' عملية' + (r.conflicts ? ' — ' + r.conflicts + ' تعارض يحتاج مراجعتك' : '') + (r.pulled ? ' — وصلت ' + r.pulled + ' عملية من الجهاز الآخر' : ''), 1);
        else toast('تعذرت إعادة الإرسال: ' + ((r && r.error) || ''), 0);
      }
      return r;
    } catch (e) { if (!quiet) toast('تعذرت إعادة الإرسال: ' + (e && e.message), 0); return null; }
  };
  // ---------- المستندات (الموجة 4 — الخطوة 4-2) ----------
  // جسر رفيع فوق ds.sync لملف aman-v19-sync.js وaddDocs/dd في
  // index.html. كلها آمنة قبل الجاهزية (تعيد قيماً فارغة بلا رمي).
  // stageDoc: ترحيل عملية مستند (تُفرَّغ داخل معاملة mirrorSave
  // التالية) — تُستدعى من addDocs/dd بعد تعديل e.docs؛ والحفظة
  // نفسها (save) هي التي تُفرّغها، فلا تسجيل بلا بيانات.
  G.stageDoc = function (op) {
    if (!ds || !ready) return { ok: false, skipped: 'not-ready' };
    try { return ds.sync.stageDocOp(op); } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  };
  G.docGet = function (sha256) {
    try { return (ds && ds.sync) ? ds.sync.docGet(sha256) : null; } catch (e) { return null; }
  };
  G.docPendingCount = function () {
    try { return (ds && ds.sync) ? ds.sync.docPendingCount() : 0; } catch (e) { return 0; }
  };
  G.docListPending = function () {
    try { return (ds && ds.sync) ? ds.sync.docListPending() : []; } catch (e) { return []; }
  };
  G.docMarkUploaded = function (sha256) {
    try { if (ds && ds.sync) ds.sync.docMarkUploaded(sha256); } catch (e) {}
  };
  G.docMarkDownloaded = function (sha256) {
    try { if (ds && ds.sync) ds.sync.docMarkDownloaded(sha256); } catch (e) {}
  };
  G.docMarkDeleted = function (sha256) {
    try { if (ds && ds.sync) ds.sync.docMarkDeleted(sha256); } catch (e) {}
  };
  G.ackedDocDeletes = function () {
    try { return (ds && ds.sync) ? ds.sync.listDocOps({ op: 'doc-delete', status: 'acked' }) : []; } catch (e) { return []; }
  };
  G.pendingDocDeleteIds = function () {
    try { return (ds && ds.sync) ? ds.sync.pendingDocDeleteIds() : []; } catch (e) { return []; }
  };
  // مصالحة المستندات عند البدء (مرة واحدة): أي مستند في S ببصمة
  // صالحة بلا عملية مسجلة يُرحَّل من جديد (تعويض ترحيل فائت).
  G.reconcileDocsOnce = function () {
    if (!ds || !ready) return { ok: false, skipped: 'not-ready', staged: 0 };
    try {
      var all = [];
      if (typeof S !== 'undefined' && S) {
        (S.emps || []).forEach(function (e) { (e.docs || []).forEach(function (d) { all.push({ ownerTable: 'employees', ownerId: e.id, doc: d }); }); });
        (S.cars || []).forEach(function (c) { (c.docs || []).forEach(function (d) { all.push({ ownerTable: 'vehicles', ownerId: c.id, doc: d }); }); });
      }
      var r = ds.sync.reconcileDocs(all);
      try { if (r && r.staged) { if (typeof save === 'function') save(); } } catch (e) {}
      return r;
    } catch (e) { return { ok: false, error: String(e && e.message || e), staged: 0 }; }
  };
  G.compatSnapshotNow = function () {
    if (!ds || !ready) { toast('المرآة غير جاهزة بعد', 0); return null; }
    try {
      var s = ds.compatSnapshot();
      toast(s.ok ? 'لقطة التوافق مطابقة — جاهزة لخطوات العقد' : 'لقطة التوافق: انحراف — ' + (s.problems || []).slice(0, 2).join('؛ '), s.ok ? 1 : 0);
      return s;
    } catch (e) { toast('تعذر اللقطة: ' + (e && e.message), 0); return null; }
  };

  G.statusCardHtml = function () {
    var st = G.status();
    var state = !st.enabled ? 'متوقفة' : (!st.opened ? 'غير جاهزة' : (st.drift && st.drift.count ? 'منحرفة (' + st.drift.count + ')' : 'فعّالة'));
    var last = st.lastMirrorAt ? new Date(st.lastMirrorAt).toLocaleString('ar-EG') : '—';
    var drift = st.drift && st.drift.count ? ('<div style="color:var(--bad)">انحراف: ' + esc(st.drift.lastReason || '') + '</div>') : '';
    var v = G.lastVerify;
    var vline = v ? ('<div class=mut>آخر تحقق: ' + (v.ok ? 'مطابق' : 'انحراف — ' + (v.problems || []).slice(0, 2).join('؛ ')) + '</div>') : '';
    // 2ج: محرك البحث + حالة الظل + مفاتيح القلب.
    var eng = G.sqlEngineInfo();
    var sh = G.lastShadow;
    var shline = sh ? ('<div class=mut>الظل: ' + (sh.allOk ? 'مطابق (' + sh.total + ' مقارنة)' : ('انحراف في ' + (sh.total - sh.ok) + ' من ' + sh.total + ' مقارنة')) + '</div>') : '<div class=mut>الظل: لم يُفحص بعد</div>';
    var flips = '';
    try {
      flips = '<div class=mut>القراءة: ' + ['dash', 'comp', 'emp', 'req', 'rec', 'fin', 'cars', 'tasks', 'log'].map(function (s) { return s + ':' + (G.readFrom(s) === 'sql' ? 'SQL' : 'JSON'); }).join(' · ') + '</div>';
    } catch (e) {}
    // الموجة 4 — الخطوة 4-0: سطر حالة الطابور (من aman-v19-sync.js إن حُمّل).
    var syncLine = '';
    try { if (window.__amanSync && window.__amanSync.statusLine) syncLine = window.__amanSync.statusLine(); } catch (e) {}
    return '<div class=card><h3>🗄️ المرآة العلائقية (الموجة 2ب)</h3>'
      + '<p class=mut>الحالة: <b>' + state + '</b> · المخطط: ' + (st.schemaVersion || '—') + ' · آخر مرآة: ' + last + '</p>'
      + drift + vline
      + '<p class=mut>المرآة نسخة علائقية (SQLite) من JSON — للقراءة والتحقق فقط في 2ب. JSON يبقى مصدر الحقيقة، وأي فشل فيها لا يمنع الحفظ.</p>'
      + '<div class=card style="margin-top:8px"><h3>🔍 القراءة من الجديد — وضع الظل (الموجة 2ج)</h3>'
      + '<p class=mut>محرك البحث: <b>' + (eng.searchEngine === 'fts5' ? 'FTS5 (trigram)' : eng.searchEngine === 'like' ? 'LIKE (بلا FTS5)' : (eng.engine || '—')) + '</b> · SQLite ' + (eng.sqliteVersion || '—') + '</p>'
      + shline + flips + syncLine
      + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap">'
      + '<button class="btn s" onclick="__amanRel.shadow()">فحص الظل الآن</button>'
      + '<button class="btn s" onclick="__amanRel.compatSnapshotNow()">لقطة توافق (ما قبل العقد)</button>'
      + '</div><p class=mut>القلب لكل شاشة بمفتاح ins_read_&lt;شاشة&gt; — بعد مطابقة ظل نظيفة لها فقط؛ ولوحة التحكم أخيرة.</p></div>'
      + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap">'
      + '<button class="btn s" onclick="__amanRel.verifyNow()">تحقق الآن</button>'
      + '<button class="btn s" onclick="__amanRel.backfillNow()">إعادة ترحيل من JSON</button>'
      + (st.enabled
        ? '<button class="btn s d" onclick="__amanRel.rollbackL1()">إيقاف المرآة (L1)</button>'
        : '<button class="btn" onclick="__amanRel.enableNow()">إعادة تفعيل المرآة</button>')
      + '</div></div>';
  };

  // ---------- التهيئة (سطح المكتب فقط) ----------
  // تأجيل عملٍ ثقيل لوقت خمول المتصفح (بمهلة قصوى مضمونة maxMs)
  // حتى لا يزاحم رسم الواجهة الأولى عند البدء؛ وبلا
  // requestIdleCallback يُنفَّذ بعد المهلة نفسها بـ setTimeout.
  function runIdle(fn, maxMs) {
    var cap = (typeof maxMs === 'number' && maxMs > 0) ? maxMs : 10000;
    try {
      if (typeof requestIdleCallback === 'function') { requestIdleCallback(function () { try { fn(); } catch (e) { log('idle task error:', e && e.message); } }, { timeout: cap }); return; }
    } catch (e) {}
    setTimeout(fn, cap);
  }
  async function init() {
    if (!isDesktop) { log('أندرويد — المرآة خاملة (Q2: سطح مكتب أولاً)'); return; }
    try {
      if (localStorage.getItem('ins_dualwrite') === '0') { log('المرآة متوقفة بمفتاح L1 (ins_dualwrite=0)'); return; }
    } catch (e) {}
    if (!window.amanCore) { log('amanCore غير محمل — المرآة خاملة'); return; }
    try {
      var SQL = await loadSqlJs();
      if (!SQL) { log('sql.js غير محمل — المرآة خاملة'); return; }
      log('محرك SQL:', G.sqlEngine);
      var store = null;
      try { store = window.localStorage || null; } catch (e) { store = null; }
      ds = window.amanCore.createDataService({
        getStore: function () { return S; },
        getUsers: function () { try { return US(); } catch (e) { return []; } },
        SQL: SQL,
        migrations: window.amanCore.MIGRATIONS,
        hashFn: window.amanCore.sha256Sync,
        storage: store,
        hooks: {
          setDualWrite: function (v) { try { localStorage.setItem('ins_dualwrite', v ? '1' : '0'); } catch (e) {} },
          deleteFile: function () { /* L2 يعيد الترحيل فوق القاعدة الحالية (مسح + إعادة كتابة) — لا حاجة لحذف الملف */ },
        },
        device: 'desktop',
        getActor: function () { try { return (typeof CU !== 'undefined' && CU) ? { u: CU.u || '', name: CU.name || '', role: CU.role || 'مدير' } : { u: '', name: '', role: 'مدير' }; } catch (e) { return { u: '', name: '', role: 'مدير' }; } },
        onEvent: function (ev) {
          G.lastEvent = ev;
          if (ev.type === 'drift' || ev.type === 'auto-disabled') log('drift:', ev.group, ev.reason);
          // الموجة 3 §6.3: حفظ ناجح (JSON أولاً ثم المرآة) → أعلِم واجهة
          // Vue بلا انتظار كتابة localStorage (التي يوقفها العقد).
          if (ev.type === 'saved') { try { if (window.AmanCore && window.AmanCore.store && window.AmanCore.store.notifySave) window.AmanCore.store.notifySave(); } catch (e) {} }
        },
      });
      var bytes = null;
      try {
        var r = await window.desk.readRelationalFile();
        if (r && r.ok && r.bytes) bytes = new Uint8Array(r.bytes);
      } catch (e) { log('readRelationalFile:', e && e.message); }
      try {
        ds.open(bytes);
      } catch (e) {
        // ملف تالف لا يُفتح — أعد البناء من JSON فوقه (الكتابة تستبدله).
        log('ملف المرآة تالف — إعادة بناء من JSON:', e && e.message);
        ds.open(null);
        bytes = null;
      }
      if (!bytes) {
        var bf = ds.backfill();
        log('backfill أول مرة:', bf.ok ? 'ok (' + (bf.counts ? bf.counts.employees : 0) + ' موظف)' : bf.error);
        if (bf.ok) markFileDirty();
      } else if (ds.needsRemirror()) {
        var m = ds.mirrorSaveOnly();
        log('self-heal remirror:', m.ok ? 'ok' : m.error);
        if (m.ok) markFileDirty();
      }
      ready = true;
      if (pendingMirror) { pendingMirror = false; G.mirrorSave(); }
      if (pendingStageLogs.length) { var slq = pendingStageLogs.splice(0); slq.forEach(function (e) { try { G.stageLog(e[0], e[1], e[2], e[3]); } catch (err) { log('stageLog flush failed:', err && err.message); } }); }
      // الموجة 4 — الخطوة 4-2: مصالحة المستندات مرة واحدة عند البدء
      // (ترحيل أي مستند ببصمة فاته التسجيل — لا شيء إن كان المفتاح مغلقاً).
      try { var rc = G.reconcileDocsOnce(); if (rc && rc.staged) log('reconcileDocs:', rc.staged, 'عملية مستند رُحّلت'); } catch (e) { log('reconcileDocs error:', e && e.message); }
      document.addEventListener('visibilitychange', function () { if (document.hidden) writeFileNow(); });
      // 2ج: بناء search_text مرة واحدة بعد الترقية (إن غابت العلامة).
      try {
        if (ds.mirror && ds.mirror.getMeta('search_text_v1') !== '1') {
          var rb = ds.rebuildSearchText();
          log('rebuildSearchText:', rb.ok ? 'ok' : rb.error);
          if (rb.ok) markFileDirty();
        }
      } catch (e) { log('rebuildSearchText error:', e && e.message); }
      // إصلاح مرة واحدة (15.11.39): مدخلات التدقيق الحيّة سُجّلت
      // بمستخدم فارغ (window.CU بدل CU) فانحرف فحص السجل دائماً؛
      // إعادة الترحيل من JSON تصلح الصفوف القديمة وسلسلة التجزئة.
      try {
        if (localStorage.getItem('ins_audit_actor_fix_v1') !== '1') {
          var af = ds.backfill();
          if (af && af.ok) { localStorage.setItem('ins_audit_actor_fix_v1', '1'); markFileDirty(); log('audit actor fix backfill ok'); }
          else log('audit actor fix backfill failed:', af && af.error);
        }
      } catch (e) { log('audit actor fix error:', e && e.message); }
      // 2ج: الفحص الذاتي للظل (مقارنة مخرجات الشاشات التسع — لا يقلب شيئاً).
      // مؤجل لوقت الخمول (بمهلة قصوى 5 ثوانٍ) فلا يزاحم رسم البدء.
      runIdle(function () { try { G.shadowCheck(); } catch (e) { log('shadowCheck error:', e && e.message); } }, 5000);
      // فحص المرآة عند البدء — مؤجل لوقت الخمول (بمهلة قصوى 3 ثوانٍ)،
      // ويسجَّل وقته في G.lastVerifyAt ليعيد فحص الصحة استخدامه.
      runIdle(function () {
        try {
          var v = ds.verifyLive();
          G.lastVerify = v; G.lastVerifyAt = Date.now();
          if (!v.ok) log('verifyLive عند البدء:', v.problems);
        } catch (e) { log('verifyLive error:', e && e.message); }
      }, 3000);
    } catch (e) { log('init failed — المرآة خاملة، JSON وحده يعمل:', e && e.message); }
  }
  // التهيئة مؤجلة قليلًا حتى يكتمل تحميل التطبيق (S وUS وCU).
  if (document.readyState === 'complete') setTimeout(init, 300);
  else window.addEventListener('load', function () { setTimeout(init, 300); });
})();
