// التحويل التجريبي JSON ↔ صفوف علائقية — الموجة 2أ (أداة تحقق، لا ترحيل).
// الموجة 2ب: + verifyLive (بيانات حية فيها حذف ناعم) + convertLog
// (ترحيل S.log إلى audit_log) + inventoryS (جرد ما قبل الترحيل §6.4).
// القواعد من مسودة التصميم §6، مع تصحيحات بعد قراءة الكود عند adb1ad73:
import { toPiasters, ruleFromCfg } from './rules.js';
import { appendAudit, maskNid } from './audit.js';
//   - entry_requests: بلا nid؛ وحقولها hdate/cname (من editQ/impQ).
//   - vehicles: حقول CFL كاملة (type/model/color/owner/chassis/licNo/
//     licIssue/licExp/insExp/inspExp/office/notes)؛ وphoto/docs خارج المخطط.
//   - tasks: title/notes/due/time/pri/rem/rep/done.
//   - moves: ‏{id,t,date,from,to,fromName,toName,note,u}‏ (من empform.js).
//   - docs[] في الموظف: خارج المخطط (مستندات IndexedDB) — تُسقَط عند
//     التحويل وتُسقَط من المقارنة في verify (موثق، لا إخفاء صامت).
//   - S.log: لا يحوَّل هنا — تحويله إلى audit_log مهمة 2ب.
// قواعد التطبيع (§6.1): '' وnull وغياب الحقل ← NULL في العمود؛ والأجر
// والخصم ← قروش (نصف لأعلى)؛ والتواريخ نصوص كما هي؛ وصف الكشف بلا
// nid ولا code ولا name يُحذف عند الاستيراد (R-M1) مع تطبيع nid
// (أرقام فقط) وcode/name (اقتطاع).

const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));
// الموجة 2ج — إصلاح الظل: حقول كائنية (dep/notes) تُرمَّز JSON بدل
// String() الذي يحوّلها لنص "[object Object]" فيفسد المرآة
// (4 موظفين dep كائن و3 notes مصفوفة في البيانات الحية).
const jsonOrStr = (v) => (v === null || v === undefined ? null : (typeof v === 'object' ? JSON.stringify(v) : str(v)));
const parseJsonOrOrig = (v) => {
  if (typeof v !== 'string' || v === '') return v;
  const c = v[0];
  if (c !== '{' && c !== '[') return v;
  try { return JSON.parse(v); } catch { return v; }
};
const num = (v) => {
  const n = +v;
  return Number.isFinite(n) ? n : 0;
};
const msOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const digitsOnly = (v) => String(v ?? '').replace(/\D/g, '');
const trim = (v) => String(v ?? '').trim();
// الموجة 4 — الخطوة 4-1: إصدار الصف كما جاء في S (من الخادم بعد سحب)
// لا 1 دائماً. صف بلا version صحيح (كل الصفوف المحلية قبل v8) ← 1.
// بهذا يبقى إصدار المرآة مساوياً لإصدار الخادم بعد السحب، فتكون
// base_version للعملية التالية صحيحة (لا تعارض وهمي). انظر upsertRow
// في mirror.js (MAX) وmergeGroup (newVersion).
const verOf = (o) => (o && Number.isInteger(o.version) && o.version >= 1 ? o.version : 1);

function empToRow(e) {
  return {
    id: e.id,
    code: str(e.code),
    name: str(e.name) ?? '',
    job: str(e.job),
    company_id: str(e.cid),
    insno: str(e.insno),
    nid: str(e.nid),
    start_date: str(e.start),
    wage_piasters: toPiasters(e.wage),
    status: str(e.status) ?? '',
    end_date: str(e.end),
    req_in: str(e.reqIn),
    req_in_date: str(e.reqInDate),
    req_out: str(e.reqOut),
    req_out_date: str(e.reqOutDate),
    rtype: str(e.rtype),
    phone: str(e.phone),
    nat: str(e.nat),
    qual: str(e.qual),
    ptype: str(e.ptype),
    addr_b: str(e.addr_b),
    addr_d: str(e.addr_d),
    addr_g: str(e.addr_g),
    addr_s: str(e.addr_s),
    addr_v: str(e.addr_v),
    sector: str(e.sector),
    subcode: str(e.subcode),
    dep: jsonOrStr(e.dep),
    in_st: str(e.inSt),
    in_dt: str(e.inDt),
    in_note: str(e.inNote),
    out_st: str(e.outSt),
    out_dt: str(e.outDt),
    out_note: str(e.outNote),
    notes: jsonOrStr(e.notes),
    nid_exp: str(e.nidExp),
    deleted_at: null,
    version: verOf(e),
    created_at_ms: null,
    updated_at_ms: msOrNull(e._u),
  };
}

// ---------- رجوعاً: صف ← كائن S (الموجة 2ج) ----------
// هذه الدوال هي العكس الحرفي لتعيينات toJSON: نفس الحقول ونفس
// القيم الافتراضية ('' للنصوص، null/0 للمال، !! للمنطقي).
// تُستخدم في read-sql.js (القراءة من الجديد) وفي mirror.js
// (حساب search_text)، وتتحقق منها الحزمة الذهبية wave2c (C-1)
// بمقارنة fromRow(toRows(S)) مع toJSON(toRows(S)).
export function empFromRow(r) {
  const e = {
    id: r.id,
    code: r.code ?? '',
    name: r.name ?? '',
    job: r.job ?? '',
    cid: r.company_id ?? '',
    insno: r.insno ?? '',
    nid: r.nid ?? '',
    start: r.start_date ?? '',
    wage: r.wage_piasters ? r.wage_piasters / 100 : '',
    status: r.status ?? '',
    end: r.end_date ?? '',
    reqIn: r.req_in ?? '',
    reqInDate: r.req_in_date ?? '',
    reqOut: r.req_out ?? '',
    reqOutDate: r.req_out_date ?? '',
    rtype: r.rtype ?? '',
    phone: r.phone ?? '',
    nat: r.nat ?? '',
    qual: r.qual ?? '',
    ptype: r.ptype ?? '',
    addr_b: r.addr_b ?? '',
    addr_d: r.addr_d ?? '',
    addr_g: r.addr_g ?? '',
    addr_s: r.addr_s ?? '',
    addr_v: r.addr_v ?? '',
    sector: r.sector ?? '',
    subcode: r.subcode ?? '',
    dep: parseJsonOrOrig(r.dep) ?? '',
    inSt: r.in_st ?? '',
    inDt: r.in_dt ?? '',
    inNote: r.in_note ?? '',
    outSt: r.out_st ?? '',
    outDt: r.out_dt ?? '',
    outNote: r.out_note ?? '',
    notes: parseJsonOrOrig(r.notes) ?? '',
    nidExp: r.nid_exp ?? '',
  };
  if (r.updated_at_ms !== null && r.updated_at_ms !== undefined) e._u = r.updated_at_ms;
  return e;
}

