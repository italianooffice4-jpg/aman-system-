#!/usr/bin/env node
// مولّد تهيئة PrimeVue (Plum) + رموز التصميم من المصدر الواحد
// design-assets/theme-tokens.css — الموجة 3، الخطوة 0.1.
// الاستخدام: node packages/aman-ui/scripts/gen-theme.mjs [--root <جذر المستودع>]
// يُشغَّل أول `npm run ui:build` في كل منصة، ويكتب الملف نفسه في
// المنصتين (ui/src/core/theme.js) — الملف ملتزَم، وإعادة التوليد منه
// يجب أن تطابقه بايتاً (اختبار ذهبي W3-3).
// القاعدة: --pri في الرموز = الخانة 500 في مقياس Plum دائماً.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// مقياس Plum العشري حرفياً كما في main.js قبل الموجة 3 — الخانة 500
// تُملأ من --pri وقت التوليد، وباقي الخانات ثابتة (مقياس plum نفسه).
const PLUM_SCALE = {
  50: '#f4f1f3',
  100: '#e5dfe4',
  200: '#cfc2cb',
  300: '#b5a1b0',
  400: '#967a8f',
  // 500: من --pri
  600: '#63425b',
  700: '#51364a',
  800: '#3f2a3a',
  900: '#2f202b',
  950: '#20151d',
};
const SCALE_ORDER = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

export function parseTokens(css) {
  const block = (re) => {
    const m = re.exec(css);
    const out = {};
    if (!m) return out;
    for (const [, k, v] of m[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) out[k] = v.trim();
    return out;
  };
  return {
    light: block(/:root\{([^}]*)\}/),
    dark: block(/:root\[data-theme="dark"\]\{([^}]*)\}/),
  };
}

export function generateTheme(cssText) {
  const tokens = parseTokens(cssText);
  const pri = tokens.light.pri;
  const pri2 = tokens.light.pri2;
  if (!/^#[0-9a-fA-F]{6}$/.test(pri || '') || !/^#[0-9a-fA-F]{6}$/.test(pri2 || '')) {
    throw new Error('gen-theme: --pri/--pri2 غير موجودين أو غير صالحين في theme-tokens.css');
  }
  const scale = { ...PLUM_SCALE, 500: pri };
  const lines = [];
  lines.push('// مولَّد وقت البناء من design-assets/theme-tokens.css — لا تعدّله يدوياً.');
  lines.push('// المولّد: packages/aman-ui/scripts/gen-theme.mjs (الموجة 3، الخطوة 0.1).');
  lines.push('// المصدر الواحد لرموز التصميم: تغيير لون في theme-tokens.css يغيّر');
  lines.push('// تهيئة PrimeVue هنا ومتغيرات CSS معاً (اختبار ذهبي W3-3).');
  lines.push("import { definePreset } from '@primeuix/themes';");
  lines.push("import Aura from '@primeuix/themes/aura';");
  lines.push('');
  lines.push('// الرموز كما في theme-tokens.css (فاتح/داكن).');
  lines.push(`export const TOKENS = ${JSON.stringify(tokens, null, 2)};`);
  lines.push('');
  lines.push('// مقياس Plum العشري — الخانة 500 هي --pri دائماً.');
  lines.push('export const Plum = definePreset(Aura, { semantic: { primary: {');
  for (const k of SCALE_ORDER) lines.push(`  "${k}": "${scale[k]}",`);
  lines.push('} } });');
  lines.push('');
  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  let root = join(HERE, '..', '..', '..');
  const ri = args.indexOf('--root');
  if (ri >= 0 && args[ri + 1]) root = resolve(args[ri + 1]);
  const css = readFileSync(join(root, 'design-assets', 'theme-tokens.css'), 'utf8');
  const out = generateTheme(css);
  for (const dest of [
    join(root, 'desktop', 'ui', 'src', 'core', 'theme.js'),
    join(root, 'android', 'ui', 'src', 'core', 'theme.js'),
  ]) {
    writeFileSync(dest, out);
    console.log(`wrote ${dest} (${out.length} bytes)`);
  }
}

const invokedAsScript =
  process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedAsScript) main();
