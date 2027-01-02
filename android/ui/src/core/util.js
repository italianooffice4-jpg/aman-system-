// أدوات صغيرة مشتركة — بدون أي اعتماد على Vue (حتى يمكن اختبارها مباشرة).
export function createBus() {
  const fns = new Set();
  return {
    on(fn) { fns.add(fn); return () => fns.delete(fn); },
    emit(...a) { fns.forEach(f => { try { f(...a); } catch (e) { console.error('[AmanUI]', e); } }); }
  };
}
export const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
export function debounce(fn, ms) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}
export const typing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.isContentEditable);
export const isHex = (s) => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
/* تنسيق التاريخ الموحّد للعرض في النظام كله: يوم/شهر/سنة (DD/MM/YYYY).
   التخزين الداخلي يفضل ISO (YYYY-MM-DD) كما هو — دي دوال عرض فقط. */
export const dmy = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
export const my = (s) => { const m = /^(\d{4})-(\d\d)$/.exec(String(s || '')); return m ? m[2] + '/' + m[1] : String(s || ''); };
const p2 = (n) => String(n).padStart(2, '0');
export const dmyDate = (d) => (d instanceof Date && !isNaN(d) ? p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() : '');
export const dmyTs = (ts) => { const d = new Date(ts); return isNaN(d) ? '—' : dmyDate(d) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
