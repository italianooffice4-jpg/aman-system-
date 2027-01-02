#!/usr/bin/env node
// اختبارات ذهبية لحالات الانقطاع: الحساب بلا جمعة/إجازات، الإنذارات،
// المتقطع بنافذة 12 شهرًا، واعتماد الخروج بعد 11/21.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) { pass++; console.log('✔ ' + name); } else { fail++; console.log('✘ ' + name + (detail ? ' — ' + detail : '')); } };

const srcD = readFileSync(path.join(ROOT, 'desktop/ui/src/core/absence.js'), 'utf8');
const srcA = readFileSync(path.join(ROOT, 'android/ui/src/core/absence.js'), 'utf8');
check('المصدر: الديسكتوب والأندرويد متطابقان', srcD === srcA);
const pageD = readFileSync(path.join(ROOT, 'desktop/ui/src/AbsPage.vue'), 'utf8');
check('الشاشة فيها إنشاء وطباعة إنذار وهيدر بريد واستمارة 6 ورجوع', ['فتح الحالة وحساب المواعيد', 'طباعة الإنذار', 'طباعة هيدر البريد', 'تجهيز استمارة 6', 'الموظف رجع'].every((s) => pageD.includes(s)));

globalThis.S = { emps: [{ id: 'e1', name: 'موظف تجريبي', nid: '123', status: 'active' }], tasks: [] };
let n = 0;
globalThis.uid = () => 'id' + (++n);
globalThis.today = () => '2026-12-01';
globalThis.lg = () => {}; globalThis.save = () => {}; globalThis.TS = () => S.tasks; globalThis.toast = () => {};
const A = await import(pathToFileURL(path.join(ROOT, 'desktop/ui/src/core/absence.js')).href);

const r = A.createCase('e1', '2026-12-01', 'عنوان تجريبي', '');
check('فتح الحالة', r.ok === true);
const p = A.planCase(r.c, '2026-12-17');
check('المتصل: إنذار أول بعد 5 محسوبًا بلا جمعة (6/7/8 ديسمبر)', p.warnings[0].date === '2026-12-06' && p.warnings[0].draftDate === '2026-12-07' && p.warnings[0].sendDate === '2026-12-08', JSON.stringify(p.warnings[0]));
check('المتصل: إنذار ثانٍ بعد 10 (12/13/14 ديسمبر)', p.warnings[1].date === '2026-12-12' && p.warnings[1].draftDate === '2026-12-13' && p.warnings[1].sendDate === '2026-12-14');
check('استمارة 6 تالت يوم تحرير الثاني وتاريخ الخروج أول يوم انقطاع', p.form6Due === '2026-12-15' && p.exitDate === '2026-12-01');
check('اعتماد الخروج بعد اليوم 11 لا عند 10', p.eligibleDate === '2026-12-13' && A.planCase(r.c, '2026-12-12').eligible === false && A.planCase(r.c, '2026-12-13').eligible === true);
const html2 = A.warningHtml(r.c, r.c.warnings[1], S.emps[0], '');
check('الإنذار الثاني يشير لتاريخ تحرير الأول (7 ديسمبر) لا إرساله', html2.includes('بتاريخ 07/12/2026'));
check('الإنذار بلا لوجو/اسم أمان وعلى شركة إيطاليانو HT', !html2.includes('أمان') && html2.includes('ايطاليانو HT'));
check('مهام التنبيه: قبل الإجراء بيوم والساعة 9 يوم الإجراء', S.tasks.some((t) => t.due === '2026-12-07' && t.time === '09:00') && S.tasks.some((t) => t.due === '2026-12-08' && t.time === '09:00'));

A.closeReturn(r.c, '2026-12-07', '', '');
const r2 = A.createCase('e1', '2027-01-04', 'عنوان تجريبي', '');
const p2 = A.planCase(r2.c, '2027-01-04');
check('المتقطع: الخمسة الأولى تتجمع ولا فصل عند 10 متراكمة', p2.prior === 5 && p2.warnings[0].total === 10 && p2.warnings[0].kind === 'return');
check('المتقطع: صياغة متقطعة في الإنذار', A.warningHtml(r2.c, r2.c.warnings[0], S.emps[0], '').includes('يوما متقطعة'));

A.addHoliday('2026-12-08', 'إجازة تجريبية');
const c3 = { id: 'x', empId: 'e9', episodes: [{ start: '2026-12-01' }], warnings: [] };
check('الإجازة الرسمية ترحّل الإرسال لأول يوم عمل', A.planCase(c3, '2026-12-17').warnings[0].sendDate === '2026-12-09');
const postal = A.postalHtml([{ name: 'أ', address: 'عنوان أ' }, { name: 'ب', address: 'عنوان ب' }], '2026-12-08', '');
check('هيدر البريد: إجمالي الخطابات وتحريرًا بتاريخ الإرسال', postal.includes('إجمالي عدد الخطابات 2') && postal.includes('تحريرا في 08/12/2026'));

console.log(`\nabsence: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
