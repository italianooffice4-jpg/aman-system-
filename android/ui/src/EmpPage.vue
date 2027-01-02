<script setup>
// صفحة «الموظفون المؤمن عليهم» — Vue 3 + PrimeVue.
// تقرأ نفس البيانات والدوال القديمة (S, EL, calc, cn, prof, editE ...) فلا تغيير في البيانات ولا في المنطق.
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import Addons from './Addons.vue';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import SearchBox from './SearchBox.vue';
import DropPanel from './DropPanel.vue';
import { getAdv, setAdv, distinctJobs } from './core/search.js';
import { listViews, saveView, removeView } from './core/prefs.js';
import { settlements, settleCalc, migrateSettlements, saveSettlement, deleteSettlement } from './core/settlement.js';
import { printHtml } from './core/lists.js';
import { host } from './core/host.js';
import { parseDataSheet } from './core/datasheet.js';
import { upload as docUpload, listOf as docsOf, remove as docRemove } from './core/docs.js';

const ver = ref(0);
// قائمتا «أدوات» وإجراءات الصف: تتقفل بالضغط براها أو Esc أو اختيار إجراء، وفتح واحدة يقفل الباقي
const closeMenus = (except) => document.querySelectorAll('details.emp-tools[open], details.emp-rowmenu[open]').forEach(d => { if (d !== except) d.removeAttribute('open'); });
const placeMenu = (d) => { const m = d.querySelector('.emp-menu'), r = d.querySelector('summary').getBoundingClientRect(); if (!m) return; m.style.position = 'fixed'; m.style.zIndex = '200'; m.style.insetInlineEnd = 'auto'; const w = Math.min(240, innerWidth - 16); m.style.width = w + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px'; const h = m.offsetHeight || 300; m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px'; };
const onDocClick = (ev) => { const d = ev.target.closest && ev.target.closest('details.emp-tools, details.emp-rowmenu'); if (!d) closeMenus(); else if (ev.target.closest('.emp-menu button')) closeMenus(); else { closeMenus(d); setTimeout(() => { if (d.open) placeMenu(d); }, 0); } };
const onDocKey = (ev) => { if (ev.key === 'Escape') closeMenus(); };
onMounted(() => { document.addEventListener('click', onDocClick, true); document.addEventListener('keydown', onDocKey, true); });
onBeforeUnmount(() => { document.removeEventListener('click', onDocClick, true); document.removeEventListener('keydown', onDocKey, true); });

/* ---------- المرشحات (متزامنة مع flt القديم) ---------- */
const q = ref(flt.q || '');
const comp = ref(flt.c || '');
const st = ref(flt.s || '');
const fn = ref(flt.fn || '');
const cfk = ref(flt.k || '');
watch([q, comp, st, fn, cfk], () => {
  flt.q = q.value; flt.c = comp.value; flt.s = st.value; flt.fn = fn.value; flt.k = cfk.value; ep = 0;
}, { immediate: true, flush: 'sync' });

const companies = computed(() => { ver.value; return S.companies.map(c => ({ v: c.id, l: c.name })); });
const statuses = [{ v: 'active', l: 'مؤمن عليه' }, { v: 'resigned', l: 'مستقيل' }];
const chips = computed(() => {
  ver.value;
  const rel = S.emps.filter(e => !e.settlement).map(cfOf);
  return [{ v: '', l: 'كل الحالات' }, ...CFS.map(x => ({ v: x, l: 'رسالة التأكيد: ' + x + ' (' + fm(rel.filter(c => c.st == x).length) + ')' }))];
});
const xLabel = computed(() => { ver.value; return (flt.x ? XL[flt.x] : ''); });

/* ---------- الأعمدة ---------- */
const ALL = [['fno', 'رقم الملف'], ['code', 'الكود'], ['name', 'الموظف'], ['company', 'الشركة'], ['insno', 'الرقم التأميني'], ['nid', 'الرقم القومي'], ['start', 'تاريخ الالتحاق'], ['reqIn', 'طلب الالتحاق'], ['wage', 'الأجر'], ['ded', 'خصم العامل'], ['status', 'الحالة'], ['cf', 'رسالة التأكيد'], ['reqOut', 'طلب الاستقالة'], ['upd', 'آخر تحديث']].map(x => ({ k: x[0], l: x[1] }));
const DEF = ['name', 'company', 'wage', 'status', 'cf', 'upd'];
const HEAD = Object.fromEntries(ALL.map(a => [a.k, a.l]));
const FIELD = { fno: 'fno', code: 'code', name: 'name', company: 'company', insno: 'insno', nid: 'nid', start: 'start', reqIn: 'reqIn', wage: 'wage', ded: 'ded', status: 'active', cf: 'cf', reqOut: 'reqOut', upd: 'upd' };
const NOSORT = ['reqIn', 'reqOut'];
// نفس مفتاح التخزين القديم ins_ui_cols؛ الترتيب المحفوظ = ترتيب العرض. عمود «الموظف» ثابت (لا يُخفى) ويُضاف في موضعه القديم لو غاب.
const loadCols = () => {
  try {
    const j = JSON.parse(localStorage.getItem('ins_ui_cols'));
    if (Array.isArray(j) && j.every(k => ALL.some(a => a.k === k))) {
      const u = [...new Set(j)];
      if (u.join(',') === 'name,company,insno,nid,wage,status,cf,upd') return [...DEF];
      // رقم الملف بقى في المربع نفسه، فالعمود القديم يتشال من أي اختيار محفوظ
      const fi = u.indexOf('fno'); if (fi >= 0) u.splice(fi, 1);
      if (!u.includes('name')) { const at = u.findIndex(k => k !== 'fno' && k !== 'code'); u.splice(at < 0 ? u.length : at, 0, 'name'); }
      return u;
    }
  } catch (e) {}
  return [...DEF];
};
const cols = ref(loadCols());
watch(cols, v => { try { localStorage.setItem('ins_ui_cols', JSON.stringify(v)); } catch (e) {} });
const vis = k => cols.value.includes(k);
const hiddenCols = computed(() => ALL.filter(a => !cols.value.includes(a.k)));
const toggleCol = k => { if (k === 'name') return; cols.value = vis(k) ? cols.value.filter(x => x !== k) : [...cols.value, k]; };
const moveCol = (k, d) => { const a = [...cols.value], i = a.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; cols.value = a; };
const resetCols = () => { cols.value = [...DEF]; };

