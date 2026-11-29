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
})();
