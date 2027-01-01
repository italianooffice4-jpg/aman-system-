<script setup>
// (42) ملف الموظف الإلكتروني المتكامل مع خط زمني • (43) سجل الانتقال بين المنشآت • (44) ملاحظات مؤرشفة ومثبّتة على الملف.
// بديل prof() القديمة (بنفس بياناتها وتبويباتها) + تبويبات جديدة. المنطق في core/empform.js.
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import Addons from './Addons.vue';
import { useDataVersion } from './core/bridge.js';
import {
  buildTimeline, TL_TYPES, notesOf, addNote, pinNote, archiveNote, restoreNote, deleteNote, transferEmp,
  nidState, fileInfo, extraFields, maskDate, isoToDmy
} from './core/empform.js';
import * as ABS from './core/absence.js';

const props = defineProps({ open: Boolean, empId: { type: String, default: '' }, tab: { type: String, default: 'data' } });
const emit = defineEmits(['close', 'edit', 'legacy']);

const dv = useDataVersion();
const lv = ref(0);
const bump = () => { lv.value++; };
const e = computed(() => { dv.value; lv.value; return S.emps.find(x => x.id === props.empId) || null; });
const tab = ref('data');

const EXTRA = extraFields();
const mvTo = ref(''), mvDate = ref(''), mvNote = ref(''), mvErr = ref(''), mvCode = ref(''), mvWage = ref(''), mvConfirm = ref(false);
const ntText = ref(''), ntPin = ref(false), ntErr = ref(''), showArch = ref(false), confirmDel = ref('');
const tlFilter = ref(''), tlDesc = ref(true);
const wageForm = ref({ from: '', wage: '', totalMode: 'auto', total: '', reason: '', source: '' });
const wageErr = ref('');

function resetForms() {
  wageForm.value = { from: typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10), wage: '', totalMode: 'auto', total: '', reason: '', source: '' }; wageErr.value = '';
  mvTo.value = ''; mvDate.value = isoToDmy(typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10)); mvNote.value = ''; mvErr.value = ''; mvCode.value = e.value ? e.value.code || '' : ''; mvWage.value = e.value ? e.value.wage : ''; mvConfirm.value = false;
  ntText.value = ''; ntPin.value = false; ntErr.value = ''; showArch.value = false; confirmDel.value = ''; tlFilter.value = ''; tlDesc.value = true;
}
const onKey = (ev) => {
  if (!props.open || ev.key !== 'Escape') return;
  const lm = document.getElementById('modal');
  if ((lm && lm.classList.contains('on')) || document.querySelector('.ocr-ov') || document.querySelector('.ef-ov')) return;
  ev.stopPropagation(); ev.preventDefault(); emit('close');
};
watch(() => [props.open, props.empId], () => { bump(); }); // إعادة حساب العدّادات عند الفتح/تغيير الموظف
watch(() => props.open, (v) => {
  if (v) { tab.value = props.tab || 'data'; resetForms(); window.addEventListener('keydown', onKey, true); }
  else window.removeEventListener('keydown', onKey, true);
}, { immediate: true });
watch(e, (v) => { if (props.open && !v) emit('close'); });
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('aman:docs', onDocs); });

