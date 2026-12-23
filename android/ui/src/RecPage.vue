<script setup lang="ts">
// صفحة «مطابقة كشوف المرتبات» — Vue 3 + PrimeVue (الموجة 3، PR 3-5).
// تعرض نفس شاشة المطابقة القديمة حرفياً وبنفس الترتيب (قائمة الكشوف
// المرفوعة لكل شهر مع «بدء المطابقة الشاملة» و«مسح كشوف الشهر» وحذف
// الكشف، ثم تفاصيل المطابقة للشهر المختار: مؤشراتها الأربعة، وشرائح
// التصنيفات الثمانية + «كل الملاحظات»، وجدول البنود العشرة الأعمدة)
// ونفس الإجراءات القديمة (impP/openRec/recBack/sf/delP/clrP) — بلا
// تغيير في البيانات ولا في المنطق ولا في الشكل. محرك المطابقة نفسه
// (reconAll + calc/insIn + TT/GOOD + TOL=1) يبقى خارج Vue تماماً؛
// الصفحة تعرض فقط وتستدعيه. مصدر البيانات: S.pay + S.emps + S.reqs
// عبر reconAll. لا تُعاد كتابة أي منطق مطابقة هنا: أي انحراف في العرض
// يعني فروقات مطابقة خاطئة.
// ملاحظات موثقة من الكود القديم (لا تغيير فيها):
// - R.rec الفعّال موزّع: RC فارغ ← قائمة الكشوف (recList)، وRC شهر ←
//   تفاصيل المطابقة؛ والفرع الأصلي «ملخص الشهور» داخل R.rec القديمة ميت
//   (لا يُستدعى أبداً بعد التوزيع) فلا يُعرض هنا.
// - rcf (فلتر الشركة) بلا أي عنصر واجهة في القديم (sc موجودة ولا
//   يستدعيها شيء)؛ الصفحة تحترم قيمتها إن ضُبطت خارجياً كما يفعل
//   القديم، بلا إضافة أي عنصر جديد.
// - التسامح TOL=1 جنيه (G7): فرق 1.00 بالضبط يُعتبر مطابقاً؛ وفحص
//   «اختلاف الأجر» يقارن بالأجر الخام e.wage لا المُقنَّن (G4)؛ وحالتا
//   QS وCFS لا تؤثران في المطابقة إطلاقاً (G8) — كلها سلوك المحرك
//   نفسه، وتحرّسه الحزمة الذهبية للمطابقة 12/12 (بوابة هذه الشاشة).
// - زر «رفع كشوف المرتبات» في الشريط العلوي (ACTX) لا في الصفحة —
//   كما في القديم؛ ومعالج الرفع (impP) وحوار Excel (wiz) خارج Vue.
// الموجة 4 — الخطوة 4-3: طابور مراجعة المطابقة (§4.6 + ADR-036) فوق
// reconAll بلا مساس بالمحرك: درجات الثقة (1.00 قومي / 0.95 كود /
// 0.70 اسم+شركة / 0.60 اسم فقط) والعتبة في الإعدادات (ins_match_conf)
// والمفتاح ins_sync_review افتراضياً مغلق؛ والقرارات تُسجَّل في
// audit_log عبر reviewDecide؛ وتقرير الفروقات يُطبع ويُصدَّر مع
// الصفحة كما هي لأن الطباعة تنسخ العرض كاملاً.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed } from 'vue';
import Addons from './Addons.vue';
import { dataVersion } from './core/store.js';

