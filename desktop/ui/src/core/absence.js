import { ITALIANO_LOGO } from './italiano-logo.js';
// حالات الانقطاع عن العمل — حساب الأيام والإجراءات والطباعة.
// الأيام المحسوبة تستبعد الجمعة والإجازات الرسمية المسجلة في الإعدادات.
const DAY = 86400000;
export const isoOf = (d) => d.toISOString().slice(0, 10);
export const parseD = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)) : null; };
export const addDays = (s, n) => { const d = parseD(s); return d ? isoOf(new Date(d.getTime() + n * DAY)) : ''; };
export const todayIso = () => { try { return today(); } catch (e) { return isoOf(new Date()); } };
export const dmy = (s) => { const d = parseD(s); return d ? d.getUTCDate() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCFullYear() : '—'; };
export const dmySlash = (s) => { const d = parseD(s); return d ? d.getUTCDate() + ' /' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() : '—'; };

export function store() {
  if (!S.absence || typeof S.absence !== 'object') S.absence = { cases: [], holidays: [] };
  if (!Array.isArray(S.absence.cases)) S.absence.cases = [];
  if (!Array.isArray(S.absence.holidays)) S.absence.holidays = [];
  return S.absence;
}
export const cases = () => store().cases;
export const holidays = () => store().holidays.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
const holidaySet = () => new Set(store().holidays.map((h) => h.date));
export const isCounted = (s, hs) => { const d = parseD(s); return !!d && d.getUTCDay() !== 5 && !(hs || holidaySet()).has(s); };
export const isWorkday = isCounted;
export function nextWorkday(s) { let x = s; while (x && !isWorkday(x)) x = addDays(x, 1); return x; }
export function countedDates(start, end) {
  const out = [], hs = holidaySet(); let x = start;
  while (x && end && x <= end && out.length < 400) { if (isCounted(x, hs)) out.push(x); x = addDays(x, 1); }
  return out;
}
export function nthCounted(start, n) {
  const hs = holidaySet(); let x = start, c = 0;
  while (x && c < n) { if (isCounted(x, hs)) c++; if (c < n) x = addDays(x, 1); }
  return x;
}
const minus12 = (s) => { const d = parseD(s); if (!d) return ''; d.setUTCFullYear(d.getUTCFullYear() - 1); return isoOf(d); };

export function episodeOf(c) { return (c.episodes && c.episodes[0]) || { start: c.start || '', returnDate: '' }; }
export function priorEpisodes(c) {
  return cases().filter((x) => x.empId === c.empId && x.id !== c.id)
    .flatMap((x) => (x.episodes || []).map((ep) => ({ ...ep, caseId: x.id, address: x.address })))
    .filter((ep) => ep.start && ep.start < episodeOf(c).start)
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
}
export function priorDates(c, asOf) {
  const from = minus12(asOf || episodeOf(c).start);
  return priorEpisodes(c).flatMap((ep) => {
    const end = ep.returnDate ? addDays(ep.returnDate, -1) : (ep.end || ep.start);
    return countedDates(ep.start, end);
  }).filter((d) => d > from && d < episodeOf(c).start);
}

const AR_NUM = { 5: 'خمسة', 10: 'عشر', 15: 'خمسة عشر', 20: 'عشرين', 21: 'واحد وعشرين' };
export function planCase(c, asOf) {
  const ep = episodeOf(c), now = asOf || todayIso();
  const end = ep.returnDate ? addDays(ep.returnDate, -1) : now;
  const epDates = ep.start && end >= ep.start ? countedDates(ep.start, end) : [];
  const prior = priorDates(c, ep.start).length;
  const warnings = [];
  for (let n = 1; n <= 30; n++) {
    const total = prior + n;
    const cumMilestone = total % 5 === 0 && total <= 20;
    const consMilestone = n === 10;
    if (!cumMilestone && !consMilestone) continue;
    const date = nthCounted(ep.start, n);
    const final = total === 20 || consMilestone;
    const draftDate = addDays(date, 1);
    const sendDate = nextWorkday(addDays(draftDate, 1));
    warnings.push({
      key: 'w' + n + '-' + total, episodeDays: n, total, date, draftDate, sendDate,
      kind: final ? 'resign' : 'return',
      mode: prior ? 'intermittent' : 'consecutive',
      title: final ? 'إنذار بالاستقالة' : 'إنذار بالعودة للعمل',
    });
    if (final) break;
  }
  const finalW = warnings.find((w) => w.kind === 'resign') || null;
  const eligEp = nthCounted(ep.start, 11);
  const eligCum = prior < 21 ? nthCounted(ep.start, 21 - prior) : ep.start;
  const eligibleDate = eligEp <= eligCum ? eligEp : eligCum;
  const intermittentExit = !!finalW && finalW.total === 20 && finalW.episodeDays < 10;
  const exitDate = intermittentExit ? finalW.date : ep.start;
  const form6Due = finalW ? nextWorkday(addDays(finalW.sendDate, 1)) : '';
  return {
    episodeDays: epDates.length, prior, total: prior + epDates.length,
    warnings, finalWarning: finalW, eligibleDate,
    eligible: !ep.returnDate && now >= eligibleDate,
    exitDate, form6Due, intermittentExit,
  };
}

