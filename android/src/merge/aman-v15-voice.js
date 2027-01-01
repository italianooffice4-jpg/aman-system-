// المساعد الصوتي + الإملاء الصوتي + «ابعتها لأمان» + وضع التأمينات
// + التسجيل بمحادثة (15.11.21).
// غراء الواجهة: يربط نواة amanCore الصوتية (packages/aman-core/src/voice.js)
// بشاشات التطبيق. أندرويد فقط للصوت (SpeechRecognition/TextToSpeech
// من @capacitor-community)؛ المحادثة واللصق يعملان على المنصتين.
// لا حفظ تلقائي أبداً — كل مسار ينتهي بمراجعة ثم «تأكيد».
(function () {
  'use strict';
  if (window.AmanVoice) return;
  // F2() يرجع نواة amanCore (نفس نمط aman-v15-reports.js: window.amanCore).
  function F2() { return window.amanCore || null; }
  function capPlugins() {
    try { return (window.Capacitor && window.Capacitor.Plugins) || {}; } catch (e) { return {}; }
  }
  function isNative() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }
  function voiceSensitive() {
    try { return localStorage.getItem('ins_voice_sensitive') === '1'; } catch (e) { return false; }
  }
  function voiceTtsOn() {
    try { return localStorage.getItem('ins_voice_tts') === '1'; } catch (e) { return false; }
  }
  function voiceData() {
    try {
      return {
        emps: (typeof S !== 'undefined' && S.emps) || [],
        cfg: (typeof S !== 'undefined' && S.cfg) || {},
        companies: (typeof S !== 'undefined' && S.companies) || [],
        reqs: (typeof Q === 'function' ? Q() : ((typeof S !== 'undefined' && S.reqs) || [])),
        cars: (typeof CS === 'function' ? CS() : ((typeof S !== 'undefined' && S.cars) || [])),
        tasks: (typeof TS === 'function' ? TS() : ((typeof S !== 'undefined' && S.tasks) || [])),
      };
    } catch (e) { return { emps: [], companies: [], reqs: [], cars: [], tasks: [] }; }
  }
  function vibrate() { try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) {} }
  function escHtml(s) { try { return esc(String(s == null ? '' : s)); } catch (e) { var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML; } }

  // ---------- الاستماع (push-to-talk) — سريع: نتائج حيّة + إيقاف مبكر ----------
  // المشكلة المقاسة (15.11.22): الضغطة ← النتيجة ~5.7s لأن الكود كان ينتظر
  // النتيجة النهائية من محرّك جوجل (كشف الصمت + رفع الصوت + تعرّف على
  // الشبكة)، بينما البحث نفسه 22ms فقط فوق 555 موظفاً. الإصلاح:
  //   1) كل partial يُسلَّم فوراً عبر opts.onPartial فيُبحث عنه حياً.
  //   2) إن ثبت النص المسموع 1.2s بلا تغيير نوقف الاستماع مبكراً (stop()
  //      يجبر النتيجة النهائية) بدل انتظار صمت جوجل الطويل.
  //   3) إذن الميكروفون يُفحص مرة واحدة في الجلسة بدل كل ضغطة.
  //   4) احتياطي: إن لم تُنهِ stop() الاستماع خلال 2.5s ننهيه بالنص الجزئي.
  var _listen = { active: false, partial: '', alts: [], timer: null, finish: null, stableTimer: null, stopTimer: null, onPartial: null };
  var _permOk = false;
  var VOICE_STABLE_MS = 1200;
  var VOICE_STOP_FALLBACK_MS = 2500;
  function voiceListen(opts) {
    opts = opts || {};
    var stableMs = opts.stableMs != null ? opts.stableMs : VOICE_STABLE_MS;
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'android-only' });
    var SR = capPlugins().SpeechRecognition;
    if (!SR) return Promise.resolve({ ok: false, reason: 'no-plugin' });
    // الإذن: يُفحص مرة واحدة في الجلسة؛ الضغطات التالية تتخطى جولتي
    // available/checkPermissions على الجسر.
    var permReady;
    if (_permOk) permReady = Promise.resolve(null);
    else permReady = Promise.resolve()
      .then(function () { return SR.available().catch(function () { return { available: false }; }); })
      .then(function (av) {
        if (av && av.available === false) return { ok: false, reason: 'unavailable' };
        return SR.checkPermissions().catch(function () { return null; }).then(function (p) {
          if (p && p.speechRecognition && p.speechRecognition !== 'granted') {
            return SR.requestPermissions().catch(function () { return null; }).then(function (r) {
              if (r && r.speechRecognition && r.speechRecognition !== 'granted') return { ok: false, reason: 'denied' };
              _permOk = true;
              return null;
            });
          }
          _permOk = true;
          return null;
        });
      });
    return permReady.then(function (blocked) {
      if (blocked) return blocked;
      return new Promise(function (resolve) {
        var done = false;
        _listen.active = true; _listen.partial = ''; _listen.alts = [];
        _listen.onPartial = typeof opts.onPartial === 'function' ? opts.onPartial : null;
        var finish = function (res) {
          if (done) return; done = true; _listen.active = false;
          try { SR.removeAllListeners(); } catch (e) {}
          try { SR.stop().catch(function () {}); } catch (e) {}
          if (_listen.timer) { clearTimeout(_listen.timer); _listen.timer = null; }
          if (_listen.stableTimer) { clearTimeout(_listen.stableTimer); _listen.stableTimer = null; }
          if (_listen.stopTimer) { clearTimeout(_listen.stopTimer); _listen.stopTimer = null; }
          _listen.onPartial = null;
          resolve(res);
        };
        _listen.finish = finish;
        var armStable = function () {
          if (_listen.stableTimer) clearTimeout(_listen.stableTimer);
          if (_listen.stopTimer) clearTimeout(_listen.stopTimer);
          if (!stableMs || !_listen.partial) return;
          _listen.stableTimer = setTimeout(function () {
            if (done || !_listen.active || !_listen.partial) return;
            // النص ثبت: المستخدم توقف عن الكلام — أوقف الاستماع مبكراً
            // فيجبر المحرّك النتيجة النهائية بدل انتظار صمته الطويل.
            try { SR.stop().catch(function () {}); } catch (e) {}
            _listen.stopTimer = setTimeout(function () {
              finish({ ok: true, text: _listen.partial || '', alternatives: _listen.alts, stopped: true });
            }, VOICE_STOP_FALLBACK_MS);
          }, stableMs);
        };
        try {
          SR.addListener('partialResults', function (d) {
            if (d && d.matches && d.matches.length) {
              _listen.partial = d.matches[0];
              voiceChip(_listen.partial);
              if (_listen.onPartial) { try { _listen.onPartial(_listen.partial); } catch (e) {} }
              armStable();
            }
          });
        } catch (e) {}
        try {
          SR.addListener('listeningState', function (d) {
            if (d && d.status === false) finish({ ok: true, text: _listen.partial || '', alternatives: _listen.alts });
          });
        } catch (e) {}
        _listen.timer = setTimeout(function () { finish({ ok: true, text: _listen.partial || '', alternatives: _listen.alts, timeout: true }); }, 25000);
        vibrate();
        SR.start({ language: 'ar-EG', maxResults: 3, prompt: 'اسمعك…', popup: false, partialResults: true })
          .then(function (r) {
            if (r && r.matches && r.matches.length) {
              _listen.alts = r.matches;
              if (!_listen.partial) _listen.partial = r.matches[0];
              finish({ ok: true, text: _listen.partial || '', alternatives: r.matches });
            }
          })
          .catch(function (e) { _permOk = false; finish({ ok: false, reason: 'start-failed', error: String((e && e.message) || e) }); });
      });
    });
  }
  function voiceStop() {
    try { if (_listen.finish) _listen.finish({ ok: true, text: _listen.partial || '', alternatives: _listen.alts, stopped: true }); } catch (e) {}
  }
  function voiceErrMsg(r) {
    switch (r && r.reason) {
      case 'android-only': return 'البحث الصوتي على أندرويد بس — على الديسكتوب اكتب في البحث';
      case 'no-plugin': return 'مكوّن التعرف على الصوت مش متثبت — حدّث التطبيق لآخر إصدار';
      case 'unavailable': return 'التعرف على الصوت غير متاح على هذا الجهاز';
      case 'denied': return 'لازم تسمح بالميكروفون الأول — من إعدادات التطبيق';
      case 'start-failed': return 'تعذّر بدء الاستماع — جرّب تاني';
      default: return 'تعذّر الاستماع — جرّب تاني';
    }
  }
  // شريحة «باسمعك…» داخل نافذة البحث العام: تعرض النص المسموع لحظياً.
  function voiceChip(text) {
    var host = document.getElementById('gr');
    if (!host) return;
    var chip = document.getElementById('voiceChip');
    if (text === false) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'voiceChip';
      chip.style.cssText = 'display:flex;gap:8px;align-items:center;padding:10px;border:1px dashed var(--pri2);border-radius:12px;margin-bottom:10px';
      chip.innerHTML = '<span style="color:var(--pri2)">● باسمعك…</span><span id="voiceChipTx" style="flex:1"></span><button type="button" class="btn s sm" onclick="voiceStop()">إيقاف</button>';
      host.parentNode.insertBefore(chip, host);
    }
    var tx = document.getElementById('voiceChipTx');
    if (tx) tx.textContent = text || '';
  }

  // ---------- النطق (اختياري، مقفل افتراضياً) ----------
  function voiceSpeak(text) {
    if (!voiceTtsOn()) return;
    var TTS = capPlugins().TextToSpeech;
    if (!TTS) return;
    var safe = String(text || '').replace(/\d{5,}/g, '').trim();
    if (!safe) return;
    try { TTS.speak({ text: safe, lang: 'ar-EG', rate: 1 }).catch(function () {}); } catch (e) {}
  }

  // ---------- البحث الصوتي العام (من مربع البحث) ----------
  function voiceRoute(heard, alts) {
    var F = F2(); if (!F) return;
    var res = F.routeVoice(heard, alts, voiceData(), { allowSensitive: voiceSensitive() });
    var gq = document.getElementById('gq');
    if (gq) gq.value = heard;
    if (res.kind === 'command') {
      try { closeM(); } catch (e) {}
      try { nv(res.page); } catch (e) {}
      if (res.rest) {
        setTimeout(function () {
          try {
            gs();
            var q = document.getElementById('gq');
            if (q) { q.value = res.rest; q.dispatchEvent(new Event('input', { bubbles: true })); }
          } catch (e) {}
        }, 350);
      }
      try { toast('فتحت ' + res.label, 1); } catch (e) {}
      voiceSpeak('فتحت ' + res.label);
      return;
    }
    if (res.kind === 'search') {
      renderVoiceResults(res.results, heard);
      voiceSpeak(res.results.length ? ('لقيت ' + res.results.length + ' نتائج') : 'مفيش نتيجة');
      return;
    }
    renderVoiceEmpty(heard);
    voiceSpeak('مفيش نتيجة');
  }
  function voiceGo(type, id) {
    try { closeM(); } catch (e) {}
    try {
      if (type === 'emp') prof(id);
      else if (type === 'company') nv('comp');
      else if (type === 'req') nv('req');
      else if (type === 'car') nv('cars');
      else if (type === 'task') nv('asst');
    } catch (e) {}
  }
  function renderVoiceResults(results, heard) {
    var host = document.getElementById('gr');
    if (!host) return;
    var typeLabel = { emp: 'موظف', company: 'شركة', req: 'طلب دخول', car: 'سيارة', task: 'مهمة' };
    var typeIcon = { emp: 'user', company: 'building', req: 'clip', car: 'car', task: 'clock' };
    var h = '<p class="mut">سمعت: «' + escHtml(heard) + '» — ' + results.length + ' نتيجة</p>';
    h += results.map(function (r) {
      if (r.noMatch) return '';
      return '<button class="gi" onclick="voiceGo(\'' + r.type + '\',\'' + r.id + '\')">' + ic(typeIcon[r.type] || 'search', 17) + '<span>' + escHtml(r.label) + '</span><small>' + escHtml((typeLabel[r.type] || '') + (r.sub ? ' · ' + r.sub : '')) + '</small></button>';
    }).join('');
    host.innerHTML = h || '<p class="mut">لا توجد نتائج</p>';
  }
  function renderVoiceEmpty(heard) {
    var host = document.getElementById('gr');
    if (!host) return;
    var F = F2();
    var digits = F ? F.digitsFromSpeech(heard) : [];
    var hint = '';
    if (digits.length && !voiceSensitive()) {
      var d = digits[0];
      if (d.length === 14) hint = '<p class="mut">لو ده رقم قومي: البحث بالأرقام القومية مقفول من الإعدادات (الخصوصية) — فعّله من الإعدادات ← المساعد الصوتي لو تحب.</p>';
      else if (d.length === 8) hint = '<p class="mut">لو ده رقم تأميني: البحث بالأرقام التأمينية مقفول من الإعدادات (الخصوصية) — فعّله من الإعدادات ← المساعد الصوتي لو تحب.</p>';
    }
    host.innerHTML = '<p class="mut">مفيش نتيجة لـ «' + escHtml(heard) + '» — جرّب تقول الاسم أو الكود أو رقم الطلب.</p>' + hint;
  }
  // نتائج مؤقتة حيّة في نافذة البحث القديمة أثناء الكلام: تُعرض فقط
  // إن وجدت نتائج فعلاً — بلا وميض «مفيش نتيجة» على جزئي ناقص،
  // وبلا تنفيذ أوامر قبل اكتمال النص (الأوامر للنتيجة النهائية فقط).
  function voiceLiveLegacy(text) {
    var F = F2(); if (!F) return;
    var res = F.routeVoice(text, [], voiceData(), { allowSensitive: voiceSensitive() });
    if (res.kind === 'search' && res.results && res.results.length) renderVoiceResults(res.results, text);
  }
  async function voiceAsk() {
    if (!isNative()) { try { toast('البحث الصوتي على أندرويد بس — على الديسكتوب اكتب في البحث'); } catch (e) {} return; }
    voiceChip('…');
    var r = await voiceListen({ onPartial: voiceLiveLegacy });
    voiceChip(false);
    if (!r.ok) { try { toast(voiceErrMsg(r)); } catch (e) {} return; }
    var heard = (r.text || '').trim();
    if (!heard) { try { toast('مسمعتش حاجة — جرّب تاني'); } catch (e) {} return; }
    voiceRoute(heard, r.alternatives || []);
  }

  // ---------- البحث الصوتي داخل QuickSearch (Vue) ----------
  // gs() يفتح QuickSearch عندما يكون مضيف Vue جاهزاً (الحالة المعتادة)، لا نافذة
  // البحث القديمة — فزر الميك في النافذة القديمة لا يُرى وقتها. هذا المسار يضع
  // النص المسموع في مربع بحث QuickSearch نفسه فيُظهر نتائجه المعتادة
  // (اسم/كود/تأميني/قومي/طلب)، والأوامر الثابتة تنفَّذ مباشرة. حارس الخصوصية
  // هو نفسه في renderVoiceEmpty: رقم قومي/تأميني كامل بلا إذن حساس لا يُبحث به.
  function closeQs() {
    try { if (window.AmanCore && window.AmanCore.host && typeof window.AmanCore.host.closeSearch === 'function') { window.AmanCore.host.closeSearch(); return true; } } catch (e) {}
    return false;
  }
  // يملأ مربع بحث QuickSearch بنص (جزئي أو نهائي) ويشغّل بحثه فوراً —
  // النتائج المؤقتة تظهر أثناء الكلام، لا بعد النتيجة النهائية.
  // حارس الخصوصية نفسه: رقم قومي/تأميني كامل بلا إذن حساس لا يُملأ أبداً.
  function qsFillLive(text) {
    var F = F2(); if (!F) return false;
    var heard = (text || '').trim();
    if (!heard) return false;
    var digits = F.digitsFromSpeech(heard);
    if (digits.length && !voiceSensitive()) {
      var d0 = digits[0];
      if (d0.length === 14 || d0.length === 8) return false;
    }
    var qEl = document.querySelector('.at-qs input');
    if (!qEl) return false;
    var qtext = heard;
    if (digits.length) {
      var toks = heard.split(' ').filter(Boolean);
      var allNum = toks.every(function (t) { return /^\d+$/.test(t) || F.arWordsToNumber(t) != null; });
      if (allNum) qtext = digits[0];
    }
    if (qEl.value === qtext) return true;
    qEl.value = qtext;
    try { qEl.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    return true;
  }
  async function voiceAskQs() {
    if (!isNative()) { try { toast('البحث الصوتي على أندرويد بس — على الديسكتوب اكتب في البحث'); } catch (e) {} return; }
    /* شريط الاستماع ظاهر أثناء الاستماع (15.11.22): نفس نمط الإملاء — بلا صمت
       بعد الضغطة؛ يختفي وحده (التنبيه مؤقت) وتملأ النتائج مربع البحث بعده. */
    try { toast('باسمعك…'); } catch (e) {}
    var r = await voiceListen({ onPartial: function (t) { qsFillLive(t); } });
    if (!r.ok) { try { toast(voiceErrMsg(r)); } catch (e) {} return; }
    var heard = (r.text || '').trim();
    if (!heard) { try { toast('مسمعتش حاجة — جرّب تاني'); } catch (e) {} return; }
    var F = F2(); if (!F) return;
    var res = F.routeVoice(heard, r.alternatives || [], voiceData(), { allowSensitive: voiceSensitive() });
    if (res.kind === 'command') {
      closeQs();
      try { nv(res.page); } catch (e) {}
      try { toast('فتحت ' + res.label, 1); } catch (e) {}
      voiceSpeak('فتحت ' + res.label);
      return;
    }
    var digits = F.digitsFromSpeech(heard);
    if (digits.length && !voiceSensitive()) {
      var d0 = digits[0];
      if (d0.length === 14) { try { toast('لو ده رقم قومي: البحث بالأرقام القومية مقفول من الإعدادات (الخصوصية) — فعّله من الإعدادات ← المساعد الصوتي لو تحب.'); } catch (e) {} return; }
      if (d0.length === 8) { try { toast('لو ده رقم تأميني: البحث بالأرقام التأمينية مقفول من الإعدادات (الخصوصية) — فعّله من الإعدادات ← المساعد الصوتي لو تحب.'); } catch (e) {} return; }
    }
    var qEl = document.querySelector('.at-qs input');
    if (!qEl) { voiceRoute(heard, r.alternatives || []); return; }
    qsFillLive(heard);
    try { qEl.focus(); } catch (e) {}
    voiceSpeak(res.kind === 'search' ? ('لقيت ' + res.results.length + ' نتائج') : 'مفيش نتيجة');
  }

  // ---------- الإملاء الصوتي (أزرار الميك في الاستمارات) ----------
  var DICT_LABEL = { name: 'الاسم', insno: 'الرقم التأميني (رقم رقم)', nid: 'الرقم القومي (رقم رقم)', job: 'الوظيفة', wage: 'الأجر' };
  async function voiceDictate(fieldKey, inputId) {
    if (!isNative()) { try { toast('الإملاء الصوتي على أندرويد بس'); } catch (e) {} return; }
    var el = document.getElementById(inputId);
    if (!el) return;
    try { toast('باسمعك… قول ' + (DICT_LABEL[fieldKey] || 'القيمة')); } catch (e) {}
    var r = await voiceListen();
    if (!r.ok) { try { toast(voiceErrMsg(r)); } catch (e) {} return; }
    var heard = (r.text || '').trim();
    if (!heard) { try { toast('مسمعتش حاجة — جرّب تاني'); } catch (e) {} return; }
    var F = F2();
    if (fieldKey === 'insno' || fieldKey === 'nid' || fieldKey === 'wage') {
      var dg = F ? F.digitsFromSpeech(heard) : [];
      if (!dg.length) {
        try { toast('مسمعتش أرقام — قولها رقم رقم'); } catch (e) {}
        el.style.borderColor = 'var(--bad)';
        return;
      }
      el.value = dg[0];
      el.style.borderColor = '';
    } else {
      el.value = heard;
    }
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  }
  // حقن أزرار الميك في أي استمارة form() تفتح (اسم/تأميني/قومي/وظيفة/أجر).
  var DICT_FIELDS = ['name', 'insno', 'nid', 'job', 'wage'];
  function injectDictMics(root) {
    if (!isNative() || !root || !root.querySelector) return;
    DICT_FIELDS.forEach(function (k) {
      var el = root.querySelector('#f_' + k);
      if (!el || el.dataset.voiceMic || el.tagName === 'SELECT' || el.type === 'file') return;
      el.dataset.voiceMic = '1';
      var wrap = document.createElement('span');
      wrap.style.cssText = 'display:flex;gap:6px;align-items:center';
      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(el);
      el.style.flex = '1';
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn s sm'; b.title = 'إملاء صوتي: ' + (DICT_LABEL[k] || k);
      b.innerHTML = ic('mic', 15);
      b.onclick = function () { voiceDictate(k, 'f_' + k); };
      wrap.appendChild(b);
    });
  }
  try {
    var modalEl = document.getElementById('modal');
    if (modalEl && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          m.addedNodes.forEach(function (n) { if (n.nodeType === 1) injectDictMics(n); });
        });
      }).observe(modalEl, { childList: true, subtree: true });
    }
  } catch (e) {}

  // ---------- «ابعتها لأمان» ----------
  var FIELD_LABELS_AR = { name: 'الاسم', insno: 'الرقم التأميني', nid: 'الرقم القومي', phone: 'التليفون', job: 'الوظيفة', wage: 'الأجر', cid: 'الشركة', start: 'تاريخ الدخول', reqIn: 'رقم طلب الالتحاق' };
  var FIELD_ORDER = ['name', 'insno', 'nid', 'phone', 'job', 'wage', 'cid', 'start', 'reqIn'];
  function shareOpenDraft(text, src) {
    var F = F2(); if (!F) return;
    var parsed = F.parseSharedText(text, (typeof S !== 'undefined' && S.companies) || []);
    var f = parsed.fields || {};
    var dupIns = f.insno ? S.emps.find(function (e) { return e.status === 'active' && e.insno === f.insno; }) : null;
    var dupNid = f.nid ? S.emps.find(function (e) { return e.status === 'active' && e.nid === f.nid; }) : null;
    var dupName = f.name ? S.emps.find(function (e) { return e.status === 'active' && F.normalizeVoiceText(e.name) === F.normalizeVoiceText(f.name); }) : null;
    var dup = dupIns || dupNid || dupName;
    window._shareDraft = { text: text, parsed: parsed, src: src || '' };
    var h = '<h3>ابعتها لأمان — مسودة موظف</h3>';
    h += '<p class="mut">دي البيانات اللي فهمتها من الرسالة — راجعها وعدّل اللي محتاج، وبعدين اضغط «تأكيد وحفظ». مفيش حفظ من غير مراجعتك.</p>';
    if (dup) {
      h += '<p style="padding:10px;border:1px solid var(--bad);border-radius:12px"><b>تنبيه: الموظف ده موجود بالفعل</b><br>' + escHtml(dup.name) + ' — مسجل برقم تأميني ' + escHtml(dup.insno || '—') + '.<br><button type="button" class="btn s" onclick="closeM();prof(\'' + dup.id + '\')">افتح ملف الموظف</button> <button type="button" class="btn s" onclick="closeM();editQ()">اعمل طلب دخول بدل كده</button></p>';
    }
    if ((parsed.warnings || []).length) {
      h += '<p class="mut">' + parsed.warnings.map(function (w) { return '⚠ ' + escHtml(w); }).join('<br>') + '</p>';
    }
    h += '<div class="fg">';
    FIELD_ORDER.forEach(function (k) {
      var v = f[k] || '';
      var conf = (parsed.confidence || {})[k];
      var srcTx = (parsed.src || {})[k] || '';
      var label = FIELD_LABELS_AR[k];
      if (k === 'cid') {
        h += '<div class="fl full"><label>' + label + (conf === 'low' ? ' <b class="rq">راجع</b>' : '') + '</label><select id="sh_cid">' + S.companies.map(function (c) { return '<option value="' + c.id + '"' + (c.id === v ? ' selected' : '') + '>' + escHtml(c.name) + '</option>'; }).join('') + '</select>' + (srcTx ? '<small class="mut">من الرسالة: ' + escHtml(srcTx) + '</small>' : '') + '</div>';
      } else if (k === 'start') {
        h += '<div class="fl"><label>' + label + (conf === 'low' ? ' <b class="rq">راجع</b>' : '') + '</label><input id="sh_start" type="date" value="' + escHtml(v) + '">' + (srcTx ? '<small class="mut">من الرسالة: ' + escHtml(srcTx) + '</small>' : '') + '</div>';
      } else if (k === 'wage') {
        h += '<div class="fl"><label>' + label + (conf === 'low' ? ' <b class="rq">راجع</b>' : '') + '</label><input id="sh_wage" type="number" inputmode="numeric" value="' + escHtml(v) + '">' + (srcTx ? '<small class="mut">من الرسالة: ' + escHtml(srcTx) + '</small>' : '') + '</div>';
      } else {
        h += '<div class="fl' + (k === 'name' ? ' full' : '') + '"><label>' + label + (conf === 'low' ? ' <b class="rq">راجع</b>' : '') + '</label><input id="sh_' + k + '" value="' + escHtml(v) + '"' + (conf === 'low' ? ' style="border-color:var(--bad)"' : '') + '>' + (srcTx ? '<small class="mut">من الرسالة: ' + escHtml(srcTx) + '</small>' : '') + '</div>';
      }
    });
    h += '</div>';
    h += '<p class="mut">الصور المرفقة في الرسالة (لو فيه) تُضاف لملف الموظف بعد الحفظ — من «المستندات» في ملف الموظف. التحليل نصي محلي على جهازك؛ مفيش OCR (جرّبناه على البطاقة وكان غير دقيق).</p>';
    h += '<div class="row"><button class="btn" onclick="shareSaveDraft()">' + ic('check', 16) + ' تأكيد وحفظ</button><button class="btn s" onclick="closeM()">إلغاء</button></div>';
    try { openM(h, 620); } catch (e) {}
  }
  function shareSaveDraft() {
    var d = window._shareDraft; if (!d) return;
    var g = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var v = {
      name: g('sh_name'), insno: g('sh_insno'), nid: g('sh_nid'), phone: g('sh_phone'),
      job: g('sh_job'), wage: +(g('sh_wage') || 0), cid: g('sh_cid'), start: g('sh_start'),
      reqIn: g('sh_reqIn'), reqInDate: '',
    };
    var miss = [];
    if (!v.name) miss.push('الاسم');
    if (!v.nid) miss.push('الرقم القومي');
    if (!v.wage) miss.push('الأجر');
    if (!v.start) miss.push('تاريخ الدخول');
    if (!v.cid) miss.push('الشركة');
    if (miss.length) { try { toast('ناقص: ' + miss.join('، ') + ' — كمّلهم من الرسالة أو اكتبهم هنا'); } catch (e) {} return; }
    var er = null;
    try { er = chk(v, true, {}); } catch (e) { er = String((e && e.message) || e); }
    if (er) { try { toast('لم يتم الحفظ: ' + er); } catch (e) {} return; }
    var e = { code: '', nat: '', qual: '', sector: '', subcode: '', ptype: '', addr_b: '', addr_s: '', addr_v: '', addr_d: '', addr_g: '', reqOut: '', reqOutDate: '', rtype: '', end: '' };
    Object.assign(e, v, { id: uid(), status: 'active', docs: [], inSt: 'بانتظار التأكيد' });
    try {
      S.emps.push(e);
      lg('إضافة موظف من رسالة مشاركة', e.name, e.id);
      save();
    } catch (ex) { try { toast('تعذّر الحفظ: ' + ex.message); } catch (e2) {} return; }
    window._shareDraft = null;
    try { closeM(); toast('تم حفظ الموظف «' + e.name + '»', 1); prof(e.id); } catch (e2) {}
  }
  async function sharePaste() {
    var text = '';
    try {
      if (window.desk && desk.clipRead) { var r = await desk.clipRead(); if (r && r.ok) text = r.text || ''; }
      else if (navigator.clipboard && navigator.clipboard.readText) { text = await navigator.clipboard.readText().catch(function () { return ''; }); }
    } catch (e) {}
    if (!text || !text.trim()) {
      /* أندرويد: قراءة الحافظة برمجياً قد تُرفض في WebView — صندوق لصق يدوي
         (قائمة «لصق» في حقل النص شغالة دائماً من النظام) بدل رسالة «فاضية» فقط. */
      if (isNative()) { sharePasteBox(); return; }
      try { toast('الحافظة فاضية — انسخ رسالة الواتساب الأول (من واتساب ويب: حدّد الرسالة ← نسخ)، وبعدين اضغط «لصق وتحليل»'); } catch (e) {}
      return;
    }
    shareOpenDraft(text, isNative() ? 'android' : 'desktop');
  }
  /* صندوق اللصق اليدوي (أندرويد): رسالة واتساب تُنسخ من واتساب وتُلصق هنا. */
  function sharePasteBox() {
    var h = '<h3>ابعتها لأمان — لصق رسالة</h3>' +
      '<p class="mut">انسخ رسالة الواتساب من واتساب (اضغط مطولاً على الرسالة ← نسخ)، وبعدين الصقها هنا (اضغط مطولاً في الخانة ← لصق)، واضغط «تحليل».</p>' +
      '<textarea id="sh_paste" rows="6" style="width:100%" placeholder="الصق رسالة الواتساب هنا…"></textarea>' +
      '<div class="row"><button class="btn" onclick="sharePasteGo()">تحليل</button><button class="btn s" onclick="closeM()">إلغاء</button></div>';
    try { openM(h, 560); } catch (e) {}
  }
  function sharePasteGo() {
    var el = document.getElementById('sh_paste');
    var text = el ? el.value : '';
    if (!text || !text.trim()) { try { toast('الخانة فاضية — الصق الرسالة الأول'); } catch (e) {} return; }
    shareOpenDraft(text, 'android');
  }
  // أندرويد: رسالة مشاركة من واتساب (ACTION_SEND) — يلتقطها الغراء بعد التشغيل.
  function shareCheckNative() {
    if (!isNative()) return;
    try {
      var P = capPlugins().AmanShare;
      if (!P || typeof P.getSharedText !== 'function') return;
      // مشاركة والتطبيق شغال/في الخلفية: الـ plugin يُشعِر فوراً.
      try { P.addListener('sharedText', function (d) { if (d && d.text) shareOpenDraft(d.text, 'android'); }); } catch (e) {}
      P.getSharedText().catch(function () { return null; }).then(function (r) {
        if (r && r.text) shareOpenDraft(r.text, 'android');
      });
    } catch (e) {}
  }

  // ---------- وضع التأمينات ----------
  var _fieldMode = false;
  function fieldOpen() {
    if (!isNative()) { try { toast('وضع التأمينات للأندرويد بس — الموبايل معاك في المكتب'); } catch (e) {} return; }
    _fieldMode = true;
    var F = F2();
    var p = F ? F.fieldModePending({ emps: S.emps, reqs: (typeof Q === 'function' ? Q() : []), companies: S.companies }) : { pendingConfirm: [], pendingReqs: [], missingIns: [] };
    var row = function (it, kind) {
      var noteBtn = kind === 'emp' ? '<button type="button" class="btn s sm" onclick="fieldNote(\'' + it.id + '\')">' + ic('mic', 14) + ' ملاحظة صوتية</button>' : '';
      var openBtn = kind === 'emp'
        ? '<button type="button" class="btn s sm" onclick="prof(\'' + it.id + '\')">ملف الموظف</button>'
        : '<button type="button" class="btn s sm" onclick="closeM();nv(\'req\')">طلبات الدخول</button>';
      return '<div style="display:flex;gap:8px;align-items:center;padding:10px 0;border-bottom:1px solid var(--bd);flex-wrap:wrap"><div style="flex:1;min-width:160px"><b>' + escHtml(it.label) + '</b><div class="mut">' + escHtml(it.sub || '') + '</div></div>' + noteBtn + openBtn + '</div>';
    };
    var h = '<h3>' + ic('building', 20) + ' وضع التأمينات</h3>';
    h += '<p class="mut">وضع ميداني بأزرار كبيرة — ابحث بصوتك أو بالكتابة، وسجّل ملاحظات صوتية على ملفات الموظفين.</p>';
    h += '<div class="sbox" style="margin:10px 0"><span>' + ic('search', 18) + '</span><input id="fieldQ" placeholder="ابحث بالاسم أو الكود أو الرقم…" autocomplete="off" style="flex:1"><button type="button" class="btn s sm" onclick="fieldVoiceSearch()" title="بحث صوتي">' + ic('mic', 16) + '</button><button type="button" class="btn s sm" onclick="fieldSearch()">بحث</button></div>';
    h += '<div id="fieldRes"></div>';
    h += '<h3 style="margin-top:14px">المعلّق النهاردة</h3>';
    h += '<p class="mut">تأكيدات بانتظار التأكيد (' + p.pendingConfirm.length + ') · طلبات دخول قيد الانتظار (' + p.pendingReqs.length + ') · نشطون بلا رقم تأميني (' + p.missingIns.length + ')</p>';
    if (p.pendingConfirm.length) { h += '<h4>تأكيدات بانتظار التأكيد</h4>' + p.pendingConfirm.slice(0, 20).map(function (it) { return row(it, 'emp'); }).join(''); }
    if (p.pendingReqs.length) { h += '<h4>طلبات دخول قيد الانتظار</h4>' + p.pendingReqs.slice(0, 20).map(function (it) { return row(it, 'req'); }).join(''); }
    if (p.missingIns.length) { h += '<h4>نشطون بلا رقم تأميني</h4>' + p.missingIns.map(function (it) { return row(it, 'emp'); }).join(''); }
    if (!p.pendingConfirm.length && !p.pendingReqs.length && !p.missingIns.length) h += '<p class="mut">مفيش حاجة معلّقة النهاردة — تمام.</p>';
    h += '<div class="row" style="margin-top:16px"><button class="btn" onclick="fieldClose()">' + ic('check', 16) + ' خلصت</button></div>';
    try { openM(h, 640); } catch (e) {}
    var fq = document.getElementById('fieldQ');
    if (fq) fq.addEventListener('keydown', function (e) { if (e.key === 'Enter') fieldSearch(); });
  }
  function fieldClose() {
    _fieldMode = false;
    try { closeM(); nv('dash'); toast('خلصت — رجعت للوضع العادي', 1); } catch (e) {}
  }
  function fieldSearch() {
    var F = F2(); if (!F) return;
    var qEl = document.getElementById('fieldQ');
    var host = document.getElementById('fieldRes');
    if (!qEl || !host) return;
    var q = qEl.value.trim();
    if (!q) { host.innerHTML = ''; return; }
    var res = F.searchVoice(q, voiceData(), { allowSensitive: voiceSensitive() });
    if (!res.length || (res.length === 1 && res[0].noMatch)) {
      host.innerHTML = '<p class="mut">مفيش نتيجة لـ «' + escHtml(q) + '».</p>';
      return;
    }
    host.innerHTML = res.map(function (r) {
      if (r.noMatch) return '';
      var note = r.type === 'emp' ? '<button type="button" class="btn s sm" onclick="fieldNote(\'' + r.id + '\')">' + ic('mic', 14) + ' ملاحظة صوتية</button>' : '';
      var open = r.type === 'emp' ? '<button type="button" class="btn s sm" onclick="prof(\'' + r.id + '\')">ملف الموظف</button>' : '';
      return '<div style="display:flex;gap:8px;align-items:center;padding:10px 0;border-bottom:1px solid var(--bd);flex-wrap:wrap"><div style="flex:1;min-width:160px"><b>' + escHtml(r.label) + '</b><div class="mut">' + escHtml(r.sub || '') + '</div></div>' + note + open + '</div>';
    }).join('');
  }
  async function fieldVoiceSearch() {
    if (!isNative()) { try { toast('البحث الصوتي على أندرويد بس'); } catch (e) {} return; }
    var r = await voiceListen({ onPartial: function (t) {
      var qEl = document.getElementById('fieldQ');
      if (qEl) { qEl.value = t; fieldSearch(); }
    } });
    if (!r.ok) { try { toast(voiceErrMsg(r)); } catch (e) {} return; }
    var heard = (r.text || '').trim();
    if (!heard) { try { toast('مسمعتش حاجة — جرّب تاني'); } catch (e) {} return; }
    var qEl = document.getElementById('fieldQ');
    if (qEl) qEl.value = heard;
    fieldSearch();
  }
  async function fieldNote(empId) {
    if (!isNative()) { try { toast('الملاحظات الصوتية على أندرويد بس'); } catch (e) {} return; }
    var e = S.emps.find(function (x) { return x.id === empId; });
    if (!e) return;
    try { toast('باسمعك… قول الملاحظة على «' + e.name + '»'); } catch (ex) {}
    // الملاحظة جملة كاملة وقد يتوقف فيها المتكلم للتفكير — نافذة ثبات
    // أطول (2.5s) حتى لا يقطع الإيقاف المبكر بقية الجملة.
    var r = await voiceListen({ stableMs: 2500 });
    if (!r.ok) { try { toast(voiceErrMsg(r)); } catch (ex2) {} return; }
    var text = (r.text || '').trim();
    if (!text) { try { toast('مسمعتش حاجة — الملاحظة متسجلتش'); } catch (ex3) {} return; }
    try {
      e.vn = e.vn || [];
      e.vn.push({ t: Date.now(), text: text });
      lg('ملاحظة صوتية', e.name + ' — ' + text, e.id);
      save();
      toast('تم حفظ الملاحظة على ملف «' + e.name + '»', 1);
    } catch (ex4) { try { toast('تعذّر حفظ الملاحظة'); } catch (e5) {} }
    if (_fieldMode) fieldOpen();
  }

  // ---------- التسجيل بمحادثة ----------
  var _onb = { answers: {}, skipped: {}, step: null, resumed: false };
  function onboardSaveDraft() {
    try { localStorage.setItem(F2().ONBOARD_DRAFT_KEY, JSON.stringify({ answers: _onb.answers, skipped: _onb.skipped || {}, at: Date.now() })); } catch (e) {}
  }
  function onboardClearDraft() {
    try { localStorage.removeItem(F2().ONBOARD_DRAFT_KEY); } catch (e) {}
  }
  function onboardOpen() {
    var F = F2(); if (!F) return;
    _onb.answers = {}; _onb.skipped = {}; _onb.resumed = false;
    try {
      var raw = localStorage.getItem(F.ONBOARD_DRAFT_KEY);
      if (raw) { var d = JSON.parse(raw); if (d && d.answers && Object.keys(d.answers).length) { _onb.answers = d.answers; _onb.skipped = d.skipped || {}; _onb.resumed = true; } }
    } catch (e) {}
    _onb.step = F.onboardStepAfter(_onb.answers, null, _onb.skipped);
    if (_onb.resumed) { try { toast('كمّلنا من حيث وقفت — المسودة محفوظة'); } catch (e2) {} }
    onboardRender();
  }
  function onboardRender() {
    var F = F2(); if (!F) return;
    var a = _onb.answers;
    var summary = F.onboardSummary(a, S.companies || []);
    var step = _onb.step;
    var h = '<h3>' + ic('uplus', 18) + ' تسجيل موظف جديد — محادثة</h3>';
    h += '<p class="mut">هسألك سؤال سؤال، وفي الآخر هنراجع سوا قبل الحفظ. لو خرجت في النص، المحادثة بتتحفظ كمسودة وتكمّلها من «موظف جديد».</p>';
    h += '<div class="card" style="box-shadow:none;margin:10px 0">' + summary.map(function (s) {
      return '<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid var(--bd)"><span class="mut">' + escHtml(s.label) + '</span><b style="cursor:pointer;text-align:left" title="اضغط للتعديل" onclick="onboardEdit(\'' + s.key + '\')">' + escHtml(s.value || '—') + '</b></div>';
    }).join('') + '</div>';
    if (step) {
      h += '<p><b>' + escHtml(step.label) + '</b> — <span class="mut">' + escHtml(step.hint || '') + '</span></p>';
      if (step.type === 'company') {
        h += '<div style="display:flex;flex-wrap:wrap;gap:8px">' + (S.companies || []).map(function (c) { return '<button type="button" class="btn s" onclick="onboardPick(\'cid\',\'' + c.id + '\')">' + escHtml(c.name) + '</button>'; }).join('') + '</div>';
      } else if (step.type === 'date') {
        h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="ob_in" type="date" style="flex:1;min-width:180px" value="' + escHtml(a.start || '') + '"><button type="button" class="btn s" onclick="onboardPick(\'start\',\'النهاردة\')">النهاردة</button></div>';
      } else {
        var isNum = step.type === 'number' || step.type === 'digits';
        h += '<div style="display:flex;gap:8px"><input id="ob_in" type="text" inputmode="' + (isNum ? 'numeric' : 'text') + '" style="flex:1" placeholder="' + escHtml(step.hint || '') + '" value="' + escHtml(a[step.key] || '') + '" onkeydown="if(event.key===\'Enter\')onboardSend()">' + (isNative() && step.mic ? '<button type="button" class="btn s" title="إملاء صوتي" onclick="voiceDictate(\'' + step.key + '\',\'ob_in\')">' + ic('mic', 15) + '</button>' : '') + '</div>';
      }
      h += '<div class="row" style="margin-top:12px"><button class="btn" onclick="onboardSend()">التالي</button>' + (step.required ? '' : '<button class="btn s" onclick="onboardSkip()">تخطي</button>') + '</div>';
    } else {
      h += '<p>كده كل البيانات جاهزة — راجع الملخص فوق، ولو كله تمام اضغط «تأكيد وحفظ».</p>';
      h += '<div class="row"><button class="btn" onclick="onboardSave()">' + ic('check', 16) + ' تأكيد وحفظ</button></div>';
    }
    h += '<div class="row" style="margin-top:10px"><button class="btn s" onclick="onboardForm()">افتح الاستمارة (من الأول)</button><button class="btn s" onclick="onboardClose()">إغلاق — هتتحفظ كمسودة</button></div>';
    try { openM(h, 560); } catch (e) {}
    var inp = document.getElementById('ob_in');
    if (inp && inp.type !== 'date') { try { inp.focus(); } catch (e2) {} }
  }
  function onboardApply(step, rawValue) {
    var F = F2(); if (!F) return false;
    var res = F.validateOnboardAnswer(step, rawValue, { emps: S.emps, minWage: (S.cfg && S.cfg.min) || 2700, companies: S.companies || [] });
    if (!res.ok) { try { toast(res.error || 'إجابة غير صحيحة'); } catch (e) {} var inp = document.getElementById('ob_in'); if (inp) inp.style.borderColor = 'var(--bad)'; return false; }
    if (res.skipped) { delete _onb.answers[step.key]; }
    else _onb.answers[step.key] = (res.value != null ? res.value : String(rawValue).trim());
    if (res.warning) { try { toast(res.warning); } catch (e) {} }
    onboardSaveDraft();
    _onb.step = F.onboardStepAfter(_onb.answers, step.key, _onb.skipped);
    onboardRender();
    return true;
  }
  function onboardSend() {
    var step = _onb.step; if (!step) return;
    var el = document.getElementById('ob_in');
    if (!el) return;
    onboardApply(step, el.value);
  }
  function onboardPick(key, value) {
    var F = F2(); if (!F) return;
    var step = F.ONBOARD_STEPS.find(function (s) { return s.key === key; });
    if (!step) return;
    onboardApply(step, value);
  }
  function onboardSkip() {
    var step = _onb.step; if (!step) return;
    delete _onb.answers[step.key];
    _onb.skipped = _onb.skipped || {};
    _onb.skipped[step.key] = true;
    onboardSaveDraft();
    var F = F2();
    _onb.step = F.onboardStepAfter(_onb.answers, step.key, _onb.skipped);
    onboardRender();
  }
  function onboardEdit(key) {
    var F = F2(); if (!F) return;
    var step = F.ONBOARD_STEPS.find(function (s) { return s.key === key; });
    if (!step) return;
    _onb.step = step;
    onboardRender();
  }
  function onboardSave() {
    var F = F2(); if (!F) return;
    var a = _onb.answers;
    if (F.onboardNextStep(a)) { _onb.step = F.onboardNextStep(a); onboardRender(); return; }
    var draft = F.onboardToEmployee(a);
    var v = { name: draft.name, insno: draft.insno, nid: draft.nid, job: draft.job, wage: +draft.wage || 0, cid: draft.cid, start: draft.start, reqIn: '', reqInDate: '' };
    var er = null;
    try { er = chk(v, true, {}); } catch (e) { er = String((e && e.message) || e); }
    if (er) { try { toast('لم يتم الحفظ: ' + er); } catch (e2) {} return; }
    var e = { code: '', nat: '', qual: '', sector: '', subcode: '', ptype: '', addr_b: '', addr_s: '', addr_v: '', addr_d: '', addr_g: '', reqOut: '', reqOutDate: '', rtype: '', end: '' };
    Object.assign(e, v, { id: uid(), status: 'active', docs: [], inSt: 'بانتظار التأكيد' });
    try {
      S.emps.push(e);
      lg('إضافة موظف بمحادثة', e.name, e.id);
      save();
    } catch (ex) { try { toast('تعذّر الحفظ: ' + ex.message); } catch (e3) {} return; }
    onboardClearDraft();
    _onb.answers = {};
    _onb.skipped = {};
    try { closeM(); toast('تم حفظ الموظف «' + e.name + '»', 1); prof(e.id); } catch (e4) {}
  }
  function onboardClose() {
    onboardSaveDraft();
    try { closeM(); toast('اتحفظت المسودة — كمّلها من «موظف جديد»'); } catch (e) {}
  }
  function onboardForm() {
    onboardClearDraft();
    _onb.answers = {};
    _onb.skipped = {};
    try { closeM(); editE(); } catch (e) {}
  }

  // ---------- زر وضع التأمينات في لوحة التحكم (أندرويد فقط) ----------
  function voiceFieldBtn() {
    if (!isNative()) return '';
    return '<button class="btn w" onclick="fieldOpen()">' + ic('building', 16) + ' أنا في التأمينات</button>';
  }

  // ---------- إعدادات الصوت (من SetPage.vue) ----------
  function voiceTtsToggle(ev) {
    try { localStorage.setItem('ins_voice_tts', ev.target.checked ? '1' : '0'); } catch (e) {}
    try { toast(ev.target.checked ? 'الرد الصوتي مفعّل — المساعد هيرد صوتاً (العربي بصوت أجنبي)' : 'الرد الصوتي متوقف — الرد على الشاشة بس', 1); } catch (e2) {}
    try { refresh(); } catch (e3) {}
  }
  function voiceSensitiveToggle(ev) {
    try { localStorage.setItem('ins_voice_sensitive', ev.target.checked ? '1' : '0'); } catch (e) {}
    try { toast(ev.target.checked ? 'البحث الصوتي بالرقم القومي/التأميني مفعّل — انتبه: الصوت قد يُرسل لخوادم جوجل' : 'البحث الصوتي بالرقم القومي/التأميني متوقف (الأسماء والأكواد شغالة)', 1); } catch (e2) {}
    try { refresh(); } catch (e3) {}
  }

  // ---------- تشغيل ----------
  window.AmanVoice = {
    ask: voiceAsk, askQs: voiceAskQs, stop: voiceStop, listen: voiceListen, speak: voiceSpeak,
    dictate: voiceDictate, route: voiceRoute, go: voiceGo,
    shareOpenDraft: shareOpenDraft, sharePaste: sharePaste, shareSaveDraft: shareSaveDraft,
    sharePasteBox: sharePasteBox, sharePasteGo: sharePasteGo,
    fieldOpen: fieldOpen, fieldClose: fieldClose, fieldSearch: fieldSearch,
    fieldVoiceSearch: fieldVoiceSearch, fieldNote: fieldNote,
    onboardOpen: onboardOpen, onboardSend: onboardSend, onboardPick: onboardPick,
    onboardSkip: onboardSkip, onboardEdit: onboardEdit, onboardSave: onboardSave,
    onboardClose: onboardClose, onboardForm: onboardForm,
    fieldBtn: voiceFieldBtn, ttsToggle: voiceTtsToggle, sensitiveToggle: voiceSensitiveToggle,
    isNative: isNative, sensitive: voiceSensitive, ttsOn: voiceTtsOn,
  };
  window.voiceAsk = voiceAsk;
  window.voiceAskQs = voiceAskQs;
  window.voiceStop = voiceStop;
  window.voiceDictate = voiceDictate;
  window.voiceGo = voiceGo;
  window.sharePaste = sharePaste;
  window.sharePasteBox = sharePasteBox;
  window.sharePasteGo = sharePasteGo;
  window.shareOpenDraft = shareOpenDraft;
  window.shareSaveDraft = shareSaveDraft;
  window.fieldOpen = fieldOpen;
  window.fieldClose = fieldClose;
  window.fieldSearch = fieldSearch;
  window.fieldVoiceSearch = fieldVoiceSearch;
  window.fieldNote = fieldNote;
  window.onboardOpen = onboardOpen;
  window.onboardSend = onboardSend;
  window.onboardPick = onboardPick;
  window.onboardSkip = onboardSkip;
  window.onboardEdit = onboardEdit;
  window.onboardSave = onboardSave;
  window.onboardClose = onboardClose;
  window.onboardForm = onboardForm;
  window.voiceFieldBtn = voiceFieldBtn;
  // التقاط رسالة مشاركة من واتساب بعد التشغيل (أندرويد).
  try { setTimeout(shareCheckNative, 1500); } catch (e) {}
})();
