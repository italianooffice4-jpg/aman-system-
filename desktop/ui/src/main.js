// نقطة الدخول: تُعرّف window.AmanUI التي يستخدمها src/merge/aman-v13-ui.js
import { createApp, defineComponent, h, markRaw, nextTick, ref } from 'vue';
import PrimeVue from 'primevue/config';
import { createPinia, setActivePinia } from 'pinia';
import { Plum } from './core/theme.js';
import EmpPage from './EmpPage.vue';
import DashPage from './DashPage.vue';
import SettingsExtra from './SettingsExtra.vue';
import CompPage from './CompPage.vue';
import ReqPage from './ReqPage.vue';
import FinPage from './FinPage.vue';
import LogPage from './LogPage.vue';
import CarsPage from './CarsPage.vue';
import AsstPage from './AsstPage.vue';
import SetPage from './SetPage.vue';
import FrmPage from './FrmPage.vue';
import RecPage from './RecPage.vue';
import NosiPage from './NosiPage.vue';
import AbsPage from './AbsPage.vue';
import ListsPage from './ListsPage.vue';
import InspPage from './InspPage.vue';
import FormsPage from './FormsPage.vue';
import GlobalHost from './GlobalHost.vue';
import { installAll } from './core/install.js';
import { host } from './core/host.js';
import * as store from './core/store.js';
import * as prefs from './core/prefs.js';
import * as notify from './core/notify.js';
import * as search from './core/search.js';
import * as incoming from './core/incoming.js';
import * as shortcuts from './core/shortcuts.js';
import * as gridnav from './core/gridnav.js';
import * as formnav from './core/formnav.js';
import * as customShortcuts from './core/custom-shortcuts.js';
import * as stores from './core/stores.js';
import { initNosiGlobal } from './core/nosi.js';
import { installLists } from './core/lists.js';
import './style.css';

// تهيئة Plum مولَّدة من design-assets/theme-tokens.css (المصدر الواحد) —
// انظر core/theme.js؛ لا تعرّف مقياساً يدوياً هنا (الموجة 3 §5.1).

const ar = {
  emptyMessage: 'لا توجد نتائج',
  emptyFilterMessage: 'لا توجد نتائج',
  search: 'بحث', clear: 'مسح', apply: 'تطبيق', cancel: 'إلغاء',
  aria: { navigation: 'التنقل', previousPageLabel: 'الصفحة السابقة', nextPageLabel: 'الصفحة التالية', firstPageLabel: 'الصفحة الأولى', lastPageLabel: 'الصفحة الأخيرة', rowsPerPageLabel: 'عدد الصفوف' }
};

let app = null, vm = null, curFail = '';

// مثيل Pinia واحد على مستوى الوحدة يشارك مخازن حالة الواجهة بين تطبيق
// الصفحة والتطبيق العام (الموجة 3 §6.1 — حالة واجهة فقط، لا بيانات).
const pinia = createPinia();
setActivePinia(pinia);

