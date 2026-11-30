#!/usr/bin/env node
// اختبارات ذهبية للأساسيات — الموجة 3، PR 3-0.
// node فقط بلا متصفح: توحيد شجرتي ui/src (W3-2)، الرموز مصدر واحد
// (W3-3)، التفاعلية بلا localStorage (W3-4)، فصل ins_ui_state (W3-5).
// الاستخدام (من مجلد desktop):  node tests/golden/wave3-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد الأجزاء المحسوبة في wave3-expected.json من الكود
// الحالي — راجع الفروق قبل تثبيتها.
// (ملاحظة: استيراد ملفات ui/src/*.js مباشرة في node يعمل بكشف صيغة
// الوحدة التلقائي في Node 22.7+؛ وCI على Node 22.)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import * as core from '../../../packages/aman-core/src/index.js';
import { parseTokens, generateTheme } from '../../../packages/aman-ui/scripts/gen-theme.mjs';
import { dataVersion, notifySave } from '../../ui/src/core/store.js';
import { loadUiState, saveUiState, sanitizeUiState } from '../../ui/src/core/ui-state.js';
import { getViewMode, setViewMode } from '../../ui/src/core/prefs.js';
import { createPinia, setActivePinia } from 'pinia';
import { useUiStore, usePrefsStore, useViewsStore } from '../../ui/src/core/stores.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const updateMode = args.includes('--update');
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');
const CASES_PATH = path.join(HERE, 'wave3-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave3-expected.json');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`✔ ${name}`); }
  else { fail++; console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`); }
  return ok;
}
function sha256Hex(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
function diffs(actual, expected, where, out) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      out.push(`${where}: الطول ${Array.isArray(actual) ? actual.length : typeof actual} بدل ${expected.length}`);
      return;
    }
    expected.forEach((e, i) => diffs(actual[i], e, `${where}[${i}]`, out));
    return;
  }
  if (expected !== null && typeof expected === 'object') {
    for (const k of Object.keys(expected)) diffs(actual ? actual[k] : undefined, expected[k], `${where}.${k}`, out);
    return;
  }
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || Math.abs(actual - expected) > 1e-9) out.push(`${where}: ${actual} بدل ${expected}`);
    return;
  }
  if (actual !== expected) out.push(`${where}: ${JSON.stringify(actual)} بدل ${JSON.stringify(expected)}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cases = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
let expected = {};
try { expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8')); } catch { expected = {}; }
const freshExpected = {};

// ---------- sql.js + الهجرات (لاختبار DataService السلوكي W3-4.2) ----------
const sqlJsPath = path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', 'sql-wasm.js');
const initSqlJs = (await import(pathToFileURL(sqlJsPath).href)).default;
const SQL = await initSqlJs({ locateFile: (f) => path.join(ROOT, 'desktop', 'node_modules', 'sql.js', 'dist', f) });
const sqlDir = path.join(ROOT, 'packages', 'aman-core', 'drizzle', 'sqlite');
const migrationFiles = readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
const migrations = migrationFiles.map((f) => ({ tag: f.slice(0, 4), sql: readFileSync(path.join(sqlDir, f), 'utf8') }));

// ساعة حتمية للاختبارات.
let clock = 1796000000000;
const now = () => clock;
const clone = (o) => JSON.parse(JSON.stringify(o));
const w2bCases = JSON.parse(readFileSync(path.join(HERE, 'wave2b-cases.json'), 'utf8'));

// ---------- مصنع خدمة اختبارية (على نمط wave2b) ----------
function makeService(S0, opts = {}) {
  let cur = S0;
  let users = opts.users || [];
  const events = [];
  const ds = core.createDataService({
    getStore: () => cur,
    getUsers: () => users,
    SQL, migrations, hashFn: sha256Hex, now, device: 'test',
    hooks: {
      save: () => { if (opts.failJson) throw new Error('فشل JSON مصطنع'); },
      saveUsers: (list) => { users = list; },
      setDualWrite: () => {},
      deleteFile: () => {},
    },
    getActor: () => ({ u: 'admin', name: 'المدير', role: 'مدير' }),
    onEvent: (ev) => events.push(ev),
    idFn: (() => { let n = 0; return () => `w3-${++n}`; })(),
  });
  return { ds, events };
}
function openFresh(svc) {
  const r = svc.ds.open(null);
  if (!r.ok) throw new Error('open failed: ' + JSON.stringify(r));
}

// ---------- تخزين ذاكرة للتتبع (W3-5) ----------
function trackingStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  const accessed = [];
  return {
    getItem: (k) => { accessed.push(k); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { m.set(k, String(v)); },
    accessed,
    raw: (k) => (m.has(k) ? m.get(k) : null),
  };
}

// ================= W3-2: توحيد شجرتي ui/src =================
console.log('\n— W3-2: توحيد شجرتي ui/src —');
{
  const walk = (d, base = d) => {
    const out = [];
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) out.push(...walk(p, base));
      else out.push(path.relative(base, p));
    }
    return out.sort();
  };
  const dFiles = walk(path.join(ROOT, 'desktop', 'ui', 'src'));
  const aFiles = walk(path.join(ROOT, 'android', 'ui', 'src'));
  freshExpected.uiSrcFileCount = dFiles.length;
  check('W3-2.1: الشجرتان فيهما الملفات نفسها', JSON.stringify(dFiles) === JSON.stringify(aFiles), `desktop ${dFiles.length} ≠ android ${aFiles.length}`);
  check('W3-2.1b: عدد ملفات ui/src = المتوقع', dFiles.length === expected.uiSrcFileCount, `${dFiles.length} بدل ${expected.uiSrcFileCount}`);
  const hashFile = (p) => sha256Hex(readFileSync(p, 'utf8'));
  const bad = dFiles.filter((f) => hashFile(path.join(ROOT, 'desktop', 'ui', 'src', f)) !== hashFile(path.join(ROOT, 'android', 'ui', 'src', f)));
  check('W3-2.2: كل ملف في الشجرتين متطابق بايتاً', bad.length === 0, bad.slice(0, 5).join(', '));
  const four = ['GlobalHost.vue', 'TrendChart.vue', 'core/charts.js', 'core/install.js'];
  const bad4 = four.filter((f) => hashFile(path.join(ROOT, 'desktop', 'ui', 'src', f)) !== hashFile(path.join(ROOT, 'android', 'ui', 'src', f)));
  check('W3-2.3: الملفات الأربعة المختلف فيها أصلاً متطابقة الآن', bad4.length === 0, bad4.join(', '));
  const bundleD = sha256Hex(readFileSync(path.join(ROOT, 'desktop', 'src', 'ui', 'aman-ui.js'), 'utf8'));
  const bundleA = sha256Hex(readFileSync(path.join(ROOT, 'android', 'src', 'ui', 'aman-ui.js'), 'utf8'));
  check('W3-2.4: الحزمتان المبنيتان aman-ui.js متطابقتان', bundleD === bundleA, `${bundleD.slice(0, 12)} ≠ ${bundleA.slice(0, 12)}`);
  const cssD = sha256Hex(readFileSync(path.join(ROOT, 'desktop', 'src', 'ui', 'aman-ui.css'), 'utf8'));
  const cssA = sha256Hex(readFileSync(path.join(ROOT, 'android', 'src', 'ui', 'aman-ui.css'), 'utf8'));
  check('W3-2.5: ملفا aman-ui.css متطابقان', cssD === cssA, `${cssD.slice(0, 12)} ≠ ${cssA.slice(0, 12)}`);
}

