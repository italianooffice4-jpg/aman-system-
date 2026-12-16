#!/usr/bin/env node
// اختبارات ذهبية لإشعارات مهمات المساعد الشخصي على أندرويد (15.11.40).
// الحساب الحقيقي يُقرأ من غراء aman-v22-task-notify.js نفسه ويُنفَّذ
// في سياق معزول؛ والجافا/الحقن/الواجهة تُحرس ساكناً لأن AlarmManager
// لا يعمل في الـ VM. التأكيد النهائي للإطلاق والتطبيق مقفول على
// جهاز سامسونج الحقيقي.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const ri = args.indexOf('--root');
const ROOT = ri >= 0 && args[ri + 1] ? path.resolve(args[ri + 1]) : path.resolve(HERE, '..', '..', '..');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
const read = (...p) => readFileSync(path.join(ROOT, ...p), 'utf8');

const glueD = read('desktop', 'src', 'merge', 'aman-v22-task-notify.js');
const glueA = read('android', 'src', 'merge', 'aman-v22-task-notify.js');
check('الغراء: الديسكتوب والأندرويد متطابقان بايتاً بايتاً', glueD === glueA);

const sandbox = { window: {}, console, setTimeout, clearTimeout, setInterval, clearInterval, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } } };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(glueD, sandbox, { filename: 'aman-v22-task-notify.js' });
const itemsOf = sandbox.window.amanTaskScheduleItems;
check('الغراء: بطاقة الأذونات في الشكل القديم أيضاً (لا Vue فقط)', glueD.includes('aman-task-notify-enable') && glueD.includes('ins_ui_asst') && glueD.includes('__amanTaskNotifyWrapped'));
check('الغراء يصدّر amanTaskScheduleItems ودواله العامة', typeof itemsOf === 'function'
  && typeof sandbox.window.amanTaskNotifySyncSoon === 'function'
  && typeof sandbox.window.amanTaskNotifyEnable === 'function'
  && typeof sandbox.window.amanTaskNotifyRefresh === 'function');

const NOW = new Date(2026, 11, 16, 8, 0, 0, 0).getTime();
const at = (h, m = 0, day = 16) => new Date(2026, 11, day, h, m, 0, 0).getTime();
const base = { id: 't1', title: 'مهمة اختبار', notes: '', due: '2026-12-16', time: '09:00', pri: 'عادية', rem: '0', rep: '', done: false, nf: {} };

