#!/usr/bin/env node
// اختبارات ذهبية للميزات الصوتية الأربع (15.11.21) — إصدار واحد.
//   1. المساعد الصوتي (أندرويد فقط): بحث صوتي عام من مربع البحث في الـ navbar،
//      أوامر ثابتة أولاً ثم بحث تقريبي بالأسماء، أرقام رقماً رقماً.
//   2. الإملاء الصوتي (أندرويد فقط): ميكروفون بجانب كل خانة في استمارة الموظف.
//   3. «ابعتها لأمان» (أندرويد + ديسكتوب): مشاركة رسالة واتساب، أو «لصق وتحليل»
//      من الحافظة على الديسكتوب — مسودة للمراجعة، بلا حفظ تلقائي.
//   4. «وضع التأمينات» (أندرويد فقط): بحث كبير (صوت أو كتابة) + المعلَّق اليوم
//      + ملاحظة صوتية على ملف الموظف.
//   5. «المساعد يسجّل الموظف بمحادثة»: سؤال سؤال، ملخص حي، «تأكيد وحفظ» فقط.
// يقيس: دوال النواة النقية، والحراس الساكنة على كل موضع (البحث، الاستمارة،
// المسودة، وضع التأمينات، المحادثة، الإعدادات، main/preload، android-init)،
// والحزمتان المبنيتان متطابقتان وتحويان الميزة. النطق والبحث الحساس مقفلان
// افتراضياً (حارس خصوصية في آخر الملف).
// الاستخدام (من مجلد desktop):  node tests/golden/voice-run.mjs [--root <جذر المستودع>]
// مربوطة في tests/run-all.sh كجناح golden (voice).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

// ---------- بيانات اصطناعية تماماً لهذا الملف ----------
// اسم ورقم تأميني وقومي وطلبات وهمية — لا تطابق أي موظف حقيقي.
const EMP = { id: 'e1', name: 'سيد علي محمود', insno: '87654321', nid: '29901011234567', code: '22100', reqIn: '11223344', reqOut: '', status: 'active', cid: 'c1', job: 'عامل', wage: 2700, inSt: 'بانتظار التأكيد' };
const DATA = { emps: [EMP], companies: [{ id: 'c1', name: 'النور' }], reqs: [{ id: 'r1', name: 'سيد علي محمود', status: 'قيد الانتظار', job: 'عامل', cname: 'النور' }] };

