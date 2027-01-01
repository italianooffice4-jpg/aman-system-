#!/usr/bin/env node
// اختبار ذهبي لتعبئة المثبّت — كل استدعاء محلي في main.js وpreload.js
// (وما يستدعيانه بدورهما) مغطى بقائمة build.files في desktop/package.json.
// الخلفية: المثبّت المبني من CI انهار عند التشغيل بخطأ
// Cannot find module './security' لأن security.js وsecrets.js
// (أُضيفا مع PR 18 — توصيل طبقة الأمان) لم يكونا في قائمة files
// البيضاء، بينما اختبار الدخان في CI يعمل من الشجرة المصدرية
// (كل الملفات موجودة) لا من الحزمة المبنية، فالعيب لم يُكتشف أبداً.
// node فقط بلا متصفح وبلا اعتماديات.
// الاستخدام (من مجلد desktop):  node tests/golden/packaging-run.mjs
// مربوطة في tests/run-all.sh كجناح golden (packaging).
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(HERE, '..', '..');
const PKG = JSON.parse(readFileSync(path.join(DESKTOP, 'package.json'), 'utf8'));
const FILES = (PKG.build && PKG.build.files) || [];

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}

// تحويل نمط glob من قائمة files إلى تعبير نمطي: ** ← أي شيء،
// * ← أي شيء بلا /، ? ← حرف واحد بلا /. تقريب كافٍ لأنماط هذه القائمة
// (بلا أقواس أو بدائل)، ويُعامَل النمط الذي يبدأ بـ ! كاستثناء.
function globToRegExp(glob) {
  let out = '^';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { out += '.*'; i++; }
      else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(out + '$');
}
const includes = FILES.filter((f) => !f.startsWith('!')).map(globToRegExp);
const excludes = FILES.filter((f) => f.startsWith('!')).map((f) => globToRegExp(f.slice(1)));
function covered(rel) {
  // package.json يضمّنها electron-builder تلقائياً دائماً.
  if (rel === 'package.json') return true;
  return includes.some((re) => re.test(rel)) && !excludes.some((re) => re.test(rel));
}

function isFile(p) {
  try { return statSync(p).isFile(); } catch { return false; }
}

// حلّ استدعاء محلي على طريقة Node: الملف نفسه، ثم ‎.js ثم ‎.json
// ثم ‎/index.js. يرجع المسار المطلق أو null إن لم يوجد.
function resolveLocal(fromDir, spec) {
  const base = path.resolve(fromDir, spec);
  for (const c of [base, base + '.js', base + '.json', path.join(base, 'index.js')]) {
    if (isFile(c)) return c;
  }
  return null;
}

const ENTRY = ['main.js', 'preload.js'];
const REQUIRE_RE = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;

// تتبع الاستدعاءات من نقطتي الدخول، بعبور الاستدعاءات المحلية
// في الملفات المطلوبة نفسها (مثلاً datastore.js يستدعي zip.js).
// مجموعتان منفصلتان عمداً: discovered (وُجدت، للتبليغ) وscanned
// (فُحصت فعلاً) — حتى لا يُتخطى ملف اكتُشف قبل فحصه.
const discovered = new Map(); // المسار النسبي ← ملف الطالب
const scanned = new Set();
const missing = []; // { spec, from }
const queue = ENTRY.map((e) => path.join(DESKTOP, e));
while (queue.length) {
  const file = queue.shift();
  const rel = path.relative(DESKTOP, file);
  if (scanned.has(rel)) continue;
  scanned.add(rel);
  if (!discovered.has(rel)) discovered.set(rel, '(نقطة دخول)');
  let src;
  try { src = readFileSync(file, 'utf8'); } catch { missing.push({ spec: rel, from: '(نقطة دخول مفقودة)' }); continue; }
  for (const m of src.matchAll(REQUIRE_RE)) {
    const spec = m[1];
    const target = resolveLocal(path.dirname(file), spec);
    if (!target) { missing.push({ spec, from: rel }); continue; }
    const targetRel = path.relative(DESKTOP, target);
    if (!discovered.has(targetRel)) {
      discovered.set(targetRel, rel);
      queue.push(target);
    }
  }
}
const modules = [...discovered.keys()].filter((r) => !ENTRY.includes(r)).sort();

check('قائمة build.files موجودة في package.json', FILES.length > 0);
check('security.js وsecrets.js في build.files (انحدار PR 18)',
  FILES.includes('security.js') && FILES.includes('secrets.js'),
  `files = [${FILES.join(', ')}]`);
check('المسح وجد استدعاءات محلية أصلاً (لا مرور فارغ)',
  modules.length > 0, `وجد ${modules.length} وحدة`);
check('كل استدعاء محلي يحلّ إلى ملف موجود على القرص',
  missing.length === 0,
  missing.map((m) => `${m.spec} (من ${m.from})`).join('؛ '));
for (const mod of modules) {
  const auto = mod === 'package.json' ? ' (تضمَّن تلقائياً)' : '';
  check(`الوحدة ${mod} مغطاة بقائمة files${auto} (طُلبت من ${discovered.get(mod)})`,
    covered(mod));
}

// كل مدخل صريح (بلا wildcards) في القائمة يجب أن يوجد فعلاً على القرص —
// خطأ إملائي أو ملف محذوف هنا يعني ملفاً مفقوداً في المثبّت بصمت.
const exactMissing = FILES.filter((f) => !f.startsWith('!') && !/[*?]/.test(f))
  .filter((f) => !existsSync(path.join(DESKTOP, f)));
check('كل مدخل صريح في build.files موجود على القرص',
  exactMissing.length === 0, exactMissing.join('، '));

console.log(`\n== packaging: نجح ${pass} • فشل ${fail}`);
process.exit(fail > 0 ? 1 : 0);