/* دوال البرنامج القديم للقالب */
const money = n => mny(n);
const money2 = n => m2(n);
const num = n => fm(n);
const cname = id => cn(id);
const dmyx = s => isoToDmy(s);
const mv = (v) => { lv.value; return window.a9 && window.a9.mv ? window.a9.mv(v) : v; };
const sizeTxt = n => (n ? (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB') : '');
const timeTxt = ts => new Date(ts).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
const initials = n => ini(n);

const cfg = computed(() => { lv.value; return S.cfg || {}; });
const info = computed(() => (e.value ? fileInfo(e.value) : { fno: '—', cf: '—' }));
/* شارة رقم الملف (مربع مستدير): رقم الملف من FNM، والأحرف الأولى احتياطاً فقط */
const fnoBadge = computed(() => {
  if (!e.value) return '';
  try { const n = (typeof FNM === 'function' ? FNM().get(e.value.id) : ''); return n || ini(e.value.name); } catch (x) { return ini(e.value.name); }
});
const cal = computed(() => (e.value ? calc(e.value) : { w: 0, a: 0, b: 0, rawWage: 0, total: 0, wageFrom: '', rule: { emp: 0, er: 0 } }));
const wageHist = computed(() => { lv.value; if (!e.value) return []; try { window.amanCore.ensureWageHist(e.value); } catch (x) {} return [...(e.value.wageHist || [])].sort((a, b) => String(b.from).localeCompare(String(a.from))); });
const nid = computed(() => (e.value ? nidState(e.value.nid) : { state: 'empty' }));
const active = computed(() => !!e.value && e.value.status === 'active');
const dataSections = computed(() => {
  const x = e.value; if (!x) return [];
  const work = [['رقم الملف', info.value.fno], ['الوظيفة', x.job], ['تاريخ الالتحاق', isoToDmy(x.start)], ['رسالة التأكيد', info.value.cf]];
  const ins = [['الرقم التأميني', mv(x.insno), 'c'], ['الرقم القومي', mv(x.nid), 'c'], ['طلب الالتحاق', [x.reqIn, isoToDmy(x.reqInDate), x.reqInOfficer ? 'عند ' + x.reqInOfficer : ''].filter(Boolean).join(' — ')]];
  if (nid.value.state === 'ok') ins.push(['تاريخ الميلاد والسن', isoToDmy(nid.value.birth) + ' (' + nid.value.age + ' سنة)']);
  if (x.status === 'resigned') ins.push(['تاريخ انتهاء الخدمة', isoToDmy(x.end)], ['نوع انتهاء الخدمة', x.rtype || 'استقالة'], ['طلب ' + (x.rtype || 'الاستقالة'), [x.reqOut, isoToDmy(x.reqOutDate), x.reqOutOfficer ? 'عند ' + x.reqOutOfficer : ''].filter(Boolean).join(' — ')]);
  if (x.inspMark) ins.push(['دخول التأمينات', 'دخل تأمينات بتفتيشة بتاريخ ' + isoToDmy(x.inspMark.date)
    + (x.inspMark.inspector ? '، المفتش ' + x.inspMark.inspector : '')
    + (x.inspMark.comp ? ' — ' + x.inspMark.comp : '')
    + (x.inspMark.convDate ? '، واتحول لموظف بتاريخ ' + isoToDmy(x.inspMark.convDate) : '')]);
  const contact = [];
  if (x.phone) contact.push(['رقم تليفون المؤمن عليه', x.phone, 'c']);
  if (nid.value.state === 'ok') contact.push(['النوع · محافظة الميلاد', nid.value.gender + ' · ' + nid.value.gov]);
  EXTRA.forEach(([k, l]) => { if (k !== 'phone' && x[k]) contact.push([l, x[k]]); });
  return [
    { title: 'بيانات العمل', rows: work },
    { title: 'بيانات التأمين', rows: ins },
    { title: 'التواصل', rows: contact },
    { title: 'أجر الاشتراك', wage: true, rows: [['مؤمن عليه بأجر', money(cal.value.rawWage)], ['الحالة', active.value ? 'مؤمن عليه' : (x.rtype || 'مستقيل')]] },
  ].filter(sec => sec.rows.length);
});
const insNotes = computed(() => {
  const x = e.value, o = []; if (!x) return o;
  const c = cal.value;
  if (c.rawWage < c.rule.min) o.push('الأجر أقل من الحد الأدنى الساري (' + mny(c.rule.min) + ') — يُحتسب التأمين على الحد الأدنى، من غير رفع الأجر المسجل تلقائيًا.');
  if (c.rawWage > c.rule.max) o.push('الأجر أعلى من الحد الأقصى الساري (' + mny(c.rule.max) + ') — يُحتسب التأمين على الحد الأقصى.');
  if (!c.wageKnown) o.push('الأجر الأقدم من أول فترة معروفة غير معروف؛ المعروض أقرب أجر معروف ويحتاج مراجعة.');
  if (nid.value.state === 'ok' && active.value) {
    if (nid.value.retired) o.push('بلغ سن المعاش بتاريخ ' + isoToDmy(nid.value.retire) + '.');
    else if (nid.value.monthsLeft <= 12) o.push('يبلغ سن المعاش بتاريخ ' + isoToDmy(nid.value.retire) + ' (بعد نحو ' + fm(Math.max(nid.value.monthsLeft, 0)) + ' شهر).');
  }
  return o;
});
const docsList = computed(() => { lv.value; dv.value; return [...((e.value && e.value.docs) || [])]; }); // نسخة جديدة: addDocs يدفع في نفس المصفوفة، وبلا نسخ لا يحسّ تبويب العدّاد بالتغيير
const onDocs = () => bump();
window.addEventListener('aman:docs', onDocs);
const movesList = computed(() => [...((e.value && e.value.moves) || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.t - a.t));
const otherComps = computed(() => (e.value ? S.companies.filter(c => c.id !== e.value.cid) : []));
const notesAct = computed(() => { lv.value; return e.value ? notesOf(e.value, false) : []; });
const notesArch = computed(() => { lv.value; return e.value ? notesOf(e.value, true) : []; });
const tlAll = computed(() => buildTimeline(e.value));
const tlChips = computed(() => {
  const c = {}; tlAll.value.forEach((x) => { c[x.type] = (c[x.type] || 0) + 1; });
  return Object.keys(c).map(k => ({ k, l: TL_TYPES[k] + ' (' + fm(c[k]) + ')' }));
});
const tlList = computed(() => { const l = tlFilter.value ? tlAll.value.filter(x => x.type === tlFilter.value) : tlAll.value; return tlDesc.value ? l : [...l].reverse(); });
const absCases = computed(() => { lv.value; dv.value; return e.value ? ABS.cases().filter((c) => c.empId === e.value.id).map((c) => ({ c, p: ABS.planCase(c), ep: ABS.episodeOf(c) })) : []; });
const tabs = computed(() => { lv.value; dv.value; return [['data', 'البيانات'], ['ins', 'التأمينات'], ['docs', 'المستندات (' + fm(docsList.value.length) + ')'], ['abs', 'الانقطاع (' + fm(absCases.value.length) + ')'], ['tl', 'الخط الزمني'], ['mv', 'الانتقالات (' + fm(movesList.value.length) + ')'], ['nt', 'الملاحظات (' + fm(notesAct.value.length) + ')']]; });

function toggleMask() {
  try { localStorage.setItem('aman_mask', window.a9.masked() ? '0' : '1'); window.a9.syncBtn(); } catch (x) { /* لا شيء */ }
  bump(); try { window.AmanUI.refresh(); } catch (x) { /* لا شيء */ }
}
function commit() { save(); bump(); }
function doWagePeriod() {
  wageErr.value = '';
  try {
    if (!wageForm.value.from || !(+wageForm.value.wage >= 0) || wageForm.value.wage === '') throw new Error('bad');
    window.amanCore.setWagePeriod(e.value, { from: wageForm.value.from, wage: +wageForm.value.wage, totalMode: wageForm.value.totalMode, total: +wageForm.value.total || 0, reason: wageForm.value.reason, source: wageForm.value.source }, today());
    lg('تسجيل فترة أجر جديدة', e.value.name + ' — من ' + wageForm.value.from + ' أجر ' + wageForm.value.wage, e.value.id);
    commit(); toast('تم تسجيل فترة الأجر الجديدة وحفظ الفترة السابقة', 1);
    wageForm.value = { from: today(), wage: '', totalMode: 'auto', total: '', reason: '', source: '' };
  } catch (x) { wageErr.value = 'راجع تاريخ السريان والأجر التأميني'; }
}
function doMove() {
  mvErr.value = '';
  if (!mvConfirm.value) { mvConfirm.value = true; return; }
  const r = transferEmp(e.value, mvTo.value, mvDate.value, mvNote.value, { code: mvCode.value, wage: mvWage.value });
  if (!r.ok) { mvErr.value = r.err; mvConfirm.value = false; return; }
  commit(); toast('تم نقل الموظف للشركة الجديدة', 1);
  try { prof(r.emp.id); } catch (x) { emit('close'); }
  try { go(cur); } catch (x) { /* لا شيء */ }
}
function doNote() {
  ntErr.value = '';
  const r = addNote(e.value, ntText.value, ntPin.value);
  if (!r.ok) { ntErr.value = r.err; return; }
  commit(); ntText.value = ''; ntPin.value = false;
}
const togglePin = (n) => { pinNote(e.value, n.id, !n.pin); commit(); };
const arch = (n) => { archiveNote(e.value, n.id); commit(); };
const restore = (n) => { restoreNote(e.value, n.id); commit(); };
function del(n) { if (confirmDel.value !== n.id) { confirmDel.value = n.id; return; } deleteNote(e.value, n.id); confirmDel.value = ''; commit(); }
const viewDoc = d => { try { vd(e.value.id, d.id); } catch (x) { toast('تعذر فتح المستند'); } };
const manageDocs = () => { try { docs(e.value.id); } catch (x) { /* لا شيء */ } };
const dossier = () => { try { window.a9.dossier(e.value.id); } catch (x) { toast('حافظة الملف غير متاحة'); } };
const printForm = () => { const id = e.value.id; emit('close'); try { frmFor(id); } catch (x) { /* لا شيء */ } };
</script>

<template>
  <Teleport to="body">
    <div v-if="open && e" class="aman-ui ef-ov">
      <div class="ef-box ef-wide" role="dialog" aria-modal="true" :aria-label="'ملف ' + e.name">
        <div class="ef-h ff-head">
          <div class="av fnbox">{{ fnoBadge }}</div>
          <div class="ff-who">
            <b>{{ e.name }}</b>
            <span class="ef-mut">{{ e.job || '—' }} · {{ cname(e.cid) }}<template v-if="e.code"> · كود {{ e.code }}</template></span>
            <span class="tag" :class="active ? 'a' : 'r'">{{ active ? 'مؤمن عليه' : (e.rtype || 'مستقيل') }}</span>
          </div>
          <span class="ef-sp"></span>
          <button type="button" class="ef-lnk" @click="toggleMask">إظهار/إخفاء الأرقام</button>
          <button type="button" class="ef-lnk" title="فتح بطاقة الموظف القديمة" @click="emit('legacy')">الشكل القديم</button>
          <button type="button" class="ef-x" aria-label="إغلاق" @click="emit('close')">×</button>
        </div>
        <div class="ff-tabs">
          <button v-for="t in tabs" :key="t[0]" type="button" class="ff-tab" :class="{ on: tab === t[0] }" @click="tab = t[0]">{{ t[1] }}</button>
        </div>

        <div class="ef-b">
          <div v-if="tab === 'data'" class="ff-sections">
            <section v-for="sec in dataSections" :key="sec.title" class="ff-sec" :class="{ wage: sec.wage }">
              <h4>{{ sec.title }}</h4>
              <div v-for="r in sec.rows" :key="r[0]" class="ff-row"><span>{{ r[0] }}</span><b :class="r[2] === 'c' ? 'a9n' : ''">{{ r[1] || '—' }}</b></div>
            </section>
          </div>
          <Addons v-if="tab === 'data'" section="empfile" tab="data" :emp-id="e.id" />

          <div v-else-if="tab === 'ins'">
            <div class="ef-calc">
              <div><small>الأجر التأميني المسجل</small><b>{{ money(cal.rawWage) }}</b></div>
              <div><small>الأجر الشامل</small><b>{{ money(cal.total) }}</b></div>
              <div><small>تاريخ سريان الأجر</small><b>{{ dmyx(cal.wageFrom) }}</b></div>
              <div><small>الأجر المحتسب بعد الحدين</small><b>{{ money(cal.w) }}</b></div>
              <div class="hl"><small>خصم العامل ({{ cal.rule.emp }}%)</small><b>{{ money2(cal.a) }}</b></div>
              <div class="hl"><small>حصة صاحب العمل ({{ cal.rule.er }}%)</small><b>{{ money2(cal.b) }}</b></div>
              <div class="full"><small>إجمالي السداد الشهري عن الموظف — قاعدة من {{ dmyx(cal.rule.from) }}</small><b>{{ money2(cal.a + cal.b) }}</b></div>
            </div>
            <h4 class="ef-sec">سجل الأجر</h4>
            <p class="ef-mut">الأجر المعروف يبدأ من ديسمبر 2026 عند الترحيل. الأقدم من أول فترة معروفة غير معروف ولا يُخترع.</p>
            <div style="overflow:auto">
              <table style="width:100%;border-collapse:collapse;font-size:13px">
                <thead><tr><th>من</th><th>إلى</th><th>تأميني</th><th>شامل</th><th>طريقة الشامل</th><th>السبب</th><th>المصدر</th></tr></thead>
                <tbody><tr v-for="w in wageHist" :key="w.from + w.wage">
                  <td>{{ dmyx(w.from) }}</td><td>{{ w.to ? dmyx(w.to) : 'حتى الآن' }}</td><td>{{ money(w.wage) }}</td><td>{{ money(w.total) }}</td>
                  <td>{{ w.totalMode === 'manual' ? 'يدوي' : 'تلقائي ×1.3' }}</td><td>{{ w.reason || '—' }}</td><td>{{ w.source || '—' }}</td>
                </tr></tbody>
              </table>
            </div>
            <h4 class="ef-sec">تسجيل أجر جديد</h4>
            <p class="ef-mut">الحفظ بيفتح فترة جديدة من تاريخ السريان وبيقفل الفترة اللي قبلها، ومش بيمسح التاريخ.</p>
            <div class="ef-g">
              <div class="ef-f"><label for="ff_wfrom">تاريخ السريان</label><input id="ff_wfrom" type="date" v-model="wageForm.from" class="p-inputtext p-component ef-in" /></div>
              <div class="ef-f"><label for="ff_wwage">الأجر التأميني</label><input id="ff_wwage" type="number" step="0.01" v-model="wageForm.wage" class="p-inputtext p-component ef-in" dir="ltr" /></div>
              <div class="ef-f"><label for="ff_wmode">طريقة الأجر الشامل</label><select id="ff_wmode" v-model="wageForm.totalMode" class="p-inputtext p-component ef-in"><option value="auto">تلقائي: التأميني ×1.3 لأقرب 10</option><option value="manual">يدوي لهذه الفترة</option></select></div>
              <div class="ef-f" v-if="wageForm.totalMode === 'manual'"><label for="ff_wtotal">الأجر الشامل اليدوي</label><input id="ff_wtotal" type="number" step="0.01" v-model="wageForm.total" class="p-inputtext p-component ef-in" dir="ltr" /></div>
              <div class="ef-f"><label for="ff_wreason">سبب التغيير</label><input id="ff_wreason" v-model="wageForm.reason" class="p-inputtext p-component ef-in" autocomplete="off" /></div>
              <div class="ef-f"><label for="ff_wsource">المصدر</label><input id="ff_wsource" v-model="wageForm.source" class="p-inputtext p-component ef-in" autocomplete="off" /></div>
              <div v-if="wageErr" class="ef-msg bad full">{{ wageErr }}</div>
              <div class="full"><button type="button" class="btn" @click="doWagePeriod">تسجيل فترة الأجر</button></div>
            </div>
            <div v-for="n in insNotes" :key="n" class="ef-note warn">{{ n }}</div>
            <div v-if="nid.state === 'ok'" class="ff-grid">
              <div><small>سن المعاش</small><b>{{ dmyx(nid.retire) }}</b></div>
              <div><small>المتبقي</small><b>{{ nid.retired ? 'بلغ السن' : num(Math.max(nid.monthsLeft, 0)) + ' شهر' }}</b></div>
            </div>
            <div v-else class="ef-note">تعذر تحليل الرقم القومي.</div>
            <Addons section="empfile" tab="ins" :emp-id="e.id" />
          </div>

          <div v-else-if="tab === 'docs'">
            <div v-for="d in docsList" :key="d.id" class="ef-doc">
              <span class="tag i">{{ d.kind || 'مستند' }}</span><span class="n">{{ d.name }}</span><small class="ef-mut">{{ sizeTxt(d.size) }}</small>
              <button type="button" class="btn s sm" @click="viewDoc(d)">عرض</button>
            </div>
            <p v-if="!docsList.length" class="ef-mut">لا توجد مستندات</p>
            <div class="ef-scan"><button type="button" class="btn s sm" @click="manageDocs">إدارة المستندات (رفع / حذف)</button></div>
            <Addons section="empfile" tab="docs" :emp-id="e.id" />
          </div>

          <div v-else-if="tab === 'abs'">
            <div v-for="r in absCases" :key="r.c.id" class="ff-note">
              <div class="ff-nt"><b>{{ r.c.status === 'open' ? 'حالة جارية' : r.c.status === 'returned' ? 'رجع واتقفلت' : 'خرج باستمارة 6' }}</b>
                — من {{ ABS.dmy(r.ep.start) }}<template v-if="r.ep.returnDate"> إلى الرجوع {{ ABS.dmy(r.ep.returnDate) }}</template>
                · محسوب {{ num(r.p.episodeDays) }} يوم · المجموع المتقطع {{ num(r.p.total) }} / 20</div>
              <div v-for="w in r.c.warnings" :key="w.key" class="ef-mut">
                {{ w.title }}: تحريرًا في {{ ABS.dmy(w.draftDate) }} · الإرسال {{ ABS.dmy(w.sendDate) }}<template v-if="w.sentDate"> · اتبعث {{ ABS.dmy(w.sentDate) }}</template><template v-if="w.mailNo"> · بريد {{ w.mailNo }}</template>
              </div>
              <div v-if="r.c.form6 && r.c.form6.submittedDate" class="ef-mut">استمارة 6 اتسلمت {{ ABS.dmy(r.c.form6.submittedDate) }} · تاريخ الخروج {{ ABS.dmy(r.c.form6.exitDate) }}</div>
            </div>
            <p v-if="!absCases.length" class="ef-mut">لا توجد حالات انقطاع مسجلة لهذا الموظف.</p>
            <Addons section="empfile" tab="abs" :emp-id="e.id" />
          </div>

          <div v-else-if="tab === 'tl'">
            <div class="ff-chips">
              <button type="button" class="chip" :class="{ on: !tlFilter }" @click="tlFilter = ''">الكل ({{ num(tlAll.length) }})</button>
              <button v-for="c in tlChips" :key="c.k" type="button" class="chip" :class="{ on: tlFilter === c.k }" @click="tlFilter = c.k">{{ c.l }}</button>
              <span class="ef-sp"></span>
              <button type="button" class="ef-lnk" @click="tlDesc = !tlDesc">{{ tlDesc ? 'الأحدث أولًا' : 'الأقدم أولًا' }}</button>
            </div>
            <div class="ff-tl">
              <div v-for="x in tlList" :key="x.key" class="ff-ev" :class="'t-' + x.type">
                <b>{{ x.title }}</b>
                <div v-if="x.detail" class="ff-det">{{ x.detail }}</div>
                <div class="ef-mut">{{ dmyx(x.day) }}<template v-if="x.timed"> · {{ timeTxt(x.ts) }}</template><template v-if="x.user"> · {{ x.user }}</template></div>
              </div>
              <p v-if="!tlList.length" class="ef-mut">لا توجد أحداث</p>
            </div>
            <Addons section="empfile" tab="tl" :emp-id="e.id" />
          </div>

          <div v-else-if="tab === 'mv'">
            <div class="ef-note">الشركة الحالية: <b>{{ cname(e.cid) }}</b></div>
            <div v-for="x in movesList" :key="x.id" class="ff-mvrow">
              <b>{{ x.fromName || cname(x.from) }} ← {{ x.toName || cname(x.to) }}</b>
              <span class="ef-mut">{{ dmyx(x.date) }}<template v-if="x.u"> · {{ x.u }}</template></span>
              <div v-if="x.note" class="ff-det">{{ x.note }}</div>
            </div>
            <p v-if="!movesList.length" class="ef-mut">لا توجد انتقالات مسجَّلة لهذا الموظف.</p>
            <h4 class="ef-sec">نقل إلى شركة أخرى</h4>
            <p v-if="!active" class="ef-mut">لا يمكن نقل موظف مستقيل.</p>
            <div v-else class="ef-g">
              <div class="ef-f" :class="{ 'is-err': mvErr }">
                <label for="ff_mvto">الشركة المنقول إليها</label>
                <select id="ff_mvto" v-model="mvTo" class="p-inputtext p-component ef-in"><option value="">— اختر —</option><option v-for="c in otherComps" :key="c.id" :value="c.id">{{ c.name }}</option></select>
              </div>
              <div class="ef-f">
                <label for="ff_mvdate">تاريخ النقل</label>
                <input id="ff_mvdate" class="p-inputtext p-component ef-in" dir="ltr" inputmode="numeric" maxlength="10" :value="mvDate" @input="mvDate = maskDate($event.target.value)" />
              </div>
              <div class="ef-f"><label for="ff_mvcode">الكود في الشركة الجديدة</label><input id="ff_mvcode" v-model="mvCode" class="p-inputtext p-component ef-in" autocomplete="off" /></div>
              <div class="ef-f"><label for="ff_mvwage">الأجر في الشركة الجديدة</label><input id="ff_mvwage" type="number" step="0.01" v-model="mvWage" class="p-inputtext p-component ef-in" dir="ltr" /></div>
              <div class="ef-f full"><label for="ff_mvnote">ملاحظة</label><input id="ff_mvnote" v-model="mvNote" class="p-inputtext p-component ef-in" autocomplete="off" /></div>
              <div v-if="mvConfirm" class="ef-note warn full">معاينة النقل: من <b>{{ cname(e.cid) }}</b> إلى <b>{{ cname(mvTo) }}</b> من تاريخ <b>{{ mvDate }}</b>، كود <b>{{ mvCode || '—' }}</b>، أجر <b>{{ money(mvWage) }}</b>. السجل القديم هيتقفل قبل تاريخ النقل بانتظار تأكيد الخروج، والسجل الجديد هيبدأ بانتظار تأكيد الدخول.</div>
              <div v-if="mvErr" class="ef-msg bad full">{{ mvErr }}</div>
              <div class="full"><button type="button" class="btn" @click="doMove">{{ mvConfirm ? 'تأكيد النقل' : 'معاينة النقل' }}</button>
                <button v-if="mvConfirm" type="button" class="btn s" @click="mvConfirm = false">رجوع</button></div>
            </div>
          </div>

          <div v-else-if="tab === 'nt'">
            <div class="ef-f" :class="{ 'is-err': ntErr }">
              <label for="ff_nt">ملاحظة جديدة</label>
              <textarea id="ff_nt" v-model="ntText" class="p-inputtext p-component ef-in ff-ta" rows="3" maxlength="2000"></textarea>
              <div v-if="ntErr" class="ef-msg bad">{{ ntErr }}</div>
              <div class="ff-row"><label class="ef-chk"><input v-model="ntPin" type="checkbox" /> تثبيت في أعلى الملف</label><span class="ef-sp"></span><button type="button" class="btn" @click="doNote">إضافة</button></div>
            </div>
            <div v-for="n in notesAct" :key="n.id" class="ff-note" :class="{ pin: n.pin }">
              <div class="ff-nt">{{ n.text }}</div>
              <div class="ff-row"><span class="ef-mut"><template v-if="n.pin">📌 </template>{{ n.u }} · {{ dmyx(new Date(n.t).toISOString().slice(0, 10)) }} {{ timeTxt(n.t) }}</span><span class="ef-sp"></span>
                <button type="button" class="ef-lnk" @click="togglePin(n)">{{ n.pin ? 'إلغاء التثبيت' : 'تثبيت' }}</button>
                <button type="button" class="ef-lnk" @click="arch(n)">أرشفة</button></div>
            </div>
            <p v-if="!notesAct.length" class="ef-mut">لا توجد ملاحظات.</p>
            <button v-if="notesArch.length" type="button" class="ef-lnk" @click="showArch = !showArch">{{ showArch ? 'إخفاء' : 'عرض' }} المؤرشفة ({{ num(notesArch.length) }})</button>
            <template v-if="showArch">
              <div v-for="n in notesArch" :key="n.id" class="ff-note arch">
                <div class="ff-nt">{{ n.text }}</div>
                <div class="ff-row"><span class="ef-mut">{{ n.u }} · {{ dmyx(new Date(n.t).toISOString().slice(0, 10)) }}</span><span class="ef-sp"></span>
                  <button type="button" class="ef-lnk" @click="restore(n)">استعادة</button>
                  <button type="button" class="ef-lnk bad" @click="del(n)">{{ confirmDel === n.id ? 'تأكيد الحذف النهائي' : 'حذف نهائي' }}</button></div>
              </div>
            </template>
          </div>
        </div>

        <div class="ef-f2">
          <button type="button" class="btn" @click="emit('edit', e.id)">تعديل</button>
          <button type="button" class="btn s" @click="printForm">طباعة استمارة التأمينات</button>
          <button type="button" class="btn s" @click="dossier">حافظة الملف A4</button>
          <span class="ef-sp"></span>
          <button type="button" class="btn s" @click="emit('close')">إغلاق</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
