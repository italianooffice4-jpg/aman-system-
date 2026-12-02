<script setup lang="ts">
// صفحة «الإعدادات» كاملة — Vue 3 + PrimeVue (الموجة 3، PR 3-3).
// تعرض نفس بطاقات الشاشة القديمة حرفياً وبنفس الترتيب (معدلات الاشتراك
// عبر saveCfg، والنسخ الاحتياطي bk/rs/delAll/resetAll، والمظهر th()،
// والمستخدمون US/addU/delU للمدير فقط، وبيانات مقدم الطلب AP/saveApp،
// والمزامنة السحابية cloudCard()، وترقيم الملفات fnFreeze/sortFn،
// وبطاقة المرآة العلائقية __amanRel.statusCardHtml()، وبطاقات
// SettingsExtra الملحقة أصلاً بالقديم) ونفس الإجراءات القديمة — بلا
// تغيير في البيانات ولا في المنطق ولا في الشكل. بطاقتا الطباعة والمكتبة
// (aman-v12-library.js، سطح مكتب فقط: لا وجود لهما على أندرويد أصلاً)
// تُعرضان بشرط window.desk.libInfo نفسه، وتُملآن من desk.libStats()
// وdesk.cfgGet()/desk.printers() كما يفعل refreshCard/refreshPc،
// وتُحفظان عبر A12.pcSave() الذي يقرأ القيم من نفس المعرفات.
// بطاقة «الأمان والقفل» تُعاد كتابتها في Vue من amanLock.cfg() وأساليبه
// (setupPin/lock/disablePin/patch/patchK/kPage/startKiosk) لأن مولّدها
// card() داخلي في aman-v17-lock.js وغير مصدَّر؛ منطق القفل نفسه
// (PBKDF2 والتأخير المتصاعد) لا يُلمس إطلاقاً — والبطاقة تستدعيه فقط.
// قائمة PAGES منسوخة حرفياً من aman-v17-lock.js (غير مصدَّرة).
// بطاقة «المساعد الذكي» هي الإضافة الوحيدة عن القديم: القديم لا يصل
// إلى إعدادات الذكاء (aiKeyM) إلا من شاشة المساعد وصندوق المحادثة،
// والمسودة تعدّ ins_ai_* من مصادر بيانات هذه الشاشة؛ البطاقة تعرض
// المصدر والنموذج الحاليين فقط، وزرها يفتح نافذة aiKeyM نفسها بلا أي
// منطق جديد. تغيير كلمة السر يبقى في نافذة الملف الشخصي (userM) كما
// هو، والدخول والقفل يُختبَران ذهبياً (W3-8.6) بلا مساس بكودهما.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed, onMounted } from 'vue';
import SettingsExtra from './SettingsExtra.vue';

const ver = ref(0);
const icon = (n, s) => ic(n, s || 16);
const num = (n) => fm(n);
const LOCK_PAGES = [['dash', 'الرئيسية'], ['emp', 'الموظفون'], ['comp', 'الشركات'], ['cars', 'السيارات'], ['req', 'طلبات الدخول'], ['fin', 'التقارير المالية'], ['log', 'السجل'], ['rec', 'مطابقة الكشوف']];
const IDLE_OPTS = [0, 1, 2, 5, 10, 15, 30, 60];
const PROV_NAMES = { gemini: 'Gemini (مجاني — Google AI Studio)', openai: 'ChatGPT (OpenAI)', claude: 'Claude (Anthropic)', ollama: 'نموذج محلي مجاني بدون حد (Ollama)' };