{
  const items = itemsOf([base], NOW);
  check('rem=0: منبه واحد في وقت الموعد بالضبط 09:00', items.length === 1 && items[0].fireAt === at(9) && items[0].kind === 'reminder' && items[0].key === `t1|reminder|${at(9)}`, JSON.stringify(items));
  check('الحمولة تحمل العنوان والموعد لعرض الإشعار', items[0].title === 'مهمة اختبار' && items[0].body.includes('2026-12-16') && items[0].body.includes('09:00'));
}
for (const [rem, fire] of [['10', at(8, 50)], ['30', at(8, 30)], ['60', at(8, 0)], ['1440', at(9, 0, 15)]]) {
  const now = rem === '1440' ? at(8, 0, 14) : at(7, 0);
  const items = itemsOf([{ ...base, rem }], now);
  check(`rem=${rem}: الإطلاق قبل الموعد بنفس عدد الدقائق`, items.length === 1 && items[0].fireAt === fire, JSON.stringify(items));
}
{
  const items = itemsOf([{ ...base, time: '' }], NOW);
  check('بلا وقت: الافتراضي 09:00 كما في tick()', items.length === 1 && items[0].fireAt === at(9) && items[0].dueTime === '09:00');
  check('rem=-1: بلا منبه', itemsOf([{ ...base, rem: '-1' }], NOW).length === 0);
  check('مهمة منجزة: بلا منبه', itemsOf([{ ...base, done: true }], NOW).length === 0);
  check('بلا موعد وبلا تأجيل: بلا منبه', itemsOf([{ ...base, due: '' }], NOW).length === 0);
  check('تاريخ غير صالح (30 فبراير): بلا منبه', itemsOf([{ ...base, due: '2027-02-30' }], NOW).length === 0);
  check('وقت غير صالح: بلا منبه', itemsOf([{ ...base, time: '25:99' }], NOW).length === 0);
  check('موعد ماضٍ: بلا منبه', itemsOf([base], at(9, 1)).length === 0);
  check('أُطلق من قبل (nf): بلا منبه مكرر', itemsOf([{ ...base, nf: { [String(at(9))]: 1 } }], NOW).length === 0);
  check('rem غير رقمي: بلا منبه', itemsOf([{ ...base, rem: 'x' }], NOW).length === 0);
  check('بلا معرّف أو عنوان: بلا منبه', itemsOf([{ ...base, id: '' }, { ...base, id: 't2', title: ' ' }], NOW).length === 0);
}
{
  const sn = at(8, 20);
  const items = itemsOf([{ ...base, due: '', time: '', rem: '-1', sn }], NOW);
  check('تأجيل مستقبلي بلا موعد: منبه snooze مستقل', items.length === 1 && items[0].kind === 'snooze' && items[0].fireAt === sn && items[0].key === `t1|snooze|${sn}`, JSON.stringify(items));
  const both = itemsOf([{ ...base, sn }], NOW);
  check('تذكير + تأجيل مستقبليان: منبهان بمفتاحين مختلفين مرتبان زمنياً', both.length === 2 && both[0].kind === 'snooze' && both[1].kind === 'reminder');
  check('تأجيل ماضٍ: لا يُجدول', itemsOf([{ ...base, rem: '-1', sn: at(7, 59) }], NOW).length === 0);
}
{
  const before = itemsOf([base], NOW);
  const edited = itemsOf([{ ...base, time: '10:30' }], NOW);
  check('التعديل: المفتاح القديم يختفي والجديد يحل محله (إلغاء/استبدال)', before[0].key !== edited[0].key && edited[0].fireAt === at(10, 30) && !edited.some((x) => x.key === before[0].key));
  check('الحذف: الحمولة فارغة فتُلغى كل المنبهات', itemsOf([], NOW).length === 0);
  check('الإنجاز: الحمولة بلا المهمة فتُلغى منبهاتها', itemsOf([{ ...base, done: true }], NOW).length === 0);
  const next = { ...base, id: 't1-next', due: '2026-12-17', rep: 'daily', nf: {}, sn: 0 };
  const recurring = itemsOf([{ ...base, done: true }, next], NOW);
  check('التكرار: الوقوع التالي بعد الإنجاز يُجدول بنفس المسار', recurring.length === 1 && recurring[0].id === 't1-next' && recurring[0].fireAt === at(9, 0, 17));
  const many = Array.from({ length: 700 }, (_, i) => ({ ...base, id: 't' + i, time: '09:' + String(i % 60).padStart(2, '0') }));
  check('سقف الحمولة 500 منبه', itemsOf(many, NOW).length === 500);
}
{
  // قرار الواجهة/الخلفية: نفس نافذة nosi_fg_at (60 ثانية).
  const shouldNotify = (fgAt, now) => !(fgAt > 0 && now - fgAt < 60000);
  check('في الواجهة: لا إشعار نظام مكرر (remindBox يتولى)', shouldNotify(NOW, NOW + 1000) === false);
  check('في الخلفية/مقفول: إشعار نظام', shouldNotify(0, NOW) === true && shouldNotify(NOW - 61000, NOW) === true);
}

