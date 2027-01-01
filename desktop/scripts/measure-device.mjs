#!/usr/bin/env node
// قياس مرجعي M1–M6 وM8 في Node على بيانات اصطناعية مولَّدة.
// الاستخدام: node desktop/scripts/measure-device.mjs [--n 555|5000]
// **لا يقرأ أي بيانات حية ولا يلمس أي جهاز.** الأرقام هنا مرجع
// للمقارنة فقط؛ وقياس الجهاز الحقيقي (M1–M9) إجراء مستقل بموافقة
// المستخدم (docs/wave-2/measure-m1-m9.md). M7 يدوي بالكامل.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import * as core from '../../packages/aman-core/src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const args = process.argv.slice(2);
const ni = args.indexOf('--n');
const N = ni >= 0 ? parseInt(args[ni + 1], 10) || 555 : 555;

const sha256Hex = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const initSqlJs = (await import(pathToFileURL(path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', 'sql-wasm.js')).href)).default;
const SQL = await initSqlJs({ locateFile: (f) => path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', f) });
const migs = readdirSync(path.join(ROOT, 'packages', 'aman-core', 'drizzle', 'sqlite'))
  .filter((f) => f.endsWith('.sql')).sort()
  .map((f) => ({ tag: f.slice(0, 4), sql: readFileSync(path.join(ROOT, 'packages', 'aman-core', 'drizzle', 'sqlite', f), 'utf8') }));

// مولّد اصطناعي صغير (أسماء وأرقام وهمية — لا بيانات حقيقية).
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261130 + N);
const FIRST = ['أحمد', 'محمد', 'علي', 'حسن', 'خالد', 'إبراهيم', 'سارة', 'منى'];
const companies = ['ايطاليانو اتش تى', 'ابو ستة', 'سيليو'].map((name, i) => ({ id: `c${i + 1}`, name, no: String(100 + i), sector: '', addr: '', _u: 1796000000000 + i }));
const emps = [];
for (let i = 0; i < N; i++) {
  emps.push({
    id: `e${i + 1}`, code: String(60000 + i), name: `${FIRST[Math.floor(rnd() * FIRST.length)]} ${FIRST[Math.floor(rnd() * FIRST.length)]} ${FIRST[Math.floor(rnd() * FIRST.length)]}`,
    job: 'عامل', cid: companies[i % 3].id, insno: String(100000 + i),
    nid: `29${String(1000000000000 + Math.floor(rnd() * 8999999999999)).slice(0, 12)}`,
    start: '2024-01-01', wage: Math.round((2700 + rnd() * 14000) * 100) / 100,
    status: i < N * 0.8 ? 'active' : 'resigned', _u: 1796000000000 + i * 1000,
  });
}
const S = { cfg: { min: 2700, max: 16700, emp: 11, er: 18.75 }, companies, emps, reqs: [], pay: [], tasks: [], cars: [], log: [] };

const timed = (label, fn) => {
  const t0 = performance.now();
  const r = fn();
  const ms = performance.now() - t0;
  console.log(`${label}: ${ms.toFixed(1)}ms`);
  return { r, ms };
};

const ds = core.createDataService({
  getStore: () => S, getUsers: () => [], SQL, migrations: migs, hashFn: sha256Hex,
  now: () => 1796000000000, device: 'measure',
  hooks: { save: () => {}, saveUsers: () => {}, setDualWrite: () => {}, deleteFile: () => {} },
  getActor: () => ({ u: 'measure', name: 'قياس', role: 'مدير' }),
  today: () => '2026-11-30',
});
console.log(`== قياس مرجعي — ${N} موظفاً (اصطناعي) ==`);
timed('M2 فتح القاعدة', () => ds.open(null));
timed('M3 الترحيل الأولي', () => ds.backfill());
timed('M6 قائمة 50 موظفاً', () => ds.sql.employees.list({ pageSize: 50, page: 0 }));
timed('M5 بحث «أحمد»', () => ds.sql.search.global('أحمد'));
timed('M4 مطابقة شهر (بلا كشوف)', () => ds.sql.payroll.match('2026-09'));
timed('M1+ لوحة (3 أشهر)', () => ds.sql.dashboard.monthData(['2026-09', '2026-10', '2026-11']));
const bytes = ds.exportBytes();
console.log(`M8 حجم ملف القاعدة: ${(bytes.length / 1024).toFixed(1)}KB (${bytes.length} بايت)`);
console.log('M7: يدوي — تثبيت APK جديد فوق الحالي ثم فتح التطبيق (انظر docs/wave-2/measure-m1-m9.md).');
console.log('M9: غير متاح في Node — يُقاس على الجهاز بمراقبة النظام.');