/* ---------- (47) فلاتر مركبة: الوظيفة/القسم + نطاق الأجر + تاريخ الالتحاق + المستندات (تُطبَّق داخل EL() فتشمل الطباعة والتعيين الجماعي) ---------- */
const adv = reactive(getAdv());
watch(adv, v => { setAdv(v); ep = 0; ver.value++; }, { deep: true, flush: 'sync' });
const advN = computed(() => Object.keys(adv).filter(k => adv[k] !== '').length);
const clearAdvAll = () => { Object.keys(adv).forEach(k => { adv[k] = ''; }); };
const jobs = computed(() => { ver.value; return distinctJobs(); });

/* ---------- اللوحات المنسدلة + (20) العروض المحفوظة ---------- */
const panel = ref('');
const togglePanel = n => { panel.value = panel.value === n ? '' : n; };
const views = ref(listViews('emp'));
const viewName = ref('');
const reloadViews = () => { views.value = listViews('emp'); };

/* ---------- البيانات ---------- */
const list = computed(() => {
  // يعتمد صراحةً على خانات البحث والفلاتر: EL() القديمة تقرأ flt (متغير عادي غير تفاعلي)،
  // فبدون قراءة هذه القيم هنا لا يُعاد حساب القائمة عند الكتابة/الاختيار إلا بعد مغادرة الشاشة والرجوع.
  ver.value; q.value; comp.value; st.value; fn.value; cfk.value;
  const m = FNM();
  return EL().filter(e => !e.archived || q.value).map(e => {
    const r = calc(e), c = cfOf(e);
    return {
      id: e.id, fno: m.get(e.id) || 0, code: e.code || '', name: e.name || '', job: e.job || '', company: cn(e.cid),
      insno: e.insno || '', nid: e.nid || '', start: e.start || '', reqIn: e.reqIn || '', reqInDate: e.reqInDate || '',
      wage: +e.wage || 0, ded: e.status === 'active' ? r.a : null, active: e.status === 'active', rtype: e.rtype || 'مستقيل', end: e.end || '',
      cf: c.st || '', cfDt: c.dt, cfNote: c.note, cfKind: c.k, reqOut: e.reqOut || '', reqOutDate: e.reqOutDate || '', upd: e._u || 0, nd: (e.docs || []).length
    };
  });
});

const SORTMAP = { fno: 'fno', _u: 'upd', name: 'name', cid: 'company', insno: 'insno', nid: 'nid', start: 'start', wage: 'wage', status: 'active', cf: 'cf', code: 'code' };
const sf = ref(SORTMAP[es.k] || 'upd');
const so = ref(es.d || -1);
const onSort = e => { sf.value = e.sortField; so.value = e.sortOrder; };

const snapshotView = () => ({ q: q.value, comp: comp.value, st: st.value, fn: fn.value, cfk: cfk.value, adv: { ...adv }, cols: [...cols.value], sf: sf.value, so: so.value });
function saveCurrentView() {
  const n = viewName.value.trim();
  if (!n) { toast('اكتب اسمًا للعرض أولًا'); return; }
  saveView('emp', n, snapshotView()); viewName.value = ''; reloadViews();
  toast('تم حفظ العرض «' + n + '»', 1);
}
function applyView(v) {
  const x = v.state || {};
  q.value = x.q || ''; fn.value = x.fn || ''; st.value = x.st || ''; cfk.value = x.cfk || '';
  comp.value = companies.value.some(c => c.v === x.comp) ? x.comp : '';
  Object.keys(adv).forEach(k => { adv[k] = (x.adv && x.adv[k]) || ''; });
  if (Array.isArray(x.cols) && x.cols.includes('name') && x.cols.every(k => ALL.some(a => a.k === k))) cols.value = [...x.cols];
  if (x.sf) { sf.value = x.sf; so.value = x.so || -1; }
  panel.value = ''; ver.value++;
}
const dropView = id => { removeView(id); reloadViews(); };

const stats = computed(() => {
  ver.value;
  const scope = S.emps.filter(e => !e.settlement && !e.archived && (!comp.value || e.cid === comp.value));
  const act = scope.filter(e => e.status === 'active');
  return {
    active: act.length,
    waiting: scope.filter(e => cfOf(e).st === CFS[0]).length,
    resigned: scope.filter(e => e.status === 'resigned').length,
    wages: act.reduce((a, e) => a + (calc(e).w || 0), 0),
    scope: comp.value ? cn(comp.value) : 'كل الشركات',
  };
});
const WAIT = CFS[0];
const statFilter = (kind) => {
  settleOpen.value = false;
  if (kind === 'active') { st.value = st.value === 'active' ? '' : 'active'; cfk.value = ''; }
  else if (kind === 'resigned') { st.value = st.value === 'resigned' ? '' : 'resigned'; cfk.value = ''; }
  else if (kind === 'waiting') { cfk.value = cfk.value === CFS[0] ? '' : CFS[0]; st.value = ''; }
};
const cfSev = s => (s === CFS[1] ? 'success' : s === CFS[0] ? 'warn' : s === CFS[2] ? 'danger' : 'secondary');
const rowClass = r => (r.active ? '' : 'row-out');

