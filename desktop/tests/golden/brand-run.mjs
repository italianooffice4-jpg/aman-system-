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
check('index.html: ترويسة الطباعة بالعلامة الملونة (logoC)', htmlD.includes('logoC(44)') && htmlD.includes("LOGOC='src/assets/brand/mark/mark-color-transparent.svg'") && htmlD.includes('أمان · AMAN SYSTEM — نظام إدارة التأمينات'));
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
check('حزمة النواة: الديسكتوب والأندرويد متطابقتان (بلا تغيير نواة في هذا الإصدار)', bundleD === bundleA);

console.log(`== golden-brand: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
