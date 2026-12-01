// اختبار وظيفي (Playwright) للتنقل بالأسهم بين خلايا الجداول والاختصارات
// المخصصة — PR-B (الموجة 3 §5.5: جدول Excel بالأسهم على شاشة rec أولاً،
// واختصارات يختارها المستخدم من الإعدادات).
// التشغيل: node tests/phase1/keyboard.mjs (يُشغَّل ضمن phase1/run.mjs
// بعد forms-search.mjs؛ ويحتاج الواجهة المبنية src/ui لحصة Vue).
import { chromium, open, PORT, ROOT } from './lib.mjs';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const NOISE = /ERR_NAME_NOT_RESOLVED|404 \(File not found\)|ERR_FAILED|404 \(Not Found\)/;
const browser = await chromium.launch();

const COMPANIES = [{ id: 'c1', name: 'شركة النيل للمقاولات', no: '123456789', addr: 'الإسكندرية - سموحة - شارع النصر' }];
const EMPS = [
  { id: 'm1', name: 'محمد أحمد علي', cid: 'c1', code: 'A101', insno: '111111111', nid: '29901011234567', job: 'محاسب', nat: 'مصري', qual: 'بكالوريوس تجارة', sector: 'خاص', subcode: '101', ptype: 'دائمة', wage: 5000, start: '2026-01-01', end: '', rtype: '', status: 'active', phone: '01000000000', addr_b: '12', addr_s: 'شارع النصر', addr_v: 'سموحة', addr_d: 'سيدي جابر', addr_g: 'الإسكندرية' },
  { id: 'm2', name: 'سارة محمود إبراهيم', cid: 'c1', code: 'A102', insno: '222222222', nid: '28805051234567', job: 'سكرتيرة', nat: 'مصرية', qual: 'دبلوم تجارة', sector: 'خاص', subcode: '102', ptype: 'مؤقتة', wage: 3500, start: '2026-01-15', end: '', rtype: '', status: 'active', phone: '01000000001', addr_b: '5', addr_s: 'شارع الجمهورية', addr_v: '', addr_d: 'المنشية', addr_g: 'الإسكندرية' }
];
// كشف شهر 2026-10: سارة بلا خصم (nod) + اسم غريب بخصم (unk)؛ ومحمد مفقود
// من الكشف (missing) — 3 بنود في تصنيف «كل الملاحظات» الافتراضي.
const SHEET = { id: 'p1', cid: '', lbl: 'كشف أكتوبر', month: '2026-10', file: 'oct.xlsx', at: '2026-10-31', rows: [
  { code: 'A102', name: 'سارة محمود إبراهيم', nid: '28805051234567', wage: 3500, ded: 0 },
  { code: '', name: 'اسم غريب تماماً', nid: '', wage: 2000, ded: 100 }
] };

const seedRec = (page) => page.evaluate(([emps, comps, sheet]) => {
  S.emps = emps; S.companies = comps; S.pay = [sheet];
  openRec('2026-10');
}, [EMPS, COMPANIES, SHEET]);

