// اختبار وظيفي (Playwright) لقائمة المطابقة الظاهرة في مربع بحث استمارات
// التأمينات — الشاشة القديمة R.frm + شاشة Vue FrmPage.vue.
// (نمط الاختبار الوظيفي 15/15 الخاص بـ PR 33: بيانات حتمية تُحقن في
// الصفحة، ثم كتابة/ضغط/Enter/Esc والتحقق من الحالة الظاهرة.)
// التشغيل: node tests/phase1/forms-search.mjs (يُشغَّل ضمن phase1/run.mjs
// بعد forms.mjs؛ ويحتاج الواجهة المبنية src/ui لحصة Vue).
import { chromium, open, PORT, ROOT } from './lib.mjs';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const NOISE = /ERR_NAME_NOT_RESOLVED|404 \(File not found\)|ERR_FAILED|404 \(Not Found\)/;
const browser = await chromium.launch();

const EMPS = [
  { id: 'm1', name: 'محمد أحمد علي', cid: 'c1', code: 'A101', insno: '111111111', nid: '29901011234567', job: 'محاسب', nat: 'مصري', qual: 'بكالوريوس تجارة', sector: 'خاص', subcode: '101', ptype: 'دائمة', wage: 5000, start: '2026-01-01', end: '', rtype: '', status: 'active', phone: '01000000000', addr_b: '12', addr_s: 'شارع النصر', addr_v: 'سموحة', addr_d: 'سيدي جابر', addr_g: 'الإسكندرية' },
  { id: 'm2', name: 'سارة محمود إبراهيم', cid: 'c1', code: 'A102', insno: '222222222', nid: '28805051234567', job: 'سكرتيرة', nat: 'مصرية', qual: 'دبلوم تجارة', sector: 'خاص', subcode: '102', ptype: 'مؤقتة', wage: 3500, start: '2026-01-15', end: '2026-10-24', rtype: 'استقالة', status: 'resigned', phone: '01000000001', addr_b: '5', addr_s: 'شارع الجمهورية', addr_v: '', addr_d: 'المنشية', addr_g: 'الإسكندرية' },
  ...Array.from({ length: 10 }, (_, i) => ({ id: 't' + (i + 1), name: 'موظف اختبار ' + (i + 1), cid: 'c1', code: 'T0' + (i + 1), insno: '30000000' + (i + 1), nid: '2900101123456' + (i % 10), job: 'عامل', nat: 'مصري', qual: '', sector: 'خاص', subcode: '103', ptype: 'دائمة', wage: 3000, start: '2026-02-01', end: '', rtype: '', status: 'active', phone: '0100000000' + (i + 2), addr_b: '1', addr_s: '', addr_v: '', addr_d: '', addr_g: '' })),
];
const COMPANIES = [{ id: 'c1', name: 'شركة النيل للمقاولات', no: '123456789', addr: 'الإسكندرية - سموحة - شارع النصر' }];

/* ---------- الشاشة القديمة ---------- */
// الملخص اليومي مغلق في بيئة الاختبار (ins_ui_prefs.dash.summary=false) —
// وإلا فتحت نافذته المنبثقة تلقائياً عند الإقلاع وابتلعت Escape قبل مربع البحث.
const { page, errors } = await open(browser, { core: false, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
await page.evaluate(() => nv('frm'));
await page.waitForFunction(() => !!FSPEC && !/جارٍ تحميل/.test(document.getElementById('view').textContent), null, { timeout: 8000 });
await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; FS.emp = ''; FS.empQ = ''; FS.empSug = 0; FS.form = 'entry'; go('frm'); }, [EMPS, COMPANIES]);
await page.waitForTimeout(200);
const sug = () => page.evaluate(() => [...document.querySelectorAll('#empSug .gi')].map((b) => b.textContent.trim()));
const sugVisible = () => page.evaluate(() => { const d = document.getElementById('empSug'); return !!d && d.style.display !== 'none' && d.innerHTML.trim() !== ''; });
const state = () => page.evaluate(() => ({ emp: FS.emp, q: FS.empQ, sel: document.getElementById('empSel') ? document.getElementById('empSel').value : null, focused: document.activeElement && document.activeElement.id, caret: document.activeElement && document.activeElement.selectionStart, qlen: document.activeElement && document.activeElement.value.length }));

