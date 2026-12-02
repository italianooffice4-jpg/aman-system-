#!/usr/bin/env node
// اختبارات ذهبية لنموذج 2 — تحديث بيانات أجور المؤمن عليهم (2026-12-02).
// الفكرة: نواة نموذج 2 نقية (`packages/aman-core/src/form2.js`) فتُقاس
// مباشرة بلا متصفح وبلا شبكة على بيانات اصطناعية تماماً: الترتيب
// بالرقم التأميني، والأجر الشامل (×1.3 مقرباً لأقرب 10)، واستبعاد
// المستقيلين وبلا-رقم-تأميني (بتنبيه قبل أي استبعاد)، ومربعات
// الأرقام 9/14، وتواريخ آخر الشهر، ورفض التوليد بلا تاريخ تحرير،
// وHTML الطباعة الكامل (A4 أفقي على ورق أبيض)، ومصنف ExcelJS
// (اللوجو صورة + مربعات + تذييل «تحريراً في»)، وتطابق المنصتين.
// الاستخدام (من مجلد desktop):  node tests/golden/form2-run.mjs [--root <جذر المستودع>]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import * as core from '../../../packages/aman-core/src/index.js';
import * as form2 from '../../../packages/aman-core/src/form2.js';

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
const APP = { name: 'مقدم اختبار', cap: 'مدير', office: 'مكتب اختبار', insno: '777777777', phone: '01000000001', nid: '29001011234567' };
const CO = { id: 'c1', name: 'شركة اختبار — بيانات اختبار', no: '12345', addr: 'عنوان اختبار', sector: 'خاص', comReg: '111111', taxReg: '222222' };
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
check('الثوابت: 9 مربعات تأميني و14 قومي والشهر الافتراضي يناير 2027 و«المفوض»', form2.FORM2_INSNO_BOXES === 9 && form2.FORM2_NID_BOXES === 14 && form2.FORM2_DEFAULT_MONTH === '2027-01' && form2.FORM2_DECLARATION_ROLE === 'المفوض');

// ---------- البناء: الترتيب والأجر الشامل والاستبعاد ----------
check('البناء ينجح بالمدخلات الكاملة', d.ok === true, d.error || '');
check('الترتيب بالرقم التأميني تصاعدياً (99999999 أولاً ثم 100000001..3)', d.ok && d.rows.map((r) => r.insno).join(',') === '99999999,100000001,100000002,100000003', d.ok ? d.rows.map((r) => r.insno).join(',') : '');
check('الأجر الشامل ×1.3 لأقرب 10 (5000←6500، 5001←6500، 6000←7800، 5005←6510)', d.ok && d.rows.map((r) => r.total).join(',') === '7800,6500,6500,6510', d.ok ? d.rows.map((r) => r.total).join(',') : '');
check('الإجماليات: 4 صفوف ومجموع الأجور 21006 والشامل 27310', d.ok && d.counts.n === 4 && d.counts.sumW === 21006 && d.counts.sumT === 27310, d.ok ? JSON.stringify(d.counts) : '');
check('المستقيل يُستبعد ويُعدّ (e5 مستقيل واحد) وموظف الشركة الأخرى لا يدخل', d.ok && d.counts.resigned === 1 && !d.rows.some((r) => r.id === 'e5' || r.id === 'e7'), d.ok ? JSON.stringify(d.counts) : '');
check('بلا-رقم-تأميني: تنبيه قبل الاستبعاد (e4 في noIns لا في الصفوف)', d.ok && d.counts.noIns === 1 && d.noIns.length === 1 && d.noIns[0].id === 'e4' && !d.rows.some((r) => r.id === 'e4'), d.ok ? JSON.stringify(d.noIns) : '');
check('تواريخ آخر الشهر: e2 (2021-03-31) معلَّم والمقترح أول الشهر التالي 2021-04-01', d.ok && d.counts.monthEnd === 1 && d.monthEnd.length === 1 && d.monthEnd[0].id === 'e2' && d.monthEnd[0].proposed === '2021-04-01', d.ok ? JSON.stringify(d.monthEnd) : '');
check('غير آخر الشهر بلا اقتراح (e1 تاريخ 2020-01-15)', d.ok && d.rows.find((r) => r.id === 'e1').monthEnd === false && d.rows.find((r) => r.id === 'e1').proposedStart === '', d.ok ? '' : '');
check('مربعات الأرقام 9/14 بمحاذاة يمين (تأميني 8 أرقام = مربع فارغ أولاً)', d.ok && d.rows[0].insBoxes.length === 9 && d.rows[0].insBoxes[0] === '' && d.rows[0].insBoxes.join('') === '99999999' && d.rows[0].nidBoxes.length === 14 && d.rows[0].nidBoxes.join('') === '28803151234567', d.ok ? JSON.stringify(d.rows[0].insBoxes) : '');
check('الرأس: الهيئة والمكتب ومقدم الطلب والمنشأة ورقمها والسجلان', d.ok && d.header.authority === 'الهيئة القومية للتأمين الاجتماعي' && d.header.office === 'مكتب اختبار' && d.header.appName === 'مقدم اختبار' && d.header.cName === CO.name && d.header.cNo === '12345' && d.header.comReg === '111111' && d.header.taxReg === '222222', d.ok ? JSON.stringify(d.header) : '');
check('الإقرار باسم مقدم الطلب وبصفة «المفوض» الثابتة', d.ok && d.declaration.startsWith('أقر أنا مقدم اختبار بصفتي المفوض بأن'), d.ok ? d.declaration.slice(0, 60) : '');
check('اسم الملف: نموذج-2-تحديث-أجور-…-يناير-٢٠٢٧.xlsx', d.ok && d.fileName === `نموذج-2-تحديث-أجور-${CO.name}-يناير-٢٠٢٧.xlsx`, d.ok ? d.fileName : '');
check('الشهر الافتراضي يناير 2027 عند غياب المدخل', form2.form2Build({ ...BASE, month: '' }).month === '2027-01');
check('رفض التوليد عند غياب تاريخ التحرير (بلا قيمة افتراضية)', (() => { const r = form2.form2Build({ ...BASE, issued: '' }); return !r.ok && r.error === 'أدخل تاريخ التحرير (تحريراً في) أولاً'; })());
check('رفض التوليد عند غياب الشركة', (() => { const r = form2.form2Build({ ...BASE, coId: 'cX' }); return !r.ok && r.error === 'اختر الشركة أولاً'; })());
check('تاريخ التحرير يظهر بصيغة عربية (٠٢/١٢/٢٠٢٦) في كل الصفحات', d.ok && d.issuedLabel === '٠٢/١٢/٢٠٢٦', d.ok ? d.issuedLabel : '');

