/* واجهة التحديث من GitHub (JS عادي بدون بناء — حتى لو تعطلت واجهة Vue يبقى التحديث متاحًا).
   تعمل فقط داخل تطبيق سطح المكتب (window.desk.updInfo). المنطق الفعلي في updater.js بجانب main.js.
   الموجة 4 — الخطوة 4-5أ: فحص سلامة موسَّع بعد التحديث (أخطاء + واجهة مرسومة + verifyLive)
   بدل عدّ الأخطاء فقط؛ والفشل يرجع للإصدار السابق فوراً عبر updFail ويُسجَّل السبب في
   S.log عند التشغيل التالي؛ والتدرج (قنوات + جهاز رئيسي أخيراً) خلف ins_sync_upd.
   الموجة 4 — الخطوة 4-5ب (ADR-042): عرض حالة التحقق من توقيع البيان في النافذة
   (مفعَّل/غير مفعَّل بعد + «موقَّع ومُتحقَّق منه» عند توفر تحديث موقَّع).
   (2026-12-02: أُزيلت شارة الإصدار العائمة #au-chip أسفل الشاشة — كانت مكررة
   مع عرض الإصدار في الشريط العلوي؛ ونافذة التحديثات تُفتح من الإعدادات
   «التحديثات المتدرجة» ← «فتح نافذة التحديثات»، والبانر التلقائي عند توفر
   تحديث باقٍ كما هو.) */
