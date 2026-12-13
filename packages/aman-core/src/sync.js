// المزامنة — الموجة 4، الخطوة 4-0: الأسس (Outbox + قفل version + سجل تعارضات).
// الخطوة 4-1: بروتوكول v8 — تحويل السلك + تطبيق الدفعة على الخادم
// (applySyncBatch: المرجع النقي الذي تُطابقه دالة aman-sync) + حسم
// التعارضات من الواجهة.
// الخطوة 4-2: المستندات ببصمة SHA-256 (§4.5) — عمليتا doc/doc-delete
// في الطابور + جدول doc_sync (هجرة 0006) لتتبع الرفع/التنزيل؛
// والثنائية نفسها لا تمر هنا أبداً (تُرفع/تُنزَّل منفصلة عبر مخزن
// aman-docs في الغراء — انظر aman-v19-sync.js)؛ والبصمة وحدها هي
// التي تسافر في العملية وفي البيانات الوصفية (e.docs[].sha256).
// نقي: يستقبل قاعدة sql.js كمعامل — بلا Node وبلا DOM وبلا شبكة.
// القواعد (من مسودة الموجة 4 §4):
//   - الكتابة المحلية أولاً دائماً؛ والبيانات + العملية في معاملة واحدة
//     (التسجيل داخل معاملة mirrorSave نفسها — انظر mirror.js).
//   - الترتيب بتسلسل الإدراج (rowid) لا بالوقت: ساعتان مختلفتان لا ترتّبان.
//   - لا فقد صامت: أي عملية مرفوضة أو متعارضة تُسجَّل في sync_conflicts
//     وتُعرض في السجل (log) كحدث.
//   - القلب بمفاتيح ins_sync_*: كلها افتراضياً مغلقة، والمغلق = v7 كما هو.
//   - الإرسال (الشبكة) خارج save() تماماً — مشغّل إعادة التشغيل فقط
//     (createReplay)؛ والمرسِل في 4-1 هو دالة aman-sync (يمرّرها
//     المتصل؛ وفي الاختبارات: خادم محاكى بنفس المنطق).
//   - doc/doc-delete عمليات مستندات (4-2): حمولتها البيانات الوصفية
//     + البصمة فقط؛ وتُسجَّل عبر stageDocOp وتُفرَّغ داخل معاملة
//     mirrorSave؛ وdoc_sync (هجرة 0006) يتبع حالة الرفع/التنزيل.
//   - السلك (wire): العمليات تُرسَل بشكل JSON المخزَّن (mirrorRowToJson)
//     لا بشكل المرآة — لأن الخادم يعمل على صف workspace.data الواحد.
//     التحويل في createReplay (لا في الطابور): الطابور يحتفظ بشكل
//     المرآة (عقد 4-0)، والسلك يُبنى عند الإرسال فقط.
import { mirrorRowToJson } from './convert.js';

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
export const SYNC_LOG_CAP = 400; // السجل المدمج (كما في v7)
export const SYNC_APPLIED_CAP = 500; // معرّفات العمليات المطبَّقة المحفوظة (FIFO)
export const SYNC_SERVER_LOG_CAP = 100; // سجل عمليات الخادم (_sync.log)
export const SYNC_REMOTE_CAP = 100; // عمليات الجهاز الآخر في رد واحد

// ---------- المستندات (§4.5 — الخطوة 4-2) ----------
// الحد 20MB نفسه المطبَّق في addDocs (index.html) — يُعاد التحقق منه
// هنا (لا ثقة في المتصل وحده)؛ وأي مستند بلا بصمة صالحة أو فوق الحد
// يُرفض قبل التسجيل (لا عملية بلا بصمة أبداً).
export const DOC_MAX_BYTES = 20_000_000;
// جدول المرآة (المالك) ← موضعه في workspace.data (شكل JSON).
export const DOC_OWNER_TABLES = { employees: 'emps', vehicles: 'cars' };
export const DOC_OWNER_LISTS = ['employees', 'vehicles'];
const SHA256_RE = /^[0-9a-f]{64}$/;
export function validateDocMeta(doc) {
  if (!doc || typeof doc !== 'object') throw new Error('sync: بيانات مستند غير صالحة');
  if (typeof doc.id !== 'string' || !doc.id) throw new Error('sync: المستند بلا معرّف (id)');
  if (typeof doc.name !== 'string' || !doc.name) throw new Error('sync: المستند بلا اسم');
  if (typeof doc.sha256 !== 'string' || !SHA256_RE.test(doc.sha256)) throw new Error('sync: بصمة SHA-256 غير صالحة للمستند');
  const size = Number(doc.size);
  if (!Number.isInteger(size) || size < 0 || size > DOC_MAX_BYTES) throw new Error(`sync: حجم المستند غير صالح (0–${DOC_MAX_BYTES})`);
  if (doc.kind !== undefined && typeof doc.kind !== 'string') throw new Error('sync: نوع المستند (kind) غير صالح');
  if (doc.type !== undefined && typeof doc.type !== 'string') throw new Error('sync: نوع الملف (type) غير صالح');
  return { id: doc.id, name: doc.name, kind: doc.kind || '', type: doc.type || '', size, sha256: doc.sha256 };
}

// خريطة جدول المرآة ← موضعه في workspace.data (شكل JSON).
// array: مصفوفة عليا تُبحث بالـ id؛ moves: حركات داخل emps[].moves
// (تُبحث بمعرّف الموظف الأب ثم بالـ id/الموضع)؛ payitems: صفوف داخل
// pay[].rows (تُبحث بمعرّف الكشف الأب ثم بالموضع من row_id).
export const SYNC_DATA_KEYS = {
  companies: { key: 'companies', kind: 'array' },
  employees: { key: 'emps', kind: 'array' },
  employee_moves: { key: 'emps', kind: 'moves' },
  entry_requests: { key: 'reqs', kind: 'array' },
  payroll_runs: { key: 'pay', kind: 'array' },
  payroll_items: { key: 'pay', kind: 'payitems' },
  tasks: { key: 'tasks', kind: 'array' },
  vehicles: { key: 'cars', kind: 'array' },
};

