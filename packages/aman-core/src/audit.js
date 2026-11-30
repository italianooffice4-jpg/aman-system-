// سلسلة تجزئة سجل التدقيق — الموجة 2أ (مخطط audit_log، §3.2.11 في المسودة).
// الصيغة: hash = SHA-256(hash_prev + الصف بصيغة قانونية).
// دالة التجزئة تُحقن (لا Node ولا WebCrypto هنا — النواة نقية): التطبيق
// يمرّر WebCrypto، والاختبارات تمرّر node:crypto.
// قواعد: ملحق فقط — بلا واجهة تعديل/حذف؛ ولا أسرار ولا أرقام قومية كاملة
// في before/after/meta (الأرقام القومية مقنّعة: أول 3 + آخر 4).
export function maskNid(nid) {
  const s = String(nid ?? '');
  if (s.length < 7) return s ? '***' : '';
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}

// صيغة قانونية مستقرة للصف (مفاتيح مرتبة أبجديًا، بلا حقل hash نفسه).
export function canonicalEntry(entry) {
  const { hash, ...rest } = entry;
  const sortDeep = (v) => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
    }
    return v;
  };
  return JSON.stringify(sortDeep(rest));
}

export function auditHash(hashPrev, entry, hashFn) {
  return hashFn(`${hashPrev}\n${canonicalEntry(entry)}`);
}

// إلحاق مدخل جديد في نهاية السلسلة (يعيد المدخل الكامل مع hash وhash_prev).
export function appendAudit(entries, entry, hashFn) {
  const prev = entries.length ? entries[entries.length - 1].hash : 'GENESIS';
  const full = { ...entry, hash_prev: prev };
  full.hash = auditHash(prev, full, hashFn);
  return full;
}

// التحقق من السلسلة كاملة: يعيد {ok, problems[]}.
// يكشف: مدخل معدَّل (تجزئته لا تطابق)، ومدخل محذوف (رابط مكسور)،
// ومدخل مُدرج (رابط مكسور)، وبداية غير GENESIS.
export function verifyAuditChain(entries, hashFn) {
  const problems = [];
  let prev = 'GENESIS';
  entries.forEach((e, i) => {
    if (e.hash_prev !== prev) problems.push(`[${i}] hash_prev مكسور: ${String(e.hash_prev).slice(0, 12)} بدل ${String(prev).slice(0, 12)}`);
    const recomputed = auditHash(e.hash_prev, e, hashFn);
    if (recomputed !== e.hash) problems.push(`[${i}] التجزئة لا تطابق المحتوى (مدخل معدَّل؟)`);
    prev = e.hash;
  });
  return { ok: problems.length === 0, problems };
}
