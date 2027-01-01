// الحزمة الذهبية — رسايل الهيئة (NOSI).
// تشغيل: node packages/aman-core/tests/nosi-golden.mjs
// (من جذر المستودع). خروج 0 = كل الفحوص خضراء، و1 = أي فحص أحمر.
// تتبع نمط wave3-run.mjs: check('N..: الوصف', الشرط، التفصيل).
// ملاحظة: هذا الملف مستقل بذاته؛ يُوصَل بعدّاء الحزمة الذهبية
// (desktop/tests/golden/) صباحاً إن كان هناك قائمة رئيسية.
import {
  parseNosiMessage, detectNosiStatus, parseCsNumber,
  classifyNosiMessage, previewNosiMessages, applyNosiMessages,
  inspectNosiMessage, ensureNosiStore, NOSI_STATUS,
} from '../src/nosi.js';
import { CFS } from '../src/rules.js';

let pass = 0;
let fail = 0;
const failed = [];
function check(id, cond, detail) {
  if (cond) { pass++; console.log(`ok   ${id}`); }
  else { fail++; failed.push(id); console.log(`FAIL ${id} :: ${detail || ''}`); }
}
const J = (v) => JSON.stringify(v);

// ---------- بيانات اختبار ----------
// مثالان حقيقيان من 2026-12-05 + حالات تركيبية.
function emps() {
  return [
    { id: 'e1', cid: 'c1', name: 'روان عطية خميس عبد الفضيل', status: 'active', reqIn: '18751993', reqInDate: '2026-12-03', inSt: 'بانتظار التأكيد', inDt: '' },
    { id: 'e2', cid: 'c1', name: 'عبد الله محمد احمد الامير', status: 'active', reqIn: '18119834', reqInDate: '2026-11-23', inSt: 'بانتظار التأكيد', inDt: '' },
    { id: 'e3', cid: 'c1', name: 'مثال مستقيل', status: 'resigned', reqOut: '19998888', reqOutDate: '2026-11-20', outSt: 'بانتظار التأكيد', outDt: '' },
    { id: 'e4', cid: 'c1', name: 'رقم طلب رقمي', status: 'active', reqIn: 17776666, reqInDate: '2026-12-01', inSt: 'بانتظار التأكيد', inDt: '' },
    { id: 'e5', cid: 'c1', name: 'مؤكد سابقاً', status: 'active', reqIn: '16665555', reqInDate: '2026-11-01', inSt: 'تم التأكيد', inDt: '2026-11-05' },
  ];
}
const M = {
  reviewRawan: 'CS-20261203-18751993 قيد المراجعة',
  addedAbdullah: 'CS-20261123-18119834 تم إضافة المؤمن عليه',
  completedResigned: 'CS-20261120-19998888 تم اكتمال الطلب',
  cancelled: 'CS-20261205-12345678 تم الغاء الطلب',
  unknown: 'CS-20261204-55556666 تم إضافة المؤمن عليه',
  noCs: 'رسالة عادية بلا رقم طلب',
  cancelledHamza: 'CS-20261201-17776666 تم إلغاء الطلب',
  addedRawanLater: 'CS-20261203-18751993 تم إضافة المؤمن عليه',
  noStatus: 'CS-20261202-14445555 نص بلا حالة معروفة',
};

// ---------- N1: تحليل رقم CS- وتاريخ الطلب ----------
{
  const p = parseCsNumber('CS-20261203-18751993 قيد المراجعة');
  check('N1a: رقم CS- يُستخرج مع تاريخ الطلب من الرقم نفسه', p && p.reqNo === '18751993' && p.reqDate === '2026-12-03' && p.cs === 'CS-20261203-18751993', J(p));
  check('N1b: بلا CS- يرجع null', parseCsNumber('رسالة بلا رقم') === null, '');
  check('N1c: تاريخ غير صالح يُرفض', parseCsNumber('CS-20261340-11111111 نص') === null, '');
  const p2 = parseNosiMessage(M.addedAbdullah);
  check('N1d: تحليل رسالة كاملة (إضافة)', p2.ok && p2.reqNo === '18119834' && p2.reqDate === '2026-11-23' && p2.status === NOSI_STATUS.added, J(p2));
  const p3 = parseNosiMessage(M.noCs);
  check('N1e: رسالة بلا CS- غير صالحة', p3.ok === false, J(p3));
}

// ---------- N2: كشف الحالة (مع اختلاف الهمزات) ----------
check('N2a: «تم إضافة المؤمن عليه»', detectNosiStatus(M.addedAbdullah) === NOSI_STATUS.added, '');
check('N2b: «تم اكتمال الطلب»', detectNosiStatus(M.completedResigned) === NOSI_STATUS.completed, '');
check('N2c: «قيد المراجعة»', detectNosiStatus(M.reviewRawan) === NOSI_STATUS.review, '');
check('N2d: «تم الغاء الطلب» (بلا همزة)', detectNosiStatus(M.cancelled) === NOSI_STATUS.cancelled, '');
check('N2e: «تم إلغاء الطلب» (بهمزة) — نفس النتيجة', detectNosiStatus(M.cancelledHamza) === NOSI_STATUS.cancelled, '');
check('N2f: بلا حالة معروفة يرجع فراغاً', detectNosiStatus(M.noStatus) === '', '');

