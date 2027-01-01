<!-- شاشة «رسايل الهيئة» (NOSI) —
// تستقبل رسايل الهيئة SMS وتطبق قواعدها على الموظفين:
//   «تم إضافة المؤمن عليه» / «تم اكتمال الطلب» → «تم التأكيد»
//   «قيد المراجعة» → «بها مشكلة»
//   «تم الغاء الطلب» → كشف «طلبات ملغاة»
//   رقم طلب غير موجود → كشف «طلبات مش موجودة» (بتاريخ الطلب من الرسالة)
// الطرق الثلاث: استقبال أوتوماتيك عند وصول رسالة (أندرويد + إذن SMS)،
// وفحص رسايل الهيئة القديمة في صندوق الرسايل (backfill)، ولصق يدوي
// (بديل احتياطي — ويشتغل على الديسكتوب كمان).
// التنفيذ عبر بوابة الموافقة (bulk-edit) بمعاينة + تأكيد بكتابة
// «تأكيد» — نفس نمط C13/C16 في SetPage.vue؛ بلا تنفيذ صامت.
// تُنسخ هذه الشاشة كما هي إلى android/ui/src/NosiPage.vue
// (الملفان متطابقان بايتاً بايتاً — فحصا W3-2.4/W4-8.4g).
// التسجيل في التنقّل يُحدَّد صباحاً من ملف الشاشات (انظر DESIGN.md §7).
-->
<template>
  <div class="page">
    <h2 style="margin:0 0 4px">رسايل الهيئة</h2>
    <p class="mut">رسايل الهيئة القومية للتأمين الاجتماعي (SMS) بتتعالج هنا بنفس القواعد كل يوم: تأكيد الإضافة والاستقالة، و«بها مشكلة» لقيد المراجعة، وكشف للملغي وللطلبات المش موجودة في أمان.</p>

    <!-- الحالة -->
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">الحالة</h4>
      <p class="mut" v-if="!sms.supported">{{ sms.reason }}</p>
      <div v-else style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span>إذن قراءة الرسايل: <b>{{ perm.read === 'granted' ? 'ممنوح' : 'غير ممنوح' }}</b></span>
        <span>إذن استقبال الرسايل: <b>{{ perm.receive === 'granted' ? 'ممنوح' : 'غير ممنوح' }}</b></span>
        <button class="btn" v-if="perm.read !== 'granted' || perm.receive !== 'granted'" @click="askPerm">تفعيل استقبال رسايل الهيئة</button>
      </div>
      <!-- (15.11.16) إذن الإشعارات: تنبيه فوري لما توصل رسالة هيئة والتطبيق مقفول -->
      <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span>إذن الإشعارات: <b>{{ perm.notify === 'granted' ? 'ممنوح' : 'غير ممنوح' }}</b></span>
        <button class="btn" v-if="perm.notify !== 'granted'" @click="askPerm">تفعيل إشعارات رسايل الهيئة</button>
        <span class="mut">عشان يوصلك تنبيه فوراً لما توصل رسالة هيئة والتطبيق مقفول.</span>
      </div>
      <p v-if="perm.notify === 'denied'" class="mut" style="margin:8px 0 0">الإشعارات مرفوضة — فعّلها من إعدادات الهاتف: الإعدادات ← التطبيقات ← Aman System ← الإشعارات.</p>
      <div style="margin-top:8px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <label style="display:flex;gap:6px;align-items:center">
          <input type="checkbox" :checked="autoApply" @change="toggleAuto($event.target.checked)" />
          تطبيق تلقائي لما رسالة جديدة توصل
        </label>
        <span class="mut">آخر فحص للرسايل القديمة: {{ lastScan || 'لم يتم بعد' }}</span>
      </div>
      <p class="mut" style="margin:8px 0 0">معالَجات مسجلة: {{ num(lists.processedCount) }} · طلبات ملغاة: {{ num(lists.cancelledCount) }} · طلبات مش موجودة: {{ num(lists.unknownCount) }} · أرقام تحتاج مراجعة: {{ num(lists.ambiguousCount) }}</p>
    </div>

    <!-- فحص الرسايل القديمة (backfill) -->
    <div class="card" style="margin-top:12px" v-if="sms.supported">
      <h4 style="margin:0 0 6px">رسايل الهيئة القديمة</h4>
      <p class="mut">أول مرة تفعل الميزة، افحص صندوق الرسايل عشان تعالج كل رسايل الهيئة القديمة مرة واحدة (الأحدث يكسب لنفس الطلب). إعادة الفحص آمنة — الرسايل اللي اتعالجت قبل كده بتتخطَّى.</p>
      <button class="btn" :disabled="busy" @click="scanInbox">فحص رسايل الهيئة القديمة</button>
      <p v-if="scanError" class="mut" style="color:var(--bad)">{{ scanError }}</p>
    </div>

    <!-- لصق يدوي -->
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">معالجة رسالة باللصق</h4>
      <p class="mut">الصق نص رسالة الهيئة هنا (بديل احتياطي — ويشتغل على الديسكتوب كمان).</p>
      <textarea v-model="pasteText" rows="3" style="width:100%" placeholder="مثال: CS-20261203-18751993 قيد المراجعة"></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
        <button class="btn" :disabled="!pasteText.trim() || busy" @click="inspectPaste">تحليل الرسالة</button>
        <button class="btn" :disabled="!preview || !preview.ok || busy" @click="applyPreview(preview, 'paste')">تطبيق بعد المعاينة</button>
      </div>
      <div v-if="pasteInfo" class="mut" style="margin-top:8px">{{ pasteInfo }}</div>
    </div>

    <!-- المعاينة (قائمة اختيار — نمط C16) -->
    <div class="card" style="margin-top:12px" v-if="preview && preview.ok">
      <h4 style="margin:0 0 6px">المعاينة</h4>
      <p class="mut">{{ preview.summary }}</p>
      <div v-if="preview.changes && preview.changes.length">
        <div style="display:flex;gap:8px;margin:6px 0">
          <button class="btn" @click="selectAll(true)">تحديد الكل</button>
          <button class="btn" @click="selectAll(false)">إلغاء تحديد الكل</button>
          <span class="mut">المحدد: {{ num(selectedCount) }} من {{ num(preview.changes.length) }}</span>
        </div>
        <div v-for="ch in preview.changes" :key="ch.empId + ch.reqNo" style="display:flex;gap:8px;align-items:center;padding:4px 0;border-top:1px solid var(--bd)">
          <input type="checkbox" :checked="isSelected(ch.empId)" @change="toggleEmp(ch.empId, $event.target.checked)" />
          <span>{{ ch.label }}</span>
          <span class="mut">{{ ch.msgStatus }} · طلب {{ ch.reqNo }} · {{ ch.reqDate }}</span>
          <span>{{ ch.from }} ← {{ ch.to }}</span>
        </div>
      </div>
      <div v-if="preview.cancelled && preview.cancelled.length" class="mut" style="margin-top:6px">
        ملغي ({{ num(preview.cancelled.length) }}): {{ preview.cancelled.map((x) => x.reqNo).join('، ') }}
      </div>
      <div v-if="preview.unknown && preview.unknown.length" class="mut" style="margin-top:6px">
        غير موجود ({{ num(preview.unknown.length) }}): {{ preview.unknown.map((x) => x.reqNo).join('، ') }}
      </div>
      <div v-if="preview.ambiguous && preview.ambiguous.length" class="mut" style="margin-top:6px">
        يحتاج مراجعة ({{ num(preview.ambiguous.length) }}): {{ preview.ambiguous.map((x) => x.reqNo + ' — ' + (x.reason || '')).join('؛ ') }}
      </div>
      <div v-if="preview.skipped && preview.skipped.length" class="mut" style="margin-top:6px">
        متخطَّى ({{ num(preview.skipped.length) }}): {{ preview.skipped.map((x) => (x.reqNo || '') + ' — ' + (x.reason || '')).join('؛ ') }}
      </div>
      <div style="margin-top:10px">
        <button class="btn" :disabled="busy" @click="applyPreview(preview, previewSource)">تطبيق المعاينة (تأكيد بكتابة «تأكيد»)</button>
      </div>
    </div>
    <p v-if="preview && !preview.ok" class="mut" style="color:var(--bad);margin-top:12px">{{ preview.error }}</p>

    <!-- بانتظار المراجعة (وضع يدوي) -->
    <div class="card" style="margin-top:12px" v-if="pending.length">
      <h4 style="margin:0 0 6px">بانتظار المراجعة ({{ num(pending.length) }})</h4>
      <p class="mut">التطبيق التلقائي متوقف — دي رسايل وصلت ولسه ما اتطبقتش. عاينها وطبقها من هنا.</p>
      <button class="btn" :disabled="busy" @click="applyPending">معاينة وتطبيق الكل</button>
    </div>

    <!-- الكشوف -->
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">طلبات ملغاة ({{ num(lists.cancelledCount) }})</h4>
      <div v-if="!lists.cancelled.length" class="mut">لا توجد طلبات ملغاة.</div>
      <div v-for="x in lists.cancelled" :key="x.reqNo + x.reqDate" style="padding:4px 0;border-top:1px solid var(--bd)">
        طلب {{ x.reqNo }} · تاريخ الطلب {{ x.reqDate }} · {{ x.statusAr || 'تم الغاء الطلب' }}
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">طلبات مش موجودة في أمان ({{ num(lists.unknownCount) }})</h4>
      <div v-if="!lists.unknown.length" class="mut">لا توجد طلبات غير موجودة.</div>
      <div v-for="x in lists.unknown" :key="x.reqNo + x.reqDate" style="padding:4px 0;border-top:1px solid var(--bd)">
        طلب {{ x.reqNo }} · تاريخ الطلب {{ x.reqDate }} · {{ x.statusAr || '' }}
      </div>
    </div>
    <!-- أرقام تحتاج مراجعة (15.11.14) — قايمة دائمة من S.nosi.ambiguous:
         أي رسالة مينفعش تتطبق بشكل قاطع (مكرر حقيقي أو دخول/خروج غير
         محسوم) بتتسجل هنا وتفضل ظاهرة عبر الجلسات وبعد تطبيق
         تصحيحات تانية — بلا اختفاء. -->
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">أرقام تحتاج مراجعة ({{ num(lists.ambiguousCount) }})</h4>
      <div v-if="!lists.ambiguous.length" class="mut">لا توجد أرقام تحتاج مراجعة.</div>
      <div v-for="x in lists.ambiguous" :key="x.reqNo + x.reqDate + (x.status || '')" style="padding:4px 0;border-top:1px solid var(--bd)">
        طلب {{ x.reqNo }} · تاريخ الطلب {{ x.reqDate }} · {{ x.statusAr || '' }} · {{ x.reason || '' }}
        <div class="mut" v-if="x.employees && x.employees.length">{{ x.employees.map((e) => (e.name || '—') + (e.kind === 'in' ? ' (دخول)' : e.kind === 'out' ? ' (خروج)' : '')).join('، ') }}</div>
      </div>
    </div>
  </div>
  <Addons section="nosi" />
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import Addons from './Addons.vue';
import {
  nosiCoreReady, nosiLists, nosiAuto, setNosiAuto, nosiLastScan,
  previewNosiMessages, applyNosiMessages, inspectNosiMessage,
  nosiSmsSupported, nosiSmsPermissions, requestNosiSmsPermissions,
  scanNosiInbox, onNosiEvent, nosiPendingStored, takeNosiPending,
} from './core/nosi.js';

