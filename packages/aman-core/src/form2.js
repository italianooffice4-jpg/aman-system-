// نموذج 2 — تحديث بيانات أجور المؤمن عليهم (تنفيذ 2026-12-02،
// إعادة بناء على الموكب v2 المعتمد 2026-12-03).
// دوال نقية: بناء بيانات النموذج + الأجر الشامل + فحص تواريخ
// الالتحاق (آخر يوم في الشهر) + نص الإقرار + HTML الطباعة الكامل
// (A4 أفقي — يرسم النموذج كاملاً على ورق أبيض فارغ) + بناء
// مصنف ExcelJS. بلا Node وبلا DOM وبلا localStorage وبلا شبكة —
// النواة نقية؛ والمتصفح يمرر ExcelJS المحمّلة كسولاً والشعارين base64.
// القرارات المؤكدة (الموكب v2 + ملف الإكسل المرجعي form02):
// الأجر الشامل = الأجر × 1.3 مقرباً لأقرب 10 جنيهات؛ الأرقام كاملة
// في خلية واحدة (بلا مربعات لكل رقم — أُلغيت في v2)؛ التاريخ
// الافتراضي يناير 2027؛ "أقر أنا" = اسم مقدم الطلب و"بصفتي" =
// "مدير مسئول" ثابتة؛ القانون 148 لسنة 2019؛ بلا قسم "بيانات
// مقدم الطلب / المنشأة" خالصاً؛ الجدول 4 أعمدة فقط (الرقم التأميني /
// الاسم / الأجر بعد التعديل تأميني + شامل)؛ الإجماليات (العدد +
// مجموع الأجور التأمينية) إجمالي عام واحد للنموذج كله فوق الجدول؛
// الترويسة الزرقاء #00B0F0 من ملف الإكسل؛ الطباعة أفقية.
// تنبيه الطباعة: بلا display:flex وبلا ارتفاع ثابت على html/body
// (الاثنان يكسران تقسيم الصفحات في الطباعة) — التخطيط متعدد
// الأعمدة بـ floats وجداول فقط.

import { wageAt, ruleForDate, monthEndIso } from './rules.js';

export const FORM2_DEFAULT_MONTH = '2027-01';
export const FORM2_DECLARATION_ROLE = 'مدير مسئول';
export const FORM2_AUTHORITY = 'الهيئة القومية للتأمين الاجتماعي';
export const FORM2_TITLE = 'طلب اشتراك منشأة أو إخطار تعديل أجور المؤمن عليهم';

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function arDigits(v) {
  return String(v == null ? '' : v).replace(/\d/g, (d) => AR_DIGITS[+d]);
}
export function monthLabelAr(month) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month || ''));
  if (!m) return '';
  return `${AR_MONTHS[+m[2] - 1]} ${arDigits(m[1])}`;
}
// الأجر الشامل: الأجر التأميني × 1.3 مقرباً لأقرب 10 جنيهات.
export function totalWage(wage) {
  const w = Number(wage) || 0;
  if (!(w > 0)) return 0;
  return Math.round((w * 1.3) / 10) * 10;
}
export function parseIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}
export function isMonthEnd(iso) {
  const p = parseIso(iso);
  if (!p) return false;
  return p.d === new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
}
// أول يوم في الشهر التالي — المقترح لتصحيح تاريخ التحاق وقع آخر الشهر.
export function firstOfNextMonth(iso) {
  const p = parseIso(iso);
  if (!p) return '';
  const y = p.m === 12 ? p.y + 1 : p.y;
  const m = p.m === 12 ? 1 : p.m + 1;
  return `${y}-${String(m).padStart(2, '0')}-01`;
}
export function dmyParts(iso) {
  const p = parseIso(iso);
  return p ? { d: String(p.d).padStart(2, '0'), m: String(p.m).padStart(2, '0'), y: String(p.y) } : { d: '', m: '', y: '' };
}
const isAct = (e) => e && e.status === 'active';
const digitsOf = (v) => String(v == null ? '' : v).replace(/\D/g, '');
const numOf = (v) => { const d = digitsOf(v); return d ? Number(d) : null; };

