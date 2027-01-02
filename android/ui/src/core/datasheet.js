// ورقة بيانات موظف جاهزة (JSON) — تُقرأ الاستمارة خارج أمان وتُجهَّز الورقة،
// وأمان يملأ خانات شاشة الموظف الجديد منها مرة واحدة بلا إدخال خانة خانة.
// الشكل: { fields: { name, nid, insno, company| cid, job, wage, start, reqIn,
//   reqInDate, reqInOfficer, nat, qual, sector, subcode, ptype, phone,
//   addr_b, addr_s, addr_v, addr_d, addr_g }, photo: { name, dataUrl }, docKind }
// التواريخ ISO (YYYY-MM-DD) أو DD/MM/YYYY. مفاتيح عربية بديلة مقبولة.
const AR = {
  'الاسم': 'name', 'الرقم القومي': 'nid', 'الرقم التأميني': 'insno', 'الشركة': 'company',
  'الوظيفة': 'job', 'الأجر': 'wage', 'الأجر الشهري': 'wage', 'تاريخ الالتحاق': 'start',
  'رقم طلب الالتحاق': 'reqIn', 'تاريخ طلب الالتحاق': 'reqInDate',
  'موظف التأمينات': 'reqInOfficer', 'الجنسية': 'nat', 'المؤهل': 'qual', 'القطاع': 'sector',
  'كود الاشتراك': 'subcode', 'نوع المدة': 'ptype', 'رقم التليفون': 'phone',
  'عقار رقم': 'addr_b', 'الشارع': 'addr_s', 'القرية': 'addr_v', 'القسم / المركز': 'addr_d', 'المحافظة': 'addr_g',
};
const KEYS = ['name', 'nid', 'insno', 'code', 'job', 'wage', 'start', 'reqIn', 'reqInDate', 'reqInOfficer',
  'nat', 'qual', 'sector', 'subcode', 'ptype', 'phone', 'addr_b', 'addr_s', 'addr_v', 'addr_d', 'addr_g'];
const norm = (s) => String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const dmy = (v) => {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + '/' + m[3];
  return s;
};

export function parseDataSheet(text, companies) {
  let j;
  try { j = JSON.parse(text); } catch (e) { return { error: 'الملف مش ورقة بيانات سليمة' }; }
  const src = (j && typeof j === 'object' && j.fields && typeof j.fields === 'object') ? j.fields : j;
  if (!src || typeof src !== 'object') return { error: 'الملف مش ورقة بيانات سليمة' };
  const f = {};
  Object.keys(src).forEach((k) => {
    const key = KEYS.includes(k) ? k : AR[k];
    if (key && src[k] != null && String(src[k]).trim() !== '') f[key] = String(src[k]).trim();
  });
  if (!f.name) return { error: 'ورقة البيانات بلا اسم' };
  if (!f.nid || f.nid.replace(/\D/g, '').length !== 14) return { error: 'ورقة البيانات رقمها القومي ناقص أو غلط' };
  f.start = dmy(f.start); f.reqInDate = dmy(f.reqInDate);
  const compName = src.company || src['الشركة'] || '';
  let cid = src.cid || '';
  if (!cid && compName) {
    const hit = (companies || []).find((c) => norm(c.name) === norm(compName));
    if (!hit) return { error: 'الشركة «' + compName + '» مش موجودة في أمان' };
    cid = hit.id;
  }
  if (cid) f.cid = cid;
  const photo = (j.photo && typeof j.photo.dataUrl === 'string' && j.photo.dataUrl.startsWith('data:'))
    ? { name: j.photo.name || 'استمارة.jpg', dataUrl: j.photo.dataUrl } : null;
  return { prefill: f, photo, docKind: j.docKind || 'التحاق' };
}