// ---------- N3: التصنيف والمطابقة ----------
{
  const E = emps();
  const c1 = classifyNosiMessage(parseNosiMessage(M.reviewRawan), E);
  check('N3a: روان «قيد المراجعة» → بها مشكلة على inSt', c1.outcome === 'problem' && c1.empId === 'e1' && c1.field === 'inSt' && c1.to === CFS[2] && c1.from === 'بانتظار التأكيد', J(c1));
  const c2 = classifyNosiMessage(parseNosiMessage(M.addedAbdullah), E);
  check('N3b: عبد الله «تم إضافة» → تم التأكيد على inSt', c2.outcome === 'confirm' && c2.empId === 'e2' && c2.field === 'inSt' && c2.to === CFS[1], J(c2));
  const c3 = classifyNosiMessage(parseNosiMessage(M.completedResigned), E);
  check('N3c: مستقيل «تم اكتمال الطلب» → تم التأكيد على outSt', c3.outcome === 'confirm' && c3.empId === 'e3' && c3.field === 'outSt' && c3.kind === 'out', J(c3));
  const c4 = classifyNosiMessage(parseNosiMessage(M.cancelled), E);
  check('N3d: الملغي → كشف فقط بلا موظف', c4.outcome === 'cancelled' && !c4.empId && c4.reqNo === '12345678' && c4.reqDate === '2026-12-05', J(c4));
  const c5 = classifyNosiMessage(parseNosiMessage(M.unknown), E);
  check('N3e: غير الموجود → unknown مع تاريخ الطلب من الرسالة', c5.outcome === 'unknown' && c5.reqNo === '55556666' && c5.reqDate === '2026-12-04', J(c5));
  const c6 = classifyNosiMessage(parseNosiMessage(M.noStatus), E);
  check('N3f: حالة غير معروفة → skipped بلا تطبيق', c6.outcome === 'skipped', J(c6));
}

// ---------- N4: المعاينة (دفعة مختلطة) ----------
{
  const E = emps();
  const store = ensureNosiStore({});
  const msgs = [
    { text: M.reviewRawan, at: '2026-12-05T12:51:00' },
    { text: M.addedAbdullah, at: '2026-12-05T14:28:00' },
    { text: M.completedResigned, at: '2026-12-05T15:00:00' },
    { text: M.cancelled, at: '2026-12-05T15:30:00' },
    { text: M.unknown, at: '2026-12-05T16:00:00' },
    { text: M.noCs, at: '2026-12-05T16:30:00' },
  ];
  const pv = previewNosiMessages(E, msgs, store);
  check('N4a: المعاينة ناجحة وتعدّ الصح', pv.ok && pv.count === 3 && pv.confirmCount === 2 && pv.problemCount === 1, J({ count: pv.count, confirm: pv.confirmCount, problem: pv.problemCount }));
  check('N4b: الملغي وغير الموجود في الكشوف', pv.cancelledCount === 1 && pv.unknownCount === 1 && pv.cancelled[0].reqNo === '12345678' && pv.unknown[0].reqNo === '55556666', J({ c: pv.cancelled, u: pv.unknown }));
  check('N4c: تاريخ الطلب في الكشف من الرسالة (مش تاريخ الوصول)', pv.unknown[0].reqDate === '2026-12-04' && pv.cancelled[0].reqDate === '2026-12-05', J(pv.unknown[0]));
  check('N4d: الرسالة بلا CS- متخطَّاة', pv.skippedCount === 1, J(pv.skipped));
  check('N4e: المعاينة قراءة فقط (لم يتغير أي موظف)', E[0].inSt === 'بانتظار التأكيد' && E[1].inSt === 'بانتظار التأكيد', '');
}