export function form2FileName(coName, month) {
  const label = monthLabelAr(month).replace(/\s+/g, '-');
  return `نموذج-2-تحديث-أجور-${String(coName || 'شركة')}-${label || month}.xlsx`;
}
export function form2Declaration(appName) {
  const who = String(appName || '').trim() || '....................';
  return `أقر أنا ${who} بصفتي ${FORM2_DECLARATION_ROLE} بأن جميع البيانات الواردة بهذا النموذج وملحقاته صحيحة (الأجر الشامل لحساب اشتراكات التأمين الصحي الشامل) وأني أتحمل المسئولية القانونية عن صحة البيانات الواردة بهذه الاستمارة وفي حالة المخالفة تطبق العقوبات المنصوص عليها بالقانون رقم ١٤٨ لسنة ٢٠١٩ مع عدم الإخلال بأي عقوبات أشد واردة في قانون العقوبات، وعلى أن يتم موافاة الهيئة بأي تعديلات تطرأ على أجور العاملين بالمنشأة في أي تاريخ خلال العام يصدر فيه قرار أو قانون بتعديل الأجور وكذلك في يناير من كل عام.`;
}

// ---------- بناء بيانات النموذج ----------
// in: { emps, companies, app, coId, month 'YYYY-MM', today 'YYYY-MM-DD',
//   issued 'YYYY-MM-DD' — تاريخ التحرير (تحريراً في): يدخله المستخدم
//   مرة واحدة في الأعلى، بلا ملء تلقائي؛ وإن تُرك فارغاً يرجع خطأً
//   ويُطلب إدخاله قبل التصدير/الطباعة. يُطبَّق على التقرير كله: في
//   قسم الإقرار وفي تذييل Excel.
// لا استبعاد صامت: من بلا رقم تأميني يخرج في noIns (لا في rows) ليقرر
// المستخدم بشأنه صراحةً؛ والمستقيلون يُعدّون فقط.
// الإجماليات (counts.n / counts.sumW) إجمالي عام واحد للنموذج كله
// (كل المدرجين)، لا مجموع صفحة — الطباعة والإكسل يعرضانها فوق
// الجدول مباشرة كما في الموكب v2 وملف الإكسل المرجعي.
export function form2Build(input = {}) {
  const emps = input.emps || [];
  const companies = input.companies || [];
  const app = input.app || {};
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.test(String(input.month || '')) ? String(input.month) : FORM2_DEFAULT_MONTH;
  const today = String(input.today || new Date().toISOString().slice(0, 10));
  const issuedRaw = String(input.issued || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedRaw) || !parseIso(issuedRaw)) return { ok: false, error: 'أدخل تاريخ التحرير (تحريراً في) أولاً' };
  const issued = issuedRaw;
  const issuedParts = dmyParts(issued);
  const co = companies.find((c) => c && c.id === input.coId) || null;
  if (!co) return { ok: false, error: 'اختر الشركة أولاً' };
  const actives = emps.filter((e) => e && e.cid === co.id && isAct(e));
  const resigned = emps.filter((e) => e && e.cid === co.id && !isAct(e)).length;
  const withIns = [];
  const noIns = [];
  for (const e of actives) {
    if (digitsOf(e.insno)) withIns.push(e);
    else noIns.push(e);
  }
  withIns.sort((a, b) => (numOf(a.insno) || 0) - (numOf(b.insno) || 0));
  const rule = ruleForDate(input.cfg || {}, month + '-01', today);
  const rows = withIns.map((e) => {
    const at = e.start && e.start > month + '-01' && e.start <= monthEndIso(month) ? e.start : month + '-01';
    const wp = wageAt(e, at, today);
    const wage = wp.wage;
    return {
      id: e.id, name: String(e.name || ''), insno: digitsOf(e.insno),
      nid: digitsOf(e.nid), start: String(e.start || ''),
      wage, total: wp.total, wageFrom: wp.from, wageKnown: wp.known, totalMode: wp.totalMode,
      noWage: !(wage > 0), noNid: !digitsOf(e.nid), monthEnd: isMonthEnd(e.start),
      proposedStart: isMonthEnd(e.start) ? firstOfNextMonth(e.start) : '',
    };
  });
  const monthEnd = rows.filter((r) => r.monthEnd).map((r) => ({ id: r.id, name: r.name, start: r.start, proposed: r.proposedStart }));
  const counts = {
    n: rows.length,
    noIns: noIns.length,
    resigned,
    noWage: rows.filter((r) => r.noWage).length,
    noNid: rows.filter((r) => r.noNid).length,
    monthEnd: monthEnd.length,
    sumW: rows.reduce((a, r) => a + r.wage, 0),
    sumT: rows.reduce((a, r) => a + r.total, 0),
  };
  const header = {
    authority: FORM2_AUTHORITY, office: String(app.office || ''),
    appName: String(app.name || ''),
    cName: String(co.name || ''), cNo: digitsOf(co.no),
    sector: String(co.sector || ''),
    comReg: String(co.comReg || ''), taxReg: String(co.taxReg || ''),
    // رقم السجل التجاري الموحد (النموذج الرسمي، صفحة 40): يُجمع
    // مع الشركة مرة واحدة ويُحفظ معها؛ الموكب v2 بلا قسم لبيانات
    // المنشأة فلا يُطبع ولا يُصدَّر — الحقل محفوظ ومتاح هنا.
    comRegU: String(co.comRegU || ''),
    month, monthLabel: monthLabelAr(month), year: month.slice(0, 4),
  };
  return {
    ok: true, coId: co.id, month, today,
    issued, issuedLabel: issuedParts.d && issuedParts.m && issuedParts.y ? `${arDigits(issuedParts.d)}/${arDigits(issuedParts.m)}/${arDigits(issuedParts.y)}` : '',
    header, rows,
    noIns: noIns.map((e) => { const wp = wageAt(e, month + '-01', today); return { id: e.id, name: String(e.name || ''), nid: digitsOf(e.nid), start: String(e.start || ''), wage: wp.wage, wageFrom: wp.from, wageKnown: wp.known }; }),
    rule,
    monthEnd, counts,
    declaration: form2Declaration(header.appName),
    fileName: form2FileName(header.cName, month),
  };
}

