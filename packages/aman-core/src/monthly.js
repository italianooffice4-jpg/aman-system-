// تقارير المحاسب القانوني الشهرية (تنفيذ 2026-12-08، الإصدار 15.11.15).
// دوال نقية: بناء بيانات التقرير + مصنف ExcelJS + HTML الـ PDF.
// بلا Node وبلا DOM وبلا localStorage وبلا شبكة — النواة نقية؛
// والمتصفح يمرّر ExcelJS المحمّلة كسولاً، وصور الاستمارات تُحمَّل
// من IndexedDB المحلي (ins_docs) في طبقة الواجهة وتُمرَّر هنا
// كروابط data جاهزة.
// القرارات المؤكدة (المواصفات + عينات نوفمبر المعتمدة من المستخدم):
// - التقريران منفصلان: دخول (start في الشهر) وخروج (end في الشهر).
// - الأعمدة — دخول: الاسم / الرقم التأميني / الرقم القومي / تاريخ
//   الدخول / الأجر التأميني / الأجر الشامل / الرقم التأميني للشركة.
//   خروج: الاسم / الرقم التأميني / الرقم القومي / تاريخ الخروج /
//   الوظيفة / الأجر التأميني / الأجر الشامل / الرقم التأميني للشركة.
//   الأجر الشامل (15.11.53) بجانب أجر الاشتراك في التقريرين مع صف
//   إجمالي محسوب لهما؛ الشامل التلقائي = الاشتراك ×1.3 لأقرب 10
//   واليدوي كما سُجل في فترة الأجر. اسم الشركة لا يظهر في أي تقرير (طلب المستخدم
//   2026-12-08) — الرقم التأميني للشركة فقط.
// - الترتيب: التاريخ تصاعدياً ثم الاسم (مقارنة نقاط الشفرة —
//   نفس ترتيب عينات نوفمبر المعتمدة حرفياً: 43 دخول و9 خروج).
// - تنسيق Excel مطابق للعينات: ورقة RTL، عنوان مدمج بالعدد،
//   ترويسة كحلي #1F3864 بخط أبيض عريض، حدود رمادية رفيعة، بيانات
//   11pt، الأجر رقماً (لا نصاً).
// - النواقص: الموظف بلا مستند من النوع المطلوب (التحاق للدخول،
//   استقالة للخروج) في e.docs يخرج في missing ليقرر المستخدم
//   بشأنه قبل التصدير — لا استبعاد صامت ولا تقرير ناقص بلا تنبيه.
// - الـ PDF (15.11.18): صور الاستمارات فقط — قسم واحد لكل موظف
//   لديه مستند، فيه صورة الاستمارة وحدها بلا اسم وبلا أي سطر
//   ترويسة؛ والموظف بلا مستند يُتخطَّى في الـ PDF (النواقص
//   تُبلَّغ بالاسم في قائمة ما قبل التصدير).
// - هوية أمان (15.11.26، طلب المستخدم): شعار أمان الكامل الأزرق
//   يُمرَّر من الواجهة (LOGO_LOCKUP data URL) فيظهر أعلى ورقة
//   Excel فوق العنوان، وصفحة غلاف أولى في الـ PDF — وصفحات
//   الاستمارات نفسها كما هي بلا أي تغيير.
// - الصور تعيش على الديسكتوب فقط (IndexedDB محلي، بلا مزامنة) —
//   فعلى الأندرويد تكون النواقص كل الموظفين غالباً، وهذا سلوك
//   صحيح لا خطأ: التقرير لا ينهار أبداً بغياب الصور.

import { wageAt, ruleForDate, monthEndIso } from './rules.js';

