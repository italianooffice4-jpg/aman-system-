'use strict';
// نظام التحديث من الداخل (OTA) لطبقة الواجهة: index.html + src/** + version.json
// الفكرة: كل مرحلة تُنشَر كـ Release على GitHub (بناها GitHub Actions)، والبرنامج يفحصها وينزّلها ويتحقق من sha256 ثم يستخدمها
// من مجلد بيانات المستخدم بدل ملفاته المثبّتة، بدون إعادة تثبيت ولا بناء. بيانات الموظفين (localStorage + المكتبة) لا تُمس أبدًا.
// ملف الغلاف (main.js, preload.js, library.js, updater.js) لا يتحدث بهذه الطريقة: لو احتاج إصدار نسخة جديدة منه يظهر للمستخدم
// إشعار «يحتاج تنصيب نسخة جديدة» (shellApi في update.json أعلى من shellApi المثبّت).
// الوحدة بلا أي اعتماد على Electron حتى تُختبر مباشرة بـ Node.
// الموجة 4 — الخطوة 4-5أ: تدرج التحديثات (قنوات بالنسبة المئوية في
// update.json + قاعدة R10: جهاز المستخدم الرئيسي آخر من يصله
// التدرج) + تقرير تشغيل بلا بيانات شخصية + فحص سلامة موسَّع يرجع
// للإصدار السابق تلقائياً عند الفشل (failHealth). الخطوة 4-5ب
// (ADR-042): التحقق من توقيع البيان (Ed25519) — يعمل فقط عند وجود
// update-pubkey.json مضمّن بجانب هذا الملف؛ وبلاه يبقى سلوك اليوم
// (sha256 فقط). الدوال النقية (fnv1a32/deviceBucket/parseRolloutPct/
// updateEligible/canonicalManifestString/parseUpdatePubkey/
// verifyManifestSignature) مطابقة حرفياً لـ
// packages/aman-core/src/updates.js — والحزمة الذهبية W4-7 تثبّت
// تطابقهما على مئات المعرّفات وبيانات إصدار اصطناعية.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

