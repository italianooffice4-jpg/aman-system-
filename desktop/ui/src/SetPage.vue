<script setup lang="ts">
// صفحة «الإعدادات» كاملة — Vue 3 + PrimeVue (الموجة 3، PR 3-3).
// تعرض بطاقات الشاشة القديمة حرفياً، مرتّبة بتقسيم Instinct المعتمد
// (بيانات الشركات، المزامنة السحابية، البيانات والنسخ، معدلات الاشتراك
// عبر saveCfg، والمظهر th()، والمستخدمون US/addU/delU للمدير فقط،
// وبيانات مقدم الطلب AP/saveApp، وترقيم الملفات fnFreeze/sortFn،
// وبطاقات SettingsExtra الملحقة أصلاً بالقديم) ونفس الإجراءات
// القديمة — بلا تغيير في البيانات ولا في المنطق ولا في الشكل.
// بطاقة المزامنة السحابية بحقول دخولها كاملة هنا في الإعدادات
// بالشكل الجديد (نفس معرفات القديم cl_url/cl_key/cl_em/cl_pw ونفس
// دواله cloudConnect/cloudSync/cloudOff/cloudStat بلا أي منطق جديد)،
// وهي الافتراضية. باقي بطاقات البيانات (المرآة والتدرج وPWA) في
// شاشة «البيانات والنسخ الاحتياطي» (aman-v15-data.js). بطاقتا الطباعة والمكتبة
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
// منطق جديد. بطاقة «المشاركة عبر واتساب» إضافة ثانية (15.11.20):
// رقم المحاسب الاختياري ins_wa_acct لفتح شاته مباشرة عند المشاركة
// من الديسكتوب. تغيير كلمة السر يبقى في نافذة الملف الشخصي (userM) كما
// هو، والدخول والقفل يُختبَران ذهبياً (W3-8.6) بلا مساس بكودهما.
// ملاحظة: السكربت بصياغة JS متوافقة (بلا تعليقات أنواع) لأن lint_sfc.py
// يفحص سكربت SFCs كـ JS؛ تعليقات الأنواع تحتاج تحديث الفاحص أولاً.
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { usePrefs } from './core/bridge.js';
import { THEMES, FONTS, SIZES } from './core/prefs.js';
import Addons from './Addons.vue';
import { dmy, dmyTs } from './core/util.js';
import SettingsExtra from './SettingsExtra.vue';
import { previewBulkRaiseMin, applyBulkRaiseMin } from './core/quality.js';
import { listMonthEndStartGroups, previewBulkShiftStart, applyBulkShiftStart } from './core/quality.js';
import { previewBulkDupExitReq, applyBulkDupExitReq } from './core/quality.js';
import { previewBankCodePhone, applyBankCodePhone } from './core/quality.js';

const ver = ref(0);
const icon = (n, s) => ic(n, s || 16);
const num = (n) => fm(n);
const dmyOr = (v) => dmy(v) || v;
const LOCK_PAGES = [['dash', 'الرئيسية'], ['emp', 'الموظفون'], ['comp', 'الشركات'], ['cars', 'السيارات'], ['req', 'طلبات الدخول'], ['fin', 'التقارير المالية'], ['log', 'السجل'], ['rec', 'مطابقة الكشوف']];
const IDLE_OPTS = [0, 1, 2, 5, 10, 15, 30, 60];
const PROV_NAMES = { gemini: 'Gemini (مجاني — Google AI Studio)', openai: 'ChatGPT (OpenAI)', claude: 'Claude (Anthropic)', ollama: 'نموذج محلي مجاني بدون حد (Ollama)' };

const cfgVal = computed(() => {
  ver.value;
  try { return (typeof S !== 'undefined' && S.cfg) ? S.cfg : {}; } catch (e) { return {}; }
});
// بطاقة «بيانات الشركات» (تقسيم Instinct): عدّادات فقط من نفس المصادر
// (CS() للشركات وS.emps للمؤمن عليهم النشطين)، والزر ينتقل لشاشة
// الشركات بنفس آلية التنقل في باقي صفحات Vue (nv).
const compCount = computed(() => {
  ver.value;
  try { return (S.companies || []).length; } catch (e) { return 0; }
});
const activeCount = computed(() => {
  ver.value;
  try { return (S.emps || []).filter((e) => e.status === 'active').length; } catch (e) { return 0; }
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
// المشاركة العامة (15.11.20): رقم واتساب المحاسب الاختياري — يُفتح شاته مباشرة عند المشاركة من الديسكتوب.
const waAcctVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_wa_acct') || ''; } catch (e) { return ''; }
});
// المزامنة السحابية: نفس حالة القديم (CL) ونفس دواله، بلا منطق جديد.
const cloudVal = computed(() => {
  ver.value;
  try { return (typeof CL !== 'undefined' && CL.get()) || {}; } catch (e) { return {}; }
});
const cloudOn = computed(() => !!cloudVal.value.at);
const cloudStatHtml = computed(() => {
  ver.value;
  try { return (typeof cloudStat === 'function') ? cloudStat() : ''; } catch (e) { return ''; }
});
// الموجة 5 — المرحلة 5-4: مفتاح لوحة جودة البيانات (في التقارير المالية) وصفحة صحة النظام (في شاشة البيانات والنسخ) — (L1، افتراضياً مغلق).
// المساعد الصوتي (15.11.21): النطق والبحث الحساس — مقفلان افتراضياً.
const voiceTtsVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_voice_tts') === '1'; } catch (e) { return false; }
});
const voiceSensVal = computed(() => {
  ver.value;
  try { return localStorage.getItem('ins_voice_sensitive') === '1'; } catch (e) { return false; }
});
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
// الموجة 4 — الخطوة 4-6: مفتاح PWA وحالة التثبيت والتحديث (§2.8 + Q3).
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
    libInfoHtml.value = 'المجلد: <b dir=ltr>' + esc(s.dir) + '</b><br>المستندات: <b>' + s.count + '</b> ملف (' + fmtLib(s.bytes) + ') · آخر نسخة للبيانات: <b>' + (s.dataTime ? dmyTs(s.dataTime) : '—') + '</b> · نسخ يومية: <b>' + s.snaps + '</b>';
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
onMounted(() => { if (hasLib.value) { loadLib(); loadPc(); } loadBulkPreview(); loadC16Groups(); loadDupPreview(); });

