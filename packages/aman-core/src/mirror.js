// محرك المرآة العلائقية — الموجة 2ب (DataService + الكتابة المزدوجة).
// نقي: يستقبل كائن sql.js (SQL) ونص الهجرات كمعاملات — بلا Node وبلا DOM.
// القواعد (من مسودة §4/§5/§6):
//   - JSON أولاً دائماً: المرآة تقرأ S بعد كتابته؛ وفشلها لا يُسقط الحفظة
//     ولا يجعل SQLite أحدث من JSON أبدًا (القاعدة الذهبية).
//   - معاملة SQLite واحدة لكل حفظة (صفوف + تدقيق مجمَّع + app_meta).
//   - هاش لكل مجموعة: المتغيرة فقط تُعاد كتابتها (على نمط datastore.js).
//   - insurance_rules تُدار كصفوف مؤرخة (إغلاق + فتح) لا إعادة كتابة.
//   - audit_log ملحق فقط: يُلحق المجمَّع، ولا يُعاد كتابته أبدًا.
//   - التراجع L1: disable() يوقف المرآة ويبقي JSON وحده مصدر الحقيقة.
// انحراف موثق عن المسودة §5.2 — سُحب بعد اختبار الحزمة الذهبية:
// المسودة تطلب PRAGMA foreign_keys=ON أثناء الكتابة؛ والكود الأصلي
// حاول FK=OFF داخل المعاملة، لكن SQLite يتجاهل PRAGMA داخل المعاملة
// تمامًا (no-op) فكانت الكتابة بـ FK=ON طوال الوقت. التصويب: الكتابة
// بـ FK=ON كما في المسودة حرفيًا، والحذف في الترحيل بترتيب عكسي
// (الأبناء قبل الآباء)؛ والمراجع المعلقة تظهر كانحراف (فشل المرآة)
// وتُسجَّل في app_meta + S.log، بلا تصحيح صامت. فحص
// foreign_key_check بعد الكتابة شبكة أمان إضافية.
import { toRows, verify, verifyLive as convertVerifyLive, convertLog } from './convert.js';
import { verifyAuditChain } from './audit.js';
import { ruleFromCfg } from './rules.js';

// مجموعات الصفوف في toRows — أسماؤها = أسماء الجداول.
export const MIRROR_GROUPS = [
  'companies', 'employees', 'employee_moves', 'entry_requests',
  'payroll_runs', 'payroll_items', 'tasks', 'vehicles', 'insurance_rules', 'users',
];
// ترتيب الإدخال يحترم المفاتيح الخارجية (الآباء قبل الأبناء).
const INSERT_ORDER = [
  'companies', 'employees', 'employee_moves', 'entry_requests',
  'payroll_runs', 'payroll_items', 'tasks', 'vehicles', 'insurance_rules', 'users',
];
export const LATEST_MIGRATION_TAG = '0003';
// 3 انحرافات متتالية في نفس المجموعة توقف الخطاف تلقائيًا (§4.4).
export const DRIFT_LIMIT = 3;

const sortDeep = (v) => {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v !== null && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
  }
  return v;
};
// هاش قانوني لمجموعة صفوف: مرتبة بالمعرف، ومفاتيح مرتبة أبجديًا.
export function canonicalRowsHash(rows, hashFn) {
  const sorted = [...(rows || [])].sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  return hashFn(JSON.stringify(sortDeep(sorted)));
}

