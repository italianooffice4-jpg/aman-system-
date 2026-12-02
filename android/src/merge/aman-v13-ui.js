/* ======================================================================
   v13 (تجربة) — صفحة «الموظفون المؤمن عليهم» بواجهة Vue 3 + PrimeVue
   - لو ملف src/ui/aman-ui.js غير موجود أو حدث خطأ: تظهر الصفحة القديمة تلقائياً.
   - زر «الشكل القديم» / «جرّب الشكل الجديد» للتبديل في أي وقت.
   v14: نفس النمط للشاشة الرئيسية (R.dash) — مفتاح التبديل ins_ui_dash.
   ====================================================================== */
(function () {
  const legacy = R.emp;
  const on = () => { try { return localStorage.getItem('ins_ui_new') !== '0'; } catch (e) { return true; } };
  window.amanSwitchUI = (v) => { try { localStorage.setItem('ins_ui_new', v ? '1' : '0'); } catch (e) {} go('emp'); };

  let failed = 0;
  window.amanUIFail = () => {
    if (failed) return; failed = 1;
    setTimeout(() => {
      try { if (window.AmanUI) AmanUI.unmount(); } catch (e) {}
      const el = document.getElementById('vue-emp');
      if (el) { el.innerHTML = legacy(); }
      toast('تعذر تحميل الشكل الجديد، تم عرض الشكل القديم');
    }, 0);
  };

  const tryBtn = `<div style="text-align:left;margin:0 0 10px"><button class="btn s sm noprint" onclick="amanSwitchUI(true)">جرّب الشكل الجديد (تجريبي)</button></div>`;

  R.emp = function () {
    failed = 0;
    if (!window.AmanUI) return legacy.apply(this, arguments);   // الحزمة غير مبنية: الشكل القديم بدون أي تغيير
    try { AmanUI.unmount(); } catch (e) {}
    if (!on()) return tryBtn + legacy.apply(this, arguments);
    setTimeout(() => {
      const el = document.getElementById('vue-emp'); if (!el) return;
      try { AmanUI.mountEmp(el); } catch (e) { console.error(e); window.amanUIFail(); }
    }, 0);
    return '<div id="vue-emp"></div>';
  };

  // الدوال القديمة تستدعي rows() لإعادة الرسم: نوجّهها للواجهة الجديدة إذا كانت هي المعروضة
  const _rows = rows;
  rows = function () {
    if (window.AmanUI && AmanUI.active() && document.getElementById('vue-emp')) AmanUI.refresh();
    else _rows.apply(this, arguments);
  };
})();

/* ======================================================================
   v14 — الشاشة الرئيسية (لوحة التحكم) بواجهة Vue 3 + PrimeVue
   - نفس شبكة الأمان: لو الحزمة غير موجودة أو حدث خطأ وقت العرض تظهر اللوحة القديمة (v9) تلقائياً.
   - زر «الشكل القديم» / «جرّب الشكل الجديد» (ins_ui_dash).
   ====================================================================== */
(function () {
  const legacy = R.dash;
  const on = () => { try { return localStorage.getItem('ins_ui_dash') !== '0'; } catch (e) { return true; } };
  window.amanSwitchDash = (v) => { try { localStorage.setItem('ins_ui_dash', v ? '1' : '0'); } catch (e) {} go('dash'); };

  let failed = 0;
  window.amanDashFail = () => {
    if (failed) return; failed = 1;
    setTimeout(() => {
      try { if (window.AmanUI) AmanUI.unmount(); } catch (e) {}
      const el = document.getElementById('vue-dash');
      if (el) { el.innerHTML = legacy(); }
      toast('تعذر تحميل الشكل الجديد للشاشة الرئيسية، تم عرض الشكل القديم');
    }, 0);
  };

  const bar = (label, v) => `<div style="text-align:left;margin:0 0 10px"><button class="btn s sm noprint" onclick="amanSwitchDash(${v})">${label}</button></div>`;

  R.dash = function () {
    failed = 0;
    if (!window.AmanUI || !AmanUI.mountDash) return legacy.apply(this, arguments);   // الحزمة غير مبنية: الشكل القديم بدون أي تغيير
    try { AmanUI.unmount(); } catch (e) {}
    if (!on()) return bar('جرّب الشكل الجديد (تجريبي)', true) + legacy.apply(this, arguments);
    setTimeout(() => {
      const el = document.getElementById('vue-dash'); if (!el) return;
      try { AmanUI.mountDash(el); } catch (e) { console.error(e); window.amanDashFail(); }
    }, 0);
    return bar('الشكل القديم', false) + '<div id="vue-dash"></div>';
  };

  // عند مغادرة صفحة معروضة بـ Vue (الرئيسية/الموظفون) نفكّ التركيب حتى لا يبقى تطبيق يتيم في الذاكرة
  const _go = go;
  go = function (v) {
    if (!(window.amanVuePages || ['dash', 'emp']).includes(v) && window.AmanUI) { try { AmanUI.unmount(); } catch (e) {} }
    return _go.apply(this, arguments);
  };
})();

