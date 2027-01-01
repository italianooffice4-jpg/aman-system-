/* تحديث نسخة الأندرويد من GitHub Releases.
   يعمل فقط داخل تطبيق الأندرويد (Capacitor). يفحص إصدارات الأندرويد (وسمها android-vX.Y.Z) ويعرض إشعارًا
   فيه زر تنزيل الـAPK؛ التثبيت يتم بموافقة المستخدم عبر نظام أندرويد (لا يوجد تثبيت صامت).
   لا يلمس بيانات التطبيق. مفاتيح التخزين: ins_upd_skip / ins_upd_last.
   الموجة 4 — الخطوة 4-5أ: تدرج التحديثات خلف ins_sync_upd — قناة الإصدار من ملف update.json
   في الإصدار نفسه (rollout + rolloutPaused، ينشره make-release --rollout)؛ وشريحة الجهاز
   من معرّف ثابت ins_upd_device_id (يُولَّد مرة واحدة)؛ والجهاز المعلَّم «جهازي الرئيسي»
   (ins_upd_owner_device) يصله التحديث أخيراً عند 100% (R10). غياب update.json من
   الإصدار = تدرج مكتمل كما قبل التدرج. التراجع الآلي غير ممكن هنا (التثبيت عبر نظام
   أندرويد بموافقة المستخدم) — انظر ADR-039.
   الموجة 4 — الخطوة 4-5ب (ADR-042): التحقق من توقيع البيان عبر WebCrypto — نفس
   السلسلة القانونية من النواة؛ والمفتاح العام المضمّن من update-pubkey.json في
   www/ (ينسخه prepare-www إن وُجد). بلا مفتاح أو بلا دعم Ed25519 في WebCrypto
   يبقى سلوك اليوم (توقيع الـ APK نفسه يتحقق منه نظام أندرويد عند التثبيت)؛
   والفشل = لا يُعرض التحديث. */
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

  // معرّف ثابت لهذا الجهاز (أساس شريحة التدرج) — يُولَّد مرة واحدة
  // ويُحفظ في localStorage؛ عشوائي خالص بلا أي بيانات شخصية.
  function deviceId() {
    var id = ls.get('ins_upd_device_id');
    if (!id) {
      try {
        var a = new Uint8Array(8);
        if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
        else for (var i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256);
        id = Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      } catch (e) { id = 'and-' + Date.now().toString(16) + '-' + Math.floor(Math.random() * 1e9).toString(16); }
      ls.set('ins_upd_device_id', id);
    }
    return id;
  }

  // التحقق من توقيع البيان (4-5ب — ADR-042) عبر WebCrypto — نفس
  // السلسلة القانونية وتحليل المفتاح من النواة (window.amanCore)؛
  // والمفتاح العام المضمّن من update-pubkey.json في www/ (ينسخه
  // prepare-www إن وُجد). بلا مفتاح أو بلا دعم Ed25519 في WebCrypto
  // يبقى سلوك اليوم (توقيع الـ APK نفسه يتحقق منه نظام أندرويد عند
  // التثبيت). الفشل = لا يُعرض التحديث. تُرجع { status, error? } حيث
  // status: 'verified' | 'unsigned' | 'none' | 'unsupported' | 'error'.
  function hexToBytes(h) {
    var s = String(h || '').trim().toLowerCase();
    if (!/^[0-9a-f]+$/.test(s) || s.length % 2 !== 0) return null;
    var out = new Uint8Array(s.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  function bytesToB64url(b) {
    var s = '', i;
    for (i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function verifyManifest(m) {
    try {
      var c = window.amanCore;
      if (!c || typeof c.canonicalManifestString !== 'function' || typeof c.parseUpdatePubkey !== 'function') return { status: 'unsupported' };
      var sig = (m && typeof m.signature === 'string') ? m.signature : '';
      var pr = await fetch('update-pubkey.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      if (!pr) return { status: 'none' };
      var pk = c.parseUpdatePubkey(pr);
      if (!pk.ok) return { status: 'error', error: 'ملف المفتاح العام للتحديثات غير صالح' };
      if (!sig) {
        if (pk.required) return { status: 'error', error: 'التحديث بلا توقيع والمفتاح المضمّن يتطلب توقيعاً' };
        return { status: 'unsigned' };
      }
      if (typeof m.sigKeyId === 'string' && m.sigKeyId !== '' && pk.keyId && m.sigKeyId.trim().toLowerCase() !== pk.keyId) return { status: 'error', error: 'مفتاح توقيع البيان لا يطابق المفتاح المضمّن' };
      if (m.sigAlg !== undefined && m.sigAlg !== 'ed25519') return { status: 'error', error: 'خوارزمية توقيع البيان غير مدعومة' };
      var sigBytes = hexToBytes(sig);
      if (!sigBytes || sigBytes.length !== 64) return { status: 'error', error: 'توقيع البيان غير صالح الشكل' };
      var sub = window.crypto && window.crypto.subtle;
      if (!sub || typeof sub.importKey !== 'function' || typeof sub.verify !== 'function') return { status: 'unsupported' };
      var key;
      try { key = await sub.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: bytesToB64url(pk.publicKey) }, { name: 'Ed25519' }, false, ['verify']); }
      catch (e) { return { status: 'unsupported' }; }
      var canon = c.canonicalManifestString(m);
      if (canon === null) return { status: 'error', error: 'بيان التحديث غير صالح' };
      var ok = await sub.verify({ name: 'Ed25519' }, key, sigBytes, new TextEncoder().encode(canon));
      return ok ? { status: 'verified' } : { status: 'error', error: 'فشل التحقق من توقيع التحديث' };
    } catch (e) { return { status: 'unsupported' }; }
  }

  // حقول التدرج من update.json في الإصدار نفسه؛ غيابه = مكتمل (100%).
  async function rolloutOf(rel) {
    var fallback = { rolloutPct: 100, rolloutPaused: false, sigStatus: 'none' };
    try {
      var a = (rel.assets || []).filter(function (x) { return (x.name || '') === 'update.json'; })[0];
      if (!a || !/^https:\/\/github\.com\//.test(a.browser_download_url || '')) return fallback;
      var r = await fetch(a.browser_download_url, { headers: { Accept: 'application/octet-stream' }, cache: 'no-store' });
      if (!r.ok) return fallback;
      var m = await r.json();
      var sig = await verifyManifest(m);
      if (sig.status === 'error') return { rolloutPct: 100, rolloutPaused: false, sigStatus: 'error', sigError: sig.error };
      var c = window.amanCore;
      if (c && typeof c.parseManifestRollout === 'function') { var pr2 = c.parseManifestRollout(m); return { rolloutPct: pr2.rolloutPct, rolloutPaused: pr2.rolloutPaused, sigStatus: sig.status }; }
      var pct = (m && isFinite(+m.rollout)) ? Math.max(0, Math.min(100, Math.floor(+m.rollout))) : 100;
      return { rolloutPct: pct, rolloutPaused: !!(m && m.rolloutPaused === true), sigStatus: sig.status };
    } catch (e) { return fallback; }
  }

  async function latest() {
    var ctl = new AbortController(); var t = setTimeout(function () { ctl.abort(); }, 12000);
    try {
      // نتيجة طازة كل مرة (بلا كاش + كاش-باستر): الفحص اليدوي في 15.11.1
      // أظهر «أحدث إصدار» خطأً رغم نشر android-v15.11.2، وبعد إعادة فتح
      // التطبيق شاف التحديث — قائمة الإصدارات جاءت من كاش WebView.
      var r = await fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=30&_ts=' + Date.now(), { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal, cache: 'no-store' });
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
      // التدرج (4-5أ): يُطبَّق فقط عندما يكون مفتاح القلب مفعَّلاً
      // (ins_sync_upd='1')؛ والمغلق = الإصدار متاح للكل كما اليوم.
      if (out.status === 'available') {
        var roll = await rolloutOf(best.rel);
        out.rolloutPct = roll.rolloutPct; out.rolloutPaused = roll.rolloutPaused;
        out.sigStatus = roll.sigStatus || 'none';
        // التوقيع (4-5ب): فشل التحقق من توقيع البيان = لا يُعرض التحديث.
        if (roll.sigStatus === 'error') { out.status = 'error'; out.message = roll.sigError || 'فشل التحقق من توقيع التحديث'; return out; }
        var c2 = window.amanCore;
        if (ls.get('ins_sync_upd') === '1' && c2 && typeof c2.updateEligible === 'function') {
          var el = c2.updateEligible({ deviceId: deviceId(), ownerDeviceId: ls.get('ins_upd_owner_device') || '', rolloutPct: roll.rolloutPct, rolloutPaused: roll.rolloutPaused });
          out.bucket = el.bucket; out.ownerLast = el.reason === 'owner-last';
          if (!el.eligible) {
            out.status = el.reason === 'paused' ? 'paused' : 'notyet';
            out.message = el.reason === 'paused' ? 'التدرج متوقف مؤقتاً (تقارير فشل أو إيقاف من الناشر) — لن يُنزَّل الآن'
              : el.reason === 'owner-last' ? 'هذا جهازك الرئيسي — يصله التحديث عند اكتمال التدرج (100%)'
              : el.reason === 'no-device-id' ? 'تعذّر تحديد قناة هذا الجهاز — يصله التحديث عند اكتمال التدرج'
              : 'التحديث لم يصل لقناتك بعد (التدرج ' + roll.rolloutPct + '% — جهازك في الشريحة ' + el.bucket + '%)';
          }
        } else if (c2 && typeof c2.deviceBucket === 'function') { out.bucket = c2.deviceBucket(deviceId()); }
      }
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
      var msg = r.status === 'uptodate' ? '✔ أنت على أحدث إصدار (' + VER + ')' : r.status === 'none' ? 'لا توجد إصدارات منشورة لنسخة الأندرويد بعد.' : (r.status === 'notyet' || r.status === 'paused') ? ('الإصدار ' + r.version + ' متاح لكن ' + (r.message || 'لم يصل لقناتك بعد.')) : 'تعذر فحص التحديثات: ' + (r.message || '');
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
  window.amanUpdate = { check: function () { return check(true); }, version: VER,
    deviceId: deviceId,
    // تعليم هذا الجهاز «جهازي الرئيسي» (R10): يصله التحديث أخيراً عند 100%.
    setOwnerDevice: function (on) { ls.set('ins_upd_owner_device', on ? deviceId() : ''); } };

  function auto() { var last = +ls.get('ins_upd_last') || 0; if (Date.now() - last > EVERY) check(false); }
  function start() { setTimeout(auto, 6000); setInterval(auto, 30 * 60 * 1000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