// ---------- N5: التطبيق + الكشوف + سجل منع التكرار ----------
{
  const E = emps();
  const store = ensureNosiStore({});
  const msgs = [
    { text: M.reviewRawan, at: '2026-12-05T12:51:00' },
    { text: M.addedAbdullah, at: '2026-12-05T14:28:00' },
    { text: M.completedResigned, at: '2026-12-05T15:00:00' },
    { text: M.cancelled, at: '2026-12-05T15:30:00' },
    { text: M.unknown, at: '2026-12-05T16:00:00' },
  ];
  const r = applyNosiMessages(E, store, msgs, { today: '2026-12-05' });
  check('N5a: التطبيق ناجح ويعدّ المطبَّق', r.ok && r.applied === 3 && r.cancelled === 1 && r.unknown === 1, J(r));
  check('N5b: روان أصبحت «بها مشكلة» ومسح تاريخ التأكيد', E[0].inSt === 'بها مشكلة' && E[0].inDt === '', J(E[0]));
  check('N5c: عبد الله «تم التأكيد» مع تاريخ اليوم', E[1].inSt === 'تم التأكيد' && E[1].inDt === '2026-12-05', J(E[1]));
  check('N5d: المستقيل «تم التأكيد» على outSt', E[2].outSt === 'تم التأكيد' && E[2].outDt === '2026-12-05', J(E[2]));
  check('N5e: الكشوف بُنيت (ملغي + غير موجود)', store.cancelled.length === 1 && store.unknown.length === 1 && store.unknown[0].reqDate === '2026-12-04', J({ c: store.cancelled, u: store.unknown }));
  check('N5f: سجل المعالجة فيه 5 مفاتيح', store.processed.length === 5, J(store.processed.map((p) => p.key)));
  check('N5g: سجل العمليات «رسايل الهيئة» موجود', r.log && r.log.action === 'رسايل الهيئة' && /\[nosi\|/.test(r.log.detail), J(r.log));
  // إعادة تطبيق نفس الدفعة = مرفوضة (كلها سبق معالجتها).
  const r2 = applyNosiMessages(E, store, msgs, { today: '2026-12-05' });
  check('N5h: إعادة تطبيق نفس الدفعة مرفوضة (منع التكرار)', r2.ok === false, J(r2));
  check('N5i: إعادة التطبيق لم تغير الكشوف', store.cancelled.length === 1 && store.unknown.length === 1, '');
}

// ---------- N6: الأحدث يكسب (backfill مرتب من الأقدم للأحدث) ----------
{
  const E = emps();
  const store = ensureNosiStore({});
  const msgs = [
    { text: M.reviewRawan, at: '2026-12-05T12:51:00' },
    { text: M.addedRawanLater, at: '2026-12-05T18:00:00' },
  ];
  const r = applyNosiMessages(E, store, msgs, { today: '2026-12-05' });
  check('N6a: رسالتان لنفس الطلب بحالتين مختلفتين تُطبَّقان', r.ok && r.applied === 2, J(r));
  check('N6b: الأحدث يكسب — روان انتهت «تم التأكيد»', E[0].inSt === 'تم التأكيد' && E[0].inDt === '2026-12-05', J(E[0]));
}

// ---------- N7: قائمة الاختيار (نمط C16) + رقم طلب رقمي ----------
{
  const E = emps();
  const store = ensureNosiStore({});
  const msgs = [
    { text: M.reviewRawan, at: '2026-12-05T12:51:00' },
    { text: M.addedAbdullah, at: '2026-12-05T14:28:00' },
  ];
  // إلغاء اختيار روان — تُطبَّق عبد الله فقط.
  const r = applyNosiMessages(E, store, msgs, { today: '2026-12-05', selectedEmpIds: ['e2'] });
  check('N7a: قائمة الاختيار تُطبِّق المحدد فقط', r.ok && r.applied === 1 && E[1].inSt === 'تم التأكيد' && E[0].inSt === 'بانتظار التأكيد', J({ applied: r.applied, e0: E[0].inSt }));
  check('N7b: غير المحدد لا يُسجَّل في processed (قابل لإعادة المحاولة)', !store.processed.some((p) => p.reqNo === '18751993'), J(store.processed.map((p) => p.reqNo)));
  // رقم طلب مخزن كرقم (number) لا نص — يطابق.
  const c = classifyNosiMessage(parseNosiMessage('CS-20261201-17776666 تم إضافة المؤمن عليه'), emps());
  check('N7c: reqIn رقمي (number) يطابق نص CS-', c.outcome === 'confirm' && c.empId === 'e4', J(c));
  // قائمة اختيار فارغة تُرفض.
  const r2 = applyNosiMessages(emps(), ensureNosiStore({}), msgs, { today: '2026-12-05', selectedEmpIds: [] });
  check('N7d: قائمة اختيار فارغة تُرفض (لا تطبيق بلا تحديد)', r2.ok === false, J(r2));
}

// ---------- N8: فحص رسالة واحدة (خانة اللصق) ----------
{
  const E = emps();
  const store = ensureNosiStore({});
  const i1 = inspectNosiMessage(M.reviewRawan, E, store);
  check('N8a: فحص رسالة واحدة يصنفها', i1.ok && i1.outcome === 'problem' && i1.empId === 'e1', J(i1));
  const i2 = inspectNosiMessage('بلا رقم', E, store);
  check('N8b: فحص رسالة بلا CS- يرفض', i2.ok === false, J(i2));
  applyNosiMessages(E, store, [{ text: M.reviewRawan }], { today: '2026-12-05' });
  const i3 = inspectNosiMessage(M.reviewRawan, E, store);
  check('N8c: رسالة سبق معالجتها تظهر «سبق معالجتها»', i3.ok && i3.already === true, J(i3));
}

console.log(`\n${pass} passed, ${fail} failed${fail ? ` :: ${failed.join(', ')}` : ''}`);
process.exit(fail ? 1 : 0);
