<script setup>
// شاشة «حالات الانقطاع» — إنشاء الحالة مرة واحدة، وأمان يحسب المواعيد
// ويجهز الإنذارات وهيدر البريد واستمارة 6 والتنبيهات.
import { ref, computed } from 'vue';
import Addons from './Addons.vue';
import * as A from './core/absence.js';
import * as D from './core/docs.js';

const ver = ref(0);
const bump = () => { ver.value++; };
const filter = ref('open');
const q = ref('');
const empId = ref(''), start = ref(A.todayIso()), address = ref(''), notes = ref(''), err = ref('');
const openId = ref('');
const sentForm = ref({}), retForm = ref({}), confirmDel = ref('');

const emps = computed(() => {
  ver.value;
  const s = q.value.trim();
  return S.emps.filter((e) => e.status === 'active' && (!s || e.name.includes(s))).slice(0, 80);
});
const rows = computed(() => {
  ver.value;
  A.syncAll();
  return A.cases()
    .filter((c) => !filter.value || c.status === filter.value)
    .map((c) => ({ c, e: S.emps.find((x) => x.id === c.empId) || {}, p: A.planCase(c), ep: A.episodeOf(c) }))
    .sort((a, b) => (a.c.status === 'open' ? 0 : 1) - (b.c.status === 'open' ? 0 : 1) || String(b.ep.start).localeCompare(String(a.ep.start)));
});
const kpis = computed(() => {
  ver.value;
  const open = A.cases().filter((c) => c.status === 'open');
  const due = open.flatMap((c) => (c.warnings || []).filter((w) => !w.sentDate && w.sendDate <= A.todayIso()));
  const ready = open.filter((c) => A.planCase(c).eligible);
  return { open: open.length, due: due.length, ready: ready.length, all: A.cases().length };
});
const batches = computed(() => {
  ver.value;
  const m = new Map();
  A.cases().filter((c) => c.status === 'open').forEach((c) => {
    const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
    (c.warnings || []).filter((w) => !w.sentDate).forEach((w) => {
      if (!m.has(w.sendDate)) m.set(w.sendDate, []);
      m.get(w.sendDate).push({ name: e.name, address: c.address });
    });
  });
  return [...m.entries()].sort().map(([date, list]) => ({ date, list }));
});
const statusTxt = (c, p) => c.status === 'returned' ? 'رجع واتقفلت' : c.status === 'exited' ? 'خرج باستمارة 6' : p.eligible ? 'جاهز للخروج' : 'جارية';
const statusCls = (c, p) => c.status === 'returned' ? 'a' : c.status === 'exited' ? 'r' : p.eligible ? 'r' : 'w';

