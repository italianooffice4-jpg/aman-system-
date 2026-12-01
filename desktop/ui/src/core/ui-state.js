// حالة الواجهة في مفتاح مستقل ins_ui_state (الموجة 3 §6.2 — تنفيذ
// الفصل المصمم في 2ج ADR-024): الشاشة الحالية، عدد الصفوف في الصفحة،
// النوافذ المنبثقة المفتوحة. لا إشارة إلى S إطلاقاً — الحالة تنجو من
// استبدال S كاملاً (الاسترجاع/المزامنة).
// الترحيل الأولي: الصفحة من prefs.last (ins_ui_prefs) إن وُجدت؛
// لا ينقل ins_ui_prefs نفسه ولا يمسّ S.log (بيانات لا حالة).
export const UI_STATE_KEY = 'ins_ui_state';
export const DEFAULT_UI_STATE = { v: 1, page: 'dash', perPage: 25, openModals: [] };
const PAGE_RE = /^[a-z0-9_-]{1,24}$/i;
const PER_PAGES = [25, 50, 100];

const defaultStorage = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const readRaw = (st, key) => {
  try {
    const v = st.getItem(key);
    return v == null ? null : v;
  } catch (e) {
    return null;
  }
};
const writeRaw = (st, key, value) => {
  try {
    st.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
};

export function sanitizeUiState(o) {
  const s = { v: 1, page: DEFAULT_UI_STATE.page, perPage: DEFAULT_UI_STATE.perPage, openModals: [] };
  if (!o || typeof o !== 'object') return s;
  if (typeof o.page === 'string' && PAGE_RE.test(o.page)) s.page = o.page;
  if (PER_PAGES.includes(+o.perPage)) s.perPage = +o.perPage;
  if (Array.isArray(o.openModals)) {
    s.openModals = [...new Set(o.openModals.filter((x) => typeof x === 'string' && PAGE_RE.test(x)))].slice(0, 8);
  }
  return s;
}

export function loadUiState(storage) {
  const st = storage || defaultStorage();
  if (st) {
    const raw = readRaw(st, UI_STATE_KEY);
    if (raw != null) {
      try {
        return sanitizeUiState(JSON.parse(raw));
      } catch (e) {
        /* تالف — يُعاد الافتراضي أدناه */
      }
    }
    // ترحيل أولي: الصفحة من prefs.last (ins_ui_prefs).
    const prefsRaw = readRaw(st, 'ins_ui_prefs');
    if (prefsRaw != null) {
      try {
        const p = JSON.parse(prefsRaw);
        if (p && typeof p.last === 'string' && PAGE_RE.test(p.last)) {
          return { ...DEFAULT_UI_STATE, openModals: [], page: p.last };
        }
      } catch (e) {
        /* لا شيء */
      }
    }
  }
  return { ...DEFAULT_UI_STATE, openModals: [] };
}

export function saveUiState(state, storage) {
  const st = storage || defaultStorage();
  if (!st) return false;
  return writeRaw(st, UI_STATE_KEY, JSON.stringify(sanitizeUiState(state)));
}
