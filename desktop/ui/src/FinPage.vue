<script setup>
// صفحة «التقارير المالية» — Vue 3 + PrimeVue. نفس الحسابات (stats) والنصوص؛ إضافة: فلتر شركات فوري، ترتيب بالضغط على العناوين، ونسبة كل شركة من الإجمالي.
import { ref, computed, onMounted, watch } from 'vue';
import Addons from './Addons.vue';
import { dmy, my } from './core/util.js';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import Select from 'primevue/select';
import Button from 'primevue/button';
import { qualityEnabled, qualityBoard, previewQualityFix, applyQualityFix, previewBulkShiftStart, applyBulkShiftStart } from './core/quality.js';

const ver = ref(0);
const co = ref('');
const A = { old: () => amanSwitchFin(false) };
// الموجة 5، المرحلة 5-4: لوحة جودة البيانات في شاشة التقارير، خلف مفتاح
// ins_ai_quality (افتراضياً مغلق). قسم الصحة نُقل من هنا إلى شاشة «البيانات
// والنسخ الاحتياطي» (aman-v15-data.js) — لا علاقة له بالتقارير المالية.
// المعاينة إجبارية قبل أي تطبيق، والتطبيق نفسه عملية Outbox مسجلة (save+lg).
const FIX_LABELS = { task: 'إنشاء مهمة متابعة', 'dedup-rows': 'اعتماد أول خصم وحذف المكرر', 'sync-wage': 'تحديث أجر السجل', 'link-row': 'ربط صف الكشف بموظف', 'raise-wage-min': 'رفع الأجر إلى الحد الأدنى' };
const fixPending = ref(null);
const fixPreview = ref(null);
const fixTarget = ref('');
const fixError = ref('');
const qualityOn = computed(() => { ver.value; try { return qualityEnabled(); } catch (e) { return false; } });
// الموجة 15.11.1: اللوحة ref تُحسب بعد أول رسم لا معه — فـ reconAll
// وaudit وmatchReviewState وverifyLive لا تحجب الرسم الأول — عبر
// requestIdleCallback (أو setTimeout بديلاً)، وتُعاد عند refresh() فقط.
const board = ref(null);
const boardLoading = ref(false);
function computeBoard() {
  if (boardLoading.value || !qualityOn.value) return;
  boardLoading.value = true;
  const run = () => {
    try { board.value = qualityBoard(); } catch (e) { board.value = { unavailable: true, month: '', checks: [], totalViolations: 0 }; }
    boardLoading.value = false;
  };
  try {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2000 });
    else setTimeout(run, 0);
  } catch (e) { setTimeout(run, 0); }
}
onMounted(() => { if (qualityOn.value) computeBoard(); });
watch(qualityOn, (on) => { if (on && !board.value && !boardLoading.value) computeBoard(); });
// فحص واحد مفتوح في كل مرة، وجدول عناصره بترقيم 50 صفاً للصفحة.
const ITEMS_PER_PAGE = 50;
const openCheck = ref('');
const openPage = ref(1);
function toggleCheck(id) { openCheck.value = openCheck.value === id ? '' : id; openPage.value = 1; }
const openItems = computed(() => {
  const ch = (board.value && board.value.checks || []).find((c) => c.id === openCheck.value);
  return ch ? (ch.items || []) : [];
});
const openPages = computed(() => Math.max(1, Math.ceil(openItems.value.length / ITEMS_PER_PAGE)));
const openPageItems = computed(() => openItems.value.slice((openPage.value - 1) * ITEMS_PER_PAGE, openPage.value * ITEMS_PER_PAGE));
function prevPage() { if (openPage.value > 1) openPage.value--; }
function nextPage() { if (openPage.value < openPages.value) openPage.value++; }
const fixNeedsEmp = computed(() => !!(fixPending.value && ((board.value && board.value.checks) || []).find((c) => c.id === fixPending.value.checkId && c.fix === 'link-row')));
const empOptions = computed(() => { ver.value; try { return (S.emps || []).filter(e => !e.settlement).map((e) => ({ v: e.id, l: (e.name || '') + ' (' + (e.code || '') + ')' })); } catch (e) { return []; } });
const fixLabel = (f) => FIX_LABELS[f] || '—';
function loadPreview() {
  fixError.value = '';
  const p = fixPending.value;
  if (!p) return;
  const r = previewQualityFix(p.checkId, p.key, fixTarget.value);
  if (r && r.ok) fixPreview.value = r;
  else { fixPreview.value = null; fixError.value = (r && r.error) || 'تعذرت المعاينة'; }
}
function openFix(checkId, key) {
  fixPending.value = { checkId, key };
  fixTarget.value = '';
  fixPreview.value = null;
  fixError.value = '';
  if (!fixNeedsEmp.value) loadPreview();
}
function cancelFix() { fixPending.value = null; fixPreview.value = null; fixTarget.value = ''; fixError.value = ''; }
function confirmFix() {
  const p = fixPending.value;
  if (!p) return;
  const r = applyQualityFix(p.checkId, p.key, fixTarget.value);
  if (r && r.ok) { cancelFix(); refresh(); try { toast('تم تطبيق الإصلاح وسُجل في سجل العمليات', 1); } catch (e) { /* لا شيء */ } }
  else fixError.value = (r && r.error) || 'تعذر التطبيق';
}
// التصحيح الجماعي C16: تجميع عناصر الفحص حسب الشركة + التاريخ، ومعاينة
// القائمة الكاملة أولاً، ثم بوابة الموافقة (bulk-edit مع كتابة «تأكيد»)
// قبل التطبيق — بلا تنفيذ صامت، وبإعادة حساب من النواة عند التطبيق.
const bulkPending = ref(null);
const bulkPreview = ref(null);
const bulkSelected = ref([]);
const bulkError = ref('');
const c16Groups = computed(() => {
  const ch = (board.value && board.value.checks || []).find((c) => c.id === 'C16');
  const map = new Map();
  for (const it of (ch && ch.items) || []) {
    const cid = (it.payload && it.payload.companyId) || '';
    const start = (it.payload && it.payload.start) || '';
    const key = cid + '|' + start;
    let g = map.get(key);
    if (!g) { g = { key, companyId: cid, company: it.company || '', start, proposed: (it.payload && it.payload.proposed) || '', count: 0, active: 0, resigned: 0 }; map.set(key, g); }
    g.count++;
    if (it.status && it.status !== 'active') g.resigned++;
    else g.active++;
  }
  return [...map.values()];
});
function openBulkShift(g) {
  bulkPending.value = { companyId: g.companyId, from: g.start, company: g.company };
  bulkPreview.value = null;
  bulkError.value = '';
  const r = previewBulkShiftStart(g.companyId, g.start);
  if (r && r.ok) { bulkPreview.value = r; bulkSelected.value = r.changes.map((c) => c.empId); }
  else bulkError.value = (r && r.error) || 'تعذرت المعاينة';
}
function cancelBulk() { bulkPending.value = null; bulkPreview.value = null; bulkSelected.value = []; bulkError.value = ''; }
function bulkSelectAll() { bulkSelected.value = bulkPreview.value ? bulkPreview.value.changes.map((c) => c.empId) : []; }
function bulkDeselectAll() { bulkSelected.value = []; }
function confirmBulkShift() {
  const p = bulkPending.value;
  const pv = bulkPreview.value;
  const sel = bulkSelected.value || [];
  if (!p || !pv || !pv.ok || !sel.length) return;
  const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
  if (!rules || typeof rules.requestApproval !== 'function') { bulkError.value = 'نافذة الموافقة غير متاحة — أعد تحميل الصفحة'; return; }
  const action = {
    kind: 'bulk-edit',
    target: 'bulk-shift-start',
    targetLabel: `نقل تاريخ التحاق ${sel.length} موظفاً في ${p.company} من ${pv.from} إلى ${pv.to}`,
    changes: [
      { label: 'الموظفون المتأثرون', from: `${sel.length} موظفاً محدداً من أصل ${pv.count} في ${p.company} تاريخ التحاقهم ${pv.from}`, to: `تاريخ الالتحاق = ${pv.to}` },
      { label: 'باقي الموظفين', from: '—', to: 'بلا تغيير' },
    ],
  };
  rules.requestApproval(action, () => {
    const r = applyBulkShiftStart(p.companyId, p.from, sel);
    if (r && r.ok) { cancelBulk(); refresh(); try { toast(`تم نقل تاريخ التحاق ${r.applied} موظفاً إلى ${pv.to} وسُجل في سجل العمليات`, 1); } catch (e) { /* لا شيء */ } }
    else { bulkError.value = (r && r.error) || 'تعذر التطبيق'; refresh(); }
    return !!(r && r.ok);
  });
}
const companies = computed(() => { ver.value; return S.companies.map((c) => ({ v: c.id, l: c.name })); });
const rows = computed(() => {
  ver.value;
  const all = stats().t || 0;
  return S.companies.filter((c) => !co.value || c.id == co.value).map((c) => {
    const s = stats(c.id);
    return { id: c.id, name: c.name || '', act: s.act, w: s.w, tot: s.tot || 0, totY: (s.tot || 0) * 12, a: s.a, b: s.b, t: s.t, y: s.t * 12, share: all ? s.t / all * 100 : 0 };
  });
});
const sum = computed(() => rows.value.reduce((o, r) => ({ act: o.act + r.act, w: o.w + r.w, tot: o.tot + r.tot, totY: o.totY + r.totY, a: o.a + r.a, b: o.b + r.b, t: o.t + r.t, y: o.y + r.y }), { act: 0, w: 0, tot: 0, totY: 0, a: 0, b: 0, t: 0, y: 0 }));
const kpis = computed(() => {
  ver.value;
  const t = co.value ? stats(co.value) : stats();
  return [kpi('coins', t.w, 'إجمالي الأجور التأمينية', '#714b67', 1), kpi('user', t.a, 'حصة العاملين (' + S.cfg.emp + '%)', '#017e84', 1), kpi('building', t.b, 'حصة أصحاب العمل (' + S.cfg.er + '%)', '#0284c7', 1), kpi('shield', t.t, 'المستحق شهريًا للتأمينات', '#16a34a', 1)];
});
const money = (n) => mny(n);
const num = (n) => fm(n);
const dmyOr = (v) => dmy(v) || v;
const pct = (n) => fm(Math.round(n)) + '٪';
const icon = (n) => ic(n, 18);
function refresh() { ver.value++; computeBoard(); }
defineExpose({ refresh });
</script>