// مفاتيح لا تدخل في مقارنة الحقول عند حسم التعارض (محاسبة لا بيانات).
// search_text عمود مشتق من الصف نفسه (يُعاد حسابه عند كل كتابة) —
// فإن دخل المقارنة لصار أي تعارض «تعارضاً في search_text» (كشفه
// اختبار W4-2.2g: تعديل الأجر في جهاز والوظيفة في آخر يغيّر
// search_text في الجهتين فيُحسم خطأً مراجعةً بدل الدمج الحقلي).
// _u طابع «آخر تحديث» للعرض (ساعة حائط) — كل تعديل يرفعه في الجهتين،
// فدخوله المقارنة يكسر الدمج الحقلي نفسه (W4-2.2h).
const META_KEYS = ['version', 'updated_at_ms', 'created_at_ms', 'search_text', '_u'];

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
export function syncV8Enabled(storage) {
  return syncFlipEnabled(storage, SYNC_FLIP_KEYS.v8);
}
export function syncDocsEnabled(storage) {
  return syncFlipEnabled(storage, SYNC_FLIP_KEYS.docs);
}
export function syncReviewEnabled(storage) {
  return syncFlipEnabled(storage, SYNC_FLIP_KEYS.review);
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
    // الصف السابق كاملاً (أساس حسم التعارض — هجرة 0007)؛ وnull
    // لعمليات الإدراج (بلا أساس). يُخزَّن نص JSON كالحمولة.
    base_payload: o.base_payload == null
      ? null
      : (typeof o.base_payload === 'string' ? o.base_payload : JSON.stringify(o.base_payload)),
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
  let basePayload = row.base_payload ?? null;
  if (typeof basePayload === 'string' && basePayload) {
    try { basePayload = JSON.parse(basePayload); } catch { basePayload = null; }
  }
  return { ...row, payload, base_payload: basePayload };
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
      'INSERT INTO outbox (op_id, device_id, op, table_name, row_id, base_version, new_version, payload, base_payload, created_at_ms, status, attempts, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [e.op_id, e.device_id, e.op, e.table_name, e.row_id, e.base_version, e.new_version, e.payload, e.base_payload, e.created_at_ms, e.status, e.attempts, e.last_error],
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
  // ---------- المستندات (§4.5 — الخطوة 4-2) ----------
  // عمليتا doc/doc-delete: حمولتهما بيانات وصفية فقط (لا ثنائية)؛
  // وbase_version/new_version هنا 0/1 شكلياً — فعمليات المستندات لا
  // تُحسم بإصدار الصف (ليس لها صف مرآة) بل بمعرّف العملية وبصمة
  // المحتوى؛ والتكرار آمن (إعادة التطبيق مطابقة بالمعرّف والبصمة).
  // تُستدعيان من تفريغ العمليات المرحَّلة داخل معاملة mirrorSave
  // (لا مباشرة من الواجهة)؛ والبوابة (ins_sync_docs) في stageDocOp
  // لا هنا — فهذا المستوى منخفض (يُستخدم في الاختبارات مباشرةً).
  // enqueueDoc تسجّل أيضاً صف doc_sync (pending) في المعاملة نفسها
  // — فتتبع الرفع لا ينفصل عن العملية؛ وإن كان الصف موجوداً بحالة
  // uploaded بقي uploaded (لا رفع مكرر)؛ وإن كان deleted عاد pending
  // (أُعيد رفع المحتوى نفسه كمستند جديد بعد حذف سابق).
  function enqueueDoc(d = {}) {
    if (!DOC_OWNER_LISTS.includes(d.ownerTable)) throw new Error(`sync: جدول مالك المستند غير صالح (${d.ownerTable})`);
    if (!d.ownerId) throw new Error('sync: يلزم معرّف المالك للمستند');
    const meta = validateDocMeta(d.doc);
    const e = makeEnvelope({
      op: 'doc', table_name: d.ownerTable, row_id: String(d.ownerId),
      base_version: 0, new_version: 1, payload: meta,
      device_id: deviceId, created_at_ms: Number(d.created_at_ms) || now(),
      op_id: d.op_id || idFn(),
    });
    db.run(
      'INSERT INTO outbox (op_id, device_id, op, table_name, row_id, base_version, new_version, payload, base_payload, created_at_ms, status, attempts, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [e.op_id, e.device_id, e.op, e.table_name, e.row_id, e.base_version, e.new_version, e.payload, null, e.created_at_ms, e.status, e.attempts, e.last_error],
    );
    db.run(
      "INSERT OR IGNORE INTO doc_sync (sha256, name, size, status, created_at_ms) VALUES (?, ?, ?, 'pending', ?)",
      [meta.sha256, meta.name, meta.size, e.created_at_ms],
    );
    db.run("UPDATE doc_sync SET status = 'pending' WHERE sha256 = ? AND status = 'deleted'", [meta.sha256]);
    return e;
  }
  function enqueueDocDelete(d = {}) {
    if (!DOC_OWNER_LISTS.includes(d.ownerTable)) throw new Error(`sync: جدول مالك المستند غير صالح (${d.ownerTable})`);
    if (!d.ownerId || !d.docId) throw new Error('sync: يلزم معرّف المالك ومعرّف المستند لحذف مستند');
    const payload = { doc_id: String(d.docId), sha256: d.sha256 || null };
    const e = makeEnvelope({
      op: 'doc-delete', table_name: d.ownerTable, row_id: String(d.ownerId),
      base_version: 0, new_version: 1, payload,
      device_id: deviceId, created_at_ms: Number(d.created_at_ms) || now(),
      op_id: d.op_id || idFn(),
    });
    db.run(
      'INSERT INTO outbox (op_id, device_id, op, table_name, row_id, base_version, new_version, payload, base_payload, created_at_ms, status, attempts, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [e.op_id, e.device_id, e.op, e.table_name, e.row_id, e.base_version, e.new_version, e.payload, null, e.created_at_ms, e.status, e.attempts, e.last_error],
    );
    return e;
  }
  // تتبع الرفع/التنزيل (doc_sync — هجرة 0006): pending = بانتظار
  // الرفع؛ uploaded = الثنائية في المخزن؛ downloaded = نُزّلت عند
  // الطلب؛ deleted = حُذفت فعلياً من المخزن بعد تأكيد حذفها.
  function docGet(sha256) {
    return qOne(db, 'SELECT * FROM doc_sync WHERE sha256 = ?', [String(sha256 || '')]);
  }
  function docListByStatus(status) {
    return qAll(db, 'SELECT * FROM doc_sync WHERE status = ? ORDER BY created_at_ms ASC, rowid ASC', [status]);
  }
  function docListPending() {
    return docListByStatus('pending');
  }
  function docCountPending() {
    const r = qOne(db, "SELECT COUNT(*) AS n FROM doc_sync WHERE status = 'pending'");
    return r ? r.n : 0;
  }
  function docMarkUploaded(sha256, atMs) {
    db.run('UPDATE doc_sync SET status = ?, uploaded_at_ms = ? WHERE sha256 = ?', ['uploaded', Number(atMs) || now(), String(sha256 || '')]);
  }
  function docMarkDownloaded(sha256) {
    // على جهاز لم يرفع (بلا صف) يُنشأ الصف بحالة downloaded — فتتبع
    // التنزيل لا يعتمد على من رفع أولاً.
    db.run("INSERT OR IGNORE INTO doc_sync (sha256, name, size, status, created_at_ms) VALUES (?, '', 0, 'downloaded', ?)", [String(sha256 || ''), now()]);
    db.run("UPDATE doc_sync SET status = 'downloaded' WHERE sha256 = ? AND status = 'uploaded'", [String(sha256 || '')]);
  }
  function docMarkDeleted(sha256) {
    db.run("UPDATE doc_sync SET status = 'deleted' WHERE sha256 = ?", [String(sha256 || '')]);
  }
  // عمليات الطابور بمرشح (للمصالحة والتنظيف): {op, status}.
  function listOps(filter = {}) {
    const conds = [];
    const params = [];
    if (filter.op) { conds.push('op = ?'); params.push(filter.op); }
    if (filter.status) { conds.push('status = ?'); params.push(filter.status); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    return qAll(db, `SELECT * FROM outbox ${where} ORDER BY rowid ASC`, params).map(parseOp);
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
      // نتيجة الخادم التلقائية (merged/local-wins/...) تُحفظ في
      // resolution مع بقاء status=open: أي أن «الخادم طبّق كذا» معلومة
      // لا حسم بشري — والحسم البشري (resolveConflict) يكتب فوقها
      // مع resolved_by/resolved_at_ms. مفرداتها هي نفس مفردات قيد
      // CHECK في الهجرة 0006، فلا يلزم عمود جديد.
      resolution: c.resolution || c.outcome || null,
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
    enqueueDoc, enqueueDocDelete,
    docGet, docListByStatus, docListPending, docCountPending,
    docMarkUploaded, docMarkDownloaded, docMarkDeleted, listOps,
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
    // طابع التحديث بمفتاح الصف نفسه: _u في شكل JSON، وupdated_at_ms
    // في شكل المرآة — لا يُختلق المفتاح الآخر (يلوّث شكل الصف).
    if ('_u' in (local || {}) || '_u' in (server || {})) {
      merged._u = Math.max(local ? local._u || 0 : 0, server ? server._u || 0 : 0);
    } else {
      merged.updated_at_ms = Math.max(local ? local.updated_at_ms || 0 : 0, server ? server.updated_at_ms || 0 : 0);
    }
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

// ---------- السلك: عملية مخزنة ← عملية سلك v8 ----------
// يحوّل حمولة المرآة (wage_piasters/company_id/...) إلى شكل JSON
// المخزَّن (wage/cid/...) عبر mirrorRowToJson؛ ويثبّت version على
// new_version العملية؛ ويحمل deleted_at للحذف فقط؛ ويحوّل الأساس
// بالمحول نفسه (أو null للإدراج). يرمي للجداول غير المدعومة
// (users) — فيعيدها createReplay مرفوضة لا مرسَلة.
export function wireOp(op) {
  if (!op || !op.op_id) throw new Error('sync: عملية بلا op_id');
  // عمليات المستندات (§4.5): الحمولة بيانات وصفية بشكل JSON أصلاً —
  // لا تحويل مرآة (فليس للمستند صف مرآة)؛ والبصمة تُتحقق هنا فيُرفَض
  // الفاسد محلياً (failed) بلا إرسال. base/new شكليان (0/1).
  if (op.op === 'doc' || op.op === 'doc-delete') {
    if (!DOC_OWNER_LISTS.includes(op.table_name)) throw new Error(`sync: جدول مالك المستند غير صالح (${op.table_name})`);
    const payload = op.op === 'doc'
      ? validateDocMeta(op.payload || {})
      : { doc_id: String((op.payload || {}).doc_id || ''), sha256: (op.payload || {}).sha256 || null };
    if (op.op === 'doc-delete' && !payload.doc_id) throw new Error('sync: حذف مستند بلا doc_id');
    return {
      op_id: op.op_id, device_id: op.device_id, op: op.op,
      table_name: op.table_name, row_id: op.row_id,
      base_version: 0, new_version: 1, payload, base: null,
      created_at_ms: op.created_at_ms || 0,
    };
  }
  if (!SYNC_DATA_KEYS[op.table_name]) throw new Error(`sync: الجدول ${op.table_name} لا يُزامَن عبر aman-sync`);
  const payload = mirrorRowToJson(op.table_name, op.payload || {});
  payload.version = op.new_version;
  if (op.op === 'delete') {
    const d = op.payload && op.payload.deleted_at;
    if (d !== null && d !== undefined) payload.deleted_at = d;
  }
  let base = null;
  if (op.base_payload) base = mirrorRowToJson(op.table_name, op.base_payload);
  return {
    op_id: op.op_id,
    device_id: op.device_id,
    op: op.op,
    table_name: op.table_name,
    row_id: op.row_id,
    base_version: op.base_version,
    new_version: op.new_version,
    payload,
    base,
    created_at_ms: op.created_at_ms || 0,
  };
}

// ---------- تطبيق الدفعة على الخادم (مرجع aman-sync) ----------
// الدالة النقية التي تُطابقها دالة Edge Function aman-sync حرفياً
// (نفس المدخلات = نفس المخرجات): تأخذ نسخة من workspace.data
// وطلب {device_id, ops, log, last_seq}، وتعيد {data, publicData,
// acked, conflicts, rejected, remote_ops, seq}.
//   - data: البيانات بعد التطبيق (بما فيها _sync — مخزن الخادم).
//   - publicData: نسخة بلا _sync — ما يعود للعميل في الرد.
//   - _sync: {seq, applied:[op_id...], log:[...], versions:{key:v}}
//     يعيش داخل الصف نفسه، فيُكتب معه في PATCH واحد محروس
//     (ذرية التطبيق + السجل + عدم التكرار).
//   - الإصدار يعيش على الصف نفسه (row.version؛ والغائب = 1 لصفوف
//     ما قبل v8)؛ وversions يحفظ إصدارات الصفوف المحذوفة فقط (لأن
//     الصف نفسه يختفي من data عند الحذف).
//   - السجل (log) اتحاد مزال التكرار كما في v7 (§4.4 قاعدة 5) —
//     يصل سجل العميل مع كل طلب ويعود مدمجاً في data.
//   - التعارض يُحسم هنا بقواعد §4.4 (resolveConflict)؛ والفائز
//     يُطبَّق فوراً، والخاسرة تعود في conflicts لتُحفظ في
//     sync_conflicts؛ والمراجعة (review/delete-conflict) لا يُطبَّق
//     فيها شيء ولا تُؤكَّد العملية (تبقى sent).
function parsePositionalId(rowId, marker) {
  const s = String(rowId ?? '');
  const i = s.lastIndexOf(marker);
  if (i < 0) return null;
  const n = Number(s.slice(i + marker.length));
  if (!Number.isInteger(n) || n < 0) return null;
  return { parent: s.slice(0, i), index: n };
}
function unionLog(serverLog, clientLog) {
  const z = new Map();
  for (const x of [...(serverLog || []), ...(clientLog || [])]) {
    if (!x || typeof x !== 'object') continue;
    z.set(`${x.t}|${x.a}|${x.d}`, x);
  }
  return [...z.values()].sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, SYNC_LOG_CAP);
}
const ROW_IGNORED = new Set([...META_KEYS, 'deleted_at', 'moves', 'rows', 'docs']);
function rowsEqualContent(a, b) {
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (ROW_IGNORED.has(k)) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
  }
  return true;
}
// موضع الصف في data للكتابة: {ok, list, index, row, table, rowId}.
// للمجموعات المتداخلة يُستدل على الأب من الحمولة (employee_id/run_id)
// أو من row_id الموضعي (runId:r3). الأب الغائب = {ok:false}.
function locateForWrite(data, table, rowId, payload) {
  const m = SYNC_DATA_KEYS[table];
  if (!m) return { ok: false, error: `جدول غير معروف (${table})` };
  if (m.kind === 'array') {
    const list = Array.isArray(data[m.key]) ? data[m.key] : (data[m.key] = []);
    const index = list.findIndex((r) => r && r.id === rowId);
    return { ok: true, list, index, row: index >= 0 ? list[index] : null, table, rowId };
  }
  if (m.kind === 'moves') {
    const pos = parsePositionalId(rowId, ':m');
    const empId = (payload && payload.employee_id) || (pos ? pos.parent : null);
    const emp = (data.emps || []).find((e) => e && e.id === empId);
    if (!emp) return { ok: false, error: 'الموظف الأب غير موجود على الخادم' };
    if (!Array.isArray(emp.moves)) emp.moves = [];
    let index = emp.moves.findIndex((x) => x && x.id === rowId);
    if (index < 0 && pos && pos.index < emp.moves.length) index = pos.index;
    return { ok: true, list: emp.moves, index, row: index >= 0 ? emp.moves[index] : null, table, rowId, parent: emp };
  }
  // payitems
  const pos = parsePositionalId(rowId, ':r');
  const runId = (payload && payload.run_id) || (pos ? pos.parent : null);
  const run = (data.pay || []).find((b) => b && b.id === runId);
  if (!run) return { ok: false, error: 'الكشف غير موجود على الخادم' };
  if (!Array.isArray(run.rows)) run.rows = [];
  const index = pos && pos.index < run.rows.length ? pos.index : -1;
  return { ok: true, list: run.rows, index, row: index >= 0 ? run.rows[index] : null, table, rowId, parent: run };
}
function storeNested(row) {
  // ما يُخزَّن داخل الأب بلا معرّفات التوجيه (ليست من شكل S).
  const out = { ...row };
  delete out.run_id;
  delete out.employee_id;
  return out;
}
function serverVersionOf(data, loc) {
  if (loc.row) {
    const v = loc.row.version;
    return Number.isInteger(v) && v >= 1 ? v : 1;
  }
  const tv = data._sync.versions[`${loc.table}:${loc.rowId}`];
  return Number.isInteger(tv) && tv >= 1 ? tv : 0;
}
export function applySyncBatch(dataIn, req, opts = {}) {
  const data = JSON.parse(JSON.stringify(dataIn || {}));
  const deviceId = req.device_id || '';
  const lastSeq = Number(req.last_seq) || 0;
  const sync = data._sync && typeof data._sync === 'object' ? data._sync : {};
  sync.seq = Number.isInteger(sync.seq) ? sync.seq : 0;
  sync.applied = Array.isArray(sync.applied) ? sync.applied : [];
  sync.log = Array.isArray(sync.log) ? sync.log : [];
  sync.versions = sync.versions && typeof sync.versions === 'object' ? sync.versions : {};
  data._sync = sync;
  const appliedSet = new Set(sync.applied);
  const acked = [];
  const conflicts = [];
  const rejected = [];
  let mutated = false;
  const noteApplied = (op) => {
    if (!appliedSet.has(op.op_id)) { appliedSet.add(op.op_id); sync.applied.push(op.op_id); }
    if (sync.applied.length > SYNC_APPLIED_CAP) sync.applied.splice(0, sync.applied.length - SYNC_APPLIED_CAP);
  };
  const noteLog = (op, row) => {
    sync.log.push({
      op_id: op.op_id, device_id: op.device_id, op: op.op,
      table_name: op.table_name, row_id: op.row_id,
      base_version: op.base_version, new_version: row ? (row.version || op.new_version) : op.new_version,
      payload: row ? JSON.parse(JSON.stringify(row)) : null,
      seq: sync.seq + 1,
    });
    if (sync.log.length > SYNC_SERVER_LOG_CAP) sync.log.splice(0, sync.log.length - SYNC_SERVER_LOG_CAP);
  };
  const conflictRec = (op, serverVersion, serverPayload, outcome, applied) => ({
    op_id: op.op_id, table_name: op.table_name, row_id: op.row_id,
    base_version: op.base_version, local_version: op.new_version,
    server_version: serverVersion, local_payload: op.payload,
    server_payload: serverPayload, outcome, applied,
  });
  // السجل اتحاد مزال التكرار كما في v7 (§4.4 قاعدة 5).
  const mergedLog = unionLog(data.log, req.log);
  if (JSON.stringify(mergedLog) !== JSON.stringify(data.log || [])) {
    data.log = mergedLog;
    mutated = true;
  }
  const ops = Array.isArray(req.ops) ? req.ops : [];
  for (const op of ops) {
    if (!op || typeof op !== 'object' || !op.op_id || !op.table_name || !op.row_id || !SYNC_DATA_KEYS[op.table_name]) {
      rejected.push({ op_id: op && op.op_id ? String(op.op_id) : '', error: 'عملية غير صالحة (جدول/معرّف)' });
      continue;
    }
    // عمليات المستندات (§4.5 — الخطوة 4-2): بلا قفل version (ليس لها
    // صف مرآة) — عدم التكرار بمعرّف العملية أولاً، ثم مطابقة المحتوى
    // بالمعرّف والبصمة؛ والبيانات الوصفية وحدها هي التي تُطبَّق هنا،
    // والثنائية تُرفع/تُنزَّل منفصلة عبر المخزن (الغراء).
    if (op.op === 'doc' || op.op === 'doc-delete') {
      if (appliedSet.has(op.op_id)) { acked.push(op.op_id); continue; }
      if (!DOC_OWNER_LISTS.includes(op.table_name)) {
        rejected.push({ op_id: op.op_id, error: `جدول مالك مستند غير صالح (${op.table_name})` });
        continue;
      }
      const ownerKey = DOC_OWNER_TABLES[op.table_name];
      const ownerList = Array.isArray(data[ownerKey]) ? data[ownerKey] : [];
      const owner = ownerList.find((r) => r && r.id === op.row_id) || null;
      if (op.op === 'doc') {
        let meta;
        try { meta = validateDocMeta(op.payload || {}); } catch (e) {
          rejected.push({ op_id: op.op_id, error: String((e && e.message) || e) });
          continue;
        }
        if (!owner) {
          // المالك غائب (حُذف؟ أو عمليته في دفعة لاحقة): لا فقد صامت —
          // تعارض مراجعة بلا تطبيق، والعملية تبقى sent حتى يُحسم.
          conflicts.push(conflictRec(op, 0, null, 'review', false));
          continue;
        }
        if (!Array.isArray(owner.docs)) owner.docs = [];
        const ix = owner.docs.findIndex((d) => d && d.id === meta.id);
        if (ix >= 0 && owner.docs[ix].sha256 === meta.sha256) {
          // مطابقة بالمعرّف والبصمة: طُبّقت من قبل (سقط op_id من ذاكرة
          // عدم التكرار) — تُؤكَّد بلا إعادة تطبيق.
          noteApplied(op);
          acked.push(op.op_id);
          continue;
        }
        if (ix >= 0) owner.docs[ix] = { ...meta };
        else owner.docs.push({ ...meta });
        noteApplied(op); noteLog(op, { ...meta });
        acked.push(op.op_id); mutated = true;
        continue;
      }
      // doc-delete: حذف البيانات الوصفية فقط؛ والثنائية في المخزن لا
      // تُمس هنا (الحذف الفعلي بعد تأكيد المزامنة — تنظيف الغراء).
      const docId = op.payload && op.payload.doc_id ? String(op.payload.doc_id) : '';
      if (!docId) {
        rejected.push({ op_id: op.op_id, error: 'حذف مستند بلا doc_id' });
        continue;
      }
      if (!owner || !Array.isArray(owner.docs) || !owner.docs.some((d) => d && d.id === docId)) {
        noteApplied(op);
        acked.push(op.op_id);
        continue;
      }
      owner.docs = owner.docs.filter((d) => d && d.id !== docId);
      noteApplied(op); noteLog(op, { doc_id: docId, sha256: (op.payload && op.payload.sha256) || null });
      acked.push(op.op_id); mutated = true;
      continue;
    }
    if (!['insert', 'update', 'delete'].includes(op.op)) {
      rejected.push({ op_id: op.op_id, error: `عملية ${op.op} غير مدعومة` });
      continue;
    }
    const key = `${op.table_name}:${op.row_id}`;
    const loc = locateForWrite(data, op.table_name, op.row_id, op.payload);
    if (!loc.ok) {
      rejected.push({ op_id: op.op_id, error: loc.error });
      continue;
    }
    // عدم التكرار: معرّف مطبَّق من قبل.
    if (appliedSet.has(op.op_id)) { acked.push(op.op_id); continue; }
    const serverRow = loc.row;
    const serverVersion = serverVersionOf(data, loc);
    // احتياطي المحتوى: نافذة applied سقط منها المعرف لكن الصف نفسه
    // مطابق للحمولة بالإصدار نفسه — طُبّقت من قبل (لا إعادة تطبيق).
    if (serverRow && serverVersion === op.new_version && rowsEqualContent(serverRow, op.payload)) {
      noteApplied(op);
      acked.push(op.op_id);
      continue;
    }
    // احتياطي المحتوى للحذف: الصف غائب لكن إصدار حذفه يطابق إصدار
    // العملية وآخر حمولة مسجلة له مطابقة — يُؤكَّد بلا إعادة تطبيق
    // (وإلا صار كل حذف معاد إرساله بعد سقوط المعرف تعارض دمج زائفاً).
    if (!serverRow && op.op === 'delete' && serverVersion === op.new_version) {
      const last = [...sync.log].reverse().find((e) => e.table_name === op.table_name && e.row_id === op.row_id && e.payload);
      if (last && rowsEqualContent(last.payload, op.payload || {})) {
        noteApplied(op);
        acked.push(op.op_id);
        continue;
      }
    }
    const base = op.base || null;
    const local = op.payload || {};
    const storeRow = (row) => {
      const stored = SYNC_DATA_KEYS[op.table_name].kind === 'array' ? { ...row } : storeNested(row);
      if (loc.index >= 0) loc.list[loc.index] = stored;
      else loc.list.push(stored);
      // الصف حي الآن — إدخال حذفه القديم في _sync.versions لا يخصه.
      delete sync.versions[key];
    };
    const removeRow = () => {
      if (loc.index >= 0) loc.list.splice(loc.index, 1);
      sync.versions[key] = op.new_version;
    };
    // المسار السريع: إصدار الخادم == الأساس — بلا تعارض.
    if (serverVersion === op.base_version) {
      if (op.op === 'delete') {
        if (!serverRow) { noteApplied(op); acked.push(op.op_id); continue; }
        removeRow();
        noteApplied(op); noteLog(op, { ...local, version: op.new_version });
        acked.push(op.op_id); mutated = true;
        continue;
      }
      if (op.op === 'insert' && serverRow) {
        // إدراج على صف موجود بإصدار مطابق للأساس — لا يحدث (الأساس 0
        // والموجود ≥ 1)؛ يسقط للمسار المتعارض أدناه.
      } else {
        // update على موجود، أو insert على غائب.
        const next = serverRow ? { ...serverRow, ...local, version: op.new_version } : { ...local, version: op.new_version };
        delete next.deleted_at;
        storeRow(next);
        noteApplied(op); noteLog(op, next);
        acked.push(op.op_id); mutated = true;
        continue;
      }
    }
    // المسار المتعارض: الإصدار أحدث من الأساس.
    // الصف الغائب بعد حذف: الخادم هو آخر حمولة معروفة من سجله؛
    // وإن سقطت من السجل فلا أساس للحسم — مراجعة بلا تطبيق.
    let serverForConflict = serverRow;
    if (!serverRow && Number.isInteger(sync.versions[key])) {
      const last = [...sync.log].reverse().find((e) => e.table_name === op.table_name && e.row_id === op.row_id && e.payload);
      serverForConflict = last ? last.payload : null;
      if (!serverForConflict) {
        conflicts.push(conflictRec(op, serverVersion, null, 'review', false));
        continue;
      }
    }
    if (!serverRow && !Number.isInteger(sync.versions[key])) {
      // صف لم يره الخادم أبداً: تحديث على شبح — مراجعة لا رفض
      // صامت؛ وحذف الغائب أُكّد أعلاه (المسار السريع).
      if (op.op === 'update') {
        conflicts.push(conflictRec(op, 0, null, 'review', false));
        continue;
      }
    }
    const r = resolveConflict(base, local, serverForConflict);
    if (r.outcome === 'merged' || r.outcome === 'local-wins') {
      // دمج «حذف من الطرفين» صفه محذوف — يُطبَّق حذفاً لا إحياءً.
      if (r.row && r.row.deleted_at !== null && r.row.deleted_at !== undefined) {
        removeRow();
        sync.versions[key] = r.row.version || op.new_version;
        noteApplied(op); noteLog(op, r.row);
        acked.push(op.op_id);
        conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
        mutated = true;
      } else {
        const next = { ...r.row, version: r.row.version };
        delete next.deleted_at;
        storeRow(next);
        noteApplied(op); noteLog(op, next);
        acked.push(op.op_id);
        conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
        mutated = true;
      }
    } else if (r.outcome === 'delete-wins') {
      removeRow();
      sync.versions[key] = r.row.version || op.new_version;
      noteApplied(op); noteLog(op, r.row);
      acked.push(op.op_id);
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
      mutated = true;
    } else if (r.outcome === 'server-wins') {
      // الفائز مطبَّق أصلاً — العملية منتهية لكن التعارض يبقى
      // مفتوحاً للمراجعة البشرية (قد يختار الخاسرة بعملية جديدة).
      noteApplied(op);
      acked.push(op.op_id);
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
    } else {
      // review / delete-conflict: لا يُطبَّق شيء ولا تُؤكَّد العملية.
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, false));
    }
  }
  if (mutated) sync.seq += 1;
  const remoteOps = sync.log
    .filter((e) => e.seq > lastSeq && e.device_id !== deviceId)
    .slice(-SYNC_REMOTE_CAP);
  const publicData = JSON.parse(JSON.stringify(data));
  delete publicData._sync;
  return { data, publicData, acked, conflicts, rejected, remote_ops: remoteOps, seq: sync.seq };
}

