<script setup>
// مركز الإضافات (15.11.45) — القائمة الموحدة في شاشة واحدة: تنبيهات، حاسبة،
// مكررات، أرشيف، استيراد، خطابات، إعدادات حماية. المنطق في core/lists.js.
import { ref, computed } from 'vue';
import * as L from './core/lists.js';
import { retireInfo } from './core/alerts.js';
import * as ABS from './core/absence.js';

const ver = ref(0);
const refresh = () => { ver.value++; };
defineExpose({ refresh });
const num = (n) => fm(n), money = (n) => mny(n);
const emps = computed(() => { ver.value; return S.emps || []; });
const comps = computed(() => { ver.value; return S.companies || []; });
const cfg = computed(() => S.cfg || {});
const cname = (id) => { const c = comps.value.find((x) => x.id === id); return c ? c.name : '—'; };
const act = computed(() => emps.value.filter(L.isActive));
const present = ref(false);
const disp = (e) => (present.value ? 'موظف' : e.name);
const waTpl = (e, label) => { const t = L.WA_TEMPLATES.find((x) => x[0] === label); return t ? L.waLink(e, t[1](e)) : ''; };
const goPage = (p) => nv(p);
const openEmp = (e) => { try { prof(e.id); } catch (x) { toast('تعذر فتح الملف'); } };
const commit = (msg) => { save(); refresh(); if (msg) toast(msg, 1); };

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

// حاسبة واشتراكات شركة
const calcWage = ref(2700), calcComp = ref(''), calcMonth = ref(L.todayIso().slice(0, 7));
const calc = computed(() => L.contrib(calcWage.value, cfg.value));
const compContrib = computed(() => {
  const list = act.value.filter((e) => !calcComp.value || e.cid === calcComp.value);
  const t = list.reduce((a, e) => { const c = L.contrib(e.wage, cfg.value); a.w += c.wage; a.emp += c.emp; a.er += c.er; return a; }, { w: 0, emp: 0, er: 0 });
  return { n: list.length, ...t, total: t.emp + t.er };
});

// بحث أذكى وبرقم الطلب + إجراءات سريعة
const q = ref(''), selId = ref('');
const results = computed(() => L.searchEmps(emps.value, q.value));
const sel = computed(() => emps.value.find((e) => e.id === selId.value) || results.value[0] || null);
const selAvg = computed(() => { if (!sel.value) return null; const list = act.value.filter((e) => e.cid === sel.value.cid); const avg = list.length ? list.reduce((a, e) => a + (+e.wage || 0), 0) / list.length : 0; return { avg: Math.round(avg), diff: Math.round((+sel.value.wage || 0) - avg) }; });
const selLog = computed(() => sel.value ? (S.log || []).filter((x) => x.eid === sel.value.id).slice(0, 20) : []);
const copyTo = ref('');
function copyEmp() {
  if (!sel.value || !copyTo.value) return toast('اختر الشركة التانية');
  const src = sel.value;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = 'e' + Date.now().toString(36); copy.cid = copyTo.value; copy.status = 'active'; copy.end = ''; copy.reqIn = ''; copy.reqOut = ''; copy.inSt = 'بانتظار التأكيد'; copy.outSt = ''; copy.docs = [];
  S.emps.push(copy); lg('نسخ موظف لشركة تانية', src.name + ' ← ' + cname(copyTo.value), copy.id); commit('اتنسخ الموظف للشركة التانية');
}
function archiveOld() {
  const cut = L.addMonths(L.todayIso(), -24); let n = 0;
  emps.value.forEach((e) => { if (e.status === 'resigned' && e.end && e.end < cut && !e.archived) { e.archived = true; n++; } });
  lg('أرشفة مستقيلين قدام', n + ' موظف'); commit('اتأرشف ' + fm(n) + ' مستقيل قديم — البحث لسه بيلاقيهم');
}
function empPdf() {
  if (!sel.value) return; const e = sel.value;
  const rows = [['الاسم', disp(e)], ['الشركة', cname(e.cid)], ['الوظيفة', e.job || '—'], ['الرقم التأميني', e.insno || '—'], ['الأجر', money(e.wage)], ['الالتحاق', e.start || '—'], ['الخروج', e.end || '—'], ['مدة التأمين', fm(L.serviceMonths(e)) + ' شهر'], ['طلب الدخول', (e.reqIn || '—') + ' ' + (e.inSt || '')], ['طلب الخروج', (e.reqOut || '—') + ' ' + (e.outSt || '')], ['المستندات', (e.docs || []).map((d) => d.kind || d.name || 'مستند').join('، ') || 'لا يوجد']];
  L.printHtml('ملف موظف — ' + disp(e), '<table>' + rows.filter((r) => r[1] && r[1] !== '—').map((r) => '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>').join('') + '</table>', stampOn.value ? stampTxt.value : '');
}
function empCard() {
  if (!sel.value) return; const e = sel.value;
  L.printHtml('بطاقة موظف', '<div style="border:2px solid #0B2D5B;border-radius:14px;padding:18px;width:340px"><h2 style="color:#0B2D5B;margin:0">إيطاليانو HT</h2><p><b>' + disp(e) + '</b><br>' + (e.job || '') + ' — ' + cname(e.cid) + '<br>رقم تأميني: ' + (e.insno || '—') + '<br>كود: ' + (e.code || '—') + '</p></div>', '');
}
function letter(kind) { if (sel.value) L.printHtml(kind + ' — ' + disp(sel.value), '<pre style="white-space:pre-wrap;font-family:inherit;font-size:16px;line-height:2">' + L.letterText(kind, sel.value, comps.value.find((c) => c.id === sel.value.cid)) + '</pre>', stampOn.value ? stampTxt.value : ''); }