// ---------- HTML الطباعة الكامل (A4 أفقي) ----------
// يرسم النموذج كاملاً على ورق أبيض فارغ (ليس حقولاً فقط) مطابقاً
// للموكب v2 حرفياً: شريط أزرق #00B0F0 (يمين: اللوجو الدائري +
// الهيئة + الصندوقان؛ يسار: النسر على يمين «جمهورية مصر العربية»
// و«وزارة التضامن الاجتماعي» موسّطة تحتها)، ثم حقول المنشأة
// (اسم المنشأة/رقم المنشأة مملوءان من الشركة المختارة؛ منطقة/مكتب
// مربعات فاضية للكتابة)،
// ثم العنوان، ثم سطرا الإجماليات، ثم الجدول (4 أعمدة فقط،
// الأرقام كاملة في خلية واحدة، الأسماء موسّطة)، ثم الإقرار
// والتوقيع و"تحريراً في". بلا قسم «بيانات مقدم الطلب / المنشأة»
// خالصاً. الشركات الكبيرة تتقسم صفحات ويتكرر صف عناوين الأعمدة
// (thead) في كل صفحة؛ والإقرار في الصفحة الأخيرة.
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// التخطيط متعدد الأعمدة بـ floats وجداول فقط — display:flex لا
// يتقسم عبر الصفحات في الطباعة، والارتفاع الثابت على html/body
// يكسر الصفحات.
const F2_CSS = `@page{size:A4 landscape;margin:5mm 7mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{font-family:Cairo,'Noto Sans Arabic',Tahoma,Arial,sans-serif;color:#000;background:#fff}
body{width:283mm;margin:0 auto;font-size:10pt;line-height:1.3}
.f2-page{width:100%}
.hdr{background:#00b0f0;color:#fff;width:100%;border-collapse:collapse}
.hdr td{border:0;vertical-align:middle;padding:1.8mm 4mm}
.hdr td.r{text-align:right}
.hdr td.l{text-align:left}
.hdr img.logo{height:15mm;display:inline-block;vertical-align:middle}
.hdr img.eagle{height:15mm;display:inline-block;vertical-align:middle}
.hdr .txt{display:inline-block;vertical-align:middle;text-align:right}
.hdr .t1{font-family:'Noto Naskh Arabic',Cairo,'Noto Sans Arabic',serif;font-weight:700;font-size:18pt;line-height:1.2}
.hdr .t2{font-family:'Noto Naskh Arabic',Cairo,'Noto Sans Arabic',serif;font-weight:700;font-size:12pt;line-height:1.25}
.hdr td.l .t1{font-size:16pt}
.hdr td.l .t2{font-size:11pt;text-align:center}
.hdr .gap{display:inline-block;width:3mm}
.cofields{margin-top:1.5mm}
.cofields .row{overflow:hidden}
.cofields .field{float:right;width:49%;margin:.8mm 0;font-size:10.5pt}
.cofields .field:nth-child(2){float:left}
.cofields .lbl{float:right;white-space:nowrap;font-weight:700}
.cofields .wbox{display:block;overflow:hidden;border:1px solid #000;height:5.5mm;margin-right:2mm;text-align:center;line-height:5.5mm}
.title{text-align:center;font-weight:700;font-size:12pt;margin:1.5mm 0 1mm}
.rule{border:0;border-top:1.5px solid #000;margin:1mm 0 2mm}
.totals{font-size:10.5pt;font-weight:700;margin:1mm 0}
.totals .trow{overflow:hidden}
.totals .trow .c{float:right}
.totals .trow .s{float:left}
.pillrow{position:relative;text-align:center;margin:1.2mm 0 1mm}
.pillrow:before{content:'';position:absolute;left:0;right:0;top:50%;border-top:1.5px solid #000}
.pill{position:relative;background:#fff;border:1.5px solid #000;border-radius:6mm;padding:.6mm 7mm;font-weight:700;font-size:11pt;display:inline-block}
table.emp{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:1mm}
table.emp th,table.emp td{border:1px solid #000;text-align:center;padding:0;font-size:9.5pt}
table.emp thead{display:table-header-group}
table.emp thead th{background:#eee;font-weight:700;height:6mm}
table.emp thead tr.sub th{height:5mm;font-size:9pt}
table.emp tr{break-inside:avoid}
table.emp td{height:6mm}
table.emp td.name{text-align:center;padding:0 2mm;font-size:10pt}
table.emp td.num{font-size:9.5pt}
col.c-ins{width:34mm}col.c-name{width:130mm}col.c-newi{width:60mm}col.c-newt{width:59mm}
.decl{margin-top:2.5mm}
.decl h3{text-align:center;font-size:11.5pt;margin-bottom:.8mm}
.decl p{font-size:9pt;line-height:1.45;text-align:justify}
.sign{overflow:hidden;margin-top:1.8mm;font-size:10pt}
.sign .r{float:right}
.sign .l{float:left}
.sign .dots{border-bottom:1px dotted #000;display:inline-block;min-width:45mm}
html.pv{background:#6b6b6b}
html.pv body{width:auto;padding:10mm 0}
html.pv .f2-page{background:#fff;margin:0 auto;padding:5mm 7mm;box-shadow:0 2px 14px #0008;width:297mm;min-height:210mm}`;

