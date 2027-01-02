<script setup>
// شاشة «تفتيش» — كل تفتيشة بطاقة بتاريخها ومفتشها وشركتها وعدد أسمائها
// وحالتها، وفتحها يفتح نافذتها بتبويبات: الأسماء / الطلبات / اتسجل موظف /
// لسه وواقف على إيه / السجل — وكلها بطاقات مش سطور (15.11.53).
// المنطق والكشوف في core/inspection.js، والتنظيف التلقائي ودمج المكرر في
// نواة aman-core (convert.js) عبر window.amanCore.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import * as I from './core/inspection.js';
import * as L from './core/lists.js';
import { host } from './core/host.js';
import { addNote } from './core/empform.js';

const ver = ref(0);
const bump = () => { ver.value++; };
const core = () => { try { return (typeof window !== 'undefined' && window.amanCore) || null; } catch (e) { return null; } };
// عند تحميل الشاشة وفتح أي تفتيشة: دمج ملفات الموظفين المكررة، وتنظيف
// أسماء التفتيش المسجلة موظفين أصلًا (تتشال من القائمة وتتسجل في سجل
// التفتيشة وتتثبت ملحوظتها في ملف الموظف) — آمن ومتكرر بلا أثر جانبي.
function runMaintenance(announce) {
  const c = core();
  if (!c) return;
  let changed = 0;
  try {
    if (typeof c.mergeDuplicateEmps === 'function') {
      const r = c.mergeDuplicateEmps(S);
      if (r.merged.length) { changed += r.merged.length; if (announce) toast('اتدمج ' + r.merged.length + ' ملف موظف مكرر في ملفه الأصلي بفتراته', 1); }
    }
    if (typeof c.cleanupInspRegistered === 'function') {
      const r = c.cleanupInspRegistered(S, { today: L.todayIso() });
      if (r.removed.length) { changed += r.removed.length; if (announce) toast('اتشال ' + r.removed.length + ' اسم مسجل موظف أصلًا من قوائم التفتيش واتسجل في سجل كل تفتيشة', 1); }
    }
  } catch (err) { console.error('[AmanUI] insp maintenance', err); }
  if (changed) { save(); bump(); }
}
const refresh = () => { runMaintenance(false); bump(); };
defineExpose({ refresh });
const data = computed(() => { const v = ver.value; return Object.assign({}, I.inspData(), { _v: v }); });
const cfg = computed(() => data.value.cfg);
const comps = computed(() => { ver.value; return S.companies || []; });
const cname = (id) => { const c = comps.value.find((x) => x.id === id); return c ? c.name : '—'; };
const num = (n) => fm(n);
const commit = (msg) => { save(); bump(); if (msg) toast(msg, 1); };
const log = (ins, text) => { ins.log = ins.log || []; ins.log.unshift({ date: L.todayIso(), text }); };
const longDate = (iso) => I.dmy(iso);

// إحصاءات التفتيشة الواحدة لبطاقتها وتبويباتها
function stats(x) {
  const names = x.names || [];
  const regIds = new Set((x.nameReg || []).filter((r) => r.empId).map((r) => r.id));
  const registered = regIds.size + names.filter((n) => n.empId && !regIds.has(n.id)).length;
  const remaining = I.openNames(x).length;
  const disputed = names.filter((n) => n.state === 'مناقضة').length;
  const submitted = names.filter((n) => n.reqNo || n.reqDate || n.state === 'اتقدم الطلب' || n.state === 'تم التأكيد').length + registered;
  const total = names.length + (x.nameReg || []).filter((r) => !names.some((n) => n.id === r.id)).length;
  const done = total - remaining;
  return { total, registered, remaining, disputed, submitted, pct: total ? Math.round((done / total) * 100) : 100 };
}
const stateTag = (x) => x.closed ? 'a' : (stats(x).remaining && I.daysLeft(x) <= cfg.value.warnDays ? 'r' : 'w');

// مؤشرات عامة
const open = computed(() => data.value.list.filter((x) => !x.closed));
const kpis = computed(() => ({
  all: data.value.list.length,
  names: open.value.reduce((a, x) => a + stats(x).remaining, 0),
  registered: data.value.list.reduce((a, x) => a + stats(x).registered, 0),
  disputed: open.value.reduce((a, x) => a + stats(x).disputed, 0),
}));

// تفتيش جديد
const f = ref({ cid: '', date: L.todayIso(), inspector: '' });
function create() {
  if (!f.value.cid) return toast('اختر الشركة');
  if (!f.value.date) return toast('اكتب تاريخ التفتيش');
  const ins = I.newInspection(f.value.cid, f.value.date, f.value.inspector.trim(), cfg.value);
  data.value.list.unshift(ins);
  lg('تفتيش جديد', cname(ins.cid) + ' — ' + I.dmy(ins.date));
  commit('اتفتحت التفتيشة واتجهزت كشوفها');
  openInsp(ins, 'names');
}

// بحث وفلاتر وبطاقات التفتيشات
const q = ref(''), fState = ref(''), fComp = ref(''), sortBy = ref('date');
const rows = computed(() => data.value.list
  .filter((x) => (!fState.value || x.state === fState.value) && (!fComp.value || x.cid === fComp.value)
    && (!q.value || L.normAr(cname(x.cid) + ' ' + x.inspector + ' ' + (x.names || []).map((n) => n.name).join(' ')).includes(L.normAr(q.value))))
  .slice().sort((a, b) => sortBy.value === 'deadline' ? String(a.deadline).localeCompare(b.deadline) : String(b.date).localeCompare(a.date)));

