// نموذج 2 — تحديث بيانات أجور المؤمن عليهم (تنفيذ 2026-12-02).
// دوال نقية: بناء بيانات النموذج + مربعات الأرقام + الأجر الشامل +
// فحص تواريخ الالتحاق (آخر يوم في الشهر) + نص الإقرار + HTML الطباعة
// الكامل (A4 أفقي — يرسم النموذج كاملاً على ورق أبيض فارغ) + بناء
// مصنف ExcelJS. بلا Node وبلا DOM وبلا localStorage وبلا شبكة —
// النواة نقية؛ والمتصفح يمرر ExcelJS المحمّلة كسولاً واللوجو base64.
// القرارات المؤكدة (تصور form-2-design.md): الأجر الشامل = الأجر × 1.3
// مقرباً لأقرب 10 جنيهات؛ الرقم التأميني 9 مربعات والقومي 14 مربعاً؛
// التاريخ الافتراضي يناير 2027؛ "أقر أنا" = اسم مقدم الطلب و"بصفتي" =
// "المفوض" ثابتة؛ الرأس: اليمين = الهيئة + مكتب، الوسط = اللوجو،
// اليسار = رقم المنشأة؛ الطباعة أفقية.

export const FORM2_INSNO_BOXES = 9;
export const FORM2_NID_BOXES = 14;
export const FORM2_DEFAULT_MONTH = '2027-01';
export const FORM2_DECLARATION_ROLE = 'المفوض';
export const FORM2_AUTHORITY = 'الهيئة القومية للتأمين الاجتماعي';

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
// مربعات الأرقام: أرقام القيمة محاذاةً لليمين في count مربعاً
// (مربعات فارغة في البداية إن كانت أقصر).
export function digitBoxes(value, count) {
  const d = String(value == null ? '' : value).replace(/\D/g, '').slice(-count);
  const out = Array(count).fill('');
  for (let i = 0; i < d.length; i++) out[count - d.length + i] = d[i];
  return out;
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
  return `أقر أنا ${who} بصفتي ${FORM2_DECLARATION_ROLE} بأن جميع البيانات الواردة بهذا النموذج وملحقاته صحيحة (الأجر الشامل لحساب اشتراكات التأمين الصحي الشامل) وأني أتحمل المسئولية القانونية عن صحة البيانات الواردة بهذه الاستمارة وفي حالة المخالفة تطبق العقوبات المنصوص عليها بالقانون رقم ٤٨ لسنة ٢٠١٩ مع عدم الاخلال بأي عقوبات أشد واردة في قانون العقوبات، وعلى أن يتم موافاة الهيئة بأي تعديلات تطرأ على أجور العاملين بالمنشأة في أي تاريخ خلال العام يصدر فيه قرار أو قانون بتعديل الأجور وذلك في يناير من كل عام.`;
}

