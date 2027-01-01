/* زر الرجوع في أندرويد: يغلق النافذة المفتوحة أولًا، ثم يرجع للصفحة السابقة داخل التطبيق،
   وفي الشاشة الرئيسية يطلب ضغطتين متتاليتين للخروج. يحتاج إضافة @capacitor/app (موجودة في package.json).
   لو الإضافة غير مسجّلة يبقى السلوك الافتراضي (خروج) ولا يحدث أي خطأ. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var App = C.Plugins && C.Plugins.App;
  if (!App || typeof App.addListener !== 'function') return;

  var HOME = 'dash', stack = [], replaying = false, exitAt = 0;
  var $ = function (id) { return document.getElementById(id); };
  var say = function (m) { try { if (typeof toast === 'function') toast(m); } catch (e) {} };

  // سجل الصفحات: كل go() إلى صفحة مختلفة يضيف الصفحة السابقة للمكدّس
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

  function pageNow() { try { return typeof cur !== 'undefined' && cur ? cur : HOME; } catch (e) { return HOME; } }
  function vis(sel) { var x = document.querySelector(sel); return x && x.offsetParent !== null ? x : null; }

  function closeOverlay() {
    // 1) نوافذ التطبيق القديمة
    var m = $('modal'); if (m && m.classList.contains('on')) { try { closeM(); } catch (e) { m.classList.remove('on'); } return true; }
    var d = $('drawer'); if (d && d.classList.contains('on')) { try { closeD(); } catch (e) { d.classList.remove('on'); } return true; }
    var s = $('side'); if (s && s.classList.contains('show')) { s.classList.remove('show'); document.body.classList.remove('sbo'); return true; }
    // 2) إشعار التحديث
    var u = $('aua'); if (u) { u.remove(); return true; }
    // 3) نوافذ Vue/PrimeVue وأي حوار مفتوح: نرسل Escape ونضغط زر الإغلاق إن وُجد
    var dlg = vis('.p-dialog-mask, .p-drawer-mask, .p-overlay-mask, [role="dialog"]');
    if (dlg) {
      var x = dlg.querySelector('.p-dialog-close-button, .p-drawer-close-button, [aria-label="Close"], [aria-label="إغلاق"]');
      if (x) x.click();
      else ['keydown', 'keyup'].forEach(function (t) { document.dispatchEvent(new KeyboardEvent(t, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); });
      return true;
    }
    return false;
  }

  function onBack() {
    // شاشة القفل: لا نرجع ولا نخرج (وإلا تتخطى القفل)
    try { if (window.amanLock && typeof amanLock.isLocked === 'function' && amanLock.isLocked()) return; } catch (e) {}
    if (closeOverlay()) { exitAt = 0; return; }
    var now = pageNow();
    // الشاشة الرئيسية أولًا: ضغطتان للخروج، وسجل الصفحات لا يتدخل هنا أبدًا
    if (now === HOME) {
      stack.length = 0;
      if (Date.now() - exitAt < 2000) { try { App.exitApp(); } catch (e) {} return; }
      exitAt = Date.now(); say('اضغط رجوع مرة أخرى للخروج'); return;
    }
    var prev = null;
    while (stack.length) { var p = stack.pop(); if (p && p !== now) { prev = p; break; } }
    if (prev) { exitAt = 0; replaying = true; try { go(prev); } finally { replaying = false; } return; }
    exitAt = 0; replaying = true; try { go(HOME); } finally { replaying = false; }
  }

  try { var h = App.addListener('backButton', onBack); if (h && h.catch) h.catch(function () {}); } catch (e) {}
  window.amanBack = { handle: onBack };
})();