const cfgVal = computed(() => {
  ver.value;
  try { return (typeof S !== 'undefined' && S.cfg) ? S.cfg : {}; } catch (e) { return {}; }
});
const users = computed(() => {
  ver.value;
  try { return (typeof US === 'function' ? US() : []) || []; } catch (e) { return []; }
});
const isAdmin = computed(() => {
  ver.value;
  try { return !!(typeof CU !== 'undefined' && CU && CU.role === 'مدير'); } catch (e) { return false; }
});
const selfU = computed(() => {
  ver.value;
  try { return (typeof CU !== 'undefined' && CU) ? CU.u : ''; } catch (e) { return ''; }
});
const appVal = computed(() => {
  ver.value;
  try { return (typeof AP === 'function' ? AP() : {}) || {}; } catch (e) { return {}; }
});
const fzVal = computed(() => {
  ver.value;
  try { return !!(typeof S !== 'undefined' && S.cfg && S.cfg.fz); } catch (e) { return false; }
});
const cloudHtml = computed(() => {
  ver.value;
  try { return (typeof cloudCard === 'function') ? cloudCard() : ''; } catch (e) { return ''; }
});
const relHtml = computed(() => {
  ver.value;
  try { return (typeof window !== 'undefined' && window.__amanRel && window.__amanRel.statusCardHtml) ? window.__amanRel.statusCardHtml() : ''; } catch (e) { return ''; }
});
const lockCfg = computed(() => {
  ver.value;
  try { return (typeof amanLock !== 'undefined' && amanLock && amanLock.cfg) ? amanLock.cfg() : null; } catch (e) { return null; }
});
const lockOn = computed(() => {
  const c = lockCfg.value;
  return !!(c && c.on && c.hash);
});
const lockKiosk = computed(() => {
  const c = lockCfg.value;
  return (c && c.kiosk) ? c.kiosk : { page: 'dash', pages: ['dash'], rotate: 0, auto: false };
});
const lockPageLabel = (p) => {
  const f = LOCK_PAGES.find((x) => x[0] === p);
  return f ? f[1] : p;
};
const aiProvVal = computed(() => {
  ver.value;
  try { return (typeof aiProv === 'function') ? aiProv() : 'openai'; } catch (e) { return 'openai'; }
});
const aiProvLabel = computed(() => PROV_NAMES[aiProvVal.value] || aiProvVal.value);
const aiModelText = computed(() => {
  ver.value;
  try {
    if (aiProvVal.value === 'gemini') return localStorage.getItem('ins_ai_model_gemini') || 'gemini-3.5-flash-lite';
    return (typeof aiModel === 'function') ? aiModel() : '—';
  } catch (e) { return '—'; }
});
const aiExtraSet = computed(() => {
  ver.value;
  try { return !!(localStorage.getItem('ins_ai_extra') || '').trim(); } catch (e) { return false; }
});
// الموجة 5 — المرحلة 5-4: مفتاح لوحة جودة البيانات وصفحة صحة النظام (L1، افتراضياً مغلق).
const qualityOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_ai_quality') === '1'; } catch (e) { return false; }
});
// الموجة 4 — الخطوة 4-3: عتبة ثقة المطابقة ومفتاح طابور المراجعة (§4.6).
const matchConfVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_match_conf') || '0.95'; } catch (e) { return '0.95'; }
});
const reviewOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_sync_review') === '1'; } catch (e) { return false; }
});
// الموجة 4 — الخطوة 4-4: مفتاح التنبيهات المجدولة وعتباتها وتردد التقارير (§4.7).
const alertsOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_sync_alerts') === '1'; } catch (e) { return false; }
});
const confirmDaysVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_alert_confirm_days') || '7'; } catch (e) { return '7'; }
});
const payDaysVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_alert_pay_days') || '7'; } catch (e) { return '7'; }
});
const licenseDaysVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_alert_license_days') || '30'; } catch (e) { return '30'; }
});
const reportFreqVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_report_freq') || 'monthly'; } catch (e) { return 'monthly'; }
});
// الموجة 5 — المرحلة 5-3: مفتاح قواعد التنبيه بلا كود وقائمتها (§4.4 + ADR-046).
const aiRulesOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_ai_rules') === '1'; } catch (e) { return false; }
});
const aiRulesListVal = computed(() => {
  ver.value;
  try {
    if (window.amanCore && typeof window.amanCore.parseAlertRules === 'function') return window.amanCore.parseAlertRules(localStorage.getItem('ins_alert_rules'));
    const a = JSON.parse(localStorage.getItem('ins_alert_rules') || '[]');
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
});
const newRuleField = ref('license');
const newRuleDays = ref(30);
const newRuleAction = ref('notify');
const rulePreviewHtml = ref('');
// الموجة 4 — الخطوة 4-5أ: مفتاح التدرج وقاعدة الجهاز الرئيسي (§4.8 + R10).
const updOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_sync_upd') === '1'; } catch (e) { return false; }
});
const updDeviceVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_upd_device_id') || '—'; } catch (e) { return '—'; }
});
const updBucketVal = computed(() => {
  ver.value;
  try {
    const id = localStorage.getItem('ins_upd_device_id') || '';
    if (!id || !window.amanCore || typeof window.amanCore.deviceBucket !== 'function') return '—';
    const b = window.amanCore.deviceBucket(id);
    return b == null ? '—' : String(b);
  } catch (e) { return '—'; }
});
const updOwnerVal = computed(() => {
  ver.value;
  try {
    const id = localStorage.getItem('ins_upd_device_id') || '';
    const ow = localStorage.getItem('ins_upd_owner_device') || '';
    return !!id && id === ow;
  } catch (e) { return false; }
});
// الموجة 4 — الخطوة 4-6: مفتاح PWA وحالة التثبيت والتحديث (§2.8 + Q3).
const pwaOnVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_sync_pwa') === '1'; } catch (e) { return false; }
});
const pwaInstallableVal = computed(() => {
  ver.value;
  try { return !!(window.amanPwa && window.amanPwa.installable && window.amanPwa.installable()); } catch (e) { return false; }
});
const pwaUpdateVal = computed(() => {
  ver.value;
  try { return !!(window.amanPwa && window.amanPwa.updateAvailable); } catch (e) { return false; }
});
const hasLib = computed(() => {
  try { return !!(typeof window !== 'undefined' && window.desk && window.desk.libInfo); } catch (e) { return false; }
});
const libInfoHtml = ref('جارٍ القراءة…');
const libMigN = ref(0);
const pcLoaded = ref(false);
const pcPrinters = ref([]);
const pcPrint = ref({});
const pcScan = ref({});
const pcDefPrinter = computed(() => (pcPrinters.value.find((x) => x.isDefault) || {}).name || '');
const pcPrinterSel = computed(() => pcPrint.value.printer || pcDefPrinter.value || '');
const pcPaperSel = computed(() => pcPrint.value.paper || 'A4');
const pcDuplexSel = computed(() => pcPrint.value.duplex || 'auto');
const pcColorSel = computed(() => pcPrint.value.color || 'color');
const pcAskSel = computed(() => (pcPrint.value.ask ? '1' : '0'));
const pcScannerId = computed(() => pcScan.value.deviceId || '');
const pcScannerName = computed(() => pcScan.value.deviceName || 'يُختار تلقائياً عند أول مسح');
const pcDpiSel = computed(() => pcScan.value.dpi || 200);
const pcScolSel = computed(() => pcScan.value.color || 'color');
const pcSmodeSel = computed(() => pcScan.value.mode || 'direct');
const fmtLib = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.ceil(b / 1024) + ' KB');
async function loadLib() {
  try {
    const D = window.desk;
    const s = await D.libStats();
    if (!s || !s.ok) { libInfoHtml.value = 'تعذر قراءة المكتبة' + ((s && s.err) ? ': ' + s.err : ''); return; }
    libInfoHtml.value = 'المجلد: <b dir=ltr>' + esc(s.dir) + '</b><br>المستندات: <b>' + s.count + '</b> ملف (' + fmtLib(s.bytes) + ') · آخر نسخة للبيانات: <b>' + (s.dataTime ? new Date(s.dataTime).toLocaleString('ar-EG') : '—') + '</b> · نسخ يومية: <b>' + s.snaps + '</b>';
    const owners = [...(S.emps || []), ...((typeof CS === 'function' ? CS() : []) || [])];
    libMigN.value = owners.reduce((n, o) => n + (o.docs || []).filter((d) => !d.lib).length, 0);
  } catch (e) { libInfoHtml.value = 'تعذر قراءة المكتبة'; }
}
async function loadPc() {
  try {
    const D = window.desk;
    const [cfg, prs] = await Promise.all([D.cfgGet(), D.printers()]);
    pcPrint.value = (cfg && cfg.print) || {};
    pcScan.value = (cfg && cfg.scan) || {};
    pcPrinters.value = prs || [];
    pcLoaded.value = true;
  } catch (e) { /* يبقى نص «جارٍ التحميل…» كما في القديم عند الفشل */ }
}
onMounted(() => { if (hasLib.value) { loadLib(); loadPc(); } window.addEventListener('aman-pwa-installable', refresh); window.addEventListener('aman-pwa-update', refresh); });