/* ---------------- إصدارات ---------------- */
const parseVer = (v) => String(v || '').replace(/^v/i, '').split(/[-+]/)[0].split('.').map(n => parseInt(n, 10) || 0).concat([0, 0, 0]).slice(0, 3);
const cmpVer = (a, b) => { const x = parseVer(a), y = parseVer(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1; return 0; };
const isVer = (v) => /^v?\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/.test(String(v || ''));

/* ---------------- التدرج (4-5أ) — مطابقة updates.js حرفياً ---------------- */
const fnv1a32 = (str) => { let h = 0x811c9dc5; const s = String(str == null ? '' : str); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const deviceBucket = (deviceId) => { if (deviceId == null) return null; const id = String(deviceId).trim(); if (!id) return null; return fnv1a32(id) % 100; };
const parseRolloutPct = (raw, fallback = 100) => { if (raw == null) return fallback; if (typeof raw === 'string' && raw.trim() === '') return fallback; const v = typeof raw === 'string' ? Number(raw.trim()) : Number(raw); if (!Number.isFinite(v)) return fallback; const n = Math.floor(v); if (n < 0) return 0; if (n > 100) return 100; return n; };
const parseManifestRollout = (m) => { const o = m && typeof m === 'object' ? m : {}; return { rolloutPct: parseRolloutPct(o.rollout, 100), rolloutPaused: o.rolloutPaused === true }; };
// أهلية الجهاز: 'ok' | 'paused' | 'not-in-channel' | 'owner-last' | 'no-device-id'
const updateEligible = ({ deviceId, ownerDeviceId, rolloutPct, rolloutPaused }) => {
  const pct = parseRolloutPct(rolloutPct, 100);
  const bucket = deviceBucket(deviceId);
  if (rolloutPaused === true) return { eligible: false, reason: 'paused', bucket };
  const d = String(deviceId == null ? '' : deviceId).trim(), o = String(ownerDeviceId == null ? '' : ownerDeviceId).trim();
  if (d !== '' && o !== '' && d === o && pct < 100) return { eligible: false, reason: 'owner-last', bucket };
  if (bucket === null) return pct >= 100 ? { eligible: true, reason: 'ok', bucket } : { eligible: false, reason: 'no-device-id', bucket };
  return bucket < pct ? { eligible: true, reason: 'ok', bucket } : { eligible: false, reason: 'not-in-channel', bucket };
};
const HEALTH_REASONS = ['ui-errors', 'ui-missing', 'mirror-drift', 'verify-live', 'boot-timeout'];

/* ---------------- التوقيع (4-5ب — ADR-042) — مطابقة updates.js حرفياً ---------------- */
// توقيع البيان: الناشر يوقّع السلسلة القانونية بمفتاح Ed25519 خاص؛
// والتحقق بالمفتاح العام المضمّن (update-pubkey.json بجانب هذا
// الملف — غير موجود بعد، فيُضمَّن مع المثبّت في PR لاحق بعد توليد
// المفتاح على كمبيوتر المستخدم). بلا مفتاح مضمّن يبقى سلوك اليوم
// (sha256 فقط) — فلا ينكسر أي تحديث قبل توفير المفتاح.
const UPD_SIG_ALG = 'ed25519';
const UPD_SIG_FIELDS = ['version', 'shellApi', 'date', 'asset', 'sha256', 'size', 'files', 'rollout', 'rolloutPaused', 'notes'];
const UPD_SIG_REASONS = ['ok', 'no-pubkey', 'no-signature', 'bad-signature', 'bad-alg', 'mismatch-key', 'invalid', 'no-verifier', 'verify-error', 'invalid-signature'];
const hexBytes = (hex) => { if (typeof hex !== 'string') return null; const s = hex.trim().toLowerCase(); if (!/^[0-9a-f]+$/.test(s) || s.length % 2 !== 0) return null; const out = new Uint8Array(s.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16); return out; };
const canonicalManifestString = (manifest) => { const m = manifest && typeof manifest === 'object' ? manifest : null; if (!m || typeof m.version !== 'string' || m.version === '') return null; const o = {}; for (const f of UPD_SIG_FIELDS) { const v = m[f]; if (v !== undefined && v !== null) o[f] = v; } try { return JSON.stringify(o); } catch (e) { return null; } };
const parseUpdatePubkey = (raw) => { if (raw == null) return { ok: false, reason: 'no-pubkey' }; let o = raw; if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { return { ok: false, reason: 'bad-pubkey' }; } } if (!o || typeof o !== 'object') return { ok: false, reason: 'bad-pubkey' }; if (o.alg !== undefined && o.alg !== UPD_SIG_ALG) return { ok: false, reason: 'bad-pubkey' }; const pk = hexBytes(o.publicKey); if (!pk || pk.length !== 32) return { ok: false, reason: 'bad-pubkey' }; const keyId = typeof o.keyId === 'string' && /^[0-9a-f]{8}$/i.test(o.keyId.trim()) ? o.keyId.trim().toLowerCase() : null; return { ok: true, alg: UPD_SIG_ALG, keyId, publicKey: pk, required: o.required === true }; };
const verifyManifestSignature = (manifest, pubkey, signature, verifyFn) => { if (!pubkey || pubkey.ok !== true) return { ok: false, reason: 'no-pubkey' }; const m = manifest && typeof manifest === 'object' ? manifest : null; if (!m) return { ok: false, reason: 'invalid' }; if (typeof signature !== 'string' || signature.trim() === '') return { ok: false, reason: 'no-signature' }; if (m.sigAlg !== undefined && m.sigAlg !== UPD_SIG_ALG) return { ok: false, reason: 'bad-alg' }; if (typeof m.sigKeyId === 'string' && m.sigKeyId !== '' && pubkey.keyId && m.sigKeyId.trim().toLowerCase() !== pubkey.keyId) return { ok: false, reason: 'mismatch-key' }; const sig = hexBytes(signature); if (!sig || sig.length !== 64) return { ok: false, reason: 'bad-signature' }; const canonical = canonicalManifestString(m); if (canonical === null) return { ok: false, reason: 'invalid' }; if (typeof verifyFn !== 'function') return { ok: false, reason: 'no-verifier' }; let v = false; try { v = verifyFn({ message: new TextEncoder().encode(canonical), signature: sig, publicKey: pubkey.publicKey }) === true; } catch (e) { return { ok: false, reason: 'verify-error' }; } return v ? { ok: true, reason: 'ok' } : { ok: false, reason: 'invalid-signature' }; };
// بدائي تحقق Node: المفتاح العام 32 بايتاً خاماً ← SPKI DER (البادئة ثابتة لـ Ed25519).
const ed25519VerifyNode = ({ message, signature, publicKey }) => { const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKey)]); const key = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' }); return crypto.verify(null, Buffer.from(message), key, Buffer.from(signature)); };

