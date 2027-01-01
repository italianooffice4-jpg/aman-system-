#!/usr/bin/env node
// اختبارات ذهبية لتحديث الأكواد البنكية (Client_No) والتليفونات من
// ملف نتيجة المطابقة: مطابقة بالرقم القومي مع النشطين فقط، معاينة
// بالمستبعدين وأسبابهم، تطبيق يغيّر code/phone/_u فقط.
// الاستخدام (من مجلد desktop): node tests/golden/bank-codes-run.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
let pass = 0; let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
}
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));

// بيانات اصطناعية تماماً
const mk = (over = {}) => ({
  id: 'e1', name: 'موظف اختبار', code: '100', phone: '', nid: '29901011234567',
  status: 'active', wage: 2700, cid: 'c1', _u: 1, ...over,
});
const EMPS = [
  mk({ id: 'e1' }),
  mk({ id: 'e2', name: 'تاني', code: '', phone: '01011112222', nid: '29902021234567' }),
  mk({ id: 'e3', name: 'مستقيل', code: '300', nid: '29903031234567', status: 'resigned' }),
  mk({ id: 'e4', name: 'صاحب كود', code: '99990011', nid: '29904041234567' }),
  mk({ id: 'e5', name: 'متصادم', code: '500', nid: '29905051234567' }),
];
const WORK = '0120' + '1087984';
const ROWS = [
  { name: 'موظف اختبار', nid: '29901011234567', code: '10010011', phone: '+20 101 234 5678' },
  { name: 'تاني', nid: '29902021234567', code: '20010011', phone: '123' },
  { name: 'مستقيل', nid: '29903031234567', code: '30010011', phone: '01099998888' },
  { name: 'غير موجود', nid: '29906061234567', code: '60010011', phone: '01077776666' },
  { name: 'متصادم', nid: '29905051234567', code: '99990011', phone: '01055554444' },
  { name: 'قومي غلط', nid: '123', code: '70010011', phone: '01033332222' },
  { name: 'مكرر أ', nid: '29907071234567', code: '80010011', phone: '' },
  { name: 'مكرر ب', nid: '29907071234567', code: '80020011', phone: '' },
];

let pv = core.previewBankCodePhone(clone(EMPS), clone(ROWS));
check('المعاينة: ok و8 صفوف و2 مطابق نشط و6 مستبعد', pv.ok && pv.total === 8 && pv.matched === 2 && pv.excluded.length === 6, JSON.stringify(pv).slice(0, 300));
check('المعاينة: سيتحدّث 2 (أكواد 2، تليفون 1)', pv.count === 2 && pv.codeCount === 2 && pv.phoneCount === 1);
check('المعاينة: أسباب الاستبعاد كاملة', ['مستقيل', 'غير موجود', 'يصطدم', 'غير صالح', 'مكرر'].every((t) => pv.excluded.some((x) => x.reason.includes(t))), JSON.stringify(pv.excluded));
check('المعاينة: تليفون +20 يُطبَّع لمصري', pv.changes[0].newPhone === '01012345678');
check('المعاينة: تليفون غير صالح لا يمسح الموجود وينبّه', pv.changes[1].phoneChanged === false && pv.changes[1].newPhone === '01011112222' && !!pv.changes[1].phoneNote);
check('المعاينة: بلا صفوف ← خطأ', core.previewBankCodePhone(clone(EMPS), []).ok === false);
check('تطبيع التليفون: رقم الشغل مرفوض', core.normalizeBankPhone(WORK) === '');
check('تطبيع التليفون: أرقام عربية', core.normalizeBankPhone('٠١٠١٢٣٤٥٦٧٨') === '01012345678');