<template>
  <div class="card aman-ui noprint">
    <div class="tb">
      <Select v-model="co" :options="companies" optionLabel="l" optionValue="v" placeholder="كل الشركات" showClear style="min-width: 13rem" />
      <span class="grow"></span>
      <Button size="small" text severity="secondary" label="الشكل القديم" @click="A.old" />
    </div>
  </div>
  <div class="grid k4 mt" v-html="kpis.join('')"></div>
  <div class="card mt aman-ui">
    <h3><span v-html="icon('layers')"></span> تفصيل لكل شركة (شهريًا / سنويًا)</h3>
    <div data-gridnav tabindex="0">
      <DataTable :value="rows" dataKey="id" scrollable>
        <template #empty>لا توجد شركات</template>
        <Column field="name" header="الشركة" sortable />
        <Column field="act" header="مؤمن عليهم" sortable><template #body="{ data: r }">{{ num(r.act) }}</template><template #footer><b>{{ num(sum.act) }}</b></template></Column>
        <Column field="w" header="الأجور التأمينية (شهريًا)" sortable><template #body="{ data: r }">{{ money(r.w) }}</template><template #footer><b>{{ money(sum.w) }}</b></template></Column>
        <Column field="tot" header="الأجر الشامل (شهريًا)" sortable><template #body="{ data: r }">{{ money(r.tot) }}</template><template #footer><b>{{ money(sum.tot) }}</b></template></Column>
        <Column field="totY" header="الأجر الشامل (سنويًا)" sortable><template #body="{ data: r }">{{ money(r.totY) }}</template><template #footer><b>{{ money(sum.totY) }}</b></template></Column>
        <Column field="a" header="حصة العامل" sortable><template #body="{ data: r }">{{ money(r.a) }}</template><template #footer><b>{{ money(sum.a) }}</b></template></Column>
        <Column field="b" header="حصة صاحب العمل" sortable><template #body="{ data: r }">{{ money(r.b) }}</template><template #footer><b>{{ money(sum.b) }}</b></template></Column>
        <Column field="t" header="الإجمالي الشهري" sortable><template #body="{ data: r }"><b>{{ money(r.t) }}</b></template><template #footer><b>{{ money(sum.t) }}</b></template></Column>
        <Column field="y" header="الإجمالي السنوي" sortable><template #body="{ data: r }">{{ money(r.y) }}</template><template #footer><b>{{ money(sum.y) }}</b></template></Column>
        <Column field="share" header="النسبة من الإجمالي" sortable><template #body="{ data: r }">{{ pct(r.share) }}</template></Column>
      </DataTable>
    </div>
    <p class="mut">يُحتسب الخصم على الأجر التأميني بين الحد الأدنى (حسب الوظيفة للسائقين) والأقصى المحدّدين في الإعدادات، ويشمل المؤمن عليهم الحاليين فقط. الأجر الشامل = أجر الاشتراك المحصور ×1.3 لأقرب 10 (أو اليدوي المسجل)، والسنوي = الشهري ×12.</p>
  </div>
  <template v-if="qualityOn">
    <div class="card mt aman-ui">
      <h3><span v-html="icon('shield', 18)"></span> لوحة جودة البيانات</h3>
      <p class="mut">فحوص التناقض القائمة (C1–C16) على آخر شهر كشوف مرفوع — كل فحص بعدد مخالفاته الحالية. زر «إصلاح» يعرض المعاينة أولاً ثم يطبّق بعد تأكيدك، والإصلاح نفسه عملية Outbox مسجلة في سجل العمليات (لا تعديل صامت).</p>
      <div v-if="boardLoading && !board" class="mut">جارٍ حساب لوحة جودة البيانات…</div>
      <div v-else-if="board && board.unavailable" class="mut">الحزمة غير محدَّثة — أعد بناء التطبيق لتظهر اللوحة.</div>
      <template v-else-if="board">
        <p>شهر الكشوف: <b>{{ board.month ? my(board.month) : '—' }}</b> · إجمالي المخالفات: <b>{{ num(board.totalViolations) }}</b></p>
        <DataTable :value="board.checks" dataKey="id">
          <template #empty>لا توجد فحوص</template>
          <Column field="id" header="الفحص" />
          <Column field="title" header="العنوان" />
          <Column field="source" header="المصدر" />
          <Column header="العدد"><template #body="{ data: r }">{{ r.count === null || r.count === undefined ? '—' : num(r.count) }}</template></Column>
          <Column header="الإصلاح"><template #body="{ data: r }">{{ r.fix === 'none' ? '—' : fixLabel(r.fix) }}</template></Column>
        </DataTable>
        <template v-for="ch in board.checks" :key="ch.id">
          <div v-if="ch.items && ch.items.length" class="mt">
            <h4>{{ ch.id }} — {{ ch.title }} ({{ num(ch.items.length) }}) <Button size="small" text :label="openCheck === ch.id ? 'إخفاء' : 'عرض العناصر'" @click="toggleCheck(ch.id)" /></h4>
            <template v-if="openCheck === ch.id">
              <div v-if="ch.id === 'C16' && c16Groups.length" class="mt">
                <h5>تصحيح جماعي حسب الشركة والتاريخ — المعاينة تعرض القائمة الكاملة أولاً</h5>
                <div v-for="g in c16Groups" :key="g.key" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
                  <span>{{ g.company }} — {{ dmy(g.start) }} ← {{ dmy(g.proposed) }} ({{ num(g.count) }} موظفاً: {{ num(g.active) }} نشط، {{ num(g.resigned) }} مستقيل)</span>
                  <Button size="small" label="معاينة وتصحيح جماعي" @click="openBulkShift(g)" />
                </div>
              </div>
              <DataTable :value="openPageItems" dataKey="key">
                <Column field="label" header="الموظف / البيان" />
                <Column field="company" header="الشركة" />
                <Column field="detail" header="التفاصيل" />
                <Column header=""><template #body="{ data: it }"><Button v-if="ch.fix !== 'none'" size="small" label="إصلاح" @click="openFix(ch.id, it.key)" /></template></Column>
              </DataTable>
              <div v-if="openPages > 1" style="display:flex;gap:8px;align-items:center;margin-top:8px">
                <Button size="small" text label="السابق" :disabled="openPage <= 1" @click="prevPage" />
                <span class="mut">صفحة {{ num(openPage) }} من {{ num(openPages) }}</span>
                <Button size="small" text label="التالي" :disabled="openPage >= openPages" @click="nextPage" />
              </div>
            </template>
          </div>
        </template>
        <div v-if="fixPending" class="card mt" style="box-shadow:none">
          <h4>معاينة الإصلاح — {{ fixPreview ? fixPreview.title : 'اختر الموظف أولاً' }}</h4>
          <p v-if="fixPreview" class="mut">{{ fixPreview.summary }}</p>
          <DataTable v-if="fixPreview" :value="fixPreview.changes" dataKey="label">
            <Column field="label" header="الحقل" />
            <Column field="from" header="قبل" />
            <Column field="to" header="بعد" />
          </DataTable>
          <div v-if="fixNeedsEmp" style="margin-top:10px">
            <label class="mut">اختر الموظف للربط</label>
            <Select v-model="fixTarget" :options="empOptions" optionLabel="l" optionValue="v" placeholder="اختر موظفاً" style="min-width: 16rem" @change="loadPreview" />
          </div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <Button v-if="fixPreview" label="تأكيد التطبيق" @click="confirmFix" />
            <Button size="small" text severity="secondary" label="إلغاء" @click="cancelFix" />
          </div>
          <p v-if="fixError" class="mut" style="color:var(--bad)">{{ fixError }}</p>
        </div>
        <div v-if="bulkPending" class="card mt" style="box-shadow:none">
          <h4>معاينة التصحيح الجماعي — {{ bulkPreview ? bulkPreview.title : '…' }}</h4>
          <p v-if="bulkPreview" class="mut">{{ bulkPreview.summary }}</p>
          <p class="mut">علّم أو ألغِ علامة أي اسم — التصحيح يشمل المحددين فقط.</p>
          <div v-if="bulkPreview" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0">
            <span class="mut">المحدد: <b>{{ num(bulkSelected.length) }} من {{ num(bulkPreview.changes.length) }}</b></span>
            <Button size="small" text label="تحديد الكل" @click="bulkSelectAll" />
            <Button size="small" text label="إلغاء تحديد الكل" @click="bulkDeselectAll" />
          </div>
          <div v-if="bulkPreview" style="max-height:300px;overflow:auto;border:1px solid var(--bd)">
            <label v-for="ch in bulkPreview.changes" :key="ch.empId" style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid var(--bd)">
              <input type="checkbox" :value="ch.empId" v-model="bulkSelected">
              <span>{{ ch.label }}</span>
              <span class="mut" style="margin-inline-start:auto">{{ dmyOr(ch.from) }} ← {{ dmyOr(ch.to) }}</span>
            </label>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <Button v-if="bulkPreview" label="تأكيد التطبيق" :disabled="!bulkSelected.length" @click="confirmBulkShift" />
            <Button size="small" text severity="secondary" label="إلغاء" @click="cancelBulk" />
          </div>
          <p v-if="bulkError" class="mut" style="color:var(--bad)">{{ bulkError }}</p>
        </div>
      </template>
    </div>
  </template>
  <Addons section="fin" />
</template>
