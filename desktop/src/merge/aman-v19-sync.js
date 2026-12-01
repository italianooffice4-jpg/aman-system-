// المزامنة — الموجة 4، الخطوة 4-1: بروتوكول v8 + واجهة حل التعارضات.
// غراء رفيع فوق __amanRel (المرآة): مرسِل aman-sync + تطبيق البيانات
// المسحوبة + عرض التعارضات حقلاً بحقلاً وحسمها.
// كل شيء خلف مفاتيح ins_sync_* (افتراضياً مغلقة) — والمغلق
// = بروتوكول v7 كما هو، بلا أي تغيير في سلوك التطبيق.
// الملف متطابق بين سطح المكتب وأندرويد (على نمط aman-v18).
// يعتمد على عموميات index.html وقت التشغيل فقط: CL/ensureTok/cs/
// cloudUI/S/putBase/clean/applyData/go/toast/js/save — كلها تُقرأ
// بحذر (typeof) فلا يرمي الغراء أبداً خارج try.
(function () {
  'use strict';
  if (window.__amanSync) return;
  var G = window.__amanSync = {};
  var log = function () { try { console.log.apply(console, ['[sync]'].concat([].slice.call(arguments))); } catch (e) {} };
  function rel() { try { return window.__amanRel || null; } catch (e) { return null; } }
  function escH(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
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
  // بروتوكول v8 مفعّل؟ (ins_sync_v8='1' — افتراضياً مغلق = v7).
  G.v8Enabled = function () {
    try { return window.localStorage && window.localStorage.getItem('ins_sync_v8') === '1'; } catch (e) { return false; }
  };
  // ---------- مرسِل aman-sync ----------
  // POST إلى دالة Edge Function (على نمط aman-read): مصادقة بتوكن
  // المستخدم السحابي نفسه (Bearer c.at) + المفتاح العام (apikey)؛
  // ولا مفتاح مشترك جديد في التطبيق — x-aman-key مسار Muse فقط.
  // أي رد غير 2xx يُرمى (فيعيد replayOnce العمليات pending).
  G.makeSender = function (c) {
    var base = '';
    try { base = String(c.url || '').replace(/\/+$/, ''); } catch (e) {}
    return async function (req) {
      var res = await fetch(base + '/functions/v1/aman-sync', {
        method: 'POST',
        headers: { apikey: c.key, Authorization: 'Bearer ' + c.at, 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      var j = null;
      try { j = await res.json(); } catch (e) {}
      if (!res.ok) throw new Error((j && j.error) || ('HTTP ' + res.status));
      return j;
    };
  };
  // تطبيق رد aman-sync: البيانات المسحوبة (إن اختلفت) عبر applyData
  // نفسه (يحدّث بصمات HS كما في v7 — فلا تبدو الصفوف الواردة
  // «معدَّلة محلياً»)، ثم تحديث rev/seq وحفظ الأساس.
  G.applySyncResponse = async function (res, c) {
    if (!res) return;
    try {
      if (res.data && typeof res.data === 'object') {
        var data = res.data;
        delete data._sync;
        var different = true;
        try {
          if (typeof clean === 'function' && typeof js === 'function' && typeof S !== 'undefined') different = js(data) !== js(clean(S));
        } catch (e) {}
        if (different && typeof applyData === 'function') applyData(data);
      }
    } catch (e) { log('applySyncResponse data:', e && e.message); }
    try {
      if (c) {
        if (res.updated_at) c.rev = res.updated_at;
        if (typeof res.seq === 'number') c.syncSeq = res.seq;
        if (typeof CL !== 'undefined' && CL && CL.set) CL.set(c);
      }
    } catch (e) {}
    try {
      if (typeof putBase === 'function' && typeof clean === 'function' && typeof S !== 'undefined') await putBase(clean(S));
    } catch (e) {}
  };
  // إعادة تشغيل واحدة عبر __amanRel (مع السحب حتى بلا معلقة).
  G.replayInternal = async function (sender, c) {
    var r = rel();
    if (!r || !r.syncReplay) return { ok: false, error: 'المرآة غير جاهزة' };
    var lastRes = null;
    var out = await r.syncReplay(sender, {
      quiet: true,
      pullWhenEmpty: true,
      requestMeta: function () {
        var sLog = [];
        try { sLog = (typeof S !== 'undefined' && S && S.log) ? S.log : []; } catch (e) {}
        var lastSeq = 0;
        try { lastSeq = (c && c.syncSeq) || 0; } catch (e) {}
        return { log: sLog, lastSeq: lastSeq };
      },
      onResponse: async function (res) {
        lastRes = res || null;
        await G.applySyncResponse(res, c);
      },
    });
    if (out) out.res = lastRes;
    return out;
  };
  // ---------- مزامنة v8 الكاملة (يستدعيها cloudSync) ----------
  // نفس محفزات v7 (45 ثانية/تركيز/عودة اتصال/مهلة بعد الحفظ)؛
  // والفشل يعيد المحاولة بعمق 2 كما في v7 (العمليات تبقى pending).
  G.syncV8 = async function (c, manual, depth) {
    depth = depth || 0;
    if (!c || !c.at) return 0;
    try { if (typeof cs !== 'undefined') { cs.busy = 1; cs.msg = 'جارٍ المزامنة…'; } } catch (e) {}
    try { if (typeof cloudUI === 'function') cloudUI(); } catch (e) {}
    var did = '';
    try {
      if (typeof ensureTok === 'function') await ensureTok(c);
      var r = await G.replayInternal(G.makeSender(c), c);
      if (!r || !r.ok) {
        if (depth < 2) return G.syncV8(c, manual, depth + 1);
        did = 'تعذرت المزامنة: ' + ((r && r.error) || '');
      } else {
        var parts = [];
        if (r.acked) parts.push('أُرسلت ' + r.acked + ' عملية');
        if (r.pulled) parts.push('وصلت ' + r.pulled + ' عملية من الجهاز الآخر');
        if (r.conflicts) parts.push(r.conflicts + ' تعارض يحتاج مراجعتك');
        did = parts.length ? parts.join(' · ') : 'لا توجد تغييرات';
        if (r.pulled && typeof go === 'function') {
          try { if (!document.querySelector('#modal.on')) go(cur); } catch (e) {}
        }
      }
    } catch (e) { did = 'تعذرت المزامنة: ' + (e && e.message); }
    try { if (typeof cs !== 'undefined') { cs.msg = did; cs.t = Date.now(); cs.busy = 0; } } catch (e) {}
    try { if (typeof cloudUI === 'function') cloudUI(); } catch (e) {}
    if (manual && typeof toast === 'function') toast(did, 1);
    try {
      if (typeof cs !== 'undefined' && cs.again) {
        cs.again = 0; clearTimeout(cs.tm);
        cs.tm = setTimeout(function () { if (typeof cloudSync === 'function') cloudSync(); }, 800);
      }
    } catch (e) {}
    return 1;
  };
  // إعادة إرسال يدوية (زر في بطاقة المرآة) — بـ v8 يرسل عبر
  // aman-sync (مع السحب)؛ وبدونه يعيد no-sender بلا لمس الطابور.
  G.replayNow = function () {
    try {
      if (G.v8Enabled()) {
        var c = null;
        try { c = (typeof CL !== 'undefined' && CL && CL.get) ? CL.get() : null; } catch (e) {}
        if (!c || !c.at) { if (typeof toast === 'function') toast('غير متصل بالسحابة', 0); return Promise.resolve(null); }
        return G.replayInternal(G.makeSender(c), c).then(function (res) {
          if (!res) return null;
          if (res.ok && typeof toast === 'function') toast('أُرسلت ' + res.acked + ' عملية' + (res.conflicts ? ' — ' + res.conflicts + ' تعارض يحتاج مراجعتك' : '') + (res.pulled ? ' — وصلت ' + res.pulled + ' عملية من الجهاز الآخر' : ''), 1);
          else if (!res.ok && typeof toast === 'function') toast('تعذرت إعادة الإرسال: ' + (res.error || ''), 0);
          return res;
        });
      }
      var r = rel();
      if (r && r.syncReplay) return r.syncReplay();
    } catch (e) { log('replayNow:', e && e.message); }
    return Promise.resolve(null);
  };
  // ---------- واجهة حل التعارضات (§4.4 قاعدة 2) ----------
  var FIELD_LABELS = { name: 'الاسم', job: 'الوظيفة', wage: 'الأجر', code: 'الكود', cid: 'الشركة', insno: 'الرقم التأميني', nid: 'الرقم القومي', phone: 'الهاتف', status: 'الحالة', start: 'تاريخ البدء', end: 'تاريخ الانتهاء', title: 'العنوان', notes: 'ملاحظات', due: 'الاستحقاق', time: 'الوقت', pri: 'الأولوية', plate: 'اللوحة', type: 'النوع', model: 'الموديل', color: 'اللون', owner: 'المالك', month: 'الشهر', file: 'الملف', lbl: 'البيان', hdate: 'التاريخ', cname: 'الشركة', deleted_at: 'الحالة' };
  var AUTO_LABELS = { merged: 'دمج حقلي تلقائي', 'local-wins': 'نسخة هذا الجهاز (الأعلى version)', 'server-wins': 'نسخة الجهاز الآخر (الأعلى version)', review: 'بانتظار اختيارك — لم يُطبَّق أي طرف', 'delete-wins': 'الحذف (الأعلى version)', 'delete-conflict': 'بانتظار اختيارك — حذف مقابل تحديث' };
  var META_DIFF = ['version', 'updated_at_ms', 'created_at_ms', 'search_text', '_u'];
  function fmtVal(v) {
    if (v === null || v === undefined || v === '') return '—';
    if (v === true) return 'نعم';
    if (v === false) return 'لا';
    var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (s.length > 60) s = s.slice(0, 60) + '…';
    return s;
  }
  function diffFields(local, server) {
    var keys = {};
    [local, server].forEach(function (o) { if (o) Object.keys(o).forEach(function (k) { keys[k] = 1; }); });
    var out = [];
    Object.keys(keys).sort().forEach(function (k) {
      if (META_DIFF.indexOf(k) >= 0) return;
      var a = local ? local[k] : undefined;
      var b = server ? server[k] : undefined;
      if (JSON.stringify(a) !== JSON.stringify(b)) out.push(k);
    });
    return out;
  }
  G.conflictsHtml = function () {
    try {
      var r = rel();
      if (!r || !r.syncListConflicts) return '';
      var list = r.syncListConflicts('open') || [];
      if (!list.length) return '';
      var h = '<div class=card style="margin-top:8px"><h3>⚠️ تعارضات تحتاج مراجعتك (' + list.length + ')</h3>'
        + '<p class=mut>نسخة الجهاز الآخر مطبَّقة حالياً على هذا الجهاز؛ واختيار «نسختي» يعيد نسختك بعملية جديدة (قابلة للتراجع — الخاسرة محفوظة هنا لا تُحذف).</p>';
      list.forEach(function (c) {
        var local = c.local_payload || {};
        var server = c.server_payload || {};
        var fields = diffFields(local, server);
        var auto = c.resolution && AUTO_LABELS[c.resolution] ? AUTO_LABELS[c.resolution] : '';
        h += '<div style="border:1px solid var(--line,#444);border-radius:8px;padding:8px;margin-top:8px">'
          + '<div><b>' + escH(c.table_name) + ' · ' + escH(c.row_id) + '</b> <span class=mut>(الأساس v' + (c.base_version || 0) + ' · نسختي v' + (c.local_version || 0) + ' · الجهاز الآخر v' + (c.server_version || 0) + ')</span></div>'
          + (auto ? '<div class=mut>الخادم طبّق تلقائياً: ' + escH(auto) + '</div>' : '')
          + '<table style="width:100%;margin-top:6px;border-collapse:collapse"><tr><th style="text-align:right">الحقل</th><th style="text-align:right">نسختي</th><th style="text-align:right">نسخة الجهاز الآخر</th><th>اختياري</th></tr>';
        fields.forEach(function (f) {
          var lv = f === 'deleted_at' ? (local[f] ? 'محذوف' : 'حي') : fmtVal(local[f]);
          var sv = f === 'deleted_at' ? (server[f] ? 'محذوف' : 'حي') : fmtVal(server[f]);
          h += '<tr><td>' + escH(FIELD_LABELS[f] || f) + '</td><td>' + escH(lv) + '</td><td>' + escH(sv) + '</td>'
            + '<td><label><input type=radio name="cf-' + escH(c.id) + '-' + escH(f) + '" value="local"> نسختي</label> '
            + '<label><input type=radio name="cf-' + escH(c.id) + '-' + escH(f) + '" value="server" checked> الآخر</label></td></tr>';
        });
        if (!fields.length) h += '<tr><td colspan=4 class=mut>لا فرق في الحقول المعروضة (تعارض إصدارات فقط).</td></tr>';
        h += '</table><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
          + '<button class="btn s" onclick="__amanSync.resolveConflict(\'' + escH(c.id) + '\',\'local\')">كلها نسختي</button>'
          + '<button class="btn s" onclick="__amanSync.resolveConflict(\'' + escH(c.id) + '\',\'server\')">كلها نسخة الجهاز الآخر</button>'
          + '<button class="btn" onclick="__amanSync.resolveConflictFields(\'' + escH(c.id) + '\')">تطبيق الاختيار الحقلي</button>'
          + '</div></div>';
      });
      return h + '</div>';
    } catch (e) { return ''; }
  };
  G.resolveConflict = function (id, mode) {
    try {
      var r = rel();
      if (!r || !r.syncResolveConflict) return;
      var res = r.syncResolveConflict(id, { mode: mode });
      if (res && res.ok) { if (typeof toast === 'function') toast('حُسم التعارض — يُرسَل الاختيار عند المزامنة التالية', 1); }
      else if (typeof toast === 'function') toast('تعذر الحسم: ' + ((res && res.error) || ''), 0);
      try { if (typeof go === 'function') go('set'); } catch (e) {}
    } catch (e) { log('resolveConflict:', e && e.message); }
  };
  G.resolveConflictFields = function (id) {
    try {
      var fields = {};
      var q = 'input[type=radio][name^="cf-' + id + '-"]:checked';
      var nodes = [];
      try { nodes = document.querySelectorAll(q); } catch (e) {}
      for (var i = 0; i < nodes.length; i++) {
        var nm = nodes[i].name || '';
        var f = nm.slice(('cf-' + id + '-').length);
        if (f) fields[f] = nodes[i].value;
      }
      var r = rel();
      if (!r || !r.syncResolveConflict) return;
      var res = r.syncResolveConflict(id, { mode: 'fields', fields: fields });
      if (res && res.ok) { if (typeof toast === 'function') toast('حُسم التعارض — يُرسَل الاختيار عند المزامنة التالية', 1); }
      else if (typeof toast === 'function') toast('تعذر الحسم: ' + ((res && res.error) || ''), 0);
      try { if (typeof go === 'function') go('set'); } catch (e) {}
    } catch (e) { log('resolveConflictFields:', e && e.message); }
  };
  // سطر الحالة لبطاقة المرآة في الإعدادات (يُستدعى عند الرسم فقط).
  G.statusLine = function () {
    try {
      var line = '';
      if (!G.enabled()) line = '<div class=mut>المزامنة (4-1): الطابور متوقف (ins_sync_outbox) — v7 كما هو</div>';
      else line = '<div class=mut>المزامنة (4-1): الطابور مفعّل — ' + G.pendingOps() + ' عملية معلقة · ' + G.openConflicts() + ' تعارض مفتوح · البروتوكول ' + (G.v8Enabled() ? 'v8 (aman-sync)' : 'v7') + '</div>'
        + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s" onclick="__amanSync.replayNow()">إعادة الإرسال الآن</button></div>';
      var conf = '';
      try { conf = G.conflictsHtml(); } catch (e) {}
      return line + conf;
    } catch (e) { return ''; }
  };
})();