/* ---------- ربط الدوال القديمة ---------- */
const sheetInput = ref(null);
const onSheet = async (ev) => {
  const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  const r = parseDataSheet(await file.text(), S.companies);
  if (r.error) return toast(r.error);
  if (!host.openEmpForm) return toast('شاشة الموظف مش جاهزة دلوقتي');
  host.openEmpForm('', { prefill: r.prefill, sheetPhoto: r.photo, sheetKind: r.docKind });
};
const L = {
  prof: id => prof(id), form: id => frmFor(id), docs: id => docs(id), edit: id => editE(id),
  toggle: id => toggle(id), del: id => delE(id), cf: id => cfEdit(id),
  sortFn: () => sortFn(), bulk: () => cfBulk(), clrx: () => clrx(),
  old: () => amanSwitchUI(false), add: () => editE()
};
/* ---------- إخفاء الأرقام القومية والتأمينية (نفس زر الشريط العلوي ومفتاح aman_mask) ----------
   الزر العلوي يعيد رسم الصفحة (go) فتُعاد قراءة الحالة عند التركيب. الضغط على رقم يكشفه هو فقط. */
const shown = ref(new Set());
const mkey = (id, f) => id + ':' + f;
const mval = (id, f, v) => {
  if (!v) return '—';
  return shown.value.has(mkey(id, f)) ? v : window.a9.mv(v);
};
const flip = (id, f) => {
  const k = mkey(id, f), n = new Set(shown.value);
  n.has(k) ? n.delete(k) : n.add(k);
  shown.value = n;
};
const maskTip = () => 'اضغط لإظهار/إخفاء هذا الرقم فقط';

const icon = (n, s) => ic(n, s || 16);
const dateH = s => fd(s);
const money = n => mny(n);
const num = n => fm(n);
const money2 = n => m2(n);
const updTxt = t => upd({ _u: t });
const initials = n => ini(n);

/* ---------- حالات التسوية المالية ---------- */
const settleOpen = ref(false);
const settleFormOpen = ref(false);
const settleForm = reactive({ id: '', name: '', wage: '', total: '', start: '', end: '', cid: '', inspDate: '' });
const settleCardId = ref('');
const settleDel = ref('');
const settleList = computed(() => { ver.value; return settlements().map(e => ({ ...e, company: cn(e.cid), calc: settleCalc(e), totalW: e.total || Math.round(e.wage * 1.3 / 10) * 10, calcT: settleCalc(e).t })); });
const settleTotal = computed(() => settleList.value.reduce((a, e) => a + e.calc.t, 0));
const settleReset = () => Object.assign(settleForm, { id: '', name: '', wage: '', total: '', start: '', end: '', inspDate: '', cid: comp.value || (S.companies[0] && S.companies[0].id) || '' });
const settleNew = () => { settleReset(); settleFiles.in = []; settleFiles.out = []; settleFormOpen.value = true; };
const settleEdit = e => { Object.assign(settleForm, { id: e.id, name: e.name, wage: e.wage, total: e.total || Math.round(e.wage * 1.3 / 10) * 10, start: e.start || '', end: e.end || '', inspDate: e.inspDate || '', cid: e.cid || '' }); settleFormOpen.value = true; };
const settleFiles = reactive({ in: [], out: [] });
const settlePick = (k, ev) => { settleFiles[k] = [...settleFiles[k], ...ev.target.files]; ev.target.value = ''; };
/* مسح ضوئي لاستمارتي الدخول والخروج بنفس آلية مستندات الموظف (scanDoc/scanLatest وSC وحدث aman:sc) */
const settleScanTarget = ref(null); // { where: 'form'|'card', k: 'in'|'out' }
const settleScan = (where, k, mode) => { settleScanTarget.value = { where, k }; try { if (typeof scanDoc !== 'function') { toast('المسح متاح في نسخة سطح المكتب'); return; } scanDoc(mode); } catch (e) { toast('تعذر بدء المسح'); } };
const settleLatest = (where, k) => { settleScanTarget.value = { where, k }; try { if (typeof scanLatest !== 'function') { toast('المسح متاح في نسخة سطح المكتب'); return; } scanLatest(); } catch (e) { toast('تعذر جلب آخر مسح'); } };
const settleOnSc = async () => { const t = settleScanTarget.value; if (!t || !(typeof SC !== 'undefined' && SC && SC.length)) return;
  const files = SC.slice(); try { SC = []; if (typeof scl === 'function') scl(); } catch (e) { /* لا شيء */ }
  settleScanTarget.value = null;
  if (t.where === 'form') { settleFiles[t.k] = [...settleFiles[t.k], ...files]; toast('اتمسحت ' + files.length + ' صفحة لاستمارة ' + (t.k === 'in' ? 'الدخول' : 'الخروج'), 1); }
  else if (settleCard.value) { await docUpload(settleCard.value.id, files, t.k === 'in' ? 'التحاق' : 'استقالة'); ver.value++; toast('اتحفظ الممسوح في مستندات الحالة', 1); } };
onMounted(() => window.addEventListener('aman:sc', settleOnSc));
onBeforeUnmount(() => window.removeEventListener('aman:sc', settleOnSc));
const settleSave = async () => { const r = saveSettlement(settleForm); if (r.err) { toast(r.err); return; }
  if (settleFiles.in.length) await docUpload(r.id, settleFiles.in, 'التحاق');
  if (settleFiles.out.length) await docUpload(r.id, settleFiles.out, 'استقالة');
  settleFiles.in = []; settleFiles.out = [];
  toast('اتحفظت حالة التسوية المالية', 1); settleReset(); settleFormOpen.value = false; ver.value++; };
/* بطاقة الحالة نافذة منبثقة (modal) زي بطاقة الموظف: تبويبات منفصلة، ولا تُغلق بالضغط براها.
   البطاقة مشتقة من القائمة بالمعرّف، فتتحدث فورًا بعد التعديل/رفع مستند وتختفي لو اتحذفت الحالة. */
