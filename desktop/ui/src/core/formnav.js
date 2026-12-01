// التنقل بالأسهم وEnter بين حقول النماذج — الموجة 3 §5.5 (تعميم PR-B):
// الأسهم في الجداول (gridnav.js) لا تغطي النماذج؛ هذا التنقل بين الحقول
// في نموذج «تعديل موظف» (EmpForm.vue) والنموذج القديم form() — قديم + Vue، المنصتان.
// القواعد:
// - أسفل/Enter = الحقل التالي، أعلى = الحقل السابق؛ يمين/يسار داخل حقل
//   نصي تنتقل فقط عند حافة المؤشر (نفس قاعدة gridnav مع عكس RTL).
// - SELECT وTEXTAREA ومربعات الاختيار والراديو والملف تُترك أصلية:
//   تُتخطى عند التنقل بالأسهم ويُصل إليها بـ Tab.
// - عند آخر حقل: أسفل/Enter لا يفعلان شيئاً ولا يرسلان (يمنعان إرسال
//   Enter القديم في index.html)؛ وعند أول حقل: أعلى لا يفعل شيئاً.
// - مفاتيح حقل الاسم تُترك لـ onNameKey عند فتح قائمة الإكمال (.ef-sg).
// - مستمع keydown في طور الالتقاط حتى يسبق معالج Enter القديم في index.html.

export const FORM_ATTR = 'data-formnav';
export const FORM_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];

/* ---------- المنطق الخالص (يُختبر في node بلا DOM) ---------- */
// n: عدد الحقول، i: مؤشر الحقل الحالي.
// تعيد مؤشر الحقل الجديد أو null عند الحافة/مفتاح غير مدعوم.
export function nextField(n, i, key, rtl) {
  let j = i;
  if (key === 'ArrowDown' || key === 'Enter') j = i + 1;
  else if (key === 'ArrowUp') j = i - 1;
  else if (key === 'ArrowLeft') j = i + (rtl ? 1 : -1);
  else if (key === 'ArrowRight') j = i + (rtl ? -1 : 1);
  else return null;
  if (j < 0 || j >= n) return null;
  return j;
}

/* ---------- مساعدات DOM ---------- */
// الحقول القابلة للتنقل: مدخلات نصية فقط (بما فيها number/date/password)؛
// SELECT وTEXTAREA والاختيار/الراديو/الملف/الأزرار تُترك أصلية.
function isNavField(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  const t = (el.type || 'text').toLowerCase();
  if (t === 'checkbox' || t === 'radio' || t === 'file' || t === 'button' || t === 'submit' || t === 'reset' || t === 'hidden') return false;
  if (el.disabled) return false;
  return true;
}
export function formFields(form) {
  return [...form.querySelectorAll('input')].filter((el) => isNavField(el) && el.offsetParent !== null);
}
function isRtl(form) {
  try {
    const d = form.ownerDocument || document;
    const el = form.closest('[dir]') || (d && d.documentElement);
    if (el && el.dir) return el.dir.toLowerCase() === 'rtl';
    if (typeof getComputedStyle === 'function') return getComputedStyle(form).direction === 'rtl';
  } catch (e) { /* بلا DOM */ }
  return true; // البرنامج عربي RTL افتراضياً
}
function atCaretEdge(target, key, rtl) {
  // يمين/يسار داخل حقل نصي: الانتقال فقط عند حافة المؤشر وبلا تحديد.
  if (target.selectionStart == null || target.selectionEnd == null) return false;
  if (target.selectionStart !== target.selectionEnd) return false;
  if (key === 'ArrowLeft') return rtl ? target.selectionStart >= (target.value || '').length : target.selectionStart === 0;
  if (key === 'ArrowRight') return rtl ? target.selectionStart === 0 : target.selectionStart >= (target.value || '').length;
  return true;
}

/* ---------- معالج الحدث (طور الالتقاط — قبل معالج Enter القديم) ---------- */
export function onFormKey(e) {
  if (!e || e.defaultPrevented || e.isComposing) return false;
  if (!FORM_KEYS.includes(e.key)) return false;
  const t = e.target;
  if (!t || !t.closest) return false;
  const form = t.closest('[' + FORM_ATTR + ']');
  if (!form) return false;
  // حقل الاسم: عند فتح قائمة الإكمال تُترك المفاتيح لـ onNameKey.
  if (t.id === 'f_name' && form.querySelector('.ef-sg')) return false;
  // الحقول غير القابلة للتنقل (select/textarea/اختيار/راديو/ملف/زر) تُترك أصلية.
  if (t.tagName !== 'INPUT' || !isNavField(t)) return false;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !atCaretEdge(t, e.key, isRtl(form))) return false;
  const fields = formFields(form);
  const i = fields.indexOf(t);
  if (i < 0) return false;
  const j = nextField(fields.length, i, e.key, isRtl(form));
  if (j === null) {
    // عند الحافة: أسفل/Enter في آخر حقل يمنعان إرسال Enter القديم دون تحريك؛
    // وباقي مفاتيح الحافة تترك السلوك الأصلي.
    if ((e.key === 'ArrowDown' || e.key === 'Enter') && i === fields.length - 1) {
      e.preventDefault();
      e.stopPropagation();
      return true;
    }
    return false;
  }
  e.preventDefault();
  e.stopPropagation();
  try {
    fields[j].focus();
    if (fields[j].select) fields[j].select();
  } catch (err) { return false; }
  return true;
}

let installed = false;
export function installFormNav() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('keydown', onFormKey, true);
}
