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
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed } from 'vue';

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
const rows = computed(() => {
  ver.value;
  return detailItems.value
    .filter((i) => inC(i) && (rf.value === 'bad' ? !isGood(i.t) : i.t === rf.value))
    .map((i) => {
      const o = i.e || (i.ps && i.ps[0]) || {};
      return { t: i.t, tag: ttLabel(i.t), cls: ttCls(i.t), code: o.code || '', name: o.name || '', cid: i.e ? compName(i.e.cid) : '—', pcs: (i.pcs || []).join('، ') || '—', wageSys: i.e ? money(i.e.wage) : '—', wageSheet: i.pw ? money(i.pw) : '—', exp: money2(i.exp), ded: money2(i.ded), d: i.ded - i.exp, dTxt: money2(i.ded - i.exp), m: i.m || '' };
    });
});
const diffTotal = computed(() => {
  ver.value;
  return money2(sum.value.ded - sum.value.exp);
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
      <div class="card mt">
        <h3><span v-html="icon('layers', 18)"></span> تفاصيل المطابقة (الفرق الإجمالي: {{ diffTotal }})</h3>
        <div class="chips"><button v-for="c in chips" :key="c.k" class="chip" :class="{ on: rf === c.k }" @click="A.sf(c.k)">{{ c.label }} ({{ num(c.n) }})</button></div>
        <div class="tw"><table data-gridnav tabindex="0">
          <tr><th>النوع</th><th>الكود</th><th>الاسم</th><th>الشركة بالنظام</th><th>اسم الكشف (للتوضيح)</th><th>الأجر (سجل / كشف)</th><th>المستحق</th><th>المخصوم</th><th>الفرق</th><th>الملاحظة</th></tr>
          <tr v-for="(r, idx) in rows" :key="idx">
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
          <tr v-if="!rows.length"><td colspan="10" class="mut">لا توجد بنود في هذا التصنيف</td></tr>
        </table></div>
      </div>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  </div>
</template>
