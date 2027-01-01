// اختبار انحدار (node فقط، بلا متصفح) لمسار المسح الضوئي المباشر على الديسكتوب.
// الخلفية: المسح المباشر كان يعلّق حتى مهلة 90 ثانية دون أن ترجع الصورة،
// والسبب أن البرنامج كان يشغّل سكربت المسح القديم (v1) بينما سكربت v2
// الأقوى كان موجوداً كملف يتيم لا يشير إليه شيء ولا يُحزَّم.
// التشغيل: node tests/phase1/scan.mjs (يُشغَّل ضمن phase1/run.mjs بعد keyboard.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const script = fs.readFileSync(path.join(ROOT, 'scripts', 'scan.ps1'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const files = (pkg.build && pkg.build.files) || [];

/* ---------- 1) السكربت المشغَّل هو v2 ---------- */
ok('scripts/scan.ps1 هو سكربت v2 (رأسه يقول ذلك)', /WIA scanner script v2/.test(script));
ok('v2 يجرّب JPEG أولاً ثم الصيغة الافتراضية للتعريف (Get-Page)', /function Get-Page/.test(script) && /\$item\.Transfer\(\)/.test(script));
ok('v2 يحوّل بغير JPEG عبر System.Drawing لا مرشح WIA', /System\.Drawing/.test(script) && /FileData\.BinaryData/.test(script));
ok('v2 بلا مرشح تحويل WIA (WIA.ImageProcess) المعروف بتعليقه', !/WIA\.ImageProcess/.test(script) && !/FilterInfos\.Item\('Convert'\)/.test(script));
ok('v2 يختار المسطح صراحةً (خاصية 3088 = 2)', /3088 2 'flatbed'/.test(script));
ok('v2 يقصّ أبعاد المسح على حجم سرير الماسح الفعلي', /Horizontal Bed Size/.test(script) && /Vertical Bed Size/.test(script));
ok('v2 يسجّل رمز HRESULT لكل فشل في scan.log (للتشخيص)', /Get-Hr/.test(script) && /direct failed hr=/.test(script));

/* ---------- 2) لا ازدواجية: ملف واحد يُشغَّل ويُحزَّم ---------- */
ok('main.js يشغّل scripts/scan.ps1', /path\.join\(ROOT, 'scripts', 'scan\.ps1'\)/.test(mainJs));
ok('لا ملف يتيم desktop/scan.ps1 (مصدر واحد للحقيقة)', !fs.existsSync(path.join(ROOT, 'scan.ps1')));
ok('build.files تحزم scripts/scan.ps1 (يصل للمثبّت)', files.includes('scripts/scan.ps1'), files);

/* ---------- 3) مسح نافذة التعريف يظهر فعلاً ---------- */
ok('مسح legacy يمرر نافذة ظاهرة (showWindow: legacy)', /\{\s*showWindow: legacy\s*\}/.test(mainJs));
ok('runProc يحترم showWindow (windowsHide معكوس)', /windowsHide: !\(opts && opts\.showWindow\)/.test(mainJs));
ok('سرد الماسحين ما زال مخفياً (بلا نافذة)', /runPS\(\['-Mode', 'list'\], 20000\)/.test(mainJs));

/* ---------- 4) إيقاف المسح يحرّر جلسة WIA بلطف أولاً ---------- */
ok('يوجد killScanChild (قتل PowerShell أولاً ثم الشجرة احتياطاً)', /const killScanChild/.test(mainJs));
ok('killScanChild يقتل العملية نفسها قبل taskkill', (() => { const b = mainJs.slice(mainJs.indexOf('const killScanChild')); return b.indexOf('c.kill()') !== -1 && b.indexOf('c.kill()') < b.indexOf('killTree(c)'); })());
ok('مهلة المسح تستدعي killScanChild لا killTree مباشرة', /timedOut = true; killScanChild\(child\)/.test(mainJs));
ok('إلغاء المسح يستدعي killScanChild', /scanCancelled = true;\s*\n\s*killScanChild\(psChild\)/.test(mainJs));
ok('قفل قديم يستدعي killScanChild', /stale scan lock released'\); killScanChild\(psChild\)/.test(mainJs));
ok('إغلاق البرنامج ما زال يقتل الشجرة كلها (will-quit)', /will-quit.*killTree\(psChild\)/.test(mainJs));

/* ---------- 5) ثوابت المسح لم تتغير ---------- */
ok('مهلة المسح المباشر ما زالت 90 ثانية (لم تُمس)', /90 \* 1000/.test(mainJs));
ok('مهلة نافذة التعريف ما زالت 5 دقائق', /5 \* 60 \* 1000/.test(mainJs));
ok('سجل التشخيص scan.log في مكتبة المستندات (_البيانات) لا قرص النظام', /const scanLog = \(\) => paths\(\)\.scanLog/.test(mainJs));

/* ---------- 6) الدقة تُقصّ على حدّ التعريف الضوئي للمصدر المختار ---------- */
// الخلفية (scan.log 2026-11-28، طابعة HP نفسها): مع المغذي مختاراً يبلغ
// التعريف الحد الأقصى 300 dpi فيرفض التعريف 600 («set xres FAILED: The
// parameter is incorrect.») فيسقط المسح صامتاً إلى 200 dpi الافتراضية.
ok('السكربت يقرأ الحد الضوئي الأفقي والعمودي من التعريف', /Horizontal Optical Resolution/.test(script) && /Vertical Optical Resolution/.test(script));
ok('السكربت يقصّ الدقة المطلوبة على الحد الضوئي ويسجّل ذلك', /dpi clamped to/.test(script) && /\$effDpi = \$maxDpi/.test(script));
ok('xres/yres يستخدمان الدقة المقصوصة لا المطلوبة', /6147 \$effDpi 'xres'/.test(script) && /6148 \$effDpi 'yres'/.test(script));
ok('حساب أبعاد المسطح يستخدم الدقة المقصوصة أيضاً', /8\.27 \* \$effDpi/.test(script) && /11\.69 \* \$effDpi/.test(script));
ok('القصّ يخفض فقط ولا يرفع أبداً (حارس maxDpi > 0 و effDpi > maxDpi)', /\$maxDpi -gt 0 -and \$effDpi -gt \$maxDpi/.test(script));
ok('القصّ يحدث بعد اختيار المصدر 3088 (الحد يعتمد على المصدر)', (() => { const i = script.indexOf("3088 1 'feeder'"); const j = script.indexOf('$effDpi = $Dpi'); return i !== -1 && j !== -1 && j > i; })());

console.log(`\n=== scan: ${pass} نجح / ${fail} فشل ===`);
process.exit(fail ? 1 : 0);
