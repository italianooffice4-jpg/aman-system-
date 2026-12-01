// المزامنة — الموجة 4، الخطوة 4-0: الأسس (Outbox + قفل version + سجل تعارضات).
// نقي: يستقبل قاعدة sql.js كمعامل — بلا Node وبلا DOM وبلا شبكة.
// القواعد (من مسودة الموجة 4 §4):
//   - الكتابة المحلية أولاً دائماً؛ والبيانات + العملية في معاملة واحدة
//     (التسجيل داخل معاملة mirrorSave نفسها — انظر mirror.js).
//   - الترتيب بتسلسل الإدراج (rowid) لا بالوقت: ساعتان مختلفتان لا ترتّبان.
//   - لا فقد صامت: أي عملية مرفوضة أو متعارضة تُسجَّل في sync_conflicts
//     وتُعرض في السجل (log) كحدث.
//   - القلب بمفاتيح ins_sync_*: كلها افتراضياً مغلقة، والمغلق = v7 كما هو.
//   - الإرسال (الشبكة) خارج save() تماماً — مشغّل إعادة التشغيل فقط
//     (createReplay)؛ وفي 4-0 لا مرسِل بعد (aman-sync في 4-1)، فيعيد
//     replayOnce() ‏{reason:'no-sender'} بلا لمس الطابور.
//   - doc/doc-delete محجوزان للمستندات (4-2)؛ وdoc_sync جدول محجوز
//     في الهجرة 0006 — لا عمليات مستندات في هذه الخطوة.

// ---------- الثوابت ----------
export const SYNC_OPS = ['insert', 'update', 'delete', 'doc', 'doc-delete'];
export const SYNC_TABLES = ['companies', 'emps', 'reqs', 'pay', 'tasks', 'cars'];
// مفاتيح القلب (localStorage) — القسم §4.9: كل مرحلة خلف مفتاحها.
// في 4-0 يُقرأ ins_sync_outbox فقط؛ والباقي محجوز للمراحل التالية.
export const SYNC_FLIP_KEYS = {
  outbox: 'ins_sync_outbox', // L2: إيقاف تسجيل عمليات جديدة (المزامنة تعود v7 خالصاً)
  v8: 'ins_sync_v8', // بروتوكول v8 (4-1) — '0'/غائب = v7 كما اليوم
  docs: 'ins_sync_docs', // المستندات (4-2)
  review: 'ins_sync_review', // طابور مراجعة المطابقة (4-3)
  alerts: 'ins_sync_alerts', // التنبيهات والتقارير الدورية (4-4)
  upd: 'ins_sync_upd', // تدرج التحديثات (4-5)
};
export const SYNC_RETENTION_MS = 7 * 24 * 3600 * 1000; // المؤكدة تُحذف بعد 7 أيام
export const SYNC_BATCH_SIZE = 50; // حد الدفعة الواحدة (§4.3)

// مفاتيح لا تدخل في مقارنة الحقول عند حسم التعارض (محاسبة لا بيانات).
// search_text عمود مشتق من الصف نفسه (يُعاد حسابه عند كل كتابة) —
// فإن دخل المقارنة لصار أي تعارض «تعارضاً في search_text» (كشفه
// اختبار W4-2.2g: تعديل الأجر في جهاز والوظيفة في آخر يغيّر
// search_text في الجهتين فيُحسم خطأً مراجعةً بدل الدمج الحقلي).
const META_KEYS = ['version', 'updated_at_ms', 'created_at_ms', 'search_text'];

// ---------- مفاتيح القلب ----------
export function syncFlipEnabled(storage, key) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return false;
    return storage.getItem(key) === '1';
  } catch {
    return false;
  }
}
export function syncOutboxEnabled(storage) {
  return syncFlipEnabled(storage, SYNC_FLIP_KEYS.outbox);
}

