/* v15.10 — تأمين الواجهة: (1) مفاتيح الذكاء الاصطناعي في الخزنة المشفّرة بدل localStorage  (2) قراءة Excel داخل عامل معزول بمهلة.
   (3) Gemini المجاني على الديسكتوب: المفتاح في الخزنة (ai.gemini) والاستدعاء في العملية الرئيسية عبر desk.ai،
   والسياق الكامل للمساعد مثل الأندرويد. كل جزء يرجع للسلوك القديم لو الغلاف قديم (بلا desk.secret*) ولا يكسر الصفحات. */
(function () {
  const MARK = '••••••••', LSK = { claude: ['ins_ai_key_claude', 'ins_ai_key'], openai: ['ins_ai_key_openai'], gemini: ['ins_ai_key_gemini'] };
  const st = { avail: false, claude: false, openai: false, gemini: false, ready: false };
  const has = () => !!(window.desk && desk.secretStatus && desk.secretSet);
  const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsDel = (ks) => { try { ks.forEach((k) => localStorage.removeItem(k)); } catch (e) { /* لا شيء */ } };
  async function refresh() {
    if (!has()) return st;
    try { const r = await desk.secretStatus(); st.avail = !!r.available; st.claude = r.names.includes('ai.claude'); st.openai = r.names.includes('ai.openai'); st.gemini = r.names.includes('ai.gemini'); st.ready = true; } catch (e) { /* لا شيء */ }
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

  /* ===== Gemini (مجاني) — على الديسكتوب عبر desk.ai الحقيقي =====
     الاستدعاء نفسه يتم في العملية الرئيسية (desktop/gemini.js) حتى يبقى
     المفتاح في الخزنة ولا يصل للواجهة أبداً؛ هنا نمرر فقط '__vault__'
     كإشارة للعملية الرئيسية لتقرأه من الخزنة، أو قيمة localStorage
     القديمة قبل ترحيلها. الموديل الافتراضي gemini-3.5-flash-lite
     (حصة مجانية 500 طلب/يوم مقابل 20 فقط لـ gemini-3.8-flash). */
  const geminiModel = () => ls('ins_ai_model_gemini') || 'gemini-3.5-flash-lite';
  async function amanAiCall(o) {
    if (o && o.prov === 'gemini') {
      if (!(window.desk && desk.ai)) return { err: 'المساعد الذكي متاح في نسخة سطح المكتب (exe) فقط.' };
      return desk.ai({ prov: 'gemini', key: window.amanAiKey('gemini'), model: (o && o.model) || geminiModel(), system: o.system, messages: (o && o.messages) || [] });
    }
    if (window.desk && desk.ai) return desk.ai(o || {});
    return { err: 'المساعد الذكي متاح في نسخة سطح المكتب (exe) فقط.' };
  }
  window.amanAiCall = amanAiCall;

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
