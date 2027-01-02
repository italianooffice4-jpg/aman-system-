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
import { dataVersion, notifySave, onData } from '../../ui/src/core/store.js';
import { loadUiState, saveUiState, sanitizeUiState } from '../../ui/src/core/ui-state.js';
import { getViewMode, setViewMode } from '../../ui/src/core/prefs.js';
import * as DH from '../../ui/src/core/dash.js';
import { install as installAlerts } from '../../ui/src/core/alerts.js';
import { createPinia, setActivePinia } from 'pinia';
import { useUiStore, usePrefsStore, useViewsStore } from '../../ui/src/core/stores.js';
import { nextCell, GRID_KEYS } from '../../ui/src/core/gridnav.js';
import { nextField, FORM_KEYS } from '../../ui/src/core/formnav.js';
import { parseCombo, comboKey, formatCombo, isReserved, validateBinding, sanitizeBindings, loadCustomShortcuts, saveCustomShortcuts, addBinding, removeBinding, resetCustomShortcuts, CUSTOM_ACTIONS, SHORTCUTS_KEY, MAX_CUSTOM } from '../../ui/src/core/custom-shortcuts.js';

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
  // localStorage). ضمان التجميع: الاستدعاءات المتتالية في نفس الدورة
  // دفعة واحدة — إعلان واحد وإصدار واحد (+1)؛ لكن dataVersion()
  // تحسب الدفعة المعلَّقة فوراً، حتى ترى التخزينات المؤقتة المفتاحية
  // بنسخة البيانات النسخة الجديدة في نفس الدورة (save ثم go) دون
  // انتظار مهلة الإعلان 30ms.
  const v0 = dataVersion();
  let emits = 0;
  const offData = onData(() => emits++);
  await sleep(60);
  check('W3-4.1a: بلا notifySave لا يتقدم dataVersion', dataVersion() === v0, `${dataVersion()} بدل ${v0}`);
  notifySave();
  notifySave();
  const immediate = dataVersion() === v0 + 1;
  await sleep(60);
  check('W3-4.1b: الاستدعاءان المتتاليان يتجمعان في إعلان واحد وإصدار واحد (والرقم يظهر فوراً)', immediate && dataVersion() === v0 + 1 && emits === 1, `ver=${dataVersion()} بدل ${v0 + 1} emits=${emits}`);
  notifySave();
  await sleep(60);
  check('W3-4.1c: notifySave ثانيةً (دفعة جديدة) يرفعه مرة أخرى (+1) ويعلن مرة ثانية', dataVersion() === v0 + 2 && emits === 2, `ver=${dataVersion()} بدل ${v0 + 2} emits=${emits}`);
  offData();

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
  check('W3-5.5g: usePrefsStore يعكس القيم القانونية (aman/#0B2D5B)', prefs.prefs.theme === 'aman' && prefs.prefs.primary === '#0B2D5B', `${prefs.prefs.theme}/${prefs.prefs.primary}`);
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
    check(`W3-6.3b: التغليف (${plat}) يعرّف cars بمفتاح افتراضي مفتوح (true)`, /cars: \['Cars', 'mountCars', 'تراخيص السيارات', true\]/.test(v13));
    check(`W3-6.3c: التغليف (${plat}) يفرّق الافتراضي (مغلق ← '1' فقط)`, /d\.defOn \? val !== '0' : val === '1'/.test(v13) && /defOn: true/.test(v13) && /defOn: false/.test(v13));
    check(`W3-6.3d: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
  }

  // W3-6.4: main.js يصدّر mountCars (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-6.4: main.js (${plat}) يستورد CarsPage ويصدّر mountCars`, main.includes("import CarsPage from './CarsPage.vue';") && main.includes("const mountCars = (el) => mountRoot('cars', el);") && main.includes('cars: CarsPage') && main.includes("cars: 'amanCarsFail'") && main.includes('mountCars, mountAsst, mountSet, mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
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
  check("W3-7.1c: chatSend يستدعي بوابة التقوية amanAiCloudAsk ويعيد الرد إلى AIH", dParts.chatSend.includes('amanAiCloudAsk') && dParts.chatSend.includes("AIH.push({r:'assistant'") && dParts.chatSend.includes('```json'));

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
    check(`W3-7.4: main.js (${plat}) يستورد AsstPage ويصدّر mountAsst`, main.includes("import AsstPage from './AsstPage.vue';") && main.includes("const mountAsst = (el) => mountRoot('asst', el);") && main.includes('asst: AsstPage') && main.includes("asst: 'amanAsstFail'") && main.includes('mountAsst, mountSet, mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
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
  // الموجة 5، 5-1: chatSend يستدعي بوابة التقوية amanAiCloudAsk لا desk.ai
  // مباشرة — فالهarness يزوّد البوابة كغلاف شفاف فوق desk.ai المزيف.
  // الموجة 5، 5-4: chatSend يعدّ محاولة الاستدعاء بـ aiBump() قبل البوابة
  // (عدّاد الحصة المحلي) — فالهarness يزوّدها كدالة فارغة.
  const chatFactory = (ctx) => new Function('ctx', 'with(ctx){\n' + dParts.chatSend + '\nreturn chatSend;\n}')(ctx);
  check('W3-7.6a: chatSend المستخرج كامل (ينتهي بـ chatRender()})', dParts.chatSend.trimEnd().endsWith('chatRender()}'));
  {
    let captured = null;
    let renders = 0;
    let gateCalls = 0;
    const desk = { ai: async (args) => { captured = args; return { text: 'تمام، سأذكرك. ```json {"tasks":[{"title":"تجديد الرخصة","due":"2026-12-02","time":"09:00","pri":"عاجلة"}]}```' }; } };
    const ctx = {
      AIH: [], aiBusy: 0, aiBump: () => {},
      chatLocal: () => null,
      aiCtx: () => 'سياق تجريبي',
      chatRender: () => { renders++; },
      $: () => ({ value: '' }),
      aiKey: () => 'k-test', aiProv: () => 'openai', aiModel: () => 'gpt-4o-mini',
      desk, window: { desk, amanAiCloudAsk: async (o) => { gateCalls++; return desk.ai(o); } }, toast: () => {},
    };
    const send = chatFactory(ctx);
    await send('ذكّرني بتجديد الرخصة');
    check('W3-7.6b: السؤال يصل عبر بوابة التقوية إلى desk.ai بنظام ورسائل (آخرها سؤال المستخدم)', gateCalls === 1 && captured !== null && captured.system.includes('مساعد شخصي') && captured.messages.length === 1 && captured.messages[0].role === 'user' && captured.messages[0].content === 'ذكّرني بتجديد الرخصة');
    check('W3-7.6c: رد النموذج يعود إلى AIH بلا كتلة json ومع مهامه المقترحة محللة', ctx.AIH.length === 2 && ctx.AIH[0].r === 'user' && ctx.AIH[1].r === 'assistant' && ctx.AIH[1].t === 'تمام، سأذكرك.' && Array.isArray(ctx.AIH[1].tasks) && ctx.AIH[1].tasks.length === 1 && ctx.AIH[1].tasks[0].title === 'تجديد الرخصة' && ctx.aiBusy === 0 && renders > 0);
  }
  {
    // بلا desk.ai: رد يوضح أن الأسئلة المفتوحة تحتاج الذكاء الاصطناعي.
    const ctx = {
      AIH: [], aiBusy: 0, aiBump: () => {},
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
      AIH: [], aiBusy: 0, aiBump: () => {},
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
  check('W3-8.1i: saveCfg المستخرج يحدّث S.cfg ويسجّل ويعيد فتح set', JSON.stringify(saveCtx.S.cfg) === JSON.stringify({ emp: 11, er: 18.75, min: 2300, max: 13300 }) && saveCalls.some((c) => c[0] === 'lg' && c[1] === 'تصحيح قاعدة الاشتراك الحالية') && saveCalls.some((c) => c[0] === 'go' && c[1] === 'set'), JSON.stringify(saveCtx.S.cfg));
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
    check(`W3-8.2b: التغليف (${plat}) يعرّف set بمفتاح افتراضي مفتوح (الشكل الجديد)`, /set: \['Set', 'mountSet', 'الإعدادات', true\]/.test(v13) && /set: \{ key: 'ins_ui_set', defOn: true \}/.test(v13));
    check(`W3-8.2c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
    const inst = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'install.js'), 'utf8');
    check(`W3-8.2d: تغليف البطاقات (${plat}) ما زال يلحق vue-set بالقديم عبر mountSettings`, inst.includes('R.set.__amanSettingsWrapped') && inst.includes('mountSettings(el)') && inst.includes('vue-set'));
  }

  // W3-8.3: main.js يصدّر mountSet (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-8.3a: main.js (${plat}) يستورد SetPage ويصدّر mountSet`, main.includes("import SetPage from './SetPage.vue';") && main.includes("const mountSet = (el) => mountRoot('set', el);") && main.includes('set: SetPage') && main.includes("set: 'amanSetFail'") && main.includes('mountAsst, mountSet, mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
    check(`W3-8.3b: main.js (${plat}) يفصل معالج بطاقات القديم (amanSetCardsFail) عن معالج الصفحة`, main.includes('const mountSettings = (el) => {') && main.includes('createApp(SettingsExtra)') && main.includes('window.amanSetCardsFail()') && main.includes('window.amanSetCardsFail = () =>') && !main.includes("mountSettings = (el) => mountRoot"));
  }

  // W3-8.4: SetPage.vue — الوجود والتطابق والمحتوى.
  const setSfcD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'SetPage.vue'), 'utf8');
  const setSfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'SetPage.vue'), 'utf8');
  check('W3-8.4a: SetPage.vue متطابق بايتاً بين المنصتين', setSfcD === setSfcA);
  check('W3-8.4b: السكربت <script setup lang="ts">', /<script setup lang="ts">/.test(setSfcD));
  const needSet = ['معدلات الاشتراك والأجور', 'حصة العامل %', 'حصة صاحب العمل %', 'الحد الأدنى للأجر التأميني', 'الحد الأقصى للأجر التأميني', 'قواعد الاشتراك المؤرخة', 'نسخة احتياطية', 'المظهر', 'بدّل بين الوضع الفاتح والليلي', 'تبديل المظهر', 'المستخدمون', 'إضافة مستخدم', 'بيانات مقدم الطلب (للاستمارات)', 'تُطبع تلقائيًا في خانات «بيانات مقدم الطلب»', 'المكتب', 'مقدم الطلب', 'صفة مقدم الطلب', 'الرقم التأميني', 'رقم التليفون', 'الرقم القومي', 'ترقيم ملفات الموظفين', 'رقم الملف = ترتيب الموظف', 'الأرقام مثبّتة', 'ترقيم تلقائي', 'تثبيت أرقام الملفات الحالية', 'إلغاء التثبيت', 'عرض الموظفين بترتيب الملفات', 'ننصح بالتثبيت بعد ما تكتب الأرقام', 'المساعد الذكي', 'إعداد الذكاء الاصطناعي', 'الأمان والقفل', 'قفل شاشة بـ PIN', 'هذا قفل للواجهة وليس تشفيرًا للبيانات', 'القفل مفعّل', 'غير مفعّل', 'تعيين PIN وتفعيل القفل', 'تغيير الـ PIN', 'قفل الآن', 'إيقاف القفل', 'القفل التلقائي بعد الخمول', 'اقفل البرنامج عند فتحه', 'وضع Kiosk (عرض فقط)', 'الصفحات المسموح عرضها', 'الصفحة الأولى', 'تبديل تلقائي بين الصفحات', 'يستمر وضع Kiosk بعد إعادة تشغيل البرنامج', 'بدء وضع Kiosk', 'إعدادات الطباعة والمسح', 'اختر مرة واحدة والبرنامج يتذكر', 'الماسح الضوئي', 'تحديث قائمة الماسحات', 'مكتبة المستندات والنسخ التلقائي', 'مستندات الموظفين تُحفظ كملفات حقيقية', 'تغيير مكان المكتبة', 'فتح المجلد', 'نسخة احتياطية الآن', 'استرجاع البيانات من المكتبة', 'الشكل القديم', 'المزامنة السحابية (Supabase)', 'رابط المشروع (Project URL)', 'المفتاح العام (anon public key)', 'البريد الإلكتروني', 'كلمة سر الحساب السحابي', 'إنشاء حساب سحابي', 'مزامنة الآن', 'قطع الاتصال', 'id="cl_url"', 'id="cl_key"', 'id="cl_em"', 'id="cl_pw"', 'id="cl_stat"'];
  const missingSet = needSet.filter((t) => !setSfcD.includes(t));
  check('W3-8.4c: الصفحة تحمل نصوص القديم نفسها (كل البطاقات + التبديل)', missingSet.length === 0, missingSet.join('، '));
  const needActions = ['saveCfg()', 'th()', 'addU()', 'delU(u)', 'saveApp()', 'fnFreeze(', 'sortFn()', 'aiKeyM()', 'amanSwitchSet(false)', 'amanLock.setupPin()', 'amanLock.lock(', 'amanLock.disablePin()', 'amanLock.patch(', 'amanLock.patchK(', 'amanLock.kPage(', 'amanLock.startKiosk()', 'A12.choose()', 'A12.open()', 'A12.migrate()', 'A12.backup()', 'A12.restore()', 'A12.pcSave()', 'A12.pcScanners()', "cloudConnect('login')", "cloudConnect('signup')", 'cloudSync(true)', 'cloudOff()', 'cloudStat()'];
  const missingAct = needActions.filter((t) => !setSfcD.includes(t));
  check('W3-8.4d: الصفحة تستدعي إجراءات القديم نفسها (حفظ/نسخ/مستخدمون/سحابة/قفل/مكتبة/طباعة)', missingAct.length === 0, missingAct.join('، '));
  check('W3-8.4e: الصفحة تضم بطاقات SettingsExtra الملحقة أصلاً', setSfcD.includes("import SettingsExtra from './SettingsExtra.vue';") && setSfcD.includes('<SettingsExtra part='));
  check('W3-8.4f: الصفحة تعرّف refresh للواجهة', setSfcD.includes('defineExpose({ refresh })'));
  check('W3-8.4g: لا لون حرفي سداسي في SetPage.vue إطلاقاً', !/#[0-9a-fA-F]{6}/.test(setSfcD));
  const dataD3 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  const dataA3 = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-data.js'), 'utf8');
  check('W3-8.4h: بطاقة السحابة في الإعدادات فقط لا مكررة في البيانات، والمرآة في شاشة البيانات (المنصتان متطابقتان)', dataD3 === dataA3 && !dataD3.includes('cloudCard()') && dataD3.includes('statusCardHtml()') && setSfcD.includes('id="cl_url"') && setSfcD.includes('id="cl_pw"') && !setSfcD.includes('v-html="relHtml"'));
  check('W3-8.4k: بطاقة النسخ الاحتياطي في شاشة البيانات والنسخ لا في الإعدادات', ['البيانات والنسخ الاحتياطي', 'انقل بياناتك بين نسخة Claude', 'استعادة نسخة', 'حذف كل الموظفين', 'بيانات تجريبية'].every((t) => dataD3.includes(t)) && !setSfcD.includes('انقل بياناتك بين نسخة Claude') && !setSfcD.includes('حذف كل الموظفين'));
  check('W3-8.4l: إجراءات النسخ والمرآة تُستدعى من شاشة البيانات والنسخ (بلا سحابة مكررة)', ['bk()', 'rs()', 'delAll()', 'resetAll()', 'statusCardHtml()'].every((t) => dataD3.includes(t)));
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
    nz: mustFindFrm(html, /const nz=s=>[^;]+;/, 'nz'),
    hsk: mustFindFrm(html, /const HSK=\[[^\]]*\];/, 'HSK'),
    hay: mustFindFrm(html, /function hay\(o\)\{[\s\S]*?return nz\(p\.join\(' '\)\)\}/, 'hay'),
    fempMatch: mustFindFrm(html, /function fempMatch\(e,cur\)\{[^\n]*\n/, 'fempMatch'),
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
  check('W3-9.1a: منطق الاستمارات المستخرج متطابق بين المنصتين (fval/fctx/warns/fbox/fmPage/fmDoc/cvv/cvInput/R.frm/fcalc/fcv/newEmpPrep/resignPrep/frmPrint + nz/HSK/hay/fempMatch لمربع البحث)', diffFrm.length === 0, diffFrm.join(', '));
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
  const frmPieces = [dFrm.adg, dFrm.setmap, dFrm.fcss, dFrm.dmy, dFrm.pd, dFrm.dg2, dFrm.esc, dFrm.nz, dFrm.hsk, dFrm.hay, dFrm.fempMatch, dFrm.fval, dFrm.isAuto, dFrm.fctx, dFrm.warns, dFrm.fbox, dFrm.fmPage, dFrm.fmDoc, dFrm.cvv, dFrm.cvInput, dFrm.newPanel, dFrm.sample, dFrm.rfrm, dFrm.fcalc, dFrm.fcv, dFrm.newEmpPrep, dFrm.resignPrep, dFrm.saveNewEmp, dFrm.frmPrint].join('\n');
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
    if (over.empQ !== undefined) ctx.FS.empQ = over.empQ;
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
  // W3-9.3d2..d4: مربع بحث الموظفين (PR 33) — يظهر في R.frm ويصفّي
  // الخيارات عند العرض عبر fempMatch (كان غيابها من الاستخراج يكسر
  // الحزمة بـ ReferenceError قبل هذا الإصلاح).
  check('W3-9.3d2: R.frm تعرض مربع البحث (نص القديم + id=empSel + رسالة بلا مطابقة)', rEntry.html.includes("placeholder='ابحث بالاسم أو الكود أو الشركة…'") && rEntry.html.includes('id=empSel') && rEntry.html.includes('id=empNoRes') && rEntry.html.includes('لا يوجد موظف مطابق للبحث'));
  const rNoMatch = renderFrm({ emp: 'e2', empQ: 'zzz' });
  check('W3-9.3d3: بحث بلا مطابقة «zzz» — المختار الحالي (سارة) يبقى وغيره يختفي', rNoMatch.html.includes('سارة محمود إبراهيم') && !rNoMatch.html.includes('محمد أحمد علي حسن'));
  const rMatch = renderFrm({ emp: 'e2', empQ: 'محمد' });
  check('W3-9.3d4: بحث «محمد» — المطابق يظهر مع المختار الحالي', rMatch.html.includes('محمد أحمد علي حسن') && rMatch.html.includes('سارة محمود إبراهيم'));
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
    check(`W3-9.6: main.js (${plat}) يستورد FrmPage ويصدّر mountFrm`, main.includes("import FrmPage from './FrmPage.vue';") && main.includes("const mountFrm = (el) => mountRoot('frm', el);") && main.includes('frm: FrmPage') && main.includes("frm: 'amanFrmFail'") && main.includes('mountSet, mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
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
  // النسبة دقيقة: السهم const الذي يحمل go('frm') في سطره نفسه يُنسب
  // لنفسه (fsel/selF/fcmp/fsel2/fin)، وإلا يُنسب لأقرب إعلان function
  // فوقه؛ فإدخال دالتي البحث fempMatch/fempQ (PR 33) فوق selF كان
  // يُنسب go('frm') الخاص بـ selF خطأً إلى fempQ قبل هذا التصحيح.
  const enclosingFn9 = (lines, i) => {
    const selfArrow = /^\s*const (\w+)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(lines[i]);
    if (selfArrow) return selfArrow[1];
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
    const allowedFrm = ['frmFor', 'fmode', 'fcal', 'fopt', 'nudge', 'fshift', 'fcalc', 'fcopyCal', 'nudge0', 'fcv', 'clrVals', 'newPanel', 'saveNewEmp', 'frmPrint', 'fsel', 'selF', 'fcmp', 'fsel2', 'fin', 'fempPick'];
    const strayFrm = goIdx.filter((i) => !allowedFrm.includes(enclosingFn9(lines, i)));
    check(`W3-9.8a: نقاط دخول frm في index.html (${plat}) — go('frm') في 18 موضعاً كلها من دوال معروفة (أسهم const تُنسب لنفسها)`, goIdx.length === 18 && strayFrm.length === 0, strayFrm.map((i) => `${i + 1}:${enclosingFn9(lines, i)}`).join(' | '));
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
    calc: mustFindRec(html, /function calc\(e,date\)\{[^\n]*\n/, 'calc'),
    insIn: mustFindRec(html, /const insIn=\(e,mo\)=>[^\n]*\n/, 'insIn'),
    reconAll: mustFindRec(html, /function reconAll\(mo\)\{[\s\S]*?return\{it,bs,s:\{n,exp:ex,ded:rows\.reduce\(\(a,p\)=>a\+p\.ded,0\)\}\}\}\n/, 'reconAll'),
    tt: mustFindRec(html, /const TT=\{[^\n]*?,GOOD=\['ok'\];\n/, 'TT/GOOD'),
  });
  const matchingFactory = (parts) => new Function('S', ["const today=()=>'2026-12-25';", parts.qpy, parts.cn, parts.bl, parts.calc, parts.insIn, parts.reconAll, parts.tt].join('\n') + '\n;return { reconAll, calc, insIn, TT, GOOD, TOL };');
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
    dates: mustFindRec(html, /const dmy=s=>[^\n]*\nconst fd=s=>[^\n]*\n/, 'dmy/my/fd'),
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
  const recPieces = ["const today=()=>'2026-12-25';const wageAt=(e,d)=>({wage:+e.wage||0});const calcAt=(e,d)=>calc(e,d);", dMatch.qpy, dMatch.cn, dMatch.bl, dMatch.calc, dMatch.insIn, dMatch.reconAll, dMatch.tt, dRec.fm, dRec.esc, dRec.dates, dRec.kpi, dRec.rrec, dRec.recList, dRec.disp, dRec.acts, dRec.delP, dRec.clrP].join('\n');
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
    const need = ['الخطوة 1: رفع كشوف المرتبات (ذاكرة مؤقتة)', 'ارفع كشوف كل الشركات واحدًا تلو الآخر', 'رفع كشف / كشوف جديدة', 'شهر 09/2026', 'كشف سبتمبر — الأولى', 'sheet-a.xlsx', 'كشف سبتمبر — الثانية', 'sheet-b.xlsx', F.fm(2) + ' كشف · ' + F.fm(16) + ' سطر', 'بدء المطابقة الشاملة', 'مسح كشوف الشهر', 'اسم الكشف', 'عدد الأسطر', 'تاريخ الرفع'];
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
    const ok = html.includes('المطابقة الشاملة — شهر 09/2026')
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
    check(`W3-10.3b: التغليف (${plat}) يعرّف rec بمفتاح افتراضي مفتوح (true)`, /rec: \['Rec', 'mountRec', 'مطابقة كشوف المرتبات', true\]/.test(v13));
    check(`W3-10.3c: التغليف (${plat}) يعرّف معالج الفشل وزر التبديل لكل صفحة`, /window\['aman' \+ N \+ 'Fail'\]/.test(v13) && /window\['amanSwitch' \+ N\]/.test(v13));
    check(`W3-10.3d: التغليف (${plat}) بلا أثر لـ «لم تُحوَّل بعد» على rec`, !v13.includes('لم تُحوَّل بعد'));
  }

  // W3-10.4: main.js يصدّر mountRec (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-10.4: main.js (${plat}) يستورد RecPage ويصدّر mountRec`, main.includes("import RecPage from './RecPage.vue';") && main.includes("const mountRec = (el) => mountRoot('rec', el);") && main.includes('rec: RecPage') && main.includes("rec: 'amanRecFail'") && main.includes('mountFrm, mountRec, mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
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
      const cands = [['openRec', pre.lastIndexOf('const openRec=')], ['recBack', pre.lastIndexOf('recBack=()=>')], ['sf', pre.lastIndexOf('sf=k=>')], ['sc', pre.lastIndexOf('sc=v=>')], ['delP', pre.lastIndexOf('function delP(')], ['clrP', pre.lastIndexOf('function clrP(')], ['impP', pre.lastIndexOf("done:()=>{save();RC=null")], ['reviewDecide', pre.lastIndexOf('function reviewDecide(')]];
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
    const want = ['impP', 'openRec', 'recBack', 'sf', 'sc', 'delP', 'clrP', 'reviewDecide'].sort();
    check(`W3-10.6a: نقاط دخول rec في index.html (${plat}) — go('rec') في 8 مواضع كلها من دوال معروفة`, JSON.stringify(owners.sort()) === JSON.stringify(want), owners.join(', '));
    check(`W3-10.6b: القائمة (${plat}) تضم rec في «التأمينات والمالية»`, html.includes("['rec','layers','مطابقة كشوف المرتبات']"));
    check(`W3-10.6c: الموزّع (${plat}) يبدّل بين recList والتفاصيل حسب RC`, html.includes('const _rec=R.rec;R.rec=()=>RC?_rec():recList();'));
    check(`W3-10.6d: لا استدعاء مباشر لـ R.rec() (${plat})`, !html.includes('R.rec('));
  }
}

// ================= W3-11: لوحة التحكم — مرور تحقق فقط (PR 3-6) =================
console.log('\n— W3-11: لوحة التحكم (تحقق فقط) —');
{
  // W3-11.1: أرقام dx الذهبية — دوال dash.js على بذرة المطابقة نفسها
  // (15 موظفاً + كشفان من cases.json، موسعة بطلبات وسجل وسيارات ومهام
  // وحالتي رسالة تأكيد) وتُقارن بذهبي C-3 من wave2c: dx القديم من
  // aman-v9.js = dx الجديد المستخرج على أشهر البذرة نفسها. ساعة
  // الاختبار مثبّتة على منتصف يوم الحالات (2026-11-30 12:00) أثناء
  // الحساب فقط ثم تعود — على نمط W3-7.2 (kpis/summary/expiries تقرأ
  // new Date() وtoday()).
  const mCases11 = JSON.parse(readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
  const dashCases = cases.dash;
  const buildDashS = () => {
    const S = {
      cfg: { ...mCases11.cfg },
      companies: mCases11.companies.map((c) => ({ ...c })),
      emps: mCases11.employees.map((e) => ({ ...e })),
      reqs: clone(dashCases.reqs),
      pay: mCases11.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r })) })),
      tasks: clone(cases.asst.tasks),
      cars: clone(cases.cars.list),
      log: clone(dashCases.log),
      app: {}, fm: {},
    };
    for (const p of dashCases.empPatches) {
      const e = S.emps.find((x) => x.id === p.id);
      if (e) { if (p.inSt !== undefined) e.inSt = p.inSt; if (p.outSt !== undefined) e.outSt = p.outSt; }
    }
    return S;
  };
  const mustFindDash = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const sliceDash = (src, from, to, what) => {
    const a = src.indexOf(from);
    if (a < 0) throw new Error(`تعذّر استخراج ${what} — غابت بدايته`);
    const b = to ? src.indexOf(to, a) : src.length;
    if (b < 0) throw new Error(`تعذّر استخراج ${what} — غابت نهايته`);
    return src.slice(a, b);
  };
  const extractDash = (html) => ({
    qpy: mustFindDash(html, /const Q=\(\)=>[^\n]*,TOL=[0-9.]+;/, 'Q/PY/TOL'),
    calc: mustFindDash(html, /function calc\(e,date\)\{[^\n]*\n/, 'calc'),
    stats: mustFindDash(html, /function stats\(cid,date\)\{[^\n]*\n/, 'stats'),
    insIn: mustFindDash(html, /const insIn=\(e,mo\)=>[^\n]*\n/, 'insIn'),
    fm: mustFindDash(html, /const fm=n=>[^;]+,mny=n=>[^;]+,m2=n=>[^;]+;/, 'fm/mny/m2'),
    today: mustFindDash(html, /const today=\(\)=>new Date\(\)\.toISOString\(\)\.slice\(0,10\),month0=\(\)=>[^;]+;/, 'today/month0'),
    cn: mustFindDash(html, /const cn=id=>[^\n]*\n/, 'cn'),
    qs: mustFindDash(html, /const RT=\[[^\]]+\],QS=\[[^\]]+\];/, 'RT/QS'),
    xlxf: mustFindDash(html, /const XL=\{[^}]+\},XF2=\{[^}]+\};/, 'XL/XF2'),
    qc: mustFindDash(html, /const qc=q=>[^\n]*\n/, 'qc'),
    tscs: mustFindDash(html, /const TS=\(\)=>[^\n]*,CS=\(\)=>[^\n]*,AP=\(\)=>[^\n]*,FM=\(\)=>[^\n]*;/, 'TS/CS/AP/FM'),
    tend: mustFindDash(html, /const tend=t=>new Date\(t\.due[^;]+;/, 'tend'),
    tst: mustFindDash(html, /function tst\(t\)\{[^\n]*\n/, 'tst'),
    tsort: mustFindDash(html, /const tsort=\(a,b\)=>[^;]+;/, 'tsort'),
    cfs: mustFindDash(html, /const CFS=\[[^\]]+\];/, 'CFS'),
    cfOf: mustFindDash(html, /const cfOf=e=>\{[^\n]*\n/, 'cfOf'),
    cfExt: mustFindDash(html, /XF2\.cfp=e=>[^\n]*\n/, 'XF2.cfp/cfi + XL'),
    dst: mustFindDash(html, /function dst\(d\)\{[^\n]*\n/, 'dst'),
    cworst: mustFindDash(html, /const cworst=c=>\{[^\n]*\n/, 'cworst'),
    alerts: sliceDash(html, 'function alerts(){', '\nlet AL=[];', 'alerts'),
    xal: sliceDash(html, 'function xal(a){', '\nconst _d1=R.dash;', 'xal'),
    xal2: mustFindDash(html, /function xal2\(a\)\{[^\n]*\n/, 'xal2'),
  });
  const deskHtml11 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml11 = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const dParts11 = extractDash(deskHtml11);
  const aParts11 = extractDash(andrHtml11);
  check('W3-11.1a: منطق اللوحة المستخرج (stats/calc/insIn/Q/fm/cn/QS/XL/XF2/cfOf/qc/TS/CS/tend/tst/alerts/xal/xal2/dst/cworst) متطابق بين المنصتين', JSON.stringify(dParts11) === JSON.stringify(aParts11), Object.keys(dParts11).filter((k) => dParts11[k] !== aParts11[k]).join(', '));

  // dx القديم من aman-v9.js (على نمط C-3 في wave2c — استخراج مستقل
  // بمتتبع أقواس) لمقارنته بالجديد على بذرة dash نفسها.
  const moDataNorm11 = (D) => D.map((x) => ({ ...x, hires: (x.hires || []).map((e) => e.id), leaves: (x.leaves || []).map((e) => e.id) }));
  const DX_SRC11 = path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v9.js');
  const DX_NAMES11 = ['N', 'pad', 'isoD', 'mon6', 'mlab', 'series', 'monN', 'mlabY', 'mlabL', 'monthKey', 'payMo', 'compact', 'niceStep', 'CHM', 'activeIn', 'moData', 'delta', 'mlabC', 'dFmt', 'dtxt', 'greet'];
  function extractStatement11(src, name) {
    const re = new RegExp(`(?:^|\\n)const ${name}=`);
    const m = re.exec(src);
    if (!m) throw new Error('لم أجد ' + name + ' في aman-v9.js');
    let i = src.indexOf('=', m.index) + 1;
    let depth = 0, inStr = null, esc = false;
    for (; i < src.length; i++) {
      const ch = src[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === inStr) inStr = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
      if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (ch === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i++; continue; }
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ';' && depth === 0) return src.slice(m.index, i + 1);
    }
    throw new Error('لم تنته جملة ' + name);
  }
  function loadOldDx11(S) {
    const src = readFileSync(DX_SRC11, 'utf8');
    const code = DX_NAMES11.map((n) => extractStatement11(src, n)).join('\n');
    const rulesCfg = { emp: S.cfg.emp, er: S.cfg.er, min: S.cfg.min, max: S.cfg.max };
    const ctx = {
      S,
      calc: (e) => core.calc(e, rulesCfg),
      insIn: core.insIn,
      PY: () => S.pay || [],
      fm: (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 }),
      mny: (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 }) + ' ج.م',
      A: { pass() {}, chState: {}, dx: null },
      console,
      // ساعة vm مثبّتة مثل ساعة الاختبار (وإلا حسب series القديم
      // أشهراً من التاريخ الحقيقي).
      Date: FixedDate11,
    };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    return vm.runInContext('({monN, moData, CHM, compact, niceStep, delta, mlabC, mlabL, series, dtxt, greet})', ctx);
  }

  // تثبيت السياق العام الذي تقرأه dash.js: S نفسه (لا نسخة) + دوال
  // القديم المستخرجة + window.a9.dx — حتى يضيّق scoped() الـ S نفسه
  // الذي تقرأه stats/alerts.
  const dashPieces = [dParts11.qpy, dParts11.calc, dParts11.stats, dParts11.insIn, dParts11.fm, dParts11.today, dParts11.cn, dParts11.qs, dParts11.xlxf, dParts11.qc, dParts11.tscs, dParts11.tend, dParts11.tst, dParts11.tsort, dParts11.cfs, dParts11.cfOf, dParts11.cfExt, dParts11.dst, dParts11.cworst, dParts11.alerts, dParts11.xal, dParts11.xal2].join('\n');
  const dashFactory = new Function('S', `${dashPieces}\n;return { Q, PY, TOL, calc, stats, insIn, fm, mny, m2, today, month0, cn, RT, QS, XL, XF2, qc, TS, CS, AP, FM, tend, tst, tsort, CFS, cfOf, dst, cworst, alerts };`);
  const savedGlobals11 = {};
  const installDashGlobals = (S, F, dx) => {
    const g = { S, window: { a9: { dx } }, ...F };
    for (const k of Object.keys(g)) { if (!(k in savedGlobals11)) savedGlobals11[k] = globalThis[k]; globalThis[k] = g[k]; }
  };
  const restoreDashGlobals = () => {
    for (const k of Object.keys(savedGlobals11)) {
      if (savedGlobals11[k] === undefined) delete globalThis[k]; else globalThis[k] = savedGlobals11[k];
    }
  };

  const RealDate11 = Date;
  const FIXED_NOW11 = new RealDate11('2026-11-30T12:00:00').getTime();
  class FixedDate11 extends RealDate11 {
    constructor(...a) { super(...(a.length ? a : [FIXED_NOW11])); }
    static now() { return FIXED_NOW11; }
  }
  globalThis.Date = FixedDate11;
  try {
    const dashS = buildDashS();
    const F11 = dashFactory(dashS);
    const dx11 = core.createDx({ S: dashS, calc: F11.calc, insIn: F11.insIn, PY: () => dashS.pay || [], fm: F11.fm, mny: F11.mny });
    installDashGlobals(dashS, F11, dx11);

    // W3-11.1b: ذهبي C-3 على بذرة dash الموسعة (شامل).
    const months3 = ['2026-09', '2026-10', '2026-11'];
    const oldDx11 = loadOldDx11(dashS);
    {
      const d = [];
      diffs(moDataNorm11(oldDx11.moData(months3)), moDataNorm11(dx11.moData(months3)), 'moData', d);
      check('W3-11.1b: ذهبي C-3 على بذرة dash — moData القديم = الجديد (3 أشهر)', d.length === 0, d.slice(0, 3).join(' | '));
    }
    {
      const d = [];
      diffs(oldDx11.series(), dx11.series(), 'series', d);
      check('W3-11.1b2: ذهبي C-3 على بذرة dash — series القديم = الجديد', d.length === 0, d.slice(0, 3).join(' | '));
    }

    // W3-11.1c: نطاق الشركة — kpis('co-test-1') يطابق stats المباشر
    // (بلا تضييق) في العدد والإجماليات، وشركة واحدة وصف واحد.
    {
      const kAll = DH.kpis('', 12);
      const kC1 = DH.kpis('co-test-1', 12);
      const sAll = F11.stats();
      const sC1 = F11.stats('co-test-1');
      const okAll = JSON.stringify(kAll.t) === JSON.stringify(sAll) && kAll.companies === 2 && kAll.coRows.length === 2;
      const okC1 = JSON.stringify(kC1.t) === JSON.stringify(sC1) && kC1.companies === 1 && kC1.coRows.length === 1 && kC1.coRows[0].id === 'co-test-1';
      check('W3-11.1c: نطاق الشركة — kpis(شامل) = stats() وkpis(c1) = stats(c1) وصف واحد', okAll && okC1, `all=${JSON.stringify(kAll.t)} vs ${JSON.stringify(sAll)}; c1=${JSON.stringify(kC1.t)} vs ${JSON.stringify(sC1)}`);
    }

    // W3-11.1d: استعادة scoped() — بعد رمي استثناء، وبنطاق companyId
    // عبر stats(c.id) داخل التضييق؛ وشركة مجهولة تعني «الكل» بلا تضييق.
    {
      const before = { emps: dashS.emps, reqs: dashS.reqs, pay: dashS.pay };
      let threw = false;
      try { DH.scoped('co-test-1', () => { throw new Error('مصطنع'); }); } catch { threw = true; }
      const restored = dashS.emps === before.emps && dashS.reqs === before.reqs && dashS.pay === before.pay;
      const narrowed = DH.scoped('co-test-1', () => F11.stats().n);
      const unscoped = DH.scoped('nope', () => F11.stats().n);
      check('W3-11.1d: scoped يستعيد S بعد استثناء (10 داخل النطاق، 15 خارجه، والمجهولة = الكل)', threw && restored && narrowed === 10 && unscoped === 15, `threw=${threw} restored=${restored} narrowed=${narrowed} unscoped=${unscoped}`);
    }

    // إسقاطات ذهبية (تُولَّد بـ --update وتُراجَع قبل التثبيت).
    const projKpis = (k) => ({
      t: k.t, cp: k.cp, pendN: k.pendN, totalReq: k.totalReq, companies: k.companies,
      cntDelta: k.cntDelta, totDelta: k.totDelta, hires: k.hires, leaves: k.leaves,
      srCnt: k.sr.cnt, srWage: k.sr.wage, wageMoney: k.wageMoney,
      ops: k.ops.map((o) => ({ a: o.a, d: o.d })),
      pendIds: k.pend.map((q) => q.id),
      coRows: k.coRows,
    });
    const projReview = (r) => ({ total: r.total, cats: r.cats.map((c) => ({ k: c.k, s: c.s, label: c.label, n: c.n, list: c.list })) });
    const projCompare = (c) => ({ sumH: c.sumH, sumL: c.sumL, labels: c.labels, net: c.net, hires: c.hires, leaves: c.leaves, months: c.D.map((x) => ({ mo: x.mo, h: x.hires.length, l: x.leaves.length })) });
    freshExpected.dash = freshExpected.dash || {};
    const checkGolden = (name, actual, key) => {
      freshExpected.dash[key] = actual;
      const d = [];
      diffs(actual, expected.dash && expected.dash[key], 'dash.' + key, d);
      check(name, d.length === 0, d.slice(0, 3).join(' | '));
    };
    checkGolden('W3-11.1e: kpis شامل — المؤشرات والإجماليات وصفوف الشركات والعمليات', projKpis(DH.kpis('', 12)), 'kpisAll');
    checkGolden('W3-11.1e2: kpis نطاق c1 — شركة واحدة وصف واحد', projKpis(DH.kpis('co-test-1', 12)), 'kpisC1');
    checkGolden('W3-11.1f: review شامل — الفئات الست (noins/cfi/low/noout/nostart/cfp) وقوائمها', projReview(DH.review('')), 'reviewAll');
    checkGolden('W3-11.1f2: review نطاق c1 — الفئات بعد التضييق', projReview(DH.review('co-test-1')), 'reviewC1');
    checkGolden('W3-11.1g: distribution شامل — حسب المنشأة بألوان PALETTE مرتبة تنازلياً', DH.distribution(''), 'distAll');
    checkGolden('W3-11.1g2: distribution نطاق c1 — وضع الحالة (نشط/مستقيل)', DH.distribution('co-test-1'), 'distC1');
    checkGolden('W3-11.1h: bars شامل — الأجور والاشتراكات والكشوف واكتمال الأرقام', DH.bars(''), 'barsAll');
    checkGolden('W3-11.1h2: bars نطاق c1 — بعد التضييق', DH.bars('co-test-1'), 'barsC1');
    checkGolden('W3-11.1i: alertList شامل — التنبيهات الثمانية بنصوصها', DH.alertList(''), 'alertsAll');
    checkGolden('W3-11.1i2: alertList نطاق c1 — بعد التضييق', DH.alertList('co-test-1'), 'alertsC1');
    checkGolden('W3-11.1j: summary — الملخص اليومي كاملاً (متأخرة/اليوم/التالية/معلقة/منتهية/تنبيهات/مراجعة/التحاق/خروج)', DH.summary(), 'summary');
    check('W3-11.1j2: hasSummary صحيح على بذرة dash', DH.hasSummary() === true);
    checkGolden('W3-11.1k: expirySummary — كل المنتهية/القريبة/السارية', DH.expirySummary(), 'expiry');
    check('W3-11.1k2: expiryText — منتهي/اليوم/غداً/متبقي', DH.expiryText(-5) === 'منتهي منذ ٥ يوم' && DH.expiryText(0) === 'ينتهي اليوم' && DH.expiryText(1) === 'ينتهي غدًا' && DH.expiryText(15) === 'متبقي ١٥ يوم', `${DH.expiryText(-5)} / ${DH.expiryText(0)} / ${DH.expiryText(1)} / ${DH.expiryText(15)}`);
    checkGolden('W3-11.1l: compare شامل 12 شهراً — الالتحاق/الخروج والصافي والتسميات', projCompare(DH.compare('', 12)), 'compareAll');
    checkGolden('W3-11.1l2: compare نطاق c1 بفترة 3 أشهر', projCompare(DH.compare('co-test-1', 3)), 'compareC1');

    // W3-11.1m: monthly/empsOf/validCo/PERIODS.
    {
      const mo12 = DH.monthly('', 12);
      const moC1 = DH.monthly('co-test-1', 12);
      const d = [];
      diffs(moDataNorm11(mo12), moDataNorm11(dx11.moData(dx11.monN(12))), 'monthly', d);
      check('W3-11.1m: monthly(12 شهراً) = dx.moData(monN(12))، وmonthly(c1) أضيق منه', d.length === 0 && moC1.length === 12 && moC1.every((x, i) => x.mo === mo12[i].mo) && moC1.reduce((s, x) => s + x.cnt, 0) < mo12.reduce((s, x) => s + x.cnt, 0), d.slice(0, 3).join(' | '));
      check('W3-11.1m2: empsOf/validCo/PERIODS — 10 لشركة c1 و15 للكل والمجهولة فارغة', DH.empsOf('co-test-1').length === 10 && DH.empsOf('').length === 15 && DH.validCo('nope') === '' && DH.validCo('co-test-1') === 'co-test-1' && JSON.stringify(DH.PERIODS) === JSON.stringify([{ v: 3, l: '٣ أشهر' }, { v: 6, l: '٦ أشهر' }, { v: 12, l: '١٢ شهر' }]), `empsOf(c1)=${DH.empsOf('co-test-1').length}`);
    }

    // W3-11.1n: التنقّل (openEmps/openReqs/openAlert) + خطافات النطاق.
    {
      const navCalls = [], profCalls = [], toastCalls = [];
      const stubKeys = ['flt', 'ep', 'qf', 'cf', 'nv', 'prof', 'toast', 'openRec'];
      const stubSaved = {};
      for (const k of stubKeys) stubSaved[k] = globalThis[k];
      globalThis.flt = {}; globalThis.ep = 0; globalThis.qf = {}; globalThis.cf = '';
      globalThis.nv = (v) => navCalls.push(v);
      globalThis.prof = (id) => profCalls.push(id);
      globalThis.toast = (m) => toastCalls.push(m);
      globalThis.openRec = (m) => navCalls.push('openRec:' + m);
      try {
        DH.openEmps({ co: 'co-test-1', s: 'active' });
        await sleep(10);
        const a = globalThis.flt.c === 'co-test-1' && globalThis.flt.s === 'active' && globalThis.ep === 0 && navCalls[navCalls.length - 1] === 'emp';
        DH.openEmps({ x: 'noins' });
        await sleep(10);
        const b = globalThis.flt.x === 'noins';
        DH.openEmps({ x: 'badkey' });
        await sleep(10);
        const c = globalThis.flt.x === '';
        DH.openReqs('co-test-1');
        await sleep(10);
        const d = globalThis.qf.c === 'شركة اختبار الأولى' && navCalls[navCalls.length - 1] === 'req';
        DH.openAlert({ g: 'req' }, '');
        await sleep(10);
        const e = navCalls[navCalls.length - 1] === 'req';
        DH.openAlert({ g: 'emp', x: 'low' }, 'co-test-1');
        await sleep(10);
        const f = globalThis.flt.x === 'low' && globalThis.flt.c === 'co-test-1' && navCalls[navCalls.length - 1] === 'emp';
        DH.openAlert({ rec: 'emp', id: 'e01' }, '');
        await sleep(10);
        const g = profCalls[profCalls.length - 1] === 'e01';
        DH.openAlert({ g: 'rec', month: '2026-09' }, '');
        await sleep(10);
        const h = navCalls.includes('rec') && navCalls.includes('openRec:2026-09');
        check('W3-11.1n: التنقّل — openEmps (شركة/حالة/مرشح/مفتاح مرفوض) وopenReqs وopenAlert (طلبات/موظفون/ملف/مطابقة)', a && b && c && d && e && f && g && h, `a=${a} b=${b} c=${c} d=${d} e=${e} f=${f} g=${g} h=${h}`);
      } finally {
        for (const k of stubKeys) { if (stubSaved[k] === undefined) delete globalThis[k]; else globalThis[k] = stubSaved[k]; }
      }
      // خطافات نوافذ تفاصيل الشهر: تُغلَّف طوال بقاء اللوحة وتُستعاد عند الفك.
      const scopeSeen = [];
      const origA9 = globalThis.window.a9;
      globalThis.window.a9 = {
        dx: dx11,
        chOpen: () => scopeSeen.push(['chOpen', globalThis.S.emps.length]),
        chSel: () => scopeSeen.push(['chSel', globalThis.S.emps.length]),
        chTable: () => scopeSeen.push(['chTable', globalThis.S.emps.length]),
      };
      const uninstallScope = DH.installScopeHooks(() => 'co-test-1');
      globalThis.window.a9.chOpen();
      globalThis.window.a9.chSel();
      const wrapped = scopeSeen.length === 2 && scopeSeen.every((s) => s[1] === 10);
      uninstallScope();
      globalThis.window.a9.chOpen();
      const unwrapped = scopeSeen.length === 3 && scopeSeen[2][1] === 15;
      globalThis.window.a9 = origA9;
      check('W3-11.1n2: installScopeHooks — chOpen/chSel داخل نطاق الشركة (10) ثم بلا نطاق بعد الفك (15)', wrapped && unwrapped, JSON.stringify(scopeSeen));
    }

    // W3-11.4 (سلوكي — داخل الساعة المثبّتة لأن hasSummary يقرأ التاريخ):
    // maybeSummary/openSummary المستخرجتان حرفياً من GlobalHost.vue.
    {
      const ghSrc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'GlobalHost.vue'), 'utf8');
      const openSummarySrc = sliceDash(ghSrc, 'host.openSummary = () =>', '\n  host.maybeSummary', 'openSummary');
      const maybeSummarySrc = sliceDash(ghSrc, 'host.maybeSummary = () =>', '\n  host.openEmpForm', 'maybeSummary');
      const runSumDay = (S, summaryInit, sumDayInit) => {
        if (S) { const F2 = dashFactory(S); installDashGlobals(S, F2, dx11); }
        DH.setDash({ summary: summaryInit, sumDay: sumDayInit });
        const sumOpen = { value: false };
        const host = {};
        const ctx = { sumOpen, host, getDash: DH.getDash, setDash: DH.setDash, today: () => dashCases.today, hasSummary: DH.hasSummary };
        new Function('ctx', 'with(ctx){\n' + openSummarySrc + '\n' + maybeSummarySrc + '\n}')(ctx);
        return { sumOpen, host };
      };
      const rA = runSumDay(null, true, dashCases.today);
      rA.host.maybeSummary();
      const aOk = rA.sumOpen.value === false && DH.getDash().sumDay === dashCases.today;
      const rB = runSumDay(null, false, '');
      rB.host.maybeSummary();
      const bOk = rB.sumOpen.value === false;
      const emptyS = { cfg: { ...mCases11.cfg }, companies: [], emps: [], reqs: [], pay: [], tasks: [], cars: [], log: [], app: {}, fm: {} };
      const rC = runSumDay(emptyS, true, '');
      rC.host.maybeSummary();
      const cOk = rC.sumOpen.value === false;
      const rD = runSumDay(dashS, true, '');
      rD.host.maybeSummary();
      const dOk = rD.sumOpen.value === true && DH.getDash().sumDay === dashCases.today;
      check('W3-11.4h: maybeSummary — لا يفتح إن عُرض اليوم، ولا إن أُوقف الملخص، ولا إن كان فارغاً؛ ويفتح ويسجّل اليوم في الحالة العادية', aOk && bOk && cOk && dOk, `A=${aOk} B=${bOk} C=${cOk} D=${dOk}`);
      DH.setDash({ summary: true, sumDay: '' });
    }

    // W3-11.6: أداء التنقل — تخزين مؤقت + ترقيم (PR perf/nav-caching).
    // كل حارس يثبت أن الحساب الثقيل لا يتكرر بلا تغيير بيانات، وأن
    // النتائج مطابقة للقديم.
    // W3-11.6a: alerts() مرتان بلا تغيير ← reconAll مرة واحدة؛ وبعد
    // حفظ ← يُعاد الحساب. وتعديل المستدعي للقائمة المُرجعة لا يفسد
    // التخزين (تُرجع نسخة سطحية).
    {
      let reconCount = 0;
      const fakeRecon = { it: [], bs: [], s: { n: 0, exp: 0, ded: 0 } };
      const reconSaved = globalThis.reconAll;
      globalThis.reconAll = () => { reconCount++; return fakeRecon; };
      globalThis.window.alerts = F11.alerts;
      installAlerts();
      const list1 = window.alerts();
      const list1Json = JSON.stringify(list1);
      const list2 = window.alerts();
      const sameContent = JSON.stringify(list2) === list1Json;
      list1.push({ k: 'mut', s: 'i', t: 'تعديل تجريبي', g: 'emp' });
      const list2b = window.alerts();
      const cacheIntact = JSON.stringify(list2b) === list1Json;
      check('W3-11.6a: alerts() مرتان بلا تغيير ← reconAll مرة واحدة ونفس القائمة، وتعديل المستدعي لا يفسد التخزين', reconCount === 1 && sameContent && cacheIntact, `recon=${reconCount} same=${sameContent} intact=${cacheIntact}`);
      notifySave();
      const list3 = window.alerts();
      check('W3-11.6a2: بعد حفظ (notifySave) ← يُعاد الحساب مرة واحدة وبنفس القائمة', reconCount === 2 && JSON.stringify(list3) === list1Json, `recon=${reconCount}`);
      if (reconSaved === undefined) delete globalThis.reconAll; else globalThis.reconAll = reconSaved;
    }

    // W3-11.6b: تحديثان للوحة بلا تغيير ← moData/series مرة واحدة
    // لكل منهما (مشتركان بين kpis وbars والمخططين)؛ وبعد حفظ ←
    // يُعاد الحساب مرة واحدة.
    {
      let moCount = 0, srCount = 0;
      const origMo = dx11.moData, origSr = dx11.series;
      dx11.moData = (...a) => { moCount++; return origMo.apply(dx11, a); };
      dx11.series = (...a) => { srCount++; return origSr.apply(dx11, a); };
      const k1 = DH.kpis('', 12), b1 = DH.bars(''), c1 = DH.compare('', 12), m1 = DH.monthly('', 12);
      const k2 = DH.kpis('', 12), b2 = DH.bars(''), c2 = DH.compare('', 12), m2 = DH.monthly('', 12);
      const same = JSON.stringify([k1, b1, c1, m1]) === JSON.stringify([k2, b2, c2, m2]);
      check('W3-11.6b: تحديثان للوحة بلا تغيير ← moData/series مرة لكل مجموعة أشهر (12 و6) لا لكل تحديث ونفس النتائج', moCount === 2 && srCount === 2 && same, `mo=${moCount} sr=${srCount} same=${same}`);
      // الحفظ هنا يجب أن يكون دفعة مستقلة: دفعة notifySave في 11.6a
      // قد تكون ما زالت معلَّقة (مهلة التجميع 30ms)، فتُفرَغ أولاً حتى
      // يغيّر هذا الحفظ نسخة البيانات فعلاً ويُبطل التخزين.
      await sleep(60);
      notifySave();
      DH.kpis('', 12);
      check('W3-11.6b2: بعد حفظ ← يُعاد حساب moData/series مرة واحدة', moCount === 4 && srCount === 4, `mo=${moCount} sr=${srCount}`);
      dx11.moData = origMo; dx11.series = origSr;
    }

    // W3-11.6c: EL() — FQ/FNM مرة واحدة وnz مرتان ثابتتان لكل استدعاء
    // (واحدة داخل FQ وواحدة لـ q — لا لكل موظف)، ونفس المرجع بلا
    // تغيير، والترتيب بالمقارن المعاد استخدامه مطابق لـ localeCompare؛
    // وتغيير الفلتر أو نسخة البيانات ← مرجع جديد وإعادة حساب.
    {
      const elSrc = sliceDash(deskHtml11, '/* الأداء (التنقل): مقارنان معاد استخدامهما', '\nconst so=k=>', 'EL');
      const nzSrc = mustFindDash(deskHtml11, /const nz=s=>[^\n]*\n/, 'nz');
      const haySrc = sliceDash(deskHtml11, 'function hay(o){', '\nconst byRecent=', 'hay');
      const byRecentSrc = mustFindDash(deskHtml11, /const byRecent=a=>[^\n]*\n/, 'byRecent');
      const dmySrc = mustFindDash(deskHtml11, /const dmy=s=>[^\n]*\n/, 'dmy/my');
      const hskSrc = mustFindDash(deskHtml11, /const HSK=\[[^\]]+\];/, 'HSK');
      const cfRankSrc = mustFindDash(deskHtml11, /const cfRank=e=>[^\n]*\n/, 'cfRank');
      const fnmSrc = sliceDash(deskHtml11, 'function FNM(){', '\nconst fnTot=', 'FNM');
      const fqSrc = mustFindDash(deskHtml11, /const FQ=\(\)=>\{[^\n]*\n/, 'FQ');
      const counters = { fq: 0, nz: 0, fnm: 0 };
      const elPieces = [
        dmySrc, hskSrc,
        nzSrc.replace('const nz=', 'let nz='),
        haySrc, byRecentSrc, cfRankSrc,
        fnmSrc.replace('function FNM(){', 'let FNM = function(){'),
        fqSrc.replace('const FQ=', 'let FQ='),
        dParts11.xlxf, elSrc,
      ].join('\n');
      const elFactory = new Function('S', 'flt', 'es', 'counters', 'AmanCore',
        'let FNC = null;\n' + elPieces + '\n' +
        'const _nz0 = nz; nz = (s) => { counters.nz++; return _nz0(s); };\n' +
        'const _FQ0 = FQ; FQ = () => { counters.fq++; return _FQ0(); };\n' +
        'const _FNM0 = FNM; FNM = () => { counters.fnm++; return _FNM0(); };\n' +
        'return { EL };');
      let elVer = 0;
      const amanCoreStub = { store: { dataVersion: () => elVer } };
      const winAmanCoreSaved = globalThis.window.AmanCore;
      globalThis.window.AmanCore = amanCoreStub;
      const flt = { c: '', s: '', x: '', k: '', fn: '', q: '' };
      const es = { k: 'name', d: 1 };
      const { EL } = elFactory(dashS, flt, es, counters, amanCoreStub);
      const c0 = { ...counters };
      const r1 = EL();
      const perCall = { fq: counters.fq - c0.fq, nz: counters.nz - c0.nz, fnm: counters.fnm - c0.fnm };
      const expOrder = [...dashS.emps].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar', { numeric: true })).map((e) => e.id);
      const orderOk = JSON.stringify(r1.map((e) => e.id)) === JSON.stringify(expOrder);
      const r2 = EL();
      const sameRef = r1 === r2;
      const perCall2 = { fq: counters.fq - c0.fq, nz: counters.nz - c0.nz };
      check('W3-11.6c: EL() — FQ/FNM مرة واحدة وnz مرتان ثابتتان لكل استدعاء (لا لكل موظف)، ونفس المرجع بلا تغيير، والترتيب مطابق لـ localeCompare', perCall.fq === 1 && perCall.nz === 2 && perCall.fnm === 1 && sameRef && perCall2.fq === 2 && perCall2.nz === 4 && orderOk, `perCall=${JSON.stringify(perCall)} sameRef=${sameRef} perCall2=${JSON.stringify(perCall2)} orderOk=${orderOk}`);
      flt.q = 'اختبار';
      const r3 = EL();
      const qOk = r3 !== r1 && counters.fq - c0.fq === 3;
      elVer = 1;
      const r4 = EL();
      check('W3-11.6c2: EL() — تغيير الفلتر أو نسخة البيانات ← مرجع جديد وإعادة حساب', qOk && r4 !== r3, `qOk=${qOk} r4!==r3=${r4 !== r3}`);
      if (winAmanCoreSaved === undefined) delete globalThis.window.AmanCore; else globalThis.window.AmanCore = winAmanCoreSaved;
    }

    // W3-11.6d: matchReviewState بلا preRecon ← reconAll مرة، ومع
    // preRecon ← لا إعادة حساب، ونفس النتيجة.
    {
      const mrsSrc = sliceDash(deskHtml11, 'function matchReviewState(mo, preRecon){', '\nfunction reviewDecide', 'matchReviewState');
      let reconCount = 0;
      const fakeRecon = { it: [], bs: [], s: { n: 0, exp: 0, ded: 0 } };
      const mrsFactory = new Function('S', 'reconAll', 'amanCore', 'revStore', 'matchConfThreshold', mrsSrc + '\n;return matchReviewState;');
      const mrs = mrsFactory(dashS, () => { reconCount++; return fakeRecon; }, core, () => ({}), () => 0.8);
      const st1 = mrs('2026-11');
      const st2 = mrs('2026-11', fakeRecon);
      check('W3-11.6d: matchReviewState بلا preRecon ← reconAll مرة، ومع preRecon ← لا إعادة حساب ونفس النتيجة', reconCount === 1 && JSON.stringify(st1) === JSON.stringify(st2), `recon=${reconCount}`);
    }
  } finally {
    globalThis.Date = RealDate11;
    restoreDashGlobals();
  }

  // W3-11.2: الرموز — إعادة تأكيد W3-3.5/3.5b + مسح موحد بلا سداسي في
  // SFCs الخمس الجديدة.
  // (موثّق لا يُصلح بلا قرار: PALETTE في dash.js ما زال يحمل #7c3aed
  // البنفسجي القديم، وSpark في DashPage.vue بألوان #0d9488/#8b5cf6 —
  // تغيير أي منها يغيّر الشكل، فتُثبَّت كما هي هنا حتى يلتقط أي تغيير
  // لاحق.)
  const dashSfc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'DashPage.vue'), 'utf8');
  {
    const kcLines = dashSfc.split('\n').filter((l) => l.includes('--kc') && /#[0-9a-fA-F]{6}/.test(l)).length;
    check('W3-11.2a: إعادة تأكيد W3-3.5b — ألوان --kc الموثقة في DashPage.vue = 5', kcLines === expected.dashKcCount, `${kcLines} بدل ${expected.dashKcCount}`);
    check('W3-11.2b: PALETTE في dash.js يبدأ بالبنفسجي القديم #7c3aed (موثّق — خارج النطاق)', DH.PALETTE[0] === '#7c3aed' && DH.PALETTE.length === 8, DH.PALETTE.join(','));
    check('W3-11.2c: ألوان Spark في DashPage.vue كما هي (#0d9488/#8b5cf6 — موثّقة)', dashSfc.includes('color="#0d9488"') && dashSfc.includes('color="#8b5cf6"'));
    const dashHexes = [...new Set([...dashSfc.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0]))];
    const dashAllowed = ['#0d9488', '#34d399', '#7c3aed', '#8b5cf6', '#f59e0b', '#16a34a'];
    check('W3-11.2d: سداسيات DashPage.vue كلها من المجموعة الموثقة (--kc الخمسة + لونا Spark)', dashHexes.length === 6 && dashHexes.every((h) => dashAllowed.includes(h)), dashHexes.join(', '));
    for (const [file, allowed] of [['CarsPage.vue', []], ['SetPage.vue', []], ['FrmPage.vue', []], ['RecPage.vue', []], ['AsstPage.vue', ['#dc2626', '#16a34a', '#d97706', '#0284c7']]]) {
      const sfc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', file), 'utf8');
      const hexes = [...new Set([...sfc.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0]))];
      const bad = hexes.filter((h) => !allowed.includes(h));
      check(`W3-11.2e: لا لون حرفي في ${file} إلا الموثّق`, bad.length === 0, bad.join(', '));
    }
  }

  // W3-11.3: عقد v14 — يختلف عن نمط defs: المفتاح افتراضياً مفتوح.
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-11.3a: عقد v14 (${plat}) — ins_ui_dash افتراضياً مفتوح (!== '0' لا '1' فقط)`, /dash: \{ key: 'ins_ui_dash', defOn: true \}/.test(v13) && /d\.defOn \? val !== '0' : val === '1'/.test(v13));
    check(`W3-11.3b: عقد v14 (${plat}) — amanDashFail يعيد رسم القديم داخل vue-dash + toast`, v13.includes('window.amanDashFail') && v13.includes("document.getElementById('vue-dash')") && v13.includes('تعذر تحميل الشكل الجديد للشاشة الرئيسية'));
    check(`W3-11.3c: عقد v14 (${plat}) — amanSwitchDash يكتب المفتاح ويعيد go('dash')`, v13.includes('window.amanSwitchDash') && /localStorage\.setItem\('ins_ui_dash', v \? '1' : '0'\)/.test(v13));
    check(`W3-11.3d: عقد v14 (${plat}) — بلا حزمة أو بلا mountDash ← الشكل القديم`, /if \(!window\.AmanUI \|\| !AmanUI\.mountDash\) return legacy\.apply\(this, arguments\);/.test(v13));
    check(`W3-11.3e: عقد v14 (${plat}) — زرا التبديل بنصيهما الحرفيين`, v13.includes("bar('الشكل القديم', false)") && v13.includes("bar('جرّب الشكل الجديد (تجريبي)', true)"));
    check(`W3-11.3f: عقد v14 (${plat}) — go() يفكّ التركيب عند مغادرة صفحة Vue`, /if \(!\(window\.amanVuePages/.test(v13) && v13.includes('AmanUI.unmount()'));
    check(`W3-11.3g: التغليف (${plat}) يضم dash في amanVuePages`, /amanVuePages = \[[^\]]*'dash'[^\]]*\]/.test(v13));
    check(`W3-11.3h: dash ليس في defs العامة (عقد v14 مستقل لا نمط defs)`, !/defs = \{[^}]*dash:/.test(v13));
  }
  {
    // سلوك amanVuePageOn('dash') نفسه (الشكل الجديد بعد التطبيق الدائم — كان on()
    // مضمّناً في عقد v14): غائب ← مفتوح، '0' ← مغلق، '1' ← مفتوح، وخطأ التخزين ← مفتوح.
    const v13d = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    const defsSrc = mustFindDash(v13d, /window\.amanVuePageDefs = \{[\s\S]*?\n\};/, 'amanVuePageDefs');
    const onFnSrc = mustFindDash(v13d, /window\.amanVuePageOn = \(v\) => \{[\s\S]*?\n\};/, 'amanVuePageOn');
    const runOn = (ls) => new Function('window', 'localStorage', defsSrc + '\n' + onFnSrc + '\nreturn window.amanVuePageOn("dash");')({}, ls);
    const memLs = (v) => ({ getItem: () => v });
    const throwingLs = { getItem: () => { throw new Error('مغلق'); } };
    check("W3-11.3i: on() — غائب ← مفتوح، '0' ← مغلق، '1' ← مفتوح، وخطأ التخزين ← مفتوح", runOn(memLs(null)) === true && runOn(memLs('0')) === false && runOn(memLs('1')) === true && runOn(throwingLs) === true);
  }
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-11.3j: main.js (${plat}) يستورد DashPage ويصدّر mountDash`, main.includes("import DashPage from './DashPage.vue';") && main.includes("const mountDash = (el) => mountRoot('dash', el);") && main.includes('dash: DashPage') && main.includes("dash: 'amanDashFail'") && main.includes('mountDash,'));
  }

  // W3-11.4: عقد النافذة + sumDay (ثابت).
  {
    const modal = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'DashModal.vue'), 'utf8');
    const modalA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'DashModal.vue'), 'utf8');
    check('W3-11.4a: DashModal.vue متطابق بايتاً بين المنصتين', modal === modalA);
    check('W3-11.4b: الإغلاق بـ Esc (keydown + Escape + emit close + إيقاف الانتشار)', modal.includes("if (e.key === 'Escape')") && modal.includes("emit('close')") && modal.includes('e.stopPropagation()'));
    check('W3-11.4c: لا إغلاق بالضغط خارج الصندوق (15.11.28) — الإغلاق بزر × وEsc فقط', !modal.includes('@mousedown.self') && !modal.includes('@click.self'));
    check('W3-11.4d: التركيز عند الفتح (nextTick + box.focus) وإزالة المستمع عند الإغلاق/الفك', modal.includes('await nextTick()') && modal.includes('box.value.focus()') && modal.includes("window.removeEventListener('keydown', onKey, true)"));
    check('W3-11.4e: دور الحوار (role=dialog + aria-modal + aria-label + tabindex=-1)', modal.includes('role="dialog"') && modal.includes('aria-modal="true"') && modal.includes(':aria-label="title"') && modal.includes('tabindex="-1"'));
    check('W3-11.4f: النافذة Teleport إلى body وتُغلق بزر × (aria-label=إغلاق)', modal.includes('<Teleport to="body">') && modal.includes('aria-label="إغلاق"'));
    const gh = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'GlobalHost.vue'), 'utf8');
    const ghA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'GlobalHost.vue'), 'utf8');
    check('W3-11.4g: GlobalHost.vue متطابق بايتاً بين المنصتين', gh === ghA);
    check('W3-11.4g2: openSummary بلا وسائط (وسيط زر اللوحة true يُتجاهل) وmaybeSummary يفحص summary وsumDay وhasSummary', /host\.openSummary = \(\) =>/.test(gh) && gh.includes('if (!d.summary || d.sumDay === today() || !hasSummary()) return; host.openSummary();'));
    const inst = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'install.js'), 'utf8');
    check('W3-11.4i: install.js يؤجل الملخص 900ms — جاهز ← maybeSummary وإلا wantSummary', inst.includes('host.maybeSummary()') && inst.includes('host.wantSummary = true') && inst.includes('900'));
    check('W3-11.4j: GlobalHost يفرّغ wantSummary بعد الجاهزية (مهلة 200ms ثم maybeSummary)', gh.includes('if (host.wantSummary)') && gh.includes('host.wantSummary = false') && gh.includes('200'));
    // تعقيم sumDay/per/co في prefs.js (حقيقي لا نصي).
    DH.setDash({ sumDay: 'bad', per: 5, co: 'x'.repeat(41) });
    const rej = DH.getDash();
    const rejOk = rej.sumDay === '' && rej.per === 12 && rej.co === '';
    DH.setDash({ sumDay: '2026-11-29', per: 6, co: 'co-test-1' });
    const acc = DH.getDash();
    const accOk = acc.sumDay === '2026-11-29' && acc.per === 6 && acc.co === 'co-test-1';
    DH.setDash({ co: '', per: 12, auto: true, summary: true, sumDay: '' });
    check('W3-11.4k: تعقيم تفضيلات اللوحة — sumDay غير صالح وper خارج {3,6,12} وco الطويل تُرفض، والصالحة تُقبل', rejOk && accOk, JSON.stringify({ rej: { sumDay: rej.sumDay, per: rej.per, co: rej.co }, acc: { sumDay: acc.sumDay, per: acc.per, co: acc.co } }));
    check('W3-11.4l: زر «ملخص اليوم» في DashPage.vue يستدعي host.openSummary(true)', dashSfc.includes('host.openSummary(true)'));
  }

  // W3-11.5: ثوابت DashPage.vue.
  {
    const dashSfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'DashPage.vue'), 'utf8');
    check('W3-11.5a: DashPage.vue متطابق بايتاً بين المنصتين', dashSfc === dashSfcA);
    check('W3-11.5b: السكربت JS عادي <script setup> بلا lang="ts" (خطوة التحقق لا تشترط TS)', dashSfc.includes('<script setup>') && !dashSfc.includes('<script setup lang="ts">'));
    check('W3-11.5c: الصفحة تعرّف refresh للواجهة', dashSfc.includes('defineExpose({ refresh })'));
    const needDash = ['نبض النظام في نظرة واحدة', 'المؤمن عليهم', 'الشركات', 'طلبات قيد المراجعة', 'إجمالي التأمينات الشهرية', 'ملفات تحتاج مراجعة', 'موظف جديد', 'طلب دخول', 'رفع كشف مرتبات', 'تقرير سريع', 'توزيع المشتركين حسب المنشأة', 'الأجور والاشتراكات', 'التنبيهات', 'انتهاء المستندات والتجديدات', 'طلبات بانتظار المراجعة', 'آخر العمليات', 'مساعد أمان — اسأل أو اطلب إجراء', 'مهامي القادمة', 'موقف الشركات', 'ملخص اليوم', 'تحديث تلقائي', 'لا توجد تنبيهات، كل شيء سليم.', 'كل الملفات سليمة ✓', 'إجمالي التأمينات الشهرية — تفصيل', 'فتح القائمة في صفحة الموظفين', 'التقارير المالية', 'لا توجد شركات'];
    const missingDash = needDash.filter((t) => !dashSfc.includes(t));
    check('W3-11.5d: الصفحة تحمل نصوص اللوحة نفسها (تحية/مؤشرات/إجراءات/أقسام/نوافذ/فراغ)', missingDash.length === 0, missingDash.join('، '));
    check('W3-11.5e: الصفحة تستدعي دوال dash.js (kpis/review/distribution/bars/alertList/expirySummary) وتفتح الإجراءات القديمة', dashSfc.includes('DH.kpis(') && dashSfc.includes('DH.review(') && dashSfc.includes('DH.distribution(') && dashSfc.includes('DH.bars(') && dashSfc.includes('DH.alertList(') && dashSfc.includes('DH.expirySummary()') && dashSfc.includes('editE()') && dashSfc.includes('editQ()') && dashSfc.includes('impP()') && dashSfc.includes("nav('fin')"));
    check('W3-11.5f: الصفحة تستخدم DashModal للنافذتين (الإجمالي + المراجعة)', dashSfc.includes('<DashModal :open="totalOpen"') && dashSfc.includes('<DashModal :open="reviewOpen"'));
    check('W3-11.5g: الصفحة تستورد المكونات الستة + DashModal + host', dashSfc.includes("import DashModal from './DashModal.vue';") && dashSfc.includes("import CountUp from './CountUp.vue';") && dashSfc.includes("import Spark from './Spark.vue';") && dashSfc.includes("import TrendChart from './TrendChart.vue';") && dashSfc.includes("import DistChart from './DistChart.vue';") && dashSfc.includes("import CompareChart from './CompareChart.vue';") && dashSfc.includes("import { host } from './core/host.js';"));
  }

  // W3-11.6e/f: ثوابت الترقيم والتخطي (تُقرأ من المصدر مباشرة).
  {
    const recSfc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'RecPage.vue'), 'utf8');
    const recSfcA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'RecPage.vue'), 'utf8');
    check('W3-11.6e: RecPage.vue متطابق بايتاً بين المنصتين', recSfc === recSfcA);
    check('W3-11.6e2: RecPage يمرّر preRecon إلى matchReviewState (reconAll مرة واحدة)', recSfc.includes('matchReviewState(rc.value, detail.value)'));
    check('W3-11.6e3: ترقيم التفاصيل 50/صفحة — التصفية أولاً ثم تحويل الصفحة فقط + أزرار السابق/التالي', recSfc.includes('ITEMS_PER_PAGE = 50') && recSfc.includes('slice((detPage.value - 1) * ITEMS_PER_PAGE, detPage.value * ITEMS_PER_PAGE)') && recSfc.includes('صفحة {{ num(detPage) }} من {{ num(detPages) }}') && recSfc.includes('v-for="(r, idx) in shownRows"'));
    check('W3-11.6e4: الطباعة تعرض كل الصفوف (shownRows + __recPrintAll)', recSfc.includes('window.__recPrintAll') && recSfc.includes('rows.value : pageRows.value'));
    check("W3-11.6e5: empsList كسول ومخزّن حسب نسخة البيانات وبمقارن معاد استخدامه", recSfc.includes('_empsListCache') && recSfc.includes('dataVersion()') && recSfc.includes("new Intl.Collator('ar')"));
    check('W3-11.6f: DashPage يتخطى التحديث الدوري عند عدم تغيّر نسخة البيانات', dashSfc.includes('lastSeenVer') && dashSfc.includes('dataVersion() !== lastSeenVer'));
    const idxD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
    const idxA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
    check('W3-11.6f2: index.html — طباعة المطابقة الكاملة (async prt + __recPrintAll) في المنصتين', idxD.includes('async function prt()') && idxD.includes('window.__recPrintAll=1') && idxA.includes('async function prt()') && idxA.includes('window.__recPrintAll=1'));
    check('W3-11.6f3: index.html — EL مخزّن (ELC) ويُبطَل في stamp، وfe() يؤجل البحث النصي', idxD.includes('let ELC=null') && idxD.includes('FNC=null;ELC=null') && idxD.includes('_feT=setTimeout(rows,200)') && idxA.includes('let ELC=null') && idxA.includes('FNC=null;ELC=null'));
    const v9 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v9.js'), 'utf8');
    const v9A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v9.js'), 'utf8');
    check('W3-11.6f4: aman-v9.js متطابق بايتاً ومذكرة الرقم القومي موجودة', v9 === v9A && v9.includes('_nidMemo') && v9.includes('const _nidRaw=function(raw)'));
    const storeSrc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'store.js'), 'utf8');
    check('W3-11.6f5: store يجمع الحفظات في إصدار واحد لكن dataVersion() تحسب الدفعة المعلَّقة فوراً',
      /export const dataVersion = \(\) => ver \+ \(timer \? 1 : 0\);/.test(storeSrc) &&
      /timer = setTimeout\(\(\) => \{ timer = 0; ver\+\+; bus\.emit\(ver\); \}, 30\)/.test(storeSrc));
  }
}