function pickEmp() {
  const e = S.emps.find((x) => x.id === empId.value);
  if (e && !address.value) address.value = [e.addr_b, e.addr_s, e.addr_v, e.addr_d, e.addr_g].filter(Boolean).join(' - ');
}
function create() {
  err.value = '';
  const r = A.createCase(empId.value, start.value, address.value, notes.value);
  if (r.err) { err.value = r.err; return; }
  openId.value = r.c.id; empId.value = ''; address.value = ''; notes.value = ''; q.value = '';
  bump(); toast('اتفتحت حالة الانقطاع واتحسبت مواعيدها', 1);
}
async function printWarning(c, w) {
  const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
  A.printDoc(A.warningHtml(c, w, e, await A.logo()), w.title + ' — ' + e.name);
}
async function printBatch(b) {
  A.printDoc(A.postalHtml(b.list, b.date, await A.logo()), 'هيدر بريد — ' + A.dmy(b.date));
}
function doSent(c, w) {
  const f = sentForm.value[w.key] || {};
  A.markSent(c, w, f.date || A.todayIso(), f.mailNo);
  bump(); toast('اتسجل إرسال الإنذار', 1);
}
async function uploadReceipt(c, w, ev) {
  const files = [...ev.target.files]; ev.target.value = '';
  if (!files.length) return;
  const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
  const before = (e.docs || []).map((d) => d.id);
  const r = await D.upload(c.empId, files, 'انقطاع');
  w.docIds = [...(w.docIds || []), ...(e.docs || []).filter((d) => !before.includes(d.id)).map((d) => d.id)];
  save(); bump();
  toast(r.added ? 'اتحفظت صورة الإيصال في ملف الموظف' : 'تعذر حفظ الصورة', r.added ? 1 : 0);
}
async function scanReceipt(c, w, mode) {
  if (typeof scanDoc !== 'function') { toast('المسح متاح في نسخة سطح المكتب'); return; }
  try { SC = []; } catch (e) { /* لا شيء */ }
  await scanDoc(mode);
  const files = (typeof SC !== 'undefined' && SC ? SC.slice() : []);
  try { SC = []; if (typeof scl === 'function') scl(); } catch (e) { /* لا شيء */ }
  if (!files.length) return;
  const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
  const before = (e.docs || []).map((d) => d.id);
  const r = await D.upload(c.empId, files, 'انقطاع');
  w.docIds = [...(w.docIds || []), ...(e.docs || []).filter((d) => !before.includes(d.id)).map((d) => d.id)];
  save(); bump();
  toast(r.added ? 'اتحفظ الاسكان في ملف الموظف' : 'تعذر حفظ الاسكان', r.added ? 1 : 0);
}
function doReturn(c) {
  const f = retForm.value[c.id] || {};
  const r = A.closeReturn(c, f.date || A.todayIso(), f.excuse, f.notes);
  if (r.err) { toast(r.err); return; }
  bump(); toast('اتقفلت الحالة بتاريخ الرجوع', 1);
}
function prepareForm6(c) {
  const e = S.emps.find((x) => x.id === c.empId); if (!e) return;
  const p = A.planCase(c);
  try {
    window.__absForm6 = e.id;
    FS.emp = e.id; FS.form = 'exit'; FS.pg = 0; FS.sel = ''; FS.empQ = ''; FS.empSug = 0;
    const V = FM().vals = FM().vals || {};
    V[e.id + '|exit'] = { ...(V[e.id + '|exit'] || {}), end: p.exitDate, reason: 'انقطاع عن العمل' };
    save(); nv('frm');
    toast('استمارة 6 جاهزة بتاريخ خروج ' + A.dmy(p.exitDate) + ' وسبب الانقطاع — حالة الموظف مش هتتغير غير لما تأكد التسليم من شاشة الانقطاع', 1);
  } catch (x) { toast('تعذر تجهيز استمارة 6'); }
}
function doForm6(c) {
  const r = A.confirmForm6(c);
  if (!r.err && window.__absForm6 === c.empId) window.__absForm6 = '';
  if (r.err) { toast(r.err); return; }
  bump(); toast('اتسجل تسليم استمارة 6 واتحدثت حالة الموظف', 1);
}
function del(c) {
  if (confirmDel.value !== c.id) { confirmDel.value = c.id; return; }
  A.deleteCase(c); confirmDel.value = ''; bump(); toast('اتحذفت الحالة', 1);
}
function refresh() { bump(); }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div class="grid k4">
      <div class="card kpi"><div><b>{{ kpis.open }}</b><span>حالات جارية</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.due }}</b><span>إنذارات مستحقة الإرسال</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.ready }}</b><span>جاهز للخروج</span></div></div>
      <div class="card kpi"><div><b>{{ kpis.all }}</b><span>كل الحالات</span></div></div>
    </div>

    <div class="card mt">
      <h3>حالة انقطاع جديدة</h3>
      <p class="mut">اختار الموظف واكتب أول يوم انقطاع وعنوانه مرة واحدة، وأمان هيحسب أيام الإنذارات واستمارة 6 وينبهك قبل كل إجراء بيوم والساعة 9 يوم الإجراء. الجمعة والإجازات الرسمية من الإعدادات ما بتتحسبش.</p>
      <div class="ef-g">
        <div class="ef-f"><label>بحث بالاسم</label><input v-model="q" class="p-inputtext p-component ef-in" placeholder="اكتب جزء من الاسم" /></div>
        <div class="ef-f"><label>الموظف</label>
          <select v-model="empId" class="p-inputtext p-component ef-in" @change="pickEmp">
            <option value="">— اختر —</option>
            <option v-for="e in emps" :key="e.id" :value="e.id">{{ e.name }} — {{ e.job || '' }}</option>
          </select></div>
        <div class="ef-f"><label>أول يوم انقطاع</label><input v-model="start" type="date" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f full"><label>عنوان الموظف (للانذار والبريد)</label><input v-model="address" class="p-inputtext p-component ef-in" /></div>
        <div class="ef-f full"><label>ملاحظات</label><input v-model="notes" class="p-inputtext p-component ef-in" /></div>
        <div v-if="err" class="ef-msg bad full">{{ err }}</div>
        <div class="full"><button type="button" class="btn" @click="create">فتح الحالة وحساب المواعيد</button></div>
      </div>
    </div>

    <div v-if="batches.length" class="card mt">
      <h3>هيدر البريد</h3>
      <p class="mut">الإنذارات اللي إرسالها في نفس اليوم بتتجمع في هيدر واحد بعدد الخطابات.</p>
      <div v-for="b in batches" :key="b.date" style="display:flex;gap:8px;align-items:center;margin:6px 0">
        <span>إرسال {{ A.dmy(b.date) }} — {{ b.list.length }} خطاب</span>
        <button type="button" class="btn s sm" @click="printBatch(b)">طباعة هيدر البريد</button>
      </div>
    </div>

    <div class="card mt">
      <div class="chips">
        <button type="button" class="chip" :class="{ on: filter === 'open' }" @click="filter = 'open'">الجارية</button>
        <button type="button" class="chip" :class="{ on: filter === 'returned' }" @click="filter = 'returned'">رجعوا</button>
        <button type="button" class="chip" :class="{ on: filter === 'exited' }" @click="filter = 'exited'">خرجوا</button>
        <button type="button" class="chip" :class="{ on: filter === '' }" @click="filter = ''">الكل</button>
      </div>
      <p v-if="!rows.length" class="mut">لا توجد حالات هنا.</p>
      <div v-for="r in rows" :key="r.c.id" class="card" style="margin:10px 0">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <b>{{ r.e.name }}</b>
          <span class="tag" :class="statusCls(r.c, r.p)">{{ statusTxt(r.c, r.p) }}</span>
          <span class="mut">من {{ A.dmy(r.ep.start) }} · محسوب {{ r.p.episodeDays }} يوم في الفترة دي · المجموع المتقطع {{ r.p.total }} / 20</span>
          <span style="margin-inline-start:auto"></span>
          <button type="button" class="btn s sm" @click="openId = openId === r.c.id ? '' : r.c.id">{{ openId === r.c.id ? 'إخفاء التفاصيل' : 'التفاصيل والإجراءات' }}</button>
        </div>
        <div v-if="openId === r.c.id" style="margin-top:10px">
          <p class="mut">العنوان: {{ r.c.address }}<template v-if="r.c.notes"> · {{ r.c.notes }}</template>
            <template v-if="r.ep.returnDate"> · رجع {{ A.dmy(r.ep.returnDate) }}<template v-if="r.ep.excuse"> ({{ r.ep.excuse }})</template></template></p>
          <div v-for="w in r.c.warnings" :key="w.key" style="border-top:1px solid var(--bd);padding:10px 0">
            <b>{{ w.title }}</b>
            <span class="mut"> — اكتمل {{ w.episodeDays }} يوم في الفترة (المجموع {{ w.total }}) بتاريخ {{ A.dmy(w.date) }} · تحريرًا في {{ A.dmy(w.draftDate) }} · الإرسال {{ A.dmy(w.sendDate) }}</span>
            <span v-if="w.sentDate" class="tag a">اتبعث {{ A.dmy(w.sentDate) }}<template v-if="w.mailNo"> · بريد {{ w.mailNo }}</template></span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
              <button type="button" class="btn s sm" @click="printWarning(r.c, w)">طباعة الإنذار</button>
              <button type="button" class="btn s sm" @click="scanReceipt(r.c, w, 'flat')">اسكان من الزجاج</button>
              <button type="button" class="btn s sm" @click="scanReceipt(r.c, w, 'adf')">اسكان تغذية تلقائية</button>
              <label class="btn s sm" style="cursor:pointer">رفع صورة الإيصال / الإنذار
                <input type="file" accept="image/*,.pdf" multiple hidden @change="uploadReceipt(r.c, w, $event)" /></label>
              <span v-if="(w.docIds || []).length" class="mut">مرفق {{ w.docIds.length }} مستند في ملف الموظف</span>
            </div>
            <div v-if="!w.sentDate && r.c.status === 'open'" class="ef-g" style="margin-top:8px">
              <div class="ef-f"><label>تاريخ الإرسال الفعلي</label><input v-model="(sentForm[w.key] = sentForm[w.key] || {}).date" type="date" class="p-inputtext p-component ef-in" /></div>
              <div class="ef-f"><label>رقم البريد المسجل</label><input v-model="(sentForm[w.key] = sentForm[w.key] || {}).mailNo" class="p-inputtext p-component ef-in" /></div>
              <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn sm" @click="doSent(r.c, w)">تسجيل الإرسال</button></div>
            </div>
          </div>
          <div v-if="r.c.status === 'open'" style="border-top:1px solid var(--bd);padding:10px 0">
            <b>استمارة 6</b>
            <span class="mut"> — التسليم {{ A.dmy(r.p.form6Due) }} · تاريخ الخروج {{ A.dmy(r.p.exitDate) }} · اعتماد الخروج بعد اكتمال اليوم {{ r.p.intermittentExit ? 'الـ21 متقطع' : 'الـ11 متصل' }} ({{ A.dmy(r.p.eligibleDate) }})</span>
            <span v-if="r.p.eligible" class="tag r">اكتمل شرط الخروج</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
              <button type="button" class="btn s sm" @click="prepareForm6(r.c)">تجهيز استمارة 6 للطباعة</button>
              <button type="button" class="btn sm" :disabled="!r.p.eligible" @click="doForm6(r.c)">تم تسليم استمارة 6</button>
            </div>
            <div class="ef-g" style="margin-top:12px">
              <div class="ef-f"><label>تاريخ رجوع الموظف</label><input v-model="(retForm[r.c.id] = retForm[r.c.id] || {}).date" type="date" class="p-inputtext p-component ef-in" /></div>
              <div class="ef-f"><label>العذر</label>
                <select v-model="(retForm[r.c.id] = retForm[r.c.id] || {}).excuse" class="p-inputtext p-component ef-in">
                  <option value="">بدون عذر مقبول</option><option>بعذر مقبول</option>
                </select></div>
              <div class="ef-f"><label>ملاحظات الرجوع</label><input v-model="(retForm[r.c.id] = retForm[r.c.id] || {}).notes" class="p-inputtext p-component ef-in" /></div>
              <div class="ef-f"><label>&nbsp;</label><button type="button" class="btn s sm" @click="doReturn(r.c)">الموظف رجع — إغلاق الحالة</button></div>
            </div>
          </div>
          <div style="margin-top:8px">
            <button type="button" class="btn s sm d" @click="del(r.c)">{{ confirmDel === r.c.id ? 'تأكيد حذف الحالة' : 'حذف الحالة' }}</button>
          </div>
        </div>
      </div>
    </div>
  <Addons section="abs" />
  </div>
</template>