function splitStatements(sqlText) {
  return String(sqlText || '')
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createMirror(opts = {}) {
  const { SQL, migrations = [], hashFn, now, onEvent } = opts;
  if (!SQL) throw new Error('createMirror: يلزم كائن sql.js (SQL)');
  if (typeof hashFn !== 'function') throw new Error('createMirror: يلزم hashFn (sha256Sync في المتصفح، node:crypto في الاختبار)');
  const stamp = typeof now === 'function' ? now : () => Date.now();
  const emit = typeof onEvent === 'function' ? onEvent : () => {};
  const device = opts.device || '';

  let db = null;
  let meta = new Map();
  let enabled = true;
  let opened = false;
  let lastAuditHash = 'GENESIS';
  let staged = []; // مدخلات تدقيق مجمَّعة (من lg) بانتظار معاملة الحفظ التالية
  let drift = { count: 0, lastAt: null, lastReason: '', lastGroup: '', consecutive: {} };

  // ---------- أدوات SQL ----------
  function execStatements(sqlText) {
    for (const st of splitStatements(sqlText)) db.exec(st);
  }
  function readMeta() {
    meta = new Map();
    try {
      const res = db.exec('SELECT key, value FROM app_meta');
      if (res.length) {
        for (const [k, v] of res[0].values) meta.set(k, v);
      }
    } catch { /* جدول app_meta غير موجود بعد — قبل أول هجرة */ }
    return meta;
  }
  function setMeta(k, v) {
    db.run('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, String(v)]);
    meta.set(k, String(v));
  }
  function getMeta(k) {
    return meta.has(k) ? meta.get(k) : null;
  }
  function insertRows(table, rows) {
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    const stmt = db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
    try {
      for (const row of rows) {
        stmt.bind(cols.map((c) => {
          const v = row[c];
          if (v === null || v === undefined) return null;
          if (typeof v === 'object') return JSON.stringify(v);
          return v;
        }));
        stmt.step();
        stmt.reset();
      }
    } finally {
      stmt.free();
    }
  }
  function readRows(table) {
    const res = db.exec(`SELECT * FROM "${table}"`);
    if (!res.length) return [];
    const { columns, values } = res[0];
    return values.map((vals) => {
      const row = {};
      columns.forEach((c, i) => { row[c] = vals[i]; });
      if (table === 'audit_log') {
        for (const k of ['before', 'after', 'meta']) {
          if (typeof row[k] === 'string' && row[k]) {
            try { row[k] = JSON.parse(row[k]); } catch { /* يبقى نصًا */ }
          }
        }
      }
      return row;
    });
  }
  function readAllRows() {
    const out = {};
    for (const g of MIRROR_GROUPS) out[g] = readRows(g);
    return out;
  }
  function fkViolations() {
    try {
      const res = db.exec('PRAGMA foreign_key_check');
      if (!res.length) return [];
      return res[0].values.map((v) => `${v[0]}.${v[2] ?? ''} ← صف مفقود في ${v[3] ?? ''}`);
    } catch {
      return [];
    }
  }
  function tx(fn) {
    db.exec('BEGIN');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* لا شيء */ }
      throw e;
    }
  }

  // ---------- فتح وتطبيق الهجرات (§5.2) ----------
  function applyMigrations(fromIdx) {
    // الهجرات كلها داخل معاملة واحدة: أي خطأ → ROLLBACK كامل، بلا مخطط نصف مطبَّق.
    tx(() => {
      db.exec('PRAGMA foreign_keys = OFF');
      try {
        for (let i = fromIdx; i < migrations.length; i++) execStatements(migrations[i].sql);
      } finally {
        db.exec('PRAGMA foreign_keys = ON');
      }
    });
    setMeta('schema_version', migrations[migrations.length - 1].tag);
  }
  function open(bytes) {
    db = bytes && bytes.length ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
    db.exec('PRAGMA foreign_keys = ON');
    readMeta();
    const current = getMeta('schema_version');
    if (current === null) {
      applyMigrations(0);
    } else {
      const idx = migrations.findIndex((m) => m.tag === current);
      if (idx === -1) {
        // إصدار مخطط مجهول (ملف من نسخة أحدث؟) — لا ننزّل الإصدار، ونوقف المرآة.
        enabled = false;
        emit({ type: 'schema_newer', version: current });
      } else if (idx < migrations.length - 1) {
        applyMigrations(idx + 1);
      }
    }
    readMeta();
    // ذيل سلسلة التدقيق من القاعدة (لاستئناف السلسلة بعد إعادة الفتح).
    try {
      const rows = readRows('audit_log');
      if (rows.length) lastAuditHash = rows[rows.length - 1].hash;
    } catch { /* جدول غير موجود بعد — قبل أول هجرة */ }
    opened = true;
    return { ok: true, schemaVersion: getMeta('schema_version'), enabled };
  }

  // ---------- القواعد المؤرخة (§3.4) ----------
  // toRows يولّد صف قاعدة واحدًا من cfg؛ لكن الجدول يحفظ التاريخ: إن
  // تغيّرت القيم يُغلق الصف المفتوح ويُفتح صف جديد في نفس المعاملة.
  function applyRulesGroup(seedRow, today) {
    const openRows = readRows('insurance_rules').filter((r) => r.effective_to === null || r.effective_to === undefined || r.effective_to === '');
    if (!openRows.length) {
      insertRows('insurance_rules', [seedRow]);
      return 'inserted';
    }
    const open = openRows[0];
    const same =
      open.min_piasters === seedRow.min_piasters &&
      open.max_piasters === seedRow.max_piasters &&
      open.emp_bp === seedRow.emp_bp &&
      open.er_bp === seedRow.er_bp;
    if (same) return 'unchanged';
    db.run('UPDATE insurance_rules SET effective_to = ?, version = version + 1 WHERE id = ?', [today, open.id]);
    const next = { ...seedRow, id: `seed-${stamp()}`, effective_from: today, created_at_ms: stamp() };
    insertRows('insurance_rules', [next]);
    return 'rotated';
  }

  // ---------- الدمج التدريجي (§4.3) ----------
  // لا DELETE + INSERT أبدًا: الصف الغائب عن S يُحذف ناعمًا (deleted_at)،
  // والصف المتغير يُحدَّث مكانه (version+1)، والجديد يُدرج. هذا هو
  // الحذف الناعم (E5) — وهو أيضًا ما يجعل إعادة استيراد كشف (Q5)
  // تحفظ التاريخ: impP يبدّل معرّف الكشف (uid جديد) عند كل رفع،
  // فالتشغيلة القديمة تُحذف ناعمًا وتُدرج الجديدة، بلا فقدان.
  function rowContentKey(row) {
    // updated_at_ms جزء من الحالة: stamp() في التطبيق لا يختم _u إلا
    // عند تغيّر المحتوى، فتضمّنه لا يولّد كتابة زائدة؛ وبدونه تبقى
    // المرآة قديمة بعد ختمٍ ويُسقط verifyLive المقارنة. version
    // وdeleted_at وcreated_at_ms محاسبة المرآة لا بيانات S.
    const { id, version, deleted_at, created_at_ms, ...rest } = row;
    return JSON.stringify(sortDeep(rest));
  }
  function upsertRow(table, row) {
    const cols = Object.keys(row);
    const sets = cols
      .filter((c) => c !== 'id' && c !== 'version' && c !== 'deleted_at')
      .map((c) => `"${c}"=excluded."${c}"`)
      .join(', ');
    const sql = `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${sets}, deleted_at=NULL, version=version+1`;
    db.run(sql, cols.map((c) => {
      const v = row[c];
      if (v === null || v === undefined) return null;
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    }));
  }
  function mergeGroup(table, newRows, nowMs) {
    const existing = readRows(table);
    const live = existing.filter((r) => r.deleted_at === null || r.deleted_at === undefined);
    const newById = new Map(newRows.map((r) => [r.id, r]));
    const liveById = new Map(live.map((r) => [r.id, r]));
    let upserted = 0;
    let softDeleted = 0;
    for (const row of newRows) {
      const old = liveById.get(row.id);
      if (!old || rowContentKey(old) !== rowContentKey(row)) {
        upsertRow(table, row);
        upserted += 1;
      }
    }
    for (const row of live) {
      if (!newById.has(row.id)) {
        db.run(`UPDATE "${table}" SET deleted_at = ?, version = version + 1 WHERE id = ?`, [nowMs, row.id]);
        softDeleted += 1;
      }
    }
    return { upserted, softDeleted };
  }
  function recordDrift(group, reason) {
    drift.count += 1;
    drift.lastAt = stamp();
    drift.lastReason = String(reason || '');
    drift.lastGroup = group;
    drift.consecutive[group] = (drift.consecutive[group] || 0) + 1;
    setMeta('drift', '1');
    setMeta('drift_last_at', String(drift.lastAt));
    setMeta('drift_last_reason', drift.lastReason);
    setMeta('drift_count', String(drift.count));
    emit({ type: 'drift', group, reason: drift.lastReason, count: drift.count });
    if (drift.consecutive[group] >= DRIFT_LIMIT) {
      enabled = false;
      emit({ type: 'auto-disabled', group, reason: drift.lastReason });
    }
  }
  function clearDrift() {
    drift = { count: 0, lastAt: null, lastReason: '', lastGroup: '', consecutive: {} };
    setMeta('drift', '0');
  }

  function stageAudit(entry) {
    // يُبنى المدخل الكامل مع رابط السلسلة هنا (في الذاكرة) ويُكتب في
    // القاعدة داخل معاملة mirrorSave التالية — فلا يُفقد حدث تدقيق أبدًا
    // ولا تُكسر ذرية الحفظة (§3.3). التجزئة وروابط السلسلة تُحسب في
    // mirrorSave (تحتاج ذيل القاعدة الحالي)، لا هنا.
    const full = { ...entry };
    staged.push(full);
    return full;
  }

  function mirrorSave(getStore, getUsers) {
    if (!enabled) return { ok: false, skipped: 'disabled' };
    if (!opened || !db) return { ok: false, skipped: 'not-open' };
    const S = typeof getStore === 'function' ? getStore() : getStore;
    const t0 = stamp();
    let rows;
    try {
      rows = toRows(S, { users: typeof getUsers === 'function' ? getUsers() : [] });
    } catch (e) {
      recordDrift('convert', `فشل التحويل: ${e.message || e}`);
      return { ok: false, error: String(e.message || e) };
    }
    // تجزئة مدخلات التدقيق المجمَّعة وربطها بسلسلة القاعدة — بنفس صيغة
    // audit.js (hashAuditEntry) حتى يتحقق منها verifyAuditChain لاحقًا.
    const auditToWrite = [];
    try {
      let prev = lastAuditHash;
      for (const e of staged) {
        const full = { ...e, hash_prev: prev };
        const { hash, ...rest } = full;
        void hash;
        full.hash = hashFn(`${prev}\n${JSON.stringify(sortDeep(rest))}`);
        prev = full.hash;
        auditToWrite.push(full);
      }
    } catch (e) {
      recordDrift('audit', `فشل تجزئة التدقيق: ${e.message || e}`);
      return { ok: false, error: String(e.message || e) };
    }
    // المجموعات المتغيرة فقط (بهاش المجموعات).
    const changed = [];
    const newHashes = {};
    for (const g of MIRROR_GROUPS) {
      if (g === 'insurance_rules') continue; // تُدار كصفوف مؤرخة أدناه
      const h = canonicalRowsHash(rows[g], hashFn);
      newHashes[g] = h;
      if (getMeta(`hash:${g}`) !== h) changed.push(g);
    }
    // القواعد: بلا هاش مجموعة (صفوف مؤرخة) — تُقارن قيم الصف المفتوح
    // مباشرةً؛ أي اختلاف يدخلها في changed فيديرها applyRulesGroup.
    // (تصحيح 2ب: النسخة الأولى أسقطت هذا الفحص فرجعت مبكرًا قبل
    // applyRulesGroup عند تغيير القواعد وحدها — كشفه wave2b W-2.4.)
    const ruleSeed = rows.insurance_rules && rows.insurance_rules[0];
    if (ruleSeed) {
      const openRows = readRows('insurance_rules').filter((r) => r.effective_to === null || r.effective_to === undefined || r.effective_to === '');
      const open = openRows[0];
      const same = open && open.min_piasters === ruleSeed.min_piasters && open.max_piasters === ruleSeed.max_piasters && open.emp_bp === ruleSeed.emp_bp && open.er_bp === ruleSeed.er_bp;
      if (!same) changed.push('insurance_rules');
    }
    if (!changed.length && !auditToWrite.length) {
      return { ok: true, changed: [], ms: stamp() - t0 };
    }
    const today = new Date(stamp()).toISOString().slice(0, 10);
    const nowMs = stamp();
    try {
      tx(() => {
        // FK مفعّلة دائمًا (PRAGMA داخل المعاملة بلا أثر)؛ والدمج
        // بترتيب التبعية (MIRROR_GROUPS: الآباء قبل الأبناء).
        for (const g of changed) {
          if (g === 'insurance_rules') continue; // تُدار كصفوف مؤرخة أدناه
          mergeGroup(g, rows[g], nowMs);
          setMeta(`hash:${g}`, newHashes[g]);
        }
        // القواعد المؤرخة: إغلاق + فتح، لا إعادة كتابة.
        const seedRow = rows.insurance_rules[0];
        if (seedRow) {
          const before = readRows('insurance_rules');
          const res = applyRulesGroup(seedRow, today);
          if (res !== 'unchanged') {
            const after = readRows('insurance_rules');
            setMeta('hash:insurance_rules', canonicalRowsHash(after, hashFn));
            if (!changed.includes('insurance_rules')) changed.push('insurance_rules');
          } else {
            setMeta('hash:insurance_rules', canonicalRowsHash(before, hashFn));
          }
        }
        if (auditToWrite.length) {
          insertRows('audit_log', auditToWrite);
          lastAuditHash = auditToWrite[auditToWrite.length - 1].hash;
        }
        setMeta('last_mirror_at', String(stamp()));
      });
    } catch (e) {
      recordDrift(changed[0] || 'mirror', `فشل المرآة: ${e.message || e}`);
      return { ok: false, error: String(e.message || e), changed };
    }
    staged = [];
    const fks = fkViolations();
    if (fks.length) emit({ type: 'fk', violations: fks });
    return { ok: true, changed, ms: stamp() - t0, fkViolations: fks };
  }

  // ---------- الترحيل الأولي (§6) ----------
  function backfill(getStore, getUsers) {
    if (!opened || !db) return { ok: false, error: 'المرآة غير مفتوحة' };
    const t0 = stamp();
    const S = typeof getStore === 'function' ? getStore() : getStore;
    let rows;
    try {
      rows = toRows(S, { users: typeof getUsers === 'function' ? getUsers() : [] });
    } catch (e) {
      return { ok: false, error: `فشل التحويل: ${e.message || e}` };
    }
    const logConv = convertLog(S.log || [], {
      hashFn,
      device,
      idFn: (() => { let n = 0; return () => `backfill-${++n}`; })(),
    });
    const counts = {};
    for (const [k, v] of Object.entries(rows)) counts[k] = v.length;
    counts.audit_log = logConv.rows.length;
    let verifyReport;
    let fkProblems = [];
    try {
      tx(() => {
        // FK مفعّلة دائمًا (PRAGMA داخل المعاملة بلا أثر — النسخة الأولى
        // حاولت OFF فكانت بلا أثر، وحذفت الآباء قبل الأبناء ففشلت إعادة
        // الترحيل بـ FOREIGN KEY constraint failed — كشفه wave2b W-5.3).
        // الحذف بترتيب عكسي (الأبناء قبل الآباء، وaudit_log أولًا لأنه
        // يشير إلى companies)، ثم الإدخال بترتيب التبعية.
        db.exec('DELETE FROM audit_log');
        for (const g of [...INSERT_ORDER].reverse()) db.exec(`DELETE FROM "${g}"`);
        for (const g of INSERT_ORDER) insertRows(g, rows[g]);
        insertRows('audit_log', logConv.rows);
        // verify داخل المعاملة نفسها (نفس الاتصال يرى البيانات غير المثبتة).
        verifyReport = verify(S, rows);
        if (!verifyReport.ok) throw new Error(`فشل التحقق: ${verifyReport.problems.slice(0, 5).join('؛ ')}`);
        const chain = verifyAuditChain(logConv.rows, hashFn);
        if (!chain.ok) throw new Error(`فشل سلسلة التدقيق: ${chain.problems.slice(0, 3).join('؛ ')}`);
        for (const g of MIRROR_GROUPS) setMeta(`hash:${g}`, canonicalRowsHash(rows[g], hashFn));
        setMeta('migrated_at', String(stamp()));
        setMeta('last_mirror_at', String(stamp()));
        setMeta('backfill_report', JSON.stringify({ counts, ms: stamp() - t0, problems: [] }));
        setMeta('audit_genesis', JSON.stringify(logConv.genesis));
        if (logConv.rows.length) lastAuditHash = logConv.rows[logConv.rows.length - 1].hash;
      });
    } catch (e) {
      recordDrift('backfill', String(e.message || e));
      return { ok: false, error: String(e.message || e), counts, problems: verifyReport ? verifyReport.problems : [] };
    }
    staged = [];
    fkProblems = fkViolations();
    const report = { counts, ms: stamp() - t0, problems: fkProblems, auditGenesis: logConv.genesis };
    setMeta('backfill_report', JSON.stringify(report));
    return { ok: true, ...report, verify: verifyReport };
  }

  // ---------- التحقق الحي (§4.4) ----------
  function verifyLive(getStore, getUsers) {
    if (!opened || !db) return { ok: false, error: 'المرآة غير مفتوحة' };
    const S = typeof getStore === 'function' ? getStore() : getStore;
    const rows = readAllRows();
    const rep = convertVerifyLive(S, rows);
    const problems = [...rep.problems];
    const auditRows = readRows('audit_log');
    const chain = verifyAuditChain(auditRows, hashFn);
    if (!chain.ok) problems.push(...chain.problems.slice(0, 5));
    let integrity = 'ok';
    try {
      const res = db.exec('PRAGMA integrity_check');
      integrity = res.length ? res[0].values[0][0] : 'ok';
      if (integrity !== 'ok') problems.push(`فحص سلامة القاعدة: ${integrity}`);
    } catch (e) {
      problems.push(`تعذر فحص السلامة: ${e.message || e}`);
    }
    const fks = fkViolations();
    if (fks.length) problems.push(...fks.slice(0, 5).map((v) => `مرجع معلق: ${v}`));
    const ok = problems.length === 0;
    if (ok) clearDrift();
    return { ok, counts: rep.counts, problems: problems.slice(0, 20), integrity };
  }

  // ---------- الديمومة والشفاء الذاتي (§4.5) ----------
  function exportBytes() {
    if (!db) return null;
    return db.export();
  }
  function importBytes(bytes) {
    if (!bytes || !bytes.length) return { ok: false, error: 'بايتات فارغة' };
    try { db.close(); } catch { /* لا شيء */ }
    db = new SQL.Database(new Uint8Array(bytes));
    db.exec('PRAGMA foreign_keys = ON');
    readMeta();
    try {
      const rows = readRows('audit_log');
      if (rows.length) lastAuditHash = rows[rows.length - 1].hash;
    } catch { /* لا شيء */ }
    return { ok: true, schemaVersion: getMeta('schema_version') };
  }
  // هل الملف أقدم من S؟ (طابع آخر مرآة أقدم من أحدث _u في البيانات) —
  // إن كان كذلك تُعاد المرآة من JSON تلقائيًا (الشفاء الذاتي).
  function needsRemirror(S) {
    const last = +(getMeta('last_mirror_at') || 0);
    if (!last) return true;
    let maxU = 0;
    const scan = (list) => {
      for (const x of list || []) {
        if (typeof x._u === 'number' && x._u > maxU) maxU = x._u;
      }
    };
    scan(S.emps);
    scan(S.companies);
    return maxU > last;
  }
  function status() {
    const counts = {};
    if (db) {
      for (const g of MIRROR_GROUPS) {
        try {
          const res = db.exec(`SELECT COUNT(*) FROM "${g}"`);
          counts[g] = res.length ? res[0].values[0][0] : 0;
        } catch { counts[g] = -1; }
      }
    }
    return {
      enabled,
      opened,
      schemaVersion: getMeta('schema_version'),
      migratedAt: +(getMeta('migrated_at') || 0),
      lastMirrorAt: +(getMeta('last_mirror_at') || 0),
      drift: { ...drift, consecutive: { ...drift.consecutive } },
      stagedAudit: staged.length,
      counts,
    };
  }
  function disable(reason) {
    enabled = false;
    emit({ type: 'disabled', reason: reason || '' });
    return { ok: true, enabled: false };
  }
  function enable() {
    enabled = true;
    emit({ type: 'enabled' });
    return { ok: true, enabled: true };
  }
  function close() {
    try { if (db) db.close(); } catch { /* لا شيء */ }
    db = null;
    opened = false;
  }

  return {
    open, mirrorSave, backfill, verifyLive, exportBytes, importBytes,
    needsRemirror, status, disable, enable, close, stageAudit,
    getMeta, readRows, readAllRows,
    get enabled() { return enabled; },
    get drift() { return { ...drift, consecutive: { ...drift.consecutive } }; },
    get stagedCount() { return staged.length; },
  };
}
