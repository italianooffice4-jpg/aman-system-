<script setup>
// بطاقة «اختصارات لوحة المفاتيح» — تُستخدم في SettingsExtra.vue فقط:
// فتظهر مرة واحدة في صفحة الإعدادات الجديدة عبر تضمينها هناك، وفي صفحة
// الإعدادات القديمة عبر تركيب SettingsExtra المستقل (main.js).
// لا تُضاف مباشرة في SetPage.vue — إضافتها هناك تكرر البطاقة.
// الالتقاط: اضغط «التقاط الاختصار» ثم اضغط المفاتيح (مثلاً Ctrl+Shift+N)؛
// والربط يُحفظ في مفتاح مستقل ins_shortcuts (انظر core/custom-shortcuts.js).
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref } from 'vue';
import { CUSTOM_ACTIONS, addBinding, removeBinding, resetCustomShortcuts, listCustomShortcuts, comboFromEvent, comboKey, formatCombo, onCustomShortcuts } from './core/custom-shortcuts.js';

const bindings = ref(listCustomShortcuts());
const actionSel = ref('new:emp');
const capturing = ref(false);
const capLabel = ref('');
const pendingCombo = ref('');
const err = ref('');
const doneMsg = ref('');
const actLabel = (id) => { const a = CUSTOM_ACTIONS.find((x) => x.id === id); return a ? a.label : id; };
const refresh = () => { bindings.value = listCustomShortcuts(); };
onCustomShortcuts(refresh);

function onCap(e) {
  e.preventDefault();
  e.stopPropagation();
  window.removeEventListener('keydown', onCap, true);
  capturing.value = false;
  if (e.key === 'Escape') { capLabel.value = ''; pendingCombo.value = ''; return; }
  const c = comboFromEvent(e);
  if (!c || (!c.ctrl && !c.alt)) { err.value = 'اضغط Ctrl أو Alt مع حرف أو رقم أو F2–F12'; return; }
  err.value = '';
  pendingCombo.value = comboKey(c);
  capLabel.value = formatCombo(c);
}
function startCap() {
  err.value = '';
  doneMsg.value = '';
  capLabel.value = 'اضغط المفاتيح…';
  pendingCombo.value = '';
  capturing.value = true;
  window.addEventListener('keydown', onCap, true);
}
function saveBinding() {
  err.value = '';
  doneMsg.value = '';
  if (!pendingCombo.value) { err.value = 'التقط الاختصار أولاً'; return; }
  const r = addBinding(pendingCombo.value, actionSel.value);
  if (!r.ok) { err.value = r.error; return; }
  refresh();
  doneMsg.value = 'تم حفظ الاختصار: ' + formatCombo(pendingCombo.value) + ' ← ' + actLabel(actionSel.value);
  pendingCombo.value = '';
  capLabel.value = '';
}
function delBinding(combo) { removeBinding(combo); refresh(); doneMsg.value = ''; err.value = ''; }
function resetAll() {
  if (!window.confirm('مسح كل الاختصارات المخصصة والعودة للافتراضي (بلا اختصارات مخصصة)؟')) return;
  resetCustomShortcuts();
  refresh();
  pendingCombo.value = '';
  capLabel.value = '';
  err.value = '';
  doneMsg.value = 'تم مسح كل الاختصارات المخصصة';
}
</script>

<template>
  <div class="card">
    <h3><span>⌨️</span> اختصارات لوحة المفاتيح (خاصة بك)</h3>
    <p class="mut">اختر إجراءً والتقط اختصاراً له (مثلاً Ctrl + Shift + N). الافتراضي: بلا اختصارات مخصصة — والاختصارات المدمجة (Ctrl+K للبحث السريع، G ثم حرف للتنقل، N للجديد…) تبقى كما هي ولا تُغيَّر من هنا. الاختصار المخصص لا يعمل أثناء الكتابة داخل حقل.</p>
    <div v-if="!bindings.length" class="mut">لا توجد اختصارات مخصصة بعد.</div>
    <div v-for="b in bindings" :key="b.combo" style="display:flex;gap:8px;align-items:center;margin:6px 0">
      <kbd>{{ formatCombo(b.combo) }}</kbd>
      <span>{{ actLabel(b.action) }}</span>
      <button class="btn s sm d" style="margin-inline-start:auto" title="حذف الاختصار" @click="delBinding(b.combo)">حذف</button>
    </div>
    <hr style="border:0;border-top:1px solid var(--bd);margin:14px 0">
    <label class="mut">الإجراء</label>
    <select v-model="actionSel">
      <option v-for="a in CUSTOM_ACTIONS" :key="a.id" :value="a.id">{{ a.label }}</option>
    </select>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center">
      <button class="btn s" @click="startCap">{{ capturing ? 'اضغط المفاتيح… (Esc للإلغاء)' : 'التقاط الاختصار' }}</button>
      <b v-if="capLabel && !capturing"><kbd>{{ capLabel }}</kbd></b>
      <button class="btn" :disabled="!pendingCombo" @click="saveBinding">حفظ الاختصار</button>
      <button v-if="bindings.length" class="btn s d" @click="resetAll">إعادة تعيين الكل</button>
    </div>
    <p v-if="err" style="color:var(--bad);margin:8px 0 0">{{ err }}</p>
    <p v-if="doneMsg" class="mut" style="margin:8px 0 0">{{ doneMsg }}</p>
  </div>
</template>