// ---------- أ: دوال النواة النقية ----------
check('VOICE_LANG = ar-EG', core.VOICE_LANG === 'ar-EG');
check('مفاتيح الإعدادات: ins_voice_tts / ins_voice_sensitive / ins_onboard_draft', core.VOICE_TTS_KEY === 'ins_voice_tts' && core.VOICE_SENSITIVE_KEY === 'ins_voice_sensitive' && core.ONBOARD_DRAFT_KEY === 'ins_onboard_draft');
check('normalizeVoiceText: تشكيل + ألف + تاء مربوطة + أرقام هندية', core.normalizeVoiceText('أَحْمَد مُحَمَّد ١٢٣') === 'احمد محمد 123');
check('arWordsToNumber: «أربعمية وخمسين» = 450', core.arWordsToNumber('أربعمية وخمسين').value === 450 && core.arWordsToNumber('أربعمية وخمسين').digits === '450');
check('arWordsToNumber: «الفين وخمسمية» = 2500', core.arWordsToNumber('الفين وخمسمية').value === 2500);
check('digitsFromSpeech: رقماً رقماً «واحد واحد اثنين اثنين» = 1122', JSON.stringify(core.digitsFromSpeech('واحد واحد اثنين اثنين')) === JSON.stringify(['1122']));
check('isNidShape: 14 رقماً بتاريخ ميلاد صحيح ← true، وقصير ← false', core.isNidShape('29901011234567') === true && core.isNidShape('123') === false);
check('routeVoiceCommand: «افتح طلبات الدخول» ← صفحة req', core.routeVoiceCommand('افتح طلبات الدخول').page === 'req');
check('routeVoiceCommand: «افتح شركة النور» ← الشركات + rest النور', (() => { const r = core.routeVoiceCommand('افتح شركة النور'); return r && r.page === 'comp' && r.rest === 'النور'; })());
check('searchVoice: اسم تقريبي يجد الموظف', core.searchVoice('سيد علي', DATA, {}).some((r) => r.id === 'e1'));
check('searchVoice: كود رقمياً «اثنين اثنين واحد صفر صفر» ← الكود', core.searchVoice('اثنين اثنين واحد صفر صفر', DATA, {}).some((r) => r.field === 'الكود'));
check('searchVoice: رقم طلب رقمياً ← طلب الالتحاق', core.searchVoice('واحد واحد اثنين اثنين ثلاثه ثلاثه اربعه اربعه', DATA, {}).some((r) => r.field === 'طلب الالتحاق'));
check('searchVoice: الرقم القومي مقفل افتراضياً (بلا allowSensitive) ← بلا نتيجة', (() => { const rs = core.searchVoice('اثنين تسعه تسعه صفر واحد صفر واحد واحد اثنين ثلاثه اربعه خمسه سته سبعه', DATA, {}); return rs.length === 1 && rs[0].type === 'none'; })());
check('searchVoice: الرقم القومي مع allowSensitive ← يجد الموظف', core.searchVoice('اثنين تسعه تسعه صفر واحد صفر واحد واحد اثنين ثلاثه اربعه خمسه سته سبعه', DATA, { allowSensitive: true }).some((r) => r.id === 'e1'));
check('searchVoice: رقم مجرد يطابق رقم الملف (ملف 1) وفي المقدمة', (() => { const rs = core.searchVoice('واحد', DATA, {}); return rs.length > 0 && rs[0].id === 'e1' && rs[0].field === 'رقم الملف'; })());
check('searchVoice: «ملف واحد» بحث برقم الملف فقط', (() => { const rs = core.searchVoice('ملف واحد', DATA, {}); return rs.length === 1 && rs[0].id === 'e1' && rs[0].field === 'رقم الملف'; })());
check('searchVoice: «#1» بحث برقم الملف', core.searchVoice('#1', DATA, {}).some((r) => r.id === 'e1' && r.field === 'رقم الملف'));
check('routeVoice: يجرّب 3 بدائل ويأخذ الأقوى', (() => { const r = core.routeVoice('سيد علي', ['سيد علي', 'سيد علي محمود', 'سعيد علي'], DATA, {}); return r.kind === 'search' && r.heard === 'سيد علي محمود' && r.results[0].id === 'e1'; })());
const MSG = 'الاسم: سيد علي محمود\nالرقم التأميني: 87654321\nالأجر: 2700\nالوظيفة: عامل\nتاريخ الدخول: 12/11/2026';
const parsed = core.parseSharedText(MSG, [{ id: 'c1', name: 'النور' }]);
check('parseSharedText: الاسم والتأميني والأجر والوظيفة والتاريخ بثقة high', parsed.fields.name === 'سيد علي محمود' && parsed.fields.insno === '87654321' && parsed.fields.wage === '2700' && parsed.fields.job === 'عامل' && parsed.fields.start === '2026-11-12' && parsed.confidence.name === 'high');
check('parseSharedText: كل حقل مع مقتطف مصدره', parsed.src.insno && parsed.src.insno.includes('87654321') && parsed.src.name && parsed.src.name.includes('سيد علي محمود'));
check('parseSharedText: أرقام 8 خانات متعددة بلا تسمية ← تحذير', core.parseSharedText('أرقام: 87654321 و 11223344', []).warnings.length >= 1);
check('fieldModePending: بانتظار التأكيد + قيد الانتظار + بلا تأميني', (() => { const p = core.fieldModePending(DATA); return p.pendingConfirm.some((x) => x.id === 'e1') && p.pendingReqs.some((x) => x.id === 'r1'); })());
check('ONBOARD_STEPS: 7 خطوات بالترتيب المتفق عليه', core.ONBOARD_STEPS.map((s) => s.key).join(',') === 'name,insno,nid,job,wage,cid,start');
check('onboardNextStep: يتخطى الاختياري (قومي/وظيفة) ويرجع الأجر', core.onboardNextStep({ name: 'سيد علي محمود', insno: '87654321' }).key === 'wage');
check('onboardNextStep: يبقى بوابة الحفظ فقط — لا يُستخدم للتقدّم', core.onboardNextStep({ name: 'سيد علي محمود', insno: '87654321', wage: '2700', cid: 'c1', start: '2026-11-12' }) === null);
check('onboardStepAfter: بعد التأميني يرجع القومي (لا يتخطاه)', core.onboardStepAfter({ name: 'سيد علي محمود', insno: '87654321' }, 'insno', {}).key === 'nid');
check('onboardStepAfter: القومي المتخطَّى يُتجاوز للوظيفة', core.onboardStepAfter({ name: 'سيد علي محمود', insno: '87654321' }, 'nid', { nid: true }).key === 'job');
check('onboardStepAfter: من البداية بلا إجابات يرجع الاسم', core.onboardStepAfter({}, null, {}).key === 'name');
check('onboardStepAfter: بعد آخر خطوة يرجع null (شاشة المراجعة)', core.onboardStepAfter({ name: 'س', insno: '87654321', nid: '29901011234567', job: 'عامل', wage: '2700', cid: 'c1', start: '2026-11-12' }, 'start', {}) === null);
check('validateOnboardAnswer: تأميني مكرر ← خطأ «مسجل بالفعل»', (() => { const r = core.validateOnboardAnswer(core.ONBOARD_STEPS[1], '87654321', { emps: [EMP] }); return r.ok === false && r.error.includes('مسجل بالفعل'); })());
check('validateOnboardAnswer: تأميني 7 أرقام ← «الرقم ده 7 أرقام، المفروض 8»', core.validateOnboardAnswer(core.ONBOARD_STEPS[1], '8765432', { emps: [] }).error === 'الرقم ده 7 أرقام، المفروض 8');
check('validateOnboardAnswer: أجر أقل من الحد الأدنى ← تحذير لا خطأ', (() => { const r = core.validateOnboardAnswer(core.ONBOARD_STEPS[4], '2000', { minWage: 2700 }); return r.ok === true && r.warning && r.warning.includes('2700'); })());
check('validateOnboardAnswer: اسم كلمة واحدة ← تحذير', core.validateOnboardAnswer(core.ONBOARD_STEPS[0], 'سيد', {}).warning !== undefined);
check('validateOnboardAnswer: «النهاردة» ← تاريخ اليوم ISO', core.validateOnboardAnswer(core.ONBOARD_STEPS[6], 'النهاردة', {}).value === new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0'));
check('onboardSummary + onboardToEmployee: ملخص وموظف جاهز', (() => { const a = { name: 'سيد علي محمود', insno: '87654321', job: 'عامل', wage: '2700', cid: 'c1', start: '2026-11-12' }; const s = core.onboardSummary(a, [{ id: 'c1', name: 'النور' }]); const e = core.onboardToEmployee(a); return s.find((x) => x.key === 'cid').value === 'النور' && e.status === 'active' && e.inSt === 'بانتظار التأكيد' && e.wage === 2700; })());

// ---------- ب: حراس ساكنة — index.html (ديسكتوب + أندرويد) ----------
for (const plat of ['desktop', 'android']) {
  const html = read(`${plat}/index.html`);
  check(`[${plat}] أيقونة mic في خريطة P`, html.includes("P.mic=`<path d='M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z'/>"));
  check(`[${plat}] زر ميك داخل مربع البحث العام gs() (بلا زرار عائم)`, html.includes("title='بحث صوتي' onclick=voiceAsk()") && html.includes("ic('mic',18)"));
  check(`[${plat}] شريط الموظفين: «موظف جديد» ← onboardOpen + «ابعتها لأمان» ← sharePaste`, html.includes('onclick=onboardOpen()') && html.includes("onclick=sharePaste()") && html.includes('ابعتها لأمان'));
  check(`[${plat}] لوحة التحكم: زر «أنا في التأمينات» عبر voiceFieldBtn`, html.includes("typeof voiceFieldBtn=='function'?voiceFieldBtn():''"));
  check(`[${plat}] تحميل aman-v15-voice.js بعد aman-v15-reports.js`, html.indexOf('aman-v15-voice.js') > html.indexOf('aman-v15-reports.js'));
}

// ---------- ج: حراس ساكنة — الغراء aman-v15-voice.js ----------
const glD = read('desktop/src/merge/aman-v15-voice.js');
const glA = read('android/src/merge/aman-v15-voice.js');
check('الغراء متطابق بين الديسكتوب والأندرويد', glD === glA);
for (const [name, needle] of [
  ['voiceListen: أندرويد فقط (android-only بلا إضافة)', "if (!isNative()) return Promise.resolve({ ok: false, reason: 'android-only' })"],
  ['voiceListen: ar-EG + 3 نتائج + partialResults', "SR.start({ language: 'ar-EG', maxResults: 3, prompt: 'اسمعك…', popup: false, partialResults: true })"],
  ['voiceListen: إذن الميكروفون يُطلب عند أول استخدام', "SR.requestPermissions()"],
  ['البحث السريع: voiceListen يقبل onPartial للنتائج الحيّة', "_listen.onPartial = typeof opts.onPartial === 'function' ? opts.onPartial : null;"],
  ['البحث السريع: إيقاف مبكر عند ثبات النص الجزئي (VOICE_STABLE_MS)', 'var VOICE_STABLE_MS = 1200;'],
  ['البحث السريع: احتياطي إنهاء بعد stop (VOICE_STOP_FALLBACK_MS)', 'var VOICE_STOP_FALLBACK_MS = 2500;'],
  ['البحث السريع: إذن الميكروفون يُفحص مرة واحدة في الجلسة (_permOk)', 'var _permOk = false;'],
  ['البحث السريع: voiceAskQs يبحث حياً على كل partial', "voiceListen({ onPartial: function (t) { qsFillLive(t); } })"],
  ['البحث السريع: qsFillLive يملأ مربع QuickSearch ويشغّل بحثه', 'function qsFillLive(text) {'],
  ['البحث السريع: qsFillLive يحجب الرقم القومي/التأميني الكامل بلا إذن حساس', 'if (d0.length === 14 || d0.length === 8) return false;'],
  ['البحث السريع: voiceAsk يعرض نتائج مؤقتة حيّة على partial', 'voiceListen({ onPartial: voiceLiveLegacy })'],
  ['البحث السريع: fieldVoiceSearch يبحث حياً على partial', "var r = await voiceListen({ onPartial: function (t) {"],
  ['البحث السريع: الملاحظة الصوتية بنافذة ثبات أطول (2500ms)', 'voiceListen({ stableMs: 2500 })'],
  ['شريحة «باسمعك…» تعرض النص المسموع + زر إيقاف', "● باسمعك…</span>"],
  ['voiceSpeak: مقفل افتراضياً (voiceTtsOn)', 'if (!voiceTtsOn()) return;'],
  ['voiceSpeak: يحذف أي سلسلة أرقام ≥5 خانات قبل النطق', "String(text || '').replace(/\\d{5,}/g, '')"],
  ['voiceAsk: البحث الصوتي من مربع البحث', 'async function voiceAsk()'],
  ['voiceAskQs: البحث الصوتي داخل QuickSearch (المسار الافتراضي)', 'async function voiceAskQs()'],
  ['voiceAskQs: النص المسموع يُوضع في مربع بحث QuickSearch', "document.querySelector('.at-qs input')"],
  ['voiceAskQs: إغلاق QuickSearch عند الأمر الثابت', 'closeSearch'],
  ['voiceAskQs: حارس الخصوصية للرقم القومي/التأميني', "لو ده رقم قومي: البحث بالأرقام القومية مقفول من الإعدادات"],
  ['voiceRoute: أمر ← تنقّل + بحث بالقيد', 'F.routeVoice(heard, alts, voiceData(), { allowSensitive: voiceSensitive() })'],
  ['الإملاء: حقن أزرار الميك في الاستمارة (name/insno/nid/job/wage)', "var DICT_FIELDS = ['name', 'insno', 'nid', 'job', 'wage'];"],
  ['الإملاء: أندرويد فقط عند الحقن', "if (!isNative() || !root || !root.querySelector) return;"],
  ['الإملاء: voiceDictate موجودة', 'async function voiceDictate(fieldKey, inputId)'],
  ['ابعتها لأمان: sharePaste موجودة', 'async function sharePaste()'],
  ['ابعتها لأمان: مسودة للمراجعة + «تأكيد وحفظ»', 'مفيش حفظ من غير مراجعتك'],
  ['وضع التأمينات: fieldOpen موجودة', 'function fieldOpen()'],
  ['وضع التأمينات: زر «أنا في التأمينات»', "أنا في التأمينات</button>"],
  ['وضع التأمينات: المعلَّق من fieldModePending', 'F.fieldModePending({ emps: S.emps'],
  ['وضع التأمينات: ملاحظة صوتية على الملف + سجل العمليات', "قول الملاحظة على"],
  ['المحادثة: onboardOpen موجودة', 'function onboardOpen()'],
  ['المحادثة: التقدّم سؤالاً سؤالاً يشمل الاختياري (onboardStepAfter)', 'onboardStepAfter(_onb.answers, step.key, _onb.skipped)'],
  ['المحادثة: المتخطَّى يُحفظ في المسودة ويُستأنف', 'skipped: _onb.skipped || {}'],
  ['المحادثة: «افتح الاستمارة» داخلها', 'افتح الاستمارة (من الأول)'],
  ['المحادثة: مسودة محفوظة تُستأنف', "إغلاق — هتتحفظ كمسودة"],
  ['المحادثة: الحفظ النهائي «تأكيد وحفظ» فقط', "onboardSave()"],
  ['window.voiceAsk مكشوفة', 'window.voiceAsk = voiceAsk;'],
  ['window.voiceAskQs مكشوفة', 'window.voiceAskQs = voiceAskQs;'],
  ['window.onboardOpen مكشوفة', 'window.onboardOpen = onboardOpen;'],
]) check('الغراء: ' + name, glD.includes(needle), needle.slice(0, 60));

// ---------- د: حراس ساكنة — الإعدادات + android-init + main/preload ----------
const setD = read('desktop/ui/src/SetPage.vue');
const setA = read('android/ui/src/SetPage.vue');
check('SetPage متطابقة بين الديسكتوب والأندرويد', setD === setA);
check('SetPage: بطاقة «المساعد الصوتي»', setD.includes('المساعد الصوتي'));
check('SetPage: الرد الصوتي مقفول افتراضياً (ins_voice_tts)', setD.includes("localStorage.getItem('ins_voice_tts') === '1'") && setD.includes('@change="A.voiceTtsToggle"'));
check('SetPage: البحث الحساس مقفول افتراضياً (ins_voice_sensitive)', setD.includes("localStorage.getItem('ins_voice_sensitive') === '1'") && setD.includes('@change="A.voiceSensitiveToggle"'));
check('SetPage: تحذير خوادم جوجل في بطاقة البحث الحساس', setD.includes('الصوت قد يُرسل إلى خوادم جوجل'));
const init = read('android/scripts/android-init.mjs');
check('android-init: RECORD_AUDIO في حلقة الأذونات', init.includes("'android.permission.RECORD_AUDIO'"));
check('android-init: cap sync يشغّل تسجيل حزم npm في خريطة الـ Bridge', init.includes('npx cap sync android'));
const pkgA = read('android/package.json');
check('android/package.json: إضافتا الصوت npm بإصدارات Capacitor 8', pkgA.includes('"@capacitor-community/speech-recognition": "^8.0.0"') && pkgA.includes('"@capacitor-community/text-to-speech": "^8.0.2"'));
check('android-init: AmanSharePlugin يُنسخ ويُسجَّل يدوياً في MainActivity', init.includes('AmanSharePlugin') && init.includes('registerPlugin(AmanSharePlugin.class)'));
check('android-init: intent-filter للمشاركة ACTION_SEND/text/plain', init.includes('ACTION_SEND') && init.includes('text/plain'));
const main = read('desktop/main.js');
const preload = read('desktop/preload.js');
check('main.js: معالج desk:clipRead (قراءة الحافظة)', main.includes("ipcMain.handle('desk:clipRead'") && main.includes('clipboard.readText()'));
check('preload.js: desk.clipRead مكشوفة', preload.includes("clipRead: () => ipcRenderer.invoke('desk:clipRead')"));
check('plugin الجافا موجود: AmanSharePlugin.java', read('android/native/AmanSharePlugin.java').includes('getSharedText') && read('android/native/AmanSharePlugin.java').includes('handleOnNewIntent'));

// EmpForm.vue: أزرار الإملاء الصوتي في نموذج الموظف (Vue) — النموذج الافتراضي،
// لأن editE تُحوَّل إليه عندما يكون مضيف Vue جاهزاً (aman-v13-ui.js)،
// فحقن الميك في الاستمارة القديمة (#modal) وحده لا يكفي.
const empD = read('desktop/ui/src/EmpForm.vue');
const empA = read('android/ui/src/EmpForm.vue');
check('EmpForm متطابقة بين الديسكتوب والأندرويد', empD === empA);
['name', 'nid', 'insno', 'wage'].forEach((k) => check('EmpForm: زر إملاء صوتي لحقل ' + k, empD.includes("dictate('" + k + "')")));
check('EmpForm: زر إملاء صوتي لحقل الوظيفة (GEN_JOB)', empD.includes('dictate(f.k)'));
check('EmpForm: الإملاء أندرويد فقط (isNative)', empD.includes('window.Capacitor.isNativePlatform') && empD.includes('v-if="isNative"'));
check('EmpForm: الإملاء يملأ الحقل عبر window.voiceDictate', empD.includes('window.voiceDictate'));

// QuickSearch.vue: زر الميك للبحث الصوتي في البحث السريع (Vue) — المسار الافتراضي،
// لأن gs() يفتح QuickSearch عندما يكون مضيف Vue جاهزاً، فزر الميك في نافذة البحث
// القديمة لا يُرى وقتها.
const qsD = read('desktop/ui/src/QuickSearch.vue');
const qsA = read('android/ui/src/QuickSearch.vue');
check('QuickSearch متطابقة بين الديسكتوب والأندرويد', qsD === qsA);
check('QuickSearch: زر ميك البحث الصوتي (أندرويد فقط)', qsD.includes('title="بحث صوتي"') && qsD.includes('voiceAskQs') && qsD.includes('v-if="isNative"'));
check('QuickSearch: الميك يستدعي voiceAskQs مع رجوع لـ voiceAsk', qsD.includes('window.voiceAskQs') && qsD.includes('window.voiceAsk'));

// GlobalHost.vue + host.js: إغلاق البحث السريع من الغراء (مسار الأوامر الصوتية)
const ghD = read('desktop/ui/src/GlobalHost.vue');
const ghA = read('android/ui/src/GlobalHost.vue');
check('GlobalHost متطابقة بين الديسكتوب والأندرويد', ghD === ghA);
check('GlobalHost: host.closeSearch مسجَّلة عند التركيب', ghD.includes('host.closeSearch = () => { searchOpen.value = false; };'));
const hostD = read('desktop/ui/src/core/host.js');
const hostA = read('android/ui/src/core/host.js');
check('core/host.js متطابقة بين الديسكتوب والأندرويد', hostD === hostA);
check('core/host.js: closeSearch موجودة في الكائن الافتراضي', hostD.includes('closeSearch() {},'));

// DashPage.vue: زر «أنا في التأمينات» في الأزرار السريعة للوحة التحكم (Vue) —
// النموذج القديم (hero) لا يظهر عندما تكون لوحة Vue هي المعروضة، فبلا هذا الزر
// لا يوجد مدخل لوضع التأمينات أصلاً.
const dashD = read('desktop/ui/src/DashPage.vue');
const dashA = read('android/ui/src/DashPage.vue');
check('DashPage متطابقة بين الديسكتوب والأندرويد', dashD === dashA);
check('DashPage: زر «أنا في التأمينات» (أندرويد فقط) في الأزرار السريعة', dashD.includes('أنا في التأمينات') && dashD.includes('window.fieldOpen') && dashD.includes('isNative'));

// chk: الرقم القومي الفارغ (تخطي من المحادثة) لا يمنع الحفظ — يُفحص فقط المُدخَل
const idxD = read('desktop/index.html');
const idxA = read('android/index.html');
check('chk: تخطي الرقم القومي مسموح في الحفظ (يُفحص المُدخَل فقط)', idxD.includes("if(e.nid!=v.nid&&v.nid&&!/^\\d{14}$/.test(v.nid))") && idxA.includes("if(e.nid!=v.nid&&v.nid&&!/^\\d{14}$/.test(v.nid))"));
check('gs: زر الميك في نافذة البحث موصول بـ voiceAsk (الديسكتوب يرفض بأدب)', idxD.includes("title='بحث صوتي' onclick=voiceAsk()") && idxA.includes("title='بحث صوتي' onclick=voiceAsk()"));

// ---------- هـ: الحزم المبنية ----------
// (حارس ضد 15.11.10: الحزمة القديمة بلا دوال الميزة؛ وضد انحراف المنصتين.)
const bundleD = read('desktop/src/merge/aman-core.bundle.js');
const bundleA = read('android/src/merge/aman-core.bundle.js');
check('حزمة النواة: الديسكتوب والأندرويد متطابقتان وتحويان دوال الصوت', bundleD === bundleA && bundleD.includes('normalizeVoiceText') && bundleD.includes('routeVoice') && bundleD.includes('parseSharedText') && bundleD.includes('fieldModePending') && bundleD.includes('validateOnboardAnswer'));
check('حزمة النواة: دوال المشاركة السابقة ما زالت فيها (لا انحدار)', bundleD.includes('waShareUrl') && bundleD.includes('shareTarget'));
const uiD = read('desktop/src/ui/aman-ui.js');
const uiA = read('android/src/ui/aman-ui.js');
check('حزمة الواجهة: الديسكتوب والأندرويد متطابقتان وتحويان بطاقة الصوت وإملاء نموذج الموظف وزر وضع التأمينات وميك البحث السريع', uiD === uiA && uiD.includes('المساعد الصوتي') && uiD.includes('ins_voice_tts') && uiD.includes('voiceTtsToggle') && uiD.includes('إملاء صوتي') && uiD.includes('voiceDictate') && uiD.includes('أنا في التأمينات') && uiD.includes('voiceAskQs'));
const cssD = read('desktop/src/ui/aman-ui.css');
const cssA = read('android/src/ui/aman-ui.css');
check('ملف أنماط الواجهة متطابق بين المنصتين', cssD === cssA);

// ---------- و: حراس ساكنة — ميك الشريط + زر وضع التأمينات + المنطقة الآمنة (15.11.22) ----------
// الدرس من 15.11.21: الميك والزرار كانا موجودين في الكود لكن مخفيين عن الشاشة
// (الميك في QuickSearch فقط لا في مربع بحث الـ navbar؛ وزر الوضع في صفوف مخفية
// بقاعدة CSS)، والمحاكاة ضغطت أزراراً مخفية عبر JS فلم تلتقطها. هذه الحراس تثبّت
// أن المدخلين في الشريط الظاهر نفسه، وأنه لا قاعدة CSS تخفيهما، وأن النوافذ
// تحترم شريط حالة أندرويد (env safe-area) فلا يُقصّ أعلاها، وأن «ابعتها لأمان»
// في شريط الموظفين ظاهر مع صندوق لصق يدوي احتياطياً على أندرويد.
const navD = read('desktop/src/merge/aman-navbar.js');
const navA = read('android/src/merge/aman-navbar.js');
check('aman-navbar.js متطابق بين الديسكتوب والأندرويد', navD === navA);
check('الشريط: زر الميك داخل مربع البحث (fxn-mic بجانب fxn-in في fxn-search)', (() => { const si = navD.indexOf('fxn-it fxn-search'); const ei = navD.indexOf('</nav>', si); if (si < 0 || ei < 0) return false; const h = navD.slice(si, ei); return h.includes('fxn-in') && h.includes('class="fxn-mic"') && h.indexOf('fxn-in') < h.indexOf('fxn-mic'); })());
check('الشريط: الميك أندرويد فقط (مشروط بـ NATIVE من Capacitor)', navD.includes('if (NATIVE)') && navD.includes("(NATIVE ? '<button type=\"button\" class=\"fxn-mic\"") && navD.includes('isNativePlatform'));
check('الشريط: ضغطة الميك تفتح البحث السريع أولاً ثم voiceAskQs (رجوع voiceAsk)', navD.includes('window.gs()') && navD.includes('window.voiceAskQs') && navD.includes('window.voiceAsk'));
check('الشريط: ضغطة الميك لا تفتح الكيبورد (mousedown يمنع التركيز)', navD.includes("mic.addEventListener('mousedown'"));
check('الشريط: زر «أنا في التأمينات» في الشريط الظاهر (أندرويد فقط)', navD.includes('أنا في التأمينات') && navD.includes('window.fieldOpen') && navD.includes("'building'") && navD.includes('if (NATIVE) ACT.splice'));
check('الشريط: زر الوضع ليس في الصفوف المخفية فقط — موجود في ACT الظاهر', navD.includes("ACT.splice(1, 0, { l: 'أنا في التأمينات'"));
const navCssD = read('desktop/src/merge/aman-navbar.css');
const navCssA = read('android/src/merge/aman-navbar.css');
check('aman-navbar.css متطابق بين الديسكتوب والأندرويد', navCssD === navCssA);
check('الشريط CSS: أنماط زر الميك موجودة (fxn-mic + has-mic)', navCssD.includes('.fxn-mic') && navCssD.includes('.fxn-search.has-mic .fxn-in'));
check('الشريط CSS: لا قاعدة display:none تخفي الميك أو البحث أو الشريط (عدا الطباعة)', (() => {
  const noPrint = navCssD.replace('@media print { .fxnav-slot { display: none !important; } }', '');
  const banned = ['fxn-mic', 'fxn-search', 'fxn-in', '.fxnav'];
  for (const m of noPrint.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/display\s*:\s*none/.test(m[2]) && banned.some((b) => m[1].includes(b))) return false;
  }
  return true;
})());
check('الشريط CSS: قاعدة الإخفاء القديمة ما زالت لا تطال الشريط (dv-quick/hq/dq-grid فقط)', navCssD.includes('.dv-quick, .hq, .dq-grid { display: none !important; }'));
check('الشريط CSS: الحقل لا يفيض عن العمود عند التركيز على الشاشات الضيقة (الميك يبقى داخل الشاشة)', navCssD.includes('.fxnav:hover .fxn-lb, .fxnav:focus-within .fxn-lb, .fxnav.open .fxn-lb { max-width: 100%; }') && navCssD.includes('.fxnav:hover .fxn-search.has-mic .fxn-sw, .fxnav:focus-within .fxn-search.has-mic .fxn-sw, .fxnav.open .fxn-search.has-mic .fxn-sw { max-width: 100%; }'));
const styD = read('desktop/ui/src/style.css');
const styA = read('android/ui/src/style.css');
check('style.css متطابق بين الديسكتوب والأندرويد', styD === styA);
check('المنطقة الآمنة: شريط التنبيهات (at-stack) تحت شريط حالة أندرويد', styD.includes('.at-stack { position: fixed; top: calc(env(safe-area-inset-top, 0px) + 14px);'));
check('المنطقة الآمنة: نافذة الموظف (ef-ov) بحشوة علوية/سفلية آمنة', styD.includes('.ef-ov { position: fixed; inset: 0; z-index: 39; background: rgba(8,6,16,.55); display: grid; place-items: center; padding: calc(env(safe-area-inset-top, 0px) + 14px) 14px calc(env(safe-area-inset-bottom, 0px) + 14px);'));
check('المنطقة الآمنة: النوافذ العامة (dv-modal/at-ov) بحشوة علوية آمنة', styD.includes('padding: calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 16px);') && styD.includes('padding-top: calc(env(safe-area-inset-top, 0px) + 9vh);'));
check('المنطقة الآمنة: النافذة القديمة #modal في index.html بحشوة آمنة (المنصتان)', idxD.includes('padding:calc(env(safe-area-inset-top,0px) + 16px) 16px calc(env(safe-area-inset-bottom,0px) + 16px)') && idxA.includes('padding:calc(env(safe-area-inset-top,0px) + 16px) 16px calc(env(safe-area-inset-bottom,0px) + 16px)'));
check('المنطقة الآمنة: الحزمة المبنية تحوي قاعدة at-stack الآمنة', cssD.includes('top:calc(env(safe-area-inset-top,0px) + 14px)') && cssA.includes('top:calc(env(safe-area-inset-top,0px) + 14px)'));
check('الغراء: شريط استماع ظاهر في voiceAskQs («باسمعك…») قبل الاستماع', glD.includes("toast('باسمعك…')"));
check('ابعتها لأمان: زر «ابعتها لأمان» في شريط الموظفين (A.emp) يستدعي sharePaste', idxD.includes('onclick=sharePaste()') && idxD.includes('ابعتها لأمان') && idxA.includes('onclick=sharePaste()'));
check('ابعتها لأمان: قاعدة إخفاء #act لا تخفي sharePaste (ليست editE/editQ/impP)', !navCssD.includes('sharePaste'));
check('ابعتها لأمان: صندوق لصق يدوي احتياطي على أندرويد (sharePasteBox/sharePasteGo)', glD.includes('function sharePasteBox()') && glD.includes('function sharePasteGo()') && glD.includes('window.sharePasteGo = sharePasteGo;') && glD.includes("id=\"sh_paste\""));

// ---------- حراس البيانات الاصطناعية ----------
const self = read('desktop/tests/golden/voice-run.mjs');
const workNum = '0120' + '1087984'; // رقم شغل المستخدم — يُبنى ديناميكياً حتى لا يظهر حرفياً هنا
check('لا رقم شغل حقيقي في ملف الاختبار', !self.includes(workNum));
check('أرقام الاختبار اصطناعية (87654321 / 11223344 / 29901011234567)', self.includes('87654321') && self.includes('11223344') && self.includes('29901011234567'));

console.log(`== golden-voice: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
