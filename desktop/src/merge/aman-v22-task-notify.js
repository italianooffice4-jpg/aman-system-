/* إشعارات مهمات المساعد الشخصي على أندرويد (15.11.40).
   الغراء واحد للديسكتوب والأندرويد؛ على الديسكتوب/الويب لا يفعل
   شيئاً لغياب plugin AmanTasks. الحساب هنا مرآة لدلالات tick():
   الموعد due + (time || 09:00)، وrem دقائق قبل الموعد (0 = وقت
   الموعد، -1 = بلا تذكير)، وsn تأجيل مستقل. المزامنة مركزية من
   save() + بداية التشغيل + فحص دوري بالبصمة، فتغطي الإضافة
   والتعديل والحذف والإنجاز والتأجيل والمزامنة السحابية والاستيراد
   والمقترحات والذكاء الاصطناعي والقواعد بلا لمس كل مستدعٍ. */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : {};
  var MAX_ITEMS = 500;
  var lastHash = '';
  var syncTimer = null;
  var syncing = false;
  var state = { native: false, notify: 'prompt', exact: false, scheduled: 0, error: '' };
  var listenersReady = false;
  var stateKnown = false;

  function plugin() {
    try {
      var cap = G.Capacitor;
      if (!cap || !cap.Plugins || !cap.Plugins.AmanTasks) return null;
      if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
      return cap.Plugins.AmanTasks;
    } catch (e) { return null; }
  }
  function cleanText(v, max) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function validDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return { y: y, mo: mo, d: d, text: m[0] };
  }
  function validTime(v) {
    var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(v || ''));
    if (!m) return null;
    return ('0' + (+m[1])).slice(-2) + ':' + m[2];
  }
  function dueMs(t) {
    var d = validDate(t && t.due);
    if (!d) return null;
    var time = t.time ? validTime(t.time) : '09:00';
    if (!time) return null;
    var p = time.split(':');
    return new Date(d.y, d.mo - 1, d.d, +p[0], +p[1], 0, 0).getTime();
  }
  function bodyFor(t, kind) {
    var d = validDate(t.due);
    var time = t.time ? validTime(t.time) : '09:00';
    if (kind === 'snooze') return 'تذكير مؤجل — ' + cleanText(t.title, 160);
    return 'الموعد ' + (d ? d.text : '') + (time ? ' الساعة ' + time : '');
  }
  function scheduleItems(tasks, now) {
    var at = Number.isFinite(+now) ? +now : Date.now();
    var out = [];
    (Array.isArray(tasks) ? tasks : []).forEach(function (t) {
      if (!t || t.done) return;
      var id = cleanText(t.id, 120);
      var title = cleanText(t.title, 200);
      if (!id || !title) return;
      var rem = t.rem == null || t.rem === '' ? 0 : Number(t.rem);
      var due = dueMs(t);
      if (due != null && Number.isFinite(rem) && rem >= 0 && rem <= 525600) {
        var fireAt = due - rem * 60000;
        var fired = t.nf && typeof t.nf === 'object' && t.nf[String(fireAt)];
        if (fireAt > at && !fired) {
          out.push({
            key: id + '|reminder|' + fireAt,
            id: id,
            kind: 'reminder',
            title: title,
            body: bodyFor(t, 'reminder'),
            fireAt: fireAt,
            dueAt: due,
            dueDate: String(t.due),
            dueTime: t.time ? validTime(t.time) : '09:00',
            remMinutes: rem
          });
        }
      }
      var sn = Number(t.sn || 0);
      if (Number.isFinite(sn) && sn > at) {
        out.push({
          key: id + '|snooze|' + sn,
          id: id,
          kind: 'snooze',
          title: title,
          body: bodyFor(t, 'snooze'),
          fireAt: sn,
          dueAt: due || sn,
          dueDate: validDate(t.due) ? String(t.due) : '',
          dueTime: t.time && validTime(t.time) ? validTime(t.time) : '',
          remMinutes: 0
        });
      }
    });
    out.sort(function (a, b) { return a.fireAt - b.fireAt || a.key.localeCompare(b.key); });
    return out.slice(0, MAX_ITEMS);
  }
  function currentTasks() {
    try { return typeof TS === 'function' ? TS() : []; } catch (e) { return []; }
  }
  function loggedIn() {
    try { return !!CU; } catch (e) { return false; }
  }
  function emitState() {
    try { G.dispatchEvent(new CustomEvent('aman-task-notify-state', { detail: Object.assign({}, state) })); } catch (e) {}
  }
  function applyState(r) {
    if (!r || typeof r !== 'object') return state;
    state = {
      native: true,
      notify: String(r.notify || state.notify || 'prompt'),
      exact: r.exact === true,
      scheduled: Number.isFinite(+r.scheduled) ? +r.scheduled : state.scheduled,
      error: cleanText(r.error || '', 200)
    };
    stateKnown = true;
    emitState();
    return Object.assign({}, state);
  }
  function applyFired(fired) {
    if (!Array.isArray(fired) || !fired.length) return false;
    var changed = false;
    var tasks = currentTasks();
    fired.slice(0, MAX_ITEMS).forEach(function (f) {
      if (!f || typeof f !== 'object') return;
      var t = tasks.find(function (x) { return x && String(x.id) === String(f.id || ''); });
      if (!t) return;
      var fireAt = Number(f.fireAt || 0);
      if (!Number.isFinite(fireAt) || fireAt <= 0) return;
      if (f.kind === 'snooze') {
        if (Number(t.sn || 0) === fireAt) { t.sn = 0; changed = true; }
      } else {
        t.nf = t.nf && typeof t.nf === 'object' ? t.nf : {};
        if (!t.nf[String(fireAt)]) { t.nf[String(fireAt)] = 1; changed = true; }
      }
    });
    if (changed) {
      try { if (typeof save === 'function') save(); } catch (e) {}
      try { if (typeof cur !== 'undefined' && cur === 'asst' && typeof go === 'function') go('asst'); } catch (e) {}
    }
    return changed;
  }
  async function consumeLaunch(p) {
    try {
      if (!p || typeof p.consumeLaunchTask !== 'function' || !loggedIn()) return false;
      var r = await p.consumeLaunchTask();
      if (r && r.openAsst) {
        if (typeof go === 'function') go('asst');
        return true;
      }
    } catch (e) {}
    return false;
  }
  async function syncNow(force) {
    var p = plugin();
    if (!p) { state.native = false; return Object.assign({}, state); }
    if (syncing) return Object.assign({}, state);
    syncing = true;
    try {
      if (typeof p.consumeFired === 'function') {
        try { var fr = await p.consumeFired(); applyFired(fr && fr.fired); } catch (e) {}
      }
      var items = loggedIn() ? scheduleItems(currentTasks(), Date.now()) : [];
      var hash = JSON.stringify(items);
      if (force || hash !== lastHash) {
        var r = await p.sync({ items: items });
        lastHash = hash;
        applyState(r);
      } else if (typeof p.getState === 'function') {
        applyState(await p.getState());
      }
      await consumeLaunch(p);
    } catch (e) {
      state.native = true;
      state.error = cleanText(e && e.message ? e.message : e, 200);
      emitState();
    } finally {
      syncing = false;
    }
    return Object.assign({}, state);
  }
  function syncSoon() {
    if (!plugin()) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncTimer = null; syncNow(false); }, 250);
  }
  async function refreshState() {
    var p = plugin();
    if (!p) { state.native = false; emitState(); return Object.assign({}, state); }
    try {
      if (typeof p.getState === 'function') applyState(await p.getState());
      await syncNow(false);
    } catch (e) {
      state.native = true;
      state.error = cleanText(e && e.message ? e.message : e, 200);
      emitState();
    }
    return Object.assign({}, state);
  }
  async function enable() {
    var p = plugin();
    if (!p) return Object.assign({}, state);
    try {
      var r = null;
      if (typeof p.getState === 'function') r = applyState(await p.getState());
      if ((!r || r.notify !== 'granted') && typeof p.requestNotifyPermission === 'function') {
        r = applyState(await p.requestNotifyPermission());
      }
      await syncNow(true);
      r = Object.assign({}, state);
      if (r.notify === 'granted' && !r.exact && typeof p.openExactAlarmSettings === 'function') {
        r = applyState(await p.openExactAlarmSettings());
      }
      return r;
    } catch (e) {
      state.native = true;
      state.error = cleanText(e && e.message ? e.message : e, 200);
      emitState();
      return Object.assign({}, state);
    }
  }
  function setupListeners(p) {
    if (listenersReady || !p || typeof p.addListener !== 'function') return;
    listenersReady = true;
    try {
      p.addListener('taskOpen', function () {
        if (loggedIn() && typeof go === 'function') go('asst');
        syncSoon();
      });
    } catch (e) {}
  }

  // الشكل القديم للمساعد ما زال افتراضياً عند بعض المستخدمين؛
  // بطاقة الأذونات يجب أن تظهر فيه أيضاً لا في Vue فقط.
  try {
    if (typeof R !== 'undefined' && R && typeof R.asst === 'function' && !R.asst.__amanTaskNotifyWrapped) {
      var legacyAsst = R.asst;
      var wrappedAsst = function () {
        var html = legacyAsst.apply(this, arguments);
        var vueOn = false;
        try { vueOn = localStorage.getItem('ins_ui_asst') === '1'; } catch (e) {}
        if (vueOn || !plugin() || !stateKnown || (state.notify === 'granted' && state.exact)) return html;
        var card = '<div class="card mt" style="border-color:var(--warn)"><h3>إشعارات المهام على الموبايل</h3>'
          + '<p class="mut" style="margin:8px 0">عشان توصلك إشعار من أمان في وقت المهمة حتى لو التطبيق مقفول، فعّل إذن الإشعارات'
          + (state.notify === 'granted' ? '' : ' أولاً') + (state.exact ? '' : ' وإذن المنبهات الدقيقة')
          + '. من غير الإذن الدقيق ممكن الإشعار يتأخر عن معاده.</p>'
          + '<button class="btn" id="aman-task-notify-enable" onclick="amanTaskNotifyEnable().then(function(){go(\'asst\')})">تفعيل إشعارات المهام</button></div>';
        return card + html;
      };
      wrappedAsst.__amanTaskNotifyWrapped = true;
      R.asst = wrappedAsst;
    }
  } catch (e) {}

  G.amanTaskScheduleItems = scheduleItems;
  G.amanTaskNotifySyncSoon = syncSoon;
  G.amanTaskNotifySyncNow = syncNow;
  G.amanTaskNotifyState = function () { return Object.assign({}, state); };
  G.amanTaskNotifyRefresh = refreshState;
  G.amanTaskNotifyEnable = enable;

  var p0 = plugin();
  if (p0) {
    state.native = true;
    setupListeners(p0);
    setTimeout(function () { syncNow(true); }, 0);
    setInterval(function () { syncNow(false); }, 10000);
    try {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) syncNow(false);
      });
      G.addEventListener('focus', function () { syncNow(false); });
    } catch (e) {}
  }
})();