// مكررات وإعادة معالجة
const dups = computed(() => L.duplicates(emps.value));
async function reprocess() {
  try {
    const core = window.AmanCoreBundle || window.__amanCore;
    if (core && core.reprocessAmbiguous) { const r = core.reprocessAmbiguous(S.emps, S.nosi, { today: L.todayIso() }); lg('إعادة معالجة رسائل الهيئة الغامضة', JSON.stringify(r).slice(0, 200)); commit('اتعادت معالجة الأرقام الغامضة'); return; }
  } catch (e) { console.error(e); }
  toast('إعادة المعالجة متاحة من شاشة رسايل الهيئة بعد تحديث البيانات');
}

// أرشيف مستندات وربط مستند بطلب
const docQ = ref('');
const docRows = computed(() => emps.value.flatMap((e) => (e.docs || []).map((d) => ({ e, d }))).filter((x) => !docQ.value || L.normAr(x.e.name + ' ' + (x.d.kind || '') + ' ' + (x.d.name || '')).includes(L.normAr(docQ.value))).slice(0, 60));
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
    const ci = { name: col(['الاسم', 'name']), nid: col(['قومي', 'nid']), insno: col(['تامين', 'ins']), wage: col(['اجر', 'wage']), job: col(['وظيف', 'job']), phone: col(['تليفون', 'هاتف', 'phone']) };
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
const exportComp = (c) => L.exportXlsx('شركة ' + c.name, ['الاسم', 'الوظيفة', 'الرقم التأميني', 'الأجر', 'الالتحاق', 'الحالة'], emps.value.filter((e) => e.cid === c.id).map((e) => [disp(e), e.job || '', e.insno || '', e.wage || 0, e.start || '', e.status === 'active' ? 'مؤمن عليه' : 'مستقيل']), 'تصدير شركة كاملة');
const exportWeek = () => L.exportXlsx('طلبات الأسبوع المعلقة', ['الاسم', 'الشركة', 'النوع', 'رقم الطلب', 'التاريخ', 'موظف التأمينات', 'الحالة', 'العمر بالأيام'], pendWeek.value.map((p) => [disp(p.e), cname(p.e.cid), p.kind, p.no, p.date, p.kind === 'دخول' ? (p.e.reqInOfficer || '') : (p.e.reqOutOfficer || ''), p.st, p.age]));
const exportLog = () => L.exportXlsx('سجل العمليات', ['الوقت', 'الإجراء', 'التفاصيل', 'المستخدم'], (S.log || []).map((x) => [new Date(x.t).toLocaleString('ar-EG'), x.a, x.d, x.u || '']));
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
  if (!reportName.value.trim()) { toast('اسم التقرير فاضي — اكتب اسم قبل الحفظ'); return; }
  L.setSet('reportName', reportName.value); L.setSet('colMap', colMap.value); L.setSet('carDays', +alertDays.value || 30);
  saveSet(); refresh();
}

const backupDue = computed(() => !lastBackup.value || -L.dayDiff(lastBackup.value) >= 7);
</script>

