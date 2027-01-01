// المُطبِّع القانوني الواحد للبحث النصي — الموجة 2ج (§5).
// normalizeSearchText هي nz() في index.html:850 حرفياً (نفس القواعد
// بنفس الترتيب): أرقام مشرقية ← غربية، أإآ ← ا، ى ← ي، ة ← ه،
// تصغير، توحيد مسافات. أي اختلاف هنا يعني نتائج بحث مختلفة بين
// القديم والجديد فيفشل C-2 — فلا تُعدَّل إلا باختبار ذهبي.
// hayText هي hay() في index.html:852 حرفياً — بلا DOM وبلا cn()
// (اسم الشركة يُمرَّر كمعامل)، وتُستخدم لبناء عمود search_text
// عند الكتابة (في المرآة) وللمقارنة المرجعية في الاختبارات الذهبية.
export const normalizeSearchText = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// dmy حرفياً من index.html:205 (تاريخ YYYY-MM-DD ← DD/MM/YYYY).
export const dmy = (s) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
};

// المفاتيح التي يستثنيها hay() من نص البحث.
export const SEARCH_SKIP_KEYS = ['id', 'docs', '_u', 'photo', 'hist', 'nf', 'rows', 'sn'];

// نص البحث لسجل واحد — نفس منطق hay() حرفياً: كل حقل نصي في السجل
// (عدا المستثناة والفارغة والكائنات)، والتواريخ مع صيغة DD/MM/YYYY،
// ثم اسم الشركة (من cid) ثم كلمة الحالة (مؤمن عليه / مستقيل).
// الناتج مطبَّع بـ normalizeSearchText وجاهز للفهرسة والاستعلام معاً.
export function hayText(o, companyName) {
  const p = [];
  for (const k in o) {
    const v = o[k];
    if (SEARCH_SKIP_KEYS.includes(k) || v === '' || v == null || typeof v === 'object') continue;
    p.push(/^\d{4}-\d\d-\d\d$/.test(v) ? v + ' ' + dmy(v) : v);
  }
  if (o.cid) p.push(companyName || '');
  if (o.status == 'active') p.push('مؤمن عليه');
  else if (o.status == 'resigned') p.push('مستقيل');
  return normalizeSearchText(p.join(' '));
}

// بناء نص البحث لسجل موظف من صف علائقي: fromRow أولاً (ليعيد شكل
// كائن S نفسه)، ثم hayText. اسم الشركة من خريطة الشركات (المرآة
// تبنيها مرة لكل حفظة). يُستدعى من mirror.js عند الكتابة لا عند
// الاستعلام — فالعمود مخزَّن لا محسوب.
export function searchTextForEmployeeRow(row, empFromRow, companyNameById) {
  const e = empFromRow(row);
  return hayText(e, companyNameById ? companyNameById(e.cid) : '');
}

export function searchTextForCompanyRow(row, companyFromRow) {
  return hayText(companyFromRow(row));
}

export function searchTextForRequestRow(row, requestFromRow, companyNameById) {
  const q = requestFromRow(row);
  return hayText(q, companyNameById ? companyNameById(q.cid) : '');
}

export function searchTextForVehicleRow(row, vehicleFromRow) {
  return hayText(vehicleFromRow(row));
}

export function searchTextForTaskRow(row, taskFromRow) {
  return hayText(taskFromRow(row));
}

// الجداول القابلة للبحث وعمود نص البحث فيها (§5.2).
export const SEARCHABLE_TABLES = ['employees', 'companies', 'entry_requests', 'vehicles', 'tasks'];

// تقسيم استعلام مطبَّع إلى كلمات (للبحث AND-of-words في FTS5 وLIKE).
export function searchWords(q) {
  return normalizeSearchText(q).split(' ').filter(Boolean);
}

// بناء تعبير MATCH آمن لـ FTS5 من كلمات الاستعلام: كل كلمة بين
// علامتي تنصيص مزدوجتين (تحييد كل محارف الصياغة الخاصة) ومربوطة
// بـ AND. كلمة أقصر من 3 أحرف لا يفهرسها trigram — يُعاد null
// فيستخدم المتصل مسار LIKE بدلاً منها.
export function fts5MatchExpr(q) {
  const words = searchWords(q);
  if (!words.length) return null;
  if (words.some((w) => w.length < 3)) return null;
  return words.map((w) => '"' + w.replace(/"/g, '""') + '"').join(' AND ');
}
