// مستودعات الكتابة الجديدة — الموجة 2ب (§3.4).
// دوال نقية تغيّر S في مكانه (نمط التطبيق: تعديل ← lg ← save) وتفرض
// قواعد المخطط قبل الكتابة: الأجور بالقروش (بحد أقصى رقمين عشريين،
// وإلا تُرفض الكتابة لا تُقرَّب صامتًا)، والحذف الناعم (الحذف من S
// يتبعه حذف ناعم في المرآة عبر الدمج — لا حذف فعلي في 2ب)، والقواعد
// المؤرخة (تغيير cfg يغلق الصف المفتوح ويفتح صفًا جديدًا في المرآة).
// لا تستدعي save() بنفسها أبدًا — التطبيق يستدعيها كالمعتاد، والمرآة
// تتبع عبر خطاف save(). كل دالة تعيد {ok:true,...} أو {ok:false,error}.
import { toPiasters, setWagePeriod, ensureWageHist } from './rules.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasAtMostTwoDecimals = (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9;

// الأجر يجب أن يكون عددًا غير سالب بحد أقصى رقمين عشريين (قرش واحد).
// يعيد القروش الصحيحة، أو {ok:false,error}.
export function validateWage(wage) {
  if (!isNum(wage) || wage < 0) return { ok: false, error: 'الأجر يجب أن يكون عددًا غير سالب' };
  if (!hasAtMostTwoDecimals(wage)) return { ok: false, error: 'الأجر يحوي أكثر من رقمين عشريين — القروش وحدة الحساب' };
  return { ok: true, piasters: toPiasters(wage) };
}

const findEmp = (S, id) => (S.emps || []).find((e) => e.id === id);
const findCompany = (S, id) => (S.companies || []).find((c) => c.id === id);

// ---------- الموظفون ----------
export function addEmployee(S, emp, opts = {}) {
  if (!emp || !String(emp.name || '').trim()) return { ok: false, error: 'اسم الموظف مطلوب' };
  const w = validateWage(emp.wage ?? 0);
  if (!w.ok) return w;
  if (emp.cid && !findCompany(S, emp.cid)) return { ok: false, error: `لا توجد شركة بالمعرف ${emp.cid}` };
  const id = emp.id || (typeof opts.uidFn === 'function' ? opts.uidFn() : `emp-${Date.now()}`);
  if (findEmp(S, id)) return { ok: false, error: `موظف بالمعرف ${id} موجود بالفعل` };
  const row = { ...emp, id, wage: emp.wage ?? 0, status: emp.status || 'active' }; ensureWageHist(row, row.start && row.start > '2026-12-01' ? row.start : undefined);
  (S.emps || (S.emps = [])).push(row);
  return { ok: true, id, employee: row };
}
export function setEmployeeWage(S, id, newWage) {
  const e = findEmp(S, id);
  if (!e) return { ok: false, error: `لا يوجد موظف بالمعرف ${id}` };
  const w = validateWage(newWage);
  if (!w.ok) return w;
  const before = { wage: e.wage };
  setWagePeriod(e, { from: new Date().toISOString().slice(0,10), wage: newWage, reason: 'تعديل أجر', source: 'ملف الموظف' });
  return { ok: true, before, after: { wage: newWage } };
}
export function updateEmployee(S, id, patch) {
  const e = findEmp(S, id);
  if (!e) return { ok: false, error: `لا يوجد موظف بالمعرف ${id}` };
  if (patch.wage !== undefined) {
    const w = validateWage(patch.wage);
    if (!w.ok) return w;
  }
  if (patch.cid !== undefined && patch.cid && !findCompany(S, patch.cid)) {
    return { ok: false, error: `لا توجد شركة بالمعرف ${patch.cid}` };
  }
  const before = { wage: e.wage, cid: e.cid, status: e.status };
  const wagePatch = patch.wage; Object.assign(e, patch);
  if (wagePatch !== undefined && wagePatch !== before.wage) setWagePeriod(e, { from: new Date().toISOString().slice(0,10), wage: wagePatch, reason: 'تعديل أجر', source: 'ملف الموظف' });
  return { ok: true, before, after: { wage: e.wage, cid: e.cid, status: e.status } };
}
export function resignEmployee(S, id, opts = {}) {
  const e = findEmp(S, id);
  if (!e) return { ok: false, error: `لا يوجد موظف بالمعرف ${id}` };
  if (e.status === 'resigned') return { ok: false, error: 'الموظف مستقيل بالفعل' };
  const before = { status: e.status, end: e.end, rtype: e.rtype };
  e.status = 'resigned';
  e.end = opts.date || '';
  e.rtype = opts.rtype || '';
  return { ok: true, before, after: { status: 'resigned', end: e.end, rtype: e.rtype } };
}
// الحذف من S فقط؛ المرآة تحذفه ناعمًا (deleted_at) عند الدمج —
// لا حذف فعلي من أي مخزن في 2ب.
export function deleteEmployee(S, id) {
  const i = (S.emps || []).findIndex((e) => e.id === id);
  if (i < 0) return { ok: false, error: `لا يوجد موظف بالمعرف ${id}` };
  const [removed] = S.emps.splice(i, 1);
  return { ok: true, before: { name: removed.name, wage: removed.wage, cid: removed.cid } };
}