/* ======================================================================
   v15 المرحلة 3 — نموذج الموظف (EmpForm.vue) وملف الموظف (EmpFile.vue)
   تغليف editE / regQ / prof: لو الحزمة غير مبنية أو لم يجهز التطبيق العام أو حدث أي خطأ ← الدوال القديمة كما هي.
   المفاتيح: ins_ui_form (النموذج) و ins_ui_file (ملف الموظف) — '0' يعني الشكل القديم.
   ====================================================================== */
(function () {
  const L = window.amanLegacy = Object.assign(window.amanLegacy || {}, { editE: editE, regQ: regQ, prof: prof, docs: docs });
  const on = (k) => { try { return localStorage.getItem(k) !== '0'; } catch (e) { return true; } };
  const ready = (fn) => !!(window.AmanUI && typeof window.AmanUI[fn] === 'function' && window.AmanUI.hostReady && window.AmanUI.hostReady());
  window.amanSwitchEmpUI = (v) => { try { localStorage.setItem('ins_ui_form', v ? '1' : '0'); localStorage.setItem('ins_ui_file', v ? '1' : '0'); } catch (e) {} };

  editE = function (id) {
    if (on('ins_ui_form') && ready('openEmpForm')) {
      if (!S.companies.length) return toast('أضف شركة أولًا قبل إضافة الموظفين');
      try { window.AmanUI.openEmpForm(id || ''); return; } catch (e) { console.error(e); }
    }
    return L.editE.apply(this, arguments);
  };
  regQ = function (id) {
    if (on('ins_ui_form') && ready('openEmpForm')) {
      if (!S.companies.length) return toast('أضف شركة أولًا لتسجيل الموظف تأمينيًا عليها');
      try { window.AmanUI.openEmpForm('', { reqId: id }); return; } catch (e) { console.error(e); }
    }
    return L.regQ.apply(this, arguments);
  };
  prof = function (id) {
    if (on('ins_ui_file') && ready('openEmpFile') && S.emps.some((x) => x.id == id)) {
      try { window.AmanUI.openEmpFile(id); return; } catch (e) { console.error(e); }
    }
    return L.prof.apply(this, arguments);
  };
  /* v15 المرحلة 5 — معرض المستندات (62–65) بديل docs() القديمة؛ المفتاح ins_ui_docs ('0' = القديم) */
  docs = function (id) {
    if (on('ins_ui_docs') && ready('openDocs') && S.emps.some((x) => x.id == id)) {
      try { window.AmanUI.openDocs(id); return; } catch (e) { console.error(e); }
    }
    return L.docs.apply(this, arguments);
  };
})();

/* ======================================================================
   v15 المرحلة 4 (13) — الشركات (comp) • طلبات الدخول (req) • التقارير المالية (fin) • سجل العمليات (log) بواجهة Vue
   نفس شبكة الأمان: الحزمة غير مبنية أو خطأ وقت العرض ← الصفحة القديمة كما هي. مفاتيح التبديل: ins_ui_comp / ins_ui_req / ins_ui_fin / ins_ui_log ('0' = القديم).
   الموجة 3، PR 3-1: تراخيص السيارات (cars) بنفس العقد — لكن مفتاحها ins_ui_cars افتراضياً '0' (الشكل القديم) حسب المسودة §4.1/2: لا قلب تلقائي لأي شاشة جديدة؛ القلب بقرار صريح بعد البوابة.
   الموجة 3، PR 3-2: المساعد الشخصي (asst) بنفس العقد ومفتاحه ins_ui_asst افتراضياً '0' (الشكل القديم) — واجهة فقط؛ منطق المحادثة (chatSend → desk.ai) يبقى خارج Vue.
   الموجة 3، PR 3-3: الإعدادات كاملة (set) بنفس العقد ومفتاحها ins_ui_set افتراضياً '0' (الشكل القديم) — واجهة فقط؛ منطق المصادقة (الدخول/تغيير كلمة السر) والقفل (PIN) يبقى خارج Vue تماماً.
   الموجة 3، PR 3-4: استمارات التأمينات (frm) بنفس العقد ومفتاحها ins_ui_frm افتراضياً '0' (الشكل القديم) — عرض وطباعة فقط؛ منطق الطباعة (frmPrint/fmDoc/fmPage) يبقى خارج Vue، والتحقق من الطباعة A4 يدوي على طابعة فعلية قبل القلب. الحارس guard: لا تُركَّب Vue قبل تحميل FSPEC كسولاً (aman-v15-forms.js يغلّف R.frm قبله) فيُعرض الشكل القديم مع «جارٍ تحميل الاستمارات…» حتى تكتمل.
   الموجة 3، PR 3-5: مطابقة كشوف المرتبات (rec) بنفس العقد ومفتاحها ins_ui_rec افتراضياً '0' (الشكل القديم) — عرض فقط؛ محرك المطابقة (reconAll + TT/GOOD + TOL=1) يبقى خارج Vue، والبوابة مرور الحزمة الذهبية للمطابقة 12/12. بلا قلب قبلها.
   ====================================================================== */