const A = {
  saveCfg: () => saveCfg(),
  bk: () => bk(),
  rs: () => rs(),
  delAll: () => delAll(),
  resetAll: () => resetAll(),
  th: () => th(),
  addU: () => addU(),
  delU: (u) => delU(u),
  saveApp: () => saveApp(),
  fnFreeze: (on) => fnFreeze(on),
  sortFn: () => sortFn(),
  aiKeyM: () => aiKeyM(),
  qualityToggle: (ev) => { try { localStorage.setItem('ins_ai_quality', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'لوحة جودة البيانات وصفحة صحة النظام مفعّلتان في التقارير المالية' : 'لوحة جودة البيانات وصفحة صحة النظام متوقفتان', 1); refresh(); },
  matchConfSave: (ev) => { const v = parseFloat(ev.target.value); if (!(v > 0 && v <= 1)) { ev.target.value = matchConfVal.value; return toast('اكتب عتبة بين 0 و1 (مثال 0.95)'); } try { localStorage.setItem('ins_match_conf', String(v)); } catch (e) {} toast('تم حفظ عتبة المطابقة التلقائية', 1); refresh(); },
  reviewToggle: (ev) => { try { localStorage.setItem('ins_sync_review', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'طابور المراجعة مفعّل' : 'طابور المراجعة متوقف', 1); refresh(); },
  alertsToggle: (ev) => { try { localStorage.setItem('ins_sync_alerts', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'التنبيهات المجدولة مفعّلة' : 'التنبيهات المجدولة متوقفة', 1); refresh(); },
  alertDaysSave: (key, cur, ev, label) => { const v = Math.floor(Number(ev.target.value)); if (!Number.isFinite(v) || v < 0 || v > 365) { ev.target.value = cur; return toast('اكتب عدد أيام بين 0 و365'); } try { localStorage.setItem(key, String(v)); } catch (e) {} toast('تم حفظ ' + label, 1); refresh(); },
  confirmDaysSave: (ev) => A.alertDaysSave('ins_alert_confirm_days', confirmDaysVal.value, ev, 'مهلة انتظار رسالة التأكيد'),
  payDaysSave: (ev) => A.alertDaysSave('ins_alert_pay_days', payDaysVal.value, ev, 'مهلة صفوف الكشف غير المطابقة'),
  licenseDaysSave: (ev) => A.alertDaysSave('ins_alert_license_days', licenseDaysVal.value, ev, 'نافذة انتهاء الرخصة'),
  reportFreqSave: (ev) => { const v = ev.target.value; if (!['off', 'weekly', 'monthly'].includes(v)) { ev.target.value = reportFreqVal.value; return; } try { localStorage.setItem('ins_report_freq', v); } catch (e) {} toast(v === 'off' ? 'التقارير الدورية متوقفة' : 'التقارير الدورية: ' + (v === 'weekly' ? 'أسبوعي' : 'شهري'), 1); refresh(); },
  aiRulesToggle: (ev) => { try { localStorage.setItem('ins_ai_rules', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'قواعد التنبيه بلا كود مفعّلة' : 'قواعد التنبيه بلا كود متوقفة', 1); refresh(); },
  ruleFieldSet: (ev) => { newRuleField.value = ev.target.value; },
  ruleDaysSet: (ev) => { newRuleDays.value = Math.floor(Number(ev.target.value)); },
  ruleActionSet: (ev) => { newRuleAction.value = ev.target.value; },
  ruleAdd: () => {
    const days = Math.floor(Number(newRuleDays.value));
    if (!Number.isFinite(days) || days < 0 || days > 3650) return toast('اكتب عدد أيام بين 0 و3650');
    const rule = { id: 'r' + Date.now(), field: newRuleField.value, days, action: newRuleAction.value, enabled: true };
    try {
      if (window.amanCore && typeof window.amanCore.parseAlertRule === 'function') {
        if (!window.amanCore.parseAlertRule(rule)) return toast('القاعدة غير صالحة');
      }
      const list = aiRulesListVal.value.slice();
      list.push(rule);
      localStorage.setItem('ins_alert_rules', JSON.stringify(list));
      rulePreviewHtml.value = '';
      toast('تمت إضافة القاعدة — عاينها من زر «معاينة» قبل الاعتماد عليها', 1);
    } catch (e) { toast('تعذرت إضافة القاعدة'); }
    refresh();
  },
  rulePreview: () => {
    const days = Math.floor(Number(newRuleDays.value));
    const draft = { id: 'preview', field: newRuleField.value, days, action: newRuleAction.value, enabled: false };
    try {
      if (window.__amanRules && typeof window.__amanRules.preview === 'function') {
        const r = window.__amanRules.preview(draft);
        rulePreviewHtml.value = r.ok ? (r.count ? 'المعاينة: تطابق القاعدة <b>' + r.count + '</b> سجلاً حالياً' + (r.sample && r.sample.length ? ' — أولها: ' + (r.sample[0].plate || r.sample[0].name || r.sample[0].month || '') : '') : 'المعاينة: لا تطابق أي سجل حالياً') : 'المعاينة: القاعدة غير صالحة';
      } else rulePreviewHtml.value = 'المعاينة غير متاحة — أعد تحميل الصفحة';
    } catch (e) { rulePreviewHtml.value = 'تعذرت المعاينة'; }
    refresh();
  },
  ruleDelete: (id) => {
    try {
      const list = aiRulesListVal.value.filter((r) => r.id !== id);
      localStorage.setItem('ins_alert_rules', JSON.stringify(list));
      toast('تم حذف القاعدة', 1);
    } catch (e) {}
    refresh();
  },
  ruleToggle: (id, ev) => {
    try {
      const list = aiRulesListVal.value.map((r) => (r.id === id ? { ...r, enabled: ev.target.checked } : r));
      localStorage.setItem('ins_alert_rules', JSON.stringify(list));
      toast(ev.target.checked ? 'القاعدة مفعّلة' : 'القاعدة متوقفة', 1);
    } catch (e) {}
    refresh();
  },
  updToggle: (ev) => { try { localStorage.setItem('ins_sync_upd', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'التدرج مفعّل — التحديثات تصل حسب القناة' : 'التدرج متوقف — التحديثات كما قبل (متاحة للكل)', 1); refresh(); },
  updOwnerToggle: (ev) => {
    try {
      if (window.amanUpdate && typeof window.amanUpdate.setOwnerDevice === 'function') window.amanUpdate.setOwnerDevice(ev.target.checked);
      else { const id = localStorage.getItem('ins_upd_device_id') || ''; localStorage.setItem('ins_upd_owner_device', ev.target.checked ? id : ''); }
    } catch (e) {}
    toast(ev.target.checked ? 'هذا جهازك الرئيسي — يصله التحديث عند اكتمال التدرج (100%)' : 'أُلغيت علامة الجهاز الرئيسي', 1); refresh();
  },
  updHasOpen: () => { try { return !!(window.amanUpdate && typeof window.amanUpdate.open === 'function'); } catch (e) { return false; } },
  updOpen: () => { try { if (window.amanUpdate && typeof window.amanUpdate.open === 'function') window.amanUpdate.open(); } catch (e) {} },
  pwaToggle: (ev) => { try { localStorage.setItem('ins_sync_pwa', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'تطبيق الويب التقدمي مفعّل — أعد تحميل الصفحة لتسجيل Service Worker' : 'تطبيق الويب التقدمي متوقف', 1); refresh(); },
  pwaInstall: () => { try { if (window.amanPwa && window.amanPwa.install) window.amanPwa.install(); } catch (e) {} },
  old: () => amanSwitchSet(false),
  lockSetup: () => amanLock.setupPin(),
  lockNow: () => amanLock.lock('manual'),
  lockDisable: () => amanLock.disablePin(),
  lockIdle: (ev) => { amanLock.patch({ idle: +ev.target.value }); refresh(); },
  lockAtStart: (ev) => { amanLock.patch({ atStart: ev.target.checked }); refresh(); },
  lockKPage: (p, ev) => amanLock.kPage(p, ev.target.checked),
  lockKFirst: (ev) => { amanLock.patchK({ page: ev.target.value }); refresh(); },
  lockKRotate: (ev) => { amanLock.patchK({ rotate: Math.max(0, +ev.target.value || 0) }); refresh(); },
  lockKAuto: (ev) => { amanLock.patchK({ auto: ev.target.checked }); refresh(); },
  lockKiosk: () => amanLock.startKiosk(),
  libChoose: () => window.A12.choose(),
  libOpen: () => window.A12.open(),
  libMigrate: () => window.A12.migrate(),
  libBackup: () => window.A12.backup(),
  libRestore: () => window.A12.restore(),
  pcSave: () => window.A12.pcSave(),
  pcScanners: () => window.A12.pcScanners(),
};
function refresh() { ver.value++; }
defineExpose({ refresh });
</script>

<template>
  <div>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> معدلات الاشتراك والأجور</h3>
        <label class="mut">حصة العامل %</label><input type="number" step="0.01" id="s_emp" :value="cfgVal.emp">
        <label class="mut">حصة صاحب العمل %</label><input type="number" step="0.01" id="s_er" :value="cfgVal.er">
        <label class="mut">الحد الأدنى للأجر التأميني</label><input type="number" step="0.01" id="s_min" :value="cfgVal.min">
        <label class="mut">الحد الأقصى للأجر التأميني</label><input type="number" step="0.01" id="s_max" :value="cfgVal.max">
        <p class="mut">القيم الافتراضية تقريبية، راجع أحدث قرارات الهيئة القومية للتأمين الاجتماعي وعدّلها بما يناسبك.</p>
        <button class="btn" @click="A.saveCfg"><span v-html="icon('check', 15)"></span> حفظ</button>
      </div>
      <div class="card">
        <h3><span v-html="icon('down', 18)"></span> البيانات والنسخ الاحتياطي</h3>
        <p class="mut">انقل بياناتك بين نسخة Claude ونسخة الملف على جهازك عبر نسخة احتياطية (المستندات المرفوعة لا تُنقل).</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s" @click="A.bk"><span v-html="icon('down', 15)"></span> نسخة احتياطية</button><button class="btn s" @click="A.rs"><span v-html="icon('up', 15)"></span> استعادة نسخة</button></div>
        <hr style="border:0;border-top:1px solid var(--bd);margin:18px 0">
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s d" @click="A.delAll"><span v-html="icon('trash', 15)"></span> حذف كل الموظفين</button><button class="btn s d" @click="A.resetAll"><span v-html="icon('refresh', 15)"></span> بيانات تجريبية</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('moon', 18)"></span> المظهر</h3>
        <p class="mut">بدّل بين الوضع الفاتح والليلي من الزر أعلى الشاشة. اختصار البحث السريع: Ctrl + K</p>
        <button class="btn s" @click="A.th"><span v-html="icon('moon', 15)"></span> تبديل المظهر</button>
      </div>
      <div v-if="isAdmin" class="card">
        <h3><span v-html="icon('users', 18)"></span> المستخدمون</h3>
        <div class="tw"><table><tr><th>الاسم</th><th>المستخدم</th><th>الصلاحية</th><th></th></tr><tr v-for="u in users" :key="u.u"><td>{{ u.name }}</td><td>{{ u.u }}</td><td><span class="tag" :class="u.role === 'مدير' ? 'a' : 'i'">{{ u.role }}</span></td><td><button v-if="u.u !== selfU" class="btn s ibt d" title="حذف" @click="A.delU(u.u)"><span v-html="icon('trash', 15)"></span></button></td></tr></table></div>
        <div class="row" style="display:flex;margin-top:12px"><button class="btn" @click="A.addU"><span v-html="icon('uplus', 15)"></span> إضافة مستخدم</button></div>
      </div>
      <template v-if="relHtml"><div v-html="relHtml"></div></template>
      <div class="card">
        <h3><span v-html="icon('form', 18)"></span> بيانات مقدم الطلب (للاستمارات)</h3>
        <p class="mut">تُطبع تلقائيًا في خانات «بيانات مقدم الطلب».</p>
        <label class="mut">المكتب</label><input id="ap_office" :value="appVal.office">
        <label class="mut">مقدم الطلب</label><input id="ap_name" :value="appVal.name">
        <label class="mut">صفة مقدم الطلب</label><input id="ap_cap" :value="appVal.cap">
        <label class="mut">الرقم التأميني</label><input id="ap_insno" :value="appVal.insno">
        <label class="mut">رقم التليفون</label><input id="ap_phone" :value="appVal.phone">
        <label class="mut">الرقم القومي</label><input id="ap_nid" :value="appVal.nid">
        <div class="row" style="display:flex;margin-top:12px"><button class="btn" @click="A.saveApp"><span v-html="icon('check', 15)"></span> حفظ</button></div>
      </div>
      <template v-if="cloudHtml"><div v-html="cloudHtml"></div></template>
      <div class="card">
        <h3><span v-html="icon('file', 18)"></span> ترقيم ملفات الموظفين</h3>
        <p class="mut">رقم الملف = ترتيب الموظف داخل شركته بتاريخ الدخول (الأقدم ثم الأحدث)، ولا علاقة له بكود الموظف. يظهر في أول عمود بجدول المؤمن عليهم، ويمكن البحث به: اكتب «ملف 12» أو استخدم خانة «رقم الملف» مع اختيار الشركة.</p>
        <p>الحالة: <span class="tag" :class="fzVal ? 'a' : 'i'">{{ fzVal ? 'الأرقام مثبّتة' : 'ترقيم تلقائي' }}</span></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button v-if="fzVal" class="btn s" @click="A.fnFreeze(0)">إلغاء التثبيت</button>
          <button v-else class="btn" @click="A.fnFreeze(1)"><span v-html="icon('check', 15)"></span> تثبيت أرقام الملفات الحالية</button>
          <button class="btn s" @click="A.sortFn"><span v-html="icon('list', 15)"></span> عرض الموظفين بترتيب الملفات</button>
        </div>
        <p class="mut" style="margin-top:8px">ننصح بالتثبيت بعد ما تكتب الأرقام على الملفات الورقية، حتى لا تتغير الأرقام لو أُضيف موظف بتاريخ دخول أقدم.</p>
      </div>
      <div class="card">
        <h3><span v-html="icon('robot', 18)"></span> المساعد الذكي</h3>
        <p class="mut">مصدر الذكاء الاصطناعي والنموذج والمفاتيح — تُدار من هنا، وتُحفظ على هذا الجهاز فقط.</p>
        <p>المصدر: <b>{{ aiProvLabel }}</b> · النموذج: <b>{{ aiModelText }}</b></p>
        <p v-if="aiExtraSet" class="mut">تعليمات إضافية للمساعد: مكتوبة — تُلحق بكل سؤال.</p>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="qualityOnVal" @change="A.qualityToggle"> تفعيل لوحة جودة البيانات وصفحة صحة النظام في التقارير المالية (ins_ai_quality)</label>
        <div style="display:flex;gap:8px"><button class="btn" @click="A.aiKeyM"><span v-html="icon('sliders', 15)"></span> إعداد الذكاء الاصطناعي</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('layers', 18)"></span> مطابقة المرتبات</h3>
        <p class="mut">درجات الثقة: 1.00 رقم قومي · 0.95 كود · 0.70 اسم + شركة (مراجعة، مقبول افتراضياً) · أقل من 0.70 اسم فقط (مراجعة إجبارية). ما دون العتبة يُحال لطابور المراجعة في شاشة المطابقة، وكل قرار يُسجَّل في سجل التدقيق.</p>
        <label class="mut">عتبة التلقائي (ins_match_conf) — تلقائي ≥ هذه القيمة</label>
        <input type="number" step="0.05" min="0.05" max="1" :value="matchConfVal" @change="A.matchConfSave">
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="reviewOnVal" @change="A.reviewToggle"> تفعيل طابور مراجعة المطابقة (ins_sync_review)</label>
      </div>
      <div class="card">
        <h3><span v-html="icon('bell', 18)"></span> التنبيهات المجدولة والتقارير الدورية</h3>
        <p class="mut">الموجة 4 — 4-4 (§4.7): رخصة تنتهي خلال النافذة · طلب بانتظار رسالة تأكيد أكثر من N يوماً · كشف بصفوف غير مطابقة بعد M يوماً. الفحص كل 15 دقيقة وعند الفتح، والتنبيه لا يحجب العمل (لا نوافذ قسرية). التقرير الدوري تذكير يفتح منشئ التقارير — لا إرسال تلقائي.</p>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:auto" :checked="alertsOnVal" @change="A.alertsToggle"> تفعيل التنبيهات المجدولة والتقارير الدورية (ins_sync_alerts)</label>
        <label class="mut">رخصة تنتهي خلال (يوم — ins_alert_license_days)</label>
        <input type="number" min="0" max="365" :value="licenseDaysVal" @change="A.licenseDaysSave">
        <label class="mut">طلب بانتظار رسالة تأكيد أكثر من (يوم — ins_alert_confirm_days)</label>
        <input type="number" min="0" max="365" :value="confirmDaysVal" @change="A.confirmDaysSave">
        <label class="mut">كشف بصفوف غير مطابقة بعد (يوم — ins_alert_pay_days)</label>
        <input type="number" min="0" max="365" :value="payDaysVal" @change="A.payDaysSave">
        <label class="mut">التقارير الدورية (ins_report_freq)</label>
        <select :value="reportFreqVal" @change="A.reportFreqSave"><option value="off">متوقفة</option><option value="weekly">أسبوعي</option><option value="monthly">شهري</option></select>
      </div>
      <div class="card">
        <h3><span v-html="icon('robot', 18)"></span> قواعد التنبيه بلا كود والموافقة</h3>
        <p class="mut">الموجة 5 — 5-3 (§4.4 + ADR-046): أضف قاعدة بنفسك بلا كود — «إذا [شرط على حقل] فـ [نبّهني / أضف مهمة / أظهر في لوحة التحكم]» — وتُقيَّم في المجدول داخل التطبيق كل 15 دقيقة. عاين القاعدة قبل الاعتماد عليها، وأوقف أي قاعدة منفردة من القائمة. أي فعل مؤثر (حذف موظف، تعديل أجر، تعديل جماعي، تطبيق مطابقة تلقائية، إرسال تقرير) يحتاج تأكيدك مع معاينة ما سيتغير بالضبط؛ والحذف والتعديل الجماعي يحتاجان تأكيداً ثانياً بكتابة كلمة «تأكيد»؛ وكل قرار موافقة أو رفض يُسجَّل في سجل التدقيق.</p>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:auto" :checked="aiRulesOnVal" @change="A.aiRulesToggle"> تفعيل قواعد التنبيه بلا كود (ins_ai_rules)</label>
        <div class="grid k3" style="gap:10px;margin-top:10px">
          <div><label class="mut">إذا (الحقل)</label><select :value="newRuleField" @change="A.ruleFieldSet"><option value="license">رخصة تنتهي خلال N يوماً</option><option value="confirm">طلب بلا تأكيد أكثر من N يوماً</option><option value="pay">كشف بصفوف غير مطابقة بعد N يوماً</option></select></div>
          <div><label class="mut">عدد الأيام (N)</label><input type="number" min="0" max="3650" :value="newRuleDays" @change="A.ruleDaysSet"></div>
          <div><label class="mut">فـ (الإجراء)</label><select :value="newRuleAction" @change="A.ruleActionSet"><option value="notify">نبّهني</option><option value="task">أضف مهمة</option><option value="dashboard">أظهر في لوحة التحكم</option></select></div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" @click="A.rulePreview">معاينة على البيانات الحالية</button><button class="btn" @click="A.ruleAdd">إضافة القاعدة</button></div>
        <p v-if="rulePreviewHtml" class="mut" v-html="rulePreviewHtml"></p>
        <div v-if="aiRulesListVal.length" style="margin-top:10px">
          <div v-for="r in aiRulesListVal" :key="r.id" style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--bd)">
            <input type="checkbox" style="width:auto" :checked="r.enabled !== false" @change="A.ruleToggle(r.id, $event)">
            <span style="flex:1">{{ r.field === 'license' ? 'رخصة تنتهي خلال ' + r.days + ' يوماً' : r.field === 'confirm' ? 'طلب بلا تأكيد أكثر من ' + r.days + ' أيام' : 'كشف غير مطابق بعد ' + r.days + ' أيام' }} ← {{ r.action === 'notify' ? 'نبّهني' : r.action === 'task' ? 'أضف مهمة' : 'أظهر في لوحة التحكم' }}</span>
            <button class="btn s sm" @click="A.ruleDelete(r.id)">حذف</button>
          </div>
        </div>
        <p v-else class="mut" style="margin-top:10px">لا قواعد بعد — أضف أول قاعدة من النموذج أعلاه.</p>
      </div>
      <div class="card">
        <h3><span v-html="icon('refresh', 18)"></span> التحديثات المتدرجة</h3>
        <p class="mut">الموجة 4 — 4-5أ (§4.8): التحديث يصل لقناة من الأجهزة حسب نسبتها (10% ثم 50% ثم 100% — يرفعها الناشر عند النشر)، وشريحة هذا الجهاز من معرّفه الثابت. جهازك الرئيسي يصله التحديث أخيراً عند اكتمال التدرج (قاعدة R10). عند فشل التشغيل بعد التحديث يرجع البرنامج للإصدار السابق تلقائياً ويُسجَّل السبب في سجل العمليات. التحقق من التوقيع (4-5ب) مقيَّد بقرار التوقيع — لم يبدأ بعد.</p>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:auto" :checked="updOnVal" @change="A.updToggle"> تفعيل التدرج (ins_sync_upd)</label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="updOwnerVal" @change="A.updOwnerToggle"> هذا جهازي الرئيسي — يصله التحديث عند اكتمال التدرج (100%)</label>
        <p>معرّف الجهاز: <b>{{ updDeviceVal }}</b> · الشريحة: <b>{{ updBucketVal }}</b></p>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button v-if="A.updHasOpen()" class="btn" @click="A.updOpen">فتح نافذة التحديثات</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('down', 18)"></span> تطبيق الويب التقدمي (PWA)</h3>
        <p class="mut">الموجة 4 — 4-6 (§2.8 + Q3): الواجهة نفسها تعمل كتطبيق ويب مثبَّت على أندرويد بلا غلاف Capacitor — الغلاف من Service Worker، والبيانات محلية دون اتصال، والتحديثات تصل بإعادة التحميل (بلا APK). التثبيت الفعلي يحتاج مضيف HTTPS (قرار نشر لاحق). زر الرجوع يتنقل داخل التطبيق عند التفعيل.</p>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:auto" :checked="pwaOnVal" @change="A.pwaToggle"> تفعيل تطبيق الويب التقدمي (ins_sync_pwa)</label>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button v-if="pwaInstallableVal" class="btn" @click="A.pwaInstall"><span v-html="icon('down', 15)"></span> تثبيت التطبيق على هذا الجهاز</button><span v-else class="mut">التثبيت يظهر هنا عندما يعرض المتصفح إمكانية التثبيت.</span></div>
        <p v-if="pwaUpdateVal" class="mut">يتوفر إصدار جديد — أعد تحميل الصفحة للتحديث.</p>
      </div>
      <div v-if="lockCfg" class="card" id="lock_card">
        <h3>🔒 الأمان والقفل</h3>
        <p class="mut">قفل شاشة بـ PIN (4–8 أرقام) يظهر عند الخمول أو بـ <kbd>Ctrl L</kbd>. <b>هذا قفل للواجهة وليس تشفيرًا للبيانات</b>؛ يمنع من يمر بجوار جهازك لا من يملك ملفاته.</p>
        <div><span v-if="lockOn" class="tag a">القفل مفعّل</span><span v-else class="tag i">غير مفعّل</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" @click="A.lockSetup">{{ lockOn ? 'تغيير الـ PIN' : 'تعيين PIN وتفعيل القفل' }}</button><button v-if="lockOn" class="btn s" @click="A.lockNow">قفل الآن</button><button v-if="lockOn" class="btn s d" @click="A.lockDisable">إيقاف القفل</button></div>
        <template v-if="lockOn">
          <label class="mut">القفل التلقائي بعد الخمول</label>
          <select :value="lockCfg.idle" @change="A.lockIdle"><option v-for="m in IDLE_OPTS" :key="m" :value="m">{{ m ? m + ' دقيقة' : 'بدون قفل تلقائي' }}</option></select>
          <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="lockCfg.atStart" @change="A.lockAtStart"> اقفل البرنامج عند فتحه (بعد تسجيل الدخول)</label>
        </template>
        <h3 style="margin-top:18px">🖥️ وضع Kiosk (عرض فقط)</h3>
        <p class="mut">ملء الشاشة وإخفاء القوائم وعرض الصفحات المختارة فقط، <b>بدون أي تعديل على البيانات</b>. الخروج بـ <kbd>Ctrl Shift Q</kbd> أو بـ 5 ضغطات سريعة على الزاوية العلوية اليسرى ثم الـ PIN. لا يمنع اختصارات النظام (Alt+Tab ومفتاح Windows)؛ للقفل الكامل على مستوى النظام يلزم تحديث للغلاف.</p>
        <label class="mut">الصفحات المسموح عرضها</label>
        <div><label v-for="p in LOCK_PAGES" :key="p[0]" style="display:inline-flex;gap:6px;align-items:center;margin-inline-end:12px"><input type="checkbox" style="width:auto" :checked="lockKiosk.pages.includes(p[0])" @change="A.lockKPage(p[0], $event)"> {{ p[1] }}</label></div>
        <label class="mut">الصفحة الأولى</label>
        <select :value="lockKiosk.page" @change="A.lockKFirst"><option v-for="p in lockKiosk.pages" :key="p" :value="p">{{ lockPageLabel(p) }}</option></select>
        <label class="mut">تبديل تلقائي بين الصفحات (ثوانٍ، 0 = بدون)</label>
        <input type="number" min="0" max="600" :value="lockKiosk.rotate || 0" style="max-width:120px" @change="A.lockKRotate">
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="lockKiosk.auto" @change="A.lockKAuto"> يستمر وضع Kiosk بعد إعادة تشغيل البرنامج (يلزم «تذكرني على هذا الجهاز» عند الدخول)</label>
        <div style="margin-top:12px"><button class="btn" @click="A.lockKiosk">بدء وضع Kiosk</button></div>
      </div>
      <div style="grid-column:1/-1"><SettingsExtra /></div>
    </div>
    <div v-if="hasLib" class="card" id="pccard" style="margin-top:16px">
      <h3><span v-html="icon('sliders', 18)"></span> إعدادات الطباعة والمسح</h3>
      <p class="mut">اختر مرة واحدة والبرنامج يتذكر: الطباعة تتم مباشرة على الطابعة المحفوظة بدون شاشة اختيار، والمسح يتم مباشرة على الماسح المحفوظ.</p>
      <div id="pc_body" class="mut">
        <template v-if="!pcLoaded">جارٍ تحميل الطابعات والماسحات…</template>
        <template v-else>
          <div class="grid k3" style="gap:10px">
            <div><label class="mut">الطابعة</label><select id="pc_printer" :value="pcPrinterSel" @change="A.pcSave"><option v-for="p in pcPrinters" :key="p.name" :value="p.name">{{ p.label + (p.isDefault ? ' (الافتراضية)' : '') }}</option><option v-if="!pcPrinters.length" value="">لا توجد طابعات</option></select></div>
            <div><label class="mut">مقاس الورق</label><select id="pc_paper" :value="pcPaperSel" @change="A.pcSave"><option v-for="v in ['A4', 'A3', 'A5', 'Letter', 'Legal']" :key="v" :value="v">{{ v }}</option></select></div>
            <div><label class="mut">الطباعة على وجهين</label><select id="pc_duplex" :value="pcDuplexSel" @change="A.pcSave"><option value="auto">تلقائي (حسب الاستمارة)</option><option value="always">دائماً</option><option value="never">أبداً</option></select></div>
            <div><label class="mut">ألوان الطباعة</label><select id="pc_color" :value="pcColorSel" @change="A.pcSave"><option value="color">ألوان</option><option value="bw">أبيض وأسود</option></select></div>
            <div><label class="mut">شاشة الطباعة</label><select id="pc_ask" :value="pcAskSel" @change="A.pcSave"><option value="0">مباشرة بدون سؤال</option><option value="1">اسألني قبل كل طباعة (شاشة النظام)</option></select></div>
            <div></div>
            <div><label class="mut">الماسح الضوئي</label><select id="pc_scanner" @change="A.pcSave"><option :value="pcScannerId">{{ pcScannerName }}</option></select></div>
            <div><label class="mut">دقة المسح (DPI)</label><select id="pc_dpi" :value="pcDpiSel" @change="A.pcSave"><option v-for="v in [150, 200, 300, 600]" :key="v" :value="v">{{ v }}</option></select></div>
            <div><label class="mut">ألوان المسح</label><select id="pc_scol" :value="pcScolSel" @change="A.pcSave"><option value="color">ألوان</option><option value="gray">رمادي</option><option value="bw">أبيض وأسود</option></select></div>
            <div><label class="mut">طريقة المسح</label><select id="pc_smode" :value="pcSmodeSel" @change="A.pcSave"><option value="direct">مباشر (بدون نوافذ)</option><option value="dialog">نافذة الماسح الخاصة بالتعريف (إن علّق المباشر)</option></select></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn s" @click="A.pcScanners">تحديث قائمة الماسحات</button></div>
          <p class="mut" style="margin-top:8px">نوع الورق الخاص (لامع/ثقيل…) وجودة الطباعة تُضبط مرة واحدة من «تفضيلات الطباعة» للطابعة في Windows، وتُطبَّق تلقائياً.</p>
        </template>
      </div>
    </div>
    <div v-if="hasLib" class="card" id="libcard" style="margin-top:16px">
      <h3><span v-html="icon('down', 18)"></span> مكتبة المستندات والنسخ التلقائي</h3>
      <p class="mut">مستندات الموظفين تُحفظ كملفات حقيقية داخل المجلد: <b>شركة ← موظف ← نوع المستند</b>. وبيانات البرنامج تُنسخ تلقائياً (نسخة حالية + نسخة يومية آخر 30 يوم).</p>
      <p id="lib_info" class="mut" v-html="libInfoHtml"></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn s" @click="A.libChoose">تغيير مكان المكتبة</button>
        <button class="btn s" @click="A.libOpen">فتح المجلد</button>
        <button v-if="libMigN" class="btn s" id="lib_mig" @click="A.libMigrate">نقل {{ libMigN }} مستند قديم للمكتبة</button>
        <button class="btn s" @click="A.libBackup">نسخة احتياطية الآن</button>
        <button class="btn s d" @click="A.libRestore">استرجاع البيانات من المكتبة</button>
      </div>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
  </div>
</template>
