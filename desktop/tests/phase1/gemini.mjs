// اختبار وظيفي (Playwright) لـ Gemini المجاني على الديسكتوب — بلا مفتاح حقيقي
// وبلا شبكة: desk.ai يُحاكى في الصفحة (addInitScript) فيسجّل الطلب ويعيد ردًا
// ثابتًا، وتُفحص المحادثة (chatSend) وشاشة الإعداد (aiKeyM) والسياق الكامل.
// التشغيل: node tests/phase1/gemini.mjs (ضمن phase1/run.mjs بعد forms-search.mjs).
import { chromium, open, PORT, ROOT } from './lib.mjs';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const NOISE = /ERR_NAME_NOT_RESOLVED|404 \(File not found\)|ERR_FAILED|404 \(Not Found\)|ERR_TUNNEL_CONNECTION_FAILED/;
const browser = await chromium.launch();

const EMPS = [
  { id: 'm1', name: 'محمد أحمد علي', cid: 'c1', code: 'A101', insno: '111111111', nid: '29901011234567', job: 'محاسب', nat: 'مصري', qual: '', sector: 'خاص', subcode: '101', ptype: 'دائمة', wage: 5000, start: '2026-01-01', end: '', rtype: '', status: 'active', phone: '01000000001', _u: Date.UTC(2026, 10, 29, 12, 0), reqInDate: '2026-01-01' },
  { id: 'm2', name: 'سارة محمود إبراهيم', cid: 'c1', code: 'A102', insno: '222222222', nid: '28805051234567', job: 'سكرتيرة', nat: 'مصرية', qual: '', sector: 'خاص', subcode: '102', ptype: 'مؤقتة', wage: 3500, start: '2026-01-15', end: '2026-10-24', rtype: 'استقالة', status: 'resigned', phone: '01201087984', _u: Date.UTC(2026, 10, 28, 12, 0), reqOutDate: '2026-10-24' },
];
const COMPANIES = [{ id: 'c1', name: 'شركة النيل للمقاولات', no: '123456789', addr: 'الإسكندرية' }];
const SEED = (key) => [
  "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))",
  "localStorage.setItem('ins_ai_prov','gemini')",
  "localStorage.setItem('ins_ai_model_gemini','gemini-3.5-flash-lite')",
  "localStorage.setItem('ins_ai_extra','أجب باختصار شديد')",
  key ? "localStorage.setItem('ins_ai_key_gemini','FAKE-KEY-FOR-TEST-ONLY')" : '',
  "window.__aiCalls=[];window.desk={ai:async(o)=>{window.__aiCalls.push(o);return{text:'رد تجريبي من Gemini'}}}",
].filter(Boolean).join(';');

/* ---------- 1) بمفتاح تجريبي: المحادثة تمرر Gemini والسياق الكامل ---------- */
const { page, errors } = await open(browser, { core: false, prelude: SEED(true) });
await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; S.tasks = [{ id: 't1', title: 'تجديد الرخصة', due: '2026-12-05', time: '', pri: 'مهمة', done: false }]; S.cars = [{ plate: 'س 1234', licExp: '2027-01-01', insExp: '', inspExp: '' }]; S.reqs = []; S.pay = []; }, [EMPS, COMPANIES]);
await page.waitForTimeout(200);

ok('شاشة الإعداد تعرض Gemini (مجاني) أولاً مع موديله', await page.evaluate(() => { aiKeyM(); const h = document.body.innerHTML; const has = h.includes('Gemini (مجاني') && h.includes('gemini-3.5-flash-lite'); try { closeM(); } catch (e) {} return has; }));
ok('aiKey يقرأ مفتاح Gemini وaiModel يقرأ موديله', await page.evaluate(() => aiKey() === 'FAKE-KEY-FOR-TEST-ONLY' && aiModel() === 'gemini-3.5-flash-lite' && aiProv() === 'gemini'));
ok('السؤال المفتوح يتجاوز المساعد المحلي (chatLocal تعيده null)', await page.evaluate(() => chatLocal('اكتب لي فقرة قصيرة عن أهمية العمل الجماعي في المكتب') === null));
await page.evaluate(() => { chatSend('اكتب لي فقرة قصيرة عن أهمية العمل الجماعي في المكتب'); });
await page.waitForFunction(() => AIH.length >= 2 && AIH[1] && AIH[1].r === 'assistant', null, { timeout: 8000 });
const call = await page.evaluate(() => window.__aiCalls[0] || null);
ok('chatSend يستدعي desk.ai بمصدر gemini وموديله ومفتاحه', !!call && call.prov === 'gemini' && call.model === 'gemini-3.5-flash-lite' && call.key === 'FAKE-KEY-FOR-TEST-ONLY', call && { prov: call.prov, model: call.model });
ok('السياق المرسل معقَّم: سطر الموظف بمعرّف مجهّل وقومي بآخر 4 أرقام وأجر بنطاق وتعليماتي الإضافية', !!call && await page.evaluate((sys) => sys.includes('موظف: ' + window.amanCore.aiEmpId('m1')) && sys.includes('•••4567') && sys.includes('أجر: 4000–5999') && !sys.includes('محمد أحمد علي') && !sys.includes('تليفون:') && !sys.includes('29901011234567') && sys.includes('أجب باختصار شديد'), call.system), call && call.system.slice(0, 200));
ok('رقم شغلي غائب تماماً من السياق المرسل (حتى سطر الملحوظة حُذف)', !!call && !call.system.includes('01201087984'));
ok('السياق يشمل حداثة _u والسيارة والمهمة (المهمة مغلّفة كبيانات)', !!call && call.system.includes('آخر تحديث: 2026-11-29') && call.system.includes('سيارة: س 1234') && call.system.includes('تجديد الرخصة'));
ok('رد المساعد يظهر في المحادثة', await page.evaluate(() => AIH[1].t === 'رد تجريبي من Gemini'));
for (const e of errors.filter((e) => !NOISE.test(e))) { fail++; console.log('  ✗ أخطاء JS', e); }
await page.close();

/* ---------- 2) بلا مفتاح: رسالة واضحة وبلا استدعاء ---------- */
const noKey = await open(browser, { core: false, prelude: SEED(false) });
await noKey.page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; S.tasks = []; S.cars = []; S.reqs = []; S.pay = []; }, [EMPS, COMPANIES]);
await noKey.page.waitForTimeout(200);
await noKey.page.evaluate(() => { chatSend('اكتب لي فقرة قصيرة عن أهمية العمل الجماعي في المكتب'); });
await noKey.page.waitForFunction(() => AIH.length >= 2 && AIH[1] && AIH[1].r === 'assistant', null, { timeout: 8000 });
ok('بلا مفتاح ⇒ رسالة «لم يتم إدخال مفتاح» وبلا استدعاء لـ desk.ai', await noKey.page.evaluate(() => AIH[1].t.includes('لم يتم إدخال مفتاح') && window.__aiCalls.length === 0), await noKey.page.evaluate(() => AIH[1].t));
for (const e of noKey.errors.filter((e) => !NOISE.test(e))) { fail++; console.log('  ✗ أخطاء JS (بلا مفتاح)', e); }
await noKey.page.close();

console.log(`\n=== gemini: ${pass} نجح / ${fail} فشل ===`);
await browser.close();
process.exit(fail ? 1 : 0);
