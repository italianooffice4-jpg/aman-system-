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

// ================= التحديث والخلاصة =================
if (updateMode) {
  const merged = { ...expected, ...freshExpected };
  writeFileSync(EXPECTED_PATH, JSON.stringify(merged, null, 2) + '\n');
  console.log(`\n--update: حُدّث ${EXPECTED_PATH} (راجع الفروق قبل تثبيتها)`);
}
console.log(`\n== wave3: نجح ${pass} • فشل ${fail}`);
process.exit(fail > 0 ? 1 : 0);
