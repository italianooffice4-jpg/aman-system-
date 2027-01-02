// قواعد الاشتراك المؤرخة وسجل الأجر — ديسمبر 2026 مقابل يناير 2027.
import * as core from '../../../packages/aman-core/src/index.js';

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
const eq = (a, b) => Math.abs(a - b) < 0.001;

const cfg = { min: 2700, max: 16700, emp: 11, er: 18.75 };
const emp = { id: 'e1', cid: 'c1', name: 'موظف تجريبي رباعي الاسم', nid: '12345678901234', insno: '123', status: 'active', start: '2025-01-01', wage: 2700 };
const data = { cfg, emps: [emp], companies: [{ id: 'c1', name: 'شركة', no: '1' }], pay: [] };
core.ensureDatedData(data, '2026-12-25');
check('الترحيل يبني قاعدتين: حتى 2026-12-31 ومن 2027-01-01', cfg.rules.length === 2 && cfg.rules[0].to === '2026-12-31' && cfg.rules[1].from === '2027-01-01');
check('الأجر المعروف يبدأ ديسمبر 2026 والأقدم غير معروف', emp.wageHist[0].from === '2026-12-01' && core.wageAt(emp, '2026-11-30').known === false);
const dec = core.calcAt(emp, cfg, '2026-12-31', '2026-12-25');
const jan = core.calcAt(emp, cfg, '2027-01-01', '2026-12-25');
check('ديسمبر: 2700 × 11% / 18.75%', eq(dec.w, 2700) && eq(dec.a, 297) && eq(dec.b, 506.25), JSON.stringify(dec));
check('يناير: يحتسب على 3200 × 11.5% / 19.25% من غير رفع المسجل', eq(jan.w, 3200) && eq(jan.a, 368) && eq(jan.b, 616) && emp.wage === 2700, JSON.stringify(jan));
check('الشامل التلقائي ×1.3 لأقرب 10', dec.total === 3510);
core.setWagePeriod(emp, { from: '2027-02-01', wage: 4000, totalMode: 'manual', total: 5555, reason: 'زيادة', source: 'قرار' }, '2026-12-25');
check('فترة جديدة تغلق السابقة وتحفظها', emp.wageHist.length === 2 && emp.wageHist[0].to === '2027-01-31' && core.wageAt(emp, '2027-01-15').wage === 2700);
check('الشامل اليدوي محفوظ لفترة واحدة', core.wageAt(emp, '2027-02-01').total === 5555 && core.wageAt(emp, '2027-01-15').total === 3510);
core.addRulePeriod(cfg, { from: '2028-01-01', min: 3500, max: 21000, emp: 12, er: 20, source: 'منشور مستقبلي' }, '2026-12-25');
check('قاعدة مستقبلية لا تغيّر يناير 2027', core.ruleForDate(cfg, '2027-06-01').min === 3200 && core.ruleForDate(cfg, '2028-01-01').min === 3500);
core.correctRulePeriod(cfg, 'rule-2027', { min: 3200, max: 19300, emp: 11.5, er: 19.25, source: 'منشور الهيئة — مصحح' }, '2026-12-25');
check('تصحيح قاعدة منفصل عن إنشاء فترة', cfg.rules.length === 3 && cfg.rules[1].source.includes('مصحح'));
const preview = core.transitionPreview([emp], cfg, '2027-01-01', '2026-12-25');
check('معاينة الانتقال: متأثر واحد وفرق 180.75', preview.affected.length === 1 && eq(preview.diff, 180.75), JSON.stringify(preview.diff));
const imported = core.importPayrollWageHistory([emp], [{ month: '2026-11', rows: [{ nid: emp.nid, wage: 2500 }] }], '2026-12-25');
check('استيراد كشف مرتبات يضيف فترة تاريخية بالمطابقة القومية', imported.added === 1 && core.wageAt(emp, '2026-11-15').wage === 2500 && core.wageAt(emp, '2026-12-15').wage === 2700);
const reconDec = core.reconAll({ emps: [emp], companies: data.companies, pay: [{ month: '2026-12', cid: 'c1', rows: [{ nid: emp.nid, wage: 2700, ded: 297 }] }] }, '2026-12', cfg);
const reconJan = core.reconAll({ emps: [emp], companies: data.companies, pay: [{ month: '2027-01', cid: 'c1', rows: [{ nid: emp.nid, wage: 2700, ded: 368 }] }] }, '2027-01', cfg);
check('مطابقة المرتبات حسب شهر الكشف', reconDec.it[0].t === 'ok' && reconJan.it[0].t === 'ok', JSON.stringify([reconDec.it[0], reconJan.it[0]]));
const f2 = core.form2Build({ emps: [emp], companies: data.companies, cfg, coId: 'c1', month: '2027-01', issued: '2027-01-10', today: '2026-12-25' });
check('نموذج 2 يناير بأجر الفترة وقاعدتها', f2.ok && f2.rows[0].wage === 2700 && f2.rows[0].wageFrom === '2026-12-01' && f2.rule.min === 3200);
const monthly = core.monthlyBuild({ emps: [{ ...emp, start: '2027-01-05' }], companies: data.companies, cfg, month: '2027-01', type: 'in' });
check('تقرير المحاسب الشهري يحمل تاريخ الأجر والقاعدة', monthly.ok && monthly.rows[0].wageFrom === '2026-12-01' && monthly.rule.emp === 11.5 && monthly.rule.er === 19.25);
const statsDec = core.stats([emp], 'c1', cfg, '2026-12-31');
const statsJan = core.stats([emp], 'c1', cfg, '2027-01-31');
check('الإحصاءات حسب التاريخ', eq(statsDec.t, 803.25) && eq(statsJan.t, 984));

