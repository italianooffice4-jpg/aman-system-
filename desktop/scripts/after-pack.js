// يُنفَّذ بعد تجميع التطبيق (electron-builder afterPack): يقلب «فيوزات» Electron فيعطّل ما لا يحتاجه البرنامج:
//  • RunAsNode: منع تشغيل exe البرنامج كمفسّر Node (ELECTRON_RUN_AS_NODE) — طريقة شائعة لتنفيذ كود عبر ملف موقّع.
//  • NodeOptionsEnvironmentVariable وNodeCliInspectArguments: منع حقن NODE_OPTIONS وفتح مصحّح Node.
// لم نفعّل فيوزات ASAR لأن الحزمة غير مضغوطة (asar:false) والمسح الضوئي يشغّل scripts/scan.ps1 من القرص — يُقيَّم مع اختبار على ويندوز.
const path = require('path');

exports.default = async function afterPack(ctx) {
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');   // الحزمة ESM فقط
  const name = ctx.packager.appInfo.productFilename, plat = ctx.electronPlatformName;
  const exe = plat === 'win32' ? path.join(ctx.appOutDir, name + '.exe')
    : plat === 'darwin' ? path.join(ctx.appOutDir, name + '.app', 'Contents', 'MacOS', name)
      : path.join(ctx.appOutDir, ctx.packager.executableName || name);
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false
  });
  console.log('[fuses] flipped on', exe);
};
