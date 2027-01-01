// مولّد dx.js — يستخرج دوال حساب لوحة التحكم حرفياً من
// desktop/src/merge/aman-v9.js (نفس الملف في android — متطابقان
// بايتاً) ويبني packages/aman-core/src/dx.js.
// التشغيل: node scripts/extract-dx.mjs
// (من جذر packages/aman-core — يقرأ نسخة العمل من الريبو).
// الإخراج حتمي: نفس المصدر يعطي نفس الملف بايتاً.
// أرقام الأسطر مثبتة على main عند 7f009ba9؛ إن تغيّر aman-v9.js
// فحدّث RANGES وأعد التوليد، والاختبار الذهبي C-3 سيفشل إن نسيت.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(here, '..');
// جذر الريبو: ثلاث درجات فوق packages/aman-core.
const repoRoot = path.resolve(coreRoot, '..', '..');
const SRC = path.join(repoRoot, 'desktop', 'src', 'merge', 'aman-v9.js');
const OUT = path.join(coreRoot, 'src', 'dx.js');

// [اسم الدالة، سطر البداية، سطر النهاية] في aman-v9.js.
const RANGES = [
  ['N', 18, 18],
  ['pad', 19, 19],
  ['isoD', 20, 20],
  ['mon6', 80, 80],
  ['mlab', 81, 81],
  ['series', 82, 82],
  ['monN', 93, 93],
  ['mlabY', 94, 94],
  ['mlabL', 95, 95],
  ['monthKey', 96, 96],
  ['payMo', 98, 98],
  ['compact', 99, 99],
  ['niceStep', 100, 100],
  ['CHM', 101, 101],
  ['activeIn', 103, 103],
  ['moData', 104, 109],
  ['delta', 110, 110],
  ['mlabC', 111, 111],
  ['dFmt', 112, 112],
  ['dtxt', 167, 167],
  ['greet', 168, 168],
];

const lines = readFileSync(SRC, 'utf8').split('\n');
const decls = [];
for (const [name, from, to] of RANGES) {
  const text = lines.slice(from - 1, to).join('\n').trim();
  if (!text.startsWith('const ' + name)) {
    throw new Error(`السطر ${from} في aman-v9.js لا يبدأ بـ const ${name}: ${text.slice(0, 80)}`);
  }
  decls.push(text);
}

const header = `// دوال حساب لوحة التحكم — استخراج حرفي من desktop/src/merge/aman-v9.js
// (نفس الملف في android — متطابقان بايتاً) عند main 7f009ba9.
// G1: الادعاء القديم بأن window.a9.dx بلا مصدر كان خاطئاً؛ التعريف
// في aman-v9.js:170 ومحمَّل في desktop/index.html:926. هذا الملف
// مولَّد بـ scripts/extract-dx.mjs — لا تعدّله يدوياً؛ عدّل المصدر
// وأعد التوليد. المصنع createDx يربط التبعيات (S/calc/insIn/PY/
// fm/mny) كمتغيرات حرة في نطاقه بدلاً من العامة، فيبقى نص كل دالة
// مطابقاً للأصل — والاختبار الذهبي C-3 يتحقق من ذلك آلياً.
// ملاحظة: mlab وspark وغيرهما من دوال العرض (SVG/DOM) ليست هنا؛
// هنا الحساب فقط. fm/mny حرفياً من desktop/index.html:191.
export const fmDefault = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
export const mnyDefault = (n) => fmDefault(n) + ' ج.م';
export { fmDefault as fm, mnyDefault as mny };

// أسماء دوال dx المصدَّرة أصلاً في window.a9.dx (aman-v9.js:170).
export const DX_EXPORTED = ['monN', 'moData', 'CHM', 'compact', 'niceStep', 'delta', 'mlabC', 'mlabL', 'series', 'dtxt', 'greet'];
// كل الدوال المستخرجة (بما فيها المساعِدات الداخلية).
export const DX_FUNCTIONS = ['N', 'pad', 'isoD', 'mon6', 'mlab', 'series', 'monN', 'mlabY', 'mlabL', 'monthKey', 'payMo', 'compact', 'niceStep', 'CHM', 'activeIn', 'moData', 'delta', 'mlabC', 'dFmt', 'dtxt', 'greet'];

// deps: { S, calc, insIn, PY?, fm?, mny? } — S محوِّل رقيق
// {emps, pay, cfg:{emp,er}} (من SQL عبر read-sql.js) أو S نفسه
// من JSON؛ وcalc دالة مربوطة بالقاعدة (e) => calcCore(e, rule).
export function createDx(deps) {
  const S = deps.S;
  const calc = deps.calc;
  const insIn = deps.insIn;
  const PY = deps.PY || (() => S.pay || []);
  // fm/mny داخل الدوال المستخرجة يشيران إلى هذين الاسمين المحليين.
  const fm = deps.fm || fmDefault;
  const mny = deps.mny || mnyDefault;
`;

const body = decls.map((d) => '  ' + d).join('\n');
const footer = `
  return { N, pad, isoD, mon6, mlab, series, monN, mlabY, mlabL, monthKey, payMo, compact, niceStep, CHM, activeIn, moData, delta, mlabC, dFmt, dtxt, greet };
}
`;

writeFileSync(OUT, header + body + footer, 'utf8');
console.log('dx.js مولَّد من ' + SRC + ' — ' + decls.length + ' دالة');
