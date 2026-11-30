// واجهة DataService — الموجة 2أ (غلاف قراءة فوق S، §5.3 في المسودة).
// في 2أ: كل قارئ جديد يستخدم هذه الواجهة، والقراء القدامى يبقون على S
// مباشرة. لا كتابة جديدة ولا تغيير سلوك — الكتابة تمرّر إلى save()
// القديمة عبر hooks.save (تُحقن من التطبيق عند الربط في 2ب).
// شرط صارم: لا قراءة لـ S ولا localStorage ولا window داخل aman-core —
// الواجهة هنا هي الحد الوحيد، وتستقبل المخزن كمعامل.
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
  DEFAULT_RULES,
  CFS,
} from './rules.js';
import { toRows, toJSON, verify as verifyConversion } from './convert.js';
import { verifyAuditChain } from './audit.js';

const daysBetween = (from, to) => Math.ceil((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 864e5);

export function createDataService(store, hooks = {}) {
  const S = store;
  const rules = () => S.cfg || DEFAULT_RULES;
  return {
    employees: {
      list: (opts = {}) => {
        let l = (S.emps || []).slice();
        if (opts.companyId) l = l.filter((e) => e.cid === opts.companyId);
        if (opts.activeOnly) l = l.filter((e) => e.status === 'active');
        if (opts.deleted === false) l = l.filter((e) => !e.deleted_at);
        return l;
      },
      get: (id) => (S.emps || []).find((e) => e.id === id) || null,
      byCompany: (cid) => (S.emps || []).filter((e) => e.cid === cid),
      active: () => (S.emps || []).filter((e) => e.status === 'active'),
      stats: (cid) => stats(S.emps || [], cid, rules()),
      calc: (e) => calc(e, rules()),
      confirm: (e) => cfOf(e),
      stateOf: (e, kind) => stateOf(e, kind, CFS),
      hasProblem: (e, kind) => hasProblem(e, kind, CFS),
      inScope: (e, kind) => inScope(e, kind),
    },
    companies: {
      list: () => (S.companies || []).slice(),
      get: (id) => (S.companies || []).find((c) => c.id === id) || null,
      stats: (cid) => stats(S.emps || [], cid, rules()),
    },
    requests: {
      list: (status) => {
        const l = (S.reqs || []).slice();
        return status ? l.filter((q) => q.status === status) : l;
      },
      get: (id) => (S.reqs || []).find((q) => q.id === id) || null,
    },
    payroll: {
      runs: (month) => {
        const l = (S.pay || []).slice();
        return month ? l.filter((b) => b.month === month) : l;
      },
      items: (runId) => {
        const run = (S.pay || []).find((b) => b.id === runId);
        return run ? (run.rows || []).slice() : [];
      },
      match: (month) => reconAll({ emps: S.emps || [], pay: S.pay || [], companies: S.companies || [] }, month, rules()),
      entitled: (e, mo) => insIn(e, mo),
    },
    vehicles: {
      list: () => (S.cars || []).slice(),
      expiring: (days, today) => {
        const now = today || new Date().toISOString().slice(0, 10);
        return (S.cars || []).filter((c) =>
          [c.licExp, c.insExp, c.inspExp].some((d) => d && daysBetween(now, d) >= 0 && daysBetween(now, d) <= days),
        );
      },
    },
    tasks: {
      list: () => (S.tasks || []).slice(),
      today: (today) => {
        const now = today || new Date().toISOString().slice(0, 10);
        return (S.tasks || []).filter((x) => !x.done && x.due === now);
      },
    },
    rules: {
      // في 2أ: قاعدة واحدة من cfg الحالية (صف البذرة). الصفوف المؤرخة في 2ب.
      at: (date) => ruleAt([ruleFromCfg(rules())], date),
      current: () => ruleFromCfg(rules()),
    },
    audit: {
      // في 2أ: القراءة من S.log القائم (بلا سلسلة تجزئة — التحويل إلى
      // audit_log مهمة 2ب). verifyChain يعمل على صفوف audit_log الجديدة.
      list: (opts = {}) => {
        const l = (S.log || []).slice();
        return opts.action ? l.filter((x) => x.a === opts.action) : l;
      },
      verifyChain: (entries, hashFn) => verifyAuditChain(entries, hashFn),
    },
    // الكتابة — تمرير إلى save() القديمة كما هي (بلا تغيير سلوك في 2أ).
    save: () => {
      if (typeof hooks.save === 'function') return hooks.save();
      throw new Error('DataService.save: لم تُربط دالة الحفظ بعد (تُحقن من التطبيق في 2ب)');
    },
    // التحويل التجريبي (§6) — أداة تحقق، لا ترحيل.
    convert: {
      toRows: (extra) => toRows(S, extra),
      toJSON: (rows) => toJSON(rows),
      verify: (rows, extra) => verifyConversion(S, rows, extra),
    },
  };
}