export function companyFromRow(c) {
  const out = { id: c.id, name: c.name ?? '', no: c.no ?? '', sector: c.sector ?? '', addr: c.addr ?? '' };
  if (c.updated_at_ms !== null && c.updated_at_ms !== undefined) out._u = c.updated_at_ms;
  return out;
}

export function requestFromRow(q) {
  const out = {
    id: q.id,
    name: q.name ?? '',
    code: q.code ?? '',
    job: q.job ?? '',
    hdate: q.hdate ?? '',
    cname: q.cname ?? '',
    cid: q.company_id ?? '',
    status: q.status ?? '',
  };
  if (q.updated_at_ms !== null && q.updated_at_ms !== undefined) out._u = q.updated_at_ms;
  return out;
}

export function itemFromRow(p) {
  return {
    nid: p.nid ?? '',
    code: p.code ?? '',
    name: p.name ?? '',
    wage: p.wage_piasters === null || p.wage_piasters === undefined ? '' : p.wage_piasters / 100,
    ded: (p.ded_piasters ?? 0) / 100,
  };
}

export function runFromRow(b, items) {
  return {
    id: b.id,
    month: b.month ?? '',
    file: b.file_name ?? '',
    lbl: b.label ?? '',
    cid: b.company_id ?? '',
    rows: (items || []).map(itemFromRow),
  };
}

export function vehicleFromRow(c) {
  const out = {
    id: c.id,
    plate: c.plate ?? '',
    type: c.type ?? '',
    model: c.model ?? '',
    color: c.color ?? '',
    owner: c.owner ?? '',
    chassis: c.chassis ?? '',
    licNo: c.lic_no ?? '',
    licIssue: c.lic_issue ?? '',
    licExp: c.licence_exp ?? '',
    insExp: c.insurance_exp ?? '',
    inspExp: c.inspection_exp ?? '',
    office: c.office ?? '',
    notes: c.notes ?? '',
  };
  if (c.updated_at_ms !== null && c.updated_at_ms !== undefined) out._u = c.updated_at_ms;
  return out;
}

export function taskFromRow(x) {
  const out = {
    id: x.id,
    title: x.title ?? '',
    notes: x.notes ?? '',
    due: x.due_date ?? '',
    time: x.time ?? '',
    pri: x.priority ?? '',
    rem: x.rem ?? '',
    rep: x.rep ?? '',
    done: !!x.done,
  };
  if (x.updated_at_ms !== null && x.updated_at_ms !== undefined) out._u = x.updated_at_ms;
  return out;
}

// صف قاعدة مؤرخة كما هو (ruleAt يقرأ effective_from/to مباشرةً).
export function ruleFromRow(r) {
  return {
    id: r.id,
    effective_from: r.effective_from ?? '',
    effective_to: r.effective_to ?? null,
    min_piasters: r.min_piasters ?? 0,
    max_piasters: r.max_piasters ?? 0,
    emp_bp: r.emp_bp ?? 0,
    er_bp: r.er_bp ?? 0,
    note: r.note ?? '',
    created_at_ms: r.created_at_ms ?? null,
  };
}

// حركة نقل موظف — نفس تعيين toJSON.
export function moveFromRow(mv) {
  return {
    id: mv.id,
    t: mv.created_at_ms,
    date: mv.move_date ?? '',
    from: mv.from_company_id ?? '',
    to: mv.to_company_id ?? '',
    fromName: mv.from_name ?? '',
    toName: mv.to_name ?? '',
    note: mv.note ?? '',
    u: mv.by_user ?? '',
  };
}

// ---------- صف مرآة ← صف سلك v8 (الموجة 4، الخطوة 4-1) ----------
// يحوّل صف المرآة (أعمدة علائقية: wage_piasters/company_id/...) إلى
// شكل JSON المخزَّن في workspace.data (wage/cid/...) — لأن الخادم
// (aman-sync) يعمل على صف JSON الواحد، لا على صفوف علائقية.
// القواعد:
//   - بلا مجموعات متداخلة: صف الموظف بلا moves، وصف الكشف بلا rows —
//     الحركات وصفوف الكشوف عمليات مستقلة (employee_moves/payroll_items)
//     تُطبَّق على مواضعها؛ ولو حملت الحمولة المجموعة كاملة لمسح
//     الخادم عناصر لم تصل بعد (دفعة مقسومة).
//   - payroll_items وemployee_moves يحملان معرّف الأب (run_id /
//     employee_id) — صفوف S المتداخلة بلا id خاص بها (معرّف المرآة
//     موضعي: runId:r3 وempId:m2)، فيُستدل على الموضع من row_id.
//   - version يُنسخ من الصف (وهو new_version العملية في الطابور)؛
//     وdeleted_at لا يُنسخ هنا — يضيفه المرسِل لعمليات الحذف فقط.
//   - users: لا تُزامَن (بيانات دخول محلية، ليست في workspace.data)
//     — يرمي صراحةً بدل إرسال عملية لا يمكن تطبيقها.
//   - search_text لا يظهر هنا أصلاً (المحوّلات لا تُصدره) — عمود
//     مشتق يُعاد حسابه عند الكتابة.
export function mirrorRowToJson(table, row) {
  if (!row || typeof row !== 'object') throw new Error('sync: صف غير صالح للتحويل');
  const withVersion = (out) => {
    if (Number.isInteger(row.version) && row.version >= 1) out.version = row.version;
    return out;
  };
  switch (table) {
    case 'companies': return withVersion(companyFromRow(row));
    case 'employees': return withVersion(empFromRow(row));
    case 'employee_moves': return withVersion({ ...moveFromRow(row), employee_id: row.employee_id ?? '' });
    case 'entry_requests': return withVersion(requestFromRow(row));
    case 'payroll_runs': {
      const out = runFromRow(row, []);
      delete out.rows; // تُحفظ صفوف الكشف على الخادم — لا تُمسح بغيابها
      return withVersion(out);
    }
    case 'payroll_items': return withVersion({ ...itemFromRow(row), run_id: row.run_id ?? '' });
    case 'tasks': return withVersion(taskFromRow(row));
    case 'vehicles': return withVersion(vehicleFromRow(row));
    case 'users': throw new Error('sync: الجدول users لا يُزامَن (بيانات دخول محلية)');
    default: throw new Error(`sync: جدول غير معروف للتحويل (${table})`);
  }
}