// ---------- HTML الطباعة الكامل ----------
const html = form2.form2PrintHtml(d, LOGO_URL, false);
check('HTML الطباعة: أفقي A4 (@page size A4 landscape)', html.includes('@page{size:A4 landscape'));
check('HTML الطباعة: الرأس ثلاثي (الهيئة + مكتب يميناً، نموذج رقم ٢ + رقم المنشأة يساراً)', html.includes('الهيئة القومية للتأمين الاجتماعي') && html.includes('مكتب: مكتب اختبار') && html.includes('نموذج رقم (٢)') && html.includes('رقم المنشأة:'));
check('HTML الطباعة: اللوجو صورة في الرأس والعنوان بشهر يناير ٢٠٢٧', html.includes(`<img src="${LOGO_URL}"`) && html.includes('إخطار بتعديل / تحديث بيانات أجور المؤمن عليهم في يناير ٢٠٢٧'));
check('HTML الطباعة: الجدول بمربعات الأرقام وعناوين الأعمدة الستة', html.includes('الرقم التأميني') && html.includes('اسم المؤمن عليه') && html.includes('الرقم القومي') && html.includes('تاريخ الالتحاق') && html.includes('أجر الاشتراك') && html.includes('الأجر الشامل') && html.includes('class="dg"'));
check('HTML الطباعة: الإقرار والتوقيع و«تحريراً في» في كل صفحة (تذييل)', html.includes('إقرار') && html.includes('بصفتي المفوض') && html.includes('توقيع صاحب العمل أو المدير المسئول') && html.includes('تحريراً في: ٠٢/١٢/٢٠٢٦'));
check('HTML الطباعة: صف الإجمالي (4 موظفين، ٢١,٠٠٦، ٢٧,٣١٠)', html.includes('الإجمالي (٤)') && html.includes('٢١,٠٠٦') && html.includes('٢٧,٣١٠'), html.slice(html.indexOf('الإجمالي'), html.indexOf('الإجمالي') + 120));
check('HTML الطباعة: بيانات غير صالحة تعيد سلسلة فارغة', form2.form2PrintHtml(null, '', false) === '' && form2.form2PrintHtml({ ok: false }, '', false) === '');

