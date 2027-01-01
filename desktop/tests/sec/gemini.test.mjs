// اختبار عميل Gemini (desktop/gemini.js) — node فقط بلا متصفح وبلا مفتاح حقيقي:
// نقطة الاتصال تُحاكى (mock fetch) وتُفحص الطلبات والردود والأخطاء.
// التشغيل: node tests/sec/gemini.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const G = require('../../gemini.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
let ok = 0, bad = 0;
const chk = (n, c, x = '') => { if (c) { ok++; console.log('✔', n); } else { bad++; console.log('✘', n, typeof x === 'string' ? x.slice(0, 300) : JSON.stringify(x || '').slice(0, 300)); } };
const FAKE_KEY = 'FAKE-KEY-FOR-TEST-ONLY';

const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const calls = [];
const mockFetch = (handler) => async (url, opts) => { calls.push({ url, opts, body: opts && opts.body ? JSON.parse(opts.body) : null }); return handler(url, opts); };
const nativeOk = (text) => resp(200, { candidates: [{ content: { parts: [{ text }] } }] });

// ---------- 1) النقطة الأصلية أولاً: الطلب والرد ----------
{
  calls.length = 0;
  const r = await G.geminiAi({ key: FAKE_KEY, system: 'تعليمات النظام', messages: [{ role: 'user', content: 'مرحباً' }, { role: 'assistant', content: 'أهلاً' }] }, mockFetch(() => nativeOk('رد تجريبي')));
  chk('النقطة الأصلية تنجح وتعيد النص', r.text === 'رد تجريبي' && !r.err, r);
  chk('الطلب على generateContent بالموديل الافتراضي', calls.length === 1 && calls[0].url.startsWith(G.GEMINI_NATIVE + 'gemini-3.5-flash-lite:generateContent?key='), calls[0] && calls[0].url);
  chk('النظام في systemInstruction والرسائل بأدوار user/model', calls[0].body.systemInstruction.parts[0].text === 'تعليمات النظام' && calls[0].body.contents[0].role === 'user' && calls[0].body.contents[1].role === 'model', calls[0] && calls[0].body);
  chk('تفكير منخفض وحد 1024 رمزاً', calls[0].body.generationConfig.thinkingConfig.thinkingLevel === 'low' && calls[0].body.generationConfig.maxOutputTokens === 1024, calls[0] && calls[0].body.generationConfig);
  chk('المفتاح لا يظهر إلا في رابط Google (https) كمعامل استعلام', calls.every((c) => c.url.startsWith('https://generativelanguage.googleapis.com/')), calls.map((c) => c.url));
}

// ---------- 2) الموديل الممرر يُستخدم، والافتراضي gemini-3.5-flash-lite ----------
{
  calls.length = 0;
  await G.geminiAi({ key: FAKE_KEY, model: 'gemini-3.5-flash-lite', messages: [] }, mockFetch(() => nativeOk('x')));
  chk('الموديل الصريح يظهر في الرابط', calls[0].url.includes('gemini-3.5-flash-lite:generateContent'), calls[0].url);
  calls.length = 0;
  await G.geminiAi({ key: FAKE_KEY, messages: [] }, mockFetch(() => nativeOk('x')));
  chk('بلا موديل ⇒ الافتراضي gemini-3.5-flash-lite (500 طلب/يوم)', calls[0].url.includes('gemini-3.5-flash-lite:generateContent'), calls[0].url);
}

// ---------- 3) غياب المفتاح ⇒ رسالة عربية واضحة وبلا طلب شبكة ----------
{
  calls.length = 0;
  const r = await G.geminiAi({ key: '', messages: [] }, mockFetch(() => nativeOk('x')));
  chk('بلا مفتاح ⇒ خطأ عربي واضح وبلا أي طلب', r.err === G.NO_KEY_ERR && calls.length === 0, r);
  const r2 = await G.geminiAi({ messages: [] }, mockFetch(() => nativeOk('x')));
  chk('بلا حقل مفتاح أصلاً ⇒ نفس الخطأ', r2.err === G.NO_KEY_ERR, r2);
}

// ---------- 4) فشل النقطة الأصلية ⇒ البديل OpenAI المتوافق ----------
{
  calls.length = 0;
  const r = await G.geminiAi({ key: FAKE_KEY, system: 's', messages: [{ role: 'user', content: 'q' }] }, mockFetch((url) => url.startsWith(G.GEMINI_NATIVE) ? resp(404, { error: { message: 'not found' } }) : resp(200, { choices: [{ message: { content: 'رد البديل' } }] })));
  chk('404 الأصلية ⇒ البديل ينجح', r.text === 'رد البديل', r);
  chk('البديل على نقطة OpenAI المتوافقة بنفس الرسائل', calls.length === 2 && calls[1].url === G.GEMINI_OPENAI && calls[1].body.messages[0].role === 'system', calls[1]);
}

// ---------- 5) نفاد الحصة (429) والخطأ داخل مصفوفة ----------
{
  const r = await G.geminiAi({ key: FAKE_KEY, messages: [{ role: 'user', content: 'q' }] }, mockFetch((url) => url.startsWith(G.GEMINI_NATIVE) ? resp(429, { error: { message: 'Quota exceeded for quota metric' } }) : resp(429, { error: { message: 'quota fallback' } })));
  chk('429 في النقطتين ⇒ رسالة الحصة الأصلية تظهر', r.err && r.err.includes('Quota exceeded'), r);
  const r2 = await G.geminiAi({ key: FAKE_KEY, messages: [{ role: 'user', content: 'q' }] }, mockFetch((url) => url.startsWith(G.GEMINI_NATIVE) ? resp(400, [{ error: { message: 'NATIVE-ERR' } }]) : resp(400, { error: { message: 'FB-ERR' } })));
  chk('الخطأ داخل مصفوفة يُفكّ وتُفضَّل رسالة النقطة الأصلية', r2.err === 'NATIVE-ERR', r2);
}

// ---------- 6) انقطاع الشبكة والمهلة ----------
{
  const r = await G.geminiAi({ key: FAKE_KEY, messages: [{ role: 'user', content: 'q' }] }, mockFetch(() => { throw new Error('fetch failed'); }));
  chk('فشل الشبكة في النقطتين ⇒ رسالة الخطأ تظهر بلا استثناء', typeof r.err === 'string' && r.err.includes('fetch failed'), r);
  const abortErr = new Error('aborted'); abortErr.name = 'AbortError';
  const r2 = await G.geminiAi({ key: FAKE_KEY, messages: [{ role: 'user', content: 'q' }] }, mockFetch(() => { throw abortErr; }));
  chk('إحباط الطلب ⇒ رسالة المهلة (90 ثانية)', typeof r2.err === 'string' && r2.err.includes('انتهت المهلة'), r2);
}

// ---------- 7) بلا مفتاح مضمّن في الكود ----------
{
  const files = ['main.js', 'preload.js', 'gemini.js', 'index.html', 'src/merge/aman-v16-secure.js'].map((f) => path.join(ROOT, f));
  const hit = files.filter((f) => fs.readFileSync(f, 'utf8').includes('AIza'));
  chk('لا «AIza» (بادئة مفاتيح Google) في أي ملف من ملفات التوصيل', hit.length === 0, hit);
  chk('المفتاح التجريبي نفسه ليس في أي ملف', !files.some((f) => fs.readFileSync(f, 'utf8').includes(FAKE_KEY)), '');
}

console.log(`\n${ok} نجح • ${bad} فشل`);
process.exit(bad ? 1 : 0);
