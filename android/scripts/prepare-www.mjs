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

const xl = join(root, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js');
if (!existsSync(xl)) { console.error('ناقص xlsx — شغّل npm install أولاً'); process.exit(1); }
mkdirSync(join(www, 'node_modules', 'xlsx', 'dist'), { recursive: true });
cpSync(xl, join(www, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js'));

let html = readFileSync(join(root, 'index.html'), 'utf8');
const m = html.match(/<script(?:\s+async)?\s+src="node_modules\/xlsx\/dist\/xlsx\.full\.min\.js"><\/script>/);
if (!m) { console.error('لم أجد وسم xlsx في index.html'); process.exit(1); }
html = html.replace(m[0], '<script src="android-shim.js"></script>\n' + m[0]);
// تأكد أن ملفات الواجهة المهمة موجودة في www (فشل مبكر بدل شاشة بيضاء على الجهاز)
for (const f of ['src/ui/aman-ui.js', 'src/ui/aman-ui.css', 'src/forms/forms-data.js', 'src/merge/xlsx-worker.js', 'src/merge/aman-v17-lock.js']) {
  if (!existsSync(join(www, f))) { console.error('ناقص ملف في www: ' + f); process.exit(1); }
}
writeFileSync(join(www, 'index.html'), html);
console.log('www جاهز');
