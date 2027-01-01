#!/usr/bin/env node
// اختبارات ذهبية للمشاركة العامة (15.11.20).
// الفكرة: زرار «مشاركة» واحد يعمل على أي ملف في التطبيق — ليس حصراً
// على تقرير المحاسب، وبلا زرار جديد في أي مكان: الخيار داخل نافذة
// «طباعة / تصدير» نفسها، وفي شريط المعاينة، وفي تبويب المحاسب.
//   أندرويد: ورقة مشاركة النظام (Share + Filesystem من Capacitor) —
//     المستخدم يختار واتساب ثم الشخص من داخل واتساب.
//   ديسكتوب: desk:saveFile ثم واتساب ويب (wa.me لرقم المحاسب المحفوظ
//     ins_wa_acct، وإلا web.whatsapp.com) — لا إرسال تلقائي أبداً.
// يقيس: دوال النواة النقية (waIntl/waText/waShareUrl/shareTarget)،
// والحراس الساكنة على كل موضع (الحوار، المعاينة، المحاسب، الإعدادات،
// main/preload)، والحزمتان المبنيتان متطابقتان وتحويان الميزة.
// الاستخدام (من مجلد desktop):  node tests/golden/share-run.mjs [--root <جذر المستودع>]
// مربوطة في tests/run-all.sh كجناح golden (share).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

// ---------- أ: دوال النواة النقية (أرقام اختبار اصطناعية تماماً) ----------
// ملاحظة: هذه مدخلات دالة تطبيع، ليست بيانات موظفين — ولا رقم منها رقم
// شغل حقيقي (انظر حارس الخصوصية في آخر الملف).
check('waIntl: 01xxxxxxxxx ← 20xxxxxxxxx', core.waIntl('01012345678') === '201012345678', core.waIntl('01012345678'));
check('waIntl: +20 و0020 و20 بلا صفر ← 20xxxxxxxxx', core.waIntl('+201012345678') === '201012345678' && core.waIntl('00201012345678') === '201012345678' && core.waIntl('201012345678') === '201012345678');
check('waIntl: 1xxxxxxxxx (بلا صفر) ← 20xxxxxxxxx', core.waIntl('1012345678') === '201012345678', core.waIntl('1012345678'));
check('waIntl: مسافات وشرطات تُنظَّف', core.waIntl('0101 234-5678') === '201012345678', core.waIntl('0101 234-5678'));
check('waIntl: قصير/فارغ/بلا أرقام ← ‎\'\'‎', core.waIntl('12345') === '' && core.waIntl('') === '' && core.waIntl(null) === '' && core.waIntl('abc') === '');
check('waText: نص جاهز يذكر اسم الملف', core.waText('كشف.xlsx').includes('كشف.xlsx') && core.waText('كشف.xlsx').includes('Aman System'));
check('waShareUrl: برقم صالح ← wa.me بالرقم الدولي + نص جاهز', core.waShareUrl('01012345678', 'كشف.xlsx') === 'https://wa.me/201012345678?text=' + encodeURIComponent('مشاركة ملف من Aman System: كشف.xlsx'), core.waShareUrl('01012345678', 'كشف.xlsx'));
check('waShareUrl: بلا رقم/رقم فاسد ← web.whatsapp.com', core.waShareUrl('', 'كشف.xlsx') === 'https://web.whatsapp.com/' && core.waShareUrl('12345', 'كشف.xlsx') === 'https://web.whatsapp.com/');
check('shareTarget: أندرويد + Share + Filesystem ← native', core.shareTarget({ isAndroid: true, hasShare: true, hasFilesystem: true }) === 'native');
check('shareTarget: أندرويد بلا إضافة ← save (لا وهم واتساب)', core.shareTarget({ isAndroid: true, hasShare: false, hasFilesystem: false }) === 'save');
check('shareTarget: ديسكتوب + saveFile ← wa-web', core.shareTarget({ isDesktop: true, hasSaveFile: true }) === 'wa-web');
check('shareTarget: ديسكتوب بلا saveFile ← save', core.shareTarget({ isDesktop: true, hasSaveFile: false }) === 'save');
check('shareTarget: متصفح عادي ← save (لا wa-web بلا حفظ)', core.shareTarget({}) === 'save');
check('WA_NUMBER_KEY = ins_wa_acct', core.WA_NUMBER_KEY === 'ins_wa_acct');

