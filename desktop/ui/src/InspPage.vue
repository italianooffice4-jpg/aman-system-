<script setup>
// شاشة «تفتيش» (15.11.46) — ديناميكية بمحرر بصري يُحفظ في البيانات.
// المنطق والكشوف في core/inspection.js.
import { ref, computed } from 'vue';
import * as I from './core/inspection.js';
import * as L from './core/lists.js';
import { host } from './core/host.js';
import { addNote } from './core/empform.js';

const ver = ref(0);
const bump = () => { ver.value++; };
const refresh = () => bump();
defineExpose({ refresh });
const data = computed(() => { const v = ver.value; return Object.assign({}, I.inspData(), { _v: v }); });
const cfg = computed(() => data.value.cfg);
const comps = computed(() => { ver.value; return S.companies || []; });
const cname = (id) => { const c = comps.value.find((x) => x.id === id); return c ? c.name : '—'; };
const num = (n) => fm(n);
const commit = (msg) => { save(); bump(); if (msg) toast(msg, 1); };
const log = (ins, text) => { ins.log = ins.log || []; ins.log.unshift({ date: L.todayIso(), text }); };

// مؤشرات
const open = computed(() => data.value.list.filter((x) => !x.closed));
const kpis = computed(() => ({
  open: open.value.length,
  names: open.value.reduce((a, x) => a + I.openNames(x).length, 0),
  stuck: open.value.reduce((a, x) => a + (x.names || []).filter((n) => n.state === 'متعطل' || n.state === 'مناقضة').length, 0),
  nearest: open.value.length ? Math.min(...open.value.map((x) => I.daysLeft(x))) : null,
}));

// تفتيش جديد
const f = ref({ cid: '', date: L.todayIso(), inspector: '' });
function create() {
  if (!f.value.cid) return toast('اختر الشركة');
  if (!f.value.date) return toast('اكتب تاريخ التفتيش');
  const ins = I.newInspection(f.value.cid, f.value.date, f.value.inspector.trim(), cfg.value);
  data.value.list.unshift(ins);
  lg('تفتيش جديد', cname(ins.cid) + ' — ' + ins.date);
  selId.value = ins.id;
  commit('اتفتحت التفتيشة واتجهزت كشوفها');
}

// سجل وفلاتر وترتيب
const q = ref(''), fState = ref(''), fComp = ref(''), sortBy = ref('date');
const rows = computed(() => data.value.list
  .filter((x) => (!fState.value || x.state === fState.value) && (!fComp.value || x.cid === fComp.value)
    && (!q.value || L.normAr(cname(x.cid) + ' ' + x.inspector + ' ' + (x.names || []).map((n) => n.name).join(' ')).includes(L.normAr(q.value))))
  .slice().sort((a, b) => sortBy.value === 'deadline' ? String(a.deadline).localeCompare(b.deadline) : String(b.date).localeCompare(a.date)));
