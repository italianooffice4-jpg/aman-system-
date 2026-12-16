<script setup lang="ts">
// صفحة «المساعد الشخصي» — Vue 3 + PrimeVue (الموجة 3، PR 3-2).
// تعرض نفس بيانات الشاشة القديمة حرفياً (S.tasks عبر TS()، وتصنيف tst،
// وترتيب tsort، وبطاقات tcard2، وملخص brief()، واقتراحات suggestions())
// ونفس الإجراءات القديمة (toggleT/editT/delT/snoozeT عبر بطاقات tcard2،
// وquickT/tfk/tfd/tfq، وaddSug/addAllSug) — بلا تغيير في البيانات ولا
// في المنطق ولا في الشكل. الشاشة الفعالة في index.html هي التعريف الثاني
// لـ R.asst؛ التعريف الأول ميت لأنه يُكتب فوقه بتعريف لاحق — الصفحة هنا
// تطابق التعريف الفعال فقط.
// لوحة المحادثة للعرض فقط: تعرض سجل AIH (ورسائل aiAdd المقترحة) بلا حقل
// إدخال؛ منطق المحادثة نفسه (الإرسال إلى النموذج) يبقى خارج Vue
// تماماً — الإرسال يتم من صندوق المحادثة المنبثق (chatToggle) فقط.
// المهام فيها nf (إشعارات) بلا مقابل علائقي مباشر — لا يُخترع مقابل.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
// الألوان السداسية الأربعة هنا هي ألوان مؤشرات القديم حرفياً (تُمرَّر
// إلى kpi() القديم) — استثناء موثق من قاعدة «لا لون حرفي» (انظر W3-7.5g).
import { ref, computed, onMounted, onUnmounted } from 'vue';

