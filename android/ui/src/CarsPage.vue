<script setup lang="ts">
// صفحة «تراخيص السيارات» — Vue 3 + PrimeVue (الموجة 3، PR 3-1).
// تعرض نفس بيانات الشاشة القديمة (S.cars عبر CS()) ونفس منطق الحالات
// (dst/cworst) ونفس الإجراءات (editCar/delCar/carP) — بلا تغيير في البيانات
// ولا في المنطق ولا في الشكل. نموذج السيارة (editCar) وملفها (carP) يبقيان
// كما هما (حوارات قديمة تُستدعى من هنا — على نمط CompPage مع editC/delC).
// زر «سيارة جديدة» في الشريط العلوي (ACTX) لا في الصفحة — كما في القديم.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed } from 'vue';
import Addons from './Addons.vue';
import { getViewMode, setViewMode } from './core/prefs.js';

const ver = ref(0);
const cf = ref('');
const mode = ref(getViewMode('cars') || 'cards');
const icon = (n, s) => ic(n, s || 16);
const num = (n) => fm(n);
const dateOf = (d) => fd(d);
const stOf = (d) => dst(d);
const worstOf = (c) => cworst(c);
const A = {
  edit: (id) => editCar(id),
  del: (id) => delCar(id),
  prof: (id) => carP(id),
  old: () => amanSwitchCars(false),
};
const setCf = (v) => { cf.value = v; };
const setMode = (m) => { mode.value = m; setViewMode('cars', m); };
const FILTERS = [['', 'الكل'], ['r', 'منتهية'], ['w', 'تنتهي قريبًا'], ['a', 'سارية']];
const labelOf = (w) => (w === 'r' ? 'منتهٍ' : w === 'w' ? 'ينتهي قريبًا' : 'ساري');
const barColor = (cls) => (cls === 'r' ? 'var(--bad)' : cls === 'w' ? 'var(--warn)' : 'var(--ok)');
const kpiBg = (v) => 'linear-gradient(135deg,' + v + ',color-mix(in srgb,' + v + ' 73%,transparent))';
const progOf = (d) => {
  const n = cdays(d);
  return n === null ? 0 : Math.max(0, Math.min(100, (n / 365) * 100));
};
const docCell = (d) => {
  const s = dst(d);
  return { html: fd(d) || '—', txt: s[0], cls: s[1] || 'i' };
};
const kpis = computed(() => {
  ver.value;
  const all = CS();
  const n = (k) => all.filter((c) => cworst(c) === k).length;
  return { total: all.length, r: n('r'), w: n('w'), a: n('a') };
});
const rows = computed(() => {
  ver.value;
  return byRecent(CS().slice())
    .filter((c) => !cf.value || cworst(c) === cf.value)
    .map((c) => ({
      id: c.id,
      plate: c.plate,
      type: c.type,
      model: c.model,
      color: c.color,
      owner: c.owner,
      photo: c.photo,
      docsCount: (c.docs || []).length,
      worst: cworst(c),
      lic: docCell(c.licExp),
      ins: docCell(c.insExp),
      insp: docCell(c.inspExp),
      docs: [
        { label: 'الرخصة', ...docCell(c.licExp), prog: progOf(c.licExp) },
        { label: 'التأمين الإجباري', ...docCell(c.insExp), prog: progOf(c.insExp) },
        { label: 'الفحص الفني', ...docCell(c.inspExp), prog: progOf(c.inspExp) },
      ],
    }));
});
function refresh() { ver.value++; }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div v-if="mode === 'table'" class="tool" style="margin-bottom:0">
      <span style="margin-inline-start:auto;display:flex;gap:6px">
        <button class="btn sm" :class="{ s: mode !== 'cards' }" @click="setMode('cards')"><span v-html="icon('grid', 14)"></span> بطاقات</button>
        <button class="btn sm" :class="{ s: mode !== 'table' }" @click="setMode('table')"><span v-html="icon('list', 14)"></span> جدول</button>
      </span>
    </div>
    <div class="grid k4">
      <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--pri)') }" v-html="icon('car', 23)"></div><div><b :data-n="kpis.total">{{ num(kpis.total) }}</b><span>عدد السيارات</span></div></div>
      <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--bad)') }" v-html="icon('alert', 23)"></div><div><b :data-n="kpis.r">{{ num(kpis.r) }}</b><span>بها مستند منتهٍ</span></div></div>
      <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--warn)') }" v-html="icon('clock', 23)"></div><div><b :data-n="kpis.w">{{ num(kpis.w) }}</b><span>تنتهي خلال 30 يومًا</span></div></div>
      <div class="card kpi"><div class="ic" :style="{ background: kpiBg('var(--ok)') }" v-html="icon('check', 23)"></div><div><b :data-n="kpis.a">{{ num(kpis.a) }}</b><span>سارية</span></div></div>
    </div>
    <div class="card mt">
      <div class="chips" :style="mode === 'cards' ? 'margin:0' : ''">
        <button v-for="f in FILTERS" :key="f[0]" class="chip" :class="{ on: cf === f[0] }" @click="setCf(f[0])">{{ f[1] }}</button>
        <span v-if="mode === 'cards'" style="margin-inline-start:auto;display:flex;gap:6px">
          <button class="btn sm" :class="{ s: mode !== 'cards' }" @click="setMode('cards')"><span v-html="icon('grid', 14)"></span> بطاقات</button>
          <button class="btn sm" :class="{ s: mode !== 'table' }" @click="setMode('table')"><span v-html="icon('list', 14)"></span> جدول</button>
        </span>
      </div>
      <div v-if="mode === 'table'" class="tw">
        <table data-gridnav tabindex="0">
          <tr><th>اللوحة</th><th>السيارة</th><th>المالك / الجهة</th><th>الرخصة</th><th>التأمين الإجباري</th><th>الفحص الفني</th><th class="noprint"></th></tr>
          <tr v-for="r in rows" :key="r.id">
            <td><b>{{ r.plate }}</b></td>
            <td>{{ r.type }} {{ r.model }}<div class="mut">{{ r.color }}</div></td>
            <td>{{ r.owner }}</td>
            <td><div v-html="r.lic.html"></div><span class="tag" :class="r.lic.cls">{{ r.lic.txt }}</span></td>
            <td><div v-html="r.ins.html"></div><span class="tag" :class="r.ins.cls">{{ r.ins.txt }}</span></td>
            <td><div v-html="r.insp.html"></div><span class="tag" :class="r.insp.cls">{{ r.insp.txt }}</span></td>
            <td class="noprint" style="white-space:nowrap">
              <button class="btn s ibt" title="تعديل" @click="A.edit(r.id)"><span v-html="icon('edit', 15)"></span></button>
              <button class="btn s ibt d" title="حذف" @click="A.del(r.id)"><span v-html="icon('trash', 15)"></span></button>
            </td>
          </tr>
          <tr v-if="!rows.length"><td colspan="7" class="mut">لا توجد سيارات. اضغط «سيارة جديدة» لإضافة أول سيارة.</td></tr>
        </table>
      </div>
    </div>
    <div v-if="mode === 'cards'" class="grid k3 mt">
      <div v-for="r in rows" :key="r.id" class="card cc2" @click="A.prof(r.id)">
        <div class="cph">
          <img v-if="r.photo" :src="r.photo" alt="">
          <span v-else v-html="icon('car', 64)"></span>
          <span class="plate">{{ r.plate }}</span>
          <span class="tag cst" :class="r.worst" style="background:var(--card)">{{ labelOf(r.worst) }}</span>
        </div>
        <div style="padding:14px">
          <b style="font-size:15px">{{ r.type }} {{ r.model }}</b>
          <div class="mut">{{ r.owner }}<span v-if="r.color"> · {{ r.color }}</span></div>
          <div v-for="d in r.docs" :key="d.label" style="margin:7px 0">
            <div style="display:flex;justify-content:space-between;font-size:12.5px"><span>{{ d.label }}</span><span class="tag" :class="d.cls">{{ d.txt }}</span></div>
            <div class="prog" style="height:5px;margin-top:4px"><i :style="{ width: d.prog + '%', background: barColor(d.cls) }"></i></div>
          </div>
          <div style="display:flex;gap:6px;margin-top:10px" @click.stop>
            <button class="btn s ibt" :title="'المستندات (' + r.docsCount + ')'" @click="A.prof(r.id)"><span v-html="icon('pclip', 15)"></span></button>
            <button class="btn s ibt" title="تعديل" @click="A.edit(r.id)"><span v-html="icon('edit', 15)"></span></button>
            <button class="btn s ibt d" title="حذف" @click="A.del(r.id)"><span v-html="icon('trash', 15)"></span></button>
          </div>
        </div>
      </div>
      <p v-if="!rows.length" class="mut">لا توجد سيارات. اضغط «سيارة جديدة».</p>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  <Addons section="cars" />
  </div>
</template>