/* ---------------- مسموح تحديثه فقط ---------------- */
const allowed = (rel) => rel === 'index.html' || rel === 'version.json' || rel.startsWith('src/');
const safeRel = (name) => {
  if (typeof name !== 'string' || !name || name.includes('\0') || name.includes('\\')) return null;
  const n = path.posix.normalize(name.replace(/^\.\//, ''));
  if (n.startsWith('/') || n === '..' || n.startsWith('../') || /^[A-Za-z]:/.test(n) || n.endsWith('/')) return null;
  return n;
};
const LIMITS = { files: 5000, bytes: 300 * 1024 * 1024 };

/* ---------------- قراءة tar.gz (ustar) بدون مكتبات ---------------- */
const oct = (b) => parseInt(b.toString('ascii').replace(/\0.*$/, '').trim() || '0', 8);
const cstr = (b) => b.toString('utf8').replace(/\0.*$/s, '');
function untar(buf) {
  const out = []; let off = 0, longName = null, total = 0;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every(x => x === 0)) break;
    let sum = 0; for (let i = 0; i < 512; i++) sum += (i >= 148 && i < 156) ? 32 : h[i];
    if (sum !== oct(h.subarray(148, 156))) throw new Error('ملف التحديث تالف (tar checksum)');
    const size = oct(h.subarray(124, 136)), type = String.fromCharCode(h[156] || 48);
    let name = cstr(h.subarray(0, 100));
    if (h.subarray(257, 262).toString('ascii') === 'ustar') { const pre = cstr(h.subarray(345, 500)); if (pre) name = pre + '/' + name; }
    const data = buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x' || type === 'g') continue;
    if (type === 'L') { longName = cstr(data); continue; }
    if (longName) { name = longName; longName = null; }
    if (type === '5') continue;
    if (type !== '0' && type !== '\0') throw new Error('ملف التحديث يحتوي نوع عنصر غير مسموح (' + type + ')');
    total += size;
    if (out.length >= LIMITS.files || total > LIMITS.bytes) throw new Error('ملف التحديث أكبر من الحد المسموح');
    out.push({ name, data });
  }
  return out;
}
/* يفك الأرشيف إلى dest بعد التحقق من كل المسارات؛ أي مسار خارج المسموح يُلغي العملية كلها قبل كتابة أي شيء */
function extractTarGz(gz, dest) {
  const files = untar(zlib.gunzipSync(gz));
  const plan = files.map((f) => {
    const rel = safeRel(f.name);
    if (!rel) throw new Error('مسار غير آمن داخل التحديث: ' + f.name);
    if (!allowed(rel)) throw new Error('ملف غير مسموح تحديثه: ' + rel);
    return { rel, data: f.data };
  });
  for (const p of plan) {
    const f = path.join(dest, p.rel);
    if (!path.resolve(f).startsWith(path.resolve(dest) + path.sep)) throw new Error('مسار غير آمن: ' + p.rel);
  }
  for (const p of plan) { const f = path.join(dest, p.rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, p.data); }
  return plan.map(p => p.rel);
}

/* ---------------- أدوات ملفات ---------------- */
const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { /* لا شيء */ } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const writeJsonAtomic = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };

class Updater {
  /* o: { root, dataDir, shellApi, repo, token, api, fetch, log, onProgress } */
  constructor(o) {
    this.root = path.resolve(o.root);
    this.dir = path.resolve(o.dataDir);
    this.shellApi = o.shellApi || 1;
    this.repo = o.repo || '';
    this.token = o.token || '';
    this.api = (o.api || 'https://api.github.com').replace(/\/+$/, '');
    this.fetch = o.fetch || globalThis.fetch;
    this.log = o.log || (() => {});
    this.onProgress = o.onProgress || (() => {});
    this.cur = path.join(this.dir, 'current');
    this.staged = path.join(this.dir, 'staged');
    this.prev = path.join(this.dir, 'prev');
    this.stateFile = path.join(this.dir, 'state.json');
    this.last = null;               // آخر نتيجة check (لاستخدامها في install)
    // مسار المفتاح العام المضمّن للتحقق من توقيع البيان (4-5ب) —
    // افتراضياً update-pubkey.json بجانب updater.js (يُشحَن مع
    // المثبّت)؛ وغياب الملف = التحقق غير مفعَّل (سلوك اليوم).
    this._pubkeyFile = o.pubkeyFile || path.join(this.root, 'update-pubkey.json');
    // معرّف ثابت لهذا الجهاز (يُولَّد مرة واحدة ويُحفظ في state.json):
    // أساس شريحة التدرج — بلا أي بيانات شخصية (عشوائي خالص).
    this.deviceId = o.deviceId || this.state().deviceId || crypto.randomBytes(8).toString('hex');
    if (!this.state().deviceId) this.save({ deviceId: this.deviceId });
  }

  /* مزامنة خيارات الواجهة إلى الحالة (تأتي من الـ renderer عبر
     updInfo/updCheck — العملية الرئيسية لا تقرأ localStorage):
     upd = مفتاح القلب ins_sync_upd؛ وownerDeviceId = معرّف «جهازي
     الرئيسي» (R10) أو '' لإلغائه. */
  syncUpdOpts(opts) {
    if (!opts || typeof opts !== 'object') return;
    const patch = {};
    if (opts.upd !== undefined) patch.updFlag = opts.upd === true;
    if (opts.ownerDeviceId !== undefined) patch.ownerDeviceId = String(opts.ownerDeviceId || '');
    if (Object.keys(patch).length) this.save(patch);
  }

  /* ---------- التوقيع (4-5ب) ---------- */
  // المفتاح العام المضمّن: null = الملف غائب (التحقق غير مفعَّل)؛
  // {ok:false, reason} = الملف موجود لكنه غير صالح (فشل مغلق عند الفحص).
  loadPubkey() {
    let raw = null;
    try { raw = fs.readFileSync(this._pubkeyFile, 'utf8'); } catch (e) { return null; }
    return parseUpdatePubkey(raw);
  }
  // بوابة التوقيع: تُرجع { sigKey, sigStatus, sigRequired } أو ترمي
  // Error برفض التحديث. sigStatus: 'verified' | 'unsigned' | 'none'.
  // القاعدة: بلا مفتاح مضمّن = سلوك اليوم (sha256 فقط)؛ ومع مفتاح:
  // توقيع موجود يُتحقق منه (الفشل = رفض)، وبلا توقيع يُقبل فقط إن
  // كان المفتاح لا يتطلب التوقيع (required=false — إصدارات قديمة).
  checkManifestSignature(m) {
    const pk = this.loadPubkey();
    if (pk === null) return { sigKey: false, sigStatus: 'none', sigRequired: false };
    if (pk.ok !== true) throw new Error('ملف المفتاح العام للتحديثات (update-pubkey.json) غير صالح — لم يُنزَّل التحديث');
    const sig = typeof m.signature === 'string' ? m.signature : '';
    if (!sig) {
      if (pk.required) throw new Error('التحديث بلا توقيع والمفتاح المضمّن يتطلب توقيعاً — لم يُنزَّل التحديث');
      return { sigKey: true, sigStatus: 'unsigned', sigRequired: false };
    }
    const v = verifyManifestSignature(m, pk, sig, ed25519VerifyNode);
    if (!v.ok) throw new Error('فشل التحقق من توقيع التحديث (' + v.reason + ') — لم يُنزَّل التحديث');
    return { sigKey: true, sigStatus: 'verified', sigRequired: pk.required === true };
  }

