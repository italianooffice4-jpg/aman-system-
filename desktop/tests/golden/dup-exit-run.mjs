#!/usr/bin/env node
// اختبارات ذهبية للتصحيح الجماعي لأرقام الاستقالة المكررة + إظهار حقول
// الاستقالة في نموذج الموظف (15.11.24).
//   1. التصحيح الجماعي: موظف نشط رقم طلب استقالته هو نفسه رقم طلب
//      التحاقه (غلطة نسخ) — معاينة + قائمة اختيار + تأكيد بكتابة «تأكيد»
//      ثم مسح رقم وتاريخ طلب الاستقالة للمحددين فقط. المستقيلون لا يُمسّوا.
//   2. نموذج الموظف: حقول الاستقالة تظهر لموظف نشط سجله يحمل بيانات
//      استقالة، ومسحها وحفظها يثبت القيم الفارغة (كان النموذج يخفيها
//      عن النشط فتعذّر تصحيحها من التطبيق).
// يقيس: دوال النواة النقية، ومنطق النموذج (toModel/toValues/validate/
// diffModel)، والحراس الساكنة على الغراء والإعدادات والنموذج، والحزمتان
// المبنيتان متطابقتان وتحويان الميزة.
// الاستخدام (من مجلد desktop):  node tests/golden/dup-exit-run.mjs [--root <جذر المستودع>]
// مربوطة في tests/run-all.sh كجناح golden (dup-exit).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../../packages/aman-core/src/index.js';

// نموذج الموظف يقرأ window.a9 (محمي بـ typeof) — وفّر window فارغة قبل
// الاستيراد الديناميكي حتى لا يرمي ReferenceError في Node.
globalThis.window = {};
const emp = await import('../../ui/src/core/empform.js');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- بيانات اصطناعية تماماً لهذا الملف ----------
// اسم ورقم تأميني وقومي وطلبات وهمية — لا تطابق أي موظف حقيقي.
const mkEmp = (over = {}) => ({
  id: 'e1', name: 'سيد علي محمود', code: '22100', insno: '87654321', nid: '29901011234567',
  job: 'عامل', wage: 2700, cid: 'c1', start: '2026-11-12', status: 'active',
  reqIn: '11223344', reqInDate: '2026-11-23', reqOut: '', reqOutDate: '', end: '', rtype: '',
  inSt: 'بانتظار التأكيد', ...over,
});
const DUP_ACTIVE = mkEmp({ id: 'e1', reqOut: '11223344', reqOutDate: '2026-11-23' });
const DUP_ACTIVE_NUM = mkEmp({ id: 'e2', name: 'منى اختبار', insno: '87654322', nid: '29902021234567', reqIn: 11223345, reqOut: 11223345, reqInDate: '2026-11-23', reqOutDate: '2026-11-23' });
const DUP_RESIGNED = mkEmp({ id: 'e3', name: 'حسن مستقيل', insno: '87654323', nid: '29903031234567', status: 'resigned', reqOut: '11223346', reqOutDate: '2026-11-23', end: '2026-11-23', rtype: 'استقالة' });
const DIFF_REQ = mkEmp({ id: 'e4', name: 'خالد مختلف', insno: '87654324', nid: '29904041234567', reqIn: '11223344', reqOut: '99887766', reqOutDate: '2026-12-01' });
const NO_EXIT = mkEmp({ id: 'e5', name: 'سلمى بلا استقالة', insno: '87654325', nid: '29905051234567' });
const EMPS = [DUP_ACTIVE, DUP_ACTIVE_NUM, DUP_RESIGNED, DIFF_REQ, NO_EXIT];

// ---------- أ: دوال النواة النقية — الأهداف ----------
let targets = core.bulkDupExitReqTargets(clone(EMPS));
check('الأهداف: نشطان مكرران فقط (المستقيل والمختلف وبلا استقالة مستبعدون)', targets.length === 2 && targets.some((t) => t.id === 'e1') && targets.some((t) => t.id === 'e2'), JSON.stringify(targets.map((t) => t.id)));
check('الأهداف: تحمل الاسم والتأميني والطلب والتاريخين', targets.every((t) => t.name && t.insno && t.req && t.reqInDate && t.reqOutDate));
check('الأهداف: رقم رقمي (number) يُطابق نصاً (لا حساسية لنوع الرقم)', targets.some((t) => t.id === 'e2' && t.req === '11223345'));
check('الأهداف: قائمة فارغة ← صفر أهداف', core.bulkDupExitReqTargets([]).length === 0);
check('الأهداف: طلب التحاق فارغ لا يُحتسب هدفاً', core.bulkDupExitReqTargets([mkEmp({ reqIn: '', reqOut: '' })]).length === 0);

