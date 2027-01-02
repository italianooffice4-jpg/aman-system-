<script setup>
// مركز الإضافات (15.11.45) — القائمة الموحدة في شاشة واحدة: تنبيهات، حاسبة،
// مكررات، أرشيف، استيراد، خطابات، إعدادات حماية. المنطق في core/lists.js.
import { ref, computed } from 'vue';
import * as L from './core/lists.js';
import { retireInfo } from './core/alerts.js';
import * as ABS from './core/absence.js';
import { dmy, my, dmyTs } from './core/util.js';

const props = defineProps({ section: { type: String, default: 'dash' }, empId: { type: String, default: '' }, tab: { type: String, default: '' } });
const ver = ref(0);
const refresh = () => { ver.value++; };
defineExpose({ refresh });
const num = (n) => fm(n), money = (n) => mny(n);
const emps = computed(() => { ver.value; return (S.emps || []).filter(e => !e.settlement); });
const comps = computed(() => { ver.value; return S.companies || []; });
const cfg = computed(() => S.cfg || {});
const cname = (id) => { const c = comps.value.find((x) => x.id === id); return c ? c.name : '—'; };
const act = computed(() => emps.value.filter(L.isActive));
const present = ref(L.getSet('present', false));
function applyPresent() { try { document.body.classList.toggle('aman-present', present.value); } catch (e) {} }
function togglePresent() { L.setSet('present', present.value); applyPresent(); refresh(); }
applyPresent();
const disp = (e) => (present.value ? 'موظف' : e.name);
const waTpl = (e, label) => { const t = L.WA_TEMPLATES.find((x) => x[0] === label); return t ? L.waLink(e, t[1](e)) : ''; };
const goPage = (p) => nv(p);
const openBell = () => { const b = document.getElementById('bell'); if (b) b.click(); else nv('emp'); };
const openEmp = (e) => { try { prof(e.id); } catch (x) { toast('تعذر فتح الملف'); } };
const commit = (msg) => { save(); refresh(); if (msg) toast(msg, 1); };
const exitEmp = (id) => toggle(id);

// ملخص صباحي + صحة بيانات + تنبيهات
const h = computed(() => L.health(emps.value, cfg.value));
const pend = computed(() => L.pendingReqs(emps.value, 0));
const pendWeek = computed(() => L.pendingReqs(emps.value, 7));
const reqNoDoc = computed(() => pend.value.filter((p) => !(p.e.docs || []).length));
const form2Due = computed(() => { const m = new Date().getMonth(); return m === 11 || m === 0; });
const carAlerts = computed(() => (S.cars || []).flatMap((c) => [['رخصة', c.licExp], ['تأمين', c.insExp], ['فحص', c.inspExp]].filter(([, d]) => d && L.dayDiff(d) <= (L.getSet('carDays', 30))).map(([what, d]) => ({ plate: c.plate, what, date: d, days: L.dayDiff(d) }))));
const probation = computed(() => act.value.map((e) => ({ e, end: e.probationEnd || (e.start ? L.addMonths(e.start, 3) : ''), contract: e.contractEnd || '' })).filter((x) => (x.end && L.dayDiff(x.end) <= 30 && L.dayDiff(x.end) >= -30) || (x.contract && L.dayDiff(x.contract) <= 30)));
const retireSoon = computed(() => act.value.map((e) => ({ e, date: L.retireDate(e, cfg.value) })).filter((x) => x.date && L.dayDiff(x.date) <= 365 && L.dayDiff(x.date) >= 0));
const noMove = computed(() => { const since = L.addMonths(L.todayIso(), -1); return comps.value.filter((c) => !emps.value.some((e) => e.cid === c.id && ((e.start || '') >= since || (e.end || '') >= since || (e.reqInDate || '') >= since || (e.reqOutDate || '') >= since))); });
const archived = computed(() => emps.value.filter((e) => e.archived));
const healthLists = computed(() => ({
  noIns: act.value.filter((e) => !L.digits(e.insno)),
  noPhone: act.value.filter((e) => !L.phoneOf(e)),
  noDocs: act.value.filter((e) => !(e.docs || []).length),
  atMin: act.value.filter((e) => +e.wage <= +cfg.value.min),
  atMax: act.value.filter((e) => +e.wage >= +cfg.value.max),
  archived: archived.value,
}));
const openList = ref('');
const toggleList = (k) => { openList.value = openList.value === k ? '' : k; };

// حاسبة واشتراكات شركة
const calcWage = ref(2700), calcComp = ref(''), calcMonth = ref(L.todayIso().slice(0, 7));
const calc = computed(() => L.contrib(calcWage.value, cfg.value, calcMonth.value));
const compContrib = computed(() => {
  const list = act.value.filter((e) => !calcComp.value || e.cid === calcComp.value);
  const t = list.reduce((a, e) => { const c = calcAt(e, calcMonth.value); a.w += c.w; a.emp += c.a; a.er += c.b; return a; }, { w: 0, emp: 0, er: 0 });
  return { n: list.length, ...t, total: t.emp + t.er };
});