// ================= W3-3: الرموز مصدر واحد =================
console.log('\n— W3-3: الرموز مصدر واحد —');
{
  const cssText = readFileSync(path.join(ROOT, 'design-assets', 'theme-tokens.css'), 'utf8');
  const tokens = parseTokens(cssText);
  const d1 = [];
  diffs(tokens.light.pri, expected.tokens.pri, 'tokens.pri', d1);
  diffs(tokens.light.pri2, expected.tokens.pri2, 'tokens.pri2', d1);
  check('W3-3.1: القيم القانونية في theme-tokens.css', d1.length === 0, d1.join(' | '));

  const generated = generateTheme(cssText);
  const committedD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'theme.js'), 'utf8');
  const committedA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'theme.js'), 'utf8');
  check('W3-3.2: إعادة التوليد = theme.js الملتزَم (سطح المكتب)', generated === committedD, `طول المولَّد ${generated.length} ≠ الملتزَم ${committedD.length}`);
  check('W3-3.2b: إعادة التوليد = theme.js الملتزَم (أندرويد)', generated === committedA, `طول المولَّد ${generated.length} ≠ الملتزَم ${committedA.length}`);

  const m500 = /"500": "(#[0-9a-fA-F]{6})"/.exec(generated);
  check('W3-3.3: الخانة 500 في مقياس Plum = --pri', !!m500 && m500[1].toLowerCase() === tokens.light.pri.toLowerCase(), m500 && m500[1]);

  // تغيير --pri في نسخة مؤقتة يغيّر TOKENS.pri والخانة 500 فقط.
  const variantCss = cssText.replace(tokens.light.pri, cases.tokensVariantPri);
  const variantGen = generateTheme(variantCss);
  const vTokens = JSON.parse(/export const TOKENS = (\{[\s\S]*?\});/.exec(variantGen)[1]);
  const v500 = /"500": "(#[0-9a-fA-F]{6})"/.exec(variantGen);
  const scaleLines = (t) => t.split('\n').filter((l) => /"\d+": "#/.test(l));
  const scaleReal = scaleLines(generated);
  const scaleVar = scaleLines(variantGen);
  const scaleSameExcept500 = scaleReal.length === scaleVar.length && scaleReal.every((l, i) => i === 5 ? true : l === scaleVar[i]);
  check('W3-3.4: تغيير --pri يغيّر TOKENS.pri والخانة 500 فقط', vTokens.light.pri === cases.tokensVariantPri && !!v500 && v500[1] === cases.tokensVariantPri && scaleSameExcept500, `pri=${vTokens.light.pri} 500=${v500 && v500[1]}`);

  // لا لون حرفي في خاصية style بأي SFC (النمط الحرفي من المسودة).
  const walkFiles = (d) => {
    const out = [];
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) out.push(...walkFiles(p));
      else out.push(p);
    }
    return out;
  };
  const literalHits = [];
  for (const f of walkFiles(path.join(ROOT, 'desktop', 'ui', 'src'))) {
    const s = readFileSync(f, 'utf8');
    if (/style="#[0-9a-fA-F]/.test(s)) literalHits.push(path.relative(ROOT, f));
  }
  check('W3-3.5: لا لون حرفي في style="..." بأي ملف في ui/src', literalHits.length === 0, literalHits.join(', '));
  // 5 occurrences سابقة موثقة في DashPage.vue بصيغة style="--kc: #..." (ألوان
  // تمييز بطاقات — خارج النطاق لأن تغييرها يغيّر الشكل).
  const dash = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'DashPage.vue'), 'utf8');
  const kcLines = dash.split('\n').filter((l) => l.includes('--kc') && /#[0-9a-fA-F]{6}/.test(l)).length;
  freshExpected.dashKcCount = kcLines;
  check('W3-3.5b: ألوان --kc الموثقة في DashPage.vue = المتوقع (5، خارج النطاق)', kcLines === expected.dashKcCount, `${kcLines} بدل ${expected.dashKcCount}`);
}

