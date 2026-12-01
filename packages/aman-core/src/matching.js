// طبقة ثقة المطابقة — الموجة 4، الخطوة 4-3 (§4.6 من مسودة الموجة 4 + ADR-036).
// دوال نقية فوق نتيجة reconAll — لا تمس محرك المطابقة نفسه إطلاقاً:
// المحرك يقرر «مَن يطابق مَن»، وهذه الطبقة تقرر «بأي ثقة» و«هل يُطبَّق
// تلقائياً أم يُحال لطابور المراجعة» و«ماذا قرر البشر».
//
// درجات الثقة (الافتراضية — والعتبات في الإعدادات لا في الكود):
//   1.00 — الرقم القومي مطابق تماماً (تلقائي).
//   0.95 — الكود مطابق تماماً (تلقائي).
//   0.70 — الاسم المطبَّع + الشركة مطابقان (مراجعة — يظهر في الطابور
//          افتراضياً مقبولاً مع تمييز).
//   0.60 — اسم فقط بلا شركة مطابقة (مراجعة إجبارية — لا يُطبَّق تلقائياً).
// ملاحظة: «تقارب جزئي» في المسودة لا ينتجه reconAll اليوم — مطابقة
// الاسم فيه مساواة تامة بعد التطبيع (nm)، فالصف باسم قريب دون مساواة
// لا يطابق أي موظف أصلاً ويظهر «خصم على اسم غير مسجل» لا في الطابور؛
// الدرجة < 0.70 اليوم هي الاسم فقط، وأي مطابقة تقريبية مستقبلية تأخذ
// درجة دون 0.70 بالتعريف نفسه.
//
// الشركة: تُقارن بتسمية الكشف (pc = اسم الكشف، bl) مع اسم شركة الموظف
// (cn) — الكشف نفسه بلا cid موثوق في البيانات (impP يحفظ cid فارغاً)،
// فتسمية الكشف هي ما يراه المستخدم وما يطابق اسم الشركة عادةً.
// ثقة البند = أدنى ثقة بين صفوفه (أضعف حلقة)، وسببها سبب ذلك الصف.
export const MATCH_CONFIDENCE = {
  NID: 1,
  CODE: 0.95,
  NAME_COMPANY: 0.7,
  NAME_ONLY: 0.6,
};
export const MATCH_AUTO_DEFAULT = 0.95;
// إجراء السجل لرارات المراجعة — يُترجم في convert.js إلى payroll.review.
export const MATCH_REVIEW_LOG_ACTION = 'مراجعة مطابقة';
export const MATCH_REVIEW_DECISIONS = ['confirm', 'reject', 'reassign'];
export const MATCH_DECISION_LABELS = {
  confirm: 'تأكيد',
  reject: 'رفض',
  reassign: 'اختيار موظف آخر',
};