// ---------- مصنف ExcelJS ----------
let wb = null;
try { wb = form2.form2Xlsx(ExcelJS, d, LOGO_B64); } catch (e) { wb = null; }
check('مصنف ExcelJS يُبنى بلا رمي', wb !== null);
if (wb) {
  const ws = wb.getWorksheet('نموذج 2');
  check('الورقة «نموذج 2» باتجاه RTL', !!ws && ws.views[0] && ws.views[0].rightToLeft === true);
  check('رأس الورقة: الهيئة يميناً ونموذج رقم ٢ يساراً والعنوان بشهر يناير 2027', !!ws && ws.getCell('A1').value === 'الهيئة القومية للتأمين الاجتماعي' && ws.getCell('T1').value === 'نموذج رقم (٢)' && String(ws.getCell('A3').value).includes('يناير ٢٠٢٧'));
  check('صف البيانات الأول (13): مربعات التأميني (A فارغة، B–I تسعات) والاسم والأجران', !!ws && ws.getCell('A13').value === null && ws.getCell('B13').value === 9 && ws.getCell('I13').value === 9 && ws.getCell('J13').value === 'موظف ثالث اختبار' && ws.getCell('AB13').value === 6000 && ws.getCell('AC13').value === 7800, ws ? `A13=${ws.getCell('A13').value} J13=${ws.getCell('J13').value}` : '');
  check('صف الإجمالي (17): الإجمالي (4) و21006 و27310', !!ws && ws.getCell('J17').value === 'الإجمالي (4)' && ws.getCell('AB17').value === 21006 && ws.getCell('AC17').value === 27310);
  check('الطباعة من Excel: أفقي A4 وتكرار صفوف الرأس 1:12 وتذييل «تحريراً في»', !!ws && ws.pageSetup.orientation === 'landscape' && ws.pageSetup.paperSize === 9 && ws.printTitleRows === '1:12' && String(ws.oddFooter).includes('تحريراً في: ٠٢/١٢/٢٠٢٦'), ws ? `${ws.pageSetup.orientation}/${ws.printTitleRows}/${ws.oddFooter}` : '');
  check('اللوجو صورة عائمة أعلى الورقة', !!ws && ws.getImages().length === 1, ws ? String(ws.getImages().length) : '');
}
check('form2Xlsx يرفض بلا ExcelJS وبلا بيانات صالحة', (() => { try { form2.form2Xlsx(null, d, ''); return false; } catch (e) { /* متوقع */ } try { form2.form2Xlsx(ExcelJS, { ok: false }, ''); return false; } catch (e) { return true; } })());

// ---------- تطابق المنصتين والربط ----------
{
  const readBoth = (rel) => [readFileSync(path.join(ROOT, 'desktop', rel), 'utf8'), readFileSync(path.join(ROOT, 'android', rel), 'utf8')];
  const [repD, repA] = readBoth(path.join('src', 'merge', 'aman-v15-reports.js'));
  const [cssD, cssA] = readBoth(path.join('src', 'merge', 'aman-v15-reports.css'));
  const [logoD, logoA] = [readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'nosi-logo.png')), readFileSync(path.join(ROOT, 'android', 'src', 'forms', 'nosi-logo.png'))];
  const [bundleD, bundleA] = readBoth(path.join('src', 'merge', 'aman-core.bundle.js'));
  const pkgD = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  const pkgA = JSON.parse(readFileSync(path.join(ROOT, 'android', 'package.json'), 'utf8'));
  const lockD = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package-lock.json'), 'utf8'));
  const lockA = JSON.parse(readFileSync(path.join(ROOT, 'android', 'package-lock.json'), 'utf8'));
  check('تقرير التقارير (المنصتان، متطابق) يحوي تبويب نموذج 2 وتصدير ExcelJS الكسول', repD === repA && repD.includes('نموذج 2') && repD.includes('form2Build') && repD.includes('exceljs'));
  check('غراء نموذج 2 يعرّف المراجع الثلاثة (F2 من window.amanCore + loadExcelJS الكسول + NOSI64/nosiB64)', repD.includes('const F2 = () =>') && repD.includes('window.amanCore') && repD.includes('function loadExcelJS()') && repD.includes("node_modules/exceljs/dist/exceljs.min.js") && repD.includes('let NOSI64') && repD.includes('src/forms/nosi-logo.png') && repD.includes('const nosiB64 = () =>'));
  check('ملف CSS للتقارير متطابق بين المنصتين', cssD === cssA);
  check('لوجو الهيئة متطابق بايتاً بين المنصتين', logoD.equals(logoA) && logoD.length > 0);
  check('الحزمتان المبنيتان متطابقتان وتحملان form2Build', bundleD === bundleA && bundleD.includes('form2Build'));
  check('ExcelJS 4.4.0 في package.json والقفل في المنصتين', pkgD.dependencies.exceljs === '4.4.0' && pkgA.dependencies.exceljs === '4.4.0' && lockD.packages['node_modules/exceljs'].version === '4.4.0' && lockA.packages['node_modules/exceljs'].version === '4.4.0');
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