// زرار «رفع الكل للحد الأدنى» (C13 جماعي): العدد من معاينة النواة
// على الحد الأدنى المحفوظ في الإعدادات؛ والتنفيذ عبر بوابة الموافقة
// (bulk-edit) بمعاينة + تأكيد ثانٍ بكتابة «تأكيد»؛ بلا تنفيذ صامت.
const datedForm = ref({ from: '2027-01-01', min: 3200, max: 19300, emp: 11.5, er: 19.25, source: '' });
const datedCorrectId = ref('');
const datedError = ref('');
const datedRules = computed(() => { ver.value; try { ensureDated(); return window.amanCore.normalizeRules(S.cfg, today()); } catch (e) { return (cfgVal.value.rules || []); } });
const nextRule = computed(() => { ver.value; const rs = datedRules.value || []; return rs.find((r) => r.from > today()) || rs.find((r) => r.from === '2027-01-01') || rs[rs.length - 1] || null; });
const transition = computed(() => { ver.value; try { ensureDated(); return window.amanCore.transitionPreview(S.emps || [], S.cfg, (nextRule.value && nextRule.value.from) || '2027-01-01', today()); } catch (e) { return null; } });
const janQuery = ref('');
const janOff = ref([]);
const janConfirm = ref('');
const janAffected = computed(() => (transition.value ? transition.value.affected : []));
const janShown = computed(() => { const q = janQuery.value.trim(); return q ? janAffected.value.filter((x) => x.e.name.includes(q)) : janAffected.value; });
const janSelected = computed(() => janAffected.value.filter((x) => !janOff.value.includes(x.e.id)));
const janTotalOf = (w) => Math.round(w * 1.3 / 10) * 10;
function janToggle(id, on) { janOff.value = on ? janOff.value.filter((x) => x !== id) : [...janOff.value, id]; }
function janRaise() {
  if (!nextRule.value || !janSelected.value.length) return;
  if (!/^(تأكيد|تاكيد)$/.test(janConfirm.value.trim())) { toast('اكتب «تأكيد» أولاً لتنفيذ الرفع الجماعي'); return; }
  const selections = [];
  for (const x of janSelected.value) {
    const c = janCustom.value[x.e.id];
    if (c) {
      const w = +c.wage;
      if (!(w > x.targetMin)) { toast('أجر «' + x.e.name + '» المخصص لازم يزيد عن حدّه الأدنى ' + num(x.targetMin) + ' — اكتبه أو ألغِ تعليمه'); return; }
      selections.push({ id: x.e.id, wage: w });
    } else selections.push({ id: x.e.id });
  }
  const r = window.amanCore.bulkRaiseToRuleMin(S.emps || [], S.cfg, nextRule.value.from, selections, today());
  lg('رفع جماعي للحد الأدنى الجديد', 'رُفع ' + r.count + ' موظفًا من ' + r.from + (r.rejected && r.rejected.length ? ' · رُفض ' + r.rejected.length : ''));
  janConfirm.value = ''; janOff.value = []; janCustom.value = {};
  save(); refresh(); loadBulkPreview();
  toast('تم رفع ' + r.count + ' موظفًا من ' + r.from + ' دفعة واحدة' + (r.rejected && r.rejected.length ? ' — ورُفض ' + r.rejected.length + ' أجرهم المخصص لا يتجاوز الحد' : ''), 1);
}
function datedAdd() {
  datedError.value = '';
  try {
    ensureDated();
    window.amanCore.addRulePeriod(S.cfg, { ...datedForm.value, min: +datedForm.value.min, max: +datedForm.value.max, emp: +datedForm.value.emp, er: +datedForm.value.er }, today());
    lg('إضافة قاعدة اشتراك مؤرخة', 'من ' + datedForm.value.from);
    save(); refresh(); toast('تمت إضافة قاعدة الاشتراك من ' + datedForm.value.from, 1);
  } catch (e) { datedError.value = 'تعذرت الإضافة: راجع تاريخ السريان والحدين والنسبتين'; }
}
function datedCorrect() {
  datedError.value = '';
  const id = datedCorrectId.value || (datedRules.value[datedRules.value.length - 1] || {}).id;
  if (!id) return;
  try {
    window.amanCore.correctRulePeriod(S.cfg, id, { min: +datedForm.value.min, max: +datedForm.value.max, emp: +datedForm.value.emp, er: +datedForm.value.er, source: datedForm.value.source }, today());
    lg('تصحيح قاعدة اشتراك مؤرخة', id);
    save(); refresh(); toast('تم تصحيح القاعدة المختارة فقط', 1);
  } catch (e) { datedError.value = 'تعذر التصحيح: راجع القيم المدخلة'; }
}
function datedImportPayroll() {
  ask('استيراد أجور تاريخية من كشوف المرتبات المحفوظة؟ المطابقة بالرقم القومي فقط، ولن تُمس الفترات الصحيحة الموجودة.', () => {
    const r = window.amanCore.importPayrollWageHistory(S.emps || [], S.pay || [], today());
    lg('استيراد تاريخي للأجور من كشوف المرتبات', 'أضيفت ' + r.added + ' فترة');
    save(); refresh(); toast('تم الاستيراد: أضيفت ' + r.added + ' فترة أجر، وتخطينا ' + r.skipped + ' صفًا', 1);
  });
}

// ── بطاقات Instinct التعريفية (15.11.53): كل قسم بطاقة ملخص + زرار
// «فتح» ينبثق نافذة إجراءاته. النافذة لا تُغلق بالضغط خارجها أبداً —
// الإغلاق بزر الإغلاق أو Esc فقط، ولا يُحذف أي إعداد موجود.
const openCard = ref('');
const CARD_TITLES = {
  comp: 'بيانات الشركات', cloud: 'المزامنة السحابية', lib: 'البيانات والنسخ ومكتبة المستندات',
  wages: 'معدلات الاشتراك والأجور', corrections: 'أدوات التصحيح',
  appearance: 'المظهر والتخصيص', nav: 'القوائم والبدء والعرض', shortcuts: 'الاختصارات',
  print: 'الطباعة والمسح', scanwatch: 'مراقبة الماسح',
  alertsx: 'التنبيهات وقواعدها', sched: 'التنبيهات المجدولة والتقارير وقواعد الموافقة', holidays: 'الإجازات الرسمية',
  ai: 'المساعد الذكي', voice: 'المساعد الصوتي', wa: 'المشاركة عبر واتساب',
  users: 'المستخدمون', lock: 'الأمان والقفل',
  applicant: 'بيانات مقدم الطلب', fileno: 'ترقيم ملفات الموظفين', matching: 'مطابقة المرتبات',
};
const prefsVal = usePrefs();
const themeSummary = computed(() => { const t = THEMES[prefsVal.value.theme]; const f = FONTS[prefsVal.value.font]; const z = SIZES.find((x) => x.k === prefsVal.value.size); return (t ? t.name : '') + ' · ' + (f ? f.name : '') + ' · حجم الخط ' + (z ? z.l : prefsVal.value.size); });
const navSummary = computed(() => 'قوائم مخفية: ' + num((prefsVal.value.hideNav || []).length) + ' · شاشة البدء: ' + (prefsVal.value.start === 'last' ? 'آخر صفحة' : prefsVal.value.start));
function onEsc(ev) {
  if (ev.key !== 'Escape' || !openCard.value) return;
  // نافذة أخرى فوقنا (موافقة/حفظ) تأخذ Esc وحدها.
  try { if (document.querySelectorAll('.ef-ov').length > 1) return; } catch (e) { /* لا شيء */ }
  openCard.value = '';
}
onMounted(() => { try { window.addEventListener('keydown', onEsc); } catch (e) { /* لا شيء */ } });
onUnmounted(() => { try { window.removeEventListener('keydown', onEsc); } catch (e) { /* لا شيء */ } });
// حدود السائقين في قاعدة يناير: تُقرأ من القاعدة نفسها وتُحفظ بتصحيحها.
const jobMinsVal = computed(() => { const r = nextRule.value; const jm = (r && r.jobMins) || []; const g = (k, d) => { const x = jm.find((y) => y.key === k); return x ? +x.min : d; }; return { driver1: g('driver1', 3680), driver2: g('driver2', 3520) }; });
const driverForm = ref({ driver1: 3680, driver2: 3520 });
function openWages() { driverForm.value = { ...jobMinsVal.value }; openCard.value = 'wages'; }
function saveDriverMins() {
  const r = nextRule.value; if (!r) return;
  const d1 = +driverForm.value.driver1, d2 = +driverForm.value.driver2;
  if (!(d1 > 0) || !(d2 > 0)) { toast('اكتب حدًا أدنى صحيحًا للسائقين'); return; }
  try {
    window.amanCore.correctRulePeriod(S.cfg, r.id, { min: r.min, max: r.max, emp: r.emp, er: r.er, source: r.source, jobMins: [{ key: 'driver1', label: 'سائق درجة أولى', min: d1 }, { key: 'driver2', label: 'سائق درجة ثانية', min: d2 }] }, today());
    lg('تعديل الحد الأدنى حسب الوظيفة', 'سائق أولى ' + d1 + ' · سائق ثانية ' + d2 + ' من ' + r.from);
    save(); refresh(); toast('تم حفظ حدود السائقين من ' + r.from, 1);
  } catch (e) { toast('تعذر حفظ حدود السائقين'); }
}
const compName = (cid) => { try { const c = (S.companies || []).find((x) => x.id == cid); return c ? c.name : ''; } catch (e) { return ''; } };
// اللي هيزيد عن الحد الأدنى: تعليم + كتابة أجره المخصص لكل واحد.
const janCustom = ref({});
function janCustomToggle(id, on) { const c = { ...janCustom.value }; if (on) c[id] = c[id] || { wage: '' }; else delete c[id]; janCustom.value = c; }
function janCustomWage(id, v) { janCustom.value = { ...janCustom.value, [id]: { wage: v } }; }

const bulkPreview = ref(null);
const bulkError = ref('');
const bulkMin = computed(() => { ver.value; const m = (cfgVal.value && +cfgVal.value.min) || 0; return m > 0 ? m : 0; });
const bulkCount = computed(() => (bulkPreview.value && bulkPreview.value.ok ? bulkPreview.value.count : 0));
function loadBulkPreview() {
  bulkError.value = '';
  try {
    const p = previewBulkRaiseMin();
    bulkPreview.value = (p && p.ok) ? p : null;
  } catch (e) { bulkPreview.value = null; }
}

