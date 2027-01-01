// وضع الظل — الموجة 2ج (§4).
// مثيلا قراءة (قديم فوق S، جديد فوق SQL)، ومقارنة مخرجات، وقلب
// بمفتاح لكل شاشة. لا يقرأ ولا يكتب أي مصدر بنفسه: المتصل يمرّر
// المخرجات، وهنا المقارنة والتقرير والمفاتيح فقط — فيبقى نقيًا
// وقابلًا للاختبار في Node بلا DOM وبلا localStorage حقيقي.
// الشاشات (§4.1) — لوحة التحكم أخيرة عمداً:
//   dash, comp, emp, req, rec, fin, cars, tasks, log
import { toJSON, verify, EXCLUDED_FROM_VERIFY } from './convert.js';
import { canonicalRowsHash } from './mirror.js';
export const SHADOW_SCREENS = ['dash', 'comp', 'emp', 'req', 'rec', 'fin', 'cars', 'tasks', 'log'];

// مفتاح القلب لكل شاشة: ins_read_<screen> = 'json' | 'sql'.
// الافتراضي json دائماً (لا قلب صامت). القراءة من SQL لا تُفعَّل
// إلا بعد مطابقة ظل نظيفة لتلك الشاشة (تقرير C-5) وقرار صريح.
export const flipKey = (screen) => `ins_read_${screen}`;
export function readFlip(storage, screen) {
  try {
    const v = storage.getItem(flipKey(screen));
    return v === 'sql' ? 'sql' : 'json';
  } catch {
    return 'json';
  }
}
export function setFlip(storage, screen, value) {
  const v = value === 'sql' ? 'sql' : 'json';
  try {
    storage.setItem(flipKey(screen), v);
  } catch { /* تخزين غير متاح — يبقى json */ }
  return v;
}

// ---------- مقارنة المخرجات (§4.2) ----------
// مقارنة عميقة مع تسامح رقمي للمال (معيار القرش الواحد: 0.01 جنيه).
// المصفوفات تُقارن بالترتيب (ترتيب العرض جزء من العقد)؛ والكائنات
// تُقارن بالمفاتيح. تعيد {ok, diffs: [{path, old, new, kind}]} —
// بحد أقصى 20 فرقاً حتى لا يغرق التقرير.
// kinds: 'missing' (مفتاح/عنصر في القديم فقط)، 'extra' (في الجديد
// فقط)، 'value' (قيمة مختلفة)، 'type' (نوع مختلف).
const MONEY_TOL = 0.01;
const MAX_DIFFS = 20;

// الموجة 2ج — إصلاح الظل: حقول موثقة خارج المخطط (EXCLUDED_FROM_VERIFY)
// لا يخزّنها التحويل أصلاً، فظهورها في الطرف القديم فقط ليس فرقاً.
// تُسقَط من المقارنة حسب شاشة المقارنة (label) أينما ظهرت في العمق —
// فمخرجات كل شاشة تحمل كائنات مجموعاتها (موظفون في hires/leaves
// وit، وشركات/كشوف في المطابقة). بلا label لا استثناء (اختبارات
// المقارنة العامة تمر بـ '').
const SHADOW_EXCLUDED = (() => {
  const pick = (...groups) => {
    const s = new Set();
    for (const g of groups) for (const k of (EXCLUDED_FROM_VERIFY[g] || [])) s.add(k);
    return s;
  };
  return {
    dash: pick('emps[]'),
    comp: pick('companies[]'),
    emp: pick('emps[]'),
    req: new Set(),
    rec: pick('pay[]', 'emps[]'),
    fin: new Set(),
    cars: pick('vehicles[]'),
    tasks: pick('tasks[]'),
    log: new Set(),
  };
})();