// ---------- حسم التعارض من الواجهة (§4.4 قاعدة 2) ----------
// choice: {mode:'local'|'server'|'fields', fields:{field:'local'|'server'}}
// يعيد الصف المختار بشكل JSON (بلا مجموعات متداخلة — كما في السلك).
// الاختيار نفسه عملية Outbox جديدة: يطبَّق الصف على S ثم save()
// فيسجّل mergeGroup العملية تلقائياً (لا تُبنى العملية هنا).
export function buildResolution(conflict, choice) {
  const local = conflict.local_payload || {};
  const server = conflict.server_payload || {};
  if (choice.mode === 'local') return JSON.parse(JSON.stringify(local));
  if (choice.mode === 'server') return JSON.parse(JSON.stringify(server));
  if (choice.mode === 'fields') {
    const out = JSON.parse(JSON.stringify(server));
    for (const [f, side] of Object.entries(choice.fields || {})) {
      if (side === 'local') out[f] = local[f];
      else if (side === 'server') out[f] = server[f];
    }
    return out;
  }
  throw new Error('sync: اختيار غير معروف لحسم التعارض');
}
// يجد صفاً في مخزن S (شكل JSON) بجدول مرآة ومعرّف صف.
// hint: الصف نفسه (يحمل employee_id/run_id للأب عند الحاجة).
// يعيد {list, index, row} أو {list:null, index:-1, row:null}.
export function findRowInStore(S, table, rowId, hint) {
  const m = SYNC_DATA_KEYS[table];
  if (!m || !S) return { list: null, index: -1, row: null };
  if (m.kind === 'array') {
    const list = S[m.key] || [];
    const index = list.findIndex((r) => r && r.id === rowId);
    return { list, index, row: index >= 0 ? list[index] : null };
  }
  if (m.kind === 'moves') {
    const pos = parsePositionalId(rowId, ':m');
    const empId = (hint && hint.employee_id) || (pos ? pos.parent : null);
    const emps = S.emps || [];
    const emp = emps.find((e) => e && e.id === empId)
      || emps.find((e) => (e.moves || []).some((x) => x && x.id === rowId));
    if (!emp) return { list: null, index: -1, row: null };
    const list = emp.moves || [];
    let index = list.findIndex((x) => x && x.id === rowId);
    if (index < 0 && pos && pos.index < list.length) index = pos.index;
    return { list, index, row: index >= 0 ? list[index] : null, parent: emp };
  }
  const pos = parsePositionalId(rowId, ':r');
  const runId = (hint && hint.run_id) || (pos ? pos.parent : null);
  const run = (S.pay || []).find((b) => b && b.id === runId);
  if (!run) return { list: null, index: -1, row: null };
  const list = run.rows || [];
  const index = pos && pos.index < list.length ? pos.index : -1;
  return { list, index, row: index >= 0 ? list[index] : null, parent: run };
}
// يطبّق الصف المحسوم على مخزن S: استبدال/إضافة، أو حذف إن حمل
// deleted_at. يعيد true إن تغيّر شيء.
export function applyResolvedRow(S, table, rowId, row) {
  if (!S || !row || typeof row !== 'object') return false;
  const stored = { ...row };
  delete stored.run_id;
  delete stored.employee_id;
  if (stored.deleted_at !== null && stored.deleted_at !== undefined) {
    const found = findRowInStore(S, table, rowId, row);
    if (!found || !found.list || found.index < 0) return false;
    found.list.splice(found.index, 1);
    return true;
  }
  const found = findRowInStore(S, table, rowId, row);
  if (!found || !found.list) return false;
  // الصف المحسوم بشكل السلك (بلا مجموعات متداخلة) — الحركات وصفوف
  // الكشوف ليست جزءاً من التعارض فتبقى كما هي في الصف الحالي؛ وإلا
  // فاستبدال الصف يمحوها فيُسجَّل حذف وهمي لها عند الحفظة التالية.
  if (found.row) {
    if (!('moves' in stored) && Array.isArray(found.row.moves)) stored.moves = found.row.moves;
    if (!('rows' in stored) && Array.isArray(found.row.rows)) stored.rows = found.row.rows;
  }
  if (found.index >= 0) found.list[found.index] = JSON.parse(JSON.stringify(stored));
  else found.list.push(JSON.parse(JSON.stringify(stored)));
  return true;
}