// ---------- غلاف العملية (envelope — §4.2) ----------
export function makeEnvelope(o = {}) {
  if (!SYNC_OPS.includes(o.op)) throw new Error(`sync: عملية غير قانونية (${o.op})`);
  if (!o.table_name || !o.row_id) throw new Error('sync: يلزم table_name وrow_id');
  if (!o.op_id) throw new Error('sync: يلزم op_id (أساس عدم التكرار)');
  if (!o.device_id) throw new Error('sync: يلزم device_id');
  const baseVersion = Number(o.base_version) || 0;
  const newVersion = Number(o.new_version) || baseVersion + 1;
  if (newVersion <= baseVersion) throw new Error(`sync: new_version (${newVersion}) يجب أن يفوق base_version (${baseVersion})`);
  return {
    op_id: String(o.op_id),
    device_id: String(o.device_id),
    op: o.op,
    table_name: String(o.table_name),
    row_id: String(o.row_id),
    base_version: baseVersion,
    new_version: newVersion,
    payload: typeof o.payload === 'string' ? o.payload : JSON.stringify(o.payload || {}),
    created_at_ms: Number(o.created_at_ms) || 0,
    status: 'pending',
    attempts: 0,
    last_error: null,
  };
}

// ---------- أدوات sql.js الصغيرة ----------
// db.run تقبل معاملات؛ وdb.exec لا تقبلها — فالقراءة المقيَّدة عبر prepare.
function qAll(db, sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const out = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    return out;
  } finally {
    stmt.free();
  }
}
function qOne(db, sql, params = []) {
  const rows = qAll(db, sql, params);
  return rows.length ? rows[0] : null;
}
function parseOp(row) {
  if (!row) return null;
  let payload = row.payload;
  if (typeof payload === 'string' && payload) {
    try { payload = JSON.parse(payload); } catch { /* يبقى نصاً */ }
  }
  return { ...row, payload };
}
function parseConflict(row) {
  if (!row) return null;
  const out = { ...row };
  for (const k of ['local_payload', 'server_payload']) {
    if (typeof out[k] === 'string' && out[k]) {
      try { out[k] = JSON.parse(out[k]); } catch { /* يبقى نصاً */ }
    }
  }
  return out;
}