  /* ---------- حالة ---------- */
  state() { return readJson(this.stateFile) || {}; }
  save(patch) { const s = { ...this.state(), ...patch }; writeJsonAtomic(this.stateFile, s); return s; }
  bundledVersion() { const j = readJson(path.join(this.root, 'version.json')); return (j && j.version) || '0.0.0'; }
  overrideVersion() { const j = readJson(path.join(this.cur, 'version.json')); return j && j.version && fs.existsSync(path.join(this.cur, 'index.html')) ? j.version : null; }
  version() { const o = this.overrideVersion(), b = this.bundledVersion(); return o && cmpVer(o, b) > 0 ? o : b; }
  usingOverride() { const o = this.overrideVersion(); return !!o && cmpVer(o, this.bundledVersion()) > 0; }
  info(opts) {
    if (opts) this.syncUpdOpts(opts);
    const s = this.state();
    const reports = Array.isArray(s.runReports) ? s.runReports : [];
    const pk = this.loadPubkey();
    return { version: this.version(), bundled: this.bundledVersion(), shellApi: this.shellApi, repo: this.repo, override: this.usingOverride(),
      pending: s.pending === true, pendingVersion: s.pending ? (s.version || '') : '', auto: s.auto !== false, skip: s.skip || '', bad: s.bad || [], staged: s.staged || '', justUpdated: s.justUpdated || '', justNotes: s.justNotes || '', rolledBack: s.rolledBack || null, lastCheck: s.lastCheck || 0,
      deviceId: this.deviceId, bucket: deviceBucket(this.deviceId),
      owner: !!(s.ownerDeviceId && s.ownerDeviceId === this.deviceId), ownerDeviceId: s.ownerDeviceId || '',
      updFlag: s.updFlag === true, runReports: reports.slice(-5), reportTotal: reports.length, reportFailed: reports.filter(r => r && r.ok === false).length,
      sigKey: !!(pk && pk.ok === true), sigRequired: !!(pk && pk.ok === true && pk.required === true), sigKeyError: (pk && pk.ok === false) ? pk.reason : '' };
  }

  /* ---------- عند بدء البرنامج (قبل فتح النافذة) ---------- */
  boot() {
    fs.mkdirSync(this.dir, { recursive: true });
    let s = this.state();
    // 1) تحديث سابق لم يتأكد نجاحه ثم أُعيد تشغيل البرنامج = فشل → رجوع للنسخة السابقة
    if (s.pending) {
      // مهلة تشغيلتين: النسخة الجديدة قد تعمل فعلاً لكن التأكيد لم يصل
      // (إغلاق سريع/فشل IPC) — لا رجوع من أول إعادة تشغيل؛ والفشل
      // الحقيقي في الواجهة يرجع فوراً عبر failHealth، وبعد تشغيلتين
      // بلا تأكيد يُرجع هنا كما كان.
      const boots = (Number(s.pendingBoots) || 0) + 1;
      if (boots <= 2) { this.save({ pendingBoots: boots }); s = this.state(); }
      else { this.rollback('لم تنجح النسخة ' + (s.version || '') + ' في العمل فتم الرجوع للنسخة السابقة'); s = this.state(); }
    }
    // 2) نسخة منزَّلة بانتظار التشغيل القادم
    if (this.staged && fs.existsSync(path.join(this.staged, 'index.html'))) {
      try { this.activate(); } catch (e) { this.log('activate staged failed: ' + e.message); rmrf(this.staged); }
    }
    // 3) المثبَّت أحدث من (أو يساوي) المنزَّل سابقًا (مثلاً بعد تثبيت نسخة جديدة) ← احذف المنزَّل القديم
    if (fs.existsSync(this.cur) && !this.usingOverride()) { rmrf(this.cur); rmrf(this.prev); }
    return this.info();
  }

  /* مسار فعلي لملف الواجهة المطلوب (يفضّل المنزَّل ثم المثبَّت) — أو null */
  resolve(rel) {
    rel = safeRel(String(rel || '').replace(/^\/+/, '') || 'index.html');
    if (!rel) return null;
    const tryRoot = (base) => { const f = path.join(base, rel); if (!path.resolve(f).startsWith(path.resolve(base) + path.sep)) return null; try { return fs.statSync(f).isFile() ? f : null; } catch (e) { return null; } };
    if (allowed(rel) && this.usingOverride()) { const f = tryRoot(this.cur); if (f) return f; }
    return tryRoot(this.root);
  }