const ver = ref(0);
const icon = (n, s) => ic(n, s || 16);
const num = (n) => fm(n);
const money = (n) => mny(n);
const money2 = (n) => m2(n);
const compName = (id) => cn(id);
const sheetName = (b) => bl(b);
const kpiBg = (v) => 'linear-gradient(135deg,' + v + ',color-mix(in srgb,' + v + ' 73%,transparent))';
const A = {
  impP: () => impP(),
  openRec: (m) => openRec(m),
  recBack: () => recBack(),
  sf: (k) => sf(k),
  delP: (id) => delP(id),
  clrP: (m) => clrP(m),
  old: () => amanSwitchRec(false),
};
const rc = computed(() => {
  ver.value;
  try { return (typeof RC !== 'undefined' && RC) || null; } catch (e) { return null; }
});
const rf = computed(() => {
  ver.value;
  try { return (typeof RF !== 'undefined' && RF) || 'bad'; } catch (e) { return 'bad'; }
});
const rcfVal = computed(() => {
  ver.value;
  try { return (typeof rcf !== 'undefined' && rcf) || ''; } catch (e) { return ''; }
});
const tol = computed(() => {
  ver.value;
  try { return (typeof TOL !== 'undefined' && TOL) || 1; } catch (e) { return 1; }
});
const ttKeys = computed(() => {
  ver.value;
  try { return Object.keys(TT); } catch (e) { return ['missing', 'nod', 'dup', 'diff', 'extra', 'unk', 'wage', 'ok']; }
});
const ttLabel = (t) => {
  try { return TT[t][0]; } catch (e) { return t; }
};
const ttCls = (t) => {
  try { return TT[t][1]; } catch (e) { return 'i'; }
};
const isGood = (t) => {
  try { return GOOD.includes(t); } catch (e) { return t === 'ok'; }
};
const empsCount = computed(() => {
  ver.value;
  try { return (typeof S !== 'undefined' && Array.isArray(S.emps)) ? S.emps.length : 0; } catch (e) { return 0; }
});
const months = computed(() => {
  ver.value;
  try { return [...new Set(PY().map((b) => b.month))].sort().reverse(); } catch (e) { return []; }
});
const monthCards = computed(() => {
  ver.value;
  try {
    return months.value.map((m) => {
      const bs = PY().filter((b) => b.month === m);
      return { m, bs, rows: bs.reduce((a, b) => a + (b.rows ? b.rows.length : 0), 0) };
    });
  } catch (e) { return []; }
});
const detail = computed(() => {
  ver.value;
  try { return rc.value ? reconAll(rc.value) : null; } catch (e) { return null; }
});
const detailItems = computed(() => {
  ver.value;
  try { return (detail.value && detail.value.it) || []; } catch (e) { return []; }
});
const inC = (i) => !rcfVal.value || (i.e && i.e.cid === rcfVal.value) || (i.pcs && i.pcs.includes(rcfVal.value));
const cnt = (t) => detailItems.value.filter((i) => inC(i) && (t === 'bad' ? !isGood(i.t) : i.t === t)).length;
const badCount = computed(() => {
  ver.value;
  return cnt('bad');
});
const bsLabels = computed(() => {
  ver.value;
  try { return (detail.value ? detail.value.bs.map((b) => sheetName(b)) : []).join(' · '); } catch (e) { return ''; }
});
const sum = computed(() => {
  ver.value;
  try { return (detail.value && detail.value.s) || { n: 0, exp: 0, ded: 0 }; } catch (e) { return { n: 0, exp: 0, ded: 0 }; }
});
const chips = computed(() => {
  ver.value;
  return [['bad', 'كل الملاحظات'], ...ttKeys.value.map((t) => [t, ttLabel(t)])].map((x) => ({ k: x[0], label: x[1], n: cnt(x[0]) }));
});
const rowOf = (i) => {
  const o = i.e || (i.ps && i.ps[0]) || {};
  return { t: i.t, tag: ttLabel(i.t), cls: ttCls(i.t), code: o.code || '', name: o.name || '', cid: i.e ? compName(i.e.cid) : '—', pcs: (i.pcs || []).join('، ') || '—', wageSys: i.e ? money(i.e.wage) : '—', wageSheet: i.pw ? money(i.pw) : '—', exp: money2(i.exp), ded: money2(i.ded), d: i.ded - i.exp, dTxt: money2(i.ded - i.exp), m: i.m || '' };
};
const filteredItems = computed(() => {
  ver.value;
  return detailItems.value.filter((i) => inC(i) && (rf.value === 'bad' ? !isGood(i.t) : i.t === rf.value));
});
const rows = computed(() => {
  ver.value;
  return filteredItems.value.map(rowOf);
});
// الأداء: الترقيم 50/صفحة بنمط FinPage — التصفية أولاً ثم تحويل
// الصفحة الحالية فقط (لا تحويل كل البنود عند كل تركيب). والطباعة /
// التصدير تنسخ العرض كما هو: عند وضع الطباعة (يضبطه rpt() قبل
// النسخ) تُعرض كل الصفوف لا الصفحة الحالية فقط.
const ITEMS_PER_PAGE = 50;
const detPage = ref(1);
const detPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / ITEMS_PER_PAGE)));
const pageRows = computed(() => filteredItems.value.slice((detPage.value - 1) * ITEMS_PER_PAGE, detPage.value * ITEMS_PER_PAGE).map(rowOf));
const shownRows = computed(() => {
  ver.value;
  return (typeof window !== 'undefined' && window.__recPrintAll) ? rows.value : pageRows.value;
});
function prevDetPage() { if (detPage.value > 1) detPage.value--; }
function nextDetPage() { if (detPage.value < detPages.value) detPage.value++; }
const diffTotal = computed(() => {
  ver.value;
  return money2(sum.value.ded - sum.value.exp);
});
// الموجة 4 — الخطوة 4-3: طابور المراجعة وتقرير الفروقات (فوق reconAll
// بلا مساس بالمحرك؛ والغلاف matchReviewState/reviewDecide في index.html).
const reviewOn = computed(() => {
  ver.value;
  try { return (typeof reviewEnabled === 'function') ? !!reviewEnabled() : false; } catch (e) { return false; }
});
const reviewState = computed(() => {
  ver.value;
  // الأداء: نمرّر نتيجة reconAll المحسوبة في detail (preRecon) بدل
  // إعادة تشغيل محرك المطابقة كاملاً مرة ثانية عند كل تركيب.
  try { return rc.value ? matchReviewState(rc.value, detail.value) : null; } catch (e) { return null; }
});
const queuePending = computed(() => {
  ver.value;
  try { return (reviewState.value && reviewState.value.queue ? reviewState.value.queue : []).filter((q) => !q.decision); } catch (e) { return []; }
});
const queueDecided = computed(() => {
  ver.value;
  try { return (reviewState.value && reviewState.value.queue ? reviewState.value.queue : []).filter((q) => !!q.decision); } catch (e) { return []; }
});
const diffReport = computed(() => {
  ver.value;
  try { return (reviewState.value && reviewState.value.report) || null; } catch (e) { return null; }
});
// الأداء: قائمة الموظفين لاختيار «موظف آخر» تُبنى فقط عند عرض طابور
// المراجعة (computed كسول)، وتُخزَّن حسب نسخة البيانات بدل إعادة
// الترتيب عند كل تحديث؛ وبمقارن واحد معاد استخدامه.
const AR_COLL = new Intl.Collator('ar');
let _empsListCache = { ver: -1, val: [] };
const empsList = computed(() => {
  ver.value;
  const v = dataVersion();
  if (_empsListCache.ver === v && _empsListCache.val) return _empsListCache.val;
  let val = [];
  try { val = (typeof S !== 'undefined' && Array.isArray(S.emps)) ? [...S.emps].sort((a, b) => AR_COLL.compare(String(a.name || ''), String(b.name || ''))) : []; } catch (e) { val = []; }
  _empsListCache = { ver: v, val };
  return val;
});
const reassignSel = ref({});
const decLabel = (d) => ({ confirm: 'مؤكد', reject: 'مرفوض', reassign: 'معاد إسناده' }[d] || d || '');
const fmtTs = (ts) => { try { return ts ? new Date(ts).toLocaleString('ar-EG') : '—'; } catch (e) { return '—'; } };
const confTxt = (c) => { try { return (typeof c === 'number') ? c.toFixed(2) : '—'; } catch (e) { return '—'; } };
Object.assign(A, {
  revConfirm: (k) => reviewDecide(k, 'confirm'),
  revReject: (k) => reviewDecide(k, 'reject'),
  revReassign: (k) => reviewDecide(k, 'reassign', (reassignSel.value[k] || '')),
});
function refresh() { ver.value++; }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div v-if="!rc" class="card">
      <h3><span v-html="icon('layers', 18)"></span> الخطوة 1: رفع كشوف المرتبات (ذاكرة مؤقتة)</h3>
      <p class="mut">ارفع كشوف كل الشركات واحدًا تلو الآخر. تُحفظ الكشوف هنا مؤقتًا بدون أي مطابقة، وعند الانتهاء اضغط «بدء المطابقة الشاملة» لتُراجع كل الكشوف مرة واحدة على كل الموظفين المسجلين بالبرنامج، أيًّا كانت الشركة التي ورد اسم الموظف في كشفها.</p>
      <div class="tool"><button class="btn" @click="A.impP"><span v-html="icon('up', 16)"></span> رفع كشف / كشوف جديدة</button></div>
      <template v-if="monthCards.length">
        <div v-for="mc in monthCards" :key="mc.m" class="card" style="margin-top:12px;box-shadow:none">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <b style="font-size:16px">شهر {{ mc.m }}</b>
            <span class="tag i">{{ num(mc.bs.length) }} كشف · {{ num(mc.rows) }} سطر</span>
            <span style="margin-inline-start:auto;display:flex;gap:8px">
              <button class="btn" @click="A.openRec(mc.m)"><span v-html="icon('layers', 15)"></span> بدء المطابقة الشاملة</button>
              <button class="btn s d" @click="A.clrP(mc.m)"><span v-html="icon('trash', 15)"></span> مسح كشوف الشهر</button>
            </span>
          </div>
          <div class="tw"><table data-gridnav tabindex="0">
            <tr><th>اسم الكشف</th><th>الملف</th><th>عدد الأسطر</th><th>تاريخ الرفع</th><th class="noprint"></th></tr>
            <tr v-for="b in mc.bs" :key="b.id">
              <td>{{ sheetName(b) }}</td>
              <td>{{ b.file }}</td>
              <td>{{ num(b.rows ? b.rows.length : 0) }}</td>
              <td>{{ b.at }}</td>
              <td class="noprint"><button class="btn s ibt d noprint" title="حذف الكشف" @click="A.delP(b.id)"><span v-html="icon('trash', 15)"></span></button></td>
            </tr>
          </table></div>
        </div>
      </template>
      <p v-else class="mut">لم يتم رفع أي كشف بعد. اضغط «رفع كشف / كشوف جديدة».</p>
    </div>
    <div v-else>
      <div class="card" style="margin-bottom:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <button class="btn sm s noprint" @click="A.recBack"><span v-html="icon('chevR', 14)"></span> رجوع</button>
        <b>المطابقة الشاملة — شهر {{ rc }}</b>
        <span class="tag i">كل الكشوف كأنها شركة واحدة · {{ num(empsCount) }} موظف مسجل</span>
        <span class="mut">{{ bsLabels }}</span>
      </div>
      <div class="grid k4">
        <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--pri)') }" v-html="icon('users', 23)"></div><div><b :data-n="sum.n">{{ num(sum.n) }}</b><span>مؤمن عليهم مستحق لهم خصم</span></div></div>
        <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--pri2)') }" v-html="icon('coins', 23)"></div><div><b :data-n="Math.round(sum.exp)" data-m="1">{{ money(sum.exp) }}</b><span>المستحق حسب السجلات</span></div></div>
        <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--info)') }" v-html="icon('clip', 23)"></div><div><b :data-n="Math.round(sum.ded)" data-m="1">{{ money(sum.ded) }}</b><span>المخصوم فعليًا بالكشوف</span></div></div>
        <div class="card kpi"><div class="ic" :style="{ background: kpiBg(badCount ? 'var(--warn)' : 'var(--ok)') }" v-html="icon('alert', 23)"></div><div><b :data-n="badCount">{{ num(badCount) }}</b><span>عدد الملاحظات</span></div></div>
      </div>
      <div v-if="rc && diffReport" class="card mt">
        <h3><span v-html="icon('clip', 18)"></span> تقرير الفروقات — شهر {{ rc }}</h3>
        <p class="mut">يُطبع ويُصدَّر مع الصفحة من زر الطباعة / التصدير أعلى الشاشة. العتبة الحالية للتلقائي: {{ confTxt(diffReport.autoThreshold) }} (من الإعدادات — ins_match_conf).</p>
        <div class="chips">
          <span class="tag a">تلقائي: {{ num(diffReport.auto) }}</span>
          <span class="tag w">مُحال للمراجعة: {{ num(diffReport.review) }}</span>
          <span class="tag i">تمت مراجعته: {{ num(diffReport.decided) }} (مؤكد {{ num(diffReport.confirmed) }} · مرفوض {{ num(diffReport.rejected) }} · معاد إسناده {{ num(diffReport.reassigned) }})</span>
          <span class="tag w">بانتظار المراجعة: {{ num(diffReport.pending) }}</span>
          <span class="tag w">خصم على اسم غير مسجل: {{ num(diffReport.unk) }}</span>
        </div>
      </div>
      <div v-if="rc && reviewOn" class="card mt">
        <h3><span v-html="icon('users', 18)"></span> طابور المراجعة ({{ num(queuePending.length) }} بانتظار)</h3>
        <p class="mut">صفوف دون عتبة التلقائي: ثقة 0.70 (اسم + شركة) تظهر مقبولة افتراضياً مع تمييز، وأقل من 0.70 مراجعة إجبارية — لا يُطبَّق شيء تلقائياً هنا. كل قرار يُسجَّل في سجل التدقيق (من راجع؟ ومتى؟ وماذا قرر؟).</p>
        <div v-if="queuePending.length" class="tw"><table>
          <tr><th>الكشف الأصلي</th><th>الموظف المرشح</th><th>الثقة والسبب</th><th class="noprint">القرار</th></tr>
          <tr v-for="q in queuePending" :key="q.key">
            <td><div v-for="r in q.rows" :key="r.nid + r.code + r.name"><b>{{ r.name }}</b><span class="mut"> · {{ r.code || 'بلا كود' }} · {{ r.pc }}</span><br><span class="mut">الأجر {{ money(r.wage) }} · المخصوم {{ money(r.ded) }}</span></div></td>
            <td><b>{{ q.emp.name }}</b><br><span class="mut">{{ q.emp.code }} · {{ q.emp.company || '—' }}</span></td>
            <td><b>{{ confTxt(q.conf) }}</b><br><span class="mut">{{ q.reason }}</span><span v-if="q.defaultAccept" class="tag i"> مقبول افتراضياً</span></td>
            <td class="noprint">
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <button class="btn s" @click="A.revConfirm(q.key)">تأكيد</button>
                <button class="btn s d" @click="A.revReject(q.key)">رفض</button>
                <select v-model="reassignSel[q.key]" style="max-width:180px"><option value="">اختر موظفاً آخر…</option><option v-for="e in empsList" :key="e.id" :value="e.id">{{ e.name }} — {{ e.code }}</option></select>
                <button class="btn s" @click="A.revReassign(q.key)">اختيار موظف آخر</button>
              </div>
            </td>
          </tr>
        </table></div>
        <p v-else class="mut">لا توجد بنود بانتظار المراجعة لهذا الشهر.</p>
        <div v-if="queueDecided.length" style="margin-top:12px">
          <h3 style="font-size:15px">قرارات مسجلة ({{ num(queueDecided.length) }})</h3>
          <div v-for="q in queueDecided" :key="q.key" class="mut" style="padding:4px 0"><b>{{ q.emp.name }}</b> — {{ decLabel(q.decision.decision) }} · {{ q.decision.by || '—' }} · {{ fmtTs(q.decision.at) }}<span v-if="q.decision.newEmpId"> · إلى موظف آخر</span></div>
        </div>
      </div>
      <div v-else-if="rc" class="card mt"><p class="mut">طابور المراجعة متوقف — فعّله من الإعدادات (ins_sync_review) لتظهر هنا الصفوف المحالة للمراجعة البشرية. تقرير الفروقات أعلاه يعمل دائماً.</p></div>
      <div class="card mt">
        <h3><span v-html="icon('layers', 18)"></span> تفاصيل المطابقة (الفرق الإجمالي: {{ diffTotal }})</h3>
        <div class="chips"><button v-for="c in chips" :key="c.k" class="chip" :class="{ on: rf === c.k }" @click="A.sf(c.k)">{{ c.label }} ({{ num(c.n) }})</button></div>
        <div class="tw"><table data-gridnav tabindex="0">
          <tr><th>النوع</th><th>الكود</th><th>الاسم</th><th>الشركة بالنظام</th><th>اسم الكشف (للتوضيح)</th><th>الأجر (سجل / كشف)</th><th>المستحق</th><th>المخصوم</th><th>الفرق</th><th>الملاحظة</th></tr>
          <tr v-for="(r, idx) in shownRows" :key="idx">
            <td><span class="tag" :class="r.cls">{{ r.tag }}</span></td>
            <td>{{ r.code }}</td>
            <td><b>{{ r.name }}</b></td>
            <td>{{ r.cid }}</td>
            <td>{{ r.pcs }}</td>
            <td>{{ r.wageSys }} / {{ r.wageSheet }}</td>
            <td>{{ r.exp }}</td>
            <td>{{ r.ded }}</td>
            <td :style="{ color: Math.abs(r.d) > tol ? 'var(--bad)' : 'inherit', fontWeight: 700 }">{{ r.dTxt }}</td>
            <td>{{ r.m }}</td>
          </tr>
          <tr v-if="!shownRows.length"><td colspan="10" class="mut">لا توجد بنود في هذا التصنيف</td></tr>
        </table></div>
        <div v-if="detPages > 1" class="noprint" style="display:flex;gap:8px;align-items:center;margin-top:8px">
          <button type="button" class="btn s sm" :disabled="detPage <= 1" @click="prevDetPage">السابق</button>
          <span class="mut">صفحة {{ num(detPage) }} من {{ num(detPages) }} — {{ num(filteredItems.length) }} بند</span>
          <button type="button" class="btn s sm" :disabled="detPage >= detPages" @click="nextDetPage">التالي</button>
        </div>
      </div>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  <Addons section="rec" />
  </div>
</template>
