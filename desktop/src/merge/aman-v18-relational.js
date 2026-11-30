// المرآة العلائقية — الموجة 2ب (DataService + الكتابة المزدوجة).
// غراء رفيع بين window.amanCore (الحزمة الملتزمة) والتطبيق (S/save/lg/sU).
// الملف متطابق بين سطح المكتب وأندرويد؛ المنصة تُكتشف داخليًا.
//   - سطح المكتب: المرآة فعّالة (sql.js في الـ renderer + ملف
//     aman-relational.db بجانب aman.db عبر IPC).
//   - أندرويد: المرآة خاملة افتراضيًا حتى قياسات الجهاز S-2/S-4 (Q2) —
//     التغليف فقط (sql.js + الحزمة) يصل الآن، والتفعيل قلب علامة لاحقًا.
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
  var ds = null, ready = false, pendingMirror = false, fileDirty = false, writeTimer = null;
  G.lastVerify = null;
  G.lastEvent = null;

  // ---------- الخطافات (تُستدعى من index.html) ----------
  // بعد save() — المرآة وحدها (JSON كُتبت قبلها في نفس السطر).
  G.mirrorSave = function () {
    if (!ds || !ready) { pendingMirror = true; return { ok: false, skipped: 'not-ready' }; }
    try {
      var r = ds.mirrorSaveOnly();
      if (r && r.ok && r.changed && r.changed.length) markFileDirty();
      if (r && !r.ok && r.error) log('mirrorSave drift:', r.error);
      return r;
    } catch (e) { log('mirrorSave failed (JSON سليم):', e && e.message); return { ok: false, error: String(e && e.message || e) }; }
  };
  // بعد lg() — تجميع مدخل التدقيق فقط (S.log كُتبت قبلها).
  G.stageLog = function (a, d, eid) {
    if (!ds || !ready) return;
    try { ds.stageLog(a, d, eid); scheduleFlush(); } catch (e) { log('stageLog failed:', e && e.message); }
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
      G.lastVerify = v;
      toast(v.ok ? 'المرآة مطابقة لـ JSON تمامًا' : 'انحراف في المرآة: ' + (v.problems || []).slice(0, 2).join('؛ '), v.ok ? 1 : 0);
      if (window.go) go('set');
    } catch (e) { toast('تعذر التحقق: ' + (e && e.message), 0); }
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
  G.statusCardHtml = function () {
    var st = G.status();
    var state = !st.enabled ? 'متوقفة' : (!st.opened ? 'غير جاهزة' : (st.drift && st.drift.count ? 'منحرفة (' + st.drift.count + ')' : 'فعّالة'));
    var last = st.lastMirrorAt ? new Date(st.lastMirrorAt).toLocaleString('ar-EG') : '—';
    var drift = st.drift && st.drift.count ? ('<div style="color:var(--bad)">انحراف: ' + esc(st.drift.lastReason || '') + '</div>') : '';
    var v = G.lastVerify;
    var vline = v ? ('<div class=mut>آخر تحقق: ' + (v.ok ? 'مطابق' : 'انحراف — ' + (v.problems || []).slice(0, 2).join('؛ ')) + '</div>') : '';
    return '<div class=card><h3>🗄️ المرآة العلائقية (الموجة 2ب)</h3>'
      + '<p class=mut>الحالة: <b>' + state + '</b> · المخطط: ' + (st.schemaVersion || '—') + ' · آخر مرآة: ' + last + '</p>'
      + drift + vline
      + '<p class=mut>المرآة نسخة علائقية (SQLite) من JSON — للقراءة والتحقق فقط في 2ب. JSON يبقى مصدر الحقيقة، وأي فشل فيها لا يمنع الحفظ.</p>'
      + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap">'
      + '<button class="btn s" onclick="__amanRel.verifyNow()">تحقق الآن</button>'
      + '<button class="btn s" onclick="__amanRel.backfillNow()">إعادة ترحيل من JSON</button>'
      + (st.enabled
        ? '<button class="btn s d" onclick="__amanRel.rollbackL1()">إيقاف المرآة (L1)</button>'
        : '<button class="btn" onclick="__amanRel.enableNow()">إعادة تفعيل المرآة</button>')
      + '</div></div>';
  };

  // ---------- التهيئة (سطح المكتب فقط) ----------
  async function init() {
    if (!isDesktop) { log('أندرويد — المرآة خاملة (Q2: سطح مكتب أولاً)'); return; }
    try {
      if (localStorage.getItem('ins_dualwrite') === '0') { log('المرآة متوقفة بمفتاح L1 (ins_dualwrite=0)'); return; }
    } catch (e) {}
    if (!window.amanCore || !window.initSqlJs) { log('amanCore أو sql.js غير محمل — المرآة خاملة'); return; }
    try {
      var SQL = await window.initSqlJs({ locateFile: function (f) { return 'node_modules/sql.js/dist/' + f; } });
      ds = window.amanCore.createDataService({
        getStore: function () { return S; },
        getUsers: function () { try { return US(); } catch (e) { return []; } },
        SQL: SQL,
        migrations: window.amanCore.MIGRATIONS,
        hashFn: window.amanCore.sha256Sync,
        hooks: {
          setDualWrite: function (v) { try { localStorage.setItem('ins_dualwrite', v ? '1' : '0'); } catch (e) {} },
          deleteFile: function () { /* L2 يعيد الترحيل فوق القاعدة الحالية (مسح + إعادة كتابة) — لا حاجة لحذف الملف */ },
        },
        device: 'desktop',
        getActor: function () { try { return window.CU ? { u: CU.u || '', name: CU.name || '', role: CU.role || 'مدير' } : { u: '', name: '', role: 'مدير' }; } catch (e) { return { u: '', name: '', role: 'مدير' }; } },
        onEvent: function (ev) { G.lastEvent = ev; if (ev.type === 'drift' || ev.type === 'auto-disabled') log('drift:', ev.group, ev.reason); },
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
      document.addEventListener('visibilitychange', function () { if (document.hidden) writeFileNow(); });
      setTimeout(function () {
        try {
          var v = ds.verifyLive();
          G.lastVerify = v;
          if (!v.ok) log('verifyLive عند البدء:', v.problems);
        } catch (e) { log('verifyLive error:', e && e.message); }
      }, 3000);
    } catch (e) { log('init failed — المرآة خاملة، JSON وحده يعمل:', e && e.message); }
  }
  // التهيئة مؤجلة قليلًا حتى يكتمل تحميل التطبيق (S وUS وCU).
  if (document.readyState === 'complete') setTimeout(init, 300);
  else window.addEventListener('load', function () { setTimeout(init, 300); });
})();
