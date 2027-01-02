#!/usr/bin/env node
// اختبارات ذهبية لتقارير المحاسب القانوني الشهرية (2026-12-08، 15.11.15).
// الفكرة: النواة نقية (`packages/aman-core/src/monthly.js`) فتُقاس
// مباشرة بلا متصفح وبلا شبكة على بيانات اصطناعية تماماً: فلترة
// الدخول بـ start والخروج بـ end على الشهر، الترتيب بالتاريخ ثم
// الاسم (نفس ترتيب عينات نوفمبر المعتمدة)، أعمدة الدخول والخروج
// (بلا اسم شركة — الرقم التأميني للشركة فقط)، النواقص (بلا مستند
// التحاق/استقالة)، مصنف ExcelJS مطابق للعينات حرفياً (ورقة RTL،
// عنوان مدمج بالعدد، ترويسة كحلي #1F3864، بيانات 11pt، الأجر رقم)،
// وHTML الـ PDF (15.11.18: قسم لكل موظف موثَّق بصورة الاستمارة فقط بلا
// اسم، والناقص يُتخطَّى، بلا flex وبلا ارتفاع ثابت)، وشهر حر بلا قيد
// (سبتمبر أو أي شهر — السابق مجرد قيمة أولية)، ووجود التبويب
// «تقارير المحاسب القانوني الشهرية» في شاشة «التقارير والطباعة»
// مع تصدير Excel/PDF حقيقيين، ووجود الدوال في الحزمة الملتزمة.
// الاستخدام (من مجلد desktop):  node tests/golden/monthly-run.mjs [--root <جذر المستودع>]
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import * as core from '../../../packages/aman-core/src/index.js';
import * as monthly from '../../../packages/aman-core/src/monthly.js';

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

// ---------- بيانات اختبار اصطناعية تماماً ----------
const CO = { id: 'c1', name: 'شركة اختبار — بيانات اختبار', no: '3093072' };
const CO2 = { id: 'c2', name: 'شركة أخرى — بيانات اختبار', no: '3749840' };
const EMPS = [
  { id: 'e1', cid: 'c1', name: 'أحمد اختبار', insno: '100000001', nid: '29001011234567', start: '2026-09-05', wage: 3000, status: 'active', docs: [{ kind: 'التحاق', id: 'd1' }] },
  { id: 'e2', cid: 'c1', name: 'سارة اختبار', insno: '100000002', nid: '29502021234567', start: '2026-09-05', wage: 2700, status: 'active', docs: [{ kind: 'استقالة', id: 'd2' }] },
  { id: 'e3', cid: 'c1', name: 'خالد اختبار', insno: '100000003', nid: '28803151234567', start: '2026-09-20', wage: 3200, status: 'active', docs: [] },
  { id: 'e4', cid: 'c2', name: 'منى اختبار', insno: '100000004', nid: '29101011234567', start: '2026-11-01', end: '2026-09-15', job: 'عاملة', status: 'resigned', docs: [{ kind: 'استقالة', id: 'd4' }] },
  { id: 'e5', cid: 'c1', name: 'عمر اختبار', insno: '100000005', nid: '29207111234567', start: '2026-08-31', end: '2026-09-02', job: 'عامل', status: 'resigned', docs: [] },
  { id: 'e6', cid: 'c1', name: 'ليلى اختبار', insno: '100000006', nid: '29304011234567', start: '2026-09-05', wage: 5000, status: 'active', docs: [{ kind: 'التحاق', id: 'd6' }, { kind: 'التحاق', id: 'd7' }] },
];
const TINY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const LOGO = 'data:image/png;base64,LOGOCOVERLOCKUP'; // شعار اختبار مميز عن صور الاستمارات

