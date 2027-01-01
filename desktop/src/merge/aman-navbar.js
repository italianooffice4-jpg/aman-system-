/* Aman — شريط الإجراءات السريعة (Navbar) أعلى الشاشة — نسخة أندرويد
   مطوي ويتوسع باللمس (أو الماوس)، أيقونات مضيئة، وخانة بحث. ملف مستقل لا يغيّر أي منطق.
   للإيقاف: localStorage.setItem('ins_nav','0') ثم إعادة التحميل. */
(function () {
  'use strict';
  try { if (localStorage.getItem('ins_nav') === '0') return; } catch (e) {}
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  /* أندرويد أصلي (Capacitor) أم لا — الميك ووضع التأمينات أندرويد فقط، والديسكتوب
     يبقى كتابة فقط بلا زر ميك وبلا زر الوضع. نفس فحص غراء الصوت (aman-v15-voice.js). */
  const NATIVE = (() => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();
  const ACT = [
    { l: 'موظف جديد', i: 'uplus', c: '#6ee7ff', f: () => editE() },
    { l: 'طلب دخول', i: 'clip', c: '#a78bfa', f: () => editQ() },
    { l: 'رفع كشوف مرتبات', i: 'up', c: '#f472b6', f: () => impP() },
    { l: 'تقرير سريع', i: 'sheet', c: '#fbbf24', f: () => nv('fin') }
  ];
  /* «أنا في التأمينات» (15.11.22): في الشريط الظاهر نفسه — الصفان القديمة (.hq في
     الـ hero و.dq-grid في لوحة Vue) مخفيان بقاعدة CSS في aman-navbar.css فلا يُرى
     زرّهما، فالزرار هنا هو المدخل الوحيد الظاهر للوضع الميداني. أندرويد فقط. */
  if (NATIVE) ACT.splice(1, 0, { l: 'أنا في التأمينات', i: 'building', c: '#fb923c', f: () => { try { if (window.fieldOpen) window.fieldOpen(); } catch (e) {} } });
  const SEARCH_C = '#34d399';

  /* يفتح نافذة البحث السريع (Vue أو القديمة) ويضع فيها النص */
  function openQuickSearch(txt) {
    try { window.gs(); } catch (e) { console.error('[AmanFX]', e); return; }
    setTimeout(() => {
      const q = document.querySelector('.at-qs input, #gq'); if (!q) return;
      q.value = txt || '';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      q.focus();
      try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) {}
    }, 60);
  }

  function buildNav() {
    const slot = document.createElement('div');
    slot.className = 'fxnav-slot noprint';
    slot.innerHTML = '<nav class="fxnav" aria-label="إجراءات سريعة">' +
      ACT.map((a, i) => '<button type="button" class="fxn-it" data-i="' + i + '" title="' + a.l + '" style="--acc:' + a.c + '"><span class="fxn-ic">' +
        safe(() => ic(a.i, 22), '') + '</span><span class="fxn-lb">' + a.l + '</span></button>').join('') +
      '<div class="fxn-it fxn-search' + (NATIVE ? ' has-mic' : '') + '" title="بحث (Ctrl K)" style="--acc:' + SEARCH_C + '"><span class="fxn-ic" role="button" tabindex="-1">' +
      safe(() => ic('search', 22), '') + '</span><span class="fxn-lb fxn-sw"><input class="fxn-in" type="text" placeholder="بحث…" autocomplete="off" aria-label="بحث" />' +
      /* ميك البحث الصوتي داخل مربع بحث الشريط نفسه (15.11.22 — أندرويد فقط):
         نفس زر QuickSearch، لا زرار عائم، ولا إملاء كيبورد — بحث صوتي داخل التطبيق. */
      (NATIVE ? '<button type="button" class="fxn-mic" title="بحث صوتي" aria-label="بحث صوتي">' + safe(() => ic('mic', 15), '') + '</button>' : '') + '</span></div>' +
      '</nav>';
    wireNav(slot);
    return slot;
  }

  function wireNav(slot) {
    const nav = slot.querySelector('.fxnav'), inp = nav.querySelector('.fxn-in');
    const touchy = () => !!(window.matchMedia && matchMedia('(hover: none)').matches) && getComputedStyle(nav).position === 'absolute';
    /* ميك الشريط (15.11.22): ضغطة واحدة تبدأ الاستماع داخل التطبيق — يفتح البحث
       السريع أولاً (حتى تُرى النتائج في مربعه)، ثم voiceAskQs (أو voiceAsk رجوعاً):
       أوامر + أرقام رقماً رقماً + حارس الخصوصية. mousedown يمنع فتح الكيبورد،
       فالضغطة لا تكتب ولا تُظهر لوحة المفاتيح. ليس زر fxn-it فلا يعترضه منطق اللمس. */
    const mic = nav.querySelector('.fxn-mic');
    if (mic) {
      mic.addEventListener('mousedown', (e) => { e.preventDefault(); });
      mic.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        nav.classList.remove('open');
        try { if (window.gs) window.gs(); } catch (x) {}
        try {
          if (window.voiceAskQs) window.voiceAskQs();
          else if (window.voiceAsk) window.voiceAsk();
        } catch (x) { console.error('[AmanFX]', x); }
      });
    }
    nav.querySelectorAll('button.fxn-it').forEach((b) => b.addEventListener('click', (e) => {
      if (touchy() && !nav.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); nav.classList.add('open'); return; }
      nav.classList.remove('open');
      try { ACT[+b.dataset.i].f(); } catch (x) { console.error('[AmanFX]', x); }
    }));
    nav.querySelector('.fxn-search .fxn-ic').addEventListener('click', () => {
      if (touchy() && !nav.classList.contains('open')) nav.classList.add('open');
      inp.focus();
    });
    let t = 0;
    const go = () => { clearTimeout(t); const v = inp.value.trim(); if (!v) return; inp.value = ''; inp.blur(); nav.classList.remove('open'); openQuickSearch(v); };
    inp.addEventListener('input', () => { clearTimeout(t); if (inp.value.trim()) t = setTimeout(go, 450); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (inp.value.trim()) go(); else openQuickSearch(''); }
      else if (e.key === 'Escape') { inp.value = ''; inp.blur(); }
    });
    document.addEventListener('pointerdown', (e) => { if (!slot.contains(e.target)) nav.classList.remove('open'); }, true);
  }

  /* يستبدل زر «بحث سريع…» في الهيدر بالشريط (الزر القديم يبقى مخفياً) */
  function mountNav() {
    const top = document.querySelector('header.top');
    if (!top || top.dataset.fxn) return;
    const gsb = top.querySelector('.gsb'); if (!gsb) return;
    top.dataset.fxn = '1'; gsb.classList.add('fxn-hide');
    document.body.classList.add('fxn-on');
    /* أخفِ من صف #act الأزرار المكررة لفعلٍ في الشريط فقط (قواعد #act.fxn-dups في
       aman-navbar.css) — ويبقى غير المكرر (استيراد/طباعة…) فلا يُكسر أي فعل. */
    const act = top.querySelector('#act'); if (act) act.classList.add('fxn-dups');
    gsb.parentNode.insertBefore(buildNav(), gsb);
  }


  function boot() { mountNav(); if (!document.querySelector('.fxnav-slot')) setTimeout(mountNav, 400); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
