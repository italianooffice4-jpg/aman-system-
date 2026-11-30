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

// ---------- SHA-256 متزامن نقي (الموجة 2ب) ----------
// التنفيذ القياسي (FIPS 180-4) على UTF-8 — بلا Node وبلا WebCrypto.
// لماذا متزامن؟ المرآة العلائقية تعمل داخل save() المتزامنة، وWebCrypto
// (crypto.subtle) غير متزامن فلا يصلح لسلسلة التدقيق هناك. يُطابَق
// ذهبيًا مع node:crypto على نصوص عربية ولاتينية (W-6/W-8).
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256Sync(input) {
  const data = new TextEncoder().encode(String(input ?? ''));
  const bitLen = data.length * 8;
  const paddedLen = ((data.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[data.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(off + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + SHA256_K[t] + w[t]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + mj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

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
