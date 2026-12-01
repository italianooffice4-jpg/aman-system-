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

  /* ===== سياق كامل للمساعد: aiCtx الأصلي يرسل ملخصًا فقط (عدد المؤمن عليهم والمهام
     والسيارات)، فالمساعد لا يرى تفاصيل الموظفين مثل التليفونات. هذا الغلاف يضيف كل
     البيانات مضغوطة سطرًا لكل سجل، فيقرأها المساعد مع كل سؤال. رقم شغل صاحب البرنامج
     01201087984 لا يُنسب لأي موظف. يُركَّب بعد تحميل index.html (مع إعادة محاولة). */
  var WORK_PHONE = '01201087984';
  function amanFullCtx() {
    var base = '';
    try { base = _aiCtxOrig(); } catch (e) { base = ''; }
    try {
      var s = null;
      try { s = (typeof S !== 'undefined' && S) || null; } catch (e) { s = null; }
      if (!s) { try { s = JSON.parse(localStorage.getItem('ins_sys_v1') || '{}'); } catch (e) { s = {}; } }
      if (s && s.data) s = s.data;
      s = s || {};
      var comp = {};
      (s.companies || []).forEach(function (c) { comp[c.id] = c.name; });
      var lines = [];
      lines.push('--- كل بيانات البرنامج (سياق كامل) ---');
      (s.companies || []).forEach(function (c) { lines.push('شركة: ' + (c.name || '') + ' | id=' + (c.id || '')); });
      function updStr(u) {
        if (!u) return '';
        var d = new Date(+u);
        if (isNaN(d)) return '';
        var p = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
      }
      (s.emps || []).forEach(function (e) {
        var ph = String(e.phone || '').trim();
        var phone = (ph && ph !== WORK_PHONE) ? (' | تليفون: ' + ph) : '';
        lines.push('موظف: ' + (e.name || '') + ' | كود: ' + (e.code || '') + ' | شركة: ' + (comp[e.cid] || e.cid || '') + ' | وظيفة: ' + (e.job || '') + ' | حالة: ' + (e.status || '') + ' | رقم تأميني: ' + (e.insno || '') + ' | قومي: ' + (e.nid || '') + ' | بداية: ' + (e.start || '') + ' | نهاية: ' + (e.end || '') + ' | أجر: ' + (e.wage || '') + ' | آخر تحديث: ' + updStr(e._u) + phone);
      });
      lines.push('ملحوظة: رقم ' + WORK_PHONE + ' هو رقم شغل صاحب البرنامج وليس رقم أي موظف.');
      /* أحدث التغييرات: سؤال "آخر تحديث" لا يجد إجابة في سطور الموظفين وحدها،
         فالموديل كان يبحث عن موظف بهذا الاسم. نضيف أحدث الإضافات والطلبات صراحة. */
      try {
        var byU = (s.emps || []).filter(function (e) { return e._u; }).sort(function (a, b) { return (+b._u) - (+a._u); }).slice(0, 5);
        byU.forEach(function (e) { lines.push('أحدث تحديث على موظف: ' + (e.name || '') + ' | آخر تحديث: ' + updStr(e._u) + ' | شركة: ' + (comp[e.cid] || e.cid || '') + ' | حالة: ' + (e.status || '')); });
        var byStart = (s.emps || []).slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); }).slice(0, 5);
        lines.push('--- أحدث التغييرات على الموظفين ---');
        byStart.forEach(function (e) { lines.push('أحدث إضافة حسب تاريخ البداية: ' + (e.name || '') + ' | بداية: ' + (e.start || '') + ' | شركة: ' + (comp[e.cid] || e.cid || '') + ' | حالة: ' + (e.status || '')); });
        var byIn = (s.emps || []).filter(function (e) { return e.reqInDate; }).sort(function (a, b) { return String(b.reqInDate).localeCompare(String(a.reqInDate)); }).slice(0, 5);
        byIn.forEach(function (e) { lines.push('أحدث طلب دخول: ' + (e.name || '') + ' | تاريخ الدخول: ' + (e.reqInDate || '') + ' | نوع الطلب: ' + (e.rtype || '')); });
        var byOut = (s.emps || []).filter(function (e) { return e.reqOutDate; }).sort(function (a, b) { return String(b.reqOutDate).localeCompare(String(a.reqOutDate)); }).slice(0, 5);
        byOut.forEach(function (e) { lines.push('أحدث طلب خروج: ' + (e.name || '') + ' | تاريخ الخروج: ' + (e.reqOutDate || '')); });
      } catch (e) { /* تجاهل */ }
      (s.reqs || []).slice(0, 200).forEach(function (r) { lines.push('طلب دخول: ' + JSON.stringify(r)); });
      (s.cars || []).forEach(function (c) { lines.push('سيارة: ' + (c.plate || '') + ' | رخصة: ' + (c.licExp || '') + ' | تأمين: ' + (c.insExp || '') + ' | فحص: ' + (c.inspExp || '')); });
      (s.tasks || []).forEach(function (t) { lines.push('مهمة: ' + (t.title || '') + ' | موعد: ' + (t.due || '') + ' ' + (t.time || '') + ' | أولوية: ' + (t.pri || '') + ' | منجزة: ' + (t.done ? 'نعم' : 'لا')); });
      (s.pay || []).slice(0, 100).forEach(function (p) { lines.push('كشف مرتبات: ' + JSON.stringify(p)); });
      try {
        var extra = localStorage.getItem('ins_ai_extra') || '';
        if (extra.trim()) lines.push('--- تعليمات إضافية كتبها صاحب البرنامج للمساعد (اتبعها دائمًا) ---\n' + extra.trim());
      } catch (e) { /* تجاهل */ }
      var out = base + '\n' + lines.join('\n');
      if (out.length > 150000) out = out.slice(0, 150000) + '\n[تم اختصار باقي البيانات لطولها]';
      return out;
    } catch (e) { return base; }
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