// التصحيح الجماعي C16 (بلا لوحة جودة): المجموعات تُحسب عند الطلب من
// سجلات الموظفين أنفسهم، والمعاينة قائمة اختيار (كلها محددة افتراضياً)،
// والتنفيذ عبر بوابة الموافقة (bulk-edit مع كتابة «تأكيد»).
const c16Groups = ref([]);
const c16Pending = ref(null);
const c16Preview = ref(null);
const c16Selected = ref([]);
const c16Error = ref('');
function loadC16Groups() {
  c16Groups.value = [];
  try {
    const r = listMonthEndStartGroups();
    if (r && r.ok && Array.isArray(r.groups)) c16Groups.value = r.groups;
  } catch (e) { c16Groups.value = []; }
}

// التصحيح الجماعي لأرقام الاستقالة المكررة (بلا لوحة جودة): الأهداف
// موظفون نشطون رقم طلب استقالتهم هو نفسه رقم طلب التحاقهم؛ المعاينة
// قائمة اختيار (كلها محددة افتراضياً)، والتنفيذ عبر بوابة الموافقة
// (bulk-edit مع كتابة «تأكيد»).
const dupPreview = ref(null);
const dupPending = ref(false);
const dupSelected = ref([]);
const dupError = ref('');
const dupCount = computed(() => (dupPreview.value && dupPreview.value.ok ? dupPreview.value.count : 0));
function loadDupPreview() {
  dupError.value = '';
  try {
    const p = previewBulkDupExitReq();
    dupPreview.value = (p && p.ok) ? p : null;
  } catch (e) { dupPreview.value = null; }
}

// تحديث الأكواد البنكية (Client_No) والتليفونات من ملف نتيجة المطابقة:
// رفع إكسل، قراءة صفحة «مطابقون» (أو أول صفحة تحمل الأعمدة)، معاينة
// بالمطابقين والمستبعدين وأسبابهم، وتنفيذ عبر بوابة الموافقة بكتابة «تأكيد».
const bankRows = ref([]);
const bankPreview = ref(null);
const bankSelected = ref([]);
const bankError = ref('');
const bankFileName = ref('');
const bankBusy = ref(false);
function bankParse(wb) {
  const names = (wb && wb.SheetNames) || [];
  const ordered = names.includes('مطابقون') ? ['مطابقون', ...names.filter((n) => n !== 'مطابقون')] : names;
  for (const sn of ordered) {
    const ws = wb.Sheets[sn];
    if (!ws || typeof XLSX === 'undefined') continue;
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    for (let h = 0; h < Math.min(grid.length, 5); h++) {
      const head = (grid[h] || []).map((v) => String(v || '').trim());
      const iNid = head.findIndex((t) => t.includes('الرقم القومي'));
      const iCode = head.findIndex((t) => t.includes('Client_No'));
      const iPhone = head.findIndex((t) => t.includes('التليفون'));
      const iName = head.findIndex((t) => t.includes('الاسم'));
      if (iNid < 0 || iCode < 0) continue;
      return grid.slice(h + 1)
        .filter((r) => r && r.some((v) => String(v == null ? '' : v).trim() !== ''))
        .map((r) => ({
          name: iName >= 0 ? String(r[iName] == null ? '' : r[iName]).trim() : '',
          nid: String(r[iNid] == null ? '' : r[iNid]).trim(),
          code: String(r[iCode] == null ? '' : r[iCode]).trim(),
          phone: iPhone >= 0 ? String(r[iPhone] == null ? '' : r[iPhone]).trim() : '',
        }));
    }
  }
  return null;
}

