// اختصارات لوحة مفاتيح يختارها المستخدم بنفسه من الإعدادات — الموجة 3 §5.5.
// التخزين: مفتاح مستقل `ins_shortcuts` (لا داخل ins_ui_prefs): ربطات
// المستخدم لها دورة حياة مستقلة — تُمسح وتُستبدل دون مساس بتفضيلات
// الواجهة، وتعقيمها مستقل عن تعقيم prefs.js.
// القواعد:
// - الافتراضي فارغ (بلا ربطات مخصصة): لا شيء يتعارض مع اختصارات
//   المتصفح/النظام أو المدمجة؛ والمدمجة (Ctrl+K، G ثم حرف، N، /، ؟…)
//   تبقى كما هي ولا يمكن تغييرها من هنا.
// - الاختصار المخصص لابد أن يحمل Ctrl أو Alt مع حرف/رقم أو F2–F12
//   (بإحداثيات e.code فيعمل مع لوحة المفاتيح العربية كما في
//   shortcuts.js)؛ وMeta (مفتاح Windows) مرفوض.
// - محجوز ومرفوض عند الحفظ: اختصارات المتصفح/النظام (Ctrl+W/T/N/R/
//   P/F/A/C/V/X/Z، F5، F11)، وCtrl+S (حفظ النافذة المدمج)، وCtrl+K
//   (البحث السريع)، وCtrl+L (القفل)، وCtrl+Shift+Q (الخروج من Kiosk)،
//   وAlt+T / Alt+B (المدمجان).
// - لا تعمل أثناء الكتابة داخل حقل، ولا على شاشة الدخول، ولا أثناء
//   فتح نافذة (modal) — مثل الاختصارات المدمجة.
// - إجراء واحد لكل اختصار، بلا تكرار؛ والحذف فردي، وإعادة التعيين
//   تمسح الكل (وتعود للافتراضي الفارغ).
import { createBus, lsGet, lsSet, typing } from './util.js';

export const SHORTCUTS_KEY = 'ins_shortcuts';
export const MAX_CUSTOM = 30;

const gotoPage = (id) => { if (typeof nv === 'function') nv(id); else if (typeof go === 'function') go(id); };
const callFn = (name) => { try { if (typeof window !== 'undefined' && typeof window[name] === 'function') { window[name](); return true; } if (typeof globalThis !== 'undefined' && typeof globalThis[name] === 'function') { globalThis[name](); return true; } } catch (e) { /* دالة قديمة غائبة */ } return false; };

// سجل الإجراءات المتاحة للربط: تنقّل + إجراءات سريعة (نفس أزرار الشريط
// العلوي: موظف جديد، طلب دخول، رفع كشف مرتبات، تقرير سريع).
export const CUSTOM_ACTIONS = [
  { id: 'go:dash', label: 'الانتقال إلى لوحة التحكم', run: () => gotoPage('dash') },
  { id: 'go:emp', label: 'الانتقال إلى الموظفون المؤمن عليهم', run: () => gotoPage('emp') },
  { id: 'go:comp', label: 'الانتقال إلى الشركات', run: () => gotoPage('comp') },
  { id: 'go:req', label: 'الانتقال إلى طلبات الدخول', run: () => gotoPage('req') },
  { id: 'go:rec', label: 'الانتقال إلى مطابقة كشوف المرتبات', run: () => gotoPage('rec') },
  { id: 'go:fin', label: 'الانتقال إلى التقارير المالية', run: () => gotoPage('fin') },
  { id: 'go:log', label: 'الانتقال إلى سجل العمليات', run: () => gotoPage('log') },
  { id: 'go:set', label: 'الانتقال إلى الإعدادات', run: () => gotoPage('set') },
  { id: 'go:frm', label: 'الانتقال إلى استمارات التأمينات', run: () => gotoPage('frm') },
  { id: 'go:cars', label: 'الانتقال إلى تراخيص السيارات', run: () => gotoPage('cars') },
  { id: 'go:asst', label: 'الانتقال إلى المساعد الشخصي', run: () => gotoPage('asst') },
  { id: 'new:emp', label: 'موظف جديد', run: () => callFn('editE') },
  { id: 'new:comp', label: 'شركة جديدة', run: () => callFn('editC') },
  { id: 'new:req', label: 'طلب دخول جديد', run: () => callFn('editQ') },
  { id: 'new:asst', label: 'مهمة جديدة', run: () => callFn('editT') },
  { id: 'new:cars', label: 'سيارة جديدة', run: () => callFn('editCar') },
  { id: 'upload:pay', label: 'رفع كشف مرتبات', run: () => callFn('impP') },
  { id: 'quick:fin', label: 'تقرير سريع (التقارير المالية)', run: () => gotoPage('fin') },
  { id: 'search:quick', label: 'البحث السريع', run: () => { if (!callFn('gs') && typeof window !== 'undefined' && window.AmanCore && window.AmanCore.host) window.AmanCore.host.openSearch(); } },
  { id: 'theme:toggle', label: 'تبديل الوضع الفاتح / الداكن', run: () => callFn('th') }
];
export const actionLabel = (id) => { const a = CUSTOM_ACTIONS.find((x) => x.id === id); return a ? a.label : id; };

