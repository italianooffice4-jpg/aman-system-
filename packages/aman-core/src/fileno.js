// أرقام الملفات — استخراج حرفي من desktop/index.html (الموجة 2ج).
// FNM في index.html:889-892، وfnTot في :893، وcfRank في :893،
// وFQ في :905. المعامل S هنا كائن {emps, cfg} (من JSON أو من
// صفوف SQL عبر fromRow) فيبقى نص كل دالة مطابقاً للأصل — والاختبار
// الذهبي C-1 يتحقق من ذلك بمقارنة النص بعد تطبيع المسافات.
// تحذير موثق (EXC-FNO): عند التثبيت (S.cfg.fz) يستخدم FNM حقل
// e.fno المخزَّن في S فقط — وهو خارج المخطط العلائقي (لا عمود له،
// وتسقطه toJSON)، فالقارئ SQL يحسب الترقيم غير المثبَّت دائماً.
// مقارنة الظل تُظهر هذا الفرق صراحةً عند التثبيت؛ وهو فرق مفسَّر
// لا فرق صامت. في الوضع غير المثبَّت (الحالة الشائعة) النتيجتان
// متطابقتان تماماً.
import { cfOf, CFS } from './rules.js';
import { normalizeSearchText } from './normalize.js';

export function fileNumberMap(S) {
  const m = new Map(), by = {}, fz = S.cfg && S.cfg.fz;
  S.emps.forEach((e, i) => { if (e.settlement) return; (by[e.cid] = by[e.cid] || []).push([e, i]); });
  for (const c in by) {
    const l = by[c].sort((p, q) => String(p[0].start || '9999').localeCompare(String(q[0].start || '9999')) || p[1] - q[1]);
    if (!fz) l.forEach((x, i) => m.set(x[0].id, i + 1));
    else { let mx = 0; l.forEach((x) => { if (+x[0].fno > mx) mx = +x[0].fno; }); l.forEach((x) => m.set(x[0].id, +x[0].fno > 0 ? +x[0].fno : ++mx)); }
  }
  return m;
}

export const fileNumberTotal = (S, e) => S.emps.filter((x) => !x.settlement && x.cid == e.cid).length;

// ترتيب حالة رسالة التأكيد — حرفياً من index.html:893.
export const cfRank = (e) => ({ [CFS[2]]: 0, [CFS[0]]: 1, [CFS[1]]: 2 })[cfOf(e).st] ?? 3;

// تحليل استعلام «ملف N» — حرفياً من index.html:905 (nz هي
// normalizeSearchText نفسه).
export function parseFileQuery(q) {
  const m = /^(?:ملف|رقم الملف|file|#)\s*(\d+)$/i.exec(normalizeSearchText(q || ''));
  return m ? +m[1] : 0;
}
