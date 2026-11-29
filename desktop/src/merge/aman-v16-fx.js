/* ==========================================================================
   Aman v16 — تأثيرات الواجهة
   1) شاشة الدخول المتحركة   2) شريط الإجراءات السريعة (Navbar) أعلى الشاشة
   3) زر الرفع               4) زر الحذف
   - ملف مستقل (لا يحتاج إعادة بناء Vue): يغلّف showLogin ويراقب الـ DOM.
   - لا يغيّر أي منطق في البرنامج: الدخول/التسجيل/الحذف/الرفع تعمل بنفس الدوال القديمة.
   - للإيقاف الكامل: localStorage.setItem('ins_ui_fx','0') ثم إعادة تحميل (Ctrl+R).
   ========================================================================== */
(function () {
  'use strict';
  try { if (localStorage.getItem('ins_ui_fx') === '0') return; } catch (e) {}

  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const $ = (id) => document.getElementById(id);
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ======================================================================
     1) تسجيل الدخول
     ====================================================================== */
  (function loginFx() {
    const orig = window.showLogin;
    if (typeof orig !== 'function') return;
    let busy = false, cur = null;
    const LOCK = "<svg viewBox='0 0 24 24' width='18' height='18' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><rect x='4' y='11' width='16' height='10' rx='2'/><path d='M8 11V7a4 4 0 0 1 8 0v4'/></svg>";
    const effMode = (m) => (safe(() => US().length, 1) ? m : 'reg');

    function decorate(mode) {
      const L = $('login'); const box = L && L.querySelector('.lbox'); if (!box) return null;
      const side = box.querySelector('.lside'), form = box.querySelector('.lform');
      if (!side || !form) return null;
      box.classList.add('fx'); box.dataset.mode = mode;
      const lg = safe(() => logo(66), '');
      side.innerHTML = '<div class="fxw">' + lg + '<h2>' + (mode === 'in' ? 'مرحبًا بعودتك!' : 'أهلًا بك!') + '</h2><p>' +
        (mode === 'in' ? 'سجّل دخولك لمتابعة العمل على نظام أمان.' : 'أنشئ حسابك وابدأ إدارة التأمينات في دقائق.') + '</p></div>';
      [...form.querySelectorAll(':scope > label')].forEach((lb) => {
        const inp = lb.nextElementSibling;
        if (!inp || inp.tagName !== 'INPUT' || inp.type === 'checkbox' || lb.querySelector('input')) return;
        const w = document.createElement('div'); w.className = 'fxf';
        const ico = document.createElement('span'); ico.className = 'fxi';
        ico.innerHTML = (inp.type === 'password') ? LOCK : safe(() => ic('user', 18), '');
        lb.parentNode.insertBefore(w, lb);
        inp.placeholder = ' ';
        w.append(inp, lb, ico);
      });
      [...form.children].forEach((c, i) => c.style.setProperty('--i', i));
      return box;
    }

    window.showLogin = function (mode) {
      if (busy) return;
      const m = effMode(mode), L = $('login'), had = L && L.querySelector('.lbox.fx');
      if (RM || !had || cur === m) {
        orig.call(this, mode);
        const box = decorate(m);
        if (box) { cur = m; if (!RM) box.classList.add('fx-first', 'fx-in'); setTimeout(() => { const i = box.querySelector('.lform input'); if (i && document.body.classList.contains('lo')) i.focus(); }, RM ? 0 : 700); }
        return;
      }
      busy = true;
      had.classList.remove('fx-in'); had.classList.add('fx-out');
      const self = this;
      setTimeout(() => {
        orig.call(self, mode);
        const box = decorate(m); cur = m;
        if (!box) { busy = false; return; }
        box.classList.add('fx-cover'); void box.offsetWidth;
        requestAnimationFrame(() => { box.classList.remove('fx-cover'); box.classList.add('fx-in'); });
        setTimeout(() => { busy = false; const i = box.querySelector('.lform input'); if (i) i.focus(); }, 1000);
      }, 520);
    };
  })();

  /* ======================================================================
     2) شريط الإجراءات السريعة (Navbar) — أعلى الشاشة بدل مربع البحث العام
        - مطوي (أيقونات فقط) ويتوسع عند مرور الماوس أو التركيز بلوحة المفاتيح
        - كل أيقونة تضيء بلونها عند مرور الماوس
        - خانة بحث بجوار الأزرار (Enter أو بعد التوقف عن الكتابة يفتح البحث السريع بالنص)
        - Ctrl+K ما زال يعمل كما هو
     ====================================================================== */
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
    gsb.parentNode.insertBefore(buildNav(), gsb);
  }

  /* أزرار الإجراءات السريعة القديمة داخل لوحة التحكم: تُخفى فقط (الشريط صار في الأعلى) */
  function mountDock(root) {
    const sel = '.dq-grid,.hq,.dv-quick', list = [];
    if (root.matches && root.matches(sel)) list.push(root);
    if (root.querySelectorAll) list.push(...root.querySelectorAll(sel));
    list.forEach((g) => { if (!g.closest('#login,#modal,#drawer')) g.dataset.fxd = '1'; });
  }

  /* ======================================================================
     3) زر الرفع
     ====================================================================== */
  const UP_SIG = 'M17 8l-5-5-5 5M12 3v12';
  const FXU = '<span class="fxu" aria-hidden="true"><span class="fxu-lb"><span class="t t-up">جارٍ الرفع</span><span class="t t-ok">تم الرفع</span></span>' +
    '<span class="fxu-seg"><span class="fxu-liq"></span><svg class="fxu-ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></span><span class="fxu-sub" aria-hidden="true"></span>';
  let lastUp = null, lastUpT = 0;
  const recentUp = () => (lastUp && lastUp.isConnected && Date.now() - lastUpT < 30000 ? lastUp : null);
  const fmtSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

  function isUp(el) {
    if (el.classList.contains('fx-up') || el.classList.contains('fx-del')) return false;
    if (!el.matches('button,label.btn,a.btn')) return false;
    if (el.closest('.fxnav,#login,[data-fxd]')) return false;
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return t.length >= 3 && t.length <= 26 && el.innerHTML.indexOf(UP_SIG) >= 0;
  }
  function decUp(el) {
    el.classList.add('fx-up');
    const ico = [...el.children].find((c) => c.tagName === 'svg' || (c.querySelector && c.querySelector(':scope > svg')));
    if (ico) ico.classList.add('fxu-icon');
    if (!el.querySelector(':scope > .fxu')) el.insertAdjacentHTML('beforeend', FXU);
    el.addEventListener('click', () => { lastUp = el; lastUpT = Date.now(); }, true);
  }
  function startUpload(btn, files) {
    if (!btn || !btn.isConnected || btn.classList.contains('run')) return;
    const list = [...(files || [])]; if (!list.length) return;
    const total = Math.max(1, list.reduce((s, f) => s + (f.size || 0), 0));
    const attach = btn.dataset.fxu === 'attach';
    const up = btn.querySelector('.t-up'), ok = btn.querySelector('.t-ok'), sub = btn.querySelector(':scope > .fxu-sub');
    if (up) up.textContent = attach ? 'جارٍ الإضافة' : 'جارٍ الرفع';
    if (ok) ok.textContent = attach ? 'تمت الإضافة' : 'تم الرفع';
    clearTimeout(btn.__fxT); btn.classList.remove('done'); btn.classList.add('run'); btn.style.setProperty('--p', '0');
    if (sub) sub.textContent = 'جارٍ البدء…';
    const dur = RM ? 60 : Math.min(2600, 900 + total / 1500), t0 = performance.now() + (RM ? 0 : 260);
    const tick = (now) => {
      if (!btn.isConnected) return;
      const p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 2);
      btn.style.setProperty('--p', String(e));
      if (now > t0 && sub) sub.textContent = fmtSize(total * e) + ' / ' + fmtSize(total);
      if (p < 1) return requestAnimationFrame(tick);
      btn.classList.remove('run'); btn.classList.add('done');
      if (sub) sub.textContent = fmtSize(total) + (attach ? ' · جاهز' : ' · تم');
      btn.__fxT = setTimeout(() => { btn.classList.remove('done'); if (sub) sub.textContent = ''; }, 2600);
    };
    requestAnimationFrame(tick);
  }
  function wrapFile(inp) {
    if (inp.__fxw || !inp.closest('#modal')) return; inp.__fxw = 1;
    const w = document.createElement('span'); w.className = 'fxu-wrap';
    w.innerHTML = '<button type="button" class="btn fx-up sm" data-fxu="attach">' + safe(() => ic('up', 15), '') + ' ' + (inp.multiple ? 'اختيار ملفات' : 'اختيار ملف') + '</button><span class="fxu-names"></span>';
    inp.parentNode.insertBefore(w, inp); inp.classList.add('fxu-hid');
    const b = w.firstChild, names = w.lastChild; decUp(b);
    b.addEventListener('click', () => inp.click());
    inp.__fxBtn = b;
    inp.addEventListener('change', () => {
      const f = [...inp.files]; names.textContent = f.length > 2 ? f.length + ' ملفات' : f.map((x) => x.name).join('، ');
      startUpload(b, f);
    });
  }
  /* ملفات تُختار من زر يفتح اختيارًا برمجيًا (input غير مُلحق بالصفحة) */
  (function () {
    const oc = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      if (this.type === 'file' && !this.__fxL && !this.__fxBtn) {
        this.__fxL = 1;
        this.addEventListener('change', () => { if (this.files && this.files.length) startUpload(recentUp(), this.files); });
      }
      return oc.apply(this, arguments);
    };
  })();
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'INPUT' || t.type !== 'file' || t.__fxBtn || !t.files || !t.files.length) return;
    startUpload((t.closest && t.closest('.fx-up')) || recentUp(), t.files);
  }, true);

  /* ======================================================================
     4) زر الحذف
     ====================================================================== */
  const TRASH_SIG = 'M3 6h18M19 6v14';
  const PART = [[-18, -20], [8, -25], [22, -12], [24, 7], [-23, 3], [-6, -27], [15, -22]];
  const FXD = '<span class="fxdl" aria-hidden="true"><svg class="fxdl-can" viewBox="0 0 24 24"><g class="fxdl-lid"><path d="M3 6h18"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></g>' +
    '<path d="M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14"/><path d="M10 11v6M14 11v6"/></svg>' +
    PART.map((p, n) => '<i class="fxdl-p" style="--x:' + p[0] + 'px;--y:' + p[1] + 'px;--n:' + n + '"></i>').join('') +
    '<svg class="fxdl-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" pathLength="100"/></svg></span>';
  const delText = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const looksDel = (el) => el.innerHTML.indexOf(TRASH_SIG) >= 0 || (/^(حذف|مسح|إزالة)/.test(delText(el)) && delText(el).length <= 24);

  function isDel(el) {
    if (el.classList.contains('fx-del') || el.classList.contains('fx-up')) return false;
    if (!el.matches('button,.p-button,a.btn')) return false;
    if (el.closest('.fxnav,#login,[data-fxd]')) return false;
    if (el.matches('.ef-lnk,.at-link,.at-chx,.at-sgx,.dp-b,.dpx')) return false;
    return looksDel(el);
  }
  function decDel(el) {
    el.classList.add('fx-del');
    if (!el.querySelector(':scope > .fxdl')) el.insertAdjacentHTML('beforeend', FXD);
  }
  function runDelete(b) {
    const w = b.offsetWidth, h = b.offsetHeight, shrink = w - h > 10;
    b.classList.add('fxdl-run', 'fxdl-open');
    if (shrink) { b.style.width = w + 'px'; b.style.minWidth = '0'; void b.offsetWidth; }
    setTimeout(() => { b.classList.remove('fxdl-open'); if (shrink) { b.classList.add('fxdl-shrink'); b.style.width = h + 'px'; } }, 420);
    setTimeout(() => {
      b.classList.add('fxdl-ring-on');
      if (b.isConnected) { b.__fxGo = 1; try { b.click(); } finally { b.__fxGo = 0; } }   /* الإجراء الأصلي (تأكيد الحذف…) */
    }, 820);
    setTimeout(() => {
      b.classList.remove('fxdl-ring-on', 'fxdl-shrink'); if (shrink) b.style.width = w + 'px';
      setTimeout(() => { b.classList.remove('fxdl-run'); b.style.width = ''; b.style.minWidth = ''; }, 420);
    }, 1560);
  }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('.fx-del');
    if (!b || b.__fxGo || b.disabled) return;
    if (b.classList.contains('fxdl-run')) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (RM || !looksDel(b)) return;                  /* زر تغيّر نصه (مثل «تراجع») يمرّ كما هو */
    e.stopImmediatePropagation(); e.preventDefault();
    runDelete(b);
  }, true);

  /* ======================================================================
     مراقبة الصفحة وتطبيق التأثيرات على العناصر الجديدة
     ====================================================================== */
  const queue = new Set(); let sched = false;
  function scanNode(n) {
    if (n.nodeType !== 1 || !n.isConnected) return;
    if (n.closest && n.closest('#login')) return;
    mountDock(n); mountNav();
    const files = n.matches('input[type=file]') ? [n] : [...n.querySelectorAll('input[type=file]')];
    files.forEach(wrapFile);
    const els = n.matches('button,label,a,.p-button') ? [n] : []; els.push(...n.querySelectorAll('button,label.btn,a.btn,.p-button'));
    els.forEach((el) => { try { if (isUp(el)) decUp(el); else if (isDel(el)) decDel(el); } catch (e) { console.error('[AmanFX]', e); } });
  }
  function flush() { sched = false; const a = [...queue]; queue.clear(); a.forEach(scanNode); }
  function boot() {
    new MutationObserver((ms) => {
      for (const m of ms) m.addedNodes.forEach((n) => { if (n.nodeType === 1 && !(n.classList && (n.classList.contains('fxdl') || n.classList.contains('fxu') || n.classList.contains('fxnav-slot')))) queue.add(n); });
      if (queue.size && !sched) { sched = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true });
    scanNode(document.body);
  }
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);

  window.AmanFX = { version: '16.1', off() { try { localStorage.setItem('ins_ui_fx', '0'); } catch (e) {} location.reload(); } };
})();