export const MONTHLY_DOC_KIND = { in: 'التحاق', out: 'استقالة' };
export const MONTHLY_TYPE_LABEL = { in: 'دخول', out: 'خروج' };
export const MONTHLY_ENTRY_HEADERS = ['الاسم', 'الرقم التأميني', 'الرقم القومي', 'تاريخ الدخول', 'الأجر التأميني', 'الأجر الشامل', 'الرقم التأميني للشركة'];
export const MONTHLY_EXIT_HEADERS = ['الاسم', 'الرقم التأميني', 'الرقم القومي', 'تاريخ الخروج', 'الوظيفة', 'الأجر التأميني', 'الأجر الشامل', 'الرقم التأميني للشركة'];
export const MONTHLY_ENTRY_WIDTHS = [32, 16, 16, 13, 13, 13, 20];
export const MONTHLY_EXIT_WIDTHS = [32, 16, 16, 13, 16, 13, 13, 20];
export const MONTHLY_HEADER_FILL = 'FF1F3864';
export const MONTHLY_BORDER_COLOR = 'FFB0B0B0';

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export function monthlyMonthLabel(month) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month || ''));
  if (!m) return '';
  return `${AR_MONTHS[+m[2] - 1]} ${m[1]}`;
}
export function monthlyValidMonth(month) {
  return /^(\d{4})-(0[1-9]|1[0-2])$/.test(String(month || ''));
}
// الشهر السابق لليوم المعطى (ISO 'YYYY-MM-DD' أو Date) بصيغة 'YYYY-MM'.
// يُستخدم افتراضياً في منتقي الشهر — والمنتقي نفسه بلا أي قيد:
// أي شهر (ماضٍ أو غيره) مسموح، والسابق مجرد قيمة أولية.
export function monthlyPrevMonth(day) {
  const d = day instanceof Date ? day : new Date(String(day || '').slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) {
    const n = new Date();
    return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  return `${py}-${String(pm).padStart(2, '0')}`;
}

const digitsOf = (v) => String(v == null ? '' : v).replace(/\D/g, '');
const byDateName = (da, db, na, nb) => (String(da) < String(db) ? -1 : String(da) > String(db) ? 1 : (String(na) < String(nb) ? -1 : String(na) > String(nb) ? 1 : 0));

// ---------- بناء بيانات التقرير ----------
// in: { emps, companies, month 'YYYY-MM', type 'in'|'out' }
// يرجع { ok, type, month, monthLabel, title, rows, missing, counts, fileName, pdfFileName }
// أو { ok:false, error } عند شهر غير صالح.
export function monthlyBuild(input = {}) {
  const month = String(input.month || '');
  if (!monthlyValidMonth(month)) return { ok: false, error: 'اختر الشهر أولاً' };
  const type = input.type === 'out' ? 'out' : 'in';
  const emps = Array.isArray(input.emps) ? input.emps : [];
  const companies = Array.isArray(input.companies) ? input.companies : [];
  const coNo = (cid) => {
    const c = companies.find((x) => x && x.id === cid);
    return digitsOf(c ? c.no : '');
  };
  const kind = MONTHLY_DOC_KIND[type];
  const label = monthlyMonthLabel(month);
  const picked = emps.filter((e) => {
    if (!e || e.settlement) return false;
    const d = type === 'in' ? e.start : e.end;
    return String(d || '').slice(0, 7) === month;
  });
  picked.sort((a, b) => byDateName(
    type === 'in' ? a.start : a.end,
    type === 'in' ? b.start : b.end,
    a.name, b.name,
  ));
  const rows = picked.map((e) => {
    const base = {
      id: e.id, name: String(e.name || ''),
      insno: digitsOf(e.insno), nid: digitsOf(e.nid),
      date: String(type === 'in' ? e.start || '' : e.end || ''),
      coNo: coNo(e.cid),
    };
    const wp = wageAt(e, base.date || monthEndIso(month)); base.wageFrom = wp.from; base.wageKnown = wp.known; base.total = wp.total;
    base.wage = wp.wage;
    if (type !== 'in') base.job = String(e.job || '');
    return base;
  });
  const missing = picked
    .filter((e) => !(e.docs || []).some((d) => d && d.kind === kind))
    .map((e) => ({ id: e.id, name: String(e.name || ''), date: String(type === 'in' ? e.start || '' : e.end || '') }));
  const n = rows.length;
  const title = type === 'in'
    ? `كشف المنضمين عن شهر ${label} — عدد (${n})`
    : `كشف الخارجين عن شهر ${label} — عدد (${n})`;
  const fileBase = `${MONTHLY_TYPE_LABEL[type]}-${label.replace(' ', '-')}`;
  return {
    ok: true, type, month, monthLabel: label, title, rows, missing,
    counts: { n, missing: missing.length },
    totals: { wage: rows.reduce((sum, x) => sum + (+x.wage || 0), 0), total: rows.reduce((sum, x) => sum + (+x.total || 0), 0) },
    rule: ruleForDate(input.cfg || {}, month + '-01'),
    fileName: `${fileBase}.xlsx`,
    pdfFileName: `استمارات-${fileBase}.pdf`,
  };
}

// ---------- مصنف Excel (ExcelJS — تُمرَّر المحمّلة كسولاً) ----------
// يطابق عينات نوفمبر المعتمدة حرفياً: ورقة «الكشف» RTL، عنوان مدمج
// بالعدد، ترويسة كحلي #1F3864 بخط Calibri أبيض عريض 12، حدود رمادية
// رفيعة #B0B0B0، بيانات Calibri 11 (الاسم يميناً والباقي موسّطاً)،
// الأجر رقماً، التواريخ والأرقام نصاً، والعرض الأفقي A4.
const thinBorder = { top: { style: 'thin', color: { argb: MONTHLY_BORDER_COLOR } }, left: { style: 'thin', color: { argb: MONTHLY_BORDER_COLOR } }, bottom: { style: 'thin', color: { argb: MONTHLY_BORDER_COLOR } }, right: { style: 'thin', color: { argb: MONTHLY_BORDER_COLOR } } };
function mCell(ws, addr, value, style = {}) {
  const c = ws.getCell(addr);
  c.value = value;
  if (style.font) c.font = style.font;
  if (style.fill) c.fill = style.fill;
  if (style.alignment) c.alignment = style.alignment;
  if (style.border !== false) c.border = thinBorder;
  if (style.numFmt) c.numFmt = style.numFmt;
  return c;
}
const COL_LETTER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
// صفوف الشعار المحجوزة أعلى الورقة (15.11.26): 3 صفوف × 24pt =
// 72pt ≈ 96px، والشعار 186×96px موسّطاً أفقياً فوق العنوان —
// التوسيط يجعل موضعه ثابتاً في الورقة RTL والطباعة الأفقية A4.
export const MONTHLY_LOGO_ROWS = 3;
export function monthlyXlsx(ExcelJS, build, logo) {
  if (!ExcelJS) throw new Error('ExcelJS غير محمّلة');
  if (!build || !build.ok) throw new Error('بيانات التقرير غير صالحة');
  const isIn = build.type === 'in';
  const headers = isIn ? MONTHLY_ENTRY_HEADERS : MONTHLY_EXIT_HEADERS;
  const widths = isIn ? MONTHLY_ENTRY_WIDTHS : MONTHLY_EXIT_WIDTHS;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aman System';
  const ws = wb.addWorksheet('الكشف', { views: [{ rightToLeft: true }] });
  ws.columns = widths.map((w) => ({ width: w }));
  const TITLE_FONT = { name: 'Calibri', size: 14, bold: true, color: { argb: MONTHLY_HEADER_FILL } };
  const HDR_FONT = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  const HDR_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: MONTHLY_HEADER_FILL } };
  const DATA_FONT = { name: 'Calibri', size: 11 };
  const logoB64 = typeof logo === 'string' ? logo.replace(/^data:image\/png;base64,/, '') : '';
  const top = logoB64 ? MONTHLY_LOGO_ROWS : 0;
  if (logoB64) {
    for (let i = 1; i <= MONTHLY_LOGO_ROWS; i++) ws.getRow(i).height = 24;
    const imgId = wb.addImage({ base64: logoB64, extension: 'png' });
    // توسيط أفقي: الورقة RTL ومرساة الصورة تنعكس مع اتجاه الورقة
    // (مُتحقَّق برندر LibreOffice) — الإزاحة المنطقية من العمود A
    // التي توسّط الشعار 186px هي (العرض الكلي − 68) / 2 تقريباً.
    const px = widths.map((w) => w * 7 + 5);
    const totalPx = px.reduce((a, b) => a + b, 0);
    let want = (totalPx - 68) / 2;
    let nativeCol = 0, nativeColOff = 0;
    for (let i = 0; i < widths.length; i++) {
      if (want < px[i]) { nativeCol = i; nativeColOff = Math.round(want * 9525); break; }
      want -= px[i];
    }
    ws.addImage(imgId, { tl: { nativeCol, nativeColOff, nativeRow: 0, nativeRowOff: 38100 }, ext: { width: 186, height: 96 } });
  }
  ws.getRow(top + 1).height = 28;
  const lastCol = COL_LETTER[headers.length - 1];
  ws.mergeCells(`A${top + 1}:${lastCol}${top + 1}`);
  mCell(ws, `A${top + 1}`, build.title, { font: TITLE_FONT, alignment: { horizontal: 'center', vertical: 'middle' }, border: false });
  ws.getRow(top + 2).height = 30;
  headers.forEach((h, i) => {
    mCell(ws, `${COL_LETTER[i]}${top + 2}`, h, { font: HDR_FONT, fill: HDR_FILL, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
  });
  let r = top + 3;
  const values = (row) => (isIn
    ? [row.name, row.insno, row.nid, row.date, row.wage, row.total, row.coNo]
    : [row.name, row.insno, row.nid, row.date, row.job, row.wage, row.total, row.coNo]);
  for (const row of build.rows) {
    ws.getRow(r).height = 19;
    const vals = values(row);
    vals.forEach((v, i) => {
      mCell(ws, `${COL_LETTER[i]}${r}`, v, {
        font: DATA_FONT,
        alignment: { horizontal: i === 0 ? 'right' : 'center', vertical: 'middle' },
      });
    });
    r++;
  }
  if (build.rows.length) {
    // صف إجمالي محسوب: مجموع أجر الاشتراك ومجموع الأجر الشامل.
    ws.getRow(r).height = 19;
    const tot = build.totals || { wage: 0, total: 0 };
    const totVals = isIn ? ['الإجمالي', '', '', '', tot.wage, tot.total, ''] : ['الإجمالي', '', '', '', '', tot.wage, tot.total, ''];
    totVals.forEach((v, i) => {
      mCell(ws, `${COL_LETTER[i]}${r}`, v, {
        font: { ...DATA_FONT, bold: true },
        alignment: { horizontal: i === 0 ? 'right' : 'center', vertical: 'middle' },
      });
    });
    r++;
  }
  if (!build.rows.length) {
    ws.getRow(r).height = 19;
    ws.mergeCells(`A${r}:${lastCol}${r}`);
    mCell(ws, `A${r}`, build.type === 'in' ? 'لا يوجد داخلون في هذا الشهر' : 'لا يوجد خارجون في هذا الشهر', { font: DATA_FONT, alignment: { horizontal: 'center', vertical: 'middle' } });
  }
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  const meta = wb.addWorksheet('بيان القاعدة والأجر', { views: [{ rightToLeft: true }] });
  meta.columns = [{ width: 42 }, { width: 22 }, { width: 18 }, { width: 18 }];
  const metaRule = build.rule || {};
  meta.addRow(['قاعدة الاشتراك المستخدمة', `من ${metaRule.from || ''} إلى ${metaRule.to || 'مفتوحة'}`, `عامل ${metaRule.emp ?? ''}%`, `شركة ${metaRule.er ?? ''}%`]);
  meta.addRow(['الاسم', 'الأجر التأميني', 'الأجر الشامل', 'تاريخ سريان الأجر']);
  (build.rows || []).forEach((x) => meta.addRow([x.name, x.wage ?? '', x.total ?? '', x.wageFrom || '']));
  return wb;
}

// ---------- HTML الـ PDF (صور الاستمارات فقط — بلا أسماء، 15.11.18) ----------
// photos: { [empId]: [{ src (data URL), name, isImage }] } — تُحمَّل
// في الواجهة من ins_docs وتُمرَّر هنا جاهزة. كل موظف لديه مستند
// يأخذ قسماً واحداً فيه صورة الاستمارة فقط — بلا اسم وبلا أي سطر
// ترويسة (طلب المستخدم 2026-12-08: «انا مش عايز الاسم اللى محفوظ
// بيه اصلا»). والموظف بلا مستند يُتخطَّى تماماً في الـ PDF —
// النواقص تُبلَّغ بالاسم في قائمة «نواقص» قبل التصدير، فلا شيء
// يُفقَد بصمت. المستند غير المصوَّر (PDF تالف فشل تحويله) يظهر
// كسطر ملاحظة باسم الملف لا باسم الموظف. الصورة تُقيَّد بارتفاع
// الصفحة (مع تقسيم الارتفاع على عدد الصور في القسم) فلا تفيض
// لصفحة ثانية: صفحة واحدة لكل موظف موثَّق.
// التخطيط بجداول وبلوكات فقط — بلا flex وبلا ارتفاع ثابت على
// html/body حتى يتقسم عبر الصفحات بأمان (نفس قاعدة نموذج 2).
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHLY_PDF_CSS = `@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{font-family:Cairo,'Noto Sans Arabic',Tahoma,Arial,sans-serif;color:#000;background:#fff}
body{font-size:11pt;line-height:1.4}
.msheet{page-break-after:always;break-after:page;page-break-inside:avoid;break-inside:avoid;padding:2mm 0}
.msheet:last-child{page-break-after:auto;break-after:auto}
.msheet h2{font-size:14pt;margin:0 0 2mm;border-bottom:2px solid #1F3864;padding-bottom:2mm}
.msheet img{display:block;max-width:100%;max-height:272mm;margin:0 auto;border:1px solid #999;page-break-inside:avoid;break-inside:avoid}
.mnote{border:2px dashed #a33;color:#a33;border-radius:4mm;padding:6mm;text-align:center;font-weight:700;margin-top:4mm}
.mdoc{font-size:10pt;color:#444;text-align:center;margin:2mm 0}
.mcover{text-align:center;border:3px double #0B2D5B;border-radius:5mm;padding:40mm 12mm 24mm;min-height:268mm}
.mcover img{border:0;max-width:74mm;max-height:none;margin:0 auto 12mm}
.mcover h1{font-size:22pt;color:#0B2D5B;margin:0 0 4mm}
.mcover .mline{width:34mm;height:1.2mm;background:#F4B400;margin:0 auto 7mm}
.mcover .mtitle{font-size:14pt;font-weight:700;color:#0B2D5B;margin:0 0 3mm}
.mcover .msub{font-size:11pt;color:#444}
html.pv{background:#6b6b6b}
html.pv body{padding:10mm 0}
html.pv .msheet{background:#fff;margin:0 auto 8mm;padding:10mm;box-shadow:0 2px 14px #0008;width:210mm;min-height:297mm}`;
export function monthlyPdfHtml(build, photos, logo) {
  if (!build || !build.ok) return '';
  const ph = photos || {};
  let documented = 0;
  const sections = build.rows.map((row) => {
    const list = Array.isArray(ph[row.id]) ? ph[row.id] : [];
    if (!list.length) return ''; // بلا مستند — يُتخطَّى؛ النواقص في قائمة ما قبل التصدير
    const imgs = list.filter((p) => p && p.isImage && p.src);
    const maxH = imgs.length ? Math.max(60, Math.floor(272 / imgs.length)) : 272;
    const imgHtml = imgs.map((p) => `<img src="${escH(p.src)}" alt="" style="max-height:${maxH}mm">`).join('');
    const notes = list.filter((p) => p && !p.isImage).map((p) => `<div class="mdoc">المستند ملف PDF: ${escH(p.name || '')} — افتحه من ملف الموظف</div>`).join('');
    const body = (imgHtml || notes) ? imgHtml + notes : '';
    if (!body) return '';
    documented++;
    return `<section class="msheet">${body}</section>`;
  }).join('');
  const empty = sections ? '' : `<section class="msheet"><h2>${escH(build.title)}</h2><div class="mnote">${build.rows.length ? 'لا توجد صور استمارات مرفوعة لأي موظف في هذا التقرير' : 'لا يوجد موظفون في هذا التقرير'}</div></section>`;
  // صفحة غلاف بهوية أمان (15.11.26) — أول صفحة فقط، وصفحات
  // الاستمارات بعدها كما هي: صور فقط بلا أسماء وبلا ترويسات.
  const cover = logo ? `<section class="msheet mcover"><img src="${escH(logo)}" alt="أمان — AMAN SYSTEM — تأميناتك، في أمان"><h1>تقارير المحاسب القانوني الشهرية</h1><div class="mline"></div><div class="mtitle">${escH(build.title)}</div><div class="msub">عدد صفحات الاستمارات في هذا الملف: ${documented}</div></section>` : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escH(build.title)}</title><style>${MONTHLY_PDF_CSS}</style></head><body>${cover}${sections || empty}</body></html>`;
}
