// DataService — طبقة الكتابة والقراءة (الموجة 2أ + 2ب).
// 2أ: غلاف قراءة فوق S (employees/companies/requests/payroll/vehicles/
// tasks/rules/audit/convert) — بلا تغيير سلوك.
// 2ب (§3): طبقة الكتابة — نقطة الخنق الوحيدة: save() وlg() وsU().
//   - JSON أولاً دائماً (§4.2): hooks.save() تكتب localStorage أولًا؛
//     إن فشلت رُمِيَ الخطأ ولم تُستدعَ المرآة أبدًا. فشل المرآة لا
//     يُسقط الحفظة أبدًا — يُسجَّل انحرافًا (§4.4) ويستمر التطبيق.
//   - getStore دالة لا كائن (§2.5 — فخ المرجعية): resetAll والاستعادة
//     يستبدلان S كاملًا (let S)، فأي التقاط للكائن يتيتم.
//   - lg() يجمّع مدخلات التدقيق في الذاكرة؛ تُكتب في معاملة الحفظة
//     التالية، أو وحدها بعد 1500ms عبر flushAudit() (§3.3).
//   - لا قراءة من الجديد في 2ب — القراءة تبقى فوق S كما في 2أ.
// الصيغتان المقبولتان:
//   createDataService(S, hooks) — صيغة 2أ (كائن؛ للاختبارات الذهبية
//     والقراءة فقط — المرآة غير مهيأة، وsave() تمرّر لـ hooks.save).
//   createDataService({getStore, getUsers, hooks, SQL, migrations,
//     hashFn, now, device, idFn, getActor, onEvent}) — صيغة 2ب الكاملة.
import {
  calc,
  stats,
  insIn,
  reconAll,
  cfOf,
  stateOf,
  hasProblem,
  inScope,
  ruleAt,
  ruleFromCfg,
  calcAt,
  ruleForDate,
  normalizeRules,
  toPiasters,
  DEFAULT_RULES,
  CFS,
} from './rules.js';
import { toRows, toJSON, verify as verifyConversion, buildAuditEntry, inventoryS } from './convert.js';
import { verifyAuditChain } from './audit.js';
import { createMirror } from './mirror.js';
import { createReplay, syncOutboxEnabled, syncV8Enabled, syncDocsEnabled, SYNC_FLIP_KEYS, SYNC_RETENTION_MS, buildResolution, findRowInStore, applyResolvedRow, conflictCurrentSide, validateDocMeta } from './sync.js';
import { createSqlReader } from './read-sql.js';
import { compareOutputs, createShadowReport, compatSnapshot, readFlip, setFlip, SHADOW_SCREENS } from './shadow.js';
import * as repos from './repositories.js';