// ---------- النواة مصدَّرة ----------
check('النواة تصدّر monthlyBuild وmonthlyXlsx وmonthlyPdfHtml وmonthlyMonthLabel وmonthlyValidMonth وmonthlyPrevMonth', typeof core.monthlyBuild === 'function' && typeof core.monthlyXlsx === 'function' && typeof core.monthlyPdfHtml === 'function' && typeof core.monthlyMonthLabel === 'function' && typeof core.monthlyValidMonth === 'function' && typeof core.monthlyPrevMonth === 'function');
check('الثوابت: أعمدة الدخول والخروج بلا اسم شركة، وأنواع المستندات التحاق/استقالة', monthly.MONTHLY_ENTRY_HEADERS.join('|') === 'الاسم|الرقم التأميني|الرقم القومي|تاريخ الدخول|الأجر التأميني|الأجر الشامل|الرقم التأميني للشركة' && monthly.MONTHLY_EXIT_HEADERS.join('|') === 'الاسم|الرقم التأميني|الرقم القومي|تاريخ الخروج|الوظيفة|الأجر التأميني|الأجر الشامل|الرقم التأميني للشركة' && monthly.MONTHLY_DOC_KIND.in === 'التحاق' && monthly.MONTHLY_DOC_KIND.out === 'استقالة');

// ---------- تسمية الشهر والشهر السابق ----------
check('تسمية الشهر: 2026-09 ← سبتمبر 2026، وغير الصالح فارغ', monthly.monthlyMonthLabel('2026-09') === 'سبتمبر 2026' && monthly.monthlyMonthLabel('2026-13') === '' && monthly.monthlyMonthLabel('') === '');
check('الشهر السابق: ديسمبر ← نوفمبر، ويناير ← ديسمبر السنة السابقة', monthly.monthlyPrevMonth('2026-12-08') === '2026-11' && monthly.monthlyPrevMonth('2027-01-15') === '2026-12');
check('شهر غير صالح يُرفض (13 أو بلا صفر بادئ)', monthly.monthlyBuild({ emps: [], companies: [], month: '2026-13', type: 'in' }).ok === false && monthly.monthlyBuild({ emps: [], companies: [], month: '2026-9', type: 'in' }).ok === false && monthly.monthlyBuild({ emps: [], companies: [], month: '', type: 'in' }).ok === false);

// ---------- بناء تقرير الدخول (سبتمبر — شهر حر لا السابق فقط) ----------
const bi = monthly.monthlyBuild({ emps: EMPS, companies: [CO, CO2], month: '2026-09', type: 'in' });
check('الدخول: 4 موظفين في سبتمبر (أحمد، سارة، خالد، ليلى) بلا عمر (أغسطس) ولا منى (نوفمبر)', bi.ok && bi.rows.length === 4 && bi.rows.map((r) => r.id).join(',') === 'e1,e2,e6,e3', bi.rows.map((r) => r.id).join(','));
check('الدخول: الترتيب بالتاريخ ثم الاسم — 2026-09-05: أحمد ثم سارة ثم ليلى، ثم خالد 2026-09-20', bi.rows.map((r) => r.name).join(',') === 'أحمد اختبار,سارة اختبار,ليلى اختبار,خالد اختبار', bi.rows.map((r) => r.name).join(','));
check('الدخول: الصف يحمل الرقم التأميني للشركة لا اسمها، والأجر رقماً', bi.rows[0].coNo === '3093072' && !('coName' in bi.rows[0]) && typeof bi.rows[0].wage === 'number' && bi.rows[0].wage === 3000 && bi.rows[0].total === 3900 && bi.totals.wage === bi.rows.reduce((x, r) => x + r.wage, 0) && bi.totals.total === bi.rows.reduce((x, r) => x + r.total, 0));
check('الدخول: العنوان بالعدد (4) والتسمية سبتمبر 2026 وأسماء الملفات', bi.title === 'كشف المنضمين عن شهر سبتمبر 2026 — عدد (4)' && bi.fileName === 'دخول-سبتمبر-2026.xlsx' && bi.pdfFileName === 'استمارات-دخول-سبتمبر-2026.pdf', bi.title);
check('الدخول: النواقص سارة وخالد فقط — أحمد وليلى لهما التحاق (استقالة سارة لا تحسب)', bi.missing.length === 2 && bi.missing.map((m) => m.id).join(',') === 'e2,e3', JSON.stringify(bi.missing));

