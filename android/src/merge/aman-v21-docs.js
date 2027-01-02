// ذكاء المستندات — الموجة 5، المرحلة 5-2 (W5-4، E4).
// تصنيف المستند المرفوع (بطاقة قومية / كشف مرتبات / عقد / رخصة / غير
// مصنف) + استخراج حقوله + كشف تكراره — كل ذلك من نص OCR الموجود
// أصلاً، بلا OCR جديد وبلا نموذج رؤية وبلا أي استدعاء سحابي.
// القواعد حتمية أولاً (اسم الملف + نوعه + نص OCR)؛ وعند الغموض لا
// يُستدعى نموذج — يُصنَّف «غير مصنف» بثقة منخفضة ويُحال للمراجعة
// البشرية (نمط ADR-036: ثقة + عتبة + مراجعة مسجلة). ربط النموذج
// عند الغموض مؤجل عمداً إلى ما بعد دمج 5-1 (طبقة التعقيم ADR-044)
// حتى لا يُرسل نص مستند بلا تعقيم.
// كل شيء خلف مفتاح ins_ai_docs (افتراضياً مغلق = الوضع الحالي)؛
// والعتبة في ins_ai_docs_conf (افتراضياً 0.90 — عتبة المستندات
// المتفق عليها R-V3). الملف متطابق بايتاً بين سطح المكتب وأندرويد
// (على نمط aman-v18/v19). الدوال البحتة (تصنيف/استخراج/تكرار) لا
// تلمس DOM ولا S ولا الشبكة، وتُختبَر في node من wave5-run.mjs.
// يعتمد على عموميات وقت التشغيل فقط: localStorage/S/toast/lg/
// today — كلها تُقرأ بحذر (typeof) فلا يرمي الغراء أبداً خارج try.
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.__amanDocs) return;
  var G = window.__amanDocs = {};

  // ---------- ثوابت ----------
  G.KINDS = ['بطاقة قومية', 'كشف مرتبات', 'عقد', 'رخصة سيارة', 'غير مصنف'];
  G.DEFAULT_THRESHOLD = 0.90; // عتبة المستندات المتفق عليها (R-V3)
  G.KEY = 'ins_ai_docs';
  G.CONF_KEY = 'ins_ai_docs_conf';

  // ---------- تطبيع عربي/رقمي (نفس قواعد reconAll ومشغّل wave5) ----------
  var AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
  G.normDigits = function (s) {
    return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) { return AR_DIGITS[d]; }).replace(/٬/g, '').replace(/٫/g, '.').replace(/,/g, '');
  };
  G.normAr = function (s) {
    return G.normDigits(s).replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  };

  // ---------- مفتاح القلب والعتبة ----------
  G.enabled = function () {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem(G.KEY) === '1'; } catch (e) { return false; }
  };
  G.threshold = function () {
    try {
      var v = parseFloat(localStorage.getItem(G.CONF_KEY));
      if (isNaN(v)) return G.DEFAULT_THRESHOLD;
      return Math.min(1, Math.max(0.5, v));
    } catch (e) { return G.DEFAULT_THRESHOLD; }
  };
  function todayStr() {
    try { if (typeof today === 'function') return today(); } catch (e) {}
    try { return new Date().toISOString().slice(0, 10); } catch (e) { return '2026-12-01'; }
  }

  // ---------- التحقق من الرقم القومي (14 رقماً، قرن 2/3، تاريخ ميلاد صالح) ----------
  // نفس بنية A.nid في aman-v9.js: الرقمان 1–2 سنة الميلاد، 3–4 الشهر،
  // 5–6 اليوم. لا مجموع اختباري في الرقم القومي المصري — الصلاحية
  // هنا شكلية (الطول + القرن + تاريخ ممكن)، لا إثبات هوية.
  G.nidCheck = function (raw) {
    var d = G.normDigits(raw).replace(/\D/g, '');
    if (!/^\d{14}$/.test(d)) return { valid: false, digits: d };
    if (d[0] !== '2' && d[0] !== '3') return { valid: false, digits: d, error: 'رقم القرن ليس 2 أو 3' };
    var mo = +d.slice(3, 5), dy = +d.slice(5, 7);
    if (mo < 1 || mo > 12) return { valid: false, digits: d, error: 'شهر الميلاد غير صالح' };
    var dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
    if (dy < 1 || dy > dim) return { valid: false, digits: d, error: 'يوم الميلاد غير صالح' };
    return { valid: true, digits: d };
  };

  // ---------- التصنيف: قواعد حتمية بنقاط ----------
  // إشارة OCR قوية (كلمتان مفتاحيتان) = 3، وإشارة واحدة = 1، وإشارة
  // في اسم الملف = 2. الفائز يحتاج 3+ وفرقاً عن الثاني؛ واسم الملف
  // وحده (2) يُصنَّف بثقة 0.75 أي دون العتبة فيُحال للمراجعة؛
  // والتعادل أو غياب الإشارة = «غير مصنف» (ثقة 0.50 عند التعادل
  // الغامض، و0.85 عند غياب أي إشارة).
  var KIND_SIGNS = {
    'بطاقة قومية': { strong: ['بطاق', 'قومي'], weak: ['بطاق', 'قومي'], name: ['بطاق', 'بطاقة', 'قومي'] },
    'كشف مرتبات': { strong: ['كشف', 'مرتب'], weak: ['كشف', 'مرتب', 'اجور'], name: ['كشف', 'مرتب'] },
    'رخصة سيارة': { strong: ['رخص', 'لوح'], weak: ['رخص', 'لوح'], name: ['رخص', 'رخصة'] },
    'عقد': { strong: ['عقد', 'شرك'], weak: ['عقد'], name: ['عقد'] }
  };
  G.classifyDoc = function (inp) {
    inp = inp || {};
    var ocr = G.normAr(inp.ocrText || '');
    var name = G.normAr(inp.name || '');
    var scores = {}, reasons = [];
    var kinds = ['بطاقة قومية', 'كشف مرتبات', 'عقد', 'رخصة سيارة'];
    kinds.forEach(function (k) {
      var sg = KIND_SIGNS[k], sc = 0;
      var strong = sg.strong.every(function (w) { return ocr.indexOf(w) >= 0; });
      if (strong) { sc += 3; reasons.push('نص OCR يحوي «' + sg.strong.join('» و«') + '» ← ' + k); }
      else if (sg.weak.some(function (w) { return ocr.indexOf(w) >= 0; })) { sc += 1; reasons.push('نص OCR يحوي إشارة «' + k + '»'); }
      if (sg.name.some(function (w) { return name.indexOf(w) >= 0; })) { sc += 2; reasons.push('اسم الملف يحوي إشارة «' + k + '»'); }
      scores[k] = sc;
    });
    var best = null, bestSc = 0, secondSc = 0;
    kinds.forEach(function (k) {
      if (scores[k] > bestSc) { secondSc = bestSc; best = k; bestSc = scores[k]; }
      else if (scores[k] > secondSc) { secondSc = scores[k]; }
    });
    var tie = bestSc > 0 && bestSc === secondSc;
    if (!tie && bestSc >= 3) {
      return { kind: best, conf: bestSc >= 5 ? 0.97 : bestSc >= 4 ? 0.95 : 0.90, scores: scores, ambiguous: false, reasons: reasons };
    }
    if (!tie && bestSc === 2) {
      return { kind: best, conf: 0.75, scores: scores, ambiguous: false, reasons: reasons.concat(['التصنيف من اسم الملف وحده — بلا نص OCR مؤكد']) };
    }
    if (tie) {
      return { kind: 'غير مصنف', conf: 0.50, scores: scores, ambiguous: true, reasons: reasons.concat(['إشارتان متساويتان (' + bestSc + ' نقطة) — غموض يُحال للمراجعة، والنموذج عند الغموض مؤجل إلى ما بعد 5-1']) };
    }
    return { kind: 'غير مصنف', conf: 0.85, scores: scores, ambiguous: false, reasons: ['لا إشارة لأي صنف معروف في الاسم ولا في نص OCR'] };
  };

  // ---------- الاستخراج: من نص OCR فقط، كل حقل بثقة ----------
  function field(name, value, conf, note) {
    return { name: name, value: value == null ? null : value, conf: conf, ok: conf >= G.threshold(), note: note || '' };
  }
  function afterLabel(text, label) {
    var m = text.match(new RegExp(label + '\\s*[:：]\\s*([^\\n—]{1,80})'));
    return m ? m[1].trim() : '';
  }
  G.extractFields = function (kind, ocrText, today) {
    var t = G.normAr(ocrText || '');
    var thr = G.threshold();
    var out = [];
    if (kind === 'بطاقة قومية') {
      var runs = t.match(/\d{13,14}/g) || [];
      var good = null, short = null;
      runs.forEach(function (r) {
        if (r.length === 14 && G.nidCheck(r).valid && !good) good = r;
        else if (r.length === 13 && !short) short = r;
      });
      if (good) out.push(field('nid', good, 0.95));
      else if (short) out.push(field('nid', null, 0.30, 'الرقم القومي ناقص رقماً (13 بدل 14)'));
      else out.push(field('nid', null, 0.20, 'لم يُقرأ رقم قومي'));
      var nm = afterLabel(t, 'الاسم');
      nm = G.normAr(nm).replace(/[^\u0600-\u06FF ]/g, '').replace(/\s+/g, ' ').trim();
      var words = nm ? nm.split(' ').filter(Boolean).length : 0;
      if (words >= 3) out.push(field('name', nm, 0.90));
      else if (words === 2) out.push(field('name', nm, 0.75, 'الاسم من كلمتين فقط'));
      else if (words === 1) out.push(field('name', nm, 0.55, 'الاسم من كلمة واحدة'));
      else out.push(field('name', null, 0.20, 'لم يُقرأ اسم'));
    } else if (kind === 'كشف مرتبات') {
      var mo = t.match(/(\d{2})\/(\d{4})/);
      if (mo && +mo[1] >= 1 && +mo[1] <= 12) out.push(field('month', mo[1] + '/' + mo[2], 0.95));
      else out.push(field('month', null, 0.20, 'لم يُقرأ شهر الكشف'));
      var rw = t.match(/عدد الصفوف\s*:\s*(\d+)/);
      if (rw) out.push(field('rows', +rw[1], 0.95));
      else out.push(field('rows', null, 0.20, 'لم يُقرأ عدد الصفوف'));
      var tt = t.match(/(?:مجموع الاجور|المجموع)\s*:\s*([\d.]+)/);
      if (tt) out.push(field('total', parseFloat(tt[1]), 0.95));
      else out.push(field('total', null, 0.20, 'لم يُقرأ مجموع الأجور'));
    } else if (kind === 'رخصة سيارة') {
      var pl = afterLabel(t, 'اللوح[ةه]');
      pl = pl.replace(/[^\u0600-\u06FF0-9 ]/g, '').replace(/\s+/g, ' ').trim();
      if (/[\u0600-\u06FF]/.test(pl) && /\d/.test(pl)) out.push(field('plate', pl, 0.90));
      else if (pl) out.push(field('plate', pl, 0.60, 'اللوحة بلا أرقام أو بلا حروف'));
      else out.push(field('plate', null, 0.20, 'لم تُقرأ اللوحة'));
      var ex = t.match(/(\d{4}-\d{2}-\d{2})/);
      var iso = ex ? ex[1] : null;
      if (!iso) { var dm = t.match(/(\d{2})\/(\d{2})\/(\d{4})/); if (dm) iso = dm[3] + '-' + dm[2] + '-' + dm[1]; }
      var td = today || todayStr();
      if (iso && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(iso)) {
        out.push(field('expiry', iso, 0.95));
        out.push({ name: 'expired', value: iso < td, conf: 0.95, ok: true, note: iso < td ? 'الرخصة منتهية' : 'الرخصة سارية' });
      } else {
        out.push(field('expiry', null, 0.20, 'لم يُقرأ تاريخ الانتهاء'));
        out.push({ name: 'expired', value: null, conf: 0.20, ok: false, note: 'تاريخ الانتهاء غير معروف' });
      }
    } else if (kind === 'عقد') {
      var co = t.match(/شرك[ةه]\s+([^\n—]{1,40})/);
      var cv = co ? G.normAr(co[1]).split(' ').filter(Boolean).slice(0, 2).join(' ') : '';
      if (cv) out.push(field('company', cv, 0.85, 'اسم الشركة من OCR قد يكون مختصراً'));
      else out.push(field('company', null, 0.20, 'لم يُقرأ اسم الشركة'));
    }
    out.forEach(function (f) { f.ok = f.conf >= thr; });
    return { fields: out, incomplete: out.some(function (f) { return f.value == null || !f.ok; }) };
  };

  // ---------- كشف التكرار ----------
  function fieldsMap(list) {
    var m = {};
    (list || []).forEach(function (f) { if (f && f.name && f.value != null) m[f.name] = f.value; });
    return m;
  }
  G.findDuplicate = function (cand, docs, excludeId) {
    cand = cand || {};
    var list = docs || [];
    var i, d;
    if (cand.sha256) {
      for (i = 0; i < list.length; i++) {
        d = list[i];
        if (d && d.id !== excludeId && d.sha256 && d.sha256 === cand.sha256) {
          return { type: 'exact', of: d.id, reason: 'نفس البصمة SHA-256 لمستند «' + (d.name || d.id) + '»' };
        }
      }
    }
    var fm = fieldsMap(cand.fields);
    var kind = cand.kind;
    for (i = 0; i < list.length; i++) {
      d = list[i];
      if (!d || d.id === excludeId) continue;
      var dk = d.aiKind || d.kind;
      if (dk !== kind) continue;
      var dm = fieldsMap(d.aiFields);
      if (kind === 'بطاقة قومية' && fm.nid && dm.nid && fm.nid === dm.nid) {
        return { type: 'likely', of: d.id, reason: 'نفس الرقم القومي ونفس الصنف (بطاقة) مثل مستند «' + (d.name || d.id) + '»' };
      }
      if (kind === 'كشف مرتبات' && fm.month && dm.month && fm.month === dm.month && fm.total != null && dm.total != null && +fm.total === +dm.total) {
        return { type: 'likely', of: d.id, reason: 'نفس الشهر ونفس المجموع (كشف ' + (typeof my === 'function' ? my(fm.month) : fm.month) + ') مثل مستند «' + (d.name || d.id) + '»' };
      }
      if (kind === 'رخصة سيارة' && fm.plate && dm.plate && G.normAr(fm.plate) === G.normAr(dm.plate) && fm.expiry && dm.expiry && fm.expiry === dm.expiry) {
        return { type: 'likely', of: d.id, reason: 'نفس اللوحة ونفس تاريخ الانتهاء مثل مستند «' + (d.name || d.id) + '»' };
      }
      if (kind === 'عقد' && fm.company && dm.company && G.normAr(fm.company) === G.normAr(dm.company)) {
        return { type: 'likely', of: d.id, reason: 'نفس الشركة ونفس الصنف (عقد) مثل مستند «' + (d.name || d.id) + '»' };
      }
    }
    return null;
  };

  // ---------- التحليل الكامل: تصنيف + استخراج + تكرار ----------
  G.analyzeDoc = function (inp, existingDocs, today) {
    inp = inp || {};
    var thr = G.threshold();
    var cls = G.classifyDoc(inp);
    var ext = G.extractFields(cls.kind, inp.ocrText || '', today);
    var dup = G.findDuplicate({ sha256: inp.sha256 || null, kind: cls.kind, fields: ext.fields }, existingDocs || [], inp.excludeId || null);
    var reasons = cls.reasons.slice();
    var needs = false;
    if (cls.conf < thr) { needs = true; reasons.push('ثقة التصنيف ' + cls.conf.toFixed(2) + ' دون العتبة ' + thr.toFixed(2)); }
    if (cls.ambiguous) { needs = true; reasons.push('تصنيف غامض — يحتاج حسماً بشرياً'); }
    ext.fields.forEach(function (f) {
      if (!f.ok) { needs = true; reasons.push('حقل «' + f.name + '» بثقة ' + f.conf.toFixed(2) + ' دون العتبة' + (f.note ? ' — ' + f.note : '')); }
    });
    if (cls.kind === 'غير مصنف' && !cls.ambiguous) { needs = true; reasons.push('مستند غير مصنف — راجعه وصنّفه يدوياً'); }
    if (dup && dup.type === 'likely') { needs = true; reasons.push('محتمل التكرار: ' + dup.reason); }
    return {
      kind: cls.kind, kindConf: cls.conf, scores: cls.scores, ambiguous: cls.ambiguous,
      fields: ext.fields, incomplete: ext.incomplete,
      duplicate: dup, needsReview: needs, reviewReasons: reasons
    };
  };

  // ---------- جمع كل المستندات من S (موظفون + سيارات) ----------
  G.allDocs = function () {
    var out = [];
    try {
      if (typeof S === 'undefined' || !S) return out;
      var lists = [];
      if (S.emps) lists.push(S.emps);
      if (S.cars) lists.push(S.cars);
      lists.forEach(function (rows) {
        (rows || []).forEach(function (row) {
          ((row && row.docs) || []).forEach(function (d) {
            if (d) out.push({ id: d.id, name: d.name, kind: d.kind, aiKind: d.aiKind, aiFields: d.aiFields, sha256: d.sha256, aiReview: !!d.aiReview, ownerId: row.id, ownerName: row.name || row.plate || '' });
          });
        });
      });
    } catch (e) {}
    return out;
  };

  // ---------- بوابة الرفع: تكرار مطابق يُرفض ----------
  G.checkUpload = function (owner, sha256) {
    try {
      if (!sha256) return { reject: false };
      var dup = G.findDuplicate({ sha256: sha256, kind: null, fields: [] }, G.allDocs(), null);
      if (dup && dup.type === 'exact') return { reject: true, duplicate: dup, reason: dup.reason };
      return { reject: false };
    } catch (e) { return { reject: false }; }
  };

  // ---------- تطبيق التحليل على بيانات المستند الوصفية ----------
  G.applyAnalysis = function (meta, analysis) {
    if (!meta || !analysis) return meta;
    meta.aiKind = analysis.kind;
    meta.aiKindConf = analysis.kindConf;
    meta.aiFields = analysis.fields;
    meta.aiReview = !!analysis.needsReview;
    meta.aiReviewReasons = analysis.reviewReasons || [];
    meta.aiDup = analysis.duplicate || null;
    // التصنيف يملأ e.docs[].kind فقط حين لا يكون للمستخدم اختيار
    // صريح (kind فارغ أو «أخرى») وبثقة فوق العتبة — اختيار المستخدم
    // (التحاق/استقالة/بطاقة الرقم القومي…) يبقى كما هو لأنه يغذي
    // حافظة الملف (DOCKIND) ولا يجوز للذكاء أن يكسرها.
    if ((!meta.kind || meta.kind === 'أخرى') && analysis.kind !== 'غير مصنف' && analysis.kindConf >= G.threshold()) {
      meta.kind = analysis.kind;
    }
    return meta;
  };

  // ---------- تحليل باسم الملف وحده (عند الرفع بلا نص OCR) ----------
  G.analyzeFileMeta = function (meta) {
    return G.analyzeDoc({ name: meta.name, type: meta.type, size: meta.size, ocrText: '', sha256: meta.sha256 || null, excludeId: meta.id }, G.allDocs(), todayStr());
  };

  // ---------- ربط الرفع: تحليل OCR معلّق (من المسح) أو تحليل اسم الملف ----------
  G.pendingAnalysis = {};
  G.noteAnalysis = function (fileName, analysis) {
    try { if (fileName && analysis) G.pendingAnalysis[fileName] = analysis; } catch (e) {}
  };
  G.takeAnalysis = function (fileName) {
    try {
      var a = G.pendingAnalysis[fileName] || null;
      delete G.pendingAnalysis[fileName];
      return a;
    } catch (e) { return null; }
  };
  G.attachUpload = function (owner, meta) {
    try {
      if (!meta) return;
      var pending = G.takeAnalysis(meta.name);
      var analysis;
      if (pending) {
        // أُعيد فحص التكرار هنا لأن المستند نفسه صار في S الآن.
        pending.duplicate = G.findDuplicate({ sha256: meta.sha256 || null, kind: pending.kind, fields: pending.fields }, G.allDocs(), meta.id);
        if (pending.duplicate && pending.duplicate.type === 'likely' && !pending.needsReview) {
          pending.needsReview = true;
          pending.reviewReasons.push('محتمل التكرار: ' + pending.duplicate.reason);
        }
        analysis = pending;
      } else {
        analysis = G.analyzeFileMeta(meta);
      }
      G.applyAnalysis(meta, analysis);
    } catch (e) {}
  };

  // ---------- طابور المراجعة + تأكيد بشري مسجل ----------
  G.reviewQueue = function () {
    try { return G.allDocs().filter(function (d) { return d.aiReview; }); } catch (e) { return []; }
  };
  G.confirmReview = function (docId, decision, note) {
    try {
      if (typeof S === 'undefined' || !S) return false;
      var found = null, owner = null;
      [S.emps, S.cars].forEach(function (rows) {
        (rows || []).forEach(function (row) {
          ((row && row.docs) || []).forEach(function (d) {
            if (d && d.id === docId) { found = d; owner = row; }
          });
        });
      });
      if (!found) return false;
      found.aiReview = false;
      found.aiReviewed = { decision: decision || 'مؤكد', note: note || '', at: new Date().toISOString() };
      try { if (typeof lg === 'function') lg('مراجعة مستند ذكية (' + (decision || 'مؤكد') + ')', (owner && (owner.name || owner.plate)) || '', docId); } catch (e) {}
      return true;
    } catch (e) { return false; }
  };
})();