// التطبيق الدائم (إصلاح الفراغ عند كل تنقلة): تطبيق Vue واحد يُركَّب مرة واحدة
// عند أول صفحة، والتنقل يبدّل المكوّن داخله — بلا createApp جديد وبلا تثبيت
// PrimeVue والثيم من جديد عند كل تنقلة، وبلا إفراغ #view قبل جاهزية الجديد.
// (قبل هذا الإصلاح: كل تنقلة كانت تنشئ تطبيقاً جديداً كاملاً بعد إفراغ العرض
// وعرض «جارٍ تحميل...»، فتظهر شاشة فاضية ~ثانية.)
const PAGES = { dash: DashPage, emp: EmpPage, comp: CompPage, req: ReqPage, fin: FinPage, log: LogPage, cars: CarsPage, asst: AsstPage, set: SetPage, frm: FrmPage, rec: RecPage, nosi: NosiPage, abs: AbsPage, lists: ListsPage, insp: InspPage, forms: FormsPage };
const FAIL = { dash: 'amanDashFail', emp: 'amanUIFail', comp: 'amanCompFail', req: 'amanReqFail', fin: 'amanFinFail', log: 'amanLogFail', cars: 'amanCarsFail', asst: 'amanAsstFail', set: 'amanSetFail', frm: 'amanFrmFail', rec: 'amanRecFail', nosi: 'amanNosiFail', abs: 'amanAbsFail', lists: 'amanListsFail', insp: 'amanInspFail', forms: 'amanFormsFail' };
// معرّفات صناديق التركيب لكل صفحة (نفس شكل التركيب القديم): الاختبارات
// والكود القديم يبحث عن #vue-<page>؛ التطبيق الدائم يرسم الصفحة داخل صندوقها.
const PAGE_IDS = { dash: 'vue-dash', emp: 'vue-emp', comp: 'vue-comp', req: 'vue-req', fin: 'vue-fin', log: 'vue-log', cars: 'vue-cars', asst: 'vue-asst', set: 'vue-set', frm: 'vue-frm', rec: 'vue-rec', nosi: 'vue-nosi', abs: 'vue-abs', lists: 'vue-lists', insp: 'vue-insp', forms: 'vue-forms' };
const pageRef = ref(null);
const currentPage = ref(null);
const AmanShell = defineComponent({
  setup(_, { expose }) {
    expose({ refresh: () => { const p = pageRef.value; if (p && typeof p.refresh === 'function') p.refresh(); } });
    return () => { const c = currentPage.value; return c ? h('div', { id: PAGE_IDS[c.key] }, [h(c.comp, { ref: pageRef })]) : h('div'); };
  }
});

// بطاقات الإعدادات الملحقة بالصفحة القديمة (SettingsExtra في #vue-set):
// تطبيق صغير مستقل عن التطبيق الدائم — يُركَّب داخل صفحة الإعدادات القديمة
// ويُفكّ عند مغادرتها. (قبل التطبيق الدائم كان يشارك متغير التطبيق الواحد.)
let cardsApp = null;
function unmountCards() {
  if (cardsApp) { try { cardsApp.unmount(); } catch (e) {} }
  cardsApp = null;
}

function unmount() {
  if (app) { try { app.unmount(); } catch (e) {} }
  app = null; vm = null; curFail = ''; currentPage.value = null; pageRef.value = null;
  unmountCards();
}

// بعد كل تبديل صفحة تُعاد مزامنة الصفحة المعروضة مع العموميات (مثل flt)
// لأن التطبيق الدائم لا يعيد التركيب — وإلا بقيت مرشحات قديمة (phase4 #59).
function refreshShown() { nextTick(() => { try { if (vm && vm.refresh) vm.refresh(); } catch (e) {} }); }

// تركيب التطبيق الدائم (أول مرة) أو تبديل الصفحة داخله (بعدها).
// عند أي خطأ وقت العرض يُستدعى معالج الرجوع للشكل القديم الخاص بالصفحة الحالية.
function mountRoot(page, el) {
  const comp = PAGES[page];
  if (!comp) throw new Error('صفحة Vue غير معروفة: ' + page);
  if (app) { showPage(page); return; }
  unmountCards();
  curFail = FAIL[page];
  currentPage.value = { comp: markRaw(comp), key: page };
  const me = app = createApp(AmanShell);
  // v15.6: الرجوع للشكل القديم يكون فقط لخطأ في الرسم/التركيب. خطأ داخل ضغطة زر (أو تطبيق حلّ محله غيره) لا يُسقط الصفحة كلها.
  app.config.errorHandler = (err, inst, info) => {
    console.error('[AmanUI]', info, err);
    if (me !== app) return;
    if (/event handler/i.test(String(info))) { try { toast('تعذر تنفيذ الإجراء: ' + ((err && err.message) || err)); } catch (e) { /* لا شيء */ } return; }
    if (typeof window[curFail] === 'function') window[curFail]();
  };
  app.use(PrimeVue, { theme: { preset: Plum, options: { darkModeSelector: '[data-theme="dark"]' } }, locale: ar, license: __PRIMEUI_LICENSE_KEY__ || undefined });
  app.use(pinia);
  vm = app.mount(el);
  refreshShown();
}