// ---------- الشركات ----------
export function addCompany(S, company, opts = {}) {
  if (!company || !String(company.name || '').trim()) return { ok: false, error: 'اسم الشركة مطلوب' };
  const id = company.id || (typeof opts.uidFn === 'function' ? opts.uidFn() : `com-${Date.now()}`);
  if (findCompany(S, id)) return { ok: false, error: `شركة بالمعرف ${id} موجودة بالفعل` };
  const row = { ...company, id };
  (S.companies || (S.companies = [])).push(row);
  return { ok: true, id, company: row };
}
export function updateCompany(S, id, patch) {
  const c = findCompany(S, id);
  if (!c) return { ok: false, error: `لا توجد شركة بالمعرف ${id}` };
  const before = { name: c.name, no: c.no, sector: c.sector, addr: c.addr };
  Object.assign(c, patch);
  return { ok: true, before, after: { name: c.name, no: c.no, sector: c.sector, addr: c.addr } };
}
export function deleteCompany(S, id) {
  const i = (S.companies || []).findIndex((c) => c.id === id);
  if (i < 0) return { ok: false, error: `لا توجد شركة بالمعرف ${id}` };
  if ((S.emps || []).some((e) => e.cid === id)) {
    return { ok: false, error: 'الشركة بها موظفون — انقلهم أو احذفهم أولاً' };
  }
  const [removed] = S.companies.splice(i, 1);
  return { ok: true, before: { name: removed.name } };
}

// ---------- طلبات الدخول ----------
export function addRequest(S, req, opts = {}) {
  if (!req || !String(req.name || '').trim()) return { ok: false, error: 'اسم الطلب مطلوب' };
  const id = req.id || (typeof opts.uidFn === 'function' ? opts.uidFn() : `req-${Date.now()}`);
  const row = { ...req, id, status: req.status || '' };
  (S.reqs || (S.reqs = [])).push(row);
  return { ok: true, id, request: row };
}
export function setRequestStatus(S, id, status) {
  const q = (S.reqs || []).find((x) => x.id === id);
  if (!q) return { ok: false, error: `لا يوجد طلب بالمعرف ${id}` };
  if (!String(status || '').trim()) return { ok: false, error: 'الحالة مطلوبة' };
  const before = { status: q.status };
  q.status = status;
  return { ok: true, before, after: { status } };
}

// ---------- كشوف المرتبات (Q5) ----------
// إعادة الاستيراد: تُستبدل تشغيلة الملف+الشهر نفسها (كما يفعل impP
// اليوم) بمعرّف جديد — فالمرآة تحذف القديمة ناعمًا وتدرج الجديدة،
// ويُحفظ التاريخ بدل فقده.
export function importPayroll(S, sheet, opts = {}) {
  if (!sheet || !sheet.month || !Array.isArray(sheet.rows) || !sheet.rows.length) {
    return { ok: false, error: 'الكشف يحتاج شهرًا وصفوفًا' };
  }
  const uidFn = typeof opts.uidFn === 'function' ? opts.uidFn : () => `pay-${Date.now()}`;
  const list = S.pay || (S.pay = []);
  const replaced = list.filter((b) => b.file === sheet.file && b.month === sheet.month).map((b) => b.id);
  S.pay = list.filter((b) => !(b.file === sheet.file && b.month === sheet.month));
  const row = { id: uidFn(), cid: sheet.cid || '', lbl: sheet.lbl || '', month: sheet.month, file: sheet.file || '', rows: sheet.rows, at: sheet.at || '' };
  S.pay.push(row);
  return { ok: true, id: row.id, replaced };
}
export function deletePayroll(S, id) {
  const i = (S.pay || []).findIndex((b) => b.id === id);
  if (i < 0) return { ok: false, error: `لا يوجد كشف بالمعرف ${id}` };
  const [removed] = S.pay.splice(i, 1);
  return { ok: true, before: { month: removed.month, file: removed.file, rows: (removed.rows || []).length } };
}
export function clearPayrollMonth(S, month) {
  const before = (S.pay || []).filter((b) => b.month === month).length;
  S.pay = (S.pay || []).filter((b) => b.month !== month);
  return { ok: true, before: { month, sheets: before } };
}

