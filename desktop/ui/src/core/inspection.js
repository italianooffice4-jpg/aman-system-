// شاشة «تفتيش» (15.11.46) — ديناميكية بمحرر بصري يُحفظ في البيانات
// (S.insp.cfg) بلا كود وبلا بناء جديد. الكشوف بنماذج ملفات المستخدم
// وبلوجو إيطاليانو HT، لا لوجو أمان.
import { ITALIANO_LOGO } from './italiano-logo.js';
import { download, todayIso, dayDiff } from './lists.js';

export const NAME_STATES = ['لسه ما اتقدمش', 'اتقدم الطلب', 'مناقضة', 'متعطل', 'تم التأكيد', 'تسوية مالية'];
export const INSP_STATES = ['مفتوحة', 'جاري التجهيز', 'اتسلمت الكشوف', 'منتظرة تأكيد الأسماء', 'منتهية'];
export const DEFAULT_CFG = () => ({
  deadlineDays: 21, warnDays: 5, inTime: '8', outTime: '4',
  allowancePct: 30, managerTitle: 'المدير المسئول',
  nameStates: [...NAME_STATES], inspStates: [...INSP_STATES],
  items: ['كشف حضور وانصراف يوم التفتيش واليوم اللي قبله', 'كشف أجور يناير', 'كشف خزينة'],
  cols: { att: ['م', 'الاسم', 'القسم', 'حضور', 'انصراف', 'التوقيع'], wage: ['م', 'الاسم', 'القسم', 'الاجر الوظيفى', 'بدلات', 'اجمالى المستحق', 'توقيع الموظف'] },
});
export function inspData() {
  if (!S.insp || typeof S.insp !== 'object') S.insp = { list: [], cfg: DEFAULT_CFG() };
  if (!Array.isArray(S.insp.list)) S.insp.list = [];
  S.insp.cfg = Object.assign(DEFAULT_CFG(), S.insp.cfg || {});
  // «مناقضة» اختيار ثابت: البيانات القديمة حالاتها محفوظة من قبل إضافتها، فتُدمج فيها
  // (بعد «اتقدم الطلب» كترتيب الافتراضي) حتى تظهر في اختيارات كل اسم عند فتح الشاشة.
  if (!Array.isArray(S.insp.cfg.nameStates) || !S.insp.cfg.nameStates.length) S.insp.cfg.nameStates = [...NAME_STATES];
  else if (!S.insp.cfg.nameStates.includes('مناقضة')) {
    const i = S.insp.cfg.nameStates.indexOf('اتقدم الطلب');
    if (i >= 0) S.insp.cfg.nameStates.splice(i + 1, 0, 'مناقضة'); else S.insp.cfg.nameStates.unshift('مناقضة');
  }
  return S.insp;
}
export const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
export const dmy = (iso) => { if (!iso) return '—'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
// لقطة تاريخ: مؤمن عليه فعليًا في اليوم (نفس منطق منشئ التقارير)
export const snapshot = (emps, cid, date) => (emps || []).filter((e) => !e.settlement && e.cid === cid && e.start && e.start <= date && (!e.end || e.end > date));
export function newInspection(cid, date, inspector, cfg) {
  const c = cfg || DEFAULT_CFG();
  return {
    id: uid('insp'), cid, date, inspector: inspector || '', state: c.inspStates[0] || 'مفتوحة',
    deadline: addDays(date, +c.deadlineDays || 21), notes: '', names: [],
    items: (c.items || []).map((t) => ({ id: uid('it'), title: t, due: '', done: '', note: '' })),
    log: [{ date: todayIso(), text: 'اتفتحت التفتيشة' }], closed: '', closeNote: '',
  };
}
export const daysLeft = (ins) => dayDiff(ins.deadline);
export const nameDone = (n) => n.state === 'تم التأكيد' || n.state === 'تسوية مالية';
export const openNames = (ins) => (ins.names || []).filter((n) => !nameDone(n));
// سجل الأسماء وحالة كل واحد: الأسماء اللي لسه في القائمة بحالتها الحالية،
// واللي خرجت منها (اتحولت/اتربطت/اتسجلت جديد واتشالت/اتحذفت) بمصيرها وتاريخه،
// حتى يبان مصير كل اسم أخده المفتش. nameReg يُكتب لحظة خروج الاسم من القائمة.
export function recordNameFate(ins, n, state, empId) {
  if (!ins || !n) return;
  ins.nameReg = ins.nameReg || [];
  if (!ins.nameReg.some((x) => x.id === n.id)) ins.nameReg.unshift({ id: n.id, name: n.name, state, date: todayIso(), empId: empId || '' });
}
export function nameRegister(ins) {
  const cur = (ins.names || []).map((n) => ({ id: n.id, name: n.name, state: n.state || 'لسه ما اتقدمش', date: '', empId: n.empId || '', current: true, open: !nameDone(n) }));
  const ids = new Set(cur.map((x) => x.id));
  const gone = (ins.nameReg || []).filter((x) => x && x.name && !ids.has(x.id))
    .map((x) => ({ id: x.id, name: x.name, state: x.state, date: x.date || '', empId: x.empId || '', current: false, open: false }));
  return [...cur, ...gone];
}
export function canClose(ins) { return !openNames(ins).length && (ins.items || []).every((i) => i.done); }
// كشف الحضور: لقطة اليوم + أسماء المفتش غير المؤمن عليها
export function attendanceRows(ins, emps, date, cfg) {
  const rows = snapshot(emps, ins.cid, date).map((e) => ({ name: e.name, dept: e.job || '', inT: cfg.inTime, outT: cfg.outTime, extra: false }));
  (ins.names || []).forEach((n) => { if (!rows.some((r) => r.name === n.name)) rows.push({ name: n.name, dept: n.dept || '', inT: cfg.inTime, outT: cfg.outTime, extra: true }); });
  return rows;
}
// كشف أجور يناير: كل من كان مؤمنًا عليه خلال يناير (حتى لو خرج في نصه)،
// بالأجر الكامل من غير تنسيب، بدلات 30% وإجمالي 1.3
export function wageRows(ins, emps, cfg) {
  const year = String(ins.date).slice(0, 4);
  const jan01 = year + '-01-01', jan31 = year + '-01-31';
  const pct = (+cfg.allowancePct || 30) / 100;
  return (emps || []).filter((e) => !e.settlement && e.cid === ins.cid && e.start && e.start <= jan31 && (!e.end || e.end >= jan01)).map((e) => {
    const at = e.start && e.start > jan01 && e.start <= jan31 ? e.start : jan01;
    const wp = window.amanCore ? window.amanCore.wageAt(e, at, jan31) : { wage: +e.wage || 0, total: Math.round((+e.wage || 0) * 1.3), totalMode: 'auto', from: jan01 };
    const wage = Math.round(wp.wage || 0);
    const total = wp.totalMode === 'manual' ? Math.round(wp.total) : wage + Math.round(wage * pct);
    return { name: e.name, dept: e.job || '', wage, allow: total - wage, total, wageFrom: wp.from, wageKnown: wp.known, totalMode: wp.totalMode };
  });
}
export const treasuryTotal = (rows) => rows.reduce((a, r) => a + r.total, 0);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthName = (iso) => MONTHS[+String(iso).slice(5, 7) - 1] + ' ' + String(iso).slice(0, 4);
// HTML الكشف بنفس تصميم ملفات المستخدم (ترويسة إيطاليانو، Arial، حدود)
export function sheetHtml(kind, ins, compName, cfg, date) {
  const head = '<div style="display:flex;justify-content:space-between;align-items:flex-start">'
    + '<div><b style="font-size:18px">شركة ايطاليانو اتش تى</b><br>للملابس الجاهزة</div>'
    + '<img src="' + ITALIANO_LOGO + '" style="height:64px" alt="ITALIANO HT">'
    + '<div dir="ltr" style="text-align:left"><b>ITALIANO HT</b><br>READY CLOTHES</div></div>';
  const tbl = (cols, rows, font) => '<table style="font-family:Arial;font-size:' + font + 'px">'
    + '<tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr>'
    + rows.map((r) => '<tr>' + r.map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table>';
  const sign = '<div style="margin-top:36px;text-align:left"><b>' + esc(cfg.managerTitle) + '</b><br><br>............................<br>يعتمد،،،</div>';
  if (kind === 'att') {
    const rows = attendanceRows(ins, S.emps, date, cfg).map((r, i) => [i + 1, r.name, r.dept, r.inT, r.outT, '']);
    return head + '<h2 style="text-align:center">يومية حضور عن يوم ' + dmy(date) + '</h2>' + tbl(cfg.cols.att, rows, 16) + sign;
  }
  if (kind === 'wage') {
    const rows = wageRows(ins, S.emps, cfg).map((r, i) => [i + 1, r.name, r.dept, r.wage, r.allow, r.total, '']);
    return head + '<h2 style="text-align:center">بيان أجور العاملين عن شهر يناير ' + String(ins.date).slice(0, 4) + '</h2>' + tbl(cfg.cols.wage, rows, 12) + sign;
  }
  const total = treasuryTotal(wageRows(ins, S.emps, cfg));
  return head + '<h2 style="text-align:center">الخزينة</h2><h3 style="text-align:center">اذن صرف مرتبات أجور شهر يناير ' + String(ins.date).slice(0, 4) + '</h3>'
    + tbl(['م', 'المبلغ المنصرف', 'عن شهر'], [[1, total, 'يناير ' + String(ins.date).slice(0, 4)]], 18) + sign;
}
export function printSheet(kind, ins, compName, cfg, date) {
  const title = kind === 'att' ? 'كشف حضور ' + dmy(date) : kind === 'wage' ? 'كشف أجور يناير' : 'كشف خزينة';
  const w = window.open('', '_blank'); if (!w) { toast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + title + '</title><style>body{font-family:Arial;padding:24px;color:#111}table{border-collapse:collapse;width:100%}td,th{border:2px double #555;padding:6px;text-align:right}th{text-align:center}@media print{body{padding:8px}}</style></head><body>'
    + sheetHtml(kind, ins, compName, cfg, date) + '<script>onload=()=>print()<\/script></body></html>');
  w.document.close();
}
let _ejP = null;
const loadExcelJS = () => {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (_ejP) return _ejP;
  _ejP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'src/vendor/exceljs/exceljs.min.js'; s.onload = () => res(window.ExcelJS); s.onerror = rej; document.head.appendChild(s); });
  return _ejP;
};
// Excel بنفس تصميم النماذج: ترويسة إيطاليانو + لوجو، أعمدة الملف، توقيع، مدير مسئول
export async function exportSheetXlsx(kind, ins, compName, cfg, date) {
  let EJ; try { EJ = await loadExcelJS(); } catch (e) { toast('تعذر تحميل مكتبة Excel'); return; }
  const wb = new EJ.Workbook(); wb.creator = 'Italiano HT';
  const ws = wb.addWorksheet('ورقة1', { views: [{ rightToLeft: true }] });
  const year = String(ins.date).slice(0, 4);
  let cols, rows, title, font = 12, widths;
  if (kind === 'att') { cols = cfg.cols.att; title = 'يومية حضور عن يوم ' + dmy(date); font = 16; widths = [7, 42, 20, 15, 21, 20];
    rows = attendanceRows(ins, S.emps, date, cfg).map((r, i) => [i + 1, r.name, r.dept, +r.inT || r.inT, +r.outT || r.outT, '']); }
  else if (kind === 'wage') { cols = cfg.cols.wage; title = 'بيان أجور العاملين عن شهر يناير ' + year; widths = [7, 35, 39, 22, 16, 21, 25];
    rows = wageRows(ins, S.emps, cfg).map((r, i) => [i + 1, r.name, r.dept, r.wage, r.allow, r.total, '']); }
  else { cols = ['م', 'المبلغ المنصرف', 'عن شهر']; title = 'اذن صرف مرتبات أجور شهر يناير ' + year; font = 18; widths = [9, 21, 22];
    rows = [[1, treasuryTotal(wageRows(ins, S.emps, cfg)), 'يناير ' + year]]; }
  ws.columns = widths.map((w) => ({ width: w }));
  const last = String.fromCharCode(64 + cols.length);
  ws.mergeCells('A1:B1'); ws.getCell('A1').value = 'شركة ايطاليانو اتش تى';
  ws.mergeCells('A2:B2'); ws.getCell('A2').value = 'للملابس الجاهزة';
  ws.getCell(last + '1').value = 'ITALIANO HT'; ws.getCell(last + '2').value = 'READY CLOTHES';
  try { const img = wb.addImage({ base64: ITALIANO_LOGO.replace(/^data:image\/\w+;base64,/, ''), extension: 'jpeg' });
    ws.addImage(img, { tl: { col: Math.max(0, cols.length - 2), row: 0 }, ext: { width: 150, height: 60 } }); } catch (e) {}
  if (kind === 'treasury') { ws.mergeCells('A3:' + last + '3'); ws.getCell('A3').value = 'الخزينة'; ws.getCell('A3').alignment = { horizontal: 'center' }; }
  const tr = kind === 'treasury' ? 6 : kind === 'wage' ? 6 : 3;
  ws.mergeCells('A' + tr + ':' + last + tr);
  const tc = ws.getCell('A' + tr); tc.value = title; tc.font = { name: 'Arial', size: 16, bold: true }; tc.alignment = { horizontal: 'center' };
  const hr = tr + 1, dbl = { style: 'double' }, border = { top: dbl, left: dbl, bottom: dbl, right: dbl };
  cols.forEach((c, j) => { const cell = ws.getRow(hr).getCell(j + 1); cell.value = c; cell.font = { name: 'Arial', size: font, bold: true }; cell.alignment = { horizontal: 'center' }; cell.border = border; });
  rows.forEach((r, i) => r.forEach((v, j) => { const cell = ws.getRow(hr + 1 + i).getCell(j + 1); cell.value = v; cell.font = { name: 'Arial', size: font }; cell.border = border; if (typeof v === 'number' && j > 0) cell.numFmt = '#,##0'; }));
  const sr = hr + rows.length + 2;
  ws.getCell(last + sr).value = cfg.managerTitle; ws.getCell(last + (sr + 2)).value = 'يعتمد،،،';
  ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const meta = wb.addWorksheet('بيان الأجر والقاعدة', { views: [{ rightToLeft: true }] });
  meta.columns = [{ width: 42 }, { width: 20 }, { width: 20 }, { width: 20 }];
  const rule = window.amanCore && typeof S !== 'undefined' ? window.amanCore.ruleForDate(S.cfg, year + '-01-01', year + '-01-31') : null;
  meta.addRow(['قاعدة اشتراك يناير', rule ? `من ${dmy(rule.from)} عامل ${rule.emp}% شركة ${rule.er}%` : '', '', '']);
  meta.addRow(['الاسم', 'الأجر التأميني', 'الإجمالي', 'تاريخ سريان الأجر']);
  wageRows(ins, S.emps, cfg).forEach((r) => meta.addRow([r.name, r.wage, r.total, dmy(r.wageFrom)]));
  const data = await wb.xlsx.writeBuffer();
  download(title.replace(/\//g, '-') + '.xlsx', new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  toast('تم حفظ ملف Excel', 1);
}