// نافذة التفتيشة وتبويباتها — لا تُغلق بالضغط خارجها
const selId = ref('');
const tab = ref('names');
const sel = computed(() => data.value.list.find((x) => x.id === selId.value) || null);
const TABS = [
  { k: 'names', l: 'الأسماء' },
  { k: 'reqs', l: 'الطلبات' },
  { k: 'registered', l: 'اتسجل موظف' },
  { k: 'remaining', l: 'لسه وواقف على إيه' },
  { k: 'log', l: 'السجل' },
];
function openInsp(x, t) { runMaintenance(true); selId.value = x.id; tab.value = t || 'names'; pickedNames.value = []; openCards.value = []; }
function closeWin() { selId.value = ''; }
function onEsc(e) { if (e.key === 'Escape' && selId.value) closeWin(); }
onMounted(() => { runMaintenance(true); window.addEventListener('keydown', onEsc); });
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc));
const prevDay = computed(() => sel.value ? I.addDays(sel.value.date, -1) : '');
const attCount = (d) => sel.value ? I.attendanceRows(sel.value, S.emps, d, cfg.value).length : 0;
const wage = computed(() => sel.value ? I.wageRows(sel.value, S.emps, cfg.value) : []);
const treasury = computed(() => I.treasuryTotal(wage.value));
const tabCount = (k) => {
  if (!sel.value) return 0;
  const st = stats(sel.value);
  return { names: st.total, reqs: st.submitted, registered: st.registered, remaining: st.remaining, log: I.nameRegister(sel.value).length }[k] || 0;
};
// تبويب الطلبات: اللي اتقدم له طلب واللي لسه
const reqNames = computed(() => (sel.value ? sel.value.names.filter((n) => n.reqNo || n.reqDate || n.state === 'اتقدم الطلب' || n.state === 'تم التأكيد') : []));
// تبويب اتسجل موظف: بطاقات من سجل الأسماء مربوطة بملفاتهم
const regCards = computed(() => {
  if (!sel.value) return [];
  return I.nameRegister(sel.value).filter((r) => r.empId).map((r) => {
    const emp = (S.emps || []).find((e) => e.id === r.empId) || null;
    const note = emp ? (emp.notes || []).find((n) => n.pin && /بتفتيش/.test(n.text)) : null;
    return { ...r, emp, note: note ? note.text : '' };
  });
});
// تبويب لسه: الأسماء المفتوحة وسبب وقوف كل واحد
const remainNames = computed(() => (sel.value ? I.openNames(sel.value) : []));
function blocker(n) {
  if (n.state === 'مناقضة') return 'مناقضة مفتوحة مع المفتش' + (n.reason ? ': ' + n.reason : '');
  if (n.state === 'متعطل') return 'متعطل' + (n.reason ? ': ' + n.reason : '');
  if (n.reqNo || n.reqDate) return 'طلب دخول اتقدم' + (n.reqNo ? ' رقم ' + n.reqNo : '') + (n.reqDate ? ' بتاريخ ' + I.dmy(n.reqDate) : '') + ' — بانتظار تأكيد الهيئة';
  if (n.state === 'اتقدم الطلب') return 'اتقدم الطلب — بانتظار تأكيد الهيئة';
  return 'لسه ما اتقدمش — واقف على تسجيل موظف جديد' + (n.reason ? ' (' + n.reason + ')' : '');
}
function openEmpFile(id) { if (host.openEmpFile) host.openEmpFile(id); else toast('ملف الموظف مش جاهز دلوقتي'); }