export function syncCase(c) {
  const p = planCase(c);
  const old = new Map((c.warnings || []).map((w) => [w.key, w]));
  c.warnings = p.warnings.map((w) => ({ ...(old.get(w.key) || {}), ...w, id: (old.get(w.key) || {}).id || uid(), docIds: (old.get(w.key) || {}).docIds || [] }));
  c.form6 = { ...(c.form6 || {}), dueDate: p.form6Due, exitDate: p.exitDate };
  return p;
}
export function syncAll() { cases().filter((c) => c.status === 'open').forEach(syncCase); syncTasks(); }

export function syncTasks() {
  if (typeof TS !== 'function') return;
  const desired = new Map();
  const addAction = (key, title, due, notes) => {
    if (!due) return;
    desired.set(key + ':day', { title, due, notes });
    const before = addDays(due, -1);
    if (before >= todayIso()) desired.set(key + ':before', { title: 'غدًا: ' + title, due: before, notes });
  };
  cases().filter((c) => c.status === 'open').forEach((c) => {
    const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
    (c.warnings || []).filter((w) => !w.sentDate).forEach((w) =>
      addAction(c.id + ':' + w.key, 'إرسال ' + w.title + ' — ' + e.name, w.sendDate, 'بريد مسجل بعلم الوصول · تحريرًا في ' + dmy(w.draftDate)));
    if (c.form6 && c.form6.dueDate && !c.form6.submittedDate)
      addAction(c.id + ':form6', 'تسليم استمارة 6 خروج — ' + e.name, c.form6.dueDate, 'تاريخ الخروج ' + dmy(c.form6.exitDate) + ' · انقطاع عن العمل');
  });
  const list = TS();
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i];
    if (t.absKey && !t.done && !desired.has(t.absKey)) list.splice(i, 1);
  }
  desired.forEach((v, key) => {
    const t = list.find((x) => x.absKey === key);
    if (t) { if (!t.done) Object.assign(t, v, { time: '09:00', rem: '0' }); }
    else list.push({ id: uid(), title: v.title, notes: v.notes, due: v.due, time: '09:00', pri: 'مهمة', rem: '0', rep: '', done: false, nf: {}, absKey: key });
  });
}

