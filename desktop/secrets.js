// خزنة الأسرار (مفاتيح الذكاء الاصطناعي…) في العملية الرئيسية فقط. القيم تُشفَّر بحماية نظام التشغيل (safeStorage غير المتزامنة: DPAPI على ويندوز)
// وتُحفظ في ملف داخل بيانات البرنامج. الواجهة لا تستطيع قراءة القيمة أبدًا: تكتب/تحذف/تسأل «هل موجود؟» فقط، والعملية الرئيسية هي التي تستعمل المفتاح.
// الخلفية (backend) قابلة للحقن حتى تُختبر الوحدة بدون Electron.
const fs = require('fs');
const path = require('path');

const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/i;
const MAX_LEN = 4096;

function electronBackend(safeStorage) {
  return {
    available: async () => { try { return typeof safeStorage.isAsyncEncryptionAvailable === 'function' ? !!(await safeStorage.isAsyncEncryptionAvailable()) : false; } catch (e) { return false; } },
    encrypt: (s) => safeStorage.encryptStringAsync(s),
    decrypt: (b) => safeStorage.decryptStringAsync(b)       // { result, shouldReEncrypt, isTemporarilyUnavailable }
  };
}

class Vault {
  constructor(file, backend) { this.file = file; this.b = backend; this.cache = null; this.q = Promise.resolve(); }
  _load() {
    if (this.cache) return this.cache;
    try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.cache = j && j.v === 1 && j.items && typeof j.items === 'object' ? j : { v: 1, items: {} }; }
    catch (e) { this.cache = { v: 1, items: {} }; }
    return this.cache;
  }
  _save() {
    const tmp = this.file + '.tmp';
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.cache), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  _serial(fn) { const r = this.q.then(fn, fn); this.q = r.catch(() => {}); return r; }       // طابور: لا كتابتان متزامنتان
  async status() { const items = this._load().items; return { available: await this.b.available(), count: Object.keys(items).length, names: Object.keys(items) }; }
  has(name) { return NAME_RE.test(String(name)) && !!this._load().items[name]; }
  async set(name, value) {
    if (!NAME_RE.test(String(name))) return { ok: false, err: 'اسم غير صالح' };
    const v = String(value == null ? '' : value);
    if (!v || v.length > MAX_LEN) return { ok: false, err: 'قيمة غير صالحة' };
    if (!(await this.b.available())) return { ok: false, err: 'التشفير غير متاح على هذا الجهاز', unavailable: true };
    return this._serial(async () => {
      const enc = await this.b.encrypt(v);
      this._load().items[name] = { b: Buffer.from(enc).toString('base64'), t: Date.now() };
      this._save(); return { ok: true };
    });
  }
  async get(name) {                                      // للعملية الرئيسية فقط (لا يُعرَّض عبر IPC)
    if (!NAME_RE.test(String(name))) return '';
    const it = this._load().items[name]; if (!it) return '';
    try {
      const d = await this.b.decrypt(Buffer.from(it.b, 'base64'));
      if (d && d.isTemporarilyUnavailable) return '';
      const text = d && typeof d === 'object' ? d.result : d;
      if (d && d.shouldReEncrypt && text) { try { await this.set(name, text); } catch (e) { /* لا شيء */ } }
      return text || '';
    } catch (e) { return ''; }
  }
  async delete(name) {
    if (!NAME_RE.test(String(name))) return { ok: false };
    return this._serial(async () => { const j = this._load(); if (j.items[name]) { delete j.items[name]; this._save(); } return { ok: true }; });
  }
}
module.exports = { Vault, electronBackend, NAME_RE };