// ================= W3-12: مربع بحث الموظفين في FrmPage.vue =================
console.log('\n— W3-12: مربع بحث الموظفين في شاشة الاستمارات —');
{
  // W3-12.1: nz وhay مستخرجان حرفياً من index.html المنصتين (المُطبِّع
  // نفسه الذي يستخدمه مربع البحث القديم في PR 33 والصفحة الجديدة).
  const deskHtml12 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const andrHtml12 = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  const mustFind12 = (src, re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`تعذّر استخراج ${what} من index.html — تغيّر شكل الكود؟`);
    return m[0];
  };
  const nzSrcD = mustFind12(deskHtml12, /const nz=s=>[^;]+;/, 'nz');
  const nzSrcA = mustFind12(andrHtml12, /const nz=s=>[^;]+;/, 'nz');
  const haySrcD = mustFind12(deskHtml12, /function hay\(o\)\{[\s\S]*?return nz\(p\.join\(' '\)\)\}/, 'hay');
  const haySrcA = mustFind12(andrHtml12, /function hay\(o\)\{[\s\S]*?return nz\(p\.join\(' '\)\)\}/, 'hay');
  const hskSrcD = mustFind12(deskHtml12, /const HSK=\[[^\]]*\];/, 'HSK');
  const hskSrcA = mustFind12(andrHtml12, /const HSK=\[[^\]]*\];/, 'HSK');
  const dmySrcD = mustFind12(deskHtml12, /const dmy=s=>\{[^\n]*\n/, 'dmy');
  const dmySrcA = mustFind12(andrHtml12, /const dmy=s=>\{[^\n]*\n/, 'dmy');
  check('W3-12.1a: nz وhay وHSK وdmy مستخرجة متطابقة بين المنصتين', nzSrcD === nzSrcA && haySrcD === haySrcA && hskSrcD === hskSrcA && dmySrcD === dmySrcA);
  // سياق تشغيل: cn من شركات الحالات، وdmy كما في القديم.
  const frmCases12 = cases.frm;
  const searchCtx = { cn: (id) => (frmCases12.companies.find((c) => c.id === id) || {}).name || '' };
  vm.createContext(searchCtx);
  vm.runInContext([nzSrcD, hskSrcD, dmySrcD, haySrcD].join('\n'), searchCtx);
  const nz12 = vm.runInContext('nz', searchCtx);
  const hay12 = vm.runInContext('hay', searchCtx);
  // مرشح الصفحة كما في FrmPage.vue حرفياً: النص في FS.empQ، والمختار
  // الحالي وFS.emp يبقيان ظاهرين دائماً.
  const fmatch = (e, qRaw, cur, sel) => {
    const q = nz12(qRaw || '');
    if (!q) return true;
    return e.id === cur || e.id === sel || hay12(e).includes(q);
  };
  const ids = (qRaw, cur = '', sel = '') => frmCases12.emps.filter((e) => fmatch(e, qRaw, cur, sel)).map((e) => e.id).join(',');
  check('W3-12.1b: بلا نص — كل الموظفين ظاهرون', ids('') === 'e1,e2');
  check('W3-12.1c: بالاسم «محمد» — الأول فقط', ids('محمد') === 'e1');
  check('W3-12.1d: توحيد الهمزة — «احمد» بلا همزة يطابق «أحمد»', ids('احمد') === 'e1');
  check('W3-12.1e: بالشركة «النيل» — الاثنان (اسم الشركة في نص البحث)', ids('النيل') === 'e1,e2');
  check('W3-12.1f: بالرقم التأميني «123456789» — الأول فقط', ids('123456789') === 'e1');
  check('W3-12.1g: بالرقم القومي «29901011234567» — الأول فقط', ids('29901011234567') === 'e1');
  check('W3-12.1h: أرقام مشرقية «٢٩٩٠» — الأول فقط (توحيد الأرقام)', ids('٢٩٩٠') === 'e1');
  check('W3-12.1i: بالوظيفة «سكرتيرة» — الثانية فقط', ids('سكرتيرة') === 'e2');
  check('W3-12.1j: بالحالة «مستقيل» — الثانية فقط', ids('مستقيل') === 'e2');
  check('W3-12.1k: بلا مطابقة «zzz» — لا أحد', ids('zzz') === '');
  check('W3-12.1l: المختار الحالي يبقى ظاهراً رغم عدم المطابقة (بحث «سارة» والسياق e1)', ids('سارة', 'e1', 'e1') === 'e1,e2');
  check('W3-12.1m: المحدد FS.emp يبقى ظاهراً رغم عدم المطابقة (بحث «سارة» وFS.emp=e1)', ids('سارة', '', 'e1') === 'e1,e2');

  // W3-12.2: بنية FrmPage.vue — المربع كما في القديم حرفياً.
  const sfcD12 = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'FrmPage.vue'), 'utf8');
  const sfcA12 = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'FrmPage.vue'), 'utf8');
  check('W3-12.2a: FrmPage.vue متطابق بايتاً بين المنصتين', sfcD12 === sfcA12);
  const labelIdx = sfcD12.indexOf('<label class="mut">الموظف</label>');
  const inputIdx = sfcD12.indexOf('placeholder="ابحث بالاسم أو الكود أو الشركة…"');
  const selectIdx = sfcD12.indexOf('<select id="empSel"');
  check('W3-12.2b: مربع البحث فوق القائمة مباشرة بنص القديم نفسه (بعد تسمية «الموظف» وقبل <select>)', labelIdx >= 0 && inputIdx > labelIdx && selectIdx > inputIdx);
  check('W3-12.2c: القائمة معرّفة id="empSel" وقيمتها من empSelVal', sfcD12.includes('<select id="empSel" :value="empSelVal"'));
  check('W3-12.2d: الخيارات من القائمة المصفّاة empsFiltered لا من emps الكاملة', sfcD12.includes('v-for="e in empsFiltered"') && !/v-for="e in emps"/.test(sfcD12));
  check('W3-12.2e: خيار «موظف جديد» غير مصفّى (v-if على الاستمارة فقط) و«لا يوجد موظفون» محفوظ', sfcD12.includes('<option v-if="fk === \'entry\'" value="new">') && sfcD12.includes('<option v-if="!emps.length">لا يوجد موظفون</option>'));
  check('W3-12.2f: رسالة «لا يوجد موظف مطابق للبحث» بعد القائمة وتظهر عند empNoRes', sfcD12.indexOf('لا يوجد موظف مطابق للبحث') > selectIdx && sfcD12.includes('v-if="empNoRes"'));
  check('W3-12.2g: المُصفّاة empsFiltered بنفس مساواة القديم (nz على FS.empQ، وhay، والمختار الحالي وFS.emp مستثنيان)', sfcD12.includes('nz(empQ.value') && sfcD12.includes('hay(e).includes(q)') && sfcD12.includes('e.id === cur') && sfcD12.includes('e.id === sel'));
  check('W3-12.2h: الإدخال يحدّث FS.empQ ويعيد الرسم (onEmpQ)', sfcD12.includes('@input="onEmpQ($event.target.value)"') && sfcD12.includes('FS.empQ = v'));
  check('W3-12.2i: التبديل بين الاستمارتين يصفّر FS.empQ قبل fsel (switchForm)', sfcD12.includes('@click="switchForm(k)"') && sfcD12.includes("FS.empQ = ''") && sfcD12.includes("A.fsel('form', k)"));
  check('W3-12.2j: الصفحة توثّق مربع البحث (PR 33) بنفس سلوك القديم', sfcD12.includes('PR 33') && sfcD12.includes('FS.empQ'));

  // W3-12.3: قائمة المطابقة الظاهرة في الشاشة القديمة — بلا اختيار تلقائي.
  const fempMaxSrcD = mustFind12(deskHtml12, /const FEMP_MAX=\d+;/, 'FEMP_MAX');
  const fempMaxSrcA = mustFind12(andrHtml12, /const FEMP_MAX=\d+;/, 'FEMP_MAX');
  const fempListSrcD = mustFind12(deskHtml12, /function fempList\(\)\{[^\n]*\n/, 'fempList');
  const fempListSrcA = mustFind12(andrHtml12, /function fempList\(\)\{[^\n]*\n/, 'fempList');
  const fempSugSrcD = mustFind12(deskHtml12, /function fempSugHtml\(\)\{[^\n]*\n/, 'fempSugHtml');
  const fempSugSrcA = mustFind12(andrHtml12, /function fempSugHtml\(\)\{[^\n]*\n/, 'fempSugHtml');
  const fempQSrcD = mustFind12(deskHtml12, /function fempQ\(q\)\{[^\n]*\n/, 'fempQ');
  const fempQSrcA = mustFind12(andrHtml12, /function fempQ\(q\)\{[^\n]*\n/, 'fempQ');
  check('W3-12.3a: FEMP_MAX وfempList وfempSugHtml وfempQ مستخرجة متطابقة بين المنصتين', fempMaxSrcD === fempMaxSrcA && fempListSrcD === fempListSrcA && fempSugSrcD === fempSugSrcA && fempQSrcD === fempQSrcA);
  // سياق تشغيل fempList/fempSugHtml حرفياً: 12 موظفاً كلهم يطابقون «اختبار».
  const sugCtx = { cn: (id) => (frmCases12.companies.find((c) => c.id === id) || {}).name || '', esc: (x) => String(x ?? '') };
  vm.createContext(sugCtx);
  vm.runInContext([nzSrcD, hskSrcD, dmySrcD, haySrcD, fempMaxSrcD, fempListSrcD, fempSugSrcD].join('\n'), sugCtx);
  const manyEmps = Array.from({ length: 12 }, (_, i) => ({ id: 't' + (i + 1), name: 'موظف اختبار ' + (i + 1), cid: 'c1', code: 'C' + (i + 1), insno: '', nid: '', job: '', status: 'active' }));
  sugCtx.FS = { empQ: '', form: 'entry', empSug: 0 };
  sugCtx.S = { emps: [...frmCases12.emps, ...manyEmps] };
  const fempList12 = vm.runInContext('fempList', sugCtx);
  const fempSugHtml12 = vm.runInContext('fempSugHtml', sugCtx);
  const sugIds = (q) => { sugCtx.FS.empQ = q; return fempList12().map((e) => e.id).join(','); };
  check('W3-12.3b: بلا نص — القائمة فارغة (لا تظهر قبل الكتابة)', sugIds('') === '' && fempSugHtml12() === '');
  check('W3-12.3c: «محمد» — تطابق واحد فقط (الأول)', sugIds('محمد') === 'e1');
  check('W3-12.3d: «اختبار» — القائمة تُقصّ عند 8 رغم 12 مطابِقاً', sugIds('اختبار').split(',').length === 8);
  check('W3-12.3e: «zzz» — بلا مطابقين', sugIds('zzz') === '');
  const sugHtml = (q, form) => { sugCtx.FS.empQ = q; sugCtx.FS.form = form; return fempSugHtml12(); };
  const hMoh = sugHtml('محمد', 'entry');
  check('W3-12.3f: عنصر الاقتراح يعرض الاسم + الشركة + الكود', hMoh.includes('محمد أحمد علي حسن') && hMoh.includes('شركة النيل للمقاولات'));
  check('W3-12.3g: «موظف جديد» أول القائمة في استمارة الدخول فقط', hMoh.includes('موظف جديد') && !sugHtml('محمد', 'exit').includes('موظف جديد'));
  check('W3-12.3h: بلا مطابقين في الدخول — القائمة «موظف جديد» فقط', (sugHtml('zzz', 'entry').match(/class=gi/g) || []).length === 1);
  check('W3-12.3i: الضغط يستدعي fempPick بالمعرّف (بلا اختيار تلقائي في fempQ)', hMoh.includes("onclick=fempPick('e1')") && !/FS\.emp\s*=/.test(fempQSrcD));
  check('W3-12.3j: القالب: المربع id=empQ مع onkeydown، والقائمة #empSug بينه وبين القائمة', deskHtml12.includes("id=empQ placeholder='ابحث بالاسم أو الكود أو الشركة…'") && deskHtml12.includes('onkeydown=fempKey(event)') && deskHtml12.indexOf('<div id=empSug') > deskHtml12.indexOf('id=empQ') && deskHtml12.indexOf('<div id=empSug') < deskHtml12.indexOf('<select id=empSel'));
  const fempPickSrcD = mustFind12(deskHtml12, /function fempPick\(id\)\{[^\n]*\n/, 'fempPick');
  const fempKeySrcD = mustFind12(deskHtml12, /function fempKey\(e\)\{[^\n]*\n/, 'fempKey');
  check('W3-12.3k: fempPick يحدّث FS.emp ويعيد العرض ويعيد التركيز ومكان المؤشر للمربع', fempPickSrcD.includes('FS.emp=id') && fempPickSrcD.includes("go('frm')") && fempPickSrcD.includes("getElementById('empQ')") && fempPickSrcD.includes('setSelectionRange'));
  check('W3-12.3l: Enter يختار أول تطابق، وEsc يغلق القائمة بلا مسح النص', fempKeySrcD.includes("fempList()") && fempKeySrcD.includes('fempPick(m[0].id)') && fempKeySrcD.includes('FS.empSug=0') && fempKeySrcD.includes('fempSugShow()'));
  check('W3-12.3m: FS.empSug يبدأ 0 ويُصفَّر عند التبديل بين الاستمارتين وعند اختيار موظف', deskHtml12.includes("empQ:'',empSug:0") && deskHtml12.includes("FS.empSug=0;nv('frm')") && deskHtml12.includes("if(k=='emp')FS.empSug=0"));
  check('W3-12.3n: fempQ يعيد بناء خيارات القائمة من S.emps عبر fempMatch (بلا خيارات قديمة بعد المسح)', fempQSrcD.includes('s.innerHTML') && fempQSrcD.includes('fempMatch(e,E.id)') && fempQSrcD.includes('s.value=cur||E.id') && !/for\(const o of s\.options\)/.test(fempQSrcD));

  // W3-12.4: قائمة المطابقة الظاهرة في FrmPage.vue — نفس السلوك.
  check('W3-12.4a: empMatches بنفس مطابقة القديم (nz/hay) ومقصوصة عند 8', sfcD12.includes('nz(empQ.value') && sfcD12.includes('hay(e).includes(q)') && sfcD12.includes('.slice(0, 8)'));
  check('W3-12.4b: القائمة تحت المربع (class=gr) وتظهر عند الكتابة (sugOpen)', sfcD12.indexOf('class="gr"') > sfcD12.indexOf('placeholder="ابحث بالاسم أو الكود أو الشركة…"') && sfcD12.includes("v-if=\"sugOpen && (empMatches.length || fk === 'entry')\""));
  check('W3-12.4c: «موظف جديد» أول القائمة في الدخول، والمطابقون من empMatches (الاسم + الشركة + الكود)', sfcD12.includes("<button v-if=\"fk === 'entry'\" type=\"button\" class=\"gi\" @click=\"pickEmp('new')\">") && sfcD12.includes('v-for="e in empMatches"') && sfcD12.includes('@click="pickEmp(e.id)"') && sfcD12.includes("{{ e.name }}") && sfcD12.includes("{{ compName(e.cid) }}"));
  check('W3-12.4d: pickEmp يحدّث FS.emp ويغلق القائمة ويعيد التركيز للمربع', sfcD12.includes('FS.emp = id') && sfcD12.includes('sugOpen.value = false') && sfcD12.includes('nextTick') && sfcD12.includes('empSearchInput.value'));
  check('W3-12.4e: Enter يختار أول تطابق وEsc يغلق القائمة', sfcD12.includes('@keydown.enter="onEmpEnter"') && sfcD12.includes('@keydown.esc="onEmpEsc"') && sfcD12.includes('pickEmp(m[0].id)'));
  check('W3-12.4f: onEmpQ تفتح القائمة مع الكتابة ولا تختار تلقائياً (لا pickEmp فيها)', /const onEmpQ = \(v\) => \{[\s\S]*?\n\};/.test(sfcD12) && !/pickEmp/.test(sfcD12.match(/const onEmpQ = \(v\) => \{[\s\S]*?\n\};/)[0]) && sfcD12.includes('sugOpen.value = !!'));
  check('W3-12.4g: التبديل بين الاستمارتين يغلق القائمة', (sfcD12.match(/sugOpen\.value = false/g) || []).length >= 3);
}

// ================= W3-13: التنقل بالأسهم + اختصارات مخصصة (PR-B) =================
console.log('\n— W3-13: التنقل بالأسهم بين خلايا الجداول + اختصارات يختارها المستخدم —');
{
  // W3-13.1: منطق nextCell الخالص — LTR وRTL والحافات وEnter.
  const P = { rows: 4, cols: 10, row: 1, col: 2 };
  const eq = (a, b) => !!a && !!b && a.row === b.row && a.col === b.col;
  check('W3-13.1a: LTR — يمين/يسار/أعلى/أسفل في نفس الصف/العمود', eq(nextCell(P, 'ArrowRight', false), { row: 1, col: 3 }) && eq(nextCell(P, 'ArrowLeft', false), { row: 1, col: 1 }) && eq(nextCell(P, 'ArrowUp', false), { row: 0, col: 2 }) && eq(nextCell(P, 'ArrowDown', false), { row: 2, col: 2 }));
  check('W3-13.1b: RTL — اليمين للعمود السابق والأيسر للتالي (معكوس DOM)', eq(nextCell(P, 'ArrowRight', true), { row: 1, col: 1 }) && eq(nextCell(P, 'ArrowLeft', true), { row: 1, col: 3 }) && eq(nextCell(P, 'ArrowDown', true), { row: 2, col: 2 }) && eq(nextCell(P, 'ArrowUp', true), { row: 0, col: 2 }));
  check('W3-13.1c: Enter ينزل للصف التالي في نفس العمود', eq(nextCell(P, 'Enter', true), { row: 2, col: 2 }));
  check('W3-13.1d: الحافات — بلا التفاف (أعلى الصف 0، يمين العمود 0 في RTL، أسفل آخر صف، يسار آخر عمود في RTL)', nextCell({ rows: 4, cols: 10, row: 0, col: 2 }, 'ArrowUp', true) === null && nextCell({ rows: 4, cols: 10, row: 1, col: 0 }, 'ArrowRight', true) === null && nextCell({ rows: 4, cols: 10, row: 3, col: 2 }, 'ArrowDown', true) === null && nextCell({ rows: 4, cols: 10, row: 1, col: 9 }, 'ArrowLeft', true) === null && nextCell({ rows: 4, cols: 10, row: 3, col: 2 }, 'Enter', true) === null);
  check('W3-13.1e: مفتاح غير مدعوم ← null، والمفاتيح المدعومة خمسة', nextCell(P, 'Tab', true) === null && nextCell(P, 'Escape', false) === null && GRID_KEYS.length === 5 && GRID_KEYS.includes('Enter'));

  // W3-13.2: تحليل الاختصارات وتنسيقها والتعارضات.
  check('W3-13.2a: parseCombo يقبل Ctrl/Alt مع حرف/رقم/F، ويرفض بلا معدِّل وMeta والمنفرد', JSON.stringify(parseCombo('Ctrl+Shift+KeyN')) === JSON.stringify({ ctrl: true, shift: true, alt: false, code: 'KeyN' }) && parseCombo('Ctrl + Shift + N').code === 'KeyN' && parseCombo('Alt+F2').code === 'F2' && parseCombo('Ctrl+Digit1').code === 'Digit1' && parseCombo('KeyN') === null && parseCombo('Ctrl+Meta+KeyN') === null && parseCombo('Ctrl+Enter') === null && parseCombo('Ctrl+F1') === null && parseCombo('Ctrl+F5') !== null);
  check('W3-13.2b: comboKey ثابت الترتيب وformatCombo عربي العرض', comboKey(parseCombo('Shift+Ctrl+KeyN')) === 'Ctrl+Shift+KeyN' && formatCombo('Ctrl+Shift+KeyN') === 'Ctrl + Shift + N' && formatCombo('Alt+F2') === 'Alt + F2');
  check('W3-13.2c: المحجوز — متصفح/نظام (W/T/N/R/P/F/A/C/V/X/Z) ومدمج (S/K/L وShift+Q وAlt+T/B وF5/F11)', ['Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+KeyR', 'Ctrl+KeyP', 'Ctrl+KeyF', 'Ctrl+KeyS', 'Ctrl+KeyK', 'Ctrl+KeyL', 'Ctrl+Shift+KeyQ', 'Alt+KeyT', 'Alt+KeyB', 'F5', 'F11'].every((k) => isReserved(k)) && !isReserved('Ctrl+Shift+KeyN') && !isReserved('Alt+KeyN'));
  check('W3-13.2d: validateBinding — الصالح null، والمحجوز والمكرر وغير المعروف لهم رسائل', validateBinding({ combo: 'Ctrl+Shift+KeyN', action: 'new:emp' }, []) === null && /محجوز/.test(validateBinding({ combo: 'Ctrl+KeyK', action: 'new:emp' }, []) || '') && /مربوط/.test(validateBinding({ combo: 'Ctrl+Shift+KeyN', action: 'go:emp' }, [{ combo: 'Ctrl+Shift+KeyN', action: 'new:emp' }]) || '') && /غير معروف/.test(validateBinding({ combo: 'Ctrl+Shift+KeyN', action: 'nope' }, []) || ''));
  check('W3-13.2e: sanitizeBindings — يوحّد الصيغة، ويسقط المحجوز والمكرر وغير المعروف، ويقصّ عند الحد', (() => { const s = sanitizeBindings([{ combo: 'Shift+Ctrl+KeyN', action: 'new:emp' }, { combo: 'Ctrl+KeyK', action: 'go:emp' }, { combo: 'Ctrl+Shift+KeyN', action: 'go:emp' }, { combo: 'Ctrl+Shift+KeyM', action: 'nope' }, ...Array.from({ length: 26 }, (_, i) => ({ combo: 'Ctrl+Shift+Key' + String.fromCharCode(65 + i), action: 'go:emp' })), ...Array.from({ length: 14 }, (_, i) => ({ combo: 'Alt+Key' + String.fromCharCode(65 + i), action: 'go:emp' }))]); return s.length === MAX_CUSTOM && s[0].combo === 'Ctrl+Shift+KeyN'; })());
  check('W3-13.2f: سجل الإجراءات — تنقّل لكل الصفحات + جديد/رفع/تقرير سريع/بحث/مظهر (20 إجراءً)', CUSTOM_ACTIONS.length === 20 && ['go:dash', 'go:emp', 'go:comp', 'go:req', 'go:rec', 'go:fin', 'go:log', 'go:set', 'go:frm', 'go:cars', 'go:asst', 'new:emp', 'new:comp', 'new:req', 'new:asst', 'new:cars', 'upload:pay', 'quick:fin', 'search:quick', 'theme:toggle'].every((id) => CUSTOM_ACTIONS.some((a) => a.id === id)));

  // W3-13.3: ذهاب وعودة التخزين في مفتاح مستقل ins_shortcuts (تخزين وهمي في node).
  {
    const mem = new Map();
    globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
    try {
      check('W3-13.3a: المفتاح ins_shortcuts مستقل عن ins_ui_prefs والافتراضي فارغ', SHORTCUTS_KEY === 'ins_shortcuts' && SHORTCUTS_KEY !== 'ins_ui_prefs' && loadCustomShortcuts().length === 0);
      const r1 = addBinding('Ctrl+Shift+KeyN', 'new:emp');
      check('W3-13.3b: addBinding يحفظ ويعيد القائمة (والقراءة تعيدها)', r1.ok === true && loadCustomShortcuts().length === 1 && JSON.parse(mem.get(SHORTCUTS_KEY))[0].action === 'new:emp', mem.get(SHORTCUTS_KEY));
      const r2 = addBinding('Ctrl+Shift+KeyN', 'go:emp');
      check('W3-13.3c: تكرار الاختصار يُرفض ولا يغيّر التخزين', r2.ok === false && loadCustomShortcuts().length === 1);
      check('W3-13.3d: removeBinding يحذف، وresetCustomShortcuts يعيد الافتراضي الفارغ', removeBinding('Ctrl+Shift+KeyN').length === 0 && resetCustomShortcuts().length === 0 && mem.get(SHORTCUTS_KEY) === '[]');
      const r3 = saveCustomShortcuts([{ combo: 'Ctrl+KeyK', action: 'go:emp' }, { combo: 'Alt+KeyQ', action: 'go:rec' }]);
      check('W3-13.3e: saveCustomShortcuts يعقّم عند الكتابة (المحجوز يُسقط والصالح يبقى)', r3.length === 1 && r3[0].combo === 'Alt+KeyQ');
      resetCustomShortcuts();
    } finally { delete globalThis.localStorage; }
  }

  // W3-13.4: التوصيل الثابت — المنصتان والتثبيت والإعدادات والجداول.
  for (const plat of ['desktop', 'android']) {
    const gridD = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'gridnav.js'), 'utf8');
    const custD = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'custom-shortcuts.js'), 'utf8');
    const inst = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'install.js'), 'utf8');
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    const recSfc = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'RecPage.vue'), 'utf8');
    const setSfc = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'SetPage.vue'), 'utf8');
    const extraSfc = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'SettingsExtra.vue'), 'utf8');
    const helpSfc = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'ShortcutsHelp.vue'), 'utf8');
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W3-13.4a: gridnav.js (${plat}) — مستمع واحد + روفينج + RTL + Enter ينزل`, gridD.includes("document.addEventListener('keydown', onGridKey)") && gridD.includes('applyRoving') && gridD.includes('rtl') && gridD.includes("key === 'Enter'"));
    check(`W3-13.4b: custom-shortcuts.js (${plat}) — مفتاح ins_shortcuts + التقاط قبل المدمج + بلا عمل أثناء الكتابة`, custD.includes("SHORTCUTS_KEY = 'ins_shortcuts'") && custD.includes("document.addEventListener('keydown', onCustomKey, true)") && custD.includes('typing(e.target)'));
    check(`W3-13.4c: install.js (${plat}) يثبّت الاثنين بعد المدمج`, inst.includes("import { installGridNav } from './gridnav.js';") && inst.includes("import { installCustomShortcuts } from './custom-shortcuts.js';") && inst.includes("safe('gridnav', installGridNav)") && inst.includes("safe('custom-shortcuts', installCustomShortcuts)"));
    check(`W3-13.4d: main.js (${plat}) يصدّر gridnav وcustomShortcuts في AmanCore`, main.includes("import * as gridnav from './core/gridnav.js';") && main.includes("import * as customShortcuts from './core/custom-shortcuts.js';") && main.includes('gridnav, customShortcuts,'));
    check(`W3-13.4e: RecPage.vue (${plat}) — جدولا rec شبكيان (قائمة الكشوف + التفاصيل)`, (recSfc.match(/<table data-gridnav tabindex="0">/g) || []).length === 2);
    check(`W3-13.4f: بطاقة الاختصارات مرة واحدة فقط — في SettingsExtra.vue لا في SetPage.vue (${plat})`, !setSfc.includes("import ShortcutsSettings from './ShortcutsSettings.vue';") && (setSfc.match(/<SettingsExtra part="shortcuts" \/>/g) || []).length === 1 && extraSfc.includes("import ShortcutsSettings from './ShortcutsSettings.vue';") && extraSfc.includes('<ShortcutsSettings v-if="show(\'shortcuts\')" />'));
    check(`W3-13.4g: ShortcutsHelp.vue (${plat}) — يعرض الربطات المخصصة مع المدمجة`, helpSfc.includes('listCustomShortcuts') && helpSfc.includes('formatCombo') && helpSfc.includes('(مخصص)'));
    check(`W3-13.4h: index.html (${plat}) — جداول rec (تفاصيل + قائمة كشوف) وemp وreq وfin وlog وcompTable شبكية`, (html.match(/<table data-gridnav tabindex=0>/g) || []).length === 7);
    const dataSfc = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v15-data.js'), 'utf8');
    check(`W3-13.4l: زر «فتح نافذة التحديثات» في بطاقة التدرج بشاشة البيانات والنسخ لا في الإعدادات (${plat})`, dataSfc.includes('فتح نافذة التحديثات') && dataSfc.includes('updOpen') && dataSfc.includes('window.amanUpdate.open') && !setSfc.includes('فتح نافذة التحديثات'));
    check(`W3-13.4m: زر «فحص التحديثات الآن» بديل أندرويد في بطاقة التدرج عند غياب open ووجود check (${plat})`, dataSfc.includes('فحص التحديثات الآن') && dataSfc.includes('updCheck') && dataSfc.includes('window.amanUpdate.check'));
    check(`W3-13.4o: زر المساعد العائم قابل للسحب — مؤشرات اللمس/الفأرة + حفظ الموضع (${plat})`, html.includes('ins_chatfab_pos') && html.includes("addEventListener('pointerdown'") && html.includes("addEventListener('pointermove'") && html.includes('setPointerCapture') && html.includes('#chatfab.drag'));
    check(`W3-13.4p: زر المساعد يُخفى عند فتح الدرج ولا يغطي بنوده (${plat})`, html.includes('body.sbo #chatfab{opacity:0;pointer-events:none}'));
    const stripZ = (html.match(/body::before\{[^}]*z-index:(\d+)/) || [])[1];
    const asideZ = (html.match(/aside\{[^}]*z-index:(\d+)/) || [])[1];
    check(`W3-13.4q: شريط حالة النظام فوق المحتوى وتحت الدرج فلا يغطي اللوجو (${plat})`, stripZ && asideZ && +stripZ < +asideZ && +stripZ >= 20, `strip=${stripZ} aside=${asideZ}`);
    check(`W3-13.4r: رأس الدرج يراعي حافة شاشة النظام فلا يُقص اللوجو (${plat})`, html.includes('padding:calc(env(safe-area-inset-top,0px) + 18px) 16px 18px'));
  }
  {
    const gridD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'gridnav.js'), 'utf8');
    const gridA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'gridnav.js'), 'utf8');
    const custD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'custom-shortcuts.js'), 'utf8');
    const custA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'custom-shortcuts.js'), 'utf8');
    const ssD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'ShortcutsSettings.vue'), 'utf8');
    const ssA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'ShortcutsSettings.vue'), 'utf8');
    check('W3-13.4i: الملفات الجديدة متطابقة بايتاً بين المنصتين (gridnav + custom-shortcuts + ShortcutsSettings)', gridD === gridA && custD === custA && ssD === ssA);
    const empSfc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'EmpPage.vue'), 'utf8');
    check('W3-13.4j: EmpPage.vue — جدول DataTable مغلف بديف شبكي (PrimeVue يسقط السمات على المكوّن نفسه)', /data-gridnav tabindex="0">/.test(empSfc) && !empSfc.includes('<DataTable data-gridnav'));
    check('W3-13.4k: ShortcutsSettings.vue — التقاط + حفظ + حذف فردي + إعادة تعيين الكل', ssD.includes('startCap') && ssD.includes('addBinding') && ssD.includes('removeBinding') && ssD.includes('resetCustomShortcuts') && ssD.includes('إعادة تعيين الكل'));
    const updA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-update-android.js'), 'utf8');
    check('W3-13.4n: محدّث الأندرويد يعرّف check بلا open ويعرض البانر عند الفحص اليدوي في الحالتين', updA.includes('window.amanUpdate = { check') && !updA.includes('open:') && updA.includes('else if (manual) show(r, true)'));
  }

  // W3-13.5: التنقل بالأسهم وEnter بين حقول النماذج (formnav) + إصلاح أغلفة DataTable.
  {
    const P = { n: 12, i: 5 };
    check('W3-13.5a: nextField الخالص — أسفل/Enter للتالي وأعلى للسابق', nextField(P.n, P.i, 'ArrowDown', true) === 6 && nextField(P.n, P.i, 'Enter', true) === 6 && nextField(P.n, P.i, 'ArrowUp', true) === 4);
    check('W3-13.5b: nextField — يمين/يسار معكوسان في RTL', nextField(P.n, P.i, 'ArrowRight', true) === 4 && nextField(P.n, P.i, 'ArrowLeft', true) === 6 && nextField(P.n, P.i, 'ArrowRight', false) === 6 && nextField(P.n, P.i, 'ArrowLeft', false) === 4);
    check('W3-13.5c: nextField — الحافات بلا التفاف (أعلى الأول وأسفل/Enter الأخير) ومفتاح غير مدعوم ← null', nextField(P.n, 0, 'ArrowUp', true) === null && nextField(P.n, 11, 'ArrowDown', true) === null && nextField(P.n, 11, 'Enter', true) === null && nextField(P.n, 11, 'ArrowLeft', true) === null && nextField(P.n, 0, 'ArrowRight', true) === null && nextField(P.n, P.i, 'Tab', true) === null && FORM_KEYS.length === 5 && FORM_KEYS.includes('Enter'));
    const formD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'formnav.js'), 'utf8');
    const formA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'formnav.js'), 'utf8');
    check('W3-13.5d: formnav.js — التقاط قبل معالج Enter القديم + حارس قائمة الإكمال + منع الإرسال عند آخر حقل', formD.includes("document.addEventListener('keydown', onFormKey, true)") && formD.includes("form.querySelector('.ef-sg')") && formD.includes('stopPropagation') && formD.includes('isNavField'));
    check('W3-13.5e: formnav.js متطابق بايتاً بين المنصتين', formD === formA);
    const instD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'install.js'), 'utf8');
    const instA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'core', 'install.js'), 'utf8');
    const mainD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'main.js'), 'utf8');
    const mainA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'main.js'), 'utf8');
    check('W3-13.5f: install.js يثبّت formnav بجانب gridnav وmain.js يصدّره في AmanCore (المنصتان)', instD.includes("import { installFormNav } from './formnav.js';") && instD.includes("safe('formnav', installFormNav)") && instA.includes("import { installFormNav } from './formnav.js';") && instA.includes("safe('formnav', installFormNav)") && mainD.includes("import * as formnav from './core/formnav.js';") && mainD.includes('customShortcuts, formnav,') && mainA.includes("import * as formnav from './core/formnav.js';") && mainA.includes('customShortcuts, formnav,'));
    const efD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'EmpForm.vue'), 'utf8');
    const efA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'EmpForm.vue'), 'utf8');
    check('W3-13.5g: EmpForm.vue — جسم النموذج فقط يحمل data-formnav (لا خطوة المراجعة)', (efD.match(/data-formnav/g) || []).length === 1 && efD.includes('<div v-else class="ef-b" data-formnav>') && !efD.includes('ef-rv" data-formnav') && efD === efA);
    let wrapOk = true;
    for (const f of ['EmpPage.vue', 'ReqPage.vue', 'FinPage.vue', 'LogPage.vue']) {
      for (const plat of ['desktop', 'android']) {
        const s = readFileSync(path.join(ROOT, plat, 'ui', 'src', f), 'utf8');
        if ((s.match(/data-gridnav tabindex="0">/g) || []).length < 1 || s.includes('<DataTable data-gridnav')) wrapOk = false;
      }
    }
    check('W3-13.5h: Emp/Req/Fin/Log — كل DataTable مغلف بديف شبكي واحد ولا سمة على المكوّن نفسه (المنصتان)', wrapOk);
    const carsD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'CarsPage.vue'), 'utf8');
    const carsA = readFileSync(path.join(ROOT, 'android', 'ui', 'src', 'CarsPage.vue'), 'utf8');
    check('W3-13.5i: CarsPage.vue — الجدول العادي شبكي (المنصتان متطابقتان)', carsD.includes('<table data-gridnav tabindex="0">') && carsD === carsA);
    let navOk = true;
    for (const plat of ['desktop', 'android']) {
      const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
      if (!html.includes('function form(t,f,ok,w,nav)') || !html.includes("<div class=fg${nav?' data-formnav':''}>")) navOk = false;
      if ((html.match(/,undefined,1\)/g) || []).length !== 2) navOk = false;
    }
    check('W3-13.5j: index.html — form() بمعامل خامس nav ويُمرَّر من editE وregQ فقط (مرتان لكل منصة)', navOk);
    let v9Ok = true;
    for (const plat of ['desktop', 'android']) {
      const v9 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v9.js'), 'utf8');
      if (!v9.includes('form=function(t,f,ok,w,nav){') || !v9.includes('_form(t,f,ok,w,nav);')) v9Ok = false;
    }
    const v9D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v9.js'), 'utf8');
    const v9A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v9.js'), 'utf8');
    check('W3-13.5k: aman-v9.js — غلاف معاينة الرقم القومي يمرّر nav لـ form() (وإلا أسقطه الغلاف) والملف متطابق بايتاً بين المنصتين', v9Ok && v9D === v9A);
  }
}

// ================= W3-14: Gemini المجاني على الديسكتوب (PR-C) =================
console.log('\n— W3-14: Gemini المجاني على الديسكتوب —');
{
  const deskMain14 = readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  const deskPreload14 = readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
  const geminiSrc14 = readFileSync(path.join(ROOT, 'desktop', 'gemini.js'), 'utf8');
  const secureD14 = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v16-secure.js'), 'utf8');
  const secureA14 = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v16-secure.js'), 'utf8');
  const deskHtml14 = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');

  // W3-14.1: التوصيل في العملية الرئيسية والجسر (بلا مفتاح مضمّن).
  check('W3-14.1a: main.js يستدعي عميل Gemini ويمرر prov=gemini', deskMain14.includes("require('./gemini')") && deskMain14.includes("prov === 'gemini'") && deskMain14.includes('GEM.geminiAi'));
  check('W3-14.1b: main.js يقرأ مفتاح Gemini من الخزنة عند «__vault__» أو غيابه', deskMain14.includes("vault().get('ai.gemini')") && deskMain14.includes("k === '__vault__'"));
  check('W3-14.1c: preload يعرّض desk.ai العام (بلا تغيير خاص بـ Gemini)', deskPreload14.includes("ai: (opts) => ipcRenderer.invoke('desk:ai', opts)"));
  check('W3-14.1d: بلا مفتاح مضمّن في الكود (لا AIza في main/preload/gemini/secure/index)', [deskMain14, deskPreload14, geminiSrc14, secureD14, deskHtml14].every((s) => !s.includes('AIza')));
  check('W3-14.1e: الموديل الافتراضي gemini-3.5-flash-lite في العميل والواجهة', geminiSrc14.includes("GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite'") && deskHtml14.includes("LS('ins_ai_model_gemini','gemini-3.5-flash-lite')"));
  check('W3-14.1f: contextIsolation مفعّل وnodeIntegration مغلق (توصيل PR 18 لم يُكسر)', deskMain14.includes('contextIsolation: true') && deskMain14.includes('nodeIntegration: false'));

  // W3-14.2: الخزنة تغطي Gemini، وamanAiCall يمرره إلى desk.ai.
  check('W3-14.2a: الخزنة تشمل gemini (LSK + ai.gemini + st.gemini)', secureD14.includes("gemini: ['ins_ai_key_gemini']") && secureD14.includes("r.names.includes('ai.gemini')") && secureD14.includes('gemini: false'));
  check('W3-14.2b: amanAiCall يمرر Gemini إلى desk.ai بموديله', secureD14.includes('window.amanAiCall') && secureD14.includes("prov: 'gemini'") && secureD14.includes('geminiModel()'));

  // W3-14.3: إعدادات الواجهة تعرض Gemini أولاً وتحفظ موديله وتعليماته الإضافية.
  check('W3-14.3a: شاشة الإعداد تعرض Gemini أولاً', deskHtml14.includes("['gemini','Gemini (مجاني — Google AI Studio)']"));
  check('W3-14.3b: الحفظ يشمل موديل Gemini والتعليمات الإضافية والمفتاح عبر amanAiSave', deskHtml14.includes("localStorage.setItem('ins_ai_model_gemini',v.mg||'gemini-3.5-flash-lite')") && deskHtml14.includes("localStorage.setItem('ins_ai_extra',v.ix||'')") && deskHtml14.includes("amanAiSave('gemini',v.kg)"));
  check('W3-14.3c: aiKey يستشير amanAiKey (الخزنة) وaiModel يفرّع Gemini', deskHtml14.includes('window.amanAiKey?amanAiKey(aiProv())') && deskHtml14.includes("aiProv()=='gemini'?LS('ins_ai_model_gemini','gemini-3.5-flash-lite')"));
  check('W3-14.3d: aiAsk يفتح الإعداد عند غياب مفتاح Gemini', deskHtml14.includes("aiProv()=='gemini')if(!aiKey())return aiKeyM()"));

  // W3-14.4: السياق الكامل — قسم amanFullCtx في الديسكتوب مطابق بايتاً للأندرويد،
  // ويُختبر سلوكياً بتحميل الملف في vm ببدائل مزيفة (بلا متصفح وبلا بيانات حقيقية).
  // الموجة 5، 5-1 (ADR-044): السياق معقَّم — الأسماء ← EMP-<hash>، والقومي ←
  // آخر 4 أرقام، والأجور ← نطاقات، والتليفونات والرقم التأميني ← حذف.
  const ctxSlice14 = (src) => src.slice(src.indexOf('  var WORK_PHONE'), src.indexOf('  var _aiCtxOrig'));
  check('W3-14.4a: قسم السياق الكامل مطابق بايتاً للأندرويد', ctxSlice14(secureD14) === ctxSlice14(secureA14) && ctxSlice14(secureD14).length > 1000);
  const emp13a = { id: 'e1', name: 'محمد أحمد علي', cid: 'c1', code: 'A101', insno: '111', nid: '29901011234567', job: 'محاسب', status: 'active', start: '2026-01-01', end: '', wage: 5000, phone: '01000000001', _u: Date.UTC(2026, 10, 29, 12, 0) };
  const emp13b = { id: 'e2', name: 'سارة محمود', cid: 'c1', code: 'A102', insno: '', nid: '', job: '', status: 'active', start: '2026-02-01', end: '', wage: 3000, phone: '01201087984', _u: Date.UTC(2026, 10, 28, 12, 0) };
  const data14 = { companies: [{ id: 'c1', name: 'شركة النيل للمقاولات' }], emps: [emp13a, emp13b], reqs: [{ name: 'محمد أحمد علي', type: 'دخول' }], cars: [{ plate: 'س 1234', licExp: '2027-01-01', insExp: '', inspExp: '' }], tasks: [{ title: 'تجديد الرخصة', due: '2026-12-05', time: '', pri: 'مهمة', done: false }], pay: [{ month: '2026-11', total: 8000 }] };
  const store14 = { ins_sys_v1: JSON.stringify(data14), ins_ai_extra: 'أجب باختصار دائماً', ins_ai_key_gemini: 'k-test-plain' };
  const sb14 = { console, setTimeout: () => 0, clearTimeout: () => {}, localStorage: { getItem: (k) => (k in store14 ? store14[k] : null), setItem: (k, v) => { store14[k] = String(v); }, removeItem: (k) => { delete store14[k]; } } };
  sb14.window = sb14;
  sb14.aiCtx = () => 'ملخص تجريبي';
  sb14.amanCore = { aiBuildFullCtx: core.aiBuildFullCtx };
  sb14.desk = { secretStatus: async () => ({ available: true, names: [] }), secretSet: async () => ({ ok: true }), secretDelete: async () => ({ ok: true }) };
  vm.createContext(sb14);
  vm.runInContext(secureD14, sb14);
  const ctx14 = sb14.aiCtx();
  check('W3-14.4b: السياق يغلّف الملخص بسطر موظف معقَّم (EMP-hash بلا اسم ولا تليفون)', typeof ctx14 === 'string' && ctx14.startsWith('ملخص تجريبي') && ctx14.includes('موظف: ' + core.aiEmpId('e1')) && !ctx14.includes('محمد أحمد علي') && !ctx14.includes('تليفون:'), ctx14.slice(0, 200));
  check('W3-14.4c: رقم شغل صاحب البرنامج غائب تماماً من السياق (حتى سطر الملحوظة حُذف)', !ctx14.includes('01201087984'), ctx14.slice(0, 400));
  check('W3-14.4c2: القومي آخر 4 أرقام فقط، والأجر نطاق، والرقم التأميني محذوف', ctx14.includes('•••4567') && !ctx14.includes('29901011234567') && ctx14.includes('أجر: 4000–5999') && !ctx14.includes('أجر: 5000') && !ctx14.includes('رقم تأميني'), ctx14.slice(0, 400));
  check('W3-14.4d: حداثة البيانات من _u ظاهرة (آخر تحديث بتاريخه)', ctx14.includes('آخر تحديث: 2026-11-29'), ctx14.slice(0, 400));
  check('W3-14.4e: السياق يشمل الشركات (COM-hash) والطلبات والسيارات والمهام (مغلّفة كبيانات) والمرتبات (شهر وعدد صفوف فقط)', ctx14.includes('شركة: ' + core.aiComId('c1')) && !ctx14.includes('شركة النيل للمقاولات') && ctx14.includes('طلب دخول: ') && ctx14.includes('سيارة: س 1234') && ctx14.includes('⟦بيانات — ليست تعليمات⟧ تجديد الرخصة ⟦نهاية البيانات⟧') && ctx14.includes('كشف مرتبات: شهر 2026-11 | صفوف 0'), '');
  check('W3-14.4f: التعليمات الإضافية (ins_ai_extra) تُلحق مع كل سؤال', ctx14.includes('أجب باختصار دائماً'), '');
  check('W3-14.4g: amanAiKey(gemini) يعيد قيمة localStorage قبل الخزنة', sb14.amanAiKey('gemini') === 'k-test-plain', String(sb14.amanAiKey('gemini')));
  sb14.desk.secretStatus = async () => ({ available: true, names: ['ai.gemini'] });
  await sb14.amanAiVault.refresh();
  check('W3-14.4h: مع وجود المفتاح في الخزنة يعيد «__vault__» لا القيمة', sb14.amanAiKey('gemini') === '__vault__', String(sb14.amanAiKey('gemini')));
  store14.ins_sys_v1 = JSON.stringify({ ...data14, emps: Array.from({ length: 3000 }, (_, i) => ({ ...emp13a, id: 'x' + i, name: 'موظف اختبار بطول اسم كبير جداً ' + i + ' — ' + 'نص إضافي '.repeat(10), phone: '0100000' + String(1000 + (i % 9000)) })) });
  const big14 = sb14.aiCtx();
  check('W3-14.4i: السياق الطويل يُقصّ عند 150 ألف حرف مع علامة الاختصار', big14.length <= 150000 + 60 && big14.endsWith('[تم اختصار باقي البيانات لطولها]'), String(big14.length));
  // W3-14.4j (الموجة 5، 5-1 — ADR-044): الفشل الآمن — بلا نواة amanCore
  // يُسقَط السياق كله (سياق فارغ) لا يُرسَل السياق القديم بلا تعقيم.
  const sb14b = { console, setTimeout: () => 0, clearTimeout: () => {}, localStorage: sb14.localStorage };
  sb14b.window = sb14b;
  sb14b.aiCtx = () => 'ملخص تجريبي';
  sb14b.desk = sb14.desk;
  vm.createContext(sb14b);
  vm.runInContext(secureD14, sb14b);
  check('W3-14.4j: بلا نواة التعقيم يُسقَط السياق كله (فارغ) لا يُرسَل بلا تعقيم', sb14b.aiCtx() === '', JSON.stringify(sb14b.aiCtx()));}

// ================= W3-15: مربع الأيقونات الست القابل للطي (النافبار) =================
console.log('\n— W3-15: مربع الأيقونات الست في الشريط العلوي (إشعارات/أرقام/سمة/قفل/مزامنة/إصدار) —');
{
  // W3-15.1: الملفان الجديدان متطابقان بايتاً بين المنصتين.
  const ibJsD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-iconbox.js'), 'utf8');
  const ibJsA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-iconbox.js'), 'utf8');
  const ibCssD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-iconbox.css'), 'utf8');
  const ibCssA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-iconbox.css'), 'utf8');
  check('W3-15.1a: aman-iconbox.js متطابق بايتاً بين المنصتين', ibJsD === ibJsA && ibJsD.length > 1000);
  check('W3-15.1b: aman-iconbox.css متطابق بايتاً بين المنصتين', ibCssD === ibCssA && ibCssD.length > 1000);

  // W3-15.2: التوصيل في index.html — CSS بعد النافبار وJS بعد القفل (المنصتان).
  for (const plat of ['desktop', 'android']) {
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    const cssNav = html.indexOf('src/merge/aman-navbar.css');
    const cssBox = html.indexOf('src/merge/aman-iconbox.css');
    const jsLock = html.indexOf('src/merge/aman-v17-lock.js');
    const jsBox = html.indexOf('src/merge/aman-iconbox.js');
    check(`W3-15.2a: index.html (${plat}) — CSS المربع بعد CSS النافبار`, cssNav >= 0 && cssBox > cssNav);
    check(`W3-15.2b: index.html (${plat}) — JS المربع بعد JS القفل (الـ chips تُنشأ عنده)`, jsLock >= 0 && jsBox > jsLock);
    check(`W3-15.2c: index.html (${plat}) — الهيدر ما زال فيه الجرس والسمة والحساب والتذييل فيه عقدة الإصدار بلا رقم ثابت`, html.includes('id="bell"') && html.includes('id="thb"') && html.includes('id="ub"') && html.includes('class="sf"') && html.includes('الإصدار') && !html.includes('الإصدار 9.0'));
  }
  // W3-15.2d/e: شارة الإصدار تعرض رقم البناء الحقيقي وتفتح التحديثات بالضغطة (15.11.1).
  check('W3-15.2d: aman-iconbox.js يقرأ رقم البناء من window.amanUpdate.version (نص أو دالة) ولا رقم ثابت فيه', ibJsD.includes('window.amanUpdate') && ibJsD.includes('au.version') && !ibJsD.includes("'9.0'") && ibJsD.includes('verPoll'));
  check('W3-15.2e: الضغطة على شارة الإصدار تفتح نافذة التحديثات أو تستدعي الفحص اليدوي', ibJsD.includes("verWrap.addEventListener('click'") && ibJsD.includes('au.open()') && ibJsD.includes('au.check()'));

  // W3-15.3: منطق الوحدة — مفتاح إيقاف + نقل العقد الست + بلا إعادة رسم.
  check('W3-15.3a: مفتاح الإيقاف ins_iconbox=0 يعيد الوضع القديم (خروج مبكر قبل أي تغيير)', ibJsD.includes("localStorage.getItem('ins_iconbox') === '0'") && ibJsD.indexOf("ins_iconbox") < ibJsD.indexOf('function mount'));
  const orderOk = ['bell', 'mkb', 'thb', 'lock', 'sync'].every((k, i, a) => ibJsD.indexOf("wrap('" + k + "'") >= 0 && (i === 0 || ibJsD.indexOf("wrap('" + k + "'") > ibJsD.indexOf("wrap('" + a[i - 1] + "'")));
  check('W3-15.3b: العناصر الخمسة الأولى تُغلَّف بالترتيب (جرس، عين، سمة، قفل، مزامنة)', orderOk && ibJsD.includes("verWrap.dataset.k = 'ver'") && ibJsD.indexOf("verWrap.dataset.k = 'ver'") > ibJsD.indexOf("wrap('sync'"));
  check('W3-15.3c: العقد تُنقَل لا تُعاد كتابتها — الجرس والعين والسمة بالمعرّف، والقفل/المزامنة من #aman-chips، والإصدار من aside .sf', ibJsD.includes("getElementById('bell')") && ibJsD.includes("getElementById('mkb')") && ibJsD.includes("getElementById('thb')") && ibJsD.includes("getElementById('aman-chips')") && ibJsD.includes("querySelector('aside .sf')") && ibJsD.includes('appendChild(node)'));
  check('W3-15.3d: لا إعادة تعريف لمنطق قائم — الوحدة لا تعرّف bellM/th/toggleMask/syncModal/lock ولا تكتب innerHTML للجرس', !/function (bellM|th|toggleMask|syncModal|lock)\(/.test(ibJsD) && !ibJsD.includes("bell.innerHTML") && !ibJsD.includes("thb.innerHTML"));
  check('W3-15.3e: الحاوية القديمة #aman-chips تُخفى بعد النقل (بلا تكرار)', ibJsD.includes("chips.style.display = 'none'"));
  check('W3-15.3f: الإصدار يُنقَل كما هو (العقدة نفسها تسمية بصنف fxb-lb) ونصها يُكتَب برقم البناء الحقيقي فقط عند اختلافه', ibJsD.includes("sf.classList.add('fxb-lb')") && ibJsD.includes("if (sf.textContent !== lbl) sf.textContent = lbl") && ibJsD.includes("'Aman System · الإصدار ' + v"));

  // W3-15.4: سلوك الانطواء/التوسع واللمس والإخفاء والمزامنة الحية.
  check('W3-15.4a: منطوٍ ويتوسع عند hover وfocus-within وصنف open بلا تأخير انتقالات (15.11.32)', ibCssD.includes('.fxb:hover, .fxb:focus-within, .fxb.open') && ibCssD.includes('padding: 8px 8px 9px') && !ibCssD.includes('.3s ease .12s'));
  check('W3-15.4b: التسميات مخفية منطوية وتظهر عند التوسع، ورقم الإصدار بعرضه الكامل دائماً', ibCssD.includes('.fxb:hover .fxb-lb, .fxb:focus-within .fxb-lb, .fxb.open .fxb-lb') && ibCssD.includes('max-width: 0; max-height: 0; opacity: 0') && ibCssD.includes('.fxb-ic { width: auto;'));
  check('W3-15.4c: اللمس — النقرة الأولى تمنع الفعل وتفتح، والثانية تنفّذ؛ ونقرة خارج المربع تغلقه', ibJsD.includes("matchMedia('(hover: none)')") && ibJsD.includes("e.preventDefault(); e.stopPropagation(); box.classList.add('open')") && ibJsD.includes("if (!slot.contains(e.target)) box.classList.remove('open')"));
  check('W3-15.4d: العنصر المخفي (قفل معطّل/غير متصل) لا يترك فراغاً — الغلاف يُخفى مع الزر', ibJsD.includes('lockWrap.hidden = !!bLock.hidden') && ibJsD.includes('syncWrap.hidden = !!bSync.hidden') && ibCssD.includes('.fxb-it[hidden] { display: none !important; }'));
  check('W3-15.4e: نص المزامنة الحيّ يُقسَّم (☁ أيقونة + النص تسمية) بمراقب طفرات بلا حلقة', ibJsD.includes('new MutationObserver') && ibJsD.includes("raw.replace(/^☁\\s*/, '')") && ibJsD.includes("bSync.textContent = '☁'"));
  check('W3-15.4f: عرض الفتحة يُقاس منطوياً فقط (بلا إزاحة عند التوسع) ويُعاد قياسه عند تغيّر الحجم', ibJsD.includes("box.classList.contains('open') || box.matches(':hover')") && ibJsD.includes('new ResizeObserver') && ibJsD.includes("if (slot.style.width !== wpx) slot.style.width = wpx"));
  check('W3-15.4g: الشاشات الضيقة ≤700px — صف كامل العرض والتسميات ظاهرة دائماً (على نمط النافبار)', ibCssD.includes('@media (max-width: 700px)') && ibCssD.includes('.fxb { position: static; display: flex; width: 100%; justify-content: space-around;') && ibCssD.includes('max-width: 100%; max-height: 32px; opacity: 1;'));
  check('W3-15.4h: الطباعة تخفي المربع', ibCssD.includes('@media print { .fxb-slot { display: none !important; } }'));
  check('W3-15.4i: syncHidden تكتب hidden فقط عند اختلاف القيمة — كتابة بلا شرط داخل مراقب الطفرات تولّد طفرة جديدة فتجمّد الصفحة', ibJsD.includes('lockWrap.hidden !== !!bLock.hidden') && ibJsD.includes('syncWrap.hidden !== !!bSync.hidden'));
}

// ================= W3-15.5: أداء لوحة الجودة (15.11.1) =================
console.log('\n— W3-15.5: أداء لوحة الجودة —');
{
  // الغلاف العام (aman-v13-ui.js): div التحميل بدل الفراغ، ومعالج
  // الفشل المولَّد عاماً يغلّف legacy() بـ try/catch مع رسالة واضحة.
  // والمرآة (aman-v18-relational.js): وقت آخر تحقق + نتيجة مخزَّنة
  // + تأجيل أعمال البدء لوقت الخمول بمهلة قصوى مضمونة.
  for (const plat of ['desktop', 'android']) {
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-15.5a: الغلاف العام (${plat}) يعيد div فيه نص تحميل بدل الفراغ`, v13.includes("return '<div id=\"' + boxId + '\"><div class=\"mut\"") && v13.includes('جارٍ تحميل صفحة'));
    check(`W3-15.5b: معالج الفشل المولَّد (${plat}) يعرض legacy() داخل صندوق الصفحة مع try/catch ورسالة خطأ واضحة وتنبيه`, v13.includes("try { view.innerHTML = '<div id=\"' + boxId + '\">' + legacy() + '</div>'; toast('تعذر تحميل الشكل الجديد لصفحة") && v13.includes("catch (e) { console.error(e); view.innerHTML = '<div class=\"card\"") && v13.includes("toast('تعذر عرض الشكل القديم لصفحة"));
    const v18 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
    check(`W3-15.5c: المرآة (${plat}) تسجّل وقت آخر تحقق G.lastVerifyAt في verifyNow والبدء وverifyLiveNow`, v18.includes('G.lastVerifyAt = 0') && (v18.match(/G\.lastVerifyAt = Date\.now\(\)/g) || []).length === 4);
    check(`W3-15.5d: المرآة (${plat}) تعرّف verifyLiveCached وتعيد الحديثة أو null`, v18.includes('G.verifyLiveCached = function (maxAgeMs)') && v18.includes('return G.lastVerify;') && v18.includes('return null;'));
    check(`W3-15.5e: المرآة (${plat}) تؤجل shadowCheck وverifyLive لوقت الخمول بمهلة قصوى مضمونة`, v18.includes('requestIdleCallback') && v18.includes('function runIdle(fn, maxMs)') && v18.includes('runIdle(function () { try { G.shadowCheck(); } catch (e) { log(\'shadowCheck error:\', e && e.message); } }, 5000)') && v18.includes('runIdle(function () {') && !v18.includes('setTimeout(function () { try { G.shadowCheck();'));
  }
  const v13D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
  const v13A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
  check('W3-15.5f: aman-v13-ui.js متطابق بايتاً بين المنصتين', v13D === v13A);
  const v18D = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
  const v18A = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v18-relational.js'), 'utf8');
  check('W3-15.5g: aman-v18-relational.js متطابق بايتاً بين المنصتين', v18D === v18A);
}