const sms = ref({ supported: false, reason: '' });
const perm = ref({ receive: 'prompt', read: 'prompt', notify: 'prompt' });
const autoApply = ref(true);
const lastScan = ref('');
const lists = ref({ cancelled: [], unknown: [], processed: [], ambiguous: [], cancelledCount: 0, unknownCount: 0, processedCount: 0, ambiguousCount: 0 });
const busy = ref(false);
const scanError = ref('');
const pasteText = ref('');
const pasteInfo = ref('');
const preview = ref(null);
const previewSource = ref(''); // 'inbox' | 'paste' | 'pending'
const previewMessages = ref([]);
const selected = ref(new Set());
const pending = ref([]);
let unsubEvent = null;

const selectedCount = computed(() => selected.value.size);
const num = (n) => fm(n); // تنسيق أرقام عربية — نفس النمط في باقي الصفحات (CompPage/CarsPage)
function isSelected(empId) { return selected.value.has(String(empId)); }
function toggleEmp(empId, on) {
  const s = new Set(selected.value);
  if (on) s.add(String(empId)); else s.delete(String(empId));
  selected.value = s;
}
function selectAll(on) {
  const s = new Set();
  if (on) (preview.value?.changes || []).forEach((ch) => s.add(String(ch.empId)));
  selected.value = s;
}