// بحث أذكى وبرقم الطلب + إجراءات سريعة
const q = ref(''), selId = ref('');
const results = computed(() => L.searchEmps(emps.value, q.value));
const sel = computed(() => emps.value.find((e) => e.id === (props.empId || selId.value)) || results.value[0] || null);
const selAvg = computed(() => { if (!sel.value) return null; const list = act.value.filter((e) => e.cid === sel.value.cid); const avg = list.length ? list.reduce((a, e) => a + (+e.wage || 0), 0) / list.length : 0; return { avg: Math.round(avg), diff: Math.round((+sel.value.wage || 0) - avg) }; });
const selLog = computed(() => sel.value ? (S.log || []).filter((x) => x.eid === sel.value.id).slice(0, 20) : []);
function archiveOld() {
  const cut = L.addMonths(L.todayIso(), -24); let n = 0;
  emps.value.forEach((e) => { if (e.status === 'resigned' && e.end && e.end < cut && !e.archived) { e.archived = true; n++; } });
  lg('أرشفة مستقيلين قدام', n + ' موظف'); commit('اتأرشف ' + fm(n) + ' مستقيل قديم — البحث لسه بيلاقيهم');
}
function empPdf() {
  if (!sel.value) return; const e = sel.value;
  const rows = [['الاسم', disp(e)], ['الشركة', cname(e.cid)], ['الوظيفة', e.job || '—'], ['الرقم التأميني', e.insno || '—'], ['الأجر', money(e.wage)], ['الالتحاق', dmy(e.start) || '—'], ['الخروج', dmy(e.end) || '—'], ['مدة التأمين', fm(L.serviceMonths(e)) + ' شهر'], ['طلب الدخول', (e.reqIn || '—') + ' ' + (e.inSt || '')], ['طلب الخروج', (e.reqOut || '—') + ' ' + (e.outSt || '')], ['المستندات', (e.docs || []).map((d) => d.kind || d.name || 'مستند').join('، ') || 'لا يوجد']];
  L.printHtml('ملف موظف — ' + disp(e), '<table>' + rows.filter((r) => r[1] && r[1] !== '—').map((r) => '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>').join('') + '</table>', stampOn.value ? stampTxt.value : '');
}
function empCard() {
  if (!sel.value) return; const e = sel.value;
  L.printHtml('بطاقة موظف', '<div style="border:2px solid #0B2D5B;border-radius:14px;padding:18px;width:340px"><h2 style="color:#0B2D5B;margin:0">إيطاليانو HT</h2><p><b>' + disp(e) + '</b><br>' + (e.job || '') + ' — ' + cname(e.cid) + '<br>رقم تأميني: ' + (e.insno || '—') + '<br>كود: ' + (e.code || '—') + '</p></div>', '');
}
function letter(kind) { if (sel.value) L.printHtml(kind + ' — ' + disp(sel.value), '<pre style="white-space:pre-wrap;font-family:inherit;font-size:16px;line-height:2">' + L.letterText(kind, sel.value, comps.value.find((c) => c.id === sel.value.cid)) + '</pre>', stampOn.value ? stampTxt.value : ''); }

// مكررات وإعادة معالجة
const dups = computed(() => { ver.value; return L.duplicates(emps.value); });
async function reprocess() {
  try {
    const core = window.AmanCoreBundle || window.__amanCore;
    if (core && core.reprocessAmbiguous) { const r = core.reprocessAmbiguous(S.emps, S.nosi, { today: L.todayIso() }); lg('إعادة معالجة رسائل الهيئة الغامضة', JSON.stringify(r).slice(0, 200)); commit('اتعادت معالجة الأرقام الغامضة'); return; }
  } catch (e) { console.error(e); }
  toast('إعادة المعالجة متاحة من شاشة رسايل الهيئة بعد تحديث البيانات');
}

// أرشيف مستندات وربط مستند بطلب
const docQ = ref('');
const docRows = computed(() => { ver.value; const q = L.normAr(docQ.value.trim()); if (!q) return []; return emps.value.flatMap((e) => (e.docs || []).map((d) => ({ e, d }))).filter((x) => L.normAr(x.e.name + ' ' + (x.d.kind || '') + ' ' + (x.d.name || '')).includes(q)).slice(0, 60); });
function linkDoc(x, reqNo) { x.d.reqNo = reqNo; commit('اتربط المستند بالطلب'); }