const settleCard = computed(() => settleList.value.find(e => e.id === settleCardId.value) || null);
const settleTab = ref('data');
const openSettleCard = e => { settleCardId.value = e.id; settleTab.value = 'data'; };
const closeSettleCard = () => { settleCardId.value = ''; };
/* Esc ورجوع أندرويد (يرسل Escape على document): يقفل الطبقة الأعلى أولًا — نموذج التعديل ثم البطاقة.
   capture على window عشان يوصل حدث الرجوع، ونسيب Esc لنافذة قديمة/OCR فوقنا إن وُجدت. */
const onSettleKey = ev => {
  if (ev.key !== 'Escape' || (!settleFormOpen.value && !settleCardId.value)) return;
  const lm = document.getElementById('modal');
  if ((lm && lm.classList.contains('on')) || document.querySelector('.ocr-ov')) return;
  ev.stopPropagation(); ev.preventDefault();
  if (settleFormOpen.value) settleFormOpen.value = false; else closeSettleCard();
};
onMounted(() => window.addEventListener('keydown', onSettleKey, true));
onBeforeUnmount(() => window.removeEventListener('keydown', onSettleKey, true));
const settlePeriods = computed(() => { ver.value; if (!settleCard.value) return []; const nm = nz(settleCard.value.name); return settleList.value.filter(e => nz(e.name) === nm).sort((a, b) => String(a.start).localeCompare(String(b.start))); });
const settleDocs = computed(() => { ver.value; return settleCard.value ? docsOf(settleCard.value.id) : []; });
const settleDocUp = async (kind, ev) => { if (!settleCard.value || !ev.target.files.length) return; await docUpload(settleCard.value.id, [...ev.target.files], kind); ev.target.value = ''; ver.value++; };
const settleDocDel = async id => { await docRemove(settleCard.value.id, id); ver.value++; };
const settleRemove = id => { if (settleDel.value !== id) { settleDel.value = id; return; } deleteSettlement(id); settleDel.value = ''; ver.value++; };
const settlePrint = () => {
  const rows = settleList.value.map(e => '<tr><td>' + e.name + '</td><td>' + e.company + '</td><td>' + money(e.wage) + '</td><td>' + money(e.total || Math.round(e.wage * 1.3 / 10) * 10) + '</td><td>' + dateH(e.start) + '</td><td>' + dateH(e.end) + '</td><td>' + dateH(e.inspDate) + '</td><td>' + money2(e.calc.a) + '</td><td>' + money2(e.calc.b) + '</td><td>' + money2(e.calc.t) + '</td></tr>').join('');
  printHtml('حالات التسوية المالية', '<p>اشتراك شهر واحد إجمالي حصة العامل والشركة، والتحمل كله على الشركة.</p><table><tr><th>الاسم</th><th>الشركة</th><th>أجر الاشتراك</th><th>الأجر الشامل</th><th>الدخول</th><th>الخروج</th><th>تاريخ التفتيشة</th><th>حصة العامل</th><th>حصة الشركة</th><th>الإجمالي على الشركة</th></tr>' + rows + '<tr><th colspan="9">الإجمالي</th><th>' + money2(settleTotal.value) + '</th></tr></table>');
};
watch(() => settleForm.wage, (w, old) => { const auto = v => Math.round((+v || 0) * 1.3 / 10) * 10; if (!settleForm.total || +settleForm.total === auto(old)) settleForm.total = auto(w) || ''; });
onMounted(() => { if (migrateSettlements()) ver.value++; settleReset(); });

function refresh() {
  // مزامنة المرشحات المحلية مع flt العام: التطبيق الدائم لا يعيد التركيب،
  // وaGo يستبدل flt كاملاً ثم ينتقل لنفس الصفحة — بلا هذه المزامنة تبقى
  // المرشحات القديمة (phase4 #59). المراقب يجعلها بلا أثر إن لم يتغيّر flt.
  q.value = flt.q || ''; comp.value = flt.c || ''; st.value = flt.s || ''; fn.value = flt.fn || ''; cfk.value = flt.k || '';
  ver.value++;
  // الطباعة القديمة تنسخ #rows: نملؤه (مخفياً) فقط عند وضع «اطبع الكل»
  if (typeof PRALL !== 'undefined' && PRALL) { const h = document.getElementById('rows'); if (h) { h.innerHTML = empTable(EL()); try { window.a9.pass(); } catch (e) {} } }
}
defineExpose({ refresh });
</script>

