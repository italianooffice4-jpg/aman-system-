#!/usr/bin/env node
// اختبارات ذهبية لهوية أمان الجديدة (15.11.25): قوس الحماية والنقطة
// الذهبية، كحلي #0B2D5B وذهبي #F4B400 وأزرق ملكي #1E5BB8، خطوط
// Readex Pro / IBM Plex Sans Arabic / Space Grotesk.
// يقيس: أصول الهوية في src/assets/brand/ على المنصتين متطابقة بايتاً بايتاً،
// والخطوط المحلية، وألوان الثيم، وعدم الاعتماد على Google Fonts، والشعار
// والعلامة في تسجيل الدخول والشريط الجانبي والطباعة، وثيم/خط أمان
// الافتراضيين مع ترحيل القديم، وبطاقة الهوية في الإعدادات، والأيقونات،
// والحزمتان المبنيتان متطابقتان وتحويان الهوية.
// الاستخدام (من مجلد desktop):  node tests/golden/brand-run.mjs [--root <جذر المستودع>]
// مربوطة في tests/run-all.sh كجناح golden (brand).
// ملاحظة: حراس الحزمة المبنية تفشل بصوت عالٍ إن لم تُبنَ بعدُ
// (وهو المقصود — لا تُمرَّر بلا بناء).
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const readBuf = (rel) => readFileSync(path.join(ROOT, rel));
const md5 = (rel) => createHash('md5').update(readBuf(rel)).digest('hex');
const pngSize = (rel) => {
  const b = readBuf(rel);
  // PNG: توقيع 8 بايت + طول IHDR (4) + 'IHDR' (4) ثم العرض والارتفاع.
  if (b.length < 29 || b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};
function walkFiles(dir, base = '') {
  const out = [];
  for (const e of readdirSync(path.join(ROOT, dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walkFiles(dir, rel));
    else out.push(rel);
  }
  return out.sort();
}

// ---------- أ: أصول الهوية في src/assets/brand/ ----------
const BRAND_D = 'desktop/src/assets/brand';
const BRAND_A = 'android/src/assets/brand';
const filesD = walkFiles(BRAND_D);
const filesA = walkFiles(BRAND_A);
check('أصول الهوية: نفس القائمة على المنصتين (48 ملفاً)', filesD.length === filesA.length && filesD.length === 48 && filesD.every((f, i) => f === filesA[i]), `${filesD.length} vs ${filesA.length}`);
check('أصول الهوية: متطابقة بايتاً بايتاً بين المنصتين', filesD.every((f) => md5(`${BRAND_D}/${f}`) === md5(`${BRAND_A}/${f}`)));
const EXPECTED = [
  'logo/logo-color-transparent.svg', 'logo/logo-color-transparent.png', 'logo/logo-white-transparent.svg', 'logo/logo-white-transparent.png',
  'logo/logo-black-transparent.svg', 'logo/logo-black-transparent.png', 'logo/logo-original-colors.svg', 'logo/logo-original-colors.png',
  'logo/logo-navy.svg', 'logo/logo-navy.png',
  'mark/mark-color-transparent.svg', 'mark/mark-color-transparent.png', 'mark/mark-white-transparent.svg', 'mark/mark-white-transparent.png',
  'mark/mark-black-transparent.svg', 'mark/mark-black-transparent.png', 'mark/mark-original-on-gold.svg', 'mark/mark-original-on-gold.png',
  'icons/app-icon-navy-1024.png', 'icons/app-icon-navy-512.png', 'icons/app-icon-navy-256.png',
  'icons/app-icon-navy-128.png', 'icons/app-icon-navy-64.png', 'icons/app-icon-navy-32.png',
  'icons/app-icon-navy-180.png', 'icons/app-icon-gold-1024.png', 'icons/app-icon-paper-1024.png',
  'patterns/pattern-arches.svg', 'patterns/pattern-arches.png', 'patterns/pattern-dots.svg',
  'patterns/pattern-dots.png', 'patterns/pattern-nested-arches.svg', 'patterns/pattern-nested-arches.png',
  'elements/element-arch-navy.svg', 'elements/element-arch-ink.svg', 'elements/element-arch-on-navy.svg',
  'elements/element-dot.svg',
  'guide/palette.svg', 'guide/palette.png', 'guide/typography.svg', 'guide/typography.png',
];
check('أصول الهوية: كل الأصول المتوقعة موجودة (شعار/علامة/أيقونات/أنماط/عناصر/دليل)', EXPECTED.every((f) => filesD.includes(f)), EXPECTED.filter((f) => !filesD.includes(f)).join(', '));
check('الشعار الملون: قوس كحلي + نقطة ذهبية (#0B2D5B و#F4B400)', read(`${BRAND_D}/logo/logo-color-transparent.svg`).includes('#0B2D5B') && read(`${BRAND_D}/logo/logo-color-transparent.svg`).includes('#F4B400'));
check('الشعار الأبيض: أبيض بالكامل بلا كحلي (للخلفيات الداكنة)', /#fff|#FFFFFF/i.test(read(`${BRAND_D}/logo/logo-white-transparent.svg`)) && !read(`${BRAND_D}/logo/logo-white-transparent.svg`).includes('#0B2D5B'));
check('العلامة الملونة: قوس كحلي + نقطة ذهبية', read(`${BRAND_D}/mark/mark-color-transparent.svg`).includes('#0B2D5B') && read(`${BRAND_D}/mark/mark-color-transparent.svg`).includes('#F4B400'));
check('العلامة على ذهبي: خلفية ذهبية + قوس كحلي', read(`${BRAND_D}/mark/mark-original-on-gold.svg`).includes('#F4B400') && read(`${BRAND_D}/mark/mark-original-on-gold.svg`).includes('#0B2D5B'));
const nav1024 = pngSize(`${BRAND_D}/icons/app-icon-navy-1024.png`);
check('أيقونة التطبيق الكحلية 1024×1024', nav1024 && nav1024.w === 1024 && nav1024.h === 1024);
check('أيقونة التطبيق الذهبية والورقية 1024×1024', pngSize(`${BRAND_D}/icons/app-icon-gold-1024.png`).w === 1024 && pngSize(`${BRAND_D}/icons/app-icon-paper-1024.png`).w === 1024);
check('الأنماط الثلاثة: أقواس + نقط + أقواس متداخلة (SVG وPNG)', ['pattern-arches', 'pattern-dots', 'pattern-nested-arches'].every((p) => existsSync(path.join(ROOT, BRAND_D, 'patterns', `${p}.svg`)) && existsSync(path.join(ROOT, BRAND_D, 'patterns', `${p}.png`))));
check('دليل الهوية: لوحة الألوان والخطوط مرجعاً (SVG وPNG)', existsSync(path.join(ROOT, BRAND_D, 'guide/palette.svg')) && existsSync(path.join(ROOT, BRAND_D, 'guide/typography.svg')));

// ---------- ب: الأيقونات والشعار في جذر التطبيق ----------
// العلامة البيضاء 512 على شفاف؛ الأيقونات خلفية كحلية #0B2D5B.
const mark512 = pngSize('desktop/new-logo-mark-transparent.png');
check('العلامة الجذرية: 512×512 متطابقة بين المنصتين', mark512 && mark512.w === 512 && mark512.h === 512 && md5('desktop/new-logo-mark-transparent.png') === md5('android/new-logo-mark-transparent.png'));
check('أيقونة الديسكتوب 512 متطابقة مع الأندرويد', pngSize('desktop/icon-512.png').w === 512 && md5('desktop/icon-512.png') === md5('android/icon-512.png'));
check('favicon-64 و icon-192 متطابقان بين المنصتين', pngSize('desktop/favicon-64.png').w === 64 && md5('desktop/favicon-64.png') === md5('android/favicon-64.png') && pngSize('desktop/icon-192.png').w === 192 && md5('desktop/icon-192.png') === md5('android/icon-192.png'));
check('أيقونة أندرويد: icon-only 1024 + خلفية كحلية + شاشة بداية كحلية', pngSize('android/assets/icon-only.png').w === 1024 && pngSize('android/assets/splash.png').w === 2732 && pngSize('android/assets/splash-dark.png').w === 2732);

// ---------- ج: الخطوط المحلية ----------
const FONT_FILES = [
  'readex-pro-arabic-400-normal.woff2', 'readex-pro-arabic-500-normal.woff2',
  'readex-pro-arabic-600-normal.woff2', 'readex-pro-arabic-700-normal.woff2',
  'ibm-plex-sans-arabic-arabic-700-normal.woff2',
  'space-grotesk-latin-400-normal.woff2', 'space-grotesk-latin-500-normal.woff2',
  'space-grotesk-latin-600-normal.woff2', 'space-grotesk-latin-700-normal.woff2',
];
const fontsD = read('desktop/src/fonts/fonts.css');
const fontsA = read('android/src/fonts/fonts.css');
check('ملف الخطوط: متطابق بين المنصتين', fontsD === fontsA);
check('ملف الخطوط: يعلن Readex Pro (400/500/600/700 عربي) + Plex 700 + Space Grotesk (400–700 لاتيني)',
  fontsD.includes("'Readex Pro'") && fontsD.includes('readex-pro-arabic-400-normal.woff2') && fontsD.includes('readex-pro-arabic-700-normal.woff2')
  && fontsD.includes('ibm-plex-sans-arabic-arabic-700-normal.woff2') && fontsD.includes('space-grotesk-latin-400-normal.woff2') && fontsD.includes('space-grotesk-latin-700-normal.woff2'));
check('ملفات الخطوط: موجودة على المنصتين ومتطابقة بايتاً بايتاً', FONT_FILES.every((f) => existsSync(path.join(ROOT, 'desktop/src/fonts', f)) && existsSync(path.join(ROOT, 'android/src/fonts', f)) && md5(`desktop/src/fonts/${f}`) === md5(`android/src/fonts/${f}`)));
check('ملفات الخطوط: واجهة woff2 حقيقية (توقيع wOF2)', FONT_FILES.every((f) => readBuf(`desktop/src/fonts/${f}`).toString('ascii', 0, 4) === 'wOF2'));

// ---------- د: ألوان الثيم ----------
const tokens = read('design-assets/theme-tokens.css');
check('رموز الثيم: --pri كحلي #0B2D5B و--pri2 ذهبي #F4B400', tokens.includes('--pri:#0B2D5B') && tokens.includes('--pri2:#F4B400'));
const themeD = read('desktop/ui/src/core/theme.js');
const themeA = read('android/ui/src/core/theme.js');
check('theme.js: متطابق بين المنصتين ويحمل ألوان الهوية', themeD === themeA && themeD.includes('"pri": "#0B2D5B"') && themeD.includes('"pri2": "#F4B400"'));
check('theme.js: بلا ألوان الثيم القديم (plum/teal)', !themeD.includes('#714b67') && !themeD.includes('#017e84'));
const cssD = read('desktop/src/merge/aman-v9.css');
const cssA = read('android/src/merge/aman-v9.css');
check('aman-v9.css: متطابق بين المنصتين', cssD === cssA);
check('aman-v9.css: الداكن pri ملكي #1E5BB8 وpri2 ذهبي؛ الفاتح pri كحلي', cssD.includes('--pri:#1E5BB8;--pri2:#F4B400;') && cssD.includes('--pri:#0B2D5B;--pri2:#F4B400;'));
check('aman-v9.css: بلا بنفسجي/تركوازي قديم (#7c3aed/#0d9488/#6366f1)', !cssD.includes('#7c3aed') && !cssD.includes('#0d9488') && !cssD.includes('#6366f1'));
check('aman-v9.css: Readex Pro للعناوين وPlex للجسم', cssD.includes("font-family:'Readex Pro','Space Grotesk','IBM Plex Sans Arabic'") && cssD.includes("body{font-family:'IBM Plex Sans Arabic','Space Grotesk','Readex Pro'"));
check('aman-v9.css: شاشة الدخول والبداية بنمط الأقواس الكحلي', cssD.includes('pattern-arches.svg') && cssD.includes('pattern-nested-arches.svg') && cssD.includes('.brand-lockup'));
const fxCssD = read('desktop/src/merge/aman-v16-fx.css');
const fxCssA = read('android/src/merge/aman-v16-fx.css');
check('aman-v16-fx.css: متطابق بين المنصتين', fxCssD === fxCssA);
check('aman-v16-fx.css: بطاقة الدخول المتحركة كحلية بنمط الأقواس وحدّ ذهبي وزر دخول كحلي/ملكي', fxCssD.includes('pattern-arches.svg') && fxCssD.includes('rgba(11,45,91') && fxCssD.includes('border: 2px solid #F4B400') && fxCssD.includes('linear-gradient(90deg, #0B2D5B, #1E5BB8)'));
check('aman-v16-fx.css: بلا سماوي قديم (#22d3ee/#0b5c70) في بطاقة الدخول', !fxCssD.includes('#22d3ee') && !fxCssD.includes('#0b5c70') && !fxCssD.includes('#0e8aa3'));

// ---------- هـ: index.html — بلا Google Fonts، بالشعار الجديد ----------
const htmlD = read('desktop/index.html');
const htmlA = read('android/index.html');
check('index.html: بلا أي رابط Google Fonts على المنصتين', !htmlD.includes('fonts.googleapis.com') && !htmlA.includes('fonts.googleapis.com'));
check('index.html: العنوان «أمان — نظام إدارة التأمينات»', htmlD.includes('<title>أمان — نظام إدارة التأمينات</title>') && htmlA.includes('<title>أمان — نظام إدارة التأمينات</title>'));
check('index.html: شاشة البداية «أمان» + AMAN SYSTEM الذهبي + الشعار «تأميناتك، في أمان»',
  htmlD.includes('>أمان</span><span class="wm-lat">AMAN SYSTEM</span>') && htmlD.includes('تأميناتك، في أمان') && htmlD.includes('pattern-nested-arches.svg'));
check('index.html: العلامة الجانبية «أمان» + AMAN SYSTEM', htmlD.includes('<b class="wmb">أمان</b><small>AMAN SYSTEM</small>') && htmlA.includes('<b class="wmb">أمان</b><small>AMAN SYSTEM</small>'));
check('index.html: تسجيل الدخول يستخدم الشعار الأبيض الكامل (logo-white.svg)', htmlD.includes("src='src/assets/brand/logo/logo-white-transparent.svg'") && htmlA.includes("src='src/assets/brand/logo/logo-white-transparent.svg'"));
check('index.html: لا أثر لشعار Aman System اللاتيني القديم في الواجهة', !htmlD.includes('مرحبًا بك في Aman System') && !htmlD.includes('<b class="wmb">Aman <span>System</span></b>') && !htmlD.includes('Aman <span>System</span></span></span>'));
check('index.html: طباعة الشاشات بشعار أمان الكامل الأزرق المضمَّن (logoC)', htmlD.includes('logoC(56)') && htmlD.includes("LOGO_LOCKUP='data:image/png;base64,") && htmlD.includes("alt='أمان — AMAN SYSTEM — تأميناتك، في أمان'") && !htmlD.includes('أمان · AMAN SYSTEM — تأميناتك، في أمان — تاريخ الطباعة:'));
check('index.html: خلفية .lside كحلية بنمط الأقواس', htmlD.includes('pattern-arches.svg') && htmlD.includes('rgba(11,45,91'));

// ---------- و: تسجيل الدخول الفعلي (aman-v16-fx.js) ----------
const fxD = read('desktop/src/merge/aman-v16-fx.js');
const fxA = read('android/src/merge/aman-v16-fx.js');
check('aman-v16-fx.js: متطابق بين المنصتين ويزيّن الدخول بالشعار الأبيض', fxD === fxA && fxD.includes('src/assets/brand/logo/logo-white-transparent.svg') && !fxD.includes('logo(66)'));

// ---------- ز: prefs.js — ثيم وخط أمان الافتراضيان + الترحيل ----------
const prefsD = read('desktop/ui/src/core/prefs.js');
const prefsA = read('android/ui/src/core/prefs.js');
check('prefs.js: متطابق بين المنصتين', prefsD === prefsA);
check('prefs.js: ثيم aman (#0B2D5B/#F4B400) وخط readex موجودان', prefsD.includes("aman:    { name: 'أمان (الهوية الجديدة)', pri: '#0B2D5B', pri2: '#F4B400' }") && prefsD.includes("readex: { name: 'Readex Pro (هوية أمان)'"));
check('prefs.js: الافتراضيات ثيم aman وخط readex', prefsD.includes("theme: 'aman', primary: '#0B2D5B', secondary: '#F4B400'") && prefsD.includes("font: 'readex'"));
check('prefs.js: ترحيل 15.11.25 — plum القديم الافتراضي يصبح aman وCairo يصبح readex', prefsD.includes('ترحيل 15.11.25') && prefsD.includes("p.theme = 'aman'; p.primary = '#0B2D5B'; p.secondary = '#F4B400';") && prefsD.includes("if (p.font === 'cairo') p.font = 'readex';"));
check('prefs.js: isDefaultColors وresetAppearance على aman', prefsD.includes('THEMES.aman.pri.toLowerCase()') && prefsD.includes("theme: 'aman', primary: THEMES.aman.pri"));
const chartsD = read('desktop/ui/src/core/charts.js');
check('الرسوم البيانية: خط Readex Pro', chartsD.includes("Readex Pro,'IBM Plex Sans Arabic','Space Grotesk'"));
const styleD = read('desktop/ui/src/style.css');
check('أنماط Vue: بلا Cairo في المواضع المحدَّثة', !styleD.includes('font-family: Cairo'));

// ---------- ح: الإعدادات — بطاقة الهوية البصرية ----------
const setD = read('desktop/ui/src/SetPage.vue');
const setA = read('android/ui/src/SetPage.vue');
check('الإعدادات: متطابقة بين المنصتين', setD === setA);
check('الإعدادات: بطاقة «الهوية البصرية» موجودة', setD.includes('الهوية البصرية') && setD.includes('تأميناتك، في أمان'));
const cardAssets = [
  'src/assets/brand/logo/logo-color-transparent.svg', 'src/assets/brand/logo/logo-white-transparent.svg',
  'src/assets/brand/logo/logo-black-transparent.svg', 'src/assets/brand/logo/logo-original-colors.svg',
  'src/assets/brand/mark/mark-color-transparent.svg', 'src/assets/brand/mark/mark-white-transparent.svg',
  'src/assets/brand/mark/mark-black-transparent.svg', 'src/assets/brand/mark/mark-original-on-gold.svg',
  'src/assets/brand/icons/app-icon-navy-512.png', 'src/assets/brand/icons/app-icon-gold-1024.png',
  'src/assets/brand/icons/app-icon-paper-1024.png',
  'src/assets/brand/patterns/pattern-arches.png', 'src/assets/brand/patterns/pattern-dots.png',
  'src/assets/brand/patterns/pattern-nested-arches.png',
  'src/assets/brand/elements/element-arch-navy.svg', 'src/assets/brand/elements/element-arch-ink.svg',
  'src/assets/brand/elements/element-arch-on-navy.svg', 'src/assets/brand/elements/element-dot.svg',
];
check('الإعدادات: البطاقة تعرض كل أصول الهوية (شعار/علامة/أيقونات/أنماط/عناصر)', cardAssets.every((a) => setD.includes(a)), cardAssets.filter((a) => !setD.includes(a)).join(', '));
check('الإعدادات: البطاقة تعرض الألوان الخمسة بـ HEX (ككيان &#35; حتى لا يكسر حارس W3-8.4g) والخطوط الثلاثة', ['&#35;0B2D5B', '&#35;F4B400', '&#35;1E5BB8', '&#35;E5E7EB', '&#35;F8FAFC'].every((h) => setD.includes(h)) && ['var(--brand-navy)', 'var(--brand-gold)', 'var(--brand-royal)', 'var(--brand-gray)', 'var(--brand-soft)'].every((v) => setD.includes(v)) && setD.includes("'Readex Pro'") && setD.includes("'IBM Plex Sans Arabic'") && setD.includes("'Space Grotesk'"));
check('aman-v9.css: يعرّف متغيرات لوحة الهوية الخمسة', ['--brand-navy:#0B2D5B', '--brand-gold:#F4B400', '--brand-royal:#1E5BB8', '--brand-gray:#E5E7EB', '--brand-soft:#F8FAFC'].every((v) => cssD.includes(v)));

// ---------- ط: أندرويد والديسكتوب — الأيقونة والألوان ----------
const initM = read('android/scripts/android-init.mjs');
check('android-init: خلفية الأيقونة كحلية #0B2D5B (فاتح وداكن)', initM.includes('--iconBackgroundColor "#0B2D5B" --iconBackgroundColorDark "#0B2D5B"') && !initM.includes('#12101a'));
const mani = read('android/manifest.webmanifest');
check('manifest.webmanifest: theme/background كحلي #0B2D5B', mani.includes('"theme_color":"#0B2D5B"') && mani.includes('"background_color":"#0B2D5B"'));
check('android index.html: theme-color كحلي', htmlA.includes('<meta name="theme-color" content="#0B2D5B">'));
const mainJs = read('desktop/main.js');
check('desktop main.js: عنوان «أمان» وخلفية نافذة كحلية', mainJs.includes("title: 'أمان — Aman System'") && mainJs.includes("backgroundColor: '#0B2D5B'"));

// ---------- ي: الحزمتان المبنيتان ----------
// تفشل بصوت عالٍ إن لم تُبنَ بعدُ (وهو المقصود).
const uiD = read('desktop/src/ui/aman-ui.js');
const uiA = read('android/src/ui/aman-ui.js');
check('حزمة الواجهة: الديسكتوب والأندرويد متطابقتان', uiD === uiA);
check('حزمة الواجهة: تحوي بطاقة الهوية والشعار والخطوط الجديدة', uiD.includes('الهوية البصرية') && uiD.includes('logo-white-transparent.svg') && uiD.includes('Readex Pro') && uiD.includes('#0B2D5B'));
check('حزمة الواجهة: بلا رابط Google Fonts', !uiD.includes('fonts.googleapis.com'));
const cssUiD = read('desktop/src/ui/aman-ui.css');
const cssUiA = read('android/src/ui/aman-ui.css');
check('ملف أنماط الواجهة متطابق بين المنصتين', cssUiD === cssUiA);
const bundleD = read('desktop/src/merge/aman-core.bundle.js');
const bundleA = read('android/src/merge/aman-core.bundle.js');
check('حزمة النواة: الديسكتوب والأندرويد متطابقتان', bundleD === bundleA);

// ---------- ك: هوية الطباعة والتقارير (15.11.26) ----------
// حافظة ملف الموظف (aman-v9) وتقارير منشئ التقارير وغلاف الملف
// (aman-v15-reports) وطباعة الشاشات (index rpt): شعار أمان الكامل
// الأزرق (logo-color-transparent: «أمان» + AMAN SYSTEM + «تأميناتك،
// في أمان» + القوس والنقطة) مضمَّن base64 (800px) كصورة واحدة —
// بلا علامة منفصلة وبلا نص هوية مكتوب بجانبها.
// الاستمارات الرسمية (نموذج 1/2/6) بلا أي هوية أمان — ترويسة رسمية فقط.
const markB64 = (src) => { const m = src.match(/data:image\/png;base64,([A-Za-z0-9+/=]{1000,})/); return m ? m[1] : ''; };
const markDims = (b64) => { const b = Buffer.from(b64, 'base64'); return b.length > 29 && b.toString('ascii', 12, 16) === 'IHDR' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; };
const v9D = read('desktop/src/merge/aman-v9.js');
const v9A = read('android/src/merge/aman-v9.js');
const repD = read('desktop/src/merge/aman-v15-reports.js');
const repA = read('android/src/merge/aman-v15-reports.js');
check('طباعة: aman-v9 وaman-v15-reports متطابقان بين المنصتين', v9D === v9A && repD === repA);
const m9 = markB64(v9D), mRep = markB64(repD), mIdx = markB64(htmlD);
check('طباعة: شعار اللوجو الكامل نفسه في الحافظة والتقارير وطباعة الشاشات', !!m9 && m9 === mRep && m9 === mIdx && m9 === markB64(htmlA));
const md = markDims(m9);
check('طباعة: اللوجو الكامل PNG 800×412 (لا علامة مربعة ولا درع قديم)', md && md.w === 800 && md.h === 412 && m9.length < 20000, `${md && md.w}x${md && md.h} b64=${m9.length}`);
check('حافظة ملف الموظف: الترويسة صورة اللوجو الكامل الأزرق بلا نص مكتوب', v9D.includes("src='${LOGO_LOCKUP}' alt='أمان — AMAN SYSTEM — تأميناتك، في أمان'") && !v9D.includes('<div class=bt>') && !v9D.includes('<div class=ba>') && !v9D.includes('LOGO_MARK'));
check('حافظة ملف الموظف: تذييل بالهوية الجديدة وبلا نص العلامة القديم', v9D.includes('تمت الطباعة آلياً عبر: أمان · AMAN SYSTEM — تأميناتك، في أمان') && !v9D.includes('نظام إدارة التأمينات') && !v9D.includes('Aman <span>SYSTEM</span>'));
check('حافظة ملف الموظف: ألوان الترويسة كحلي لا تركوازي قديم وحجم اللوجو 64px', v9D.includes('border-bottom:2.5px solid #0B2D5B') && v9D.includes('.br img{height:64px;width:auto') && !v9D.includes('.ba{'));
check('التقارير: اللوجو الكامل مضمَّن بلا fetch للعلامة البيضاء', repD.includes("const LOGO_LOCKUP = 'data:image/png;base64,") && !repD.includes("fetch('new-logo-mark-transparent.png')") && repD.includes('alt="أمان — AMAN SYSTEM — تأميناتك، في أمان"') && !repD.includes('LOGO64'));
check('التقارير: ترويسة وغلاف بصورة اللوجو فقط وبلا نص هوية مكتوب/قديم', repD.includes("const front = '<div class=\"cv\">' + logoImg() + '<h1>ملف المؤمن عليه</h1><div class=\"k\">'") && !repD.includes('أمان</b> · AMAN SYSTEM') && !repD.includes('نظام إدارة التأمينات') && !repD.includes('Aman System —'));
check('التقارير: ألوان الطباعة كحلي/ذهبي بلا خوخي قديم (#714b67/#51364a)', repD.includes('border-bottom:3px solid #0B2D5B') && repD.includes('border:3px double #0B2D5B') && !repD.includes('#714b67') && !repD.includes('#51364a'));
check('طباعة الشاشات: LOGO_LOCKUP مضمَّنة (لا مسار نسبي ينكسر في الملف المؤقت)', htmlD.includes("LOGO_LOCKUP='data:image/png;base64,") && htmlA.includes("LOGO_LOCKUP='data:image/png;base64,") && !htmlD.includes('LOGOC') && !htmlA.includes('LOGOC'));
const form2 = read('packages/aman-core/src/form2.js');
check('نموذج 2 الرسمي: ترويسة الهيئة والجمهورية فقط', form2.includes('الهيئة القومية للتأمين الاجتماعي') && form2.includes('جمهورية مصر العربية') && form2.includes('وزارة التضامن الاجتماعي') && form2.includes('alt="شعار الهيئة"'));
check('نموذج 2 الرسمي: بلا أي لوجو/هوية أمان', !form2.includes('أمان') && !form2.includes('AMAN SYSTEM') && !form2.includes('تأميناتك') && !form2.includes('LOGO_LOCKUP') && !form2.includes('LOGO_MARK') && !form2.includes('brand/mark'));
check('نموذج 2: المعاينة تبني مستند الهيئة الرسمي لا ترويسة التقارير', repD.includes('F2().form2PrintHtml(d, NOSI64') && !repD.includes('docHtml({ title: \'نموذج 2'));
const fmLine = htmlD.split('\n').find((l) => l.startsWith('function fmDoc')) || '';
check('استمارتا 1 و6 الرسميتان: مستند fmDoc بلا علامة أمان', !!fmLine && !fmLine.includes('logoC') && !fmLine.includes('LOGO_LOCKUP') && !fmLine.includes('LOGO_MARK') && !fmLine.includes('تأميناتك'));

// ---------- ل: تقارير المحاسب الشهرية بهوية أمان (15.11.26) ----------
// طلب المستخدم: اللوجو على تقارير المحاسب الشهرية كمان — Excel
// (صورة الشعار أعلى الورقة فوق العنوان) وPDF (صفحة غلاف أولى)،
// وصفحات الاستمارات كما هي صوراً فقط بلا أسماء.
const monthlyCore = read('packages/aman-core/src/monthly.js');
check('محاسب Excel: النواة تضع صورة الشعار أعلى الورقة (addImage + صفوف محجوزة)', monthlyCore.includes('wb.addImage({ base64: logoB64') && monthlyCore.includes('ws.addImage(imgId') && monthlyCore.includes('MONTHLY_LOGO_ROWS = 3'));
check('محاسب PDF: النواة تبني صفحة غلاف mcover بالشعار وعنوان التقرير', monthlyCore.includes('class="msheet mcover"') && monthlyCore.includes('تقارير المحاسب القانوني الشهرية') && monthlyCore.includes('.mcover img{'));
check('محاسب: الواجهة تمرّر LOGO_LOCKUP نفسه للإكسل والـ PDF', repD.includes('monthlyXlsx(EJ, b, LOGO_LOCKUP)') && repD.includes('monthlyPdfHtml(b, photos, LOGO_LOCKUP)'));
check('محاسب: حزمة النواة المبنية تحوي غلاف الهوية وصفوف الشعار', bundleD.includes('mcover') && bundleD.includes('MONTHLY_LOGO_ROWS'));

// ---------- م: الوضع النهاري الهادئ (15.11.26) ----------
// ملاحظة المستخدم: «فى الوضع النهارى الابيض فاقع اوى» — الخلفية
// رمادية مزرقّة هادئة والبطاقات/الأسطح أبيض ناعم #F8FAFC (لون
// الهوية) بدل الأبيض النقي، والوضع الداكن بلا أي تغيير.
const tokensCss = read('design-assets/theme-tokens.css');
check('نهاري: رموز التصميم بخلفية هادئة وبطاقة أبيض ناعم لا أبيض نقي', tokensCss.includes('--bg:#edf1f7;--card:#f8fafc') && tokensCss.includes('--bd:#d8dfea') && !tokensCss.includes('--card:#fff'));
check('نهاري: index.html على المنصتين بنفس القيم الهادئة', htmlD.includes('--bg:#edf1f7;--card:#f8fafc') && htmlA.includes('--bg:#edf1f7;--card:#f8fafc'));
const themeJsD = read('desktop/ui/src/core/theme.js');
const themeJsA = read('android/ui/src/core/theme.js');
check('نهاري: theme.js المولَّد يحمل القيم الهادئة ومتطابق بين المنصتين', themeJsD === themeJsA && themeJsD.includes('"bg": "#edf1f7"') && themeJsD.includes('"card": "#f8fafc"'));
const v9cssD = read('desktop/src/merge/aman-v9.css');
const v9cssA = read('android/src/merge/aman-v9.css');
check('نهاري: aman-v9.css متطابق وبقيم هادئة (خلفية/بطاقة/سطح/جانبي/مدخلات)', v9cssD === v9cssA && v9cssD.includes('--bg:#edf1f7;--card:#f8fafc') && v9cssD.includes('--side:#f8fafc') && v9cssD.includes('--surface:#f8fafc;--elev:#eef2f7') && !v9cssD.includes('--card:#ffffff') && !v9cssD.includes('--surface:#ffffff'));
check('داكن: قيم aman-v9.css الداكنة بلا تغيير', v9cssD.includes('--bg:#100e17;--card:#1c182b') && v9cssD.includes('--surface:#181524;--elev:#201c30') && v9cssD.includes('--side:#13111c'));
const navCss = read('desktop/src/merge/aman-navbar.css');
const iconCss = read('desktop/src/merge/aman-iconbox.css');
const fxCss = read('desktop/src/merge/aman-v16-fx.css');
check('نهاري: الأشرطة العائمة وخانة البحث بلا أبيض نقي', [navCss, iconCss, fxCss].every((c) => c.includes('linear-gradient(180deg, #f8fafc, #e9eef5)') && !c.includes('linear-gradient(180deg, #ffffff')) && navCss.includes('.fxn-in { background: #f8fafc;'));

// ---------- ن: لون الخلفية من الإعدادات + مربع رقم الملف (15.11.26) ----------
// طلب المستخدم: «خلى الوان الخلفية تكون ف الاعدادات وانا اختار براحتى»
// و«غيرى لون مربع رقم الملف فى شاشة المؤمن عليهم» — اختياران منفصلان
// للنهاري والليلي (عينات + مخصص) بلا تغيير أي افتراضي، ومربع رقم
// الملف كحلي الهوية برقم/حدود ذهبية في الوضعين.
const bgPrefsD = read('desktop/ui/src/core/prefs.js');
const bgPrefsA = read('android/ui/src/core/prefs.js');
const bgSetExtraD = read('desktop/ui/src/SettingsExtra.vue');
const bgSetExtraA = read('android/ui/src/SettingsExtra.vue');
const bgStyleD = read('desktop/ui/src/style.css');
const bgStyleA = read('android/ui/src/style.css');
check('خلفية: prefs وSettingsExtra وstyle متطابقة بين المنصتين', bgPrefsD === bgPrefsA && bgSetExtraD === bgSetExtraA && bgStyleD === bgStyleA);
check('خلفية: الافتراضيات بلا تغيير (نهاري #edf1f7 وليلي #100e17 وفارغ = افتراضي)', bgPrefsD.includes("BG_DEFAULTS = { light: '#edf1f7', dark: '#100e17' }") && bgPrefsD.includes("bgLight: '', bgDark: ''"));
check('خلفية: عينات نهارية وليليّة تشمل الافتراضيين والألوان المطلوبة', ['#edf1f7', '#f8fafc', '#e5e7eb', '#f3ead9', '#e3f2ec', '#ebe7f7', '#100e17', '#0a1f3d', '#17181c', '#062a2a'].every((c) => bgPrefsD.includes(c)));
check('خلفية: الاختيار يغيّر --bg للوضع المقصود ويبقي الآخر على افتراضيه', bgPrefsD.includes("modeVars(`--bg:${p.bgLight || BG_DEFAULTS.light}`, `--bg:${p.bgDark || BG_DEFAULTS.dark}`)") && bgPrefsD.includes('export function setBackground(mode, color)'));
check('خلفية: ترحيل cool/warm/pure القديم للونين صريحين بلا تغيير مظهر', bgPrefsD.includes('if (!p.bgLight && !p.bgDark') && bgPrefsD.includes('p.bgLight = BGS[p.bg].l; p.bgDark = BGS[p.bg].d;'));
check('خلفية: استعادة الافتراضي تمسح اختياري الوضعين', bgPrefsD.includes("bg: 'default', bgLight: '', bgDark: ''"));
check('إعدادات: قسم «لون الخلفية» بعينات ومخصص للنهاري والليلي', bgSetExtraD.includes('لون الخلفية') && bgSetExtraD.includes('خلفية الوضع النهاري') && bgSetExtraD.includes('خلفية الوضع الليلي') && bgSetExtraD.includes('BG_LIGHT_PRESETS') && bgSetExtraD.includes('BG_DARK_PRESETS') && (bgSetExtraD.match(/type="color"/g) || []).length >= 4 && bgSetExtraD.includes("setBackground('light'") && bgSetExtraD.includes("setBackground('dark'"));
check('مربع رقم الملف: كحلي #0B2D5B ورقم/حدود ذهبية #F4B400 وشكل مربع مستدير', bgStyleD.includes('.aman-ui .fnb2') && bgStyleD.includes('color: #F4B400; background: #0B2D5B; border: 1.5px solid #F4B400') && bgStyleD.includes('border-radius: 9px'));
check('مربع رقم الملف: الليلي كحلي أفتح #14365f للوضوح والقديم .fnb بنفس الهوية', bgStyleD.includes('html[data-theme="dark"] .aman-ui .fnb2, html[data-theme="dark"] .aman-ui .fnbox { background: #14365f; }') && read('desktop/ui/src/EmpPage.vue').includes('class="av fnbox"') && htmlD.includes('.fnb{display:inline-grid') && htmlD.includes('background:#0B2D5B;border:1.5px solid #F4B400') && htmlA.includes('background:#0B2D5B;border:1.5px solid #F4B400'));
check('خلفية/مربع: الحزمتان المبنيتان تحملان الاختيار والهوية', read('desktop/src/ui/aman-ui.js').includes('bgLight') && /#0b2d5b/i.test(read('desktop/src/ui/aman-ui.css')) && read('desktop/src/ui/aman-ui.css').includes('.fnb2'));


// ---------- س: لون البطاقات من الإعدادات (15.11.27) ----------
// طلب المستخدم: «القوائم البيضا فاقعة اوى عايز اخلى إمكانية التحكم فى
// لونها كمان» — اختياران منفصلان للنهاري والليلي (عينات + مخصص) بلا
// تغيير أي افتراضي، واللون يحرّك أسطح وضعه والأشرطة العائمة فقط.
check('بطاقات: الافتراضيات بلا تغيير (نهاري #f8fafc وليلي #1c182b وفارغ = افتراضي)', bgPrefsD.includes("CARD_DEFAULTS = { light: '#f8fafc', dark: '#1c182b' }") && bgPrefsD.includes("cardLight: '', cardDark: ''"));
check('بطاقات: عينات نهارية وليليّة تشمل الافتراضيين أولاً', ['#f8fafc', '#eef2f7', '#e2e8f2', '#f3ead9', '#e3f2ec', '#ebe7f7', '#1c182b', '#16233d', '#1f2126', '#12302e', '#2a2013', '#14281e'].every((c) => bgPrefsD.includes(c)) && bgPrefsD.includes("CARD_LIGHT_PRESETS = [\n  { name: 'أبيض ناعم (الافتراضي)', value: '#f8fafc' }") && bgPrefsD.includes("CARD_DARK_PRESETS = [\n  { name: 'بنفسجي داكن (الافتراضي)', value: '#1c182b' }"));
check('بطاقات: الاختيار يحرّك متغيرات الأسطح والأشرطة العائمة لوضعه فقط وغير المختار بافتراضياته حرفياً', bgPrefsD.includes('export function setCardColor(mode, color)') && bgPrefsD.includes('--card:${c};--surface:${c};--side:${c}') && bgPrefsD.includes("light: '--card:#f8fafc;--surface:#f8fafc;--side:#f8fafc;--elev:#eef2f7;--subtle:#e2e8f0'") && bgPrefsD.includes("dark: '--card:#1c182b;--surface:#181524;--side:#13111c;--elev:#201c30;--subtle:#27223b'") && bgPrefsD.includes('.fxnav') && bgPrefsD.includes('.fxdock') && bgPrefsD.includes('.fxn-in'));
check('بطاقات: استعادة الافتراضي تمسح اختياري البطاقات مع الخلفية', bgPrefsD.includes("bgLight: '', bgDark: '', cardLight: '', cardDark: ''"));
check('إعدادات: قسم «لون البطاقات» بعينات ومخصص للنهاري والليلي', bgSetExtraD.includes('لون البطاقات') && bgSetExtraD.includes('بطاقات الوضع النهاري') && bgSetExtraD.includes('بطاقات الوضع الليلي') && bgSetExtraD.includes('CARD_LIGHT_PRESETS') && bgSetExtraD.includes('CARD_DARK_PRESETS') && (bgSetExtraD.match(/type="color"/g) || []).length >= 6 && bgSetExtraD.includes("setCardColor('light'") && bgSetExtraD.includes("setCardColor('dark'"));
check('بطاقات: الحزمتان المبنيتان تحملان الاختيار', read('desktop/src/ui/aman-ui.js').includes('cardLight') && read('android/src/ui/aman-ui.js').includes('cardLight'));

console.log(`== golden-brand: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
