#!/usr/bin/env node
// اختبارات ذهبية لنموذج 2 — تحديث بيانات أجور المؤمن عليهم (2026-12-02،
// أُعيدت على الموكب v2 المعتمد 2026-12-03).
// الفكرة: نواة نموذج 2 نقية (`packages/aman-core/src/form2.js`) فتُقاس
// مباشرة بلا متصفح وبلا شبكة على بيانات اصطناعية تماماً: الترتيب
// بالرقم التأميني، والأجر الشامل (×1.3 مقرباً لأقرب 10)، واستبعاد
// المستقيلين وبلا-رقم-تأميني (بتنبيه قبل أي استبعاد)، وتواريخ آخر
// الشهر، ورفض التوليد بلا تاريخ تحرير، وHTML الطباعة الكامل (A4
// أفقي على ورق أبيض — شريط #00B0F0، 4 أعمدة، أرقام كاملة بلا
// مربعات، بلا قسم مقدم الطلب، قانون 148، إجماليات عامة فوق الجدول)،
// ومصنف ExcelJS على قالب الإكسل المرجعي (4 أعمدة ظاهرة + سطرا
// إجماليات، بلا عمودين مخفيين)، وتضمين ExcelJS في الحزمة،
// وتطابق المنصتين.
// الاستخدام (من مجلد desktop):  node tests/golden/form2-run.mjs [--root <جذر المستودع>]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import * as core from '../../../packages/aman-core/src/index.js';
import * as form2 from '../../../packages/aman-core/src/form2.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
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
const APP = { name: 'مقدم اختبار', cap: 'مدير', office: 'مكتب اختبار', insno: '777777777', phone: '01000000001', nid: '29001011234567' };
const CO = { id: 'c1', name: 'شركة اختبار — بيانات اختبار', no: '12345', addr: 'عنوان اختبار', sector: 'خاص', comReg: '111111', comRegU: '333333', taxReg: '222222' };
const CO2 = { id: 'c2', name: 'شركة أخرى — بيانات اختبار', no: '99999', addr: '', sector: '', comReg: '', taxReg: '' };
const EMPS = [
  { id: 'e1', cid: 'c1', name: 'موظف أول اختبار', insno: '100000001', nid: '29001011234567', start: '2020-01-15', wage: 5000, status: 'active' },
  { id: 'e2', cid: 'c1', name: 'موظف ثان اختبار', insno: '100000002', nid: '29502021234567', start: '2021-03-31', wage: 5001, status: 'active' },
  { id: 'e3', cid: 'c1', name: 'موظف ثالث اختبار', insno: '99999999', nid: '28803151234567', start: '2022-06-01', wage: 6000, status: 'active' },
  { id: 'e4', cid: 'c1', name: 'موظف رابع اختبار', insno: '', nid: '29207111234567', start: '2023-01-10', wage: 7000, status: 'active' },
  { id: 'e5', cid: 'c1', name: 'موظف خامس اختبار', insno: '100000005', nid: '29101011234567', start: '2019-05-01', wage: 8000, status: 'resigned' },
  { id: 'e6', cid: 'c1', name: 'موظف سادس اختبار', insno: '100000003', nid: '29304011234567', start: '2024-02-15', wage: 5005, status: 'active' },
  { id: 'e7', cid: 'c2', name: 'موظف شركة أخرى اختبار', insno: '100000001', nid: '29405011234567', start: '2020-03-01', wage: 9000, status: 'active' },
];
const BASE = { emps: EMPS, companies: [CO, CO2], app: APP, coId: 'c1', month: '2027-01', issued: '2026-12-02', today: '2026-12-02' };
const d = form2.form2Build(BASE);
const LOGO_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const LOGO_URL = `data:image/png;base64,${LOGO_B64}`;