// ---------- الطابور (outbox) وسجل التعارضات ----------
// يُبنى فوق قاعدة المرآة نفسها (db من createMirror) — فعمليات enqueue
// داخل mergeGroup تقع في معاملة mirrorSave نفسها (§4.1: البيانات +
// العملية معاً أو لا شيء). لا معاملة داخلية هنا: enqueue لا يفتح
// معاملة بنفسه؛ وrecordConflict يفتح معاملته الخاصة لأنه يُستدعى
// من مشغّل إعادة التشغيل خارج أي حفظة.
export function createOutbox(db, opts = {}) {
  if (!db) throw new Error('createOutbox: يلزم قاعدة sql.js');
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const deviceId = opts.deviceId || '';
  let seq = 0;
  const idFn = typeof opts.idFn === 'function'
    ? opts.idFn
    : () => `op-${deviceId || 'dev'}-${now()}-${++seq}`;
  const emit = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};

  function enqueue(env) {
    // op_id أساس عدم التكرار: إن لم يُمرَّر يُولَّد هنا (idFn)؛ وإن
    // تكرر يرمي قيد المفتاح الأساسي — فإعادة الإرسال لا تُسجَّل مرتين.
    const e = makeEnvelope({ ...env, op_id: env.op_id || idFn() });
    db.run(
      'INSERT INTO outbox (op_id, device_id, op, table_name, row_id, base_version, new_version, payload, created_at_ms, status, attempts, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [e.op_id, e.device_id, e.op, e.table_name, e.row_id, e.base_version, e.new_version, e.payload, e.created_at_ms, e.status, e.attempts, e.last_error],
    );
    return e;
  }
  function listPending(limit = SYNC_BATCH_SIZE) {
    return qAll(db, 'SELECT * FROM outbox WHERE status = ? ORDER BY rowid ASC LIMIT ?', ['pending', limit]).map(parseOp);
  }
  function countPending() {
    const r = qOne(db, "SELECT COUNT(*) AS n FROM outbox WHERE status = 'pending'");
    return r ? r.n : 0;
  }
  function countByStatus() {
    const out = { pending: 0, sent: 0, acked: 0, failed: 0 };
    for (const r of qAll(db, 'SELECT status, COUNT(*) AS n FROM outbox GROUP BY status')) out[r.status] = r.n;
    return out;
  }
  function markSent(opIds) {
    if (!opIds.length) return;
    db.run(`UPDATE outbox SET status = 'sent' WHERE op_id IN (${opIds.map(() => '?').join(', ')})`, opIds);
  }
  function markAcked(opIds) {
    if (!opIds.length) return;
    db.run(`UPDATE outbox SET status = 'acked' WHERE op_id IN (${opIds.map(() => '?').join(', ')})`, opIds);
  }
  function markFailed(opId, error) {
    db.run('UPDATE outbox SET status = ?, attempts = attempts + 1, last_error = ? WHERE op_id = ?', ['failed', String(error || ''), opId]);
  }
  // فشل الإرسال نفسه (شبكة/خادم متعطل): العملية لم تصل — تعود
  // pending لتُعاد عند المحفز التالي (§4.3)، مع عدّ المحاولة.
  function markPending(opIds, error) {
    if (!opIds.length) return;
    db.run(`UPDATE outbox SET status = 'pending', attempts = attempts + 1, last_error = ? WHERE op_id IN (${opIds.map(() => '?').join(', ')})`, [String(error || ''), ...opIds]);
  }
  function pruneAcked(cutoffMs) {
    db.run('DELETE FROM outbox WHERE status = ? AND created_at_ms < ?', ['acked', cutoffMs]);
    const r = qOne(db, 'SELECT changes() AS n');
    return r ? r.n : 0;
  }
  function recordConflict(c = {}) {
    if (!c.table_name || !c.row_id) throw new Error('sync: يلزم table_name وrow_id للتعارض');
    const row = {
      id: c.id || idFn(),
      op_id: c.op_id || null,
      table_name: String(c.table_name),
      row_id: String(c.row_id),
      device_id: c.device_id || deviceId || null,
      base_version: Number(c.base_version) || 0,
      local_version: c.local_version == null ? null : Number(c.local_version),
      server_version: c.server_version == null ? null : Number(c.server_version),
      local_payload: typeof c.local_payload === 'string' ? c.local_payload : JSON.stringify(c.local_payload ?? null),
      server_payload: typeof c.server_payload === 'string' ? c.server_payload : JSON.stringify(c.server_payload ?? null),
      resolution: c.resolution || null,
      status: c.status || 'open',
      created_at_ms: Number(c.created_at_ms) || now(),
      resolved_at_ms: c.resolved_at_ms == null ? null : Number(c.resolved_at_ms),
      resolved_by: c.resolved_by || null,
    };
    db.exec('BEGIN');
    try {
      db.run(
        'INSERT INTO sync_conflicts (id, op_id, table_name, row_id, device_id, base_version, local_version, server_version, local_payload, server_payload, resolution, status, created_at_ms, resolved_at_ms, resolved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [row.id, row.op_id, row.table_name, row.row_id, row.device_id, row.base_version, row.local_version, row.server_version, row.local_payload, row.server_payload, row.resolution, row.status, row.created_at_ms, row.resolved_at_ms, row.resolved_by],
      );
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* لا شيء */ }
      throw e;
    }
    emit({ type: 'sync-conflict', table: row.table_name, row: row.row_id, id: row.id });
    return parseConflict(row);
  }
  function listConflicts(status = 'open') {
    const rows = status
      ? qAll(db, 'SELECT * FROM sync_conflicts WHERE status = ? ORDER BY created_at_ms ASC, rowid ASC', [status])
      : qAll(db, 'SELECT * FROM sync_conflicts ORDER BY created_at_ms ASC, rowid ASC');
    return rows.map(parseConflict);
  }
  function countOpenConflicts() {
    const r = qOne(db, "SELECT COUNT(*) AS n FROM sync_conflicts WHERE status = 'open'");
    return r ? r.n : 0;
  }
  function resolveConflict(id, resolution, by) {
    db.run('UPDATE sync_conflicts SET status = ?, resolution = ?, resolved_at_ms = ?, resolved_by = ? WHERE id = ?', ['resolved', resolution, now(), by || null, id]);
  }
  return {
    enqueue, listPending, countPending, countByStatus,
    markSent, markAcked, markFailed, markPending, pruneAcked,
    recordConflict, listConflicts, countOpenConflicts, resolveConflict,
    get deviceId() { return deviceId; },
  };
}