// تبديل الصفحة داخل التطبيق الدائم؛ إن لم يكن مركَّباً بعد يُركَّب في #view.
function showPage(page) {
  const comp = PAGES[page];
  if (!comp) throw new Error('صفحة Vue غير معروفة: ' + page);
  if (!app) { const el = document.getElementById('view'); if (!el) throw new Error('لا يوجد #view'); mountRoot(page, el); return; }
  unmountCards();
  curFail = FAIL[page];
  currentPage.value = { comp: markRaw(comp), key: page };
  refreshShown();
}
const mountEmp = (el) => mountRoot('emp', el);
const mountDash = (el) => mountRoot('dash', el);
// المرحلة 4 (13): الشركات، طلبات الدخول، التقارير المالية، السجل. معالج الفشل لكل صفحة يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountComp = (el) => mountRoot('comp', el);
const mountReq = (el) => mountRoot('req', el);
const mountFin = (el) => mountRoot('fin', el);
const mountLog = (el) => mountRoot('log', el);
// الموجة 3، PR 3-1: تراخيص السيارات (أول شاشة جديدة). معالج الفشل يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountCars = (el) => mountRoot('cars', el);
// الموجة 3، PR 3-2: المساعد الشخصي (واجهة فقط — منطق المحادثة خارج Vue). معالج الفشل يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountAsst = (el) => mountRoot('asst', el);
// الموجة 3، PR 3-3: الإعدادات كاملة (واجهة فقط — منطق المصادقة والقفل خارج Vue تماماً). معالج الفشل amanSetFail يولّده aman-v13-ui.js (انظر هناك)
const mountSet = (el) => mountRoot('set', el);
// الموجة 3، PR 3-4: استمارات التأمينات (عرض وطباعة فقط — منطق الطباعة frmPrint/fmDoc خارج Vue تماماً). معالج الفشل amanFrmFail يولّده aman-v13-ui.js (انظر هناك)
const mountFrm = (el) => mountRoot('frm', el);
// الموجة 3، PR 3-5: مطابقة كشوف المرتبات (عرض فقط — محرك المطابقة reconAll + TT/GOOD + TOL خارج Vue تماماً). معالج الفشل amanRecFail يولّده aman-v13-ui.js (انظر هناك)
const mountRec = (el) => mountRoot('rec', el);
// رسايل الهيئة (NOSI): شاشة Vue فقط بلا شكل قديم — تُسجَّل هنا وفي aman-v13-ui.js.
const mountNosi = (el) => mountRoot('nosi', el);
const mountAbs = (el) => mountRoot('abs', el);
// مركز الإضافات: شاشة Vue فقط بلا شكل قديم — تُسجَّل هنا وفي aman-v13-ui.js.
const mountLists = (el) => mountRoot('lists', el);
// تفتيش: شاشة Vue فقط بلا شكل قديم — تُسجَّل هنا وفي aman-v13-ui.js.
const mountInsp = (el) => mountRoot('insp', el);
const mountForms = (el) => mountRoot('forms', el);
// بطاقات الإعدادات الملحقة بالقديم: تطبيق صغير مستقل (انظر أعلاه) — لا يبدّل
// صفحة التطبيق الدائم ولا يفكّه. لو فشلت تُترك الإعدادات القديمة كما هي
// (أما amanSetFail فهو معالج الصفحة الكاملة ويولّده aman-v13-ui.js)
const mountSettings = (el) => {
  unmountCards();
  const me = cardsApp = createApp(SettingsExtra);
  me.config.errorHandler = (err, inst, info) => {
    console.error('[AmanUI]', info, err);
    if (me !== cardsApp) return;
    if (/event handler/i.test(String(info))) { try { toast('تعذر تنفيذ الإجراء: ' + ((err && err.message) || err)); } catch (e) { /* لا شيء */ } return; }
    if (typeof window.amanSetCardsFail === 'function') window.amanSetCardsFail();
  };
  me.use(PrimeVue, { theme: { preset: Plum, options: { darkModeSelector: '[data-theme="dark"]' } }, locale: ar, license: __PRIMEUI_LICENSE_KEY__ || undefined });
  me.use(pinia);
  me.mount(el);
};
window.amanSetCardsFail = () => { unmountCards(); const el = document.getElementById('vue-set'); if (el) el.innerHTML = ''; };

