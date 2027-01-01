// (1) بيانات S «تفاعلية»: نُعلِم الواجهة بعد كل حفظ للبيانات الرئيسية بدل ما كل صفحة تتذكر تعيد الرسم بنفسها.
// الآلية: اعتراض الكتابة في localStorage['ins_sys_v1'] (نفس المفتاح — لا تغيير في التخزين) ثم إطلاق حدث مجمَّع.
// لماذا ليس Proxy عميقًا على S؟ لأن S يُستبدل بالكامل في الاسترجاع/المزامنة، وتُستعمل عليه عمليات مثل sort/splice المباشرة،
// والكود القديم يعتمد على save() كنقطة حفظ واحدة؛ فاعتراض الحفظ أأمن ويغطي كل المسارات.
import { createBus } from './util.js';

export const MAIN_KEY = 'ins_sys_v1';
const bus = createBus();
let ver = 0, timer = 0, hooked = false;

export const dataVersion = () => ver + (timer ? 1 : 0);
export const onData = (fn) => bus.on(fn);
export function touch() {
  // الرقم يرتفع مرة واحدة لكل دفعة حفظات (وليس مرة لكل حفظة):
  // الإصدار الملتزَم ver يرتفع عند إطلاق الإعلان المجمَّع فقط، لكن
  // dataVersion() تحسب الدفعة المعلَّقة (+1 ما دام المؤقّت قائمًا)،
  // فترى التخزينات المؤقتة المفتاحية بنسخة البيانات (alerts/dash/EL)
  // النسخة الجديدة فورًا في نفس الدورة (مثلاً save() ثم go(cur)) دون
  // انتظار مهلة 30ms — وإلا عادت شاشةٌ بياناتٍ قديمة بعد الحفظ.
  // بهذا يبقى ضمان التجميع («3 حفظات = إعلان واحد وإصدار واحد») سليمًا
  // مع بقاء الرؤية الفورية التي اعتمد عليها إصلاح أداء التنقل.
  if (timer) return;
  timer = setTimeout(() => { timer = 0; ver++; bus.emit(ver); }, 30);   // تجميع الحفظات المتتالية (استيراد Excel مثلًا) في إعلان واحد
}
// إعلان حفظ بلا كتابة localStorage (الموجة 3 §6.3): بعد العقد تتوقف
// كتابة JSON فيُستدعى هذا من حدث DataService 'saved' عبر الغراء؛
// يعيد استخدام touch() نفسه (تجميع 30ms) فيمنع الإعلان المزدوج.
export function notifySave() { touch(); }
export function installStore() {
  if (hooked) return; hooked = true;
  const si = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k) {
    try { return si.apply(this, arguments); }
    finally { if (this === localStorage && k === MAIN_KEY) touch(); }
  };
}