// ---------- قواعد التعارض الحتمية (§4.4) ----------
// نفس المدخلات = نفس النتيجة على أي جهاز. لا فقد صامت: عند review
// أو delete-conflict يكون row ‏null — على المتصل ألا يطبّق أي نسخة
// وأن يسجّل التعارض كاملاً في sync_conflicts.
// ملاحظة: السجل (log) وpay اتحاد مزال التكرار كما في v7 (mergeData)
// — لا تعارض فيهما، فلا يمران بهذه الدالة أبداً.
export function changedFields(base, row) {
  const out = [];
  if (!row) return out;
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(row)]);
  for (const k of keys) {
    if (META_KEYS.includes(k) || k === 'deleted_at') continue;
    if (JSON.stringify((base || {})[k]) !== JSON.stringify(row[k])) out.push(k);
  }
  return out.sort();
}
const isDeleted = (r) => !!r && r.deleted_at !== null && r.deleted_at !== undefined;
export function resolveConflict(base, local, server) {
  const localDeleted = isDeleted(local);
  const serverDeleted = isDeleted(server);
  // القاعدة 4 — حذف مقابل تحديث (أو حذف مقابل حذف).
  if (localDeleted || serverDeleted) {
    const lv = local ? local.version || 0 : 0;
    const sv = server ? server.version || 0 : 0;
    if (localDeleted && serverDeleted) {
      // الطرفان حذفا: لا خلاف على الحذف نفسه — يفوز الأعلى version.
      const row = lv >= sv ? local : server;
      return { outcome: 'merged', row, loser: null, changedLocal: [], changedServer: [] };
    }
    if (localDeleted && lv > sv) return { outcome: 'delete-wins', row: local, loser: server, changedLocal: ['deleted_at'], changedServer: changedFields(base, server) };
    if (serverDeleted && sv > lv) return { outcome: 'delete-wins', row: server, loser: local, changedLocal: changedFields(base, local), changedServer: ['deleted_at'] };
    // الحذف أقدم من التحديث أو مساوٍ له: لا يُحذف سجل عدّله الجهاز
    // الآخر دون علم المستخدم — يُحال للمراجعة.
    return { outcome: 'delete-conflict', row: null, loser: localDeleted ? local : server, changedLocal: changedFields(base, local), changedServer: changedFields(base, server) };
  }
  const cl = changedFields(base, local);
  const cs = changedFields(base, server);
  const overlap = cl.filter((k) => cs.includes(k) && JSON.stringify(local[k]) !== JSON.stringify(server[k]));
  // القاعدة 1 — حقول منفصلة (أو متداخلة بقيم متطابقة) → دمج حقلي.
  if (!overlap.length) {
    const merged = { ...(server || {}), ...(local || {}) };
    for (const k of cs) merged[k] = (server || {})[k];
    for (const k of cl) merged[k] = (local || {})[k];
    // search_text مشتق — يُعاد حسابه عند الكتابة (enrichSearchText)،
    // فلا يُحمل من أي طرف (قد يكون قديماً في أحدهما).
    delete merged.search_text;
    merged.version = Math.max(local ? local.version || 0 : 0, server ? server.version || 0 : 0) + 1;
    merged.updated_at_ms = Math.max(local ? local.updated_at_ms || 0 : 0, server ? server.updated_at_ms || 0 : 0);
    return { outcome: 'merged', row: merged, loser: null, changedLocal: cl, changedServer: cs };
  }
  // القاعدة 2 — نفس الحقل بقيمتين → الأعلى version يفوز، والخاسرة محفوظة.
  const lv = local ? local.version || 0 : 0;
  const sv = server ? server.version || 0 : 0;
  if (lv > sv) return { outcome: 'local-wins', row: local, loser: server, changedLocal: cl, changedServer: cs };
  if (sv > lv) return { outcome: 'server-wins', row: server, loser: local, changedLocal: cl, changedServer: cs };
  // القاعدة 3 — تساوي version مع اختلاف المحتوى → مراجعة بشرية مباشرة.
  return { outcome: 'review', row: null, loser: local, changedLocal: cl, changedServer: cs };
}

