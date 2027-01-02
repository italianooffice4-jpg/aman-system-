// طبقة القراءة من الجديد — الموجة 2ج (§3).
// قارئ SQL متزامن فقط (sql.js متزامن بطبيعته؛ وnode:sqlite و
// @capacitor-community/sqlite غير متزامنين فلا يصلحان هنا).
// يأخذ getDb: () => Database (دالة لا قيمة — فخ المرجعية §2.5:
// importBytes يستبدل القاعدة، فيجب حلّها عند كل استدعاء).
// يعيد كائنات بشكل S نفسه (عبر fromRow) فتقارن مخرجاته مباشرة
// بمخرجات سطح القراءة القديم (DataService فوق S) في وضع الظل.
// الترتيب الافتراضي: byRecent (index.html:854) للقوائم، وrowid
// تصاعديًا (= ترتيب S) حيث يعرض التطبيق ترتيب الإدخال.
// ملاحظات تكافؤ موثقة:
//  - SQLite بلا ترتيب عربي (collation): الفرز النصي (الاسم/الكود/…)
//    يُطبَّق في JS بنفس مقارن localeCompare('ar', {numeric:true})
//    في EL() — فالتصفية فقط في SQL والفرز في JS.
//  - search_text قد يكون NULL لصفوف كُتبت قبل الترحيل: يُعامل ''.
//  - أرقام الملفات المثبَّتة (cfg.fz + e.fno) خارج المخطط — القارئ
//    يحسب الترقيم غير المثبَّت دائماً (EXC-FNO في fileno.js).
import {
  calc, stats, insIn, reconAll, cfOf, stateOf, hasProblem, inScope,
  ruleAt, ruleRowToCalc, DEFAULT_RULES, CFS, companyName, sheetLabel, monthEndIso,
} from './rules.js';
import {
  empFromRow, companyFromRow, requestFromRow, runFromRow, itemFromRow,
  vehicleFromRow, taskFromRow, ruleFromRow, auditFromRow, moveFromRow,
} from './convert.js';
import { createDx } from './dx.js';
import { fileNumberMap, cfRank, parseFileQuery } from './fileno.js';
import { searchWords, fts5MatchExpr, normalizeSearchText } from './normalize.js';