// ---------- النواة مصدَّرة ----------
check('النواة تصدّر form2Build وform2PrintHtml وform2Xlsx', typeof core.form2Build === 'function' && typeof core.form2PrintHtml === 'function' && typeof core.form2Xlsx === 'function');
check('الثوابت: الشهر الافتراضي يناير 2027 و«مدير مسئول» والعنوان الرسمي', form2.FORM2_DEFAULT_MONTH === '2027-01' && form2.FORM2_DECLARATION_ROLE === 'مدير مسئول' && form2.FORM2_TITLE === 'طلب اشتراك منشأة أو إخطار تعديل أجور المؤمن عليهم');

// ---------- البناء: الترتيب والأجر الشامل والاستبعاد ----------
check('البناء ينجح بالمدخلات الكاملة', d.ok === true, d.error || '');
check('الترتيب بالرقم التأميني تصاعدياً (99999999 أولاً ثم 100000001..3)', d.ok && d.rows.map((r) => r.insno).join(',') === '99999999,100000001,100000002,100000003', d.ok ? d.rows.map((r) => r.insno).join(',') : '');
check('الأجر الشامل ×1.3 لأقرب 10 (5000←6500، 5001←6500، 6000←7800، 5005←6510)', d.ok && d.rows.map((r) => r.total).join(',') === '7800,6500,6500,6510', d.ok ? d.rows.map((r) => r.total).join(',') : '');
check('الإجماليات: 4 صفوف ومجموع الأجور 21006 والشامل 27310', d.ok && d.counts.n === 4 && d.counts.sumW === 21006 && d.counts.sumT === 27310, d.ok ? JSON.stringify(d.counts) : '');
check('المستقيل يُستبعد ويُعدّ (e5 مستقيل واحد) وموظف الشركة الأخرى لا يدخل', d.ok && d.counts.resigned === 1 && !d.rows.some((r) => r.id === 'e5' || r.id === 'e7'), d.ok ? JSON.stringify(d.counts) : '');
check('بلا-رقم-تأميني: تنبيه قبل الاستبعاد (e4 في noIns لا في الصفوف)', d.ok && d.counts.noIns === 1 && d.noIns.length === 1 && d.noIns[0].id === 'e4' && !d.rows.some((r) => r.id === 'e4'), d.ok ? JSON.stringify(d.noIns) : '');
check('تواريخ آخر الشهر: e2 (2021-03-31) معلَّم والمقترح أول الشهر التالي 2021-04-01', d.ok && d.counts.monthEnd === 1 && d.monthEnd.length === 1 && d.monthEnd[0].id === 'e2' && d.monthEnd[0].proposed === '2021-04-01', d.ok ? JSON.stringify(d.monthEnd) : '');
check('غير آخر الشهر بلا اقتراح (e1 تاريخ 2020-01-15)', d.ok && d.rows.find((r) => r.id === 'e1').monthEnd === false && d.rows.find((r) => r.id === 'e1').proposedStart === '', d.ok ? '' : '');
check('الأرقام كاملة في خلية واحدة بلا مربعات (تأميني 99999999 وقومي 14 رقماً)', d.ok && d.rows[0].insno === '99999999' && d.rows[0].nid === '28803151234567' && !('insBoxes' in d.rows[0]) && !('nidBoxes' in d.rows[0]), d.ok ? JSON.stringify(d.rows[0]) : '');
check('الرأس: الهيئة والمكتب ومقدم الطلب والمنشأة ورقمها والسجلات الثلاثة', d.ok && d.header.authority === 'الهيئة القومية للتأمين الاجتماعي' && d.header.office === 'مكتب اختبار' && d.header.appName === 'مقدم اختبار' && d.header.cName === CO.name && d.header.cNo === '12345' && d.header.comReg === '111111' && d.header.comRegU === '333333' && d.header.taxReg === '222222', d.ok ? JSON.stringify(d.header) : '');
check('الإقرار باسم مقدم الطلب وبصفة «مدير مسئول» الثابتة وبالقانون 148', d.ok && d.declaration.startsWith('أقر أنا مقدم اختبار بصفتي مدير مسئول بأن') && d.declaration.includes('القانون رقم ١٤٨ لسنة ٢٠١٩') && !d.declaration.includes('رقم ٤٨ لسنة'), d.ok ? d.declaration.slice(0, 80) : '');
check('اسم الملف: نموذج-2-تحديث-أجور-…-يناير-٢٠٢٧.xlsx', d.ok && d.fileName === `نموذج-2-تحديث-أجور-${CO.name}-يناير-٢٠٢٧.xlsx`, d.ok ? d.fileName : '');
check('الشهر الافتراضي يناير 2027 عند غياب المدخل', form2.form2Build({ ...BASE, month: '' }).month === '2027-01');
check('رفض التوليد عند غياب تاريخ التحرير (بلا قيمة افتراضية)', (() => { const r = form2.form2Build({ ...BASE, issued: '' }); return !r.ok && r.error === 'أدخل تاريخ التحرير (تحريراً في) أولاً'; })());
check('رفض التوليد عند غياب الشركة', (() => { const r = form2.form2Build({ ...BASE, coId: 'cX' }); return !r.ok && r.error === 'اختر الشركة أولاً'; })());
check('تاريخ التحرير يظهر بصيغة عربية (٠٢/١٢/٢٠٢٦) في كل الصفحات', d.ok && d.issuedLabel === '٠٢/١٢/٢٠٢٦', d.ok ? d.issuedLabel : '');