// ================= W3-4: التفاعلية بلا localStorage =================
console.log('\n— W3-4: التفاعلية بلا localStorage —');
{
  // W3-4.1: notifySave يرفع dataVersion بلا localStorage أصلاً (node بلا
  // localStorage؛ والاستدعاءان المتتاليان يتجمعان في إعلان واحد).
  const v0 = dataVersion();
  await sleep(60);
  check('W3-4.1a: بلا notifySave لا يتقدم dataVersion', dataVersion() === v0, `${dataVersion()} بدل ${v0}`);
  notifySave();
  notifySave();
  await sleep(60);
  check('W3-4.1b: notifySave يرفع dataVersion (ويتجمع الاستدعاءان)', dataVersion() === v0 + 1, `${dataVersion()} بدل ${v0 + 1}`);
  notifySave();
  await sleep(60);
  check('W3-4.1c: notifySave ثانيةً يرفعه مرة أخرى', dataVersion() === v0 + 2, `${dataVersion()} بدل ${v0 + 2}`);

  // W3-4.2: DataService يطلق 'saved' عند نقاط الخنق الأربع، ولا يطلقه
  // عند فشل JSON قبل الكتابة.
  const svc = makeService(clone(w2bCases.small));
  openFresh(svc);
  svc.ds.backfill();
  const savedCount = () => svc.events.filter((e) => e.type === 'saved').length;
  svc.ds.save();
  check('W3-4.2a: save() يطلق saved مرة واحدة', savedCount() === 1, `saved=${savedCount()}`);
  svc.ds.saveUsers([]);
  check('W3-4.2b: saveUsers() يطلق saved مرة واحدة', savedCount() === 2, `saved=${savedCount()}`);
  svc.ds.flushAudit();
  check('W3-4.2c: flushAudit() يطلق saved مرة واحدة', savedCount() === 3, `saved=${savedCount()}`);
  svc.ds.mirrorSaveOnly();
  check('W3-4.2d: mirrorSaveOnly() يطلق saved مرة واحدة', savedCount() === 4, `saved=${savedCount()}`);
  const savedEvents = svc.events.filter((e) => e.type === 'saved');
  check('W3-4.2e: كل حدث saved يحمل طابع now()', savedEvents.every((e) => e.at === 1796000000000), JSON.stringify(savedEvents.map((e) => e.at)));
  const svc2 = makeService(clone(w2bCases.small), { failJson: true });
  openFresh(svc2);
  let threw = false;
  try { svc2.ds.save(); } catch { threw = true; }
  check('W3-4.2f: فشل JSON يرمي ولا يطلق saved', threw && svc2.events.filter((e) => e.type === 'saved').length === 0, `threw=${threw} saved=${svc2.events.filter((e) => e.type === 'saved').length}`);

  // W3-4.3: فحص ثابت — نقاط الخنق الأربع تستدعي emitSaved()، والغراء يحوّلها.
  const dsSrc = readFileSync(path.join(ROOT, 'packages', 'aman-core', 'src', 'data-service.js'), 'utf8');
  const callSites = (dsSrc.match(/emitSaved\(\);/g) || []).length;
  freshExpected.emitSavedCallSites = callSites;
  check('W3-4.3a: emitSaved() في نقاط الخنق الأربع = المتوقع', callSites === expected.emitSavedCallSites, `${callSites} بدل ${expected.emitSavedCallSites}`);
  check('W3-4.3b: تعريف emitSaved() موجود', /function emitSaved\(\)/.test(dsSrc));
  for (const plat of ['desktop', 'android']) {
    const glue = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    check(`W3-4.3c: الغراء (${plat}) يحوّل حدث saved إلى notifySave`, glue.includes("ev.type === 'saved'") && glue.includes('notifySave'));
  }
}