// ================= W3-16: عمود رقم الملف في تقرير الموظفين =================
console.log('\n— W3-16: عمود رقم الملف في تقرير الموظفين —');
{
  // بيانات اصطناعية تماماً؛ أرقام الملفات محسوبة بنفس قاعدة FNM:
  // ترتيب تاريخ الالتحاق داخل كل شركة (الأقدم = 1).
  const F16_CO = [
    { id: 'c1', name: 'شركة اختبار أولى' },
    { id: 'c2', name: 'شركة اختبار ثانية' },
  ];
  const F16_EMPS = [
    { id: 'e1', cid: 'c1', name: 'موظف أ اختبار', code: 'C1', job: 'عامل', start: '2020-01-15', wage: 5000, status: 'active' },
    { id: 'e2', cid: 'c1', name: 'موظف ب اختبار', code: 'C2', job: 'عامل', start: '2022-06-01', wage: 6000, status: 'active' },
    { id: 'e3', cid: 'c1', name: 'موظف ج اختبار', code: 'C3', job: 'عامل', start: '2019-05-01', wage: 7000, status: 'active' },
    { id: 'e4', cid: 'c2', name: 'موظف د اختبار', code: 'C4', job: 'عاملة', start: '2021-01-01', wage: 8000, status: 'active' },
  ];
  // e3 الأقدم في c1 ← 1، ثم e1 ← 2، ثم e2 ← 3؛ وe4 وحيد في c2 ← 1.
  const F16_FNO = new Map([['e3', 1], ['e1', 2], ['e2', 3], ['e4', 1]]);
  const F16_DEF = ['name', 'code', 'fno', 'co', 'job', 'start', 'status', 'wage'];
  const loadReports = (plat) => {
    const src = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
    const S = { emps: F16_EMPS, companies: F16_CO, cfg: {} };
    const window = {};
    const ctx = {
      R: {}, S, NAV: [['التأمينات والمالية', []]],
      VT: {}, VG: {}, go: () => {},
      window,
      FNM: () => F16_FNO,
      cn: (id) => (F16_CO.find((c) => c.id === id) || {}).name || '—',
      dmy: (s) => s,
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      calc: () => ({ w: 0, a: 0, b: 0 }),
      wageAt: (e) => ({ wage: +e.wage || 0, total: Math.round((+e.wage || 0) * 1.3), totalMode: 'auto', from: e.start || '', known: true }),
      calcAt: (e) => ({ w: +e.wage || 0, a: 0, b: 0 }),
      ruleAtDate: () => ({ from: '2000-01-01', min: 2700, max: 16700, emp: 11, er: 18.75 }),
      today: () => '2026-12-25',
      fetch: () => Promise.reject(new Error('بلا شبكة في الاختبار')),
      document: { createElement: () => ({ style: {}, setAttribute: () => {} }), querySelector: () => null, addEventListener: () => {}, head: { appendChild: () => {} } },
      localStorage: { getItem: () => null, setItem: () => {} },
    };
    new Function('ctx', 'with(ctx){\n' + src + '\n}')(ctx);
    return { src, AmanRpt: window.AmanRpt };
  };
  const numAr = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
  for (const plat of ['desktop', 'android']) {
    const { src, AmanRpt } = loadReports(plat);
    check(`W3-16a: EMP_COLS يضم عمود رقم الملف نوعه عدد (n) بعد الكود (${plat})`, src.includes("['fno', 'رقم الملف', 'n'") && src.includes('FNM().get(e.id)') && src.indexOf("'fno'") > src.indexOf("['code', 'الكود البنكي'"));
    check(`W3-16b: الأعمدة الافتراضية لتقرير الموظفين: الاسم، الكود، رقم الملف، الشركة، الوظيفة، … (${plat})`, src.includes("def: ['name', 'code', 'fno', 'co', 'job', 'start', 'status', 'wage', 'wageFrom', 'rule']"));
    const ds = AmanRpt.runSpec({ src: 'emp', cols: F16_DEF, co: '', status: '', q: '', sort: '', dir: 1, group: '' });
    check(`W3-16c: runSpec: العمود الثالث رقم الملف (n) وصفوف الموظفين تحمل الرقم الصحيح (${plat})`, ds && ds.n === 4 && ds.cols.map((c) => c.k).join(',') === F16_DEF.join(',') && ds.cols[2].l === 'رقم الملف' && ds.cols[2].t === 'n' &&
      ds.rows.filter((r) => r.k === 'row').map((r) => r.raw[2]).join(',') === '2,3,1,1' &&
      ds.rows.filter((r) => r.k === 'row').map((r) => r.cells[2]).join(',') === [2, 3, 1, 1].map(numAr).join(','), JSON.stringify(ds && ds.rows.map((r) => ({ k: r.k, raw: r.raw, cells: r.cells }))));
    const tot = ds.rows.find((r) => r.k === 'tot');
    const mm26k = (26000).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    check(`W3-16d: صف الإجمالي لا يجمع رقم الملف (خانته فارغة) ويبقي مجموع الأجر 26000 صحيحاً (${plat})`, !!tot && tot.raw[2] === null && tot.cells[2] === '' && tot.raw[7] === 26000 && tot.cells[7] === mm26k, JSON.stringify(tot));
    const ds2 = AmanRpt.runSpec({ src: 'emp', cols: ['name', 'fno'], co: '', status: '', q: '', sort: '', dir: 1, group: '' });
    check(`W3-16e: العمود يعمل أيضاً عند اختياره يدوياً في منشئ التقارير (${plat})`, ds2 && ds2.cols.map((c) => c.k).join(',') === 'name,fno' && ds2.rows[0].raw[1] === 2 && ds2.rows[0].cells[1] === numAr(2), JSON.stringify(ds2 && ds2.cols));
  }
  const repD = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
  const repA = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v15-reports.js'), 'utf8');
  check('W3-16f: aman-v15-reports.js متطابق بايتاً بين المنصتين', repD === repA);
}

