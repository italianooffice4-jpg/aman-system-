// مشاركة عامة — منطق نقي بلا اعتماديات منصة (15.11.20).
// الفكرة: زرار «مشاركة» واحد يعمل على أي ملف في التطبيق — ليس
// حصراً على تقرير المحاسب. على أندرويد يفتح ورقة مشاركة النظام
// (المستخدم يختار واتساب أو أي تطبيق، ثم يختار الشخص من داخل
// ذلك التطبيق — التطبيق نفسه لا يقرأ الشاتات ولا يرتبط بواتساب).
// على الديسكتوب (بلا ورقة مشاركة) يفتح واتساب ويب: إن حُفظ رقم
// المحاسب في الإعدادات (ins_wa_acct) يفتح شاته مباشرة برابط
// wa.me، وإلا يفتح web.whatsapp.com فيختار الشات بنفسه ويرفق
// الملف (علامة المشبك). لا إرسال تلقائي أبداً — المشاركة تمر
// دائماً بضغطة من المستخدم (لا WhatsApp Business API).

export const WA_NUMBER_KEY = 'ins_wa_acct';

// يطبّع رقماً مصرياً (أو دولياً) إلى الصيغة الدولية بلا + ولا
// مسافات، كما يتطلبها wa.me. يقبل: 01xxxxxxxxx، +201xxxxxxxxx،
// 00201xxxxxxxxx، 201xxxxxxxxx، وأرقاماً دولية أخرى كما هي.
// يرجع '' إن لم يكن في الرقم 9 أرقام على الأقل بعد التنظيف.
export function waIntl(raw) {
  if (raw == null) return '';
  let d = String(raw).replace(/[^\d]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  // مصر: 01xxxxxxxxx (11 رقماً) ← 20xxxxxxxxx
  if (d.length === 11 && d.startsWith('01')) d = '20' + d.slice(1);
  // مصر بلا صفر: 1xxxxxxxxx (10 أرقام) ← 20xxxxxxxxx
  else if (d.length === 10 && d.startsWith('1')) d = '20' + d;
  if (d.length < 9 || d.length > 15) return '';
  return d;
}

// نص الرسالة الجاهزة التي تُرفق برابط wa.me.
export function waText(filename) {
  return 'مشاركة ملف من Aman System: ' + (filename || 'ملف');
}

// رابط واتساب ويب للمشاركة: شات مباشر إن وُجد رقم صالح، وإلا
// الصفحة الرئيسية لواتساب ويب فيختار المستخدم الشات بنفسه.
export function waShareUrl(number, filename) {
  const intl = waIntl(number);
  if (!intl) return 'https://web.whatsapp.com/';
  return 'https://wa.me/' + intl + '?text=' + encodeURIComponent(waText(filename));
}

// يقرر مسار المشاركة من بيئة التشغيل:
//   'native' — أندرويد مع إضافتي Capacitor (Share + Filesystem)
//   'wa-web' — سطح مكتب (Electron) مع desk.saveFile: حفظ الملف ثم واتساب ويب
//   'save'   — لا مسار مشاركة متاح: حفظ الملف فقط (متصفح عادي، أو ديسكتوب بلا saveFile)
export function shareTarget(env) {
  const e = env || {};
  if (e.isAndroid && e.hasShare && e.hasFilesystem) return 'native';
  if (e.isDesktop && e.hasSaveFile) return 'wa-web';
  return 'save';
}
