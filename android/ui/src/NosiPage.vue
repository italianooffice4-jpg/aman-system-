<!-- شاشة «رسائل الهيئة» (NOSI) — بطاقات Instinct المعتمدة (page-5):
     ملخص فوق (رسائل هذا الشهر / اتطابقت بموظف / أرقام تحتاج مراجعة /
     بانتظار التأكيد)، «آخر الرسائل» كل رسالة مربوطة بموظفها وطلبها
     وحالتها، «أرقام تحتاج مراجعة» بزرار «ابحث وضيفه لموظف» وملحوظة
     الحذف التلقائي عند الإضافة، و«طلبات بلا رسالة بعد».
     تحتها كل وظائف الشاشة الأصلية بلا حذف: الحالة والأذونات، فحص
     الرسايل القديمة، لصق رسالة جديدة، المعاينة والتطبيق بموافقة،
     بانتظار المراجعة، وكشف الطلبات الملغاة (والمش موجودة ظاهرة
     موسومة داخل بطاقة المراجعة نفسها).
     قواعد المعالجة كما هي: «تم إضافة المؤمن عليه»/«تم اكتمال الطلب»
     → «تم التأكيد»، «قيد المراجعة» → «بها مشكلة»، «تم الغاء الطلب»
     → كشف الملغي، ورقم غير موجود/غامض → بطاقة المراجعة.
     تُنسخ هذه الشاشة كما هي إلى android/ui/src/NosiPage.vue
     (الملفان متطابقان بايتاً بايتاً — فحصا W3-2.4/W4-8.4g). -->