// ---------- HTML الطباعة الكامل (الموكب v2) ----------
const EAGLE_URL = `data:image/png;base64,${LOGO_B64}`;
const html = form2.form2PrintHtml(d, LOGO_URL, false, EAGLE_URL);
check('HTML الطباعة: أفقي A4 (@page size A4 landscape)', html.includes('@page{size:A4 landscape'));
check('HTML الطباعة: الشريط الأزرق #00B0F0 بالهيئة والصندوقين والجمهورية والوزارة', html.includes('#00b0f0') && html.includes('الهيئة القومية للتأمين الاجتماعي') && html.includes('صندوقى العاملين بقطاع الاعمال العام والخاص والحكومى') && html.includes('جمهورية مصر العربية') && html.includes('وزارة التضامن الاجتماعي'));
check('HTML الطباعة: اللوجو الدائري والنسر صورتان في الشريط', html.includes(`<img class="logo" src="${LOGO_URL}"`) && html.includes(`<img class="eagle" src="${EAGLE_URL}"`));
check('HTML الطباعة: اسم المنشأة ورقمها مملوءان من الشركة المختارة ومنطقة/مكتب مربعات فاضية للكتابة', html.includes('اسم المنشأة:') && html.includes('رقم المنشأة:') && html.includes('منطقة:') && html.includes('مكتب:') && html.includes(`class="wbox">${CO.name}</span>`) && html.includes('class="wbox">12345</span>') && html.includes('class="wbox"></span>'));
check('HTML الطباعة: العنوان الرسمي بلا شهر', html.includes('طلب اشتراك منشأة أو إخطار تعديل أجور المؤمن عليهم') && !html.includes('في يناير ٢٠٢٧'));
check('HTML الطباعة: سطرا الإجماليات فوق الجدول (4 عاملا و٢١٠٠٦) مرة واحدة', html.includes('إجمالي عدد المؤمن عليهم: ٤ عاملا') && html.includes('إجمالي الأجور التأمينية الشهرية بعد التعديل: ٢١٠٠٦') && html.split('إجمالي عدد المؤمن عليهم').length === 2, html.slice(html.indexOf('إجمالي عدد'), html.indexOf('إجمالي عدد') + 120));
check('HTML الطباعة: الجدول 4 أعمدة فقط (تأميني/اسم/تأميني+شامل بعد التعديل)', html.includes('الرقم التأميني') && html.includes('إسم المؤمن علية') && html.includes('الأجر الشهرى بعد التعديل') && html.includes('التأميني</th>') && html.includes('الشامل</th>') && !html.includes('الرقم القومي') && !html.includes('تاريخ الالتحاق') && !html.includes('أجر الاشتراك'));
check('HTML الطباعة: بلا قسم «بيانات مقدم الطلب / المنشأة» وبلا مربعات أرقام', !html.includes('بيانات مقدم الطلب') && !html.includes('رقم السجل التجاري') && !html.includes('رقم السجل الضريبي') && !html.includes('class="dg"'));
check('HTML الطباعة: الأرقام كاملة في خلية واحدة والأسماء موسّطة (صف أول: ٩٩٩٩٩٩٩٩، ٦٠٠٠، ٧٨٠٠)', html.includes('<td class="num">٩٩٩٩٩٩٩٩</td>') && html.includes('<td class="name">موظف ثالث اختبار</td>') && html.includes('<td class="num">٦٠٠٠</td>') && html.includes('<td class="num">٧٨٠٠</td>') && html.includes('td.name{text-align:center'));
check('HTML الطباعة: بلا flex وبلا ارتفاع ثابت على الصفحة (تقسيم صفحات آمن)', !html.includes('display:flex') && !html.includes('height:297mm') && html.includes('body{width:283mm;'));
check('HTML الطباعة: الإقرار (148) والتوقيع و«تحريراً في» يمين قبل التوقيع يسار', html.includes('إقرار') && html.includes('بصفتي مدير مسئول') && html.includes('القانون رقم ١٤٨') && html.includes('توقيع صاحب العمل أو المدير المسئول') && html.includes('تحريراً في: ٠٢/١٢/٢٠٢٦') && html.indexOf('تحريراً في: ٠٢/١٢/٢٠٢٦') < html.indexOf('توقيع صاحب العمل'));
check('HTML الطباعة: بيانات غير صالحة تعيد سلسلة فارغة', form2.form2PrintHtml(null, '', false) === '' && form2.form2PrintHtml({ ok: false }, '', false) === '');