// مدخل تدقيق ← شكل S.log ({t, a, d, eid, u}) — التفصيل في meta.d
// (buildAuditEntry). meta قد يصل نصًا (sql.js) أو كائنًا (readRows).
export function auditFromRow(a) {
  let meta = a.meta;
  if (typeof meta === 'string' && meta) {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  return {
    t: a.ts ?? 0,
    a: a.action ?? '',
    d: (meta && typeof meta === 'object' ? meta.d : '') ?? '',
    eid: a.entity_id ?? null,
    u: a.actor_name ?? '',
  };
}

// ---------- ذهاباً: S ← صفوف ----------
export function toRows(S, extra = {}) {
  const companies = (S.companies || []).map((c) => ({
    id: c.id,
    name: str(c.name) ?? '',
    // الموجة 2ب (هجرة 0001): حقول الشركة الإضافية — موجودة في البيانات
    // الحية كلها (قراءة aman-read 2026-11-30).
    no: str(c.no),
    sector: str(c.sector),
    addr: str(c.addr),
    deleted_at: null,
    version: verOf(c),
    created_at_ms: null,
    updated_at_ms: msOrNull(c._u),
  }));
  const employees = [];
  const employee_moves = [];
  (S.emps || []).forEach((e) => {
    employees.push(empToRow(e));
    (e.moves || []).forEach((mv, i) => {
      employee_moves.push({
        id: mv.id ?? `${e.id}:m${i}`,
        employee_id: e.id,
        from_company_id: str(mv.from),
        to_company_id: str(mv.to),
        from_name: str(mv.fromName),
        to_name: str(mv.toName),
        move_date: str(mv.date) ?? '',
        note: str(mv.note),
        by_user: str(mv.u),
        created_at_ms: msOrNull(mv.t),
      });
    });
  });
  const entry_requests = (S.reqs || []).map((q) => ({
    id: q.id,
    name: str(q.name) ?? '',
    code: str(q.code),
    job: str(q.job),
    hdate: str(q.hdate),
    cname: str(q.cname),
    company_id: str(q.cid),
    status: str(q.status) ?? '',
    deleted_at: null,
    version: verOf(q),
    created_at_ms: null,
    updated_at_ms: msOrNull(q._u),
  }));
  const payroll_runs = [];
  const payroll_items = [];
  (S.pay || []).forEach((b) => {
    const kept = (b.rows || []).filter((p) => trim(p.nid) || trim(p.code) || trim(p.name));
    payroll_runs.push({
      id: b.id,
      month: str(b.month) ?? '',
      file_name: str(b.file),
      label: str(b.lbl),
      company_id: str(b.cid),
      uploaded_at_ms: null,
      row_count: kept.length,
      deleted_at: null,
      version: verOf(b),
    });
    kept.forEach((p, i) => {
      payroll_items.push({
        id: `${b.id}:r${i}`,
        run_id: b.id,
        nid: digitsOnly(p.nid) || null,
        code: trim(p.code) || null,
        name: trim(p.name) || null,
        wage_piasters: p.wage === null || p.wage === undefined || p.wage === '' ? null : toPiasters(p.wage),
        ded_piasters: toPiasters(p.ded),
        deleted_at: null,
        version: verOf(p),
      });
    });
  });
  const tasks = (S.tasks || []).map((x) => ({
    id: x.id,
    title: str(x.title) ?? '',
    notes: str(x.notes),
    due_date: str(x.due),
    time: str(x.time),
    priority: str(x.pri),
    rem: str(x.rem),
    rep: str(x.rep),
    done: x.done ? 1 : 0,
    deleted_at: null,
    version: verOf(x),
    created_at_ms: null,
    updated_at_ms: msOrNull(x._u),
  }));
  const vehicles = (S.cars || []).map((c) => ({
    id: c.id,
    plate: str(c.plate) ?? '',
    type: str(c.type),
    model: str(c.model),
    color: str(c.color),
    owner: str(c.owner),
    chassis: str(c.chassis),
    lic_no: str(c.licNo),
    lic_issue: str(c.licIssue),
    licence_exp: str(c.licExp),
    insurance_exp: str(c.insExp),
    inspection_exp: str(c.inspExp),
    office: str(c.office),
    notes: str(c.notes),
    deleted_at: null,
    version: verOf(c),
    created_at_ms: null,
    updated_at_ms: msOrNull(c._u),
  }));
  const insurance_rules = [ruleFromCfg(S.cfg || {})];
  const users = (extra.users || []).map((u) => ({
    id: u.u,
    username: u.u,
    name: str(u.name),
    salt: str(u.salt) ?? '',
    hash: str(u.hash) ?? '',
    role: str(u.role) ?? 'مدير',
    status: 'active',
    created_at_ms: msOrNull(u.at),
    updated_at_ms: msOrNull(u.at),
  }));
  return { companies, employees, employee_moves, entry_requests, payroll_runs, payroll_items, tasks, vehicles, insurance_rules, users };
}

// ---------- الحذف الناعم (§3.5) ----------
// الحذف = ضبط deleted_at، والاستعادة = مسحه، والصف لا يُمحى أبدًا.
// toJSON يستثني الصفوف المحذوفة (S هي العرض الحي)؛ وverify معرَّف على
// بيانات حية بلا محذوفات.
export function softDelete(rows, table, id, ts) {
  const list = rows[table] || [];
  const row = list.find((r) => r.id === id);
  if (!row) return false;
  row.deleted_at = typeof ts === 'number' ? ts : Date.now();
  return true;
}

export function restoreRow(rows, table, id) {
  const list = rows[table] || [];
  const row = list.find((r) => r.id === id);
  if (!row) return false;
  row.deleted_at = null;
  return true;
}

export function visibleRows(rows, table) {
  return (rows[table] || []).filter((r) => r.deleted_at === null || r.deleted_at === undefined);
}

// ---------- إياباً: صفوف ← S ----------
export function toJSON(rows) {
  const live = (list) => (list || []).filter((r) => r.deleted_at === null || r.deleted_at === undefined);
  const deletedEmps = new Set((rows.employees || []).filter((r) => r.deleted_at !== null && r.deleted_at !== undefined).map((r) => r.id));
  const deletedRuns = new Set((rows.payroll_runs || []).filter((r) => r.deleted_at !== null && r.deleted_at !== undefined).map((r) => r.id));
  const byRun = new Map();
  for (const it of live(rows.payroll_items || [])) {
    if (deletedRuns.has(it.run_id)) continue;
    if (!byRun.has(it.run_id)) byRun.set(it.run_id, []);
    byRun.get(it.run_id).push(it);
  }
  const movesByEmp = new Map();
  // الموجة 2ب: تصفية الحركات المحذوفة ناعمًا أيضًا (كانت تُعاد إحياؤها
  // في toJSON لأن الحلقة لم تطبّق live() — ثغرة من 2أ).
  for (const mv of live(rows.employee_moves || [])) {
    if (deletedEmps.has(mv.employee_id)) continue;
    if (!movesByEmp.has(mv.employee_id)) movesByEmp.set(mv.employee_id, []);
    movesByEmp.get(mv.employee_id).push(mv);
  }
  const emps = live(rows.employees || []).map((r) => {
    const e = empFromRow(r);
    const mvs = movesByEmp.get(r.id) || [];
    if (mvs.length) {
      e.moves = mvs.map(moveFromRow);
    }
    return e;
  });
  const open = (rows.insurance_rules || []).find((r) => r.effective_to === null || r.effective_to === undefined || r.effective_to === '');
  const cfg = open
    ? { emp: open.emp_bp / 100, er: open.er_bp / 100, min: open.min_piasters / 100, max: open.max_piasters / 100 }
    : { emp: 11, er: 18.75, min: 2700, max: 16700 };
  return {
    cfg,
    companies: live(rows.companies || []).map(companyFromRow),
    emps,
    reqs: live(rows.entry_requests || []).map(requestFromRow),
    pay: live(rows.payroll_runs || []).map((b) => runFromRow(b, byRun.get(b.id) || [])),
    tasks: live(rows.tasks || []).map(taskFromRow),
    cars: live(rows.vehicles || []).map(vehicleFromRow),
    log: [],
  };
}

// ---------- تطبيع S للمقارنة (§6.3) ----------
// يطبّق قواعد التحويل نفسها على الأصل قبل المقارنة: الحقول الفارغة ← ''،
// وصفوف الكشوف بلا مفاتيح تُحذف، وdocs[] تُسقَط (خارج المخطط)، وlog يُسقَط.
export function normalizeS(S, extra = {}) {
  const out = JSON.parse(JSON.stringify(S));
  // استثناءات موثقة (§6.4 — خارج المخطط عمدًا، وتُستثنى من المقارنة):
  // S.app (إعدادات تطبيق) وS.fm (معايرة الاستمارات وقيمها — حالة واجهة
  // خاصة بالجهاز)؛ وtasks[].nf/sn/doneAt (حالة تذكير عابرة خاصة بالجهاز)
  // تُسقط ضمنيًا لأن خريطة المهام صريحة أدناه؛ وemps[].docs (مستندات
  // IndexedDB) تُسقط لأن خريطة الموظف صريحة أيضًا.
  // S.nosi (رسايل الهيئة: كشوف ملغي/غير موجود + سجل معالجة) مفتاح سحابي
  // جديد خارج مخطط المرآة العلائقية (بلا جدول SQL) — يُستثنى من المقارنة
  // هنا حتى لا يُبلَّغ كانحراف (المرآة لا تستطيع إعادة بنائه)، بينما
  // تبقى الكشوف نفسها في بيانات السحابة وتتزامن كجزء من S.
  delete out.app;
  delete out.fm;
  delete out.nosi;
  // S.insp (التفتيش) وS.absence (حالات الانقطاع) مفاتيح سحابية خارج
  // مخطط المرآة بلا جداول SQL — بقاؤهما كان يفشل verifyLive دائمًا
  // فيتراجع كل تحديث ويب (15.11.42 و15.11.52). القاعدة العامة: أي
  // مفتاح علوي لا تعيد المرآة بناءه يُستثنى، حتى لا يتكرر مع أي
  // ميزة جديدة تضيف مفتاحًا علويًا.
  const MIRROR_TOP = new Set(['cfg', 'companies', 'emps', 'reqs', 'pay', 'tasks', 'cars', 'log']);
  for (const k of Object.keys(out)) if (!MIRROR_TOP.has(k)) delete out[k];
  out.companies = (out.companies || []).map((c) => ({ id: c.id, name: c.name ?? '', no: c.no ?? '', sector: c.sector ?? '', addr: c.addr ?? '' }));
  out.emps = (out.emps || []).map((e) => {
    const n = { id: e.id };
    for (const k of EMP_STR) {
      // الموجة 2ج — إصلاح الظل: dep/notes قد يكونان كائناً/مصفوفة
      // (مستندات/ملاحظات) — يُبقيان كما هما ليقارن deepEq كائناً بكائن؛
      // فـ String() كان يحوّلهما لـ "[object Object]" فيخفي الفساد.
      n[k] = (k === 'dep' || k === 'notes') && e[k] !== null && typeof e[k] === 'object'
        ? e[k]
        : (e[k] === null || e[k] === undefined ? '' : String(e[k]));
    }
    n.wage = num(e.wage);
    if (e._u !== undefined && e._u !== null) n._u = e._u;
    if (Array.isArray(e.moves) && e.moves.length) {
      n.moves = e.moves.map((mv) => ({
        id: mv.id ?? '',
        t: mv.t ?? null,
        date: mv.date ?? '',
        from: mv.from ?? '',
        to: mv.to ?? '',
        fromName: mv.fromName ?? '',
        toName: mv.toName ?? '',
        note: mv.note ?? '',
        u: mv.u ?? '',
      }));
    }
    return n;
  });
  out.reqs = (out.reqs || []).map((q) => ({
    id: q.id,
    name: q.name ?? '',
    code: q.code ?? '',
    job: q.job ?? '',
    hdate: q.hdate ?? '',
    cname: q.cname ?? '',
    cid: q.cid ?? '',
    status: q.status ?? '',
  }));
  out.pay = (out.pay || []).map((b) => ({
    id: b.id,
    month: b.month ?? '',
    file: b.file ?? '',
    lbl: b.lbl ?? '',
    cid: b.cid ?? '',
    rows: (b.rows || [])
      .filter((p) => trim(p.nid) || trim(p.code) || trim(p.name))
      .map((p) => ({
        nid: digitsOnly(p.nid) || '',
        code: trim(p.code) || '',
        name: trim(p.name) || '',
        wage: p.wage === null || p.wage === undefined || p.wage === '' ? '' : num(p.wage),
        ded: num(p.ded),
      })),
  }));
  out.tasks = (out.tasks || []).map((x) => ({
    id: x.id,
    title: x.title ?? '',
    notes: x.notes ?? '',
    due: x.due ?? '',
    time: x.time ?? '',
    pri: x.pri ?? '',
    rem: x.rem ?? '',
    rep: x.rep ?? '',
    done: !!x.done,
  }));
  out.cars = (out.cars || []).map((c) => ({
    id: c.id,
    plate: c.plate ?? '',
    type: c.type ?? '',
    model: c.model ?? '',
    color: c.color ?? '',
    owner: c.owner ?? '',
    chassis: c.chassis ?? '',
    licNo: c.licNo ?? '',
    licIssue: c.licIssue ?? '',
    licExp: c.licExp ?? '',
    insExp: c.insExp ?? '',
    inspExp: c.inspExp ?? '',
    office: c.office ?? '',
    notes: c.notes ?? '',
  }));
  out.cfg = { emp: num(out.cfg?.emp), er: num(out.cfg?.er), min: num(out.cfg?.min), max: num(out.cfg?.max) };
  delete out.log;
  return out;
}

// ---------- التحقق (§6.3 — مستعار من datastore.js: verify) ----------
// 1) الأعداد، 2) تطابق كل سجل، 3) تطابق كامل. الحقول المالية بتسامح قرش
// واحد (0.01 ج.م) لأن القسمة على 100 قد تُنتج غبارًا عشريًا؛ وما عداها exact.
const MONEY_KEYS = new Set(['wage', 'ded']);
const EMP_STR = [
  'code', 'name', 'job', 'cid', 'insno', 'nid', 'start', 'status', 'end',
  'reqIn', 'reqInDate', 'reqOut', 'reqOutDate', 'rtype', 'phone', 'nat', 'qual',
  'ptype', 'addr_b', 'addr_d', 'addr_g', 'addr_s', 'addr_v', 'sector', 'subcode',
  'dep', 'inSt', 'inDt', 'inNote', 'outSt', 'outDt', 'outNote', 'notes', 'nidExp',
];
function deepEq(a, b, path, problems) {
  if (typeof a === 'number' && typeof b === 'number') {
    const key = path.split('.').pop();
    const tol = MONEY_KEYS.has(key) ? 0.01 : 0;
    if (Math.abs(a - b) > tol) problems.push(`${path}: ${a} بدل ${b}`);
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      problems.push(`${path}: الطول ${Array.isArray(a) ? a.length : typeof a} بدل ${Array.isArray(b) ? b.length : typeof b}`);
      return;
    }
    a.forEach((v, i) => deepEq(v, b[i], `${path}[${i}]`, problems));
    return;
  }
  if (a !== null && typeof a === 'object' && b !== null && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) deepEq(a[k], b[k], path ? `${path}.${k}` : k, problems);
    return;
  }
  if (a !== b) problems.push(`${path}: ${JSON.stringify(a)} بدل ${JSON.stringify(b)}`);
}

