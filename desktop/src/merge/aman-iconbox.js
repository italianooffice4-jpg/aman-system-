/* Aman — مربع الأيقونات الست في الشريط العلوي — نسخة أندرويد/ديسكتوب
   منطوٍ (أيقونات فقط) ويتوسع بالماوس/التركيز، وعلى اللمس أول نقرة تفتح
   والثانية تفعّل — نفس فكرة شريط النافبار (.fxnav). ملف مستقل لا يغيّر أي منطق:
   ينقل العقد الست نفسها (فلا تُعاد كتابتها) فيستمر كل ما يعيد رسمها قائماً
   (شارة الجرس في go()، وA.syncBtn()، وpaintChips()، وth()).
   للإيقاف: localStorage.setItem('ins_iconbox','0') ثم إعادة التحميل. */
(function () {
  'use strict';
  try { if (localStorage.getItem('ins_iconbox') === '0') return; } catch (e) {}
  var tries = 0;

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  function mount() {
    var top = document.querySelector('header.top');
    var ub = top && top.querySelector('#ub');
    var bell = document.getElementById('bell');
    var mkb = document.getElementById('mkb');
    var thb = document.getElementById('thb');
    var chips = document.getElementById('aman-chips');
    var sf = document.querySelector('aside .sf');
    if (!top || !ub || !bell || !mkb || !thb || !chips || !sf || top.dataset.fxb) {
      if (!top || !top.dataset.fxb) { if (++tries < 12) setTimeout(mount, 400); }
      return;
    }
    var btns = chips.querySelectorAll('button');
    var bLock = null, bSync = null, i;
    for (i = 0; i < btns.length; i++) {
      if ((btns[i].textContent || '').indexOf('قفل') >= 0) bLock = btns[i];
      else bSync = btns[i];
    }
    if (!bLock || !bSync) { if (++tries < 12) setTimeout(mount, 400); return; }
    top.dataset.fxb = '1';
    document.body.classList.add('fxb-on');

    var slot = el('div', 'fxb-slot noprint');
    var box = el('nav', 'fxb');
    box.setAttribute('aria-label', 'أدوات سريعة');
    slot.appendChild(box);
    ub.parentNode.insertBefore(slot, ub);

    function wrap(key, node, label) {
      var w = el('span', 'fxb-it');
      w.dataset.k = key;
      w.appendChild(node);
      if (label != null) { var lb = el('span', 'fxb-lb'); lb.textContent = label; w.appendChild(lb); }
      box.appendChild(w);
      return w;
    }

    wrap('bell', bell, bell.title || 'التنبيهات');
    wrap('mkb', mkb, 'الأرقام');
    wrap('thb', thb, thb.title || 'الوضع الليلي');

    /* القفل: نصه «🔒 قفل» — الأيقونة وحدها في الدائرة والتسمية تحتها.
       لا شيء يعيد كتابة نصه (paintChips يقلب hidden فقط)، فالقسمة مرة واحدة تكفي. */
    var lockTxt = (bLock.textContent || '').replace('🔒', '').trim() || 'قفل';
    bLock.textContent = '🔒';
    var lockWrap = wrap('lock', bLock, lockTxt);

    /* المزامنة: نصها حيّ (تكتبه paintChips كل 3 ثوانٍ) — الأيقونة ☁ وحدها
       في الدائرة والنص الكامل تسمية تحتها، تُزامَن بمراقب طفرات. */
    var syncWrap = wrap('sync', bSync, '');
    var syncLabel = syncWrap.querySelector('.fxb-lb');
    function splitSync() {
      if (!bSync || !syncLabel) return;
      var raw = bSync.textContent || '';
      if (raw !== '' && raw !== '☁') {
        var t = raw.replace(/^☁\s*/, '');
        if (syncLabel.textContent !== t) syncLabel.textContent = t;
        bSync.textContent = '☁';
      }
    }

    /* الإصدار: رقم البناء الحقيقي (لا رقم ثابت) — العقدة نفسها
       «Aman System · الإصدار» تصير التسمية، وأيقونتها نص الرقم
       (لا أيقونة info في مجموعة الرموز). المصدر: أندرويد
       window.amanUpdate.version (نص)، وديسكتوب window.amanUpdate.version()
       (دالة تقرأ info.version من D.updInfo — تُملأ بشكل غير متزامن
       فيُعاد طلبها)؛ وإن تعذّر يبقى النص بلا رقم (لا رقم خاطئ أبداً).
       الضغطة تفتح نافذة التحديثات (ديسكتوب) أو تستدعي الفحص اليدوي
       (أندرويد) — استعادة سلوك شارة #au-chip القديمة. */
    var vic = el('span', 'fxb-ic');
    vic.textContent = '…';
    sf.classList.add('fxb-lb');
    var verWrap = el('span', 'fxb-it');
    verWrap.dataset.k = 'ver';
    verWrap.appendChild(vic);
    verWrap.appendChild(sf);
    box.appendChild(verWrap);
    verWrap.style.cursor = 'pointer';
    verWrap.title = 'التحديثات';
    function readVer() {
      try {
        var au = window.amanUpdate;
        if (au) {
          if (typeof au.version === 'string' && au.version) return au.version;
          if (typeof au.version === 'function') { var v = au.version(); if (v) return v; }
        }
      } catch (e) {}
      return '';
    }
    function paintVer() {
      var v = readVer();
      if (!v) return false;
      if (vic.textContent !== v) { vic.textContent = v; vic.style.fontSize = ''; }
      var lbl = 'Aman System · الإصدار ' + v;
      if (sf.textContent !== lbl) sf.textContent = lbl;
      return true;
    }
    verWrap.addEventListener('click', function () {
      try {
        var au = window.amanUpdate;
        if (au && typeof au.open === 'function') { au.open(); return; }
        if (au && typeof au.check === 'function') { au.check(); }
      } catch (e) {}
    });
    /* 15.11.31: الانتظار أطول (حتى دقيقة) وإعادة الرسم عند مرور الماوس —
       كان الرقم يبقى «…» أحياناً إن تأخرت بيانات التحديث عن 6 ثوانٍ. */
    (function verPoll(n) {
      if (paintVer()) return;
      if (n < 120) setTimeout(function () { verPoll(n + 1); }, 500);
    })(0);
    box.addEventListener('mouseenter', paintVer);

    /* الحاوية القديمة فارغة الآن — تُخفى (تبقى العقدتان المنقولتان حيّتين). */
    chips.style.display = 'none';

    /* تنبيه: هذه الدالة تُستدعى من مراقب الطفرات على المربع نفسه؛ أي كتابة
       داخل المربع — حتى تعيين hidden لنفس القيمة — تولّد طفرة جديدة فتستدعي
       المراقب من جديد في حلقة ميكرومهام لا تنتهي (تجمّد الصفحة ثم تنهار).
       لذلك لا تُكتب أي قيمة إلا عند اختلافها فعلاً عن الحالية. */
    function syncHidden() {
      if (lockWrap && lockWrap.hidden !== !!bLock.hidden) lockWrap.hidden = !!bLock.hidden;
      if (syncWrap && syncWrap.hidden !== !!bSync.hidden) syncWrap.hidden = !!bSync.hidden;
    }

    /* عرض الفتحة = عرض المربع منطوياً؛ لا يُقاس وهو موسَّع (فيعلو فوق المحتوى
       بلا إزاحة للتخطيط) ولا وهو مخفي (شاشة الدخول: العرض صفر). */
    function sizeSlot() {
      if (!slot || !box) return;
      if (box.classList.contains('open') || box.matches(':hover') || box.matches(':focus-within')) return;
      var w = box.offsetWidth;
      /* الفتحة خارج المربع المراقَب، لكن الكتابة بلا داعٍ تُشعل ResizeObserver
         بلا فائدة — تُكتب فقط عند اختلاف العرض. */
      if (w > 0) { var wpx = w + 'px'; if (slot.style.width !== wpx) slot.style.width = wpx; }
    }

    function touchy() {
      try { return !!(window.matchMedia && matchMedia('(hover: none)').matches) && getComputedStyle(box).position === 'absolute'; } catch (e) { return false; }
    }
    box.addEventListener('click', function (e) {
      /* رقم الإصدار زر تحديثات دائماً — لا يعترضه منطق اللمس أبداً */
      if (e.target && e.target.closest && e.target.closest('[data-k="ver"]')) return;
      if (touchy() && !box.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); box.classList.add('open'); }
      else box.classList.remove('open');
    }, true);
    document.addEventListener('pointerdown', function (e) { if (!slot.contains(e.target)) box.classList.remove('open'); }, true);

    var mo = new MutationObserver(function () { splitSync(); syncHidden(); sizeSlot(); });
    mo.observe(box, { subtree: true, childList: true, attributes: true, characterData: true });
    var ro = ('ResizeObserver' in window) ? new ResizeObserver(function () { sizeSlot(); }) : null;
    if (ro) ro.observe(box);
    window.addEventListener('resize', sizeSlot);

    splitSync(); syncHidden(); sizeSlot();
  }

  function boot() { mount(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