// ---------- مصنف ExcelJS (قالب الإكسل المرجعي: 4 أعمدة) ----------
let wb = null;
try { wb = form2.form2Xlsx(ExcelJS, d, LOGO_B64, LOGO_B64); } catch (e) { wb = null; }
check('مصنف ExcelJS يُبنى بلا رمي', wb !== null);
if (wb) {
  const ws = wb.getWorksheet('نموذج 2');
  check('الورقة «نموذج 2» باتجاه RTL و4 أعمدة فقط', !!ws && ws.views[0] && ws.views[0].rightToLeft === true && ws.columnCount === 4);
  check('رأس الورقة: الهيئة والصندوقان والجمهورية والوزارة والمنشأة ورقمها والمكتب والعنوان', !!ws && ws.getCell('B1').value === 'الهيئة القومية للتأمين الاجتماعي' && ws.getCell('C1').value === 'جمهورية مصر العربية' && ws.getCell('B2').value === 'صندوقى العاملين بقطاع الاعمال العام والخاص والحكومى' && ws.getCell('C2').value === 'وزارة التضامن الاجتماعي' && String(ws.getCell('A3').value).includes(CO.name) && String(ws.getCell('C3').value).includes('12345') && String(ws.getCell('C4').value).includes('مكتب اختبار') && ws.getCell('A5').value === 'طلب اشتراك منشأة أو إخطار تعديل أجور المؤمن عليهم');
  check('رأس الورقة: الصندوقان موسّطة تحت الهيئة والوزارة موسّطة تحت جمهورية', !!ws && ws.getCell('B2').alignment && ws.getCell('B2').alignment.horizontal === 'center' && ws.getCell('C2').alignment && ws.getCell('C2').alignment.horizontal === 'center' && ws.getCell('C1').alignment && ws.getCell('C1').alignment.horizontal === 'center', ws ? `B2=${ws.getCell('B2').alignment && ws.getCell('B2').alignment.horizontal} C1=${ws.getCell('C1').alignment && ws.getCell('C1').alignment.horizontal} C2=${ws.getCell('C2').alignment && ws.getCell('C2').alignment.horizontal}` : '');
  check('سطرا الإجماليات فوق الجدول (4 عاملا و21006) بلا صف إجمالي أسفل الجدول', !!ws && String(ws.getCell('A6').value).includes('4 عاملا') && String(ws.getCell('C6').value).includes('21006') && ws.getCell('A14').value == null && ws.getCell('B14').value == null, ws ? `A14=${ws.getCell('A14').value}` : '');
  check('عناوين الأعمدة الأربعة (صفا 8–9): تأميني/اسم/تأميني+شامل بعد التعديل', !!ws && ws.getCell('A8').value === 'الرقم التأميني' && ws.getCell('B8').value === 'إسم المؤمن علية' && ws.getCell('C8').value === 'الأجر الشهرى بعد التعديل' && ws.getCell('C9').value === 'التأميني' && ws.getCell('D9').value === 'الشامل');
  check('بلا عمودين مخفيين: لا «الحد الأدنى» ولا «الأجر السابق» في أي خلية', !!ws && (() => { for (let r = 1; r <= 13; r++) for (let c = 1; c <= 4; c++) { const v = String(ws.getCell(r, c).value || ''); if (v.includes('الحد الأدنى') || v.includes('الأجر السابق')) return false; } return true; })());
  check('صف البيانات الأول (10): تأميني نصاً والاسم والأجران', !!ws && ws.getCell('A10').value === '99999999' && typeof ws.getCell('A10').value === 'string' && ws.getCell('B10').value === 'موظف ثالث اختبار' && ws.getCell('C10').value === 6000 && ws.getCell('D10').value === 7800, ws ? `A10=${ws.getCell('A10').value} (${typeof ws.getCell('A10').value}) B10=${ws.getCell('B10').value}` : '');
  check('الطباعة من Excel: أفقي A4 وتكرار صفوف الرأس 1:9 وتذييل «تحريراً في»', !!ws && ws.pageSetup.orientation === 'landscape' && ws.pageSetup.paperSize === 9 && ws.pageSetup.printTitlesRow === '1:9' && String(ws.headerFooter && ws.headerFooter.oddFooter).includes('تحريراً في: ٠٢/١٢/٢٠٢٦'), ws ? `${ws.pageSetup.orientation}/${ws.pageSetup.printTitlesRow}/${ws.headerFooter && ws.headerFooter.oddFooter}` : '');
  check('اللوجو والنسر صورتان عائمتان أعلى الورقة', !!ws && ws.getImages().length === 2, ws ? String(ws.getImages().length) : '');
  check('النسر عند العمود C يمين جمهورية (لا D حتى لا يغطي نص جمهورية الموسّط)', !!ws && ws.getImages().length === 2 && ws.getImages()[1].range && ws.getImages()[1].range.tl.col === 2 && ws.getImages()[1].range.tl.row === 0, ws ? ws.getImages().map((im) => { const t = im.range && im.range.tl; return t ? `${t.col},${t.row}` : '?'; }).join(' | ') : '');
}
check('form2Xlsx يرفض بلا ExcelJS وبلا بيانات صالحة', (() => { try { form2.form2Xlsx(null, d, ''); return false; } catch (e) { /* متوقع */ } try { form2.form2Xlsx(ExcelJS, { ok: false }, ''); return false; } catch (e) { return true; } })());
// ---------- دورة كاملة: الكتابة والقراءة (تسلسل الطباعة والتذييل) ----------
// درس: ws.printTitleRows وws.oddFooter خاصيتان لا تُسلسلان في
// ExcelJS 4.4.0 — الصحيح pageSetup.printTitlesRow و
// headerFooter.oddFooter، وهنا يُثبت وصولهما إلى الملف فعلاً.
if (wb) {
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  const ws2 = wb2.getWorksheet('نموذج 2');
  check('دورة كاملة: تكرار صفوف الرأس وتذييل «تحريراً في» يصلان إلى الملف', !!ws2 && ws2.pageSetup.printTitlesRow === '1:9' && String(ws2.headerFooter && ws2.headerFooter.oddFooter).includes('تحريراً في: ٠٢/١٢/٢٠٢٦'), ws2 ? `${ws2.pageSetup.printTitlesRow}/${ws2.headerFooter && ws2.headerFooter.oddFooter}` : '');
}
// الرقم التأميني بصفر بادئ يبقى نصاً في Excel (لا يُفقد الصفر).
{
  const coZ = { id: 'cZ', name: 'شركة الصفر البادئ — بيانات اختبار', no: '1', addr: '', sector: '', comReg: '', comRegU: '', taxReg: '' };
  const eZ = [{ id: 'z1', cid: 'cZ', name: 'موظف الصفر اختبار', insno: '012345678', nid: '29001011234567', start: '2020-01-15', wage: 2700, status: 'active' }];
  const dz = form2.form2Build({ emps: eZ, companies: [coZ], app: APP, coId: 'cZ', month: '2027-01', issued: '2026-12-02', today: '2026-12-02' });
  let wbz = null;
  try { wbz = dz.ok ? form2.form2Xlsx(ExcelJS, dz, LOGO_B64, LOGO_B64) : null; } catch (e) { wbz = null; }
  const wsz = wbz && wbz.getWorksheet('نموذج 2');
  check('Excel: رقم تأميني بصفر بادئ (012345678) يبقى نصاً كاملاً', !!wsz && wsz.getCell('A10').value === '012345678' && typeof wsz.getCell('A10').value === 'string', wsz ? String(wsz.getCell('A10').value) : '');
  const htmlz = dz.ok ? form2.form2PrintHtml(dz, LOGO_URL, false, EAGLE_URL) : '';
  check('الطباعة: رقم تأميني بصفر بادئ يظهر كاملاً (٠١٢٣٤٥٦٧٨)', htmlz.includes('<td class="num">٠١٢٣٤٥٦٧٨</td>'));
}