// ---------- المهام والسيارات ----------
export function addTask(S, task, opts = {}) {
  if (!task || !String(task.title || '').trim()) return { ok: false, error: 'عنوان المهمة مطلوب' };
  const id = task.id || (typeof opts.uidFn === 'function' ? opts.uidFn() : `tsk-${Date.now()}`);
  const row = { ...task, id, done: !!task.done };
  (S.tasks || (S.tasks = [])).push(row);
  return { ok: true, id, task: row };
}
export function updateTask(S, id, patch) {
  const x = (S.tasks || []).find((t) => t.id === id);
  if (!x) return { ok: false, error: `لا توجد مهمة بالمعرف ${id}` };
  Object.assign(x, patch);
  return { ok: true };
}
export function deleteTask(S, id) {
  const i = (S.tasks || []).findIndex((t) => t.id === id);
  if (i < 0) return { ok: false, error: `لا توجد مهمة بالمعرف ${id}` };
  S.tasks.splice(i, 1);
  return { ok: true };
}
export function addVehicle(S, car, opts = {}) {
  if (!car || !String(car.plate || '').trim()) return { ok: false, error: 'لوحة السيارة مطلوبة' };
  const id = car.id || (typeof opts.uidFn === 'function' ? opts.uidFn() : `car-${Date.now()}`);
  const row = { ...car, id };
  (S.cars || (S.cars = [])).push(row);
  return { ok: true, id, vehicle: row };
}
export function updateVehicle(S, id, patch) {
  const c = (S.cars || []).find((x) => x.id === id);
  if (!c) return { ok: false, error: `لا توجد سيارة بالمعرف ${id}` };
  Object.assign(c, patch);
  return { ok: true };
}
export function deleteVehicle(S, id) {
  const i = (S.cars || []).findIndex((x) => x.id === id);
  if (i < 0) return { ok: false, error: `لا توجد سيارة بالمعرف ${id}` };
  S.cars.splice(i, 1);
  return { ok: true };
}

// ---------- القواعد المؤرخة (§3.4) ----------
// تغيير cfg يغلق صف القواعد المفتوح ويفتح صفًا جديدًا في المرآة
// (applyRulesGroup) — لا إعادة كتابة للتاريخ.
export function updateRules(S, patch) {
  const cfg = S.cfg || (S.cfg = {});
  const before = { min: cfg.min, max: cfg.max, emp: cfg.emp, er: cfg.er };
  const next = { ...before, ...patch };
  if (next.min !== undefined && next.max !== undefined && +next.min > +next.max) {
    return { ok: false, error: 'الحد الأدنى للأجر أكبر من الحد الأقصى' };
  }
  for (const k of ['emp', 'er']) {
    if (next[k] !== undefined && (+next[k] < 0 || +next[k] > 100)) {
      return { ok: false, error: `نسبة ${k} يجب أن تكون بين 0 و100` };
    }
  }
  Object.assign(cfg, patch);
  return { ok: true, before, after: { min: cfg.min, max: cfg.max, emp: cfg.emp, er: cfg.er } };
}

// ---------- المستخدمون (ins_users — خارج S) ----------
export function createUser(users, u) {
  if (!u || !String(u.u || '').trim()) return { ok: false, error: 'اسم المستخدم مطلوب' };
  if ((users || []).some((x) => x.u === u.u)) return { ok: false, error: `المستخدم ${u.u} موجود بالفعل` };
  const row = { ...u };
  users.push(row);
  return { ok: true, user: row };
}
export function deleteUser(users, username) {
  const i = (users || []).findIndex((x) => x.u === username);
  if (i < 0) return { ok: false, error: `لا يوجد مستخدم ${username}` };
  const [removed] = users.splice(i, 1);
  return { ok: true, before: { name: removed.name, role: removed.role } };
}
