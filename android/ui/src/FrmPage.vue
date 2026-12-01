<script setup lang="ts">
// صفحة «استمارات التأمينات» — Vue 3 + PrimeVue (الموجة 3، PR 3-4).
// تعرض نفس شاشة الاستمارات القديمة حرفياً وبنفس الترتيب (مبدّل
// الاستمارتين 1 دخول و6 خروج، وقائمة الموظفين مع خيار «موظف جديد»،
// ولوحة الموظف الجديد، وتحذيرات أطوال المربعات، وأزرار الطباعة الأربع،
// وخيار التسجيل التلقائي عند الطباعة، ومعايرة الوجه/الظهر، وتحريك
// الصفحة كلها، والمعايرة بالقياس، وخيارات الأرقام وملء المربعات،
// وقائمة الخانات المجمّعة بالأقسام مع آلي/يدوي وقيمها، ومعاينة الصفحة
// عبر fmPage نفسه) ونفس الإجراءات القديمة (fsel/selF/fmode/fcal/fopt/
// nudge/fshift/fcalc/fcopyCal/nudge0/fcv/clrVals/fcmp/saveNewEmp/
// fsel2/frmPrint) — بلا تغيير في البيانات ولا في المنطق ولا في الشكل.
// منطق الطباعة نفسه (frmPrint/fmDoc/fmPage) يبقى خارج Vue تماماً؛
// الصفحة تعرض فقط وتستدعيه. مصدر البيانات: S.emps + S.companies +
// S.cfg (قواعد الاستمارات في S.fm عبر FM()) + FSPEC/FIMG.
// FSPEC تُحمَّل كسولاً (aman-v15-forms.js)؛ والتغليف في aman-v13-ui.js
// لا يركّب Vue قبل تحميلها (حارس guard) فيُعرض الشكل القديم مع
// «جارٍ تحميل الاستمارات…» حتى تكتمل، ثم يعيد go('frm') التركيب.
// ملاحظة: مربع بحث الموظفين هنا كما في القديم (PR 33) — نفس السلوك
// حرفياً (تصفية بالنص الكامل أثناء الكتابة، والمختار الحالي وخيار
// «موظف جديد» ظاهران، والنص في FS.empQ ويُصفَّر عند التبديل بين
// الاستمارتين)؛ والتصفية بمُطبِّع البرنامج nz()/hay() نفسه.
// وفوق ذلك: قائمة مطابقة ظاهرة تحت المربع تتحدث مع كل حرف (بلا
// اختيار تلقائي) — الضغط على مطابِق يختاره، وEnter يختار أول
// تطابق، وEsc يغلق القائمة؛ و«موظف جديد» أول القائمة في استمارة الدخول.
// التحقق من الطباعة على A4 يدوي على طابعة فعلية قبل قلب المفتاح
// (المسودة §3.3) — المفتاح ins_ui_frm يبقى مغلقاً افتراضياً.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed, nextTick } from 'vue';

const ver = ref(0);
const icon = (n, s) => ic(n, s || 16);
const compName = (id) => cn(id);
const FORM_KEYS = ['entry', 'exit'];
const CAL_FIELDS = [['dx', 'إزاحة أفقية (مم)'], ['dy', 'إزاحة رأسية (مم)'], ['sx', 'تكبير أفقي %'], ['sy', 'تكبير رأسي %']];
const SHIFT_STEPS = [['٠٫٥ مم', 0.5], ['٠٫١ مم', 0.1]];
const MC_FIELDS = [['mc_l', 'بُعد العلامة العلوية اليسرى عن حافة الورق اليسرى (المفروض ١٠)', '10'], ['mc_t', 'بُعدها عن حافة الورق العليا (المفروض ١٠)', '10'], ['mc_w', 'المسافة بين العلامتين العلويتين يمين/يسار (المفروض ١٩٠)', '190'], ['mc_h', 'المسافة بين العلامتين اليسريين أعلى/أسفل (المفروض ٢٧٧)', '277']];

