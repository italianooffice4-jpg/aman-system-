// مسارات ملفات البرنامج المحلية: كلها داخل مكتبة المستندات (_البيانات)
// بدل قرص النظام، حتى لا تضيع بتغيير نسخة ويندوز.
// الاستثناء الوحيد مؤشر صغير في userData فيه عنوان المكتبة فقط
// (مشكلة البيضة والفرخة: لازم نعرف مكان المكتبة قبل قراءة إعداداتها).
// لو المؤشر ضاع (ويندوز جديد): نبحث في المكان الافتراضي، وإن لم نجد
// مكتبة قائمة يسأل البرنامج المستخدم عن مكانها (أول تشغيل) — بلا فقد.
const fs = require('fs');
const path = require('path');

const POINTER = 'aman-library-pointer.json';
const META = '_البيانات';
const FILES = ['aman-config.json', 'secrets.json', 'scan.log', 'ocr.log'];
const DIRS = ['updates'];

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const writeJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };

// هل المجلد مكتبة أمان قائمة فعلًا؟ (فيه مستندات أو بيانات أو إعداد)
function isLibrary(dir) {
  if (!dir) return false;
  try {
    return fs.existsSync(path.join(dir, 'المستندات'))
      || fs.existsSync(path.join(dir, META, 'aman-data.json'))
      || fs.existsSync(path.join(dir, META, 'aman-config.json'));
  } catch (e) { return false; }
}

// ترتيب معرفة مكان المكتبة:
// 1) متغير بيئة AMAN_LIBRARY_DIR (اختبار/حالات خاصة)
// 2) المؤشر الصغير في userData
// 3) الإعداد القديم في userData (ترحيل من النسخ السابقة)
// 4) المكان الافتراضي إن كان مكتبة قائمة
// وإلا null = أول تشغيل، البرنامج يسأل المستخدم.
function resolveLibraryDir({ userData, documents, env } = {}) {
  const e = env || process.env;
  if (e.AMAN_LIBRARY_DIR) return e.AMAN_LIBRARY_DIR;
  const ptr = readJson(path.join(userData, POINTER));
  if (ptr && ptr.libraryDir) return ptr.libraryDir;
  const old = readJson(path.join(userData, 'aman-config.json'));
  if (old && old.libraryDir) return old.libraryDir;
  const def = path.join(documents, 'Aman Library');
  if (isLibrary(def)) return def;
  return null;
}

function savePointer(userData, libraryDir) {
  try { writeJson(path.join(userData, POINTER), { libraryDir }); } catch (e) { /* المؤشر مساعد فقط */ }
}

// مسارات كل ملفات البرنامج داخل المكتبة
function appPaths(libraryDir) {
  const meta = path.join(libraryDir, META);
  return {
    meta,
    cfg: path.join(meta, 'aman-config.json'),
    secrets: path.join(meta, 'secrets.json'),
    updates: path.join(meta, 'updates'),
    scanLog: path.join(meta, 'scan.log'),
    ocrLog: path.join(meta, 'ocr.log'),
  };
}

// ترحيل الملفات القديمة من userData إلى المكتبة: نسخ لا حذف،
// ولا نكتب فوق ملف موجود في المكتبة (الأحدث مكانه المكتبة).
// يرجع قائمة ما رُحّل فعلًا.
function migrateFromUserData(userData, libraryDir) {
  const done = [];
  const meta = path.join(libraryDir, META);
  fs.mkdirSync(meta, { recursive: true });
  for (const name of FILES) {
    const src = path.join(userData, name), dst = path.join(meta, name);
    try {
      if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.copyFileSync(src, dst); done.push(name); }
    } catch (e) { /* لا يوقف البرنامج */ }
  }
  for (const name of DIRS) {
    const src = path.join(userData, name), dst = path.join(meta, name);
    try {
      if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.cpSync(src, dst, { recursive: true }); done.push(name + '/'); }
    } catch (e) { /* لا يوقف البرنامج */ }
  }
  return done;
}

// عند تغيير مكان المكتبة: انسخ ملفات البرنامج للمكان الجديد أيضًا
// (الإعدادات والأسرار والتحديثات والسجلات) حتى لا تبقى خلفًا.
function copyAppFiles(fromDir, toDir) {
  const done = [];
  const from = path.join(fromDir, META), to = path.join(toDir, META);
  fs.mkdirSync(to, { recursive: true });
  for (const name of FILES) {
    const src = path.join(from, name), dst = path.join(to, name);
    try { if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.copyFileSync(src, dst); done.push(name); } } catch (e) {}
  }
  for (const name of DIRS) {
    const src = path.join(from, name), dst = path.join(to, name);
    try { if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.cpSync(src, dst, { recursive: true }); done.push(name + '/'); } } catch (e) {}
  }
  return done;
}

module.exports = { POINTER, META, FILES, DIRS, isLibrary, resolveLibraryDir, savePointer, appPaths, migrateFromUserData, copyAppFiles };
