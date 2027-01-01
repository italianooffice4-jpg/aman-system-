// حالات التسوية المالية: اسم + أجر اشتراك + دخول وخروج معًا، بلا ملف موظف.
// الحساب اشتراك شهر واحد (حصة العامل + حصة الشركة بنسب فترة الخروج) كله على الشركة.
export const settlements = () => S.emps.filter(e => e.settlement);
const uid = () => 'st' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const settleCalc = e => { const d = e.end || e.start || new Date().toISOString().slice(0, 10);
  const rule = (typeof ruleAtDate === 'function' && ruleAtDate(d)) || S.cfg || {};
  const w = Math.min(Math.max(+e.wage || 0, +rule.min || 0), +rule.max || +e.wage || 0);
  const a = w * (+rule.emp || 0) / 100, b = w * (+rule.er || 0) / 100;
  return { w, a, b, t: a + b }; };
// ترحيل لمرة واحدة: مستقيل بلا رقم تأميني وبلا رقمي طلب دخول/خروج = حالة تسوية لا موظف.
export function migrateSettlements() {
  const hit = S.emps.filter(e => !e.settlement && e.status === 'resigned' && !e.insno && !e.reqIn && !e.reqOut);
  if (!hit.length) return 0;
  hit.forEach(e => { e.settlement = true; delete e.code; lg('نقل لحالات التسوية المالية', e.name, e.id); });
  save();
  return hit.length;
}
export function saveSettlement(f) {
  const name = String(f.name || '').trim(), wage = +f.wage || 0;
  if (!name) return { err: 'اكتب اسم الموظف' };
  if (!(wage > 0)) return { err: 'اكتب أجر الاشتراك' };
  if (!f.start || !f.end) return { err: 'اكتب تاريخي الدخول والخروج' };
  if (f.end < f.start) return { err: 'تاريخ الخروج قبل الدخول' };
  const e = f.id ? S.emps.find(x => x.id === f.id && x.settlement) : null;
  if (f.id && !e) return { err: 'الحالة غير موجودة' };
  const rec = e || { id: uid(), docs: [] };
  const autoTotal = Math.round(wage * 1.3 / 10) * 10;
  const total = +f.total > 0 ? Math.round(+f.total) : autoTotal;
  Object.assign(rec, { name, wage, total, totalMode: total === autoTotal ? 'auto' : 'manual', start: f.start, end: f.end, inspDate: f.inspDate || '', cid: f.cid || (S.companies[0] && S.companies[0].id) || '', status: 'resigned', settlement: true, _u: Date.now() });
  if (!e) S.emps.push(rec);
  lg(e ? 'تعديل حالة تسوية مالية' : 'حالة تسوية مالية جديدة', name + ' — أجر ' + wage, rec.id);
  save();
  return { id: rec.id };
}
export function deleteSettlement(id) {
  const i = S.emps.findIndex(x => x.id === id && x.settlement);
  if (i < 0) return false;
  lg('حذف حالة تسوية مالية', S.emps[i].name, id);
  S.emps.splice(i, 1);
  save();
  return true;
}
