// المزامنة — الموجة 4، الخطوة 4-0: Outbox + عدّاد العمليات المعلقة.
// غراء رفيع فوق __amanRel (المرآة): بلا شبكة هنا؛ الإرسال (aman-sync)
// في 4-1. كل شيء خلف مفاتيح ins_sync_* (افتراضياً مغلقة) — والمغلق
// = بروتوكول v7 كما هو، بلا أي تغيير في سلوك التطبيق.
// الملف متطابق بين سطح المكتب وأندرويد (على نمط aman-v18).
(function () {
  'use strict';
  if (window.__amanSync) return;
  var G = window.__amanSync = {};
  var log = function () { try { console.log.apply(console, ['[sync]'].concat([].slice.call(arguments))); } catch (e) {} };
  function rel() { try { return window.__amanRel || null; } catch (e) { return null; } }
  // عدّاد العمليات المعلقة — يستدعيه cloudStat() في شريط الحالة.
  // يعيد 0 دائماً عند إغلاق المفتاح أو قبل جاهزية المرآة.
  G.pendingOps = function () {
    try { var r = rel(); return r && r.syncPending ? r.syncPending() : 0; } catch (e) { return 0; }
  };
  G.openConflicts = function () {
    try { var r = rel(); return r && r.syncConflicts ? r.syncConflicts() : 0; } catch (e) { return 0; }
  };
  G.enabled = function () {
    try { var r = rel(); return r && r.syncEnabled ? !!r.syncEnabled() : false; } catch (e) { return false; }
  };
  // إعادة إرسال يدوية (زر في بطاقة المرآة) — بلا مرسِل في 4-0،
  // فيعيد syncReplay() ‏no-sender بلا لمس الطابور.
  G.replayNow = function () {
    try { var r = rel(); if (r && r.syncReplay) return r.syncReplay(); } catch (e) { log('replayNow:', e && e.message); }
    return Promise.resolve(null);
  };
  // سطر الحالة لبطاقة المرآة في الإعدادات (يُستدعى عند الرسم فقط).
  G.statusLine = function () {
    try {
      if (!G.enabled()) return '<div class=mut>المزامنة (4-0): الطابور متوقف (ins_sync_outbox) — v7 كما هو</div>';
      return '<div class=mut>المزامنة (4-0): الطابور مفعّل — ' + G.pendingOps() + ' عملية معلقة · ' + G.openConflicts() + ' تعارض مفتوح</div>'
        + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s" onclick="__amanSync.replayNow()">إعادة الإرسال الآن</button></div>';
    } catch (e) { return ''; }
  };
})();