// ---------- مشغّل إعادة التشغيل (replay — §4.3) ----------
// يأخذ العمليات المعلقة بالترتيب (rowid) ويرسلها دفعة واحدة (حتى 50)
// إلى send(batch) — دالة غير متزامنة يمرّرها المتصل (في 4-1: دالة
// aman-sync؛ وفي الاختبارات: خادم محاكى). الرد المتوقع:
//   { acked: [op_id...], conflicts: [{table_name, row_id, ...}],
//     rejected: [{op_id, error}] }
// العمليات المؤكدة تُعلَّم acked؛ والمتعارضة تُسجَّل في sync_conflicts
// وتُبلَّغ عبر onConflict/onEvent؛ والمرفوضة من الخادم نفسه (لا من
// الشبكة) تُعلَّم failed وتبقى حتى تُحل أو تُلغى يدوياً؛ أما فشل
// الإرسال نفسه (send ترمي) فالعمليات تعود pending وتُعاد (§4.3).
// بلا send يُعاد {reason:'no-sender'} بلا أي لمس للطابور.
export function createReplay(opts = {}) {
  const { outbox, send } = opts;
  if (!outbox) throw new Error('createReplay: يلزم outbox (createOutbox)');
  const batchSize = opts.batchSize || SYNC_BATCH_SIZE;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
  const onConflict = typeof opts.onConflict === 'function' ? opts.onConflict : null;
  async function replayOnce() {
    const pending = outbox.listPending(batchSize);
    if (!pending.length) return { ok: true, sent: 0, acked: 0, conflicts: 0 };
    if (typeof send !== 'function') return { ok: false, reason: 'no-sender', pending: pending.length };
    const ids = pending.map((o) => o.op_id);
    outbox.markSent(ids);
    let res;
    try {
      res = await send(pending);
    } catch (e) {
      const msg = String((e && e.message) || e);
      outbox.markPending(ids, msg);
      return { ok: false, error: msg, failed: pending.length, pending: pending.length };
    }
    const acked = (res && res.acked) || [];
    if (acked.length) outbox.markAcked(acked);
    const rejected = (res && res.rejected) || [];
    for (const r of rejected) outbox.markFailed(r.op_id, r.error || 'مرفوضة من الخادم');
    const conflicts = (res && res.conflicts) || [];
    for (const c of conflicts) {
      const rec = outbox.recordConflict({ ...c, created_at_ms: c.created_at_ms || now() });
      if (onConflict) onConflict(rec, c);
      onEvent({ type: 'sync-conflict', table: rec.table_name, row: rec.row_id, id: rec.id });
    }
    return { ok: true, sent: pending.length, acked: acked.length, conflicts: conflicts.length, rejected: rejected.length };
  }
  function prune() {
    return outbox.pruneAcked(now() - SYNC_RETENTION_MS);
  }
  return { replayOnce, prune };
}