// استيراد جماعي
const impRows = ref([]), impErr = ref('');
async function onImport(ev) {
  const f = ev.target.files[0]; if (!f) return; impErr.value = '';
  try {
    let rows = [];
    if (/\.csv$/i.test(f.name)) { const t = await f.text(); rows = t.split(/\r?\n/).filter(Boolean).map((l) => l.split(/[,;\t]/)); }
    else if (window.XLSX) { const wb = window.XLSX.read(await f.arrayBuffer()); rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }); }
    else { impErr.value = 'مكتبة Excel مش جاهزة — جرّب ملف CSV'; return; }
    const head = (rows[0] || []).map((x) => L.normAr(x));
    const col = (names) => head.findIndex((x) => names.some((n) => x.includes(n)));
    const cm = L.getSet('colMap', {}); const ci = { name: col([L.normAr(cm.name||'الاسم'), 'الاسم', 'name']), nid: col([L.normAr(cm.nid||'الرقم القومي'), 'قومي', 'nid']), insno: col(['تامين', 'ins']), wage: col([L.normAr(cm.wage||'الأجر'), 'اجر', 'wage']), job: col(['وظيف', 'job']), phone: col(['تليفون', 'هاتف', 'phone']) };
    impRows.value = rows.slice(1).filter((r) => r[ci.name]).map((r) => ({ name: String(r[ci.name]).trim(), nid: L.digits(r[ci.nid]), insno: L.digits(r[ci.insno]), wage: +L.digits(r[ci.wage]) || 0, job: String(r[ci.job] || ''), phone: L.digits(r[ci.phone]) === L.WORK_PHONE ? '' : L.digits(r[ci.phone]), dup: emps.value.some((e) => (ci.nid >= 0 && L.digits(e.nid) && L.digits(e.nid) === L.digits(r[ci.nid])) || L.normAr(e.name) === L.normAr(r[ci.name])) }));
  } catch (e) { impErr.value = 'تعذر قراءة الملف'; }
}
const impComp = ref('');
function doImport() {
  if (!impComp.value) return toast('اختر الشركة');
  let n = 0;
  impRows.value.filter((r) => !r.dup).forEach((r) => { S.emps.push({ id: 'e' + Date.now().toString(36) + n, cid: impComp.value, status: 'active', start: L.todayIso(), inSt: 'بانتظار التأكيد', docs: [], ...r }); n++; });
  lg('استيراد جماعي', n + ' موظف'); impRows.value = []; commit('اتستورد ' + fm(n) + ' موظف');
}

// خريطة شركات وتصدير ومقارنة كشفين وتقارير
const compMap = computed(() => comps.value.map((c) => { const list = act.value.filter((e) => e.cid === c.id); return { c, n: list.length, wages: list.reduce((a, e) => a + (+e.wage || 0), 0) }; }));
const payMonths = computed(() => [...new Set((S.pay || []).map((b) => b.month))].sort());
const payA = ref(''), payB = ref('');
const payDiff = computed(() => (payA.value && payB.value ? L.comparePay(S.pay, payA.value, payB.value) : []));
const exportComp = (c) => L.exportXlsx('شركة ' + c.name, ['الاسم', 'الوظيفة', 'الرقم التأميني', 'الأجر', 'الالتحاق', 'الحالة'], emps.value.filter((e) => e.cid === c.id).map((e) => [disp(e), e.job || '', e.insno || '', e.wage || 0, dmy(e.start), e.status === 'active' ? 'مؤمن عليه' : 'مستقيل']), 'تصدير شركة كاملة');
const exportWeek = () => L.exportXlsx(L.getSet('reportName','') || 'طلبات الأسبوع المعلقة', ['الاسم', 'الشركة', 'النوع', 'رقم الطلب', 'التاريخ', 'موظف التأمينات', 'الحالة', 'العمر بالأيام'], pendWeek.value.map((p) => [disp(p.e), cname(p.e.cid), p.kind, p.no, dmy(p.date), p.kind === 'دخول' ? (p.e.reqInOfficer || '') : (p.e.reqOutOfficer || ''), p.st, p.age]));
const exportLog = () => L.exportXlsx('سجل العمليات', ['الوقت', 'الإجراء', 'التفاصيل', 'المستخدم'], (S.log || []).map((x) => [dmyTs(x.t), x.a, x.d, x.u || '']));
function exportIcs() {
  const ev = pend.value.map((p) => ({ date: p.date, title: 'طلب ' + p.kind + ' معلّق: ' + p.e.name + ' (' + p.no + ')' }));
  try { ABS.cases().filter((c) => !c.closed).forEach((c) => { const plan = ABS.planCase(c); (plan.steps || []).forEach((s) => ev.push({ date: s.date, title: 'انقطاع: ' + (s.label || 'إجراء') })); }); } catch (e) {}
  L.download('تقويم-أمان.ics', L.ics(ev), 'text/calendar;charset=utf-8'); toast('اتصدّر التقويم', 1);
}