// ---------- بناء بيانات النموذج ----------
// in: { emps, companies, app, coId, month 'YYYY-MM', today 'YYYY-MM-DD',
//   issued 'YYYY-MM-DD' — تاريخ التحرير (تحريراً في): يدخله المستخدم
//   مرة واحدة في الأعلى، بلا ملء تلقائي؛ وإن تُرك فارغاً يرجع خطأً
//   ويُطلب إدخاله قبل التصدير/الطباعة. يُطبَّق على التقرير كله: أسفل
//   كل صفحة مطبوعة وفي تذييل Excel وفي قسم الإقرار.
// لا استبعاد صامت: من بلا رقم تأميني يخرج في noIns (لا في rows) ليقرر
// المستخدم بشأنه صراحةً؛ والمستقيلون يُعدّون فقط.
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
  const rows = withIns.map((e) => {
    const wage = Number(e.wage) || 0;
    const parts = dmyParts(e.start);
    return {
      id: e.id, name: String(e.name || ''), insno: digitsOf(e.insno), nid: digitsOf(e.nid),
      insBoxes: digitBoxes(e.insno, FORM2_INSNO_BOXES), nidBoxes: digitBoxes(e.nid, FORM2_NID_BOXES),
      start: String(e.start || ''), d: parts.d, m: parts.m, y: parts.y,
      wage, total: totalWage(wage),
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
    appName: String(app.name || ''), appCap: String(app.cap || ''),
    appIns: digitsOf(app.insno), appInsBoxes: digitBoxes(app.insno, FORM2_INSNO_BOXES),
    appPhone: String(app.phone || ''), appNid: digitsOf(app.nid), appNidBoxes: digitBoxes(app.nid, FORM2_NID_BOXES),
    cName: String(co.name || ''), cNo: digitsOf(co.no), cNoBoxes: digitBoxes(co.no, FORM2_INSNO_BOXES),
    cAddr: String(co.addr || ''), sector: String(co.sector || ''),
    comReg: String(co.comReg || ''), taxReg: String(co.taxReg || ''),
    month, monthLabel: monthLabelAr(month), year: month.slice(0, 4),
  };
  return {
    ok: true, coId: co.id, month, today,
    issued, issuedLabel: issuedParts.d && issuedParts.m && issuedParts.y ? `${arDigits(issuedParts.d)}/${arDigits(issuedParts.m)}/${arDigits(issuedParts.y)}` : '',
    header, rows,
    noIns: noIns.map((e) => ({ id: e.id, name: String(e.name || ''), nid: digitsOf(e.nid), start: String(e.start || ''), wage: Number(e.wage) || 0 })),
    monthEnd, counts,
    declaration: form2Declaration(header.appName),
    fileName: form2FileName(header.cName, month),
  };
}

// ---------- HTML الطباعة الكامل (A4 أفقي) ----------
// يرسم النموذج كاملاً على ورق أبيض فارغ (ليس حقولاً فقط): الرأس
// ثلاثي (يمين: الهيئة + مكتب، وسط: اللوجو، يسار: نموذج رقم ٢ +
// رقم المنشأة)، والعنوان، وبيانات مقدم الطلب/المنشأة، والجدول
// بمربعات الأرقام، والإقرار والتوقيع و"تحريراً في".
// صف thead الأول (لوجو + عنوان) يتكرر في رأس كل صفحة مطبوعة،
// وتذييل ثابت (تحريراً في) يتكرر في أسفل كل صفحة مطبوعة.
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const boxesHtml = (boxes) => boxes.map((d) => `<span class="dg">${d ? arDigits(d) : ''}</span>`).join('');
const F2_CSS = `@page{size:A4 landscape;margin:9mm 9mm 14mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Cairo,'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;color:#000;margin:0;font-size:12px;line-height:1.5}
.f2-page{width:100%}
.f2-hd{width:100%;border-collapse:collapse;margin-bottom:2mm}
.f2-hd td{border:0;vertical-align:top;padding:0}
.f2-hd .r{text-align:right;width:38%}
.f2-hd .c{text-align:center;width:24%}
.f2-hd .l{text-align:left;width:38%}
.f2-hd .au{font-size:15px;font-weight:800}
.f2-hd .of{font-size:12px;margin-top:1mm}
.f2-hd img{height:17mm}
.f2-hd .fn{font-size:12px;font-weight:700}
.f2-hd .en{font-size:12px;margin-top:1mm}
.dg{display:inline-block;width:5mm;height:6.2mm;border:1.2px solid #000;text-align:center;line-height:6.2mm;font-size:12pt;vertical-align:middle;margin-left:.4mm}
.f2-title{text-align:center;font-size:15px;font-weight:800;margin:1mm 0 3mm}
.f2-sec{text-align:center;margin:3mm 0 2mm}
.f2-sec span{display:inline-block;border:1.5px solid #000;border-radius:12px;padding:1mm 8mm;font-weight:800;font-size:13px}
.f2-app{width:100%;border-collapse:collapse;margin-bottom:2mm}
.f2-app td{border:0;padding:1.2mm 2mm;vertical-align:bottom;font-size:12px}
.f2-app .lb{font-weight:700;white-space:nowrap}
.f2-app .vl{border-bottom:1px dotted #000;display:inline-block;min-width:28mm;padding:0 2mm}
.f2-app .vl.wide{min-width:52mm}
.f2-tbl{width:100%;border-collapse:collapse;font-size:11px}
.f2-tbl th,.f2-tbl td{border:1px solid #000;padding:2px 3px;text-align:center;vertical-align:middle}
.f2-tbl th{background:#e8e8e8;font-weight:800}
.f2-tbl thead{display:table-header-group}
.f2-tbl tr{break-inside:avoid}
.f2-tbl td.nm{text-align:right;font-size:12px}
.f2-tbl td.n{white-space:nowrap}
.f2-tbl td.dg{padding:1px;width:5.4mm}
.f2-tbl tr.tot td{background:#e8e8e8;font-weight:800}
.f2-rh td{border:0;border-bottom:2px solid #000;background:#fff;padding:1mm 2mm}
.f2-rh img{height:11mm;vertical-align:middle}
.f2-rh b{font-size:12px}
.f2-dec{margin-top:5mm}
.f2-dec h3{text-align:center;font-size:14px;margin:0 0 2mm}
.f2-dec p{text-align:justify;line-height:1.9;font-size:12px;margin:0}
.f2-sig{display:flex;justify-content:space-between;margin-top:8mm;font-size:12px}
.f2-sig .s1{border-top:0}
.f2-foot{position:fixed;bottom:0;left:0;right:0;display:flex;justify-content:space-between;border-top:1px solid #000;padding-top:1mm;font-size:10px;color:#000}
html.pv{background:#6b6b6b}
html.pv body{padding:10mm 0}
html.pv .f2-page{background:#fff;margin:0 auto;padding:9mm;box-shadow:0 2px 14px #0008;width:297mm;min-height:210mm}
html.pv .f2-foot{position:static;border-top:1px solid #000;margin-top:6mm}`;

export function form2PrintHtml(data, logoDataUrl, pv) {
  if (!data || !data.ok) return '';
  const h = data.header;
  const logo = logoDataUrl ? `<img src="${logoDataUrl}" alt="">` : '';
  const title = `إخطار بتعديل / تحديث بيانات أجور المؤمن عليهم في ${escH(h.monthLabel)}`;
  const head = `<table class="f2-hd"><tr>
<td class="r"><div class="au">${escH(h.authority)}</div><div class="of">مكتب: ${escH(h.office) || '....................'}</div></td>
<td class="c">${logo}</td>
<td class="l"><div class="fn">نموذج رقم (٢)</div><div class="en">رقم المنشأة: ${boxesHtml(h.cNoBoxes)}</div></td>
</tr></table>`;
  const appRows = `<table class="f2-app"><tr>
<td><span class="lb">مقدم الطلب:</span> <span class="vl wide">${escH(h.appName)}</span></td>
<td><span class="lb">صفة مقدم الطلب:</span> <span class="vl wide">${escH(h.appCap)}</span></td></tr><tr>
<td><span class="lb">رقم تأميني:</span> ${boxesHtml(h.appInsBoxes)}</td>
<td><span class="lb">رقم التليفون:</span> <span class="vl wide">${escH(h.appPhone)}</span></td></tr><tr>
<td><span class="lb">رقم قومي:</span> ${boxesHtml(h.appNidBoxes)}</td>
<td><span class="lb">اسم المنشأة:</span> <span class="vl wide">${escH(h.cName)}</span></td></tr><tr>
<td><span class="lb">قطاع المنشأة:</span> <span class="vl wide">${escH(h.sector)}</span></td>
<td><span class="lb">رقم المنشأة:</span> <span class="vl wide">${escH(h.cNo)}</span></td></tr><tr>
<td><span class="lb">رقم السجل التجاري:</span> <span class="vl wide">${escH(h.comReg)}</span></td>
<td><span class="lb">رقم السجل الضريبي:</span> <span class="vl wide">${escH(h.taxReg)}</span></td></tr></table>`;
  const bodyRows = data.rows.map((r) => `<tr>
${r.insBoxes.map((d) => `<td class="dg">${d ? arDigits(d) : ''}</td>`).join('')}
<td class="nm">${escH(r.name)}</td>
${r.nidBoxes.map((d) => `<td class="dg">${d ? arDigits(d) : ''}</td>`).join('')}
<td class="n">${arDigits(r.d)}</td><td class="n">${arDigits(r.m)}</td><td class="n">${arDigits(r.y)}</td>
<td class="n">${arDigits(r.wage.toLocaleString('en-US'))}</td><td class="n">${arDigits(r.total.toLocaleString('en-US'))}</td>
</tr>`).join('') || `<tr><td colspan="29" style="text-align:center;padding:6mm">لا يوجد مؤمن عليهم في هذه الشركة</td></tr>`;
  const totRow = data.rows.length ? `<tr class="tot"><td colspan="9"></td><td class="nm">الإجمالي (${arDigits(data.counts.n)})</td><td colspan="14"></td><td colspan="3"></td><td class="n">${arDigits(data.counts.sumW.toLocaleString('en-US'))}</td><td class="n">${arDigits(data.counts.sumT.toLocaleString('en-US'))}</td></tr>` : '';
  const table = `<table class="f2-tbl"><thead>
<tr class="f2-rh"><td colspan="29">${logo}<br><b>${escH(title)} — ${escH(h.cName)}</b></td></tr>
<tr><th colspan="9">الرقم التأميني</th><th rowspan="2">اسم المؤمن عليه</th><th colspan="14">الرقم القومي</th><th colspan="3">تاريخ الالتحاق</th><th rowspan="2">أجر الاشتراك<br>جنيه</th><th rowspan="2">الأجر الشامل<br>جنيه</th></tr>
<tr><th colspan="9"></th><th colspan="14"></th><th>يوم</th><th>شهر</th><th>سنة</th></tr>
</thead><tbody>${bodyRows}${totRow}</tbody></table>`;
  const dec = `<div class="f2-dec"><h3>إقرار</h3><p>${escH(data.declaration)}</p>
<div class="f2-sig"><span>توقيع صاحب العمل أو المدير المسئول: ....................</span><span>تحريراً في: ${escH(data.issuedLabel)}</span></div></div>`;
  const foot = `<div class="f2-foot"><span>${escH(title)} — ${escH(h.cName)}</span><span>تحريراً في: ${escH(data.issuedLabel)}</span></div>`;
  return `<!DOCTYPE html><html lang="ar" dir="rtl"${pv ? ' class="pv"' : ''}><head><meta charset="utf-8"><title>${escH(title)} — ${escH(h.cName)}</title><style>${F2_CSS}</style></head><body><div class="f2-page">${head}<div class="f2-title">${escH(title)}</div><div class="f2-sec"><span>بيانات مقدم الطلب / المنشأة</span></div>${appRows}<div class="f2-sec"><span>بيانات المؤمن عليهم</span></div>${table}${dec}</div>${foot}</body></html>`;
}

// ---------- مصنف Excel (ExcelJS — تُمرَّر المحمّلة كسولاً) ----------
// الأعمدة (29): A–I أرقام الرقم التأميني (9)، J الاسم، K–X أرقام
// القومي (14)، Y يوم، Z شهر، AA سنة، AB أجر الاشتراك، AC الأجر الشامل.
// في ورقة RTL يكون العمود A في أقصى اليمين فتقرأ المربعات يميناً→يساراً
// كما في النموذج الورقي. اللوجو صورة عائمة أعلى الورقة؛ وعنوان
// الصفحة (printTitleRows) وتذييل "تحريراً في" (oddFooter) يتكرران
// في كل صفحة مطبوعة من Excel.
const thinBorder = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
const colLetter = (i) => { let s = ''; let n = i; while (n >= 0) { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } return s; };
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
export function form2Xlsx(ExcelJS, data, logoBase64) {
  if (!ExcelJS) throw new Error('ExcelJS غير محمّلة');
  if (!data || !data.ok) throw new Error('بيانات النموذج غير صالحة');
  const h = data.header;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aman System';
  const ws = wb.addWorksheet('نموذج 2', { views: [{ rightToLeft: true }] });
  const widths = [...Array(9).fill(2.4), 30, ...Array(14).fill(2.4), 5, 5, 5, 13, 13];
  ws.columns = widths.map((w) => ({ width: w }));
  const B = { name: 'Calibri', size: 11, bold: true };
  const N = { name: 'Calibri', size: 11 };
  const HDR_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
  const TITLE = `إخطار بتعديل / تحديث بيانات أجور المؤمن عليهم في ${h.monthLabel}`;
  // الصف 1: الهيئة (يمين) + اللوجو (وسط) + نموذج رقم ٢ (يسار)
  ws.mergeCells('A1:I1'); xlsxCell(ws, 'A1', h.authority, { font: { ...B, size: 14 }, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('T1:AC1'); xlsxCell(ws, 'T1', 'نموذج رقم (٢)', { font: B, alignment: { horizontal: 'left', vertical: 'middle' }, border: false });
  // الصف 2: مكتب (يمين) + رقم المنشأة مربعات (يسار)
  ws.mergeCells('A2:I2'); xlsxCell(ws, 'A2', `مكتب: ${h.office || ''}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  xlsxCell(ws, 'T2', 'رقم المنشأة:', { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  h.cNoBoxes.forEach((d, i) => xlsxCell(ws, `${colLetter(20 + i)}2`, d === '' ? null : +d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } }));
  // الصف 3: العنوان
  ws.mergeCells('A3:AC3'); xlsxCell(ws, 'A3', TITLE, { font: { ...B, size: 13 }, alignment: { horizontal: 'center', vertical: 'middle' } });
  // الصف 4: عنوان قسم مقدم الطلب
  ws.mergeCells('A4:AC4'); xlsxCell(ws, 'A4', 'بيانات مقدم الطلب / المنشأة', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  const pair = (row, rLabel, rVal, lLabel, lVal) => {
    ws.mergeCells(`A${row}:O${row}`); xlsxCell(ws, `A${row}`, `${rLabel} ${rVal}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
    ws.mergeCells(`P${row}:AC${row}`); xlsxCell(ws, `P${row}`, `${lLabel} ${lVal}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  };
  pair(5, 'مقدم الطلب:', h.appName, 'صفة مقدم الطلب:', h.appCap);
  ws.mergeCells('A6:E6'); xlsxCell(ws, 'A6', 'رقم تأميني:', { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  h.appInsBoxes.forEach((d, i) => xlsxCell(ws, `${colLetter(5 + i)}6`, d === '' ? null : +d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } }));
  ws.mergeCells('P6:AC6'); xlsxCell(ws, 'P6', `رقم التليفون: ${h.appPhone}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  ws.mergeCells('A7:C7'); xlsxCell(ws, 'A7', 'رقم قومي:', { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  h.appNidBoxes.forEach((d, i) => xlsxCell(ws, `${colLetter(3 + i)}7`, d === '' ? null : +d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } }));
  ws.mergeCells('R7:AC7'); xlsxCell(ws, 'R7', `اسم المنشأة: ${h.cName}`, { font: N, alignment: { horizontal: 'right', vertical: 'middle' }, border: false });
  pair(8, 'قطاع المنشأة:', h.sector, 'رقم المنشأة:', h.cNo);
  pair(9, 'رقم السجل التجاري:', h.comReg, 'رقم السجل الضريبي:', h.taxReg);
  // الصف 10: عنوان قسم المؤمن عليهم
  ws.mergeCells('A10:AC10'); xlsxCell(ws, 'A10', 'بيانات المؤمن عليهم', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  // الصفان 11–12: عناوين الأعمدة
  ws.mergeCells('A11:I11'); xlsxCell(ws, 'A11', 'الرقم التأميني', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'J11', 'اسم المؤمن عليه', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  ws.mergeCells('K11:X11'); xlsxCell(ws, 'K11', 'الرقم القومي', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  ws.mergeCells('Y11:AA11'); xlsxCell(ws, 'Y11', 'تاريخ الالتحاق', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'AB11', 'أجر الاشتراك', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  xlsxCell(ws, 'AC11', 'الأجر الشامل', { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  for (const [addr, v] of [['Y12', 'يوم'], ['Z12', 'شهر'], ['AA12', 'سنة'], ['AB12', 'جنيه'], ['AC12', 'جنيه']]) {
    xlsxCell(ws, addr, v, { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' } });
  }
  // الصفوف 13+: البيانات
  let r = 13;
  for (const row of data.rows) {
    row.insBoxes.forEach((d, i) => xlsxCell(ws, `${colLetter(i)}${r}`, d === '' ? null : +d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } }));
    xlsxCell(ws, `J${r}`, row.name, { font: N, alignment: { horizontal: 'right', vertical: 'middle' } });
    row.nidBoxes.forEach((d, i) => xlsxCell(ws, `${colLetter(10 + i)}${r}`, d === '' ? null : +d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } }));
    xlsxCell(ws, `Y${r}`, row.d === '' ? null : +row.d, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
    xlsxCell(ws, `Z${r}`, row.m === '' ? null : +row.m, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
    xlsxCell(ws, `AA${r}`, row.y === '' ? null : +row.y, { font: N, alignment: { horizontal: 'center', vertical: 'middle' } });
    xlsxCell(ws, `AB${r}`, row.wage, { font: N, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    xlsxCell(ws, `AC${r}`, row.total, { font: N, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    r++;
  }
  // صف الإجمالي
  if (data.rows.length) {
    xlsxCell(ws, `J${r}`, `الإجمالي (${data.counts.n})`, { font: B, fill: HDR_FILL, alignment: { horizontal: 'right', vertical: 'middle' } });
    xlsxCell(ws, `AB${r}`, data.counts.sumW, { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    xlsxCell(ws, `AC${r}`, data.counts.sumT, { font: B, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '#,##0' });
    for (let i = 0; i < 29; i++) {
      const addr = `${colLetter(i)}${r}`;
      if (!['J', 'AB', 'AC'].includes(colLetter(i))) xlsxCell(ws, addr, null, { font: B, fill: HDR_FILL });
    }
  }
  // اللوجو صورة عائمة أعلى الورقة (وسط الرأس)
  if (logoBase64) {
    try {
      const imageId = wb.addImage({ base64: logoBase64, extension: 'png' });
      ws.addImage(imageId, { tl: { col: 11, row: 0 }, ext: { width: 96, height: 61 } });
    } catch (e) { /* يبقى الرأس نصاً إن تعذّر تضمين الصورة */ }
  }
  // الطباعة من Excel: أفقي A4، تكرار صفوف الرأس، وتذييل "تحريراً في".
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.pageMargins = { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
  ws.printTitleRows = '1:12';
  ws.oddFooter = `تحريراً في: ${data.issuedLabel || ''}`;
  return wb;
}