// التنقل بـ Enter من خانة للي بعدها داخل نفس مجموعة الخانات
function enterNext(e) {
  const box = e.currentTarget;
  const els = [...box.querySelectorAll('input,select,button')].filter((x) => !x.disabled && x.offsetParent !== null);
  const i = els.indexOf(e.target);
  if (i < 0) return;
  e.preventDefault();
  const nx = els[i + 1];
  if (nx && nx.tagName === 'BUTTON') nx.click();
  else if (nx) { nx.focus(); if (nx.select) nx.select(); }
  else e.target.blur();
}
// أسماء المفتش
const newName = ref({ name: '', dept: '', nid: '', wage: '' });
const pickedNames = ref([]);
const openCards = ref([]);
const toggleCard = (id) => { openCards.value = openCards.value.includes(id) ? openCards.value.filter((x) => x !== id) : [...openCards.value, id]; };
const sharedReq = ref({ date: '', officer: '' });
function addName() {
  if (!sel.value || !newName.value.name.trim()) return toast('اكتب الاسم');
  sel.value.names.push({ id: I.uid('nm'), name: newName.value.name.trim(), dept: newName.value.dept.trim(), nid: L.digits(newName.value.nid), wage: +newName.value.wage || 0, state: cfg.value.nameStates[0], reqNo: '', reqDate: '', officer: '', insno: '', startDate: '', reason: '', note: '', empId: '', settle: null });
  log(sel.value, 'اتضاف اسم من المفتش: ' + newName.value.name.trim());
  newName.value = { name: '', dept: '', nid: '', wage: '' };
  commit('اتضاف الاسم لكشف الحضور والمتابعة');
  document.getElementById('inspNewName')?.focus();
}
function setNameState(ins, n, state) {
  n.state = state;
  log(ins, n.name + ' ← ' + state + (n.reason ? ' (' + n.reason + ')' : ''));
  commit(state === 'مناقضة' ? 'اتعلم قصاد الاسم بالأحمر — مناقضة هتعطل دخوله' : '');
}
// فحص تكرار قبل التحويل: الرقم القومي/التأميني لا يتكرران في ملفين،
// والتطابق (نشط أو مستقيل) يفتح الملف الأصلي — للمستقيل كفترة جديدة.
// لو الرقمين بيطابقوا موظفين مختلفين فده تعارض يتراجع يدويًا.
function findExisting(n) {
  const c = core();
  if (c && typeof c.findEmpByNumbers === 'function') return c.findEmpByNumbers(S.emps || [], n.nid, n.insno, '');
  const nid = L.digits(n.nid), insno = L.digits(n.insno);
  const list = (S.emps || []).filter((e) => !e.settlement);
  const byNid = nid.length === 14 ? list.find((e) => L.digits(e.nid) === nid) : null;
  const byIns = insno.length >= 4 ? list.find((e) => L.digits(e.insno) === insno) : null;
  if (byNid && byIns && byNid.id !== byIns.id) return { emp: null, conflict: true };
  return { emp: byNid || byIns || null, conflict: false };
}
function openConvert(ins, n, next) {
  const dmy = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  const prefill = { cid: ins.cid, name: n.name, nid: n.nid || '', insno: n.insno || '', job: n.dept || '', wage: n.wage || '', start: dmy(n.startDate || n.reqDate || ins.date), reqIn: n.reqNo || '', reqInDate: dmy(n.reqDate), reqInOfficer: n.officer || '' };
  if (!host.openEmpForm) return toast('شاشة الموظف مش جاهزة دلوقتي');
  const found = findExisting(n);
  if (found.conflict) { toast('الرقم القومي والتأميني بيطابقوا موظفين مختلفين — راجع البيانات قبل التحويل'); if (next) setTimeout(next, 350); return; }
  const existing = found.emp;
  // موجود أصلًا: نفتح ملفه هو (النشط تتعبى خاناته الفاضية بس، والمستقيل
  // فترة جديدة في نفس الملف) ونربط الاسم بيه بدل إنشاء مكرر.
  host.openEmpForm(existing ? existing.id : '', { prefill, inspConv: true, onSaved: (emp) => {
    if (!emp) return;
    if (!existing) emp.inSt = 'تم التأكيد';
    emp.inspMark = { inspId: ins.id, date: ins.date, inspector: ins.inspector || '', comp: cname(ins.cid), convDate: L.todayIso() };
    // ملحوظة مثبتة في ملف الموظف يعرف منها إنه دخل تأمينات بتفتيشة، بتاريخها واسم المفتش
    const noteTxt = 'دخل تأمينات بتفتيشة بتاريخ ' + I.dmy(ins.date) + (ins.inspector ? '، المفتش ' + ins.inspector : '') + ' — ' + cname(ins.cid) + '، واتحول لموظف بتاريخ ' + I.dmy(L.todayIso()) + '.';
    if (!(emp.notes || []).some((x) => x.text === noteTxt)) addNote(emp, noteTxt, true);
    ins.names = ins.names.filter((x) => x.id !== n.id);
    pickedNames.value = pickedNames.value.filter((id) => id !== n.id);
    I.recordNameFate(ins, n, existing ? 'اتسجل موظف في ملفه الأصلي واتشال من الأسماء' : 'تم التأكيد واتحول لموظف', emp.id);
    log(ins, (existing ? n.name + ' اتسجل في ملف الموظف الأصلي واتشال من أسماء التفتيش' : n.name + ' اتأكد دخوله واتحول لموظف متعلّم دخل بتفتيش')
      + ' — تفتيشة ' + I.dmy(ins.date) + (ins.inspector ? '، المفتش ' + ins.inspector : ''));
    lg('دخول موظف من تفتيش', n.name + ' — ' + cname(ins.cid), emp.id);
    commit(existing ? 'اتسجل في الملف الأصلي واتشال من أسماء التفتيش' : 'اتحول لموظف واتشال من أسماء التفتيش');
    if (next) setTimeout(next, 350);
  } });
}
const confirmDelName = ref('');
function delName(ins, n) {
  if (confirmDelName.value !== n.id) { confirmDelName.value = n.id; return; }
  ins.names = ins.names.filter((x) => x.id !== n.id);
  pickedNames.value = pickedNames.value.filter((id) => id !== n.id);
  I.recordNameFate(ins, n, 'اتحذف من التفتيش');
  confirmDelName.value = '';
  log(ins, 'اتحذف اسم من التفتيش: ' + n.name);
  commit('اتحذف الاسم من التفتيش');
}
function confirmName(ins, n) {
  if (n.empId) return toast('الاسم ده اتحول لموظف قبل كده');
  openConvert(ins, n);
}
function convertPicked(ins) {
  const queue = ins.names.filter((n) => pickedNames.value.includes(n.id) && !n.empId);
  if (!queue.length) return toast('علّم على اسم واحد على الأقل');
  const step = (i) => { if (i < queue.length) openConvert(ins, queue[i], () => step(i + 1)); };
  step(0);
}
function applyShared(ins) {
  let c = 0;
  ins.names.forEach((n) => {
    if (pickedNames.value.length && !pickedNames.value.includes(n.id)) return;
    if (sharedReq.value.date && !n.reqDate) { n.reqDate = sharedReq.value.date; c++; }
    if (sharedReq.value.officer && !n.officer) { n.officer = sharedReq.value.officer; c++; }
  });
  commit(c ? 'اتعبى تاريخ الطلب وموظف التأمينات في الخانات الفاضية' : 'مفيش خانات فاضية تتعبى');
}
function settleName(ins, n) {
  n.settle = n.settle || { req1: '', req1Date: '', req6: '', req6Date: '', officer: '', amount: n.wage || 0, note: '' };
  n.state = 'تسوية مالية';
  I.recordNameFate(ins, n, 'اتقفل بتسوية مالية');
  log(ins, n.name + ' اتقفل بتسوية مالية (استمارة 1 + 6)');
  commit('اتسجلت التسوية المالية — الاسم مش هيتحول لموظف مؤمن عليه');
}