// تطبيع الاسم — نسخة حرفية من nm() داخل reconAll (index.html) حتى
// تتفق الطبقة مع المحرك على ما هو «مطابق بالاسم» حرفاً بحرف.
export function normalizeMatchName(s) {
  return String(s || '')
    .replace(/[\s\u064B-\u065F]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

// قراءة عتبة التلقائي من الإعدادات (ins_match_conf): عدد في (0, 1]،
// وأي قيمة أخرى (فارغة/نص/خارج النطاق) تعود للافتراضي 0.95.
export function parseMatchConf(raw, fallback = MATCH_AUTO_DEFAULT) {
  const v = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (!Number.isFinite(v) || v <= 0 || v > 1) return fallback;
  return v;
}

// اسم شركة موظف من سياق الشركات (مصفوفة أو خريطة أو دالة).
export function companyNameFor(companies, cid) {
  if (!companies || !cid) return '';
  if (typeof companies === 'function') {
    try { return String(companies(cid) || ''); } catch { return ''; }
  }
  if (typeof companies.get === 'function') {
    const c = companies.get(cid);
    return c ? String((c && c.name) || c || '') : '';
  }
  if (Array.isArray(companies)) {
    const c = companies.find((x) => x && x.id === cid);
    return c ? String(c.name || '') : '';
  }
  const c = companies[cid];
  return c ? String((c && c.name) || c || '') : '';
}

// ثقة صف كشف واحد مقابل موظف مرشح — المفتاح الأقوى يفوز (قومي ←
// كود ← اسم+شركة ← اسم فقط)، تماماً كترتيب مفاتيح reconAll.
export function rowMatchConfidence(row, emp, companyName) {
  const p = row || {};
  const e = emp || {};
  const nid = String(p.nid || '');
  const code = String(p.code || '').trim();
  if (e.nid && nid && nid === String(e.nid)) {
    return { conf: MATCH_CONFIDENCE.NID, key: 'nid', reason: 'الرقم القومي مطابق تماماً' };
  }
  if (e.code && code && code === String(e.code).trim()) {
    return { conf: MATCH_CONFIDENCE.CODE, key: 'code', reason: 'الكود مطابق تماماً' };
  }
  const nmRow = normalizeMatchName(p.name);
  if (nmRow && nmRow === normalizeMatchName(e.name)) {
    if (companyName && p.pc && String(p.pc) === String(companyName)) {
      return { conf: MATCH_CONFIDENCE.NAME_COMPANY, key: 'name-company', reason: 'الاسم المطبَّع + الشركة مطابقان' };
    }
    return { conf: MATCH_CONFIDENCE.NAME_ONLY, key: 'name-only', reason: 'الاسم مطابق بلا شركة مطابقة' };
  }
  return { conf: 0, key: 'none', reason: 'لا يطابق الموظف بأي مفتاح' };
}

// ثقة بند reconAll كامل: أدنى ثقة بين صفوفه؛ وnull إن بلا موظف مرشح
// (unk) أو بلا صفوف (missing) — لا ثقة تُقاس على فراغ.
export function itemMatchConfidence(item, companies) {
  if (!item || !item.e || !Array.isArray(item.ps) || !item.ps.length) return null;
  const companyName = companyNameFor(companies, item.e.cid);
  const rows = item.ps.map((p) => rowMatchConfidence(p, item.e, companyName));
  let worst = rows[0];
  for (const r of rows) if (r.conf < worst.conf) worst = r;
  return { conf: worst.conf, key: worst.key, reason: worst.reason, rows };
}

// تصنيف الثقة بعتبة التلقائي: تلقائي ≥ العتبة، وما دونها مراجعة.
// والقبول الافتراضي في الطابور (تمييز 0.70): اسم+شركة فأعلى.
export function classifyConfidence(conf, autoThreshold) {
  if (conf === null || conf === undefined) return 'unscored';
  return conf >= autoThreshold ? 'auto' : 'review';
}
export function defaultAccept(conf) {
  return conf !== null && conf !== undefined && conf >= MATCH_CONFIDENCE.NAME_COMPANY;
}

// مفتاح مستقر لبند في الطابور — بلا '|' (فاصل رمز السجل) وبلا ']'.
export function reviewQueueKey(month, item) {
  const rows = (item.ps || [])
    .map((p) => `${String(p.nid || '')}:${String(p.code || '').trim()}:${normalizeMatchName(p.name)}`)
    .join('+');
  return `${String(month)}#${item.e.id}#${rows}`;
}

// طابور المراجعة: كل بند مرشح دون العتبة، الأدنى ثقة أولاً ثم الاسم،
// مع الصف الأصلي والموظف المرشح والثقة وسببها والقبول الافتراضي،
// والقرار المسجل (إن وجد) مرفقاً بالبند لا مسقطاً له.
export function buildReviewQueue(recon, ctx = {}) {
  const companies = ctx.companies;
  const autoThreshold = parseMatchConf(ctx.autoThreshold);
  const decisions = ctx.decisions || {};
  const month = ctx.month || '';
  const out = [];
  for (const item of (recon && recon.it) || []) {
    const scored = itemMatchConfidence(item, companies);
    if (!scored) continue;
    if (classifyConfidence(scored.conf, autoThreshold) !== 'review') continue;
    const key = reviewQueueKey(month, item);
    out.push({
      key,
      month,
      conf: scored.conf,
      reason: scored.reason,
      matchKey: scored.key,
      defaultAccept: defaultAccept(scored.conf),
      emp: {
        id: item.e.id,
        code: item.e.code || '',
        name: item.e.name || '',
        cid: item.e.cid || '',
        company: companyNameFor(companies, item.e.cid),
      },
      rows: (item.ps || []).map((p, i) => ({
        nid: String(p.nid || ''),
        code: String(p.code || '').trim(),
        name: String(p.name || ''),
        wage: Number(p.wage) || 0,
        ded: Number(p.ded) || 0,
        pc: String(p.pc || ''),
        conf: scored.rows[i] ? scored.rows[i].conf : scored.conf,
      })),
      itemType: item.t || '',
      decision: decisions[key] || null,
    });
  }
  out.sort((a, b) => (a.conf - b.conf) || String(a.emp.name).localeCompare(String(b.emp.name), 'ar'));
  return out;
}

// التعليق الكامل لنتيجة reconAll + تقرير الفروقات: أعداد التلقائي
// والمراجَع (المحال) والمقرر (مؤكد/مرفوض/معاد إسناده) والبانتظار
// و«خصم على اسم غير مسجل» (unk — موجود في reconAll أصلاً).
export function annotateRecon(recon, ctx = {}) {
  const companies = ctx.companies;
  const autoThreshold = parseMatchConf(ctx.autoThreshold);
  const decisions = ctx.decisions || {};
  const month = ctx.month || '';
  const items = [];
  let auto = 0;
  let unk = 0;
  for (const item of (recon && recon.it) || []) {
    if (!item.e) {
      unk++;
      items.push({ t: item.t, code: '', name: (item.ps && item.ps[0] && item.ps[0].name) || '', conf: null, reason: '', status: 'unk' });
      continue;
    }
    const scored = itemMatchConfidence(item, companies);
    if (!scored) {
      items.push({ t: item.t, code: item.e.code || '', name: item.e.name || '', conf: null, reason: '', status: 'unscored' });
      continue;
    }
    const status = classifyConfidence(scored.conf, autoThreshold);
    if (status === 'auto') auto++;
    items.push({
      t: item.t,
      code: item.e.code || '',
      name: item.e.name || '',
      conf: scored.conf,
      reason: scored.reason,
      status,
    });
  }
  const queue = buildReviewQueue(recon, { companies, autoThreshold, decisions, month });
  let confirmed = 0;
  let rejected = 0;
  let reassigned = 0;
  for (const q of queue) {
    if (!q.decision) continue;
    if (q.decision.decision === 'confirm') confirmed++;
    else if (q.decision.decision === 'reject') rejected++;
    else if (q.decision.decision === 'reassign') reassigned++;
  }
  const report = {
    month,
    autoThreshold,
    total: items.length,
    auto,
    review: queue.length,
    pending: queue.length - confirmed - rejected - reassigned,
    decided: confirmed + rejected + reassigned,
    confirmed,
    rejected,
    reassigned,
    unk,
  };
  return { items, queue, report };
}

// ---------- تسجيل القرارات ----------
// رمز قابل للتحليل داخل نص تفصيل السجل: [rev|KEY|DECISION|NEWEMP]
// (المفتاح بلا '|' وبلا ']' بالبناء أعلاه، فيُفصل الرمز بأمان).
export function reviewLogToken(key, decision, newEmpId) {
  return `[rev|${key}|${decision}|${newEmpId || ''}]`;
}
export function reviewLogDetail(entry, decision, newEmp) {
  const label = MATCH_DECISION_LABELS[decision] || decision;
  const reassign = newEmp ? ` ← ${newEmp.name || ''} (${newEmp.code || ''})` : '';
  const detail = `${label} مطابقة «${entry.emp.name}» (${entry.emp.code || ''}) — ثقة ${entry.conf} — ${entry.reason}${reassign} ${reviewLogToken(entry.key, decision, newEmp ? newEmp.id : '')}`;
  return { action: MATCH_REVIEW_LOG_ACTION, detail, eid: entry.emp.id };
}
// استرجاع القرارات من مدخلات S.log (مصدر الحقيقة بعد المزامنة:
// السجل اتحاد مزال التكرار في v7 فيصل قرار الجهاز الآخر هنا).
// الأحدث يفوز عند تكرار المفتاح.
const REV_TOKEN_RE = /\[rev\|([^\]|]+)\|(confirm|reject|reassign)\|([^\]]*)\]/;
export function parseReviewLog(logEntries) {
  const out = {};
  for (const e of logEntries || []) {
    if (!e || e.a !== MATCH_REVIEW_LOG_ACTION || typeof e.d !== 'string') continue;
    const m = REV_TOKEN_RE.exec(e.d);
    if (!m) continue;
    out[m[1]] = {
      decision: m[2],
      by: e.u || '',
      at: typeof e.t === 'number' ? e.t : 0,
      newEmpId: m[3] || '',
    };
  }
  return out;
}