const daysBetween = (from, to) => Math.ceil((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 864e5);

// byRecent حرفياً من index.html:854 — الأحدث أولاً، ورباط التعادل
// عكسي (الأحدث إدخالاً أولاً). في SQL: ORDER BY
// COALESCE(updated_at_ms,0) DESC, rowid DESC.
// ترتيب S (الإدخال).
export const BY_RECENT_ORDER = 'COALESCE(updated_at_ms, 0) DESC, rowid DESC';
export const S_ORDER = 'rowid ASC';
// النسختان المقيّدتان بالاسم المستعار — لازمة في استعلامات JOIN مع
// جداول FTS5 (rowid غامض بلا قيد: الجدولان لهما rowid).
export const byRecentOrder = (alias) => `COALESCE(${alias}.updated_at_ms, 0) DESC, ${alias}.rowid DESC`;
export const sOrder = (alias) => `${alias}.rowid ASC`;

// ---------- أدوات sql.js ----------
function query(db, sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}
function queryOne(db, sql, params = []) {
  const rows = query(db, sql, params);
  return rows.length ? rows[0] : null;
}

// أعمدة الموظفين للقراءة (مسماة صراحةً — لا SELECT *).
export const EMP_COLS = [
  'id', 'code', 'name', 'job', 'company_id', 'insno', 'nid', 'start_date',
  'wage_piasters', 'status', 'end_date', 'req_in', 'req_in_date', 'req_out',
  'req_out_date', 'rtype', 'phone', 'nat', 'qual', 'ptype', 'addr_b',
  'addr_d', 'addr_g', 'addr_s', 'addr_v', 'sector', 'subcode', 'dep',
  'in_st', 'in_dt', 'in_note', 'out_st', 'out_dt', 'out_note', 'notes',
  'nid_exp', 'updated_at_ms',
].join(', ');
const REQ_COLS = 'id, name, code, job, hdate, cname, company_id, status, updated_at_ms';
const RUN_COLS = 'id, month, file_name, label, company_id, uploaded_at_ms, row_count';
const ITEM_COLS = 'id, run_id, nid, code, name, wage_piasters, ded_piasters';
const CAR_COLS = 'id, plate, type, model, color, owner, chassis, lic_no, lic_issue, licence_exp, insurance_exp, inspection_exp, office, notes, updated_at_ms';
const TASK_COLS = 'id, title, notes, due_date, time, priority, rem, rep, done, updated_at_ms';
const RULE_COLS = 'id, effective_from, effective_to, min_piasters, max_piasters, emp_bp, er_bp, note, created_at_ms';
const AUDIT_COLS = 'id, ts, actor_u, actor_name, actor_role, device, action, entity_type, entity_id, company_id, before, after, meta, result';

// جداول FTS5 الخمسة (§5.2).
export const FTS_TABLES = ['employees', 'companies', 'entry_requests', 'vehicles', 'tasks'];

export function fts5Available(db) {
  if (!db) return false;
  try {
    const r = queryOne(db, "SELECT sqlite_compileoption_used('ENABLE_FTS5') AS v");
    if (!r || !r.v) return false;
    const t = queryOne(
      db,
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('employees_fts','companies_fts','entry_requests_fts','vehicles_fts','tasks_fts')",
    );
    return (t?.n || 0) === FTS_TABLES.length;
  } catch {
    return false;
  }
}

// شرط بحث نصي على جدول: يعيد {join, where, params}.
// FTS5 (trigram) أولاً؛ وإن تعذّر (كلمة أقصر من 3 أحرف، أو لا FTS5)
// فمسار LIKE بـ AND-of-words مع تهريب % و_ و\.
// ملاحظة: hay() يطابق الاستعلام كاملاً كسلسلة واحدة؛ وAND-of-words
// مجموعة أعلى منه للاستعلامات متعددة الكلمات (C4 يسمح بـ ⊇) —
// ومتطابق معه للكلمة الواحدة.
export function searchCondition(table, alias, q, useFts) {
  if (!q) return { join: '', where: '', params: [] };
  const words = searchWords(q);
  if (!words.length) return { join: '', where: '', params: [] };
  if (useFts) {
    const expr = fts5MatchExpr(q);
    if (expr) {
      return {
        join: `JOIN ${table}_fts f ON f.rowid = ${alias}.rowid`,
        where: 'f.search_text MATCH ?',
        params: [expr],
      };
    }
  }
  const esc = (w) => w.replace(/[\\%_]/g, (c) => '\\' + c);
  return {
    join: '',
    where: words.map(() => `COALESCE(${alias}.search_text, '') LIKE ? ESCAPE '\\'`).join(' AND '),
    params: words.map((w) => `%${esc(w)}%`),
  };
}

// ترتيب tsort حرفياً من index.html:603.
const tsort = (a, b) => ((a.due || '9') + (a.time || '')).localeCompare((b.due || '9') + (b.time || ''));

export function createSqlReader(getDb, opts = {}) {
  const db = () => {
    const d = typeof getDb === 'function' ? getDb() : getDb;
    if (!d) throw new Error('createSqlReader: القاعدة غير مفتوحة بعد (المرآة لم تُفتح)');
    return d;
  };
  const today = typeof opts.today === 'function' ? opts.today : () => new Date().toISOString().slice(0, 10);

  // خريطة أرقام الملفات (غير مثبَّتة — EXC-FNO) من كل الموظفين
  // المرئيين: تُبنى مرة لكل استدعاء قائمة وتُستخدم لفلتر/فرز fno.
  function fileMap() {
    const rows = query(db(), 'SELECT id, company_id, start_date FROM employees WHERE deleted_at IS NULL');
    const emps = rows.map((r) => ({ id: r.id, cid: r.company_id ?? '', start: r.start_date ?? '' }));
    return fileNumberMap({ emps, cfg: {} });
  }

  // إلحاق التنقلات (moves) بقوائم الموظفين في استعلام واحد — فكائن
  // الموظف في S يحمل moves، والقائمة بدونه تُقارَن مختلفة في الظل
  // (C-5.3b). get() كان يفعلها لموظف واحد؛ هنا لكل القائمة دفعة واحدة.
  function attachMoves(list) {
    if (!list.length) return list;
    const ids = list.map((e) => e.id);
    const placeholders = ids.map(() => '?').join(',');
    const rows = query(
      db(),
      `SELECT id, employee_id, from_company_id, to_company_id, from_name, to_name, move_date, note, by_user, created_at_ms FROM employee_moves WHERE employee_id IN (${placeholders}) AND deleted_at IS NULL ORDER BY rowid ASC`,
      ids,
    );
    const byEmp = new Map();
    for (const r of rows) {
      const arr = byEmp.get(r.employee_id) || [];
      arr.push(moveFromRow(r));
      byEmp.set(r.employee_id, arr);
    }
    for (const e of list) {
      const m = byEmp.get(e.id);
      if (m) e.moves = m;
    }
    return list;
  }

  // القاعدة المؤرخة السارية في تاريخ ما (من القاعدة نفسها).
  function ruleRowAt(date) {
    const rows = query(db(), `SELECT ${RULE_COLS} FROM insurance_rules ORDER BY effective_from`);
    return ruleAt(rows.map(ruleFromRow), date);
  }
  function calcRulesAt(date) {
    return ruleRowToCalc(ruleRowAt(date));
  }

  // فرز قائمة موظفين (S-shaped) بمفاتيح EL() نفسها (index.html:281).
  function sortEmployees(list, sort, dir) {
    const d = dir === 0 ? 0 : dir || -1;
    if (sort === '_u' || !sort) {
      // byRecent — لكن القائمة هنا جاءت مرتبة SQL أصلاً؛ نعيد الفرز
      // في JS ليطابق byRecent حرفياً (رباط التعادل = ترتيب الإدخال).
      const withIdx = list.map((e, i) => [e, i]);
      withIdx.sort((p, q) => ((q[0]._u || 0) - (p[0]._u || 0)) || (q[1] - p[1]));
      const r = withIdx.map((x) => x[0]);
      return d < 0 ? r : r.reverse();
    }
    if (sort === 'fno') {
      const m = fileMap();
      const names = new Map(query(db(), 'SELECT id, name FROM companies').map((c) => [c.id, c.name ?? '']));
      const cn = (id) => names.get(id) || '—';
      list.sort((a, b) => cn(a.cid).localeCompare(cn(b.cid), 'ar') || (m.get(a.id) || 0) - (m.get(b.id) || 0));
      return d < 0 ? list.reverse() : list;
    }
    if (sort === 'cf') {
      list.sort((a, b) => cfRank(a) - cfRank(b));
      return d < 0 ? list.reverse() : list;
    }
    list.sort((a, b) => String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), 'ar', { numeric: true }) * d);
    return list;
  }

  const employees = {
    list(eopts = {}) {
      const d = db();
      const useFts = fts5Available(d);
      const fq = eopts.q ? parseFileQuery(eopts.q) : 0;
      // رقم مجرد يطابق رقم الملف أيضاً (الأدق أولاً) بجانب باقي الحقول — EL().
      const pn = !fq && eopts.q && /^\d+$/.test(normalizeSearchText(eopts.q)) ? +normalizeSearchText(eopts.q) : 0;
      const sc = !fq && eopts.q ? searchCondition('employees', 'e', eopts.q, useFts) : { join: '', where: '', params: [] };
      const where = ['e.deleted_at IS NULL'];
      const params = [];
      if (eopts.companyId) { where.push('e.company_id = ?'); params.push(eopts.companyId); }
      if (eopts.status) { where.push('e.status = ?'); params.push(eopts.status); }
      if (sc.where) { where.push(sc.where); params.push(...sc.params); }
      const needsJsSort = (eopts.sort && eopts.sort !== '_u') || !!pn;
      // فرز _u في SQL (ترحيل حقيقي LIMIT/OFFSET)؛ وغيره في JS.
      // مع JOIN (بحث FTS5) يُقيَّد الترتيب بالاسم المستعار (rowid غامض).
      // الموجة 2ج — إصلاح الظل: order:'store' يعيد ترتيب الإدخال
      // (rowid ASC) بدل byRecent — لأن dx.moData وreconAll يتبعان
      // ترتيب مصفوفة الموظفين المُدخلة لا الأحدث أولاً.
      const storeOrder = eopts.order === 'store';
      const order = sc.join
        ? needsJsSort ? sOrder('e') : byRecentOrder('e')
        : needsJsSort ? S_ORDER : (storeOrder ? S_ORDER : BY_RECENT_ORDER);
      let sql = `SELECT e.${EMP_COLS} FROM employees e ${sc.join} WHERE ${where.join(' AND ')} ORDER BY ${order}`;
      const page = Math.max(0, eopts.page || 0);
      const pageSize = eopts.pageSize || 0;
      if (!needsJsSort && pageSize > 0) {
        sql += ' LIMIT ? OFFSET ?';
        params.push(pageSize, page * pageSize);
      }
      let list = query(d, sql, params).map(empFromRow);
      // فلاتر JS (تحتاج كائن S): فلاتر XF2 حرفياً من index.html:203،
      // وحالة التأكيد cfOf (flt.k).
      if (eopts.xf === 'noins') list = list.filter((e) => e.status === 'active' && !e.insno);
      if (eopts.xf === 'low') {
        const min = calcRulesAt(today()).min;
        list = list.filter((e) => e.status === 'active' && (+e.wage || 0) < min);
      }
      if (eopts.xf === 'noout') list = list.filter((e) => e.status === 'resigned' && !e.reqOut);
      if (eopts.cfs) list = list.filter((e) => cfOf(e).st === eopts.cfs);
      if (fq) {
        const m = fileMap();
        list = list.filter((e) => m.get(e.id) === fq);
      }
      if (eopts.fileNo) {
        const m = fileMap();
        list = list.filter((e) => m.get(e.id) === +eopts.fileNo);
      }
      if (pn) {
        const m = fileMap();
        const seen = new Set(list.map((e) => e.id));
        const all = query(d, `SELECT ${EMP_COLS} FROM employees WHERE deleted_at IS NULL ORDER BY ${BY_RECENT_ORDER}`).map(empFromRow);
        let extra = all.filter((e) => m.get(e.id) === pn && !seen.has(e.id));
        if (eopts.companyId) extra = extra.filter((e) => e.cid === eopts.companyId);
        if (eopts.status) extra = extra.filter((e) => e.status === eopts.status);
        if (eopts.xf === 'noins') extra = extra.filter((e) => e.status === 'active' && !e.insno);
        if (eopts.xf === 'low') { const min = calcRulesAt(today()).min; extra = extra.filter((e) => e.status === 'active' && (+e.wage || 0) < min); }
        if (eopts.xf === 'noout') extra = extra.filter((e) => e.status === 'resigned' && !e.reqOut);
        if (eopts.cfs) extra = extra.filter((e) => cfOf(e).st === eopts.cfs);
        if (eopts.fileNo) extra = extra.filter((e) => m.get(e.id) === +eopts.fileNo);
        list = [...extra, ...list];
      }
      if (needsJsSort) {
        list = sortEmployees(list, eopts.sort, eopts.dir);
        if (pn) { const m = fileMap(); list = [...list.filter((e) => m.get(e.id) === pn), ...list.filter((e) => m.get(e.id) !== pn)]; }
        if (pageSize > 0) list = list.slice(page * pageSize, page * pageSize + pageSize);
      } else if (eopts.sort) {
        // _u صراحةً: SQL رتبها أصلاً؛ وdir الموجب يعكسها (EL).
        if ((eopts.dir || -1) > 0) list = list.reverse();
      }
      return attachMoves(list);
    },
    get(id) {
      const d = db();
      const row = queryOne(d, `SELECT ${EMP_COLS} FROM employees WHERE id = ? AND deleted_at IS NULL`, [id]);
      if (!row) return null;
      const e = empFromRow(row);
      const mvs = query(d, 'SELECT id, employee_id, from_company_id, to_company_id, from_name, to_name, move_date, note, by_user, created_at_ms FROM employee_moves WHERE employee_id = ? AND deleted_at IS NULL ORDER BY rowid ASC', [id]);
      if (mvs.length) e.moves = mvs.map(moveFromRow);
      return e;
    },
    count(eopts = {}) {
      const d = db();
      const where = ['deleted_at IS NULL'];
      const params = [];
      if (eopts.companyId) { where.push('company_id = ?'); params.push(eopts.companyId); }
      if (eopts.status) { where.push('status = ?'); params.push(eopts.status); }
      const r = queryOne(d, `SELECT COUNT(*) AS n FROM employees WHERE ${where.join(' AND ')}`, params);
      return r ? r.n : 0;
    },
    // إحصاءات SQL المجمعة (§3.2) — ضمن معيار القرش الواحد (C-2).
    stats(companyId) {
      const d = db();
      const rule = calcRulesAt(today());
      const minP = Math.round(rule.min * 100);
      const maxP = Math.round(rule.max * 100);
      const r = queryOne(
        d,
        `SELECT COUNT(*) AS n,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS act,
          SUM(CASE WHEN status = 'active' THEN MIN(MAX(COALESCE(wage_piasters, 0), ?), ?) ELSE 0 END) AS wP,
          SUM(CASE WHEN status = 'active' THEN ROUND((MIN(MAX(COALESCE(wage_piasters, 0), ?), ?) / 100.0) * 1.3 / 10) * 10 ELSE 0 END) AS tot
         FROM employees WHERE deleted_at IS NULL AND (? IS NULL OR company_id = ?)`,
        [minP, maxP, minP, maxP, companyId || null, companyId || null],
      );
      const n = r?.n || 0;
      const act = r?.act || 0;
      const wP = r?.wP || 0;
      // wP بالقروش؛ وa/b بالجنيه: a = wP × emp% ÷ 100 (قروش) ÷ 100.
      const w = wP / 100;
      const a = (wP * rule.emp) / 10000;
      const b = (wP * rule.er) / 10000;
      return { n, act, res: n - act, w, a, b, t: a + b, tot: r?.tot || 0 };
    },
    // stats() النواة فوق صفوف SQL (مرجع المقارنة في C-2).
    statsViaRows(companyId) {
      const rows = query(db(), `SELECT ${EMP_COLS} FROM employees WHERE deleted_at IS NULL ${companyId ? 'AND company_id = ?' : ''}`, companyId ? [companyId] : []);
      return stats(rows.map(empFromRow), companyId || undefined, calcRulesAt(today()));
    },
    calc(e) {
      return calc(e, calcRulesAt(today()));
    },
    confirm(e) { return cfOf(e); },
    stateOf(e, kind) { return stateOf(e, kind, CFS); },
    hasProblem(e, kind) { return hasProblem(e, kind, CFS); },
    inScope(e, kind) { return inScope(e, kind); },
    fileNo(id) {
      return fileMap().get(id) ?? null;
    },
  };

  const companies = {
    list() {
      const rows = query(db(), `SELECT id, name, no, sector, addr, updated_at_ms FROM companies WHERE deleted_at IS NULL ORDER BY ${BY_RECENT_ORDER}`);
      return rows.map(companyFromRow);
    },
    get(id) {
      const row = queryOne(db(), 'SELECT id, name, no, sector, addr, updated_at_ms FROM companies WHERE id = ? AND deleted_at IS NULL', [id]);
      return row ? companyFromRow(row) : null;
    },
    stats(cid) {
      return employees.stats(cid);
    },
  };

  const requests = {
    list(sopts = {}) {
      const d = db();
      const useFts = fts5Available(d);
      const sc = sopts.q ? searchCondition('entry_requests', 'q', sopts.q, useFts) : { join: '', where: '', params: [] };
      const where = ['q.deleted_at IS NULL'];
      const params = [];
      if (sopts.status) { where.push('q.status = ?'); params.push(sopts.status); }
      if (sopts.companyId) { where.push('q.company_id = ?'); params.push(sopts.companyId); }
      if (sc.where) { where.push(sc.where); params.push(...sc.params); }
      const order = sc.join ? byRecentOrder('q') : BY_RECENT_ORDER;
      const sql = `SELECT q.${REQ_COLS} FROM entry_requests q ${sc.join} WHERE ${where.join(' AND ')} ORDER BY ${order}`;
      let list = query(d, sql, params).map(requestFromRow);
      // فلتر الشركة باسمها — qc(q) حرفياً (index.html:310):
      // cname أولاً، وإلا اسم الشركة من cid.
      if (sopts.company) {
        const comps = query(d, 'SELECT id, name FROM companies WHERE deleted_at IS NULL').map(companyFromRow);
        const qc = (q) => q.cname || companyName(comps, q.cid);
        list = list.filter((q) => qc(q) === sopts.company);
      }
      return list;
    },
    get(id) {
      const row = queryOne(db(), `SELECT ${REQ_COLS} FROM entry_requests WHERE id = ? AND deleted_at IS NULL`, [id]);
      return row ? requestFromRow(row) : null;
    },
  };

  const payroll = {
    months() {
      const rows = query(db(), "SELECT DISTINCT month FROM payroll_runs WHERE deleted_at IS NULL ORDER BY month DESC");
      return rows.map((r) => r.month);
    },
    runs(month) {
      const where = ['deleted_at IS NULL'];
      const params = [];
      if (month) { where.push('month = ?'); params.push(month); }
      const rows = query(db(), `SELECT ${RUN_COLS} FROM payroll_runs WHERE ${where.join(' AND ')} ORDER BY ${S_ORDER}`, params);
      // صفوف خام لـ runFromRow — فـ items() نفسها تحوّل بـ itemFromRow،
      // والتحويل المزدوج كان يُسقط wage_piasters/ded_piasters (خطأ حقيقي
      // كشفته حزمة 2ج: ded=0 في المطابقة).
      return rows.map((b) => runFromRow(b, query(db(), `SELECT ${ITEM_COLS} FROM payroll_items WHERE run_id = ? AND deleted_at IS NULL ORDER BY ${S_ORDER}`, [b.id])));
    },
    items(runId, iopts = {}) {
      const page = Math.max(0, iopts.page || 0);
      const pageSize = iopts.pageSize || 0;
      let sql = `SELECT ${ITEM_COLS} FROM payroll_items WHERE run_id = ? AND deleted_at IS NULL ORDER BY ${S_ORDER}`;
      const params = [runId];
      if (pageSize > 0) {
        sql += ' LIMIT ? OFFSET ?';
        params.push(pageSize, page * pageSize);
      }
      return query(db(), sql, params).map(itemFromRow);
    },
    match(month, companyId) {
      const d = db();
      const rule = { ...calcRulesAt(today()), rules: rules.all().map((r) => ({ id: r.id, from: r.effective_from, to: r.effective_to ? new Date(new Date(r.effective_to + 'T00:00:00Z') - 864e5).toISOString().slice(0,10) : '', min: r.min_piasters / 100, max: r.max_piasters / 100, emp: r.emp_bp / 100, er: r.er_bp / 100, source: r.note || '' })) };
      // الموجة 2ج — إصلاح الظل: موظفون بترتيب الإدخال (order:'store')
      // لأن reconAll يدفع عناصر it بترتيب data.emps المُدخلة.
      const emps = employees.list({ companyId, pageSize: 0, order: 'store' });
      let pay = this.runs(month);
      if (companyId) {
        // scoped() حرفياً (dash.js:18): صفوف موظفي الشركة فقط.
        const nids = new Set(emps.map((e) => String(e.nid || '')).filter(Boolean));
        const codes = new Set(emps.map((e) => String(e.code || '')).filter(Boolean));
        pay = pay.map((b) => ({
          ...b,
          rows: (b.rows || []).filter((r) => (r.nid && nids.has(String(r.nid))) || (r.code && codes.has(String(r.code)))),
        }));
      }
      const companiesList = companies.list();
      return reconAll({ emps, pay, companies: companiesList }, month, rule);
    },
    entitled(e, mo) {
      return insIn(e, mo);
    },
  };

  // dst/cworst حرفياً من index.html:620-621 (today يُمرَّر).
  const dstState = (dt, todayStr) => {
    if (!dt) return '';
    const n = Math.ceil((new Date(dt + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 864e5);
    return n < 0 ? 'r' : n <= 30 ? 'w' : 'a';
  };
  const cworst = (c, todayStr) => {
    const a = [c.licExp, c.insExp, c.inspExp].map((dt) => dstState(dt, todayStr));
    return a.includes('r') ? 'r' : a.includes('w') ? 'w' : 'a';
  };

  const vehicles = {
    list(vopts = {}) {
      let l = query(db(), `SELECT ${CAR_COLS} FROM vehicles WHERE deleted_at IS NULL ORDER BY ${BY_RECENT_ORDER}`).map(vehicleFromRow);
      // فلتر أسوأ حالة ترخيص (cf في الشاشة): 'r' منتهية / 'w' تقترب / 'a' سارية.
      if (vopts.worst) {
        const t = vopts.today || today();
        l = l.filter((c) => cworst(c, t) === vopts.worst);
      }
      return l;
    },
    expiring(days, todayArg) {
      const nowDate = todayArg || today();
      return this.list().filter((c) =>
        [c.licExp, c.insExp, c.inspExp].some((dt) => dt && daysBetween(nowDate, dt) >= 0 && daysBetween(nowDate, dt) <= days),
      );
    },
  };

  const tasks = {
    list(topts = {}) {
      let l = query(db(), `SELECT ${TASK_COLS} FROM tasks WHERE deleted_at IS NULL ORDER BY ${S_ORDER}`).map(taskFromRow);
      if (topts.done !== undefined) l = l.filter((x) => x.done === !!topts.done);
      if (topts.due) l = l.filter((x) => x.due === topts.due);
      return l.slice().sort(tsort);
    },
    today(todayArg) {
      const nowDate = todayArg || today();
      return this.list().filter((x) => !x.done && x.due === nowDate);
    },
  };

  const rules = {
    at(date) {
      return ruleRowAt(date || today());
    },
    current() {
      return ruleRowAt(today());
    },
    calc(date) {
      return calcRulesAt(date || today());
    },
    all() {
      const rows = query(db(), `SELECT ${RULE_COLS} FROM insurance_rules ORDER BY effective_from`);
      return rows.map(ruleFromRow);
    },
  };

  const audit = {
    list(aopts = {}) {
      const where = [];
      const params = [];
      if (aopts.action) { where.push('action = ?'); params.push(aopts.action); }
      if (aopts.entityId) { where.push('entity_id = ?'); params.push(aopts.entityId); }
      const page = Math.max(0, aopts.page || 0);
      const pageSize = aopts.pageSize || 0;
      let sql = `SELECT ${AUDIT_COLS} FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ts DESC, rowid DESC`;
      if (pageSize > 0) {
        sql += ' LIMIT ? OFFSET ?';
        params.push(pageSize, page * pageSize);
      }
      return query(db(), sql, params).map(auditFromRow);
    },
    count(aopts = {}) {
      const where = [];
      const params = [];
      if (aopts.action) { where.push('action = ?'); params.push(aopts.action); }
      if (aopts.entityId) { where.push('entity_id = ?'); params.push(aopts.entityId); }
      const r = queryOne(db(), `SELECT COUNT(*) AS n FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`, params);
      return r ? r.n : 0;
    },
  };

  const search = {
    global(q, limit) {
      const d = db();
      const useFts = fts5Available(d);
      // حدود gs() حرفياً (index.html:243-245): موظفون 8، طلبات 5،
      // سيارات 5، مهام 5 — والشركات بلا حد (لا slice في gs).
      const lim = limit || {};
      const nEmp = lim.employees === undefined ? 8 : lim.employees;
      const nCom = lim.companies === undefined ? Infinity : lim.companies;
      const nReq = lim.requests === undefined ? 5 : lim.requests;
      const nVeh = lim.vehicles === undefined ? 5 : lim.vehicles;
      const nTsk = lim.tasks === undefined ? 5 : lim.tasks;
      const normQ = normalizeSearchText(q || '');
      if (!normQ) return { employees: [], companies: [], requests: [], vehicles: [], tasks: [] };
      const fq = parseFileQuery(q);
      // استعلام «ملف N» يطابق موظفًا واحدًا برقم الملف (gs في :243).
      let emps = [];
      if (fq) {
        const m = fileMap();
        const all = query(d, `SELECT ${EMP_COLS} FROM employees WHERE deleted_at IS NULL ORDER BY ${BY_RECENT_ORDER}`).map(empFromRow);
        emps = attachMoves(all.filter((e) => m.get(e.id) === fq).slice(0, nEmp));
      } else {
        const sc = searchCondition('employees', 'e', q, useFts);
        const order = sc.join ? byRecentOrder('e') : BY_RECENT_ORDER;
        const sql = `SELECT e.${EMP_COLS} FROM employees e ${sc.join} WHERE e.deleted_at IS NULL ${sc.where ? 'AND ' + sc.where : ''} ORDER BY ${order}`;
        let hits = query(d, sql, sc.params).map(empFromRow);
        // رقم مجرد: مطابقة رقم الملف الأدق في المقدمة — empSearch().
        if (/^\d+$/.test(normQ)) {
          const m = fileMap();
          const all = query(d, `SELECT ${EMP_COLS} FROM employees WHERE deleted_at IS NULL ORDER BY ${BY_RECENT_ORDER}`).map(empFromRow);
          const exact = all.filter((e) => m.get(e.id) === +normQ);
          const seen = new Set(exact.map((e) => e.id));
          hits = [...exact, ...hits.filter((e) => !seen.has(e.id))];
        }
        emps = attachMoves(hits.slice(0, nEmp));
      }
      const scR = searchCondition('entry_requests', 'q', q, useFts);
      const reqs = query(
        d,
        `SELECT q.${REQ_COLS} FROM entry_requests q ${scR.join} WHERE q.deleted_at IS NULL ${scR.where ? 'AND ' + scR.where : ''} ORDER BY ${scR.join ? byRecentOrder('q') : BY_RECENT_ORDER}`,
        scR.params,
      ).map(requestFromRow).slice(0, nReq);
      // الشركات والسيارات والمهام في gs() بترتيب الإدخال (بلا byRecent).
      const scC = searchCondition('companies', 'c', q, useFts);
      const comps = query(
        d,
        `SELECT c.id, c.name, c.no, c.sector, c.addr, c.updated_at_ms FROM companies c ${scC.join} WHERE c.deleted_at IS NULL ${scC.where ? 'AND ' + scC.where : ''} ORDER BY ${scC.join ? sOrder('c') : S_ORDER}`,
        scC.params,
      ).map(companyFromRow).slice(0, nCom);
      const scV = searchCondition('vehicles', 'v', q, useFts);
      const cars = query(
        d,
        `SELECT v.${CAR_COLS} FROM vehicles v ${scV.join} WHERE v.deleted_at IS NULL ${scV.where ? 'AND ' + scV.where : ''} ORDER BY ${scV.join ? sOrder('v') : S_ORDER}`,
        scV.params,
      ).map(vehicleFromRow).slice(0, nVeh);
      const scT = searchCondition('tasks', 't', q, useFts);
      const tsks = query(
        d,
        `SELECT t.${TASK_COLS} FROM tasks t ${scT.join} WHERE t.deleted_at IS NULL ${scT.where ? 'AND ' + scT.where : ''} ORDER BY ${scT.join ? sOrder('t') : S_ORDER}`,
        scT.params,
      ).map(taskFromRow).slice(0, nTsk);
      return { employees: emps, companies: comps, requests: reqs, vehicles: cars, tasks: tsks };
    },
  };

  const dashboard = {
    // محوِّل رقيق S للوحة (scoped() حرفياً — dash.js:18):
    // الموظفون بالشركة، وكشوفها بصفوف موظفيها فقط (nid/code).
    adapter(companyId) {
      const d = db();
      const rule = { ...calcRulesAt(today()), rules: rules.all().map((r) => ({ id: r.id, from: r.effective_from, to: r.effective_to ? new Date(new Date(r.effective_to + 'T00:00:00Z') - 864e5).toISOString().slice(0,10) : '', min: r.min_piasters / 100, max: r.max_piasters / 100, emp: r.emp_bp / 100, er: r.er_bp / 100, source: r.note || '' })) };
      // الموجة 2ج — إصلاح الظل: موظفون بترتيب الإدخال (order:'store')
      // لأن dx.moData يرشّح S.emps بترتيب الإدخال (hires/leaves).
      const emps = employees.list({ companyId, pageSize: 0, order: 'store' });
      let pay = payroll.runs();
      if (companyId) {
        const nids = new Set(emps.map((e) => String(e.nid || '')).filter(Boolean));
        const codes = new Set(emps.map((e) => String(e.code || '')).filter(Boolean));
        pay = pay.map((b) => ({
          ...b,
          rows: (b.rows || []).filter((r) => (r.nid && nids.has(String(r.nid))) || (r.code && codes.has(String(r.code)))),
        }));
      }
      return {
        S: { emps, pay, cfg: { emp: rule.emp, er: rule.er, min: rule.min, max: rule.max, rules: rule.rules } },
        calc: (e, mo) => calc(e, mo ? calcRulesAt(monthEndIso(mo)) : rule),
        insIn,
        PY: () => pay,
      };
    },
    // moData/series عبر dx المستخرج — نفس دوال اللوحة حرفياً.
    monthData(months, companyId) {
      const a = this.adapter(companyId);
      const dx = createDx(a);
      return dx.moData(months);
    },
    series(companyId) {
      const a = this.adapter(companyId);
      const dx = createDx(a);
      return dx.series();
    },
    dx(companyId) {
      const a = this.adapter(companyId);
      return createDx(a);
    },
  };

  return {
    engine() {
      const d = db();
      let sqliteVersion = '';
      try {
        const r = queryOne(d, 'SELECT sqlite_version() AS v');
        sqliteVersion = r?.v || '';
      } catch { /* لا شيء */ }
      const useFts = fts5Available(d);
      let schemaVersion = '';
      try {
        const r = queryOne(d, "SELECT value FROM app_meta WHERE key = 'schema_version'");
        schemaVersion = r?.value || '';
      } catch { /* لا شيء */ }
      return { fts5: useFts, searchEngine: useFts ? 'fts5' : 'like', sqliteVersion, schemaVersion };
    },
    employees,
    companies,
    requests,
    payroll,
    vehicles,
    tasks,
    rules,
    audit,
    search,
    dashboard,
  };
}