const A = {
  goComp: () => nv('comp'),
  saveCfg: () => saveCfg(),
  datedAdd, datedCorrect, datedImportPayroll, janRaise, janToggle, janCustomToggle, janCustomWage, openWages, saveDriverMins,
  bulkRaise: () => {
    const p = bulkPreview.value;
    if (!p || !p.ok || !p.count) return toast('لا يوجد موظفون نشطون أجرهم أقل من الحد الأدنى');
    const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
    if (!rules || typeof rules.requestApproval !== 'function') return toast('نافذة الموافقة غير متاحة — أعد تحميل الصفحة');
    const action = {
      kind: 'bulk-edit',
      target: 'bulk-raise-min',
      targetLabel: `رفع أجر ${p.count} موظفاً نشطاً إلى الحد الأدنى ${p.min}`,
      changes: [
        { label: 'الموظفون المتأثرون', from: `${p.count} موظفاً نشطاً أجرهم أقل من الحد الأدنى`, to: `الأجر = الحد الأدنى ${p.min}` },
        { label: 'المستقيلون ومن هم عند الحد الأدنى أو فوقه', from: '—', to: 'بلا تغيير' },
      ],
    };
    rules.requestApproval(action, () => {
      const r = applyBulkRaiseMin();
      if (r && r.ok) { toast(`تم رفع أجر ${r.applied} موظفاً إلى الحد الأدنى وسُجل في سجل العمليات`, 1); loadBulkPreview(); refresh(); }
      else { bulkError.value = (r && r.error) || 'تعذر التطبيق'; refresh(); }
      return !!(r && r.ok);
    });
  },
  c16Open: (g) => {
    c16Pending.value = { companyId: g.companyId, from: g.from, company: g.company };
    c16Preview.value = null;
    c16Selected.value = [];
    c16Error.value = '';
    const r = previewBulkShiftStart(g.companyId, g.from);
    if (r && r.ok) { c16Preview.value = r; c16Selected.value = r.changes.map((c) => c.empId); }
    else c16Error.value = (r && r.error) || 'تعذرت المعاينة';
  },
  c16Cancel: () => { c16Pending.value = null; c16Preview.value = null; c16Selected.value = []; c16Error.value = ''; },
  c16SelectAll: () => { c16Selected.value = c16Preview.value ? c16Preview.value.changes.map((c) => c.empId) : []; },
  c16DeselectAll: () => { c16Selected.value = []; },
  c16Confirm: () => {
    const p = c16Pending.value;
    const pv = c16Preview.value;
    const sel = c16Selected.value || [];
    if (!p || !pv || !pv.ok || !sel.length) return;
    const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
    if (!rules || typeof rules.requestApproval !== 'function') { c16Error.value = 'نافذة الموافقة غير متاحة — أعد تحميل الصفحة'; return; }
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
      if (r && r.ok) { toast(`تم نقل تاريخ التحاق ${r.applied} موظفاً إلى ${pv.to} وسُجل في سجل العمليات`, 1); A.c16Cancel(); refresh(); }
      else { c16Error.value = (r && r.error) || 'تعذر التطبيق'; refresh(); }
      return !!(r && r.ok);
    });
  },
  dupOpen: () => {
    dupPending.value = true;
    dupSelected.value = [];
    dupError.value = '';
    loadDupPreview();
    if (dupPreview.value && dupPreview.value.ok) dupSelected.value = dupPreview.value.changes.map((c) => c.empId);
    else dupError.value = 'تعذرت المعاينة';
  },
  dupCancel: () => { dupPending.value = false; dupSelected.value = []; dupError.value = ''; loadDupPreview(); },
  dupSelectAll: () => { dupSelected.value = dupPreview.value ? dupPreview.value.changes.map((c) => c.empId) : []; },
  dupDeselectAll: () => { dupSelected.value = []; },
  dupConfirm: () => {
    const pv = dupPreview.value;
    const sel = dupSelected.value || [];
    if (!pv || !pv.ok || !sel.length) return;
    const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
    if (!rules || typeof rules.requestApproval !== 'function') { dupError.value = 'نافذة الموافقة غير متاحة — أعد تحميل الصفحة'; return; }
    const action = {
      kind: 'bulk-edit',
      target: 'bulk-dup-exit-req',
      targetLabel: `مسح رقم وتاريخ طلب الاستقالة من ${sel.length} موظفاً نشطاً (الرقم نفسه رقم طلب الالتحاق)`,
      changes: [
        { label: 'الموظفون المتأثرون', from: `${sel.length} موظفاً نشطاً محدداً من أصل ${pv.count}`, to: 'رقم وتاريخ طلب الاستقالة = يُمسح' },
        { label: 'المستقيلون وباقي الموظفين', from: '—', to: 'بلا تغيير' },
      ],
    };
    rules.requestApproval(action, () => {
      const r = applyBulkDupExitReq(sel);
      if (r && r.ok) { toast(`تم مسح رقم وتاريخ طلب الاستقالة من ${r.applied} موظفاً وسُجل في سجل العمليات`, 1); A.dupCancel(); refresh(); }
      else { dupError.value = (r && r.error) || 'تعذر التطبيق'; refresh(); }
      return !!(r && r.ok);
    });
  },

  bankFile: async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    bankError.value = ''; bankPreview.value = null; bankRows.value = []; bankSelected.value = [];
    bankFileName.value = f.name; bankBusy.value = true;
    try {
      if (typeof window.amanXlsxRead !== 'function') throw new Error('قارئ Excel غير متاح — أعد تحميل الصفحة');
      const wb = await window.amanXlsxRead(await f.arrayBuffer());
      const rows = bankParse(wb);
      if (!rows || !rows.length) throw new Error('لم أجد أعمدة الرقم القومي وClient_No في الملف');
      bankRows.value = rows;
      const pv = previewBankCodePhone(rows);
      if (!pv || !pv.ok) throw new Error((pv && pv.error) || 'تعذرت المعاينة');
      bankPreview.value = pv;
      bankSelected.value = pv.changes.filter((c) => c.codeChanged || c.phoneChanged).map((c) => c.empId);
    } catch (e) { bankError.value = String((e && e.message) || 'تعذر قراءة الملف'); }
    bankBusy.value = false;
  },
  bankCancel: () => { bankRows.value = []; bankPreview.value = null; bankSelected.value = []; bankError.value = ''; bankFileName.value = ''; },
  bankSelectAll: () => { bankSelected.value = bankPreview.value ? bankPreview.value.changes.filter((c) => c.codeChanged || c.phoneChanged).map((c) => c.empId) : []; },
  bankDeselectAll: () => { bankSelected.value = []; },
  bankConfirm: () => {
    const pv = bankPreview.value;
    const sel = bankSelected.value || [];
    if (!pv || !pv.ok || !sel.length) return;
    const rules = (typeof window !== 'undefined' && window.__amanRules) || null;
    if (!rules || typeof rules.requestApproval !== 'function') { bankError.value = 'نافذة الموافقة غير متاحة — أعد تحميل الصفحة'; return; }
    const action = {
      kind: 'bulk-edit',
      target: 'bulk-bank-code-phone',
      targetLabel: `تحديث الكود البنكي والتليفون لـ ${sel.length} موظفاً نشطاً من ملف المطابقة`,
      changes: [
        { label: 'الموظفون المتأثرون', from: `${sel.length} موظفاً محدداً من أصل ${pv.matched} مطابق نشط`, to: 'الكود = Client_No من الشيت، والتليفون الصالح من الشيت' },
        { label: 'المستبعدون والمستقيلون وباقي الموظفين', from: `${pv.excluded.length} صفاً مستبعداً في المعاينة`, to: 'بلا تغيير' },
      ],
    };
    rules.requestApproval(action, () => {
      const r = applyBankCodePhone(bankRows.value, sel);
      if (r && r.ok) { toast(`تم تحديث ${r.applied} موظفاً (أكواد ${r.codes}، تليفونات ${r.phones}) وسُجل في سجل العمليات`, 1); A.bankCancel(); refresh(); }
      else { bankError.value = (r && r.error) || 'تعذر التطبيق'; refresh(); }
      return !!(r && r.ok);
    });
  },
  th: () => th(),
  addU: () => addU(),
  delU: (u) => delU(u),
  saveApp: () => saveApp(),
  fnFreeze: (on) => fnFreeze(on),
  sortFn: () => sortFn(),
  aiKeyM: () => aiKeyM(),
  voiceTtsToggle: (ev) => { try { localStorage.setItem('ins_voice_tts', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'الرد الصوتي مفعّل — المساعد هيرد صوتاً (العربي بصوت أجنبي)' : 'الرد الصوتي متوقف — الرد على الشاشة بس', 1); refresh(); },
  voiceSensitiveToggle: (ev) => { try { localStorage.setItem('ins_voice_sensitive', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'البحث الصوتي بالرقم القومي/التأميني مفعّل — انتبه: الصوت قد يُرسل لخوادم جوجل' : 'البحث الصوتي بالرقم القومي/التأميني متوقف (الأسماء والأكواد شغالة)', 1); refresh(); },
  qualityToggle: (ev) => { try { localStorage.setItem('ins_ai_quality', ev.target.checked ? '1' : '0'); } catch (e) {} toast(ev.target.checked ? 'لوحة جودة البيانات مفعّلة في التقارير المالية وصفحة صحة النظام مفعّلة في البيانات والنسخ' : 'لوحة جودة البيانات وصفحة صحة النظام متوقفتان', 1); refresh(); },
  matchConfSave: (ev) => { const v = parseFloat(ev.target.value); if (!(v > 0 && v <= 1)) { ev.target.value = matchConfVal.value; return toast('اكتب عتبة بين 0 و1 (مثال 0.95)'); } try { localStorage.setItem('ins_match_conf', String(v)); } catch (e) {} toast('تم حفظ عتبة المطابقة التلقائية', 1); refresh(); },
  waAcctSave: (ev) => {
    const raw = String(ev.target.value || '').trim();
    if (!raw) { try { localStorage.removeItem('ins_wa_acct'); } catch (e) {} toast('تم مسح رقم واتساب المحاسب — ستختار الشات بنفسك عند المشاركة', 1); refresh(); return; }
    let ok = false;
    try { ok = !!(window.amanCore && typeof window.amanCore.waIntl === 'function' && window.amanCore.waIntl(raw)); } catch (e) { ok = false; }
    if (!ok) { ev.target.value = waAcctVal.value; return toast('اكتب رقم واتساب صحيح (مثال 01xxxxxxxxx)'); }
    try { localStorage.setItem('ins_wa_acct', raw); } catch (e) {}
    toast('تم حفظ رقم واتساب المحاسب', 1); refresh();
  },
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
  cloudLogin: () => cloudConnect('login'),
  cloudSignup: () => cloudConnect('signup'),
  cloudSyncNow: () => cloudSync(true),
  cloudOff: () => cloudOff(),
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
function refresh() { ver.value++; loadBulkPreview(); loadC16Groups(); loadDupPreview(); }
defineExpose({ refresh });
</script>

<template>
  <div>
    <p class="mut">كل قسم بطاقة تعريفية، والضغط على «فتح» ينبثق شاشة إجراءاته وإعداداته. النوافذ لا تُغلق بالضغط خارجها.</p>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">الشركات والبيانات</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('building', 18)"></span> بيانات الشركات</h3>
        <p class="mut">{{ num(compCount) }} شركات · المؤمن عليهم النشطون {{ num(activeCount) }} · الاسم القانوني إيطاليانو HT للملابس الجاهزة</p>
        <div><button class="btn" @click="openCard = 'comp'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('layers', 18)"></span> المزامنة السحابية</h3>
        <p class="mut">{{ cloudOn ? 'متصلة — بياناتك واحدة بين الكمبيوتر والهاتف' : 'غير متصلة' }}</p>
        <div><button class="btn" @click="openCard = 'cloud'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('down', 18)"></span> البيانات والنسخ</h3>
        <p class="mut">{{ hasLib ? 'مكتبة المستندات والنسخ التلقائي على هذا الجهاز' : 'تتطلب نسخة سطح المكتب' }}</p>
        <div><button class="btn" @click="openCard = 'lib'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">الأجور والتأمينات</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> معدلات الاشتراك والأجور</h3>
        <p class="mut">الحد الأدنى {{ num(cfgVal.min) }} والأقصى {{ num(cfgVal.max) }} · العامل {{ cfgVal.emp }}% والشركة {{ cfgVal.er }}% · سائق أولى {{ num(jobMinsVal.driver1) }} وثانية {{ num(jobMinsVal.driver2) }}</p>
        <div><button class="btn" @click="A.openWages()">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('up', 18)"></span> قواعد يناير والرفع الجماعي</h3>
        <p class="mut">{{ transition ? num(transition.affected.length) + ' موظفًا تحت حدّه الأدنى · المستحق بعد ' + num(Math.round(transition.afterTotal)) + ' جنيهًا' : 'معاينة الانتقال والرفع الجماعي بمعاينة وتأكيد' }}</p>
        <div><button class="btn" @click="A.openWages()">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> أدوات التصحيح</h3>
        <p class="mut">تواريخ الالتحاق، الأرقام المكررة، الأكواد البنكية والتليفونات، ورفع من هم تحت الحد الحالي</p>
        <div><button class="btn" @click="openCard = 'corrections'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">الشكل والاستخدام</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('moon', 18)"></span> المظهر والتخصيص</h3>
        <p class="mut">{{ themeSummary }}</p>
        <div><button class="btn" @click="openCard = 'appearance'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('list', 18)"></span> القوائم والبدء والعرض</h3>
        <p class="mut">{{ navSummary }}</p>
        <div><button class="btn" @click="openCard = 'nav'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('list', 18)"></span> الاختصارات</h3>
        <p class="mut">اختصارات لوحة المفاتيح ولوحة التحكم</p>
        <div><button class="btn" @click="openCard = 'shortcuts'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">الطباعة والمستندات</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> الطباعة والمسح</h3>
        <p class="mut">{{ hasLib ? (pcPrinterSel || 'طابعة') + ' · ' + pcPaperSel : 'تتطلب نسخة سطح المكتب' }}</p>
        <div><button class="btn" @click="openCard = 'print'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('down', 18)"></span> مراقبة الماسح</h3>
        <p class="mut">مراقبة مجلد الماسح وجلب آخر مسح</p>
        <div><button class="btn" @click="openCard = 'scanwatch'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('file', 18)"></span> مكتبة المستندات</h3>
        <p class="mut">{{ hasLib ? 'مستندات الموظفين على هذا الجهاز بس' : 'تتطلب نسخة سطح المكتب' }}</p>
        <div><button class="btn" @click="openCard = 'lib'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">التنبيهات</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('bell', 18)"></span> التنبيهات وقواعدها</h3>
        <p class="mut">قواعد التنبيه وحالة التنبيهات الحالية</p>
        <div><button class="btn" @click="openCard = 'alertsx'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('bell', 18)"></span> التنبيهات المجدولة</h3>
        <p class="mut">تنبيهات بمواعيد ثابتة ومتابعة دورية وقواعد الموافقة</p>
        <div><button class="btn" @click="openCard = 'sched'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('form', 18)"></span> الإجازات الرسمية</h3>
        <p class="mut">قائمة الإجازات المعتمدة في الحساب</p>
        <div><button class="btn" @click="openCard = 'holidays'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">المساعد والمشاركة</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('robot', 18)"></span> المساعد الذكي</h3>
        <p class="mut">{{ aiProvLabel }} · {{ aiModelText }}</p>
        <div><button class="btn" @click="openCard = 'ai'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('mic', 18)"></span> المساعد الصوتي</h3>
        <p class="mut">{{ voiceTtsVal ? 'الرد الصوتي مفعّل' : 'الرد على الشاشة، النطق مقفول' }} · البحث بالرقم القومي {{ voiceSensVal ? 'مفعّل' : 'مقفول' }}</p>
        <div><button class="btn" @click="openCard = 'voice'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('share', 18)"></span> المشاركة عبر واتساب</h3>
        <p class="mut">{{ waAcctVal ? 'رقم المحاسب محفوظ' : 'تجهيز النصوص والملفات للإرسال واتساب' }}</p>
        <div><button class="btn" @click="openCard = 'wa'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">الحسابات والأمان</h3>
    <div class="grid k3">
      <div v-if="isAdmin" class="card">
        <h3><span v-html="icon('users', 18)"></span> المستخدمون</h3>
        <p class="mut">{{ num(users.length) }} حسابات وصلاحيات كل مستخدم</p>
        <div><button class="btn" @click="openCard = 'users'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('check', 18)"></span> الأمان والقفل</h3>
        <p class="mut">{{ lockCfg ? (lockOn ? 'القفل مفعّل' : 'القفل غير مفعّل') + ' · وضع Kiosk للعرض فقط' : 'غير متاح في هذه النسخة' }}</p>
        <div><button class="btn" @click="openCard = 'lock'">فتح</button></div>
      </div>
    </div>
    <h3 style="margin:18px 0 10px;color:var(--pri2, #F4B400)">بيانات التشغيل</h3>
    <div class="grid k3">
      <div class="card">
        <h3><span v-html="icon('form', 18)"></span> بيانات مقدم الطلب</h3>
        <p class="mut">{{ appVal.name || 'بيانات مقدم طلبات التأمينات وموظف التأمينات' }}</p>
        <div><button class="btn" @click="openCard = 'applicant'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('file', 18)"></span> ترقيم ملفات الموظفين</h3>
        <p class="mut">{{ fzVal ? 'الأرقام مثبّتة' : 'ترقيم تلقائي بتاريخ الدخول' }}</p>
        <div><button class="btn" @click="openCard = 'fileno'">فتح</button></div>
      </div>
      <div class="card">
        <h3><span v-html="icon('layers', 18)"></span> مطابقة المرتبات</h3>
        <p class="mut">مطابقة شيتات المرتبات مع بيانات أمان وعتبة الثقة</p>
        <div><button class="btn" @click="openCard = 'matching'">فتح</button></div>
      </div>
    </div>
    <div style="text-align:left;margin:10px 0 0"><button class="btn s sm noprint" @click="A.old">الشكل القديم</button></div>
    <div v-if="openCard" class="ef-ov">
      <div class="ef-box ef-wide" role="dialog" :aria-label="CARD_TITLES[openCard] || 'الإعدادات'">
        <div class="ef-h"><b style="flex:1">{{ CARD_TITLES[openCard] || 'الإعدادات' }}</b><button class="btn s sm" aria-label="إغلاق" @click="openCard = ''">✕</button></div>
        <div class="ef-b">
          <template v-if="openCard === 'comp'">
      <div class="card">
        <h3><span v-html="icon('building', 18)"></span> بيانات الشركات</h3>
        <p class="mut">الاسم القانوني: <b>إيطاليانو HT للملابس الجاهزة</b> — التسميات الداخلية للشركات للتمييز فقط، والمستندات الرسمية بالاسم القانوني.</p>
        <p>الشركات: <b>{{ num(compCount) }}</b> · المؤمن عليهم النشطون: <b>{{ num(activeCount) }}</b></p>
        <div style="display:flex;gap:8px"><button class="btn" @click="A.goComp"><span v-html="icon('building', 15)"></span> إدارة الشركات</button></div>
      </div>
          </template>
          <template v-if="openCard === 'cloud'">
      <div class="card">
        <h3><span v-html="icon('layers', 18)"></span> المزامنة السحابية (Supabase)</h3>
        <p class="mut">تجعل بياناتك واحدة بين الكمبيوتر والهاتف. تعمل في نسخة سطح المكتب ونسخة الهاتف (وليس داخل صفحة Claude). المستندات المرفوعة لا تُزامَن.</p>
        <div id="cl_stat" v-html="cloudStatHtml"></div>
        <label class="mut">رابط المشروع (Project URL)</label><input id="cl_url" placeholder="https://xxxx.supabase.co" :value="cloudVal.url || ''" :disabled="cloudOn">
        <label class="mut">المفتاح العام (anon public key)</label><input id="cl_key" :value="cloudVal.key || ''" :disabled="cloudOn">
        <template v-if="cloudOn">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" @click="A.cloudSyncNow"><span v-html="icon('refresh', 15)"></span> مزامنة الآن</button><button class="btn s d" @click="A.cloudOff">قطع الاتصال</button></div>
        </template>
        <template v-else>
          <label class="mut">البريد الإلكتروني</label><input id="cl_em" type="email">
          <label class="mut">كلمة سر الحساب السحابي</label><input id="cl_pw" type="password">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" @click="A.cloudLogin">دخول</button><button class="btn s" @click="A.cloudSignup">إنشاء حساب سحابي</button></div>
        </template>
      </div>
          </template>
          <template v-if="openCard === 'lib'">
      <div v-if="hasLib" class="card" id="libcard" style="grid-column:1/-1">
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
      <div v-if="!hasLib" class="card"><p class="mut">مكتبة المستندات والنسخ التلقائي تتطلب نسخة سطح المكتب.</p></div>
          </template>
          <template v-if="openCard === 'wages'">
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> معدلات الاشتراك والأجور</h3>
        <label class="mut">حصة العامل %</label><input type="number" step="0.01" id="s_emp" :value="cfgVal.emp">
        <label class="mut">حصة صاحب العمل %</label><input type="number" step="0.01" id="s_er" :value="cfgVal.er">
        <label class="mut">الحد الأدنى للأجر التأميني</label><input type="number" step="0.01" id="s_min" :value="cfgVal.min">
        <label class="mut">الحد الأقصى للأجر التأميني</label><input type="number" step="0.01" id="s_max" :value="cfgVal.max">
        <p class="mut">الحقول دي هي القاعدة السارية اليوم. زرار الحفظ بيصحح خطأ في القاعدة الحالية فقط، ومش بيغيّر حساب الشهور اللي فاتت.</p>
        <button class="btn" @click="A.saveCfg"><span v-html="icon('check', 15)"></span> تصحيح القاعدة الحالية</button>
        <div style="margin-top:14px;border-top:1px solid var(--bd);padding-top:12px">
          <h4 style="margin:0 0 8px">قواعد الاشتراك المؤرخة</h4>
          <div style="overflow:auto">
            <table style="width:100%;border-collapse:collapse;font-size:13px">
              <thead><tr><th>من</th><th>إلى</th><th>الأدنى</th><th>الأقصى</th><th>عامل</th><th>شركة</th><th>المصدر</th></tr></thead>
              <tbody><tr v-for="r in datedRules" :key="r.id">
                <td>{{ r.from === '2000-01-01' ? 'قبل 2027' : dmy(r.from) }}</td><td>{{ r.to ? dmy(r.to) : 'مفتوحة' }}</td>
                <td>{{ num(r.min) }}</td><td>{{ num(r.max) }}</td><td>{{ r.emp }}%</td><td>{{ r.er }}%</td><td>{{ r.source || '—' }}</td>
              </tr></tbody>
            </table>
          </div>
          <p class="mut">ديسمبر 2026 وما قبله: 2,700 / 16,700 / 11% / 18.75%. من يناير 2027: 3,200 / 19,300 / 11.5% / 19.25%. تغيير يناير لا يعيد حساب ديسمبر.</p>
          <h4 style="margin:12px 0 6px">الحد الأدنى حسب الوظيفة (أجر اشتراك، والشامل ×1.3)</h4>
          <p class="mut">سائق درجة أولى وسائق درجة ثانية بس لهم حد أعلى، والباقي على الحد الأدنى العام {{ num(nextRule ? nextRule.min : 3200) }}. الحدود دي من {{ nextRule ? dmy(nextRule.from) : '01/01/2027' }} وديسمبر لا يتغير.</p>
          <div class="grid k3" style="gap:10px">
            <div><label class="mut">سائق درجة أولى — أجر اشتراك (الشامل {{ num(janTotalOf(+driverForm.driver1 || 0)) }})</label><input type="number" step="1" v-model.number="driverForm.driver1"></div>
            <div><label class="mut">سائق درجة ثانية — أجر اشتراك (الشامل {{ num(janTotalOf(+driverForm.driver2 || 0)) }})</label><input type="number" step="1" v-model.number="driverForm.driver2"></div>
            <div><label class="mut">باقي الوظائف</label><input type="number" :value="nextRule ? nextRule.min : 3200" disabled></div>
          </div>
          <div style="margin-top:8px"><button class="btn s" @click="A.saveDriverMins">حفظ حدود السائقين</button></div>
          <div v-if="transition && nextRule" class="mut" style="margin:8px 0">
            <b>معاينة انتقال {{ dmy(nextRule.from) }}:</b>
            المتأثرون تحت الحد الأدنى الجديد {{ num(transition.affected.length) }} موظفًا ·
            المستحق قبل {{ num(Math.round(transition.beforeTotal)) }} جنيهًا ·
            بعد {{ num(Math.round(transition.afterTotal)) }} جنيهًا ·
            الفرق الشهري {{ num(Math.round(transition.diff)) }} جنيهًا.
            <p>مش لازم تعدّل حد يدوي: لو ما ضغطتش الزر، الأجر المسجل يفضل زي ما هو واشتراك يناير يتحسب على الحد الأدنى الجديد تلقائيًا. الزر ده بس بيخلي الأجر المسجل نفسه حدّه الأدنى حسب وظيفته (السائق بدرجته أعلى) من {{ dmy(nextRule.from) }}، أو أجره المخصص لو علّمته وكتبته.</p>
            <div v-if="transition.affected.length">
              <input type="search" v-model="janQuery" placeholder="ابحث في المتأثرين بالاسم" style="width:100%;margin:6px 0">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0">
                <span>المحدد: <b>{{ num(janSelected.length) }} من {{ num(transition.affected.length) }}</b></span>
                <button class="btn s" @click="janOff = []">تحديد الكل</button>
                <button class="btn s" @click="janOff = transition.affected.map((x) => x.e.id)">إلغاء تحديد الكل</button>
              </div>
              <div style="max-height:320px;overflow:auto;border:1px solid var(--bd)">
                <div v-for="x in janShown" :key="x.e.id" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid var(--bd)">
                  <input type="checkbox" :checked="!janOff.includes(x.e.id)" @change="A.janToggle(x.e.id, $event.target.checked)">
                  <span>{{ x.e.name }}<span v-if="x.e.job" class="mut"> — {{ x.e.job }}</span><span v-if="compName(x.e.cid)" class="mut"> · {{ compName(x.e.cid) }}</span></span>
                  <span style="margin-inline-start:auto">الحالي {{ num(x.after.rawWage) }} ← الجديد {{ num(janCustom[x.e.id] && +janCustom[x.e.id].wage ? +janCustom[x.e.id].wage : x.targetMin) }} · الشامل {{ num(janTotalOf(x.after.rawWage)) }} ← {{ num(janTotalOf(janCustom[x.e.id] && +janCustom[x.e.id].wage ? +janCustom[x.e.id].wage : x.targetMin)) }} · فرق الاشتراك {{ num(Math.round(x.diff)) }} جنيهًا</span>
                  <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" style="width:auto" :checked="!!janCustom[x.e.id]" @change="A.janCustomToggle(x.e.id, $event.target.checked)"> هيزيد عن الحد الأدنى</label>
                  <input v-if="janCustom[x.e.id]" type="number" step="1" style="width:130px" :placeholder="'أجره فوق ' + num(x.targetMin)" :value="janCustom[x.e.id].wage" @input="A.janCustomWage(x.e.id, $event.target.value)">
                </div>
                <div v-if="!janShown.length" style="padding:8px">لا أسماء مطابقة للبحث.</div>
              </div>
              <label class="mut" style="display:block;margin-top:8px">لتنفيذ الرفع اكتب «تأكيد»</label>
              <input type="text" v-model="janConfirm" placeholder="تأكيد">
              <div style="margin-top:8px">
                <button class="btn" style="white-space:normal;height:auto;max-width:100%;line-height:1.6" :disabled="!janSelected.length" @click="A.janRaise">رفع كل من تحت حدّه الأدنى (حسب الوظيفة) من {{ dmy(nextRule.from) }} دفعة واحدة ({{ num(janSelected.length) }})</button>
              </div>
              <p>التنفيذ بينشئ فترة أجر جديدة من {{ dmy(nextRule.from) }} تحديدًا حتى لو نفذته قبلها أو بعدها، ويقفل الفترة السابقة قبلها بيوم. المستقيلون ومن هم عند الحد أو فوقه مش هيتأثروا، وديسمبر مش هيتغير.</p>
            </div>
          </div>
          <h4 style="margin:12px 0 6px">إضافة قاعدة مستقبلية أو تصحيح قاعدة</h4>
          <label class="mut">تاريخ السريان</label><input type="date" v-model="datedForm.from">
          <label class="mut">الحد الأدنى</label><input type="number" step="0.01" v-model.number="datedForm.min">
          <label class="mut">الحد الأقصى</label><input type="number" step="0.01" v-model.number="datedForm.max">
          <label class="mut">حصة العامل %</label><input type="number" step="0.01" v-model.number="datedForm.emp">
          <label class="mut">حصة الشركة %</label><input type="number" step="0.01" v-model.number="datedForm.er">
          <label class="mut">المصدر</label><input type="text" v-model="datedForm.source" placeholder="مثال: منشور الهيئة">
          <label class="mut">القاعدة المراد تصحيح خطأ فيها</label>
          <select v-model="datedCorrectId"><option value="">آخر قاعدة</option><option v-for="r in datedRules" :key="r.id" :value="r.id">من {{ dmy(r.from) }} إلى {{ r.to ? dmy(r.to) : 'مفتوحة' }}</option></select>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <button class="btn" @click="A.datedAdd">إضافة قاعدة بتاريخ سريان</button>
            <button class="btn s" @click="A.datedCorrect">تصحيح القاعدة المختارة</button>
            <button class="btn s" @click="A.datedImportPayroll">استيراد أجور تاريخية من كشوف المرتبات</button>
          </div>
          <p v-if="datedError" class="mut" style="color:var(--bad)">{{ datedError }}</p>
        </div>
      </div>
          </template>
          <template v-if="openCard === 'corrections'">
      <div class="card">
        <h3><span v-html="icon('sliders', 18)"></span> أدوات التصحيح</h3>
        <div style="margin-top:12px;border-top:1px solid var(--bd);padding-top:12px">
          <h4 style="margin:0 0 6px">رفع أجور من هم تحت الحد الأدنى</h4>
          <p class="mut">الحد الأدنى الحالي (المحفوظ): <b>{{ num(bulkMin) }}</b> · الموظفون النشطون اللي أجرهم المخزّن أقل منه: <b>{{ num(bulkCount) }}</b> موظف.</p>
          <p class="mut">الزرار ده بيرفع أجرهم المخزّن للحد الأدنى دفعة واحدة — المستقيلون ومن هم عند الحد الأدنى أو فوقه مش هيتأثروا. التنفيذ بيعرض معاينة وبيحتاج تأكيد بكتابة كلمة «تأكيد».</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn" :disabled="!bulkCount" @click="A.bulkRaise"><span v-html="icon('up', 15)"></span> رفع الكل للحد الأدنى ({{ num(bulkCount) }})</button>
          </div>
          <p v-if="bulkError" class="mut" style="color:var(--bad)">{{ bulkError }}</p>
        </div>
        <div style="margin-top:12px;border-top:1px solid var(--bd);padding-top:12px">
          <h4 style="margin:0 0 6px">تصحيح جماعي لتواريخ الالتحاق في آخر الشهر (C16)</h4>
          <p class="mut">تواريخ الالتحاق اللي واقعة في آخر يوم من الشهر غالباً غلط — المفروض أول الشهر التالي. المجموعات هنا محسوبة من الموظفين على طول، مش محتاجة تشغّل لوحة جودة البيانات. اختر مجموعة وعاين القائمة كاملة قبل التصحيح؛ تقدر تلغي علامة أي اسم مش محتاج تصحيح. التنفيذ بيعرض معاينة وبيحتاج تأكيد بكتابة كلمة «تأكيد».</p>
          <div v-if="!c16Groups.length" class="mut">لا توجد تواريخ التحاق في آخر الشهر حالياً.</div>
          <div v-for="g in c16Groups" :key="g.key" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
            <span>{{ g.company }} — {{ dmy(g.from) }} ← {{ dmy(g.to) }} ({{ num(g.count) }} موظفاً: {{ num(g.active) }} نشط، {{ num(g.resigned) }} مستقيل)</span>
            <button class="btn s" @click="A.c16Open(g)">معاينة وتصحيح جماعي</button>
          </div>
          <div v-if="c16Pending" style="margin-top:12px">
            <h4 style="margin:0 0 6px">معاينة التصحيح الجماعي — {{ c16Preview ? c16Preview.title : '…' }}</h4>
            <p v-if="c16Preview" class="mut">{{ c16Preview.summary }}</p>
            <p class="mut">علّم أو ألغِ علامة أي اسم — التصحيح يشمل المحددين فقط.</p>
            <div v-if="c16Preview" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0">
              <span class="mut">المحدد: <b>{{ num(c16Selected.length) }} من {{ num(c16Preview.changes.length) }}</b></span>
              <button class="btn s" @click="A.c16SelectAll">تحديد الكل</button>
              <button class="btn s" @click="A.c16DeselectAll">إلغاء تحديد الكل</button>
            </div>
            <div v-if="c16Preview" style="max-height:300px;overflow:auto;border:1px solid var(--bd)">
              <label v-for="ch in c16Preview.changes" :key="ch.empId" style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid var(--bd)">
                <input type="checkbox" :value="ch.empId" v-model="c16Selected">
                <span>{{ ch.label }}</span>
                <span class="mut" style="margin-inline-start:auto">{{ dmyOr(ch.from) }} ← {{ dmyOr(ch.to) }}</span>
              </label>
            </div>
            <div style="display:flex;gap:8px;margin-top:12px">
              <button v-if="c16Preview" class="btn" :disabled="!c16Selected.length" @click="A.c16Confirm">تأكيد التطبيق</button>
              <button class="btn s" @click="A.c16Cancel">إلغاء</button>
            </div>
            <p v-if="c16Error" class="mut" style="color:var(--bad)">{{ c16Error }}</p>
          </div>
        </div>
        <div style="margin-top:12px;border-top:1px solid var(--bd);padding-top:12px">
          <h4 style="margin:0 0 6px">تصحيح جماعي لأرقام الاستقالة المكررة</h4>
          <p class="mut">موظفون نشطون رقم طلب استقالتهم هو نفسه رقم طلب التحاقهم — غلطة نسخ قديمة، وطلب الاستقالة نفسه غير حقيقي. المستقيلون لا يتأثرون. عاين القائمة كاملة قبل التصحيح؛ تقدر تلغي علامة أي اسم مش محتاج تصحيح. التنفيذ بيعرض معاينة وبيحتاج تأكيد بكتابة كلمة «تأكيد».</p>
          <div v-if="!dupCount" class="mut">لا يوجد موظفون نشطون برقم استقالة مكرر حالياً.</div>
          <div v-else style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
            <span>{{ num(dupCount) }} موظفاً نشطاً رقم طلب استقالتهم هو نفسه رقم طلب التحاقهم</span>
            <button class="btn s" @click="A.dupOpen">معاينة وتصحيح جماعي</button>
          </div>
          <div v-if="dupPending" style="margin-top:12px">
            <h4 style="margin:0 0 6px">معاينة التصحيح الجماعي — {{ dupPreview ? dupPreview.title : '…' }}</h4>
            <p v-if="dupPreview" class="mut">{{ dupPreview.summary }}</p>
            <p class="mut">علّم أو ألغِ علامة أي اسم — التصحيح يشمل المحددين فقط.</p>
            <div v-if="dupPreview" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0">
              <span class="mut">المحدد: <b>{{ num(dupSelected.length) }} من {{ num(dupPreview.changes.length) }}</b></span>
              <button class="btn s" @click="A.dupSelectAll">تحديد الكل</button>
              <button class="btn s" @click="A.dupDeselectAll">إلغاء تحديد الكل</button>
            </div>
            <div v-if="dupPreview" style="max-height:300px;overflow:auto;border:1px solid var(--bd)">
              <label v-for="ch in dupPreview.changes" :key="ch.empId" style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid var(--bd)">
                <input type="checkbox" :value="ch.empId" v-model="dupSelected">
                <span>{{ ch.label }}</span>
                <span class="mut" style="margin-inline-start:auto">{{ dmyOr(ch.from) }} ← {{ dmyOr(ch.to) }}</span>
              </label>
            </div>
            <div style="display:flex;gap:8px;margin-top:12px">
              <button v-if="dupPreview" class="btn" :disabled="!dupSelected.length" @click="A.dupConfirm">تأكيد التطبيق</button>
              <button class="btn s" @click="A.dupCancel">إلغاء</button>
            </div>
            <p v-if="dupError" class="mut" style="color:var(--bad)">{{ dupError }}</p>
          </div>
        </div>
        <div style="margin-top:12px;border-top:1px solid var(--bd);padding-top:12px">
          <h4 style="margin:0 0 6px">تحديث الأكواد البنكية والتليفونات من ملف المطابقة</h4>
          <p class="mut">ارفع ملف إكسل نتيجة المطابقة (صفحة «مطابقون»): المطابقة بالرقم القومي مع الموظفين النشطين فقط، الكود البنكي Client_No يوضع في كود الموظف، ورقم التليفون الصالح يُضاف. المستقيلون وغير الموجودين والمكررات والأكواد المتصادمة مستبعدة وتظهر في المعاينة بأسبابها. التنفيذ يحتاج تأكيد بكتابة كلمة «تأكيد».</p>
          <label class="btn s" style="display:inline-block;cursor:pointer">
            {{ bankBusy ? 'جارٍ قراءة الملف…' : 'اختر ملف المطابقة (Excel)' }}
            <input type="file" accept=".xlsx,.xls" style="display:none" :disabled="bankBusy" @change="A.bankFile">
          </label>
          <span v-if="bankFileName" class="mut" style="margin-inline-start:8px">{{ bankFileName }}</span>
          <div v-if="bankPreview" style="margin-top:12px">
            <h4 style="margin:0 0 6px">معاينة التحديث — {{ bankPreview.title }}</h4>
            <p class="mut">{{ bankPreview.summary }}</p>
            <p class="mut">علّم أو ألغِ علامة أي اسم — التحديث يشمل المحددين فقط.</p>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0">
              <span class="mut">المحدد: <b>{{ num(bankSelected.length) }} من {{ num(bankPreview.count) }}</b> سيتحدّث فعلياً · مطابقون نشطون: {{ num(bankPreview.matched) }} · مستبعدون: {{ num(bankPreview.excluded.length) }}</span>
              <button class="btn s" @click="A.bankSelectAll">تحديد الكل</button>
              <button class="btn s" @click="A.bankDeselectAll">إلغاء تحديد الكل</button>
            </div>
            <div style="max-height:340px;overflow:auto;border:1px solid var(--bd)">
              <label v-for="ch in bankPreview.changes" :key="ch.empId" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid var(--bd)">
                <input type="checkbox" :value="ch.empId" v-model="bankSelected" :disabled="!ch.codeChanged && !ch.phoneChanged">
                <span>{{ ch.name }}</span>
                <span class="mut">الكود: {{ ch.oldCode || 'فارغ' }} ← {{ ch.newCode }}</span>
                <span class="mut">التليفون: {{ ch.oldPhone || 'فارغ' }} ← {{ ch.newPhone || 'فارغ' }}</span>
                <span v-if="ch.phoneNote" class="mut" style="color:var(--bad)">{{ ch.phoneNote }}</span>
              </label>
            </div>
            <div v-if="bankPreview.excluded.length" style="margin-top:10px">
              <h4 style="margin:0 0 6px">المستبعدون ({{ num(bankPreview.excluded.length) }}) — لن يتغيروا</h4>
              <div style="max-height:220px;overflow:auto;border:1px solid var(--bd)">
                <div v-for="(x, i) in bankPreview.excluded" :key="i" style="display:flex;gap:8px;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid var(--bd)">
                  <span>{{ x.name }}</span>
                  <span class="mut">{{ x.reason }}</span>
                </div>
              </div>
            </div>
            <div style="display:flex;gap:8px;margin-top:12px">
              <button class="btn" :disabled="!bankSelected.length" @click="A.bankConfirm">تأكيد التطبيق</button>
              <button class="btn s" @click="A.bankCancel">إلغاء</button>
            </div>
          </div>
          <p v-if="bankError" class="mut" style="color:var(--bad)">{{ bankError }}</p>
        </div>
      </div>
          </template>
          <template v-if="openCard === 'appearance'">
      <SettingsExtra part="appearance" />
      <div class="card">
        <h3><span v-html="icon('moon', 18)"></span> المظهر</h3>
        <p class="mut">بدّل بين الوضع الفاتح والليلي من الزر أعلى الشاشة. اختصار البحث السريع: Ctrl + K</p>
        <button class="btn s" @click="A.th"><span v-html="icon('moon', 15)"></span> تبديل المظهر</button>
      </div>
          </template>
          <template v-if="openCard === 'nav'">
      <SettingsExtra part="nav" />
          </template>
          <template v-if="openCard === 'shortcuts'">
      <SettingsExtra part="shortcuts" />
          </template>
          <template v-if="openCard === 'print'">
      <div v-if="hasLib" class="card" id="pccard" style="grid-column:1/-1">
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
      <div v-if="!hasLib" class="card"><p class="mut">إعدادات الطباعة والمسح تتطلب نسخة سطح المكتب.</p></div>
          </template>
          <template v-if="openCard === 'scanwatch'">
      <SettingsExtra part="scanwatch" />
          </template>
          <template v-if="openCard === 'alertsx'">
      <SettingsExtra part="alerts" />
          </template>
          <template v-if="openCard === 'sched'">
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
          </template>
          <template v-if="openCard === 'holidays'">
      <SettingsExtra part="holidays" />
          </template>
          <template v-if="openCard === 'ai'">
      <div class="card">
        <h3><span v-html="icon('robot', 18)"></span> المساعد الذكي</h3>
        <p class="mut">مصدر الذكاء الاصطناعي والنموذج والمفاتيح — تُدار من هنا، وتُحفظ على هذا الجهاز فقط.</p>
        <p>المصدر: <b>{{ aiProvLabel }}</b> · النموذج: <b>{{ aiModelText }}</b></p>
        <p v-if="aiExtraSet" class="mut">تعليمات إضافية للمساعد: مكتوبة — تُلحق بكل سؤال.</p>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="qualityOnVal" @change="A.qualityToggle"> تفعيل لوحة جودة البيانات في التقارير المالية وصفحة صحة النظام في البيانات والنسخ (ins_ai_quality)</label>
        <div style="display:flex;gap:8px"><button class="btn" @click="A.aiKeyM"><span v-html="icon('sliders', 15)"></span> إعداد الذكاء الاصطناعي</button></div>
      </div>
          </template>
          <template v-if="openCard === 'voice'">
      <div class="card">
        <h3><span v-html="icon('mic', 18)"></span> المساعد الصوتي</h3>
        <p class="mut">بحث صوتي وإملاء صوتي على أندرويد (من مربع البحث وفي استمارة إضافة الموظف). الرد يظهر على الشاشة؛ النطق الصوتي اختياري ومقفول افتراضياً لأن العربية تُنطق بلكنة أجنبية.</p>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="voiceTtsVal" @change="A.voiceTtsToggle"> الرد الصوتي (نطق الإجابات) — مقفول افتراضياً (ins_voice_tts)</label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="voiceSensVal" @change="A.voiceSensitiveToggle"> السماح بالبحث الصوتي بالرقم القومي والرقم التأميني — مقفول افتراضياً (ins_voice_sensitive)؛ الصوت قد يُرسل إلى خوادم جوجل عند توفر الإنترنت</label>
      </div>
          </template>
          <template v-if="openCard === 'wa'">
      <div class="card">
        <h3><span v-html="icon('share', 18)"></span> المشاركة عبر واتساب</h3>
        <p class="mut">من قائمة «طباعة / تصدير» في أي شاشة اختر «مشاركة»: على أندرويد تفتح ورقة مشاركة النظام (تختار واتساب ثم الشخص من داخل واتساب)، وعلى الديسكتوب يُحفظ الملف ثم يُفتح واتساب ويب. لا إرسال تلقائي أبداً.</p>
        <label class="mut">رقم واتساب المحاسب (اختياري — ins_wa_acct)</label>
        <input type="tel" dir="ltr" placeholder="01xxxxxxxxx" :value="waAcctVal" @change="A.waAcctSave">
        <p v-if="waAcctVal" class="mut">الرقم المحفوظ: <bdi dir="ltr">{{ waAcctVal }}</bdi> — يُفتح شاته مباشرة عند المشاركة من الديسكتوب، وإلا تختار الشات بنفسك.</p>
      </div>
          </template>
          <template v-if="openCard === 'users'">
      <div v-if="isAdmin" class="card">
        <h3><span v-html="icon('users', 18)"></span> المستخدمون</h3>
        <div class="tw"><table><tr><th>الاسم</th><th>المستخدم</th><th>الصلاحية</th><th></th></tr><tr v-for="u in users" :key="u.u"><td>{{ u.name }}</td><td>{{ u.u }}</td><td><span class="tag" :class="u.role === 'مدير' ? 'a' : 'i'">{{ u.role }}</span></td><td><button v-if="u.u !== selfU" class="btn s ibt d" title="حذف" @click="A.delU(u.u)"><span v-html="icon('trash', 15)"></span></button></td></tr></table></div>
        <div class="row" style="display:flex;margin-top:12px"><button class="btn" @click="A.addU"><span v-html="icon('uplus', 15)"></span> إضافة مستخدم</button></div>
      </div>
          </template>
          <template v-if="openCard === 'lock'">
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
      <div v-if="!lockCfg" class="card"><p class="mut">الأمان والقفل غير متاح في هذه النسخة.</p></div>
          </template>
          <template v-if="openCard === 'applicant'">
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
          </template>
          <template v-if="openCard === 'fileno'">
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
          </template>
          <template v-if="openCard === 'matching'">
      <div class="card">
        <h3><span v-html="icon('layers', 18)"></span> مطابقة المرتبات</h3>
        <p class="mut">درجات الثقة: 1.00 رقم قومي · 0.95 كود · 0.70 اسم + شركة (مراجعة، مقبول افتراضياً) · أقل من 0.70 اسم فقط (مراجعة إجبارية). ما دون العتبة يُحال لطابور المراجعة في شاشة المطابقة، وكل قرار يُسجَّل في سجل التدقيق.</p>
        <label class="mut">عتبة التلقائي (ins_match_conf) — تلقائي ≥ هذه القيمة</label>
        <input type="number" step="0.05" min="0.05" max="1" :value="matchConfVal" @change="A.matchConfSave">
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" style="width:auto" :checked="reviewOnVal" @change="A.reviewToggle"> تفعيل طابور مراجعة المطابقة (ins_sync_review)</label>
      </div>
          </template>
        </div>
        <div class="ef-f2"><button class="btn s" @click="openCard = ''">إغلاق</button></div>
      </div>
    </div>
  <Addons section="set" />
  </div>
</template>