const plug = read('android', 'native', 'AmanTasksPlugin.java');
const recv = read('android', 'native', 'AmanTaskReceiver.java');
const init = read('android', 'scripts', 'android-init.mjs');
check('الـ plugin: AmanTasks + إذن notify + sync/getState/request/openExact/consumeLaunch/consumeFired',
  plug.includes('name = "AmanTasks"') && plug.includes('@Permission(alias = "notify"')
  && plug.includes('public void sync(') && plug.includes('public void getState(')
  && plug.includes('requestNotifyPermission') && plug.includes('openExactAlarmSettings')
  && plug.includes('consumeLaunchTask') && plug.includes('consumeFired')
  && plug.includes('ACTION_REQUEST_SCHEDULE_EXACT_ALARM') && plug.includes('aman_task_open'));
check('الـ receiver: AlarmManager دقيق + بديل غير دقيق + قناة tasks عالية + فتح المساعد + منع تكرار بالحذف قبل الإشعار',
  recv.includes('setExactAndAllowWhileIdle') && recv.includes('setAndAllowWhileIdle')
  && recv.includes('canScheduleExactAlarms') && recv.includes('"tasks"')
  && recv.includes('IMPORTANCE_HIGH') && recv.includes('aman_task_open')
  && recv.includes('writeItems(context, kept);') && recv.indexOf('writeItems(context, kept);') < recv.indexOf('postNotification(context, found)'));
check('الـ receiver: استمرارية SharedPreferences + إقلاع/تحديث/وقت/منطقة زمنية + إعادة حساب الموعد المحلي',
  recv.includes('getSharedPreferences(PREFS') && recv.includes('ACTION_BOOT_COMPLETED')
  && recv.includes('ACTION_MY_PACKAGE_REPLACED') && recv.includes('ACTION_TIME_CHANGED')
  && recv.includes('ACTION_TIMEZONE_CHANGED') && recv.includes('recomputeReminder'));
check('الـ receiver: تحقق/سقف عند الحدود ولا انهيار على بيانات تالفة',
  recv.includes('MAX_ITEMS = 500') && recv.includes('sanitize') && recv.includes('catch (Exception ignored)'));
check('الحقن: أذونات المنبه الدقيق/الإقلاع + نسخ الملفين + تسجيل AmanTasks + receiver بمدخلين idempotent',
  init.includes('android.permission.SCHEDULE_EXACT_ALARM') && init.includes('android.permission.RECEIVE_BOOT_COMPLETED')
  && init.includes('AmanTasksPlugin.java') && init.includes('AmanTaskReceiver.java')
  && init.includes('registerPlugin(AmanTasksPlugin.class);')
  && init.includes('com.aman.system.TASK_ALARM') && init.includes('android:exported="false"')
  && init.includes('BOOT_COMPLETED') && init.includes('MY_PACKAGE_REPLACED'));

for (const side of ['desktop', 'android']) {
  const index = read(side, 'index.html');
  check(`${side}: خطاف save() المركزي + تحميل الغراء + كتم إشعار الويب المكرر على الأندرويد الأصلي`,
    index.includes('amanTaskNotifySyncSoon') && index.includes('src/merge/aman-v22-task-notify.js')
    && index.includes('Capacitor.Plugins.AmanTasks'));
}
{
  const pageD = read('desktop', 'ui', 'src', 'AsstPage.vue');
  const pageA = read('android', 'ui', 'src', 'AsstPage.vue');
  check('شاشة المساعد: متطابقة وفيها بطاقة/زر تفعيل الإشعارات والمنبهات الدقيقة',
    pageD === pageA && pageD.includes('taskNotifyMissing') && pageD.includes('enableTaskNotify')
    && pageD.includes('تفعيل إشعارات المهام') && pageD.includes('إذن المنبهات الدقيقة'));
  const uiD = read('desktop', 'src', 'ui', 'aman-ui.js');
  const uiA = read('android', 'src', 'ui', 'aman-ui.js');
  check('حزمة الواجهة: متطابقة وتحوي زر التفعيل (لا حزمة قديمة)', uiD === uiA && uiD.includes('تفعيل إشعارات المهام'));
}

console.log(`== golden-task-notify: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
