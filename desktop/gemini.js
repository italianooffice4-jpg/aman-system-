// Gemini (مجاني — Google AI Studio) لنسخة سطح المكتب.
// عميل نقي في العملية الرئيسية فقط (بلا Electron): يُستدعى من main.js عبر
// ‏desk:ai {prov:'gemini'}‏، والمفتاح يُحلّ هناك (الخزنة أولاً) ولا يظهر هنا أبداً.
// السلوك مطابق للأندرويد (android/src/merge/aman-v16-secure.js):
// النقطة الأصلية generateContent أولاً، ثم نقطة OpenAI المتوافقة كبديل،
// ومهلة 90 ثانية، وفك الخطأ عندما يأتي داخل مصفوفة.
// الموديل الافتراضي gemini-3.5-flash-lite (حصة مجانية 500 طلب/يوم مقابل 20 فقط لـ gemini-3.8-flash).
const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_NATIVE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const GEMINI_OPENAI = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const NO_KEY_ERR = 'لم يتم إدخال مفتاح Gemini بعد. اضغط زر الإعداد أعلى المحادثة لإدخاله.';
const TIMEOUT_MS = 90000;

/* Gemini يرجع الخطأ أحيانًا داخل مصفوفة [{error:{...}}]، ففكها قبل القراءة */
function geminiErrText(j, status) {
  const e = Array.isArray(j) ? (j[0] && j[0].error) : (j && j.error);
  return (e && e.message) || ('HTTP ' + status);
}

/* مهلة 90 ثانية لكل طلب: بدل ما يفضل معلق دقايق وفي الآخر يفشل بلا رسالة */
async function fetchTimeout(fetchImpl, url, opts, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || TIMEOUT_MS);
  try { return await fetchImpl(url, Object.assign({}, opts, { signal: c.signal })); }
  catch (e) { if (e && e.name === 'AbortError') throw new Error('انتهت المهلة (90 ثانية) ولم يرد الذكاء الاصطناعي'); throw e; }
  finally { clearTimeout(t); }
}

async function geminiAi(o, fetchImpl) {
  const key = String((o && o.key) || '').trim();
  const model = String((o && o.model) || GEMINI_DEFAULT_MODEL).trim() || GEMINI_DEFAULT_MODEL;
  if (!key) return { err: NO_KEY_ERR };
  const doFetch = fetchImpl || fetch;
  const msgs = [{ role: 'system', content: (o && o.system) || '' }, ...((o && o.messages) || [])];
  let nativeErr;
  /* 1) نقطة Gemini الأصلية أولًا — هي الطريق الأساسي */
  try {
    const sys = (msgs.find((m) => m.role === 'system') || {}).content || '';
    const contents = msgs.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '') }] }));
    const body = { contents, generationConfig: { thinkingConfig: { thinkingLevel: 'low' }, maxOutputTokens: 1024 } };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    const r = await fetchTimeout(doFetch, GEMINI_NATIVE + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      const t = parts.map((p) => p.text || '').join('');
      if (t) return { text: t };
    } else {
      nativeErr = geminiErrText(j, r.status);
    }
  } catch (e) { nativeErr = String(e.message || e); }
  /* 2) نقطة OpenAI المتوافقة كبديل فقط */
  try {
    const r = await fetchTimeout(doFetch, GEMINI_OPENAI, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: msgs }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { err: nativeErr || geminiErrText(j, r.status) };
    return { text: (j.choices && j.choices[0] && j.choices[0].message.content) || '' };
  } catch (e) { return { err: nativeErr || String(e.message || e) }; }
}

module.exports = { geminiAi, geminiErrText, GEMINI_DEFAULT_MODEL, GEMINI_NATIVE, GEMINI_OPENAI, NO_KEY_ERR, TIMEOUT_MS };