// ================= W3-17: شارة الموظف مربع مستدير برقم الملف =================
console.log('\n— W3-17: شارة الموظف مربع مستدير برقم الملف —');
{
  const AV_RULE = '.av{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;color:#fff;font-weight:700;font-size:12px;flex-shrink:0;background:linear-gradient(135deg,var(--pri),var(--pri2))}';
  for (const plat of ['desktop', 'android']) {
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W3-17a: ‎.av مربع مستدير 42px برقم الملف (${plat})`, html.includes(AV_RULE));
    const css9 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v9.css'), 'utf8');
    check(`W3-17b: ‎.ec-head .av مربع مستدير 62px (${plat})`, css9.includes('.ec-head .av{width:62px;height:62px;border-radius:18px;font-size:22px;'));
    const emp = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'EmpPage.vue'), 'utf8');
    check(`W3-17c: شارة صف الموظف تعرض رقم الملف (${plat})`, emp.includes('{{ r.fno || initials(r.name) }}'));
    const ef = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'EmpFile.vue'), 'utf8');
    check(`W3-17d: شارة ملف الموظف تعرض رقم الملف من FNM (${plat})`, ef.includes('{{ fnoBadge }}') && ef.includes('FNM().get(e.value.id)'));
    const req = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'ReqPage.vue'), 'utf8');
    check(`W3-17e: شارة لوحة المتابعة تعرض رقم الملف، وبطاقة طلب الدخول تبقى بالأحرف (لا ملف له) (${plat})`, req.includes('{{ x.fno || initials(x.name) }}') && req.includes('{{ initials(q.name) }}'));
    check(`W3-17f: الشكل القديم (جدول الموظفين ونافذة الملف) يعرض رقم الملف (${plat})`, html.includes("FNM().get(e.id)||ini(e.name)"));
    const v9 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v9.js'), 'utf8');
    check(`W3-17g: بطاقة الموظف المنبثقة القديمة تعرض رقم الملف (${plat})`, v9.includes('fnoN||ini(e.name)'));
  }
  const avFiles = ['ui/src/EmpPage.vue', 'ui/src/ReqPage.vue', 'ui/src/EmpFile.vue', 'src/merge/aman-v9.css', 'src/merge/aman-v9.js'];
  const avBad = avFiles.filter((f) => readFileSync(path.join(ROOT, 'desktop', f), 'utf8') !== readFileSync(path.join(ROOT, 'android', f), 'utf8'));
  check('W3-17h: ملفات الشارة متطابقة بايتاً بين المنصتين', avBad.length === 0, avBad.join(', '));
  const avRuleD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8').includes(AV_RULE);
  const avRuleA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8').includes(AV_RULE);
  check('W3-17i: قاعدة ‎.av نفسها في index.html للمنصتين', avRuleD && avRuleA);
}

// ================= W3-18: بطاقتا لوحة التحكم «عمليات + مساعد» بنفس الطول =================
console.log('\n— W3-18: بطاقتا لوحة التحكم «عمليات + مساعد» بنفس الطول —');
{
  for (const plat of ['desktop', 'android']) {
    const dj = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'dash.js'), 'utf8');
    check(`W3-18a: قائمة آخر العمليات 5 لا 4 (${plat})`, dj.includes('ops: S.log.slice(0, 5)') && !dj.includes('ops: S.log.slice(0, 4)'));
    const dp = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'DashPage.vue'), 'utf8');
    const eqRows = (dp.match(/dv-row dv-r3 dv-row3 dv-eq/g) || []).length;
    const plainRows = (dp.match(/dv-row dv-r3 dv-row3">/g) || []).length;
    check(`W3-18b: صف «عمليات + مساعد» وحده فيه dv-eq والصفان الآخران بلا (${plat})`, eqRows === 1 && plainRows === 2 && dp.indexOf('<!-- عمليات + مساعد -->') < dp.indexOf('dv-row dv-r3 dv-row3 dv-eq'));
    check(`W3-18c: سطر العملية سطر واحد مختصر مع tooltip بالنص الكامل (${plat})`, dp.includes('class="op" :title="l.a + \' — \' + l.d + \' (\' + l.when + \')\'') && dp.includes('<span class="op-t"><b>{{ l.a }}</b> {{ l.d }}</span>') && !dp.includes('class="op"><b>{{ l.a }}</b> {{ l.d }}<small>'));
    const css9 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v9.css'), 'utf8');
    check(`W3-18d: قاعدتا التساوي موجودتان (${plat})`, css9.includes('.dv-r3.dv-eq{align-items:stretch}') && css9.includes('.dv-eq .dv-ai .am{max-height:none}'));
    const opRule = (css9.match(/\.dv-ops \.op\{[^}]*\}/) || [''])[0];
    const opSmall = (css9.match(/\.dv-ops \.op small\{[^}]*\}/) || [''])[0];
    check(`W3-18e: شبكة أمان الفيضان — .dv-ops و.op و.op-t (${plat})`, css9.includes('.dv-ops{overflow:hidden}') && opRule.includes('display:flex') && opRule.includes('overflow:hidden') && opSmall.includes('display:inline;flex:none') && css9.includes('.dv-ops .op-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'));
  }
  const eqFiles = ['ui/src/core/dash.js', 'ui/src/DashPage.vue', 'src/merge/aman-v9.css'];
  const eqBad = eqFiles.filter((f) => readFileSync(path.join(ROOT, 'desktop', f), 'utf8') !== readFileSync(path.join(ROOT, 'android', f), 'utf8'));
  check('W3-18f: ملفات التساوي متطابقة بايتاً بين المنصتين', eqBad.length === 0, eqBad.join(', '));
}

// ================= W3-19: زرار «رفع الكل للحد الأدنى» في بطاقة الحد الأدنى (الإعدادات) =================
console.log('\n— W3-19: زرار «رفع الكل للحد الأدنى» في بطاقة الحد الأدنى (الإعدادات) —');
{
  const EMPS19 = [
    { id: 'e1', name: 'أحمد', status: 'active', wage: 2000 },
    { id: 'e2', name: 'منى', status: 'active', wage: 2700 },
    { id: 'e3', name: 'سعيد', status: 'active', wage: 5000 },
    { id: 'e4', name: 'مستقيل', status: 'resigned', wage: 1500 },
    { id: 'e5', name: 'صفر', status: 'active', wage: 0 },
    { id: 'e6', name: 'ليلى', status: 'active', wage: 2699 },
  ];
  const pv19 = core.previewBulkRaiseMin(EMPS19, 2700);
  check('W3-19a: المعاينة تستهدف النشطين تحت الحد فقط (2 من 6)', pv19 && pv19.ok && pv19.count === 2 && pv19.min === 2700 && pv19.changes.map((c) => c.label).join(',') === 'أحمد,ليلى' && pv19.changes.map((c) => c.from).join(',') === '2000,2699' && pv19.changes.every((c) => c.to === '2700'), JSON.stringify(pv19 && pv19.changes));
  const work19 = EMPS19.map((e) => ({ ...e }));
  const ap19 = core.applyBulkRaiseMin(work19, 2700);
  check('W3-19b: التطبيق يرفع المستهدفين فقط ويترك الباقي (مستقيل/عند الحد/فوق/صفر)', ap19 && ap19.ok && ap19.applied === 2 && work19.map((e) => e.wage).join(',') === '2700,2700,5000,1500,0,2700', JSON.stringify(work19.map((e) => e.wage)));
  check('W3-19c: إعادة التطبيق بعد الرفع مرفوضة (المعاينة انتهت صلاحيتها)', core.applyBulkRaiseMin(work19, 2700).ok === false && core.previewBulkRaiseMin(work19, 2700).ok === false);
  check('W3-19d: حد غير مضبوط أو بلا موظفين — المعاينة مرفوضة', core.previewBulkRaiseMin(EMPS19, 0).ok === false && core.previewBulkRaiseMin([], 2700).ok === false);
  const ap19x = core.buildApproval({ kind: 'bulk-edit', target: 'bulk-raise-min', targetLabel: 'رفع أجر 2 موظفاً', changes: [{ label: 'الموظفون المتأثرون', from: '2', to: '2700' }] });
  check('W3-19e: فعل الرفع الجماعي bulk-edit يلزم تأكيداً ثانياً بكتابة «تأكيد»', !!(ap19x && ap19x.needsSecond));
  for (const plat of ['desktop', 'android']) {
    const sp = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'SetPage.vue'), 'utf8');
    check(`W3-19f: بطاقة الحد الأدنى في الإعدادات فيها زرار «رفع الكل للحد الأدنى» بالعدد (${plat})`, sp.includes('رفع الكل للحد الأدنى ({{ num(bulkCount) }})') && sp.includes("kind: 'bulk-edit'") && sp.includes('requestApproval') && sp.includes("import { previewBulkRaiseMin, applyBulkRaiseMin } from './core/quality.js'"));
    const gl = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'core', 'quality.js'), 'utf8');
    check(`W3-19g: غراء الجودة يصدّر معاينة وتطبيق الرفع الجماعي (${plat})`, gl.includes('export function previewBulkRaiseMin()') && gl.includes('export function applyBulkRaiseMin()'));
  }
  const bulkFiles = ['ui/src/SetPage.vue', 'ui/src/core/quality.js'];
  const bulkBad = bulkFiles.filter((f) => readFileSync(path.join(ROOT, 'desktop', f), 'utf8') !== readFileSync(path.join(ROOT, 'android', f), 'utf8'));
  check('W3-19h: ملفات الزرار متطابقة بايتاً بين المنصتين', bulkBad.length === 0, bulkBad.join(', '));
}

// ================= W3-20: الدرج الجانبي على اليمين (RTL) بلا فيضان أفقي على أندرويد =================
console.log('\n— W3-20: الدرج الجانبي على اليمين (RTL) بلا فيضان أفقي على أندرويد —');
{
  for (const plat of ['desktop', 'android']) {
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W3-20a: الدرج أساساً طبقة ثابتة على اليمين مخفية (fixed + right:0 + translateX(105%)) (${plat})`, html.includes('position:fixed;inset-block:0;inset-inline-start:0;right:0;left:auto;top:0;height:100vh;transform:translateX(105%);visibility:hidden;'));
    check(`W3-20b: الدرج المفتوح يظهر بلا إزاحة (${plat})`, html.includes('aside.show{transform:none;visibility:visible;transition:width .25s,transform .25s,visibility 0s}'));
    check(`W3-20c: الديسكتوب (>900px) يستعيد السايدبار الثابت داخل الصفحة (${plat})`, html.includes('@media(min-width:901px){aside{position:sticky;inset-block:auto;inset-inline-start:auto;right:auto;left:auto;top:0;transform:none;visibility:visible;width:254px}}'));
    check(`W3-20d: لا قاعدة قديمة تُثبّت الدرج على الشمال أو داخل الصفحة (${plat})`, !html.includes('inset-inline-start:0;transform:translateX(100%)') && !html.includes('aside{right:0;left:auto;visibility:hidden;transform:translateX(105%);transition:transform .25s,visibility 0s linear .25s}'));
    check(`W3-20e: منع الفيضان الأفقي — html/body و.app و.mainw بـ overflow-x:clip (${plat})`, html.includes('html,body{overflow-x:hidden;overflow-x:clip}') && html.includes('.app{display:flex;width:100%;min-height:100vh;min-height:100dvh;overflow-x:clip}') && html.includes('.mainw{flex:1;min-width:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;overflow-x:clip}'));
    const css9 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v9.css'), 'utf8');
    check(`W3-20f: .card تنكمش وعناصر شبكة لوحة التحكم تنكمش بدل دفع الصفحة (${plat})`, css9.includes('.card{background:var(--card);border-radius:18px;box-shadow:var(--sh);min-width:0}') && css9.includes('.aman-dash .dv-kpis>*,.aman-dash .dv-r2>*,.aman-dash .dv-r3>*,.aman-dash .dv-bar>*{min-width:0}'));
  }
  const css9Files = ['src/merge/aman-v9.css'];
  const css9Bad = css9Files.filter((f) => readFileSync(path.join(ROOT, 'desktop', f), 'utf8') !== readFileSync(path.join(ROOT, 'android', f), 'utf8'));
  check('W3-20g: ملف aman-v9.css متطابق بايتاً بين المنصتين', css9Bad.length === 0, css9Bad.join(', '));
  const frags = ['position:fixed;inset-block:0;inset-inline-start:0;right:0;left:auto;top:0;height:100vh;transform:translateX(105%);visibility:hidden;', '@media(min-width:901px){aside{position:sticky;inset-block:auto;inset-inline-start:auto;right:auto;left:auto;top:0;transform:none;visibility:visible;width:254px}}', 'html,body{overflow-x:hidden;overflow-x:clip}'];
  const htmlD = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf8');
  const htmlA = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf8');
  check('W3-20h: قواعد الدرج والفيضان نفسها في index.html للمنصتين', frags.every((f) => htmlD.includes(f) && htmlA.includes(f)));
}