// هل الصف الحالي مطابق لأحد طرفي التعارض (على حقول الحمولة فقط)؟
// يعيد 'local' أو 'server' أو null (عُدّل بعد التعارض — يُرفض الحسم
// حتى لا يمحو الحسم تعديلاً أحدث لم يره صاحب القرار).
export function conflictCurrentSide(conflict, currentRow) {
  const local = conflict.local_payload || {};
  const server = conflict.server_payload || {};
  const isDel = (p) => !!p && p.deleted_at !== null && p.deleted_at !== undefined;
  const fieldsMatch = (payload) => {
    if (!currentRow) return isDel(payload);
    if (isDel(payload)) return false;
    const keys = Object.keys(payload).filter((k) => !META_KEYS.includes(k) && k !== 'deleted_at' && k !== 'moves' && k !== 'rows' && k !== 'docs');
    return keys.every((k) => JSON.stringify(currentRow[k]) === JSON.stringify(payload[k]));
  };
  if (fieldsMatch(local)) return 'local';
  if (fieldsMatch(server)) return 'server';
  return null;
}

// ---------- مشغّل إعادة التشغيل (replay — §4.3) ----------
// يأخذ العمليات المعلقة بالترتيب (rowid) ويرسلها دفعة واحدة (حتى 50)
// إلى send(request) — دالة غير متزامنة يمرّرها المتصل (في 4-1: مرسِل
// aman-sync؛ وفي الاختبارات: خادم محاكى). الطلب الكامل:
//   {device_id, ops:[عملية سلك ...], log:[سجل العميل], last_seq}
// والرد المتوقع:
//   { acked: [op_id...], conflicts: [{table_name, row_id, ...,
//     outcome, applied}], rejected: [{op_id, error}],
//     remote_ops: [...], data, updated_at, seq }
// العمليات تُحوَّل إلى شكل السلك (mirrorRowToJson) قبل الإرسال؛
// وعملية يفشل تحويلها تُرفَض محلياً (failed) بلا إرسال.
// العمليات المؤكدة تُعلَّم acked؛ والمتعارضة التي حسمها الخادم
// (applied=true: دمج/فائز) تُعلَّم acked أيضاً مع بقاء سجل التعارض
// مفتوحاً للمراجعة البشرية؛ والمتعارضة بلا حسم (review — applied
// false) تبقى sent بانتظار حسم بشري؛ والمرفوضة من الخادم نفسه (لا من
// الشبكة) تُعلَّم failed وتبقى حتى تُحل أو تُلغى يدوياً؛ أما فشل
// الإرسال نفسه (send ترمي) فالعمليات تعود pending وتُعاد (§4.3).
// بلا send يُعاد {reason:'no-sender'} بلا أي لمس للطابور.
// requestMeta: {log, lastSeq} (أو دالة تعيدهما) — سجل العميل وآخر
// seq مسحوب؛ وonResponse(res): تُستدعى (وتُنتظَر) بعد معالجة الرد
// لتطبيق البيانات المسحوبة (applyData في التطبيق).
// pullWhenEmpty: إرسال طلب سحب بلا عمليات معلقة (كيف يتعلم الجهاز
// تغييرات الآخر وهو ساكن) — افتراضياً false (سلوك 4-0).
export function createReplay(opts = {}) {
  const { outbox, send } = opts;
  if (!outbox) throw new Error('createReplay: يلزم outbox (createOutbox)');
  const batchSize = opts.batchSize || SYNC_BATCH_SIZE;
  const pullWhenEmpty = !!opts.pullWhenEmpty;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
  const onConflict = typeof opts.onConflict === 'function' ? opts.onConflict : null;
  const onResponse = typeof opts.onResponse === 'function' ? opts.onResponse : null;
  const requestMeta = () => {
    const m = typeof opts.requestMeta === 'function' ? opts.requestMeta() : (opts.requestMeta || {});
    return { log: Array.isArray(m.log) ? m.log : [], lastSeq: Number(m.lastSeq) || 0 };
  };
  async function replayOnce() {
    const pending = outbox.listPending(batchSize);
    if (!pending.length && !pullWhenEmpty) return { ok: true, sent: 0, acked: 0, conflicts: 0 };
    if (typeof send !== 'function') return { ok: false, reason: 'no-sender', pending: pending.length };
    const ids = pending.map((o) => o.op_id);
    const wireOps = [];
    const rejectedLocal = [];
    for (const op of pending) {
      try {
        wireOps.push(wireOp(op));
      } catch (e) {
        rejectedLocal.push({ op_id: op.op_id, error: String((e && e.message) || e) });
      }
    }
    // فشل التحويل يُعلَّم failed فوراً (بلا إرسال) ولا يدخل الدفعة.
    for (const r of rejectedLocal) outbox.markFailed(r.op_id, r.error);
    const sendIds = ids.filter((id) => !rejectedLocal.some((r) => r.op_id === id));
    if (sendIds.length) outbox.markSent(sendIds);
    const meta = requestMeta();
    const request = { device_id: outbox.deviceId, ops: wireOps, log: meta.log, last_seq: meta.lastSeq };
    let res;
    try {
      res = await send(request);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (sendIds.length) outbox.markPending(sendIds, msg);
      return { ok: false, error: msg, failed: sendIds.length, pending: pending.length };
    }
    const acked = (res && res.acked) || [];
    if (acked.length) outbox.markAcked(acked);
    const rejected = (res && res.rejected) || [];
    for (const r of rejected) outbox.markFailed(r.op_id, r.error || 'مرفوضة من الخادم');
    // تطبيق البيانات المسحوبة أولاً — قبل تسجيل التعارضات — لأن
    // onResponse يستبدل المخزن بالبيانات الواردة، وحدث «تعارض مزامنة»
    // الذي يسجّله onConflict في السجل يجب أن يقع في المخزن الجديد
    // لا أن يمحوه الاستبدال.
    let pulled = 0;
    if (onResponse) {
      try {
        await onResponse(res || {});
      } catch (e) {
        // تطبيق البيانات المسحوبة فشل — العمليات المؤكدة مؤكدة،
        // والسحب يُعاد في المزامنة التالية (لا يُسقط الدفعة).
        onEvent({ type: 'sync-pull-failed', error: String((e && e.message) || e) });
      }
    }
    if (res && Array.isArray(res.remote_ops)) pulled = res.remote_ops.length;
    const conflicts = (res && res.conflicts) || [];
    for (const c of conflicts) {
      const rec = outbox.recordConflict({ ...c, created_at_ms: c.created_at_ms || now() });
      if (onConflict) onConflict(rec, c);
      onEvent({ type: 'sync-conflict', table: rec.table_name, row: rec.row_id, id: rec.id });
    }
    return { ok: true, sent: pending.length, acked: acked.length, conflicts: conflicts.length, rejected: rejected.length + rejectedLocal.length, pulled, serverSeq: (res && res.seq) || null };
  }
  function prune() {
    return outbox.pruneAcked(now() - SYNC_RETENTION_MS);
  }
  return { replayOnce, prune };
}