export function createCase(empId, start, address, notes) {
  const e = S.emps.find((x) => x.id === empId);
  if (!e) return { err: 'اختر الموظف' };
  if (!parseD(start)) return { err: 'اكتب أول يوم انقطاع' };
  if (!String(address || '').trim()) return { err: 'اكتب عنوان الموظف' };
  if (cases().some((c) => c.empId === empId && c.status === 'open')) return { err: 'للموظف حالة انقطاع مفتوحة بالفعل' };
  const c = {
    id: uid(), empId, address: String(address).trim(), notes: String(notes || '').trim(),
    status: 'open', createdAt: Date.now(),
    episodes: [{ id: uid(), start, returnDate: '', excuse: '', notes: '' }],
    warnings: [], form6: {},
  };
  cases().push(c); syncCase(c); syncTasks();
  lg('فتح حالة انقطاع', e.name + ' — من ' + dmy(start), e.id); save();
  return { ok: true, c };
}
export function closeReturn(c, returnDate, excuse, notes) {
  const ep = episodeOf(c);
  if (!parseD(returnDate) || returnDate < ep.start) return { err: 'تاريخ الرجوع غير صحيح' };
  ep.returnDate = returnDate; ep.excuse = excuse || ''; ep.notes = String(notes || '').trim();
  c.status = 'returned'; c.closedAt = Date.now(); syncCase(c); syncTasks();
  const e = S.emps.find((x) => x.id === c.empId);
  lg('إغلاق حالة انقطاع — رجوع', (e ? e.name : '') + ' — رجع ' + dmy(returnDate), c.empId); save();
  return { ok: true };
}
export function markSent(c, w, sentDate, mailNo, receiptDate) {
  w.sentDate = sentDate || todayIso(); w.mailNo = String(mailNo || '').trim();
  if (receiptDate) w.receiptDate = receiptDate;
  syncTasks();
  const e = S.emps.find((x) => x.id === c.empId);
  lg('إرسال إنذار انقطاع', (e ? e.name : '') + ' — ' + w.title + (w.mailNo ? ' · بريد ' + w.mailNo : ''), c.empId); save();
}
export function confirmForm6(c) {
  const e = S.emps.find((x) => x.id === c.empId); if (!e) return { err: 'الموظف غير موجود' };
  const p = planCase(c);
  e.status = 'resigned'; e.end = p.exitDate; e.rtype = 'انقطاع عن العمل';
  e.outSt = e.outSt || 'بانتظار التأكيد';
  c.status = 'exited'; c.closedAt = Date.now();
  c.form6 = { ...(c.form6 || {}), dueDate: p.form6Due, exitDate: p.exitDate, submittedDate: todayIso() };
  syncTasks();
  lg('تسليم استمارة 6 — انقطاع', e.name + ' — خروج ' + dmy(p.exitDate), e.id); save();
  return { ok: true };
}
export function deleteCase(c) {
  store().cases = cases().filter((x) => x.id !== c.id); syncTasks(); save();
}
export function addHoliday(date, name) {
  if (!parseD(date)) return { err: 'اكتب تاريخ الإجازة' };
  if (store().holidays.some((h) => h.date === date)) return { err: 'التاريخ مسجل بالفعل' };
  store().holidays.push({ id: uid(), date, name: String(name || '').trim() });
  syncAll(); save(); return { ok: true };
}
export function removeHoliday(id) {
  store().holidays = store().holidays.filter((h) => h.id !== id);
  syncAll(); save();
}