// ---------- ب: دوال النواة النقية — المعاينة ----------
let pv = core.previewBulkDupExitReq(clone(EMPS));
check('المعاينة: ok وعدد 2 وعنوان مسح رقم الاستقالة المكرر', pv.ok === true && pv.count === 2 && pv.title === 'مسح رقم وتاريخ طلب الاستقالة المكرر', JSON.stringify(pv).slice(0, 200));
check('المعاينة: التغييرات تحمل empId والاسم والتأميني والطلب', pv.changes.length === 2 && pv.changes.every((c) => c.empId && c.label.includes('طلب') && c.to === 'يُمسح'));
check('المعاينة: بلا أهداف ← خطأ واضح', core.previewBulkDupExitReq([NO_EXIT]).ok === false && /لا يوجد/.test(core.previewBulkDupExitReq([NO_EXIT]).error || ''));

// ---------- ج: دوال النواة النقية — التطبيق ----------
let emps1 = clone(EMPS);
let r1 = core.applyBulkDupExitReq(emps1, ['e1']);
check('التطبيق لمحدد واحد: applied=1 ومسح رقمه وتاريخه فقط', r1.ok === true && r1.applied === 1 && emps1[0].reqOut === '' && emps1[0].reqOutDate === '' && emps1[0].reqIn === '11223344', JSON.stringify(r1).slice(0, 200));
check('التطبيق لمحدد واحد: غير المحدد (e2) بقي كما هو', emps1[1].reqOut === 11223345 && emps1[1].reqOutDate === '2026-11-23');
check('التطبيق لمحدد واحد: المستقيل (e3) لم يُمسّ رغم تطابق رقمه', emps1[2].reqOut === '11223346' && emps1[2].reqOutDate === '2026-11-23');
check('التطبيق: سجل العمليات «إصلاح جودة» + رمز qfix', r1.log && r1.log.action === 'إصلاح جودة' && /\[qfix\|dup-exit\|bulk\|clear-dup-exit\]/.test(r1.log.detail || ''));
let emps2 = clone(EMPS);
let r2 = core.applyBulkDupExitReq(emps2);
check('التطبيق بلا قائمة اختيار: يصحّح كل الأهداف (2)', r2.ok === true && r2.applied === 2 && emps2[0].reqOut === '' && emps2[1].reqOut === '');
check('التطبيق: تاريخ الالتحاق والرقم التأميني بلا تغيير', emps2[0].start === '2026-11-12' && emps2[0].insno === '87654321' && emps2[0].reqIn === '11223344');
let r3 = core.applyBulkDupExitReq(clone(EMPS), []);
check('التطبيق بقائمة فارغة: مرفوض (لا تطبيق بلا تحديد)', r3.ok === false && /لم تختر/.test(r3.error || ''));
let emps4 = clone(EMPS);
// محاكاة تغيّر البيانات تحت المعاينة: e1 استقال فعلاً قبل التطبيق
emps4[0].status = 'resigned';
let r4 = core.applyBulkDupExitReq(emps4, ['e1', 'e2']);
check('التطبيق يعيد الحساب: من تغيّرت حالته يُتخطى (applied=1)', r4.ok === true && r4.applied === 1 && emps4[0].reqOut === '11223344' && emps4[1].reqOut === '');
let r5 = core.applyBulkDupExitReq(clone(EMPS).map((e) => ({ ...e, reqOut: e.reqIn === e.reqOut ? '' : e.reqOut, reqOutDate: '' })));
check('التطبيق بعد تصحيح الكل: لا أهداف ← خطأ', r5.ok === false);