// اختصارات محجوزة: متصفح/نظام + مدمجة في البرنامج — تُرفض عند الحفظ.
export const RESERVED = new Set([
  'Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+KeyR', 'Ctrl+KeyP', 'Ctrl+KeyF',
  'Ctrl+KeyA', 'Ctrl+KeyC', 'Ctrl+KeyV', 'Ctrl+KeyX', 'Ctrl+KeyZ', 'Ctrl+KeyY',
  'Ctrl+KeyS', 'Ctrl+KeyK', 'Ctrl+KeyL', 'Ctrl+Shift+KeyQ',
  'Alt+KeyT', 'Alt+KeyB', 'F5', 'F11', 'Ctrl+F5'
]);
const KEY_LABEL = (code) => {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F\d+$/.test(code)) return code;
  return code;
};
// «Ctrl+Shift+KeyN» أو «Ctrl + Shift + N» ← {ctrl,shift,alt,code} أو null.
// يقبل حرفاً/رقماً (KeyX/DigitX) أو F2–F12؛ ويرفض Meta والمفاتيح الوظيفية
// المنفردة (Enter/Tab/Esc/الأسهم/المسافة) والاختصار بلا Ctrl/Alt.
export function parseCombo(s) {
  if (typeof s !== 'string') return null;
  const parts = s.split('+').map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  let ctrl = false, shift = false, alt = false, code = null;
  for (const p of parts) {
    const l = p.toLowerCase();
    if (l === 'ctrl' || l === 'control') ctrl = true;
    else if (l === 'shift') shift = true;
    else if (l === 'alt') alt = true;
    else if (l === 'meta' || l === 'cmd' || l === 'win') return null;
    else if (code) return null;
    else if (/^[a-z0-9]$/.test(l)) code = /[0-9]/.test(l) ? 'Digit' + l : 'Key' + l.toUpperCase();
    else if (/^key[a-z]$/.test(l)) code = 'Key' + l.slice(3).toUpperCase();
    else if (/^digit[0-9]$/.test(l)) code = 'Digit' + l.slice(5);
    else if (/^f([2-9]|1[0-2])$/.test(l)) code = 'F' + l.slice(1);
    else return null;
  }
  if (!code || (!ctrl && !alt)) return null;
  return { ctrl, shift, alt, code };
}
export function comboFromEvent(e) {
  if (!e || !e.code) return null;
  return { ctrl: !!(e.ctrlKey || e.metaKey), shift: !!e.shiftKey, alt: !!e.altKey, code: e.code };
}
export function comboKey(c) {
  if (!c || !c.code) return '';
  return [(c.ctrl ? 'Ctrl' : ''), (c.shift ? 'Shift' : ''), (c.alt ? 'Alt' : ''), c.code].filter(Boolean).join('+');
}
export function formatCombo(c) {
  const o = typeof c === 'string' ? parseCombo(c) : c;
  if (!o) return '';
  return [(o.ctrl ? 'Ctrl' : ''), (o.shift ? 'Shift' : ''), (o.alt ? 'Alt' : ''), KEY_LABEL(o.code)].filter(Boolean).join(' + ');
}
export function isReserved(c) {
  if (typeof c === 'string') {
    const t = c.trim();
    if (/^f\d+$/i.test(t)) return RESERVED.has(t.toUpperCase()); // مفتاح وظيفي منفرد (F5/F11)
    return RESERVED.has(comboKey(parseCombo(t)));
  }
  return RESERVED.has(comboKey(c));
}