function isMoneyKey(path) {
  // يشمل عناصر المصفوفات (wage[0] في series/moData) — فغبار الجمع
  // العائم يختلف بترتيب الجمع، والتسامح قرش واحد.
  return /(^|\.)(w|a|b|t|wage|ded|tot|exp|act)(\[\d+\])?$/.test(path) || /\.rows\[\d+\]\.(wage|ded)$/.test(path);
}
function numEq(a, b, path) {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b;
  // +1e-9 لغبار الفاصلة العائمة: 100.01-100 = 0.010000000000005116
  // في JS — ففرق القرش الواحد نفسه يجب أن يمر.
  if (isMoneyKey(path)) return Math.abs(a - b) <= MONEY_TOL + 1e-9;
  return a === b;
}
export function compareOutputs(oldOut, newOut, label) {
  const diffs = [];
  const excluded = SHADOW_EXCLUDED[label] || null;
  const push = (path, oldV, newV, kind) => {
    if (diffs.length < MAX_DIFFS) diffs.push({ path, old: oldV, new: newV, kind });
  };
  const walk = (o, n, path) => {
    if (diffs.length >= MAX_DIFFS) return;
    if (typeof o === 'number' && typeof n === 'number') {
      if (!numEq(o, n, path)) push(path, o, n, 'value');
      return;
    }
    if (o === n) return;
    if (o === null || n === null || typeof o !== typeof n) {
      // الأرقام 0 مقابل '' في حقل مالي فارغ: يُعامل كتساوٍ (wage '').
      if ((o === '' && n === 0) || (o === 0 && n === '')) return;
      // حقل غائب (undefined) مقابل حقل فارغ ('' أو null): تساوٍ —
      // fromRow يملأ كل الحقول بـ '' بينما كائن S قد يفتقد حقلاً
      // لم يُدخل قط (سجلات قديمة)؛ والفرق شكلي لا بيانات.
      if ((o === undefined || o === null) && (n === '' || n === null)) return;
      if ((n === undefined || n === null) && (o === '' || o === null)) return;
      push(path, o, n, typeof o !== typeof n ? 'type' : 'value');
      return;
    }
    if (Array.isArray(o) && Array.isArray(n)) {
      if (o.length !== n.length) push(path + '.length', o.length, n.length, 'value');
      const len = Math.min(o.length, n.length);
      for (let i = 0; i < len; i++) walk(o[i], n[i], `${path}[${i}]`);
      return;
    }
    if (typeof o === 'object') {
      const keys = new Set([...Object.keys(o), ...Object.keys(n)]);
      for (const k of keys) {
        // حقل موثق خارج المخطط لهذه الشاشة — يُسقَط من الطرفين.
        if (excluded && excluded.has(k)) continue;
        // مفتاح غائب مقابل قيمة فارغة (''/null): تساوٍ شكلي (انظر أعلاه).
        if (!(k in o) && (n[k] === '' || n[k] === null || n[k] === undefined)) continue;
        if (!(k in n) && (o[k] === '' || o[k] === null || o[k] === undefined)) continue;
        if (!(k in o)) push(path ? `${path}.${k}` : k, undefined, n[k], 'extra');
        else if (!(k in n)) push(path ? `${path}.${k}` : k, o[k], undefined, 'missing');
        else walk(o[k], n[k], path ? `${path}.${k}` : k);
      }
      return;
    }
    push(path, o, n, 'value');
  };
  walk(oldOut, newOut, label || '');
  return { ok: diffs.length === 0, diffs };
}

