// يُنشئ مشروع أندرويد (مرة واحدة) ويضبط الأيقونة وصلاحية الكاميرا.
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const run = (c) => execSync(c, { stdio: 'inherit' });
run('npm run prepare-www');
if (!existsSync('android')) run('npx cap add android');
const mf = 'android/app/src/main/AndroidManifest.xml';
let m = readFileSync(mf, 'utf8');
if (!m.includes('android.permission.CAMERA')) {
  m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n</manifest>');
  writeFileSync(mf, m);
}
// رسايل الهيئة (NOSI): إذنا قراءة/استقبال الرسايل (نفس نمط CAMERA).
for (const perm of ['android.permission.RECEIVE_SMS', 'android.permission.READ_SMS']) {
  if (!m.includes(perm)) {
    m = m.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`);
  }
}
if (m !== readFileSync(mf, 'utf8')) writeFileSync(mf, m);
// plugin رسايل الهيئة (NosiSms): يُنسخ من مسار ملتزم به (native/)
// إلى المشروع المولَّد في كل تشغيل — idempotent (يُنسخ فقط عند الاختلاف).
try {
  const pluginSrc = 'native/NosiSmsPlugin.java';
  const pluginDst = 'android/app/src/main/java/com/aman/system/NosiSmsPlugin.java';
  if (existsSync(pluginSrc)) {
    mkdirSync('android/app/src/main/java/com/aman/system', { recursive: true });
    let needCopy = true;
    try { needCopy = readFileSync(pluginDst, 'utf8') !== readFileSync(pluginSrc, 'utf8'); } catch (e) { needCopy = true; }
    if (needCopy) { copyFileSync(pluginSrc, pluginDst); console.log('نُسخ plugin رسايل الهيئة (NosiSms)'); }
  } else {
    console.warn('تحذير: لم يُعثر على native/NosiSmsPlugin.java — تُخطَّى نسخة الـ plugin');
  }
} catch (e) { console.warn('تعذرت نسخة plugin رسايل الهيئة:', e.message); }
// رقم الإصدار: لازم يزيد مع كل تحديث وإلا يرفض أندرويد التثبيت فوق القديم
try {
  const ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const [a, b, c] = ver.split('.').map(Number);
  const code = a * 10000 + b * 100 + c;
  const gf = 'android/app/build.gradle';
  let g = readFileSync(gf, 'utf8');
  const g2 = g.replace(/versionCode\s+\d+/, 'versionCode ' + code).replace(/versionName\s+"[^"]*"/, 'versionName "' + ver + '"');
  if (g2 === g) console.warn('تحذير: لم أجد versionCode/versionName في build.gradle');
  writeFileSync(gf, g2);
  console.log('الإصدار', ver, '(versionCode ' + code + ')');
} catch (e) { console.warn('تعذر ضبط رقم الإصدار:', e.message); }
try { run('npx capacitor-assets generate --android --iconBackgroundColor "#12101a" --iconBackgroundColorDark "#12101a"'); }
catch (e) { console.warn('تخطي توليد الأيقونة (غير حرج)'); }
run('npx cap sync android');
console.log('\nتم. افتح مجلد android في Android Studio أو شغّل: cd android && gradlew assembleDebug');