// بنود إضافية ومتابعة وإنهاء
const newItem = ref({ title: '', due: '' });
function addItem() {
  if (!sel.value || !newItem.value.title.trim()) return toast('اكتب البند');
  sel.value.items.push({ id: I.uid('it'), title: newItem.value.title.trim(), due: newItem.value.due, done: '', note: '' });
  log(sel.value, 'بند جديد: ' + newItem.value.title.trim());
  newItem.value = { title: '', due: '' };
  commit('اتضاف البند');
}
function setState(ins, state) { ins.state = state; log(ins, 'الحالة ← ' + state); commit(); }
const closeNote = ref('');
function closeInsp(ins) {
  if (!I.canClose(ins) && !closeNote.value.trim()) return toast('لسه فيه أسماء أو بنود مفتوحة — اقفل بملاحظة لو عايز تقفلها بنفسك');
  ins.closed = L.todayIso(); ins.closeNote = closeNote.value.trim(); ins.state = cfg.value.inspStates[cfg.value.inspStates.length - 1] || 'منتهية';
  log(ins, 'اتقفلت التفتيشة' + (ins.closeNote ? ': ' + ins.closeNote : ''));
  lg('إنهاء تفتيش', cname(ins.cid) + ' — ' + I.dmy(ins.date));
  closeNote.value = '';
  commit('اتقفلت التفتيشة وفضلت في السجل بكل ملاحظاتها');
}
const confirmDel = ref('');
function delInsp(ins) {
  if (confirmDel.value !== ins.id) { confirmDel.value = ins.id; return; }
  data.value.list = data.value.list.filter((x) => x.id !== ins.id);
  confirmDel.value = ''; closeWin();
  commit('اتحذفت التفتيشة');
}
function exportOpen() {
  const list = open.value.map((x) => [cname(x.cid), x.date, x.inspector, x.state, x.deadline, I.daysLeft(x), I.openNames(x).length, (x.items || []).filter((i) => !i.done).length]);
  L.exportXlsx('تفتيشات مفتوحة', ['الشركة', 'تاريخ التفتيش', 'المفتش', 'الحالة', 'المهلة', 'باقي أيام', 'أسماء مفتوحة', 'بنود مفتوحة'], list, 'تقرير بالمفتوح');
}

// محرر بصري: يُحفظ في البيانات بلا كود وبلا بناء جديد
const showEditor = ref(false);
const ed = ref(null);
function openEditor() { ed.value = JSON.parse(JSON.stringify(cfg.value)); showEditor.value = true; }
function saveEditor() {
  data.value.cfg = ed.value;
  lg('تعديل محرر التفتيش البصري', '');
  showEditor.value = false;
  commit('اتحفظت تعديلات المحرر البصري في البيانات');
}
const lines = (arr) => (arr || []).join('\n');
const setLines = (obj, key, v) => { obj[key] = v.split('\n').map((s) => s.trim()).filter(Boolean); };
</script>