(function () {
  'use strict';
  const D = window.desk;
  if (!D || typeof D.updInfo !== 'function') return;

  let errs = 0;
  window.addEventListener('error', () => { errs++; });
  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (e) {} }
  // خيارات التدرج للمزامنة مع العملية الرئيسية (لا تقرأ localStorage):
  // مفتاح القلب + معرّف «جهازي الرئيسي» (R10) أو '' لإلغائه.
  function updOpts() { return { upd: lsGet('ins_sync_upd') === '1', ownerDeviceId: lsGet('ins_upd_owner_device') || '' }; }
  // فحص السلامة الموسَّع بعد التحديث (4-5أ): أخطاء غير ملتقطة +
  // الواجهة مرسومة فعلاً + المرآة سليمة (verifyLive) — بدل عدّ
  // الأخطاء فقط. والفشل = تراجع فوري عبر updFail (لا انتظار التشغيل
  // القادم)؛ والنجاح = updOk كما كان. النواة غير متاحة = السلوك
  // القديم (عدّ الأخطاء فقط) — لا يُفشِل تحديثاً سليماً لسبب تقني.
  // (2026-12-03 — إصلاح التراجع المتكرر boot-timeout في 15.10.0 و15.11.1
  // و15.11.3: المحاولة الواحدة بعد 4 ثوانٍ كانت تموت بصمت لو رفض
  // استدعاء IPC لحظيًا، أو لو ظهر خطأ مبكر قبل اكتمال النواة، أو لو
  // رفض updOk نفسه — فيبقى التحديث pending ويتراجع عند الفتحة
  // التالية رغم سلامته، بلا أي أثر في السجل. صار التأكيد حلقة إعادة
  // محاولة: أول محاولة بعد 4 ثوانٍ، ثم كل 15 ثانية حتى 12 محاولة
  // (~3 دقائق)، تتوقف فور صدور حكم (تأكيد أو تراجع) أو زوال الـ pending؛
  // وإن استُنفدت المحاولات بلا حكم يُسجَّل سطر واحد في S.log حتى لا
  // يتكرر الفشل الصامت. التراجع نفسه وفئات الفشل كما هي بلا تغيير.)
  const CONFIRM_FIRST_MS = 4000, CONFIRM_RETRY_MS = 15000, CONFIRM_MAX_ATTEMPTS = 12;
  let confirmAttempts = 0, confirmDone = false, confirmGiveUpLogged = false, lastErrs = -1;
  function scheduleConfirm() {
    if (confirmDone) return;
    if (confirmAttempts >= CONFIRM_MAX_ATTEMPTS) {
      if (!confirmGiveUpLogged) {
        confirmGiveUpLogged = true;
        try { if (typeof lg === 'function') lg('تأكيد التحديث', 'لم يكتمل تأكيد التحديث بعد ' + CONFIRM_MAX_ATTEMPTS + ' محاولة؛ سيبقى معلّقًا حتى الفتحة التالية'); } catch (e) {}
      }
      return;
    }
    setTimeout(healthCheck, confirmAttempts === 0 ? CONFIRM_FIRST_MS : CONFIRM_RETRY_MS);
  }
  function healthCheck() {
    if (confirmDone) return;
    confirmAttempts++;
    D.updInfo(updOpts()).then((i) => {
      // الغلاف القديم لا يرسل pending في info() أصلاً (سبب رجوع 15.11.35:
      // التأكيد لم يكن يحدث أبداً) — غياب الحقل لا يعني زوال التعليق؛
      // نكمل الفحص ونرسل updOk/updFail وهما بلا أثر إن لم يوجد تعليق.
      if (i && i.pending === false) { confirmDone = true; return; }
      let failures = null;
      try {
        const c = window.amanCore;
        if (c && typeof c.runUpdateHealthCheck === 'function') {
          let mirror = null;
          // 15.11.1: فحص البدء عند ~3 ثوانٍ يسجَّل في G.lastVerify،
          // فإن كان عمره أقل من ~60 ثانية أُعيد استخدامه هنا بدل
          // إعادة verifyLiveNow() كاملاً عند 4 ثوانٍ.
          try {
            const R = window.__amanRel;
            if (R) {
              if (typeof R.verifyLiveCached === 'function') mirror = R.verifyLiveCached(60000);
              if (mirror == null && typeof R.verifyLiveNow === 'function') mirror = R.verifyLiveNow();
            }
          } catch (e) { mirror = { ok: false, problems: ['تعذر فحص المرآة'] }; }
          let uiOk = true;
          try { uiOk = !!(document.body && document.body.textContent && document.body.textContent.trim().length > 50); } catch (e) { uiOk = false; }
          failures = c.runUpdateHealthCheck({ errors: errs, uiOk, mirror }).failures;
        }
      } catch (e) { failures = null; }
      if (failures === null) {
        // النواة غير متاحة: لا نؤكد إلا لو الواجهة قائمة وعدد الأخطاء
        // مستقر — صفر يؤكَّد فورًا (كما كان)، وأخطاء مبكرة لا تؤكَّد
        // إلا إذا لم يزد عددها بين محاولتين متتاليتين (استقرار لا
        // يعني سلامة فورية). بلا استقرار: أعد المحاولة.
        let uiOk = false;
        try { uiOk = !!(document.body && document.body.textContent && document.body.textContent.trim().length > 50); } catch (e) { uiOk = false; }
        const stable = errs === 0 || (lastErrs !== -1 && errs === lastErrs);
        lastErrs = errs;
        if (uiOk && stable) { confirmDone = true; D.updOk().catch(() => { confirmDone = false; scheduleConfirm(); }); return; }
        scheduleConfirm();
        return;
      }
      if (!failures.length) { confirmDone = true; D.updOk().catch(() => { confirmDone = false; scheduleConfirm(); }); return; }
      confirmDone = true; D.updFail(failures[0], failures.join(',')).catch(() => { confirmDone = false; scheduleConfirm(); });
    }).catch(() => { scheduleConfirm(); });
  }
  scheduleConfirm();
  // سبب التراجع في S.log مرة واحدة عند التشغيل التالي (السجل الدائم
  // هو state.json في العملية الرئيسية؛ وهذا المدخل يظهر في «آخر
  // العمليات» ويُحفَظ مع أول save() تالٍ).
  function logRollbackOnce(i) {
    if (!i || !i.rolledBack || !i.rolledBack.from) return;
    const mark = String(i.rolledBack.from) + '@' + String(i.rolledBack.at || '');
    if (lsGet('ins_upd_rb_logged') === mark) return;
    lsSet('ins_upd_rb_logged', mark);
    try { if (typeof lg === 'function') lg('تراجع تحديث', 'رجع للإصدار السابق بعد فشل الإصدار ' + i.rolledBack.from + (i.rolledBack.reason ? ' (' + i.rolledBack.reason + ')' : '')); } catch (e) {}
  }

  const css = document.createElement('style');
  css.textContent = `
  #au-bn{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:1100;width:min(560px,94vw);background:var(--card,#222);color:var(--tx,#eee);border:1px solid var(--pri2,#8b5cf6);border-radius:14px;box-shadow:0 12px 34px rgba(0,0,0,.4);padding:12px 14px;font-size:13.5px}
  #au-bn.ok{border-color:#16a34a}#au-bn b{display:block;margin-bottom:4px}
  .au-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}.au-sp{flex:1}
  .au-notes{white-space:pre-wrap;max-height:160px;overflow:auto;font-size:12.5px;color:var(--mut,#aaa);margin-top:6px}
  .au-bar{height:8px;border-radius:6px;background:var(--bd,#3335);overflow:hidden;margin-top:10px}.au-bar i{display:block;height:100%;width:0;background:var(--pri2,#8b5cf6);transition:width .2s}
  #au-ov{position:fixed;inset:0;z-index:1100;background:rgba(8,6,16,.55);display:grid;place-items:center;padding:14px}
  #au-md{width:min(520px,100%);background:var(--card,#222);color:var(--tx,#eee);border:1px solid var(--bd,#333);border-radius:16px;padding:18px;max-height:92vh;overflow:auto}
  #au-md h3{margin:0 0 10px;font-size:16px}.au-kv{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--bd,#3333);font-size:13px}.au-kv span:first-child{color:var(--mut,#999)}
  .au-msg{margin-top:10px;font-size:13px}.au-msg.bad{color:var(--bad,#ef4444)}.au-msg.warn{color:var(--warn,#f59e0b)}
  #au-ov .btn,#au-bn .btn{cursor:pointer}`;
  document.head.appendChild(css);

  const $e = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
  const btn = (txt, fn, cls) => { const b = $e('button', 'btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.onclick = fn; return b; };
  const mb = (n) => (n ? (n / 1048576).toFixed(1) + ' MB' : '');

  let info = null, last = null, busy = false, bn = null, ov = null;

  function closeBanner() { if (bn) { bn.remove(); bn = null; } }
  function banner(r, kind) {
    closeBanner();
    bn = $e('div', kind === 'ok' ? 'ok' : ''); bn.id = 'au-bn';
    if (kind === 'ok') {
      bn.appendChild($e('b', '', '✔ تم تحديث البرنامج إلى الإصدار ' + r.version));
      if (r.notes) bn.appendChild($e('div', 'au-notes', r.notes));
      const row = $e('div', 'au-row'); row.appendChild($e('span', 'au-sp')); row.appendChild(btn('حسنًا', () => { closeBanner(); D.updAck().catch(() => {}); })); bn.appendChild(row);
    } else if (r.status === 'needs-shell') {
      bn.appendChild($e('b', '', 'إصدار جديد ' + r.latest + ' يحتاج تنصيب نسخة جديدة من البرنامج'));
      bn.appendChild($e('div', 'au-notes', r.notes || ''));
      const row = $e('div', 'au-row'); row.appendChild(btn('فتح صفحة الإصدار', () => window.open(r.releaseUrl, '_blank'))); row.appendChild($e('span', 'au-sp')); row.appendChild(btn('إغلاق', closeBanner, 's')); bn.appendChild(row);
    } else {
      bn.appendChild($e('b', '', '🔔 تحديث جديد للبرنامج: الإصدار ' + r.latest + (r.size ? ' (' + mb(r.size) + ')' : '')));
      bn.appendChild($e('div', 'au-notes', r.notes || 'لا توجد ملاحظات لهذا الإصدار.'));
      const row = $e('div', 'au-row');
      row.appendChild(btn('تحديث الآن', () => install('now')));
      row.appendChild(btn('عند التشغيل القادم', () => install('next'), 's'));
      row.appendChild($e('span', 'au-sp'));
      row.appendChild(btn('تخطي هذا الإصدار', () => { D.updSkip(r.latest).catch(() => {}); closeBanner(); }, 's'));
      row.appendChild(btn('لاحقًا', closeBanner, 's'));
      bn.appendChild(row);
      bn.appendChild($e('div', 'au-notes', 'التحديث لا يمس بياناتك. سيُعاد تحميل البرنامج — احفظ ما تعمل عليه أولًا.'));
    }
    document.body.appendChild(bn);
  }

  async function install(when) {
    if (busy) return; busy = true;
    const bar = $e('div', 'au-bar'); const fill = $e('i'); bar.appendChild(fill);
    const host = (ov && ov.querySelector('#au-md')) || bn; if (host) host.appendChild(bar);
    const msg = $e('div', 'au-msg', 'جارٍ تنزيل التحديث والتحقق منه…'); if (host) host.appendChild(msg);
    window.__auProg = (p) => { fill.style.width = (p.pct || 0) + '%'; };
    const r = await D.updInstall({ when }).catch((e) => ({ ok: false, err: String(e) }));
    busy = false; bar.remove();
    if (!r.ok) { msg.className = 'au-msg bad'; msg.textContent = 'تعذر التحديث: ' + r.err + ' (لم يتغير شيء في البرنامج)'; return; }
    if (r.when === 'next') { msg.className = 'au-msg'; msg.textContent = '✔ تم تنزيل التحديث وسيُطبَّق تلقائيًا عند فتح البرنامج المرة القادمة.'; last = null; return; }
    msg.className = 'au-msg'; msg.textContent = '✔ تم — جارٍ إعادة تحميل البرنامج…';
  }
  if (typeof D.onUpdProgress === 'function') D.onUpdProgress((p) => { if (window.__auProg) window.__auProg(p); });
  if (typeof D.onUpdAvail === 'function') D.onUpdAvail((r) => { last = r; banner(r); });

  function openModal() {
    if (ov) return;
    ov = $e('div'); ov.id = 'au-ov';
    const md = $e('div'); md.id = 'au-md'; ov.appendChild(md); document.body.appendChild(ov);
    const onEsc = (e) => { if (e.key === 'Escape' && ov) { e.stopPropagation(); closeModal(); } };
    window.addEventListener('keydown', onEsc, true); ov._esc = onEsc;
    paintModal();
  }
  function closeModal() { if (!ov) return; window.removeEventListener('keydown', ov._esc, true); ov.remove(); ov = null; }
  async function paintModal(checking) {
    if (!ov) return;
    info = await D.updInfo(updOpts()).catch(() => info);
    const md = ov.querySelector('#au-md'); md.textContent = '';
    md.appendChild($e('h3', '', 'تحديثات البرنامج'));
    const kv = (k, v) => { const r = $e('div', 'au-kv'); r.appendChild($e('span', '', k)); r.appendChild($e('span', '', v)); md.appendChild(r); };
    kv('الإصدار الحالي', info ? info.version : '—');
    if (info && info.deviceId) kv('معرّف الجهاز (للتدرج)', String(info.deviceId).slice(0, 12) + '… — الشريحة ' + (info.bucket != null ? info.bucket : '—'));
    if (info && info.owner) md.appendChild($e('div', 'au-msg warn', 'هذا جهازك الرئيسي — يصله التحديث عند اكتمال التدرج (100%) فقط.'));
    if (info && info.reportFailed) md.appendChild($e('div', 'au-msg warn', 'تقارير فشل تشغيل مسجلة على هذا الجهاز: ' + info.reportFailed + ' من ' + info.reportTotal + ' — تُجمَع عند رفع التدرج.'));
    kv('مصدر التحديثات', info && info.repo && !/OWNER\//.test(info.repo) ? 'GitHub: ' + info.repo : 'غير مضبوط');
    // التوقيع (4-5ب): حالة التحقق من توقيع البيان — بلا مفتاح مضمّن
    // يبقى التحقق sha256 فقط، وتُقال صراحةً لا تُخفى.
    if (info) kv('التحقق من التوقيع', info.sigKey ? (info.sigRequired ? 'مفعَّل — التوقيع إلزامي' : 'مفعَّل') : 'غير مفعَّل بعد (sha256 فقط)');
    if (info && info.sigKeyError) md.appendChild($e('div', 'au-msg warn', 'ملف المفتاح العام للتحديثات غير صالح (' + info.sigKeyError + ') — لن تُقبَل تحديثات حتى يُصلَح.'));
    if (info && info.lastCheck) kv('آخر فحص', new Date(info.lastCheck).toLocaleString('ar-EG'));
    if (info && info.override) kv('نسخة الواجهة', 'محدَّثة من GitHub (الأصلية ' + info.bundled + ')');
    if (info && info.rolledBack) { const m = $e('div', 'au-msg warn', 'تم الرجوع تلقائيًا للنسخة السابقة لأن الإصدار ' + info.rolledBack.from + ' لم يعمل بشكل سليم. لن يُنزَّل تلقائيًا مرة أخرى.'); md.appendChild(m); }
    if (checking) md.appendChild($e('div', 'au-msg', 'جارٍ الفحص…'));
    else if (last) {
      if (last.status === 'available') {
        md.appendChild($e('div', 'au-msg', '🔔 يتوفر الإصدار ' + last.latest + (last.size ? ' (' + mb(last.size) + ')' : '')));
        if (last.sigStatus === 'verified') md.appendChild($e('div', 'au-msg', '✔ التحديث موقَّع ومُتحقَّق منه' + (last.sigKeyId ? ' (keyId ' + last.sigKeyId + ')' : '')));
        else if (last.sigStatus === 'unsigned') md.appendChild($e('div', 'au-msg warn', 'التحديث بلا توقيع — قُبل لأن المفتاح المضمّن لا يتطلب التوقيع.'));
        if (last.bad) md.appendChild($e('div', 'au-msg warn', 'تنبيه: هذا الإصدار فشل على هذا الجهاز من قبل.'));
        md.appendChild($e('div', 'au-notes', last.notes || ''));
        const row = $e('div', 'au-row'); row.appendChild(btn('تحديث الآن', () => install('now'))); row.appendChild(btn('عند التشغيل القادم', () => install('next'), 's')); md.appendChild(row);
      } else md.appendChild($e('div', 'au-msg' + (last.status === 'error' || last.status === 'norepo' ? ' bad' : ''), last.status === 'uptodate' ? '✔ أنت على أحدث إصدار' : (last.message || (last.status === 'needs-shell' ? 'يحتاج تنصيب نسخة جديدة' : ''))));
      if (last.status === 'needs-shell') { const row = $e('div', 'au-row'); row.appendChild(btn('فتح صفحة الإصدار', () => window.open(last.releaseUrl, '_blank'))); md.appendChild(row); }
    }
    const lab = $e('label', 'au-row'); const cb = $e('input'); cb.type = 'checkbox'; cb.checked = !info || info.auto !== false; cb.onchange = () => D.updAuto(cb.checked).catch(() => {});
    lab.appendChild(cb); lab.appendChild($e('span', '', 'فحص التحديثات تلقائيًا (عند التشغيل ثم كل 6 ساعات)')); md.appendChild(lab);
    const row = $e('div', 'au-row'); row.appendChild(btn('فحص الآن', async () => { await paintModal(true); last = await D.updCheck(updOpts()).catch((e) => ({ status: 'error', message: String(e) })); paintModal(); }));
    row.appendChild($e('span', 'au-sp')); row.appendChild(btn('إغلاق', closeModal, 's')); md.appendChild(row);
  }

  function start() {
    D.updInfo(updOpts()).then((i) => {
      info = i;
      if (i && i.deviceId) lsSet('ins_upd_device_id', i.deviceId);
      if (i) logRollbackOnce(i);
      if (i && i.justUpdated) banner({ version: i.justUpdated, notes: i.justNotes || '' }, 'ok');
    }).catch(() => {});
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.amanUpdate = { open: openModal, check: async () => { last = await D.updCheck(updOpts()); return last; },
    // الموجة 5، المرحلة 5-4: الإصدار الحالي لصفحة صحة النظام ('' إن لم يُعرف بعد)؛
    // وعلى أندرويد الخاصية نفسها نص ثابت (VER) لا دالة — والغراء يقبل الاثنين.
    version: () => (info && info.version) || '',
    deviceId: () => { try { return lsGet('ins_upd_device_id') || (info && info.deviceId) || ''; } catch (e) { return ''; } },
    // تعليم هذا الجهاز «جهازي الرئيسي» (R10): يصله التحديث أخيراً عند 100%.
    setOwnerDevice: (on) => { try { const id = window.amanUpdate.deviceId(); lsSet('ins_upd_owner_device', on ? id : ''); if (D.updInfo) D.updInfo(updOpts()).catch(() => {}); } catch (e) {} } };
})();