const selId = ref('');
const sel = computed(() => data.value.list.find((x) => x.id === selId.value) || rows.value[0] || null);
const prevDay = computed(() => sel.value ? I.addDays(sel.value.date, -1) : '');
const attCount = (d) => sel.value ? I.attendanceRows(sel.value, S.emps, d, cfg.value).length : 0;
const wage = computed(() => sel.value ? I.wageRows(sel.value, S.emps, cfg.value) : []);
const treasury = computed(() => I.treasuryTotal(wage.value));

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
// فحص تكرار قبل التحويل: مطابقة بالرقم القومي أو التأميني مع موظف مؤمن عليه حاليًا.
// لو الرقمين بيطابقوا موظفين مختلفين فده تعارض يتراجع يدويًا، ولا يُنشأ ولا يُربط شيء.
function findExisting(n) {
  const nid = L.digits(n.nid), insno = L.digits(n.insno);
  const act = (S.emps || []).filter((e) => e.status === 'active');
  const byNid = nid ? act.find((e) => L.digits(e.nid) === nid) : null;
  const byIns = insno ? act.find((e) => L.digits(e.insno) === insno) : null;
  if (byNid && byIns && byNid.id !== byIns.id) return { conflict: true };
  return { emp: byNid || byIns || null };
}
function openConvert(ins, n, next) {
  const dmy = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  const prefill = { cid: ins.cid, name: n.name, nid: n.nid || '', insno: n.insno || '', job: n.dept || '', wage: n.wage || '', start: dmy(n.startDate || n.reqDate || ins.date), reqIn: n.reqNo || '', reqInDate: dmy(n.reqDate), reqInOfficer: n.officer || '' };
  if (!host.openEmpForm) return toast('شاشة الموظف مش جاهزة دلوقتي');
  const found = findExisting(n);
  if (found.conflict) { toast('الرقم القومي والتأميني بيطابقوا موظفين مختلفين — راجع البيانات قبل التحويل'); if (next) setTimeout(next, 350); return; }
  const existing = found.emp;
  // موجود أصلًا: نفتح ملفه هو (الخانات الفاضية بس تتعبى من التفتيش) ونربط الاسم بيه بدل إنشاء مكرر،
  // وحالة تأكيده تفضل زي ما هي. جديد: يتعلم «تم التأكيد» زي سيناريو التحويل الأصلي.
  host.openEmpForm(existing ? existing.id : '', { prefill, inspConv: true, onSaved: (emp) => {
    if (!emp) return;
    if (!existing) emp.inSt = 'تم التأكيد';
    emp.inspMark = { inspId: ins.id, date: ins.date, inspector: ins.inspector || '', comp: cname(ins.cid), convDate: L.todayIso() };
    // ملحوظة مثبتة في ملف الموظف يعرف منها إنه دخل تأمينات بتفتيشة، بتاريخها واسم المفتش
    const noteTxt = 'دخل تأمينات بتفتيشة بتاريخ ' + I.dmy(ins.date) + (ins.inspector ? '، المفتش ' + ins.inspector : '') + ' — ' + cname(ins.cid) + '، واتحول لموظف بتاريخ ' + I.dmy(L.todayIso()) + '.';
    if (!(emp.notes || []).some((x) => x.text === noteTxt)) addNote(emp, noteTxt, true);
    ins.names = ins.names.filter((x) => x.id !== n.id);
    pickedNames.value = pickedNames.value.filter((id) => id !== n.id);
    I.recordNameFate(ins, n, existing ? 'اتربط بموظف موجود واتشال من الأسماء' : 'تم التأكيد واتحول لموظف', emp.id);
    log(ins, (existing ? n.name + ' اتربط بملف الموظف الموجود واتشال من أسماء التفتيش' : n.name + ' اتأكد دخوله واتحول لموظف متعلّم دخل بتفتيش')
      + ' — تفتيشة ' + I.dmy(ins.date) + (ins.inspector ? '، المفتش ' + ins.inspector : ''));
    lg('دخول موظف من تفتيش', n.name + ' — ' + cname(ins.cid), emp.id);
    commit(existing ? 'اتربط بالموظف الموجود واتشال من أسماء التفتيش' : 'اتحول لموظف واتشال من أسماء التفتيش');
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
  lg('إنهاء تفتيش', cname(ins.cid) + ' — ' + ins.date);
  closeNote.value = '';
  commit('اتقفلت التفتيشة وفضلت في السجل بكل ملاحظاتها');
}
const confirmDel = ref('');
function delInsp(ins) {
  if (confirmDel.value !== ins.id) { confirmDel.value = ins.id; return; }
  data.value.list = data.value.list.filter((x) => x.id !== ins.id);
  confirmDel.value = ''; selId.value = '';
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
      <div class="card kpi"><div><b>{{ kpis.open }}</b><span>تفتيشات مفتوحة</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.names }}</b><span>أسماء لسه مفتوحة</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.nearest === null ? '—' : kpis.nearest }}</b><span>أقرب مهلة (يوم)</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.stuck }}</b><span>أسماء متعطلة / مناقضة</span></div></div>
    </div>

    <div class="card mt">
      <h3>تفتيش جديد</h3>
      <p class="mut">اختار الشركة وتاريخ التفتيش، والنظام يجهز كشف حضور يوم التفتيش واليوم اللي قبله، وكشف أجور يناير، وكشف الخزينة — بلوجو إيطاليانو وبنفس تصميم كشوفك.</p>
      <div class="ef-g">
        <div class="ef-f"><label>الشركة</label>
          <select v-model="f.cid" class="p-inputtext p-component ef-in"><option value="">— اختر —</option>
            <option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></div>
        <div class="ef-f"><label>تاريخ التفتيش</label><input v-model="f.date" type="date" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>اسم المفتش</label><input v-model="f.inspector" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn" @click="create">فتح التفتيشة</button></div>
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
      <div v-for="x in rows" :key="x.id" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--bd);padding:8px 0">
        <b>{{ cname(x.cid) }}</b><span class="mut">{{ I.dmy(x.date) }}<template v-if="x.inspector"> · {{ x.inspector }}</template></span>
        <span class="tag" :class="x.closed ? 'a' : ''">{{ x.state }}</span>
        <span v-if="!x.closed" class="mut">المهلة {{ I.dmy(x.deadline) }} · باقي {{ I.daysLeft(x) }} يوم</span>
        <span v-if="!x.closed && I.daysLeft(x) <= cfg.warnDays" class="tag r">المهلة قربت تخلص</span>
        <span style="margin-inline-start:auto"></span>
        <button type="button" class="btn s sm" @click="selId = x.id">فتح</button>
      </div>
    </div>

    <div v-if="sel" class="card mt">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <h3 style="margin:0">تفتيشة {{ cname(sel.cid) }} — {{ I.dmy(sel.date) }}</h3>
        <span class="tag">{{ sel.state }}</span>
        <span class="mut">المهلة {{ I.dmy(sel.deadline) }} · باقي {{ I.daysLeft(sel) }} يوم · أسماء مفتوحة {{ I.openNames(sel).length }}</span>
      </div>
      <div class="ef-g" style="margin-top:10px">
        <div class="ef-f"><label>حالة التفتيشة</label>
          <select :value="sel.state" class="p-inputtext p-component ef-in" @change="setState(sel, $event.target.value)">
            <option v-for="s in cfg.inspStates" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="ef-f"><label>اسم المفتش</label><input v-model="sel.inspector" class="p-inputtext p-component ef-in" @change="commit()" /></div>
        <div class="ef-f"><label>المهلة</label><input v-model="sel.deadline" type="date" class="p-inputtext p-component ef-in" @change="commit()" /></div>
        <div class="ef-f full"><label>ملاحظات التفتيشة</label><input v-model="sel.notes" class="p-inputtext p-component ef-in" @change="commit()" /></div>
      </div>

      <h4>الكشوف الجاهزة (بلوجو إيطاليانو)</h4>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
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

      <h4>الأسماء اللي أخدها المفتش ومش مؤمن عليها</h4>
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
      <p v-if="!sel.names.length" class="mut">لسه مفيش أسماء.</p>
      <div v-for="n in sel.names" :key="n.id" :style="'border-top:1px solid var(--bd);padding:10px 0' + (n.state === 'مناقضة' ? ';border-inline-start:4px solid #dc2626;padding-inline-start:10px;background:#dc26260d' : '')">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" :value="n.id" v-model="pickedNames" /><b>{{ n.name }}</b></label>
          <span v-if="n.state === 'مناقضة'" class="tag r" title="عنده مشكلة هتعطل دخوله">● مناقضة — مشكلة هتعطل دخوله</span>
          <span class="mut">{{ n.dept }}</span>
          <span class="tag" :class="n.state === 'تم التأكيد' ? 'a' : (n.state === 'متعطل' || n.state === 'مناقضة') ? 'r' : ''">{{ n.state }}</span>
          <span v-if="n.empId" class="mut">دخل بتفتيش {{ I.dmy(sel.date) }}</span>
          <span v-else-if="findExisting(n).emp" class="tag a">مسجل موظف أصلًا في {{ cname(findExisting(n).emp.cid) }} — التحويل هيربطه بيه</span>
          <span v-else-if="findExisting(n).conflict" class="tag r">الرقم القومي والتأميني لموظفين مختلفين</span>
        </div>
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
      </div>

      <h4>بنود طلبها المفتش</h4>
      <div class="ef-g">
        <div class="ef-f"><label>بند جديد</label><input v-model="newItem.title" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>مهلة البند</label><input v-model="newItem.due" type="date" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn s" @click="addItem">إضافة بند</button></div>
      </div>
      <div v-for="it in sel.items" :key="it.id" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--bd);padding:8px 0">
        <span>{{ it.title }}</span>
        <span v-if="it.due" class="mut">مهلته {{ I.dmy(it.due) }}</span>
        <span v-if="it.done" class="tag a">اتسلم {{ I.dmy(it.done) }}</span>
        <span style="margin-inline-start:auto"></span>
        <input v-model="it.note" placeholder="ملاحظة" class="p-inputtext p-component" style="max-width:180px" @change="commit()" />
        <button v-if="!it.done" type="button" class="btn s sm" @click="it.done = L.todayIso(); log(sel, 'اتسلم بند: ' + it.title); commit('اتعلم على البند إنه اتسلم')">اتسلم</button>
        <button v-else type="button" class="btn s sm" @click="it.done = ''; commit()">رجوع</button>
      </div>

      <h4>سجل الأسماء وحالة كل واحد ({{ I.nameRegister(sel).length }})</h4>
      <p v-if="!I.nameRegister(sel).length" class="mut">لسه مفيش أسماء في التفتيشة دي.</p>
      <div v-for="r in I.nameRegister(sel)" :key="r.id" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--bd);padding:6px 0">
        <b>{{ r.name }}</b>
        <span class="tag" :class="r.state === 'مناقضة' || r.state === 'متعطل' ? 'r' : (!r.open ? 'a' : '')">{{ r.state }}</span>
        <span v-if="r.current" class="mut">{{ r.open ? 'لسه مفتوح في القائمة' : 'في القائمة' }}</span>
        <span v-else class="mut">خرج من القائمة<template v-if="r.date"> بتاريخ {{ I.dmy(r.date) }}</template></span>
      </div>

      <h4>سجل متابعة التفتيشة</h4>
      <div v-for="(l, i) in sel.log" :key="i" class="mut">{{ I.dmy(l.date) }} — {{ l.text }}</div>

      <div v-if="!sel.closed" style="margin-top:14px;display:flex;gap:6px;flex-wrap:wrap;align-items:end">
        <div class="ef-f" style="flex:1;min-width:220px"><label>ملاحظة الإقفال (لو لسه فيه مفتوح)</label>
          <input v-model="closeNote" class="p-inputtext p-component ef-in" /></div>
        <button type="button" class="btn" @click="closeInsp(sel)">إنهاء التفتيشة</button>
      </div>
      <p v-else class="mut">اتقفلت {{ I.dmy(sel.closed) }}<template v-if="sel.closeNote"> — {{ sel.closeNote }}</template></p>
      <div style="margin-top:10px">
        <button type="button" class="btn s sm d" @click="delInsp(sel)">{{ confirmDel === sel.id ? 'تأكيد حذف التفتيشة' : 'حذف التفتيشة' }}</button>
      </div>
    </div>
  </div>
</template>
