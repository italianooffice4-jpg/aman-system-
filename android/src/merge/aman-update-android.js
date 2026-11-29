/* تحديث نسخة الأندرويد من GitHub Releases.
   يعمل فقط داخل تطبيق الأندرويد (Capacitor). يفحص إصدارات الأندرويد (وسمها android-vX.Y.Z) ويعرض إشعارًا
   فيه زر تنزيل الـAPK؛ التثبيت يتم بموافقة المستخدم عبر نظام أندرويد (لا يوجد تثبيت صامت).
   لا يلمس بيانات التطبيق. مفاتيح التخزين: ins_upd_skip / ins_upd_last. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var APP = window.AMAN_APP || {};
  var VER = String(APP.version || '0.0.0');
  var REPO = String(APP.repo || '');
  var PREFIX = 'android-v';
  var EVERY = 6 * 3600 * 1000;
  if (!/^[\w.-]+\/[\w.-]+$/.test(REPO)) return; // المستودع غير مضبوط (بناء محلي بدون GITHUB_REPOSITORY)

  var ls = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  function parse(v) { var m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v).replace(/^v/, '')); return m ? [+m[1], +m[2], +m[3]] : null; }
  function newer(a, b) { // هل a أحدث من b؟
    var x = parse(a), y = parse(b); if (!x || !y) return false;
    for (var i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; }
    return false;
  }

  async function latest() {
    var ctl = new AbortController(); var t = setTimeout(function () { ctl.abort(); }, 12000);
    try {
      var r = await fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=30', { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var list = await r.json(), best = null;
      (Array.isArray(list) ? list : []).forEach(function (rel) {
        if (!rel || rel.draft || typeof rel.tag_name !== 'string' || rel.tag_name.indexOf(PREFIX) !== 0) return;
        var v = rel.tag_name.slice(PREFIX.length);
        if (!parse(v)) return;
        if (!best || newer(v, best.version)) best = { version: v, rel: rel };
      });
      if (!best) return { status: 'none' };
      var apk = (best.rel.assets || []).filter(function (a) { return /\.apk$/i.test(a.name || ''); })[0];
      var url = apk && /^https:\/\/github\.com\//.test(apk.browser_download_url || '') ? apk.browser_download_url : '';
      var page = /^https:\/\/github\.com\//.test(best.rel.html_url || '') ? best.rel.html_url : '';
      var out = { version: best.version, notes: String(best.rel.body || ''), apkUrl: url, pageUrl: page, size: apk ? apk.size : 0 };
      out.status = newer(best.version, VER) ? 'available' : 'uptodate';
      return out;
    } catch (e) { return { status: 'error', message: String(e && e.message || e) }; }
    finally { clearTimeout(t); }
  }

  var css = document.createElement('style');
  css.textContent = '#aua{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:1100;width:min(520px,94vw);background:var(--card,#222);color:var(--tx,#eee);border:1px solid var(--pri2,#8b5cf6);border-radius:14px;box-shadow:0 12px 34px rgba(0,0,0,.45);padding:12px 14px;font-size:13.5px;direction:rtl}' +
    '#aua b{display:block;margin-bottom:4px}#aua .n{white-space:pre-wrap;max-height:130px;overflow:auto;font-size:12.5px;color:var(--mut,#aaa);margin-top:6px}' +
    '#aua .r{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}#aua .sp{flex:1}#aua .h{font-size:12px;color:var(--mut,#aaa);margin-top:8px}';
  document.head.appendChild(css);

  var bn = null;
  function el(tag, txt, cls) { var x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; }
  function btn(txt, fn, cls) { var b = el('button', txt, 'btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.onclick = fn; return b; }
  function close() { if (bn) { bn.remove(); bn = null; } }
  function openUrl(u) { try { window.open(u, '_blank'); } catch (e) { location.href = u; } }

  function show(r, manual) {
    close();
    bn = el('div'); bn.id = 'aua';
    if (r.status === 'available') {
      bn.appendChild(el('b', '🔔 تحديث جديد لتطبيق أمان: الإصدار ' + r.version + (r.size ? ' (' + (r.size / 1048576).toFixed(1) + ' MB)' : '') + ' — الحالي ' + VER));
      bn.appendChild(el('div', r.notes.slice(0, 700) || 'لا توجد ملاحظات لهذا الإصدار.', 'n'));
      var row = el('div', null, 'r');
      if (r.apkUrl) row.appendChild(btn('تنزيل التحديث', function () { openUrl(r.apkUrl); }));
      else if (r.pageUrl) row.appendChild(btn('فتح صفحة الإصدار', function () { openUrl(r.pageUrl); }));
      row.appendChild(el('span', null, 'sp'));
      row.appendChild(btn('تخطي هذا الإصدار', function () { ls.set('ins_upd_skip', r.version); close(); }, 's'));
      row.appendChild(btn('لاحقًا', close, 's'));
      bn.appendChild(row);
      bn.appendChild(el('div', 'بعد التنزيل افتح ملف الـAPK واضغط «تثبيت». بياناتك تبقى كما هي. خد نسخة احتياطية قبل التحديث كإجراء احتياطي.', 'h'));
    } else {
      var msg = r.status === 'uptodate' ? '✔ أنت على أحدث إصدار (' + VER + ')' : r.status === 'none' ? 'لا توجد إصدارات منشورة لنسخة الأندرويد بعد.' : 'تعذر فحص التحديثات: ' + (r.message || '');
      bn.appendChild(el('b', msg)); var r2 = el('div', null, 'r'); r2.appendChild(el('span', null, 'sp')); r2.appendChild(btn('حسنًا', close)); bn.appendChild(r2);
    }
    document.body.appendChild(bn);
  }

  async function check(manual) {
    var r = await latest();
    ls.set('ins_upd_last', String(Date.now()));
    if (r.status === 'available') { if (manual || ls.get('ins_upd_skip') !== r.version) show(r, manual); }
    else if (manual) show(r, true);
    return r;
  }
  window.amanUpdate = { check: function () { return check(true); }, version: VER };

  function auto() { var last = +ls.get('ins_upd_last') || 0; if (Date.now() - last > EVERY) check(false); }
  function start() { setTimeout(auto, 6000); setInterval(auto, 30 * 60 * 1000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