const bulkEmps = [
  { id: 'b1', cid: 'c1', name: 'أول تحت الحد', status: 'active', start: '2025-01-01', wage: 2700 },
  { id: 'b2', cid: 'c1', name: 'ثان تحت الحد', status: 'active', start: '2025-01-01', wage: 3000 },
  { id: 'b3', cid: 'c1', name: 'مستقيل تحت الحد', status: 'resigned', start: '2025-01-01', end: '2026-12-20', wage: 2700 },
  { id: 'b4', cid: 'c1', name: 'فوق الحد', status: 'active', start: '2025-01-01', wage: 5000 },
];
bulkEmps.forEach((e) => core.ensureWageHist(e));
const bulk = core.bulkRaiseToRuleMin(bulkEmps, cfg, '2027-01-01', ['b1'], '2026-12-25');
check('رفع جماعي: المحدد فقط من 2027-01-01 والسابقة تُغلق 2026-12-31', bulk.count === 1 && core.wageAt(bulkEmps[0], '2027-01-01').wage === 3200 && core.wageAt(bulkEmps[0], '2026-12-31').wage === 2700 && bulkEmps[0].wageHist[0].to === '2026-12-31' && bulkEmps[0].wage === 2700);
check('رفع جماعي: غير المحدد والمستقيل وفوق الحد بلا تغيير', core.wageAt(bulkEmps[1], '2027-01-01').wage === 3000 && bulkEmps[2].wageHist.length === 1 && bulkEmps[3].wageHist.length === 1);
const bulkAll = core.bulkRaiseToRuleMin(bulkEmps, cfg, '2027-01-01', null, '2027-02-10');
check('رفع جماعي بعد يناير يبدأ من 2027-01-01 لا يوم التنفيذ', bulkAll.count === 1 && core.wageAt(bulkEmps[1], '2027-01-01').wage === 3200 && core.wageAt(bulkEmps[1], '2026-12-31').wage === 3000);

const editEmp = { id: 'b9', cid: 'c1', name: 'تعديل مباشر', status: 'active', start: '2025-01-01', wage: 3000 };
core.ensureDatedData({ cfg, emps: [editEmp] }, '2026-12-25'); editEmp.wage = 7777;
core.ensureDatedData({ cfg, emps: [editEmp] }, '2026-12-25');
check('تعديل الأجر المباشر ينشئ فترة ولا يُمسح عند الحفظ', editEmp.wage === 7777 && core.wageAt(editEmp, '2026-12-25').wage === 7777);

// ── الحد الأدنى حسب الوظيفة (15.11.53): سائق أولى 3680 وثانية 3520
// أجر اشتراك من يناير 2027 بس، والباقي 3200، وديسمبر لا يتغير.
const drvCfg = { min: 2700, max: 16700, emp: 11, er: 18.75 };
const drvEmps = [
  { id: 'd1', cid: 'c1', name: 'سائق أول', job: 'سائق درجة أولى', status: 'active', start: '2025-01-01', wage: 2700 },
  { id: 'd2', cid: 'c1', name: 'سائق ثان', job: 'سائق درجة تانية', status: 'active', start: '2025-01-01', wage: 3400 },
  { id: 'w1', cid: 'c1', name: 'عامل', job: 'عامل إنتاج', status: 'active', start: '2025-01-01', wage: 2700 },
];
core.ensureDatedData({ cfg: drvCfg, emps: drvEmps }, '2026-12-25');
check('سائق أولى: ديسمبر 2700 ويناير يحتسب 3680', core.calcAt(drvEmps[0], drvCfg, '2026-12-31').w === 2700 && core.calcAt(drvEmps[0], drvCfg, '2027-01-01').w === 3680);
check('سائق ثانية 3400 تحت حدّه 3520 في يناير', core.calcAt(drvEmps[1], drvCfg, '2027-01-01').w === 3520);
check('غير السائق على 3200 بس', core.calcAt(drvEmps[2], drvCfg, '2027-01-01').w === 3200);
const drvPv = core.transitionPreview(drvEmps, drvCfg, '2027-01-01', '2026-12-25');
check('معاينة الرفع: هدف كل واحد حسب وظيفته', drvPv.affected.length === 3 && drvPv.affected.find((x) => x.e.id === 'd1').targetMin === 3680 && drvPv.affected.find((x) => x.e.id === 'd2').targetMin === 3520 && drvPv.affected.find((x) => x.e.id === 'w1').targetMin === 3200);
const drvRaise = core.bulkRaiseToRuleMin(drvEmps, drvCfg, '2027-01-01', [{ id: 'd1' }, { id: 'w1', wage: 4500 }, { id: 'd2', wage: 3400 }], '2026-12-25');
check('رفع جماعي: حد الوظيفة والمخصص فوق الحد، والمخصص دون الحد يُرفض', drvRaise.count === 2 && drvRaise.rejected.length === 1 && core.wageAt(drvEmps[0], '2027-01-01').wage === 3680 && core.wageAt(drvEmps[2], '2027-01-01').wage === 4500 && core.wageAt(drvEmps[1], '2027-01-01').wage === 3400);
check('بعد الرفع ديسمبر ثابت والشامل ×1.3', core.wageAt(drvEmps[0], '2026-12-31').wage === 2700 && core.wageAt(drvEmps[0], '2027-01-01').total === 4780);
check('إحصاءات يناير تحمل مجموع الأجر الشامل', core.stats(drvEmps, 'c1', drvCfg, '2027-01-31').tot === 4780 + 4580 + 5850);
console.log(`\n${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);