export function form2PrintHtml(data, logoDataUrl, pv, eagleDataUrl) {
  if (!data || !data.ok) return '';
  const h = data.header;
  const logo = logoDataUrl ? `<img class="logo" src="${logoDataUrl}" alt="شعار الهيئة">` : '';
  const eagle = eagleDataUrl ? `<img class="eagle" src="${eagleDataUrl}" alt="النسر">` : '';
  const head = `<table class="hdr"><tr>
<td class="r">${logo}<span class="gap"></span><span class="txt"><span class="t1">${escH(h.authority)}</span><br><span class="t2">صندوقى العاملين بقطاع الاعمال العام والخاص والحكومى</span></span></td>
<td class="l">${eagle}<span class="gap"></span><span class="txt"><span class="t1">جمهورية مصر العربية</span><br><span class="t2">وزارة التضامن الاجتماعي</span></span></td>
</tr></table>`;
  const cofields = `<div class="cofields">
<div class="row"><div class="field"><span class="lbl">اسم المنشأة:</span><span class="wbox">${escH(h.cName)}</span></div><div class="field"><span class="lbl">رقم المنشأة:</span><span class="wbox">${escH(h.cNo)}</span></div></div>
<div class="row"><div class="field"><span class="lbl">منطقة:</span><span class="wbox"></span></div><div class="field"><span class="lbl">مكتب:</span><span class="wbox"></span></div></div>
</div>`;
  const totals = `<div class="totals"><div class="trow"><span class="c">إجمالي عدد المؤمن عليهم: ${arDigits(data.counts.n)} عاملا</span><span class="s">إجمالي الأجور التأمينية الشهرية بعد التعديل: ${arDigits(data.counts.sumW)}</span></div></div>`;
  const bodyRows = data.rows.map((r) => `<tr><td class="num">${arDigits(r.insno)}</td><td class="name">${escH(r.name)}</td><td class="num">${arDigits(r.wage)}</td><td class="num">${arDigits(r.total)}</td></tr>`).join('') || `<tr><td colspan="4" style="text-align:center;padding:6mm">لا يوجد مؤمن عليهم في هذه الشركة</td></tr>`;
  const table = `<table class="emp">
<colgroup><col class="c-ins"><col class="c-name"><col class="c-newi"><col class="c-newt"></colgroup>
<thead>
<tr><th rowspan="2">الرقم التأميني</th><th rowspan="2">إسم المؤمن علية</th><th colspan="2">الأجر الشهرى بعد التعديل</th></tr>
<tr class="sub"><th>التأميني</th><th>الشامل</th></tr>
</thead><tbody>${bodyRows}</tbody></table>`;
  const dec = `<div class="decl"><h3>إقرار</h3><p>${escH(data.declaration)}</p>
<div class="sign"><span class="r">تحريراً في: ${escH(data.issuedLabel)}</span><span class="l">توقيع صاحب العمل أو المدير المسئول: <span class="dots"></span></span></div></div>`;
  return `<!DOCTYPE html><html lang="ar" dir="rtl"${pv ? ' class="pv"' : ''}><head><meta charset="utf-8"><title>${escH(FORM2_TITLE)}</title><style>${F2_CSS}</style></head><body><div class="f2-page">${head}${cofields}<hr class="rule"><div class="title">${escH(FORM2_TITLE)}</div>${totals}<div class="pillrow"><span class="pill">بيانات المؤمن عليهم</span></div>${table}${dec}</div></body></html>`;
}

