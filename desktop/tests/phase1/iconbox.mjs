// اختبار وظيفي (Playwright) لمربع الأيقونات الست القابل للطي في الشريط العلوي.
// الخلفية: الأيقونات الثلاث (جرس/عين/سمة) + القفل + المزامنة + الإصدار
// تُجمع في مربع واحد منطوٍ يتوسع بالماوس، على نمط النافبار (.fxnav).
// التشغيل: node tests/phase1/iconbox.mjs (يُشغَّل ضمن phase1/run.mjs بعد ocr.mjs).
import { chromium, open, PORT, ROOT, CORE } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const NOISE = /ERR_NAME_NOT_RESOLVED|404 \(File not found\)|ERR_FAILED|404 \(Not Found\)|ERR_TUNNEL_CONNECTION_FAILED/; // الأخير: بروكسي الصندوق يمنع خطوط Google (ضجيج بيئي معروف في التشغيل المحلي — في CI تُحمَّل الخطوط)
const browser = await chromium.launch();

// حالة المربع: ترتيب العناصر الست + إخفاؤها + نص التسميات + مواضع العقد المنقولة.
const boxState = (page) => page.evaluate(() => {
  const box = document.querySelector('.fxb');
  if (!box) return null;
  const items = [...box.querySelectorAll('.fxb-it')].map((w) => ({
    k: w.dataset.k,
    hidden: !!w.hidden,
    label: (w.querySelector('.fxb-lb') || {}).textContent || '',
  }));
  const slot = document.querySelector('.fxb-slot');
  const chips = document.getElementById('aman-chips');
  const bell = document.getElementById('bell');
  const mkb = document.getElementById('mkb');
  const thb = document.getElementById('thb');
  const bSync = [...document.querySelectorAll('.fxb-it[data-k="sync"] button')][0];
  return {
    items,
    slotW: slot ? Math.round(slot.getBoundingClientRect().width) : -1,
    boxW: Math.round(box.getBoundingClientRect().width),
    chipsDisplay: chips ? getComputedStyle(chips).display : null,
    sfInAside: !!document.querySelector('aside .sf'),
    bellParent: bell && bell.parentElement ? bell.parentElement.dataset.k || bell.parentElement.tagName : null,
    mkbParent: mkb && mkb.parentElement ? mkb.parentElement.dataset.k || mkb.parentElement.tagName : null,
    thbParent: thb && thb.parentElement ? thb.parentElement.dataset.k || thb.parentElement.tagName : null,
    bellBadge: bell ? bell.querySelector('.dot') ? bell.querySelector('.dot').textContent : '' : null,
    syncBtnText: bSync ? bSync.textContent : null,
    syncLabel: (items.find((i) => i.k === 'sync') || {}).label,
    verLabel: (items.find((i) => i.k === 'ver') || {}).label,
  };
});
const labelStyle = (page) => page.evaluate(() => {
  const lb = document.querySelector('.fxb-it[data-k="bell"] .fxb-lb');
  const box = document.querySelector('.fxb');
  if (!lb || !box) return null;
  const cs = getComputedStyle(lb);
  const b = box.getBoundingClientRect();
  return { position: cs.position, opacity: cs.opacity, width: Math.round(lb.getBoundingClientRect().width), boxW: Math.round(b.width), boxH: Math.round(b.height), boxX: Math.round(b.x) };
});
const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme || '');

// فتح صفحة بسياق مخصص (لمس/ضيق) مع نفس بذرة الجلسة وحقن __core.js.
async function openCustom(browser, { hasTouch = false, width = 1280, height = 800 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'ar-EG', hasTouch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('**/index.html', async (route) => {
    const r = await route.fetch();
    let t = await r.text();
    t = t.replace('<script src="src/ui/aman-ui.js"></script>', '<script src="/__core.js"></script>\n<script src="src/ui/aman-ui.js"></script>');
    route.fulfill({ response: r, body: t });
  });
  await page.route('**/__core.js', (route) => route.fulfill({ contentType: 'text/javascript', body: CORE }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__seeded')) {
      sessionStorage.setItem('__seeded', '1');
      localStorage.setItem('ins_users', JSON.stringify([{ u: 't', n: 'Tester', name: 'Tester', p: 'x', r: 'admin', role: 'admin' }]));
      localStorage.setItem('ins_ui_prefs', JSON.stringify({ dash: { summary: false } }));
      sessionStorage.setItem('ins_sess', 't');
    }
  });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}

