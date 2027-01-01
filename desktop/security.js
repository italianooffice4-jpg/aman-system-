// قواعد الأمان في العملية الرئيسية (دوال نقية قابلة للاختبار بدون Electron). تُستخدم في main.js.
const path = require('path');

const SCHEME = 'app', HOST = 'aman';

/* مصدر موثوق لرسائل IPC: صفحات التطبيق نفسه فقط (app://aman/...)، لا أي إطار آخر ولا صفحة خارجية */
function trustedSender(frameUrl) {
  try { const u = new URL(String(frameUrl)); return u.protocol === SCHEME + ':' && u.host === HOST; } catch (e) { return false; }
}

/* سياسة CSP الحالية. 'unsafe-inline' للنصوص مؤقتًا بسبب معالجات onclick القديمة (انظر SECURITY_NOTES.md)، وبقية القيود تعمل فعلًا:
   لا object/embed، لا base/form، لا تأطير من الخارج، واتصالات https فقط (+ localhost لـ Ollama) */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:* data: blob:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ');

/* فتح مستند بتطبيق النظام: امتدادات آمنة فقط (يمنع .exe/.bat/.lnk/.js/.vbs... لو اخترقت الواجهة) */
const OPEN_OK = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.tif', '.tiff', '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods']);
function safeDocName(name) {
  let n = String(name == null ? 'document' : name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').replace(/[ .]+$/, '').slice(0, 120);
  if (!n) n = 'document';
  const ext = path.extname(n).toLowerCase();
  // اسم بصيغة double-extension مثل a.pdf.exe: الامتداد الأخير هو الحاكم
  if (!OPEN_OK.has(ext)) return { ok: false, err: 'نوع الملف غير مسموح بفتحه من البرنامج (' + (ext || 'بلا امتداد') + ')' };
  return { ok: true, name: n };
}

/* عنوان خدمة (Ollama...): http/https فقط، بلا بيانات اعتماد داخل الرابط */
function cleanServiceUrl(u, dflt) {
  try { const x = new URL(String(u || dflt)); if (!/^https?:$/.test(x.protocol) || x.username || x.password) return null; x.hash = ''; return x.href.replace(/\/+$/, ''); } catch (e) { return null; }
}

/* التنقل: لا يُسمح إلا بصفحات التطبيق. أي رابط http(s) خارجي يُفتح بالمتصفح، وغيره يُمنع */
function navDecision(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === SCHEME + ':' && u.host === HOST) return 'allow';
    if (u.protocol === 'about:' && u.href === 'about:blank') return 'allow';
    if (u.protocol === 'blob:' || u.protocol === 'data:') return 'deny';
    if (u.protocol === 'https:' || u.protocol === 'http:') return 'external';
  } catch (e) { /* يمنع */ }
  return 'deny';
}

/* الأذونات: إشعارات النظام والحافظة والشاشة الكاملة فقط (الكاميرا/الميكروفون/الموقع... مرفوضة) */
const PERM_OK = new Set(['notifications', 'clipboard-sanitized-write', 'fullscreen', 'clipboard-read', 'window-management', 'deprecated-sync-clipboard-read']);
const permAllowed = (p) => ['notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(p);

/* مسار داخل جذر معين (يمنع .. ويمنع جذرًا شقيقًا يبدأ بنفس الحروف) */
function within(root, file) { const r = path.relative(root, file); return !!r && !r.startsWith('..') && !path.isAbsolute(r); }

module.exports = { trustedSender, CSP, safeDocName, cleanServiceUrl, navDecision, permAllowed, within, OPEN_OK, PERM_OK };