<template>
  <div>
    <div class="grid k4">
      <div class="card kpi"><div><b>{{ kpis.all }}</b><span>تفتيشات</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.names }}</b><span>اسم لسه ما اتسجلش</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.registered }}</b><span>اتسجلوا موظفين</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.disputed }}</b><span>مناقضة مفتوحة</span></div></div>
    </div>
    <p class="mut mt">كل تفتيشة بطاقة لوحدها بتاريخها ومفتشها وشركتها، والضغط على «فتح» يفتح نافذتها بتبويباتها.</p>

    <div class="card mt">
      <h3>تفتيش جديد</h3>
      <p class="mut">اختار الشركة وتاريخ التفتيش، والنظام يجهز كشف حضور يوم التفتيش واليوم اللي قبله، وكشف أجور يناير، وكشف الخزينة — بلوجو إيطاليانو وبنفس تصميم كشوفك.</p>
      <div class="ef-g">
        <div class="ef-f"><label>الشركة</label>
          <select v-model="f.cid" class="p-inputtext p-component ef-in"><option value="">— اختر —</option>
            <option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></div>
        <div class="ef-f"><label>تاريخ التفتيش</label><input v-model="f.date" type="date" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>اسم المفتش</label><input v-model="f.inspector" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn" @click="create">+ تفتيشة جديدة</button></div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
        <button type="button" class="btn s sm" @click="openEditor">المحرر البصري</button>
        <button type="button" class="btn s sm" @click="exportOpen">تقرير بالمفتوح Excel</button>
      </div>
    </div>

    <div v-if="showEditor && ed" class="card mt">
      <h3>المحرر البصري لشاشة التفتيش</h3>
      <p class="mut">عدّل الحالات والبنود والأعمدة والمهلة بأزرار وخانات، وبتتحفظ في البيانات على طول — من غير أكواد ولا بناء من جديد.</p>
      <div class="ef-g">
        <div class="ef-f"><label>المهلة بالأيام (حوالي 3 أسابيع)</label><input v-model.number="ed.deadlineDays" type="number" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>تنبيه قبل انتهاء المهلة بكام يوم</label><input v-model.number="ed.warnDays" type="number" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>رقم الحضور التلقائي</label><input v-model="ed.inTime" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>رقم الانصراف التلقائي</label><input v-model="ed.outTime" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>نسبة البدلات %</label><input v-model.number="ed.allowancePct" type="number" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>خانة التوقيع في آخر الكشف</label><input v-model="ed.managerTitle" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>حالات الأسماء (سطر لكل حالة)</label><textarea :value="lines(ed.nameStates)" rows="6" class="p-inputtext p-component ef-in" @input="setLines(ed, 'nameStates', $event.target.value)"></textarea></div>
        <div class="ef-f"><label>حالات التفتيشة (سطر لكل حالة)</label><textarea :value="lines(ed.inspStates)" rows="5" class="p-inputtext p-component ef-in" @input="setLines(ed, 'inspStates', $event.target.value)"></textarea></div>
        <div class="ef-f"><label>البنود المعتادة (سطر لكل بند)</label><textarea :value="lines(ed.items)" rows="4" class="p-inputtext p-component ef-in" @input="setLines(ed, 'items', $event.target.value)"></textarea></div>
        <div class="ef-f"><label>أعمدة كشف الحضور (سطر لكل عمود)</label><textarea :value="lines(ed.cols.att)" rows="6" class="p-inputtext p-component ef-in" @input="setLines(ed.cols, 'att', $event.target.value)"></textarea></div>
        <div class="ef-f"><label>أعمدة كشف الأجور (سطر لكل عمود)</label><textarea :value="lines(ed.cols.wage)" rows="7" class="p-inputtext p-component ef-in" @input="setLines(ed.cols, 'wage', $event.target.value)"></textarea></div>
      </div>
      <div style="display:flex;gap:6px;margin-top:10px">
        <button type="button" class="btn" @click="saveEditor">حفظ المحرر البصري</button>
        <button type="button" class="btn s" @click="showEditor = false">إلغاء</button>
      </div>
    </div>

    <div class="card mt">
      <h3>سجل التفتيشات</h3>
      <div class="ef-g">
        <div class="ef-f"><label>بحث</label><input v-model="q" class="p-inputtext p-component ef-in" placeholder="شركة أو مفتش أو اسم" /></div>
        <div class="ef-f"><label>الحالة</label><select v-model="fState" class="p-inputtext p-component ef-in"><option value="">الكل</option>
          <option v-for="s in cfg.inspStates" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="ef-f"><label>الشركة</label><select v-model="fComp" class="p-inputtext p-component ef-in"><option value="">الكل</option>
          <option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></div>
        <div class="ef-f"><label>الترتيب</label><select v-model="sortBy" class="p-inputtext p-component ef-in">
          <option value="date">الأحدث أولًا</option><option value="deadline">الأقرب مهلة</option></select></div>
      </div>
      <p v-if="!rows.length" class="mut">لا توجد تفتيشات هنا.</p>
      <div class="insp-cards">
        <div v-for="x in rows" :key="x.id" class="insp-card">
          <div class="insp-card-h">
            <b>تفتيشة {{ longDate(x.date) }}</b>
            <span class="tag" :class="stateTag(x)">{{ x.closed ? 'مقفولة' : x.state }}</span>
          </div>
          <div class="mut">المفتش: <b>{{ x.inspector || '—' }}</b> · الشركة: <b>{{ cname(x.cid) }}</b></div>
          <div class="mut">إيطاليانو HT للملابس الجاهزة</div>
          <div class="insp-nums">
            <div><b>{{ stats(x).total }}</b><span>الأسماء</span></div>
            <div><b class="ok">{{ stats(x).registered }}</b><span>اتسجل موظف</span></div>
            <div><b class="warn">{{ stats(x).remaining }}</b><span>لسه</span></div>
            <div><b class="bad">{{ stats(x).disputed }}</b><span>مناقضة</span></div>
          </div>
          <div class="insp-bar"><i :style="'width:' + stats(x).pct + '%'"></i></div>
          <div class="insp-card-f">
            <span class="mut">اكتمل {{ stats(x).pct }}٪<template v-if="!x.closed"> · المهلة {{ I.dmy(x.deadline) }} · باقي {{ I.daysLeft(x) }} يوم</template></span>
            <button type="button" class="btn" @click="openInsp(x)">فتح</button>
          </div>
          <span v-if="!x.closed && I.daysLeft(x) <= cfg.warnDays" class="tag r">المهلة قربت تخلص</span>
        </div>
      </div>
    </div>

    <!-- نافذة التفتيشة بتبويباتها -->
    <Teleport to="body">
      <div v-if="sel" class="insp-ov">
        <div class="insp-win" role="dialog" aria-modal="true" :aria-label="'تفتيشة ' + longDate(sel.date)">
          <div class="insp-win-h">
            <div>
              <h3 style="margin:0">تفتيشة {{ longDate(sel.date) }}</h3>
              <div class="mut">المفتش: <b>{{ sel.inspector || '—' }}</b> · الشركة: <b>{{ cname(sel.cid) }}</b> · إيطاليانو HT للملابس الجاهزة
                <span class="tag" :class="stateTag(sel)">{{ sel.closed ? 'مقفولة' : sel.state }}</span>
              </div>
            </div>
            <button type="button" class="btn s sm" aria-label="إغلاق" @click="closeWin">×</button>
          </div>

          <div class="insp-tabs" role="tablist">
            <button v-for="t in TABS" :key="t.k" type="button" role="tab" :aria-selected="tab === t.k"
              class="insp-tab" :class="{ on: tab === t.k }" @click="tab = t.k">
              {{ t.l }} <b>{{ tabCount(t.k) }}</b>
            </button>
          </div>

          <div class="grid k4">
            <button type="button" class="card kpi insp-kpi" :class="{ on: tab === 'names' }" @click="tab = 'names'"><div><b>{{ stats(sel).total }}</b><span>كل الأسماء</span></div></button>
            <button type="button" class="card kpi insp-kpi" :class="{ on: tab === 'registered' }" @click="tab = 'registered'"><div><b>{{ stats(sel).registered }}</b><span>اتسجلوا موظفين</span></div></button>
            <button type="button" class="card kpi insp-kpi" :class="{ on: tab === 'remaining' }" @click="tab = 'remaining'"><div><b>{{ stats(sel).remaining }}</b><span>لسه ما اتسجلوش</span></div></button>
            <button type="button" class="card kpi insp-kpi" :class="{ on: tab === 'remaining' && stats(sel).disputed }" @click="tab = 'remaining'"><div><b>{{ stats(sel).disputed }}</b><span>مناقضة</span></div></button>
          </div>

          <!-- تبويب الأسماء -->
          <div v-if="tab === 'names'">
            <div class="insp-card mt">
              <h4>إضافة اسم أخده المفتش</h4>
              <div class="ef-g" @keydown.enter="enterNext">
                <div class="ef-f"><label>الاسم</label><input id="inspNewName" v-model="newName.name" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>القسم / الوظيفة</label><input v-model="newName.dept" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>الرقم القومي</label><input v-model="newName.nid" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>الأجر</label><input v-model="newName.wage" type="number" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn" @click="addName">إضافة الاسم</button></div>
              </div>
              <div v-if="sel.names.length" class="ef-g" @keydown.enter="enterNext">
                <div class="ef-f"><label>تاريخ طلب مشترك</label><input v-model="sharedReq.date" type="date" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>موظف تأمينات مشترك</label><input v-model="sharedReq.officer" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn s" @click="applyShared(sel)">تعبئة الفاضي بس</button></div>
                <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn" :disabled="!pickedNames.length" @click="convertPicked(sel)">تحويل المحددين ({{ pickedNames.length }}) واحد ورا التاني</button></div>
              </div>
            </div>
            <p v-if="!sel.names.length" class="mut mt">لسه مفيش أسماء في القائمة — اللي اتسجلوا موظفين في تبويب «اتسجل موظف».</p>
            <div class="insp-cards">
              <div v-for="n in sel.names" :key="n.id" class="insp-card" :class="{ disputed: n.state === 'مناقضة' }">
                <div class="insp-card-h">
                  <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" :value="n.id" v-model="pickedNames" /><b>{{ n.name }}</b></label>
                  <span class="tag" :class="n.state === 'تم التأكيد' ? 'a' : (n.state === 'متعطل' || n.state === 'مناقضة') ? 'r' : 'w'">{{ n.state === 'مناقضة' ? '● مناقضة' : n.state }}</span>
                </div>
                <div class="mut">{{ n.dept || '—' }} — {{ cname(sel.cid) }}</div>
                <div class="mut">{{ blocker(n) }}</div>
                <span v-if="findExisting(n).emp" class="tag a">مسجل موظف أصلًا في {{ cname(findExisting(n).emp.cid) }} — التحويل هيفتح ملفه الأصلي</span>
                <span v-else-if="findExisting(n).conflict" class="tag r">الرقم القومي والتأميني لموظفين مختلفين</span>
                <div class="insp-card-f"><span></span>
                  <button type="button" class="btn s sm" :aria-expanded="openCards.includes(n.id)" @click="toggleCard(n.id)">{{ openCards.includes(n.id) ? 'إغلاق البطاقة' : 'فتح البطاقة' }}</button>
                </div>
                <template v-if="openCards.includes(n.id)">
                <div class="ef-g" style="margin-top:8px" @keydown.enter="enterNext">
                  <div class="ef-f"><label>الاسم</label><input v-model="n.name" class="p-inputtext p-component ef-in" @change="commit('اتعدل الاسم')" /></div>
                  <div class="ef-f"><label>القسم / الوظيفة</label><input v-model="n.dept" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>الرقم القومي</label><input v-model="n.nid" class="p-inputtext p-component ef-in" @change="commit('اتعدل الرقم القومي')" /></div>
                  <div class="ef-f"><label>الأجر</label><input v-model.number="n.wage" type="number" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>حالة الاسم</label>
                    <select :value="n.state" class="p-inputtext p-component ef-in" @change="setNameState(sel, n, $event.target.value)">
                      <option v-for="s in cfg.nameStates" :key="s" :value="s">{{ s }}</option></select></div>
                  <div class="ef-f"><label>رقم الطلب</label><input v-model="n.reqNo" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>تاريخ الطلب</label><input v-model="n.reqDate" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>موظف التأمينات اللي قدمت عنده</label><input v-model="n.officer" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>الرقم التأميني</label><input v-model="n.insno" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>تاريخ الاشتراك</label><input v-model="n.startDate" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>سبب التعطيل / المشكلة</label><input v-model="n.reason" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>ملاحظة</label><input v-model="n.note" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
                  <button type="button" class="btn sm" :disabled="!!n.empId" @click="confirmName(sel, n)">تم التأكيد — تحويل لموظف</button>
                  <button type="button" class="btn s sm" @click="settleName(sel, n)">تسوية مالية (استمارة 1 + 6)</button>
                  <button type="button" class="btn s sm d" @click="delName(sel, n)">{{ confirmDelName === n.id ? 'تأكيد حذف الاسم' : 'حذف الاسم' }}</button>
                </div>
                <div v-if="n.settle" class="ef-g" style="margin-top:8px" @keydown.enter="enterNext">
                  <div class="ef-f"><label>رقم طلب استمارة 1</label><input v-model="n.settle.req1" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>تاريخ استمارة 1</label><input v-model="n.settle.req1Date" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>رقم طلب استمارة 6</label><input v-model="n.settle.req6" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>تاريخ استمارة 6</label><input v-model="n.settle.req6Date" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>موظف التأمينات</label><input v-model="n.settle.officer" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f"><label>قيمة الشهر المدفوع</label><input v-model.number="n.settle.amount" type="number" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                  <div class="ef-f full"><label>ملاحظة الظرف الخاص</label><input v-model="n.settle.note" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                </div>
                </template>
              </div>
            </div>
          </div>

          <!-- تبويب الطلبات -->
          <div v-else-if="tab === 'reqs'">
            <p class="mut mt">اتقدم {{ stats(sel).submitted }} طلب · لسه {{ Math.max(stats(sel).total - stats(sel).submitted, 0) }}</p>
            <p v-if="!reqNames.length" class="mut">لسه مفيش طلبات اتقدمت من التفتيشة دي.</p>
            <div class="insp-cards">
              <div v-for="n in reqNames" :key="n.id" class="insp-card">
                <div class="insp-card-h"><b>{{ n.name }}</b><span class="tag w">بانتظار التأكيد</span></div>
                <div class="mut">{{ n.dept || '—' }} — {{ cname(sel.cid) }}</div>
                <div class="mut">طلب دخول<template v-if="n.reqNo"> رقم {{ n.reqNo }}</template><template v-if="n.reqDate"> · {{ I.dmy(n.reqDate) }}</template><template v-if="n.officer"> · عند {{ n.officer }}</template></div>
                <div class="insp-card-f"><span></span><button type="button" class="btn s sm" @click="tab = 'names'">متابعة الطلب</button></div>
              </div>
              <div v-for="r in regCards" :key="'rq' + r.id" class="insp-card">
                <div class="insp-card-h"><b>{{ r.name }}</b><span class="tag a">اتأكد واتسجل موظف</span></div>
                <div class="mut">{{ r.state }}<template v-if="r.date"> · {{ I.dmy(r.date) }}</template></div>
                <div class="insp-card-f"><span></span><button type="button" class="btn s sm" @click="openEmpFile(r.empId)">فتح الملف</button></div>
              </div>
            </div>
          </div>

          <!-- تبويب اتسجل موظف -->
          <div v-else-if="tab === 'registered'">
            <p v-if="!regCards.length" class="mut mt">لسه محدش من التفتيشة دي اتسجل موظف.</p>
            <div class="insp-cards">
              <div v-for="r in regCards" :key="r.id" class="insp-card">
                <div class="insp-card-h"><b>{{ r.name }}</b><span class="tag a">اتسجل موظف</span></div>
                <div class="mut">{{ r.state }}<template v-if="r.date"> · {{ I.dmy(r.date) }}</template></div>
                <div v-if="r.note" class="insp-pin">📌 {{ r.note }}</div>
                <div v-else class="insp-pin">📌 داخل بتفتيش {{ longDate(sel.date) }}<template v-if="sel.inspector"> — المفتش {{ sel.inspector }}</template></div>
                <div class="insp-card-f"><span class="mut">{{ r.emp ? cname(r.emp.cid) : '' }}</span>
                  <button type="button" class="btn s sm" @click="openEmpFile(r.empId)">فتح الملف</button></div>
              </div>
            </div>
          </div>

          <!-- تبويب لسه وواقف على إيه -->
          <div v-else-if="tab === 'remaining'">
            <p v-if="!remainNames.length" class="mut mt">مفيش أسماء لسه — كل اللي في التفتيشة اتقفل.</p>
            <div class="insp-cards">
              <div v-for="n in remainNames" :key="n.id" class="insp-card" :class="{ disputed: n.state === 'مناقضة' }">
                <div class="insp-card-h"><b>{{ n.name }}</b>
                  <span class="tag" :class="n.state === 'مناقضة' || n.state === 'متعطل' ? 'r' : 'w'">{{ n.state === 'مناقضة' ? '● مناقضة' : n.state }}</span></div>
                <div class="mut">{{ n.dept || '—' }} — {{ cname(sel.cid) }}</div>
                <div class="mut">واقف على: {{ blocker(n) }}</div>
                <div class="insp-card-f"><span></span>
                  <button v-if="n.state === 'مناقضة'" type="button" class="btn s sm" @click="tab = 'names'">فتح المناقضة</button>
                  <button v-else type="button" class="btn sm" @click="confirmName(sel, n)">تحويل لموظف</button>
                </div>
              </div>
            </div>
            <h4 class="mt">بنود طلبها المفتش</h4>
            <div class="insp-card">
              <div class="ef-g">
                <div class="ef-f"><label>بند جديد</label><input v-model="newItem.title" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>مهلة البند</label><input v-model="newItem.due" type="date" class="p-inputtext p-component ef-in" /></div>
                <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn s" @click="addItem">إضافة بند</button></div>
              </div>
            </div>
            <div class="insp-cards">
              <div v-for="it in sel.items" :key="it.id" class="insp-card">
                <div class="insp-card-h"><b>{{ it.title }}</b>
                  <span v-if="it.done" class="tag a">اتسلم {{ I.dmy(it.done) }}</span>
                  <span v-else class="tag w">لسه</span></div>
                <div v-if="it.due" class="mut">مهلته {{ I.dmy(it.due) }}</div>
                <div class="insp-card-f">
                  <input v-model="it.note" placeholder="ملاحظة" class="p-inputtext p-component" style="max-width:180px" @change="commit()" />
                  <button v-if="!it.done" type="button" class="btn s sm" @click="it.done = L.todayIso(); log(sel, 'اتسلم بند: ' + it.title); commit('اتعلم على البند إنه اتسلم')">اتسلم</button>
                  <button v-else type="button" class="btn s sm" @click="it.done = ''; commit()">رجوع</button>
                </div>
              </div>
            </div>
          </div>

          <!-- تبويب السجل -->
          <div v-else>
            <div class="insp-card mt">
              <h4>بيانات التفتيشة والكشوف الجاهزة (بلوجو إيطاليانو)</h4>
              <div class="ef-g">
                <div class="ef-f"><label>حالة التفتيشة</label>
                  <select :value="sel.state" class="p-inputtext p-component ef-in" @change="setState(sel, $event.target.value)">
                    <option v-for="s in cfg.inspStates" :key="s" :value="s">{{ s }}</option></select></div>
                <div class="ef-f"><label>اسم المفتش</label><input v-model="sel.inspector" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                <div class="ef-f"><label>المهلة</label><input v-model="sel.deadline" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
                <div class="ef-f full"><label>ملاحظات التفتيشة</label><input v-model="sel.notes" class="p-inputtext p-component ef-in" @change="commit()" /></div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
                <span class="mut">حضور {{ I.dmy(sel.date) }} ({{ attCount(sel.date) }} اسم، شامل أسماء المفتش):</span>
                <button type="button" class="btn s sm" @click="I.exportSheetXlsx('att', sel, cname(sel.cid), cfg, sel.date)">Excel حضور يوم التفتيش</button>
                <button type="button" class="btn s sm" @click="I.printSheet('att', sel, cname(sel.cid), cfg, sel.date)">طباعة / PDF حضور يوم التفتيش</button>
                <span class="mut">حضور {{ I.dmy(prevDay) }} ({{ attCount(prevDay) }} اسم):</span>
                <button type="button" class="btn s sm" @click="I.exportSheetXlsx('att', sel, cname(sel.cid), cfg, prevDay)">Excel حضور اليوم اللي قبله</button>
                <button type="button" class="btn s sm" @click="I.printSheet('att', sel, cname(sel.cid), cfg, prevDay)">طباعة / PDF حضور اليوم اللي قبله</button>
                <span class="mut">أجور يناير — كل من كان مؤمنًا عليه خلال يناير ({{ wage.length }} اسم):</span>
                <button type="button" class="btn s sm" @click="I.exportSheetXlsx('wage', sel, cname(sel.cid), cfg)">Excel كشف الأجور</button>
                <button type="button" class="btn s sm" @click="I.printSheet('wage', sel, cname(sel.cid), cfg)">طباعة / PDF كشف الأجور</button>
                <span class="mut">خزينة بإجمالي {{ num(treasury) }}:</span>
                <button type="button" class="btn s sm" @click="I.exportSheetXlsx('treasury', sel, cname(sel.cid), cfg)">Excel كشف الخزينة</button>
                <button type="button" class="btn s sm" @click="I.printSheet('treasury', sel, cname(sel.cid), cfg)">طباعة / PDF كشف الخزينة</button>
              </div>
              <p class="mut">الحضور بيتملى تلقائيًا {{ cfg.inTime }} والانصراف {{ cfg.outTime }}، وعمود التوقيع في كشف الحضور والأجور، و{{ cfg.managerTitle }} في آخر كل كشف.</p>
            </div>

            <h4 class="mt">سجل الأسماء وحالة كل واحد ({{ I.nameRegister(sel).length }})</h4>
            <p v-if="!I.nameRegister(sel).length" class="mut">لسه مفيش أسماء في التفتيشة دي.</p>
            <div class="insp-cards">
              <div v-for="r in I.nameRegister(sel)" :key="r.id" class="insp-card" :class="{ disputed: r.state === 'مناقضة' }">
                <div class="insp-card-h"><b>{{ r.name }}</b>
                  <span class="tag" :class="r.state === 'مناقضة' || r.state === 'متعطل' ? 'r' : (!r.open ? 'a' : 'w')">{{ r.state }}</span></div>
                <div class="mut">{{ r.current ? (r.open ? 'لسه مفتوح في القائمة' : 'في القائمة') : 'خرج من القائمة' + (r.date ? ' بتاريخ ' + I.dmy(r.date) : '') }}</div>
                <div v-if="r.empId" class="insp-card-f"><span></span><button type="button" class="btn s sm" @click="openEmpFile(r.empId)">فتح الملف</button></div>
              </div>
            </div>

            <h4 class="mt">سجل متابعة التفتيشة</h4>
            <div class="insp-cards">
              <div v-for="(l, i) in sel.log" :key="i" class="insp-card">
                <b>{{ I.dmy(l.date) }}</b>
                <div class="mut">{{ l.text }}</div>
              </div>
            </div>

            <div v-if="!sel.closed" class="insp-card mt" style="display:flex;gap:6px;flex-wrap:wrap;align-items:end">
              <div class="ef-f" style="flex:1;min-width:220px"><label>ملاحظة الإقفال (لو لسه فيه مفتوح)</label>
                <input v-model="closeNote" class="p-inputtext p-component ef-in" /></div>
              <button type="button" class="btn" @click="closeInsp(sel)">إنهاء التفتيشة</button>
            </div>
            <p v-else class="mut mt">اتقفلت {{ I.dmy(sel.closed) }}<template v-if="sel.closeNote"> — {{ sel.closeNote }}</template></p>
            <div style="margin-top:10px">
              <button type="button" class="btn s sm d" @click="delInsp(sel)">{{ confirmDel === sel.id ? 'تأكيد حذف التفتيشة' : 'حذف التفتيشة' }}</button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.insp-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; margin-top: 12px; align-items: start; }
