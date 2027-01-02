/* غراء PWA — الموجة 4، الخطوة 4-6 (أندرويد فقط — لا يُحمَّل على سطح المكتب).
   يعمل فقط عندما يكون التطبيق في متصفح (بلا Capacitor وبلا desk حقيقي)
   ومفتاح القلب ins_sync_pwa='1' (افتراضياً مغلق — L3؛ إغلاقه يوقف
   تسجيل الـ SW والتثبيت والرجوع داخل التطبيق فوراً بلا بناء).
   - تسجيل Service Worker (sw.js) + تنبيه غير حاجب عند توفر إصدار جديد.
   - التقاط beforeinstallprompt وعرض التثبيت من الإعدادات.
   - زر الرجوع في المتصفح: حالة فخ واحدة تعيد التنقل داخل التطبيق بدل
     الخروج منه فوراً (مكافئ aman-android-back.js في غلاف Capacitor).
   لا يلمس بيانات ولا مزامنة ولا desk.scan — المسح الضوئي يبقى بلا desk
   كما هو على أندرويد اليوم (مدخل ملف هو البديل). */
(function () {
  'use strict';
  // لا يعمل داخل غلاف Capacitor (له محدِّث APK الخاص) ولا على سطح المكتب
  // Electron (له محدِّثه الخاص) — PWA للمتصفح فقط.
  var C = window.Capacitor;
  if (C && C.isNativePlatform && C.isNativePlatform()) return;
  var isDesktop = !!(window.desk && typeof window.desk.dbStatus === 'function');
  if (isDesktop) return;

  var KEY = 'ins_sync_pwa';
  function pwaOn() { try { return window.localStorage && window.localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function say(m, ok) { try { if (typeof toast === 'function') toast(m, ok); } catch (e) {} }

  var deferredPrompt = null;
  function install() {
    if (!deferredPrompt) { say('التثبيت غير متاح من هذا المتصفح الآن — افتح قائمة المتصفح واختر «إضافة إلى الشاشة الرئيسية»'); return; }
    var p = deferredPrompt; deferredPrompt = null;
    try { var pr = p.prompt(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
  }
  window.amanPwa = {
    enabled: pwaOn,
    installable: function () { return !!deferredPrompt; },
    install: install,
    updateAvailable: false
  };
  window.addEventListener('beforeinstallprompt', function (e) {
    if (!pwaOn()) return;
    e.preventDefault();
    deferredPrompt = e;
    try { window.dispatchEvent(new Event('aman-pwa-installable')); } catch (err) {}
  });
  window.addEventListener('appinstalled', function () { deferredPrompt = null; });

  // تسجيل Service Worker — فقط عند التفعيل وعلى http(s).
  function registerSW() {
    if (!pwaOn()) return;
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    try {
      var pr = navigator.serviceWorker.register('sw.js');
      pr.then(function (reg) {
        try {
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                window.amanPwa.updateAvailable = true;
                try { window.dispatchEvent(new Event('aman-pwa-update')); } catch (err) {}
                say('يتوفر إصدار جديد من التطبيق — أعد تحميل الصفحة للتحديث', 1);
              }
            });
          });
        } catch (e) {}
      });
      if (pr && pr.catch) pr.catch(function () { /* صامت: PWA غير متاح على هذا المضيف */ });
    } catch (e) {}
  }

  // زر الرجوع في المتصفح (مكافئ aman-android-back.js).
  function backShim() {
    if (!pwaOn()) return;
    if (!window.history || !window.history.pushState) return;
    var HOME = 'dash', stack = [], replaying = false, exitAt = 0;
    function pageNow() { try { return typeof cur !== 'undefined' && cur ? cur : HOME; } catch (e) { return HOME; } }
    function locked() { try { return window.amanLock && typeof amanLock.isLocked === 'function' && amanLock.isLocked(); } catch (e) { return false; } }
    function shown(x) { if (!x) return false; var r = x.getBoundingClientRect(); if (!r.width || !r.height) return false; var cs = getComputedStyle(x); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
    function closeOverlay() {
      var det = document.querySelector('details.emp-tools[open], details.emp-rowmenu[open]'); if (det) { det.removeAttribute('open'); return true; }
      var m = document.getElementById('modal'); if (m && m.classList.contains('on')) { try { closeM(); } catch (e) { m.classList.remove('on'); } return true; }
      var d = document.getElementById('drawer'); if (d && d.classList.contains('on')) { try { closeD(); } catch (e) { d.classList.remove('on'); } return true; }
      var s = document.getElementById('side'); if (s && s.classList.contains('show')) { s.classList.remove('show'); document.body.classList.remove('sbo'); return true; }
      var u = document.getElementById('aua'); if (u) { u.remove(); return true; }
      var all = document.querySelectorAll('.ef-ov, .ocr-ov, .at-ov, .dv-modal, .rpv, .ocr-zoom, .at-bellwrap, .p-dialog-mask, .p-drawer-mask, .p-overlay-mask, .p-popover, .p-menu, .p-select-overlay, .p-datepicker-panel, [role="dialog"]');
      var dlg = null;
      for (var i = all.length - 1; i >= 0; i--) { if (shown(all[i])) { dlg = all[i]; break; } }
      if (dlg) {
        var x = dlg.querySelector('.ef-x, .dv-x, .p-dialog-close-button, .p-drawer-close-button, [aria-label="Close"], [aria-label="إغلاق"]');
        if (x) x.click();
        else ['keydown', 'keyup'].forEach(function (t) { document.dispatchEvent(new KeyboardEvent(t, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); });
        return true;
      }
      return false;
    }
    function trap() { try { history.pushState({ amanTrap: 1 }, ''); } catch (e) {} }
    try {
      var _go = go;
      go = function (v) {
        var before = pageNow();
        var r = _go.apply(this, arguments);
        if (!replaying && typeof v === 'string' && v !== before) {
          if (stack[stack.length - 1] !== before) stack.push(before);
          if (stack.length > 40) stack.shift();
        }
        return r;
      };
    } catch (e) { return; }
    trap();
    window.addEventListener('popstate', function () {
      // شاشة القفل: لا نرجع ولا نخرج (وإلا تتخطى القفل) — نعيد الفخ.
      if (locked()) { trap(); return; }
      if (closeOverlay()) { exitAt = 0; trap(); return; }
      var now = pageNow(), prev = null;
      while (stack.length) { var p = stack.pop(); if (p && p !== now) { prev = p; break; } }
      if (prev) { exitAt = 0; replaying = true; try { go(prev); } finally { replaying = false; } trap(); return; }
      if (now !== HOME) { exitAt = 0; replaying = true; try { go(HOME); } finally { replaying = false; } trap(); return; }
      // الشاشة الرئيسية: ضغطتان للخروج (الثانية تنسحب من سجل المتصفح).
      if (Date.now() - exitAt < 2000) { try { history.go(-1); } catch (e) {} return; }
      exitAt = Date.now(); say('اضغط رجوع مرة أخرى للخروج'); trap();
    });
  }

  registerSW();
  backShim();
})();