// ---------- تطابق المنصتين والربط ----------
{
  const readBoth = (rel) => [readFileSync(path.join(ROOT, 'desktop', rel), 'utf8'), readFileSync(path.join(ROOT, 'android', rel), 'utf8')];
  const [repD, repA] = readBoth(path.join('src', 'merge', 'aman-v15-reports.js'));
  const [cssD, cssA] = readBoth(path.join('src', 'merge', 'aman-v15-reports.css'));
  const [logoD, logoA] = [readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'nosi-logo.png')), readFileSync(path.join(ROOT, 'android', 'src', 'forms', 'nosi-logo.png'))];
  const [roundD, roundA] = [readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'nosi-logo-round.png')), readFileSync(path.join(ROOT, 'android', 'src', 'forms', 'nosi-logo-round.png'))];
  const [eagleD, eagleA] = [readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'eagle.png')), readFileSync(path.join(ROOT, 'android', 'src', 'forms', 'eagle.png'))];
  const [bundleD, bundleA] = readBoth(path.join('src', 'merge', 'aman-core.bundle.js'));
  const [vendD, vendA] = [readFileSync(path.join(ROOT, 'desktop', 'src', 'vendor', 'exceljs', 'exceljs.min.js')), readFileSync(path.join(ROOT, 'android', 'src', 'vendor', 'exceljs', 'exceljs.min.js'))];
  const vendNpm = readFileSync(path.join(ROOT, 'desktop', 'node_modules', 'exceljs', 'dist', 'exceljs.min.js'));
  const pkgD = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  const pkgA = JSON.parse(readFileSync(path.join(ROOT, 'android', 'package.json'), 'utf8'));
  const lockD = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package-lock.json'), 'utf8'));
  const lockA = JSON.parse(readFileSync(path.join(ROOT, 'android', 'package-lock.json'), 'utf8'));
  const prep = readFileSync(path.join(ROOT, 'android', 'scripts', 'prepare-www.mjs'), 'utf8');
  const idxD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const idxA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  check('تقرير التقارير (المنصتان، متطابق) يحوي تبويب نموذج 2 وتصدير ExcelJS الكسول', repD === repA && repD.includes('نموذج 2') && repD.includes('form2Build') && repD.includes('exceljs'));
  check('غراء نموذج 2 يعرّف المراجع (F2 من window.amanCore + loadExcelJS المضمَّن + NOSI64/EAGLE64)', repD.includes('const F2 = () =>') && repD.includes('window.amanCore') && repD.includes('function loadExcelJS()') && repD.includes("src/vendor/exceljs/exceljs.min.js") && !repD.includes('node_modules/exceljs') && repD.includes('let NOSI64') && repD.includes('src/forms/nosi-logo-round.png') && repD.includes('const nosiB64 = () =>') && repD.includes('let EAGLE64') && repD.includes('src/forms/eagle.png') && repD.includes('const eagleB64 = () =>'));
  check('غراء نموذج 2 يمرّر النسر للطباعة والإكسل (form2PrintHtml بـ EAGLE64 وform2Xlsx بـ eagleB64)', repD.includes("form2PrintHtml(d, NOSI64 || '', pv, EAGLE64 || '')") && repD.includes('form2Xlsx(EJ, d, nosiB64(), eagleB64())'));
  check('تبويب نموذج 2 فيه خانة «رقم السجل التجاري الموحد» وتُحفظ مع الشركة', repD.includes('data-f="f2.comRegU"') && repD.includes("co.comRegU = (f.comRegU || '').trim()") && repD.includes("k === 'comRegU'"));
  check('ملف CSS للتقارير متطابق بين المنصتين', cssD === cssA);
  check('لوجو الهيئة متطابق بايتاً بين المنصتين', logoD.equals(logoA) && logoD.length > 0);
  check('اللوجو الدائري متطابق بايتاً بين المنصتين (213×211)', roundD.equals(roundA) && roundD.length > 0);
  check('النسر PNG متطابق بايتاً بين المنصتين (600×815)', eagleD.equals(eagleA) && eagleD.length > 0 && eagleD[0] === 0x89 && eagleD[1] === 0x50 && eagleD[2] === 0x4e && eagleD[3] === 0x47);
  check('الحزمتان المبنيتان متطابقتان وتحملان form2Build', bundleD === bundleA && bundleD.includes('form2Build'));
  check('ExcelJS المضمَّنة متطابقة بين المنصتين ومطابقة لـ 4.4.0 المثبتة', vendD.equals(vendA) && vendD.equals(vendNpm) && vendD.length > 100000, `${vendD.length} بايت`);
  check('ExcelJS المضمَّنة تعمل فعلاً (تبني مصنف نموذج 2 من الملف نفسه)', (() => { try { const Vendored = require(path.join(ROOT, 'desktop', 'src', 'vendor', 'exceljs', 'exceljs.min.js')); const w = form2.form2Xlsx(Vendored, d, LOGO_B64, LOGO_B64); return !!w && !!w.getWorksheet('نموذج 2'); } catch (e) { return false; } })());
  check('ExcelJS 4.4.0 في package.json والقفل في المنصتين', pkgD.dependencies.exceljs === '4.4.0' && pkgA.dependencies.exceljs === '4.4.0' && lockD.packages['node_modules/exceljs'].version === '4.4.0' && lockA.packages['node_modules/exceljs'].version === '4.4.0');
  check('prepare-www بلا نسخة node_modules لـ exceljs ويتحقق من الملف المضمَّن', !prep.includes('node_modules/exceljs') && prep.includes('src/vendor/exceljs/exceljs.min.js'));
  check('تعديل الشركة في المنصتين فيه حقل «رقم السجل التجاري الموحد»', idxD.includes("k:'comRegU'") && idxD.includes('رقم السجل التجاري الموحد') && idxA.includes("k:'comRegU'") && idxA.includes('رقم السجل التجاري الموحد'));
}