// مخزن قرارات (ذاكرة + تسجيل): يتحقق من القرار، ويسجله، ويستدعي
// logFn بمدخل سجل جاهز (في التطبيق: lg() ← S.log ← audit_log عبر
// المرآة؛ وفي الاختبار: دالة تجمع المدخلات).
export function createReviewStore(opts = {}) {
  const logFn = typeof opts.logFn === 'function' ? opts.logFn : () => {};
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const actor = opts.actor || '';
  const decisions = {};
  function decide(entry, decision, newEmp) {
    if (!entry || typeof entry.key !== 'string' || !entry.key) return { ok: false, error: 'بند مراجعة غير صالح' };
    if (!MATCH_REVIEW_DECISIONS.includes(decision)) return { ok: false, error: 'قرار غير معروف' };
    if (decision === 'reassign' && (!newEmp || !newEmp.id)) return { ok: false, error: 'اختيار موظف آخر يتطلب موظفاً' };
    const rec = { decision, by: actor, at: now(), newEmpId: newEmp ? newEmp.id : '' };
    decisions[entry.key] = rec;
    const built = reviewLogDetail(entry, decision, newEmp || null);
    logFn({ t: rec.at, a: built.action, d: built.detail, eid: built.eid, u: actor });
    return { ok: true, record: rec };
  }
  // دمج قرارات من مصدر آخر (سجل مزامَن أو localStorage) — يملأ
  // الغائب فقط ولا يطغى على قرار محلي أحدث.
  function mergeDecisions(map) {
    for (const [k, v] of Object.entries(map || {})) if (!decisions[k]) decisions[k] = v;
    return decisions;
  }
  return { decisions, decide, mergeDecisions };
}