function refresh() {
  try { lists.value = nosiLists(); } catch (e) { /* لا شيء */ }
  try { autoApply.value = nosiAuto(); } catch (e) { /* لا شيء */ }
  try { lastScan.value = nosiLastScan(); } catch (e) { /* لا شيء */ }
}
async function refreshPerm() {
  try { sms.value = nosiSmsSupported(); } catch (e) { sms.value = { supported: false, reason: '' }; }
  if (!sms.value.supported) return;
  try { perm.value = await nosiSmsPermissions(); } catch (e) { /* لا شيء */ }
}
async function askPerm() {
  busy.value = true;
  try {
    const r = await requestNosiSmsPermissions();
    perm.value = r;
    if (r.read === 'granted' && r.notify === 'granted') toast('تم تفعيل استقبال رسايل الهيئة والإشعارات');
    else if (r.read === 'granted') toast('تم تفعيل استقبال رسايل الهيئة — والإشعارات لسه غير ممنوحة');
    else toast('إذن قراءة الرسايل مرفوض — فعّله من إعدادات التطبيق');
  } catch (e) { toast('تعذر طلب الإذن'); }
  busy.value = false;
}
function toggleAuto(on) {
  try { setNosiAuto(on); autoApply.value = on; } catch (e) { /* لا شيء */ }
}