// ================= W3-5: فصل ins_ui_state =================
console.log('\n— W3-5: فصل ins_ui_state —');
{
  // W3-5.1: ذهاب وعودة + تعقيم.
  const st = trackingStorage();
  saveUiState(cases.uiState.valid, st);
  const rt = loadUiState(st);
  const d1 = [];
  diffs(rt, expected.roundTrip, 'roundTrip', d1);
  check('W3-5.1a: حفظ ثم تحميل يعيد الحالة نفسها', d1.length === 0, d1.join(' | '));
  const san = sanitizeUiState(cases.uiState.dirty);
  freshExpected.sanitizedDirty = san;
  const d2 = [];
  diffs(san, expected.sanitizedDirty, 'sanitizedDirty', d2);
  check('W3-5.1b: تعقيم حالة فاسدة (صفحة/عدد/نوافذ)', d2.length === 0, d2.join(' | '));

  // W3-5.2: الترحيل الأولي من prefs.last؛ والمخزَّن يتغلب عليه.
  const st2 = trackingStorage({ ins_ui_prefs: JSON.stringify(cases.uiState.prefsLast) });
  check('W3-5.2a: بلا ins_ui_state تُرحَّل الصفحة من prefs.last', loadUiState(st2).page === expected.migratedPage, loadUiState(st2).page);
  const st3 = trackingStorage({
    ins_ui_state: JSON.stringify(cases.uiState.valid),
    ins_ui_prefs: JSON.stringify(cases.uiState.prefsLast),
  });
  check('W3-5.2b: ins_ui_state الموجود يتغلب على prefs.last', loadUiState(st3).page === 'emp', loadUiState(st3).page);

  // W3-5.3: الحالة تنجو من استبدال S — وحدة الحالة لا تقرأ ins_sys_v1 أبداً.
  const st4 = trackingStorage();
  loadUiState(st4);
  saveUiState(cases.uiState.valid, st4);
  check('W3-5.3a: load/save لا يقرآن ins_sys_v1 أبداً', !st4.accessed.includes('ins_sys_v1'), st4.accessed.join(','));
  const uiSrc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'ui-state.js'), 'utf8');
  check('W3-5.3b: ui-state.js بلا أي إشارة إلى S (نصاً)', !uiSrc.includes('ins_sys_v1') && !uiSrc.includes('getStore') && !uiSrc.includes('MAIN_KEY'));

  // W3-5.4: لا مفتاح واجهة في S (على جرد المفاتيح القانونية).
  const S = {};
  for (const k of cases.sKeys) S[k] = k === 'cfg' ? {} : [];
  const leak = expected.uiStateKeys.filter((k) => k in S);
  check('W3-5.4: مفاتيح الواجهة (page/perPage/openModals) ليست في S', leak.length === 0, leak.join(','));

  // W3-5.5: مخازن Pinia في node (بلا localStorage — الحالة في الذاكرة).
  const pinia = createPinia();
  setActivePinia(pinia);
  const ui = useUiStore();
  check('W3-5.5a: useUiStore يبدأ بالافتراضي (dash/25)', ui.page === 'dash' && ui.perPage === 25, `${ui.page}/${ui.perPage}`);
  ui.setPage('frm');
  check('W3-5.5b: setPage يغيّر الصفحة', ui.page === 'frm', ui.page);
  ui.setPerPage(50);
  check('W3-5.5c: setPerPage يقبل 50', ui.perPage === 50, String(ui.perPage));
  ui.setPerPage(7);
  check('W3-5.5d: setPerPage يرفض 7', ui.perPage === 50, String(ui.perPage));
  ui.setModal('bell', true);
  check('W3-5.5e: setModal يفتح نافذة', ui.openModals.includes('bell'), JSON.stringify(ui.openModals));
  ui.setModal('bell', false);
  check('W3-5.5f: setModal يغلق نافذة', !ui.openModals.includes('bell'), JSON.stringify(ui.openModals));
  const prefs = usePrefsStore();
  prefs.refresh();
  check('W3-5.5g: usePrefsStore يعكس القيم القانونية (plum/#714b67)', prefs.prefs.theme === 'plum' && prefs.prefs.primary === '#714b67', `${prefs.prefs.theme}/${prefs.prefs.primary}`);
  const views = useViewsStore();
  views.refresh('req');
  check('W3-5.5h: useViewsStore بلا عروض محفوظة', Array.isArray(views.views) && views.views.length === 0, String(views.views.length));
}