.insp-card { background: var(--card); border: 1px solid var(--bd); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 6px; }
.insp-card.disputed { border-inline-start: 4px solid #dc2626; background: #dc26260d; }
.insp-card-h { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.insp-card-f { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-top: auto; padding-top: 8px; }
.insp-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 8px 0; }
.insp-nums > div { border: 1px solid var(--bd); border-radius: 10px; padding: 8px; text-align: center; display: flex; flex-direction: column; }
.insp-nums b { font-size: 20px; }
.insp-nums b.ok { color: var(--ok, #16a34a); }
.insp-nums b.warn { color: var(--warn, #d97706); }
.insp-nums b.bad { color: var(--bad, #dc2626); }
.insp-nums span { color: var(--mut); font-size: 12px; }
.insp-bar { height: 6px; border-radius: 4px; background: var(--bd); overflow: hidden; }
.insp-bar i { display: block; height: 100%; background: var(--pri); border-radius: 4px; }
.insp-pin { border: 1px dashed var(--warn, #d97706); border-radius: 10px; padding: 8px 10px; font-size: 13px; }
/* تحت طبقة ملف/نموذج الموظف (.ef-ov عند 39) عشان «فتح الملف» من تبويباتها يظهر فوقها */
.insp-ov { position: fixed; inset: 0; background: rgba(0, 0, 0, .55); z-index: 38; overflow-y: auto; padding: 18px 12px; }
.insp-kpi { font: inherit; color: inherit; text-align: inherit; cursor: pointer; width: 100%; }
.insp-kpi.on { border-color: var(--pri); box-shadow: inset 0 0 0 1px var(--pri); }
.insp-win { max-width: 1180px; margin: 0 auto; background: var(--bg); border: 1px solid var(--bd); border-radius: 18px; padding: 18px; color: var(--tx); }
.insp-win-h { display: flex; gap: 10px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.insp-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin: 14px 0; }
.insp-tab { font: inherit; font-weight: 600; cursor: pointer; border: 1px solid var(--bd); background: var(--card); color: var(--tx); border-radius: 12px; padding: 9px 16px; }
.insp-tab.on { background: var(--pri); border-color: var(--pri); color: #fff; }
@media (max-width: 640px) { .insp-cards { grid-template-columns: 1fr; } .insp-win { padding: 12px; } }
</style>