export function verify(S, rows, extra = {}) {
  const problems = [];
  const counts = {
    companies: [((S.companies || []).length), ((rows.companies || []).length)],
    emps: [((S.emps || []).length), ((rows.employees || []).length)],
    moves: [((S.emps || []).reduce((n, e) => n + (e.moves || []).length, 0)), ((rows.employee_moves || []).length)],
    reqs: [((S.reqs || []).length), ((rows.entry_requests || []).length)],
    pay: [((S.pay || []).length), ((rows.payroll_runs || []).length)],
    items: [
      (S.pay || []).reduce((n, b) => n + (b.rows || []).filter((p) => trim(p.nid) || trim(p.code) || trim(p.name)).length, 0),
      (rows.payroll_items || []).length,
    ],
    tasks: [((S.tasks || []).length), ((rows.tasks || []).length)],
    cars: [((S.cars || []).length), ((rows.vehicles || []).length)],
  };
  for (const [k, [a, b]] of Object.entries(counts)) {
    if (a !== b) problems.push(`عدد ${k}: ${a} بدل ${b}`);
  }
  // تطابق كامل: إعادة بناء S من الصفوف = S الأصلي بعد التطبيع.
  const rebuilt = toJSON(rows);
  const normOrig = normalizeS(S, extra);
  const normRebuilt = normalizeS(rebuilt, extra);
  deepEq(normRebuilt, normOrig, '', problems);
  return { ok: problems.length === 0, counts, problems: problems.slice(0, 20) };
}