// ---------- د: منطق نموذج الموظف — إظهار حقول الاستقالة للنشط ----------
const mWith = emp.toModel(DUP_ACTIVE, false, true);
check('toModel: نشط برقم استقالة + extraRes ← الحقول موجودة بالقيم', mWith.reqOut === '11223344' && mWith.reqOutDate === '23/11/2026' && 'end' in mWith && 'rtype' in mWith, JSON.stringify(mWith).slice(0, 200));
const mWithout = emp.toModel(DUP_ACTIVE, false, false);
check('toModel: نشط برقم استقالة بلا extraRes ← الحقول غائبة (السلوك القديم)', !('reqOut' in mWithout) && !('reqOutDate' in mWithout));
const mClean = emp.toModel(NO_EXIT, false, true);
check('toModel: نشط بلا بيانات استقالة ← الحقول موجودة فارغة (بلا قيم مختلقة)', mClean.reqOut === '' && mClean.reqOutDate === '' && mClean.rtype === '');
const vCleared = emp.toValues({ ...mWith, reqOut: '', reqOutDate: '' }, false, true);
check('toValues: مسح الحقلين + extraRes ← القيم الفارغة تُحفظ (ليست غائبة)', vCleared.reqOut === '' && vCleared.reqOutDate === '');
const vHidden = emp.toValues({ ...mWith, reqOut: '', reqOutDate: '' }, false, false);
check('toValues: مسح الحقلين بلا extraRes ← لا تُسلسل أصلاً (ثغرة القديم)', !('reqOut' in vHidden));
const d1 = emp.diffModel(DUP_ACTIVE, { ...mWith, reqOut: '', reqOutDate: '' }, false, false, true);
check('diffModel: مسح رقم الاستقالة يظهر في المراجعة (من الرقم إلى —)', d1.some((c) => c.k === 'reqOut' && c.from === '11223344' && c.to === '—') && d1.some((c) => c.k === 'reqOutDate'), JSON.stringify(d1));
const d2 = emp.diffModel(DUP_ACTIVE, { ...mWith, reqOut: '', reqOutDate: '' }, false, false, false);
check('diffModel: بلا extraRes لا يظهر مسح الاستقالة في المراجعة (ثغرة القديم)', !d2.some((c) => c.k === 'reqOut' || c.k === 'reqOutDate'));

// ---------- هـ: التحقق — صيغة التواريخ الظاهرة فقط، بلا إلزام جديد ----------
// نموذج صالح: اسم + شركة + قومي 14 رقماً + أجر (القومي 'unknown' بلا a9 فلا خطأ)
const baseM = emp.toModel(DUP_ACTIVE, false, true);
const ctxShow = { id: 'e1', rs: false, orig: DUP_ACTIVE, showRes: true };
const ctxHide = { id: 'e1', rs: false, orig: DUP_ACTIVE, showRes: false };
check('validate: نشط ببيانات استقالة ظاهرة وتاريخ نهاية فارغ ← بلا خطأ end (غير ملزم)', Object.keys(emp.validate(baseM, ctxShow).err).length === 0, JSON.stringify(emp.validate(baseM, ctxShow).err));
const badDate = { ...baseM, reqOutDate: '99/99/2026' };
check('validate: تاريخ استقالة بصيغة خاطئة وهو ظاهر ← خطأ صيغة', !!emp.validate(badDate, ctxShow).err.reqOutDate, JSON.stringify(emp.validate(badDate, ctxShow).err));
check('validate: نفس التاريخ الخاطئ وهو مخفي ← بلا خطأ (لا يُفحَّق ما لا يظهر)', !emp.validate(badDate, ctxHide).err.reqOutDate);
const badEnd = { ...baseM, end: '32/13/2026' };
check('validate: تاريخ نهاية بصيغة خاطئة وهو ظاهر ← خطأ صيغة', !!emp.validate(badEnd, ctxShow).err.end);

