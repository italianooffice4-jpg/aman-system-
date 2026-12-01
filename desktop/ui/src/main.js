// نقطة الدخول: تُعرّف window.AmanUI التي يستخدمها src/merge/aman-v13-ui.js
import { createApp } from 'vue';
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
import './style.css';

// تهيئة Plum مولَّدة من design-assets/theme-tokens.css (المصدر الواحد) —
// انظر core/theme.js؛ لا تعرّف مقياساً يدوياً هنا (الموجة 3 §5.1).

const ar = {
  emptyMessage: 'لا توجد نتائج',
  emptyFilterMessage: 'لا توجد نتائج',
  search: 'بحث', clear: 'مسح', apply: 'تطبيق', cancel: 'إلغاء',
  aria: { navigation: 'التنقل', previousPageLabel: 'الصفحة السابقة', nextPageLabel: 'الصفحة التالية', firstPageLabel: 'الصفحة الأولى', lastPageLabel: 'الصفحة الأخيرة', rowsPerPageLabel: 'عدد الصفوف' }
};

let app = null, vm = null;

// مثيل Pinia واحد على مستوى الوحدة يشارك مخازن حالة الواجهة بين تطبيق
// الصفحة والتطبيق العام (الموجة 3 §6.1 — حالة واجهة فقط، لا بيانات).
const pinia = createPinia();
setActivePinia(pinia);

function unmount() {
  if (app) { try { app.unmount(); } catch (e) {} }
  app = null; vm = null;
}

// تركيب صفحة واحدة في الوقت نفسه؛ عند أي خطأ وقت العرض يُستدعى معالج الرجوع للشكل القديم الخاص بها
function mount(comp, el, failName) {
  unmount();
  const me = app = createApp(comp);
  // v15.6: الرجوع للشكل القديم يكون فقط لخطأ في الرسم/التركيب. خطأ داخل ضغطة زر (أو تطبيق حلّ محله غيره) لا يُسقط الصفحة كلها.
  app.config.errorHandler = (err, inst, info) => {
    console.error('[AmanUI]', info, err);
    if (me !== app) return;
    if (/event handler/i.test(String(info))) { try { toast('تعذر تنفيذ الإجراء: ' + ((err && err.message) || err)); } catch (e) { /* لا شيء */ } return; }
    if (typeof window[failName] === 'function') window[failName]();
  };
  app.use(PrimeVue, { theme: { preset: Plum, options: { darkModeSelector: '[data-theme="dark"]' } }, locale: ar, license: __PRIMEUI_LICENSE_KEY__ || undefined });
  app.use(pinia);
  vm = app.mount(el);
}
const mountEmp = (el) => mount(EmpPage, el, 'amanUIFail');
const mountDash = (el) => mount(DashPage, el, 'amanDashFail');
const mountSettings = (el) => mount(SettingsExtra, el, 'amanSetCardsFail');
// المرحلة 4 (13): الشركات، طلبات الدخول، التقارير المالية، السجل. معالج الفشل لكل صفحة يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountComp = (el) => mount(CompPage, el, 'amanCompFail');
const mountReq = (el) => mount(ReqPage, el, 'amanReqFail');
const mountFin = (el) => mount(FinPage, el, 'amanFinFail');
const mountLog = (el) => mount(LogPage, el, 'amanLogFail');
// الموجة 3، PR 3-1: تراخيص السيارات (أول شاشة جديدة). معالج الفشل يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountCars = (el) => mount(CarsPage, el, 'amanCarsFail');
// الموجة 3، PR 3-2: المساعد الشخصي (واجهة فقط — منطق المحادثة خارج Vue). معالج الفشل يعيد الشكل القديم (انظر aman-v13-ui.js)
const mountAsst = (el) => mount(AsstPage, el, 'amanAsstFail');
// الموجة 3، PR 3-3: الإعدادات كاملة (واجهة فقط — منطق المصادقة والقفل خارج Vue تماماً). معالج الفشل amanSetFail يولّده aman-v13-ui.js (انظر هناك)
const mountSet = (el) => mount(SetPage, el, 'amanSetFail');
// الموجة 3، PR 3-4: استمارات التأمينات (عرض وطباعة فقط — منطق الطباعة frmPrint/fmDoc خارج Vue تماماً). معالج الفشل amanFrmFail يولّده aman-v13-ui.js (انظر هناك)
const mountFrm = (el) => mount(FrmPage, el, 'amanFrmFail');
// الموجة 3، PR 3-5: مطابقة كشوف المرتبات (عرض فقط — محرك المطابقة reconAll + TT/GOOD + TOL خارج Vue تماماً). معالج الفشل amanRecFail يولّده aman-v13-ui.js (انظر هناك)
const mountRec = (el) => mount(RecPage, el, 'amanRecFail');
// لو فشلت بطاقات الإعدادات الملحقة بالقديم تُترك الإعدادات القديمة كما هي
// (أما amanSetFail فهو معالج الصفحة الكاملة ويولّده aman-v13-ui.js)
window.amanSetCardsFail = () => { unmount(); const el = document.getElementById('vue-set'); if (el) el.innerHTML = ''; };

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
  mountEmp, mountDash, mountSettings, mountComp, mountReq, mountFin, mountLog, mountCars, mountAsst, mountSet, mountFrm, mountRec, mountGlobal, unmount,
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
// تركيب التطبيق العام (إشعارات/جرس/بحث) يُؤجَّل لما بعد أول رسم لشاشة الدخول: بناء ثيم PrimeVue ثقيل ويجمّد الشعار.
// حتى يجهز تعمل الدوال القديمة (toast…) تلقائيًا لأن host.ready يكون false.
const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
const startGlobal = () => { try { mountGlobal(); } catch (e) { console.error(e); } };
if (document.readyState === 'complete') idle(startGlobal, { timeout: 1500 });
else window.addEventListener('load', () => idle(startGlobal, { timeout: 1500 }), { once: true });