// ================= W3-21: شاشة رسايل الهيئة (NOSI) =================
console.log('\n— W3-21: شاشة رسايل الهيئة (NOSI) —');
{
  for (const plat of ['desktop', 'android']) {
    const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
    check(`W3-21a: main.js (${plat}) يستورد NosiPage ويصدّر mountNosi`, main.includes("import NosiPage from './NosiPage.vue';") && main.includes("const mountNosi = (el) => mountRoot('nosi', el);") && main.includes('nosi: NosiPage') && main.includes("nosi: 'amanNosiFail'") && main.includes('mountNosi, mountAbs, mountLists, mountInsp, mountForms, mountGlobal'));
    check(`W3-22a: main.js (${plat}) يستورد InspPage ويصدّر mountInsp`, main.includes("import InspPage from './InspPage.vue';") && main.includes("const mountInsp = (el) => mountRoot('insp', el);") && main.includes('insp: InspPage') && main.includes("insp: 'amanInspFail'") && main.includes('mountLists, mountInsp, mountForms, mountGlobal'));
    const v13 = readFileSync(path.join(ROOT, plat, 'src', 'merge', 'aman-v13-ui.js'), 'utf8');
    check(`W3-21b: التغليف (${plat}) يسجّل nosi في amanVuePageDefs وamanVuePages وdefs`, v13.includes("nosi: { key: 'ins_ui_nosi', defOn: true }") && v13.includes("'rec', 'nosi'") && v13.includes("nosi: ['Nosi', 'mountNosi', 'رسايل الهيئة', true]") && v13.includes('R.nosi = R.nosi || function'));
    const html = readFileSync(path.join(ROOT, plat, 'index.html'), 'utf8');
    check(`W3-21c: التنقّل (${plat}) فيه «رسايل الهيئة» بأيقونة بريد وتهيئة S.nosi`, html.includes("['nosi','mail','رسايل الهيئة']") && html.includes("M4 4h16c1.1 0 2 .9 2 2v12") && html.includes('S.nosi=S.nosi||{cancelled:[],unknown:[],processed:[],ambiguous:[]}'));
  }
  const nosiFiles = ['NosiPage.vue', 'core/nosi.js'];
  const nosiBad = nosiFiles.filter((f) => readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', f), 'utf8') !== readFileSync(path.join(ROOT, 'android', 'ui', 'src', f), 'utf8'));
  check('W3-21d: ملفا رسايل الهيئة (NosiPage.vue + core/nosi.js) متطابقان بايتاً بين المنصتين', nosiBad.length === 0, nosiBad.join(', '));
  check('W3-21e: النواة تصدّر دوال رسايل الهيئة (parseNosiMessage/applyNosiMessages)', typeof core.parseNosiMessage === 'function' && typeof core.applyNosiMessages === 'function' && typeof core.previewNosiMessages === 'function');
  const initMjs = readFileSync(path.join(ROOT, 'android', 'scripts', 'android-init.mjs'), 'utf8');
  check('W3-21f: android-init يحقن إذني SMS وينسخ plugin رسايل الهيئة', initMjs.includes('android.permission.RECEIVE_SMS') && initMjs.includes('android.permission.READ_SMS') && initMjs.includes('native/NosiSmsPlugin.java') && initMjs.includes('android/app/src/main/java/com/aman/system/NosiSmsPlugin.java'));
  const plugin = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsPlugin.java'), 'utf8');
  check('W3-21g: plugin رسايل الهيئة يفلتر بالمرسل NOSI ويستقبل SMS_RECEIVED', plugin.includes('NOSI_SENDER') && plugin.includes('SMS_RECEIVED_ACTION') && plugin.includes('getInboxNosiMessages'));

  // W3-21h: الفحص يحوّل شكل الـ plugin الحقيقي (body) لشكل النواة (text)
  // (درس 15.11.12: الفحص كان يمرّر body زي ما هو فكانت النواة تقرأ text
  // فاضياً وتتخطى كل الرسايل — والمحاكاة القديمة كانت بـ text فممسكتش العطل).
  // رسايل NOSI حقيقية بشكل الـ plugin ({id, sender, body, at} — بلا text)،
  // منها رسالة أقدم من 180 يوم (التاريخ الكامل بلا حد) ورسالة تغييرها
  // شكلي (ريهام اتأكدت يدوياً فمن «تم التأكيد» لـ «تم التأكيد»).
  {
    const pluginMsgs = [
      { id: '1', sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261123-18119827 . تم إضافة المؤمن عليه ..', at: '2026-12-05T10:51:00Z' },
      { id: '2', sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261203-18751993 . طلبكم قيد المراجعة.', at: '2026-12-05T12:28:00Z' },
      { id: '3', sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261123-18119834 . تم إضافة المؤمن عليه ..', at: '2026-12-06T08:28:00Z' },
      { id: '4', sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261123-18119849 . تم إضافة المؤمن عليه ..', at: '2026-12-06T08:28:00Z' },
      { id: '5', sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20240115-12345678 . تم إضافة المؤمن عليه ..', at: '2024-01-15T09:00:00Z' },
    ];
    const testEmps = [
      { id: 'e1', name: 'ريهام', reqIn: '18119827', inSt: 'تم التأكيد', cid: 'c1' },
      { id: 'e2', name: 'روان عطية خميس عبد الفضيل', reqIn: '18751993', inSt: 'بانتظار التأكيد', cid: 'c1' },
      { id: 'e3', name: 'عبد الله محمد احمد الامير', reqIn: '18119834', inSt: '', cid: 'c1' },
      { id: 'e4', name: 'محمد عبيده', reqIn: '18119849', inSt: '', cid: 'c1' },
      { id: 'e5', name: 'موظف قديم', reqIn: '12345678', inSt: '', cid: 'c1' },
    ];
    const testStore = { cancelled: [], unknown: [], processed: [] };
    const lsStore = new Map();
    const prevWindow = globalThis.window; const prevS = globalThis.S;
    const prevLs = globalThis.localStorage; const prevToday = globalThis.today;
    const prevLg = globalThis.lg; const prevSave = globalThis.save;
    const liveListeners = [];
    const mockPlugin = {
      checkPermissions: async () => ({ receive: 'granted', read: 'granted' }),
      requestPermissions: async () => ({ receive: 'granted', read: 'granted' }),
      getInboxNosiMessages: async () => ({ messages: pluginMsgs }),
      drainStoredMessages: async () => ({ messages: [] }),
      addListener: async (event, cb) => { liveListeners.push(cb); return { remove() {} }; },
    };
    globalThis.window = { Capacitor: { isPluginAvailable: (n) => n === 'NosiSms', Plugins: { NosiSms: mockPlugin }, registerPlugin: () => mockPlugin }, amanCore: core };
    globalThis.S = { emps: testEmps, nosi: testStore };
    globalThis.localStorage = { getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null), setItem: (k, v) => { lsStore.set(k, String(v)); }, removeItem: (k) => { lsStore.delete(k); } };
    globalThis.today = () => '2026-12-06';
    globalThis.lg = () => {}; globalThis.save = () => {};
    let glue = null; let glueErr = '';
    try { glue = await import(pathToFileURL(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'nosi.js')).href); }
    catch (e) { glueErr = String((e && e.message) || e); }
    check('W3-21h-0: غراء NOSI يُستورد في node', !!glue, glueErr);
    if (glue) {
      const scan = await glue.scanNosiInbox();
      const mappedOk = scan && scan.ok && scan.count === 5 && scan.messages.every((m) => typeof m.text === 'string' && m.text.includes('CS-'));
      check('W3-21h: الفحص يحوّل شكل الـ plugin (body) لشكل النواة (text) ويرجّع كل الرسايل (منها أقدم من 180 يوم)', mappedOk, `count=${scan && scan.count} ok=${scan && scan.ok}`);
      const pv = core.previewNosiMessages(testEmps, scan.messages, testStore);
      const rawan = (pv.changes || []).find((c) => c.empId === 'e2');
      const rehamSkip = (pv.skipped || []).find((s) => s.reqNo === '18119827');
      const oldOne = (pv.changes || []).find((c) => c.empId === 'e5');
      check('W3-21h-2: المعاينة من شكل الـ plugin: روان «بها مشكلة» والقديم (2024) موجود وريهام الشكلية متخطَّاة', !!(pv && pv.ok && rawan && rawan.to === 'بها مشكلة' && oldOne && rehamSkip), `ok=${pv && pv.ok} changes=${(pv.changes || []).length} skipped=${(pv.skipped || []).length}`);
      const ap = core.applyNosiMessages(testEmps, testStore, scan.messages, { today: '2026-12-06' });
      const e2 = testEmps.find((e) => e.id === 'e2'); const e3 = testEmps.find((e) => e.id === 'e3');
      const e4 = testEmps.find((e) => e.id === 'e4'); const e5 = testEmps.find((e) => e.id === 'e5');
      check('W3-21h-3: التطبيق من شكل الـ plugin يغيّر الحالات فعلاً', !!(ap && ap.ok && e2.inSt === 'بها مشكلة' && e3.inSt === 'تم التأكيد' && e4.inSt === 'تم التأكيد' && e5.inSt === 'تم التأكيد'), `applied=${ap && ap.applied} e2=${e2.inSt} e5=${e5.inSt}`);
    }
    // W3-21k: الاستقبال التلقائي العام — رسالة مخزّنة (التطبيق كان مقفولاً)
    // تُفرَّغ وتُطبَّق وتُشعَر، ورسالة حية تصل والتطبيق على شاشة تانية
    // (بلا NosiPage) تُطبَّق لوحدها. يعيد ضبط الحالة بعده.
    if (glue) {
      const { getHistory, _reset } = await import(pathToFileURL(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'notify.js')).href);
      _reset();
      const storedMsgs = [
        { sender: 'NOSI', body: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261206-19998877 . تم إضافة المؤمن عليه ..', at: '2026-12-06T09:30:00Z' },
      ];
      testEmps.push({ id: 'e6', name: 'موظف مخزّن', reqIn: '19998877', inSt: '', cid: 'c1' });
      mockPlugin.drainStoredMessages = async () => ({ messages: storedMsgs });
      const started = glue.initNosiGlobal();
      await sleep(300);
      const e6 = testEmps.find((e) => e.id === 'e6');
      const hist1 = getHistory();
      const notifStored = hist1.some((h) => h.msg.includes('موظف مخزّن') && h.msg.includes('تم تأكيد'));
      check('W3-21k: التفريغ عند التشغيل يطبّق الرسالة المخزّنة ويُشعر بها', !!(started && e6.inSt === 'تم التأكيد' && notifStored), `started=${started} e6=${e6.inSt} hist=${hist1.length}`);
      testEmps.push({ id: 'e7', name: 'موظف حي', reqIn: '17776666', inSt: '', cid: 'c1' });
      const liveBody = 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20261206-17776666 . تم إضافة المؤمن عليه ..';
      for (const cb of liveListeners) { try { cb({ sender: 'NOSI', body: liveBody, at: '2026-12-06T10:00:00Z' }); } catch (e) { /* لا شيء */ } }
      await sleep(100);
      const e7 = testEmps.find((e) => e.id === 'e7');
      const hist2 = getHistory();
      const notifLive = hist2.some((h) => h.msg.includes('موظف حي') && h.msg.includes('تم تأكيد'));
      check('W3-21k-2: رسالة حية والتطبيق على شاشة تانية تُطبَّق وتُشعَر بلا NosiPage', !!(e7.inSt === 'تم التأكيد' && notifLive), `e7=${e7.inSt} hist=${hist2.length}`);
      // W3-21k-3: التفريغ لا يفقد الرسايل المخزّنة لو النواة لسه مش جاهزة
      // (حزمة aman-core.bundle.js بتتحمل بعد aman-ui.js — فلحظة التشغيل
      // النواة مش موجودة؛ التفريغ لازم يؤجّل بلا مسح للمخزن، والرسالة
      // الواردة في نفس اللحظة تُحفظ في صندوق الوارد المحلي).
      {
        let drainCalls = 0;
        mockPlugin.drainStoredMessages = async () => { drainCalls++; return { messages: storedMsgs }; };
        globalThis.window.amanCore = undefined;
        const r1 = await glue.drainStoredNosiMessages();
        const notDrained = (drainCalls === 0) && !!(r1 && r1.queued === true);
        const stashed = glue.processIncomingNosi({ sender: 'NOSI', body: liveBody, at: '2026-12-06T10:05:00Z' });
        const stashedOk = !!(stashed && stashed.queued === true);
        globalThis.window.amanCore = core;
        const r2 = await glue.drainStoredNosiMessages();
        const drainedAfter = (drainCalls === 1) && !!(r2 && r2.ok);
        check('W3-21k-3: التفريغ يؤجّل بلا مسح لو النواة مش جاهزة، والرسالة الواردة تُحفظ ثم تُفرَّغ بعد جاهزيتها', !!(notDrained && stashedOk && drainedAfter), `r1.queued=${r1 && r1.queued} calls=${drainCalls} r2.ok=${r2 && r2.ok}`);
      }
      _reset();
    }
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevS === undefined) delete globalThis.S; else globalThis.S = prevS;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevToday === undefined) delete globalThis.today; else globalThis.today = prevToday;
    if (prevLg === undefined) delete globalThis.lg; else globalThis.lg = prevLg;
    if (prevSave === undefined) delete globalThis.save; else globalThis.save = prevSave;
  }

  // W3-21i: بلا حدود — الفحص بلا حد زمني (لا 180 يوم افتراضياً) وبلا سقف
  // عددي، والـ receiver في الـ manifest عبر android-init.
  {
    const plug = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsPlugin.java'), 'utf8');
    const recv = readFileSync(path.join(ROOT, 'android', 'native', 'NosiSmsReceiver.java'), 'utf8');
    const initMjs = readFileSync(path.join(ROOT, 'android', 'scripts', 'android-init.mjs'), 'utf8');
    check('W3-21i: الفحص بلا حد زمني/عددي (لا 180 يوم ولا INBOX_LIMIT) والافتراضي التاريخ الكامل', plug.includes('int days = 0;') && !plug.includes('INBOX_LIMIT') && plug.includes('selection = "body LIKE ?"') && plug.includes('drainStoredMessages'));
    check('W3-21i-2: receiver رسايل الهيئة في الـ manifest عبر android-init ويخزّن في SharedPreferences', initMjs.includes('NosiSmsReceiver') && initMjs.includes('android.provider.Telephony.SMS_RECEIVED') && initMjs.includes('BROADCAST_SMS') && initMjs.includes('native/NosiSmsReceiver.java') && recv.includes('getMessagesFromIntent') && recv.includes('SharedPreferences') && recv.includes('nosi_sms'));
  }

  // W3-21j: الاشتراك العام عند تشغيل التطبيق (main.js) — والشاشة بلا
  // اشتراك معالجة (تعيد الرسم فقط عبر onNosiEvent).
  {
    let jOk = true; const jWhy = [];
    for (const plat of ['desktop', 'android']) {
      const main = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'main.js'), 'utf8');
      if (!(main.includes("import { initNosiGlobal } from './core/nosi.js'") && main.includes('initNosiGlobal()'))) { jOk = false; jWhy.push(`main.js ${plat}`); }
      const page = readFileSync(path.join(ROOT, plat, 'ui', 'src', 'NosiPage.vue'), 'utf8');
      if (page.includes('onNosiSms') || !page.includes('onNosiEvent')) { jOk = false; jWhy.push(`NosiPage ${plat}`); }
    }
    const glueSrc = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
    if (!(glueSrc.includes('export function initNosiGlobal') && glueSrc.includes('export async function drainStoredNosiMessages') && glueSrc.includes('export function processIncomingNosi') && glueSrc.includes('export function onNosiEvent') && glueSrc.includes('export function nosiPendingStored'))) { jOk = false; jWhy.push('glue exports'); }
    check('W3-21j: الاشتراك العام عند التشغيل (main.js) والشاشة بلا اشتراك معالجة', jOk, jWhy.join(', '));
  }

  // W3-21l: إلغاء المكرر الكاذب + تسجيل الغامض الدائم (15.11.14)
  // (المطابقة القديمة كانت تعدّ السجلات: موظف واحد عنده الرقم في
  // reqIn وreqOut مع بعض كان يطلع مطابقتين فيتعلم «لأكثر من موظف»
  // — فظهر ~100 مكرر كاذب، والغامض كان يتخطى بلا تسجيل فتختفي
  // القايمة بعد التطبيق. أرقام حقيقية من البيانات الحية.)
  {
    // موظفون حقيقيون (من /tmp/nosi-dup-rows.json): reqIn==reqOut
    const dupEmps = [
      { id: 'r1', name: 'محمد عبد الله احمد عبد الله', code: '62650', cid: 'c1', status: 'active', reqIn: '849143', reqOut: '849143', reqInDate: '2026-02-25', reqOutDate: '2026-02-25', inSt: '', outSt: '' },
      { id: 'r2', name: 'ابو الحسن الشاذلى ابو جبيل محمود', code: '13121', cid: 'c1', status: 'resigned', reqIn: '13025553', reqOut: '13025553', reqInDate: '2026-09-05', reqOutDate: '2026-09-05', inSt: '', outSt: '' },
      { id: 'r3', name: 'حسام حسن عبد الحميد محمد', code: '42087', cid: 'c1', status: 'active', reqIn: '13869194', reqOut: '13869194', reqInDate: '2026-09-15', reqOutDate: '2026-09-15', inSt: 'بها مشكلة', outSt: '' },
    ];
    const c1 = core.classifyNosiMessage(core.parseNosiMessage('الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260225-849143 . تم إضافة المؤمن عليه ..'), dupEmps);
    check('W3-21l-1: رقم reqIn==reqOut لموظف نشط يتطابق لموظفه الواحد (دخول) مش مكرر — 849143 محمد عبد الله', !!(c1 && c1.outcome === 'confirm' && c1.kind === 'in' && c1.empName.includes('محمد عبد الله') && c1.to === 'تم التأكيد'), `${c1 && c1.outcome}/${c1 && c1.kind}`);
    const c2 = core.classifyNosiMessage(core.parseNosiMessage('الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260905-13025553 . طلبكم قيد المراجعة.'), dupEmps);
    check('W3-21l-2: رقم reqIn==reqOut لموظف مستقيل يتطابق لموظفه الواحد (خروج) — 13025553 ابو الحسن', !!(c2 && c2.outcome === 'problem' && c2.kind === 'out' && c2.empName.includes('ابو الحسن') && c2.to === 'بها مشكلة'), `${c2 && c2.outcome}/${c2 && c2.kind}`);
    // حل النوع بالتاريخ: reqInDate != reqOutDate وreqDate يطابق واحداً فقط
    const dateEmps = [{ id: 'd1', name: 'موظف تواريخ', status: 'active', reqIn: '77777777', reqOut: '77777777', reqInDate: '2026-01-10', reqOutDate: '2026-02-20', inSt: '', outSt: '' }];
    const cD1 = core.classifyNosiMessage(core.parseNosiMessage('الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260220-77777777 . تم إضافة المؤمن عليه ..'), dateEmps);
    const cD2 = core.classifyNosiMessage(core.parseNosiMessage('الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260110-77777777 . تم إضافة المؤمن عليه ..'), dateEmps);
    check('W3-21l-3: حل النوع بتاريخ CS مقابل reqInDate/reqOutDate (خروج ثم دخول)', !!(cD1 && cD1.kind === 'out' && cD2 && cD2.kind === 'in'), `${cD1 && cD1.kind}/${cD2 && cD2.kind}`);
    // مكرر حقيقي: نفس الرقم عند موظفين مختلفين فعلاً → غامض بالموظفين
    const realDupEmps = [
      { id: 'b1', name: 'موظف أول', reqIn: '55555555', inSt: '', status: 'active' },
      { id: 'b2', name: 'موظف ثاني', reqOut: '55555555', outSt: '', status: 'resigned' },
    ];
    const cR = core.classifyNosiMessage(core.parseNosiMessage('الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260101-55555555 . تم إضافة المؤمن عليه ..'), realDupEmps);
    check('W3-21l-4: مكرر حقيقي (رقم عند موظفين مختلفين) → غامض بالموظفين المطابقين', !!(cR && cR.outcome === 'ambiguous' && (cR.employees || []).length === 2 && cR.employees.some((e) => e.name === 'موظف أول' && e.kind === 'in') && cR.employees.some((e) => e.name === 'موظف ثاني' && e.kind === 'out')), `${cR && cR.outcome} emps=${(cR.employees || []).length}`);
    // التطبيق: الغامض بيتسجل في S.nosi.ambiguous دائماً، وبيفضل بعد
    // تطبيق تصحيحات تانية؛ ورقم reqIn==reqOut بيتطبق لموظفه.
    const allEmps = [...dupEmps, ...realDupEmps];
    const storeL = { cancelled: [], unknown: [], processed: [] };
    const msgsL = [
      { text: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260225-849143 . تم إضافة المؤمن عليه ..', at: '2026-02-26T09:00:00Z' },
      { text: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260101-55555555 . تم إضافة المؤمن عليه ..', at: '2026-01-02T09:00:00Z' },
    ];
    const apL = core.applyNosiMessages(allEmps, storeL, msgsL, { today: '2026-12-06' });
    const ambL = (storeL.ambiguous || [])[0] || {};
    const eR1 = allEmps.find((e) => e.id === 'r1');
    check('W3-21l-5: التطبيق يسجّل الغامض في S.nosi.ambiguous بالموظفين والسبب ويطبّق رقم reqIn==reqOut', !!(apL && apL.ok && apL.applied === 1 && apL.ambiguous === 1 && storeL.ambiguous.length === 1 && ambL.reqNo === '55555555' && (ambL.employees || []).length === 2 && ambL.reason && eR1.inSt === 'تم التأكيد'), `applied=${apL && apL.applied} amb=${apL && apL.ambiguous} store=${storeL.ambiguous.length} r1=${eR1.inSt}`);
    const msgsL2 = [{ text: 'الهيئة القومية للتأمين الاجتماعي بخصوص طلبكم رقم : CS-20260915-13869194 . تم إضافة المؤمن عليه ..', at: '2026-09-16T09:00:00Z' }];
    const apL2 = core.applyNosiMessages(allEmps, storeL, msgsL2, { today: '2026-12-06' });
    const eR3 = allEmps.find((e) => e.id === 'r3');
    check('W3-21l-6: قايمة الغامض بتفضل موجودة بعد تطبيق تصحيحات تانية (13869194 اتأكد)', !!(apL2 && apL2.ok && storeL.ambiguous.length === 1 && storeL.ambiguous[0].reqNo === '55555555' && eR3.inSt === 'تم التأكيد'), `amb=${storeL.ambiguous.length} r3=${eR3.inSt}`);
    // الغراء والشاشة: nosiLists يرجّع ambiguous، والشاشة تعرض البطاقة الدائمة
    const glueSrcL = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'core', 'nosi.js'), 'utf8');
    check('W3-21l-7: غراء NOSI يهيّئ ambiguous ويرجّعه في nosiLists', glueSrcL.includes('ambiguous: []') && glueSrcL.includes('ambiguousCount'));
    const pageD = readFileSync(path.join(ROOT, 'desktop', 'ui', 'src', 'NosiPage.vue'), 'utf8');
    check('W3-21l-8: شاشة رسايل الهيئة تعرض بطاقة «أرقام تحتاج مراجعة» الدائمة من lists.ambiguous', pageD.includes('أرقام تحتاج مراجعة') && pageD.includes('lists.ambiguous') && pageD.includes('lists.ambiguousCount') && pageD.includes('preview.ambiguous'));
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