let emps1 = clone(EMPS);
let before = clone(EMPS);
let r1 = core.applyBankCodePhone(emps1, clone(ROWS), null, 4242);
check('التطبيق: applied=2 أكواد 2 تليفونات 1', r1.ok && r1.applied === 2 && r1.codes === 2 && r1.phones === 1, JSON.stringify(r1).slice(0, 200));
check('التطبيق: e1 كود وتليفون و_u تحدّثت', emps1[0].code === '10010011' && emps1[0].phone === '01012345678' && emps1[0]._u === 4242);
check('التطبيق: e2 كود فقط وتليفونه القديم باقٍ', emps1[1].code === '20010011' && emps1[1].phone === '01011112222');
check('التطبيق: المستقيل والمتصادم وصاحب الكود بلا تغيير', JSON.stringify(emps1[2]) === JSON.stringify(before[2]) && JSON.stringify(emps1[3]) === JSON.stringify(before[3]) && JSON.stringify(emps1[4]) === JSON.stringify(before[4]));
check('التطبيق: لا حقل آخر تغيّر عند e1', Object.keys(before[0]).every((k) => ['code', 'phone', '_u'].includes(k) || JSON.stringify(emps1[0][k]) === JSON.stringify(before[0][k])));
check('التطبيق: سجل «إصلاح جودة» + رمز qfix', r1.log.action === 'إصلاح جودة' && /\[qfix\|bank-code-phone\|bulk\|bank-code-phone\]/.test(r1.log.detail));
let r2 = core.applyBankCodePhone(clone(EMPS), clone(ROWS), []);
check('التطبيق بقائمة فارغة مرفوض', r2.ok === false && /لم تختر/.test(r2.error || ''));
let emps3 = clone(EMPS);
let r3 = core.applyBankCodePhone(emps3, clone(ROWS), ['e2'], 99);
check('التطبيق لمحدد واحد فقط', r3.ok && r3.applied === 1 && emps3[0].code === '100' && emps3[1].code === '20010011');
let r4 = core.applyBankCodePhone(emps1, clone(ROWS), null, 5555);
check('إعادة التطبيق بعد التحديث: لا تغييرات', r4.ok === false);

// حراس ساكنة
const bundleD = read('desktop/src/merge/aman-core.bundle.js');
const bundleA = read('android/src/merge/aman-core.bundle.js');
check('حزمة النواة متطابقة وتحوي دوال الأكواد البنكية', bundleD === bundleA && bundleD.includes('previewBankCodePhone') && bundleD.includes('applyBankCodePhone'));
const glueD = read('desktop/ui/src/core/quality.js');
const glueA = read('android/ui/src/core/quality.js');
check('الغراء متطابق ويصدّر المعاينة والتطبيق', glueD === glueA && glueD.includes('export function previewBankCodePhone(rows)') && glueD.includes('export function applyBankCodePhone(rows, selectedIds)'));
const setD = read('desktop/ui/src/SetPage.vue');
const setA = read('android/ui/src/SetPage.vue');
check('الإعدادات متطابقة وتحوي بطاقة الأكواد البنكية بعد بطاقة الاستقالة المكررة', setD === setA && setD.indexOf('تحديث الأكواد البنكية والتليفونات') > setD.indexOf('تصحيح جماعي لأرقام الاستقالة المكررة'));
check('الإعدادات: رفع ملف + معاينة مستبعدين + تأكيد عبر بوابة الموافقة', setD.includes('A.bankFile') && setD.includes('bankPreview.excluded') && setD.includes("target: 'bulk-bank-code-phone'") && setD.includes('applyBankCodePhone(bankRows.value, sel)'));
const uiD = read('desktop/src/ui/aman-ui.js');
const uiA = read('android/src/ui/aman-ui.js');
check('حزمة الواجهة متطابقة وتحوي البطاقة', uiD === uiA && uiD.includes('تحديث الأكواد البنكية والتليفونات') && uiD.includes('bulk-bank-code-phone'));
const self = read('desktop/tests/golden/bank-codes-run.mjs');
check('لا رقم شغل حرفي في الاختبار', !self.includes(WORK));

console.log(`== golden-bank-codes: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