/* ---------- الطباعة بنفس تنسيق نماذج الشركة ---------- */
export async function logo() { return ITALIANO_LOGO; }
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function pageShell(body, lg64) {
  return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>' +
    '@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0;background:#fff}' +
    'body{font-family:Tahoma,Arial,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '.pg{width:210mm;height:297mm;position:relative;overflow:hidden;page-break-after:always;break-after:page}' +
    '.pg:last-child{page-break-after:auto;break-after:auto}' +
    '.hd{position:absolute;top:10mm;right:15mm;left:15mm;display:flex;justify-content:space-between;align-items:flex-start}' +
    '.hd b{font-size:16pt}.hd img{width:22mm}' +
    '.wm{position:absolute;top:62mm;right:0;left:0;text-align:center;opacity:.16}.wm img{width:118mm}' +
    '.bd{position:absolute;top:52mm;right:18mm;left:18mm;font-size:16pt;font-weight:700;line-height:1.75}' +
    '.ttl{text-align:center;text-decoration:underline;margin:0 0 8mm;font-size:17pt}' +
    '.bd p{margin:0 0 5mm;text-align:justify}.bd .dt{margin-top:10mm}.bd .sign{text-align:left;margin-top:4mm}' +
    'table{width:100%;border-collapse:collapse;font-size:14pt}th,td{border:1px solid #000;padding:2.5mm;text-align:right;vertical-align:top}' +
    '</style></head><body>' + body + '</body></html>';
}
function letterPage(inner, lg64) {
  const img = lg64 ? '<img src="' + lg64 + '" alt="">' : '';
  return '<div class="pg"><div class="hd"><b>شركة ايطاليانو HT للملابس الجاهزة</b>' + img + '</div>' +
    '<div class="wm">' + img + '</div><div class="bd">' + inner + '</div></div>';
}
const LEGAL = 'بالإشارة الى المادة (166) من قانون 14 لسنة 2025 بإصدار قانون العمل " يعتبر العامل مستقيلا من العمل إذا تغيب بدون مبرر مشروع أكثر من عشرين يوما متقطعة خلال السنة الواحدة، او أكثر من عشرة أيام متتالية، على ان يسبق ذلك انذار بخطاب موصى عليه بعلم الوصول من صاحب العمل، او من يمثله، للعامل بعد غيابه عشرة أيام في الحالة الأولى، وخمسة أيام في الحالة الثانية"';
function periodText(c, w) {
  const ep = episodeOf(c);
  const from = parseD(ep.start), to = parseD(w.date);
  const seg = 'من يوم (' + from.getUTCDate() + ') شهر (' + (from.getUTCMonth() + 1) + ') الى يوم (' + to.getUTCDate() + ') شهر (' + (to.getUTCMonth() + 1) + ') عام ' + to.getUTCFullYear();
  if (w.mode === 'consecutive')
    return 'فانه نظرا لانقطاعكم عن العمل دون مبرر مشروع او عذر مقبول من الإدارة وذلك لمدة ' + (AR_NUM[w.episodeDays] || w.episodeDays) + ' أيام متتالية في الفترة ' + seg;
  const parts = priorEpisodes(c).map((x) => {
    const end = x.returnDate ? addDays(x.returnDate, -1) : (x.end || x.start);
    return 'من ' + dmy(x.start) + ' الى ' + dmy(end) + ' (' + countedDates(x.start, end).length + ' أيام)';
  });
  parts.push('من ' + dmy(ep.start) + ' الى ' + dmy(w.date) + ' (' + w.episodeDays + ' أيام)');
  return 'فانه نظرا لانقطاعكم عن العمل دون مبرر مشروع او عذر مقبول من الإدارة وذلك لمدة ' + (AR_NUM[w.total] || w.total) + ' يوما متقطعة خلال الاثنى عشر شهرا الأخيرة، موزعة على الفترات التالية: ' + parts.join('، ');
}
export function warningHtml(c, w, e, lg64) {
  const prev = (c.warnings || []).filter((x) => x.key !== w.key && x.sendDate < w.sendDate);
  const prevTxt = w.kind === 'resign' && prev.length
    ? '<p>علما بانه تم انذارك بخطاب موصى بعلم الوصول ' + (w.mode === 'consecutive' ? 'بعد خمسة أيام ' : 'سابقا ') + 'بتاريخ ' + dmy(prev[prev.length - 1].draftDate) + '</p>' : '';
  const close = w.kind === 'resign'
    ? 'وبناء على ذلك فان الإدارة تخطرك بانك تعتبر مستقيل من العمل طبقا للقانون بعد ان تجاوزت مدة الانقطاع عن العمل ' + (w.mode === 'consecutive' ? 'أكثر من عشرة أيام متتالية.' : 'أكثر من عشرين يوما متقطعة خلال السنة الواحدة.')
    : 'وبناء على ذلك فان الإدارة تنذركم بانك تعتبر مستقيل من العمل طبقا للقانون إذا تجاوزت مدة الانقطاع عن العمل أكثر من عشرة أيام متتالية او أكثر من عشرين يوما متقطعة خلال السنة الواحدة.';
  const inner = '<div class="ttl">' + escH(w.title) + '</div>' +
    '<p>السيد / ' + escH(e.name) + '<br>رقم قومي/ ' + escH(e.nid || '') + '<br>المقيم في / ' + escH(c.address) + '</p>' +
    '<p>' + LEGAL + '</p><p>' + escH(periodText(c, w)) + '</p>' + prevTxt +
    '<p>' + close + '</p><p class="dt">تحريرا في :' + dmy(w.draftDate) + '</p><p class="sign">المدير المسؤول</p>';
  return pageShell(letterPage(inner, lg64), lg64);
}
export function postalHtml(rows, sendDate, lg64) {
  const trs = rows.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + escH(r.name) + '</td><td>' + escH(r.address) + '</td><td>1</td><td></td></tr>').join('');
  const inner = '<table><tr><th>م</th><th>المرسل اليه</th><th>العنوان</th><th>العدد</th><th>ملاحظات</th></tr>' + trs + '</table>' +
    '<p class="dt">تحريرا في ' + dmySlash(sendDate) + '</p>' +
    '<p>إجمالي عدد الخطابات ' + rows.length + ' خطاب فقط لا غير</p>' +
    '<p>الراسل / شركة ايطاليانو اتش تى للملابس الجاهزة<br>العنوان / برج العرب – المنطقة الصناعية الاولى</p>' +
    '<p class="sign">شـعــــــار الـشــركــة</p>';
  return pageShell(letterPage(inner, lg64), lg64);
}
export function printDoc(html, title) {
  if (window.desk && desk.printHtml) {
    desk.printHtml(html, {}).then((r) => { if (r && !r.ok && r.err && !/cancel/i.test(r.err)) toast('تعذرت الطباعة: ' + r.err); });
    lg('طباعة', title); save();
  } else {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-99px';
    document.body.appendChild(f);
    const d = f.contentWindow.document; d.open(); d.write(html); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); lg('طباعة', title); save(); } catch (x) { toast('الطباعة غير متاحة في هذا العرض'); } setTimeout(() => f.remove(), 60000); }, 500);
  }
}