// تطبيق Vue عام ودائم (إشعارات، جرس، بحث سريع، اختصارات) خارج #view
let gapp = null;
function mountGlobal() {
  if (gapp) return;
  let el = document.getElementById('aman-global');
  if (!el) { el = document.createElement('div'); el.id = 'aman-global'; document.body.appendChild(el); }
  try {
    gapp = createApp(GlobalHost);
    gapp.use(pinia);
    gapp.config.errorHandler = (err) => { console.error('[AmanUI] global', err); host.ready = false; };
    gapp.mount(el);
  } catch (e) { console.error('[AmanUI] global mount', e); gapp = null; host.ready = false; }
}

window.AmanUI = {
  mountEmp, mountDash, mountSettings, mountComp, mountReq, mountFin, mountLog, mountCars, mountAsst, mountSet, mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal, unmount, showPage,
  hostReady: () => !!host.ready,
  openEmpForm: (id, o) => { if (!host.openEmpForm) throw new Error('empform host not ready'); host.openEmpForm(id, o); },
  openEmpFile: (id, tab) => { if (!host.openEmpFile) throw new Error('empfile host not ready'); host.openEmpFile(id, tab); },
  openDocs: (id) => { if (!host.openDocs) throw new Error('docs host not ready'); host.openDocs(id); },
  openReport: (spec) => { if (!host.openReport) throw new Error('report host not ready'); host.openReport(spec); },
  refresh: () => { if (vm && vm.refresh) vm.refresh(); },
  active: () => !!app
};
window.AmanCore = { store, prefs, notify, search, shortcuts, gridnav, customShortcuts, formnav, host, incoming, stores };   // للفحص والاختبار من وحدة التحكم

installAll();    // تغليف الدوال القديمة (toast، الجرس، البحث، EL، الدخول…) — كل جزء معزول ويعود للأصل عند الفشل
// رسايل الهيئة (NOSI): الاشتراك العام + تفريغ المخزّن — مرة واحدة عند
// تشغيل التطبيق (15.11.13 — الاستقبال التلقائي الكامل: مفتوح/خلفية/مقفول،
// بلا شرط على الشاشة المعروضة ولا على حالة التطبيق). على الديسكتوب
// لا يوجد plugin فيُتجاهل بصمت.
try { installLists(); } catch (e) { console.error('[AmanUI] lists', e); }
try { initNosiGlobal(); } catch (e) { console.error('[AmanUI] nosi global', e); }
// تركيب التطبيق العام (إشعارات/جرس/بحث) يُؤجَّل لما بعد أول رسم لشاشة الدخول: بناء ثيم PrimeVue ثقيل ويجمّد الشعار.
// حتى يجهز تعمل الدوال القديمة (toast…) تلقائيًا لأن host.ready يكون false.
const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
const startGlobal = () => { try { mountGlobal(); } catch (e) { console.error(e); } };
if (document.readyState === 'complete') idle(startGlobal, { timeout: 1500 });
else window.addEventListener('load', () => idle(startGlobal, { timeout: 1500 }), { once: true });