{
  // ---------- 1) التركيب: 6 عناصر بالترتيب، والعقد منقولة لا معاد رسمها ----------
  const { page, errors } = await open(browser, { prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  await page.waitForSelector('.fxb', { timeout: 8000 });
  const st = await boxState(page);
  ok('المربع موجود في الشريط العلوي (6 عناصر بالترتيب: جرس، عين، سمة، قفل، مزامنة، إصدار)', st && st.items.map((i) => i.k).join(',') === 'bell,mkb,thb,lock,sync,ver', st && st.items.map((i) => i.k));
  ok('العقد الثلاث منقولة داخل المربع (الجرس والعين والسمة آباؤهم أغلفة المربع)', st.bellParent === 'bell' && st.mkbParent === 'mkb' && st.thbParent === 'thb', [st.bellParent, st.mkbParent, st.thbParent]);
  ok('الحاوية القديمة #aman-chips مخفية (بلا تكرار) وتذييل الإصدار خرج من الشريط الجانبي', st.chipsDisplay === 'none' && st.sfInAside === false, [st.chipsDisplay, st.sfInAside]);
  ok('تسمية الإصدار هي نص العقدة نفسها بلا رقم ثابت (في بيئة الاختبار بلا محدِّث: «Aman System · الإصدار»)', st.verLabel === 'Aman System · الإصدار', st.verLabel);
  // شارة الإصدار: رقم البناء الحقيقي من window.amanUpdate.version + الضغطة تفتح التحديثات (15.11.1).
  await page.evaluate(() => { window.amanUpdate = { version: '15.11.1', open: () => { window.__verOpened = true; }, check: () => { window.__verChecked = true; } }; });
  await page.waitForFunction(() => { const it = document.querySelector('.fxb-it[data-k="ver"] .fxb-lb'); return it && it.textContent === 'Aman System · الإصدار 15.11.1'; }, { timeout: 8000 });
  const ver = await page.evaluate(() => {
    const it = document.querySelector('.fxb-it[data-k="ver"]');
    return { label: (it.querySelector('.fxb-lb') || {}).textContent || '', ic: (it.querySelector('.fxb-ic') || {}).textContent || '' };
  });
  ok('شارة الإصدار تعرض رقم البناء الحقيقي (دائرة + تسمية: 15.11.1)', ver.label === 'Aman System · الإصدار 15.11.1' && ver.ic === '15.11.1', ver);
  await page.click('.fxb-it[data-k="ver"]');
  const opened = await page.evaluate(() => window.__verOpened === true);
  ok('الضغطة على شارة الإصدار تفتح نافذة التحديثات', opened === true, opened);
  ok('في بيئة الاختبار (بلا PIN وبلا سحابة): القفل والمزامنة مخفيان بلا فراغ، والأربعة الباقية ظاهرة', st.items.find((i) => i.k === 'lock').hidden === true && st.items.find((i) => i.k === 'sync').hidden === true && ['bell', 'mkb', 'thb', 'ver'].every((k) => st.items.find((i) => i.k === k).hidden === false), st.items);
  ok('عرض الفتحة يساوي عرض المربع منطوياً (بلا فراغ زائد)', st.slotW > 0 && Math.abs(st.slotW - st.boxW) <= 2, [st.slotW, st.boxW]);

  // ---------- 2) أبعاد ثابتة بالماوس: التسمية تلميح فوقي لا يحرّك المربع (15.11.31) ----------
  const before = await labelStyle(page);
  ok('بلا مرور: التسمية تلميح فوقي شفاف (absolute وopacity:0)', before && before.position === 'absolute' && before.opacity === '0', before);
  await page.hover('.fxb-it[data-k="bell"]');
  await page.waitForTimeout(700);
  const during = await labelStyle(page);
  ok('عند مرور الماوس على الأيقونة: التلميح يظهر (opacity:1)', during && during.opacity === '1', during);
  ok('عند مرور الماوس: أبعاد وموضع المربع ثابتة بلا اهتزاز', during && before && during.boxW === before.boxW && during.boxH === before.boxH && during.boxX === before.boxX, [before, during]);
  await page.mouse.move(10, 700);
  await page.waitForTimeout(700);
  const after = await labelStyle(page);
  ok('بعد مغادرة الماوس: التلميح يعود شفافاً والأبعاد ثابتة', after && after.opacity === '0' && after.boxW === before.boxW && after.boxX === before.boxX, after);

  // ---------- 3) المعالجات تعمل بعد النقل: الجرس والسمة ----------
  // نقرة الجرس تمر عبر bellM() ثم host.toggleBell الحقيقي (Vue) فيفتح القائمة —
  // لا عبر عدّاد __calls (ذاك لمسار اختصار Alt+B في shortcuts.js فقط).
  await page.click('#bell');
  await page.waitForSelector('.at-bellwrap', { timeout: 5000 });
  const bellPos = await page.evaluate(() => {
    const b = document.getElementById('bell').getBoundingClientRect();
    const w = document.querySelector('.at-bellwrap').getBoundingClientRect();
    return { bellBottom: Math.round(b.bottom), wrapTop: Math.round(w.top) };
  });
  ok('نقرة الجرس بعد نقله تفتح قائمة التنبيهات (Vue) تحت مكانه الجديد', Math.abs(bellPos.wrapTop - (bellPos.bellBottom + 8)) <= 1, bellPos);
  await page.keyboard.press('Escape');
  const th1 = await themeOf(page);
  await page.click('#thb');
  const th2 = await themeOf(page);
  ok('نقرة السمة بعد نقلها تقلب السمة فعلاً', th1 !== th2, [th1, th2]);
  await page.click('#thb');
  ok('بدون أخطاء JS (ديسكتوب)', errors.filter((e) => !NOISE.test(e)).length === 0, errors.filter((e) => !NOISE.test(e)));
  await page.close();

  // ---------- 4) مفتاح الإيقاف ins_iconbox=0 يعيد الوضع القديم ----------
  const p2 = await open(browser, { prelude: "localStorage.setItem('ins_ui_prefs', JSON.stringify({dash:{summary:false}}))" });
  await p2.page.waitForSelector('.fxb', { timeout: 8000 });
  await p2.page.evaluate(() => localStorage.setItem('ins_iconbox', '0'));
  await p2.page.reload({ waitUntil: 'load' });
  await p2.page.waitForTimeout(400);
  const off = await p2.page.evaluate(() => ({
    box: !!document.querySelector('.fxb'),
    bellParent: (() => { const b = document.getElementById('bell'); return b && b.parentElement ? b.parentElement.tagName : null; })(),
    sfInAside: !!document.querySelector('aside .sf'),
    chipsDisplay: (() => { const c = document.getElementById('aman-chips'); return c ? getComputedStyle(c).display : null; })(),
  }));
  ok('مع ins_iconbox=0: لا مربع، والجرس يعود ابناً مباشراً للهيدر', off.box === false && off.bellParent === 'HEADER', off);
  ok('مع ins_iconbox=0: الإصدار يعود لتذييل الشريط الجانبي والحاوية القديمة ظاهرة', off.sfInAside === true && off.chipsDisplay !== 'none', off);
  ok('بدون أخطاء JS (مفتاح الإيقاف)', p2.errors.filter((e) => !NOISE.test(e)).length === 0, p2.errors.filter((e) => !NOISE.test(e)));
  await p2.page.close();

  // ---------- 5) اللمس: النقرة الأولى تفتح والثانية تفعّل ----------
  const t = await openCustom(browser, { hasTouch: true });
  await t.page.waitForSelector('.fxb', { timeout: 8000 });
  const tth1 = await themeOf(t.page);
  await t.page.tap('#thb');
  await t.page.waitForTimeout(300);
  const tOpen = await t.page.evaluate(() => document.querySelector('.fxb').classList.contains('open'));
  const tth2 = await themeOf(t.page);
  ok('لمس: النقرة الأولى على السمة تفتح المربع ولا تقلب السمة', tOpen === true && tth1 === tth2, [tOpen, tth1, tth2]);
  await t.page.tap('#thb');
  await t.page.waitForTimeout(300);
  const tth3 = await themeOf(t.page);
  ok('لمس: النقرة الثانية تقلب السمة فعلاً', tth3 !== tth1, [tth1, tth3]);
  ok('بدون أخطاء JS (لمس)', t.errors.filter((e) => !NOISE.test(e)).length === 0, t.errors.filter((e) => !NOISE.test(e)));
  await t.ctx.close();

  // ---------- 6) الشاشات الضيقة: صف كامل والتسميات ظاهرة ----------
  const n = await openCustom(browser, { width: 500, height: 800 });
  await n.page.waitForSelector('.fxb', { timeout: 8000 });
  const narrow = await n.page.evaluate(() => {
    const box = document.querySelector('.fxb');
    const lb = document.querySelector('.fxb-it[data-k="bell"] .fxb-lb');
    const cs = getComputedStyle(box);
    const lcs = getComputedStyle(lb);
    return { position: cs.position, opacity: lcs.opacity, labelW: Math.round(lb.getBoundingClientRect().width) };
  });
  ok('ضيق (500px): المربع static والتسمية ظاهرة دائماً', narrow.position === 'static' && narrow.opacity === '1' && narrow.labelW > 0, narrow);
  ok('بدون أخطاء JS (ضيق)', n.errors.filter((e) => !NOISE.test(e)).length === 0, n.errors.filter((e) => !NOISE.test(e)));
  await n.ctx.close();
}

console.log(`\n=== iconbox: ${pass} نجح / ${fail} فشل ===`);
await browser.close();
process.exit(fail ? 1 : 0);