// إعدادات حماية ونسخة احتياطية واختصارات
const readonly = ref(L.readOnly());
const stampOn = ref(L.getSet('stampOn', false)), stampTxt = ref(L.getSet('stampTxt', 'إيطاليانو HT للملابس الجاهزة'));
const dark = ref(L.getSet('dark', { mode: 'manual', from: '19:00', to: '07:00' }));
const pin = ref(''), lastBackup = ref(L.getSet('lastBackup', ''));
const shortcuts = ref(L.getSet('dashShortcuts', ['emp', 'nosi', 'abs']));
const PAGES = [['emp', 'المؤمن عليهم'], ['nosi', 'رسايل الهيئة'], ['abs', 'حالات الانقطاع'], ['frm', 'الاستمارات'], ['fin', 'التقارير المالية'], ['rec', 'المطابقة'], ['cars', 'السيارات'], ['set', 'الإعدادات']];
function saveSet() {
  L.setSet('readonly', readonly.value); L.setSet('stampOn', stampOn.value); L.setSet('stampTxt', stampTxt.value);
  L.setSet('dark', dark.value); L.setSet('dashShortcuts', shortcuts.value); L.applyDarkSchedule(); toast('اتحفظت إعدادات مركز الإضافات', 1);
}
async function savePin() { await L.setPin(pin.value); pin.value = ''; toast('اتحفظ الرقم السري — هيتطلب عند فتح التطبيق', 1); }
function backup() {
  L.download('aman-backup-' + L.todayIso() + '.json', JSON.stringify(S), 'application/json');
  lastBackup.value = L.todayIso(); L.setSet('lastBackup', lastBackup.value); toast('اتنزّلت النسخة الاحتياطية', 1);
}

// محرر بصري ودليل وإجماليات الشهر ومعاينة جماعية وقوالب ربط أعمدة
const sync = computed(() => { ver.value; return L.syncStatus(); });
const monthTotals = computed(() => {
  const m = L.todayIso().slice(0, 7), day = +L.todayIso().slice(8, 10);
  const joined = emps.value.filter((e) => (e.start || '').startsWith(m)).length;
  const left = emps.value.filter((e) => (e.end || '').startsWith(m)).length;
  const wages = act.value.reduce((a, e) => a + L.clampWage(e.wage, cfg.value), 0);
  return { joined, left, wages, prorated: Math.round(wages * day / 30), day };
});
const reportName = ref(L.getSet('reportName', ''));
const detail = ref('');
const colMap = ref(L.getSet('colMap', { name: 'الاسم', nid: 'الرقم القومي', wage: 'الأجر' }));
const alertDays = ref(L.getSet('carDays', 30));
const GUIDE = [
  ['لوحة التحكم', 'أرقام سريعة وتنبيهات وملخص اليوم.'],
  ['المؤمن عليهم', 'بحث وفلترة وفتح ملف كل موظف وتعديله.'],
  ['الشركات', 'بيانات كل شركة وعدد المؤمن عليهم فيها.'],
  ['طلبات الدخول', 'اعتماد طلبات الالتحاق وتسجيلها تأمينيًا.'],
  ['استمارات التأمينات', 'طباعة استمارة 1 و6 ونموذج 2.'],
  ['رسايل الهيئة', 'رسائل NOSI تتطبق تلقائيًا، وغير المفهومة تتعلّم «غير مفهوم».'],
  ['حالات الانقطاع', 'إنذارات وبريد مسجل وتجهيز استمارة 6.'],
  ['مطابقة كشوف المرتبات', 'مقارنة كشف البنك/المرتبات ببيانات التأمينات.'],
  ['التقارير والطباعة', 'منشئ تقارير ديناميكي ولقطة تاريخ وتصدير بهوية أمان.'],
  ['مركز الإضافات', 'تنبيهات وحاسبة ومكررات وأرشيف واستيراد وخطابات وحماية.'],
  ['تراخيص السيارات', 'مواعيد الرخصة والتأمين والفحص وتنبيهاتها.'],
  ['المساعد الشخصي', 'مهام وتذكيرات وإشعارات.'],
  ['سجل العمليات', 'كل إجراء اتعمل وامتى ومين عمله.'],
  ['الإعدادات', 'معدلات الاشتراك والحدود والمظهر والاختصارات والنسخ الاحتياطي.'],
];
function saveVisual() {
  if (props.section !== 'cars' && !reportName.value.trim()) { toast('اسم التقرير فاضي — اكتب اسم قبل الحفظ'); return; }
  L.setSet('reportName', reportName.value); L.setSet('colMap', colMap.value); L.setSet('carDays', +alertDays.value || 30);
  saveSet(); refresh();
}

const backupDue = computed(() => !lastBackup.value || -L.dayDiff(lastBackup.value) >= 7);
</script>