// ---------- بناء تقرير الخروج ----------
const bo = monthly.monthlyBuild({ emps: EMPS, companies: [CO, CO2], month: '2026-09', type: 'out' });
check('الخروج: منى وعمر فقط (end في سبتمبر)، مرتبان بالتاريخ', bo.ok && bo.rows.length === 2 && bo.rows.map((r) => r.id).join(',') === 'e5,e4', bo.rows.map((r) => r.id).join(','));
check('الخروج: الصف يحمل الوظيفة والرقم التأميني للشركة', bo.rows[0].job === 'عامل' && typeof bo.rows[0].wage === 'number' && bo.rows[0].total === Math.round(bo.rows[0].wage * 1.3 / 10) * 10 && bo.rows[0].coNo === '3093072' && bo.rows[1].job === 'عاملة' && bo.rows[1].coNo === '3749840');
check('الخروج: العنوان بالعدد (2) وأسماء الملفات', bo.title === 'كشف الخارجين عن شهر سبتمبر 2026 — عدد (2)' && bo.fileName === 'خروج-سبتمبر-2026.xlsx' && bo.pdfFileName === 'استمارات-خروج-سبتمبر-2026.pdf', bo.title);
check('الخروج: النواقص عمر فقط — منى لها استقالة', bo.missing.length === 1 && bo.missing[0].id === 'e5', JSON.stringify(bo.missing));
const be = monthly.monthlyBuild({ emps: EMPS, companies: [CO, CO2], month: '2025-01', type: 'in' });
check('شهر بلا صفوف: ok وعدد (0) ونواقص فارغة', be.ok && be.rows.length === 0 && be.title.includes('عدد (0)') && be.missing.length === 0);

// ---------- مصنف Excel للدخول ----------
const wbIn = monthly.monthlyXlsx(ExcelJS, bi, TINY);
const wsIn = wbIn.getWorksheet('الكشف');
check('Excel الدخول: ورقة «الكشف» RTL', !!wsIn && wsIn.views[0] && wsIn.views[0].rightToLeft === true);
check('Excel الدخول (15.11.26): شعار أمان صورة واحدة أعلى الورقة و3 صفوف محجوزة له', wsIn.getImages().length === 1 && monthly.MONTHLY_LOGO_ROWS === 3 && [1, 2, 3].every((r) => wsIn.getRow(r).height === 24));
check('Excel الدخول: العنوان مدمج A4:F4 تحت الشعار بالعدد (4)', wsIn.getCell('A4').value === bi.title && wsIn.getCell('A4').font.size === 14 && wsIn.getCell('A4').font.bold === true && String(wsIn.getCell('A4').font.color.argb).endsWith('1F3864') && wsIn.getCell('A4').alignment.horizontal === 'center');
check('Excel الدخول: الترويسة 7 أعمدة بالأجر الشامل بجانب التأميني بخط أبيض عريض 12 على كحلي #1F3864 وموسّطة', monthly.MONTHLY_ENTRY_HEADERS.every((h, i) => wsIn.getCell(5, i + 1).value === h && wsIn.getCell(5, i + 1).font.bold === true && wsIn.getCell(5, i + 1).font.color.argb === 'FFFFFFFF' && wsIn.getCell(5, i + 1).fill.fgColor.argb === 'FF1F3864' && wsIn.getCell(5, i + 1).alignment.horizontal === 'center'));
check('Excel الدخول: 4 صفوف بيانات — الاسم يميناً 11pt والباقي موسّط، حدود رفيعة، الأجر رقم', wsIn.getCell('A6').value === 'أحمد اختبار' && wsIn.getCell('A6').font.size === 11 && wsIn.getCell('A6').alignment.horizontal === 'right' && wsIn.getCell('B6').alignment.horizontal === 'center' && wsIn.getCell('A6').border.left.style === 'thin' && typeof wsIn.getCell('E6').value === 'number' && wsIn.getCell('E6').value === 3000 && wsIn.getCell('F6').value === 3900 && wsIn.getCell('G6').value === '3093072' && wsIn.getCell('A9').value === 'خالد اختبار' && wsIn.getCell('A10').value === 'الإجمالي' && wsIn.getCell('E10').value === bi.totals.wage && wsIn.getCell('F10').value === bi.totals.total);
check('Excel الدخول: العروض A32 B16 C16 D13 E13 F13 G20 والارتفاعات 28/22/19 والتوازي الأفقي', [32, 16, 16, 13, 13, 13, 20].every((w, i) => wsIn.getColumn(i + 1).width === w) && wsIn.getRow(4).height === 28 && wsIn.getRow(5).height === 30 && wsIn.getRow(6).height === 19 && wsIn.pageSetup.orientation === 'landscape' && wsIn.pageSetup.fitToPage === true && wsIn.pageSetup.fitToWidth === 1);
const wbOut = monthly.monthlyXlsx(ExcelJS, bo, TINY);
const wsOut = wbOut.getWorksheet('الكشف');
check('Excel الخروج: الترويسة والصفوف والعروض (E16 للوظيفة) والوظيفة نصاً', wsOut.getImages().length === 1 && wsOut.getCell('A4').value === bo.title && wsOut.getCell(5, 5).value === 'الوظيفة' && wsOut.getCell('E6').value === 'عامل' && [32, 16, 16, 13, 16, 13, 13, 20].every((w, i) => wsOut.getColumn(i + 1).width === w));
const wbEmpty = monthly.monthlyXlsx(ExcelJS, be, TINY);
check('Excel شهر بلا صفوف: عنوان بعدد (0) وسطر «لا يوجد داخلون»', wbEmpty.getWorksheet('الكشف').getImages().length === 1 && wbEmpty.getWorksheet('الكشف').getCell('A4').value.includes('عدد (0)') && String(wbEmpty.getWorksheet('الكشف').getCell('A6').value).includes('لا يوجد'));
check('monthlyXlsx يرفض بلا ExcelJS وبلا بيانات صالحة', (() => { try { monthly.monthlyXlsx(null, bi); return false; } catch (e) { /* ok */ } try { monthly.monthlyXlsx(ExcelJS, { ok: false }); return false; } catch (e) { return true; } })());