// ================= W3-6: شاشة السيارات (PR 3-1) =================
console.log('\n— W3-6: شاشة السيارات —');
{
  // W3-6.1: استخراج منطق السيارات حرفياً من index.html المنصتين (على نمط
  // حزمة المطابقة — الدوال نفسها التي تعرضها الشاشة القديمة وقت التشغيل).
  const mustFindCars = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const extractCars = (html) => ({
    fm: mustFindCars(html, /const fm=n=>[^;]+,mny=n=>[^;]+,m2=n=>[^;]+;/, 'fm'),
    dst: mustFindCars(html, /function dst\(d\)\{[^\n]*\n/, 'dst'),
    cworst: mustFindCars(html, /const cworst=c=>\{[^\n]*\n/, 'cworst'),
    cdays: mustFindCars(html, /const cdays=d=>[^;]+;/, 'cdays'),
    crow: mustFindCars(html, /function crow\(l,d\)\{[^\n]*\n/, 'crow'),
  });
  const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const dParts = extractCars(deskHtml);
  const aParts = extractCars(andrHtml);
  check('W3-6.1: منطق السيارات المستخرج متطابق بين المنصتين', JSON.stringify(dParts) === JSON.stringify(aParts));
  const carsSrc = [dParts.fm, dParts.dst, dParts.cworst, dParts.cdays, dParts.crow].join('\n');
  const carsFactory = new Function('today', `${carsSrc}\n;return { dst, cworst, cdays, crow, fm };`);
  const F = carsFactory(() => cases.cars.today);
  const cars = cases.cars.list;

  // W3-6.2: القيم المحسوبة تطابق المتوقع (نصوص الحالات + الأسوأ + المؤشرات
  // + ترتيب الأحدث + الأيام المتبقية + أشرطة تقدم crow).
  const actual = { today: cases.cars.today, dst: {}, worst: {}, kpis: { total: 0, r: 0, w: 0, a: 0 }, byRecent: [], cdays: {}, crow: {} };
  for (const d of Object.keys(expected.cars.dst)) actual.dst[d] = F.dst(d);
  for (const c of cars) actual.worst[c.id] = F.cworst(c);
  actual.kpis = { total: cars.length, r: cars.filter((c) => F.cworst(c) === 'r').length, w: cars.filter((c) => F.cworst(c) === 'w').length, a: cars.filter((c) => F.cworst(c) === 'a').length };
  const byRecentCars = (a) => a.map((x, i) => [x, i]).sort((p, q) => ((q[0]._u || 0) - (p[0]._u || 0)) || (q[1] - p[1])).map((x) => x[0]);
  actual.byRecent = byRecentCars(cars.slice()).map((c) => c.id);
  for (const d of Object.keys(expected.cars.cdays)) actual.cdays[d] = F.cdays(d);
  for (const d of Object.keys(expected.cars.crow)) {
    const h = F.crow('X', d);
    actual.crow[d] = { width: parseFloat(/width:([0-9.]+)%/.exec(h)[1]), cls: /class='tag ([^']*)'/.exec(h)[1] };
  }
  const dCars = [];
  diffs(actual, expected.cars, 'cars', dCars);
  check('W3-6.2: منطق السيارات المستخرج يطابق المتوقع (dst/cworst/KPIs/الترتيب/cdays/crow)', dCars.length === 0, dCars.join(' | '));

  // W3-6.3: عقد الخنق في aman-v13-ui.js (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-6.3a: التغليف (${plat}) يضم cars في amanVuePages`, /amanVuePages = \[[^\]]*'cars'[^\]]*\]/.test(v13));
    check(`W3-6.3b: التغليف (${plat}) يعرّف cars بمفتاح افتراضي مغلق (false)`, /cars: \['Cars', 'mountCars', 'تراخيص السيارات', false\]/.test(v13));
    check(`W3-6.3c: التغليف (${plat}) يفرّق الافتراضي (مغلق ← '1' فقط)`, /defOn \? v !== '0' : v === '1'/.test(v13));
    check(`W3-6.3d: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
  }

  // W3-6.4: main.js يصدّر mountCars (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-6.4: main.js (${plat}) يستورد CarsPage ويصدّر mountCars`, main.includes("import CarsPage from './CarsPage.vue';") && main.includes("const mountCars = (el) => mount(CarsPage, el, 'amanCarsFail');") && main.includes('mountCars, mountAsst, mountGlobal'));
  }

  // W3-6.5: CarsPage.vue — الوجود والتطابق والمحتوى.
  const sfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'CarsPage.vue'), 'utf8');
  const sfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'CarsPage.vue'), 'utf8');
  check('W3-6.5a: CarsPage.vue متطابق بايتاً بين المنصتين', sfcD === sfcA);
  check('W3-6.5b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(sfcD));
  const need = ['عدد السيارات', 'بها مستند منتهٍ', 'تنتهي خلال 30 يومًا', 'سارية', 'اللوحة', 'السيارة', 'المالك / الجهة', 'الرخصة', 'التأمين الإجباري', 'الفحص الفني', 'الكل', 'منتهية', 'تنتهي قريبًا', 'بطاقات', 'جدول', 'الشكل القديم', 'لا توجد سيارات. اضغط «سيارة جديدة» لإضافة أول سيارة.', 'لا توجد سيارات. اضغط «سيارة جديدة».'];
  const missing = need.filter((t) => !sfcD.includes(t));
  check('W3-6.5c: الصفحة تحمل نصوص القديم نفسها (مؤشرات/أعمدة/مرشحات/تبديل/فراغ)', missing.length === 0, missing.join('، '));
  check('W3-6.5d: الصفحة تستدعي إجراءات القديم عبر مغلفات (editCar/delCar/carP)', sfcD.includes('editCar(id)') && sfcD.includes('delCar(id)') && sfcD.includes('carP(id)') && sfcD.includes('amanSwitchCars(false)'));
  check("W3-6.5e: الصفحة تستخدم وضع العرض من prefs (getViewMode/setViewMode)", sfcD.includes("getViewMode('cars')") && sfcD.includes("setViewMode('cars', m)"));
  check('W3-6.5f: الصفحة تعرّف refresh للواجهة', sfcD.includes('defineExpose({ refresh })'));
  check('W3-6.5g: لا لون حرفي سداسي في CarsPage.vue إطلاقاً', !/#[0-9a-fA-F]{6}/.test(sfcD));

  // W3-6.6: وضع العرض — الافتراضي بطاقات، والمرفوض يُرفض.
  check("W3-6.6a: getViewMode('cars') افتراضياً فارغ (→ بطاقات في الصفحة)", getViewMode('cars') === '');
  setViewMode('cars', 'table');
  check("W3-6.6b: setViewMode يقبل 'table'", getViewMode('cars') === 'table');
  setViewMode('cars', 'bogus');
  check("W3-6.6c: setViewMode يرفض قيمة غير قانونية", getViewMode('cars') === 'table');
  setViewMode('cars', 'cards');
  check("W3-6.6d: setViewMode يقبل 'cards'", getViewMode('cars') === 'cards');
}

// ================= W3-7: شاشة المساعد الشخصي (PR 3-2) =================
console.log('\n— W3-7: شاشة المساعد الشخصي —');
{
  // W3-7.1: استخراج منطق المهام والمحادثة حرفياً من index.html المنصتين
  // (على نمط حزمة المطابقة — الدوال نفسها التي تعمل وقت التشغيل).
  const mustFindAsst = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const extractAsst = (html) => ({
    tend: mustFindAsst(html, /const tend=t=>new Date\(t\.due[^;]+;/, 'tend'),
    tst: mustFindAsst(html, /function tst\(t\)\{[^\n]*\n/, 'tst'),
    tsort: mustFindAsst(html, /const tsort=\(a,b\)=>[^;]+;/, 'tsort'),
    chatSend: mustFindAsst(html, /async function chatSend\(t\)\{[\s\S]*?\n(?=function aiAdd\(i\))/, 'chatSend'),
  });
  const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const dParts = extractAsst(deskHtml);
  const aParts = extractAsst(andrHtml);
  check('W3-7.1a: منطق المهام المستخرج (tend/tst/tsort) متطابق بين المنصتين', dParts.tend === aParts.tend && dParts.tst === aParts.tst && dParts.tsort === aParts.tsort);
  check('W3-7.1b: chatSend المستخرج متطابق بين المنصتين', dParts.chatSend === aParts.chatSend);
  check("W3-7.1c: chatSend يستدعي desk.ai ويعيد الرد إلى AIH", dParts.chatSend.includes('desk.ai(') && dParts.chatSend.includes("AIH.push({r:'assistant'") && dParts.chatSend.includes('```json'));

  // W3-7.2: القيم المحسوبة تطابق المتوقع (تصنيف tst + ترتيب tsort + مؤشرات
  // + مجموعات + مرشح حالة/يوم + بحث) على 6 مهام اصطناعية. tst يقارن
  // بتاريخ اليوم الحقيقي (new Date()) فساعة الاختبار مثبّتة على منتصف
  // يوم الحالات (2026-11-30 12:00) أثناء الحساب فقط ثم تعود.
  const tasks = cases.asst.tasks;
  const taskSrc = [dParts.tend, dParts.tst, dParts.tsort].join('\n');
  const taskFactory = new Function('today', `${taskSrc}\n;return { tst, tsort };`);
  const T = taskFactory(() => cases.asst.today);
  const RealDate = Date;
  const FIXED_NOW = new RealDate('2026-11-30T12:00:00').getTime();
  class FixedDate extends RealDate {
    constructor(...a) { super(...(a.length ? a : [FIXED_NOW])); }
    static now() { return FIXED_NOW; }
  }
  globalThis.Date = FixedDate;
  let actualAsst;
  try {
    const sorted = tasks.slice().sort(T.tsort).map((t) => t.id);
    const cls = {};
    for (const t of tasks) cls[t.id] = T.tst(t);
    const groups = {};
    for (const k of ['late', 'today', 'soon', 'none', 'done']) groups[k] = sorted.filter((id) => cls[id] === k);
    const kpis = { late: groups.late.length, today: groups.today.length, soon: groups.soon.length, none: groups.none.length, done: groups.done.length };
    const filteredToday = sorted.filter((id) => cls[id] === 'today');
    const filteredDay = sorted.filter((id) => tasks.find((t) => t.id === id).due === '2026-11-30');
    const searchIds = sorted.filter((id) => { const t = tasks.find((x) => x.id === id); return (t.title + (t.notes || '')).includes('رخصة'); });
    actualAsst = { today: cases.asst.today, cls, sorted, kpis, groups, filteredToday, filteredDay, searchIds };
  } finally {
    globalThis.Date = RealDate;
  }
  const dAsst = [];
  diffs(actualAsst, expected.asst, 'asst', dAsst);
  check('W3-7.2: منطق المهام المستخرج يطابق المتوقع (تصنيف/ترتيب/مؤشرات/مجموعات/مرشحات/بحث)', dAsst.length === 0, dAsst.join(' | '));

  // W3-7.3: عقد الخنق في aman-v13-ui.js (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-7.3a: التغليف (${plat}) يضم asst في amanVuePages`, /amanVuePages = \[[^\]]*'asst'[^\]]*\]/.test(v13));
    check(`W3-7.3b: التغليف (${plat}) يعرّف asst بمفتاح افتراضي مغلق (false)`, /asst: \['Asst', 'mountAsst', 'المساعد الشخصي', false\]/.test(v13));
    check(`W3-7.3c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
  }

  // W3-7.4: main.js يصدّر mountAsst (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-7.4: main.js (${plat}) يستورد AsstPage ويصدّر mountAsst`, main.includes("import AsstPage from './AsstPage.vue';") && main.includes("const mountAsst = (el) => mount(AsstPage, el, 'amanAsstFail');") && main.includes('mountAsst, mountGlobal'));
  }

  // W3-7.5: AsstPage.vue — الوجود والتطابق والمحتوى.
  const sfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'AsstPage.vue'), 'utf8');
  const sfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'AsstPage.vue'), 'utf8');
  check('W3-7.5a: AsstPage.vue متطابق بايتاً بين المنصتين', sfcD === sfcA);
  check('W3-7.5b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(sfcD));
  const needAsst = ['ملخص اليوم', 'متأخرة', 'اليوم', 'قادمة', 'منجزة', 'اكتب مهمتك بالعامية', 'يفهم التاريخ والوقت والأهمية والتكرار', 'اقتراحات ذكية من بيانات النظام', 'إضافة الكل', 'بحث في المهام', 'مهام اليوم', 'بدون موعد', 'لا توجد مهام.', 'لا توجد مهام بعد. اكتب أول مهمة في الأعلى بالعامية وسيفهم البرنامج موعدها.', 'المحادثة مع المساعد الذكي', 'فتح المحادثة', 'إعداد الذكاء الاصطناعي', 'جارٍ التفكير…', 'مهمة مقترحة', 'الشكل القديم'];
  const missingAsst = needAsst.filter((t) => !sfcD.includes(t));
  check('W3-7.5c: الصفحة تحمل نصوص القديم نفسها (ملخص/مؤشرات/إضافة/اقتراحات/مرشحات/محادثة/تبديل/فراغ)', missingAsst.length === 0, missingAsst.join('، '));
  check('W3-7.5d: الصفحة تستدعي إجراءات القديم (tcard2/quickT/tfk/tfd/tfq/addSug/addAllSug)', sfcD.includes('tcard2(t)') && sfcD.includes('quickT(ev)') && sfcD.includes('tfk(k)') && sfcD.includes('tfd(k)') && sfcD.includes('tfq(ev.target.value)') && sfcD.includes('addSug(i)') && sfcD.includes('addAllSug()'));
  check('W3-7.5e: لوحة المحادثة للعرض فقط (chatToggle/aiKeyM/aiAdd — بلا إدخال وبلا استدعاء نموذج)', sfcD.includes('chatToggle()') && sfcD.includes('aiKeyM()') && sfcD.includes('aiAdd(i)') && !sfcD.includes('desk.ai') && !sfcD.includes('chatSend') && !sfcD.includes('aiAsk'));
  check('W3-7.5f: الصفحة تعرّف refresh للواجهة', sfcD.includes('defineExpose({ refresh })'));
  const hexesAsst = [...sfcD.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0]);
  const allowedHex = ['#dc2626', '#16a34a', '#d97706', '#0284c7'];
  const badHex = [...new Set(hexesAsst)].filter((h) => !allowedHex.includes(h));
  check('W3-7.5g: لا لون حرفي في AsstPage.vue إلا ألوان مؤشرات القديم الأربعة الموثقة', badHex.length === 0 && hexesAsst.length > 0, badHex.join('، '));

  // W3-7.6: عقد المحادثة — سؤال يصل إلى desk.ai ويعود رده كما قبل
  // (نموذج مزيف بلا مفاتيح حقيقية؛ chatSend نفسه مستخرج من index.html).
  const chatFactory = (ctx) => new Function('ctx', 'with(ctx){\n' + dParts.chatSend + '\nreturn chatSend;\n}')(ctx);
  check('W3-7.6a: chatSend المستخرج كامل (ينتهي بـ chatRender()})', dParts.chatSend.trimEnd().endsWith('chatRender()}'));
  {
    let captured = null;
    let renders = 0;
    const desk = { ai: async (args) => { captured = args; return { text: 'تمام، سأذكرك. ```json {"tasks":[{"title":"تجديد الرخصة","due":"2026-12-02","time":"09:00","pri":"عاجلة"}]}```' }; } };
    const ctx = {
      AIH: [], aiBusy: 0,
      chatLocal: () => null,
      aiCtx: () => 'سياق تجريبي',
      chatRender: () => { renders++; },
      $: () => ({ value: '' }),
      aiKey: () => 'k-test', aiProv: () => 'openai', aiModel: () => 'gpt-4o-mini',
      desk, window: { desk }, toast: () => {},
    };
    const send = chatFactory(ctx);
    await send('ذكّرني بتجديد الرخصة');
    check('W3-7.6b: السؤال يصل إلى desk.ai بنظام ورسائل (آخرها سؤال المستخدم)', captured !== null && captured.system.includes('مساعد شخصي') && captured.messages.length === 1 && captured.messages[0].role === 'user' && captured.messages[0].content === 'ذكّرني بتجديد الرخصة');
    check('W3-7.6c: رد النموذج يعود إلى AIH بلا كتلة json ومع مهامه المقترحة محللة', ctx.AIH.length === 2 && ctx.AIH[0].r === 'user' && ctx.AIH[1].r === 'assistant' && ctx.AIH[1].t === 'تمام، سأذكرك.' && Array.isArray(ctx.AIH[1].tasks) && ctx.AIH[1].tasks.length === 1 && ctx.AIH[1].tasks[0].title === 'تجديد الرخصة' && ctx.aiBusy === 0 && renders > 0);
  }
  {
    // بلا desk.ai: رد يوضح أن الأسئلة المفتوحة تحتاج الذكاء الاصطناعي.
    const ctx = {
      AIH: [], aiBusy: 0,
      chatLocal: () => null,
      aiCtx: () => 'سياق تجريبي',
      chatRender: () => {},
      $: () => ({ value: '' }),
      aiKey: () => '', aiProv: () => 'openai', aiModel: () => 'gpt-4o-mini',
      desk: undefined, window: {}, toast: () => {},
    };
    const send = chatFactory(ctx);
    await send('سؤال مفتوح');
    check('W3-7.6d: بلا desk.ai يعود رد يوضح الحاجة للذكاء الاصطناعي', ctx.AIH.length === 2 && ctx.AIH[1].t.includes('الأسئلة المفتوحة تحتاج الذكاء الاصطناعي'));
  }
  {
    // أمر محلي («ذكرني بـ…»): chatLocal يرد بلا الوصول إلى النموذج أصلاً.
    let called = false;
    const desk = { ai: async () => { called = true; return { text: 'x' }; } };
    const ctx = {
      AIH: [], aiBusy: 0,
      chatLocal: () => 'تمت إضافة المهمة: «تجديد الرخصة»',
      aiCtx: () => 'سياق تجريبي',
      cur: 'asst', go: () => {},
      chatRender: () => {},
      $: () => ({ value: '' }),
      aiKey: () => 'k-test', aiProv: () => 'openai', aiModel: () => 'gpt-4o-mini',
      desk, window: { desk }, toast: () => {},
    };
    const send = chatFactory(ctx);
    await send('ذكرني بتجديد الرخصة');
    check('W3-7.6e: الأمر المحلي يرد من chatLocal ولا يصل إلى desk.ai', !called && ctx.AIH.length === 2 && ctx.AIH[1].t === 'تمت إضافة المهمة: «تجديد الرخصة»');
  }

  // W3-7.7: جرد نقاط دخول asst — كلها تمر عبر go()/nv() (أي عبر تغليف R.asst).
  for (const plat of ['desktop', 'android']) {
    const html = plat === 'desktop' ? deskHtml : andrHtml;
    const goCount = (html.match(/go\('asst'\)/g) || []).length;
    const htmlLines = html.split('\n');
    const goIdx = htmlLines.map((l, i) => (l.includes("go('asst')") ? i : -1)).filter((i) => i >= 0);
    const callers = ['toggleT', 'quickT', 'tick', 'tfk', 'tfd', 'tfq', 'snoozeT', 'addSug', 'addAllSug', 'aiAsk', 'aiAdd'];
    // سطرا go('asst') في aiAsk استمرار لجسم الدالة (إعلانها قبل 4 أسطر) فلا يحملان اسمها.
    const stray = goIdx.filter((i) => !callers.some((c) => htmlLines[i].includes(c)) && !htmlLines.slice(Math.max(0, i - 5), i + 1).some((l) => l.includes('function aiAsk'))).map((i) => htmlLines[i]);
    check(`W3-7.7a: نقاط دخول asst (${plat}) — go('asst') في 13 موضعاً كلها من دوال معروفة`, goCount === 13 && stray.length === 0, stray.join(' | '));
    check(`W3-7.7b: البحث العام (${plat}) يفتح المهمة عبر nv('asst')`, (html.match(/nv\('asst'\)/g) || []).length === 1);
    check(`W3-7.7c: القائمة (${plat}) تضم asst في «أدواتي»`, html.includes("['asst','clock','المساعد الشخصي']"));
    check(`W3-7.7d: تنبيهات لوحة التحكم (${plat}) تشير إلى asst`, html.includes("g:'asst'"));
    check(`W3-7.7e: لا استدعاء مباشر لـ R.asst() (${plat})`, !html.includes('R.asst('));
  }
}

// ================= التحديث والخلاصة =================
if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n');
  console.log(`\n--update: حُدّث ${EXPECTED_PATH} (راجع الفروق قبل تثبيتها)`);
}
console.log(`\n== wave3: نجح ${pass} • فشل ${fail}`);
process.exit(fail > 0 ? 1 : 0);