// التحقق عند الحفظ: تعيد نص الخطأ أو null. list: الربطات الحالية (للكشف عن التكرار).
export function validateBinding(b, list) {
  const c = typeof b.combo === 'string' ? parseCombo(b.combo) : b.combo;
  if (!c) return 'اختصار غير صالح: اضغط Ctrl أو Alt مع حرف أو رقم أو F2–F12';
  if (!CUSTOM_ACTIONS.some((a) => a.id === b.action)) return 'إجراء غير معروف';
  if (isReserved(c)) return 'هذا الاختصار محجوز للمتصفح أو النظام أو لاختصار مدمج — اختر غيره';
  const k = comboKey(c);
  if ((list || []).some((x) => comboKey(typeof x.combo === 'string' ? parseCombo(x.combo) : x.combo) === k)) return 'هذا الاختصار مربوط بإجراء آخر بالفعل';
  return null;
}
export function sanitizeBindings(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    const c = typeof b.combo === 'string' ? parseCombo(b.combo) : b.combo;
    if (!c || isReserved(c)) continue;
    if (!CUSTOM_ACTIONS.some((a) => a.id === b.action)) continue;
    const combo = comboKey(c);
    if (out.some((x) => x.combo === combo)) continue;
    out.push({ combo, action: b.action });
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}

const bus = createBus();
export const onCustomShortcuts = (fn) => bus.on(fn);
export function loadCustomShortcuts() {
  try { return sanitizeBindings(JSON.parse(lsGet(SHORTCUTS_KEY, 'null'))); } catch (e) { return []; }
}
export function saveCustomShortcuts(list) {
  const clean = sanitizeBindings(list);
  const ok = lsSet(SHORTCUTS_KEY, JSON.stringify(clean));
  if (ok) bus.emit(clean);
  return clean;
}
// تعيد {ok:true} أو {ok:false, error} — ولا تحفظ عند الخطأ.
export function addBinding(combo, action) {
  const list = loadCustomShortcuts();
  const err = validateBinding({ combo, action }, list);
  if (err) return { ok: false, error: err };
  const c = typeof combo === 'string' ? parseCombo(combo) : combo;
  return { ok: true, list: saveCustomShortcuts([...list, { combo: comboKey(c), action }]) };
}
export function removeBinding(combo) {
  const k = typeof combo === 'string' ? comboKey(parseCombo(combo)) : comboKey(combo);
  return saveCustomShortcuts(loadCustomShortcuts().filter((x) => x.combo !== k));
}
export function resetCustomShortcuts() { return saveCustomShortcuts([]); }
export const listCustomShortcuts = () => loadCustomShortcuts();

const blocked = () => { try { return !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('lo')); } catch (e) { return false; } };
const modalOpen = () => {
  try {
    const m = typeof document !== 'undefined' ? document.getElementById('modal') : null;
    return !!((m && m.classList.contains('on')) || (typeof document !== 'undefined' && document.querySelector('.ef-ov')));
  } catch (e) { return false; }
};
export function matchCustom(e) {
  if (!e || e.defaultPrevented || blocked() || modalOpen()) return null;
  if (typing(e.target) || typing(typeof document !== 'undefined' ? document.activeElement : null)) return null;
  const c = comboFromEvent(e);
  if (!c || (!c.ctrl && !c.alt)) return null;
  const k = comboKey(c);
  const hit = loadCustomShortcuts().find((x) => x.combo === k);
  return hit ? hit.action : null;
}
export function runCustomAction(id) {
  const a = CUSTOM_ACTIONS.find((x) => x.id === id);
  if (!a) return false;
  try { a.run(); return true; } catch (e) { return false; }
}
// التقاط (capture) قبل مستمع الاختصارات المدمجة (bubble) حتى تحسم
// الربطة المخصصة أولاً وتمنع المدمج من الازدواج معها.
export function onCustomKey(e) {
  const id = matchCustom(e);
  if (!id) return;
  e.preventDefault();
  e.stopPropagation();
  runCustomAction(id);
}
let installed = false;
export function installCustomShortcuts() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('keydown', onCustomKey, true);
}