// ---------- verifyLive — التحقق الحي (الموجة 2ب، §2.6) ----------
// verify معرَّف على بيانات بلا محذوفات؛ بعد أول حذف ناعم يفشل فحص
// الأعداد رغم سلامة المرآة. verifyLive يحسب الأعداد على الصفوف المرئية
// فقط، ويفحص صراحةً أن كل صف محذوف ناعمًا غائب عن S الحي، وأن version
// عدد صحيح موجب لكل صف.
const LIVE_TABLES = [
  ['employees', 'emps'],
  ['companies', 'companies'],
  ['entry_requests', 'reqs'],
  ['payroll_runs', 'pay'],
  ['tasks', 'tasks'],
  ['vehicles', 'cars'],
];
export function verifyLive(S, rows, extra = {}) {
  const problems = [];
  const visible = {};
  for (const [k, v] of Object.entries(rows || {})) {
    visible[k] = (v || []).filter((r) => r.deleted_at === null || r.deleted_at === undefined);
  }
  const base = verify(S, visible, extra);
  problems.push(...base.problems);
  for (const [table, sKey] of LIVE_TABLES) {
    const liveIds = new Set((S[sKey] || []).map((x) => x.id));
    for (const r of rows[table] || []) {
      if (r.deleted_at !== null && r.deleted_at !== undefined && liveIds.has(r.id)) {
        problems.push(`${table} ${r.id}: محذوف ناعمًا في المرآة لكنه حاضر في S الحي`);
      }
    }
  }
  for (const [table, list] of Object.entries(rows || {})) {
    for (const r of list || []) {
      if (r.version !== undefined && (!Number.isInteger(r.version) || r.version < 1)) {
        problems.push(`${table} ${r.id}: version غير صالح (${r.version})`);
      }
    }
  }
  return { ok: problems.length === 0, counts: base.counts, problems: problems.slice(0, 20) };
}