// ---------- و: حراس ساكنة — النواة والغراء ----------
// الحزمة المبنية تُفحص بعد npm run build:bundle؛ فإن لم تُبنَ بعدُ
// فشلت هذه الحراس بصوت عالٍ (وهو المقصود — لا تُمرَّر بلا بناء).
const bundleD = read('desktop/src/merge/aman-core.bundle.js');
const bundleA = read('android/src/merge/aman-core.bundle.js');
check('حزمة النواة: الديسكتوب والأندرويد متطابقتان وتحويان دوال التصحيح الجماعي', bundleD === bundleA && bundleD.includes('bulkDupExitReqTargets') && bundleD.includes('previewBulkDupExitReq') && bundleD.includes('applyBulkDupExitReq') && bundleD.includes('clear-dup-exit'));
check('حزمة النواة: دوال C13/C16 السابقة ما زالت فيها (لا انحدار)', bundleD.includes('applyBulkRaiseMin') && bundleD.includes('applyBulkShiftStart') && bundleD.includes('listMonthEndStartGroups'));
const glueD = read('desktop/ui/src/core/quality.js');
const glueA = read('android/ui/src/core/quality.js');
check('غراء الجودة: متطابق بين المنصتين ويصدّر المعاينة والتطبيق + lg/save', glueD === glueA && glueD.includes('export function previewBulkDupExitReq()') && glueD.includes('export function applyBulkDupExitReq(selectedIds)') && glueD.includes('c.previewBulkDupExitReq(S.emps || [])') && glueD.includes('c.applyBulkDupExitReq(S.emps || [], selectedIds)'));
const setD = read('desktop/ui/src/SetPage.vue');
const setA = read('android/ui/src/SetPage.vue');
check('الإعدادات: متطابقة بين المنصتين', setD === setA);
check('الإعدادات: بطاقة التصحيح الجماعي بعد بطاقة C16 (لا قبلها ولا بدلها)', setD.indexOf('تصحيح جماعي لأرقام الاستقالة المكررة') > setD.indexOf('تصحيح جماعي لتواريخ الالتحاق في آخر الشهر (C16)') && setD.includes('تصحيح جماعي لتواريخ الالتحاق في آخر الشهر (C16)'));
check('الإعدادات: فتح المعاينة + تأكيد عبر بوابة الموافقة (bulk-edit + تأكيد)', setD.includes('A.dupOpen') && setD.includes('dupConfirm') && setD.includes("target: 'bulk-dup-exit-req'") && setD.includes('applyBulkDupExitReq(sel)'));
check('الإعدادات: قائمة اختيار مع تحديد الكل وإلغائه + تعطيل التأكيد بلا تحديد', setD.includes('dupSelectAll') && setD.includes('dupDeselectAll') && setD.includes(':disabled="!dupSelected.length"') && setD.includes('v-model="dupSelected"'));
check('الإعدادات: المستقيلون مذكورون كغير متأثرين في نص البطاقة', setD.includes('المستقيلون لا يتأثرون'));
const formD = read('desktop/ui/src/EmpForm.vue');
const formA = read('android/ui/src/EmpForm.vue');
check('نموذج الموظف: متطابق بين المنصتين', formD === formA);
check('نموذج الموظف: قسم الاستقالة يظهر بـ showRes لا بـ rs وحدها', formD.includes('<template v-if="showRes">') && !formD.includes('<template v-if="rs">'));
check('نموذج الموظف: hasExit من بيانات السجل الأصلية + تمريرها في toModel/الحفظ/المراجعة', formD.includes('hasExit') && formD.includes('toModel(e || {}, rs.value, hasExit.value)') && formD.includes('showRes: showRes.value') && formD.includes('diffModel(orig.value, m, rs.value, isNew.value, showRes.value)'));
check('نموذج الموظف: نجمة الإلزام على تاريخ الاستقالة للمستقيل فقط + خيار فارغ لنوعها عند النشط', formD.includes('v-if="f.r && rs"') && formD.includes('<option v-if="!rs" value="">—</option>'));
const coreFormD = read('desktop/ui/src/core/empform.js');
const coreFormA = read('android/ui/src/core/empform.js');
check('منطق النموذج: متطابق بين المنصتين ويسلسل حقول الاستقالة عند extraRes', coreFormD === coreFormA && coreFormD.includes('visibleKeys(rs, extraRes)') && coreFormD.includes('toValues(m, rs, !!opts.showRes)') && coreFormD.includes("if (k === 'reqOutDate' && !rs && !ctx.showRes) return;"));
const uiD = read('desktop/src/ui/aman-ui.js');
const uiA = read('android/src/ui/aman-ui.js');
check('حزمة الواجهة: الديسكتوب والأندرويد متطابقتان وتحويان بطاقة التصحيح وقسم الاستقالة الظاهر', uiD === uiA && uiD.includes('تصحيح جماعي لأرقام الاستقالة المكررة') && uiD.includes('bulk-dup-exit-req') && uiD.includes('showRes'));
const cssD = read('desktop/src/ui/aman-ui.css');
const cssA = read('android/src/ui/aman-ui.css');
check('ملف أنماط الواجهة متطابق بين المنصتين', cssD === cssA);

// ---------- حراس البيانات الاصطناعية ----------
const self = read('desktop/tests/golden/dup-exit-run.mjs');
const workNum = '0120' + '1087984'; // رقم شغل المستخدم — يُبنى ديناميكياً حتى لا يظهر حرفياً هنا
check('لا رقم شغل حقيقي في ملف الاختبار', !self.includes(workNum));
check('أرقام الاختبار اصطناعية (87654321 / 11223344 / 29901011234567)', self.includes('87654321') && self.includes('11223344') && self.includes('29901011234567'));

console.log(`== golden-dup-exit: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