(function () {
  window.amanVuePages = ['dash', 'emp', 'comp', 'req', 'fin', 'log', 'cars', 'asst', 'set', 'frm', 'rec'];
  const defs = { comp: ['Comp', 'mountComp', 'الشركات'], req: ['Req', 'mountReq', 'طلبات الدخول'], fin: ['Fin', 'mountFin', 'التقارير المالية'], log: ['Log', 'mountLog', 'سجل العمليات'], cars: ['Cars', 'mountCars', 'تراخيص السيارات', false], asst: ['Asst', 'mountAsst', 'المساعد الشخصي', false], set: ['Set', 'mountSet', 'الإعدادات', false], frm: ['Frm', 'mountFrm', 'استمارات التأمينات', false, () => typeof FSPEC !== 'undefined' && !!FSPEC], rec: ['Rec', 'mountRec', 'مطابقة كشوف المرتبات', false] };
  Object.keys(defs).forEach((page) => {
    const [N, mountFn, title, defOn = true, guard] = defs[page], legacy = R[page], boxId = 'vue-' + page, key = 'ins_ui_' + page;
    const on = () => { try { const v = localStorage.getItem(key); return defOn ? v !== '0' : v === '1'; } catch (e) { return defOn; } };
    window['amanSwitch' + N] = (v) => { try { localStorage.setItem(key, v ? '1' : '0'); } catch (e) {} go(page); };
    let failed = 0;
    window['aman' + N + 'Fail'] = () => {
      if (failed) return; failed = 1;
      setTimeout(() => {
        try { if (window.AmanUI) AmanUI.unmount(); } catch (e) {}
        const el = document.getElementById(boxId);
        if (el) {
          try { el.innerHTML = legacy(); toast('تعذر تحميل الشكل الجديد لصفحة «' + title + '»، تم عرض الشكل القديم'); }
          catch (e) { console.error(e); el.innerHTML = '<div class="card" style="color:var(--bad)">تعذر عرض الشكل القديم لصفحة «' + title + '» — أعد تحميل الصفحة وحاول مجدداً</div>'; toast('تعذر عرض الشكل القديم لصفحة «' + title + '»'); }
        }
      }, 0);
    };
    const tryBtn = '<div style="text-align:left;margin:0 0 10px"><button class="btn s sm noprint" onclick="amanSwitch' + N + '(true)">جرّب الشكل الجديد (تجريبي)</button></div>';
    R[page] = function () {
      failed = 0;
      if (!window.AmanUI || !AmanUI[mountFn]) return legacy.apply(this, arguments);
      try { AmanUI.unmount(); } catch (e) {}
      if (!on()) return tryBtn + legacy.apply(this, arguments);
      if (guard && !guard()) return legacy.apply(this, arguments);   // مثال: FSPEC لم تُحمَّل بعد — الشكل القديم يعرض «جارٍ التحميل» ثم يعيد go('frm')
      setTimeout(() => {
        const el = document.getElementById(boxId); if (!el) return;
        try { AmanUI[mountFn](el); } catch (e) { console.error(e); window['aman' + N + 'Fail'](); }
      }, 0);
      return '<div id="' + boxId + '"><div class="mut" style="padding:12px">جارٍ تحميل صفحة «' + title + '»…</div></div>';
    };
  });
})();