<template>
  <div class="aman-ui">
    <!-- الرئيسية بالبطاقات (اعتماد المستخدم 31 ديسمبر 2026): الدوشة تحت الإحصائيات والرسومات
         بقت 4 بطاقات بنفس أسلوب بطاقات أمان، كل بطاقة أول 5 وعرض الكل لشاشتها.
         بطاقات الإحصائيات والرسومات في DashPage لا تُلمس. -->
    <div v-if="props.section === 'dash'" class="hc-wrap">
      <div class="hc-head">
        <h3>التنبيهات والإضافات</h3>
        <label class="mut"><input type="checkbox" v-model="present" @change="togglePresent"> وضع عرض تقديمي (إخفاء الأسماء)</label>
      </div>
      <div class="hc-grid">
        <div class="dvp t hc-card" data-hc="pend">
          <h4>طلبات معلقة بانتظار التأكيد <span class="at-n">{{ num(pend.length) }}</span></h4>
          <button v-for="p in pend.slice(0, 5)" :key="p.no + p.kind" type="button" class="hc-row" @click="openEmp(p.e)">
            <span>{{ disp(p.e) }} — طلب {{ p.kind }} {{ p.no }} — {{ p.st }}</span><span class="tag w">من {{ num(p.age) }} يوم</span>
          </button>
          <p v-if="!pend.length" class="mut">لا توجد طلبات معلقة.</p>
          <button type="button" class="btn hc-all" @click="goPage('req')">عرض الكل</button>
        </div>

        <div class="dvp t hc-card" data-hc="short">
          <h4>نواقص الملفات <span class="at-n">{{ num(h.noDocs + h.noPhone + h.noIns) }}</span></h4>
          <button type="button" class="hc-row" :class="{ on: openList === 'noDocs' }" @click="toggleList('noDocs')"><span>بلا مستندات</span><span class="tag w">{{ num(h.noDocs) }}</span></button>
          <button type="button" class="hc-row" :class="{ on: openList === 'noPhone' }" @click="toggleList('noPhone')"><span>بلا تليفون</span><span class="tag w">{{ num(h.noPhone) }}</span></button>
          <button type="button" class="hc-row" :class="{ on: openList === 'noIns' }" @click="toggleList('noIns')"><span>بلا رقم تأميني</span><span class="tag r">{{ num(h.noIns) }}</span></button>
          <button type="button" class="hc-row" @click="goPage('req')"><span>طلبات بلا مستند</span><span class="tag w">{{ num(reqNoDoc.length) }}</span></button>
          <button type="button" class="hc-row" :class="{ on: openList === 'archived' }" @click="toggleList('archived')"><span>مؤرشف</span><span class="tag">{{ num(archived.length) }}</span></button>
          <div v-if="openList && healthLists[openList]" class="hc-expand">
            <p v-if="!healthLists[openList].length" class="mut">لا يوجد موظفون في القائمة دي.</p>
            <div v-for="e in healthLists[openList].slice(0, 5)" :key="e.id" class="hc-sub">
              <button class="btn sm" @click="openEmp(e)">{{ disp(e) }}</button> {{ cname(e.cid) }} · أجر {{ money(e.wage) }}<span v-if="e.insno"> · تأميني {{ e.insno }}</span>
            </div>
            <p v-if="healthLists[openList].length > 5" class="mut">و{{ num(healthLists[openList].length - 5) }} كمان — عرض الكل في المؤمن عليهم.</p>
          </div>
          <button type="button" class="btn hc-all" @click="goPage('emp')">عرض الكل</button>
        </div>

        <div class="dvp t hc-card" data-hc="near">
          <h4>تنبيهات قريبة <span class="at-n">{{ num(probation.length + retireSoon.length + carAlerts.length) }}</span></h4>
          <button type="button" class="hc-row" @click="goPage('emp')"><span>فترة اختبار وعقود</span><span class="tag w">{{ num(probation.length) }}</span></button>
          <button type="button" class="hc-row" @click="goPage('emp')"><span>قرب معاش خلال سنة</span><span class="tag">{{ num(retireSoon.length) }}</span></button>
          <button type="button" class="hc-row" @click="goPage('cars')"><span>تراخيص سيارات قريبة</span><span class="tag w">{{ num(carAlerts.length) }}</span></button>
          <button type="button" class="hc-row" @click="goPage('frm')"><span>قرب موعد نموذج 2</span><span class="tag" :class="form2Due ? 'w' : 'a'">{{ form2Due ? 'قريب' : 'لا' }}</span></button>
          <button type="button" class="hc-row" @click="goPage('req')"><span>طلبات معلقة من أسبوع</span><span class="tag r">{{ num(pendWeek.length) }}</span></button>
          <div v-for="x in probation.slice(0, 2)" :key="'pr' + x.e.id" class="hc-sub"><button class="btn sm" @click="openEmp(x.e)">{{ disp(x.e) }}</button> نهاية اختبار/عقد {{ dmy(x.contract || x.end) }}</div>
          <div v-for="x in retireSoon.slice(0, 2)" :key="'rt' + x.e.id" class="hc-sub"><button class="btn sm" @click="openEmp(x.e)">{{ disp(x.e) }}</button> يبلغ سن المعاش {{ dmy(x.date) }}</div>
          <div v-for="c in carAlerts.slice(0, 2)" :key="'car' + c.plate + c.what" class="hc-sub"><button class="btn sm" @click="goPage('cars')">{{ c.what }} سيارة {{ c.plate }} ينتهي {{ dmy(c.date) }} ({{ num(c.days) }} يوم)</button></div>
          <p class="mut hc-note">شركات بلا حركة شهر: <button v-for="c in noMove" :key="c.id" class="btn sm" @click="goPage('comp')">{{ c.name }}</button><span v-if="!noMove.length">لا يوجد</span></p>
          <button type="button" class="btn hc-all" @click="openBell">عرض الكل</button>
        </div>

        <div class="dvp t hc-card" data-hc="due">
          <h4>إجراءات مستحقة <span class="at-n">{{ num((backupDue ? 1 : 0) + (h.ununderstood ? 1 : 0) + (h.dups ? 1 : 0)) }}</span></h4>
          <button type="button" class="hc-row" @click="backup"><span>النسخة الاحتياطية{{ backupDue ? ' مستحقة' : '' }} — آخر نسخة: {{ lastBackup || 'لا يوجد' }}</span><span class="tag" :class="backupDue ? 'r' : 'a'">{{ backupDue ? 'نزّل دلوقتي' : 'تمام' }}</span></button>
          <button type="button" class="hc-row" @click="goPage('nosi')"><span>رسالة هيئة غير مفهومة</span><span class="tag w">{{ num(h.ununderstood) }}</span></button>
          <button type="button" class="hc-row" @click="goPage('emp')"><span>مجموعة مكررات تحتاج مراجعة</span><span class="tag w">{{ num(h.dups) }}</span></button>
          <button type="button" class="hc-row" :class="{ on: openList === 'atMin' }" @click="toggleList('atMin')"><span>عند الحد الأدنى — راجع الاستمارات</span><span class="tag w">{{ num(h.atMin) }}</span></button>
          <button type="button" class="hc-row" :class="{ on: openList === 'atMax' }" @click="toggleList('atMax')"><span>عند الحد الأقصى — راجع الاستمارات</span><span class="tag">{{ num(h.atMax) }}</span></button>
          <div v-if="(openList === 'atMin' || openList === 'atMax') && healthLists[openList]" class="hc-expand">
            <p v-if="!healthLists[openList].length" class="mut">لا يوجد موظفون في القائمة دي.</p>
            <div v-for="e in healthLists[openList].slice(0, 5)" :key="e.id" class="hc-sub">
              <button class="btn sm" @click="openEmp(e)">{{ disp(e) }}</button> {{ cname(e.cid) }} · أجر {{ money(e.wage) }}
            </div>
            <p v-if="healthLists[openList].length > 5" class="mut">و{{ num(healthLists[openList].length - 5) }} كمان — عرض الكل في المؤمن عليهم.</p>
          </div>
          <p class="mut hc-note">المزامنة {{ sync.enabled ? 'مفعّلة' : 'غير مفعّلة' }} · منتظر رفع: {{ num(sync.pending) }} عملية · تعارضات مفتوحة: {{ num(sync.conflicts || 0) }}<br>
          دخول الشهر {{ num(monthTotals.joined) }} · خروج {{ num(monthTotals.left) }} · أجور الشهر {{ money(monthTotals.wages) }} · لحد يوم {{ num(monthTotals.day) }}: {{ money(monthTotals.prorated) }}</p>
          <p class="mut hc-note">اختصارات: <button v-for="p in shortcuts" :key="p" class="btn sm" @click="goPage(p)">{{ (PAGES.find(x => x[0] === p) || [p, p])[1] }}</button></p>
          <button type="button" class="btn hc-all" @click="goPage('set')">عرض الكل</button>
        </div>
      </div>
    </div>

    <div v-if="props.section === 'fin'" class="card mt"><h4>حاسبة الاشتراكات واشتراكات شركة لشهر</h4>
      <label>الأجر <input type="number" v-model.number="calcWage"></label>
      <span>الأجر المحسوب {{ money(calc.wage) }} · حصة الموظف {{ money(calc.emp) }} · حصة الشركة {{ money(calc.er) }} · الإجمالي {{ money(calc.total) }}</span>
      <div><label>الشركة <select v-model="calcComp"><option value="">كل الشركات</option><option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
      <label>الشهر <input type="month" v-model="calcMonth"></label>
      <span>{{ num(compContrib.n) }} موظف · أجور {{ money(compContrib.w) }} · قاعدة {{ calc.rule ? dmy(calc.rule.from) : '' }} · إجمالي اشتراكات {{ money(compContrib.total) }}</span></div>
    </div>

    <div v-if="props.section === 'empfile' && sel && props.tab === 'data'" class="card mt">
      <details><summary>طباعة وخطابات</summary>
        <button class="btn sm" @click="empCard">بطاقة موظف</button>
        <button class="btn sm" @click="empPdf">ملف موظف PDF/طباعة</button>
        <button class="btn sm" @click="letter('خبرة')">شهادة خبرة</button>
        <button class="btn sm" @click="letter('لمن يهمه الأمر')">لمن يهمه الأمر</button>
      </details>
      <details><summary>واتساب</summary>
        <a v-if="L.waLink(sel, 'أهلًا ' + sel.name)" class="btn sm" target="_blank" :href="L.waLink(sel, 'أهلًا ' + sel.name)">رسالة عادية</a>
        <span v-else class="mut">لا يوجد رقم تليفون صالح</span>
      </details>
    </div>

    <div v-if="props.section === 'empfile' && sel && props.tab === 'ins'" class="card mt">
      <button class="btn sm" @click="goPage('frm')">استمارة</button>
      <a v-if="waTpl(sel, 'تأكيد دخول')" class="btn sm" target="_blank" :href="waTpl(sel, 'تأكيد دخول')">تأكيد دخول</a>
      <button class="btn sm" @click="letter('إفادة تأمين')">إفادة تأمين</button>
      <button v-if="sel.status === 'active'" class="btn sm" @click="exitEmp(sel.id)">تسجيل خروج</button>
      <button v-else class="btn sm" @click="exitEmp(sel.id)">إعادة تعيين</button>
    </div>

    <div v-if="props.section === 'empfile' && sel && props.tab === 'docs'" class="card mt">
      <a v-if="waTpl(sel, 'مستند ناقص')" class="btn sm" target="_blank" :href="waTpl(sel, 'مستند ناقص')">مستند ناقص</a>
      <span v-else class="mut">لا يوجد رقم تليفون صالح لطلب مستند ناقص</span>
    </div>

    <div v-if="props.section === 'empfile' && sel && props.tab === 'abs'" class="card mt">
      <button class="btn sm" @click="goPage('abs')">حالة انقطاع</button>
      <a v-if="waTpl(sel, 'تنبيه انقطاع')" class="btn sm" target="_blank" :href="waTpl(sel, 'تنبيه انقطاع')">تنبيه انقطاع</a>
    </div>

    <div v-if="props.section === 'empfile' && sel && props.tab === 'tl'" class="card mt">
      <h4>سجل تعديلات الموظف</h4>
      <div v-for="(x, i) in selLog" :key="i" class="mut">{{ dmyTs(x.t) }} — {{ x.a }}: {{ x.d }}</div>
      <p v-if="!selLog.length" class="mut">لا تعديلات مسجلة.</p>
    </div>

    <div v-if="props.section === 'emp'" class="card mt"><h4>كشف المكررات</h4>
      <p v-if="!dups.length" class="mut">لا مكررات في الرقم القومي أو التأميني أو التليفون.</p>
      <div v-for="g in dups" :key="g.key + g.value" style="padding:4px 0;border-top:1px solid var(--bd)">{{ g.label }} {{ g.value }}:
        <button v-for="e in g.list" :key="e.id" class="btn sm" @click="openEmp(e)">{{ disp(e) }}</button></div>
    </div>

    <div v-if="props.section === 'emp'" class="card mt"><h4>أرشيف المستندات</h4>
      <input v-model="docQ" placeholder="ابحث بالاسم أو نوع المستند" style="min-width:240px">
      <div v-for="x in docRows" :key="x.e.id + (x.d.id || x.d.name)" style="padding:4px 0;border-top:1px solid var(--bd)">
        <button class="btn sm" @click="openEmp(x.e)">{{ disp(x.e) }}</button> {{ x.d.kind || x.d.name || 'مستند' }}
        <span class="mut">{{ x.d.reqNo ? 'مرتبط بطلب ' + x.d.reqNo : '' }}</span>
        <button v-if="x.e.reqIn" class="btn sm" @click="linkDoc(x, x.e.reqIn)">اربط بطلب الدخول</button>
        <button v-if="x.e.reqOut" class="btn sm" @click="linkDoc(x, x.e.reqOut)">اربط بطلب الخروج</button>
      </div>
    </div>

    <div v-if="props.section === 'emp'" class="card mt"><h4>استيراد جماعي من Excel/CSV</h4><button class="btn sm" @click="archiveOld">أرشفة مستقيلين أقدم من سنتين</button>
      <input type="file" accept=".xlsx,.xls,.csv" @change="onImport">
      <p v-if="impErr" class="tag r">{{ impErr }}</p>
      <template v-if="impRows.length">
        <p>{{ num(impRows.length) }} صف · مكرر/موجود {{ num(impRows.filter(r => r.dup).length) }} سيُستبعد</p>
        <label>الشركة <select v-model="impComp"><option value="">اختر</option><option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
        <button class="btn sm" @click="doImport">تنفيذ الاستيراد</button>
        <div v-for="(r, i) in impRows.slice(0, 10)" :key="i" class="mut">{{ r.name }} — {{ r.job }} — {{ money(r.wage) }}{{ r.dup ? ' (مكرر)' : '' }}</div>
      </template>
    </div>

    <div v-if="props.section === 'comp' || props.section === 'rec'" class="card mt"><h4>{{ props.section === 'rec' ? 'مقارنة كشفين' : 'خريطة الشركات' }}</h4>
      <div v-if="props.section === 'comp'" v-for="x in compMap" :key="x.c.id" style="padding:4px 0;border-top:1px solid var(--bd)">
        <b>{{ x.c.name }}</b> — {{ num(x.n) }} مؤمن عليه — أجور {{ money(x.wages) }}
        <button class="btn sm" @click="exportComp(x.c)">تصدير الشركة كاملة Excel</button>
      </div>
      <label v-if="props.section === 'rec'">كشف أول <select v-model="payA"><option value="">اختر</option><option v-for="m in payMonths" :key="m" :value="m">{{ my(m) }}</option></select></label>
      <label v-if="props.section === 'rec'">كشف تاني <select v-model="payB"><option value="">اختر</option><option v-for="m in payMonths" :key="m" :value="m">{{ my(m) }}</option></select></label>
      <div v-for="(r, i) in payDiff.slice(0, 30)" :key="i" class="mut">{{ r.type }} — {{ present ? 'موظف' : r.name }} — {{ money(r.wage) }}<span v-if="r.wage2"> ← {{ money(r.wage2) }}</span></div>
    </div>


    <div v-if="props.section === 'fin'" class="card mt"><h4>محرر التقارير البصري (بلا كود)</h4>
      <label>اسم تقرير محفوظ <input v-model="reportName" placeholder="مثال: لقطة أول الشهر"></label>
      <div>ربط أعمدة إكسل المحفوظ:
        <label>الاسم <input v-model="colMap.name"></label>
        <label>الرقم القومي <input v-model="colMap.nid"></label>
        <label>الأجر <input v-model="colMap.wage"></label></div>
      <label>تنبيه تراخيص قبل (يوم) <input type="number" v-model.number="alertDays" style="width:80px"></label>
      <p class="mut">الاختصارات والقوالب والتنبيهات بتتظبط من هنا بأزرار وقوائم، والمعاينة قبل أي حفظ جماعي: الاستيراد والنسخ والأرشفة بيعرضوا العدد قبل التنفيذ.</p>
      <button class="btn sm" @click="saveVisual">حفظ المحرر البصري</button>
    </div>

    <div v-if="props.section === 'set'" class="card mt"><h4>دليل الاستخدام</h4>
      <div v-for="[t, d] in GUIDE" :key="t" style="padding:4px 0;border-top:1px solid var(--bd)"><b>{{ t }}</b> — <span class="mut">{{ d }}</span></div>
    </div>

    <div v-if="props.section === 'set'" class="card mt"><h4>الحماية والمظهر والنسخة الاحتياطية</h4>
      <label><input type="checkbox" v-model="readonly"> وضع قراءة فقط</label>
      <label><input type="checkbox" v-model="stampOn"> ختم رقمي على الطباعة الداخلية</label>
      <input v-model="stampTxt" placeholder="نص الختم">
      <div><label>الوضع الليلي <select v-model="dark.mode"><option value="manual">يدوي</option><option value="system">حسب النظام</option><option value="schedule">مجدول</option></select></label>
      <label>من <input type="time" v-model="dark.from"></label><label>إلى <input type="time" v-model="dark.to"></label></div>
      <div>اختصارات لوحة التحكم:
        <label v-for="[id, label] in PAGES" :key="id"><input type="checkbox" :value="id" v-model="shortcuts"> {{ label }}</label></div>
      <button class="btn sm" @click="saveSet">حفظ الإعدادات</button>
      <div><label>رقم سري لقفل التطبيق <input type="password" inputmode="numeric" v-model="pin" placeholder="اتركه فاضيًا للإلغاء"></label>
      <button class="btn sm" @click="savePin">حفظ الرقم السري</button></div>
      <button class="btn sm" @click="backup">تنزيل نسخة احتياطية الآن</button>
      <span class="mut">آخر نسخة: {{ lastBackup || 'لا يوجد' }}</span>
    </div>

    <div v-if="props.section === 'nosi'" class="card mt"><h4>رسائل الهيئة الغامضة</h4><p class="mut">غير مفهومة الآن: {{ num(h.ununderstood) }}</p><button class="btn sm" @click="reprocess">إعادة معالجة رسائل الهيئة الغامضة</button></div>
    <div v-if="props.section === 'req'" class="card mt"><h4>طلبات الأسبوع المعلّقة</h4><p class="mut">{{ num(pendWeek.length) }} طلب معلّق من أسبوع أو أكتر</p><button class="btn sm" @click="exportWeek">تصدير طلبات الأسبوع المعلّقة Excel بهوية أمان</button></div>
    <div v-if="props.section === 'log'" class="card mt"><h4>تصدير السجل</h4><button class="btn sm" @click="exportLog">تصدير سجل العمليات Excel بهوية أمان</button></div>
    <div v-if="props.section === 'abs'" class="card mt"><h4>تقويم الإجراءات</h4><button class="btn sm" @click="exportIcs">تصدير تقويم إجراءات الانقطاع والطلبات المعلّقة</button></div>
    <div v-if="props.section === 'cars'" class="card mt"><h4>تنبيهات تراخيص السيارات</h4><label>تنبيه قبل (يوم) <input type="number" v-model.number="alertDays" style="width:80px"></label> <button class="btn sm" @click="saveVisual">حفظ مدة التنبيه</button><div v-for="c in carAlerts" :key="c.plate + c.what" class="mut">{{ c.what }} سيارة {{ c.plate }} ينتهي {{ dmy(c.date) }} ({{ num(c.days) }} يوم)</div><p v-if="!carAlerts.length" class="mut">لا تراخيص قربت تنتهي في المدة دي.</p></div>
  </div>
</template>