const daysBetween = (from, to) => Math.ceil((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 864e5);

export function createDataService(storeOrOpts, hooksArg = {}) {
  // ---- تحليل الصيغة ----
  let getStore;
  let getUsers = () => [];
  let hooks = hooksArg;
  let SQL = null;
  let migrations = [];
  let hashFn = null;
  let now = () => Date.now();
  let device = '';
  let getActor = () => ({ u: '', name: '', role: 'مدير' });
  let emit = () => {};
  let n = 0;
  let idFn = null;
  let legacyForm = false;
  // تخزين مفاتيح القلب (localStorage في المتصفح؛ بديل ذاكرة في Node).
  let storage = null;
  // الموجة 4 — الخطوة 4-0: معرّف الجهاز ومولّد معرّفات العمليات.
  let syncDeviceId = '';
  let syncOpIdFn = null;

  if (storeOrOpts && typeof storeOrOpts === 'object' && typeof storeOrOpts.getStore === 'function') {
    // صيغة 2ب الكاملة.
    const o = storeOrOpts;
    getStore = o.getStore;
    if (typeof o.getUsers === 'function') getUsers = o.getUsers;
    hooks = o.hooks || {};
    SQL = o.SQL || null;
    migrations = o.migrations || [];
    hashFn = o.hashFn || null;
    if (typeof o.now === 'function') now = o.now;
    device = o.device || '';
    if (typeof o.getActor === 'function') getActor = o.getActor;
    if (typeof o.onEvent === 'function') emit = o.onEvent;
    if (typeof o.idFn === 'function') idFn = o.idFn;
    if (o.storage && typeof o.storage.getItem === 'function') storage = o.storage;
    if (typeof o.syncDeviceId === 'string') syncDeviceId = o.syncDeviceId;
    if (typeof o.syncOpIdFn === 'function') syncOpIdFn = o.syncOpIdFn;
  } else if (storeOrOpts && typeof storeOrOpts === 'object') {
    // صيغة 2أ (كائن S مباشرة) — للتوافق مع اختبارات wave2a الذهبية.
    // لكن من مرّر getStore كقيمة (لا دالة) قصد صيغة 2ب وأخطأ — يُرفض
    // صراحةً بدل قبوله صامتًا ككائن S (فخ المرجعية §2.5).
    if ('getStore' in storeOrOpts) {
      throw new Error('createDataService: getStore يجب أن تكون دالة () => S — مرّرت قيمة ليست دالة (فخ المرجعية §2.5)');
    }
    legacyForm = true;
    const S0 = storeOrOpts;
    getStore = () => S0;
  } else {
    throw new Error('createDataService: يلزم getStore: () => S أو كائن S — لا تمرّر شيئًا آخر (فخ المرجعية §2.5)');
  }
  if (!idFn) idFn = () => `audit-${now()}-${++n}`;
  // التخزين يُهيَّأ هنا (قبل المرآة) لأن مفتاح قلب Outbox يُقرأ منه
  // حياً عند كل حفظة (الموجة 4 — الخطوة 4-0).
  if (!storage) {
    const mem = new Map();
    storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)); },
    };
  }

  // ---- المرآة (2ب فقط؛ تُبنى عند وجود SQL + hashFn) ----
  let mirror = null;
  if (SQL && typeof hashFn === 'function') {
    mirror = createMirror({
      SQL,
      migrations,
      hashFn,
      now,
      device,
      // الموجة 4 — الخطوة 4-0: تسجيل Outbox خلف ins_sync_outbox
      // (افتراضياً مغلق — لا عمليات إطلاقاً). deviceId ثابت لكل جهاز
      // ويُحفظ في app_meta عند أول فتح إن لم يُمرَّر صراحةً.
      // الخطوة 4-2: مفتاح المستندات ins_sync_docs (افتراضياً مغلق)
      // يُقرأ حياً عند كل ترحيل عملية مستند.
      sync: {
        enabled: () => { try { return syncOutboxEnabled(storage); } catch { return false; } },
        docsEnabled: () => { try { return syncDocsEnabled(storage); } catch { return false; } },
        deviceId: syncDeviceId,
        opIdFn: syncOpIdFn,
      },
      onEvent: (ev) => {
        // الانحراف يُسجَّل في S.log أيضًا (§4.4) — في الذاكرة فقط،
        // ويُحفظ في الحفظة التالية؛ لا استدعاء save() هنا أبدًا
        // (وإلا تداخلت الحفظات).
        if (ev.type === 'drift' || ev.type === 'auto-disabled') {
          // الموجة 2ج — إصلاح الظل: طابع زمني واحد للمدخلين (S.log
          // والتدقيق) حتى يطابق فحص السجل t مع ts؛ والمدخل يُدقَّق
          // أيضاً في audit_log (كان في S.log فقط فيغيب عن
          // sql.audit.list فيفسد فحص log).
          const ts = now();
          try {
            const S = getStore();
            (S.log || (S.log = [])).unshift({ t: ts, a: 'انحراف المرآة', d: `${ev.group || ''}: ${ev.reason || ''}`.trim(), u: getActor().name || '' });
            if (S.log.length > 400) S.log.length = 400;
          } catch { /* الانحراف نفسه مسجَّل في app_meta — لا يُسقط شيئًا */ }
          try {
            if (mirror) mirror.stageAudit(buildAuditEntry('انحراف المرآة', `${ev.group || ''}: ${ev.reason || ''}`.trim(), null, getActor(), { device, idFn, ts }));
          } catch { /* التدقيق لا يُسقط تسجيل الانحراف */ }
        }
        emit(ev);
      },
    });
  }
  const needMirror = () => {
    if (!mirror) throw new Error('DataService: المرآة غير مهيأة (صيغة 2أ للقراءة فقط — مرّر SQL + hashFn + migrations لصيغة 2ب)');
    return mirror;
  };

  // ---- القراءة من الجديد + وضع الظل (الموجة 2ج، §3/§4) ----
  // القارئ SQL يُبنى فوق المرآة نفسها (getDb دالة — لا يتيتم بعد
  // importBytes). بلا مرآة (صيغة 2أ) لا يوجد قارئ: sql = null.
  const sqlReader = mirror ? createSqlReader(() => mirror.getDb()) : null;
  const shadowReport = createShadowReport();
  // مقارنة مخرجات شاشة (قديم S مقابل جديد SQL) وتسجيلها في التقرير.
  function shadowCompare(screen, queryLabel, oldOut, newOut) {
    const r = compareOutputs(oldOut, newOut, screen);
    shadowReport.record(screen, queryLabel, r);
    return r;
  }
  // لقطة توافق ما قبل العقد (§7): S مقابل صفوف المرآة.
  function compatSnap() {
    return compatSnapshot(getStore(), needMirror().readAllRows(), hashFn);
  }

  // ---- نقاط الخنق الثلاث (§3.3) ----
  // save(): JSON أولاً، ثم المرآة. فشل المرآة لا يرمي.
  // الموجة 3 §6.3: بعد كل حفظ ناجح يُطلق حدث 'saved' عبر onEvent —
  // الغراء يحوّله إلى store.notifySave() فيُحدِث الواجهة بلا انتظار
  // كتابة localStorage (التي يوقفها العقد). الإعلان لا يُسقط الحفظة
  // أبداً، ولا يُطلق عند رمي الخطأ قبل الكتابة؛ ومسارات الرجوع المبكر
  // بلا مرآة تُعلن أيضاً لأن JSON كُتبت فعلاً (قبلها في نفس السطر).
  function emitSaved() {
    try { emit({ type: 'saved', at: now() }); } catch (e) { /* الإعلان لا يُسقط الحفظة */ }
  }
  function save(opts) {
    if (typeof hooks.save === 'function') hooks.save();
    if (!mirror) {
      if (legacyForm) { emitSaved(); return { json: true, mirror: { ok: false, skipped: 'no-mirror' } }; }
      throw new Error('DataService.save: المرآة غير مهيأة');
    }
    const m = mirror.mirrorSave(getStore, getUsers, opts);
    emitSaved();
    return { json: true, mirror: m };
  }
  // lg(): السجل القديم كما هو (S.log في الذاكرة) + تجميع التدقيق الجديد.
  // الموجة 2ج — إصلاح الظل: طابع زمني واحد للمدخلين (t وts) — كانا
  // استدعاءين منفصلين لـ now() فينحرفان 1ms أحياناً فيفسد فحص log.
  function log(action, detail, eid, extra = {}) {
    const ts = now();
    const S = getStore();
    (S.log || (S.log = [])).unshift({ t: ts, a: action, d: detail ?? '', eid, u: getActor().name || '' });
    if (S.log.length > 400) S.log.length = 400;
    const entry = buildAuditEntry(action, detail, eid, getActor(), {
      device, idFn, ts,
      before: extra.before ?? null,
      after: extra.after ?? null,
      companyId: extra.companyId ?? null,
    });
    if (mirror) mirror.stageAudit(entry);
    return entry;
  }
  // sU(): كتابة ins_users القديمة، ثم المرآة (تقرأ getUsers).
  // تأخذ المصفوفة الجديدة صراحةً — نمط التطبيق (sU(US().filter...)) —
  // لأن getUsers() قد تعيد مصفوفة جديدة في كل استدعاء (US() تقرأ
  // localStorage)، فالتعديل على مصفوفة عابرة يضيع.
  function saveUsers(users) {
    if (typeof hooks.saveUsers === 'function') hooks.saveUsers(users);
    if (!mirror) { emitSaved(); return { users: true, mirror: { ok: false, skipped: 'no-mirror' } }; }
    const m = mirror.mirrorSave(getStore, getUsers);
    emitSaved();
    return { users: true, mirror: m };
  }
  // كتابة مدخلات التدقيق المجمَّعة وحدها (مؤقت 1500ms في الغراء).
  function flushAudit() {
    const r = needMirror().mirrorSave(getStore, getUsers);
    emitSaved();
    return r;
  }
  // mirrorSaveOnly: المرآة وحدها بلا كتابة JSON — هذا ما يستدعيه خطاف
  // save() في index.html (JSON كُتبت قبله في نفس السطر).
  // opts.recordOps=false عند تطبيق بيانات مسحوبة (applyData) — الصفوف
  // الواردة ليست تعديلات محلية (انظر mirror.js).
  function mirrorSaveOnly(opts) {
    if (!mirror) { emitSaved(); return { ok: false, skipped: 'no-mirror' }; }
    const r = mirror.mirrorSave(getStore, getUsers, opts);
    emitSaved();
    return r;
  }
  // stageLog: تجميع مدخل تدقيق فقط (بلا كتابة S.log — lg() في
  // index.html كتبها قبله في نفس السطر).
  function stageLog(action, detail, eid, extra = {}) {
    const entry = buildAuditEntry(action, detail, eid, getActor(), {
      device, idFn, ts: typeof extra.ts === 'number' ? extra.ts : now(),
      before: extra.before ?? null,
      after: extra.after ?? null,
      companyId: extra.companyId ?? null,
    });
    if (mirror) mirror.stageAudit(entry);
    return entry;
  }

  // ---- الترحيل والتحقق والتراجع (§6/§7) ----
  function backfill() {
    return needMirror().backfill(getStore, getUsers);
  }
  function verifyLive() {
    return needMirror().verifyLive(getStore, getUsers);
  }
  function inventory() {
    return inventoryS(getStore());
  }
  function rollback(level) {
    if (level === 1) {
      needMirror().disable('rollback L1');
      if (typeof hooks.setDualWrite === 'function') hooks.setDualWrite(false);
      return { ok: true, level: 1, note: 'المرآة متوقفة؛ JSON وحده مصدر الحقيقة. لإعادة التفعيل: احذف الملف وأعد الترحيل (L2).' };
    }
    if (level === 2) {
      if (typeof hooks.deleteFile === 'function') hooks.deleteFile();
      needMirror().enable();
      return { ok: true, level: 2, ...needMirror().backfill(getStore, getUsers) };
    }
    return { ok: false, level, manual: level === 3 ? 'استعد نسخة JSON الاحتياطية (المسار الحالي في كتيب التشغيل) ثم أعد الترحيل.' : 'ارجع عن PR الموجة 2ب (git revert) ثم أعد بناء التطبيق.' };
  }

  // ---- مستودعات مربوطة بـ getStore (§3.4) ----
  // لا تستدعي save() — التطبيق يتبع نمطه (تعديل ← lg ← save).
  const S = () => getStore();
  const boundRepos = {
    employees: {
      add: (emp, o) => repos.addEmployee(S(), emp, o),
      setWage: (id, w) => repos.setEmployeeWage(S(), id, w),
      update: (id, p) => repos.updateEmployee(S(), id, p),
      resign: (id, o) => repos.resignEmployee(S(), id, o),
      delete: (id) => repos.deleteEmployee(S(), id),
    },
    companies: {
      add: (c, o) => repos.addCompany(S(), c, o),
      update: (id, p) => repos.updateCompany(S(), id, p),
      delete: (id) => repos.deleteCompany(S(), id),
    },
    requests: {
      add: (q, o) => repos.addRequest(S(), q, o),
      setStatus: (id, st) => repos.setRequestStatus(S(), id, st),
    },
    payroll: {
      import: (sheet, o) => repos.importPayroll(S(), sheet, o),
      delete: (id) => repos.deletePayroll(S(), id),
      clearMonth: (m) => repos.clearPayrollMonth(S(), m),
    },
    tasks: {
      add: (t, o) => repos.addTask(S(), t, o),
      update: (id, p) => repos.updateTask(S(), id, p),
      delete: (id) => repos.deleteTask(S(), id),
    },
    vehicles: {
      add: (c, o) => repos.addVehicle(S(), c, o),
      update: (id, p) => repos.updateVehicle(S(), id, p),
      delete: (id) => repos.deleteVehicle(S(), id),
    },
    rules: {
      update: (p) => repos.updateRules(S(), p),
    },
    users: {
      // تعيد المصفوفة الجديدة مع النتيجة — التطبيق يمرّرها إلى sU()
      // بنفسه (نمط sU(US().filter(...)))، لا تحفظ تلقائيًا.
      create: (u) => { const list = getUsers(); const r = repos.createUser(list, u); return r.ok ? { ...r, users: list } : r; },
      delete: (name) => { const list = getUsers(); const r = repos.deleteUser(list, name); return r.ok ? { ...r, users: list } : r; },
    },
  };

  // ---- سطح القراءة (2أ — بلا تغيير) ----
  const rules = () => S().cfg || DEFAULT_RULES;
  return {
    employees: {
      list: (opts = {}) => {
        let l = (S().emps || []).slice();
        if (opts.companyId) l = l.filter((e) => e.cid === opts.companyId);
        if (opts.activeOnly) l = l.filter((e) => e.status === 'active');
        if (opts.deleted === false) l = l.filter((e) => !e.deleted_at);
        return l;
      },
      get: (id) => (S().emps || []).find((e) => e.id === id) || null,
      byCompany: (cid) => (S().emps || []).filter((e) => e.cid === cid),
      active: () => (S().emps || []).filter((e) => e.status === 'active'),
      stats: (cid, date) => stats(S().emps || [], cid, rules(), date || new Date().toISOString().slice(0,10)),
      calc: (e, date) => calcAt(e, rules(), date || new Date().toISOString().slice(0,10)),
      confirm: (e) => cfOf(e),
      stateOf: (e, kind) => stateOf(e, kind, CFS),
      hasProblem: (e, kind) => hasProblem(e, kind, CFS),
      inScope: (e, kind) => inScope(e, kind),
    },
    companies: {
      list: () => (S().companies || []).slice(),
      get: (id) => (S().companies || []).find((c) => c.id === id) || null,
      stats: (cid, date) => stats(S().emps || [], cid, rules(), date || new Date().toISOString().slice(0,10)),
    },
    requests: {
      list: (status) => {
        const l = (S().reqs || []).slice();
        return status ? l.filter((q) => q.status === status) : l;
      },
      get: (id) => (S().reqs || []).find((q) => q.id === id) || null,
    },
    payroll: {
      runs: (month) => {
        const l = (S().pay || []).slice();
        return month ? l.filter((b) => b.month === month) : l;
      },
      items: (runId) => {
        const run = (S().pay || []).find((b) => b.id === runId);
        return run ? (run.rows || []).slice() : [];
      },
      match: (month) => reconAll({ emps: S().emps || [], pay: S().pay || [], companies: S().companies || [] }, month, rules()),
      entitled: (e, mo) => insIn(e, mo),
    },
    vehicles: {
      list: () => (S().cars || []).slice(),
      expiring: (days, today) => {
        const nowDate = today || new Date().toISOString().slice(0, 10);
        return (S().cars || []).filter((c) =>
          [c.licExp, c.insExp, c.inspExp].some((d) => d && daysBetween(nowDate, d) >= 0 && daysBetween(nowDate, d) <= days),
        );
      },
    },
    tasks: {
      list: () => (S().tasks || []).slice(),
      today: (today) => {
        const nowDate = today || new Date().toISOString().slice(0, 10);
        return (S().tasks || []).filter((x) => !x.done && x.due === nowDate);
      },
    },
    rules: {
      at: (date) => { const r = ruleForDate(rules(), date); return { id: r.id, effective_from: r.from, effective_to: r.to || null, min_piasters: toPiasters(r.min), max_piasters: toPiasters(r.max), emp_bp: Math.round(r.emp * 100), er_bp: Math.round(r.er * 100), note: r.source || '' }; },
      all: () => normalizeRules(rules()),
      current: () => ruleFromCfg(rules()),
    },
    audit: {
      list: (opts = {}) => {
        const l = (S().log || []).slice();
        return opts.action ? l.filter((x) => x.a === opts.action) : l;
      },
      verifyChain: (entries, hashFnArg) => verifyAuditChain(entries, hashFnArg),
    },
    // الكتابة (2ب) — نقاط الخنق الثلاث + المستودعات.
    save,
    log,
    saveUsers,
    flushAudit,
    mirrorSaveOnly,
    stageLog,
    backfill,
    verifyLive,
    inventory,
    rollback,
    // القراءة من الجديد + وضع الظل (2ج).
    sql: sqlReader,
    // الوصول المباشر للقاعدة — للتشخيص والاختبارات الذهبية فقط
    // (معلومات المحرك، فحص search_text، فساد مصطنع)؛ التطبيق
    // نفسه لا يستخدمه — القراءة تمر بالقارئ دائماً.
    getDb: () => (mirror ? mirror.getDb() : null),
    sqlEngine: () => (sqlReader ? sqlReader.engine() : { fts5: false, searchEngine: 'none', sqliteVersion: '', schemaVersion: '' }),
    rebuildSearchText: () => needMirror().rebuildSearchText(getStore, getUsers),
    compatSnapshot: compatSnap,
    shadow: {
      screens: SHADOW_SCREENS,
      compare: shadowCompare,
      reset: () => shadowReport.reset(),
      report: shadowReport,
      readFlip: (screen) => readFlip(storage, screen),
      setFlip: (screen, value) => setFlip(storage, screen, value),
    },
    status: () => needMirror().status(),
    // المزامنة (الموجة 4 — الخطوة 4-0): الطابور والتعارضات وإعادة التشغيل.
    // replay(send, opts): بلا مرسِل يعيد {reason:'no-sender'} بلا لمس
    // الطابور؛ والمرسِل في 4-1 هو aman-sync (يمرّره الغراء).
    // opts: {requestMeta:{log,lastSeq}, onResponse(res), pullWhenEmpty}.
    // التعارض يُسجَّل في sync_conflicts ويظهر في S.log كحدث
    // «تعارض مزامنة» (لا فقد صامت).
    sync: {
      enabled: () => { try { return syncOutboxEnabled(storage); } catch { return false; } },
      v8Enabled: () => { try { return syncV8Enabled(storage); } catch { return false; } },
      deviceId: () => (mirror ? mirror.syncDeviceId : null),
      pendingCount: () => { try { return mirror ? mirror.status().sync.pending : 0; } catch { return 0; } },
      openConflicts: () => { try { return mirror ? mirror.status().sync.openConflicts : 0; } catch { return 0; } },
      listPending: (limit) => needMirror().getOutbox().listPending(limit),
      listConflicts: (status) => needMirror().getOutbox().listConflicts(status),
      recordConflict: (c) => {
        const rec = needMirror().getOutbox().recordConflict(c);
        log('تعارض مزامنة', `${rec.table_name} ${rec.row_id} — يحتاج مراجعتك`, rec.row_id);
        return rec;
      },
      replay: (send, opts) => createReplay({
        outbox: needMirror().getOutbox(),
        send,
        now,
        onEvent: emit,
        onConflict: (rec) => {
          log('تعارض مزامنة', `${rec.table_name} ${rec.row_id} — يحتاج مراجعتك`, rec.row_id);
        },
        requestMeta: opts && opts.requestMeta,
        onResponse: opts && opts.onResponse,
        pullWhenEmpty: !!(opts && opts.pullWhenEmpty),
      }).replayOnce(),
      // حسم تعارض من الواجهة (§4.4 قاعدة 2): الاختيار نفسه عملية
      // Outbox جديدة — يُطبَّق الصف المختار على S هنا، ويستدعي
      // المتصل save() بعده فيسجّل mergeGroup العملية تلقائياً
      // (قابلة للتراجع: الخاسرة محفوظة في سجل التعارضات).
      // يُرفض الحسم إن تغيّر السجل بعد التعارض (زامِن أولاً).
      resolveConflictChoice: (id, choice) => {
        const outbox = needMirror().getOutbox();
        const rec = outbox.listConflicts(null).find((c) => c.id === id);
        if (!rec) return { ok: false, error: 'تعارض غير موجود' };
        if (rec.status !== 'open') return { ok: false, error: 'التعارض محسوم بالفعل' };
        if (!choice || !['local', 'server', 'fields'].includes(choice.mode)) return { ok: false, error: 'اختيار غير معروف' };
        const S = getStore();
        const found = findRowInStore(S, rec.table_name, rec.row_id, rec.local_payload || rec.server_payload);
        const currentRow = found && found.row ? found.row : null;
        if (!conflictCurrentSide(rec, currentRow)) {
          return { ok: false, error: 'السجل تغيّر بعد التعارض — زامِن أولاً ثم أعد الحسم' };
        }
        const row = buildResolution(rec, choice);
        applyResolvedRow(S, rec.table_name, rec.row_id, row);
        const resolution = choice.mode === 'fields' ? 'merged' : (choice.mode === 'local' ? 'local-wins' : 'server-wins');
        outbox.resolveConflict(id, resolution, getActor().name || '');
        log('حسم تعارض', `${rec.table_name} ${rec.row_id} — ${resolution === 'merged' ? 'دمج يدوي' : resolution === 'local-wins' ? 'نسختي' : 'نسخة الجهاز الآخر'}`, rec.row_id);
        return { ok: true, table: rec.table_name, row_id: rec.row_id, row };
      },
      pruneAcked: () => needMirror().getOutbox().pruneAcked(now() - SYNC_RETENTION_MS),
      // ---- المستندات (§4.5 — الخطوة 4-2) ----
      // stageDocOp: ترحيل عملية مستند (من addDocs/dd) لتُفرَّغ داخل
      // معاملة mirrorSave التالية (البيانات + العملية معاً أو لا شيء).
      // البوابة هنا: ins_sync_docs مغلق → {skipped:'docs-off'} بلا
      // تسجيل وبلا رمي (سلوك v7: المستندات محلية فقط)؛ والمفتاح
      // ins_sync_outbox مغلق يسقطها أيضاً عند التفريغ (تستعيدها
      // المصالحة عند التفعيل).
      docsEnabled: () => { try { return syncDocsEnabled(storage); } catch { return false; } },
      stageDocOp: (op) => {
        if (!syncDocsEnabled(storage)) return { ok: false, skipped: 'docs-off' };
        if (!op || typeof op !== 'object') return { ok: false, error: 'عملية مستند غير صالحة' };
        try {
          if (op.kind === 'add') validateDocMeta(op.doc);
          else if (op.kind !== 'delete' || !op.docId) return { ok: false, error: 'عملية حذف مستند غير صالحة' };
        } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
        try {
          needMirror().stageDocOp(op);
        } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
        return { ok: true };
      },
      // reconcileDocs: مصالحة عند البدء — أي مستند في S ببصمة صالحة
      // بلا صف doc_sync وبلا عملية doc مسجلة (فُقد ترحيلها لأن المرآة
      // كانت خاملة أو المفتاح مغلقاً) يُرحَّل من جديد. لا تلمس
      // المستندات بلا بصمة (قديمة/محلية فقط).
      reconcileDocs: (docs) => {
        if (!syncDocsEnabled(storage)) return { ok: false, skipped: 'docs-off', staged: 0 };
        try {
          const outbox = needMirror().getOutbox();
          const known = new Set(outbox.listOps({ op: 'doc' }).map((o) => (o.payload && o.payload.id) || ''));
          let staged = 0;
          let skipped = 0;
          for (const d of Array.isArray(docs) ? docs : []) {
            try {
              if (!d || !d.doc) { skipped++; continue; }
              const meta = validateDocMeta(d.doc);
              if (known.has(meta.id) || outbox.docGet(meta.sha256)) { skipped++; continue; }
              needMirror().stageDocOp({ kind: 'add', ownerTable: d.ownerTable, ownerId: d.ownerId, doc: meta });
              known.add(meta.id);
              staged++;
            } catch { skipped++; }
          }
          return { ok: true, staged, skipped };
        } catch (e) { return { ok: false, error: String((e && e.message) || e), staged: 0 }; }
      },
      // تتبع الرفع/التنزيل (doc_sync) — للغراء (aman-v19-sync.js).
      docGet: (sha256) => { try { return needMirror().getOutbox().docGet(sha256); } catch { return null; } },
      docPendingCount: () => { try { return needMirror().getOutbox().docCountPending(); } catch { return 0; } },
      docListPending: () => { try { return needMirror().getOutbox().docListPending(); } catch { return []; } },
      docMarkUploaded: (sha256) => { try { needMirror().getOutbox().docMarkUploaded(sha256, now()); } catch { /* لا شيء */ } },
      docMarkDownloaded: (sha256) => { try { needMirror().getOutbox().docMarkDownloaded(sha256); } catch { /* لا شيء */ } },
      docMarkDeleted: (sha256) => { try { needMirror().getOutbox().docMarkDeleted(sha256); } catch { /* لا شيء */ } },
      // عمليات الطابور بمرشح {op, status} — للتنظيف بعد التأكيد
      // (حذف الثنائية من المخزن) ولاستثناء المحذوف معلقاً من دمج
      // البيانات الوصفية عند السحب.
      listDocOps: (filter) => { try { return needMirror().getOutbox().listOps(filter || {}); } catch { return []; } },
      pendingDocDeleteIds: () => {
        try {
          return needMirror().getOutbox().listOps({ op: 'doc-delete' })
            .filter((o) => o.status === 'pending' || o.status === 'sent')
            .map((o) => ({ docId: (o.payload && o.payload.doc_id) || '', sha256: (o.payload && o.payload.sha256) || null, ownerId: o.row_id }));
        } catch { return []; }
      },
    },
    needsRemirror: () => needMirror().needsRemirror(getStore()),
    exportBytes: () => needMirror().exportBytes(),
    importBytes: (bytes) => needMirror().importBytes(bytes),
    open: (bytes) => needMirror().open(bytes),
    close: () => { if (mirror) mirror.close(); },
    disable: (reason) => needMirror().disable(reason),
    enable: () => needMirror().enable(),
    get enabled() { return mirror ? mirror.enabled : false; },
    get drift() { return mirror ? mirror.drift : { count: 0, lastAt: null, lastReason: '', lastGroup: '', consecutive: {} }; },
    get stagedAuditCount() { return mirror ? mirror.stagedCount : 0; },
    repos: boundRepos,
    rawRepos: repos,
    mirror,
    // التحويل التجريبي (§6) — أداة تحقق، لا ترحيل.
    convert: {
      toRows: (extra) => toRows(S(), extra),
      toJSON: (rows) => toJSON(rows),
      verify: (rows, extra) => verifyConversion(S(), rows, extra),
    },
  };
}