const specOk = computed(() => {
  ver.value;
  try { return typeof FSPEC !== 'undefined' && !!FSPEC; } catch (e) { return false; }
});
const fk = computed(() => {
  ver.value;
  try { return (typeof FS !== 'undefined' && FS.form) || 'entry'; } catch (e) { return 'entry'; }
});
const formTitle = (k) => {
  try { return (typeof FSPEC !== 'undefined' && FSPEC[k] && FSPEC[k].title) || k; } catch (e) { return k; }
};
const emps = computed(() => {
  ver.value;
  try { return (typeof S !== 'undefined' && Array.isArray(S.emps)) ? S.emps : []; } catch (e) { return []; }
});
const companies = computed(() => {
  ver.value;
  try { return (typeof S !== 'undefined' && Array.isArray(S.companies)) ? S.companies : []; } catch (e) { return []; }
});
const ctx = computed(() => {
  ver.value;
  try { return (typeof fctx === 'function') ? fctx() : { e: {}, c: {}, vals: {} }; } catch (e) { return { e: {}, c: {}, vals: {} }; }
});
const ctxE = computed(() => (ctx.value && ctx.value.e) || {});
const ctxVals = computed(() => (ctx.value && ctx.value.vals) || {});
const empSelVal = computed(() => {
  ver.value;
  try {
    const f = (typeof FS !== 'undefined' && FS.emp) || '';
    if (f === 'new' || emps.value.some((e) => e.id === f)) return f;
    return (ctxE.value && ctxE.value.id) || '';
  } catch (e) { return ''; }
});
const empQ = computed(() => {
  ver.value;
  try { return (typeof FS !== 'undefined' && FS.empQ) || ''; } catch (e) { return ''; }
});
/* قائمة المطابقة الظاهرة تحت مربع البحث (بلا اختيار تلقائي) */
const sugOpen = ref(false);
const empSearchInput = ref(null);
const empMatches = computed(() => {
  ver.value;
  try {
    const q = (typeof nz === 'function') ? nz(empQ.value || '') : (empQ.value || '').trim();
    if (!q) return [];
    return emps.value.filter((e) => (typeof hay === 'function' ? hay(e).includes(q) : false)).slice(0, 8);
  } catch (e) { return []; }
});
const empsFiltered = computed(() => {
  ver.value;
  try {
    const q = (typeof nz === 'function') ? nz(empQ.value || '') : (empQ.value || '');
    if (!q) return emps.value;
    const cur = (ctxE.value && ctxE.value.id) || '';
    const sel = (typeof FS !== 'undefined' && FS.emp) || '';
    return emps.value.filter((e) => e.id === cur || e.id === sel || (typeof hay === 'function' ? hay(e).includes(q) : true));
  } catch (e) { return emps.value; }
});
const empNoRes = computed(() => {
  ver.value;
  try { return emps.value.length > 0 && empsFiltered.value.length === 0 && fk.value !== 'entry'; } catch (e) { return false; }
});
const empIsNew = computed(() => {
  ver.value;
  try { return (typeof FS !== 'undefined' && FS.emp) === 'new'; } catch (e) { return false; }
});
const newCid = computed(() => {
  ver.value;
  try {
    const c0 = companies.value[0];
    return (typeof FS !== 'undefined' && FS.cid) || (c0 && c0.id) || '';
  } catch (e) { return ''; }
});
const warnsArr = computed(() => {
  ver.value;
  try {
    if (!ctxE.value.id) return [];
    return (typeof warns === 'function') ? warns(fk.value, ctx.value) : [];
  } catch (e) { return []; }
});
const autoreg = computed(() => {
  ver.value;
  try { return FM().autoreg !== false; } catch (e) { return true; }
});
const pg = computed(() => {
  ver.value;
  try { return (typeof FS !== 'undefined' && FS.pg) || 0; } catch (e) { return 0; }
});
const pageSpec = computed(() => {
  ver.value;
  try {
    if (!specOk.value) return null;
    const F = FSPEC[fk.value];
    return (F && F.pages && F.pages[pg.value]) || null;
  } catch (e) { return null; }
});
const cal = computed(() => {
  ver.value;
  try {
    const p = pageSpec.value;
    if (!p) return {};
    return (FM().cal[p.img] || {});
  } catch (e) { return {}; }
});
const calVal = (k) => {
  const v = cal.value[k];
  return v ?? (k[0] === 's' ? 100 : 0);
};
const flipVal = computed(() => !!(cal.value && cal.value.flip));
const arVal = computed(() => {
  ver.value;
  try { return FM().ar !== false ? '1' : '0'; } catch (e) { return '1'; }
});
const rtlVal = computed(() => {
  ver.value;
  try { return !FM().rtl ? '0' : '1'; } catch (e) { return '0'; }
});
const sections = computed(() => {
  ver.value;
  try {
    const p = pageSpec.value;
    if (!p || !Array.isArray(p.f)) return [];
    const order = [];
    const map = {};
    p.f.forEach((f) => {
      const s = f.sec || 'عام';
      if (!map[s]) { map[s] = []; order.push(s); }
      map[s].push(f);
    });
    return order.map((s) => ({ name: s, fields: map[s] }));
  } catch (e) { return []; }
});
const isAutoF = (f) => {
  try { return isAuto(fk.value, f); } catch (e) { return !!f.auto; }
};
const fieldVal = (f) => {
  const v = ctxVals.value[f.id];
  return v ?? '';
};
const fieldAuto = (f) => {
  try { return String(fval(f, ctx.value) ?? ''); } catch (e) { return ''; }
};
const fieldPh = (f) => {
  if (f.t === 'dbox') return 'يوم/شهر/سنة';
  const au = fieldAuto(f);
  return au ? 'آلي: ' + au : 'اكتب القيمة لتُطبع';
};
const fieldDisp = (f) => {
  const cur = fieldVal(f);
  if (f.t === 'dbox') {
    try { return dmy(cur); } catch (e) { return cur; }
  }
  return cur;
};
const selId = computed(() => {
  ver.value;
  try { return (typeof FS !== 'undefined' && FS.sel) || ''; } catch (e) { return ''; }
});
const previewHtml = computed(() => {
  ver.value;
  try {
    if (!specOk.value || !pageSpec.value) return '';
    return fmPage(fk.value, pg.value, ctx.value, { preview: true });
  } catch (e) { return ''; }
});
const A = {
  fsel: (k, v) => fsel(k, v),
  selF: (id) => selF(id),
  fmode: (id, v) => fmode(id, v),
  fcal: (k, v) => fcal(k, v),
  fopt: (k, v) => fopt(k, v),
  nudge: (a, b) => nudge(a, b),
  nudge0: () => nudge0(),
  fshift: (a, b) => fshift(a, b),
  fcalc: () => fcalc(),
  fcopyCal: () => fcopyCal(),
  fcv: (id, val, t) => fcv(id, val, t),
  clrVals: () => clrVals(),
  fcmp: (v) => fcmp(v),
  saveNewEmp: (pr) => saveNewEmp(pr),
  fsel2: (p) => fsel2(p),
  print: (w) => frmPrint(w),
  dmaskIn: (f, ev) => { if (f.t === 'dbox') dmask(ev.target); },
  old: () => amanSwitchFrm(false),
};
const onEmpQ = (v) => {
  try { if (typeof FS !== 'undefined') FS.empQ = v; } catch (e) {}
  try { sugOpen.value = !!((typeof nz === 'function' ? nz(v || '') : (v || '').trim())); } catch (e) { sugOpen.value = !!v; }
  refresh();
};
const pickEmp = (id) => {
  if (!id) return;
  try { if (typeof FS !== 'undefined') FS.emp = id; } catch (e) {}
  sugOpen.value = false;
  refresh();
  nextTick(() => {
    const inp = empSearchInput.value;
    if (inp && inp.focus) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {} }
  });
};
const onEmpEnter = () => { const m = empMatches.value; if (m.length) pickEmp(m[0].id); };
const onEmpEsc = () => { sugOpen.value = false; };
const switchForm = (k) => {
  sugOpen.value = false;
  try { if (typeof FS !== 'undefined') FS.empQ = ''; } catch (e) {}
  A.fsel('form', k);
};
function refresh() { ver.value++; }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div v-if="!specOk" class="card"><p class="mut">جارٍ تحميل الاستمارات…</p></div>
    <div v-else class="grid" style="grid-template-columns:minmax(300px,400px) 1fr;align-items:start">
      <div class="card">
        <h3><span v-html="icon('form', 18)"></span> طباعة الاستمارات على الورق المطبوع</h3>
        <div class="chips"><button v-for="k in FORM_KEYS" :key="k" class="chip" :class="{ on: fk === k }" @click="switchForm(k)">{{ formTitle(k) }}</button></div>
        <label class="mut">الموظف</label>
        <input ref="empSearchInput" placeholder="ابحث بالاسم أو الكود أو الشركة…" :value="empQ" @input="onEmpQ($event.target.value)" @keydown.enter="onEmpEnter" @keydown.esc="onEmpEsc">
        <div v-if="sugOpen && (empMatches.length || fk === 'entry')" class="gr">
          <button v-if="fk === 'entry'" type="button" class="gi" @click="pickEmp('new')"><span>➕ موظف جديد (غير مسجل بعد)</span></button>
          <button v-for="e in empMatches" :key="e.id" type="button" class="gi" @click="pickEmp(e.id)"><span>{{ e.name }}</span><small>{{ compName(e.cid) }} · {{ e.code || '' }}{{ e.status === 'active' ? '' : ' · مستقيل' }}</small></button>
        </div>
        <select id="empSel" :value="empSelVal" @change="A.fsel('emp', $event.target.value)">
          <option v-if="fk === 'entry'" value="new">➕ موظف جديد (غير مسجل بعد)</option>
          <option v-for="e in empsFiltered" :key="e.id" :value="e.id">{{ e.name }} — {{ compName(e.cid) }}{{ e.status === 'active' ? '' : ' (مستقيل)' }}</option>
          <option v-if="!emps.length">لا يوجد موظفون</option>
        </select>
        <div v-if="empNoRes" class="mut">لا يوجد موظف مطابق للبحث</div>
        <div v-if="empIsNew" class="card" style="margin-top:12px;box-shadow:none;border-color:var(--pri2)">
          <b><span v-html="icon('uplus', 16)"></span> موظف جديد غير مسجل</b>
          <p class="mut">اكتب بيانات الموظف في الحقول الصغيرة تحت كل خانة (الاسم، الرقم القومي، الأجر، تاريخ بدء الاشتراك…). تظهر فورًا على الاستمارة، وعند «حفظ الموظف» يُضاف تلقائيًا إلى سجلات المؤمن عليهم.</p>
          <label class="mut">الشركة التي سيُسجَّل عليها</label>
          <select :value="newCid" @change="A.fcmp($event.target.value)"><option v-for="c in companies" :key="c.id" :value="c.id">{{ c.name }}</option></select>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" @click="A.saveNewEmp(0)"><span v-html="icon('check', 15)"></span> حفظ الموظف في السجلات</button><button class="btn s" @click="A.saveNewEmp(1)"><span v-html="icon('print', 15)"></span> حفظ وطباعة</button></div>
        </div>
        <p v-if="warnsArr.length" class="tag r" style="margin-top:10px;white-space:normal"><span v-html="icon('alert', 14)"></span> الرقم أطول من المربعات: {{ warnsArr.join('، ') }}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0"><button class="btn" @click="A.print('both')"><span v-html="icon('print', 16)"></span> طباعة (وجه وظهر)</button><button class="btn s" @click="A.print('front')">الوجه فقط</button><button class="btn s" @click="A.print('back')">الظهر فقط</button><button class="btn s" @click="A.print('test')"><span v-html="icon('file', 15)"></span> ورقة اختبار</button></div>
        <label style="display:flex;gap:8px;align-items:center;color:var(--tx);margin:6px 0 10px"><input type="checkbox" style="width:auto" :checked="autoreg" @change="A.fopt('autoreg', $event.target.checked ? '1' : '0')"> {{ fk === 'entry' ? 'عند الطباعة: تسجيل الموظف الجديد مؤمنًا عليه تلقائيًا' : 'عند الطباعة: تسجيل خروج الموظف تلقائيًا (بتاريخ الانتهاء المكتوب أو تاريخ اليوم)' }}</label>
        <p class="mut">ضع الاستمارة الأصلية في الطابعة ثم اطبع. ابدأ بـ «ورقة اختبار» لمقارنة مواضع البيانات بالخانات وضبط المعايرة. الطباعة على الوجهين تلقائيًا من نافذة الطباعة (Print on both sides).</p>
        <h3 style="margin-top:18px"><span v-html="icon('sliders', 17)"></span> معايرة {{ pg ? 'الظهر' : 'الوجه' }}</h3>
        <div class="fg"><div v-for="c in CAL_FIELDS" :key="c[0]" class="fl"><label>{{ c[1] }}</label><input type="number" step="0.1" :value="calVal(c[0])" @change="A.fcal(c[0], $event.target.value)"></div></div>
        <label v-if="pg" style="display:flex;gap:8px;align-items:center;color:var(--tx)"><input type="checkbox" style="width:auto" :checked="flipVal" @change="A.fcal('flip', $event.target.checked)"> قلب الظهر 180° (لو خرج مقلوبًا عند الطباعة على الوجهين)</label>
        <div class="mut" style="margin:12px 0 4px;font-weight:700">تحريك الصفحة كلها (لفرق الورق أو الطابعة)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <template v-for="(st, i) in SHIFT_STEPS" :key="st[0]">
            <span class="mut" style="min-width:48px">{{ st[0] }}</span><button class="btn s sm ibt" @click="A.fshift(-st[1], 0)">←</button><button class="btn s sm ibt" @click="A.fshift(st[1], 0)">→</button><button class="btn s sm ibt" @click="A.fshift(0, -st[1])">↑</button><button class="btn s sm ibt" @click="A.fshift(0, st[1])">↓</button>
            <span v-if="i === 0" style="flex-basis:100%"></span>
          </template>
        </div>
        <p class="mut" style="margin:6px 0">لو كل البيانات مزاحة بنفس القدر فاستخدم هذه الأزرار (أو القياس بالأسفل)، ولا تحرك الخانات واحدة واحدة؛ تحريك الخانة الواحدة للأخطاء الفردية فقط.</p>
        <details class="fcalc" style="margin:8px 0">
          <summary style="cursor:pointer;font-weight:700">معايرة بالقياس (أدق من التجريب بالعين)</summary>
          <p class="mut">١) اطبع «ورقة اختبار» على ورقة A4 عادية، وحجم الطباعة ١٠٠٪ (Actual size) بدون «ملاءمة للصفحة». ستجد أربع علامات (+) في الأركان.<br>٢) قِس بالمسطرة بالمليمتر ثم اضغط «احسب وطبّق».</p>
          <div class="fg"><div v-for="m in MC_FIELDS" :key="m[0]" class="fl"><label>{{ m[1] }}</label><input :id="m[0]" type="number" step="0.1" :placeholder="m[2]"></div></div>
          <button class="btn sm" @click="A.fcalc">احسب وطبّق</button> <button class="btn s sm" @click="A.fcopyCal" title="ينسخ إزاحة وتكبير هذه الصفحة إلى الصفحات المماثلة (وجه مع وجه، ظهر مع ظهر) في الاستمارتين">نسخ لباقي الصفحات المماثلة</button>
        </details>
        <div class="fg">
          <div class="fl"><label>الأرقام المطبوعة</label><select :value="arVal" @change="A.fopt('ar', $event.target.value)"><option value="1">عربية (٠١٢)</option><option value="0">إنجليزية (012)</option></select></div>
          <div class="fl"><label>ملء المربعات</label><select :value="rtlVal" @change="A.fopt('rtl', $event.target.value)"><option value="0">من اليسار لليمين</option><option value="1">من اليمين لليسار</option></select></div>
        </div>
        <h3 style="margin-top:18px"><span v-html="icon('list', 17)"></span> الخانات (آلي / يدوي)</h3>
        <p class="mut">الخانة «يدوي» تُترك فارغة للكتابة بخط اليد، أو اكتب لها قيمة في الحقل الصغير تحتها لتُطبع (تُحفظ لهذا الموظف).</p>
        <button class="btn s sm" @click="A.clrVals">مسح القيم المكتوبة لهذا الموظف</button>
        <template v-for="s in sections" :key="s.name">
          <div class="mut" style="margin:10px 0 4px;font-weight:700">{{ s.name }}</div>
          <template v-for="f in s.fields" :key="f.id">
            <label style="display:flex;gap:8px;align-items:center;margin:2px 0;color:var(--tx);cursor:pointer"><input type="checkbox" style="width:auto" :checked="isAutoF(f)" @change="A.fmode(f.id, $event.target.checked)"><span :style="selId === f.id ? 'color:var(--warn);font-weight:700' : ''" @click="A.selF(f.id)">{{ f.label }}</span><span class="tag" :class="isAutoF(f) ? 'a' : 'i'" style="margin-inline-start:auto">{{ isAutoF(f) ? 'آلي' : 'يدوي' }}</span></label>
            <label v-if="f.t === 'chk'" style="display:flex;gap:6px;align-items:center;margin:0 0 6px;padding-inline-start:26px;color:var(--mut);font-size:12px"><input type="checkbox" style="width:auto" :checked="!!fieldVal(f)" @change="A.fcv(f.id, $event.target.checked ? '1' : '', 'chk')"> تحديد ✔ لهذه الاستمارة</label>
            <input v-else style="margin:0 0 6px;padding:5px 9px;font-size:12px" :placeholder="fieldPh(f)" :value="fieldDisp(f)" @input="A.dmaskIn(f, $event)" @change="A.fcv(f.id, $event.target.value, f.t)">
          </template>
        </template>
      </div>
      <div class="card">
        <div class="tool"><button class="btn sm" :class="{ s: pg }" @click="A.fsel2(0)">الوجه</button><button class="btn sm" :class="{ s: !pg }" @click="A.fsel2(1)">الظهر</button><span class="mut" style="margin-inline-start:auto">{{ selId ? 'تحريك الخانة المحددة:' : 'اضغط على أي خانة في المعاينة لتحريكها' }}</span><template v-if="selId"><button class="btn s sm ibt" @click="A.nudge(-.5, 0)">←</button><button class="btn s sm ibt" @click="A.nudge(.5, 0)">→</button><button class="btn s sm ibt" @click="A.nudge(0, -.5)">↑</button><button class="btn s sm ibt" @click="A.nudge(0, .5)">↓</button><button class="btn s sm" @click="A.nudge0">تصفير</button></template></div>
        <div style="zoom:.62;direction:ltr;overflow:auto" class="pvp" v-html="previewHtml"></div>
      </div>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  </div>
</template>
