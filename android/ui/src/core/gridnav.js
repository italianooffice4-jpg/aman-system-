// التنقل بالأسهم بين خلايا الجداول (جدول Excel بالأسهم) — الموجة 3 §5.5:
// يُبنى أولاً على شاشة مطابقة كشوف المرتبات (rec)، ثم يُعمَّم على باقي
// شاشات الإدخال حيث ينطبق بلا تعقيد (الموظفون، طلبات الدخول، المالية،
// السجل، موقف الشركات) — قديم + Vue، المنصتان.
// القواعد:
// - أعلى/أسفل بين الصفوف في نفس العمود، يمين/يسار بين الخانات؛ وEnter
//   ينزل للصف التالي في نفس العمود (مثل Excel).
// - في RTL (اتجاه البرنامج) السهم الأيمن يذهب للخلية الظاهرة يميناً، أي
//   العمود السابق في ترتيب DOM، والأيسر للعمود التالي.
// - يعمل على أي عنصر يحمل data-gridnav يحتوي صفوف <tr> (جدول عادي أو
//   DataTable في PrimeVue عبر غلافه)؛ والخلايا td/th.
// - داخل حقل نصي: أعلى/أسفل/Enter تنتقل بين الصفوف، ويمين/يسار تنتقل
//   فقط عند حافة المؤشر (حتى لا تكسر الكتابة)؛ وSELECT وTEXTAREA
//   ومربعات الاختيار لا تُمسّ (أسهمها أصلية).
// - زر/رابط داخل خلية: الأسهم تنتقل للخلية المجاورة، وEnter على الزر
//   نفسه يفعّله (لا يُختطف)؛ وEnter على خلية فارغة ينزل صفاً.
// - عند حافة الجدول لا التفاف ولا تمرير للصفحة: السهم يتوقف (بلا
//   preventDefault) فيبقى السلوك الأصلي.
// - التركيز الدائري (roving tabindex): خلية واحدة فقط tabindex=0
//   والباقي -1، فيدخل Tab للجدول مرة واحدة لا خلية خلية؛ والجدول
//   نفسه tabindex=0 في القالب فيدخل Tab إليه أولاً ثم أول سهم يضع
//   التركيز على أول خلية.
import { typing } from './util.js';

export const GRID_ATTR = 'data-gridnav';
export const GRID_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];

/* ---------- المنطق الخالص (يُختبر في node بلا DOM) ---------- */
// pos: {rows, cols, row, col} — صفوف وأعمدة الجدول، والخلية الحالية.
// تعيد {row, col} الجديدة أو null عند الحافة/مفتاح غير مدعوم.
export function nextCell(pos, key, rtl) {
  const { rows, cols, row, col } = pos;
  let r = row, c = col;
  if (key === 'ArrowUp') r--;
  else if (key === 'ArrowDown' || key === 'Enter') r++;
  else if (key === 'ArrowLeft') c += rtl ? 1 : -1;
  else if (key === 'ArrowRight') c += rtl ? -1 : 1;
  else return null;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
  return { row: r, col: c };
}

/* ---------- مساعدات DOM ---------- */
export function gridRows(grid) {
  return [...grid.querySelectorAll('tr')]
    .map((tr) => [...tr.querySelectorAll('td, th')])
    .filter((cells) => cells.length);
}
export function cellPos(grid, cell) {
  const rows = gridRows(grid);
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].indexOf(cell);
    if (c >= 0) return { rows: rows.length, cols: rows[r].length, row: r, col: c };
  }
  return null;
}
function isRtl(grid) {
  try {
    const d = grid.ownerDocument || document;
    const el = grid.closest('[dir]') || (d && d.documentElement);
    if (el && el.dir) return el.dir.toLowerCase() === 'rtl';
    if (typeof getComputedStyle === 'function') return getComputedStyle(grid).direction === 'rtl';
  } catch (e) { /* بلا DOM */ }
  return true; // البرنامج عربي RTL افتراضياً
}
export function applyRoving(grid, active) {
  gridRows(grid).forEach((cells) => cells.forEach((cell) => {
    try { cell.tabIndex = cell === active ? 0 : -1; } catch (e) { /* خلية بلا tabIndex */ }
  }));
}
export function focusCell(grid, row, col) {
  const rows = gridRows(grid);
  const cell = rows[row] && rows[row][col];
  if (!cell) return false;
  applyRoving(grid, cell);
  try { cell.focus(); } catch (e) { return false; }
  return true;
}
function atCaretEdge(target, key, rtl) {
  // يمين/يسار داخل حقل نصي: الانتقال فقط عند حافة المؤشر وبلا تحديد.
  if (target.selectionStart == null || target.selectionEnd == null) return false;
  if (target.selectionStart !== target.selectionEnd) return false;
  if (key === 'ArrowLeft') return rtl ? target.selectionStart >= (target.value || '').length : target.selectionStart === 0;
  if (key === 'ArrowRight') return rtl ? target.selectionStart === 0 : target.selectionStart >= (target.value || '').length;
  return true;
}

/* ---------- معالج الحدث ---------- */
export function onGridKey(e) {
  if (!e || e.defaultPrevented) return false;
  if (!GRID_KEYS.includes(e.key)) return false;
  const t = e.target;
  if (!t || !t.closest) return false;
  const grid = t.closest('[' + GRID_ATTR + ']');
  if (!grid) return false;
  if (t === grid) {
    // التركيز على الجدول نفسه (دخول Tab): أي سهم يضع التركيز على أول خلية.
    if (e.key === 'Enter') return false;
    e.preventDefault();
    return focusCell(grid, 0, 0);
  }
  const tag = t.tagName;
  if (tag === 'SELECT' || tag === 'TEXTAREA') return false;
  if (tag === 'INPUT' && (t.type === 'checkbox' || t.type === 'radio' || t.type === 'file' || t.type === 'button' || t.type === 'submit')) return false;
  if (t.isContentEditable) return false;
  if (tag === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !atCaretEdge(t, e.key, isRtl(grid))) return false;
  if ((tag === 'BUTTON' || tag === 'A') && e.key === 'Enter') return false; // Enter يفعّل الزر/الرابط
  const cell = t.closest('td, th');
  if (!cell || !grid.contains(cell)) return false;
  const pos = cellPos(grid, cell);
  if (!pos) return false;
  const next = nextCell(pos, e.key, isRtl(grid));
  if (!next) return false;
  e.preventDefault();
  return focusCell(grid, next.row, next.col);
}
// نقرة على خلية تجعلها خلية التركيز الدائرية وتضع التركيز فيها (حتى
// تعمل الأسهم بعد النقر؛ أما النقر على زر/حقل داخل خلية فيترك التركيز له).
function onGridPointerDown(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const grid = t.closest('[' + GRID_ATTR + ']');
  if (!grid) return;
  if (typing(t) || t.tagName === 'BUTTON' || t.tagName === 'A') return;
  const cell = t.closest('td, th');
  if (!cell || !grid.contains(cell)) return;
  applyRoving(grid, cell);
  try { cell.focus(); } catch (err) { /* بلا تركيز */ }
}
// دخول التركيز لجدول (Tab من خلية سبق تجهيزها): ثبّت التركيز الدائري.
function onGridFocusIn(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const grid = t.closest('[' + GRID_ATTR + ']');
  if (!grid || t === grid) return;
  const cell = t.closest('td, th');
  if (cell && grid.contains(cell)) applyRoving(grid, cell);
}

let installed = false;
export function installGridNav() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('keydown', onGridKey);
  document.addEventListener('pointerdown', onGridPointerDown);
  document.addEventListener('focusin', onGridFocusIn);
}