// ---------- HTML الـ PDF: صور فقط بلا أسماء (15.11.18) ----------
// طلب المستخدم 2026-12-08: «انا مش عايز الاسم اللى محفوظ بيه
// اصلا» — فالـ PDF صار صور استمارات فقط: قسم واحد لكل موظف لديه
// مستند، والموظف بلا مستند يُتخطَّى (النواقص في قائمة ما قبل
// التصدير). الترتيب ما زال ترتيب الـ Excel.
const htmlIn = monthly.monthlyPdfHtml(bi, {}, LOGO);
check('PDF الدخول (15.11.26): صفحة غلاف بهوية أمان أولاً ثم قسم احتياطي بلا صور وبلا أي اسم موظف', htmlIn.includes('class="msheet mcover"') && htmlIn.indexOf('mcover') < htmlIn.indexOf('لا توجد صور') && htmlIn.includes('تقارير المحاسب القانوني الشهرية') && htmlIn.includes(bi.title) && htmlIn.includes(LOGO) && (htmlIn.match(/<section class="msheet/g) || []).length === 2 && !htmlIn.includes('أحمد اختبار') && !htmlIn.includes('سارة اختبار') && !htmlIn.includes('ليلى اختبار') && !htmlIn.includes('خالد اختبار') && htmlIn.includes('لا توجد صور استمارات مرفوعة لأي موظف في هذا التقرير') && !htmlIn.includes('لا توجد صورة استمارة التحاق مرفوعة لهذا الموظف'), String((htmlIn.match(/<section class="msheet">/g) || []).length));
const htmlPhotos = monthly.monthlyPdfHtml(bi, { e1: [{ src: TINY, name: 'form1.jpg', isImage: true }, { src: TINY, name: 'form1-back.jpg', isImage: true }], e2: [{ src: '', name: 'form1.pdf', isImage: false }] }, LOGO);
check('PDF: غلاف + قسمان فقط للموظفين الموثَّقين (أحمد بصورتين + سارة بملف PDF)، والناقصون يُتخطَّون', (htmlPhotos.match(/<section class="msheet/g) || []).length === 3 && htmlPhotos.indexOf('mcover') < htmlPhotos.indexOf(TINY) && htmlPhotos.includes('عدد صفحات الاستمارات في هذا الملف: 2'), String((htmlPhotos.match(/<section class="msheet/g) || []).length));
check('PDF: صورتان لنفس الموظف (وجه/ظهر) تظهران متتاليتين كـ img', (htmlPhotos.match(new RegExp(`<img src="${TINY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g')) || []).length === 2);
check('PDF: المستند غير المصوَّر (PDF) يظهر كسطر ملاحظة لا كصورة مكسورة', htmlPhotos.includes('المستند ملف PDF: form1.pdf') && !htmlPhotos.includes('<img src=""'));
check('PDF (15.11.18): لا يظهر أي اسم موظف ولا رقم تأميني ولا تاريخ ولا نوع استمارة في الـ HTML', !htmlPhotos.includes('أحمد اختبار') && !htmlPhotos.includes('سارة اختبار') && !htmlPhotos.includes('ليلى اختبار') && !htmlPhotos.includes('خالد اختبار') && !htmlPhotos.includes('100000001') && !htmlPhotos.includes('2026-09-05') && !htmlPhotos.includes('استمارة التحاق') && !htmlPhotos.includes('<h2>') && !htmlPhotos.includes('class="meta"'));
check('PDF: الصورة تُقيَّد بارتفاع الصفحة (max-height) والقسم لا يتقسم (break-inside:avoid)', htmlPhotos.includes('max-height:') && htmlPhotos.includes('break-inside:avoid'));
check('PDF: RTL وبلا flex وبلا ارتفاع ثابت على .msheet (تقسيم صفحات آمن)', htmlIn.includes('<html lang="ar" dir="rtl">') && !htmlIn.includes('display:flex') && !/(?:^|\n)\.msheet\{[^}]*height:/.test(htmlIn));
const htmlOut = monthly.monthlyPdfHtml(bo, { e5: [{ src: TINY, name: 'f.jpg', isImage: true }], e4: [{ src: 'data:image/png;base64,BBBB', name: 'f.jpg', isImage: true }] }, LOGO);
check('PDF الخروج: غلاف + قسمان للموثَّقين (عمر ثم منى بترتيب الـ Excel) بلا أسماء', (htmlOut.match(/<section class="msheet/g) || []).length === 3 && htmlOut.indexOf(LOGO) < htmlOut.indexOf(TINY) && htmlOut.indexOf(TINY) < htmlOut.indexOf('BBBB') && !htmlOut.includes('عمر اختبار') && !htmlOut.includes('منى اختبار'));
check('PDF شهر بلا صفوف: غلاف + قسم احتياطي «لا يوجد موظفون»', (() => { const h = monthly.monthlyPdfHtml(be, {}, LOGO); return (h.match(/<section class="msheet/g) || []).length === 2 && h.includes('mcover') && h.includes('لا يوجد موظفون في هذا التقرير'); })());
check('monthlyPdfHtml يعيد فارغاً لبيانات غير صالحة', monthly.monthlyPdfHtml({ ok: false }, {}) === '' && monthly.monthlyPdfHtml(null, {}) === '');

// ---------- الواجهة: التبويب في شاشة التقارير والطباعة ----------
const repD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
const repA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
check('التقارير: ملف الديسكتوب والأندرويد متطابقان', repD === repA);
check('التقارير: تبويب «تقارير المحاسب القانوني الشهرية» موجود بالاسم الدقيق', repD.includes('تقارير المحاسب القانوني الشهرية') && repD.includes("['acct', 'تقارير المحاسب القانوني الشهرية']"));
check('التقارير: منتقي الشهر input type=month بلا min وبلا max (أي شهر مسموح)', /type="month"[^>]*>/g.test(repD) && !/type="month"[^>]*(min|max)=/g.test(repD));
check('التقارير: النوع دخول/خروج، والافتراضي الشهر السابق عبر monthlyPrevMonth', repD.includes('value="in"') && repD.includes('value="out"') && repD.includes('دخول') && repD.includes('خروج') && repD.includes('monthlyPrevMonth'));
check('التقارير: التصدير يستدعي دوال النواة الحقيقية لا رسماً', repD.includes('monthlyBuild') && repD.includes('monthlyXlsx') && repD.includes('monthlyPdfHtml') && repD.includes('loadExcelJS') && repD.includes('getDL()') && repD.includes('doPdf('));
check('التقارير: صور الاستمارات تُحمَّل من IndexedDB عبر dbx، والنواقص تُعرض قبل التصدير وتأكيد قبل PDF ناقص', repD.includes("dbx('get'") && repD.includes('نواقص') && repD.includes('askYN('));
check('التقارير (15.11.18): تأكيد PDF الناقص وقائمة النواقص يوضحان أن الناقصين لن يظهروا في الـ PDF', repD.includes('لن يظهر الموظفون الناقصون في الـ PDF') && repD.includes('لن يظهروا فيه') && !repD.includes('سيظهر تنبيه بدل الصورة في الـ PDF') && !repD.includes('سيظهر تنبيهاً بدل الصورة لكل موظف ناقص'));

// ---------- سكان PDF يُحوَّل إلى صورة (15.11.17) ----------
// النواة لم تتغير: المستند غير المصوَّر ما زال سطر ملاحظة عند الفشل
// (الفحص أعلاه)؛ التحويل في طبقة الواجهة (monthlyLoadPhotos +
// monthlyRasterPdfFirstPage + loadPdfJs). ملفات الاستمارات عند
// المستخدم سكانات PDF لا صوراً، فكان التقرير يظهر سطر ملاحظة لكل
// موظف بدل صورة الاستمارة (بلاغ 2026-12-08 مع سكرين شوت).
const pdfD = path.join(ROOT, 'desktop', 'src', 'vendor', 'pdfjs', 'pdf.min.js');
const pdfW = path.join(ROOT, 'desktop', 'src', 'vendor', 'pdfjs', 'pdf.worker.min.js');
const pdfAD = path.join(ROOT, 'android', 'src', 'vendor', 'pdfjs', 'pdf.min.js');
const pdfAW = path.join(ROOT, 'android', 'src', 'vendor', 'pdfjs', 'pdf.worker.min.js');
const pdfMinD = existsSync(pdfD) ? readFileSync(pdfD, 'utf8') : '';
const pdfWrkD = existsSync(pdfW) ? readFileSync(pdfW, 'utf8') : '';
check('pdf.js مضمَّنة: pdf.min.js + pdf.worker.min.js موجودتان في الديسكتوب والأندرويد ومتطابقتان', existsSync(pdfD) && existsSync(pdfW) && existsSync(pdfAD) && existsSync(pdfAW) && readFileSync(pdfD, 'utf8') === readFileSync(pdfAD, 'utf8') && readFileSync(pdfW, 'utf8') === readFileSync(pdfAW, 'utf8') && pdfMinD.length > 100000 && pdfWrkD.length > 100000);
check('pdf.js مضمَّنة: pdf.min.js تعرّف pdfjsLib العالمي', pdfMinD.includes('pdfjsLib'));
check('التقارير: loadPdfJs تحمّل pdf.js كسولاً من src/vendor وتضبط workerSrc', repD.includes('function loadPdfJs()') && repD.includes('src/vendor/pdfjs/pdf.min.js') && repD.includes('GlobalWorkerOptions.workerSrc') && repD.includes('src/vendor/pdfjs/pdf.worker.min.js') && repD.includes('window.pdfjsLib'));
check('التقارير: monthlyRasterPdfFirstPage تفتح الـ PDF وتحوّل أول صفحة إلى JPEG عبر canvas', repD.includes('function monthlyRasterPdfFirstPage(') && repD.includes('getDocument({ data: bytes })') && repD.includes('getPage(1)') && repD.includes("getViewport({ scale: 2 })") && repD.includes("toDataURL('image/jpeg'"));
check('التقارير: monthlyLoadPhotos تميّز سكان PDF (MIME أو ‎.pdf) وتحوّله، وتسقط على سطر الملاحظة عند الفشل فقط', repD.includes('monthlyRasterPdfFirstPage(String(rec.data))') && repD.includes('application\\/pdf') && repD.includes('isImage: !!img') && repD.includes("list.push({ src: '', name: docName, isImage: false })"));
check('التقارير: الصور الحقيقية ما زالت تُمرَّر كما هي بلا تحويل', repD.includes("list.push({ src: String(rec.data), name: docName, isImage: true })"));

// ---------- الحزمة الملتزمة تحوي الدوال (حارس ضد 15.11.10) ----------
const bundleD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
const bundleA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-core.bundle.js'), 'utf8');
check('الحزمة: الديسكتوب والأندرويد متطابقان وتحويان monthlyBuild/monthlyXlsx/monthlyPdfHtml', bundleD === bundleA && bundleD.includes('monthlyBuild') && bundleD.includes('monthlyXlsx') && bundleD.includes('monthlyPdfHtml'));

// ---------- كل معرّف يُستدعى في دوال التبويب معرّف ----------
const M_GLOBALS = new Set(['String', 'Number', 'Boolean', 'Array', 'Object', 'JSON', 'Math', 'Date', 'RegExp', 'Error', 'TypeError', 'ReferenceError', 'RangeError', 'Promise', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'console', 'window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'location', 'fetch', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'URL', 'Blob', 'Intl', 'Map', 'Set', 'Symbol', 'BigInt', 'structuredClone', 'requestAnimationFrame', 'btoa', 'atob', 'Proxy', 'Reflect', 'ArrayBuffer', 'Uint8Array', 'TextEncoder', 'TextDecoder', 'queueMicrotask', 'alert', 'confirm', 'prompt', 'dbx']); // dbx عام من aman-v12-library.js (IndexedDB ins_docs)
const M_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'function', 'new', 'else', 'do', 'case', 'delete', 'void', 'in', 'of', 'instanceof', 'throw', 'try', 'finally', 'with', 'yield', 'await', 'class', 'extends', 'super', 'this']);
function mFnBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let i = src.indexOf('{', start);
  let depth = 0, quote = null, line = false, block = false;
  for (; i < src.length; i++) {
    const ch = src[i], nx = src[i + 1];
    if (line) { if (ch === '\n') line = false; continue; }
    if (block) { if (ch === '*' && nx === '/') { block = false; i++; } continue; }
    if (quote) { if (ch === '\\') { i++; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { line = true; continue; }
    if (ch === '/' && nx === '*') { block = true; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function mStrip(body) {
  let out = '', quote = null, line = false, block = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i], nx = body[i + 1];
    if (line) { out += ch === '\n' ? '\n' : ' '; if (ch === '\n') line = false; continue; }
    if (block) { if (ch === '*' && nx === '/') { out += '  '; block = false; i++; } else out += ' '; continue; }
    if (quote) { if (ch === '\\') { out += '  '; i++; continue; } if (ch === quote) { quote = null; out += ch; } else out += ' '; continue; }
    if (ch === '/' && nx === '/') { line = true; out += '  '; i++; continue; }
    if (ch === '/' && nx === '*') { block = true; out += '  '; i++; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; out += ch; continue; }
    out += ch;
  }
  return out;
}
function mDefinedNames(src) {
  const defs = new Set();
  for (const m of src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) defs.add(m[1]);
  for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) defs.add(m[1]);
  for (const m of src.matchAll(/,\s*([A-Za-z_$][\w$]*)\s*=/g)) defs.add(m[1]);
  return defs;
}
function mMissingRefs(repSrc, idxSrc, libSrc) {
  const defs = new Set([...mDefinedNames(repSrc), ...mDefinedNames(idxSrc), ...mDefinedNames(libSrc)]);
  const missing = new Set();
  for (const fn of ['monthlyData', 'monthlyDefaultMo', 'tabAcct', 'monthlyXlsxDL', 'monthlyPdfDL', 'monthlyLoadPhotos', 'monthlyMissingHtml']) {
    const body = mFnBody(repSrc, fn);
    if (!body) { missing.add(`(الدالة ${fn} غير موجودة)`); continue; }
    for (const d of mDefinedNames(body)) defs.add(d);
    const clean = mStrip(body);
    for (const m of clean.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (M_KEYWORDS.has(name) || M_GLOBALS.has(name) || defs.has(name)) continue;
      missing.add(name);
    }
  }
  return [...missing].sort();
}
{
  const idxD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const libD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v12-library.js'), 'utf8');
  const missD = mMissingRefs(repD, idxD, libD);
  check('تقارير المحاسب: كل معرّف يُستدعى في دوال التبويب معرّف (ديسكتوب)', missD.length === 0, missD.join(', '));
  const idxA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const libA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v12-library.js'), 'utf8');
  const missA = mMissingRefs(repA, idxA, libA);
  check('تقارير المحاسب: كل معرّف يُستدعى في دوال التبويب معرّف (أندرويد)', missA.length === 0, missA.join(', '));
}

// ---------- حراس البيانات الاصطناعية ----------
check('بيانات الاختبار اصطناعية: لا رقم شغل ولا تليفونات حقيقية', JSON.stringify(EMPS).indexOf('01201087984') === -1 && !/01[0125]\d{8}/.test(JSON.stringify(EMPS).replace(/\d{14}/g, '#')));

console.log(`== golden-monthly: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