// ---------- تفصيل الفروق (§4.2 — الموجة 2ج، إصلاح الظل) ----------
// تنسيق أول 3 فروق لكل شاشة فاشلة بصيغة `path: old → new (kind)`
// (كل فرق مقتطع ~120 حرفاً، والإجمالي بسقف ~2000 حرف) — للصقها في
// رسالة «فحص الظل (2ج)» في سجل العمليات وسجل الكونسول؛ فالتقرير
// نفسه يسجّل العدد فقط. دالة نقية تُختبر ذهبياً (C-9.7).
export function formatShadowDiffs(report) {
  const entries = report && typeof report.entries === 'function' ? report.entries() : [];
  const fmt = (v) => {
    let s;
    try { s = typeof v === 'string' ? v : JSON.stringify(v); } catch { s = String(v); }
    if (s === undefined) s = 'undefined';
    return s.length > 120 ? s.slice(0, 120) + '…' : s;
  };
  const parts = [];
  let total = 0;
  for (const e of entries) {
    if (!e || e.ok || !Array.isArray(e.diffs) || !e.diffs.length) continue;
    const line = `${e.screen}: ` + e.diffs.slice(0, 3)
      .map((d) => `${d.path}: ${fmt(d.old)} → ${fmt(d.new)} (${d.kind})`)
      .join('؛ ');
    parts.push(line);
    total += line.length;
    if (total >= 2000) break;
  }
  return parts.join(' | ').slice(0, 2000);
}

// ---------- تقرير الظل (§4.2) ----------
// سجل في الذاكرة لنتائج المقارنات (شاشة × استعلام): يُبنى عند البدء
// (الفحص الذاتي) وعند كل استدعاء shadow(screen) من الغراء.
// لا يكتب localStorage بنفسه — الغراء يقرر أين يُحفظ الملخص.
export function createShadowReport() {
  const entries = [];
  return {
    // كل فحص ذاتي تقريره وحده: بلا تصفير تتراكم نتائج التشغيلات
    // السابقة في الملخص (انحراف قديم يبقى «2 من 18» بعد إصلاحه).
    reset() { entries.length = 0; },
    record(screen, query, result) {
      entries.push({ screen, query, ok: result.ok, diffs: result.diffs, at: Date.now() });
      return result;
    },
    entries() {
      return entries.slice();
    },
    summary() {
      const byScreen = {};
      for (const e of entries) {
        const s = (byScreen[e.screen] = byScreen[e.screen] || { total: 0, ok: 0, diffs: 0 });
        s.total += 1;
        if (e.ok) s.ok += 1;
        s.diffs += e.diffs.length;
      }
      return {
        total: entries.length,
        ok: entries.filter((e) => e.ok).length,
        screens: byScreen,
        allOk: entries.length > 0 && entries.every((e) => e.ok),
      };
    },
    screenOk(screen) {
      const es = entries.filter((e) => e.screen === screen);
      return es.length > 0 && es.every((e) => e.ok);
    },
  };
}

// ---------- لقطة التوافق (§7 — ما قبل العقد) ----------
// تقارن S الحي مع ما تعيد بناءه المرآة من صفوفها: toJSON(rows)
// مقابل S بعد التطبيع (نفس معيار verify في convert.js)، مع هاش
// قانوني لكل مجموعة. تُستخدم قبل أي خطوة عقد (C-7)، وتُحفظ
// نتيجتها في app_meta عند التنفيذ الفعلي.
// rows: صفوف المرآة كما تعيدها readAllRows (كل المجموعات).
// تعيد {ok, problems, counts, groupHashes, rebuiltCounts}.
export function compatSnapshot(S, rows, hashFn) {
  const rep = verify(S, rows);
  const groupHashes = {};
  for (const [k, v] of Object.entries(rows || {})) {
    if (Array.isArray(v)) groupHashes[k] = canonicalRowsHash(v, hashFn);
  }
  const rebuilt = toJSON(rows);
  return {
    ok: rep.ok,
    problems: rep.problems,
    counts: rep.counts,
    groupHashes,
    rebuiltCounts: {
      companies: (rebuilt.companies || []).length,
      emps: (rebuilt.emps || []).length,
      reqs: (rebuilt.reqs || []).length,
      pay: (rebuilt.pay || []).length,
      tasks: (rebuilt.tasks || []).length,
      cars: (rebuilt.cars || []).length,
    },
  };
}