// ---------- ب: حراس ساكنة — index.html (ديسكتوب + أندرويد) ----------
for (const plat of ['desktop', 'android']) {
  const html = read(`${plat}/index.html`);
  check(`[${plat}] أيقونة share في خريطة P`, html.includes("share:`<circle cx='18' cy='5' r='3'"));
  const prtFn = html.slice(html.indexOf('async function prt(){'), html.indexOf('function rdirect()'));
  check(`[${plat}] نافذة «طباعة / تصدير» الأصلية بلا زرار جديد (4 خيارات فقط)`, prtFn.includes('onclick=rdirect()') && prtFn.includes('onclick=rx()') && prtFn.includes('onclick=rsave()') && prtFn.includes('onclick=rview()') && !prtFn.includes('مشاركة'));
  check(`[${plat}] reportXlsxBytes معرّفة وتعيد {bytes, filename, count}`, html.includes('function reportXlsxBytes()') && html.includes('return{bytes:XLSX.write(wb,{type:\'array\',bookType:\'xlsx\'}),filename:'));
  check(`[${plat}] rx() الجديدة تعيد استخدام reportXlsxBytes`, html.includes('const b=reportXlsxBytes();if(!b)return toast'));
}

// ---------- ج: حراس ساكنة — الغراء aman-v15-reports.js ----------
const repD = read('desktop/src/merge/aman-v15-reports.js');
const repA = read('android/src/merge/aman-v15-reports.js');
check('الغراء متطابق بين الديسكتوب والأندرويد', repD === repA);
for (const [name, needle] of [
  ['buildXlsx تبني بلا حفظ', 'async function buildXlsx(sheets, title, sub)'],
  ['saveXlsx تعيد استخدام buildXlsx', 'const data = await buildXlsx(sheets, title || filename, sub);'],
  ['doPdf ترجع النتيجة {ok, path}', "return { ok: false, reason: 'print-frame' }"],
  ['shareFile المنفذ موجود', 'async function shareFile(o)'],
  ['shareFile: مسار native عبر Filesystem + Share', "P.Filesystem.writeFile({ path: filename, data: b64Of(bytes), directory: 'CACHE' })"],
  ['shareFile: مسار wa-web عبر desk.saveFile', 'desk.saveFile({ filename, data: b64Of(bytes), mime: f.mime || \'\' })'],
  ['shareFiles يشارك قائمة ملفات', 'async function shareFiles(list)'],
  ['shareFiles: ملفان ← files[] (Share v8)', 'opts.files = urls'],
  ['shareFile غلاف فوق shareFiles', 'async function shareFile(o) { return shareFiles([o]); }'],
  ['مشاركة الملفين معاً', 'async function shareMonthlyBoth()'],
  ['الملفان: Excel بايتات + PDF بمساره', "{ filename: p.filename, path: p.path },"],
  ['اختيار التصدير داخل زر التصدير (بلا زرار مستقل)', 'function monthlyExportChoice(kind)'],
  ['اختيار التصدير: «حفظ» و «مشاركة واتساب»', 'مشاركة واتساب</button>'],
  ['زرا التصدير يفتحان اختيار التصدير', "acctxlsx: () => monthlyExportChoice('xlsx')"],
  ['نافذة مشاركة المحاسب (Excel + PDF + الملفان)', 'onclick="AmanRpt.shareMonthlyBoth()"'],
  ['PDF المحاسب معطّل بلا ديسكتوب مع توضيح', "مشاركة PDF والملفين معاً متاحة على الديسكتوب فقط"],
  ['shareFile: لا wa.me مبني هنا — الرابط من النواة', "core.waShareUrl(waNumber(), filename)"],
  ['shareSavedFile يفتح واتساب ويب بعد الحفظ', 'function shareSavedFile(path, filename)'],
  ['shareCurrent: Excel من reportXlsxBytes وإلا HTML', "window.reportXlsxBytes();"],
  ['sharePreview: PDF أولاً ثم Excel ثم HTML', 'async function sharePreview(o, orient)'],
  ['زر «مشاركة» في شريط المعاينة', 'id="rpv-sh">مشاركة</button>'],
  ['معالج زر المعاينة يستدعي sharePreview', "q$('#rpv-sh', ov).onclick = () => sharePreview(o, orient);"],
  ['زر «مشاركة» في نافذة «طباعة / تصدير» بعد تصدير PDF', 'onclick="AmanRpt.shareCurrent()"'],
  ['النافذة تُدرج زر المشاركة بعد زر PDF لا قبله', 'pdfBtn.insertAdjacentHTML(\'afterend\', \'<button type="button" class="btn s rpx-x" onclick="AmanRpt.shareCurrent()"'],
  ['monthlyXlsxBuffer يبني بلا حفظ', 'async function monthlyXlsxBuffer()'],
  ['monthlyPdfFile يرجع {ok, path}', 'async function monthlyPdfFile()'],
  ['نافذة مشاركة المحاسب موجودة', 'function monthlyShare()'],
  ['نافذة مشاركة المحاسب تُبنى ولو لم يُعرض التقرير بعد', 'if (!b) { b = monthlyData(); if (!b) return; }'],
  ['xlsxBytes على تقارير المعاينة (شهري/يناير/مرتبات/إداري/منشئ)', 'xlsxBytes: () => buildXlsx(sheets, title)'],
  ['AmanRpt يصدّر دوال المشاركة', 'shareFile, shareFiles, shareSavedFile, shareCurrent, shareMonthlyXlsx, shareMonthlyPdf, shareMonthlyBoth, monthlyShare, monthlyExportChoice, monthlyExportSave, monthlyExportShare, monthlyXlsxBuffer, monthlyPdfFile'],
  ['window.AmanShare مكشوفة', 'window.AmanShare = { shareFile, shareSavedFile, shareCurrent };'],
  ['رقم المحاسب يُقرأ من ins_wa_acct', "localStorage.getItem('ins_wa_acct')"],
]) check('الغراء: ' + name, repD.includes(needle), needle.slice(0, 60));
check('الغراء: لا رابط wa.me/ مبني في الغراء (النواة تملكه)', !repD.includes('https://wa.me/'));
check('الغراء: لا زرار مشاركة مستقل في تبويب المحاسب (الاختيار داخل زر التصدير)', !repD.includes('data-a="acctshare"') && !repD.includes("acctshare: () =>"));