<template>
  <div class="page aman-ui nosi-page">
    <!-- الترويسة: العنوان + بحث + لصق رسالة جديدة -->
    <div class="nosi-head">
      <div class="nosi-title">
        <h2>رسائل الهيئة</h2>
        <p class="mut">رسائل التأمينات الواصلة ومطابقتها بالموظفين</p>
      </div>
      <div class="nosi-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input v-model="q" type="search" placeholder="ابحث بالاسم أو الرقم القومي أو رقم الطلب..." />
      </div>
      <button class="nosi-paste-btn" type="button" @click="goPaste">لصق رسالة جديدة</button>
    </div>

    <!-- بطاقات الملخص -->
    <div class="nosi-sum">
      <button type="button" class="card nosi-kpi" :class="{ on: kpiView === 'month' }" :aria-pressed="kpiView === 'month'" @click="goKpi('month')">
        <span class="nosi-ic g"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg></span>
        <div><b>{{ num(summary.month) }}</b><span>رسالة هذا الشهر</span><small class="g" v-if="summary.lastAt">آخرها {{ relDay(summary.lastAt) }}</small><small v-else>لسه ما وصلتش رسائل الشهر ده</small></div>
      </button>
      <button type="button" class="card nosi-kpi" :class="{ on: kpiView === 'matched' }" :aria-pressed="kpiView === 'matched'" @click="goKpi('matched')">
        <span class="nosi-ic n"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" /><path d="m9 12 2 2 4-4" /></svg></span>
        <div><b>{{ num(summary.matched) }}</b><span>اتطابقت بموظف</span><small class="g">دخول وخروج مؤكدين</small></div>
      </button>
      <button type="button" class="card nosi-kpi" :class="{ on: kpiView === 'review' }" :aria-pressed="kpiView === 'review'" @click="goKpi('review')">
        <span class="nosi-ic w"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.5 20h19z" /><path d="M12 10v4M12 17.5v.5" /></svg></span>
        <div><b>{{ num(summary.review) }}</b><span>أرقام تحتاج مراجعة</span><small class="w">مش موجودة في أمان لسه</small></div>
      </button>
      <button type="button" class="card nosi-kpi" :class="{ on: kpiView === 'waiting' }" :aria-pressed="kpiView === 'waiting'" @click="goKpi('waiting')">
        <span class="nosi-ic r"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
        <div><b>{{ num(summary.waiting) }}</b><span>بانتظار التأكيد</span><small class="r">طلبات بلا رسالة بعد</small></div>
      </button>
    </div>

    <!-- آخر الرسائل + (أرقام تحتاج مراجعة / طلبات بلا رسالة بعد) -->
    <div class="nosi-cols">
      <div class="card nosi-card" id="nosi-last">
        <div class="nosi-card-h">
          <span class="nosi-ic g sm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg></span>
          <div><h3>آخر الرسائل</h3><p class="mut">كل رسالة مربوطة بموظفها وطلبها</p></div>
        </div>
        <div v-if="!lastMsgsView.length" class="mut nosi-empty">{{ q ? 'لا توجد رسائل مطابقة للبحث.' : kpiView === 'month' ? 'لسه ما وصلتش رسائل الشهر ده.' : kpiView === 'matched' ? 'لسه مفيش رسائل اتطابقت بموظف واتأكدت.' : 'لسه ما وصلتش رسائل هيئة معالَجة.' }}</div>
        <div v-for="m in shownMsgs" :key="m.key" class="nosi-row">
          <span class="nosi-av">{{ m.initial }}</span>
          <button type="button" class="nosi-row-main nosi-open" title="فتح ملف الموظف" @click="openEmp(m.empId)">
            <b>{{ m.name }}</b>
            <small>{{ m.label }} — طلب رقم {{ m.reqNo }} — {{ relDay(m.at || m.reqDate) }}</small>
          </button>
          <span class="tag" :class="m.tagCls">{{ m.tag }}</span>
        </div>
        <p v-if="kpiView === 'month' || kpiView === 'matched'" class="nosi-note">{{ kpiView === 'month' ? 'معروض رسائل هذا الشهر فقط' : 'معروض اللي اتطابقت بموظف واتأكدت فقط' }} — اضغط بطاقتها فوق تاني لعرض الكل.</p>
        <button v-if="lastMsgsView.length > 6" class="btn s nosi-all" type="button" @click="showAllMsgs = !showAllMsgs">{{ showAllMsgs ? 'عرض أقل' : 'عرض الكل (' + num(lastMsgsView.length) + ')' }}</button>
        <p class="nosi-note">كل رسالة بتتطابق بالموظف نفسه، والغامض منها بيروح بطاقة «أرقام تحتاج مراجعة».</p>
      </div>

      <div class="nosi-side">
        <div class="card nosi-card nosi-review" id="nosi-review">
          <div class="nosi-card-h">
            <span class="nosi-ic w sm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.5 20h19z" /><path d="M12 10v4M12 17.5v.5" /></svg></span>
            <div><h3>أرقام تحتاج مراجعة</h3><p class="mut">جات رسالتها والرقم مش موجود في أمان</p></div>
          </div>
          <div v-if="!reviewItems.length" class="mut nosi-empty">{{ q ? 'لا توجد أرقام مطابقة للبحث.' : 'لا توجد أرقام تحتاج مراجعة.' }}</div>
          <div v-for="x in shownReview" :key="x.src + x.reqNo + x.reqDate + (x.status || '')" class="nosi-row">
            <span class="nosi-av q">؟</span>
            <button type="button" class="nosi-row-main nosi-open" title="ابحث وضيفه لموظف" @click="openPicker(x)">
              <b>طلب رقم {{ x.reqNo }}</b>
              <small>{{ x.label }} — وصلت {{ relDay(x.at || x.reqDate) }}<template v-if="x.reason"> · {{ x.reason }}</template></small>
              <small v-if="x.employees && x.employees.length">{{ x.employees.map((e) => (e.name || '—') + (e.kind === 'in' ? ' (دخول)' : e.kind === 'out' ? ' (خروج)' : '')).join('، ') }}</small>
            </button>
            <button class="nosi-assign" type="button" @click="openPicker(x)">ابحث وضيفه لموظف</button>
          </div>
          <button v-if="reviewItems.length > 6" class="btn s nosi-all" type="button" @click="showAllReview = !showAllReview">{{ showAllReview ? 'عرض أقل' : 'عرض الكل (' + num(reviewItems.length) + ')' }}</button>
          <p class="nosi-note warn">أول ما تضيف الرقم لموظف في أمان، يتشال من البطاقة دي لوحده — اللي بيفضل هنا اللي لسه مش موجود فعلاً.</p>
        </div>

        <div class="card nosi-card" id="nosi-waiting">
          <div class="nosi-card-h">
            <span class="nosi-ic w sm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
            <div><h3>طلبات بلا رسالة بعد</h3><p class="mut">{{ num(pendingReqsList.length) }} طلب دخول وخروج مستنيين تأكيد الهيئة</p></div>
          </div>
          <div v-if="!pendingReqsList.length" class="mut nosi-empty">{{ q ? 'لا توجد طلبات مطابقة للبحث.' : 'لا توجد طلبات بانتظار التأكيد.' }}</div>
          <div v-for="p in shownPending" :key="p.empId + p.kind + p.no" class="nosi-row">
            <span class="nosi-av">{{ p.initial }}</span>
            <button type="button" class="nosi-row-main nosi-open" title="فتح ملف الموظف" @click="openEmp(p.empId)">
              <b>{{ p.name }}</b>
              <small>طلب {{ p.kind }} {{ p.no }}<template v-if="p.date"> — من {{ relDay(p.date) }}</template></small>
            </button>
            <span class="tag w">{{ p.st }}</span>
          </div>
          <button v-if="pendingReqsList.length > 6" class="btn s nosi-all" type="button" @click="showAllPending = !showAllPending">{{ showAllPending ? 'عرض أقل' : 'عرض الكل (' + num(pendingReqsList.length) + ')' }}</button>
        </div>
      </div>
    </div>

    <!-- بانتظار المراجعة (وضع يدوي) -->
    <div class="card" style="margin-top:12px" v-if="pending.length">
      <h4 style="margin:0 0 6px">بانتظار المراجعة ({{ num(pending.length) }})</h4>
      <p class="mut">التطبيق التلقائي متوقف — دي رسايل وصلت ولسه ما اتطبقتش. عاينها وطبقها من هنا.</p>
      <button class="btn" :disabled="busy" @click="applyPending">معاينة وتطبيق الكل</button>
    </div>

    <!-- لصق يدوي -->
    <div class="card" id="nosi-paste" style="margin-top:12px">
      <h4 style="margin:0 0 6px">معالجة رسالة باللصق</h4>
      <p class="mut">الصق نص رسالة الهيئة هنا (بديل احتياطي — ويشتغل على الديسكتوب كمان).</p>
      <textarea ref="pasteBox" v-model="pasteText" rows="3" style="width:100%" placeholder="مثال: CS-20261203-18751993 قيد المراجعة"></textarea>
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
          <span class="mut">{{ ch.msgStatus }} · طلب {{ ch.reqNo }} · {{ dmy(ch.reqDate) }}</span>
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

    <!-- فحص الرسايل القديمة (backfill) -->
    <div class="card" style="margin-top:12px" v-if="sms.supported">
      <h4 style="margin:0 0 6px">رسايل الهيئة القديمة</h4>
      <p class="mut">أول مرة تفعل الميزة، افحص صندوق الرسايل عشان تعالج كل رسايل الهيئة القديمة مرة واحدة (الأحدث يكسب لنفس الطلب). إعادة الفحص آمنة — الرسايل اللي اتعالجت قبل كده بتتخطَّى.</p>
      <button class="btn" :disabled="busy" @click="scanInbox">فحص رسايل الهيئة القديمة</button>
      <p v-if="scanError" class="mut" style="color:var(--bad)">{{ scanError }}</p>
    </div>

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
        <span class="mut">آخر فحص للرسايل القديمة: {{ lastScan ? dmyTs(lastScan) : 'لم يتم بعد' }}</span>
      </div>
      <p class="mut" style="margin:8px 0 0">معالَجات مسجلة: {{ num(lists.processedCount) }} · طلبات ملغاة: {{ num(lists.cancelledCount) }} · طلبات مش موجودة: {{ num(lists.unknownCount) }} · أرقام تحتاج مراجعة: {{ num(lists.ambiguousCount) }}</p>
    </div>

    <!-- كشف الطلبات الملغاة -->
    <div class="card" style="margin-top:12px">
      <h4 style="margin:0 0 6px">طلبات ملغاة ({{ num(lists.cancelledCount) }})</h4>
      <div v-if="!shownCancelled.length" class="mut">{{ q ? 'لا توجد طلبات ملغاة مطابقة للبحث.' : 'لا توجد طلبات ملغاة.' }}</div>
      <div v-for="x in shownCancelled" :key="x.reqNo + x.reqDate" class="nosi-row">
        <span class="nosi-av q">✕</span>
        <div class="nosi-row-main">
          <b>طلب رقم {{ x.reqNo }}</b>
          <small>تاريخ الطلب {{ dmy(x.reqDate) }} · {{ x.statusAr || 'تم الغاء الطلب' }}</small>
        </div>
        <span class="tag r">ملغي</span>
      </div>
    </div>
  </div>

  <!-- نافذة «ابحث وضيفه لموظف» — لا تُغلق بالضغط خارجها -->
  <div v-if="picker" class="aman-ui ef-ov">
    <div class="ef-box" style="width:min(560px,100%)">
      <div class="ef-h">
        <b>ابحث وضيفه لموظف</b>
        <span class="ef-sub">طلب رقم {{ picker.item.reqNo }} · {{ picker.item.label }}</span>
        <span class="ef-sp"></span>
        <button class="ef-x" type="button" aria-label="إغلاق" @click="picker = null">×</button>
      </div>
      <div class="ef-b">
        <div class="ef-mvk" style="margin:10px 0">
          <label><input type="radio" value="in" v-model="picker.kind" /> طلب دخول</label>
          <label><input type="radio" value="out" v-model="picker.kind" /> طلب خروج</label>
        </div>
        <input ref="pickerBox" v-model="picker.q" class="p-inputtext p-component ef-in" placeholder="ابحث باسم الموظف أو الرقم القومي أو رقم الملف..." />
        <div v-if="!pickerEmps.length" class="mut" style="margin-top:10px">لا يوجد موظف مطابق — اكتب جزء من الاسم.</div>
        <button v-for="e in pickerEmps" :key="e.id" type="button" class="nosi-pick" @click="assignTo(e)">
          <span class="nosi-av">{{ initialOf(e.name) }}</span>
          <span class="nosi-row-main"><b>{{ e.name || '—' }}</b><small>{{ pickerSub(e) }}</small></span>
          <span class="tag w">ضيف الرقم هنا</span>
        </button>
        <p class="mut" style="margin-top:10px">الرقم وتاريخ الطلب هيتسجلوا عند الموظف، وحالة التأكيد هتتظبط من رسالة الهيئة اللي وصلت، والرقم هيتشال من بطاقة «أرقام تحتاج مراجعة» لوحده.</p>
      </div>
      <div class="ef-f2">
        <button class="btn s" type="button" @click="picker = null">إلغاء</button>
      </div>
    </div>
  </div>
  <Addons section="nosi" />
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import Addons from './Addons.vue';
import { dmy, dmyTs } from './core/util.js';
import { normAr, digits, todayIso, dayDiff } from './core/lists.js';
import { host } from './core/host.js';
import {
  nosiCoreReady, nosiLists, nosiAuto, setNosiAuto, nosiLastScan,
  previewNosiMessages, applyNosiMessages, inspectNosiMessage,
  nosiSmsSupported, nosiSmsPermissions, requestNosiSmsPermissions,
  scanNosiInbox, onNosiEvent, nosiPendingStored, takeNosiPending, assignNosiReqToEmp,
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
const q = ref('');
const ver = ref(0);
const showAllMsgs = ref(false);
const showAllReview = ref(false);
const showAllPending = ref(false);
const kpiView = ref('');
const picker = ref(null); // { item, kind: 'in'|'out', q }
const pasteBox = ref(null);
const pickerBox = ref(null);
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
  ver.value++;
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


// ---------- بطاقات Instinct: ملخص + آخر الرسائل + مراجعة + منتظرة ----------
const emps = computed(() => { ver.value; try { return (typeof S !== 'undefined' && S && Array.isArray(S.emps)) ? S.emps : []; } catch (e) { return []; } });
const empById = computed(() => new Map(emps.value.map((e) => [String(e.id), e])));
const initialOf = (name) => String(name || '؟').trim().charAt(0) || '؟';
function relDay(iso) {
  const d = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d || '—';
  const diff = -dayDiff(d, todayIso());
  if (diff <= 0) return 'اليوم';
  if (diff === 1) return 'أمس';
  if (diff === 2) return 'منذ يومين';
  if (diff < 30) return 'منذ ' + num(diff) + ' أيام';
  return dmy(d);
}
const matchQ = (parts) => {
  const needle = normAr(q.value);
  if (!needle) return true;
  const hay = normAr(parts.filter(Boolean).join(' '));
  return hay.includes(needle) || digits(parts.join(' ')).includes(digits(q.value)) && !!digits(q.value);
};
const kindOfReq = (emp, reqNo, reqDate) => {
  if (!emp) return '';
  const inM = String(emp.reqIn || '').trim() === String(reqNo);
  const outM = String(emp.reqOut || '').trim() === String(reqNo);
  if (inM && outM) return emp.reqOutDate === reqDate && emp.reqInDate !== reqDate ? 'خروج' : 'دخول';
  return inM ? 'دخول' : outM ? 'خروج' : '';
};
const STATUS_LABEL = { added: 'تأكيد دخول', completed: 'تأكيد خروج', review: 'قيد المراجعة', cancelled: 'إلغاء طلب', ununderstood: 'رسالة غير مفهومة' };
function msgLabel(p, emp) {
  const kind = kindOfReq(emp, p.reqNo, p.reqDate);
  if (p.outcome === 'confirm' && kind) return 'تأكيد ' + kind;
  if (p.outcome === 'problem') return 'قيد المراجعة' + (kind ? ' — ' + kind : '');
  return STATUS_LABEL[p.status] || 'رسالة هيئة';
}
const OUTCOME_TAG = {
  confirm: ['تم التأكيد', 'a'], problem: ['بها مشكلة', 'r'], ununderstood: ['غير مفهوم', 'w'],
  cancelled: ['ملغي', 'r'], unknown: ['مش موجودة', 'w'], ambiguous: ['تحتاج مراجعة', 'w'],
};
const processedSorted = computed(() => (lists.value.processed || []).slice().reverse()
  .sort((a, b) => String(b.at || b.reqDate || '').localeCompare(String(a.at || a.reqDate || ''))));
const lastMsgs = computed(() => processedSorted.value.filter((p) => p.empId).map((p) => {
  const emp = p.empId ? empById.value.get(String(p.empId)) : null;
  const tag = OUTCOME_TAG[p.outcome] || ['معالَجة', ''];
  return {
    ...p, emp,
    name: emp ? (emp.name || '—') : 'طلب رقم ' + p.reqNo,
    initial: emp ? initialOf(emp.name) : '؟',
    label: msgLabel(p, emp), tag: tag[0], tagCls: tag[1],
  };
}).filter((m) => matchQ([m.name, m.reqNo, m.emp && m.emp.nid, m.label])));
const isConfirm = (p) => p.outcome === 'confirm' || (!p.outcome && (p.status === 'added' || p.status === 'completed'));
const lastMsgsView = computed(() => {
  if (kpiView.value === 'month') { const m = todayIso().slice(0, 7); return lastMsgs.value.filter((x) => String(x.at || '').slice(0, 7) === m); }
  if (kpiView.value === 'matched') return lastMsgs.value.filter(isConfirm);
  return lastMsgs.value;
});
const shownMsgs = computed(() => (showAllMsgs.value ? lastMsgsView.value : lastMsgsView.value.slice(0, 6)));

// أرقام تحتاج مراجعة = الغامض + المش موجودة في أمان (الاتنين
// بيتنقّوا تلقائياً أول ما الرقم يتضاف لموظف — pruneNosiReview).
const reviewItems = computed(() => {
  const amb = (lists.value.ambiguous || []).map((x) => ({ ...x, src: 'ambiguous', label: (STATUS_LABEL[x.status] || 'رسالة هيئة') + ' · غامض' }));
  const unk = (lists.value.unknown || []).map((x) => ({ ...x, src: 'unknown', label: (STATUS_LABEL[x.status] || x.statusAr || 'رسالة هيئة') + ' · مش موجودة' }));
  return [...amb, ...unk]
    .sort((a, b) => String(b.at || b.reqDate || '').localeCompare(String(a.at || a.reqDate || '')))
    .filter((x) => matchQ([x.reqNo, x.label, x.reason, (x.employees || []).map((e) => e.name).join(' ')]));
});
const shownReview = computed(() => (showAllReview.value ? reviewItems.value : reviewItems.value.slice(0, 6)));

// طلبات بلا رسالة بعد: طلب دخول/خروج برقم وحالته لسه مش «تم التأكيد».
const pendingReqsAll = computed(() => {
  const out = [];
  for (const e of emps.value) {
    if (String(e.reqIn || '').trim() && e.inSt !== 'تم التأكيد') out.push({ empId: e.id, name: e.name || '—', nid: e.nid || '', initial: initialOf(e.name), kind: 'دخول', no: String(e.reqIn).trim(), date: e.reqInDate || '', st: e.inSt || 'بانتظار التأكيد' });
    if (String(e.reqOut || '').trim() && e.outSt !== 'تم التأكيد') out.push({ empId: e.id, name: e.name || '—', nid: e.nid || '', initial: initialOf(e.name), kind: 'خروج', no: String(e.reqOut).trim(), date: e.reqOutDate || '', st: e.outSt || 'بانتظار التأكيد' });
  }
  return out.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
});
const pendingReqsList = computed(() => pendingReqsAll.value.filter((p) => matchQ([p.name, p.no, p.nid])));
const shownPending = computed(() => (showAllPending.value ? pendingReqsList.value : pendingReqsList.value.slice(0, 6)));
const shownCancelled = computed(() => (lists.value.cancelled || []).filter((x) => matchQ([x.reqNo, x.statusAr])));

const summary = computed(() => {
  const month = todayIso().slice(0, 7);
  const inMonth = (lists.value.processed || []).filter((p) => String(p.at || '').slice(0, 7) === month);
  return {
    month: inMonth.length,
    // «اتطابقت بموظف» إجمالي المؤكد المربوط بموظف، مش شهر واحد — كانت بتتحسب من رسائل الشهر فتطلع صفر أول كل شهر
    matched: (lists.value.processed || []).filter((p) => p.empId && isConfirm(p)).length,
    review: (lists.value.ambiguousCount || 0) + (lists.value.unknownCount || 0),
    waiting: pendingReqsAll.value.length,
    lastAt: processedSorted.value.length ? (processedSorted.value[0].at || processedSorted.value[0].reqDate || '') : '',
  };
});

function goKpi(k) {
  kpiView.value = kpiView.value === k ? '' : k;
  if (k === 'review') showAllReview.value = true;
  if (k === 'waiting') showAllPending.value = true;
  const id = k === 'review' ? 'nosi-review' : k === 'waiting' ? 'nosi-waiting' : 'nosi-last';
  try { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* لا شيء */ }
}
function openEmp(id) { if (id && host.openEmpFile) host.openEmpFile(id); else toast('ملف الموظف مش جاهز دلوقتي'); }
function goPaste() {
  try { document.getElementById('nosi-paste')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* لا شيء */ }
  setTimeout(() => { try { pasteBox.value?.focus(); } catch (e) { /* لا شيء */ } }, 350);
}
function openPicker(item) {
  picker.value = { item, kind: item.status === 'completed' ? 'out' : 'in', q: '' };
  setTimeout(() => { try { pickerBox.value?.focus(); } catch (e) { /* لا شيء */ } }, 50);
}
const pickerEmps = computed(() => {
  if (!picker.value) return [];
  const needle = normAr(picker.value.q);
  const dig = digits(picker.value.q);
  const list = !needle ? emps.value.slice(0, 8)
    : emps.value.filter((e) => normAr([e.name, e.code, e.job].filter(Boolean).join(' ')).includes(needle)
      || (dig && (digits(e.nid).includes(dig) || digits(e.insno).includes(dig) || String(e.code || '') === dig)));
  return list.slice(0, 12);
});
function pickerSub(e) {
  const cur = picker.value && picker.value.kind === 'out' ? e.reqOut : e.reqIn;
  const bits = [];
  if (e.code) bits.push('ملف ' + e.code);
  if (e.job) bits.push(e.job);
  bits.push(cur ? 'عنده طلب ' + (picker.value.kind === 'out' ? 'خروج' : 'دخول') + ' ' + cur : 'خانة طلب ' + (picker.value.kind === 'out' ? 'الخروج' : 'الدخول') + ' فاضية');
  return bits.join(' · ');
}
function assignTo(e) {
  if (!picker.value) return;
  const item = picker.value.item;
  const r = assignNosiReqToEmp(item, e.id, picker.value.kind);
  if (!r.ok) { toast(r.error || 'تعذرت الإضافة'); return; }
  picker.value = null;
  refresh(); // التنقية بتشيل الرقم من بطاقة المراجعة تلقائياً
  toast('اتضاف طلب ' + item.reqNo + ' لـ ' + (r.empName || e.name || 'الموظف') + (r.status ? ' — ' + r.status : '') + '، واتشال من أرقام تحتاج مراجعة');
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
