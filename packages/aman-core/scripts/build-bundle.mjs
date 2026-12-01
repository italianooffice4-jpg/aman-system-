// يبني حزمة المتصفح window.amanCore (الموجة 2ب) بـ esbuild.
// الاستخدام: من packages/aman-core: npm run build:bundle
// المخرجات (ملتزمة في المستودع — سابقة ملف src/ui/aman-ui.js المبني):
//   ../../desktop/src/merge/aman-core.bundle.js
//   ../../android/src/merge/aman-core.bundle.js
// الهجرات تُقرأ من drizzle/sqlite/*.sql مرتبة وتُحقن نصًا في الحزمة؛
// وبصمة مصدرها (MIGRATIONS_SOURCE_HASH) تُفحص في الاختبارات الذهبية
// wave2b فتفشل بصوت عالٍ إن قُدمت الحزمة دون إعادة بناء بعد تغيير
// المخطط أو النواة.
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sqlDir = join(root, 'drizzle/sqlite');
const files = readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
if (!files.length) throw new Error('لا توجد هجرات SQLite في drizzle/sqlite/');
const migrations = files.map((f) => ({ tag: f.slice(0, 4), sql: readFileSync(join(sqlDir, f), 'utf8') }));
const sourceHash = createHash('sha256').update(JSON.stringify(migrations)).digest('hex').slice(0, 16);

const migrationsPlugin = {
  name: 'aman-migrations',
  setup(b) {
    b.onResolve({ filter: /^aman:migrations$/ }, () => ({ path: 'aman:migrations', namespace: 'aman' }));
    b.onLoad({ filter: /.*/, namespace: 'aman' }, () => ({
      contents: `export const MIGRATIONS = ${JSON.stringify(migrations)};\nexport const MIGRATIONS_SOURCE_HASH = ${JSON.stringify(sourceHash)};\n`,
      loader: 'js',
    }));
  },
};

const result = await build({
  entryPoints: [join(root, 'src/bundle-entry.js')],
  bundle: true,
  format: 'iife',
  globalName: 'amanCore',
  platform: 'browser',
  target: ['es2020'],
  plugins: [migrationsPlugin],
  write: false,
  logLevel: 'warning',
});
const out = result.outputFiles[0].text;
const stamp = `/* aman-core bundle — built from packages/aman-core (MIGRATIONS_SOURCE_HASH=${sourceHash}, ${files.length} migrations: ${files.join(', ')}) — DO NOT EDIT BY HAND; run: npm run build:bundle */\n`;
for (const dest of [
  join(root, '../../desktop/src/merge/aman-core.bundle.js'),
  join(root, '../../android/src/merge/aman-core.bundle.js'),
]) {
  writeFileSync(dest, stamp + out);
  console.log(`wrote ${dest} (${(stamp.length + out.length).toLocaleString('en-US')} bytes)`);
}
console.log(`migrations: ${files.join(', ')} — source hash ${sourceHash}`);
