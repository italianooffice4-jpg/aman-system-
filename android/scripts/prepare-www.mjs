// يجمع ملفات الواجهة في مجلد www (الذي يقرأه Capacitor).
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const www = join(root, 'www');
rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });

for (const f of readdirSync(root)) if (/\.png$/i.test(f)) cpSync(join(root, f), join(www, f));
cpSync(join(root, 'src'), join(www, 'src'), { recursive: true });
cpSync(join(root, 'android-shim.js'), join(www, 'android-shim.js'));
// الموجة 4 — 4-6 (PWA): البيان وService Worker إلى www/ (يخدمهما الغلاف
// والمتصفح معاً — نفس الملفات، بلا نسخة مكررة).
cpSync(join(root, 'manifest.webmanifest'), join(www, 'manifest.webmanifest'));
cpSync(join(root, 'sw.js'), join(www, 'sw.js'));
// الموجة 4 — 4-5ب: المفتاح العام للتحقق من توقيع بيان التحديث —
// يُنسخ إن وُجد (يُضمَّن في PR لاحق بعد توليد المفتاح)؛ وغيابه لا
// يفشل البناء — التحقق يبقى غير مفعَّل (sha256 فقط + توقيع الـ APK
// على نظام أندرويد).
if (existsSync(join(root, 'update-pubkey.json'))) cpSync(join(root, 'update-pubkey.json'), join(www, 'update-pubkey.json'));

const xl = join(root, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js');
if (!existsSync(xl)) { console.error('ناقص xlsx — شغّل npm install أولاً'); process.exit(1); }
mkdirSync(join(www, 'node_modules', 'xlsx', 'dist'), { recursive: true });
cpSync(xl, join(www, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js'));

// نموذج 2: ExcelJS لتصدير النموذج باللوجو (يُحمَّل كسولاً من التقارير فقط).
const ej = join(root, 'node_modules', 'exceljs', 'dist', 'exceljs.min.js');
if (!existsSync(ej)) { console.error('ناقص exceljs — شغّل npm install أولاً'); process.exit(1); }
mkdirSync(join(www, 'node_modules', 'exceljs', 'dist'), { recursive: true });
cpSync(ej, join(www, 'node_modules', 'exceljs', 'dist', 'exceljs.min.js'));

// الموجة 2ب: sql.js للمرآة العلائقية — التغليف فقط يصل الآن (المرآة
// خاملة على أندرويد حتى قياسات الجهاز S-2/S-4، والتفعيل قلب علامة
// لاحقًا). الحزمة aman-core.bundle.js والغراء aman-v18-relational.js
// يصلان ضمن نسخ src/ أعلاه.
const sq = join(root, 'node_modules', 'sql.js', 'dist');
for (const f of ['sql-wasm.js', 'sql-wasm.wasm']) {
  if (!existsSync(join(sq, f))) { console.error('ناقص sql.js (' + f + ') — شغّل npm install أولاً'); process.exit(1); }
}
mkdirSync(join(www, 'node_modules', 'sql.js', 'dist'), { recursive: true });
for (const f of ['sql-wasm.js', 'sql-wasm.wasm']) cpSync(join(sq, f), join(www, 'node_modules', 'sql.js', 'dist', f));

let html = readFileSync(join(root, 'index.html'), 'utf8');
const m = html.match(/<script(?:\s+async)?\s+src="node_modules\/xlsx\/dist\/xlsx\.full\.min\.js"><\/script>/);
if (!m) { console.error('لم أجد وسم xlsx في index.html'); process.exit(1); }
html = html.replace(m[0], '<script src="src/merge/aman-app-version.js"></script>\n<script src="android-shim.js"></script>\n' + m[0]);
// إصدار التطبيق ومستودع التحديثات (في GitHub Actions يأتي المستودع تلقائيًا من GITHUB_REPOSITORY)
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const repo = process.env.GITHUB_REPOSITORY || pkg.amanRepo || '';
writeFileSync(join(www, 'src', 'merge', 'aman-app-version.js'), 'window.AMAN_APP=' + JSON.stringify({ version: pkg.version, repo }) + ';\n');
// الموجة 4 — 4-6 (PWA): حقن رقم الإصدار في Service Worker (اسم الكاش) —
// كل إصدار جديد يبني كاشاً جديداً ويحذف القديم تلقائياً عند التفعيل.
const swPath = join(www, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
if (!sw.includes('__AMAN_VERSION__')) { console.error('sw.js بلا عنصر __AMAN_VERSION__'); process.exit(1); }
writeFileSync(swPath, sw.replaceAll('__AMAN_VERSION__', pkg.version));
// تأكد أن ملفات الواجهة المهمة موجودة في www (فشل مبكر بدل شاشة بيضاء على الجهاز)
// الموجة 2ج: بناء sql.js المخصص (FTS5) — يصل ضمن نسخ src/ أعلاه؛
// والتحقق أدناه يفشل البناء مبكرًا إن غاب (وإلا سقط الجهاز لمسار
// LIKE بصمت عند التفعيل).
for (const f of ['src/ui/aman-ui.js', 'src/ui/aman-ui.css', 'src/forms/forms-data.js', 'src/merge/xlsx-worker.js', 'src/merge/aman-v17-lock.js', 'src/merge/aman-core.bundle.js', 'src/merge/aman-v18-relational.js', 'src/merge/aman-ai-hard.js', 'src/merge/aman-pwa.js', 'src/vendor/sqljs-fts5/sql-wasm.js', 'src/vendor/sqljs-fts5/sql-wasm.wasm', 'node_modules/sql.js/dist/sql-wasm.js', 'node_modules/sql.js/dist/sql-wasm.wasm', 'node_modules/exceljs/dist/exceljs.min.js', 'manifest.webmanifest', 'sw.js']) {
  if (!existsSync(join(www, f))) { console.error('ناقص ملف في www: ' + f); process.exit(1); }
}
writeFileSync(join(www, 'index.html'), html);
console.log('www جاهز');
