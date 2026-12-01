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
import vm from 'node:vm';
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
    check(`W3-6.4: main.js (${plat}) يستورد CarsPage ويصدّر mountCars`, main.includes("import CarsPage from './CarsPage.vue';") && main.includes("const mountCars = (el) => mount(CarsPage, el, 'amanCarsFail');") && main.includes('mountCars, mountAsst, mountSet, mountFrm, mountRec, mountGlobal'));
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
    check(`W3-7.4: main.js (${plat}) يستورد AsstPage ويصدّر mountAsst`, main.includes("import AsstPage from './AsstPage.vue';") && main.includes("const mountAsst = (el) => mount(AsstPage, el, 'amanAsstFail');") && main.includes('mountAsst, mountSet, mountFrm, mountRec, mountGlobal'));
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

// ================= W3-8: شاشة الإعدادات كاملة (PR 3-3) =================
console.log('\n— W3-8: شاشة الإعدادات —');
{
  // W3-8.1: استخراج منطق الإعدادات حرفياً من index.html المنصتين (على
  // نمط حزمة المطابقة — الدوال نفسها التي تعرضها الشاشة القديمة).
  const setCases = cases.set;
  const mustFindSet = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const sliceSet = (src, from, to, what) => {
    const a = src.indexOf(from);
    if (a < 0) throw new Error(`تعذّر استخراج ${what} — غابت بدايته`);
    const b = to ? src.indexOf(to, a) : src.length;
    if (b < 0) throw new Error(`تعذّر استخراج ${what} — غابت نهايته`);
    return src.slice(a, b);
  };
  const runSet = (src, ret, c) => new Function('ctx', 'with(ctx){\n' + src + '\nreturn (' + ret + ');\n}')(c);
  const memLs = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  };
  const deskHtml8 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml8 = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const extractSet = (html) => ({
    baseSet: sliceSet(html, 'R.set=()=>{const c=S.cfg;', '\nfunction saveCfg', 'baseSet'),
    saveCfg: mustFindSet(html, /function saveCfg\(\)\{[^\n]*/, 'saveCfg'),
    saveApp: mustFindSet(html, /function saveApp\(\)\{[^\n]*/, 'saveApp'),
    set0: sliceSet(html, 'const _set0=R.set;', ';const _set1=R.set;', '_set0'),
    set3: sliceSet(html, 'const _s3=R.set;', ';\nfunction saveApp', '_s3'),
    set4: sliceSet(html, 'const _s4=R.set;', ';\nsetInterval(()=>cloudSync()', '_s4'),
    set5: mustFindSet(html, /const _s5=R\.set;[^\n]*/, '_s5'),
    cloudCard: sliceSet(html, 'function cloudCard(){', 'const _s4=R.set;', 'cloudCard'),
    cloudStat: mustFindSet(html, /function cloudStat\(\)\{[^\n]*/, 'cloudStat'),
    chPw: sliceSet(html, 'async function chPw(){', '\nfunction lo(){', 'chPw'),
    hpRegion: sliceSet(html, 'const PBKDF2_ITERS=150000', '/* الجلسة:', 'hpRegion'),
  });
  const dSet = extractSet(deskHtml8);
  const aSet = extractSet(andrHtml8);
  const diffSet = Object.keys(dSet).filter((k) => dSet[k] !== aSet[k]);
  check('W3-8.1a: منطق الإعدادات المستخرج متطابق بين المنصتين (base/saveCfg/saveApp/الأغلفة الخمسة/cloud/chPw/PBKDF2)', diffSet.length === 0, diffSet.join(', '));

  const esc8 = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ic8 = () => '';
  const ab8 = (i, t, oc) => `<button onclick="${oc}">${t}</button>`;
  const setCtx = {
    S: { cfg: { ...setCases.cfg }, app: { ...setCases.applicant } },
    esc: esc8, ic: ic8, ab: ab8,
    CU: { u: setCases.selfU, name: 'المدير', role: 'مدير' },
    US: () => setCases.users,
    AP: () => setCtx.S.app,
    cloudCard: () => '<CLOUD/>',
    R: {},
  };
  setCtx.R.set = runSet(dSet.baseSet, 'R.set', setCtx);
  const baseHtml = setCtx.R.set();
  check('W3-8.1b: البطاقة الأساسية تعرض معدلات الاشتراك بقيمها (s_emp/s_er/s_min/s_max)', ["id=s_emp value='11'", "id=s_er value='18.75'", "id=s_min value='2300'", "id=s_max value='13300'"].every((t) => baseHtml.includes(t)) && baseHtml.includes('معدلات الاشتراك والأجور') && baseHtml.includes('البيانات والنسخ الاحتياطي') && baseHtml.includes('المظهر'));
  setCtx.R.set = runSet(dSet.set0, 'R.set', setCtx);
  const usersHtml = setCtx.R.set();
  check("W3-8.1c: بطاقة المستخدمين للمدير (الاسمان والصلاحيتان + حذف لغيره فقط + إضافة مستخدم)", usersHtml.includes('المستخدمون') && usersHtml.includes('المدير') && usersHtml.includes('محاسب') && usersHtml.includes("delU('acc')") && !usersHtml.includes("delU('admin')") && usersHtml.includes('addU()'));
  setCtx.CU = { u: 'acc', name: 'محاسب', role: 'مستخدم' };
  check('W3-8.1d: غير المدير لا يرى بطاقة المستخدمين', !setCtx.R.set().includes('المستخدمون'));
  setCtx.CU = { u: setCases.selfU, name: 'المدير', role: 'مدير' };
  setCtx.R.set = runSet(dSet.set3, 'R.set', setCtx);
  const appHtml = setCtx.R.set();
  check('W3-8.1e: بطاقة مقدم الطلب تعرض حقوله الستة بقيمها', ["id=ap_office value='مكتب تأمينات'", "id=ap_name value='اسم مقدم الطلب'", "id=ap_cap value='مدير الموارد البشرية'", "id=ap_insno value='987654321'", "id=ap_phone value='0100000001'", "id=ap_nid value='28001011234567'"].every((t) => appHtml.includes(t)));
  setCtx.R.set = runSet(dSet.set4, 'R.set', setCtx);
  check('W3-8.1f: غلاف السحابة يُدرج بطاقة cloudCard في موضعها', setCtx.R.set().includes('<CLOUD/>'));
  setCtx.R.set = runSet(dSet.set5, 'R.set', setCtx);
  check('W3-8.1g: ترقيم الملفات مثبّت ← «الأرقام مثبّتة» + «إلغاء التثبيت»', setCtx.R.set().includes('الأرقام مثبّتة') && setCtx.R.set().includes('إلغاء التثبيت'));
  setCtx.S.cfg.fz = false;
  check('W3-8.1h: ترقيم الملفات تلقائي ← «ترقيم تلقائي» + «تثبيت أرقام الملفات الحالية»', setCtx.R.set().includes('ترقيم تلقائي') && setCtx.R.set().includes('تثبيت أرقام الملفات الحالية'));

  // W3-8.1i/j: حفظ المعدلات وبيانات مقدم الطلب — الدالتان نفسهما.
  const saveCalls = [];
  const saveCtx = {
    $: (id) => ({ value: { s_emp: '11', s_er: '18.75', s_min: '2300', s_max: '13300', ap_office: 'مكتب تأمينات', ap_name: 'اسم مقدم الطلب', ap_cap: 'مدير الموارد البشرية', ap_insno: '987654321', ap_phone: '0100000001', ap_nid: '28001011234567' }[id] || '' }),
    S: { cfg: { emp: 0, er: 0, min: 0, max: 0 }, app: {} },
    lg: (a) => saveCalls.push(['lg', a]), save: () => saveCalls.push(['save']),
    go: (v) => saveCalls.push(['go', v]), toast: (m) => saveCalls.push(['toast', m]),
    AP: () => saveCtx.S.app,
  };
  runSet(dSet.saveCfg, 'saveCfg', saveCtx)();
  check('W3-8.1i: saveCfg المستخرج يحدّث S.cfg ويسجّل ويعيد فتح set', JSON.stringify(saveCtx.S.cfg) === JSON.stringify({ emp: 11, er: 18.75, min: 2300, max: 13300 }) && saveCalls.some((c) => c[0] === 'lg' && c[1] === 'تعديل الإعدادات') && saveCalls.some((c) => c[0] === 'go' && c[1] === 'set'), JSON.stringify(saveCtx.S.cfg));
  runSet(dSet.saveApp, 'saveApp', saveCtx)();
  const dApp = [];
  diffs(saveCtx.S.app, setCases.applicant, 'applicant', dApp);
  check('W3-8.1j: saveApp المستخرج يحفظ حقول مقدم الطلب الستة', dApp.length === 0, dApp.join(' | '));

  // W3-8.1k/l: بطاقة السحابة — غير متصل ومتصل.
  const cloudCtx = { CL: { get: () => null }, cs: {}, esc: esc8, ic: ic8 };
  const cloudStatFn = runSet(dSet.cloudStat, 'cloudStat', cloudCtx);
  cloudCtx.cloudStat = cloudStatFn;
  check('W3-8.1k: cloudStat غير متصل ← «غير متصل»', cloudStatFn().includes('غير متصل'));
  cloudCtx.CL = { get: () => ({ at: 1, email: setCases.cloud.email }) };
  cloudCtx.cs = { msg: 'تم', t: 0 };
  check('W3-8.1l: cloudStat متصل ← «متصل: a@b.c»', cloudStatFn().includes('متصل: a@b.c'));
  const cloudCardFn = runSet(dSet.cloudCard, 'cloudCard', cloudCtx);
  cloudCtx.CL = { get: () => ({}) };
  const ccOff = cloudCardFn();
  check('W3-8.1m: cloudCard غير متصل ← حقول URL/مفتاح + «دخول» + «إنشاء حساب سحابي»', ccOff.includes('id=cl_url') && ccOff.includes('id=cl_key') && ccOff.includes('دخول') && ccOff.includes('إنشاء حساب سحابي'));
  cloudCtx.CL = { get: () => ({ at: 1, email: setCases.cloud.email, url: setCases.cloud.url, key: setCases.cloud.key }) };
  const ccOn = cloudCardFn();
  check('W3-8.1n: cloudCard متصل ← «مزامنة الآن» + «قطع الاتصال» + الحقول معطلة', ccOn.includes('مزامنة الآن') && ccOn.includes('قطع الاتصال') && ccOn.includes('disabled'));

  // W3-8.2: عقد الخنق في aman-v13-ui.js (المنصتان) + بقاء تغليف البطاقات.
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-8.2a: التغليف (${plat}) يضم set في amanVuePages`, /amanVuePages = \[[^\]]*'set'[^\]]*\]/.test(v13));
    check(`W3-8.2b: التغليف (${plat}) يعرّف set بمفتاح افتراضي مغلق (false)`, /set: \['Set', 'mountSet', 'الإعدادات', false\]/.test(v13));
    check(`W3-8.2c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
    const inst = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'install.js'), 'utf8');
    check(`W3-8.2d: تغليف البطاقات (${plat}) ما زال يلحق vue-set بالقديم عبر mountSettings`, inst.includes('R.set.__amanSettingsWrapped') && inst.includes('mountSettings(el)') && inst.includes('vue-set'));
  }

  // W3-8.3: main.js يصدّر mountSet (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-8.3a: main.js (${plat}) يستورد SetPage ويصدّر mountSet`, main.includes("import SetPage from './SetPage.vue';") && main.includes("const mountSet = (el) => mount(SetPage, el, 'amanSetFail');") && main.includes('mountAsst, mountSet, mountFrm, mountRec, mountGlobal'));
    check(`W3-8.3b: main.js (${plat}) يفصل معالج بطاقات القديم (amanSetCardsFail) عن معالج الصفحة`, main.includes("const mountSettings = (el) => mount(SettingsExtra, el, 'amanSetCardsFail');") && main.includes('window.amanSetCardsFail = () =>'));
  }

  // W3-8.4: SetPage.vue — الوجود والتطابق والمحتوى.
  const setSfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setSfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  check('W3-8.4a: SetPage.vue متطابق بايتاً بين المنصتين', setSfcD === setSfcA);
  check('W3-8.4b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(setSfcD));
  const needSet = ['معدلات الاشتراك والأجور', 'حصة العامل %', 'حصة صاحب العمل %', 'الحد الأدنى للأجر التأميني', 'الحد الأقصى للأجر التأميني', 'القيم الافتراضية تقريبية', 'البيانات والنسخ الاحتياطي', 'انقل بياناتك بين نسخة Claude', 'نسخة احتياطية', 'استعادة نسخة', 'حذف كل الموظفين', 'بيانات تجريبية', 'المظهر', 'بدّل بين الوضع الفاتح والليلي', 'تبديل المظهر', 'المستخدمون', 'إضافة مستخدم', 'بيانات مقدم الطلب (للاستمارات)', 'تُطبع تلقائيًا في خانات «بيانات مقدم الطلب»', 'المكتب', 'مقدم الطلب', 'صفة مقدم الطلب', 'الرقم التأميني', 'رقم التليفون', 'الرقم القومي', 'ترقيم ملفات الموظفين', 'رقم الملف = ترتيب الموظف', 'الأرقام مثبّتة', 'ترقيم تلقائي', 'تثبيت أرقام الملفات الحالية', 'إلغاء التثبيت', 'عرض الموظفين بترتيب الملفات', 'ننصح بالتثبيت بعد ما تكتب الأرقام', 'المساعد الذكي', 'إعداد الذكاء الاصطناعي', 'الأمان والقفل', 'قفل شاشة بـ PIN', 'هذا قفل للواجهة وليس تشفيرًا للبيانات', 'القفل مفعّل', 'غير مفعّل', 'تعيين PIN وتفعيل القفل', 'تغيير الـ PIN', 'قفل الآن', 'إيقاف القفل', 'القفل التلقائي بعد الخمول', 'اقفل البرنامج عند فتحه', 'وضع Kiosk (عرض فقط)', 'الصفحات المسموح عرضها', 'الصفحة الأولى', 'تبديل تلقائي بين الصفحات', 'يستمر وضع Kiosk بعد إعادة تشغيل البرنامج', 'بدء وضع Kiosk', 'إعدادات الطباعة والمسح', 'اختر مرة واحدة والبرنامج يتذكر', 'الماسح الضوئي', 'تحديث قائمة الماسحات', 'مكتبة المستندات والنسخ التلقائي', 'مستندات الموظفين تُحفظ كملفات حقيقية', 'تغيير مكان المكتبة', 'فتح المجلد', 'نسخة احتياطية الآن', 'استرجاع البيانات من المكتبة', 'الشكل القديم'];
  const missingSet = needSet.filter((t) => !setSfcD.includes(t));
  check('W3-8.4c: الصفحة تحمل نصوص القديم نفسها (كل البطاقات + التبديل)', missingSet.length === 0, missingSet.join('، '));
  const needActions = ['saveCfg()', 'bk()', 'rs()', 'delAll()', 'resetAll()', 'th()', 'addU()', 'delU(u)', 'saveApp()', 'fnFreeze(', 'sortFn()', 'aiKeyM()', 'amanSwitchSet(false)', 'amanLock.setupPin()', 'amanLock.lock(', 'amanLock.disablePin()', 'amanLock.patch(', 'amanLock.patchK(', 'amanLock.kPage(', 'amanLock.startKiosk()', 'A12.choose()', 'A12.open()', 'A12.migrate()', 'A12.backup()', 'A12.restore()', 'A12.pcSave()', 'A12.pcScanners()', 'cloudCard()', 'statusCardHtml()'];
  const missingAct = needActions.filter((t) => !setSfcD.includes(t));
  check('W3-8.4d: الصفحة تستدعي إجراءات القديم نفسها (حفظ/نسخ/مستخدمون/سحابة/قفل/مكتبة/طباعة)', missingAct.length === 0, missingAct.join('، '));
  check('W3-8.4e: الصفحة تضم بطاقات SettingsExtra الملحقة أصلاً', setSfcD.includes("import SettingsExtra from './SettingsExtra.vue';") && setSfcD.includes('<SettingsExtra />'));
  check('W3-8.4f: الصفحة تعرّف refresh للواجهة', setSfcD.includes('defineExpose({ refresh })'));
  check('W3-8.4g: لا لون حرفي سداسي في SetPage.vue إطلاقاً', !/#[0-9a-fA-F]{6}/.test(setSfcD));
  check('W3-8.4h: بطاقتا السحابة والمرآة بنص القديم حرفياً عبر v-html', setSfcD.includes('v-html="cloudHtml"') && setSfcD.includes('v-html="relHtml"'));
  check('W3-8.4i: بطاقتا الطباعة والمكتبة سطح مكتب فقط بشرط desk.libInfo نفسه', setSfcD.includes('window.desk && window.desk.libInfo') && setSfcD.includes('id="pccard"') && setSfcD.includes('id="libcard"') && setSfcD.includes('id="pc_body"') && setSfcD.includes('id="lib_info"'));
  check('W3-8.4j: Vue لا تعيد تنفيذ المصادقة (بلا hpVerify/checkPin/derive في الصفحة)', !setSfcD.includes('hpVerify(') && !setSfcD.includes('checkPin(') && !setSfcD.includes('derive('));

  // W3-8.5: جرد نقاط دخول set — كلها تمر عبر go()/nv() (أي عبر تغليف R.set).
  const enclosingFn = (lines, i) => {
    for (let j = i; j >= Math.max(0, i - 25); j--) {
      const m = /(?:async )?function (\w+)/.exec(lines[j]) || /G\.(\w+) = function/.exec(lines[j]);
      if (m) return m[1];
    }
    return '?';
  };
  for (const plat of ['desktop', 'android']) {
    const html = plat === 'desktop' ? deskHtml8 : andrHtml8;
    const lines = html.split('\n');
    const goIdx = lines.map((l, i) => (l.includes("go('set')") ? i : -1)).filter((i) => i >= 0);
    const allowedHtml = ['saveCfg', 'delAll', 'delU', 'cloudConnect', 'cloudDo', 'cloudOff', 'fnFreeze'];
    const strayHtml = goIdx.filter((i) => !allowedHtml.includes(enclosingFn(lines, i)));
    check(`W3-8.5a: نقاط دخول set في index.html (${plat}) — go('set') في 8 مواضع كلها من دوال معروفة`, goIdx.length === 8 && strayHtml.length === 0, strayHtml.map((i) => `${i + 1}:${enclosingFn(lines, i)}`).join(' | '));
    check(`W3-8.5b: لا استدعاء مباشر لـ R.set() (${plat})`, !html.includes('R.set()'));
    check(`W3-8.5c: القائمة (${plat}) تضم set في «النظام»`, html.includes("['set','sliders','الإعدادات']"));
    const v17 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v17-lock.js'), 'utf8');
    const v17Lines = v17.split('\n');
    const go17 = v17Lines.map((l, i) => (l.includes("go('set')") ? i : -1)).filter((i) => i >= 0);
    const stray17 = go17.filter((i) => !['setupPin', 'disablePin', 'kPage'].includes(enclosingFn(v17Lines, i)));
    check(`W3-8.5d: go('set') في قفل PIN (${plat}) — 3 مواضع (setupPin/disablePin/kPage)`, go17.length === 3 && stray17.length === 0, stray17.map((i) => `${i + 1}:${enclosingFn(v17Lines, i)}`).join(' | '));
    const v18 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    const v18Lines = v18.split('\n');
    const go18 = v18Lines.map((l, i) => (l.includes("go('set')") ? i : -1)).filter((i) => i >= 0);
    const stray18 = go18.filter((i) => !['verifyNow', 'backfillNow', 'rollbackL1', 'enableNow', 'shadow', 'flip'].includes(enclosingFn(v18Lines, i)));
    check(`W3-8.5e: go('set') في المرآة (${plat}) — 6 مواضع (تحقق/ترحيل/تراجع/تفعيل/ظل/قلب)`, go18.length === 6 && stray18.length === 0, stray18.map((i) => `${i + 1}:${enclosingFn(v18Lines, i)}`).join(' | '));
  }

  // W3-8.6: المصادقة تعمل كما قبل — تسجيل دخول + تغيير كلمة سر + قفل PIN
  // (الدوال نفسها مستخرجة من index.html وaman-v17-lock.js؛ بلا أي تعديل
  // فيها في هذا PR — والاختبار يثبت سلوكها على بيانات اصطناعية).
  {
    const hpCtx = { window: {}, localStorage: memLs() };
    const hp = runSet(dSet.hpRegion, '{ hp2, hp, hpVerify, loginDelay, loginFail, loginOk, loginWait }', hpCtx);
    const salt = setCases.pin.salt;
    const user0 = { u: 'admin', name: 'المدير', role: 'مدير', salt, hash: await hp.hp(setCases.password.old, salt), sv: 3 };
    check('W3-8.6a: hp() ينتج صيغة pbkdf2$150000$ + 64 خانة hex', user0.hash.startsWith('pbkdf2$150000$') && user0.hash.length === 'pbkdf2$150000$'.length + 64, user0.hash.slice(0, 20));
    const vOk = await hp.hpVerify(setCases.password.old, user0);
    const vBad = await hp.hpVerify('خطأ', user0);
    check('W3-8.6b: hpVerify — الصحيحة ok بلا ترقية، والخاطئة مرفوضة', vOk.ok === true && vOk.needsUpgrade === false && vBad.ok === false && vBad.needsUpgrade === false, JSON.stringify([vOk, vBad]));
    const shaHex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const legacySha = await shaHex(salt + ':' + setCases.password.old);
    const vSha = await hp.hpVerify(setCases.password.old, { salt, hash: legacySha });
    let hh = 5381;
    for (const c of salt + setCases.password.old) hh = ((hh << 5) + hh + c.charCodeAt(0)) | 0;
    const vDjb = await hp.hpVerify(setCases.password.old, { salt, hash: 'x' + hh });
    check('W3-8.6c: الصيغ القديمة تُقبل وتُعلَّم للترقية (SHA-256 أحادي + djb2)', vSha.ok === true && vSha.needsUpgrade === true && vDjb.ok === true && vDjb.needsUpgrade === true, JSON.stringify([vSha, vDjb]));
    const actualDelay = {};
    for (const n of [0, 2, 3, 5, 8, 10, 20, 32]) actualDelay[String(n)] = hp.loginDelay(n);
    const dDelay = [];
    diffs(actualDelay, expected.set.loginDelay, 'loginDelay', dDelay);
    check('W3-8.6d: القفل الزمني المتصاعد كما قبل (30ث/15د/ساعة/حتى 24س كحد أقصى)', dDelay.length === 0, dDelay.join(' | '));
    hp.loginFail('admin');
    hp.loginFail('admin');
    const r3 = hp.loginFail('admin');
    check('W3-8.6e: 3 محاولات فاشلة ← قفل 30 ثانية ثم loginOk يمسحه', r3.n === 3 && r3.until > Date.now() && hp.loginWait('admin') === 30, `n=${r3.n} wait=${hp.loginWait('admin')}`);
    hp.loginOk('admin');
    check('W3-8.6f: بعد loginOk لا انتظار', hp.loginWait('admin') === 0, String(hp.loginWait('admin')));

    // تغيير كلمة السر: الدالة نفسها مع سياق مزيف.
    const mkPwCtx = (op, np1, user) => {
      const calls = [];
      return {
        calls,
        ctx: {
          $: (id) => ({ value: { op, np1 }[id] }),
          CU: user,
          US: () => [user],
          sU: (a) => calls.push(['sU', a.length]),
          hpVerify: hp.hpVerify, hp: hp.hp,
          sess: (u, k) => calls.push(['sess', u, k]),
          lg: (a) => calls.push(['lg', a]),
          save: () => calls.push(['save']),
          closeM: () => calls.push(['closeM']),
          toast: (m) => calls.push(['toast', m]),
          uid: () => 'u9u9',
          localStorage: memLs(), SK: 'ins_sess',
        },
      };
    };
    const runChPw = async (op, np1) => {
      const user = { u: 'admin', name: 'المدير', role: 'مدير', salt, hash: await hp.hp(setCases.password.old, salt), sv: 3 };
      const { calls, ctx } = mkPwCtx(op, np1, user);
      const fn = runSet(dSet.chPw, 'chPw', ctx);
      await fn();
      return { user, calls };
    };
    const short = await runChPw(setCases.password.old, '123');
    check('W3-8.6g: كلمة جديدة قصيرة تُرفض والتجزئة لا تتغير', short.calls.some((c) => c[0] === 'toast' && String(c[1]).includes('6 أحرف')) && (await hp.hpVerify(setCases.password.old, short.user)).ok === true, JSON.stringify(short.calls));
    const wrong = await runChPw('خطأ', setCases.password.new);
    check('W3-8.6h: كلمة حالية خاطئة تُرفض والتجزئة لا تتغير', wrong.calls.some((c) => c[0] === 'toast' && String(c[1]).includes('الحالي غير صحيح')) && (await hp.hpVerify(setCases.password.old, wrong.user)).ok === true, JSON.stringify(wrong.calls));
    const good = await runChPw(setCases.password.old, setCases.password.new);
    const newOk = await hp.hpVerify(setCases.password.new, good.user);
    const oldDead = await hp.hpVerify(setCases.password.old, good.user);
    check('W3-8.6i: كلمة صحيحة ← الجديدة تعمل والقديمة تموت وsv يزيد والجلسة تُعاد', newOk.ok === true && oldDead.ok === false && good.user.sv === 4 && good.calls.some((c) => c[0] === 'sess' && c[1] === 'admin') && good.calls.some((c) => c[0] === 'toast' && String(c[1]).includes('تم تغيير الرقم السري')), `sv=${good.user.sv} calls=${JSON.stringify(good.calls)}`);

    // قفل PIN: derive/checkPin أنفسهما من aman-v17-lock.js.
    const v17d = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v17-lock.js'), 'utf8');
    const v17a = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v17-lock.js'), 'utf8');
    const pinPieces = {
      ls: mustFindSet(v17d, /const LS = 'ins_lock'[^;]+;/, 'LS'),
      rd: mustFindSet(v17d, /const rd = \(k, d\) => \{[^\n]*\n/, 'rd'),
      wr: mustFindSet(v17d, /const wr = \(k, v\) => \{[^\n]*\n/, 'wr'),
      def: mustFindSet(v17d, /const DEF = \{[^\n]*\n/, 'DEF'),
      cfg: mustFindSet(v17d, /const cfg = \(\) => \{[^\n]*\n/, 'cfg'),
      hex: mustFindSet(v17d, /const hex = \(u8\) => [^\n]*\n/, 'hex'),
      subtle: mustFindSet(v17d, /const subtle = \(\) => [^\n]*\n/, 'subtle'),
      derive: sliceSet(v17d, 'async function derive(pin, salt, iters) {', 'const rndSalt', 'derive'),
      checkPin: mustFindSet(v17d, /async function checkPin\(pin\) \{[^\n]*\n/, 'checkPin'),
    };
    const diffPin = Object.keys(pinPieces).filter((k) => !v17a.includes(pinPieces[k]));
    check('W3-8.6j: منطق PIN المستخرج (derive/checkPin/cfg) متطابق بين المنصتين', diffPin.length === 0, diffPin.join(', '));
    check('W3-8.6k: ثوابت المصادقة كما قبل (150000 دورة في index.html وفي DEF القفل)', deskHtml8.includes('PBKDF2_ITERS=150000') && v17d.includes('iters: 150000'));
    const pinLs = memLs();
    const pin = new Function('ctx', 'with(ctx){\n' + Object.values(pinPieces).join('\n') + '\nreturn { derive, checkPin, cfg, wr };\n}')({ window: { crypto: globalThis.crypto }, localStorage: pinLs });
    const pinHash = await pin.derive(setCases.pin.pin, salt, 150000);
    pin.wr('ins_lock', { v: 1, on: true, idle: 5, atStart: false, len: 4, salt, hash: pinHash, iters: 150000, kiosk: { page: 'dash', pages: ['dash'], rotate: 0, auto: false } });
    check('W3-8.6l: PIN الصحيح يفتح والخاطئ يُرفض', (await pin.checkPin(setCases.pin.pin)) === true && (await pin.checkPin(setCases.pin.wrong)) === false, `ok=${await pin.checkPin(setCases.pin.pin)}`);
    pin.wr('ins_lock', { v: 1, on: false, idle: 5, atStart: false, len: 0, salt: '', hash: '', iters: 150000, kiosk: { page: 'dash', pages: ['dash'], rotate: 0, auto: false } });
    check('W3-8.6m: القفل متوقف ← checkPin يرفض أي PIN', (await pin.checkPin(setCases.pin.pin)) === false);
  }
}

// ================= W3-9: شاشة استمارات التأمينات (PR 3-4) =================
console.log('\n— W3-9: شاشة استمارات التأمينات —');
{
  // W3-9.1: استخراج منطق الاستمارات حرفياً من index.html المنصتين (على
  // نمط حزمة المطابقة — الدوال نفسها التي تعرضها الشاشة القديمة).
  // ملاحظة: frmPrint وsaveNewEmp لهما تعريفان في index.html (الأول ميت
  // يُكتب فوقه بالثاني) — الفعّال هو الأخير (lastIndexOf)؛ والاختبار
  // يثبت ذلك صراحةً (W3-9.1c).
  const frmCases = cases.frm;
  const mustFindFrm = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const sliceFrm = (src, from, to, what) => {
    const a = src.indexOf(from);
    if (a < 0) throw new Error(`تعذّر استخراج ${what} — غابت بدايته`);
    const b = to ? src.indexOf(to, a) : src.length;
    if (b < 0) throw new Error(`تعذّر استخراج ${what} — غابت نهايته`);
    return src.slice(a, b);
  };
  const lastSliceFrm = (src, from, to, what) => {
    const a = src.lastIndexOf(from);
    if (a < 0) throw new Error(`تعذّر استخراج ${what} — غابت بدايته`);
    const b = to ? src.indexOf(to, a) : src.length;
    if (b < 0) throw new Error(`تعذّر استخراج ${what} — غابت نهايته`);
    return src.slice(a, b);
  };
  const deskHtml9 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml9 = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const extractFrm = (html) => ({
    adg: mustFindFrm(html, /const ADG='[^']*',ard=s=>[^;]+,MM=[^;]+;/, 'ADG/ard/MM'),
    setmap: mustFindFrm(html, /const SETMAP=\{[^}]+\};/, 'SETMAP'),
    fcss: mustFindFrm(html, /const FCSS=`[^`]*`;/, 'FCSS'),
    dmy: mustFindFrm(html, /const dmy=s=>\{[^\n]*\n/, 'dmy'),
    pd: mustFindFrm(html, /const pd=s=>\{[^\n]*\n/, 'pd'),
    dg2: mustFindFrm(html, /const dg2=s=>[^;]+;/, 'dg2'),
    esc: mustFindFrm(html, /const esc=s=>[^\n]*\n/, 'esc'),
    fval: mustFindFrm(html, /function fval\(f,ctx\)\{[^\n]*\n/, 'fval'),
    isAuto: mustFindFrm(html, /const isAuto=\(fk,f\)=>\{[^\n]*\n/, 'isAuto'),
    fctx: mustFindFrm(html, /const fctx=\(\)=>\{[^\n]*\n/, 'fctx'),
    warns: mustFindFrm(html, /function warns\(fk,ctx\)\{[^\n]*\n/, 'warns'),
    fbox: mustFindFrm(html, /function fbox\(f\)\{[^\n]*\n/, 'fbox'),
    fmPage: sliceFrm(html, 'function fmPage(fk,pi,ctx,o){', '\nfunction fmDoc(fk,ctx,pages,o){', 'fmPage'),
    fmDoc: mustFindFrm(html, /function fmDoc\(fk,ctx,pages,o\)\{[^\n]*\n/, 'fmDoc'),
    cvv: mustFindFrm(html, /function cvv\(f,ctx,auto\)\{[^\n]*\n/, 'cvv'),
    cvInput: sliceFrm(html, 'function cvInput(f,ctx){', '\nfunction fcv(id,val,t){', 'cvInput'),
    newPanel: sliceFrm(html, 'function newPanel(){', '\nconst fcmp=v=>', 'newPanel'),
    sample: sliceFrm(html, 'const SAMPLE={', '\nlet FS=', 'SAMPLE'),
    rfrm: sliceFrm(html, 'R.frm=()=>{', '\nfunction cvv(f,ctx,auto){', 'R.frm'),
    fcalc: sliceFrm(html, 'function fcalc(){', '\nfunction fcopyCal()', 'fcalc'),
    fcv: mustFindFrm(html, /function fcv\(id,val,t\)\{[^\n]*\n/, 'fcv'),
    newEmpPrep: sliceFrm(html, 'function newEmpPrep(){', '\nfunction resignPrep(){', 'newEmpPrep'),
    resignPrep: mustFindFrm(html, /function resignPrep\(\)\{[^\n]*\n/, 'resignPrep'),
    saveNewEmp: lastSliceFrm(html, 'function saveNewEmp(pr){', '\nfunction resignPrep(){', 'saveNewEmp (الفعّال)'),
    saveNewEmp1: sliceFrm(html, 'function saveNewEmp(pr){', '\nconst fsel2=p=>', 'saveNewEmp (الأول)'),
    frmPrint: lastSliceFrm(html, 'function frmPrint(w){', '\n/* ---------- إعداد الذكاء الاصطناعي ---------- */', 'frmPrint (الفعّال)'),
    frmPrint1: sliceFrm(html, 'function frmPrint(w){', '\n/* ---------- بيانات مقدم الطلب في الإعدادات ---------- */', 'frmPrint (الأول)'),
  });
  const dFrm = extractFrm(deskHtml9);
  const aFrm = extractFrm(andrHtml9);
  const diffFrm = Object.keys(dFrm).filter((k) => dFrm[k] !== aFrm[k]);
  check('W3-9.1a: منطق الاستمارات المستخرج متطابق بين المنصتين (fval/fctx/warns/fbox/fmPage/fmDoc/cvv/cvInput/R.frm/fcalc/fcv/newEmpPrep/resignPrep/frmPrint)', diffFrm.length === 0, diffFrm.join(', '));
  check('W3-9.1b: ملف بيانات الاستمارات src/forms/forms-data.js متطابق بين المنصتين', readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'forms-data.js'), 'utf8') === readFileSync(path.join(ROOT, 'android', 'src', 'forms', 'forms-data.js'), 'utf8'));
  check('W3-9.1c: frmPrint وsaveNewEmp مكرران — الأول بلا autoreg/newEmpPrep والثاني الفعّال بهما', (deskHtml9.match(/function frmPrint\(w\)\{/g) || []).length === 2 && (deskHtml9.match(/function saveNewEmp\(pr\)\{/g) || []).length === 2 && !dFrm.frmPrint1.includes('autoreg') && !dFrm.frmPrint1.includes('newEmpPrep') && dFrm.frmPrint.includes('FM().autoreg') && dFrm.frmPrint.includes('newEmpPrep()') && dFrm.saveNewEmp1.includes('اكتب أولًا') && dFrm.saveNewEmp.includes('newEmpPrep()'));

  // بيانات الاستمارات الحقيقية (FSPEC/FIMG) من ملفها الكسول — في node عبر vm.
  const formsCtx = {};
  vm.createContext(formsCtx);
  vm.runInContext(readFileSync(path.join(ROOT, 'desktop', 'src', 'forms', 'forms-data.js'), 'utf8'), formsCtx);
  const FSPEC = formsCtx.FSPEC;
  const FIMG = formsCtx.FIMG;
  check('W3-9.1d: FSPEC استمارتان (1 دخول بـ 37+4 خانات، 6 خروج بـ 13+5) وFIMG 4 صور خلفية', Object.keys(FSPEC).sort().join(',') === 'entry,exit' && FSPEC.entry.pages[0].f.length === 37 && FSPEC.entry.pages[1].f.length === 4 && FSPEC.exit.pages[0].f.length === 13 && FSPEC.exit.pages[1].f.length === 5 && Object.keys(FIMG).sort().join(',') === 'entry1,entry2,exit1,exit2', `entry ${FSPEC.entry.pages.map((p) => p.f.length).join('+')} exit ${FSPEC.exit.pages.map((p) => p.f.length).join('+')}`);

  // سياق تشغيل مشترك: الدوال المستخرجة داخل with(ctx) على نمط W3-8؛
  // today مثبّت على تاريخ الحالات، وchk مزيف بلا خطأ، وuid ثابت.
  const frmPieces = [dFrm.adg, dFrm.setmap, dFrm.fcss, dFrm.dmy, dFrm.pd, dFrm.dg2, dFrm.esc, dFrm.fval, dFrm.isAuto, dFrm.fctx, dFrm.warns, dFrm.fbox, dFrm.fmPage, dFrm.fmDoc, dFrm.cvv, dFrm.cvInput, dFrm.newPanel, dFrm.sample, dFrm.rfrm, dFrm.fcalc, dFrm.fcv, dFrm.newEmpPrep, dFrm.resignPrep, dFrm.saveNewEmp, dFrm.frmPrint].join('\n');
  const runFrm = (ret) => new Function('ctx', 'with(ctx){\n' + frmPieces + '\nreturn (' + ret + ');\n}');
  const frmRet = '{ fval, isAuto, fctx, warns, fmPage, fmDoc, cvv, fcv, fcalc, newEmpPrep, resignPrep, saveNewEmp, frmPrint, R, dmy, pd, SAMPLE }';
  const mkFrmCtx = (over = {}) => {
    const calls = [];
    const S = { emps: clone(frmCases.emps), companies: clone(frmCases.companies), app: clone(over.app === 'appLong' ? frmCases.appLong : frmCases.app), fm: clone(frmCases.fm), reqs: [] };
    const FS = { form: 'entry', emp: 'e1', pg: 0, sel: '', cid: 'c1' };
    const ctx = {
      S, FS, FSPEC, FIMG, R: {}, _r: null,
      FM: () => S.fm,
      AP: () => S.app,
      ic: () => '',
      cn: (id) => (S.companies.find((c) => c.id === id) || {}).name || '',
      today: () => frmCases.today,
      toast: (m) => calls.push(['toast', String(m)]),
      save: () => calls.push(['save']),
      go: (v) => calls.push(['go', v]),
      lg: (a, b, c) => calls.push(['lg', a, b, c]),
      uid: () => 'u-test-1',
      chk: () => '',
      Q: () => [],
      $: (id) => ({ value: '' }),
      rdirect: () => calls.push(['rdirect']),
      window: {},
      desk: undefined,
      calls,
    };
    return ctx;
  };
  const renderFrm = (over = {}) => {
    const ctx = mkFrmCtx(over);
    if (over.form) ctx.FS.form = over.form;
    if (over.emp !== undefined) ctx.FS.emp = over.emp;
    if (over.pg !== undefined) ctx.FS.pg = over.pg;
    if (over.newVals) ctx.S.fm.vals['new|entry'] = clone(over.newVals);
    const F = runFrm(frmRet)(ctx);
    return { ctx, F, html: F.R.frm() };
  };

  // W3-9.2: القيم المحسوبة تطابق المتوقع على بيانات اصطناعية.
  const ctxA = mkFrmCtx();
  const FA = runFrm(frmRet)(ctxA);
  const cA = FA.fctx();
  const fvalActual = {
    eName: FA.fval({ src: 'e.name' }, cA),
    cName: FA.fval({ src: 'c.name' }, cA),
    setOffice: FA.fval({ src: 'set.office' }, cA),
    setInsno: FA.fval({ src: 'set.insno' }, cA),
    one: FA.fval({ src: '1' }, cA),
    today: FA.fval({ src: 'today' }, cA),
    empty: FA.fval({ src: '' }, cA),
    wage: FA.fval({ src: 'e.wage' }, cA),
  };
  freshExpected.frm = freshExpected.frm || {};
  freshExpected.frm.fval = fvalActual;
  const dFval = [];
  diffs(fvalActual, expected.frm && expected.frm.fval, 'frm.fval', dFval);
  check('W3-9.2a: fval يقرأ e./c./set./1/today كما قبل', dFval.length === 0, dFval.join(' | '));
  // سلوك القديم: حقل موظف غير موجود يعيد undefined لا '' (ctx.e[p] بلا
  // قيمة افتراضية) — موثّق هنا صراحةً لأنه يُسقَط من JSON عند التوليد.
  check('W3-9.2a2: fval لحقل موظف غير موجود يعيد undefined (سلوك القديم)', FA.fval({ src: 'e.nope' }, cA) === undefined);
  ctxA.FS.form = 'exit';
  ctxA.FS.emp = 'e2';
  const cX = FA.fctx();
  ctxA.FS.form = 'entry';
  ctxA.FS.emp = 'new';
  ctxA.S.fm.vals['new|entry'] = clone(frmCases.newVals);
  const cN = FA.fctx();
  ctxA.FS.emp = '';
  const cE = FA.fctx();
  const fctxActual = {
    entry: { eId: cA.e.id, cId: cA.c.id, vals: cA.vals },
    exit: { eId: cX.e.id, cId: cX.c.id, vals: cX.vals },
    newEmp: { eId: cN.e.id, name: cN.e.name, nid: cN.e.nid, start: cN.e.start, wage: cN.e.wage, cid: cN.e.cid },
    emptyEmp: { eId: cE.e.id },
  };
  freshExpected.frm.fctx = fctxActual;
  const dFctx = [];
  diffs(fctxActual, expected.frm && expected.frm.fctx, 'frm.fctx', dFctx);
  check('W3-9.2b: fctx — دخول موظف فعلي/خروج مستقيل/موظف جديد من القيم/فارغ يعود للأول', dFctx.length === 0, dFctx.join(' | '));
  const ctxB = mkFrmCtx({ app: 'appLong' });
  const FB = runFrm(frmRet)(ctxB);
  const warnsActual = {
    entryOk: FA.warns('entry', cA),
    entryLongApp: FB.warns('entry', FB.fctx()),
    exitLong: FA.warns('exit', cX),
  };
  freshExpected.frm.warns = warnsActual;
  const dWarns = [];
  diffs(warnsActual, expected.frm && expected.frm.warns, 'frm.warns', dWarns);
  check('W3-9.2c: warns — طبيعي بلا تحذير، ورقم مقدم طلب 10 أرقام، ورقم مؤمن عليه 9 أرقام في 8 مربعات', dWarns.length === 0, dWarns.join(' | '));
  const autoActual = {
    wageSubOverridden: FA.isAuto('entry', { id: 'wage_sub', auto: true }),
    wageAllDefault: FA.isAuto('entry', { id: 'wage_all', auto: true }),
    insNoDefault: FA.isAuto('entry', { id: 'ins_no', auto: false }),
  };
  freshExpected.frm.auto = autoActual;
  const dAuto = [];
  diffs(autoActual, expected.frm && expected.frm.auto, 'frm.auto', dAuto);
  check('W3-9.2d: isAuto — وضع modes يغلب الافتراضي، وغيره يبقى على f.auto', dAuto.length === 0, dAuto.join(' | '));
  const cvvActual = {
    manualWins: FA.cvv({ id: 'phone2', t: 'line', src: 'e.phone' }, cA, false),
    autoValue: FA.cvv({ id: 'wage_all', t: 'boxes', src: 'e.wage' }, cA, true),
    manualEmpty: FA.cvv({ id: 'wage_sub', t: 'boxes', src: 'e.wage' }, cA, false),
    chkVal: FA.cvv({ id: 'med_yes', t: 'chk', src: null }, { vals: { med_yes: '1' } }, false),
    chkEmpty: FA.cvv({ id: 'med_yes', t: 'chk', src: null }, { vals: {} }, false),
  };
  freshExpected.frm.cvv = cvvActual;
  const dCvv = [];
  diffs(cvvActual, expected.frm && expected.frm.cvv, 'frm.cvv', dCvv);
  check('W3-9.2e: cvv — القيمة المكتوبة تغلب الآلي، والآلي يقرأ fval، واليدوي الفارغ فارغ، وchk تصير true', dCvv.length === 0, dCvv.join(' | '));
  const ctxC = mkFrmCtx();
  const FC = runFrm(frmRet)(ctxC);
  ctxC.$ = (id) => ({ value: String({ mc_l: frmCases.fcalcIn.L, mc_t: frmCases.fcalcIn.T, mc_w: frmCases.fcalcIn.W, mc_h: frmCases.fcalcIn.H }[id] ?? '') });
  ctxC.S.fm.cal = { entry1: { ...frmCases.fcalcCal0 } };
  FC.fcalc();
  const fcalcActual = { ...ctxC.S.fm.cal.entry1, calls: ctxC.calls.map((c) => c[0]) };
  freshExpected.frm.fcalc = fcalcActual;
  const dFcalc = [];
  diffs(fcalcActual, expected.frm && expected.frm.fcalc, 'frm.fcalc', dFcalc);
  check('W3-9.2f: fcalc — معايرة بالقياس (190/189 و277/276 وإزاحتان) + حفظ وإعادة فتح ورسالة', dFcalc.length === 0, dFcalc.join(' | '));
  const ctxD = mkFrmCtx();
  const FD = runFrm(frmRet)(ctxD);
  FD.fcv('start', '24/10/2026', 'dbox');
  const afterValid = (ctxD.S.fm.vals['e1|entry'] || {}).start;
  FD.fcv('start', '32/13/2026', 'dbox');
  const afterInvalid = (ctxD.S.fm.vals['e1|entry'] || {}).start;
  FD.fcv('phone2', '', 'line');
  const fcvActual = { afterValid, afterInvalid, phone2Deleted: !('phone2' in (ctxD.S.fm.vals['e1|entry'] || {})), toasts: ctxD.calls.filter((c) => c[0] === 'toast').map((c) => c[1]) };
  freshExpected.frm.fcv = fcvActual;
  const dFcv = [];
  diffs(fcvActual, expected.frm && expected.frm.fcv, 'frm.fcv', dFcv);
  check('W3-9.2g: fcv — تاريخ صحيح يُحفظ ISO، وتاريخ خاطئ يرفض برسالة ولا يغيّر، وقيمة فارغة تحذف', dFcv.length === 0, dFcv.join(' | '));

  // W3-9.3: تطابق العرض — المعاينة (fmPage) ووثيقة الطباعة (fmDoc) والشاشة الكاملة (R.frm).
  const pvEntry = FA.fmPage('entry', 0, cA, { preview: true });
  const pvEntryActual = {
    hasPgw: pvEntry.includes("class='pgw'"),
    hasBg: pvEntry.includes('data:image/jpeg;base64'),
    pvbCount: (pvEntry.match(/class='fx pvb/g) || []).length,
    dgCount: (pvEntry.match(/class='fx dg'/g) || []).length,
    lnCount: (pvEntry.match(/class='fx ln'/g) || []).length,
    hasEstName: pvEntry.includes('شركة النيل للمقاولات'),
    hasAppName: pvEntry.includes('اسم مقدم الطلب'),
    hasPhone2Manual: pvEntry.includes('٠١٠٠٠٠٠٠٠٠٠'),
    hasAppPhone: pvEntry.includes('٠١٠٠٠٠٠٠٠١'),
    hasTransform: pvEntry.includes('translate(1.5mm,-0.5mm) scale(1.01,0.99)'),
    hasSelBox: pvEntry.includes("data-id='ins_no'"),
    noPageBreak: !pvEntry.includes('page-break-after'),
  };
  freshExpected.frm.fmPageEntry = pvEntryActual;
  const dPvE = [];
  diffs(pvEntryActual, expected.frm && expected.frm.fmPageEntry, 'frm.fmPageEntry', dPvE);
  check('W3-9.3a: معاينة وجه الدخول — خلفية وصندوق معاينة لكل خانة (37) ومربعات الأرقام (36) وسطور (10) وقيم آلية بأرقام عربية ومعايرة مطبقة', dPvE.length === 0, dPvE.join(' | '));
  const pvExit = FA.fmPage('exit', 0, cX, { preview: true });
  const pvExitActual = {
    dgCount: (pvExit.match(/class='fx dg'/g) || []).length,
    lnCount: (pvExit.match(/class='fx ln'/g) || []).length,
    hasName: pvExit.includes('سارة محمود إبراهيم'),
    hasReason: pvExit.includes('استقالة'),
    hasEstName: pvExit.includes('شركة النيل للمقاولات'),
  };
  freshExpected.frm.fmPageExit = pvExitActual;
  const dPvX = [];
  diffs(pvExitActual, expected.frm && expected.frm.fmPageExit, 'frm.fmPageExit', dPvX);
  check('W3-9.3b: معاينة وجه الخروج — اسم المستقيل وسبب الخروج ومربعات الأرقام (54) وسطور (6)', dPvX.length === 0, dPvX.join(' | '));
  const doc2 = FA.fmDoc('entry', cA, [0, 1], {});
  const docFront = FA.fmDoc('entry', cA, [0], {});
  const docTest = FA.fmDoc('entry', FA.SAMPLE, [0, 1], { force: true });
  const fmDocActual = {
    hasA4: doc2.includes('@page{size:A4;margin:0}'),
    hasPgwCss: doc2.includes('.pgw{width:210mm;height:297mm'),
    pgw2: (doc2.match(/class='pgw'/g) || []).length,
    pgw1: (docFront.match(/class='pgw'/g) || []).length,
    marksTest: (docTest.match(/class='fx mk'/g) || []).length,
    marksNormal: (doc2.match(/class='fx mk'/g) || []).length,
    hasRtl: doc2.includes('<html lang=ar dir=rtl>'),
  };
  freshExpected.frm.fmDoc = fmDocActual;
  const dDoc = [];
  diffs(fmDocActual, expected.frm && expected.frm.fmDoc, 'frm.fmDoc', dDoc);
  check('W3-9.3c: وثيقة الطباعة fmDoc — A4 بهامش صفر و210×297مم وصفحتان للوجهين وواحدة للوجه وعلامات المعايرة 16 في الاختبار (8 لكل صفحة) و0 في العادي', dDoc.length === 0, dDoc.join(' | '));
  const rEntry = renderFrm({});
  const needEntry = ['طلب اشتراك مؤمن عليه (نموذج 1)', 'إخطار بانتهاء اشتراك مؤمن عليه (نموذج 6)', 'محمد أحمد علي حسن — شركة النيل للمقاولات', 'موظف جديد (غير مسجل بعد)', 'طباعة (وجه وظهر)', 'الوجه فقط', 'الظهر فقط', 'ورقة اختبار', 'عند الطباعة: تسجيل الموظف الجديد مؤمنًا عليه تلقائيًا', 'ضع الاستمارة الأصلية في الطابعة ثم اطبع', 'معايرة الوجه', 'إزاحة أفقية (مم)', 'إزاحة رأسية (مم)', 'تكبير أفقي %', 'تكبير رأسي %', "value='1.5'", "value='101'", 'تحريك الصفحة كلها', 'معايرة بالقياس (أدق من التجريب بالعين)', 'احسب وطبّق', 'نسخ لباقي الصفحات المماثلة', 'الأرقام المطبوعة', 'عربية (٠١٢)', 'إنجليزية (012)', 'ملء المربعات', 'من اليسار لليمين', 'من اليمين لليسار', 'الخانات (آلي / يدوي)', 'مسح القيم المكتوبة لهذا الموظف', 'بيانات المؤمن عليه', 'الرقم التأميني للمؤمن عليه', 'تاريخ بدء الاشتراك', 'اضغط على أي خانة في المعاينة لتحريكها', "class='pgw'", 'الوجه', 'الظهر'];
  const missingEntry = needEntry.filter((t) => !rEntry.html.includes(t));
  check('W3-9.3d: الشاشة الكاملة R.frm (دخول/وجه) تحمل نصوص القديم نفسها (مبدّل/موظف/طباعة/معايرة/خانات/معاينة)', missingEntry.length === 0, missingEntry.join('، '));
  check('W3-9.3e: الشاشة الكاملة R.frm (دخول/وجه) بلا «قلب الظهر» وبلا تحذير أطوال', !rEntry.html.includes('قلب الظهر 180°') && !rEntry.html.includes('الرقم أطول من المربعات'));
  const rExit = renderFrm({ form: 'exit', emp: 'e2' });
  const needExit = ['إخطار بانتهاء اشتراك مؤمن عليه (نموذج 6)', 'سارة محمود إبراهيم', 'عند الطباعة: تسجيل خروج الموظف تلقائيًا', 'الرقم أطول من المربعات', 'الرقم التأميني للمؤمن عليه (9 أرقام والمربعات 8)'];
  const missingExit = needExit.filter((t) => !rExit.html.includes(t));
  check('W3-9.3f: الشاشة الكاملة R.frm (خروج/مستقيل) — العنوان والموظف والتسجيل التلقائي وتحذير الأطوال', missingExit.length === 0, missingExit.join('، '));
  const rNew = renderFrm({ emp: 'new', newVals: frmCases.newVals });
  const needNew = ['موظف جديد غير مسجل', 'الشركة التي سيُسجَّل عليها', 'حفظ الموظف في السجلات', 'حفظ وطباعة'];
  const missingNew = needNew.filter((t) => !rNew.html.includes(t));
  check('W3-9.3g: الشاشة الكاملة R.frm (موظف جديد) — لوحة الموظف الجديد وحفظه', missingNew.length === 0, missingNew.join('، '));
  const rBack = renderFrm({ pg: 1 });
  check('W3-9.3h: الشاشة الكاملة R.frm (ظهر) — «معايرة الظهر» + «قلب الظهر 180°»', rBack.html.includes('معايرة الظهر') && rBack.html.includes('قلب الظهر 180°'));
  const rLong = renderFrm({ app: 'appLong' });
  check('W3-9.3i: الشاشة الكاملة R.frm (رقم مقدم طلب طويل) — تحذير «الرقم التأميني لمقدم الطلب (10 أرقام والمربعات 9)»', rLong.html.includes('الرقم أطول من المربعات') && rLong.html.includes('الرقم التأميني لمقدم الطلب (10 أرقام والمربعات 9)'));

  // W3-9.4: إرسال الطباعة (frmPrint الفعّال) — desk.printHtml والرجوع والتلقائي.
  {
    const mkDeskCtx = () => {
      const ctx = mkFrmCtx();
      let captured = null;
      const desk = { printHtml: async (doc, opts) => { captured = { doc, opts }; return { ok: true }; } };
      ctx.window = { desk };
      ctx.desk = desk;
      return { ctx, getCaptured: () => captured };
    };
    const d1 = mkDeskCtx();
    const F1 = runFrm(frmRet)(d1.ctx);
    await F1.frmPrint('both');
    await sleep(10);
    check('W3-9.4a: طباعة وجه وظهر عبر desk.printHtml بوثيقة A4 ودوبلكس true وسجل «طباعة استمارة»', d1.getCaptured() !== null && d1.getCaptured().opts.duplex === true && d1.getCaptured().doc.includes('@page{size:A4;margin:0}') && d1.ctx.calls.some((c) => c[0] === 'lg' && c[1] === 'طباعة استمارة'), JSON.stringify(d1.ctx.calls));
    await F1.frmPrint('front');
    await sleep(10);
    check('W3-9.4b: طباعة الوجه فقط بدوبلكس false وصفحة واحدة', d1.getCaptured() !== null && d1.getCaptured().opts.duplex === false && (d1.getCaptured().doc.match(/class='pgw'/g) || []).length === 1);
    await F1.frmPrint('test');
    await sleep(10);
    check('W3-9.4c: ورقة الاختبار بعلامات معايرة وسجل «طباعة ورقة اختبار» وبيانات العينة', d1.getCaptured() !== null && (d1.getCaptured().doc.match(/class='fx mk'/g) || []).length === 16 && d1.ctx.calls.some((c) => c[0] === 'lg' && c[1] === 'طباعة ورقة اختبار') && d1.getCaptured().doc.includes('شركة النيل للمقاولات'));
    const d2 = mkDeskCtx();
    d2.ctx.FS.form = 'exit';
    d2.ctx.FS.emp = 'e1';
    const F2 = runFrm(frmRet)(d2.ctx);
    await F2.frmPrint('both');
    await sleep(10);
    const e1x = d2.ctx.S.emps.find((e) => e.id === 'e1');
    check('W3-9.4d: طباعة خروج بتسجيل تلقائي — الموظف يصير مستقيلاً بتاريخ اليوم وسبب «استقالة» ورسالة تأكيد', e1x.status === 'resigned' && e1x.end === frmCases.today && e1x.rtype === 'استقالة' && d2.ctx.calls.some((c) => c[0] === 'toast' && c[1].includes('تم تسجيل خروج «محمد أحمد علي حسن» بتاريخ 30/11/2026')) && d2.ctx.calls.some((c) => c[0] === 'lg' && c[1] === 'تسجيل خروج من استمارة انتهاء اشتراك'), `${e1x.status}/${e1x.end}/${e1x.rtype}`);
    const d3 = mkFrmCtx();
    const F3 = runFrm(frmRet)(d3);
    await F3.frmPrint('front');
    await sleep(10);
    check('W3-9.4e: بلا desk — الوثيقة تذهب إلى _r مع العنوان ويُستدعى rdirect', d3._r !== null && d3._r.t === 'طلب اشتراك مؤمن عليه (نموذج 1)' && d3._r.h.includes('@page{size:A4;margin:0}') && d3.calls.some((c) => c[0] === 'rdirect'));
    const d4 = mkFrmCtx();
    d4.S.emps = [];
    d4.FS.emp = '';
    const F4 = runFrm(frmRet)(d4);
    let printed4 = false;
    d4.window = { desk: { printHtml: async () => { printed4 = true; return { ok: true }; } } };
    d4.desk = d4.window.desk;
    await F4.frmPrint('both');
    await sleep(10);
    check('W3-9.4f: بلا موظف — رسالة «اختر موظفًا أولًا» ولا طباعة', !printed4 && d4.calls.some((c) => c[0] === 'toast' && c[1] === 'اختر موظفًا أولًا'));
    const d5 = mkDeskCtx();
    d5.ctx.FS.emp = 'new';
    d5.ctx.S.fm.vals['new|entry'] = clone(frmCases.newVals);
    const F5 = runFrm(frmRet)(d5.ctx);
    await F5.frmPrint('both');
    await sleep(10);
    const newEmp = d5.ctx.S.emps.find((e) => e.id === 'u-test-1');
    check('W3-9.4g: طباعة دخول موظف جديد بتسجيل تلقائي — يُضاف للسجلات بالاسم والرقم القومي والأجر', d5.ctx.S.emps.length === 3 && !!newEmp && newEmp.name === 'أحمد محمد السيد' && newEmp.nid === '29503011234567' && newEmp.wage === 4200 && d5.ctx.FS.emp === 'u-test-1' && d5.ctx.calls.some((c) => c[0] === 'toast' && c[1].includes('تم تسجيل «أحمد محمد السيد» مؤمنًا عليه')), `emps=${d5.ctx.S.emps.length} FS.emp=${d5.ctx.FS.emp}`);
  }

  // W3-9.5: عقد الخنق في aman-v13-ui.js (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-9.5a: التغليف (${plat}) يضم frm في amanVuePages`, /amanVuePages = \[[^\]]*'frm'[^\]]*\]/.test(v13));
    check(`W3-9.5b: التغليف (${plat}) يعرّف frm بمفتاح افتراضي مغلق (false) وحارس FSPEC`, /frm: \['Frm', 'mountFrm', 'استمارات التأمينات', false, \(\) => typeof FSPEC !== 'undefined' && !!FSPEC\]/.test(v13));
    check(`W3-9.5c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
    check(`W3-9.5d: التغليف (${plat}) يفحص الحارس قبل التركيب (FSPEC غير محمّلة ← الشكل القديم)`, /if \(guard && !guard\(\)\) return legacy\.apply\(this, arguments\);/.test(v13));
    const guardSrc = /frm: \['Frm', 'mountFrm', 'استمارات التأمينات', false, (\(\) => typeof FSPEC !== 'undefined' && !!FSPEC)\]/.exec(v13);
    check(`W3-9.5e: الحارس (${plat}) يُقيَّم: false بلا FSPEC وtrue معها`, !!guardSrc && new Function('FSPEC', 'return (' + guardSrc[1] + ')();')(undefined) === false && new Function('FSPEC', 'return (' + guardSrc[1] + ')();')({}) === true);
  }

  // W3-9.6: main.js يصدّر mountFrm (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-9.6: main.js (${plat}) يستورد FrmPage ويصدّر mountFrm`, main.includes("import FrmPage from './FrmPage.vue';") && main.includes("const mountFrm = (el) => mount(FrmPage, el, 'amanFrmFail');") && main.includes('mountSet, mountFrm, mountRec, mountGlobal'));
  }

  // W3-9.7: FrmPage.vue — الوجود والتطابق والمحتوى.
  const sfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'FrmPage.vue'), 'utf8');
  const sfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'FrmPage.vue'), 'utf8');
  check('W3-9.7a: FrmPage.vue متطابق بايتاً بين المنصتين', sfcD === sfcA);
  check('W3-9.7b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(sfcD));
  const needFrm = ['طباعة الاستمارات على الورق المطبوع', 'موظف جديد (غير مسجل بعد)', 'موظف جديد غير مسجل', 'الشركة التي سيُسجَّل عليها', 'حفظ الموظف في السجلات', 'حفظ وطباعة', 'الرقم أطول من المربعات', 'طباعة (وجه وظهر)', 'الوجه فقط', 'الظهر فقط', 'ورقة اختبار', 'عند الطباعة: تسجيل الموظف الجديد مؤمنًا عليه تلقائيًا', 'عند الطباعة: تسجيل خروج الموظف تلقائيًا', 'ضع الاستمارة الأصلية في الطابعة ثم اطبع', 'معايرة', 'إزاحة أفقية (مم)', 'إزاحة رأسية (مم)', 'تكبير أفقي %', 'تكبير رأسي %', 'قلب الظهر 180°', 'تحريك الصفحة كلها', 'معايرة بالقياس (أدق من التجريب بالعين)', 'احسب وطبّق', 'نسخ لباقي الصفحات المماثلة', 'الأرقام المطبوعة', 'عربية (٠١٢)', 'إنجليزية (012)', 'ملء المربعات', 'من اليسار لليمين', 'من اليمين لليسار', 'الخانات (آلي / يدوي)', 'مسح القيم المكتوبة لهذا الموظف', 'اضغط على أي خانة في المعاينة لتحريكها', 'تحريك الخانة المحددة:', 'تصفير', 'تحديد ✔ لهذه الاستمارة', 'الشكل القديم', 'جارٍ تحميل الاستمارات…', 'لا يوجد موظفون'];
  const missingFrm = needFrm.filter((t) => !sfcD.includes(t));
  check('W3-9.7c: الصفحة تحمل نصوص القديم نفسها (مبدّل/موظف/جديد/طباعة/معايرة/خانات/معاينة/تبديل/فراغ/تحميل)', missingFrm.length === 0, missingFrm.join('، '));
  const needActionsFrm = ['fsel(k, v)', 'selF(id)', 'fmode(id, v)', 'fcal(k, v)', 'fopt(k, v)', 'nudge(a, b)', 'nudge0()', 'fshift(a, b)', 'fcalc()', 'fcopyCal()', 'fcv(id, val, t)', 'clrVals()', 'fcmp(v)', 'saveNewEmp(pr)', 'fsel2(p)', 'frmPrint(w)', 'amanSwitchFrm(false)'];
  const missingActFrm = needActionsFrm.filter((t) => !sfcD.includes(t));
  check('W3-9.7d: الصفحة تستدعي إجراءات القديم نفسها (تبديل/خانات/معايرة/تحريك/طباعة/حفظ)', missingActFrm.length === 0, missingActFrm.join('، '));
  check('W3-9.7e: الصفحة تعرّف refresh للواجهة', sfcD.includes('defineExpose({ refresh })'));
  check('W3-9.7f: لا لون حرفي سداسي في FrmPage.vue إطلاقاً', !/#[0-9a-fA-F]{6}/.test(sfcD));
  check('W3-9.7g: المعاينة عبر fmPage نفسه بنص القديم (v-html)', sfcD.includes('fmPage(fk.value, pg.value, ctx.value, { preview: true })') && sfcD.includes('v-html="previewHtml"'));
  check('W3-9.7h: منطق الطباعة خارج Vue (لا desk.printHtml ولا fmDoc في الصفحة — تستدعي frmPrint فقط)', !sfcD.includes('desk.printHtml') && !sfcD.includes('fmDoc(') && sfcD.includes('frmPrint(w)'));
  check('W3-9.7i: الصفحة توثّق حارس FSPEC وPR 33 (مربع البحث غير منقول) والتحقق اليدوي A4', sfcD.includes("typeof FSPEC !== 'undefined'") && sfcD.includes('PR 33') && sfcD.includes('A4'));

  // W3-9.8: جرد نقاط دخول frm — كلها تمر عبر go()/nv() (أي عبر تغليف R.frm).
  // ملاحظة: fsel/selF/fcmp/fsel2 أسهم const لا إعلانات function، فيُبلَّغ
  // عنها enclosingFn باسم الدالة الإعلانية فوقها (frmFor/newPanel/saveNewEmp).
  const enclosingFn9 = (lines, i) => {
    for (let j = i; j >= Math.max(0, i - 25); j--) {
      const m = /(?:async )?function (\w+)/.exec(lines[j]) || /G\.(\w+) = function/.exec(lines[j]);
      if (m) return m[1];
    }
    return '?';
  };
  for (const plat of ['desktop', 'android']) {
    const html = plat === 'desktop' ? deskHtml9 : andrHtml9;
    const lines = html.split('\n');
    const goIdx = lines.map((l, i) => (l.includes("go('frm')") ? i : -1)).filter((i) => i >= 0);
    const allowedFrm = ['frmFor', 'fmode', 'fcal', 'fopt', 'nudge', 'fshift', 'fcalc', 'fcopyCal', 'nudge0', 'fcv', 'clrVals', 'newPanel', 'saveNewEmp', 'frmPrint'];
    const strayFrm = goIdx.filter((i) => !allowedFrm.includes(enclosingFn9(lines, i)));
    check(`W3-9.8a: نقاط دخول frm في index.html (${plat}) — go('frm') في 17 موضعاً كلها من دوال معروفة`, goIdx.length === 17 && strayFrm.length === 0, strayFrm.map((i) => `${i + 1}:${enclosingFn9(lines, i)}`).join(' | '));
    check(`W3-9.8b: frmFor (${plat}) يفتح frm عبر nv('frm') (مرة واحدة)`, (html.match(/nv\('frm'\)/g) || []).length === 1 && html.includes('function frmFor(id)'));
    check(`W3-9.8c: القائمة (${plat}) تضم frm في «التأمينات والمالية»`, html.includes("['frm','form','استمارات التأمينات']"));
    check(`W3-9.8d: جدول الموظفين (${plat}) يفتح frm بزر «طباعة استمارة التأمينات»`, html.includes('طباعة استمارة التأمينات') && html.includes("frmFor('${e.id}')"));
    check(`W3-9.8e: لا استدعاء مباشر لـ R.frm() (${plat})`, !html.includes('R.frm('));
    const v15 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v15-forms.js'), 'utf8');
    check(`W3-9.8f: التحميل الكسول (${plat}) يغلّف R.frm ويعيد فتحها بعد formsLoad`, v15.includes('const _frm = R.frm;') && v15.includes("if (cur === 'frm') go('frm')"));
  }

  // W3-9.9: بوابة الطباعة A4 — موثقة في الكود، والتحقق الفعلي يدوي معلّق.
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-9.9a: التغليف (${plat}) يوثّق أن التحقق من الطباعة A4 يدوي قبل القلب`, v13.includes('A4') && v13.includes('يدوي'));
  }
  check('W3-9.9b: FrmPage.vue توثّق أن المفتاح يبقى مغلقاً حتى تحقق A4 اليدوي', sfcD.includes('A4') && sfcD.includes('يدوي') && sfcD.includes('مغلق'));
}

// ================= W3-10: شاشة مطابقة كشوف المرتبات (PR 3-5) =================
console.log('\n— W3-10: شاشة مطابقة كشوف المرتبات —');
{
  // W3-10.1: بوابة المطابقة — محرك reconAll نفسه من index.html المنصتين
  // على حالات cases.json نفسها من حزمة المطابقة الذهبية (12/12)، لا على
  // نسخة منقولة: أي انحراف في العرض يعني فروقات مطابقة خاطئة. والصفحة
  // نفسها تعرض فقط وتستدعيه (W3-10.5g).
  const mCases = JSON.parse(readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
  const mExpected = JSON.parse(readFileSync(path.join(HERE, 'expected.json'), 'utf8'));
  const EPS = 0.005;
  const numEq = (a, b) => Math.abs(a - b) <= EPS;
  const mDiffs = (actual, expected, where, out) => {
    if (Array.isArray(expected)) {
      if (!Array.isArray(actual) || actual.length !== expected.length) {
        out.push(`${where}: الطول ${Array.isArray(actual) ? actual.length : typeof actual} بدل ${expected.length}`);
        return;
      }
      expected.forEach((e, i) => mDiffs(actual[i], e, `${where}[${i}]`, out));
      return;
    }
    if (expected !== null && typeof expected === 'object') {
      for (const k of Object.keys(expected)) mDiffs(actual ? actual[k] : undefined, expected[k], `${where}.${k}`, out);
      return;
    }
    if (typeof expected === 'number') {
      if (typeof actual !== 'number' || !numEq(actual, expected)) out.push(`${where}: ${actual} بدل ${expected}`);
      return;
    }
    if (actual !== expected) out.push(`${where}: ${JSON.stringify(actual)} بدل ${JSON.stringify(expected)}`);
  };
  const mustFindRec = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const extractMatching = (html) => ({
    qpy: mustFindRec(html, /const Q=\(\)=>[^\n]*,TOL=[0-9.]+;/, 'Q/PY/TOL'),
    cn: mustFindRec(html, /const cn=id=>[^\n]*\n/, 'cn'),
    bl: mustFindRec(html, /function bl\(b\)\{[^\n]*\n/, 'bl'),
    calc: mustFindRec(html, /function calc\(e\)\{[^\n]*\n/, 'calc'),
    insIn: mustFindRec(html, /const insIn=\(e,mo\)=>[^\n]*\n/, 'insIn'),
    reconAll: mustFindRec(html, /function reconAll\(mo\)\{[\s\S]*?return\{it,bs,s:\{n,exp:ex,ded:rows\.reduce\(\(a,p\)=>a\+p\.ded,0\)\}\}\}\n/, 'reconAll'),
    tt: mustFindRec(html, /const TT=\{[^\n]*?,GOOD=\['ok'\];\n/, 'TT/GOOD'),
  });
  const matchingFactory = (parts) => new Function('S', [parts.qpy, parts.cn, parts.bl, parts.calc, parts.insIn, parts.reconAll, parts.tt].join('\n') + '\n;return { reconAll, calc, insIn, TT, GOOD, TOL };');
  const buildMState = (fx) => ({
    cfg: { ...fx.cfg },
    companies: fx.companies.map((c) => ({ ...c })),
    emps: fx.employees.map((e) => ({ ...e })),
    reqs: (fx.reqs || []).map((r) => ({ ...r })),
    pay: fx.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
    log: [],
  });
  const project = (r) => r.it.map((i) => {
    const o = i.e || i.ps[0] || {};
    return { code: o.code || '', name: o.name || '', t: i.t, exp: i.exp, ded: i.ded, pw: i.pw, pcs: i.pcs, m: i.m };
  });
  const deskHtml10 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml10 = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const dMatch = extractMatching(deskHtml10);
  const aMatch = extractMatching(andrHtml10);
  const dMatchSrc = Object.values(dMatch).join('\n');
  const aMatchSrc = Object.values(aMatch).join('\n');
  check('W3-10.1a: مصدر محرك المطابقة متطابق بين المنصتين', dMatchSrc === aMatchSrc);
  const engD = matchingFactory(dMatch)(buildMState(mCases));
  const engA = matchingFactory(aMatch)(buildMState(mCases));
  const runRecon = (eng) => { const r = eng.reconAll(mCases.month); return { items: project(r), summary: r.s }; };
  const gotD = runRecon(engD);
  const gotA = runRecon(engA);
  {
    const out = [];
    mDiffs(gotD.items, mExpected.items, 'items', out);
    mDiffs(gotD.summary, mExpected.summary, 'summary', out);
    check(`W3-10.1b: [desktop] reconAll ${mCases.month} على حالات المطابقة نفسها: ${mExpected.items.length} بندًا + الإجماليات`, out.length === 0, out.slice(0, 3).join(' | '));
  }
  {
    const out = [];
    mDiffs(gotA.items, mExpected.items, 'items', out);
    mDiffs(gotA.summary, mExpected.summary, 'summary', out);
    check(`W3-10.1c: [android] reconAll ${mCases.month} على حالات المطابقة نفسها: ${mExpected.items.length} بندًا + الإجماليات`, out.length === 0, out.slice(0, 3).join(' | '));
  }
  {
    const out = [];
    mDiffs(gotA.items, gotD.items, 'items', out);
    mDiffs(gotA.summary, gotD.summary, 'summary', out);
    check('W3-10.1d: مخرجات المطابقة متطابقة بين المنصتين', out.length === 0, out.slice(0, 3).join(' | '));
  }
  check(`W3-10.1e: TOL = ${mExpected.meta.tol} (G7 — فرق 1.00 بالضبط مطابق)`, engD.TOL === mExpected.meta.tol);
  {
    const out = [];
    mDiffs(engD.TT, mExpected.tt, 'TT', out);
    check('W3-10.1f: جدول تصنيفات TT كما في الكود', out.length === 0, out.slice(0, 3).join(' | '));
  }
  {
    const out = [];
    mExpected.calc.forEach((c, i) => {
      const got = engD.calc({ wage: c.wage });
      mDiffs(got, { w: c.w, a: c.a, b: c.b }, `calc[${i}] wage=${c.wage}`, out);
    });
    check('W3-10.1g: calc — التقنين والحصتان كما قبل', out.length === 0, out.slice(0, 3).join(' | '));
  }
  {
    const out = [];
    mExpected.insIn.forEach((c, i) => {
      const got = !!engD.insIn(c.e, mCases.month);
      if (got !== c.expected) out.push(`insIn[${i}]: ${got} بدل ${c.expected}`);
    });
    check('W3-10.1h: insIn — الاستحقاق بلا تنسيب كما قبل', out.length === 0, out.slice(0, 3).join(' | '));
  }
  {
    const staticOk = !dMatchSrc.includes('insno');
    const mutated = buildMState(mCases);
    mutated.emps.forEach((e, i) => { e.insno = `X${1000 + i}`; });
    const rM = matchingFactory(dMatch)(mutated).reconAll(mCases.month);
    const out = [];
    mDiffs(project(rM), gotD.items, 'items', out);
    mDiffs(rM.s, gotD.summary, 'summary', out);
    check('W3-10.1i: الرقم التأميني (insno) لا يؤثر في المطابقة إطلاقاً', staticOk && out.length === 0, !staticOk ? 'insno يظهر في مصدر المطابقة' : out.slice(0, 3).join(' | '));
  }
  {
    const staticOk = !dMatchSrc.includes('QS') && !dMatchSrc.includes('CFS');
    const mutated = buildMState(mCases);
    const cfsVals = ['بانتظار التأكيد', 'تم التأكيد', 'بها مشكلة', ''];
    mutated.emps.forEach((e, i) => {
      e.inSt = cfsVals[i % cfsVals.length];
      e.outSt = cfsVals[(i + 1) % cfsVals.length];
    });
    mutated.reqs = [
      { id: 'q1', status: 'قيد الانتظار' },
      { id: 'q2', status: 'معتمد' },
      { id: 'q3', status: 'مرفوض' },
    ];
    const rM = matchingFactory(dMatch)(mutated).reconAll(mCases.month);
    const out = [];
    mDiffs(project(rM), gotD.items, 'items', out);
    mDiffs(rM.s, gotD.summary, 'summary', out);
    check('W3-10.1j: حالتا QS وCFS لا تؤثران في المطابقة إطلاقاً (G8)', staticOk && out.length === 0, !staticOk ? 'QS/CFS يظهران في مصدر المطابقة' : out.slice(0, 3).join(' | '));
  }

  // W3-10.2: تطابق العرض — R.rec الفعّال (الموزّع + recList) يُستخرج
  // حرفياً من index.html المنصتين ويُعرض في node على حالات المطابقة نفسها.
  const sliceRec = (src, from, to, what) => {
    const a = src.indexOf(from);
    if (a < 0) throw new Error(`تعذّر استخراج ${what} — غابت بدايته`);
    const b = to ? src.indexOf(to, a) : src.length;
    if (b < 0) throw new Error(`تعذّر استخراج ${what} — غابت نهايته`);
    return src.slice(a, b);
  };
  const extractRec = (html) => ({
    fm: mustFindRec(html, /const fm=n=>[^;]+,mny=n=>[^;]+,m2=n=>[^;]+;/, 'fm/mny/m2'),
    esc: mustFindRec(html, /const esc=s=>[^\n]*\n/, 'esc'),
    kpi: mustFindRec(html, /const kpi=[^\n]*\n/, 'kpi'),
    rrec: sliceRec(html, 'R.rec=()=>{', '\nfunction rpt(){', 'R.rec'),
    recList: sliceRec(html, 'function recList(){', '\nconst _rec=R.rec;', 'recList'),
    disp: 'const _rec=R.rec;R.rec=()=>RC?_rec():recList();',
    acts: sliceRec(html, "let LM='';", '\nfunction delP(id){', 'openRec/recBack/sf/sc'),
    delP: mustFindRec(html, /function delP\(id\)\{[^\n]*\n/, 'delP'),
    clrP: mustFindRec(html, /function clrP\(m\)\{[^\n]*\n/, 'clrP'),
  });
  const dRec = extractRec(deskHtml10);
  const aRec = extractRec(andrHtml10);
  const dRecSrc = Object.values(dRec).join('\n');
  const aRecSrc = Object.values(aRec).join('\n');
  check('W3-10.2a: منطق عرض المطابقة المستخرج (R.rec/recList/الموزّع/الإجراءات/fm/kpi) متطابق بين المنصتين', dRecSrc === aRecSrc);
  const recPieces = [dMatch.qpy, dMatch.cn, dMatch.bl, dMatch.calc, dMatch.insIn, dMatch.reconAll, dMatch.tt, dRec.fm, dRec.esc, dRec.kpi, dRec.rrec, dRec.recList, dRec.disp, dRec.acts, dRec.delP, dRec.clrP].join('\n');
  const mkRecCtx = () => {
    const goCalls = [];
    const ctx = {
      S: buildMState(mCases), R: {}, RC: null, RF: 'bad', rcf: '',
      ic: () => '',
      go: (v) => goCalls.push(v),
      save: () => {}, toast: () => {}, closeM: () => {},
      ask: (m, fn) => fn(),
      ab: (i, t, f, c) => `<button class='btn s ibt ${c || ''}' title='${t}' onclick=${f}>${t}</button>`,
      goCalls,
    };
    const F = new Function('ctx', 'with(ctx){\n' + recPieces + '\nreturn { R, openRec, recBack, sf, sc, delP, clrP, reconAll, fm, mny, m2, TT, GOOD, TOL };\n}')(ctx);
    return { ctx, F };
  };
  const typeCounts = { bad: 0 };
  for (const i of mExpected.items) { typeCounts[i.t] = (typeCounts[i.t] || 0) + 1; if (i.t !== 'ok') typeCounts.bad++; }
  {
    const { F } = mkRecCtx();
    const html = F.R.rec();
    const need = ['الخطوة 1: رفع كشوف المرتبات (ذاكرة مؤقتة)', 'ارفع كشوف كل الشركات واحدًا تلو الآخر', 'رفع كشف / كشوف جديدة', 'شهر 2026-09', 'كشف سبتمبر — الأولى', 'sheet-a.xlsx', 'كشف سبتمبر — الثانية', 'sheet-b.xlsx', F.fm(2) + ' كشف · ' + F.fm(16) + ' سطر', 'بدء المطابقة الشاملة', 'مسح كشوف الشهر', 'اسم الكشف', 'عدد الأسطر', 'تاريخ الرفع'];
    const missing = need.filter((t) => !html.includes(t));
    check('W3-10.2b: قائمة الكشوف تحمل نصوص القديم نفسها (العنوان/الشهر/الكشفان/العدد/الأزرار/الأعمدة) وبلا تفاصيل', missing.length === 0 && !html.includes('تفاصيل المطابقة'), missing.join('، '));
  }
  {
    const { ctx, F } = mkRecCtx();
    ctx.S.pay = [];
    check('W3-10.2c: بلا كشوف — «لم يتم رفع أي كشف بعد. اضغط «رفع كشف / كشوف جديدة».»', F.R.rec().includes('لم يتم رفع أي كشف بعد. اضغط «رفع كشف / كشوف جديدة».'));
  }
  {
    const { ctx, F } = mkRecCtx();
    ctx.RC = mCases.month;
    const html = F.R.rec();
    const ok = html.includes('المطابقة الشاملة — شهر 2026-09')
      && html.includes('كل الكشوف كأنها شركة واحدة · ' + F.fm(15) + ' موظف مسجل')
      && html.includes('كشف سبتمبر — الأولى · كشف سبتمبر — الثانية')
      && html.includes("data-n='" + mExpected.summary.n + "'")
      && html.includes("data-n='" + typeCounts.bad + "'")
      && html.includes(F.mny(mExpected.summary.exp))
      && html.includes(F.mny(mExpected.summary.ded))
      && html.includes('المستحق حسب السجلات') && html.includes('المخصوم فعليًا بالكشوف')
      && html.includes('عدد الملاحظات')
      && html.includes('الفرق الإجمالي: ' + F.m2(mExpected.summary.ded - mExpected.summary.exp));
    check('W3-10.2d: تفاصيل الشهر — الترويسة والمؤشرات الأربعة والفرق الإجمالي كما قبل', ok);
  }
  {
    const { ctx, F } = mkRecCtx();
    ctx.RC = mCases.month;
    const html = F.R.rec();
    const chips = [['bad', 'كل الملاحظات'], ...Object.keys(F.TT).map((t) => [t, F.TT[t][0]])].map(([k, label]) => `${label} (${F.fm(typeCounts[k] || 0)})`);
    const missing = chips.filter((t) => !html.includes(t));
    check('W3-10.2e: شرائح التصنيفات الثمانية + «كل الملاحظات» بعددها من الحالات نفسها (bad ‏8/ok ‏7/…)', missing.length === 0, missing.join('، '));
  }
  {
    const { ctx, F } = mkRecCtx();
    ctx.RC = mCases.month;
    const badRows = [];
    for (const rf of ['bad', 'ok', 'missing', 'nod', 'dup', 'diff', 'extra', 'unk', 'wage']) {
      ctx.RF = rf;
      const trs = (F.R.rec().match(/<tr>/g) || []).length - 1;
      if (trs !== typeCounts[rf]) badRows.push(`${rf}: ${trs} بدل ${typeCounts[rf]}`);
    }
    check('W3-10.2f: صفوف الجدول لكل مرشح (bad ‏8/ok ‏7/missing ‏1/nod ‏1/dup ‏1/diff ‏2/extra ‏1/unk ‏1/wage ‏1)', badRows.length === 0, badRows.join(' | '));
  }
  {
    const { ctx, F } = mkRecCtx();
    ctx.RC = mCases.month;
    ctx.RF = 'bad';
    const html = F.R.rec();
    const wage = mExpected.items.find((i) => i.t === 'wage');
    const unk = mExpected.items.find((i) => i.t === 'unk');
    const ok = html.includes(wage.name) && html.includes('اختلاف الأجر')
      && html.includes(F.m2(wage.exp)) && html.includes(F.m2(wage.ded))
      && html.includes(unk.name) && html.includes('غير مسجل بالسجلات')
      && html.includes('خصم تأميني على اسم غير مسجل في سجلات الموظفين')
      && html.includes('color:var(--bad)');
    check('W3-10.2g: صف G4 (منى حسن إبراهيم — خصم مطابق 1837 رغم اختلاف الأجر) وصف الغريب ولون الفرق', ok, `wage=${wage.name} unk=${unk.name}`);
  }
  {
    const { ctx, F } = mkRecCtx();
    F.openRec(mCases.month);
    const a = ctx.RC === mCases.month && ctx.RF === 'bad' && ctx.rcf === '' && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    F.sf('ok');
    const b = ctx.RF === 'ok' && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    F.sc('c1');
    const c = ctx.rcf === 'c1' && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    F.recBack();
    const d = ctx.RC === null && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    const id2 = ctx.S.pay[1].id;
    F.delP(id2);
    const e = ctx.S.pay.length === 1 && ctx.S.pay[0].id !== id2 && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    F.clrP(mCases.month);
    const f = ctx.S.pay.length === 0 && ctx.goCalls[ctx.goCalls.length - 1] === 'rec';
    check("W3-10.2h: الإجراءات (openRec/recBack/sf/sc/delP/clrP) تغيّر الحالة وتعيد go('rec')", a && b && c && d && e && f, `openRec=${a} sf=${b} sc=${c} recBack=${d} delP=${e} clrP=${f}`);
  }

  // W3-10.3: عقد الخنق في aman-v13-ui.js (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-10.3a: التغليف (${plat}) يضم rec في amanVuePages`, /amanVuePages = \[[^\]]*'rec'[^\]]*\]/.test(v13));
    check(`W3-10.3b: التغليف (${plat}) يعرّف rec بمفتاح افتراضي مغلق (false)`, /rec: \['Rec', 'mountRec', 'مطابقة كشوف المرتبات', false\]/.test(v13));
    check(`W3-10.3c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
    check(`W3-10.3d: التغليف (${plat}) بلا أثر لـ «لم تُحوَّل بعد» على rec`, !v13.includes('لم تُحوَّل بعد'));
  }

  // W3-10.4: main.js يصدّر mountRec (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-10.4: main.js (${plat}) يستورد RecPage ويصدّر mountRec`, main.includes("import RecPage from './RecPage.vue';") && main.includes("const mountRec = (el) => mount(RecPage, el, 'amanRecFail');") && main.includes('mountFrm, mountRec, mountGlobal'));
  }

  // W3-10.5: RecPage.vue — الوجود والتطابق والمحتوى.
  const sfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'RecPage.vue'), 'utf8');
  const sfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'RecPage.vue'), 'utf8');
  check('W3-10.5a: RecPage.vue متطابق بايتاً بين المنصتين', sfcD === sfcA);
  check('W3-10.5b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(sfcD));
  const needRec = ['الخطوة 1: رفع كشوف المرتبات (ذاكرة مؤقتة)', 'ارفع كشوف كل الشركات واحدًا تلو الآخر', 'رفع كشف / كشوف جديدة', 'بدء المطابقة الشاملة', 'مسح كشوف الشهر', 'اسم الكشف', 'الملف', 'عدد الأسطر', 'تاريخ الرفع', 'لم يتم رفع أي كشف بعد. اضغط «رفع كشف / كشوف جديدة».', 'المطابقة الشاملة — شهر', 'كل الكشوف كأنها شركة واحدة', 'موظف مسجل', 'رجوع', 'مؤمن عليهم مستحق لهم خصم', 'المستحق حسب السجلات', 'المخصوم فعليًا بالكشوف', 'عدد الملاحظات', 'تفاصيل المطابقة (الفرق الإجمالي:', 'كل الملاحظات', 'النوع', 'الكود', 'الاسم', 'الشركة بالنظام', 'اسم الكشف (للتوضيح)', 'الأجر (سجل / كشف)', 'المستحق', 'المخصوم', 'الفرق', 'الملاحظة', 'لا توجد بنود في هذا التصنيف', 'الشكل القديم'];
  const missingRec = needRec.filter((t) => !sfcD.includes(t));
  check('W3-10.5c: الصفحة تحمل نصوص القديم نفسها (قائمة/تفاصيل/مؤشرات/شرائح/جدول/فراغ/تبديل)', missingRec.length === 0, missingRec.join('، '));
  const needActionsRec = ['impP()', 'openRec(m)', 'recBack()', 'sf(k)', 'delP(id)', 'clrP(m)', 'amanSwitchRec(false)'];
  const missingActRec = needActionsRec.filter((t) => !sfcD.includes(t));
  check('W3-10.5d: الصفحة تستدعي إجراءات القديم نفسها (رفع/فتح/رجوع/مرشح/حذف/مسح/تبديل)', missingActRec.length === 0, missingActRec.join('، '));
  check('W3-10.5e: الصفحة تعرّف refresh للواجهة', sfcD.includes('defineExpose({ refresh })'));
  check('W3-10.5f: لا لون حرفي سداسي في RecPage.vue إطلاقاً', !/#[0-9a-fA-F]{6}/.test(sfcD));
  check('W3-10.5g: الصفحة عرض فقط — تستدعي reconAll وتستخدم TT/GOOD/TOL بلا إعادة كتابة للمحرك (لا insIn ولا calc ولا wiz ولا desk)', sfcD.includes('reconAll(') && sfcD.includes('TT[') && sfcD.includes('GOOD') && sfcD.includes('TOL') && !sfcD.includes('function reconAll') && !sfcD.includes('insIn(') && !sfcD.includes('calc(') && !sfcD.includes('wiz(') && !sfcD.includes('desk.'));
  check('W3-10.5h: الصفحة توثّق البوابة (مطابقة 12/12) وG4/G7/G8 في تعليقها', sfcD.includes('12/12') && sfcD.includes('G4') && sfcD.includes('G7') && sfcD.includes('G8'));

  // W3-10.6: جرد نقاط دخول rec — كلها تمر عبر go() (أي عبر تغليف R.rec).
  for (const plat of ['desktop', 'android']) {
    const html = plat === 'desktop' ? deskHtml10 : andrHtml10;
    const lines = html.split('\n');
    const owners = [];
    const mark = (pre) => {
      const cands = [['openRec', pre.lastIndexOf('const openRec=')], ['recBack', pre.lastIndexOf('recBack=()=>')], ['sf', pre.lastIndexOf('sf=k=>')], ['sc', pre.lastIndexOf('sc=v=>')], ['delP', pre.lastIndexOf('function delP(')], ['clrP', pre.lastIndexOf('function clrP(')], ['impP', pre.lastIndexOf("done:()=>{save();RC=null")]];
      cands.sort((a, b) => b[1] - a[1]);
      return cands[0][1] >= 0 ? cands[0][0] : '?';
    };
    lines.forEach((l) => {
      let rest = l;
      let idx;
      while ((idx = rest.indexOf("go('rec')")) >= 0) {
        owners.push(mark(rest.slice(0, idx)));
        rest = rest.slice(idx + 9);
      }
    });
    const want = ['impP', 'openRec', 'recBack', 'sf', 'sc', 'delP', 'clrP'].sort();
    check(`W3-10.6a: نقاط دخول rec في index.html (${plat}) — go('rec') في 7 مواضع كلها من دوال معروفة`, JSON.stringify(owners.sort()) === JSON.stringify(want), owners.join(', '));
    check(`W3-10.6b: القائمة (${plat}) تضم rec في «التأمينات والمالية»`, html.includes("['rec','layers','مطابقة كشوف المرتبات']"));
    check(`W3-10.6c: الموزّع (${plat}) يبدّل بين recList والتفاصيل حسب RC`, html.includes('const _rec=R.rec;R.rec=()=>RC?_rec():recList();'));
    check(`W3-10.6d: لا استدعاء مباشر لـ R.rec() (${plat})`, !html.includes('R.rec('));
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
