/* v15.10 — تأمين الواجهة: (1) مفاتيح الذكاء الاصطناعي في الخزنة المشفّرة بدل localStorage  (2) قراءة Excel داخل عامل معزول بمهلة.
   كل جزء يرجع للسلوك القديم لو الغلاف قديم (بلا desk.secret*) ولا يكسر الصفحات. */
(function () {
  const MARK = '••••••••', LSK = { claude: ['ins_ai_key_claude', 'ins_ai_key'], openai: ['ins_ai_key_openai'] };
  const st = { avail: false, claude: false, openai: false, ready: false };
  const has = () => !!(window.desk && desk.secretStatus && desk.secretSet);
  const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsDel = (ks) => { try { ks.forEach((k) => localStorage.removeItem(k)); } catch (e) { /* لا شيء */ } };
  async function refresh() {
    if (!has()) return st;
    try { const r = await desk.secretStatus(); st.avail = !!r.available; st.claude = r.names.includes('ai.claude'); st.openai = r.names.includes('ai.openai'); st.ready = true; } catch (e) { /* لا شيء */ }
    return st;
  }
  /* ترحيل المفاتيح النصية القديمة إلى الخزنة ثم مسحها من localStorage (فقط عند نجاح الحفظ) */
  async function migrate() {
    await refresh();
    if (!st.avail) return;
    for (const prov of Object.keys(LSK)) {
      const v = LSK[prov].map(ls).find(Boolean);
      if (!v) continue;
      if (st[prov]) { lsDel(LSK[prov]); continue; }                 // موجود بالخزنة أصلًا: امسح النسخة النصية
      try { const r = await desk.secretSet('ai.' + prov, v); if (r && r.ok) lsDel(LSK[prov]); } catch (e) { /* يبقى كما هو */ }
    }
    await refresh();
  }
  /* حفظ مفتاح من شاشة الإعداد: MARK = لم يتغير • فارغ = حذف • غيره = جديد */
  async function save(prov, v) {
    v = String(v == null ? '' : v).trim();
    if (v === MARK) return { ok: true, same: true };
    if (!has()) { try { localStorage.setItem(LSK[prov][0], v); } catch (e) { /* لا شيء */ } return { ok: true, plain: true }; }
    if (!v) { await desk.secretDelete('ai.' + prov); lsDel(LSK[prov]); await refresh(); return { ok: true, removed: true }; }
    await refresh();
    if (st.avail) { const r = await desk.secretSet('ai.' + prov, v); if (r && r.ok) { lsDel(LSK[prov]); await refresh(); return { ok: true }; } }
    try { localStorage.setItem(LSK[prov][0], v); } catch (e) { /* لا شيء */ }       // لا تشفير متاح على الجهاز: يبقى كما كان
    return { ok: true, plain: true };
  }
  window.amanAiVault = { st, MARK, refresh, migrate };
  window.amanAiKey = (prov) => (st[prov] ? '__vault__' : (LSK[prov] ? LSK[prov].map(ls).find(Boolean) || '' : ''));
  window.amanAiSave = async (prov, v) => {
    try {
      const r = await save(prov, v);
      if (r.plain && String(v).trim() && String(v).trim() !== MARK) toast('تنبيه: تعذر التشفير على هذا الجهاز، المفتاح محفوظ كنص عادي');
    } catch (e) { console.error('[secure]', e); toast('تعذر حفظ المفتاح'); }
  };
  setTimeout(() => { migrate().catch(() => {}); }, 600);

  /* قراءة Excel معزولة: يرجع كائن المصنف نفسه الذي كانت XLSX.read تعيده */
  window.amanXlsxRead = (buf, timeoutMs) => new Promise((resolve, reject) => {
    if (!(buf && buf.byteLength)) return reject(new Error('ملف فارغ'));
    if (buf.byteLength > 30 * 1024 * 1024) return reject(new Error('الملف أكبر من 30MB'));
    let w, done = false;
    const fin = (fn, v) => { if (done) return; done = true; clearTimeout(t); try { w.terminate(); } catch (e) { /* لا شيء */ } fn(v); };
    const t = setTimeout(() => fin(reject, new Error('انتهت مهلة قراءة الملف')), timeoutMs || 25000);
    try { w = new Worker('src/merge/xlsx-worker.js'); } catch (e) { return fin(reject, e); }
    w.onmessage = (ev) => (ev.data && ev.data.ok ? fin(resolve, ev.data.wb) : fin(reject, new Error((ev.data && ev.data.err) || 'تعذر القراءة')));
    w.onerror = (ev) => fin(reject, new Error(ev.message || 'خطأ في العامل'));
    w.postMessage({ buf }, [buf]);
  });

  /* ===== Gemini (مجاني) — مساعد مدمج على أندرويد بدون window.desk =====
     الفكرة: هذا الملف محمّل أصلًا في android/index.html، فلا حاجة لتعديله.
     - نكلم Gemini من نقطة OpenAI المتوافقة (نفس طلب/رد OpenAI).
     - نعرّف window.desk.ai كجسر، فتمر بوابتا aiAsk/chatSend الموجودتان أصلًا.
     - باقي خصائص desk (printHtml/refocus/scan/...) تبقى غير معرّفة، فسلوكها لا يتغير.
     - مفتاح Gemini يُحفظ كنص عادي في localStorage (مثل المفاتيح الحالية على أندرويد).
     أول اختبار بعد البناء رجّع HTTP 404 على نقطة OpenAI حتى مع gemini-2.0-flash،
     فأضيف بديل: عند 404 أو فشل الاتصال تُستدعى نقطة generateContent الأصلية (?key=).
     كما يُفك خطأ Gemini عندما يأتي داخل مصفوفة، لتظهر رسالته الحقيقية. */
  const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  const GEMINI_NATIVE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  /* Gemini يرجع الخطأ أحيانًا داخل مصفوفة [{error:{...}}]، ففكها قبل القراءة */
  function geminiErrText(j, status) {
    const e = Array.isArray(j) ? (j[0] && j[0].error) : (j && j.error);
    return (e && e.message) || ('HTTP ' + status);
  }
  /* مهلة 90 ثانية لكل طلب: بدل ما يفضل معلق دقايق وفي الآخر يفشل بلا رسالة */
  async function fetchTimeout(url, opts, ms) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms || 90000);
    try { return await fetch(url, Object.assign({}, opts, { signal: c.signal })); }
    catch (e) { if (e && e.name === 'AbortError') throw new Error('انتهت المهلة (90 ثانية) ولم يرد الذكاء الاصطناعي'); throw e; }
    finally { clearTimeout(t); }
  }
  const geminiModel = () => ls('ins_ai_model_gemini') || 'gemini-3.5-flash-lite';
  async function geminiAi(o) {
    const key = String((o && o.key) || '').trim();
    const model = String((o && o.model) || geminiModel());
    if (!key) return { err: 'لم يتم إدخال مفتاح Gemini بعد. اضغط زر الإعداد أعلى المحادثة لإدخاله.' };
    const msgs = [{ role: 'system', content: o.system }, ...((o && o.messages) || [])];
    /* 1) نقطة Gemini الأصلية أولًا — هي الطريق الأساسي، لأن OpenAI وClaude بلا مفاتيح أصلًا */
    try {
      const sys = (msgs.find((m) => m.role === 'system') || {}).content || '';
      const contents = msgs.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '') }] }));
      const body = { contents, generationConfig: { thinkingConfig: { thinkingLevel: 'low' }, maxOutputTokens: 1024 } };
      if (sys) body.systemInstruction = { parts: [{ text: sys }] };
      const r = await fetchTimeout(GEMINI_NATIVE + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const t = parts.map((p) => p.text || '').join('');
        if (t) return { text: t };
      } else {
        var nativeErr = geminiErrText(j, r.status);
      }
    } catch (e) { var nativeErr = String(e.message || e); }
    /* 2) نقطة OpenAI المتوافقة كبديل فقط */
    try {
      const r = await fetchTimeout(GEMINI_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: msgs }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { err: (typeof nativeErr !== 'undefined' && nativeErr) || geminiErrText(j, r.status) };
      return { text: (j.choices && j.choices[0] && j.choices[0].message.content) || '' };
    } catch (e) { return { err: (typeof nativeErr !== 'undefined' && nativeErr) || String(e.message || e) }; }
  }
  async function amanAiCall(o) {
    if (o && o.prov === 'gemini') return geminiAi({ key: o.key, model: geminiModel(), system: o.system, messages: o.messages });
    return { err: 'هذا المصدر متاح في نسخة سطح المكتب (exe) فقط. اختر Gemini (مجاني) من إعداد الذكاء الاصطناعي.' };
  }
  window.amanAiCall = amanAiCall;
  /* مفتاح Gemini: من localStorage، وباقي المزودين يمرون للخزنة الأصلية */
  const _amanAiKeyOrig = window.amanAiKey;
  window.amanAiKey = (prov) => (prov === 'gemini' ? ls('ins_ai_key_gemini') : _amanAiKeyOrig(prov));
  /* جسر desk.ai — يُعرَّف فقط إن لم يكن موجودًا (سطح المكتب له desk حقيقي، وهذا الملف أندرويد فقط) */
  if (!window.desk) window.desk = {};
  if (!window.desk.ai) window.desk.ai = amanAiCall;
  /* شاشة إعداد الذكاء الاصطناعي: نفس شاشة index.html مع إضافة Gemini أولًا.
     تستخدم LS/aiProv/form/toast العمومية من index.html عند الاستدعاء. */
  window.aiKeyM = function () { form('إعداد الذكاء الاصطناعي', [{ k: 'prov', l: 'المصدر', o: [['gemini', 'Gemini (مجاني — Google AI Studio)'], ['openai', 'ChatGPT (OpenAI)'], ['claude', 'Claude (Anthropic)']], v: aiProv(), f: 1 }, { k: 'mg', l: 'نموذج Gemini', v: LS('ins_ai_model_gemini', 'gemini-3.5-flash-lite') }, { k: 'kg', l: 'مفتاح Gemini API', t: 'password', v: LS('ins_ai_key_gemini', '') }, { k: 'ix', l: 'تعليمات إضافية للمساعد', v: LS('ins_ai_extra', '') }, { k: 'cap', l: 'السقف اليومي لطلبات الذكاء الاصطناعي (من 500)', v: LS('ins_ai_daily_cap', '400') }, { k: 'tools', l: 'تقوية المساعد (أدوات مقيدة + نتائج مهيكلة)', o: [['0', 'متوقفة — الوضع الحالي'], ['1', 'مفعّلة']], v: LS('ins_ai_tools', '0'), f: 1 }, { k: 'cloud', l: 'الإرسال السحابي', o: [['1', 'مسموح'], ['0', 'موقوف تماماً — المساعد المحلي فقط']], v: LS('ins_ai_cloud', '1'), f: 1 }, { k: 'mo', l: 'نموذج ChatGPT', v: LS('ins_ai_model_openai', 'gpt-4o-mini') }, { k: 'ko', l: 'مفتاح OpenAI API', t: 'password', v: (window.amanAiVault && amanAiVault.st.openai) ? amanAiVault.MARK : LS('ins_ai_key_openai', '') }, { k: 'mc', l: 'نموذج Claude', v: LS('ins_ai_model_claude', 'claude-sonnet-5-5') }, { k: 'kc', l: 'مفتاح Claude API', t: 'password', v: (window.amanAiVault && amanAiVault.st.claude) ? amanAiVault.MARK : LS('ins_ai_key_claude', LS('ins_ai_key', '')) }], v => { try { localStorage.setItem('ins_ai_prov', v.prov); localStorage.setItem('ins_ai_model_gemini', v.mg || 'gemini-3.5-flash-lite'); localStorage.setItem('ins_ai_extra', v.ix || ''); localStorage.setItem('ins_ai_daily_cap', v.cap || '400'); localStorage.setItem('ins_ai_tools', v.tools || '0'); localStorage.setItem('ins_ai_cloud', v.cloud || '1'); localStorage.setItem('ins_ai_key_gemini', v.kg || ''); localStorage.setItem('ins_ai_model_openai', v.mo || 'gpt-4o-mini'); localStorage.setItem('ins_ai_model_claude', v.mc || 'claude-sonnet-5-5'); if (window.amanAiSave) { amanAiSave('openai', v.ko); amanAiSave('claude', v.kc); } else { localStorage.setItem('ins_ai_key_openai', v.ko || ''); localStorage.setItem('ins_ai_key_claude', v.kc || ''); } } catch (e) { } toast('تم حفظ الإعداد على هذا الجهاز فقط', 1); }, 560); };

  /* السياق الكامل للمساعد — معقَّم في الموجة 5، 5-1 (انظر amanFullCtx أدناه). */
  var WORK_PHONE = '01201087984';
  /* ===== السياق الكامل المعقَّم (الموجة 5، 5-1 — ADR-044) =====
     البناء نفسه في نواة aman-core (aiBuildFullCtx): الأسماء ← EMP-<hash>،
     والقومي ← آخر 4 أرقام فقط، والأجور ← نطاقات، والتليفونات والرقم
     التأميني ← حذف، وسطر الملحوظة الذي كان يذكر رقم الشغل نفسه حُذف —
     لا رقم يغادر أصلاً. الفشل الآمن هو الإسقاط: بلا نواة أو عند أي خطأ
     يُرجع سياقاً فارغاً (المساعد يجيب بلا بيانات) لا السياق القديم
     بلا تعقيم. أسطر الحقن المُسقَطة تُسجَّل في سجل التدقيق (audit_log). */
  function amanFullCtx() {
    var base = '';
    try { base = _aiCtxOrig(); } catch (e) { base = ''; }
    try {
      var core = (typeof window !== 'undefined' && window.amanCore) || null;
      if (!core || typeof core.aiBuildFullCtx !== 'function') return '';
      var s = null;
      try { s = (typeof S !== 'undefined' && S) || null; } catch (e) { s = null; }
      if (!s) { try { s = JSON.parse(localStorage.getItem('ins_sys_v1') || '{}'); } catch (e) { s = {}; } }
      if (s && s.data) s = s.data;
      s = s || {};
      var extra = '';
      try { extra = localStorage.getItem('ins_ai_extra') || ''; } catch (e) { extra = ''; }
      var built = core.aiBuildFullCtx({ base: base, data: s, extra: extra });
      if (!built || typeof built.text !== 'string') return '';
      try {
        if (built.dropped && built.dropped.length && typeof lg === 'function') {
          built.dropped.forEach(function (d) { lg('رفض حقن تعليمات', 'أُسقط سطر من السياق المرسل (' + (d.where || 'بيانات') + ') — نمط: ' + (d.pattern || '؟')); });
        }
      } catch (e) { /* لا شيء */ }
      return built.text;
    } catch (e) { return ''; }
  }
  var _aiCtxOrig = null;
  function installFullCtx(attempt) {
    try {
      if (typeof window.aiCtx === 'function' && !window.aiCtx._amanFull) {
        _aiCtxOrig = window.aiCtx;
        var wrapped = function () { return amanFullCtx(); };
        wrapped._amanFull = true;
        window.aiCtx = wrapped;
        return;
      }
      if (window.aiCtx && window.aiCtx._amanFull) return;
    } catch (e) { /* أعد المحاولة */ }
    if ((attempt || 0) < 20) setTimeout(function () { installFullCtx((attempt || 0) + 1); }, 500);
  }
  installFullCtx(0);
})();