// ---------- حارس مراجع نموذج 2: لا معرّف غير معرّف ----------
// درس PR #80: سطر واحد في f2Data استدعى `appData()` غير المعرّفة أصلاً
// (ومعه `todayStr()` المحصورة داخل IIFE في ملف آخر) فكسر نموذج 2 كاملاً
// منذ شحنه — أي إدخال للشركة + التاريخ كان يرمي ReferenceError ويكسر
// إعادة رسم الشاشة وتركيبها. الحارس: كل معرّف يُستدعى داخل f2Data
// وtabForm2 يجب أن يكون معرّفاً في ملف التقارير نفسه أو في index.html
// الخاص بالمنصة (أو من عموميات JS)، وإلا فشل الاختبار قبل أن يتسرب
// المرجع غير المعرّف إلى التطبيق. التحليل نصي (بلا مفسّر كامل) ويكفي
// لهاتين الدالتين: بلا قوالب حرفية وبلا تعابير نمطية فيها أقواس.
const F2_GLOBALS = new Set(['String', 'Number', 'Boolean', 'Array', 'Object', 'JSON', 'Math', 'Date', 'RegExp', 'Error', 'TypeError', 'ReferenceError', 'RangeError', 'Promise', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'console', 'window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'location', 'fetch', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'URL', 'Blob', 'Intl', 'Map', 'Set', 'Symbol', 'BigInt', 'structuredClone', 'requestAnimationFrame', 'btoa', 'atob', 'Proxy', 'Reflect', 'ArrayBuffer', 'Uint8Array', 'TextEncoder', 'TextDecoder', 'queueMicrotask', 'alert', 'confirm', 'prompt']);
const F2_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'function', 'new', 'else', 'do', 'case', 'delete', 'void', 'in', 'of', 'instanceof', 'throw', 'try', 'finally', 'with', 'yield', 'await', 'class', 'extends', 'super', 'this']);
function f2FnBody(src, name) {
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
function f2Strip(body) {
  // يستبدل السلاسل والتعليقات بمسافات (يحافظ على مواضع الرموز).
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
function f2DefinedNames(src) {
  const defs = new Set();
  for (const m of src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) defs.add(m[1]);
  for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) defs.add(m[1]);
  // معلِنات متتابعة في سلسلة const واحدة (مثل AP وtoday في index.html).
  for (const m of src.matchAll(/,\s*([A-Za-z_$][\w$]*)\s*=/g)) defs.add(m[1]);
  return defs;
}
function f2MissingRefs(repSrc, idxSrc) {
  const defs = new Set([...f2DefinedNames(repSrc), ...f2DefinedNames(idxSrc)]);
  const missing = new Set();
  for (const fn of ['f2Data', 'tabForm2']) {
    const body = f2FnBody(repSrc, fn);
    if (!body) { missing.add(`(الدالة ${fn} غير موجودة)`); continue; }
    for (const d of f2DefinedNames(body)) defs.add(d);
    const clean = f2Strip(body);
    for (const m of clean.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (F2_KEYWORDS.has(name) || F2_GLOBALS.has(name) || defs.has(name)) continue;
      missing.add(name);
    }
  }
  return [...missing].sort();
}
{
  const repD2 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
  const repA2 = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
  const idxD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const idxA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const missD = f2MissingRefs(repD2, idxD);
  const missA = f2MissingRefs(repA2, idxA);
  check('نموذج 2: كل معرّف يُستدعى في f2Data/tabForm2 معرّف (ديسكتوب)', missD.length === 0, missD.join(', '));
  check('نموذج 2: كل معرّف يُستدعى في f2Data/tabForm2 معرّف (أندرويد)', missA.length === 0, missA.join(', '));
  check('نموذج 2: f2Data يمرّر AP() وtoday() المعرّفتين عالمياً لا appData()/todayStr()', repD2.includes('app: AP()') && repD2.includes('today: today()') && !repD2.includes('appData(') && !repD2.includes('todayStr('));
}

// ---------- حراس البيانات الاصطناعية ----------
check('بيانات الاختبار اصطناعية: لا رقم شغل ولا تليفونات حقيقية', JSON.stringify(EMPS).indexOf('01201087984') === -1 && !/01[0125]\d{8}/.test(JSON.stringify(EMPS).replace(/\d{14}/g, '#')));

console.log(`== golden-form2: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