// ---------- ترحيل S.log إلى audit_log (الموجة 2ب، §6.3) ----------
// جدول ترجمة الإجراءات (عربي ← نطاق.فعل) — جُرد من كل استدعاء lg() في
// index.html عند c41d4870 (49 استدعاءً). أي قيمة بلا ترجمة تُسجَّل كما
// هي مع بادئة legacy. — لا تُسقَط أبدًا.
export const ACTION_MAP = {
  'إضافة مستخدم': 'users.create',
  'إعادة تعيين': 'auth.pin_reset',
  'استيراد طلبات دخول من Excel': 'requests.import',
  'استيراد موظفين من Excel': 'employees.import',
  'انتهاء الجلسة': 'auth.session_expired',
  'مهمة جديدة': 'tasks.create',
  'مهمة مقترحة': 'tasks.create',
  'عرض تقرير في نافذة': 'report.view',
  'طباعة تقرير': 'report.print',
  'صورة سيارة': 'vehicles.photo',
  'رفع مستندات': 'employees.docs_upload',
  'رفع مستند سيارة': 'vehicles.docs_upload',
  'رفع كشف مرتبات': 'payroll.import',
  // الموجة 4، الخطوة 4-3: قرارات طابور مراجعة المطابقة (lg في index.html).
  'مراجعة مطابقة': 'payroll.review',
  // الموجة 5، المرحلة 5-4: إصلاحات لوحة الجودة (lg في ui/src/core/quality.js).
  'إصلاح جودة': 'quality.fix',
  'رفض تسجيل مستخدم جديد': 'auth.register_rejected',
  'حفظ تقرير HTML': 'report.save',
  'حذف موظف': 'employee.delete',
  'حذف مستخدم': 'users.delete',
  'حذف كل الموظفين': 'employees.delete_all',
  'حذف شركة': 'company.delete',
  'تغيير حالة طلب دخول': 'requests.set_status',
  'تغيير الرقم السري': 'auth.password_change',
  'تعيين حالة التأكيد جماعيًا': 'employees.confirm_bulk',
  'تعديل الإعدادات': 'rules.update',
  'تصحيح قاعدة الاشتراك الحالية': 'rules.correct',
  'تصدير Excel': 'export.xlsx',
  'تسجيل موظف من طلب دخول': 'employees.create_from_request',
  'تسجيل موظف من استمارة دخول': 'employees.create',
  'تسجيل مستخدم جديد': 'users.create',
  'تسجيل دخول': 'auth.login',
  'تسجيل خروج من استمارة انتهاء اشتراك': 'employees.resign',
  'تسجيل الخروج': 'auth.logout',
  'ترقية تجزئة كلمة السر': 'auth.hash_upgrade',
  'تحديث حالة رسالة التأكيد': 'employees.confirm_update',
  'تثبيت أرقام الملفات': 'settings.pin_files',
  'إلغاء تثبيت أرقام الملفات': 'settings.unpin_files',
  'قفل تسجيل الدخول': 'auth.login_lockout',
  'فشل تسجيل الدخول': 'auth.login_failed',
  'طباعة ورقة اختبار': 'forms.print_test',
  'طباعة استمارة': 'forms.print',
  'إضافة سيارة': 'vehicles.create',
  'تعديل سيارة': 'vehicles.update',
  'إضافة شركة': 'companies.create',
  'تعديل شركة': 'companies.update',
  'طلب دخول جديد': 'requests.create',
  'تعديل طلب دخول': 'requests.update',
  'تعديل مهمة': 'tasks.update',
  'تعديل موظف': 'employee.update',
  'إضافة موظف': 'employees.create',
  // الموجة 2ب: إجراءات جديدة من طبقة الكتابة نفسها (لا وجود لها في lg القديم).
  'انحراف المرآة': 'mirror.drift',
};
const ACTION_PREFIXES = [
  ['تجديد ', 'vehicles.renew'],
  ['تحديث ', 'requests.bulk_update'],
  ['تسجيل ', 'employees.resign'],
];
export function mapAction(a) {
  const s = String(a ?? '');
  if (ACTION_MAP[s]) return ACTION_MAP[s];
  for (const [prefix, action] of ACTION_PREFIXES) {
    if (s.startsWith(prefix)) return action;
  }
  return `legacy.${s}`;
}
const DENIED_ACTIONS = new Set(['auth.register_rejected', 'auth.login_lockout', 'auth.login_failed']);
export function inferEntityType(action) {
  if (action.startsWith('employee.')) return 'employee';
  if (action.startsWith('employees.')) return 'employee';
  if (action.startsWith('company.') || action.startsWith('companies.')) return 'company';
  if (action.startsWith('requests.')) return 'entry_request';
  if (action.startsWith('payroll.')) return 'payroll_run';
  if (action.startsWith('tasks.')) return 'task';
  if (action.startsWith('vehicles.')) return 'vehicle';
  if (action.startsWith('users.')) return 'user';
  if (action.startsWith('auth.')) return 'user';
  if (action.startsWith('rules.')) return 'insurance_rule';
  return null;
}
// يقنّع أي رقم قومي كامل (14 رقمًا) داخل نص حر قبل إدخاله في السجل.
export function maskNidInText(d) {
  return String(d ?? '').replace(/\d{14}/g, (m) => maskNid(m));
}
// يبني مدخل audit_log كاملًا (بلا hash/hash_prev — تُحسبان عند الإلحاق).
// يُستخدم في convertLog (التاريخ) وفي خطاف lg الحي (data-service).
export function buildAuditEntry(action, detail, eid, actor = {}, opts = {}) {
  const mapped = mapAction(action);
  return {
    id: typeof opts.idFn === 'function' ? opts.idFn() : `audit-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    ts: typeof opts.ts === 'number' ? opts.ts : Date.now(),
    actor_u: actor.u ?? '',
    actor_name: actor.name ?? '',
    actor_role: actor.role ?? 'مدير',
    device: opts.device || '',
    action: mapped,
    entity_type: inferEntityType(mapped),
    entity_id: eid ?? null,
    company_id: opts.companyId ?? null,
    before: opts.before ?? null,
    after: opts.after ?? null,
    meta: { d: maskNidInText(detail ?? '') },
    result: DENIED_ACTIONS.has(mapped) ? 'denied' : 'ok',
  };
}
// S.log الأحدث أولاً ← سلسلة audit_log بالترتيب الزمني من GENESIS.
// يعيد {rows, genesis: {migrated, truncated_before}} — وtruncated_before
// هو طابع أقدم مدخل مرحَّل: كل ما قبله مفقود أصلًا (سقف الـ 400) ولا يُختلق.
export function convertLog(logEntries, opts = {}) {
  const hashFn = opts.hashFn;
  if (typeof hashFn !== 'function') throw new Error('convertLog: يلزم hashFn (sha256Sync في المتصفح، node:crypto في الاختبار)');
  let n = 0;
  const idFn = opts.idFn || (() => `log-${++n}`);
  const device = opts.device || '';
  const ordered = [...(logEntries || [])].reverse();
  const rows = [];
  for (const e of ordered) {
    const entry = buildAuditEntry(e.a, e.d, e.eid, { u: '', name: e.u ?? '', role: 'مدير' }, {
      idFn, device, ts: typeof e.t === 'number' ? e.t : 0,
    });
    rows.push(appendAudit(rows, entry, hashFn));
  }
  return {
    rows,
    genesis: {
      migrated: rows.length,
      truncated_before: rows.length ? rows[0].ts : null,
    },
  };
}

// ---------- جرد ما قبل الترحيل (الموجة 2ب، §6.4) ----------
// يسرد كل مفاتيح المستوى الأعلى وكل حقل فرعي في كل مجموعة وكل قيمة a
// في S.log — آليًا. أي حقل بلا عمود وبلا استثناء موثق = فرق غير مفسَّر.
// الاستثناءات الموثقة (خارج المخطط عمدًا):
export const EXCLUDED_FROM_VERIFY = {
  top: ['app', 'fm', 'nosi', 'insp', 'absence'],
  'tasks[]': ['nf', 'sn', 'doneAt'],
  'emps[]': ['docs', 'depX', 'wageHist', 'periods', 'inspMark', 'prevEmpId', 'nextEmpId', 'transferDate'], // wageHist: سجل الأجر المؤرخ في JSON الأساسي — خارج مخطط الظل العلائقي (لا عمود له) فلا يُعد انحرافاً // depX: قائمة مستندات إضافية (96 موظفاً حياً 2026-12-14) خارج المخطط — كانت سبب انحراف الظل الدائم في emp // periods/inspMark/روابط النقل: فترات سابقة وملحوظة التفتيش داخل JSON الأساسي بلا أعمدة في المرآة
  // الموجة 2ج — إصلاح الظل: حقول موثقة خارج المخطط دخلت البيانات
  // بعد 2ب (comReg/taxReg لشركتين أثناء اختبار نموذج 2) أو كانت
  // خارج المخطط أصلاً (photo/hist/docs للسيارة، at للكشف) — تُستثنى
  // من المقارنة كما في verify، وتُطبَّق في compareOutputs أيضاً.
  'companies[]': ['comReg', 'taxReg', 'comRegU'],
  'vehicles[]': ['photo', 'hist', 'docs'],
  'pay[]': ['at'],
};
export function inventoryS(S) {
  const topKeys = Object.keys(S || {});
  const fields = {};
  for (const [k, v] of Object.entries(S || {})) {
    if (Array.isArray(v)) {
      const set = new Set();
      v.forEach((it) => {
        if (it && typeof it === 'object') Object.keys(it).forEach((f) => set.add(f));
      });
      fields[k] = [...set].sort();
    } else if (v && typeof v === 'object') {
      fields[k] = Object.keys(v).sort();
    } else {
      fields[k] = ['<scalar>'];
    }
  }
  const logActions = [...new Set((S.log || []).map((e) => e.a))].sort();
  return { topKeys, fields, logActions };
}

// ---------- منع تكرار الموظف ودمج المكرر وتنظيف التفتيش (15.11.53) ----------
// الشخص واحد وملفه واحد: الرقم القومي (14 رقمًا) والرقم التأميني (4 أرقام
// فأكثر، حتى لا تُطابَق قيم تافهة) لا يتكرران في ملفين. التطابق عند التسجيل
// يفتح الملف الأصلي لفترة جديدة بدل إنشاء ملف ثانٍ، والمكرر القائم أصلًا
// يُدمج بهجرة آمنة (mergeDuplicateEmps) في ملف واحد بفتراته.
const arDigits = (v) => String(v ?? '')
  .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
  .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776)
  .replace(/\D/g, '');
export const normNameAr = (s) => String(s ?? '')
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/\s+/g, ' ').trim().toLowerCase();
const nidKey = (e) => { const d = arDigits(e && e.nid); return d.length === 14 ? d : ''; };
const insKey = (e) => { const d = arDigits(e && e.insno); return d.length >= 4 ? d : ''; };
// سلسلة النقل بين الشركات (prevEmpId/nextEmpId): أحدث ملف فيها هو الأصلي
// الحالي، فالتطابق مع ملف قديم منقول منه يُحسم لصالح آخر السلسلة.
function chainEnd(emps, e) {
  let cur = e, guard = 0;
  while (cur && cur.nextEmpId && guard++ < 50) {
    const nx = emps.find((x) => x.id === cur.nextEmpId);
    if (!nx || nx.id === cur.id) break;
    cur = nx;
  }
  return cur;
}
const linkedPair = (a, b) => a && b && (a.nextEmpId === b.id || b.nextEmpId === a.id
  || (a.prevEmpId && a.prevEmpId === b.id) || (b.prevEmpId && b.prevEmpId === a.id));
// بحث التكرار لأي مدخل تسجيل: يعيد {emp, byNid, byIns, conflict}.
// conflict = الرقم القومي لشخص والتأميني لشخص آخر — لا يُنشأ ولا يُربط شيء.
// حالات التسوية المالية ليست ملفات موظفين (بلا أرقام أصلًا) فتُستبعد.
export function findEmpByNumbers(emps, nid, insno, selfId) {
  const list = (emps || []).filter((e) => e && !e.settlement && e.id !== selfId);
  const nd = arDigits(nid), idg = arDigits(insno);
  const pick = (hits) => {
    if (!hits.length) return null;
    const ends = hits.map((e) => chainEnd(list.concat(emps || []), e));
    return ends.find((e) => e.status === 'active') || ends.sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')))[0];
  };
  const byNid = nd.length === 14 ? pick(list.filter((e) => nidKey(e) === nd)) : null;
  const byIns = idg.length >= 4 ? pick(list.filter((e) => insKey(e) === idg)) : null;
  if (byNid && byIns && byNid.id !== byIns.id && !linkedPair(byNid, byIns)) {
    return { emp: null, byNid, byIns, conflict: true };
  }
  return { emp: byNid || byIns || null, byNid, byIns, conflict: false };
}
// لقطة فترة تأمينية كاملة من ملف موظف (تُحفظ في emp.periods عند فتح فترة
// جديدة أو دمج ملف مكرر، فلا تضيع الفترة القديمة ولا تُكتب فوقها).
export function periodSnapshot(e) {
  if (!e) return null;
  const p = {};
  for (const k of ['cid', 'code', 'job', 'wage', 'start', 'end', 'status', 'rtype',
    'reqIn', 'reqInDate', 'reqInOfficer', 'inSt', 'inDt', 'inNote',
    'reqOut', 'reqOutDate', 'reqOutOfficer', 'outSt', 'outDt', 'outNote']) {
    if (e[k] !== undefined && e[k] !== '') p[k] = e[k];
  }
  p.empId = e.id;
  return p;
}
// أرشفة الفترة المنتهية داخل نفس الملف قبل بدء فترة جديدة فيه.
export function archiveEmpPeriod(emp, prev) {
  if (!emp || !prev || !prev.start) return false;
  emp.periods = Array.isArray(emp.periods) ? emp.periods : [];
  const snap = periodSnapshot(prev);
  const dup = emp.periods.some((p) => p.start === snap.start && (p.end || '') === (snap.end || '') && p.cid === snap.cid);
  if (!dup) emp.periods.push(snap);
  emp.periods.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
  return !dup;
}
const unionBy = (a, b, keyFn) => {
  const out = [], seen = new Set();
  for (const x of [...(a || []), ...(b || [])]) {
    const k = keyFn(x);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    out.push(x);
  }
  return out;
};
// هجرة دمج المكرر: مجموعات مرتبطة برقم قومي أو تأميني واحد تُدمج في ملف
// واحد (النشط، وإلا الأحدث) وباقي الملفات تصبح فترات في periods مع دمج
// المستندات والملاحظات والانتقالات وسجل الأجر، وإعادة توجيه سجل العمليات
// وسجل أسماء التفتيش للملف الباقي، وتسجيل الدمج في S.log.
// أمان: لا دمج إن وُجد أكثر من ملف نشط في المجموعة، أو تعارضت الأرقام
// (قومي واحد وتأميني مختلف أو العكس)، أو كانت الملفات مربوطة بنقل بين
// الشركات (سلسلة prev/next مقصودة) — تُترك وتُبلَّغ في skipped للمراجعة.
// idempotent: تشغيلها ثانيةً بعد الدمج لا يغيّر شيئًا.
export function mergeDuplicateEmps(S, opts = {}) {
  const report = { merged: [], skipped: [] };
  if (!S || !Array.isArray(S.emps)) return report;
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const emps = S.emps.filter((e) => e && !e.settlement);
  // union-find بالمفاتيح
  const parent = new Map(emps.map((e) => [e.id, e.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  for (const keyFn of [nidKey, insKey]) {
    const byKey = new Map();
    for (const e of emps) {
      const k = keyFn(e);
      if (!k) continue;
      if (byKey.has(k)) union(byKey.get(k), e.id); else byKey.set(k, e.id);
    }
  }
  const groups = new Map();
  for (const e of emps) {
    const r = find(e.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(e);
  }
  const removedIds = new Map(); // id المحذوف ← id الباقي
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const names = group.map((e) => e.name).join(' / ');
    const nids = new Set(group.map(nidKey).filter(Boolean));
    const inss = new Set(group.map(insKey).filter(Boolean));
    if (nids.size > 1 || inss.size > 1) { report.skipped.push({ names, reason: 'أرقام متعارضة داخل المجموعة' }); continue; }
    if (group.some((a) => group.some((b) => a.id !== b.id && linkedPair(a, b)))) {
      report.skipped.push({ names, reason: 'ملفات مربوطة بنقل بين الشركات' }); continue;
    }
    const actives = group.filter((e) => e.status === 'active');
    if (actives.length > 1) { report.skipped.push({ names, reason: 'أكثر من ملف نشط — يحتاج مراجعة يدوية' }); continue; }
    const keeper = actives[0]
      || [...group].sort((a, b) => String(b.end || b.start || '').localeCompare(String(a.end || a.start || '')))[0];
    const others = group.filter((e) => e.id !== keeper.id)
      .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
    for (const o of others) {
      archiveEmpPeriod(keeper, o);
      for (const p of (o.periods || [])) {
        if (!keeper.periods.some((x) => x.start === p.start && (x.end || '') === (p.end || '') && x.cid === p.cid)) keeper.periods.push(p);
      }
      keeper.docs = unionBy(keeper.docs, o.docs, (d) => d && d.id);
      keeper.notes = unionBy(keeper.notes, o.notes, (n) => n && (n.id || n.text));
      keeper.moves = unionBy(keeper.moves, o.moves, (m) => m && m.id);
      keeper.wageHist = unionBy(keeper.wageHist, o.wageHist, (w) => w && (w.from + '|' + w.wage));
      if (!keeper.inspMark && o.inspMark) keeper.inspMark = o.inspMark;
      for (const k of Object.keys(o)) {
        if (['id', 'docs', 'notes', 'moves', 'wageHist', 'periods', 'status', 'start', 'end'].includes(k)) continue;
        if ((keeper[k] === undefined || keeper[k] === '' || keeper[k] === null) && o[k] !== undefined && o[k] !== '') keeper[k] = o[k];
      }
      removedIds.set(o.id, keeper.id);
    }
    keeper.periods.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
    keeper._u = now;
    report.merged.push({ keeperId: keeper.id, name: keeper.name, removedIds: others.map((o) => o.id), periods: keeper.periods.length });
    S.log = Array.isArray(S.log) ? S.log : [];
    S.log.unshift({
      t: now, u: opts.actor || '', a: 'دمج ملف موظف مكرر',
      d: keeper.name + ' — اتدمجت ' + others.length + ' ملفات مكررة (نفس الرقم القومي/التأميني) في ملف واحد بفتراتها السابقة',
      eid: keeper.id,
    });
  }
  if (removedIds.size) {
    S.emps = S.emps.filter((e) => !removedIds.has(e.id));
    for (const l of (S.log || [])) if (l && removedIds.has(l.eid)) l.eid = removedIds.get(l.eid);
    for (const ins of ((S.insp && S.insp.list) || [])) {
      for (const r of (ins.nameReg || [])) if (r && removedIds.has(r.empId)) r.empId = removedIds.get(r.empId);
      for (const n of (ins.names || [])) if (n && removedIds.has(n.empId)) n.empId = removedIds.get(n.empId);
    }
  }
  return report;
}
// تنظيف التفتيش التلقائي: اسم في قائمة تفتيشة ومسجل موظفًا أصلًا (تطابق
// قوي برقم قومي/تأميني، أو اسم كامل مطابق في نفس الشركة بلا تعارض أرقام)
// يتشال من القائمة ويتسجل في سجل التفتيشة (nameReg + log) وتتثبت في ملف
// الموظف ملحوظة إنه داخل بتفتيش بتاريخها ومفتشها. «مناقضة» و«تسوية مالية»
// لا تُمسّان تلقائيًا (اختيار مقصود يبقي الاسم مفتوحًا/مقفلًا بتسوية).
export function cleanupInspRegistered(S, opts = {}) {
  const report = { removed: [] };
  if (!S || !S.insp || !Array.isArray(S.insp.list) || !Array.isArray(S.emps)) return report;
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const dmy = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); };
  const compName = (cid) => { const c = (S.companies || []).find((x) => x.id === cid); return c ? c.name : ''; };
  for (const ins of S.insp.list) {
    if (!Array.isArray(ins.names) || !ins.names.length) continue;
    const keep = [];
    for (const n of ins.names) {
      if (!n || n.state === 'مناقضة' || n.state === 'تسوية مالية') { keep.push(n); continue; }
      let emp = n.empId ? S.emps.find((e) => e.id === n.empId && !e.settlement) : null;
      if (!emp) {
        const found = findEmpByNumbers(S.emps, n.nid, n.insno, '');
        if (found.emp) emp = found.emp;
        else if (!found.conflict) {
          const nm = normNameAr(n.name);
          const nn = arDigits(n.nid), ni = arDigits(n.insno);
          if (nm.length >= 4) {
            emp = S.emps.find((e) => !e.settlement && e.cid === ins.cid && normNameAr(e.name) === nm
              && !(nn.length === 14 && nidKey(e) && nidKey(e) !== nn)
              && !(ni.length >= 4 && insKey(e) && insKey(e) !== ni)) || null;
          }
        }
      }
      if (!emp) { keep.push(n); continue; }
      if (!emp.inspMark) {
        emp.inspMark = { inspId: ins.id, date: ins.date, inspector: ins.inspector || '', comp: compName(ins.cid), convDate: today };
      }
      const noteTxt = 'دخل تأمينات بتفتيشة بتاريخ ' + dmy(ins.date)
        + (ins.inspector ? '، المفتش ' + ins.inspector : '')
        + (compName(ins.cid) ? ' — ' + compName(ins.cid) : '')
        + '، واتسجل موظف واتشال من أسماء التفتيش بتاريخ ' + dmy(today) + '.';
      emp.notes = Array.isArray(emp.notes) ? emp.notes : [];
      if (!emp.notes.some((x) => x && x.text === noteTxt)) {
        emp.notes.push({ id: 'nt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), u: opts.actor || '', text: noteTxt, pin: true, arch: false });
      }
      ins.nameReg = Array.isArray(ins.nameReg) ? ins.nameReg : [];
      if (!ins.nameReg.some((x) => x.id === n.id)) {
        ins.nameReg.unshift({ id: n.id, name: n.name, state: 'اتسجل موظف واتشال تلقائيًا', date: today, empId: emp.id });
      }
      ins.log = Array.isArray(ins.log) ? ins.log : [];
      ins.log.unshift({ date: today, text: n.name + ' اتسجل موظف أصلًا واتشال من أسماء التفتيش تلقائيًا — تفتيشة ' + dmy(ins.date) + (ins.inspector ? '، المفتش ' + ins.inspector : '') });
      report.removed.push({ inspId: ins.id, name: n.name, empId: emp.id });
    }
    ins.names = keep;
  }
  if (report.removed.length) {
    S.log = Array.isArray(S.log) ? S.log : [];
    S.log.unshift({
      t: Date.now(), u: opts.actor || '', a: 'تنظيف أسماء تفتيش مسجلة',
      d: 'اتشال ' + report.removed.length + ' اسم مسجل موظف أصلًا من قوائم التفتيش واتسجل في سجل كل تفتيشة',
      eid: '',
    });
  }
  return report;
}