<template>
  <div class="card aman-ui noprint">
    <div class="emp-head">
      <h2>الموظفون المؤمن عليهم</h2>
      <span class="ef-sp"></span>
      <details class="emp-tools"><summary>⋯ أدوات</summary>
        <div class="emp-menu">
          <button type="button" @click="togglePanel('views')">العروض المحفوظة<template v-if="views.length"> ({{ views.length }})</template></button>
          <button type="button" @click="L.sortFn">ترتيب الملفات</button>
          <button type="button" @click="L.bulk">حالة التأكيد للمعروض</button>
          <button type="button" @click="sheetInput && sheetInput.click()">تسجيل من ورقة بيانات</button>
          <button type="button" @click="L.old">الشكل القديم</button>
        </div>
      </details>
      <Button size="small" label="+ إضافة موظف" @click="L.add" />
      <input ref="sheetInput" type="file" accept=".json,application/json" hidden @change="onSheet" />
    </div>
    <div class="emp-stats">
      <button type="button" class="emp-stat" :class="{ on: st === 'active' }" title="عرض المؤمن عليهم فقط" @click="statFilter('active')"><small>المؤمن عليهم · {{ stats.scope }}</small><b class="g">{{ num(stats.active) }}</b></button>
      <button type="button" class="emp-stat" :class="{ on: cfk === WAIT }" title="عرض بانتظار التأكيد فقط" @click="statFilter('waiting')"><small>بانتظار التأكيد · {{ stats.scope }}</small><b class="y">{{ num(stats.waiting) }}</b></button>
      <button type="button" class="emp-stat" :class="{ on: st === 'resigned' }" title="عرض المستقيلين فقط" @click="statFilter('resigned')"><small>مستقيلون · {{ stats.scope }}</small><b class="r">{{ num(stats.resigned) }}</b></button>
      <div class="emp-stat"><small>إجمالي أجور الاشتراك · {{ stats.scope }}</small><b>{{ money(stats.wages) }}</b></div>
      <button type="button" class="emp-stat" :class="{ on: settleOpen }" title="عرض حالات التسوية المالية" @click="settleOpen = !settleOpen"><small>حالات التسوية المالية</small><b>{{ num(settleList.length) }}</b></button>
    </div>
    <div v-if="settleOpen" class="emp-views">
      <div class="dp-h">حالات التسوية المالية — اشتراك شهر واحد إجمالي على الشركة، بلا ملف موظف</div>
      <div class="tb">
        <Button size="small" label="+ تسجيل حالة جديدة" @click="settleNew" />
        <Button size="small" severity="secondary" outlined label="طباعة كشف" :disabled="!settleList.length" @click="settlePrint" />
        <span class="mut2">الإجمالي على الشركة: <b>{{ money2(settleTotal) }}</b></span>
      </div>
    </div>
    <div v-if="!settleOpen" class="chips2">
      <Button v-for="c in chips" :key="c.v" :label="c.l" size="small" rounded :outlined="cfk !== c.v" @click="cfk = c.v" />
    </div>

    <div v-if="!settleOpen" class="tb">
      <SearchBox v-model="q" class="grow" placeholder="بحث بالاسم أو الكود أو رقم الملف أو الرقم التأميني أو القومي" />
      <Select v-model="comp" :options="companies" optionLabel="l" optionValue="v" placeholder="كل الشركات" showClear style="min-width: 11rem" />
      <Select v-model="st" :options="statuses" optionLabel="l" optionValue="v" placeholder="كل الحالات" showClear style="min-width: 9rem" />
      <InputText v-model="fn" type="number" min="1" placeholder="رقم الملف" title="ابحث برقم الملف" style="width: 8rem" />
      <div class="dpw">
        <Button size="small" severity="secondary" outlined data-dp-trigger title="إظهار الأعمدة وترتيبها" @click="togglePanel('cols')"><span v-html="icon('list', 14)"></span> الأعمدة ({{ cols.length }})</Button>
        <DropPanel :open="panel === 'cols'" width="300px" @close="panel = ''">
          <div class="dp-h">الأعمدة بترتيب العرض</div>
          <div v-for="(k, i) in cols" :key="k" class="dp-r">
            <span class="dp-t">{{ HEAD[k] }}</span>
            <button type="button" class="dp-b" :disabled="i === 0" title="تحريك لليمين" @click="moveCol(k, -1)">→</button>
            <button type="button" class="dp-b" :disabled="i === cols.length - 1" title="تحريك لليسار" @click="moveCol(k, 1)">←</button>
            <button type="button" class="dp-b" :disabled="k === 'name'" title="إخفاء" @click="toggleCol(k)">×</button>
          </div>
          <div v-if="hiddenCols.length" class="dp-h">أعمدة مخفية</div>
          <div v-for="a in hiddenCols" :key="a.k" class="dp-r">
            <span class="dp-t mut2">{{ a.l }}</span>
            <button type="button" class="dp-b dp-add" @click="toggleCol(a.k)">+ إظهار</button>
          </div>
          <div class="dp-f"><Button size="small" text severity="secondary" label="الترتيب الافتراضي" @click="resetCols" /></div>
        </DropPanel>
      </div>
      <div class="dpw">
        <Button size="small" severity="secondary" :outlined="!advN" data-dp-trigger title="فلاتر مركبة" @click="togglePanel('adv')"><span v-html="icon('sliders', 14)"></span> فلاتر متقدمة<template v-if="advN"> ({{ advN }})</template></Button>
        <DropPanel :open="panel === 'adv'" width="340px" @close="panel = ''">
          <div class="dp-h">القسم / الوظيفة</div>
          <select v-model="adv.job" class="p-inputtext p-component at-in"><option value="">الكل</option><option v-for="j in jobs" :key="j" :value="j">{{ j }}</option></select>
          <div class="dp-h">نطاق الأجر</div>
          <div class="dp-2"><input v-model="adv.wmin" type="number" min="0" class="p-inputtext p-component at-in" placeholder="من" /><input v-model="adv.wmax" type="number" min="0" class="p-inputtext p-component at-in" placeholder="إلى" /></div>
          <div class="dp-h">تاريخ الالتحاق</div>
          <div class="dp-2"><input v-model="adv.dfrom" type="date" class="p-inputtext p-component at-in" /><input v-model="adv.dto" type="date" class="p-inputtext p-component at-in" /></div>
          <div class="dp-h">المستندات</div>
          <select v-model="adv.docs" class="p-inputtext p-component at-in"><option value="">الكل</option><option value="has">لديه مستندات</option><option value="none">بدون مستندات</option></select>
          <p class="mut2 dp-n">حالة الاستمارة (رسالة التأكيد) تُختار من الأزرار أعلى الجدول وتُجمع مع هذه الفلاتر.</p>
          <div class="dp-f"><Button size="small" text severity="secondary" label="مسح الفلاتر المتقدمة" :disabled="!advN" @click="clearAdvAll" /></div>
        </DropPanel>
      </div>
      <Button v-if="xLabel" size="small" rounded :label="xLabel + ' ✕'" @click="L.clrx" />
    </div>
    <div v-if="!settleOpen && panel === 'views'" class="emp-views">
      <div class="dp-h">حفظ العرض الحالي (الفلاتر + الأعمدة + الترتيب)</div>
      <div class="dp-2"><input v-model="viewName" class="p-inputtext p-component at-in" placeholder="اسم العرض" maxlength="40" @keydown.enter.prevent="saveCurrentView" /><Button size="small" label="حفظ" @click="saveCurrentView" /></div>
      <div v-if="views.length" class="dp-h">العروض المحفوظة</div>
      <p v-else class="mut2 dp-n">لا توجد عروض محفوظة بعد.</p>
      <div v-for="v in views" :key="v.id" class="dp-r">
        <button type="button" class="dp-t dp-link" @click="applyView(v)">{{ v.name }}</button>
        <button type="button" class="dp-b" title="حذف" @click="dropView(v.id)">×</button>
      </div>
      <button type="button" class="btn sm" @click="panel = ''">إغلاق</button>
    </div>

    <div v-if="!settleOpen" data-gridnav tabindex="0">
      <DataTable :value="list" dataKey="id" :rowClass="rowClass" scrollable paginator :rows="25" :rowsPerPageOptions="[25, 50, 100, 200]"
        paginatorTemplate="FirstPageLink PrevPageLink CurrentPageReport NextPageLink LastPageLink RowsPerPageDropdown"
        currentPageReportTemplate="{first} – {last} من {totalRecords} موظف"
        :sortField="sf" :sortOrder="so" @sort="onSort">
        <template #empty>لا توجد نتائج</template>

        <Column v-for="k in cols" :key="k" :field="FIELD[k]" :header="HEAD[k]" :sortable="!NOSORT.includes(k)">
          <template #body="{ data: r }">
            <span v-if="k === 'fno'" class="fnb2" :title="'رقم الملف في ' + r.company">{{ r.fno }}</span>
            <template v-else-if="k === 'code'">{{ r.code }}</template>
            <div v-else-if="k === 'name'" class="who2" @click="L.prof(r.id)">
              <div class="av fnbox">{{ r.fno || initials(r.name) }}</div>
              <div><b>{{ r.name }}</b><div class="mut2">{{ r.job }}<template v-if="r.code"> · كود {{ r.code }}</template></div></div>
            </div>
            <template v-else-if="k === 'company'">{{ r.company }}</template>
            <span v-else-if="k === 'insno'" class="a9n mkc" :title="maskTip()" @click="flip(r.id, 'insno')">{{ mval(r.id, 'insno', r.insno) }}</span>
            <span v-else-if="k === 'nid'" class="a9n mkc" :title="maskTip()" @click="flip(r.id, 'nid')">{{ mval(r.id, 'nid', r.nid) }}</span>
            <span v-else-if="k === 'start'" v-html="dateH(r.start)"></span>
            <template v-else-if="k === 'reqIn'">
              <template v-if="r.reqIn">{{ r.reqIn }}<div class="mut2" v-html="dateH(r.reqInDate)"></div></template>
              <template v-else>—</template>
            </template>
            <span v-else-if="k === 'wage'" class="emp-wage">{{ money(r.wage) }}</span>
            <template v-else-if="k === 'ded'">{{ r.ded === null ? '—' : money2(r.ded) }}</template>
            <template v-else-if="k === 'status'">
              <span v-if="r.active" class="p-tag p-component p-tag-success"><span class="p-tag-label">مؤمن عليه</span></span>
              <template v-else><span class="p-tag p-component p-tag-danger"><span class="p-tag-label">{{ r.rtype }}</span></span><div class="mut2" v-html="dateH(r.end)"></div></template>
            </template>
            <div v-else-if="k === 'cf'" class="cfcell" title="اضغط لتحديث الحالة" @click="L.cf(r.id)">
              <span class="p-tag p-component" :class="'p-tag-' + cfSev(r.cf)"><span class="p-tag-label">{{ r.cf || 'غير محدد' }}</span></span>
              <div class="mut2">{{ r.cfKind === 'out' ? 'خروج' : 'دخول' }}<template v-if="r.cfDt"> · <span v-html="dateH(r.cfDt)"></span></template></div>
              <div v-if="r.cfNote" class="mut2" :title="r.cfNote" style="max-width: 150px; overflow: hidden; text-overflow: ellipsis">{{ r.cfNote }}</div>
            </div>
            <template v-else-if="k === 'reqOut'">
              <template v-if="r.reqOut">{{ r.reqOut }}<div class="mut2" v-html="dateH(r.reqOutDate)"></div></template>
              <template v-else>—</template>
            </template>
            <span v-else-if="k === 'upd'" class="mut2">{{ updTxt(r.upd) }}</span>
          </template>
        </Column>

        <Column header="">
          <template #body="{ data: r }">
            <details class="emp-rowmenu"><summary title="إجراءات الموظف">⋯</summary>
              <div class="emp-menu">
                <button type="button" @click="L.prof(r.id)">فتح الملف</button>
                <button type="button" @click="L.edit(r.id)">تعديل</button>
                <button type="button" @click="L.form(r.id)">طباعة استمارة التأمينات</button>
                <button type="button" @click="L.docs(r.id)">المستندات ({{ r.nd }})</button>
                <button type="button" @click="L.toggle(r.id)">{{ r.active ? 'تسجيل خروج' : 'إعادة تعيين' }}</button>
                <button type="button" class="danger" @click="L.del(r.id)">حذف</button>
              </div>
            </details>
          </template>
        </Column>
      </DataTable>
    </div>
    <div v-if="settleOpen" data-gridnav tabindex="0">
      <DataTable :value="settleList" dataKey="id" scrollable paginator :rows="25" :rowsPerPageOptions="[25, 50, 100, 200]"
        paginatorTemplate="FirstPageLink PrevPageLink CurrentPageReport NextPageLink LastPageLink RowsPerPageDropdown"
        currentPageReportTemplate="{first} – {last} من {totalRecords} حالة تسوية مالية">
        <template #empty>لا توجد حالات تسوية مالية بعد</template>
        <Column field="name" header="الاسم" sortable>
          <template #body="{ data: e }">
            <div class="who2" title="فتح بطاقة الحالة" @click="openSettleCard(e)">
              <div class="av fnbox">{{ initials(e.name) }}</div>
              <div><b>{{ e.name }}</b><div class="mut2">حالة تسوية مالية</div></div>
            </div>
          </template>
        </Column>
        <Column field="wage" header="أجر الاشتراك" sortable><template #body="{ data: e }"><span class="emp-wage">{{ money(e.wage) }}</span></template></Column>
        <Column field="totalW" header="الأجر الشامل" sortable><template #body="{ data: e }">{{ money(e.totalW) }}</template></Column>
        <Column field="start" header="الدخول" sortable><template #body="{ data: e }"><span v-html="dateH(e.start)"></span></template></Column>
        <Column field="end" header="الخروج" sortable><template #body="{ data: e }"><span v-html="dateH(e.end)"></span></template></Column>
        <Column field="inspDate" header="تاريخ التفتيشة" sortable><template #body="{ data: e }"><span v-if="e.inspDate" v-html="dateH(e.inspDate)"></span><template v-else>—</template></template></Column>
        <Column field="company" header="الشركة" sortable />
        <Column field="calcT" header="قيمة التسوية على الشركة" sortable><template #body="{ data: e }"><b>{{ money2(e.calcT) }}</b><div class="mut2">عامل {{ money2(e.calc.a) }} + شركة {{ money2(e.calc.b) }}</div></template></Column>
        <Column header="">
          <template #body="{ data: e }">
            <details class="emp-rowmenu"><summary title="إجراءات الحالة">⋯</summary>
              <div class="emp-menu">
                <button type="button" @click="openSettleCard(e)">فتح البطاقة</button>
                <button type="button" @click="settleEdit(e)">تعديل</button>
                <button type="button" class="danger" @click="settleRemove(e.id)">{{ settleDel === e.id ? 'تأكيد الحذف' : 'حذف' }}</button>
              </div>
            </details>
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
  <!-- بطاقة حالة التسوية: نافذة منبثقة بتبويبات منفصلة زي بطاقة الموظف، بلا إغلاق بالضغط براها -->
  <Teleport to="body">
    <div v-if="settleCard" class="aman-ui ef-ov">
      <div class="ef-box ef-wide" data-settle-card role="dialog" aria-modal="true" :aria-label="'بطاقة حالة تسوية مالية ' + settleCard.name">
        <div class="ef-h ff-head">
          <div class="av fnbox">{{ initials(settleCard.name) }}</div>
          <div class="ff-who">
            <b>{{ settleCard.name }}</b>
            <span class="ef-mut">حالة تسوية مالية · {{ settleCard.company }}</span>
          </div>
          <span class="ef-sp"></span>
          <button type="button" class="ef-lnk" @click="settleEdit(settleCard)">تعديل</button>
          <button type="button" class="ef-x" aria-label="إغلاق" @click="closeSettleCard">×</button>
        </div>
        <div class="ff-tabs">
          <button type="button" class="ff-tab" :class="{ on: settleTab === 'data' }" @click="settleTab = 'data'">البيانات</button>
          <button type="button" class="ff-tab" :class="{ on: settleTab === 'tl' }" @click="settleTab = 'tl'">السجل الزمني</button>
          <button type="button" class="ff-tab" :class="{ on: settleTab === 'docs' }" @click="settleTab = 'docs'">المستندات ({{ num(settleDocs.length) }})</button>
        </div>
        <div class="ef-b">
          <div v-if="settleTab === 'data'" class="ff-sections">
            <section class="ff-sec wage">
              <h4>الأجر وقيمة التسوية</h4>
              <div class="ff-row"><span>شهر واحد على الشركة</span><b>{{ money2(settleCard.calc.t) }}</b></div>
              <div class="ff-row"><span>حصة العامل</span><b>{{ money2(settleCard.calc.a) }}</b></div>
              <div class="ff-row"><span>حصة الشركة</span><b>{{ money2(settleCard.calc.b) }}</b></div>
              <div class="ff-row"><span>أجر الاشتراك</span><b>{{ money(settleCard.wage) }}</b></div>
              <div class="ff-row"><span>الأجر الشامل</span><b>{{ money(settleCard.total || Math.round(settleCard.wage * 1.3 / 10) * 10) }}</b></div>
            </section>
            <section class="ff-sec">
              <h4>بيانات الحالة</h4>
              <div class="ff-row"><span>الشركة</span><b>{{ settleCard.company }}</b></div>
              <div class="ff-row"><span>الدخول</span><b v-html="dateH(settleCard.start)"></b></div>
              <div class="ff-row"><span>الخروج</span><b v-html="dateH(settleCard.end)"></b></div>
              <div class="ff-row"><span>دخل في تفتيشة بتاريخ</span><b v-if="settleCard.inspDate" v-html="dateH(settleCard.inspDate)"></b><b v-else>غير مسجل — عدّل الحالة وأضف تاريخ التفتيشة</b></div>
            </section>
          </div>
          <div v-else-if="settleTab === 'tl'">
            <h4 class="ef-sec">السجل الزمني — {{ num(settlePeriods.length) }} فترة</h4>
            <div class="ff-tl">
              <div v-for="p in settlePeriods" :key="p.id" class="ff-ev t-hire">
                <b>دخول <span v-html="dateH(p.start)"></span> · خروج <span v-html="dateH(p.end)"></span></b>
                <div class="ff-det">تفتيشة <template v-if="p.inspDate"><span v-html="dateH(p.inspDate)"></span></template><template v-else>غير مسجلة</template> · {{ p.company }} · شهر واحد على الشركة {{ money2(p.calc.t) }}</div>
              </div>
            </div>
          </div>
          <div v-else>
            <p v-if="!settleDocs.length" class="mut2">لا مستندات بعد — ارفع صور استمارتي الدخول والخروج.</p>
            <div v-for="d in settleDocs" :key="d.id" class="ff-note"><div class="ff-row"><span><b>{{ d.kind || 'أخرى' }}</b> · {{ d.name }}</span><button type="button" class="dp-b" @click="settleDocDel(d.id)">حذف</button></div></div>
            <div class="ff-sections">
              <section class="ff-sec">
                <h4>استمارة الدخول</h4>
                <label>اختيار ملف <input type="file" accept="image/*,.pdf" multiple @change="settleDocUp('التحاق', $event)" /></label>
                <div class="ef-scan"><button type="button" class="btn s sm" @click="settleScan('card', 'in', 'flat')">مسح ضوئي</button>
                  <button type="button" class="btn s sm" @click="settleScan('card', 'in', 'adf')">تغذية تلقائية</button>
                  <button type="button" class="btn s sm" @click="settleLatest('card', 'in')">جلب آخر مسح</button></div>
              </section>
              <section class="ff-sec">
                <h4>استمارة الخروج</h4>
                <label>اختيار ملف <input type="file" accept="image/*,.pdf" multiple @change="settleDocUp('استقالة', $event)" /></label>
                <div class="ef-scan"><button type="button" class="btn s sm" @click="settleScan('card', 'out', 'flat')">مسح ضوئي</button>
                  <button type="button" class="btn s sm" @click="settleScan('card', 'out', 'adf')">تغذية تلقائية</button>
                  <button type="button" class="btn s sm" @click="settleLatest('card', 'out')">جلب آخر مسح</button></div>
              </section>
            </div>
          </div>
        </div>
        <div class="ef-f2">
          <Button label="تعديل" @click="settleEdit(settleCard)" />
          <Button severity="secondary" outlined label="إغلاق البطاقة" @click="closeSettleCard" />
        </div>
      </div>
    </div>
  </Teleport>
  <Teleport to="body">
    <div v-if="settleFormOpen" class="aman-ui ef-ov">
      <div class="ef-box" role="dialog" aria-modal="true" aria-label="تسجيل حالة تسوية مالية">
        <div class="ef-h"><b>{{ settleForm.id ? 'تعديل حالة تسوية مالية' : 'تسجيل حالة تسوية مالية جديدة' }}</b><span class="ef-sp"></span><button type="button" class="ef-x" aria-label="إغلاق" @click="settleFormOpen = false">×</button></div>
        <div class="ef-b" data-formnav>
          <h4 class="ef-sec">بيانات الحالة</h4>
          <div class="ef-g">
            <div class="ef-f full"><label for="sf_name">اسم الموظف <b class="rq">*</b></label><input id="sf_name" v-model="settleForm.name" class="p-inputtext p-component ef-in" autocomplete="off" /></div>
            <div class="ef-f"><label for="sf_wage">أجر الاشتراك <b class="rq">*</b></label><input id="sf_wage" v-model="settleForm.wage" type="number" min="0" class="p-inputtext p-component ef-in" /></div>
            <div class="ef-f"><label for="sf_total">الأجر الشامل</label><input id="sf_total" v-model="settleForm.total" type="number" min="0" class="p-inputtext p-component ef-in" title="افتراضيًا أجر الاشتراك ×1.3 لأقرب 10، وقابل للتعديل" /></div>
            <div class="ef-f"><label for="sf_cid">الشركة اللي هيتضاف عليها <b class="rq">*</b></label><select id="sf_cid" v-model="settleForm.cid" class="p-inputtext p-component ef-in"><option v-for="c in companies" :key="c.v" :value="c.v">{{ c.l }}</option></select></div>
            <div class="ef-f"><label for="sf_insp">تاريخ التفتيشة</label><input id="sf_insp" v-model="settleForm.inspDate" type="date" class="p-inputtext p-component ef-in" /></div>
            <div class="ef-f"><label for="sf_start">تاريخ الدخول</label><input id="sf_start" v-model="settleForm.start" type="date" class="p-inputtext p-component ef-in" /></div>
            <div class="ef-f"><label for="sf_end">تاريخ الخروج</label><input id="sf_end" v-model="settleForm.end" type="date" class="p-inputtext p-component ef-in" /></div>
          </div>
          <h4 class="ef-sec">المستندات</h4>
          <div class="ef-g">
            <div class="ef-f"><label>صورة استمارة الدخول</label><input type="file" accept="image/*,.pdf" multiple class="ef-in" @change="settlePick('in', $event)" />
              <div class="ef-scan"><button type="button" class="btn s sm" @click="settleScan('form', 'in', 'flat')">مسح ضوئي</button><button type="button" class="btn s sm" @click="settleScan('form', 'in', 'adf')">تغذية تلقائية</button><button type="button" class="btn s sm" @click="settleLatest('form', 'in')">جلب آخر مسح</button></div>
              <small v-if="settleFiles.in.length" class="ef-mut">{{ settleFiles.in.length }} ملف/صفحة جاهزة للحفظ</small></div>
            <div class="ef-f"><label>صورة استمارة الخروج</label><input type="file" accept="image/*,.pdf" multiple class="ef-in" @change="settlePick('out', $event)" />
              <div class="ef-scan"><button type="button" class="btn s sm" @click="settleScan('form', 'out', 'flat')">مسح ضوئي</button><button type="button" class="btn s sm" @click="settleScan('form', 'out', 'adf')">تغذية تلقائية</button><button type="button" class="btn s sm" @click="settleLatest('form', 'out')">جلب آخر مسح</button></div>
              <small v-if="settleFiles.out.length" class="ef-mut">{{ settleFiles.out.length }} ملف/صفحة جاهزة للحفظ</small></div>
          </div>
          <p class="ef-msg">اشتراك شهر واحد إجمالي حصة العامل والشركة، والتحمل كله على الشركة. بلا رقم قومي ولا تأميني ولا رقم ملف.</p>
        </div>
        <div class="ef-f2">
          <Button :label="settleForm.id ? 'حفظ التعديل' : 'حفظ الحالة'" @click="settleSave" />
          <Button severity="secondary" outlined label="إلغاء" @click="settleFormOpen = false" />
        </div>
      </div>
    </div>
  </Teleport>
  <Addons v-if="!settleOpen" section="emp" />
  <!-- حاوية مخفية للطباعة القديمة (تُملأ فقط عند الطباعة) -->
  <div id="rows" class="tw pr-only"></div>
</template>
