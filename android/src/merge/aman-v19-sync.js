// المزامنة — الموجة 4، الخطوتان 4-1 و4-2: بروتوكول v8 + واجهة حل التعارضات + المستندات بالبصمة.
// غراء رفيع فوق __amanRel (المرآة): مرسِل aman-sync + تطبيق البيانات
// المسحوبة + عرض التعارضات حقلاً بحقلاً وحسمها + رفع/تنزيل ثنائيات
// المستندات عبر مخزن aman-docs (البصمة = المسار؛ لا رفع مكرر).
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
  // مزامنة المستندات مفعّلة؟ (ins_sync_docs='1' — افتراضياً مغلق).
  G.docsEnabled = function () {
    try { return window.localStorage && window.localStorage.getItem('ins_sync_docs') === '1'; } catch (e) { return false; }
  };
  // عدّاد المستندات بانتظار الرفع (doc_sync بحالة pending).
  G.pendingDocs = function () {
    try { var r = rel(); return r && r.docPendingCount ? r.docPendingCount() : 0; } catch (e) { return 0; }
  };
  // ---------- بصمة SHA-256 (Web Crypto في الـ renderer — §4.5) ----------
  // تُحسب للثنائية الخام (ArrayBuffer) عند الرفع في addDocs؛ وإن غاب
  // crypto.subtle (سياق غير آمن) تعيد null — فيبقى المستند محلياً
  // فقط بلا بصمة وبلا عملية مزامنة (لا يُختلق بديل أضعف).
  G.sha256Hex = async function (buf) {
    try {
      if (!window.crypto || !window.crypto.subtle || !window.crypto.subtle.digest) return null;
      var h = await window.crypto.subtle.digest('SHA-256', buf);
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } catch (e) { return null; }
  };
  // ---------- مخزن aman-docs (Supabase Storage REST — §4.5) ----------
  // المسار = البصمة نفسها (عنونة بالمحتوى)؛ والمصادقة بتوكن المستخدم
  // السحابي نفسه (Bearer c.at) + المفتاح العام (apikey) — كما في
  // aman-sync تماماً، ولا أسرار جديدة. المخزن نفسه وسياساته خطوة
  // مستخدم منفصلة (BUILD_AND_RUN §هـ) — بلا مخزن تفشل هذه الدوال
  // بهدوء (تعيد false/null) ويبقى كل شيء محلياً.
  G.docObjectUrl = function (c, sha256) {
    var base = '';
    try { base = String(c.url || '').replace(/\/+$/, ''); } catch (e) {}
    return base + '/storage/v1/object/aman-docs/' + encodeURIComponent(sha256);
  };
  function docHeaders(c, extra) {
    var h = { apikey: c.key, Authorization: 'Bearer ' + c.at };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  // موجودة؟ GET يعيد 200 إن وُجدت و404 إن غابت؛ وأي خطأ آخر يُرمى
  // (لا يُفسَّر غياباً — فيعيد الرفع pending للمحاولة التالية).
  G.docExists = async function (c, sha256) {
    var res = await fetch(G.docObjectUrl(c, sha256), { method: 'GET', headers: docHeaders(c) });
    if (res.status === 200) return true;
    if (res.status === 404 || res.status === 400) return false;
    throw new Error('فحص وجود المستند: HTTP ' + res.status);
  };
  G.uploadDocBytes = async function (c, sha256, bytes, type) {
    var res = await fetch(G.docObjectUrl(c, sha256), {
      method: 'POST',
      headers: docHeaders(c, { 'Content-Type': type || 'application/octet-stream', 'x-upsert': 'false' }),
      body: bytes,
    });
    if (res.status === 409) return true; // سبقنا إليها جهاز آخر — لا رفع مكرر
    if (!res.ok) throw new Error('رفع المستند: HTTP ' + res.status);
    return true;
  };
  G.downloadDocBytes = async function (c, sha256) {
    var res = await fetch(G.docObjectUrl(c, sha256), { method: 'GET', headers: docHeaders(c) });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error('تنزيل المستند: HTTP ' + res.status);
    return await res.arrayBuffer();
  };
  G.deleteDocObject = async function (c, sha256) {
    var res = await fetch(G.docObjectUrl(c, sha256), { method: 'DELETE', headers: docHeaders(c) });
    return res.ok || res.status === 404;
  };
  // بيانات وصفية مستند من S (للبحث عن doc_id بالبصمة وبالعكس).
  function findDocMeta(ownerId, docId) {
    try {
      if (typeof S === 'undefined' || !S) return null;
      var lists = [];
      if (S.emps) lists.push(['employees', S.emps]);
      if (S.cars) lists.push(['vehicles', S.cars]);
      for (var i = 0; i < lists.length; i++) {
        var rows = lists[i][1] || [];
        for (var j = 0; j < rows.length; j++) {
          if (rows[j] && rows[j].id === ownerId) {
            var docs = rows[j].docs || [];
            for (var k = 0; k < docs.length; k++) if (docs[k] && docs[k].id === docId) return { meta: docs[k], ownerTable: lists[i][0], owner: rows[j] };
          }
        }
      }
    } catch (e) {}
    return null;
  }
  function findDocIdBySha(sha256) {
    try {
      if (typeof S === 'undefined' || !S) return null;
      var lists = [];
      if (S.emps) lists.push(S.emps);
      if (S.cars) lists.push(S.cars);
      for (var i = 0; i < lists.length; i++) {
        var rows = lists[i] || [];
        for (var j = 0; j < rows.length; j++) {
          var docs = (rows[j] && rows[j].docs) || [];
          for (var k = 0; k < docs.length; k++) if (docs[k] && docs[k].sha256 === sha256) return docs[k].id;
        }
      }
    } catch (e) {}
    return null;
  }
  function dataUrlToBytes(dataUrl) {
    try {
      var b64 = String(dataUrl || '').split(',')[1] || '';
      var bin = atob(b64);
      var u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u;
    } catch (e) { return null; }
  }
  function bytesToDataUrl(bytes, type) {
    try {
      var bin = '';
      var u = new Uint8Array(bytes);
      for (var i = 0; i < u.length; i++) bin += String.fromCharCode(u[i]);
      return 'data:' + (type || 'application/octet-stream') + ';base64,' + btoa(bin);
    } catch (e) { return null; }
  }
  function localBinary(docId) {
    try {
      if (typeof dbx !== 'function') return Promise.resolve(null);
      return dbx('get', docId).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  // رفع المعلقة: لكل صف doc_sync بحالة pending — إن كانت البصمة في
  // المخزن تُعلَّم uploaded بلا رفع (إزالة تكرار)؛ وإلا تُرفع الثنائية
  // المحلية (من IndexedDB عبر doc_id) ثم تُعلَّم. تُستدعى بعد نجاح
  // إعادة التشغيل (فالبيانات الوصفية مؤكدة أولاً)؛ وأي فشل يبقي الصف
  // pending للمحاولة التالية — لا رمي أبداً.
  G.uploadPendingDocs = async function (c) {
    var out = { uploaded: 0, skipped: 0, failed: 0 };
    if (!G.docsEnabled() || !c || !c.at) return out;
    var pending = [];
    try { var r = rel(); pending = (r && r.docListPending) ? r.docListPending() : []; } catch (e) {}
    for (var i = 0; i < pending.length; i++) {
      var row = pending[i];
      if (!row || !row.sha256) { out.failed++; continue; }
      try {
        if (await G.docExists(c, row.sha256)) {
          try { rel().docMarkUploaded(row.sha256); } catch (e) {}
          out.skipped++;
          continue;
        }
        var docId = findDocIdBySha(row.sha256);
        if (!docId) { out.failed++; continue; }
        var rec = await localBinary(docId);
        if (!rec || !rec.data) { out.failed++; continue; }
        var bytes = dataUrlToBytes(rec.data);
        if (!bytes) { out.failed++; continue; }
        await G.uploadDocBytes(c, row.sha256, bytes, rec.type);
        try { rel().docMarkUploaded(row.sha256); } catch (e) {}
        out.uploaded++;
      } catch (e) { log('uploadPendingDocs:', row.sha256, e && e.message); out.failed++; }
    }
    return out;
  };
  // تنزيل عند الطلب (عند فتح المستند): الثنائية المحلية أولاً؛ وإن
  // غابت والبيانات الوصفية تحمل بصمة — تُنزَّل من المخزن وتُحفظ في
  // IndexedDB ثم تعود كسجل dbx نفسه ({id,name,type,data}).
  G.fetchDoc = async function (ownerId, docId) {
    try {
      var rec = await localBinary(docId);
      if (rec && rec.data) return rec;
      if (!G.docsEnabled()) return null;
      var found = findDocMeta(ownerId, docId);
      if (!found || !found.meta || !found.meta.sha256) return null;
      var c = null;
      try { c = (typeof CL !== 'undefined' && CL && CL.get) ? CL.get() : null; } catch (e) {}
      if (!c || !c.at) return null;
      var bytes = await G.downloadDocBytes(c, found.meta.sha256);
      if (!bytes) return null;
      var dataUrl = bytesToDataUrl(bytes, found.meta.type);
      if (!dataUrl) return null;
      var stored = { id: docId, name: found.meta.name, type: found.meta.type, data: dataUrl };
      try { if (typeof dbx === 'function') await dbx('put', stored); } catch (e) {}
      try { var r = rel(); if (r && r.docMarkDownloaded) r.docMarkDownloaded(found.meta.sha256); } catch (e) {}
      return stored;
    } catch (e) { log('fetchDoc:', e && e.message); return null; }
  };
  // «تنزيل كل المستندات» (الإعدادات — للعمل دون اتصال): كل مستند في S
  // ببصمة وبلا ثنائية محلية يُنزَّل ويُحفظ؛ ويعيد الملخص.
  G.downloadAllDocs = async function (c) {
    var out = { downloaded: 0, present: 0, failed: 0 };
    if (!G.docsEnabled() || !c || !c.at) return out;
    var all = [];
    try {
      if (typeof S !== 'undefined' && S) {
        [['employees', S.emps], ['vehicles', S.cars]].forEach(function (pair) {
          (pair[1] || []).forEach(function (row) {
            (row.docs || []).forEach(function (d) { if (d && d.sha256) all.push({ ownerId: row.id, doc: d }); });
          });
        });
      }
    } catch (e) {}
    for (var i = 0; i < all.length; i++) {
      var item = all[i];
      try {
        var rec = await localBinary(item.doc.id);
        if (rec && rec.data) { out.present++; continue; }
        var bytes = await G.downloadDocBytes(c, item.doc.sha256);
        if (!bytes) { out.failed++; continue; }
        var dataUrl = bytesToDataUrl(bytes, item.doc.type);
        if (!dataUrl) { out.failed++; continue; }
        try { if (typeof dbx === 'function') await dbx('put', { id: item.doc.id, name: item.doc.name, type: item.doc.type, data: dataUrl }); } catch (e) {}
        try { var r = rel(); if (r && r.docMarkDownloaded) r.docMarkDownloaded(item.doc.sha256); } catch (e) {}
        out.downloaded++;
      } catch (e) { out.failed++; }
    }
    return out;
  };
  // تنظيف ما بعد تأكيد الحذف (§4.5): لكل عملية doc-delete مؤكدة —
  // إن لم يبقَ أي مستند في S يشير إلى البصمة نفسها: تُحذف الثنائية
  // المحلية + كائن المخزن + يُعلَّم doc_sync deleted. وإن بقيت إشارة
  // (المحتوى نفسه مستند آخر) لا يُحذف كائن المخزن أبداً.
  G.cleanupDeletedDocs = async function (c) {
    var out = { removed: 0, kept: 0 };
    if (!G.docsEnabled() || !c || !c.at) return out;
    var acked = [];
    try { var r = rel(); acked = (r && r.ackedDocDeletes) ? r.ackedDocDeletes() : []; } catch (e) {}
    for (var i = 0; i < acked.length; i++) {
      var op = acked[i];
      var sha = (op.payload && op.payload.sha256) || null;
      var docId = (op.payload && op.payload.doc_id) || null;
      try {
        // سبق تنظيفها (doc_sync بحالة deleted) — تُتخطى (التنظيف
        // مطابِق: إعادة التشغيل لا تعيد حذف ما حُذف).
        if (sha) {
          var row = null;
          try { var r0 = rel(); row = (r0 && r0.docGet) ? r0.docGet(sha) : null; } catch (e) {}
          if (row && row.status === 'deleted') continue;
        }
        // الثنائية المحلية للمحذوف تُحذف دائماً (نسخته هو)؛ وكائن
        // المخزن يُحذف فقط إن لم تبقَ إشارة للبصمة نفسها.
        if (docId) { try { if (typeof dbx === 'function') await dbx('delete', docId); } catch (e) {} }
        if (!sha) { out.removed++; continue; }
        if (findDocIdBySha(sha)) { out.kept++; continue; }
        await G.deleteDocObject(c, sha);
        try { var r2 = rel(); if (r2 && r2.docMarkDeleted) r2.docMarkDeleted(sha); } catch (e) {}
        out.removed++;
      } catch (e) { log('cleanupDeletedDocs:', docId, e && e.message); }
    }
    return out;
  };
  // ما بعد المزامنة الناجحة: رفع المعلقة + تنظيف المحذوف المؤكد.
  // لا يرمي أبداً — فشل المستندات لا يُسقط المزامنة.
  G.afterSyncDocs = async function (c) {
    if (!G.docsEnabled() || !c || !c.at) return null;
    try {
      var up = await G.uploadPendingDocs(c);
      var cl = await G.cleanupDeletedDocs(c);
      return { upload: up, cleanup: cl };
    } catch (e) { log('afterSyncDocs:', e && e.message); return null; }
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
  // دمج البيانات الوصفية للمستندات عند السحب (§4.5): اتحاد بالمعرّف
  // (الواردة تفوز عند التطابق) مع استثناء المحذوف معلقاً (حذف محلي
  // لم يُؤكَّد بعد — وإلا عاد المحذوف). تُكتب القوائم المدموجة في S
  // أولاً فيلتقطها keep في applyData (التي تستعيد docs المحلية
  // wholesale — سلوك v7 — فتمحو الواردة إن لم تُدمج قبلها).
  // صف جديد كلياً من الخادم (بلا مقابل محلي) تبقى قوائمه الواردة كما هي.
  G.mergeDocsIntoStore = function (data) {
    if (!data || typeof data !== 'object') return;
    var pendingDeleted = {};
    try {
      var r = rel();
      var dels = (r && r.pendingDocDeleteIds) ? r.pendingDocDeleteIds() : [];
      dels.forEach(function (d) { if (d && d.docId) pendingDeleted[d.docId] = 1; });
    } catch (e) {}
    try {
      if (typeof S === 'undefined' || !S) return;
      [['emps', 'emps'], ['cars', 'cars']].forEach(function (pair) {
        var key = pair[0];
        var incoming = data[key] || [];
        var local = S[key] || [];
        var localById = {};
        local.forEach(function (row) { if (row) localById[row.id] = row; });
        incoming.forEach(function (row) {
          if (!row || !row.id) return;
          var cur = localById[row.id];
          if (!cur) return;
          var merged = {};
          (cur.docs || []).forEach(function (d) { if (d && d.id && !pendingDeleted[d.id]) merged[d.id] = d; });
          (row.docs || []).forEach(function (d) { if (d && d.id && !pendingDeleted[d.id]) merged[d.id] = d; });
          cur.docs = Object.keys(merged).map(function (id) { return merged[id]; });
        });
      });
    } catch (e) { log('mergeDocsIntoStore:', e && e.message); }
  };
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
        if (different) {
          try { if (G.docsEnabled()) G.mergeDocsIntoStore(data); } catch (e) { log('mergeDocs:', e && e.message); }
        }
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
        // الخطوة 4-2: بعد نجاح إعادة التشغيل — رفع ثنائيات المستندات
        // المعلقة + تنظيف المحذوف المؤكد (فشلهما لا يُسقط المزامنة).
        if (G.docsEnabled()) {
          try {
            var docsRes = await G.afterSyncDocs(c);
            if (docsRes && docsRes.upload && (docsRes.upload.uploaded || docsRes.upload.skipped)) {
              parts.push('مستندات: ' + docsRes.upload.uploaded + ' رُفعت' + (docsRes.upload.skipped ? ' · ' + docsRes.upload.skipped + ' موجودة أصلاً' : ''));
            }
          } catch (e) { log('afterSyncDocs:', e && e.message); }
        }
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
          if (res.ok) {
            try { G.afterSyncDocs(c).catch(function (e) { log('afterSyncDocs:', e && e.message); }); } catch (e) {}
            if (typeof toast === 'function') toast('أُرسلت ' + res.acked + ' عملية' + (res.conflicts ? ' — ' + res.conflicts + ' تعارض يحتاج مراجعتك' : '') + (res.pulled ? ' — وصلت ' + res.pulled + ' عملية من الجهاز الآخر' : ''), 1);
          }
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
  // «تنزيل كل المستندات» من الإعدادات (زر في سطر الحالة أدناه) —
  // للعمل دون اتصال. يُستدعى من زر HTML فلا يرمي أبداً.
  G.downloadAllNow = function () {
    try {
      var c = null;
      try { c = (typeof CL !== 'undefined' && CL && CL.get) ? CL.get() : null; } catch (e) {}
      if (!c || !c.at) { if (typeof toast === 'function') toast('غير متصل بالسحابة', 0); return Promise.resolve(null); }
      return G.downloadAllDocs(c).then(function (r) {
        if (r && typeof toast === 'function') toast('المستندات: ' + r.downloaded + ' نُزّلت · ' + r.present + ' موجودة محلياً' + (r.failed ? ' · ' + r.failed + ' تعذّر تنزيلها' : ''), 1);
        return r;
      }).catch(function (e) { if (typeof toast === 'function') toast('تعذّر تنزيل المستندات: ' + (e && e.message), 0); return null; });
    } catch (e) { return Promise.resolve(null); }
  };
  // سطر الحالة لبطاقة المرآة في الإعدادات (يُستدعى عند الرسم فقط).
  G.statusLine = function () {
    try {
      var line = '';
      if (!G.enabled()) line = '<div class=mut>المزامنة (4-2): الطابور متوقف (ins_sync_outbox) — v7 كما هو</div>';
      else line = '<div class=mut>المزامنة (4-2): الطابور مفعّل — ' + G.pendingOps() + ' عملية معلقة · ' + G.openConflicts() + ' تعارض مفتوح · البروتوكول ' + (G.v8Enabled() ? 'v8 (aman-sync)' : 'v7') + (G.docsEnabled() ? ' · المستندات مفعّلة (' + G.pendingDocs() + ' بانتظار الرفع)' : ' · المستندات متوقفة (ins_sync_docs)') + '</div>'
        + '<div class=row style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s" onclick="__amanSync.replayNow()">إعادة الإرسال الآن</button>' + (G.docsEnabled() ? '<button class="btn s" onclick="__amanSync.downloadAllNow()">تنزيل كل المستندات</button>' : '') + '</div>';
      var conf = '';
      try { conf = G.conflictsHtml(); } catch (e) {}
      return line + conf;
    } catch (e) { return ''; }
  };
})();