const ver = ref(0);
const icon = (n, s) => ic(n, s || 16);
const num = (n) => fm(n);
const dateOf = (d) => fd(d);
const briefText = computed(() => { ver.value; return brief(); });
// بطاقات kpi والمهام تُعرض بنص القديم حرفياً (v-html واحد لكل مجموعة)
// حتى لا يضيف Vue غلافاً يغيّر أبناء الشبكة المباشرين (.grid.k4).
const kpisHtml = computed(() => {
  ver.value;
  return kpi('alert', g('late').length, 'متأخرة', g('late').length ? '#dc2626' : '#16a34a')
    + kpi('clock', g('today').length, 'اليوم', '#d97706')
    + kpi('bell', g('soon').length, 'قادمة', '#0284c7')
    + kpi('check', g('done').length, 'منجزة', '#16a34a');
});
const secHtml = (k) => gf(k).map((t) => tcard2(t)).join('');
const fHtml = computed(() => {
  ver.value;
  return f.value.map((t) => tcard2(t)).join('');
});
const A = {
  quick: (ev) => quickT(ev),
  fk: (k) => tfk(k),
  fd: (k) => tfd(k),
  search: (ev) => tfq(ev.target.value),
  sug: (i) => addSug(i),
  sugAll: () => addAllSug(),
  chat: () => chatToggle(),
  aiSettings: () => aiKeyM(),
  aiAdd: (i) => aiAdd(i),
  old: () => amanSwitchAsst(false),
};
const FILTERS = [['all', 'الكل'], ['late', 'متأخرة'], ['today', 'اليوم'], ['soon', 'قادمة'], ['none', 'بدون موعد'], ['done', 'منجزة']];
const SECTIONS = [['late', 'متأخرة', 'alert'], ['today', 'مهام اليوم', 'clock'], ['soon', 'قادمة', 'bell'], ['none', 'بدون موعد', 'list'], ['done', 'منجزة', 'check']];
const fkVal = computed(() => { ver.value; return TFk; });
const fdVal = computed(() => { ver.value; return TFd; });
const fqVal = computed(() => { ver.value; return TFq; });
const all = computed(() => {
  ver.value;
  return TS().slice().sort(tsort);
});
const g = (k) => all.value.filter((t) => tst(t) === k);
const cnt = (k) => (k === 'all' ? all.value.length : g(k).length);
const f = computed(() => {
  ver.value;
  return all.value.filter((t) => (TFk === 'all' || tst(t) === TFk) && (!TFd || t.due === TFd) && (!TFq || (t.title + (t.notes || '')).includes(TFq)));
});
const gf = (k) => f.value.filter((t) => tst(t) === k);
const week = computed(() => {
  ver.value;
  return [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const k = iso(d);
    return { key: k, label: i === 0 ? 'اليوم' : d.toLocaleDateString('ar-EG', { weekday: 'short' }), day: d.getDate(), n: all.value.filter((t) => !t.done && t.due === k).length };
  });
});
const sug = computed(() => {
  ver.value;
  return suggestions();
});
const msgs = computed(() => {
  ver.value;
  return AIH.slice();
});
const busyVal = computed(() => {
  ver.value;
  return !!aiBusy;
});
const taskNotify = ref({ native: false, notify: 'prompt', exact: false, scheduled: 0, error: '' });
const taskNotifyBusy = ref(false);
const taskNotifyMissing = computed(() => taskNotify.value.native && (taskNotify.value.notify !== 'granted' || !taskNotify.value.exact));
async function loadTaskNotify() {
  try {
    if (typeof window.amanTaskNotifyRefresh === 'function') taskNotify.value = await window.amanTaskNotifyRefresh();
    else if (typeof window.amanTaskNotifyState === 'function') taskNotify.value = window.amanTaskNotifyState();
  } catch (e) { /* الديسكتوب بلا plugin أندرويد */ }
}
async function enableTaskNotify() {
  if (taskNotifyBusy.value) return;
  taskNotifyBusy.value = true;
  try {
    if (typeof window.amanTaskNotifyEnable === 'function') taskNotify.value = await window.amanTaskNotifyEnable();
  } catch (e) { /* الحالة تظهر من الغراء */ }
  taskNotifyBusy.value = false;
  loadTaskNotify();
}
function onTaskNotifyState(ev) {
  if (ev && ev.detail) taskNotify.value = ev.detail;
}
onMounted(() => {
  loadTaskNotify();
  window.addEventListener('aman-task-notify-state', onTaskNotifyState);
  window.addEventListener('focus', loadTaskNotify);
});
onUnmounted(() => {
  window.removeEventListener('aman-task-notify-state', onTaskNotifyState);
  window.removeEventListener('focus', loadTaskNotify);
});
function refresh() { ver.value++; loadTaskNotify(); }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div class="hero" style="padding:18px 22px"><span v-html="icon('clock', 40)"></span><div><h2 style="font-size:18px">ملخص اليوم</h2><p>{{ briefText }}</p></div></div>
    <div class="grid k4 mt" v-html="kpisHtml"></div>
    <div v-if="taskNotifyMissing" class="card mt" style="border-color:var(--warn)"><h3><span v-html="icon('bell', 18)"></span> إشعارات المهام على الموبايل</h3><p class="mut" style="margin:8px 0">عشان توصلك إشعار من أمان في وقت المهمة حتى لو التطبيق مقفول، فعّل إذن الإشعارات{{ taskNotify.notify === 'granted' ? '' : ' أولاً' }}{{ taskNotify.exact ? '' : ' وإذن المنبهات الدقيقة' }}. من غير الإذن الدقيق ممكن الإشعار يتأخر عن معاده.</p><button class="btn" :disabled="taskNotifyBusy" @click="enableTaskNotify"><span v-html="icon('bell', 16)"></span> تفعيل إشعارات المهام</button></div>
    <div class="card mt"><div class="sbox"><span v-html="icon('plus', 18)"></span><input placeholder="اكتب مهمتك بالعامية: «ذكرني بتجديد رخصة العربية بكرة الساعة 3 العصر» ثم Enter" @keydown="A.quick"></div><p class="mut" style="margin:8px 0 0">✨ يفهم التاريخ والوقت والأهمية والتكرار من كلامك: اليوم، بكرة، بعد 3 أيام، السبت الجاي، 15/12، الساعة 9 صباحًا، كل أسبوع، عاجل…</p></div>
    <div v-if="sug.length" class="card mt"><h3><span v-html="icon('bell', 18)"></span> اقتراحات ذكية من بيانات النظام <button class="btn sm" style="margin-inline-start:auto" @click="A.sugAll">إضافة الكل</button></h3><div v-for="(x, i) in sug" :key="i" style="display:flex;gap:10px;align-items:center;padding:8px 4px;border-bottom:1px solid var(--bd)"><span class="tag" :class="x.pri === 'عاجلة' ? 'r' : 'w'">{{ x.pri }}</span><div style="flex:1"><b>{{ x.title }}</b><div class="mut">{{ x.why }} — الموعد {{ dateOf(x.due) }}</div></div><button class="btn sm" @click="A.sug(i)">إضافة</button></div></div>
    <div class="card mt"><div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px"><button v-for="w in week" :key="w.key" class="chip" :class="{ on: fdVal === w.key }" style="min-width:82px;border-radius:12px;text-align:center;padding:8px" @click="A.fd(w.key)"><div style="font-size:11.5px">{{ w.label }}</div><b style="font-size:17px">{{ num(w.day) }}</b><div v-if="w.n" class="tag w" style="justify-content:center;margin-top:3px">{{ num(w.n) }}</div></button></div><div class="chips"><button v-for="fl in FILTERS" :key="fl[0]" class="chip" :class="{ on: fkVal === fl[0] && !fdVal }" @click="A.fk(fl[0])">{{ fl[1] }} ({{ num(cnt(fl[0])) }})</button><div class="sbox" style="margin-inline-start:auto;padding:0 10px"><span v-html="icon('search', 15)"></span><input style="padding:6px" placeholder="بحث في المهام" :value="fqVal" @change="A.search"></div></div></div>
    <template v-if="fkVal === 'all' && !fdVal">
      <div v-for="s in SECTIONS" :key="s[0]"><div v-if="gf(s[0]).length" class="card" style="margin-top:14px"><h3><span v-html="icon(s[2], 18)"></span> {{ s[1] }} ({{ num(gf(s[0]).length) }})</h3><div v-html="secHtml(s[0])"></div></div></div>
    </template>
    <div v-else class="card" style="margin-top:14px"><div v-html="fHtml"></div><p v-if="!f.length" class="mut">لا توجد مهام.</p></div>
    <p v-if="!all.length" class="mut" style="margin-top:14px">لا توجد مهام بعد. اكتب أول مهمة في الأعلى بالعامية وسيفهم البرنامج موعدها.</p>
    <div class="card mt"><h3><span v-html="icon('robot', 18)"></span> المحادثة مع المساعد الذكي</h3><p class="mut">اضغط على أيقونة الروبوت أسفل يمين الشاشة لفتح المحادثة في أي صفحة. تفهم أوامر مثل «ذكرني بـ…» و«ملخص اليوم»، وتجيب عن أسئلتك بالذكاء الاصطناعي (ChatGPT أو Claude) بعد إدخال المفتاح.</p><div style="display:flex;gap:8px"><button class="btn" @click="A.chat"><span v-html="icon('robot', 16)"></span> فتح المحادثة</button><button class="btn s" @click="A.aiSettings"><span v-html="icon('sliders', 15)"></span> إعداد الذكاء الاصطناعي</button></div><div v-if="msgs.length || busyVal" style="display:flex;flex-direction:column;gap:8px;margin-top:12px"><div v-for="(m, i) in msgs" :key="i" class="cb" :class="m.r === 'user' ? 'u' : 'a'">{{ m.t }}<div v-if="m.tasks && m.tasks.length" style="margin-top:8px"><button class="btn sm" @click="A.aiAdd(i)">إضافة {{ num(m.tasks.length) }} مهمة مقترحة</button></div></div><div v-if="busyVal" class="cb a">جارٍ التفكير…</div></div></div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  </div>
</template>