// ---------- مصنف Excel (ExcelJS — تُمرَّر المحمّلة كسولاً) ----------
// يتبع قالب الإكسل المرجعي (form02): 4 أعمدة ظاهرة فقط —
// A الرقم التأميني (نص، ليحفظ الأصفار البادئة)، B الاسم،
// C/D الأجر الشهري بعد التعديل (تأميني + شامل، أرقام).
// العمودان المخفيان في القالب (الحد الأدنى للأجر / الأجر السابق)
// لا يظهران أصلاً — لا أعمدة مخفية ولا قيم.
// الترويسة (صفوف 1–6) على نمط القالب: الهيئة + جمهورية مصر العربية
// + وزارة التضامن الاجتماعي + الصورتان، اسم المنشأة/رقم المنشأة،
// منطقة/مكتب، العنوان، سطرا
// الإجماليات (عدد + مجموع الأجور — إجمالي عام واحد للنموذج
// كله)؛ ثم عنوان القسم وصفا عناوين الأعمدة (8–9)؛ ثم الصفوف.
// الطباعة من Excel: أفقي A4، تكرار صفوف الرأس 1:9، وتذييل
// "تحريراً في".
const thinBorder = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
function xlsxCell(ws, addr, value, style = {}) {
  const c = ws.getCell(addr);
  c.value = value;
  if (style.font) c.font = style.font;
  if (style.fill) c.fill = style.fill;
  if (style.alignment) c.alignment = style.alignment;
  if (style.border !== false) c.border = thinBorder;
  if (style.numFmt) c.numFmt = style.numFmt;
  return c;
}
export function form2Xlsx(ExcelJS, data, logoBase64, eagleBase64) {
  if (!ExcelJS) throw new Error('ExcelJS غير محمّلة');
  if (!data || !data.ok) throw new Error('بيانات النموذج غير صالحة');
  const h = data.header;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aman System';
  const ws = wb.addWorksheet('نموذج 2', { views: [{ rightToLeft: true }] });
  ws.columns = [{ width: 20 }, { width: 48 }, { width: 20 }, { width: 20 }];
  const B = { name: 'Calibri', size: 11, bold: true };
  const N = { name: 'Calibri', size: 11 };
  const HDR_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
  ws.getRow(1).height = 48;
  // الصف 1: الهيئة (يمين، بجانب اللوجو) + جمهورية مصر العربية (يسار، بجانب النسر)
  xlsxCell(ws, 'B1', h.authority, { font: { ...B, size: 14 }, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('C1:D1'); xlsxCell(ws, 'C1', 'جمهورية مصر العربية', { font: { ...B, size: 12 }, alignment: { horizontal: 'center', vertical: 'middle' }, border: false });
  // الصف 2: الصندوقان (موسّطة تحت الهيئة) + وزارة التضامن الاجتماعي (موسّطة تحت جمهورية)
  xlsxCell(ws, 'B2', 'صندوقى العاملين بقطاع الاعمال العام والخاص والحكومى', { font: { ...B, size: 11 }, alignment: { horizontal: 'center', vertical: 'middle' }, border: false });
  ws.mergeCells('C2:D2'); xlsxCell(ws, 'C2', 'وزارة التضامن الاجتماعي', { font: { ...B, size: 11 }, alignment: { horizontal: 'center', vertical: 'middle' }, border: false });
  // الصفان 3–4: المنشأة (من البيانات؛ منطقة بلا حقل في التطبيق فتُترك فارغة)
  ws.mergeCells('A3:B3'); xlsxCell(ws, 'A3', `اسم المنشأة: ${h.cName}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('C3:D3'); xlsxCell(ws, 'C3', `رقم المنشأة: ${h.cNo}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('A4:B4'); xlsxCell(ws, 'A4', 'منطقة: ', { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('C4:D4'); xlsxCell(ws, 'C4', `مكتب: ${h.office}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  // الصف 5: العنوان
  ws.mergeCells('A5:D5'); xlsxCell(ws, 'A5', FORM2_TITLE, { font: { ...B, size: 13 }, alignment: { horizontal: 'center', vertical: 'middle' } });
  // الصف 6: سطرا الإجماليات (إجمالي عام واحد للنموذج كله)
  ws.mergeCells('A6:B6'); xlsxCell(ws, 'A6', `إجمالي عدد المؤمن عليهم: ${data.counts.n} عاملا`, { font: B, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('C6:D6'); xlsxCell(ws, 'C6', `إجمالي الأجور التأمينية الشهرية بعد التعديل: ${data.counts.sumW}`, { font: B, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  // الصف 7: عنوان قسم المؤمن عليهم
  ws.mergeCells('A7:D7'); xlsxCell(ws, 'A7', 'بيانات المؤمن عليهم', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  // الصفان 8–9: عناوين الأعمدة
  xlsxCell(ws, 'A8', 'الرقم التأميني', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'B8', 'إسم المؤمن علية', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  ws.mergeCells('C8:D8'); xlsxCell(ws, 'C8', 'الأجر الشهرى بعد التعديل', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'A9', null, { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'B9', null, { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'C9', 'التأميني', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'D9', 'الشامل', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  // الصفوف 10+: البيانات (الرقم التأميني نصاً ليحفظ الأصفار البادئة)
  let r = 10;
  for (const row of data.rows) {
    xlsxCell(ws, `A${r}`, row.insno, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
    xlsxCell(ws, `B${r}`, row.name, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
    xlsxCell(ws, `C${r}`, row.wage, { font: N, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    xlsxCell(ws, `D${r}`, row.total, { font: N, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    r++;
  }
  if (!data.rows.length) {
    ws.mergeCells(`A${r}:D${r}`);
    xlsxCell(ws, `A${r}`, 'لا يوجد مؤمن عليهم في هذه الشركة', { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
  }
  // الصورتان عائمتان أعلى الورقة (كالقالب: لوجو + نسر)
  if (logoBase64) {
    try {
      const imageId = wb.addImage({ base64: logoBase64, extension: 'png' });
      ws.addImage(imageId, { tl: { col: 0, row: 0 }, ext: { width: 64, height: 64 } });
    } catch (e) { /* يبقى الرأس نصاً إن تعذّر تضمين الصورة */ }
  }
  if (eagleBase64) {
    try {
      const imageId = wb.addImage({ base64: eagleBase64, extension: 'png' });
      // النسر عند العمود C (لا D): في ورقة RTL تنعكس الصور أفقياً
      // فيقع النسر يمين «جمهورية مصر العربية» مباشرة كما في الموكب
      // v2؛ ولو بقي عند D لغطّى نص جمهورية الموسّط في C1:D1.
      ws.addImage(imageId, { tl: { col: 2, row: 0 }, ext: { width: 47, height: 64 } });
    } catch (e) { /* يبقى الرأس نصاً إن تعذّر تضمين الصورة */ }
  }
  // الطباعة من Excel: أفقي A4، تكرار صفوف الرأس، وتذييل "تحريراً في".
  // ملاحظة ExcelJS 4.4.0: التكرار يُكتب من pageSetup.printTitlesRow
  // (لا من ws.printTitleRows — خاصية لا تُسلسل)، والتذييل من
  // ws.headerFooter.oddFooter (لا من ws.oddFooter)؛ الكود القديم
  // كان يضبط الخاصيتين الخطأ فلم يصلا إلى الملف أبداً.
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:9' };
  ws.pageMargins = { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
  ws.headerFooter.oddFooter = `تحريراً في: ${data.issuedLabel || ''}`;
  const meta = wb.addWorksheet('بيان القاعدة والأجر', { views: [{ rightToLeft: true }] });
  meta.columns = [{ width: 42 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 30 }];
  const metaRule = data.rule || {};
  meta.addRow(['قاعدة الاشتراك المستخدمة', `من ${metaRule.from || ''} إلى ${metaRule.to || 'مفتوحة'}`, `حد أدنى ${metaRule.min ?? ''}`, `حد أقصى ${metaRule.max ?? ''}`, `عامل ${metaRule.emp ?? ''}% / شركة ${metaRule.er ?? ''}%`]);
  meta.addRow(['الاسم', 'الأجر التأميني', 'الأجر الشامل', 'تاريخ سريان الأجر', 'طريقة الشامل']);
  (data.rows || []).forEach((x) => meta.addRow([x.name, x.wage, x.total, x.wageFrom || '', x.totalMode === 'manual' ? 'يدوي' : 'تلقائي ×1.3']));
  return wb;
}
