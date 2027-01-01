// بعد npm install/ci: حمّل محرك OCR وابنِ واجهة Vue.
// - فشل OCR غير حرج: يُتخطى بتحذير (البرنامج يعمل بدونه؛ قراءة البطاقة فقط تتعطل).
// - فشل بناء واجهة Vue حرج: يوقف التثبيت بكود غير صفري حتى لا يطبع
//   1-install.bat كلمة «Done» والواجهة غير مبنية. (كان الفشل يُبتلَع سابقاً
//   فيخرج postinstall بكود 0 رغم فشل البناء.)
// ملاحظة عن emptyOutDir: بناء vite لا يمسح مجلد الإخراج src/ui عند فشله —
// فهو يفرّغ المجلد فقط بعد نجاح التجميع (prepareOutDir بعد rollup في
// vite ‏6.4.6)، فالحزمة الملتزَمة تبقى سليمة عند أي فشل في الحلّ أو التحويل؛
// لذلك لا حاجة لنسخة احتياطية هنا.
import { execSync } from 'node:child_process';

function run(name, cmd) {
  try {
    execSync(cmd, { stdio: 'inherit' });
    return true;
  } catch (e) {
    console.error('[postinstall] فشل ' + name + ': ' + (e.message || '').split('\n')[0]);
    return false;
  }
}

if (!run('OCR', 'node scripts/setup-ocr.mjs')) {
  console.warn('[postinstall] تخطي OCR (غير حرج): البرنامج يعمل بدونه.');
}
if (!run('UI', 'npx vite build --config ui/vite.config.js')) {
  console.error('[postinstall] فشل بناء واجهة Vue — التثبيت متوقف. راجع الخطأ أعلاه ولا تشغّل 2-run.bat.');
  process.exit(1);
}