  /* ---------- فحص GitHub ---------- */
  async _get(url, asJson) {
    const h = { 'User-Agent': 'AmanSystem-Updater', Accept: asJson ? 'application/vnd.github+json' : 'application/octet-stream' };
    if (this.token) h.Authorization = 'Bearer ' + this.token;
    const r = await this.fetch(url, { headers: h, redirect: 'follow' });
    return r;
  }
  async check(opts) {
    opts = opts || {};
    this.syncUpdOpts(opts);
    const cur = this.version();
    const base = { current: cur, shellApi: this.shellApi };
    if (!this.repo || /OWNER\//i.test(this.repo) || !/^[\w.-]+\/[\w.-]+$/.test(this.repo)) return { ...base, status: 'norepo', message: 'لم يُضبط مستودع GitHub للتحديثات بعد (ملف update-config.json)' };
    try {
      const r = await this._get(this.api + '/repos/' + this.repo + '/releases/latest', true);
      if (r.status === 404) { this.save({ lastCheck: Date.now() }); return { ...base, status: 'none', message: 'لا توجد إصدارات منشورة بعد' }; }
      if (r.status === 403 || r.status === 429) return { ...base, status: 'error', message: 'تعذر الفحص الآن (حدّ طلبات GitHub) — حاول لاحقًا' };
      if (!r.ok) return { ...base, status: 'error', message: 'خطأ من GitHub (' + r.status + ')' };
      const rel = await r.json();
      const ma = (rel.assets || []).find(a => a.name === 'update.json');
      if (!ma) return { ...base, status: 'error', message: 'الإصدار ' + rel.tag_name + ' لا يحتوي update.json' };
      const mr = await this._get(ma.browser_download_url, false);
      if (!mr.ok) return { ...base, status: 'error', message: 'تعذر قراءة update.json (' + mr.status + ')' };
      const m = await mr.json();
      if (!isVer(m.version) || !m.asset || !/^[0-9a-f]{64}$/i.test(m.sha256 || '')) return { ...base, status: 'error', message: 'ملف update.json غير صالح' };
      // التوقيع (4-5ب): يُفحص قبل التدرج وقبل أي تنزيل — فشل التحقق
      // أو غياب توقيع إلزامي = رفض التحديث كله (لا this.last).
      let sigInfo;
      try { sigInfo = this.checkManifestSignature(m); } catch (e) { return { ...base, status: 'error', message: e.message }; }
      const aa = (rel.assets || []).find(a => a.name === m.asset);
      if (!aa) return { ...base, status: 'error', message: 'ملف التحديث ' + m.asset + ' غير موجود في الإصدار' };
      this.save({ lastCheck: Date.now() });
      const s = this.state();
      // التدرج (4-5أ): يُطبَّق فقط عندما يكون مفتاح القلب مفعَّلاً
      // (ins_sync_upd='1' — مزامَن من الواجهة عبر updInfo/updCheck)؛
      // والمغلق = سلوك ما قبل التدرج (الإصدار متاح للكل كما اليوم).
      const roll = parseManifestRollout(m);
      const gated = s.updFlag === true;
      const el = gated
        ? updateEligible({ deviceId: this.deviceId, ownerDeviceId: s.ownerDeviceId || '', rolloutPct: roll.rolloutPct, rolloutPaused: roll.rolloutPaused })
        : { eligible: true, reason: 'ok', bucket: deviceBucket(this.deviceId) };
      const res = { ...base, latest: m.version, notes: String(m.notes || rel.body || '').slice(0, 4000), date: m.date || rel.published_at || '', size: m.size || aa.size || 0,
        releaseUrl: rel.html_url || '', skipped: s.skip === m.version, bad: (s.bad || []).includes(m.version),
        bucket: el.bucket, rolloutPct: gated ? roll.rolloutPct : 100, rolloutPaused: gated ? roll.rolloutPaused : false, ownerLast: el.reason === 'owner-last',
        sigKey: sigInfo.sigKey, sigStatus: sigInfo.sigStatus, sigRequired: sigInfo.sigRequired, sigKeyId: typeof m.sigKeyId === 'string' ? m.sigKeyId : '' };
      if (cmpVer(m.version, cur) <= 0) { this.last = null; return { ...res, status: 'uptodate' }; }
      if ((m.shellApi || 1) > this.shellApi) { this.last = null; return { ...res, status: 'needs-shell', message: 'هذا التحديث يحتاج تنصيب نسخة جديدة من البرنامج (ملف التثبيت من صفحة الإصدار)' }; }
      if (!el.eligible) {
        this.last = null;
        const msg = el.reason === 'paused' ? 'التدرج متوقف مؤقتاً (تقارير فشل أو إيقاف من الناشر) — لن يُنزَّل الآن'
          : el.reason === 'owner-last' ? 'هذا جهازك الرئيسي — يصله التحديث عند اكتمال التدرج (100%)'
          : el.reason === 'no-device-id' ? 'تعذّر تحديد قناة هذا الجهاز — يصله التحديث عند اكتمال التدرج'
          : 'التحديث لم يصل لقناتك بعد (التدرج ' + roll.rolloutPct + '% — جهازك في الشريحة ' + el.bucket + '%)';
        return { ...res, status: el.reason === 'paused' ? 'paused' : 'notyet', message: msg };
      }
      this.last = { manifest: m, url: aa.browser_download_url };
      return { ...res, status: 'available' };
    } catch (e) {
      return { ...base, status: 'error', message: 'تعذر الاتصال بـ GitHub: ' + (e && e.message || e) };
    }
  }

  /* ---------- تنزيل + تحقق + فك إلى staged ---------- */
  async stage() {
    if (!this.last) { const c = await this.check(); if (c.status !== 'available') throw new Error(c.message || 'لا يوجد تحديث متاح'); }
    const { manifest: m, url } = this.last;
    // إعادة التحقق من توقيع البيان المحفوظ قبل التنزيل (دفاع في العمق:
    // يحمي إن تغيّر this.last بعد check()؛ والفحص نفسه رُخيص ومتزامن).
    this.checkManifestSignature(m);
    const r = await this._get(url, false);
    if (!r.ok) throw new Error('فشل تنزيل التحديث (' + r.status + ')');
    const total = +r.headers.get('content-length') || m.size || 0;
    const chunks = []; let got = 0;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(Buffer.from(value)); got += value.length; this.onProgress({ got, total, pct: total ? Math.min(99, Math.round(got * 100 / total)) : 0 }); }
    } else { const b = Buffer.from(await r.arrayBuffer()); chunks.push(b); got = b.length; }
    const buf = Buffer.concat(chunks);
    if (m.size && buf.length !== m.size) throw new Error('حجم الملف المنزَّل لا يطابق المتوقع');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (sha !== String(m.sha256).toLowerCase()) throw new Error('فشل التحقق من سلامة الملف (sha256) — لم يُطبَّق التحديث');
    const tmp = this.staged + '.tmp';
    rmrf(tmp); rmrf(this.staged);
    try {
      extractTarGz(buf, tmp);
      const vj = readJson(path.join(tmp, 'version.json'));
      if (!fs.existsSync(path.join(tmp, 'index.html')) || !vj || vj.version !== m.version) throw new Error('محتوى التحديث غير مكتمل أو لا يطابق الإصدار');
      fs.renameSync(tmp, this.staged);
    } catch (e) { rmrf(tmp); throw e; }
    this.save({ staged: m.version, stagedNotes: String(m.notes || '').slice(0, 4000) });
    this.onProgress({ got, total, pct: 100 });
    return { version: m.version };
  }

  /* ---------- تفعيل المنزَّل ---------- */
  activate() {
    if (!fs.existsSync(path.join(this.staged, 'index.html'))) throw new Error('لا يوجد تحديث منزَّل');
    const vj = readJson(path.join(this.staged, 'version.json')) || {};
    rmrf(this.prev);
    const had = fs.existsSync(this.cur);
    if (had) fs.renameSync(this.cur, this.prev);
    try { fs.renameSync(this.staged, this.cur); }
    catch (e) { if (had) { try { fs.renameSync(this.prev, this.cur); } catch (x) { /* لا شيء */ } } throw e; }
    this.save({ version: vj.version, pending: true, pendingBoots: 0, pendingSince: Date.now(), staged: '', justUpdated: '', rolledBack: null, activeNotes: this.state().stagedNotes || '' });
    return vj.version;
  }
  /* ← رجوع للنسخة السابقة (أو للمثبَّتة لو لا توجد) */
  rollback(reason, code) {
    const s = this.state();
    rmrf(this.cur);
    if (fs.existsSync(this.prev)) { try { fs.renameSync(this.prev, this.cur); } catch (e) { rmrf(this.prev); } }
    const bad = Array.from(new Set([...(s.bad || []), s.version].filter(Boolean)));
    this.save({ pending: false, pendingBoots: 0, bad, rolledBack: { from: s.version || '', at: Date.now(), reason: reason || '' }, version: this.overrideVersion() || '' });
    // تقرير فشل التشغيل (بلا بيانات شخصية — الإصدار + فئة السبب فقط).
    this.recordRunReport({ v: s.version || '', ok: false, reason: code || 'boot-timeout', at: Date.now() });
  }
  /* الواجهة اشتغلت بسلام */
  markOk() {
    const s = this.state();
    if (!s.pending) return false;
    rmrf(this.prev);
    this.save({ pending: false, pendingBoots: 0, justUpdated: s.version || '', justNotes: s.activeNotes || '' });
    this.recordRunReport({ v: s.version || '', ok: true, reason: 'ok', at: Date.now() });
    return true;
  }
  /* تقرير تشغيل (نجاح/فشل) بلا بيانات شخصية — الإصدار + النتيجة +
     فئة سبب ثابتة + الطابع الزمني فقط؛ ويُحفظ آخر 20 تقريراً في
     state.json (يقرؤها الناشر عند رفع التدرج — انظر ADR-039). */
  recordRunReport(rep) {
    const s = this.state();
    const list = (Array.isArray(s.runReports) ? s.runReports : []).slice(-19);
    const reason = HEALTH_REASONS.includes(rep.reason) ? rep.reason : (rep.ok ? 'ok' : 'unknown');
    list.push({ v: String((rep && rep.v) || '').slice(0, 64), ok: rep.ok === true, reason, at: Number.isFinite(Number(rep.at)) ? Math.floor(Number(rep.at)) : Date.now() });
    this.save({ runReports: list });
    return list;
  }
  /* فشل فحص السلامة الموسَّع بعد التحديث (من الـ renderer عبر
     desk:updFail): تراجع فوري للإصدار السابق + تسجيل السبب؛
     وتُعيد الواجهة التحميل على النسخة السابقة (المعالج في main.js). */
  failHealth(reasonCode, detail) {
    const s = this.state();
    if (!s.pending) return { ok: false, message: 'لا يوجد تحديث بانتظار التأكيد' };
    const code = HEALTH_REASONS.includes(reasonCode) ? reasonCode : 'unknown';
    this.rollback('فشل فحص السلامة بعد التحديث: ' + code + (detail ? ' — ' + String(detail).slice(0, 200) : ''), code);
    return { ok: true, rolledBackTo: this.version(), reason: code };
  }
  ackJustUpdated() { if (this.state().justUpdated) this.save({ justUpdated: '', justNotes: '' }); }
  skip(v) { this.save({ skip: v || '' }); }
  setAuto(on) { this.save({ auto: !!on }); }
}

module.exports = { Updater, parseVer, cmpVer, isVer, extractTarGz, untar, safeRel, allowed, fnv1a32, deviceBucket, parseRolloutPct, parseManifestRollout, updateEligible, HEALTH_REASONS, UPD_SIG_ALG, UPD_SIG_FIELDS, UPD_SIG_REASONS, canonicalManifestString, parseUpdatePubkey, verifyManifestSignature, ed25519VerifyNode };

// 15.11.37: pending في info() + مهلة تشغيلتين قبل الرجوع.
