// فحص ثابت لملفات .vue يمنع أصنافًا من الأخطاء لا يلتقطهما البناء ولا يظهران إلا عند الضغط (ويُسقطان الشاشة للشكل القديم):
//  1) استخدام ref/computed/watch/onMounted... بدون استيرادها من 'vue'  ← ReferenceError في setup (تختفي بطاقات الإعدادات مثلًا)
//  2) استدعاء دالة عامة من البرنامج القديم (nv, go, toast...) داخل القالب مباشرة  ← القالب لا يراها (TypeError عند الضغط)
//  3) استدعاء معرّف داخل القالب غير معرّف في السكربت ولا دالة عامة قديمة ولا مدمج في JS  ← TypeError عند الرسم
//     (مثل num() في NosiPage.vue في 15.11.9: القالب استدعى num() 11 مرة بلا تعريف، فأسقطت الشاشة للشكل القديم)
// الاستخدام: node scripts/lint-vue.mjs   (يعمل تلقائيًا قبل npm run ui:build)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const globalFns = new Set([...html.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
const VUE = ['ref', 'reactive', 'computed', 'watch', 'watchEffect', 'onMounted', 'onBeforeUnmount', 'onUnmounted', 'nextTick', 'toRef', 'toRefs', 'shallowRef', 'onErrorCaptured', 'provide', 'inject'];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.vue') ? [path.join(d, e.name)] : []);
const idsIn = (txt) => txt.match(/[A-Za-z_$][\w$]*/g) || [];
let bad = 0;
for (const f of walk(path.join(root, 'ui', 'src'))) {
  const s = fs.readFileSync(f, 'utf8'), name = path.basename(f);
  const sc = (/<script[^>]*>([\s\S]*?)<\/script>/.exec(s) || [])[1] || '';
  const tp = (/<template>([\s\S]*)<\/template>/.exec(s) || [])[1] || '';
  const imported = new Set(); for (const m of sc.matchAll(/import\s+([\s\S]+?)\s+from/g)) idsIn(m[1].replace(/\bas\b/g, ' ')).forEach(n => imported.add(n));
  // المعرّفات المصرّح بها في السكربت: دوال function + كل الأسماء في إعلانات const/let/var
  // (بما فيها المفصولة بفواصل مثل const num = ..., money = ..., ico = ... والتفكيك {a, b}).
  const declared = new Set([...sc.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  for (const m of sc.matchAll(/\b(?:const|let|var)\s+([^;]+)/g)) {
    for (const seg of m[1].split(',')) {
      const id = /^\s*(?:\{([^}]*)\}|\[([^\]]*)\]|([A-Za-z_$][\w$]*))/.exec(seg);
      if (!id) continue;
      if (id[1]) idsIn(id[1]).forEach(n => declared.add(n));
      else if (id[2]) idsIn(id[2]).forEach(n => declared.add(n));
      else if (id[3]) declared.add(id[3]);
    }
  }
  for (const n of VUE) if (new RegExp('(?<![\\w$.])' + n + '\\s*\\(').test(sc) && !imported.has(n) && !declared.has(n)) { console.error(`✘ ${name}: يستخدم ${n}() بدون استيراده من 'vue'`); bad++; }
  const expr = [...tp.matchAll(/(?:@[\w.:-]+|:[\w.:-]+|v-[\w:.-]+)\s*=\s*"([^"]*)"/g)].map(m => m[1]).concat([...tp.matchAll(/\{\{([\s\S]*?)\}\}/g)].map(m => m[1])).join(' ; '); // الفاصل ';' حتى لا يلتصق آخر قيمة بأول التالية فيبدو استدعاءً (مثل i من :key ثم (k, j) من v-for)
  for (const n of globalFns) if (n.length > 1 && !declared.has(n) && !imported.has(n) && new RegExp('(?<![\\w$.\'"])' + n.replace(/\$/g, '\\$') + '\\s*\\(').test(expr)) { console.error(`✘ ${name}: القالب يستدعي ${n}() (دالة عامة قديمة) مباشرة — عرّف دالة في السكربت تستدعيها`); bad++; }
  // 3) معرّف يُستدعى في القالب بلا تعريف في السكربت ولا دالة عامة ولا مدمج JS (مثل num() في NosiPage 15.11.9)
  // تُحذف السلاسل النصية أولًا حتى لا تُحسب var(--x) / url(#..) في CSS/SVG استدعاءات.
  const JS_BUILTINS = new Set(['String', 'Number', 'Boolean', 'Array', 'Object', 'Math', 'Date', 'JSON', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'RegExp', 'Error', 'Promise', 'Symbol', 'BigInt', 'Intl', 'console', 'setTimeout', 'clearTimeout', 'var', 'url', 'null', 'if', 'else', 'return', 'typeof', 'new', 'in', 'of']);
  const exprNoStr = expr.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
  for (const m of exprNoStr.matchAll(/(?<![\w$.'"])(\$?[A-Za-z_$][\w$]*)\s*\(/g)) {
    const n = m[1];
    if (n.startsWith('$')) continue;
    if (declared.has(n) || imported.has(n) || globalFns.has(n) || JS_BUILTINS.has(n)) continue;
    console.error(`✘ ${name}: القالب يستدعي ${n}() وهو غير معرّف في السكربت — عرّفه في السكربت أو استبدله`);
    bad++;
  }
}
if (bad) { console.error(`\nفشل الفحص: ${bad} مشكلة`); process.exit(1); }
console.log('✔ فحص ملفات Vue: لا مشاكل');
