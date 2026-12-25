/* ======================================================================
   v15.6 — المرحلة 6: التقارير والطباعة (البنود 70–78)
   جافاسكربت عادي (بدون Vue وبدون بناء) على نمط ملفات merge السابقة. يضيف صفحة «التقارير والطباعة» ولا يغيّر أي مفتاح تخزين
   موجود؛ التقارير المحفوظة في مفتاح جديد منفصل ins_reports. لو فشل أي جزء تبقى بقية الصفحات كما هي.
   70 منشئ تقارير مرن + حفظ باسمه • 71 تصدير Excel/PDF/طباعة • 72 تقرير شهري بضغطة • 73 توقع زيادات يناير
   74 ملف الموظف الكامل PDF • 75 معاينة الطباعة داخل الصفحة • 76 PDF مباشر • 77 قوالب (حافظة/كشف مرتبات/إداري) • 78 الوجهان
   ====================================================================== */
(function () {
  'use strict';
  if (typeof R === 'undefined' || typeof S === 'undefined' || typeof NAV === 'undefined') return;

  const KEY = 'ins_reports', FCKEY = 'ins_rpt_fc_v2';
  const E = (s) => esc(s);
  const q$ = (s, r) => (r || document).querySelector(s);
  const num = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
  const pct = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
  const mm = (n) => Number(n || 0).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dd = (s) => (s ? (typeof dmy === 'function' ? dmy(s) : s) : '');
  const clamp = (w, lo, hi) => Math.min(Math.max(+w || 0, lo), hi);
  const isAct = (e) => e.status == 'active';
  const cnm = (id) => (typeof cn === 'function' ? cn(id) : '—');
  const safeName = (s) => String(s || 'تقرير').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);
  const toastX = (m, ok) => { try { toast(m, ok ? 1 : undefined); } catch (e) { /* لا شيء */ } };
  const ld = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toastX('تعذر الحفظ (مساحة التخزين ممتلئة؟)'); return false; } };
  const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* شعار أمان الكامل الأزرق (كلمة «أمان» + AMAN SYSTEM + «تأميناتك،
     في أمان» + القوس الكحلي والنقطة الذهبية) مضمَّن base64 من
     src/assets/brand/logo/logo-color-transparent.png (800px، مقصوص):
     يظهر على خلفية الطباعة البيضاء في المعاينة وملفات الطباعة
     المؤقتة وPDF بلا fetch ولا مسار ملف.
     لا يظهر هذا الشعار على الاستمارات الرسمية (نموذج 1/2/6) أبداً. */
  const LOGO_LOCKUP = 'data:image/png;base64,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';
  const logoImg = () => '<img src="' + LOGO_LOCKUP + '" alt="أمان — AMAN SYSTEM — تأميناتك، في أمان">';

  /* نموذج 2 — وصول النواة + تحميل ExcelJS كسولاً + شعارا الهيئة.
     (كانت المراجع الثلاثة F2/loadExcelJS/NOSI64 غير معرّفة؛
     النمط هنا هو نفسه نمط LOGO_LOCKUP أعلاه وغراء ai-rules: النواة من
     window.amanCore، وExcelJS سكربت كسول من src/vendor (مضمَّنة
     في حزمة الويب — الإصلاح الدائم: لا node_modules في الحزمة)،
     والشعاران fetch لنفس ملفي PNG في المنصتين.) */
  const F2 = () => { try { return window.amanCore || null; } catch (e) { return null; } };
  let _ejP = null;
  function loadExcelJS() {
    if (typeof window !== 'undefined' && window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (_ejP) return _ejP;
    _ejP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'src/vendor/exceljs/exceljs.min.js';
      s.onload = () => (window.ExcelJS ? res(window.ExcelJS) : rej(new Error('ExcelJS لم تُحمَّل')));
      s.onerror = () => rej(new Error('ExcelJS لم تُحمَّل'));
      document.head.appendChild(s);
    });
    return _ejP;
  }
  /* pdf.js (15.11.17) — نفس نمط loadExcelJS: سكربت كسول من src/vendor
     (مضمَّنة في حزمة الويب — لا node_modules في الحزمة). تُستخدم
     لتحويل أول صفحة من سكان PDF إلى صورة داخل PDF التقرير الشهري؛
     فملفات الاستمارات عند المستخدم سكانات PDF لا صوراً. */
  let _pdfP = null;
  function loadPdfJs() {
    if (typeof window !== 'undefined' && window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_pdfP) return _pdfP;
    _pdfP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'src/vendor/pdfjs/pdf.min.js';
      s.onload = () => {
        try {
          if (window.pdfjsLib) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'src/vendor/pdfjs/pdf.worker.min.js';
            res(window.pdfjsLib);
          } else rej(new Error('pdf.js لم تُحمَّل'));
        } catch (e) { rej(e); }
      };
      s.onerror = () => rej(new Error('pdf.js لم تُحمَّل'));
      document.head.appendChild(s);
    });
    return _pdfP;
  }
  let NOSI64 = '';
  try { fetch('src/forms/nosi-logo-round.png').then((r) => r.blob()).then((b) => { const fr = new FileReader(); fr.onload = () => { NOSI64 = String(fr.result || ''); }; fr.readAsDataURL(b); }).catch(() => {}); } catch (e) { /* لا شيء */ }
  const nosiB64 = () => (NOSI64 ? String(NOSI64.split(',')[1] || '') : '');
  let EAGLE64 = '';
  try { fetch('src/forms/eagle.png').then((r) => r.blob()).then((b) => { const fr = new FileReader(); fr.onload = () => { EAGLE64 = String(fr.result || ''); }; fr.readAsDataURL(b); }).catch(() => {}); } catch (e) { /* لا شيء */ }
  const eagleB64 = () => (EAGLE64 ? String(EAGLE64.split(',')[1] || '') : '');

  /* ============================ مصادر البيانات والأعمدة (70) ============================ */
  // عمود: [مفتاح, عنوان, نوع (t نص/d تاريخ/m مبلغ/n عدد), دالة القيمة, قابل للتجميع]
  let curSnap = '';
  const reportDate = () => curSnap || new Date().toISOString().slice(0, 10);
  const insuredAt = (e, d) => !!(e.start && e.start <= d && (!e.end || e.end > d));
  const shares = (e) => { const d = reportDate(); return (curSnap ? insuredAt(e, d) : isAct(e)) ? calcAt(e, d) : { w: 0, a: 0, b: 0, rawWage: wageAt(e, d).wage, wageFrom: wageAt(e, d).from, rule: ruleAtDate(d) }; };
  const ruleTxt = (r) => r ? ('من ' + r.from + ' — عامل ' + r.emp + '٪ / شركة ' + r.er + '٪') : '';
  const EMP_COLS = [
    ['name', 'الاسم', 't', (e) => e.name],
    ['code', 'الكود البنكي', 't', (e) => e.code],
    ['fno', 'رقم الملف', 'n', (e) => (typeof FNM === 'function' ? FNM().get(e.id) : '') || ''],
    ['co', 'الشركة', 't', (e) => cnm(e.cid), 1],
    ['job', 'الوظيفة', 't', (e) => e.job, 1],
    ['insno', 'الرقم التأميني', 't', (e) => e.insno],
    ['nid', 'الرقم القومي', 't', (e) => e.nid],
    ['start', 'تاريخ الالتحاق', 'd', (e) => e.start],
    ['end', 'تاريخ الاستقالة', 'd', (e) => (isAct(e) ? '' : e.end)],
    ['status', 'الحالة', 't', (e) => (isAct(e) ? 'مؤمن عليه' : (e.rtype || 'مستقيل')), 1],
    ['wage', 'الأجر', 'm', (e) => wageAt(e, reportDate()).wage],
    ['totalWage', 'الأجر الشامل', 'm', (e) => wageAt(e, reportDate()).total],
    ['wageFrom', 'تاريخ سريان الأجر', 'd', (e) => wageAt(e, reportDate()).from],
    ['rule', 'قاعدة الاشتراك', 't', (e) => ruleTxt(ruleAtDate(reportDate()))],
    ['insw', 'الأجر التأميني', 'm', (e) => shares(e).w],
    ['ded', 'حصة العامل', 'm', (e) => shares(e).a],
    ['erp', 'حصة صاحب العمل', 'm', (e) => shares(e).b],
    ['tot', 'الإجمالي المستحق', 'm', (e) => shares(e).a + shares(e).b],
    ['reqIn', 'طلب الالتحاق', 't', (e) => e.reqIn],
    ['reqInDate', 'تاريخ طلب الالتحاق', 'd', (e) => e.reqInDate],
    ['reqInOfficer', 'موظف التأمينات (دخول)', 't', (e) => e.reqInOfficer, 1],
    ['reqOut', 'طلب الاستقالة', 't', (e) => e.reqOut],
    ['reqOutDate', 'تاريخ طلب الاستقالة', 'd', (e) => e.reqOutDate],
    ['reqOutOfficer', 'موظف التأمينات (خروج)', 't', (e) => e.reqOutOfficer, 1],
    ['statusAt', 'الحالة في تاريخ اللقطة', 't', (e) => { const d = curSnap; if (!d) return isAct(e) ? 'مؤمن عليه' : (e.rtype || 'مستقيل'); if (e.end && e.end <= d) return 'مستقيل حتى التاريخ'; if (e.start && e.start <= d) return 'مؤمن عليه في التاريخ'; return 'لم يكن دخل بعد'; }, 1],
    ['phone', 'التليفون', 't', (e) => (String(e.phone || '').replace(/\D/g, '').endsWith('1201087984') ? '' : e.phone)],
    ['rtype', 'سبب الخروج', 't', (e) => (isAct(e) ? '' : e.rtype || 'استقالة'), 1],
    ['inSt', 'حالة طلب الدخول', 't', (e) => e.inSt, 1],
    ['outSt', 'حالة طلب الخروج', 't', (e) => e.outSt, 1],
    ['ndocs', 'عدد المستندات', 'n', (e) => (e.docs || []).length],
    ['svc', 'مدة الخدمة (سنة)', 'n', (e) => { const end = curSnap ? curSnap : (e.end || new Date().toISOString().slice(0, 10)); return e.start ? Math.max(0, Math.floor((new Date(end) - new Date(e.start)) / 31557600000)) : ''; }],
    ['age', 'السن', 'n', (e) => { const n = empInfo(e); return n && n.birth ? Math.floor((Date.now() - new Date(n.birth + 'T00:00:00').getTime()) / 31557600000) : ''; }]
  ];
  const REQ_COLS = [
    ['name', 'الاسم', 't', (r) => r.name], ['code', 'الكود', 't', (r) => r.code], ['nid', 'الرقم القومي', 't', (r) => r.nid],
    ['job', 'الوظيفة', 't', (r) => r.job, 1], ['cname', 'الشركة', 't', (r) => r.cname || (r.cid ? cnm(r.cid) : ''), 1],
    ['hdate', 'موعد التعيين', 'd', (r) => r.hdate], ['status', 'الحالة', 't', (r) => r.status, 1], ['wage', 'الأجر', 'm', (r) => +r.wage || 0]
  ];
  const COMP_COLS = [
    ['name', 'الشركة', 't', (c) => c.name], ['n', 'إجمالي الموظفين', 'n', (c) => c.s.n], ['act', 'مؤمن عليهم', 'n', (c) => c.s.act], ['res', 'مستقيلون', 'n', (c) => c.s.res],
    ['w', 'الأجور التأمينية', 'm', (c) => c.s.w], ['a', 'حصة العاملين', 'm', (c) => c.s.a], ['b', 'حصة أصحاب العمل', 'm', (c) => c.s.b],
    ['t', 'الإجمالي الشهري', 'm', (c) => c.s.t], ['y', 'الإجمالي السنوي', 'm', (c) => c.s.t * 12]
  ];
  const CAR_COLS = [
    ['plate', 'اللوحة', 't', (c) => c.plate], ['type', 'النوع', 't', (c) => c.type, 1], ['licExp', 'انتهاء الترخيص', 'd', (c) => c.licExp],
    ['insExp', 'انتهاء التأمين', 'd', (c) => c.insExp], ['inspExp', 'انتهاء الفحص', 'd', (c) => c.inspExp]
  ];
  const SRC = {
    emp: { label: 'الموظفون', cols: EMP_COLS, rows: () => S.emps || [], flt: ['co', 'status', 'q'], def: ['name', 'code', 'fno', 'co', 'job', 'start', 'status', 'wage', 'wageFrom', 'rule'] },
    req: { label: 'طلبات الدخول', cols: REQ_COLS, rows: () => (typeof Q === 'function' ? Q() : S.reqs || []), flt: ['co', 'status', 'q'], def: ['name', 'job', 'cname', 'hdate', 'status'] },
    comp: { label: 'الشركات (ملخص مالي)', cols: COMP_COLS, rows: () => (S.companies || []).map((c) => ({ id: c.id, name: c.name, s: stats(c.id) })), flt: [], def: ['name', 'act', 'res', 'w', 'a', 'b', 't', 'y'] },
    cars: { label: 'السيارات والتراخيص', cols: CAR_COLS, rows: () => (typeof CS === 'function' ? CS() : S.cars || []), flt: ['q'], def: ['plate', 'type', 'licExp', 'insExp', 'inspExp'] }
  };
  const colOf = (src, k) => SRC[src].cols.find((c) => c[0] == k);
  const newSpec = (src) => { src = src || 'emp'; return { id: '', name: '', src, cols: SRC[src].def.slice(), co: '', status: '', q: '', sort: '', dir: 1, group: '', mode: 'all', snap: '', snap2: '', snapState: 'insured', from: '', to: '', basis: 'start', wageMin: '', wageMax: '', job: '', reqSt: '', hasPhone: '', hasCode: '', missing: '', absopen: '', excl: [] }; };

  function applyFilter(src, rows, sp) {
    const F = SRC[src].flt, term = String(sp.q || '').trim().toLowerCase();
    return rows.filter((r) => {
      if (F.includes('co') && sp.co) { if (src == 'emp' ? r.cid != sp.co : (r.cid ? r.cid != sp.co : (r.cname || '') != cnm(sp.co))) return false; }
      if (F.includes('status') && sp.status && !(src == 'emp' && (sp.mode == 'snap' || sp.mode == 'compare'))) { const st = src == 'emp' ? (isAct(r) ? 'active' : 'resigned') : r.status; if (st != sp.status) return false; }
      if (sp.mode == 'period' && (sp.from || sp.to)) { const d = r[sp.basis || 'start'] || ''; if (!d || (sp.from && d < sp.from) || (sp.to && d > sp.to)) return false; }
      if (F.includes('q') && term) { const hay = SRC[src].cols.map((c) => String(c[3](r) == null ? '' : c[3](r))).join(' ').toLowerCase(); if (!hay.includes(term)) return false; }
      if (src == 'emp') {
        if ((sp.excl || []).includes(r.id)) return false;
        if (sp.mode == 'snap' && sp.snap && !snapMatch(r, sp.snap, sp.snapState)) return false;
        if (sp.wageMin !== '' && sp.wageMin != null && wageAt(r, curSnap || sp.to || new Date().toISOString().slice(0,10)).wage < +sp.wageMin) return false;
        if (sp.wageMax !== '' && sp.wageMax != null && wageAt(r, curSnap || sp.to || new Date().toISOString().slice(0,10)).wage > +sp.wageMax) return false;
        if (sp.job && r.job != sp.job) return false;
        if (sp.reqSt && r.inSt != sp.reqSt && r.outSt != sp.reqSt) return false;
        const ph = String(r.phone || '').replace(/\D/g, ''); const hasPh = ph && !ph.endsWith('1201087984');
        if (sp.hasPhone == 'yes' && !hasPh) return false;
        if (sp.hasPhone == 'no' && hasPh) return false;
        if (sp.hasCode == 'yes' && !r.code) return false;
        if (sp.hasCode == 'no' && r.code) return false;
        if (sp.missing == 'insno' && r.insno) return false;
        if (sp.missing == 'phone' && hasPh) return false;
        if (sp.missing == 'code' && r.code) return false;
        if (sp.missing == 'docs' && (r.docs || []).length) return false;
        if (sp.absopen) { const cases = S.abs || S.absences || ld('ins_abs', []) || ld('ins_absence', []) || []; if (!cases.some((c) => (c.empId || c.eid || c.id) == r.id && !c.closed && c.status != 'closed')) return false; }
      }
      return true;
    });
  }
  const showV = (t, v) => (t == 'm' ? mm(v) : t == 'n' ? num(v) : t == 'd' ? dd(v) : (v == null ? '' : String(v)));

  /* يشغّل مواصفة تقرير ويعيد جدولًا جاهزًا للعرض والتصدير */
  // لقطة التاريخ عامة: الحالة يختارها المستخدم، لا مثال واحد جامد.
  const SNAP_STATES = [['insured', 'مؤمن عليهم في التاريخ'], ['resignedUntil', 'مستقيلين حتى التاريخ'], ['allAsOf', 'الكل حتى التاريخ'], ['notInsured', 'غير مؤمن عليهم في التاريخ'], ['resignedAfter', 'خرجوا بعد التاريخ'], ['joinedAfter', 'دخلوا بعد التاريخ'], ['all', 'الكل بلا قيد تاريخ']];
  const snapLabel = (st) => (SNAP_STATES.find((x) => x[0] == st) || SNAP_STATES[0])[1];
  function snapMatch(e, d, st) {
    if (!d) return true;
    const insured = !!(e.start && e.start <= d && (!e.end || e.end > d));
    switch (st || 'insured') {
      case 'resignedUntil': return !!(e.end && e.end <= d);
      case 'allAsOf': return !!(e.start && e.start <= d);
      case 'notInsured': return !insured;
      case 'resignedAfter': return !!(e.end && e.end > d);
      case 'joinedAfter': return !!(e.start && e.start > d);
      case 'all': return true;
      default: return insured;
    }
  }
  const snapSet = (sp, d) => (S.emps || []).filter((e) => (!sp.co || e.cid == sp.co) && snapMatch(e, d, sp.snapState));
  function runCompare(sp) {
    const a = snapSet(sp, sp.snap), b = snapSet(sp, sp.snap2);
    const aIds = new Set(a.map((e) => e.id)), bIds = new Set(b.map((e) => e.id));
    const entered = b.filter((e) => !aIds.has(e.id)), left = a.filter((e) => !bIds.has(e.id));
    const wsum = (l, d) => l.reduce((s, e) => s + wageAt(e, d).wage, 0);
    const cols = [{ k: 'name', l: 'الاسم', t: 't' }, { k: 'co', l: 'الشركة', t: 't' }, { k: 'wage', l: 'الأجر', t: 'm' }, { k: 'wageFrom', l: 'تاريخ سريان الأجر', t: 'd' }, { k: 'rule', l: 'قاعدة الاشتراك', t: 't' }, { k: 'chg', l: 'التغيير', t: 't' }];
    const rows = entered.map((e) => { const w = wageAt(e, sp.snap2); return { k: 'row', raw: [e.name, cnm(e.cid), w.wage, w.from, ruleTxt(ruleAtDate(sp.snap2)), 'ظهر'], cells: [e.name, cnm(e.cid), mm(w.wage), dd(w.from), ruleTxt(ruleAtDate(sp.snap2)), 'ظهر'] }; })
      .concat(left.map((e) => { const w = wageAt(e, sp.snap); return { k: 'row', raw: [e.name, cnm(e.cid), w.wage, w.from, ruleTxt(ruleAtDate(sp.snap)), 'اختفى'], cells: [e.name, cnm(e.cid), mm(w.wage), dd(w.from), ruleTxt(ruleAtDate(sp.snap)), 'اختفى'] }; }));
    rows.push({ k: 'tot', raw: ['الفرق', '', wsum(b, sp.snap2) - wsum(a, sp.snap), '', '', ''], cells: ['الفرق (' + num(a.length) + ' ← ' + num(b.length) + ')', '', mm(wsum(b, sp.snap2) - wsum(a, sp.snap)), '', '', ''] });
    return { title: sp.name || 'مقارنة لقطتين', sub: 'لقطة ' + dd(sp.snap) + ' مقابل لقطة ' + dd(sp.snap2) + (sp.co ? ' • ' + cnm(sp.co) : '') + ' • ' + snapLabel(sp.snapState) + ' • ظهر ' + num(entered.length) + ' • اختفى ' + num(left.length) + ' • العدد ' + num(a.length) + ' ← ' + num(b.length) + ' • الأجور ' + mm(wsum(a, sp.snap)) + ' ← ' + mm(wsum(b, sp.snap2)) + ' • قاعدة الأولى: ' + ruleTxt(ruleAtDate(sp.snap)) + ' • قاعدة الثانية: ' + ruleTxt(ruleAtDate(sp.snap2)), cols, rows, n: entered.length + left.length };
  }
  function dsOf(title, sub, cols, rows) { return { title, sub, cols: cols.map(([k, l, t]) => ({ k, l, t })), rows, n: rows.filter((r) => r.k == 'row').length }; }
  function runMove(sp) {
    const mo = (sp.from || mo0() + '-01').slice(0, 7), rows = [];
    let ti = 0, to = 0;
    (S.companies || []).filter((c) => !sp.co || c.id == sp.co).forEach((c) => {
      const em = (S.emps || []).filter((e) => e.cid == c.id);
      const inn = em.filter((e) => (e.start || '').slice(0, 7) == mo).length;
      const out = em.filter((e) => (e.end || '').slice(0, 7) == mo).length;
      ti += inn; to += out;
      rows.push({ k: 'row', cells: [c.name, num(inn), num(out), num(inn - out)], raw: [c.name, inn, out, inn - out] });
    });
    rows.push({ k: 'tot', cells: ['الإجمالي', num(ti), num(to), num(ti - to)], raw: ['', ti, to, ti - to] });
    return dsOf(sp.name || 'حركة الشهر', 'شهر ' + mo, [['co', 'الشركة', 's'], ['in', 'دخول', 'n'], ['out', 'خروج', 'n'], ['net', 'الصافي', 'n']], rows);
  }
  function runDups(sp) {
    const rows = [];
    [['nid', 'رقم قومي'], ['insno', 'رقم تأميني'], ['phone', 'تليفون']].forEach(([f, label]) => {
      const map = {};
      (S.emps || []).forEach((e) => { const v = String(e[f] || '').replace(/\D/g, ''); if (v.length < 7 || v.endsWith('1201087984')) return; (map[v] = map[v] || []).push(e); });
      Object.entries(map).filter(([, l]) => l.length > 1).forEach(([v, l]) => l.forEach((e) => rows.push({ k: 'row', cells: [label, v, e.name, cnm(e.cid), e.status == 'active' ? 'نشط' : 'مستقيل'], raw: [label, v, e.name, '', ''] })));
    });
    return dsOf(sp.name || 'مكررات محتملة', num(rows.length) + ' سجل مكرر محتمل', [['f', 'وجه التكرار', 's'], ['v', 'القيمة', 's'], ['name', 'الاسم', 's'], ['co', 'الشركة', 's'], ['st', 'الحالة', 's']], rows);
  }
  function runWageDist(sp) {
    const rows = [], mn = ruleAtDate(new Date().toISOString().slice(0,10)).min, bands = [[0, mn], [mn, 4000], [4000, 6000], [6000, 10000], [10000, 1e9]];
    (S.companies || []).filter((c) => !sp.co || c.id == sp.co).forEach((c) => {
      const em = (S.emps || []).filter((e) => e.cid == c.id && e.status == 'active');
      if (!em.length) return;
      const avg = em.reduce((a, e) => a + wageAt(e, new Date().toISOString().slice(0,10)).wage, 0) / em.length;
      const dist = bands.map(([a, b]) => em.filter((e) => { const w = wageAt(e, new Date().toISOString().slice(0,10)).wage; return w >= a && w < b; }).length);
      rows.push({ k: 'row', cells: [c.name, num(em.length), mm(avg), ...dist.map(num)], raw: [c.name, em.length, avg, ...dist] });
    });
    return dsOf(sp.name || 'توزيع الأجور ومتوسط كل شركة', 'للنشطين', [['co', 'الشركة', 's'], ['n', 'العدد', 'n'], ['avg', 'المتوسط', 'm'], ['b1', 'حتى ' + mn, 'n'], ['b2', mn + '–4000', 'n'], ['b3', '4000–6000', 'n'], ['b4', '6000–10000', 'n'], ['b5', 'فوق 10000', 'n']], rows);
  }
  function chartHtml(ds) {
    const counts = {};
    ds.rows.filter((r) => r.k == 'row').forEach((r) => { const k = r.cells[1] || r.cells[0]; counts[k] = (counts[k] || 0) + 1; });
    const entries = Object.entries(counts).slice(0, 10); if (entries.length < 2) return '';
    const max = Math.max(...entries.map(([, v]) => v));
    return '<div style="margin:10px 0">' + entries.map(([k, v]) => '<div style="display:flex;align-items:center;gap:8px;margin:3px 0"><span style="min-width:110px;font-size:12px">' + E(k) + '</span><span style="height:14px;background:#0B2D5B;border-radius:3px;width:' + Math.round(v / max * 55) + '%"></span><b>' + num(v) + '</b></div>').join('') + '</div>';
  }
  function illogical(sp) {
    if (sp.src != 'emp') return [];
    return applyFilter('emp', S.emps || [], sp).filter((e) => (e.end && e.start && e.end < e.start) || !(+e.wage) || (e.start && e.start > new Date().toISOString().slice(0, 10))).map((e) => e.name);
  }
  function exportGuard(sp, ds, kind) {
    const bad = illogical(sp);
    if (bad.length) toastX('تنبيه بيانات غير منطقية قبل التصدير (' + num(bad.length) + '): ' + bad.slice(0, 8).join('، '));
    const sens = sp.cols && sp.cols.some((c) => ['nid', 'phone', 'wage'].includes(c));
    const pin = ld('ins_rpt_pin', '');
    if (sens && pin) { const v = window.prompt ? window.prompt('أدخل الرقم السري لتصدير الأعمدة الحساسة') : ''; if (v !== pin) { toastX('رقم سري غير صحيح — أُلغي التصدير'); return false; } }
    markExport(sp, ds);
    const who = (() => { try { return (JSON.parse(sessionStorage.getItem('ins_sess') || '{}').u) || ''; } catch (e) { return ''; } })();
    const log = ld('ins_rpt_log', []); log.unshift({ at: Date.now(), who, kind, title: ds.title, n: ds.n, filters: { mode: sp.mode, co: sp.co, status: sp.status, from: sp.from, to: sp.to, snap: sp.snap } });
    sv('ins_rpt_log', log.slice(0, 100));
    const copies = ld('ins_rpt_exports', []); copies.unshift({ at: Date.now(), title: ds.title, sub: ds.sub, filters: log[0].filters, rows: ds.rows.filter((r) => r.k == 'row').slice(0, 500).map((r) => r.cells) });
    sv('ins_rpt_exports', copies.slice(0, 20));
    return true;
  }
  function autoName(sp, ds) { return ds.title + '-' + new Date().toISOString().slice(0, 10) + (sp.co ? '-' + cnm(sp.co) : ''); }
  function runSpec(sp) {
    curSnap = (sp.mode == 'snap' || sp.mode == 'compare') ? (sp.snap || '') : (sp.mode == 'period' ? (sp.to || '') : '');
    if (sp.src == 'emp' && sp.mode == 'compare' && sp.snap && sp.snap2) return runCompare(sp);
    if (sp.src == 'emp' && sp.mode == 'move') return runMove(sp);
    if (sp.src == 'emp' && sp.mode == 'dups') return runDups(sp);
    if (sp.src == 'emp' && sp.mode == 'wagedist') return runWageDist(sp);
    const def = SRC[sp.src] || SRC.emp;
    const cols = sp.cols.map((k) => colOf(sp.src, k)).filter(Boolean);
    let rows = applyFilter(sp.src, def.rows(), sp);
    const sk = sp.sort && colOf(sp.src, sp.sort), gk = sp.group && colOf(sp.src, sp.group);
    const cmp = (c) => (a, b) => { const x = c[3](a), y = c[3](b); const r = (c[2] == 'm' || c[2] == 'n') ? (+x || 0) - (+y || 0) : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'ar'); return r * (sp.dir < 0 ? -1 : 1); };
    rows = rows.slice();
    if (sk) rows.sort(cmp(sk));
    if (gk) { const keep = new Map(rows.map((r, i) => [r, i])); rows.sort((a, b) => String(gk[3](a) || '').localeCompare(String(gk[3](b) || ''), 'ar') || keep.get(a) - keep.get(b)); }
    // رقم الملف ترتيب لا مبلغ: لا يُجمع في صف الإجمالي (خلاف الأجر وعدد المستندات).
    const sums = (list) => cols.map((c) => (c[2] == 'm' || c[2] == 'n') && c[0] != 'fno' ? list.reduce((s, r) => s + (+c[3](r) || 0), 0) : null);
    const out = [];
    const line = (kind, list, label) => { const s = sums(list); out.push({ k: kind, raw: cols.map((c, i) => (i == 0 && s[i] == null ? label : s[i])), cells: cols.map((c, i) => (i == 0 && s[i] == null ? label : s[i] == null ? '' : showV(c[2], s[i]))) }); };
    const body = (r) => out.push({ k: 'row', raw: cols.map((c) => { const v = c[3](r); return (c[2] == 'm' || c[2] == 'n') ? (+v || 0) : (c[2] == 'd' ? dd(v) : (v == null ? '' : String(v))); }), cells: cols.map((c) => showV(c[2], c[3](r))) });
    if (gk) {
      let cur = null, buf = [];
      const flush = () => { if (buf.length) line('sub', buf, 'مجموع ' + (cur || '—') + ' (' + num(buf.length) + ')'); buf = []; };
      rows.forEach((r) => { const g = String(gk[3](r) || ''); if (cur !== null && g !== cur) flush(); cur = g; body(r); buf.push(r); });
      flush();
    } else rows.forEach(body);
    if (rows.length && cols.some((c) => c[2] == 'm' || c[2] == 'n')) line('tot', rows, 'الإجمالي (' + num(rows.length) + ')');
    const co = sp.co ? cnm(sp.co) : '';
    return { title: sp.name || (def.label + (co ? ' — ' + co : '')), sub: [co, sp.mode == 'snap' && sp.snap && ('لقطة في ' + dd(sp.snap) + ' — ' + snapLabel(sp.snapState)), sp.mode == 'period' && (sp.from || sp.to) && ('فترة ' + (sp.from ? dd(sp.from) : '…') + ' إلى ' + (sp.to ? dd(sp.to) : '…')), sp.mode != 'snap' && sp.status && (sp.status == 'active' ? 'مؤمن عليهم' : sp.status == 'resigned' ? 'مستقيلون' : sp.status), sp.q && ('بحث: ' + sp.q), 'قاعدة الاشتراك: ' + ruleTxt(ruleAtDate(reportDate()))].filter(Boolean).join(' • '), cols: cols.map((c) => ({ k: c[0], l: c[1], t: c[2] })), rows: out, n: rows.length };
  }
  const tableHtml = (ds) => '<table><thead><tr><th>م</th>' + ds.cols.map((c) => '<th>' + E(c.l) + '</th>').join('') + '</tr></thead><tbody>' +
    (() => { let i = 0; return ds.rows.map((r) => '<tr class="' + r.k + '"><td>' + (r.k == 'row' ? ++i : '') + '</td>' + r.cells.map((v, j) => '<td' + ((ds.cols[j].t == 'm' || ds.cols[j].t == 'n') ? ' class=n' : '') + '>' + E(v) + '</td>').join('') + '</tr>').join('') || '<tr><td colspan="' + (ds.cols.length + 1) + '" style="text-align:center">لا توجد بيانات مطابقة</td></tr>'; })() + '</tbody></table>';

  /* ============================ بناء المستند (75/77) ============================ */
  const CSS = "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Cairo,'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;color:#111;margin:0;font-size:12px;line-height:1.55}" +
    "h1{font-size:20px;margin:0}h2{font-size:15px;margin:16px 0 6px;color:#0B2D5B;border-bottom:2px solid #F4B400;padding-bottom:3px}" +
    ".hd{display:flex;align-items:center;gap:12px;border-bottom:3px solid #0B2D5B;padding-bottom:8px;margin-bottom:12px}.hd img{height:58px;width:auto;display:block}.hd .t{flex:1}.hd small{color:#555;display:block}" +
    "table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #999;padding:4px 6px;text-align:right;vertical-align:top}th{background:#e8eef6;font-weight:700}thead{display:table-header-group}tr{break-inside:avoid}" +
    "td.n{text-align:left;direction:ltr;white-space:nowrap}tr.sub td{background:#f2f5fa;font-weight:700}tr.tot td{background:#e8eef6;font-weight:800}" +
    ".kp{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.kp div{flex:1;min-width:120px;border:1px solid #bbb;border-radius:8px;padding:8px 10px}.kp b{display:block;font-size:17px;color:#0B2D5B}.kp span{color:#555;font-size:11px}" +
    ".sig{display:flex;gap:24px;margin-top:34px}.sig div{flex:1;text-align:center;border-top:1px solid #333;padding-top:4px}.note{color:#555;font-size:11px;margin:6px 0}" +
    ".kv{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.kv div{display:flex;gap:8px;border-bottom:1px dotted #aaa;padding:4px 0}.kv span{color:#555;min-width:110px}.kv b{flex:1}" +
    ".sheet{position:relative;overflow:hidden;page-break-after:always;break-after:page}.sheet:last-child{page-break-after:auto;break-after:auto}html.p .sheet{height:276mm}html.l .sheet{height:189mm}" +
    ".cv{height:100%;border:3px double #0B2D5B;border-radius:14px;padding:14mm 12mm;display:flex;flex-direction:column;align-items:center;text-align:center}.cv img{height:110px;width:auto;display:block;margin-bottom:6px}.cv h1{font-size:30px;margin:18px 0 4px;color:#0B2D5B}.cv .k{font-size:15px;color:#555}.cv table{margin-top:22px;font-size:14px}.cv th{width:34%}" +
    ".ck{display:flex;gap:8px;align-items:center;padding:5px 0;border-bottom:1px dotted #aaa;font-size:14px}.bx{width:16px;height:16px;border:2px solid #333;display:inline-block;text-align:center;line-height:12px;font-weight:900}.ln{border-bottom:1px solid #777;height:26px}";
  const PVCSS = "html{background:#6b6b6b}body{padding:14px 0}.np{display:none!important}.page,.sheet{background:#fff;margin:0 auto 18px;box-shadow:0 2px 14px #0008;padding:10mm}html.p .page,html.p .sheet{width:210mm}html.l .page,html.l .sheet{width:297mm}html.p .page{min-height:297mm}html.l .page{min-height:210mm}html.p .sheet{height:297mm}html.l .sheet{height:210mm}.sheet::before{content:attr(data-label);position:absolute;top:2mm;left:4mm;font-size:10px;background:#0B2D5B;color:#fff;border-radius:10px;padding:0 8px}";
  // o: { title, sub, body } أو { sheets:[{label, html}] }
  function docHtml(o, orient, pv) {
    const L = orient == 'landscape';
    const head = '<div class="hd">' + logoImg() + '<div class="t"><h1>' + E(o.title) + '</h1>' + (o.sub ? '<small>' + E(o.sub) + '</small>' : '') + '</div><div style="text-align:left"><small>تاريخ الإصدار: ' + E(new Date().toLocaleDateString('ar-EG')) + '</small></div></div>';
    const body = o.sheets ? o.sheets.map((s) => '<section class="sheet" data-label="' + E(s.label || '') + '">' + s.html + '</section>').join('') : '<div class="page">' + head + o.body + '</div>';
    return '<!DOCTYPE html><html lang="ar" dir="rtl" class="' + (L ? 'l' : 'p') + '"><head><meta charset="utf-8"><title>' + E(o.title) + '</title><style>' + CSS + '@page{size:A4 ' + (L ? 'landscape' : 'portrait') + ';margin:10mm}' + (pv ? PVCSS : '') + '</style></head><body>' + body + '</body></html>';
  }

  /* ============================ الطباعة وPDF (71/75/76/78) ============================ */
  function printViaFrame(html) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-99px'; document.body.appendChild(f);
    const d = f.contentWindow.document; d.open(); d.write(html); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { toastX('الطباعة غير متاحة في هذا العرض'); } setTimeout(() => f.remove(), 60000); }, 500);
  }
  async function doPrint(html, duplex) {
    if (window.desk && desk.printHtml) {
      try { const r = await desk.printHtml(html, { duplex: !!duplex }); if (r && !r.ok && r.err && !/cancel/i.test(r.err)) toastX('تعذرت الطباعة: ' + r.err); } catch (e) { toastX('تعذرت الطباعة'); }
    } else printViaFrame(html);
  }
  async function doPdf(html, filename) {
    if (window.desk && typeof desk.pdf === 'function') {
      try {
        const r = await desk.pdf(html, { filename: safeName(filename) });
        if (r && r.ok) { toastX('تم حفظ ملف PDF', 1); return r; }
        if (r && !r.cancel) toastX('تعذر إنشاء PDF: ' + (r.err || ''));
        return r || { ok: false };
      } catch (e) { toastX('تعذر إنشاء PDF'); return { ok: false }; }
    }
    toastX('في نافذة الطباعة اختر الطابعة «حفظ كـ PDF» (Save as PDF). التصدير المباشر يحتاج مثبّتًا مبنيًا من الإصدار 15.6', 1);
    printViaFrame(html);
    return { ok: false, reason: 'print-frame' };
  }
  /* بناء مصنف Excel بهوية أمان (15.11.44): اللوجو الكامل الأزرق أعلى
     كل ورقة، العنوان والوصف (الفترة/اللقطة/الشركة)، ترويسة كحلي
     #0B2D5B بخط أبيض عريض، حدود رفيعة، RTL، طباعة A4. الاستمارات
     الرسمية ونموذج 2 لا يمران من هنا أبداً. */
  async function buildXlsx(sheets, title, sub) {
    let EJ;
    try { EJ = await loadExcelJS(); } catch (e) { return null; }
    const wb = new EJ.Workbook(); wb.creator = 'Aman System';
    const logoB64 = LOGO_LOCKUP.replace(/^data:image\/png;base64,/, '');
    const imgId = wb.addImage({ base64: logoB64, extension: 'png' });
    const thin = { style: 'thin', color: { argb: 'FFB0B0B0' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };
    sheets.forEach((sh, i) => {
      const ws = wb.addWorksheet(String(sh.name || ('ورقة' + (i + 1))).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || ('ورقة' + (i + 1)), { views: [{ rightToLeft: true }] });
      const widths = sh.cols.map((c, j) => Math.min(38, Math.max((c.t == 'm' ? 16 : 10), (c.l || c.label || '').length + 2, ...sh.rows.slice(0, 200).map((r) => String(r.raw[j] == null ? '' : r.raw[j]).length + 2))));
      ws.columns = widths.map((w) => ({ width: w }));
      for (let r = 1; r <= 3; r++) ws.getRow(r).height = 24;
      const px = widths.map((w) => w * 7 + 5), totalPx = px.reduce((a, b) => a + b, 0);
      let want = (totalPx - 68) / 2, nativeCol = 0, nativeColOff = 0;
      for (let j = 0; j < widths.length; j++) { if (want < px[j]) { nativeCol = j; nativeColOff = Math.round(want * 9525); break; } want -= px[j]; }
      ws.addImage(imgId, { tl: { nativeCol, nativeColOff, nativeRow: 0, nativeRowOff: 38100 }, ext: { width: 186, height: 96 } });
      const last = String.fromCharCode(64 + Math.min(sh.cols.length, 26));
      ws.mergeCells('A4:' + last + '4');
      const tc = ws.getCell('A4'); tc.value = title || sh.name || 'تقرير';
      tc.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0B2D5B' } };
      tc.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(4).height = 28;
      let hr = 5;
      if (sub) { ws.mergeCells('A5:' + last + '5'); const sc = ws.getCell('A5'); sc.value = sub; sc.font = { name: 'Calibri', size: 11, color: { argb: 'FF555555' } }; sc.alignment = { horizontal: 'center', vertical: 'middle' }; hr = 6; }
      sh.cols.forEach((c, j) => {
        const cell = ws.getRow(hr).getCell(j + 1); cell.value = c.l;
        cell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2D5B' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = border;
      });
      ws.getRow(hr).height = 30;
      sh.rows.forEach((r, ri) => {
        const row = ws.getRow(hr + 1 + ri); row.height = 19;
        r.raw.forEach((v, j) => {
          const cell = row.getCell(j + 1); cell.value = v;
          cell.font = { name: 'Calibri', size: 11, bold: r.k == 'tot' || r.k == 'sub' };
          if (r.k == 'tot' || r.k == 'sub') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4B400' } };
          cell.alignment = { horizontal: j === 0 ? 'right' : 'center', vertical: 'middle' }; cell.border = border;
          if (sh.cols[j] && sh.cols[j].t == 'm') cell.numFmt = '#,##0.00';
        });
      });
      ws.pageSetup = { orientation: sh.cols.length > 6 ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
      ws.printTitleRows = hr + ':' + hr;
    });
    return wb.xlsx.writeBuffer();
  }
  async function saveXlsx(sheets, filename, title, sub) {
    const data = await buildXlsx(sheets, title || filename, sub);
    if (!data) return toastX('تعذر تحميل مكتبة Excel');
    try { const dl = await getDL(); await dl.save({ filename: safeName(filename) + '.xlsx', data }); toastX('تم حفظ ملف Excel', 1); } catch (e) { if (!e || e.code != 'declined') toastX('تعذر الحفظ'); }
  }

  /* ============================ المشاركة العامة (15.11.20) ============================
     مساعد مشاركة عام لأي ملف في التطبيق — ليس حصراً على تقرير المحاسب:
     - أندرويد: ورقة مشاركة النظام عبر إضافتي Capacitor (Share + Filesystem)؛
       المستخدم يختار واتساب أو أي تطبيق، ثم الشخص من داخل ذلك التطبيق.
     - ديسكتوب (Electron): حفظ الملف عبر desk:saveFile ثم فتح واتساب ويب؛
       إن حُفظ رقم المحاسب (ins_wa_acct) يُفتح شاته مباشرة برابط wa.me.
     - غير ذلك: حفظ الملف فقط. لا إرسال تلقائي أبداً. */
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  function capPlugins() { try { const C = window.Capacitor; return (C && C.Plugins) ? C.Plugins : null; } catch (e) { return null; } }
  function isNative() { try { const C = window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); } catch (e) { return false; } }
  function waNumber() { try { return localStorage.getItem('ins_wa_acct') || ''; } catch (e) { return ''; } }
  function b64Of(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  /* مشاركة ملف أو أكثر: قائمة [{filename, data, mime, path}] — path يعني
     الملف محفوظ already على الديسكتوب (لا يُعاد حفظه). */
  async function shareFiles(list) {
    const core = F2();
    const P = capPlugins();
    const env = {
      isAndroid: isNative(),
      isDesktop: !!(window.desk),
      hasShare: !!(P && P.Share && typeof P.Share.share === 'function'),
      hasFilesystem: !!(P && P.Filesystem && typeof P.Filesystem.writeFile === 'function'),
      hasSaveFile: !!(window.desk && typeof desk.saveFile === 'function'),
    };
    const target = (core && typeof core.shareTarget === 'function') ? core.shareTarget(env) : 'save';
    const fileBytes = (f) => (typeof f.data === 'string' ? new TextEncoder().encode(f.data) : new Uint8Array(f.data || []));
    if (target === 'native') {
      try {
        const urls = [];
        for (const f of list) {
          if (f.data == null) continue; // ملف محفوظ already بلا بايتات — لا يمكن إرفاقه من الورقة
          const filename = safeName(f.filename || 'ملف');
          const bytes = fileBytes(f);
          await P.Filesystem.writeFile({ path: filename, data: b64Of(bytes), directory: 'CACHE' });
          const uri = await P.Filesystem.getUri({ path: filename, directory: 'CACHE' });
          urls.push(uri.uri);
        }
        if (!urls.length) { toastX('لا توجد ملفات للمشاركة'); return { ok: false }; }
        const opts = { title: 'Aman System', text: (core && core.waText) ? core.waText(list[0].filename) : (list[0].filename || 'ملف'), dialogTitle: 'مشاركة عبر' };
        if (urls.length === 1) opts.url = urls[0]; else opts.files = urls;
        await P.Share.share(opts);
        return { ok: true, via: 'native' };
      } catch (e) { toastX('تعذرت المشاركة'); return { ok: false, err: String((e && e.message) || e) }; }
    }
    if (target === 'wa-web') {
      try {
        let firstPath = null;
        for (const f of list) {
          if (f.path) { if (!firstPath) firstPath = f.path; continue; }
          const filename = safeName(f.filename || 'ملف');
          const bytes = fileBytes(f);
          const r = await desk.saveFile({ filename, data: b64Of(bytes), mime: f.mime || '' });
          if (!r || !r.ok) return { ok: false, cancel: !!(r && r.cancel) };
          if (!firstPath) firstPath = r.path;
        }
        if (!firstPath) { toastX('لا توجد ملفات للمشاركة'); return { ok: false }; }
        return shareSavedFile(firstPath, list[0].filename);
      } catch (e) { toastX('تعذرت المشاركة'); return { ok: false }; }
    }
    try {
      const dl = await getDL();
      for (const f of list) {
        if (f.path || f.data == null) continue;
        await dl.save({ filename: safeName(f.filename || 'ملف'), data: fileBytes(f) });
      }
      toastX('تم حفظ الملفات', 1);
      return { ok: true, via: 'save' };
    } catch (e) { if (!e || e.code != 'declined') toastX('تعذر الحفظ'); return { ok: false }; }
  }
  async function shareFile(o) { return shareFiles([o]); }
  function shareSavedFile(path, filename) {
    const core = F2();
    const url = (core && typeof core.waShareUrl === 'function') ? core.waShareUrl(waNumber(), filename) : 'https://web.whatsapp.com/';
    try { window.open(url, '_blank'); } catch (e) { /* لا شيء */ }
    toastX('تم حفظ الملف — افتح واتساب ويب وأرفقه (علامة المشبك)', 1);
    return { ok: true, via: 'wa-web', path };
  }
  /* مشاركة التقرير الحالي من نافذة «طباعة / تصدير»: Excel إن وُجدت جداول، وإلا HTML. */
  async function shareCurrent() {
    if (typeof _r === 'undefined' || !_r) return;
    closeM();
    try {
      if (typeof window.reportXlsxBytes === 'function') {
        const b = await window.reportXlsxBytes();
        if (b && b.bytes) return shareFile({ filename: b.filename, data: b.bytes, mime: XLSX_MIME });
      }
    } catch (e) { /* لا شيء — ننتقل لمشاركة HTML */ }
    return shareFile({ filename: 'report-' + cur + '-' + today() + '.html', data: _r.h, mime: 'text/html' });
  }
  /* مشاركة المستند المعايَن في شريط المعاينة: PDF محفوظ على الديسكتوب، وإلا Excel، وإلا HTML. */
  async function sharePreview(o, orient) {
    if (window.desk && typeof desk.pdf === 'function') {
      const r = await doPdf(o.build(orient, false), o.title);
      if (r && r.ok && r.path) return shareSavedFile(r.path, safeName(o.title) + '.pdf');
      if (r && r.cancel) return { ok: false, cancel: true };
    }
    if (typeof o.xlsxBytes === 'function') {
      try {
        const b = await o.xlsxBytes();
        if (b) return shareFile({ filename: safeName(o.title) + '.xlsx', data: b, mime: XLSX_MIME });
      } catch (e) { /* لا شيء — ننتقل لمشاركة HTML */ }
    }
    return shareFile({ filename: safeName(o.title) + '.html', data: o.build(orient, false), mime: 'text/html' });
  }

  /* معاينة داخل الصفحة: o = { title, build(orient, pv)->html, orient, sides, xlsx() } */
  function closePreview() { const o = q$('#rpv'); if (o) { document.removeEventListener('keydown', escKey, true); o.remove(); } }
  const escKey = (e) => { if (e.key == 'Escape') { e.stopPropagation(); closePreview(); } };
  function preview(o) {
    closePreview();
    let orient = o.orient || 'portrait', zoom = 1;
    const ov = document.createElement('div'); ov.id = 'rpv'; ov.className = 'rpv'; ov.setAttribute('dir', 'rtl');
    ov.innerHTML = '<div class="rpv-bar"><b class="rpv-t">' + E(o.title) + '</b><span class="rpv-sp"></span>' +
      '<label class="rpv-l">الاتجاه <select id="rpv-or"><option value="portrait">عمودي</option><option value="landscape">أفقي</option></select></label>' +
      (o.sides ? '<label class="rpv-l"><input type="checkbox" id="rpv-dx" checked> طباعة الوجهين</label>' : '') +
      '<span class="rpv-z"><button type="button" id="rpv-zm" aria-label="تصغير">−</button><span id="rpv-zl">١٠٠٪</span><button type="button" id="rpv-zp" aria-label="تكبير">+</button></span>' +
      (o.xlsx ? '<button type="button" class="btn s sm" id="rpv-x">Excel</button>' : '') +
      '<button type="button" class="btn s sm" id="rpv-pdf">PDF</button><button type="button" class="btn s sm" id="rpv-sh">مشاركة</button><button type="button" class="btn sm" id="rpv-pr">طباعة</button><button type="button" class="rpv-c" id="rpv-cl" aria-label="إغلاق">×</button></div>' +
      '<iframe id="rpv-f" title="معاينة الطباعة"></iframe>';
    document.body.appendChild(ov);
    const fr = q$('#rpv-f', ov), sel = q$('#rpv-or', ov); sel.value = orient;
    const paint = () => { fr.onload = () => { try { fr.contentDocument.body.style.zoom = zoom; } catch (e) { /* لا شيء */ } }; fr.srcdoc = o.build(orient, true); };
    const dx = () => { const c = q$('#rpv-dx', ov); return c ? c.checked : false; };
    sel.onchange = () => { orient = sel.value; paint(); };
    q$('#rpv-zm', ov).onclick = () => { zoom = Math.max(.4, +(zoom - .1).toFixed(2)); q$('#rpv-zl', ov).textContent = num(Math.round(zoom * 100)) + '٪'; try { fr.contentDocument.body.style.zoom = zoom; } catch (e) { /* لا شيء */ } };
    q$('#rpv-zp', ov).onclick = () => { zoom = Math.min(2, +(zoom + .1).toFixed(2)); q$('#rpv-zl', ov).textContent = num(Math.round(zoom * 100)) + '٪'; try { fr.contentDocument.body.style.zoom = zoom; } catch (e) { /* لا شيء */ } };
    q$('#rpv-pr', ov).onclick = () => doPrint(o.build(orient, false), o.sides && dx());
    q$('#rpv-pdf', ov).onclick = () => doPdf(o.build(orient, false), o.title);
    q$('#rpv-sh', ov).onclick = () => sharePreview(o, orient);
    if (o.xlsx) q$('#rpv-x', ov).onclick = () => o.xlsx();
    q$('#rpv-cl', ov).onclick = closePreview;
    document.addEventListener('keydown', escKey, true);
    paint();
    q$('#rpv-pr', ov).focus();
  }
  const previewDoc = (o, orient) => preview({ title: o.title, orient, sides: !!o.sheets && o.sheets.length > 1 && o.sides, xlsx: o.xlsx, xlsxBytes: o.xlsxBytes, build: (or, pv) => docHtml(o, or, pv) });

  /* ============================ التقرير الشهري (72) ============================ */
  const mo0 = () => new Date().toISOString().slice(0, 7);
  const prevMo = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  function monthDoc(mo, co) {
    const EE = (S.emps || []).filter((e) => !co || e.cid == co);
    const ins = EE.filter((e) => insIn(e, mo));
    const hires = EE.filter((e) => String(e.start || '').slice(0, 7) == mo);
    const leaves = EE.filter((e) => !isAct(e) && String(e.end || '').slice(0, 7) == mo);
    const tot = ins.reduce((o, e) => { const c = calcAt(e, mo); o.w += c.w; o.a += c.a; o.b += c.b; return o; }, { w: 0, a: 0, b: 0 });
    const pend = (typeof Q === 'function' ? Q() : []).filter((r) => r.status == QS[0] && (!co || (r.cid ? r.cid == co : r.cname == cnm(co)))).length;
    const comps = (S.companies || []).filter((c) => !co || c.id == co).map((c) => { const l = ins.filter((e) => e.cid == c.id); const t = l.reduce((o, e) => { const k = calcAt(e, mo); o.w += k.w; o.a += k.a; o.b += k.b; return o; }, { w: 0, a: 0, b: 0 }); return { c, n: l.length, h: hires.filter((e) => e.cid == c.id).length, l: leaves.filter((e) => e.cid == c.id).length, ...t }; });
    const mk = (cols, rows) => { const ds = { cols: cols.map(([k, l, t]) => ({ k, l, t })), rows: [], n: rows.length }; rows.forEach((r) => ds.rows.push({ k: 'row', raw: cols.map((c, i) => (c[2] == 'm' || c[2] == 'n') ? +r[i] || 0 : (r[i] == null ? '' : String(r[i]))), cells: cols.map((c, i) => showV(c[2], r[i])) })); return ds; };
    const dsC = mk([['c', 'الشركة', 't'], ['n', 'المؤمن عليهم خلال الشهر', 'n'], ['h', 'التحاقات', 'n'], ['l', 'استقالات', 'n'], ['w', 'الأجور التأمينية', 'm'], ['a', 'حصة العاملين', 'm'], ['b', 'حصة أصحاب العمل', 'm'], ['t', 'الإجمالي المستحق', 'm']], comps.map((x) => [x.c.name, x.n, x.h, x.l, x.w, x.a, x.b, x.a + x.b]));
    const dsH = mk([['n', 'الاسم', 't'], ['c', 'الشركة', 't'], ['j', 'الوظيفة', 't'], ['d', 'تاريخ الالتحاق', 'd'], ['w', 'الأجر', 'm']], hires.map((e) => [e.name, cnm(e.cid), e.job, e.start, wageAt(e, e.start).wage]));
    const dsL = mk([['n', 'الاسم', 't'], ['c', 'الشركة', 't'], ['j', 'الوظيفة', 't'], ['d', 'تاريخ الاستقالة', 'd'], ['t', 'السبب', 't']], leaves.map((e) => [e.name, cnm(e.cid), e.job, e.end, e.rtype || 'استقالة']));
    const dsR = mk([['n', 'الاسم', 't'], ['c', 'الشركة', 't'], ['j', 'الوظيفة', 't'], ['w', 'الأجر', 'm'], ['wf', 'تاريخ سريان الأجر', 'd'], ['rule', 'قاعدة الاشتراك', 't'], ['i', 'الأجر التأميني', 'm'], ['a', 'حصة العامل', 'm'], ['b', 'حصة صاحب العمل', 'm']], ins.map((e) => { const k = calcAt(e, mo); return [e.name, cnm(e.cid), e.job, k.rawWage, k.wageFrom, ruleTxt(k.rule), k.w, k.a, k.b]; }));
    const title = 'التقرير الشهري — ' + (typeof my === 'function' ? my(mo) : mo) + (co ? ' — ' + cnm(co) : '');
    const kp = [['المؤمن عليهم خلال الشهر', num(ins.length)], ['التحاقات جديدة', num(hires.length)], ['استقالات', num(leaves.length)], ['طلبات دخول بانتظار الاعتماد', num(pend)], ['الأجور التأمينية', mny(tot.w)], ['المستحق للتأمينات', mny(tot.a + tot.b)]];
    const body = '<div class="kp">' + kp.map(([l, v]) => '<div><b>' + v + '</b><span>' + E(l) + '</span></div>').join('') + '</div>' +
      '<p class="note">المحتسب: كل من كان مؤمنًا عليه في أي يوم من الشهر، بالأجر وقاعدة الاشتراك الساريين في شهر التقرير (' + E(ruleTxt(ruleAtDate(mo + '-01'))) + '). الأجر الأقدم من أول فترة معروفة يظهر كأقرب أجر معروف ويحتاج مراجعة.</p>' +
      '<h2>ملخص الشركات</h2>' + tableHtml(dsC) + '<h2>الالتحاقات الجديدة (' + num(hires.length) + ')</h2>' + tableHtml(dsH) + '<h2>الاستقالات (' + num(leaves.length) + ')</h2>' + tableHtml(dsL);
    const sheets = [{ name: 'ملخص الشركات', ...dsC }, { name: 'الالتحاقات', ...dsH }, { name: 'الاستقالات', ...dsL }, { name: 'كشف الشهر', ...dsR }];
    const fname = 'تقرير-شهري-' + mo + (co ? '-' + cnm(co) : '');
    return { title, sub: 'تقرير شهري • قاعدة الاشتراك: ' + ruleTxt(ruleAtDate(mo + '-01')), body, xlsx: () => saveXlsx(sheets, fname, title), xlsxBytes: () => buildXlsx(sheets, title) };
  }

  /* ============================ توقع زيادات يناير (73) ============================ */
  const fcDefaults = () => { const before = ruleAtDate('2026-12-31'), after = ruleAtDate('2027-01-01'); return { min: after.min, max: after.max, emp: after.emp, er: after.er, raise: 0, co: '', _before: before }; };
  const fcGet = () => Object.assign(fcDefaults(), ld(FCKEY, {}));
  function forecast(fc) {
    const cur = ruleAtDate('2026-12-31');
    const rows = (S.emps || []).filter((e) => isAct(e) && (!fc.co || e.cid == fc.co)).map((e) => {
      const raw = wageAt(e, '2026-12-31').wage, w0 = clamp(raw, cur.min, cur.max), wg1 = raw * (1 + (+fc.raise || 0) / 100), w1 = clamp(wg1, +fc.min, +fc.max);
      const a0 = w0 * cur.emp / 100, b0 = w0 * cur.er / 100, a1 = w1 * fc.emp / 100, b1 = w1 * fc.er / 100;
      return { e, raw, belowMin: raw < +fc.min, w0, w1, a0, b0, a1, b1, t0: a0 + b0, t1: a1 + b1, d: a1 + b1 - a0 - b0 };
    });
    const sum = (l) => l.reduce((o, r) => { ['w0', 'w1', 'a0', 'b0', 'a1', 'b1', 't0', 't1', 'd'].forEach((k) => { o[k] += r[k]; }); o.n++; return o; }, { w0: 0, w1: 0, a0: 0, b0: 0, a1: 0, b1: 0, t0: 0, t1: 0, d: 0, n: 0 });
    const byCo = (S.companies || []).filter((c) => !fc.co || c.id == fc.co).map((c) => ({ c, ...sum(rows.filter((r) => r.e.cid == c.id)) })).filter((x) => x.n);
    return { cur, rows, tot: sum(rows), byCo, affected: rows.filter((r) => Math.abs(r.d) > 0.005 || Math.abs(r.w1 - r.w0) > 0.005) };
  }
  function forecastDoc(fc) {
    const f = forecast(fc), t = f.tot;
    const mk = (cols, rows) => { const ds = { cols: cols.map(([k, l, ty]) => ({ k, l, t: ty })), rows: [], n: rows.length }; rows.forEach((r) => ds.rows.push({ k: r.k || 'row', raw: cols.map((c, i) => (c[2] == 'm' || c[2] == 'n') ? +r.v[i] || 0 : (r.v[i] == null ? '' : String(r.v[i]))), cells: cols.map((c, i) => showV(c[2], r.v[i])) })); return ds; };
    const dsC = mk([['c', 'الشركة', 't'], ['n', 'المؤمن عليهم', 'n'], ['t0', 'المستحق شهريًا الآن', 'm'], ['t1', 'المتوقع بعد يناير', 'm'], ['d', 'الفرق الشهري', 'm'], ['y', 'الفرق السنوي', 'm']],
      f.byCo.map((x) => ({ v: [x.c.name, x.n, x.t0, x.t1, x.d, x.d * 12] })).concat(f.byCo.length > 1 ? [{ k: 'tot', v: ['الإجمالي', t.n, t.t0, t.t1, t.d, t.d * 12] }] : []));
    const dsE = mk([['n', 'الاسم', 't'], ['c', 'الشركة', 't'], ['wg', 'الأجر', 'm'], ['w0', 'الأجر التأميني الآن', 'm'], ['w1', 'الأجر التأميني بعد يناير', 'm'], ['t0', 'المستحق الآن', 'm'], ['t1', 'المستحق بعد يناير', 'm'], ['d', 'الفرق الشهري', 'm']],
      f.affected.sort((p, q) => q.d - p.d).map((r) => ({ v: [r.e.name, cnm(r.e.cid), r.raw, r.w0, r.w1, r.t0, r.t1, r.d] })));
    const kp = [['المستحق شهريًا الآن', mny(t.t0)], ['المتوقع بعد يناير', mny(t.t1)], ['الفرق شهريًا', (t.d >= 0 ? '+' : '−') + mny(Math.abs(t.d))], ['الفرق سنويًا', (t.d >= 0 ? '+' : '−') + mny(Math.abs(t.d * 12))], ['موظفون تتغير اشتراكاتهم', num(f.affected.length) + ' من ' + num(t.n)]];
    const body = '<div class="kp">' + kp.map(([l, v]) => '<div><b>' + E(v) + '</b><span>' + E(l) + '</span></div>').join('') + '</div>' +
      '<p class="note">الفروض: الحد الأدنى ' + mny(fc.min) + ' • الحد الأقصى ' + mny(fc.max) + ' • حصة العامل ' + pct(fc.emp) + '٪ • حصة صاحب العمل ' + pct(fc.er) + '٪' + (+fc.raise ? ' • زيادة أجور ' + num(fc.raise) + '٪' : '') + ' (مقابل الحالي: ' + mny(f.cur.min) + ' / ' + mny(f.cur.max) + ' / ' + pct(f.cur.emp) + '٪ / ' + pct(f.cur.er) + '٪). تقدير للتخطيط وليس إشعارًا رسميًا؛ يُراجَع مع الهيئة القومية للتأمين الاجتماعي (القانون 148 لسنة 2019).</p>' +
      '<h2>حسب الشركة</h2>' + tableHtml(dsC) + '<h2>الموظفون الذين تتغير اشتراكاتهم (' + num(f.affected.length) + ')</h2>' + tableHtml(dsE);
    const sheets = [{ name: 'حسب الشركة', ...dsC }, { name: 'الموظفون', ...dsE }];
    return { title: 'توقع زيادات يناير 2027 على الاشتراكات' + (fc.co ? ' — ' + cnm(fc.co) : ''), sub: 'القانون 148 لسنة 2019', body, xlsx: () => saveXlsx(sheets, 'توقع-زيادات-يناير', 'توقع زيادات يناير'), xlsxBytes: () => buildXlsx(sheets, 'توقع زيادات يناير') };
  }

  /* ============================ ملف الموظف الكامل (74) ============================ */
  const kvh = (pairs) => '<div class="kv">' + pairs.filter((p) => p[1] != null && p[1] !== '').map(([k, v]) => '<div><span>' + E(k) + '</span><b>' + E(v) + '</b></div>').join('') + '</div>';
  function empInfo(e) {
    let n = null; try { n = window.a9 && a9.nid ? a9.nid(String(e.nid || '').replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)) : null; } catch (x) { n = null; }
    return n && n.valid ? n : null;
  }
  function empFullDoc(e) {
    const c = shares(e), n = empInfo(e), fno = (typeof FNM === 'function' ? FNM().get(e.id) : '') || '';
    const age = n && n.birth ? Math.floor((Date.now() - new Date(n.birth + 'T00:00:00').getTime()) / 31557600000) : '';
    const sec = (t, h) => '<h2>' + E(t) + '</h2>' + h;
    const ds = (cols, rows) => tableHtml({ cols: cols.map((x) => ({ l: x, t: 't' })), rows: rows.map((r) => ({ k: 'row', cells: r })) });
    const docs = (e.docs || []).map((d) => [d.kind || '', d.name || '', d.size ? Math.round(d.size / 1024) + ' ك.ب' : '']);
    const moves = [...(e.moves || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((m) => [dd(m.date), m.fromName || cnm(m.from), m.toName || cnm(m.to), m.note || '']);
    const notes = (e.notes || []).filter((x) => !x.arch).sort((a, b) => (!!b.pin - !!a.pin) || (b.t - a.t)).map((x) => [new Date(x.t).toLocaleDateString('ar-EG'), (x.pin ? '📌 ' : '') + x.text, x.u || '']);
    const tl = (S.log || []).filter((l) => l.eid == e.id).slice(0, 40).map((l) => [new Date(l.t).toLocaleString('ar-EG'), l.a || '', l.d || '', l.u || '']);
    const body = sec('البيانات الأساسية', kvh([['الاسم', e.name], ['الكود', e.code], ['رقم الملف', fno ? num(fno) : ''], ['الشركة', cnm(e.cid)], ['الوظيفة', e.job], ['الرقم القومي', e.nid], ['الرقم التأميني', e.insno], ['النوع', n && n.gender], ['تاريخ الميلاد', n && n.birth ? dd(n.birth) : ''], ['السن', age !== '' ? num(age) + ' سنة' : ''], ['الحالة', isAct(e) ? 'مؤمن عليه' : (e.rtype || 'مستقيل')], ['تاريخ الالتحاق', dd(e.start)], ['تاريخ الاستقالة', isAct(e) ? '' : dd(e.end)], ['طلب الالتحاق', e.reqIn ? e.reqIn + (e.reqInDate ? ' — ' + dd(e.reqInDate) : '') : ''], ['طلب الاستقالة', e.reqOut ? e.reqOut + (e.reqOutDate ? ' — ' + dd(e.reqOutDate) : '') : ''], ['انتهاء بطاقة الرقم القومي', dd(e.nidExp)]])) +
      sec('التأمينات', kvh([['الأجر المسجّل', mny(c.rawWage)], ['الأجر الشامل', mny(c.total)], ['تاريخ سريان الأجر', dd(c.wageFrom)], ['قاعدة الاشتراك', ruleTxt(c.rule)], ['الأجر التأميني', isAct(e) ? mny(c.w) : '—'], ['حصة العامل (' + pct(c.rule.emp) + '٪)', isAct(e) ? mm(c.a) + ' ج.م' : '—'], ['حصة صاحب العمل (' + pct(c.rule.er) + '٪)', isAct(e) ? mm(c.b) + ' ج.م' : '—'], ['الإجمالي الشهري', isAct(e) ? mm(c.a + c.b) + ' ج.م' : '—']])) +
      sec('سجل الأجر', (e.wageHist || []).length ? ds(['من', 'إلى', 'تأميني', 'شامل', 'طريقة الشامل', 'السبب', 'المصدر'], [...e.wageHist].sort((a,b)=>String(b.from).localeCompare(String(a.from))).map((w) => [dd(w.from), w.to ? dd(w.to) : 'حتى الآن', mny(w.wage), mny(w.total), w.totalMode == 'manual' ? 'يدوي' : 'تلقائي ×1.3', w.reason || '', w.source || ''])) : '<p class="note">لا توجد فترات أجر مسجلة.</p>') +
      sec('المستندات (' + num(docs.length) + ')', docs.length ? ds(['النوع', 'اسم الملف', 'الحجم'], docs) : '<p class="note">لا توجد مستندات.</p>') +
      (moves.length ? sec('سجل الانتقال بين المنشآت', ds(['التاريخ', 'من', 'إلى', 'ملاحظة'], moves)) : '') +
      (notes.length ? sec('الملاحظات', ds(['التاريخ', 'الملاحظة', 'بواسطة'], notes)) : '') +
      (tl.length ? sec('آخر العمليات على الملف', ds(['الوقت', 'العملية', 'التفاصيل', 'المستخدم'], tl)) : '');
    return { title: 'ملف الموظف الكامل — ' + e.name, sub: cnm(e.cid) + (e.job ? ' • ' + e.job : ''), body };
  }

  /* ============================ القوالب (77) والوجهان (78) ============================ */
  const DOCK = ['التحاق', 'استقالة', 'عقد العمل', 'بطاقة الرقم القومي', 'شهادة الميلاد', 'المؤهل الدراسي', 'تقرير الكشف الطبي 111', 'صحيفة الحالة الجنائية (فيش)'];
  function folderSheets(e) {
    const fno = (typeof FNM === 'function' ? FNM().get(e.id) : '') || '';
    const has = new Set((e.docs || []).map((d) => d.kind));
    const front = '<div class="cv">' + logoImg() + '<h1>ملف المؤمن عليه</h1><div class="k">' + E(cnm(e.cid)) + '</div>' +
      '<h1 style="font-size:34px;margin-top:30px">' + E(e.name) + '</h1><table><tbody>' +
      [['رقم الملف', fno ? num(fno) : ''], ['الكود', e.code], ['الرقم التأميني', e.insno], ['الرقم القومي', e.nid], ['الوظيفة', e.job], ['تاريخ الالتحاق', dd(e.start)], ['الحالة', isAct(e) ? 'مؤمن عليه' : (e.rtype || 'مستقيل') + (e.end ? ' — ' + dd(e.end) : '')]].map(([k, v]) => '<tr><th>' + E(k) + '</th><td>' + E(v == null ? '' : v) + '</td></tr>').join('') + '</tbody></table></div>';
    const back = '<div style="padding:4mm 2mm"><h2 style="margin-top:0">محتويات الملف</h2>' + DOCK.map((k) => '<div class="ck"><span class="bx">' + (has.has(k) ? '✓' : '') + '</span>' + E(k) + '</div>').join('') +
      '<h2>ملاحظات</h2>' + '<div class="ln"></div>'.repeat(7) + '<div class="sig"><div>مسؤول الملف</div><div>المراجع</div></div></div>';
    return [{ label: 'الوجه — ' + e.name, html: front }, { label: 'الظهر — ' + e.name, html: back }];
  }
  /* ---------- نموذج 2 — تحديث بيانات أجور المؤمن عليهم ---------- */
  // يُسلَّم للتأمينات في يناير كملف Excel. حقول الشركة (قطاع المنشأة،
  // السجل التجاري، السجل التجاري الموحد، السجل الضريبي) تُحفظ مرة
  // واحدة مع الشركة. الطباعة على الموكب v2: بلا قسم «بيانات مقدم
  // الطلب / المنشأة» — الإقرار باسم مقدم الطلب (من الإعدادات) فقط.
  // لا استبعاد صامت لمن بلا رقم تأميني أبداً: التنبيه أولاً،
  // والتصدير/الطباعة يعرضان تأكيداً يسرد من لم يُحسم.
  function f2Data() {
    const core = F2();
    if (!core || typeof core.form2Build !== 'function') return null;
    const f = ST.f2;
    if (!f.co || !f.issued) return null;
    const d = core.form2Build({ emps: S.emps || [], companies: S.companies || [], cfg: S.cfg, app: AP(), coId: f.co, month: f.mo, issued: f.issued, today: today() });
    return d && d.ok ? d : null;
  }
  function tabForm2() {
    const f = ST.f2;
    const cos = S.companies || [];
    const co = cos.find((c) => c.id === f.co) || null;
    // تهيئة حقول رأس الشركة عند تغيير الشركة المختارة
    if (co && f._co !== co.id) { f._co = co.id; f.sector = co.sector || ''; f.comReg = co.comReg || ''; f.comRegU = co.comRegU || ''; f.taxReg = co.taxReg || ''; f.excl = []; }
    if (!co && f._co) { f._co = ''; }
    const d = f2Data();
    const opts = '<option value="">— اختر الشركة —</option>' + cos.map((c) => '<option value="' + E(c.id) + '"' + (f.co === c.id ? ' selected' : '') + '>' + E(c.name) + '</option>').join('');
    let h = '<div class="card"><h3>نموذج 2 — تحديث بيانات أجور المؤمن عليهم</h3>'
      + '<p class="mut">يُسلَّم للتأمينات في يناير من كل سنة كملف Excel. اختر الشركة وأدخل تاريخ التحرير مرة واحدة، ثم راجع الجدول والتنبيهات قبل التصدير أو الطباعة. الطباعة على ورق A4 أبيض أفقي وترسم النموذج كاملاً (الرأس والجدول والإقرار).</p>'
      + '<div class="rpx-r"><div><label>الشركة</label><select data-f="f2.co">' + opts + '</select></div>'
      + '<div><label>شهر التحديث</label><input type="month" data-f="f2.mo" value="' + E(f.mo) + '"></div>'
      + '<div><label>تاريخ التحرير (تحريراً في)</label><input type="date" data-f="f2.issued" value="' + E(f.issued) + '"></div></div>';
    if (co) {
      h += '<p style="margin:12px 0 4px"><b>بيانات الشركة</b> <span class="mut">(تُحفظ مرة واحدة مع الشركة)</span></p>'
        + '<div class="rpx-r"><div><label>قطاع المنشأة</label><input data-f="f2.sector" value="' + E(f.sector || '') + '" placeholder="مثال: خاص"></div>'
        + '<div><label>رقم السجل التجاري</label><input data-f="f2.comReg" value="' + E(f.comReg || '') + '"></div>'
        + '<div><label>رقم السجل التجاري الموحد</label><input data-f="f2.comRegU" value="' + E(f.comRegU || '') + '"></div>'
        + '<div><label>رقم السجل الضريبي</label><input data-f="f2.taxReg" value="' + E(f.taxReg || '') + '"></div></div>'
        + '<div class="row" style="margin-top:6px"><button type="button" class="btn s" data-a="f2saveco">حفظ بيانات الشركة</button></div>';
    }
    if (!co) h += '<p class="mut">اختر الشركة أولاً لعرض الجدول.</p>';
    else if (!f.issued) h += '<p class="rpx-warn" style="margin-top:10px">أدخل تاريخ التحرير (تحريراً في) لعرض الجدول — يُطبَّق على التقرير كله (أسفل كل صفحة مطبوعة وفي تذييل Excel).</p>';
    else if (d) {
      const c = d.counts;
      h += '<div class="rpx-k"><div><b>' + num(c.n) + '</b><span>مؤمن عليهم</span></div>'
        + '<div><b>' + mny(c.sumW) + '</b><span>مجموع أجر الاشتراك</span></div>'
        + '<div><b>' + mny(c.sumT) + '</b><span>مجموع الأجر الشامل</span></div>'
        + '<div class="' + (c.noIns ? 'bad' : '') + '"><b>' + num(c.noIns) + '</b><span>بلا رقم تأميني</span></div>'
        + '<div class="' + (c.monthEnd ? 'bad' : '') + '"><b>' + num(c.monthEnd) + '</b><span>تواريخ آخر الشهر</span></div>'
        + '<div><b>' + num(c.resigned) + '</b><span>مستقيلون (مستبعدون)</span></div></div>';
      if (d.noIns.length) {
        h += '<div class="rpx-warn"><b>⚠ مؤمن عليهم بلا رقم تأميني (' + num(d.noIns.length) + ') — لن يظهروا في النموذج حتى تُضيف الرقم أو تستبعدهم صراحةً:</b><ul>'
          + d.noIns.map((e) => '<li><span>' + E(e.name) + '</span> ' + (f.excl.includes(e.id) ? '<span class="mut">مستبعد من هذا التقرير</span>' : '<button type="button" class="btn xs" data-a="f2open" data-v="' + E(e.id) + '">فتح ملف الموظف</button> <button type="button" class="btn xs" data-a="f2excl" data-v="' + E(e.id) + '">استبعاد من هذا التقرير</button>') + '</li>').join('') + '</ul>'
          + '<div class="row"><button type="button" class="btn xs" data-a="f2refresh">تحديث بعد إضافة الأرقام</button></div></div>';
      }
      if (d.monthEnd.length) {
        h += '<div class="rpx-warn"><b>تواريخ التحاق في آخر يوم من الشهر (' + num(d.monthEnd.length) + ') — محتمل أن تكون أول الشهر التالي (خلل نقل قديم):</b><ul>'
          + d.monthEnd.map((e) => '<li>' + E(e.name) + ': ' + E(e.start) + ' ← المقترح ' + E(e.proposed) + '</li>').join('') + '</ul>'
          + '<div class="row"><button type="button" class="btn xs" data-a="f2quality">مراجعة وتطبيق من لوحة جودة البيانات (C16)</button></div></div>';
      }
      h += '<div class="row" style="margin-top:10px"><button type="button" class="btn" data-a="f2preview">معاينة وطباعة (A4 أفقي)</button> <button type="button" class="btn" data-a="f2xlsx">تصدير Excel (باللوجو)</button></div>';
    }
    return h + '</div>';
  }
  async function form2XlsxAction(d) {
    if (!NOSI64) { toastX('شعار الهيئة لم يُحمَّل بعد — انتظر لحظة وأعد المحاولة'); return; }
    let EJ;
    try { EJ = await loadExcelJS(); } catch (e) { toastX('تعذّر تحميل مكتبة Excel (ExcelJS)'); return; }
    let wb;
    try { wb = F2().form2Xlsx(EJ, d, nosiB64(), eagleB64()); } catch (e) { toastX('تعذّر بناء ملف Excel'); return; }
    try {
      const buf = await wb.xlsx.writeBuffer();
      const dl = await getDL();
      await dl.save({ filename: safeName(d.fileName), data: buf });
      toastX('تم حفظ ملف Excel', 1);
    } catch (e) { if (!e || e.code != 'declined') toastX('تعذّر الحفظ'); }
  }
  // حارس التصدير/الطباعة: شركة + تاريخ تحرير + حسم أمر من بلا رقم تأميني.
  function form2Guarded(then) {
    const core = F2();
    if (!core || typeof core.form2Build !== 'function') { toastX('النواة غير محدَّثة — أعد بناء التطبيق'); return; }
    const f = ST.f2;
    if (!f.co) { toastX('اختر الشركة أولاً'); return; }
    if (!f.issued) { toastX('أدخل تاريخ التحرير (تحريراً في) أولاً'); const i = q$('#rpx-body [data-f="f2.issued"]'); if (i) i.focus(); return; }
    const d = f2Data();
    if (!d) { toastX('تعذّر بناء النموذج'); return; }
    const unresolved = d.noIns.filter((e) => !f.excl.includes(e.id));
    if (!unresolved.length) return then(d);
    const names = unresolved.map((e) => e.name).join('، ');
    const msg = 'يوجد ' + unresolved.length + ' مؤمن عليهم بلا رقم تأميني: ' + names + '. لن يظهروا في النموذج. متابعة واستبعادهم من هذا التقرير؟';
    const go2 = () => { unresolved.forEach((e) => { if (!f.excl.includes(e.id)) f.excl.push(e.id); }); paintBody(); then(d); };
    if (typeof ask === 'function') ask(msg, go2); else if (confirm(msg)) go2();
  }

  /* ============================ تقارير المحاسب القانوني الشهرية (15.11.15) ============================
     كشف شهري للمحاسب القانوني: الداخلون (start في الشهر) أو الخارجون (end في الشهر)،
     يُرسل أول كل شهر. منتقي الشهر بلا أي قيد — أي شهر مسموح، والشهر السابق مجرد
     قيمة أولية. الـ Excel مطابق للعينات المعتمدة (ورقة RTL، عنوان بالعدد، ترويسة
     كحلي). الـ PDF يسحب صور الاستمارات (التحاق للدخول، استقالة للخروج) من ملف
     كل موظف على هذا الجهاز عبر dbx (المكتبة أولاً ثم IndexedDB ins_docs)؛ والصور
     تعيش على الديسكتوب فقط فعلى الأندرويد تكون النواقص كل الموظفين غالباً — سلوك
     صحيح لا خطأ، والتقرير لا ينهار أبداً بغياب الصور. النواقص تُعرض قبل أي تصدير،
     والـ PDF الناقص يسأل قبل المتابعة؛ الـ Excel لا يحتاج صوراً فيُصدَّر مباشرة. */
  function monthlyDefaultMo() {
    try { const c = F2(); if (c && typeof c.monthlyPrevMonth === 'function') return c.monthlyPrevMonth(today()); } catch (e) { /* لا شيء */ }
    return prevMo();
  }
  function monthlyData() {
    const core = F2();
    if (!core || typeof core.monthlyBuild !== 'function') { toastX('النواة غير محدَّثة — أعد بناء التطبيق'); return null; }
    const a = ST.acct;
    if (!a.mo) a.mo = monthlyDefaultMo();
    const b = core.monthlyBuild({ emps: S.emps || [], companies: S.companies || [], cfg: S.cfg, month: a.mo, type: a.tp });
    if (!b || !b.ok) { toastX(b && b.error ? b.error : 'تعذّر بناء التقرير'); return null; }
    ST.acct.build = b;
    return b;
  }
  function monthlyMissingHtml(b) {
    const kind = b.type === 'in' ? 'التحاق' : 'استقالة';
    if (!b.missing.length) return '<p class="mut">كل الموظفين في هذا التقرير لديهم صورة استمارة ' + kind + ' مرفوعة في ملفهم.</p>';
    return '<div class="rpx-warn"><b>⚠ نواقص — ' + num(b.missing.length) + ' موظف بلا صورة استمارة ' + kind + ' في ملفه:</b><ul>'
      + b.missing.map((m) => '<li>' + E(m.name) + ' — ' + E(m.date) + '</li>').join('') + '</ul>'
      + '<p class="mut">ارفع صور الاستمارات من ملف كل موظف (شاشة الموظفون المؤمن عليهم ← المستندات) ثم أعد عرض التقرير. ويمكنك التصدير مع ذلك، لكن الـ PDF سيحتوي فقط على صور الموظفين الذين لديهم استمارة مرفوعة، والموظفون الناقصون لن يظهروا فيه.</p></div>';
  }
  /* تحويل أول صفحة من سكان PDF إلى صورة JPEG (15.11.17).
     dataUrl: رابط data للـ PDF من ins_docs. يعيد رابط data للصورة،
     أو '' عند أي فشل (ملف تالف، pdf.js لم تُحمَّل، مهلة 20 ثانية)
     فيسقط المتصل على سطر الملاحظة القديم بدل صورة مكسورة.
     بلا استثناءات تخرج. */
  async function monthlyRasterPdfFirstPage(dataUrl) {
    try {
      const pdfjs = await loadPdfJs();
      const b64 = String(dataUrl || '').split(',')[1] || '';
      if (!b64) return '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const render = (async () => {
        const pdf = await pdfjs.getDocument({ data: bytes }).promise;
        if (!pdf || !pdf.numPages) return '';
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        try { if (pdf.destroy) await pdf.destroy(); } catch (e) { /* لا شيء */ }
        return canvas.toDataURL('image/jpeg', 0.85);
      })();
      const img = await Promise.race([render, new Promise((res) => setTimeout(() => res(''), 20000))]);
      return typeof img === 'string' ? img : '';
    } catch (e) { return ''; }
  }
  async function monthlyLoadPhotos(b) {
    const kind = b.type === 'in' ? 'التحاق' : 'استقالة';
    const photos = {};
    for (const row of b.rows) {
      const emp = (S.emps || []).find((e) => e.id === row.id);
      const docs = (emp && emp.docs ? emp.docs : []).filter((d) => d && d.kind === kind);
      const list = [];
      for (const d of docs) {
        let rec = null;
        try { rec = await dbx('get', d.id); } catch (e) { rec = null; }
        if (!rec || !rec.data) continue;
        const docName = String(rec.name || d.name || '');
        const isImage = /^image\//.test(String(rec.type || '')) || /\.(jpe?g|png|webp|gif)$/i.test(docName);
        // سكان PDF (ملفات الاستمارات عند المستخدم): تُحوَّل أول صفحته
        // إلى صورة فتظهر في التقرير كصورة استمارة لا كسطر ملاحظة.
        // عند فشل التحويل يبقى سطر الملاحظة القديم (isImage:false).
        const isPdf = !isImage && (/^application\/pdf$/i.test(String(rec.type || '')) || /\.pdf$/i.test(docName));
        if (isImage) {
          list.push({ src: String(rec.data), name: docName, isImage: true });
        } else if (isPdf) {
          const img = await monthlyRasterPdfFirstPage(String(rec.data));
          list.push({ src: img, name: docName, isImage: !!img });
        } else {
          list.push({ src: '', name: docName, isImage: false });
        }
      }
      photos[row.id] = list;
    }
    return photos;
  }
  function tabAcct() {
    const a = ST.acct;
    if (!a.mo) a.mo = monthlyDefaultMo();
    const b = a.build;
    let h = '<div class="card"><h3>تقارير المحاسب القانوني الشهرية</h3>'
      + '<p class="mut">كشف شهري للمحاسب القانوني: الداخلون أو الخارجون في شهر — يُرسل أول كل شهر. اختر أي شهر تريده (الشهر السابق يظهر تلقائياً)، ثم راجع الكشف وقائمة النواقص قبل التصدير.</p>'
      + '<div class="rpx-r"><div><label>الشهر</label><input type="month" data-f="acct.mo" value="' + E(a.mo) + '"></div>'
      + '<div><label>النوع</label><select data-f="acct.tp"><option value="in"' + (a.tp === 'in' ? ' selected' : '') + '>دخول</option><option value="out"' + (a.tp === 'out' ? ' selected' : '') + '>خروج</option></select></div></div>'
      + '<div class="row"><button type="button" class="btn" data-a="acctshow">عرض التقرير</button><button type="button" class="btn s" data-a="acctcur">الشهر الحالي</button><button type="button" class="btn s" data-a="acctprev">الشهر الماضي</button></div>';
    if (b) {
      const isIn = b.type === 'in';
      h += '<div class="rpx-k"><div><b>' + num(b.counts.n) + '</b><span>' + (isIn ? 'داخلون' : 'خارجون') + '</span></div>'
        + '<div><b>' + num(b.counts.missing) + '</b><span>نواقص (بلا صورة استمارة)</span></div></div>';
      h += monthlyMissingHtml(b);
      const heads = isIn ? ['الاسم', 'الرقم التأميني', 'الرقم القومي', 'تاريخ الدخول', 'الأجر التأميني', 'الرقم التأميني للشركة'] : ['الاسم', 'الرقم التأميني', 'الرقم القومي', 'تاريخ الخروج', 'الوظيفة', 'الرقم التأميني للشركة'];
      const ds = { cols: heads.map((l) => ({ l, t: 't' })), rows: b.rows.map((r) => ({ k: 'row', cells: isIn ? [r.name, r.insno, r.nid, r.date, String(r.wage), r.coNo] : [r.name, r.insno, r.nid, r.date, r.job, r.coNo] })) };
      h += tableHtml(ds);
      h += '<div class="row" style="margin-top:10px"><button type="button" class="btn" data-a="acctxlsx">تصدير Excel</button> <button type="button" class="btn" data-a="acctpdf">تصدير PDF (صور الاستمارات)</button></div>'
        + '<p class="mut">صور الاستمارات تُسحب تلقائياً من ملف كل موظف على هذا الجهاز (الديسكتوب). على الأندرويد لا توجد صور محفوظة محلياً — ستظهر كل الأسماء في النواقص، ويمكنك التصدير مع ذلك.</p>';
    }
    return h + '</div>';
  }
  /* بناء ملف Excel الشهري كبايتات بلا حفظ (15.11.20 — تشاركه المشاركة العامة). */
  async function monthlyXlsxBuffer() {
    try {
      const b = monthlyData();
      if (!b) return null;
      let EJ;
      try { EJ = await loadExcelJS(); } catch (e) { toastX('تعذّر تحميل مكتبة Excel (ExcelJS)'); return null; }
      let wb;
      try { wb = F2().monthlyXlsx(EJ, b, LOGO_LOCKUP); } catch (e) { toastX('تعذّر بناء ملف Excel'); return null; }
      try {
        const buf = await wb.xlsx.writeBuffer();
        return { buf, filename: safeName(b.fileName), b };
      } catch (e) { toastX('تعذّر بناء ملف Excel'); return null; }
    } catch (e) { toastX('تعذّر تصدير Excel'); return null; }
  }
  async function monthlyXlsxDL() {
    const r = await monthlyXlsxBuffer();
    if (!r) return;
    try {
      const dl = await getDL();
      await dl.save({ filename: r.filename, data: r.buf });
      toastX('تم حفظ ملف Excel', 1);
    } catch (e) { if (!e || e.code != 'declined') toastX('تعذّر الحفظ'); }
  }
  /* بناء PDF الشهري وإرجاع مساره على الديسكتوب (15.11.20)؛ بلا ديسكتوب لا ملف. */
  async function monthlyPdfFile() {
    try {
      const b = monthlyData();
      if (!b) return null;
      if (b.missing.length) {
        const kind = b.type === 'in' ? 'التحاق' : 'استقالة';
        const ok = await askYN('يوجد ' + b.missing.length + ' موظف بلا صورة استمارة ' + kind + ' في هذا التقرير. لن يظهر الموظفون الناقصون في الـ PDF. متابعة التصدير؟', 'تصدير مع النواقص', 'إلغاء');
        if (!ok) return null;
      }
      toastX('جارٍ تجهيز صور الاستمارات…');
      const photos = await monthlyLoadPhotos(b);
      const html = F2().monthlyPdfHtml(b, photos, LOGO_LOCKUP);
      const r = await doPdf(html, b.pdfFileName);
      if (r && r.ok && r.path) return { ok: true, path: r.path, filename: b.pdfFileName, b };
      return { ok: false, reason: (r && r.reason) || 'no-file', b };
    } catch (e) { toastX('تعذّر تصدير PDF'); return null; }
  }
  async function monthlyPdfDL() {
    await monthlyPdfFile();
  }
  /* نافذة مشاركة تقرير المحاسب: Excel دائماً، وPDF على الديسكتوب فقط (15.11.20). */
  /* نافذة مشاركة تقرير المحاسب: Excel أو PDF أو الملفان معاً (15.11.20).
     تُفتح من اختيار «مشاركة واتساب» داخل زر التصدير نفسه — بلا زرار
     مستقل بجانب زراري التصدير. PDF والملفان على الديسكتوب فقط. */
  function monthlyShare() {
    let b = ST.acct.build;
    if (!b) { b = monthlyData(); if (!b) return; }
    const isDesk = !!(window.desk && typeof desk.saveFile === 'function');
    openM('<h3>' + ic('share', 20) + ' مشاركة تقرير المحاسب</h3><p class="mut">' + E(b.fileName || '') + '</p>'
      + '<div style="display:flex;flex-direction:column;gap:10px">'
      + '<button type="button" class="btn" onclick="AmanRpt.shareMonthlyXlsx()">' + ic('sheet', 16) + ' مشاركة Excel</button>'
      + '<button type="button" class="btn s" onclick="AmanRpt.shareMonthlyPdf()"' + (isDesk ? '' : ' disabled') + '>' + ic('down', 16) + ' مشاركة PDF (صور الاستمارات)</button>'
      + '<button type="button" class="btn s" onclick="AmanRpt.shareMonthlyBoth()"' + (isDesk ? '' : ' disabled') + '>' + ic('share', 16) + ' مشاركة Excel + PDF</button></div>'
      + (isDesk ? '' : '<p class="mut">مشاركة PDF والملفين معاً متاحة على الديسكتوب فقط — صور الاستمارات محفوظة على الكمبيوتر.</p>')
      + '<div class="row"><button class="btn s" onclick="closeM()">إغلاق</button></div>', 460);
  }
  async function shareMonthlyBoth() {
    closeM();
    const x = await monthlyXlsxBuffer();
    if (!x) return;
    const p = await monthlyPdfFile();
    if (!p) return; // ألغى تأكيد النواقص أو تعذر البناء (الرسالة ظهرت already)
    if (!p.ok || !p.path) {
      if (p.reason === 'print-frame') { toastX('مشاركة PDF تحتاج نسخة الديسكتوب — شاركنا Excel فقط'); return shareFile({ filename: x.filename, data: x.buf, mime: XLSX_MIME }); }
      return; // ألغى حوار حفظ PDF أو تعذر — الرسالة ظهرت already
    }
    return shareFiles([
      { filename: x.filename, data: x.buf, mime: XLSX_MIME },
      { filename: p.filename, path: p.path },
    ]);
  }
  /* اختيار داخل زر التصدير نفسه: «حفظ» (السلوك الحالي) أو «مشاركة واتساب»
     (تفتح نافذة المشاركة: Excel أو PDF أو الملفان). بلا زرار مستقل. */
  function monthlyExportChoice(kind) {
    const isX = kind === 'xlsx';
    openM('<h3>' + (isX ? ic('sheet', 20) + ' تصدير Excel' : ic('down', 20) + ' تصدير PDF (صور الاستمارات)') + '</h3>'
      + '<p class="mut">تقرير المحاسب القانوني الشهري</p>'
      + '<div style="display:flex;flex-direction:column;gap:10px">'
      + '<button type="button" class="btn" onclick="AmanRpt.monthlyExportSave(\'' + (isX ? 'xlsx' : 'pdf') + '\')">' + ic('down', 16) + ' حفظ' + (isX ? ' ملف Excel' : ' ملف PDF') + '</button>'
      + '<button type="button" class="btn s" onclick="AmanRpt.monthlyExportShare()">' + ic('share', 16) + ' مشاركة واتساب</button></div>'
      + '<div class="row"><button class="btn s" onclick="closeM()">إغلاق</button></div>', 460);
  }
  function monthlyExportSave(kind) {
    closeM();
    if (kind === 'xlsx') return monthlyXlsxDL();
    return monthlyPdfDL();
  }
  function monthlyExportShare() {
    closeM();
    return monthlyShare();
  }
  async function shareMonthlyXlsx() {
    closeM();
    const r = await monthlyXlsxBuffer();
    if (!r) return;
    return shareFile({ filename: r.filename, data: r.buf, mime: XLSX_MIME });
  }
  async function shareMonthlyPdf() {
    closeM();
    const r = await monthlyPdfFile();
    if (!r || !r.ok || !r.path) { if (r && r.reason === 'print-frame') toastX('مشاركة PDF تحتاج نسخة الديسكتوب'); return; }
    return shareSavedFile(r.path, r.filename);
  }
  function folderDoc(emps) {
    const sheets = []; emps.forEach((e) => folderSheets(e).forEach((s) => sheets.push(s)));
    return { title: emps.length == 1 ? 'حافظة ملف — ' + emps[0].name : 'حافظات ملفات (' + num(emps.length) + ')', sheets, sides: true };
  }
  function payrollDoc(co, mo) {
    const list = (S.emps || []).filter((e) => (!co || e.cid == co) && insIn(e, mo)).sort((a, b) => cnm(a.cid).localeCompare(cnm(b.cid), 'ar') || String(a.name).localeCompare(String(b.name), 'ar'));
    const cols = [['name', 'الاسم', 't'], ['code', 'الكود', 't'], ['insno', 'الرقم التأميني', 't'], ['w', 'الأجر', 'm'], ['wf', 'تاريخ سريان الأجر', 'd'], ['rule', 'قاعدة الاشتراك', 't'], ['i', 'الأجر التأميني', 'm'], ['a', 'حصة العامل', 'm'], ['b', 'حصة صاحب العمل', 'm'], ['t', 'الإجمالي', 'm'], ['sg', 'التوقيع', 't']];
    const raw = list.map((e) => { const k = calcAt(e, mo); return [e.name, e.code, e.insno, k.rawWage, k.wageFrom, ruleTxt(k.rule), k.w, k.a, k.b, k.a + k.b, '']; });
    const tot = [3, 6, 7, 8, 9].map((i) => raw.reduce((s, r) => s + r[i], 0));
    const ds = { cols: cols.map(([k, l, t]) => ({ k, l, t })), n: raw.length, rows: raw.map((r) => ({ k: 'row', raw: r, cells: cols.map((c, i) => showV(c[2], r[i])) })).concat(raw.length ? [{ k: 'tot', raw: ['الإجمالي (' + num(raw.length) + ')', '', '', tot[0], '', '', tot[1], tot[2], tot[3], tot[4], ''], cells: ['الإجمالي (' + num(raw.length) + ')', '', '', mm(tot[0]), '', '', mm(tot[1]), mm(tot[2]), mm(tot[3]), mm(tot[4]), ''] }] : []) };
    const t = 'كشف مرتبات — ' + (typeof my === 'function' ? my(mo) : mo) + (co ? ' — ' + cnm(co) : '');
    const sheets = [{ name: 'كشف المرتبات', ...ds }];
    const fname = 'كشف-مرتبات-' + mo + (co ? '-' + cnm(co) : '');
    return { title: t, sub: 'محتسب بالأجر وقاعدة الاشتراك الساريين في شهر الكشف: ' + ruleTxt(ruleAtDate(mo + '-01')), body: tableHtml(ds) + '<div class="sig"><div>المحاسب</div><div>مدير الموارد البشرية</div><div>المدير العام</div></div>', xlsx: () => saveXlsx(sheets, fname, t), xlsxBytes: () => buildXlsx(sheets, t) };
  }
  function adminDoc(co) {
    const cs = (S.companies || []).filter((c) => !co || c.id == co), st = co ? stats(co) : stats();
    const reqs = (typeof Q === 'function' ? Q() : []).filter((r) => !co || (r.cid ? r.cid == co : r.cname == cnm(co)));
    const byS = QS.map((s) => [s, reqs.filter((r) => r.status == s).length]);
    let al = []; try { al = alerts(); } catch (e) { al = []; }
    const ds = runSpec({ ...newSpec('comp'), cols: ['name', 'act', 'res', 'w', 'a', 'b', 't', 'y'] });
    if (co) { ds.rows = ds.rows.filter((r) => r.k == 'row' && r.cells[0] == cnm(co)); }
    const kp = [['الشركات', num(cs.length)], ['مؤمن عليهم حاليًا', num(st.act)], ['مستقيلون', num(st.res)], ['الأجور التأمينية', mny(st.w)], ['المستحق شهريًا', mny(st.t)], ['المستحق سنويًا', mny(st.t * 12)]];
    const rk = { r: 'عاجل', w: 'مراجعة', i: 'ملاحظة' };
    const body = '<div class="kp">' + kp.map(([l, v]) => '<div><b>' + E(v) + '</b><span>' + E(l) + '</span></div>').join('') + '</div>' +
      '<h2>الشركات</h2>' + tableHtml(ds) + '<h2>طلبات الدخول</h2>' + tableHtml({ cols: [{ l: 'الحالة', t: 't' }, { l: 'العدد', t: 'n' }], rows: byS.map((x) => ({ k: 'row', cells: [x[0], num(x[1])] })) }) +
      '<h2>التنبيهات الحالية (' + num(al.length) + ')</h2>' + (al.length ? tableHtml({ cols: [{ l: 'الأهمية', t: 't' }, { l: 'التنبيه', t: 't' }], rows: al.slice(0, 40).map((a) => ({ k: 'row', cells: [rk[a.s] || '', String(a.t).replace(/<[^>]*>/g, '')] })) }) : '<p class="note">لا توجد تنبيهات.</p>') +
      '<div class="sig"><div>إعداد</div><div>اعتماد</div></div>';
    const sheets = [{ name: 'الشركات', ...ds }];
    return { title: 'تقرير إداري' + (co ? ' — ' + cnm(co) : ''), sub: 'ملخص لحالة التأمينات والموظفين', body, xlsx: () => saveXlsx(sheets, 'تقرير-إداري', 'تقرير إداري'), xlsxBytes: () => buildXlsx(sheets, 'تقرير إداري') };
  }

  /* ============================ صفحة «التقارير والطباعة» ============================ */
  const ST = { tab: 'build', spec: Object.assign(newSpec(), ld('ins_rpt_last', {}) || {}), mo: prevMo(), mco: '', fc: null, tpl: 'folder', tco: '', temp: '', tmo: prevMo(), fe: '', ee: '', f2: { co: '', mo: '2027-01', issued: '', excl: [] }, acct: { mo: '', tp: 'in', build: null } };
  const TABS = [['build', 'منشئ التقارير'], ['month', 'تقرير شهري'], ['acct', 'تقارير المحاسب القانوني الشهرية'], ['jan', 'زيادات يناير'], ['form2', 'نموذج 2'], ['tpl', 'القوالب والطباعة'], ['emp', 'ملف موظف كامل']];
  const opt = (v, l, sel) => '<option value="' + E(v) + '"' + (String(sel) == String(v) ? ' selected' : '') + '>' + E(l) + '</option>';
  const coOpts = (sel, all) => opt('', all || 'كل الشركات', sel) + (S.companies || []).map((c) => opt(c.id, c.name, sel)).join('');
  const empOpts = (sel, co) => opt('', '— اختر موظفًا —', sel) + (S.emps || []).filter((e) => !co || e.cid == co).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')).map((e) => opt(e.id, e.name + ' — ' + cnm(e.cid), sel)).join('');
  const saved = () => ld(KEY, []);

  const PRESETS = [
    ['actco', 'نشطين شركة'], ['resmo', 'مستقيلين الشهر'], ['inmo', 'دخول الشهر'], ['snap1', 'لقطة أول الشهر'], ['resuntil', 'مستقيلين حتى اليوم'], ['missing', 'تقرير النواقص'], ['move', 'حركة الشهر'], ['oldnew', 'أقدم وأحدث موظفين'], ['retire', 'قرب المعاش'], ['wagedist', 'توزيع الأجور'], ['dups', 'مكررات محتملة'], ['pending', 'طلبات معلّقة قديمة'], ['absopen', 'حالات انقطاع مفتوحة']
  ];
  function tabBuild() {
    const sp = ST.spec, def = SRC[sp.src];
    const selCols = sp.cols.map((k) => colOf(sp.src, k)).filter(Boolean);
    const rest = def.cols.filter((c) => !sp.cols.includes(c[0]));
    const gcols = def.cols;
    const sv0 = saved();
    const jobs = [...new Set((S.emps || []).map((e) => e.job).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
    const reqSts = [...new Set((S.emps || []).flatMap((e) => [e.inSt, e.outSt]).filter(Boolean))];
    let live = null; try { live = runSpec(sp); } catch (e) { live = null; }
    const matched = sp.src == 'emp' ? applyFilter('emp', S.emps || [], { ...sp, excl: [] }) : [];
    const dateCols = def.cols.filter((c) => c[2] == 'd');
    const periodUI = sp.src == 'emp' || !dateCols.length ? '' :
      '<div class="rpx-r"><div><label>الوضع</label><select data-f="mode">' + opt('all', 'الكل / الحالة الحالية', sp.mode) + opt('period', 'الفترة من إلى', sp.mode) + '</select></div>' +
      (sp.mode == 'period' ? '<div><label>أساس الفترة</label><select data-f="basis">' + dateCols.map((c) => opt(c[0], c[1], sp.basis)).join('') + '</select></div><div><label>من</label><input type="date" data-f="from" value="' + E(sp.from || '') + '"></div><div><label>إلى</label><input type="date" data-f="to" value="' + E(sp.to || '') + '"></div>' : '') + '</div>';
    const empUI = sp.src != 'emp' ? periodUI :
      '<div class="rpx-r"><div><label>الوضع</label><select data-f="mode">' + opt('all', 'الكل / الحالة الحالية', sp.mode) + opt('snap', 'لقطة في تاريخ', sp.mode) + opt('period', 'الفترة من إلى', sp.mode) + opt('compare', 'مقارنة لقطتين', sp.mode) + '</select></div>' +
      (sp.mode == 'snap' || sp.mode == 'compare' ? '<div><label>' + (sp.mode == 'compare' ? 'اللقطة الأولى' : 'تاريخ اللقطة') + '</label><input type="date" data-f="snap" value="' + E(sp.snap || '') + '"></div>' : '') +
      (sp.mode == 'compare' ? '<div><label>اللقطة الثانية</label><input type="date" data-f="snap2" value="' + E(sp.snap2 || '') + '"></div>' : '') +
      (sp.mode == 'period' ? '<div><label>أساس الفترة</label><select data-f="basis">' + opt('start', 'تاريخ بدء التأمين', sp.basis) + opt('end', 'تاريخ الخروج', sp.basis) + opt('reqInDate', 'تاريخ طلب الدخول', sp.basis) + opt('reqOutDate', 'تاريخ طلب الخروج', sp.basis) + '</select></div><div><label>من</label><input type="date" data-f="from" value="' + E(sp.from || '') + '"></div><div><label>إلى</label><input type="date" data-f="to" value="' + E(sp.to || '') + '"></div>' : '') + '</div>' +
      (sp.mode == 'snap' || sp.mode == 'compare' ? '<div class="rpx-r"><div><label>حالة اللقطة</label><select data-f="snapState">' + SNAP_STATES.map(([v, l]) => opt(v, l, sp.snapState || 'insured')).join('') + '</select></div></div><p class="mut">لقطة التاريخ على الحالة اللي تختارها: مؤمن عليهم في اليوم، أو مستقيلين حتى اليوم (خرج في اليوم أو قبله)، أو الكل، أو غير مؤمن عليهم في اليوم، أو من خرج/دخل بعد اليوم. الشركة والأعمدة والترتيب والفلاتر حرة مع أي حالة.</p>' : '') +
      '<div class="rpx-r"><div><label>الأجر من</label><input type="number" data-f="wageMin" value="' + E(sp.wageMin) + '"></div><div><label>الأجر إلى</label><input type="number" data-f="wageMax" value="' + E(sp.wageMax) + '"></div>' +
      '<div><label>الوظيفة</label><select data-f="job">' + opt('', 'كل الوظائف', sp.job) + jobs.map((j) => opt(j, j, sp.job)).join('') + '</select></div>' +
      '<div><label>حالة طلب الدخول/الخروج</label><select data-f="reqSt">' + opt('', 'الكل', sp.reqSt) + reqSts.map((j) => opt(j, j, sp.reqSt)).join('') + '</select></div></div>' +
      '<div class="rpx-r"><div><label>التليفون</label><select data-f="hasPhone">' + opt('', 'الكل', sp.hasPhone) + opt('yes', 'يوجد تليفون', sp.hasPhone) + opt('no', 'بلا تليفون', sp.hasPhone) + '</select></div>' +
      '<div><label>الكود البنكي</label><select data-f="hasCode">' + opt('', 'الكل', sp.hasCode) + opt('yes', 'يوجد كود', sp.hasCode) + opt('no', 'بلا كود', sp.hasCode) + '</select></div>' +
      '<div><label>النواقص</label><select data-f="missing">' + opt('', 'بدون', sp.missing) + opt('insno', 'ناقص رقم تأميني', sp.missing) + opt('phone', 'ناقص تليفون', sp.missing) + opt('code', 'ناقص كود بنكي', sp.missing) + opt('docs', 'بلا مستندات', sp.missing) + '</select></div></div>' +
      (matched.length ? '<label>استبعاد أسماء من التقرير (' + num((sp.excl || []).length) + ' مستبعد)</label><div class="rpx-sv" style="max-height:180px;overflow:auto">' + matched.map((e) => '<label class="rpx-it"><span>' + E(e.name) + '</span><input type="checkbox" data-excl="' + E(e.id) + '"' + ((sp.excl || []).includes(e.id) ? ' checked' : '') + '></label>').join('') + '</div>' : '');
    return '<div class="rpx-g"><div class="card"><h3>تقارير جاهزة بضغطة</h3><div class="row">' + PRESETS.map(([k, l]) => '<button type="button" class="btn s sm" data-a="preset" data-v="' + k + '">' + l + '</button>').join('') + '</div>' +
      '<h3>تقاريري المحفوظة</h3>' + (() => { const lg = ld('ins_rpt_log', []); return lg.length ? '<p class="mut">سجل التصدير: ' + lg.slice(0, 3).map((x) => E(x.title) + ' (' + E(new Date(x.at).toLocaleDateString('ar-EG')) + (x.who ? ' • ' + E(x.who) : '') + ')').join('، ') + '</p>' : ''; })() + (sv0.length ? '<div class="rpx-sv">' + sv0.map((r) => '<div class="rpx-it"><div><b>' + E(r.name) + '</b><div class="mut">' + E((SRC[r.src] || {}).label || '') + ' • ' + num(r.cols.length) + ' عمود' + (r.lastExport ? ' • آخر تصدير: ' + E(new Date(r.lastExport).toLocaleDateString('ar-EG')) : '') + (r.sched == 'monthly' ? ' • مجدول شهريًا' : '') + '</div></div><div class="rpx-bt"><button type="button" class="btn sm" data-a="run" data-v="' + E(r.id) + '">تشغيل</button><button type="button" class="btn s sm" data-a="edit" data-v="' + E(r.id) + '">تعديل</button><button type="button" class="btn s sm" data-a="dup" data-v="' + E(r.id) + '">نسخ</button><button type="button" class="btn s sm" data-a="sched" data-v="' + E(r.id) + '">' + (r.sched == 'monthly' ? 'إلغاء الجدولة' : 'جدولة شهرية') + '</button><button type="button" class="btn s sm d" data-a="del" data-v="' + E(r.id) + '">حذف</button></div></div>').join('') + '</div>' : '<p class="mut">لا توجد تقارير محفوظة بعد. صمّم تقريرًا من الجانب الآخر واحفظه باسم.</p>') + '</div>' +
      '<div class="card"><h3>' + (sp.id ? 'تعديل تقرير' : 'تقرير جديد') + '</h3>' +
      '<label>اسم التقرير</label><input data-f="name" value="' + E(sp.name) + '" placeholder="مثال: مستقيلو شركة النيل">' +
      '<div class="rpx-r"><div><label>المصدر</label><select data-f="src">' + Object.keys(SRC).map((k) => opt(k, SRC[k].label, sp.src)).join('') + '</select></div>' +
      (def.flt.includes('co') ? '<div><label>الشركة</label><select data-f="co">' + coOpts(sp.co) + '</select></div>' : '') +
      (def.flt.includes('status') ? '<div><label>الحالة</label><select data-f="status">' + (sp.src == 'emp' ? opt('', 'الكل', sp.status) + opt('active', 'مؤمن عليهم', sp.status) + opt('resigned', 'مستقيلون', sp.status) : opt('', 'الكل', sp.status) + QS.map((s) => opt(s, s, sp.status)).join('')) + '</select></div>' : '') + '</div>' +
      empUI +
      (def.flt.includes('q') ? '<label>بحث بالاسم داخل التقرير</label><input data-f="q" value="' + E(sp.q) + '" placeholder="اسم، كود، رقم…">' : '') +
      (live ? '<p class="mut">معاينة حية: ' + num(live.n) + ' صف' + (live.sub ? ' • ' + E(live.sub) : '') + '</p>' : '') +
      '<label>الأعمدة (بالترتيب الظاهر)</label><div class="rpx-cols">' + selCols.map((c, i) => '<div class="rpx-c"><span>' + E(c[1]) + '</span><span><button type="button" class="rpx-m" data-a="up" data-v="' + i + '" aria-label="أعلى"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="rpx-m" data-a="dn" data-v="' + i + '" aria-label="أسفل"' + (i < selCols.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="rpx-m" data-a="rm" data-v="' + i + '" aria-label="إزالة">✕</button></span></div>').join('') + '</div>' +
      (rest.length ? '<div class="rpx-add">أضف عمودًا: ' + rest.map((c) => '<button type="button" class="chip" data-a="add" data-v="' + E(c[0]) + '">+ ' + E(c[1]) + '</button>').join('') + '</div>' : '') +
      '<div class="rpx-r"><div><label>ترتيب حسب</label><select data-f="sort">' + opt('', '— بدون —', sp.sort) + def.cols.map((c) => opt(c[0], c[1], sp.sort)).join('') + '</select></div><div><label>الاتجاه</label><select data-f="dir">' + opt(1, 'تصاعدي', sp.dir) + opt(-1, 'تنازلي', sp.dir) + '</select></div>' +
      (gcols.length ? '<div><label>تجميع حسب</label><select data-f="group">' + opt('', '— بدون —', sp.group) + gcols.map((c) => opt(c[0], c[1], sp.group)).join('') + '</select></div>' : '') + '</div>' +
      '<div class="row"><button type="button" class="btn" data-a="preview">معاينة وطباعة</button><button type="button" class="btn s" data-a="bxlsx">تصدير Excel</button><button type="button" class="btn s" data-a="gxlsx">Excel بورقة لكل شركة</button><button type="button" class="btn s" data-a="bshare">مشاركة واتساب</button><button type="button" class="btn s" data-a="bcsv">تصدير CSV</button><button type="button" class="btn s" data-a="bprint">طباعة مباشرة</button><button type="button" class="btn s" data-a="bpin">قفل الأعمدة الحساسة</button><button type="button" class="btn s" data-a="save">' + (sp.id ? 'حفظ التعديلات' : 'حفظ باسم') + '</button>' + (sp.id ? '<button type="button" class="btn s" data-a="new">تقرير جديد</button>' : '') + '</div></div></div>';
  }
  function tabMonth() {
    return '<div class="card"><h3>تقرير شهري بضغطة زر</h3><div class="rpx-r"><div><label>الشهر</label><input type="month" data-f="mo" value="' + E(ST.mo) + '"></div><div><label>الشركة</label><select data-f="mco">' + coOpts(ST.mco) + '</select></div></div>' +
      '<div class="row"><button type="button" class="btn" data-a="mpreview">إنشاء ومعاينة التقرير</button><button type="button" class="btn s" data-a="mcur">الشهر الحالي</button><button type="button" class="btn s" data-a="mprev">الشهر الماضي</button><button type="button" class="btn s" data-a="mxlsx">تصدير Excel (كل الأوراق)</button></div>' +
      '<p class="mut">يشمل: ملخص الشركات، الالتحاقات والاستقالات في الشهر، الطلبات المعلقة، وكشف المؤمن عليهم. الأجور والقواعد محتسبة كما كانت سارية في شهر التقرير.</p></div>';
  }
  const janKpi = (t, f) => '<div><b>' + mny(t.t0) + '</b><span>المستحق شهريًا الآن</span></div><div><b>' + mny(t.t1) + '</b><span>المتوقع بعد يناير</span></div><div><b>' + (t.d >= 0 ? '+' : '−') + mny(Math.abs(t.d)) + '</b><span>الفرق شهريًا</span></div><div><b>' + (t.d >= 0 ? '+' : '−') + mny(Math.abs(t.d * 12)) + '</b><span>الفرق سنويًا</span></div><div><b>' + num(f.affected.length) + ' / ' + num(t.n) + '</b><span>موظفون تتغير اشتراكاتهم</span></div>';
  function tabJan() {
    const fc = ST.fc || (ST.fc = fcGet()), f = forecast(fc), t = f.tot;
    const inp = (k, l, st) => '<div><label>' + l + '</label><input type="number" step="' + (st || 1) + '" data-f="fc.' + k + '" value="' + E(fc[k]) + '"></div>';
    return '<div class="card"><h3>توقع زيادات يناير على الاشتراكات (القانون 148 لسنة 2019)</h3>' +
      '<div class="rpx-warn">القيم الافتراضية (حد أدنى ٣٢٠٠، حد أقصى ١٩٣٠٠، حصة العامل والشركة +٠٫٥٪ لكل منهما) مأخوذة من أخبار منشورة عن قرارات يناير 2027 وليست من الهيئة القومية للتأمين الاجتماعي مباشرة. راجعها وعدّلها قبل الاعتماد؛ هذه الشاشة لا تغيّر إعدادات البرنامج.</div>' +
      '<div class="rpx-r">' + inp('min', 'الحد الأدنى الجديد') + inp('max', 'الحد الأقصى الجديد') + inp('emp', 'حصة العامل ٪', 0.25) + inp('er', 'حصة صاحب العمل ٪', 0.25) + inp('raise', 'زيادة أجور متوقعة ٪', 0.5) + '<div><label>الشركة</label><select data-f="fc.co">' + coOpts(fc.co) + '</select></div></div>' +
      '<div class="rpx-k" id="rpx-kpi">' + janKpi(t, f) + '</div>' +
      '<div class="row"><button type="button" class="btn" data-a="jpreview">معاينة وطباعة</button><button type="button" class="btn s" data-a="jreset">القيم الافتراضية</button></div></div>';
  }
  function tabTpl() {
    const T = ST.tpl;
    const card = (k, t, d) => '<label class="rpx-tp' + (T == k ? ' on' : '') + '"><input type="radio" name="tpl" data-f="tpl" value="' + k + '"' + (T == k ? ' checked' : '') + '><b>' + t + '</b><span>' + d + '</span></label>';
    return '<div class="card"><h3>قوالب جاهزة</h3><div class="rpx-tps">' + card('folder', 'حافظة ملف', 'وجه (غلاف) وظهر (قائمة المحتويات) — للطباعة على الوجهين') + card('payroll', 'كشف مرتبات', 'كشف شهري لشركة مع الإجماليات وخانة التوقيع') + card('admin', 'تقرير إداري', 'مؤشرات وشركات وطلبات وتنبيهات') + '</div>' +
      '<div class="rpx-r">' + (T == 'folder' ? '<div><label>الشركة</label><select data-f="tco">' + coOpts(ST.tco) + '</select></div><div><label>الموظف (اتركه فارغًا لكل مؤمن عليهم الشركة)</label><select data-f="temp">' + empOpts(ST.temp, ST.tco) + '</select></div>' : '') +
      (T == 'payroll' ? '<div><label>الشركة</label><select data-f="tco">' + coOpts(ST.tco) + '</select></div><div><label>الشهر</label><input type="month" data-f="tmo" value="' + E(ST.tmo) + '"></div>' : '') + (T == 'admin' ? '<div><label>الشركة</label><select data-f="tco">' + coOpts(ST.tco) + '</select></div>' : '') + '</div>' +
      '<div class="row"><button type="button" class="btn" data-a="tpreview">معاينة وطباعة</button></div>' +
      (T == 'folder' ? '<p class="mut">في المعاينة يظهر الوجه والظهر كصفحتين متتاليتين؛ فعّل «طباعة الوجهين» ليُرسَل أمر الطباعة على الوجهين (يلزم أن تدعم الطابعة ذلك).</p>' : '') + '</div>';
  }
  function tabEmp() {
    return '<div class="card"><h3>تقرير ملف الموظف الكامل (PDF)</h3><div class="rpx-r"><div><label>الشركة</label><select data-f="fe">' + coOpts(ST.fe) + '</select></div><div><label>الموظف</label><select data-f="ee">' + empOpts(ST.ee, ST.fe) + '</select></div></div>' +
      '<div class="row"><button type="button" class="btn" data-a="epreview"' + '>معاينة وتصدير PDF</button></div><p class="mut">يشمل البيانات الأساسية والتأمينات والمستندات وسجل الانتقال والملاحظات وآخر العمليات.</p></div>';
  }
  const BODY = { build: tabBuild, month: tabMonth, jan: tabJan, form2: tabForm2, tpl: tabTpl, emp: tabEmp, acct: tabAcct };
  const tabsHtml = () => '<div class="rpx-tabs" role="tablist">' + TABS.map(([k, l]) => '<button type="button" role="tab" aria-selected="' + (ST.tab == k) + '" class="rpx-tab' + (ST.tab == k ? ' on' : '') + '" data-a="tab" data-v="' + k + '">' + l + '</button>').join('') + '</div>';
  let painting = false;
  const paintBody = () => { if (painting) return; painting = true; try { paintBody0(); } finally { painting = false; } };
  const paintBody0 = () => { try { sv('ins_rpt_last', ST.spec); } catch (e) {} const b = q$('#rpx-body'); if (b) b.innerHTML = BODY[ST.tab](); const t = q$('#rpx-tabs'); if (t) t.innerHTML = tabsHtml(); };

  /* ---- الإجراءات ---- */
  const getSaved = (id) => saved().find((r) => r.id == id);
  function specOk() { if (!ST.spec.cols.length) { toastX('اختر عمودًا واحدًا على الأقل'); return false; } return true; }
  function markExport(sp, ds) {
    if (!sp.id) return;
    const l = saved(), r = l.find((x) => x.id == sp.id); if (!r) return;
    const wage = ds.rows.filter((x) => x.k == 'row').reduce((a, x) => a + (ds.cols.some((c) => c.k == 'wage') ? +x.raw[ds.cols.findIndex((c) => c.k == 'wage')] || 0 : 0), 0);
    if (r.lastN != null && (r.lastN != ds.n || Math.abs((r.lastWage || 0) - wage) > 0.01)) toastX('تنبيه: تغيّر التقرير عن آخر تصدير — العدد ' + num(r.lastN) + ' ← ' + num(ds.n) + '، الأجور ' + mm(r.lastWage || 0) + ' ← ' + mm(wage));
    r.lastExport = Date.now(); r.lastN = ds.n; r.lastWage = wage; sv(KEY, l);
  }
  function reportPreview(sp) { const ds = runSpec(sp); const sheets = [{ name: ds.title.slice(0, 28), ...ds }]; const o = { title: ds.title, sub: ds.sub, body: chartHtml(ds) + tableHtml(ds) + '<p class="note">عدد الصفوف: ' + num(ds.n) + '</p>', xlsx: async () => { if (!exportGuard(sp, ds, 'excel')) return; await saveXlsx(sheets, autoName(sp, ds), ds.title, ds.sub); }, xlsxBytes: () => buildXlsx(sheets, ds.title, ds.sub) }; previewDoc(o, ds.cols.length > 6 ? 'landscape' : 'portrait'); }
  const act = {
    tab: (v) => { ST.tab = v; paintBody(); },
    up: (v) => { const i = +v, c = ST.spec.cols; if (i > 0) { [c[i - 1], c[i]] = [c[i], c[i - 1]]; paintBody(); } },
    dn: (v) => { const i = +v, c = ST.spec.cols; if (i < c.length - 1) { [c[i + 1], c[i]] = [c[i], c[i + 1]]; paintBody(); } },
    rm: (v) => { const c = ST.spec.cols, k = c[+v]; c.splice(+v, 1); if (ST.spec.sort == k) ST.spec.sort = ''; if (ST.spec.group == k) ST.spec.group = ''; paintBody(); },
    add: (v) => { if (!ST.spec.cols.includes(v)) ST.spec.cols.push(v); paintBody(); },
    new: () => { ST.spec = newSpec(); paintBody(); },
    preview: () => { if (specOk()) reportPreview(ST.spec); },
    preset: (v) => {
      const mo = mo0(), first = mo + '-01', last = mo + '-31';
      const base = { ...newSpec('emp'), co: ST.spec.co || '' };
      if (v == 'actco') ST.spec = { ...base, name: 'نشطين شركة', status: 'active' };
      else if (v == 'resmo') ST.spec = { ...base, name: 'مستقيلين الشهر', mode: 'period', basis: 'end', from: first, to: last, status: 'resigned' };
      else if (v == 'inmo') ST.spec = { ...base, name: 'دخول الشهر', mode: 'period', basis: 'start', from: first, to: last };
      else if (v == 'snap1') ST.spec = { ...base, name: 'لقطة أول الشهر', mode: 'snap', snap: first, snapState: 'insured' };
      else if (v == 'resuntil') ST.spec = { ...base, name: 'مستقيلين حتى اليوم', mode: 'snap', snap: today(), snapState: 'resignedUntil', cols: ['name', 'code', 'fno', 'co', 'job', 'start', 'end', 'rtype', 'statusAt'] };
      else if (v == 'move') ST.spec = { ...base, name: 'حركة الشهر', mode: 'move', from: first };
      else if (v == 'oldnew') ST.spec = { ...base, name: 'أقدم موظفين', status: 'active', sort: 'start', dir: 1, cols: ['name', 'co', 'job', 'start', 'svc', 'age'] };
      else if (v == 'retire') ST.spec = { ...base, name: 'قرب المعاش', status: 'active', sort: 'age', dir: -1, cols: ['name', 'co', 'job', 'age', 'start', 'svc'] };
      else if (v == 'wagedist') ST.spec = { ...base, name: 'توزيع الأجور', mode: 'wagedist' };
      else if (v == 'dups') ST.spec = { ...base, name: 'مكررات محتملة', mode: 'dups' };
      else if (v == 'pending') { const d = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); ST.spec = { ...base, name: 'طلبات معلّقة أقدم من 30 يوم', mode: 'period', basis: 'reqInDate', from: '', to: d, reqSt: 'قيد المراجعة', cols: ['name', 'co', 'reqIn', 'reqInDate', 'inSt', 'reqOut', 'outSt'] }; }
      else if (v == 'absopen') ST.spec = { ...base, name: 'حالات انقطاع مفتوحة', absopen: '1' };
      else if (v == 'missing') ST.spec = { ...base, name: 'تقرير النواقص', status: 'active', missing: 'insno', cols: ['name', 'co', 'job', 'insno', 'phone', 'code', 'ndocs'] };
      paintBody();
    },
    sched: (v) => { const l = saved(), r = l.find((x) => x.id == v); if (!r) return; r.sched = r.sched == 'monthly' ? '' : 'monthly'; r.lastSched = mo0(); sv(KEY, l); toastX(r.sched ? 'تمت جدولة التقرير شهريًا — سيظهر إشعار إنه جاهز أول كل شهر' : 'أُلغيت الجدولة', 1); paintBody(); },
    bxlsx: async () => { if (!specOk()) return; const ds = runSpec(ST.spec); if (!exportGuard(ST.spec, ds, 'excel')) return; await saveXlsx([{ name: ds.title.slice(0, 28), ...ds }], autoName(ST.spec, ds), ds.title, ds.sub); },
    bcsv: async () => { if (!specOk()) return; const ds = runSpec(ST.spec); if (!exportGuard(ST.spec, ds, 'csv')) return; const csv = '\uFEFF' + [ds.cols.map((c) => c.label), ...ds.rows.map((r) => r.cells)].map((r) => r.map((c) => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n'); const dl = await getDL(); await dl.save({ filename: safeName(autoName(ST.spec, ds)) + '.csv', data: new TextEncoder().encode(csv) }); toastX('تم حفظ ملف CSV', 1); },
    bprint: () => { if (specOk()) reportPreview(ST.spec); },
    bpin: () => { const v = window.prompt ? window.prompt('رقم سري اختياري لقفل الأعمدة الحساسة (القومي/التليفون/الأجر) — اتركه فارغًا للإلغاء') : ''; sv('ins_rpt_pin', v || ''); toastX(v ? 'تم تفعيل قفل الأعمدة الحساسة' : 'أُلغي القفل', 1); },
    gxlsx: async () => {
      if (!specOk()) return;
      const cos = ST.spec.co ? (S.companies || []).filter((c) => c.id == ST.spec.co) : (S.companies || []);
      const sheets = cos.map((c) => { const ds = runSpec({ ...ST.spec, co: c.id }); return { name: c.name.slice(0, 28), ...ds }; }).filter((x) => x.n);
      if (!sheets.length) return toastX('لا توجد بيانات');
      const ds = runSpec(ST.spec); if (!exportGuard(ST.spec, ds, 'excel')) return;
      await saveXlsx(sheets, autoName(ST.spec, ds) + '-بالشركات', ds.title, ds.sub);
    },
    bshare: async () => {
      if (!specOk()) return; const ds = runSpec(ST.spec); if (!exportGuard(ST.spec, ds, 'share')) return;
      const sheets = [{ name: ds.title.slice(0, 28), ...ds }];
      const o = { title: ds.title, sub: ds.sub, body: tableHtml(ds), xlsxBytes: () => buildXlsx(sheets, ds.title, ds.sub), build: (or, pv) => docHtml(o, or, pv) };
      await sharePreview(o, ds.cols.length > 6 ? 'landscape' : 'portrait');
    },
    save: () => {
      if (!specOk()) return;
      const sp = ST.spec; let name = String(sp.name || '').trim();
      if (!name) { toastX('اكتب اسمًا للتقرير أولًا'); const i = q$('#rpx-body [data-f=name]'); if (i) i.focus(); return; }
      const l = saved();
      if (!sp.id && l.some((r) => r.name == name)) { toastX('يوجد تقرير بنفس الاسم؛ غيّر الاسم أو افتحه للتعديل'); return; }
      const rec = { ...sp, name, id: sp.id || uid(), dir: +sp.dir || 1 };
      const i = l.findIndex((r) => r.id == rec.id); if (i >= 0) l[i] = rec; else l.push(rec);
      if (sv(KEY, l)) { ST.spec = { ...rec }; toastX('تم حفظ التقرير «' + name + '»', 1); paintBody(); }
    },
    run: (v) => { const r = getSaved(v); if (r) reportPreview(r); },
    edit: (v) => { const r = getSaved(v); if (r) { ST.spec = JSON.parse(JSON.stringify(r)); paintBody(); window.scrollTo(0, 0); } },
    dup: (v) => { const r = getSaved(v); if (!r) return; const l = saved(); let n = r.name + ' (نسخة)', k = 2; while (l.some((x) => x.name == n)) n = r.name + ' (نسخة ' + (k++) + ')'; l.push({ ...JSON.parse(JSON.stringify(r)), id: uid(), name: n }); if (sv(KEY, l)) paintBody(); },
    del: (v) => { const r = getSaved(v); if (!r) return; const go2 = () => { sv(KEY, saved().filter((x) => x.id != v)); if (ST.spec.id == v) ST.spec = newSpec(); paintBody(); }; if (typeof ask === 'function') ask('حذف التقرير «' + r.name + '»؟', go2); else if (confirm('حذف التقرير «' + r.name + '»؟')) go2(); },
    mpreview: () => previewDoc(monthDoc(ST.mo, ST.mco), 'portrait'),
    mcur: () => { ST.mo = mo0(); paintBody(); },
    mprev: () => { ST.mo = prevMo(); paintBody(); },
    mxlsx: () => monthDoc(ST.mo, ST.mco).xlsx(),
    jpreview: () => { sv(FCKEY, ST.fc); previewDoc(forecastDoc(ST.fc), 'portrait'); },
    jreset: () => { ST.fc = fcDefaults(); try { localStorage.removeItem(FCKEY); } catch (e) { /* لا شيء */ } paintBody(); },
    tpreview: () => {
      if (ST.tpl == 'folder') { const l = ST.temp ? (S.emps || []).filter((e) => e.id == ST.temp) : (S.emps || []).filter((e) => isAct(e) && (!ST.tco || e.cid == ST.tco)); if (!l.length) return toastX('لا يوجد موظفون مطابقون'); if (l.length > 150) return toastX('العدد كبير (' + num(l.length) + ')؛ اختر شركة أو موظفًا بعينه'); previewDoc(folderDoc(l), 'portrait'); }
      else if (ST.tpl == 'payroll') previewDoc(payrollDoc(ST.tco, ST.tmo), 'landscape');
      else previewDoc(adminDoc(ST.tco), 'portrait');
    },
    epreview: () => { const e = (S.emps || []).find((x) => x.id == ST.ee); if (!e) return toastX('اختر الموظف أولًا'); previewDoc(empFullDoc(e), 'portrait'); },
    f2preview: () => form2Guarded((d) => preview({ title: 'نموذج 2 — تحديث أجور المؤمن عليهم — ' + cnm(ST.f2.co), orient: 'landscape', xlsx: () => form2XlsxAction(d), build: (or, pv) => F2().form2PrintHtml(d, NOSI64 || '', pv, EAGLE64 || '') })),
    f2xlsx: () => form2Guarded((d) => form2XlsxAction(d)),
    acctshow: () => { if (monthlyData()) paintBody(); },
    acctcur: () => { ST.acct.mo = today().slice(0, 7); ST.acct.build = null; paintBody(); },
    acctprev: () => { ST.acct.mo = monthlyDefaultMo(); ST.acct.build = null; paintBody(); },
    acctxlsx: () => monthlyExportChoice('xlsx'),
    acctpdf: () => monthlyExportChoice('pdf'),
    f2excl: (v) => { const f = ST.f2; if (!f.excl.includes(v)) f.excl.push(v); paintBody(); },
    f2open: (v) => { try { if (typeof prof === 'function') prof(v); } catch (e) { /* لا شيء */ } },
    f2refresh: () => paintBody(),
    f2quality: () => { try { go('fin'); } catch (e) { toastX('افتح شاشة التقارير المالية ← لوحة جودة البيانات (C16)'); } },
    f2saveco: () => {
      const f = ST.f2, co = (S.companies || []).find((c) => c.id === f.co);
      if (!co) return;
      co.sector = (f.sector || '').trim(); co.comReg = (f.comReg || '').trim(); co.comRegU = (f.comRegU || '').trim(); co.taxReg = (f.taxReg || '').trim();
      save(); toastX('تم حفظ بيانات الشركة', 1);
    }
  };
  function onChange(el) {
    const f = el.dataset.f; let v = el.value;
    // لا نعيد رسم الصفحة عند تغيير حقل نصي/رقمي: الحدث قد يأتي أثناء ضغطة زر فيضيع الضغط. نحدّث الجزء المتأثر فقط.
    if (f == 'tpl') { ST.tpl = v; paintBody(); return; }
    if (f.startsWith('f2.')) {
      const k = f.slice(3);
      if (k === 'co') { ST.f2.co = v; ST.f2.excl = []; paintBody(); return; }
      if (k === 'mo' || k === 'issued') { ST.f2[k] = v; paintBody(); return; }
      if (k === 'sector' || k === 'comReg' || k === 'comRegU' || k === 'taxReg') { ST.f2[k] = v; return; }
      return;
    }
    if (f.startsWith('acct.')) {
      const k = f.slice(5);
      if (k === 'mo' || k === 'tp') { ST.acct[k] = v; ST.acct.build = null; paintBody(); }
      return;
    }
    if (f.startsWith('fc.')) {
      const k = f.slice(3); ST.fc[k] = (k == 'co') ? v : (v === '' ? 0 : +v); sv(FCKEY, ST.fc);
      const kp = q$('#rpx-kpi'); if (kp) { const r = forecast(ST.fc); kp.innerHTML = janKpi(r.tot, r); }
      return;
    }
    if (['mo', 'mco', 'tco', 'temp', 'tmo', 'fe', 'ee'].includes(f)) { ST[f] = v; if (f == 'tco') ST.temp = ''; if (f == 'fe') ST.ee = ''; if (f == 'tco' || f == 'fe') paintBody(); return; }
    const sp = ST.spec;
    if (f == 'src') { ST.spec = { ...newSpec(v), id: sp.id, name: sp.name }; paintBody(); return; }
    if (f == 'dir') v = +v;
    sp[f] = v;
    sv('ins_rpt_last', sp); if (['co', 'status', 'sort', 'group', 'dir', 'mode', 'basis', 'job', 'reqSt', 'hasPhone', 'hasCode', 'missing', 'snap', 'snap2', 'snapState', 'from', 'to'].includes(f)) paintBody();
  }
  const root = () => q$('#view');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('#view [data-a]'); if (!b || !q$('#rpx-body')) return;
    const a = b.dataset.a; if (act[a]) { ev.preventDefault(); try { act[a](b.dataset.v); } catch (e) { console.error('[rpx]', e); toastX('تعذر تنفيذ الإجراء'); } }
  });
  document.addEventListener('keydown', (ev) => { if (ev.ctrlKey && ev.shiftKey && (ev.key == 'R' || ev.key == 'r')) { const t = ev.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName || '')) return; ev.preventDefault(); if (typeof go == 'function') go('rpx'); } });
  document.addEventListener('change', (ev) => { const el = ev.target; if (!el || !q$('#rpx-body') || !el.closest || !el.closest('#view')) return;
    if (el.dataset && el.dataset.excl) { const sp = ST.spec; sp.excl = sp.excl || []; if (el.checked && !sp.excl.includes(el.dataset.excl)) sp.excl.push(el.dataset.excl); if (!el.checked) sp.excl = sp.excl.filter((x) => x != el.dataset.excl); paintBody(); return; }
    if (el.dataset && el.dataset.f) { try { onChange(el); } catch (e) { console.error('[rpx]', e); } } });

  /* ---- تسجيل الصفحة في القائمة ---- */
  const grp = NAV.find((g) => g[0] == 'التأمينات والمالية') || NAV[NAV.length - 1];
  if (!grp[1].some((x) => x[0] == 'rpx')) grp[1].push(['rpx', 'sheet', 'التقارير والطباعة']);
  VT.rpx = 'التقارير والطباعة'; VG.rpx = grp[0];
  R.rpx = function () {
    try { const l = saved(); let changed = false; l.forEach((r) => { if (r.sched == 'monthly' && r.lastSched != mo0()) { r.lastSched = mo0(); changed = true; setTimeout(() => toastX('تقريرك الشهري «' + r.name + '» جاهز — شغّله من تقاريري المحفوظة', 1), 300); } }); if (changed) sv(KEY, l); } catch (e) {}
    return '<div class="rpx"><div id="rpx-tabs">' + tabsHtml() + '</div><div id="rpx-body">' + BODY[ST.tab]() + '</div></div>'; };
  const _go = go;
  go = function (v) { const r = _go.apply(this, arguments); if (v == 'rpx') { try { const a = $('act'); if (a) a.innerHTML = ''; } catch (e) { /* لا شيء */ } } return r; };

  /* ---- ربط نافذة «طباعة / تصدير» القديمة (كل الصفحات): معاينة + PDF (75/76) ---- */
  const _prt = window.prt;
  if (typeof _prt === 'function') {
    window.prt = prt = function () {
      const r = _prt.apply(this, arguments);
      try {
        const b = q$('#modal button[onclick="rdirect()"]');
        if (b && b.parentNode && !q$('.rpx-x', b.parentNode)) {
          b.insertAdjacentHTML('beforebegin', '<button type="button" class="btn rpx-x" onclick="AmanRpt.previewCurrent()">' + ic('eye', 16) + ' معاينة قبل الطباعة</button>');
          b.insertAdjacentHTML('afterend', '<button type="button" class="btn s rpx-x" onclick="AmanRpt.pdfCurrent()">' + ic('down', 16) + ' تصدير PDF</button>');
          const pdfBtn = q$('#modal button[onclick="AmanRpt.pdfCurrent()"]');
          if (pdfBtn) pdfBtn.insertAdjacentHTML('afterend', '<button type="button" class="btn s rpx-x" onclick="AmanRpt.shareCurrent()">' + ic('share', 16) + ' مشاركة</button>');
        }
      } catch (e) { /* لا شيء */ }
      return r;
    };
  }
  const fixOrient = (h, or) => String(h).replace(/@page\{size:A4 (landscape|portrait)/, '@page{size:A4 ' + or);
  window.AmanRpt = {
    runSpec, docHtml, forecast, monthDoc, empFullDoc, folderDoc, payrollDoc, adminDoc, preview, closePreview, doPdf, doPrint,
    buildXlsx, shareFile, shareFiles, shareSavedFile, shareCurrent, shareMonthlyXlsx, shareMonthlyPdf, shareMonthlyBoth, monthlyShare, monthlyExportChoice, monthlyExportSave, monthlyExportShare, monthlyXlsxBuffer, monthlyPdfFile,
    openEmpReport: (id) => { const e = (S.emps || []).find((x) => x.id == id); if (e) previewDoc(empFullDoc(e), 'portrait'); },
    previewCurrent: () => { if (typeof _r === 'undefined' || !_r) return; closeM(); preview({ title: _r.t, orient: 'landscape', build: (or, pv) => fixOrient(_r.h, or).replace('</style>', (pv ? '.np{display:none!important}html{background:#6b6b6b}body{background:#fff!important;max-width:' + (or == 'landscape' ? '297' : '210') + 'mm;margin:14px auto;padding:10mm;box-shadow:0 2px 14px #0008}' : '') + '</style>') }); },
    pdfCurrent: () => { if (typeof _r === 'undefined' || !_r) return; closeM(); doPdf(fixOrient(_r.h, 'landscape'), _r.t); },
    shareCurrent
  };
  window.AmanShare = { shareFile, shareSavedFile, shareCurrent };
})();