<template>
  <div class="aman-ui">
    <div class="card">
      <h3>مركز الإضافات</h3>
      <p class="mut">ملخص صباحي: {{ num(h.active) }} مؤمن عليه · {{ num(h.pending) }} طلب معلّق من أسبوع · {{ num(h.ununderstood) }} رسالة هيئة غير مفهومة · {{ num(h.dups) }} مجموعة مكررات.
        <label><input type="checkbox" v-model="present"> وضع عرض تقديمي (إخفاء الأسماء)</label></p>
      <p v-if="form2Due" class="tag w">قرب موعد نموذج 2 — راجع الحد الأدنى والأقصى ومن ناقصه رقم تأميني ({{ num(h.noIns) }})</p>
      <p v-if="backupDue" class="tag w">النسخة الاحتياطية مستحقة — آخر نسخة: {{ lastBackup || 'لا يوجد' }}</p>
      <div class="chips">
        <span class="chip">بلا رقم تأميني {{ num(h.noIns) }}</span><span class="chip">بلا تليفون {{ num(h.noPhone) }}</span>
        <span class="chip">بلا مستندات {{ num(h.noDocs) }}</span><span class="chip">عند الحد الأدنى {{ num(h.atMin) }}</span>
        <span class="chip">عند الحد الأقصى {{ num(h.atMax) }}</span><span class="chip">مؤرشف {{ num(archived.length) }}</span>
      </div>
      <p class="mut">اختصارات لوحة التحكم:
        <button v-for="p in shortcuts" :key="p" class="btn sm" @click="goPage(p)">{{ (PAGES.find(x => x[0] === p) || [p, p])[1] }}</button></p>
    </div>

    <div class="card mt"><h4>تنبيهات</h4>
      <p class="mut">طلبات معلّقة: {{ num(pend.length) }} · منها بلا مستند: {{ num(reqNoDoc.length) }} · تراخيص سيارات قربت: {{ num(carAlerts.length) }} · فترة اختبار/عقود: {{ num(probation.length) }} · قرب معاش خلال سنة: {{ num(retireSoon.length) }}</p>
      <div v-for="p in pend.slice(0, 8)" :key="p.no" style="padding:4px 0;border-top:1px solid var(--bd)">
        <button class="btn sm" @click="openEmp(p.e)">{{ disp(p.e) }}</button> طلب {{ p.kind }} {{ p.no }} — {{ p.st }} — من {{ num(p.age) }} يوم
      </div>
      <div v-for="c in carAlerts.slice(0, 5)" :key="c.plate + c.what" class="mut">{{ c.what }} سيارة {{ c.plate }} ينتهي {{ c.date }} ({{ num(c.days) }} يوم)</div>
      <div v-for="x in retireSoon.slice(0, 5)" :key="x.e.id" class="mut">{{ disp(x.e) }} يبلغ سن المعاش {{ x.date }}</div>
      <div v-for="x in probation.slice(0, 5)" :key="x.e.id" class="mut">{{ disp(x.e) }} — نهاية اختبار/عقد {{ x.contract || x.end }}</div>
      <p class="mut">شركات بلا حركة شهر: {{ noMove.map(c => c.name).join('، ') || 'لا يوجد' }}</p>
      <button class="btn sm" @click="reprocess">إعادة معالجة رسائل الهيئة الغامضة</button>
      <button class="btn sm" @click="exportWeek">تقرير طلبات الأسبوع المعلّقة (Excel بهوية أمان)</button>
      <button class="btn sm" @click="exportLog">تصدير سجل العمليات Excel</button>
      <button class="btn sm" @click="exportIcs">تصدير تقويم الإجراءات</button>
      <button class="btn sm" @click="archiveOld">أرشفة مستقيلين أقدم من سنتين</button>
    </div>

    <div class="card mt"><h4>حاسبة الاشتراكات واشتراكات شركة لشهر</h4>
      <label>الأجر <input type="number" v-model.number="calcWage"></label>
      <span>الأجر المحسوب {{ money(calc.wage) }} · حصة الموظف {{ money(calc.emp) }} · حصة الشركة {{ money(calc.er) }} · الإجمالي {{ money(calc.total) }}</span>
      <div><label>الشركة <select v-model="calcComp"><option value="">كل الشركات</option><option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
      <label>الشهر <input type="month" v-model="calcMonth"></label>
      <span>{{ num(compContrib.n) }} موظف · أجور {{ money(compContrib.w) }} · إجمالي اشتراكات {{ money(compContrib.total) }}</span></div>
    </div>

    <div class="card mt"><h4>بحث أذكى وبرقم الطلب وإجراءات سريعة</h4>
      <input v-model="q" placeholder="ابحث بالاسم أو رقم الطلب أو الكود" style="min-width:260px">
      <div class="chips"><button v-for="e in results" :key="e.id" class="chip" :class="{ on: sel && sel.id === e.id }" @click="selId = e.id">{{ disp(e) }} — {{ cname(e.cid) }} — {{ e.status === 'active' ? 'مؤمن عليه' : 'مستقيل' }}</button></div>
      <template v-if="sel">
        <p><b>{{ disp(sel) }}</b> · {{ sel.job || '—' }} · أجر {{ money(sel.wage) }}<span v-if="selAvg"> · متوسط شركته {{ money(selAvg.avg) }} (الفرق {{ money(selAvg.diff) }})</span>
        · مدة التأمين {{ num(L.serviceMonths(sel)) }} شهر · مكافأة نهاية خدمة تقديرية {{ money(L.endServiceEstimate(sel).amount) }} ({{ L.endServiceEstimate(sel).years }} سنة)</p>
        <p class="mut">طلب الدخول {{ sel.reqIn || '—' }} {{ sel.reqInDate || '' }} عند {{ sel.reqInOfficer || '—' }} {{ sel.inSt || '' }} {{ sel.inDt || '' }} · طلب الخروج {{ sel.reqOut || '—' }} {{ sel.reqOutDate || '' }} عند {{ sel.reqOutOfficer || '—' }} {{ sel.outSt || '' }} {{ sel.outDt || '' }}</p>
        <button class="btn sm" @click="openEmp(sel)">فتح الملف</button>
        <button class="btn sm" @click="goPage('frm')">استمارة</button>
        <button class="btn sm" @click="goPage('abs')">حالة انقطاع</button>
        <a v-if="L.waLink(sel, 'أهلًا ' + sel.name)" class="btn sm" target="_blank" :href="L.waLink(sel, 'أهلًا ' + sel.name)">واتساب</a>
        <a v-for="t in L.WA_TEMPLATES" :key="t[0]" class="btn sm" target="_blank" :href="waTpl(sel, t[0])">{{ t[0] }}</a>
        <button class="btn sm" @click="empPdf">ملف موظف PDF/طباعة</button>
        <button class="btn sm" @click="empCard">بطاقة موظف</button>
        <button class="btn sm" @click="letter('خبرة')">شهادة خبرة</button>
        <button class="btn sm" @click="letter('لمن يهمه الأمر')">لمن يهمه الأمر</button>
        <button class="btn sm" @click="letter('إفادة تأمين')">إفادة تأمين</button>
        <div><label>نسخ لشركة تانية <select v-model="copyTo"><option value="">اختر</option><option v-for="c in comps.filter(x => x.id !== sel.cid)" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
        <button class="btn sm" @click="copyEmp">نسخ</button></div>
        <h5>سجل تعديلات الموظف</h5>
        <div v-for="(x, i) in selLog" :key="i" class="mut">{{ new Date(x.t).toLocaleString('ar-EG') }} — {{ x.a }}: {{ x.d }}</div>
        <p v-if="!selLog.length" class="mut">لا تعديلات مسجلة.</p>
      </template>
    </div>

    <div class="card mt"><h4>كشف المكررات</h4>
      <p v-if="!dups.length" class="mut">لا مكررات في الرقم القومي أو التأميني أو التليفون.</p>
      <div v-for="g in dups" :key="g.key + g.value" style="padding:4px 0;border-top:1px solid var(--bd)">{{ g.label }} {{ g.value }}:
        <button v-for="e in g.list" :key="e.id" class="btn sm" @click="openEmp(e)">{{ disp(e) }}</button></div>
    </div>

    <div class="card mt"><h4>أرشيف المستندات</h4>
      <input v-model="docQ" placeholder="ابحث بالاسم أو نوع المستند" style="min-width:240px">
      <div v-for="x in docRows" :key="x.e.id + (x.d.id || x.d.name)" style="padding:4px 0;border-top:1px solid var(--bd)">
        <button class="btn sm" @click="openEmp(x.e)">{{ disp(x.e) }}</button> {{ x.d.kind || x.d.name || 'مستند' }}
        <span class="mut">{{ x.d.reqNo ? 'مرتبط بطلب ' + x.d.reqNo : '' }}</span>
        <button v-if="x.e.reqIn" class="btn sm" @click="linkDoc(x, x.e.reqIn)">اربط بطلب الدخول</button>
        <button v-if="x.e.reqOut" class="btn sm" @click="linkDoc(x, x.e.reqOut)">اربط بطلب الخروج</button>
      </div>
    </div>

    <div class="card mt"><h4>استيراد جماعي من Excel/CSV</h4>
      <input type="file" accept=".xlsx,.xls,.csv" @change="onImport">
      <p v-if="impErr" class="tag r">{{ impErr }}</p>
      <template v-if="impRows.length">
        <p>{{ num(impRows.length) }} صف · مكرر/موجود {{ num(impRows.filter(r => r.dup).length) }} سيُستبعد</p>
        <label>الشركة <select v-model="impComp"><option value="">اختر</option><option v-for="c in comps" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
        <button class="btn sm" @click="doImport">تنفيذ الاستيراد</button>
        <div v-for="(r, i) in impRows.slice(0, 10)" :key="i" class="mut">{{ r.name }} — {{ r.job }} — {{ money(r.wage) }}{{ r.dup ? ' (مكرر)' : '' }}</div>
      </template>
    </div>

    <div class="card mt"><h4>خريطة الشركات ومقارنة كشفين</h4>
      <div v-for="x in compMap" :key="x.c.id" style="padding:4px 0;border-top:1px solid var(--bd)">
        <b>{{ x.c.name }}</b> — {{ num(x.n) }} مؤمن عليه — أجور {{ money(x.wages) }}
        <button class="btn sm" @click="exportComp(x.c)">تصدير الشركة كاملة Excel</button>
      </div>
      <label>كشف أول <select v-model="payA"><option value="">اختر</option><option v-for="m in payMonths" :key="m">{{ m }}</option></select></label>
      <label>كشف تاني <select v-model="payB"><option value="">اختر</option><option v-for="m in payMonths" :key="m">{{ m }}</option></select></label>
      <div v-for="(r, i) in payDiff.slice(0, 30)" :key="i" class="mut">{{ r.type }} — {{ present ? 'موظف' : r.name }} — {{ money(r.wage) }}<span v-if="r.wage2"> ← {{ money(r.wage2) }}</span></div>
    </div>


    <div class="card mt"><h4>المزامنة وإجماليات الشهر الجاري لحد النهاردة</h4>
      <p class="mut">منتظر رفع: {{ num(sync.pending) }} سجل · آخر مزامنة ناجحة: {{ sync.last || 'غير مسجلة' }}</p>
      <p>دخول الشهر {{ num(monthTotals.joined) }} · خروج {{ num(monthTotals.left) }} · أجور الشهر {{ money(monthTotals.wages) }} · لحد يوم {{ num(monthTotals.day) }}: {{ money(monthTotals.prorated) }}</p>
      <div class="chips">
        <button class="chip" @click="detail = 'طلبات معلّقة: ' + pend.length">المعلّقة</button>
        <button class="chip" @click="detail = 'مكررات: ' + dups.length + ' مجموعة'">المكررات</button>
        <button class="chip" @click="detail = 'بلا مستندات: ' + h.noDocs">النواقص</button>
      </div>
      <p v-if="detail" class="mut">{{ detail }}</p>
    </div>

    <div class="card mt"><h4>محرر بصري للإعدادات المعقدة (بلا كود)</h4>
      <label>اسم تقرير محفوظ <input v-model="reportName" placeholder="مثال: لقطة أول الشهر"></label>
      <div>ربط أعمدة إكسل المحفوظ:
        <label>الاسم <input v-model="colMap.name"></label>
        <label>الرقم القومي <input v-model="colMap.nid"></label>
        <label>الأجر <input v-model="colMap.wage"></label></div>
      <label>تنبيه تراخيص قبل (يوم) <input type="number" v-model.number="alertDays" style="width:80px"></label>
      <p class="mut">الاختصارات والقوالب والتنبيهات بتتظبط من هنا بأزرار وقوائم، والمعاينة قبل أي حفظ جماعي: الاستيراد والنسخ والأرشفة بيعرضوا العدد قبل التنفيذ.</p>
      <button class="btn sm" @click="saveVisual">حفظ المحرر البصري</button>
    </div>

    <div class="card mt"><h4>دليل الاستخدام</h4>
      <div v-for="[t, d] in GUIDE" :key="t" style="padding:4px 0;border-top:1px solid var(--bd)"><b>{{ t }}</b> — <span class="mut">{{ d }}</span></div>
    </div>

    <div class="card mt"><h4>الحماية والمظهر والنسخة الاحتياطية</h4>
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
  </div>
</template>
