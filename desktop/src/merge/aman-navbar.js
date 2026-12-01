/* Aman — شريط الإجراءات السريعة (Navbar) أعلى الشاشة — نسخة أندرويد
   مطوي ويتوسع باللمس (أو الماوس)، أيقونات مضيئة، وخانة بحث. ملف مستقل لا يغيّر أي منطق.
   للإيقاف: localStorage.setItem('ins_nav','0') ثم إعادة التحميل. */
(function () {
  'use strict';
  try { if (localStorage.getItem('ins_nav') === '0') return; } catch (e) {}
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  const ACT = [
    { l: 'موظف جديد', i: 'uplus', c: '#6ee7ff', f: () => editE() },
    { l: 'طلب دخول', i: 'clip', c: '#a78bfa', f: () => editQ() },
    { l: 'رفع كشوف مرتبات', i: 'up', c: '#f472b6', f: () => impP() },
    { l: 'تقرير سريع', i: 'sheet', c: '#fbbf24', f: () => nv('fin') }
  ];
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
      '<div class="fxn-it fxn-search" title="بحث (Ctrl K)" style="--acc:' + SEARCH_C + '"><span class="fxn-ic" role="button" tabindex="-1">' +
      safe(() => ic('search', 22), '') + '</span><span class="fxn-lb fxn-sw"><input class="fxn-in" type="text" placeholder="بحث…" autocomplete="off" aria-label="بحث" /></span></div>' +
      '</nav>';
    wireNav(slot);
    return slot;
  }

  function wireNav(slot) {
    const nav = slot.querySelector('.fxnav'), inp = nav.querySelector('.fxn-in');
    const touchy = () => !!(window.matchMedia && matchMedia('(hover: none)').matches) && getComputedStyle(nav).position === 'absolute';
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