// موضع الخلية المركّزة داخل أول جدول data-gridnav: {row, col} أو وصف الفشل.
const pos = (page) => page.evaluate(() => {
  const a = document.activeElement;
  const g = document.querySelector('#view [data-gridnav]');
  if (!g) return { grid: false };
  if (!a || a === document.body) return { focused: a ? a.tagName : 'none' };
  const rows = [...g.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td, th')]);
  for (let r = 0; r < rows.length; r++) { const c = rows[r].indexOf(a); if (c >= 0) return { row: r, col: c }; }
  return { focused: a.tagName, cell: false };
});
const focusCell = (page, r, c) => page.evaluate(([r, c]) => {
  const g = document.querySelector('#view [data-gridnav]');
  const rows = [...g.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td, th')]);
  // خلية td بلا tabindex غير قابلة للتركيز أصلاً؛ والمعالج الحقيقي يضع
  // tabindex=0 عليها (التركيز الدائري) قبل focus() — نحاكي ذلك هنا.
  rows[r][c].tabIndex = 0;
  rows[r][c].focus();
  return rows.length + 'x' + rows[0].length;
}, [r, c]);
const gridSize = (page) => page.evaluate(() => {
  const g = document.querySelector('#view [data-gridnav]');
  if (!g) return null;
  const rows = [...g.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td, th')]);
  return { rows: rows.length, cols: rows[0].length };
});

const waitGrid = (page, n) => page.waitForFunction((n) => {
  const g = document.querySelector('#view [data-gridnav]');
  return g && g.querySelectorAll('tr').length >= n;
}, n, { timeout: 8000 });

// في RTL: اليمين = العمود السابق في DOM، واليسار = التالي.
async function tableArrowChecks(page, label, rows, cols) {
  const size = await gridSize(page);
  ok(label + `: جدول شبكي (${rows} صفوف × ${cols} أعمدة: ترويسة + بنود)`, size && size.rows === rows && size.cols === cols, size);
  await focusCell(page, 1, 2);
  ok(label + ': التركيز على خلية (1،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowDown');
  ok(label + ': السهم الأسفل ينزل صفاً في نفس العمود (2،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 2, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowUp');
  ok(label + ': السهم الأعلى يصعد صفاً (1،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowRight');
  ok(label + ': السهم الأيمن في RTL يذهب للعمود السابق (1،1)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 1 }), await pos(page));
  await page.keyboard.press('ArrowLeft');
  ok(label + ': السهم الأيسر في RTL يذهب للعمود التالي (1،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 2 }), await pos(page));
  await page.keyboard.press('Enter');
  ok(label + ': Enter ينزل للصف التالي في نفس العمود (2،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 2, col: 2 }), await pos(page));
  await page.keyboard.press('Enter');
  ok(label + ': Enter في آخر صف لا يتحرك ولا يكسر شيئاً', JSON.stringify(await pos(page)) === JSON.stringify({ row: 2, col: 2 }), await pos(page));
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector('#view [data-gridnav]').focus(); });
  await page.keyboard.press('ArrowDown');
  ok(label + ': دخول Tab للجدول ثم سهم يضع التركيز على أول خلية (0،0)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 0, col: 0 }), await pos(page));
}

const REQS = [
  { id: 'q1', name: 'أحمد محمد حسن', code: 'R1', job: 'عامل', hdate: '2026-01-05', cname: 'شركة النيل للمقاولات', cid: 'c1', status: 'قيد الانتظار' },
  { id: 'q2', name: 'منى علي أحمد', code: 'R2', job: 'محاسبة', hdate: '2026-02-01', cname: '', cid: '', status: 'معتمد' }
];
const LOGS = [
  { t: Date.now(), a: 'إضافة موظف', d: 'أضيفت سارة محمود إبراهيم', u: 'Tester' },
  { t: Date.now() - 60000, a: 'حذف طلب', d: 'حُذف طلب دخول', u: 'Tester' }
];
const fid = (page) => page.evaluate(() => document.activeElement && document.activeElement.id);

// في RTL: اليمين = العمود السابق في DOM، واليسار = التالي.
async function arrowChecks(page, label) {
  const size = await gridSize(page);
  ok(label + ': جدول المطابقة شبكي (4 صفوف × 10 أعمدة: ترويسة + 3 بنود)', size && size.rows === 4 && size.cols === 10, size);
  await focusCell(page, 1, 2);
  ok(label + ': التركيز على خلية (1،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowRight');
  ok(label + ': السهم الأيمن في RTL يذهب للعمود السابق (1،1)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 1 }), await pos(page));
  await page.keyboard.press('ArrowLeft');
  ok(label + ': السهم الأيسر في RTL يذهب للعمود التالي (1،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowDown');
  ok(label + ': السهم الأسفل ينزل صفاً في نفس العمود (2،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 2, col: 2 }), await pos(page));
  await page.keyboard.press('Enter');
  ok(label + ': Enter ينزل للصف التالي في نفس العمود (3،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 3, col: 2 }), await pos(page));
  await page.keyboard.press('ArrowUp');
  ok(label + ': السهم الأعلى يصعد صفاً (2،2)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 2, col: 2 }), await pos(page));
  await focusCell(page, 1, 0);
  await page.keyboard.press('ArrowRight');
  ok(label + ': عند الحافة اليمنى (عمود 0 في RTL) لا يتحرك ولا يكسر شيئاً', JSON.stringify(await pos(page)) === JSON.stringify({ row: 1, col: 0 }), await pos(page));
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector('#view [data-gridnav]').focus(); });
  await page.keyboard.press('ArrowDown');
  ok(label + ': دخول Tab للجدول ثم سهم يضع التركيز على أول خلية (0،0)', JSON.stringify(await pos(page)) === JSON.stringify({ row: 0, col: 0 }), await pos(page));
  const roving = await page.evaluate(() => {
    const g = document.querySelector('#view [data-gridnav]');
    const cells = [...g.querySelectorAll('td, th')];
    return { zero: cells.filter((c) => c.tabIndex === 0).length, minus: cells.filter((c) => c.tabIndex === -1).length, total: cells.length };
  });
  ok(label + ': التركيز الدائري — خلية واحدة tabindex=0 والباقي -1', roving.zero === 1 && roving.minus === roving.total - 1, roving);
}

/* ---------- 1) الشاشة القديمة R.rec ---------- */
console.log('\n[1] الأسهم في جدول المطابقة — الشاشة القديمة');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  await seedRec(page);
  await page.waitForSelector('#view table[data-gridnav]', { timeout: 8000 });
  await arrowChecks(page, 'قديم');
  ok('قديم: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 2) شاشة Vue RecPage.vue ---------- */
console.log('\n[2] الأسهم في جدول المطابقة — شاشة Vue');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}})); localStorage.setItem('ins_ui_rec','1')" });
  await seedRec(page);
  await page.waitForSelector('#vue-rec table[data-gridnav]', { timeout: 8000 });
  await arrowChecks(page, 'Vue');
  ok('Vue: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 3) اختصار مخصص من الإعدادات ينفذ إجراءه ---------- */
console.log('\n[3] اختصارات مخصصة (ins_shortcuts)');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  const saved = await page.evaluate(() => AmanCore.customShortcuts.saveCustomShortcuts([{ combo: 'Ctrl+Shift+KeyA', action: 'go:cars' }]));
  ok('حفظ ربطة Ctrl+Shift+A ← الانتقال للسيارات', saved.length === 1 && saved[0].combo === 'Ctrl+Shift+KeyA', saved);
  await page.evaluate(() => nv('dash'));
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+Shift+a');
  await page.waitForTimeout(300);
  const cur1 = await page.evaluate(() => cur);
  ok('الضغط على الاختصار ينفذ الإجراء (الانتقال لشاشة السيارات)', cur1 === 'cars', cur1);
  // لا يعمل أثناء الكتابة داخل حقل.
  await page.evaluate(() => nv('emp'));
  await page.waitForTimeout(200);
  await page.evaluate(() => { const q = [...document.querySelectorAll('#view input')].find((i) => /بحث/.test(i.placeholder || '')); if (q) q.focus(); });
  await page.keyboard.press('Control+Shift+a');
  await page.waitForTimeout(200);
  const cur2 = await page.evaluate(() => cur);
  ok('الاختصار لا يعمل أثناء الكتابة داخل حقل بحث', cur2 === 'emp', cur2);
  // تعارضات تُرفض عند الحفظ، والتكرار يُرفض، والحذف وإعادة التعيين يعملان.
  const api = await page.evaluate(() => {
    const CS = AmanCore.customShortcuts;
    return {
      ctrlK: CS.addBinding('Ctrl+KeyK', 'go:emp'),
      ctrlW: CS.addBinding('Ctrl+KeyW', 'go:emp'),
      noMod: CS.addBinding('KeyA', 'go:emp'),
      dup: CS.addBinding('Ctrl+Shift+KeyA', 'go:emp'),
      afterDel: CS.removeBinding('Ctrl+Shift+KeyA'),
      afterReset: CS.resetCustomShortcuts(),
      stored: localStorage.getItem('ins_shortcuts')
    };
  });
  ok('Ctrl+K (مدمج) يُرفض', api.ctrlK.ok === false && /محجوز/.test(api.ctrlK.error || ''), api.ctrlK);
  ok('Ctrl+W (متصفح) يُرفض', api.ctrlW.ok === false, api.ctrlW);
  ok('حرف بلا Ctrl/Alt يُرفض', api.noMod.ok === false, api.noMod);
  ok('تكرار الاختصار نفسه يُرفض', api.dup.ok === false, api.dup);
  ok('الحذف يفرغ القائمة وإعادة التعيين تترك التخزين []', api.afterDel.length === 0 && api.stored === '[]', api);
  ok('مخصص: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 4) أسهم DataTable في شاشة الموظفين Vue (الغلاف يحمل السمة لا المكوّن) ---------- */
console.log('\n[4] الأسهم في جدول الموظفين — شاشة Vue (DataTable)');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; }, [EMPS, COMPANIES]);
  await page.evaluate(() => nv('emp'));
  await waitGrid(page, 3);
  const wrap = await page.evaluate(() => {
    const g = document.querySelector('#view [data-gridnav]');
    return { tag: g.tagName, hasTable: !!g.querySelector('table'), dtHasAttr: !!document.querySelector('#vue-emp DataTable, #vue-emp .p-datatable[data-gridnav]') };
  });
  ok('Vue Emp: الغلاف div يحمل data-gridnav ويحوي الجدول، والمكوّن نفسه بلا سمة', wrap.tag === 'DIV' && wrap.hasTable && !wrap.dtHasAttr, wrap);
  await tableArrowChecks(page, 'Vue Emp', 3, 10);
  ok('Vue Emp: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 5) أسهم DataTable في طلبات الدخول (قائمة) والتقارير المالية والسجل ---------- */
console.log('\n[5] الأسهم في جداول DataTable — طلبات الدخول والمالية والسجل');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false},view:{req:'list'}})); localStorage.setItem('ins_ui_req','1')" });
  await page.evaluate(([emps, comps, reqs]) => { S.emps = emps; S.companies = comps; S.reqs = reqs; }, [EMPS, COMPANIES, REQS]);
  await page.evaluate(() => nv('req'));
  await waitGrid(page, 3);
  await tableArrowChecks(page, 'Vue Req', 3, 8);
  ok('Vue Req: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}})); localStorage.setItem('ins_ui_fin','1')" });
  await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; }, [EMPS, COMPANIES]);
  await page.evaluate(() => nv('fin'));
  await waitGrid(page, 3);
  await tableArrowChecks(page, 'Vue Fin', 3, 8);
  ok('Vue Fin: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}})); localStorage.setItem('ins_ui_log','1')" });
  await page.evaluate(([logs]) => { S.log = logs; }, [LOGS]);
  await page.evaluate(() => nv('log'));
  await waitGrid(page, 3);
  await tableArrowChecks(page, 'Vue Log', 3, 4);
  ok('Vue Log: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 6) الأسهم وEnter بين حقول نموذج تعديل موظف — شاشة Vue (EmpForm) ---------- */
console.log('\n[6] الأسهم وEnter بين حقول نموذج تعديل موظف — شاشة Vue');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; }, [EMPS, COMPANIES]);
  await page.waitForFunction(() => window.AmanUI && window.AmanUI.hostReady && window.AmanUI.hostReady(), null, { timeout: 8000 });
  await page.evaluate(() => editE(''));
  await page.waitForSelector('.ef-ov #f_name', { timeout: 8000 });
  ok('Vue EmpForm: جسم النموذج يحمل data-formnav', await page.evaluate(() => !!document.querySelector('.ef-ov [data-formnav]')));
  await page.evaluate(() => document.getElementById('f_name').focus());
  ok('Vue EmpForm: التركيز على حقل الاسم', (await fid(page)) === 'f_name', await fid(page));
  await page.keyboard.press('ArrowDown');
  ok('Vue EmpForm: السهم الأسفل من الاسم ينقل للرقم القومي', (await fid(page)) === 'f_nid', await fid(page));
  await page.keyboard.press('Enter');
  ok('Vue EmpForm: Enter من الرقم القومي ينقل للرقم التأميني', (await fid(page)) === 'f_insno', await fid(page));
  await page.keyboard.press('ArrowDown');
  ok('Vue EmpForm: السهم الأسفل من الرقم التأميني ينقل للكود', (await fid(page)) === 'f_code', await fid(page));
  await page.keyboard.press('ArrowDown');
  ok('Vue EmpForm: السهم الأسفل من الكود يتخطى قائمة الشركة ويصل للوظيفة', (await fid(page)) === 'f_job', await fid(page));
  await page.keyboard.press('ArrowUp');
  ok('Vue EmpForm: السهم الأعلى من الوظيفة يعود للكود', (await fid(page)) === 'f_code', await fid(page));
  await page.evaluate(() => document.getElementById('f_addr_g').focus());
  ok('Vue EmpForm: التركيز على آخر حقل (المحافظة)', (await fid(page)) === 'f_addr_g', await fid(page));
  await page.keyboard.press('Enter');
  ok('Vue EmpForm: Enter في آخر حقل لا يحفظ ولا ينقل (النموذج ما زال مفتوحاً وعدد الموظفين كما هو)', (await fid(page)) === 'f_addr_g' && await page.evaluate(() => !!document.querySelector('.ef-ov') && S.emps.length === 2), await fid(page));
  await page.evaluate(() => document.getElementById('f_name').focus());
  await page.keyboard.type('محمد');
  await page.waitForSelector('.ef-ov .ef-sg', { timeout: 5000 });
  await page.keyboard.press('ArrowDown');
  ok('Vue EmpForm: مع فتح قائمة الإكمال السهم الأسفل يبقى في حقل الاسم (لـ onNameKey)', (await fid(page)) === 'f_name', await fid(page));
  ok('Vue EmpForm: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

/* ---------- 7) الأسهم وEnter بين حقول نموذج تعديل موظف — الشكل القديم ---------- */
console.log('\n[7] الأسهم وEnter بين حقول نموذج تعديل موظف — الشكل القديم');
{
  const { page, errors } = await open(browser, { core: true, prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}})); localStorage.setItem('ins_ui_form','0')" });
  await page.evaluate(([emps, comps]) => { S.emps = emps; S.companies = comps; }, [EMPS, COMPANIES]);
  await page.evaluate(() => editE('m1'));
  await page.waitForSelector('.mb .fg[data-formnav] #f_name', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('f_name').focus());
  ok('قديم EmpForm: التركيز على حقل الاسم', (await fid(page)) === 'f_name', await fid(page));
  await page.keyboard.press('ArrowDown');
  ok('قديم EmpForm: السهم الأسفل من الاسم ينقل للكود', (await fid(page)) === 'f_code', await fid(page));
  await page.keyboard.press('Enter');
  ok('قديم EmpForm: Enter من الكود يتخطى قائمة الشركة ويصل للرقم التأميني', (await fid(page)) === 'f_insno', await fid(page));
  await page.keyboard.press('ArrowUp');
  ok('قديم EmpForm: السهم الأعلى من الرقم التأميني يعود للكود', (await fid(page)) === 'f_code', await fid(page));
  await page.evaluate(() => { const el = document.getElementById('f_code'); el.setSelectionRange(2, 2); });
  await page.keyboard.press('ArrowLeft');
  ok('قديم EmpForm: السهم الأيسر وسط الحقل لا ينقل (يحرك المؤشر فقط)', (await fid(page)) === 'f_code', await fid(page));
  await page.evaluate(() => { const el = document.getElementById('f_code'); el.setSelectionRange(el.value.length, el.value.length); });
  await page.keyboard.press('ArrowLeft');
  ok('قديم EmpForm: السهم الأيسر عند حافة المؤشر (RTL) ينقل للحقل التالي', (await fid(page)) === 'f_insno', await fid(page));
  await page.evaluate(() => document.getElementById('f_addr_g').focus());
  ok('قديم EmpForm: التركيز على آخر حقل (المحافظة)', (await fid(page)) === 'f_addr_g', await fid(page));
  await page.keyboard.press('Enter');
  ok('قديم EmpForm: Enter في آخر حقل لا يحفظ (النافذة ما زالت مفتوحة وعدد الموظفين كما هو)', (await fid(page)) === 'f_addr_g' && await page.evaluate(() => !!document.querySelector('.mb') && S.emps.length === 2), await fid(page));
  await page.keyboard.press('ArrowDown');
  ok('قديم EmpForm: السهم الأسفل في آخر حقل لا ينقل', (await fid(page)) === 'f_addr_g', await fid(page));
  ok('قديم EmpForm: بدون أخطاء JS', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();
}

console.log(`\n=== ${pass} نجح / ${fail} فشل ===`);
await browser.close();
process.exit(fail ? 1 : 0);