ok('مربع البحث #empQ موجود تحت تسمية «الموظف» وفوق القائمة', await page.evaluate(() => { const q = document.getElementById('empQ'); const s = document.getElementById('empSel'); return !!q && !!s && q.compareDocumentPosition(s) & 4; }));
await page.fill('#empQ', 'محمد');
let list = await sug();
ok('كتابة «محمد» تظهر قائمة: «موظف جديد» + المطابِق الواحد (الاسم + الشركة + الكود)', list.length === 2 && list[1].includes('محمد أحمد علي') && list[1].includes('شركة النيل للمقاولات') && list[1].includes('A101'), list);
ok('لا اختيار تلقائي: تطابق واحد لا يغيّر FS.emp أثناء الكتابة', (await state()).emp === '');
await page.fill('#empQ', '');
await page.type('#empQ', 'م', { delay: 30 });
list = await sug();
ok('القائمة تتحدث مع كل حرف: «م» تعرض 8 مطابقين + «موظف جديد» (القصّ عند 8)', list.length === 9, list.length);
await page.type('#empQ', 'حم', { delay: 30 });
list = await sug();
ok('إكمال «محم» يبقي المطابِقَين + «موظف جديد» (محمود تحتوي «محم» — مطابقة نص جزئي مثل شاشة الموظفين)', list.length === 3 && list[1].includes('محمد أحمد علي') && list[2].includes('سارة محمود إبراهيم'), list);
await page.evaluate(() => { document.querySelectorAll('#empSug .gi')[1].click(); });
await page.waitForTimeout(150);
let st = await state();
ok('الضغط على مطابِق يختاره (FS.emp + قيمة القائمة) ويبقي النص والتركيز في المربع', st.emp === 'm1' && st.sel === 'm1' && st.q === 'محم' && st.focused === 'empQ', st);
ok('بعد الاختيار: لوحة بيانات الموظف تعرض المختار، والقائمة مخفية', await page.evaluate(() => fctx().e.id === 'm1' && document.getElementById('empSug').style.display === 'none'));
ok('بعد الاختيار: المؤشر في نهاية النص داخل المربع', st.caret === st.qlen && st.qlen === 3, st);
await page.fill('#empQ', 'سارة');
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
st = await state();
ok('Enter يختار أول تطابق ظاهر («سارة»)', st.emp === 'm2' && st.sel === 'm2', st);
await page.fill('#empQ', 'اختبار');
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
st = await state();
ok('Enter مع عدة مطابقين يختار أولهم (أول «موظف اختبار»)', st.emp === 't1', st);
await page.fill('#empQ', 'محمد');
await page.keyboard.press('Escape');
ok('Esc يغلق القائمة ويبقي النص («محمد») بلا اختيار', (await sugVisible()) === false && (await state()).q === 'محمد' && (await state()).emp === 't1');
await page.fill('#empQ', 'zzz');
list = await sug();
ok('بلا مطابقين: القائمة «موظف جديد» فقط في استمارة الدخول', list.length === 1 && list[0].includes('موظف جديد'), list);
await page.evaluate(() => { document.querySelector('#empSug .gi').click(); });
await page.waitForTimeout(150);
st = await state();
ok('الضغط على «موظف جديد» يفتح لوحة الموظف الجديد', st.emp === 'new' && await page.evaluate(() => /موظف جديد غير مسجل/.test(document.getElementById('view').textContent)), st);
await page.fill('#empQ', '');
ok('مسح النص يخفي القائمة وتعود كل الخيارات ظاهرة في القائمة المنسدلة', (await sugVisible()) === false && await page.evaluate(() => [...document.getElementById('empSel').options].filter((o) => !o.hidden).length === 13));
await page.evaluate(() => fsel('form', 'exit'));
await page.waitForTimeout(150);
ok('التبديل لاستمارة الخروج يصفّر النص ويخفي القائمة', (await state()).q === '' && (await sugVisible()) === false);
await page.fill('#empQ', 'محمد');
list = await sug();
ok('في الخروج: القائمة بلا «موظف جديد» (المطابِق فقط)', list.length === 1 && list[0].includes('محمد أحمد علي'), list);
await page.evaluate(() => fsel('form', 'entry'));
await page.waitForTimeout(150);
await page.fill('#empQ', 'سارة');
ok('القائمة المنسدلة ما زالت تُصفَّى (PR 33): «سارة» + المختار الحالي + «موظف جديد» ظاهرون', await page.evaluate(() => { const vis = [...document.getElementById('empSel').options].filter((o) => !o.hidden).map((o) => o.value); return vis.includes('m2') && vis.includes('new') && vis.length === 3; }));
for (const e of errors.filter((e) => !NOISE.test(e))) { fail++; console.log('  ✗ أخطاء JS (قديم)', e); }
await page.close();

/* ---------- شاشة Vue ---------- */
const vue = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_frm','1');localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
await vue.page.evaluate(() => nv('frm'));
await vue.page.waitForSelector('#vue-frm input[placeholder^="ابحث بالاسم"]', { timeout: 8000 });
await vue.page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; FS.emp = ''; FS.empQ = ''; FS.form = 'entry'; save(); }, [EMPS, COMPANIES]);
await vue.page.waitForTimeout(400);
const vsug = () => vue.page.evaluate(() => [...document.querySelectorAll('#vue-frm .gr .gi')].map((b) => b.textContent.trim()));
const vstate = () => vue.page.evaluate(() => ({ emp: FS.emp, q: FS.empQ, focused: document.activeElement && document.activeElement.placeholder && document.activeElement.placeholder.startsWith('ابحث بالاسم') }));
const vinp = '#vue-frm input[placeholder^="ابحث بالاسم"]';
await vue.page.fill(vinp, 'محمد');
list = await vsug();
ok('[Vue] كتابة «محمد» تظهر «موظف جديد» + المطابِق الواحد', list.length === 2 && list[1].includes('محمد أحمد علي'), list);
ok('[Vue] لا اختيار تلقائي أثناء الكتابة', (await vstate()).emp === '');
await vue.page.evaluate(() => { document.querySelectorAll('#vue-frm .gr .gi')[1].click(); });
await vue.page.waitForTimeout(250);
let vst = await vstate();
ok('[Vue] الضغط على مطابِق يختاره ويبقي التركيز في المربع', vst.emp === 'm1' && vst.focused === true, vst);
await vue.page.fill(vinp, 'اختبار');
await vue.page.keyboard.press('Enter');
await vue.page.waitForTimeout(250);
vst = await vstate();
ok('[Vue] Enter يختار أول تطابق', vst.emp === 't1', vst);
await vue.page.fill(vinp, 'محمد');
await vue.page.keyboard.press('Escape');
await vue.page.waitForTimeout(150);
ok('[Vue] Esc يغلق القائمة ويبقي النص', (await vsug()).length === 0 && (await vstate()).q === 'محمد');
for (const e of vue.errors.filter((e) => !NOISE.test(e))) { fail++; console.log('  ✗ أخطاء JS (Vue)', e); }

console.log(`\n=== forms-search: ${pass} نجح / ${fail} فشل ===`);
await browser.close();
process.exit(fail ? 1 : 0);