function buildPreview(messages, source) {
  const pv = previewNosiMessages(messages);
  preview.value = pv;
  previewSource.value = source;
  previewMessages.value = messages;
  if (pv && pv.ok) {
    const s = new Set();
    (pv.changes || []).forEach((ch) => s.add(String(ch.empId)));
    selected.value = s;
  } else {
    selected.value = new Set();
  }
  return pv;
}
async function scanInbox() {
  busy.value = true; scanError.value = '';
  try {
    // التاريخ الكامل بلا حد (15.11.13 — طلب المستخدم).
    const r = await scanNosiInbox();
    if (!r || !r.ok) { scanError.value = (r && r.error) || 'تعذر فحص صندوق الرسايل'; return; }
    if (!r.messages.length) { toast('لا توجد رسايل هيئة قديمة في صندوق الرسايل'); return; }
    const pv = buildPreview(r.messages, 'inbox');
    if (!pv || !pv.ok) toast(pv?.error || 'لا توجد رسائل قابلة للتطبيق');
    refresh();
  } catch (e) { scanError.value = 'تعذر فحص صندوق الرسايل'; }
  busy.value = false;
}
function inspectPaste() {
  pasteInfo.value = '';
  const t = pasteText.value.trim();
  if (!t) return;
  const r = inspectNosiMessage(t);
  if (!r || !r.ok) { pasteInfo.value = (r && r.error) || 'تعذر التحليل'; return; }
  if (r.already) { pasteInfo.value = `طلب ${r.reqNo} — سبق معالجته (${r.note || ''})`; return; }
  pasteInfo.value = `طلب ${r.reqNo || ''} · ${r.statusAr || ''} · ${r.outcome === 'confirm' ? 'سيُؤكَّد' : r.outcome === 'problem' ? 'سيُعلَّم «بها مشكلة»' : r.outcome === 'cancelled' ? 'سيُضاف لكشف الملغي' : r.outcome === 'unknown' ? 'سيُضاف لكشف غير الموجود' : (r.reason || '')}`;
  buildPreview([{ text: t }], 'paste');
}
function applyPreview(pv, source) {
  const cur = pv || preview.value;
  if (!cur || !cur.ok) return toast('لا توجد معاينة صالحة للتطبيق');
  const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
  if (!rules || typeof rules.requestApproval !== 'function') return toast('نافذة الموافقة غير متاحة — أعد تحميل الصفحة');
  const changes = [
    { label: 'الموظفون المتأثرون', from: `${cur.count || 0} موظفاً`, to: 'تُحدَّث رسالة التأكيد حسب قواعد الهيئة' },
    { label: 'طلبات ملغاة تُضاف للكشف', from: '—', to: `${cur.cancelledCount || 0}` },
    { label: 'طلبات غير موجودة تُضاف للكشف', from: '—', to: `${cur.unknownCount || 0}` },
    { label: 'أرقام تُسجَّل للمراجعة', from: '—', to: `${cur.ambiguousCount || 0}` },
  ];
  rules.requestApproval({
    kind: 'bulk-edit',
    target: 'nosi-apply',
    targetLabel: `معالجة رسايل الهيئة (${cur.count || 0} موظفاً)`,
    changes,
  }, () => {
    busy.value = true;
    const msgs = source === 'paste' && pasteText.value.trim() ? [{ text: pasteText.value.trim() }] : previewMessages.value;
    const r = applyNosiMessages(msgs, [...selected.value]);
    busy.value = false;
    if (r && r.ok) {
      toast(`تمت المعالجة: ${r.applied || 0} موظفاً`);
      pasteText.value = ''; preview.value = null;
      if (source === 'pending') { try { takeNosiPending(); pending.value = []; } catch (e) { /* لا شيء */ } }
      refresh();
    } else {
      toast((r && r.error) || 'تعذر التطبيق');
    }
  });
}
function applyPending() {
  // «بانتظار المراجعة» دائمة في التخزين (تصل من الاستقبال العام حتى
  // لو الشاشة مش مفتوحة) — تُقرأ من هناك، وتُمسح عند نجاح التطبيق.
  const stored = nosiPendingStored();
  const src = stored.length ? stored : pending.value;
  if (!src.length) return;
  const msgs = src.map((p) => ({ text: p.body, at: p.at, sender: p.sender }));
  buildPreview(msgs, 'pending');
  pending.value = [];
}

function onNosiEventRefresh() {
  // الاستقبال والمعالجة عامة (main.js) — الشاشة تعيد رسم نفسها فقط.
  refresh();
  try { pending.value = nosiPendingStored(); } catch (e) { /* لا شيء */ }
}

onMounted(async () => {
  refresh();
  try { pending.value = nosiPendingStored(); } catch (e) { /* لا شيء */ }
  await refreshPerm();
  // Capacitor قد يُحقن متأخراً (Service Worker/كاش) — أعد فحص
  // الدعم كام ثانية بدل إخفاء القسم نهائياً من أول فحص (15.11.12).
  if (!sms.value.supported) {
    for (let i = 0; i < 10 && !sms.value.supported; i++) {
      await new Promise((r) => setTimeout(r, 500));
      await refreshPerm();
    }
  }
  if (!nosiCoreReady()) toast('الحزمة غير محدَّثة — أعد بناء التطبيق');
  try { unsubEvent = onNosiEvent(onNosiEventRefresh); } catch (e) { unsubEvent = null; }
});
onUnmounted(() => { try { if (typeof unsubEvent === 'function') unsubEvent(); } catch (e) { /* لا شيء */ } });
</script>