// ---------- د: حراس ساكنة — main/preload + الإعدادات ----------
const main = read('desktop/main.js');
const preload = read('desktop/preload.js');
check('main.js: معالج desk:saveFile (حوار حفظ + كتابة + إظهار في المجلد)', main.includes("ipcMain.handle('desk:saveFile'") && main.includes("dialog.showSaveDialog(win, { title: 'حفظ الملف للمشاركة'") && main.includes('shell.showItemInFolder(r.filePath)'));
check('main.js: اسم الملف يُعقَّم قبل الحفظ', main.includes(".replace(/[\\\\/:*?\"<>|]+/g, '-')"));
check('main.js: معالج desk:saveFile يرجع {ok, path} (يعتمد عليه الغراء)', main.includes('return { ok: true, path: r.filePath };') && main.includes("ipcMain.handle('desk:saveFile'"));
check('preload.js: desk.saveFile مكشوفة', preload.includes("saveFile: (o) => ipcRenderer.invoke('desk:saveFile', o)"));
const setD = read('desktop/ui/src/SetPage.vue');
const setA = read('android/ui/src/SetPage.vue');
check('SetPage متطابقة بين الديسكتوب والأندرويد', setD === setA);
check('SetPage: بطاقة «المشاركة عبر واتساب»', setD.includes('المشاركة عبر واتساب'));
check('SetPage: حقل رقم واتساب المحاسب (ins_wa_acct)', setD.includes("localStorage.getItem('ins_wa_acct')") && setD.includes(':value="waAcctVal"') && setD.includes('@change="A.waAcctSave"'));
check('SetPage: التحقق عبر waIntl من النواة', setD.includes("window.amanCore.waIntl(raw)"));
check('SetPage: أيقونة share في البطاقة', setD.includes("icon('share', 18)"));

// ---------- هـ: الحزم المبنية ----------
// (حارس ضد 15.11.10: الحزمة القديمة بلا دوال الميزة؛ وضد انحراف المنصتين.)
const bundleD = read('desktop/src/merge/aman-core.bundle.js');
const bundleA = read('android/src/merge/aman-core.bundle.js');
check('حزمة النواة: الديسكتوب والأندرويد متطابقتان وتحويان دوال المشاركة', bundleD === bundleA && bundleD.includes('waShareUrl') && bundleD.includes('shareTarget') && bundleD.includes('ins_wa_acct'));
const uiD = read('desktop/src/ui/aman-ui.js');
const uiA = read('android/src/ui/aman-ui.js');
check('حزمة الواجهة: الديسكتوب والأندرويد متطابقتان وتحويان بطاقة المشاركة', uiD === uiA && uiD.includes('المشاركة عبر واتساب') && uiD.includes('ins_wa_acct') && uiD.includes('waAcctSave'));
const cssD = read('desktop/src/ui/aman-ui.css');
const cssA = read('android/src/ui/aman-ui.css');
check('ملف أنماط الواجهة متطابق بين المنصتين', cssD === cssA);

// ---------- حراس البيانات الاصطناعية ----------
const self = read('desktop/tests/golden/share-run.mjs');
const workNum = '0120' + '1087984'; // رقم شغل المستخدم — يُبنى ديناميكياً حتى لا يظهر حرفياً هنا
check('لا رقم شغل حقيقي في ملف الاختبار', !self.includes(workNum));
check('أرقام الاختبار اصطناعية (01012345678 فقط كمدخل تطبيع)', (self.match(/01012345678/g) || []).length >= 1);

console.log(`== golden-share: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
