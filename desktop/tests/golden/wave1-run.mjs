#!/usr/bin/env node
// اختبارات ذهبية لتقوية حساب المستخدم الواحد — الموجة 1.
// الفكرة: كتلة المصادقة تعيش داخل سكربت index.html (hp/hpVerify/loginDelay/
// loginFail/loginOk/loginWait/sess/sessRead/sessValid)، ودالة derive تعيش في
// aman-v17-lock.js؛ فالمشغّل يستخرج نص المصدر الحقيقي حرفيًا من
// desktop/index.html وandroid/index.html (ومن ملفي القفل) ويشغّله في node
// على حالات ثابتة اصطناعية تمامًا (wave1-cases.json) ويقارن الناتج بالمخرجات
// المتوقعة المحفوظة (wave1-expected.json). بلا متصفح وبلا اعتماديات.
// الاستخدام (من مجلد desktop):  node tests/golden/wave1-run.mjs [--root <جذر المستودع>] [--update]
// --update يعيد توليد wave1-expected.json من الكود الحالي — راجع الفرق قبل تثبيته.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const updateMode = args.includes('--update');
let rootArg = null;
const ri = args.indexOf('--root');
if (ri >= 0 && args[ri + 1]) rootArg = args[ri + 1];
const ROOT = rootArg ? path.resolve(rootArg) : path.resolve(HERE, '..', '..', '..');
const CASES_PATH = path.join(HERE, 'wave1-cases.json');
const EXPECTED_PATH = path.join(HERE, 'wave1-expected.json');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) {
    pass++;
    console.log(`✔ ${name}`);
  } else {
    fail++;
    console.log(`✘ ${name}${detail ? ' — ' + detail : ''}`);
  }
  return ok;
}

// ---------- أدوات مساعدة ----------
function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
}
const enc = new TextEncoder();
const hexOf = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
// تطبيقات مرجعية مستقلة (WebCrypto القياسي) — لا تعيد استخدام كود التطبيق.
async function refPbkdf2(pw, salt, iters) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hexOf(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: iters }, key, 256));
}
async function refSha256(pw, salt) {
  return hexOf(await crypto.subtle.digest('SHA-256', enc.encode(salt + ':' + pw)));
}
function refDjb2(pw, salt) {
  let h = 5381;
  for (const c of salt + pw) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return 'x' + h;
}
async function storedHash(c) {
  if (c.format === 'pbkdf2') return 'pbkdf2$150000$' + await refPbkdf2(c.storedPw, c.salt, 150000);
  if (c.format === 'sha256') return await refSha256(c.storedPw, c.salt);
  if (c.format === 'djb2') return refDjb2(c.storedPw, c.salt);
  if (c.format === 'unknown') return 'argon2$v=19$m=65536,t=3,p=4$abc$def';
  return '';
}

// ---------- استخراج نص المصدر الحقيقي ----------
function mustFind(src, re, what, file) {
  const m = src.match(re);
  if (!m) throw new Error(`تعذّر استخراج ${what} من ${file} — تغيّر شكل الكود؟ راجع tests/golden/wave1-run.mjs`);
  return m[0];
}
function extractAuth(html, file) {
  const m = html.match(/\/\*== wave1-auth:start ==\*\/([\s\S]*?)\/\*== wave1-auth:end ==\*\//);
  if (!m) throw new Error(`تعذّر استخراج كتلة المصادقة (الموجة 1) من ${file} — تغيّر شكل الكود؟ راجع tests/golden/wave1-run.mjs`);
  return m[1];
}
function extractDerive(js, file) {
  const parts = {
    hex: mustFind(js, /const hex = \(u8\) =>[^\n]*/, 'hex', file),
    subtle: mustFind(js, /const subtle = \(\) =>[^\n]*/, 'subtle', file),
    derive: mustFind(js, /async function derive\(pin, salt, iters\) \{[\s\S]*?\n  \}/, 'derive', file),
  };
  return Object.values(parts).join('\n');
}

const USERS = [{ u: 'ashraf', name: 'أشرف', sv: 2, salt: 's', hash: 'h' }];
function makeEngine(src) {
  const ls = makeStorage();
  const ss = makeStorage();
  const factory = new Function(
    'US', 'SK', 'localStorage', 'sessionStorage',
    `${src}\n;return { hp, hp2, hpVerify, loginDelay, loginFail, loginOk, loginWait, sess, sessRead, sessValid, PBKDF2_ITERS, HP2_TAG, SESS_DAYS, LOGIN_TRY };`,
  );
  return { eng: factory(() => USERS, 'ins_sess', ls, ss), ls, ss };
}

// ---------- التشغيل ----------
const cases = JSON.parse(readFileSync(CASES_PATH, 'utf-8'));
const expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf-8'));

const deskHtml = readFileSync(path.join(ROOT, 'desktop', 'index.html'), 'utf-8');
const andrHtml = readFileSync(path.join(ROOT, 'android', 'index.html'), 'utf-8');
const deskLock = readFileSync(path.join(ROOT, 'desktop', 'src', 'merge', 'aman-v17-lock.js'), 'utf-8');
const andrLock = readFileSync(path.join(ROOT, 'android', 'src', 'merge', 'aman-v17-lock.js'), 'utf-8');

const deskSrc = extractAuth(deskHtml, 'desktop/index.html');
const andrSrc = extractAuth(andrHtml, 'android/index.html');
const deskDerive = extractDerive(deskLock, 'desktop/src/merge/aman-v17-lock.js');
const andrDerive = extractDerive(andrLock, 'android/src/merge/aman-v17-lock.js');

check('مصدر كتلة المصادقة متطابق بين الديسكتوب والأندرويد', deskSrc === andrSrc);
check('مصدر derive في القفل متطابق بين الديسكتوب والأندرويد', deskDerive === andrDerive);

const builtD0 = makeEngine(deskSrc);
const engD = builtD0.eng;
const builtA0 = makeEngine(andrSrc);
const engA = builtA0.eng;

// ---------- 1) الثوابت ----------
check(`PBKDF2_ITERS = ${expected.meta.iters}`, engD.PBKDF2_ITERS === expected.meta.iters);
check(`HP2_TAG = ${expected.meta.tag}`, engD.HP2_TAG === expected.meta.tag);
check(`SESS_DAYS = ${expected.meta.rememberDays} (جلسة «تذكرني» 7 أيام)`, engD.SESS_DAYS === expected.meta.rememberDays);

// ---------- 2) derive القفل = PBKDF2 القياسي ----------
{
  const factory = new Function(`${deskDerive}\n;return { derive };`);
  const { derive } = factory();
  globalThis.window = { crypto: globalThis.crypto };
  let got;
  try {
    got = await derive('s3cret-xyz', 'aabbccddeeff00112233445566778899', 150000);
  } finally {
    delete globalThis.window;
  }
  const ref = await refPbkdf2('s3cret-xyz', 'aabbccddeeff00112233445566778899', 150000);
  check('derive في القفل تطابق PBKDF2 القياسي (نفس المعاملات تُعاد استخدامها لكلمات السر)', got === ref, got === ref ? '' : 'derive لا تطابق المرجع المستقل');
}

// ---------- 3) جدول التأخير المتصاعد ----------
{
  const out = [];
  cases.delays.forEach((c) => {
    const got = engD.loginDelay(c.n);
    if (got !== c.d) out.push(`n=${c.n}: ${got} بدل ${c.d}`);
  });
  check(`loginDelay: 0 قبل 3 محاولات، 30ث ← 3، 15د ← 5، ساعة ← 8، تصاعد حتى 24 ساعة كحد أقصى (بلا قفل دائم)`, out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 4) تدفق القفل الزمني (المنصتان) ----------
// الانتظار يُقاس بالثواني المُقربة لأعلى، فيُسمح بفرق ثانية واحدة لزمن التنفيذ.
async function lockoutFlow(eng) {
  const out = {};
  const failN = (n) => { for (let i = 0; i < n; i++) eng.loginFail('u1'); };
  failN(3); out.after3 = eng.loginWait('u1');
  failN(2); out.after5 = eng.loginWait('u1');
  failN(3); out.after8 = eng.loginWait('u1');
  failN(2); out.after10 = eng.loginWait('u1');
  eng.loginOk('u1'); out.afterClear = eng.loginWait('u1');
  out.max = eng.loginDelay(1000);
  return out;
}
function lockoutDiffs(got, exp) {
  const out = [];
  for (const k of ['after3', 'after5', 'after8', 'after10']) {
    if (Math.abs(got[k] - exp[k]) > 1) out.push(`${k}: ${got[k]} بدل ${exp[k]}`);
  }
  if (got.afterClear !== exp.afterClear) out.push(`afterClear: ${got.afterClear} بدل ${exp.afterClear}`);
  if (got.max !== exp.max) out.push(`max: ${got.max} بدل ${exp.max}`);
  return out;
}
{
  const gotD = await lockoutFlow(engD);
  const outD = lockoutDiffs(gotD, expected.lockout);
  check('[desktop] تدفق القفل: انتظار بعد 3/5/8/10 محاولات، وصفر بعد دخول ناجح، و24 ساعة كحد أقصى', outD.length === 0, outD.slice(0, 3).join(' | '));
  const gotA = await lockoutFlow(engA);
  const outA = lockoutDiffs(gotA, expected.lockout);
  check('[android] تدفق القفل: انتظار بعد 3/5/8/10 محاولات، وصفر بعد دخول ناجح، و24 ساعة كحد أقصى', outA.length === 0, outA.slice(0, 3).join(' | '));
}

// ---------- 5) صلاحية الجلسة ----------
{
  const out = [];
  cases.sessions.forEach((c) => {
    const got = engD.sessValid(c.s, c.now);
    if (got !== c.want) out.push(`${c.name}: ${got} بدل ${c.want}`);
  });
  check('sessValid: «تذكرني» صالحة/منتهية، وبلا انتهاء صالحة، وnull بلا جلسة', out.length === 0, out.slice(0, 3).join(' | '));
}

// ---------- 6) دورة الجلسة الكاملة (المنصتان) ----------
function sessFlow(eng, ls, ss) {
  const now = Date.now();
  eng.sess('ashraf', true);
  const o = JSON.parse(ls.getItem('ins_sess'));
  const remember = {
    expDays: Math.round(((o.exp - now) / 864e5) * 100) / 100,
    sv: o.sv,
    u: o.u,
    valid: eng.sessValid(eng.sessRead()),
    ssEmpty: ss.getItem('ins_sess') === null,
  };
  eng.sess('ashraf', false);
  const o2 = JSON.parse(ss.getItem('ins_sess'));
  const normal = { exp: o2.exp, u: o2.u, sv: o2.sv, lsEmpty: ls.getItem('ins_sess') === null };
  ss.setItem('ins_sess', 'ashraf');
  const legacy = eng.sessRead();
  const legacyValid = eng.sessValid(legacy);
  eng.sess('ashraf', true);
  const o3 = JSON.parse(ls.getItem('ins_sess'));
  o3.exp = Date.now() - 1000;
  ls.setItem('ins_sess', JSON.stringify(o3));
  const expiredValid = eng.sessValid(eng.sessRead());
  return { remember, normal, legacy, legacyValid, expiredValid };
}
function sessDiffs(got, exp) {
  const out = [];
  if (got.remember.expDays !== exp.sessRoundTrip.rememberExpDays) out.push(`remember.expDays: ${got.remember.expDays} بدل ${exp.sessRoundTrip.rememberExpDays}`);
  if (got.remember.sv !== exp.sessRoundTrip.rememberSv) out.push(`remember.sv: ${got.remember.sv} بدل ${exp.sessRoundTrip.rememberSv}`);
  if (got.remember.u !== 'ashraf') out.push(`remember.u: ${got.remember.u} بدل ashraf`);
  if (got.remember.valid !== 'ok') out.push(`remember.valid: ${got.remember.valid} بدل ok`);
  if (!got.remember.ssEmpty) out.push('remember: الجلسة العادية يجب أن تبقى فارغة');
  if (got.normal.exp !== exp.sessRoundTrip.normalExp) out.push(`normal.exp: ${got.normal.exp} بدل ${exp.sessRoundTrip.normalExp}`);
  if (got.normal.u !== 'ashraf' || got.normal.sv !== 2) out.push(`normal: ${JSON.stringify(got.normal)}`);
  if (!got.normal.lsEmpty) out.push('normal: جلسة «تذكرني» يجب أن تُمسح عند دخول بلا تذكر');
  if (!got.legacy.legacy || got.legacy.u !== 'ashraf') out.push(`legacy: ${JSON.stringify(got.legacy)}`);
  if (got.legacyValid !== exp.sessRoundTrip.legacyValid) out.push(`legacyValid: ${got.legacyValid} بدل ${exp.sessRoundTrip.legacyValid}`);
  if (got.expiredValid !== 'expired') out.push(`expiredValid: ${got.expiredValid} بدل expired`);
  return out;
}
// دورة الجلسة تحتاج نفس نسخة التخزين التي بُني بها المحرك، فتُبنى محركات طازجة لها.
const builtD = makeEngine(deskSrc);
const sessGotD = sessFlow(builtD.eng, builtD.ls, builtD.ss);
const builtA = makeEngine(andrSrc);
const sessGotA = sessFlow(builtA.eng, builtA.ls, builtA.ss);
{
  const outD = sessDiffs(sessGotD, expected);
  check('[desktop] دورة الجلسة: «تذكرني» 7 أيام بإصدار، وعادية بلا انتهاء، وقديمة نصية تُقبل', outD.length === 0, outD.slice(0, 3).join(' | '));
  const outA = sessDiffs(sessGotA, expected);
  check('[android] دورة الجلسة: «تذكرني» 7 أيام بإصدار، وعادية بلا انتهاء، وقديمة نصية تُقبل', outA.length === 0, outA.slice(0, 3).join(' | '));
}

// ---------- 7) كلمات السر: كل الصيغ (المنصتان) ----------
async function passwordDiffs(eng) {
  const out = [];
  for (const c of cases.passwords) {
    const stored = await storedHash(c);
    const v = await eng.hpVerify(c.pw, { hash: stored, salt: c.salt });
    if (v.ok !== c.ok || v.needsUpgrade !== c.needsUpgrade) {
      out.push(`${c.name}: ok=${v.ok}/needsUpgrade=${v.needsUpgrade} بدل ok=${c.ok}/needsUpgrade=${c.needsUpgrade}`);
    }
    if (c.format === 'pbkdf2') {
      const h = await eng.hp(c.pw, c.salt);
      if ((h === stored) !== c.ok) out.push(`${c.name}: hp() ${h === stored ? 'تطابق' : 'لا تطابق'} المخزون رغم ok=${c.ok}`);
    }
  }
  return out;
}
{
  const outD = await passwordDiffs(engD);
  check('[desktop] hpVerify: PBKDF2 صح/خطأ، وSHA-256 وdjb2 القديمتان تُقبلان مع الترقية، والمجهولة والفارغة تُرفضان', outD.length === 0, outD.slice(0, 3).join(' | '));
  const outA = await passwordDiffs(engA);
  check('[android] hpVerify: PBKDF2 صح/خطأ، وSHA-256 وdjb2 القديمتان تُقبلان مع الترقية، والمجهولة والفارغة تُرفضان', outA.length === 0, outA.slice(0, 3).join(' | '));
}

// ---------- 8) شاشة الدخول: بلا تسجيل ذاتي ----------
check('شاشة الدخول بلا رابط «تسجيل مستخدم جديد» (ديسكتوب)', !deskHtml.includes('showLogin("reg")'));
check('شاشة الدخول بلا رابط «تسجيل مستخدم جديد» (أندرويد)', !andrHtml.includes('showLogin("reg")'));
check('شاشة الدخول تنص على أن الحسابات تُنشأ من الإعدادات (ديسكتوب)', deskHtml.includes('الحسابات تُنشأ من الإعدادات بواسطة مدير النظام'));
check('شاشة الدخول تنص على أن الحسابات تُنشأ من الإعدادات (أندرويد)', andrHtml.includes('الحسابات تُنشأ من الإعدادات بواسطة مدير النظام'));

// ---------- 9) hp2 يعيد استخدام derive القفل عند توفره ----------
{
  globalThis.window = { amanPbkdf2: async (p, s, i) => `stub:${p}:${i}` };
  let got;
  let gotHp;
  try {
    got = await engD.hp2('pw', 'salt');
    gotHp = await engD.hp('pw', 'salt');
  } finally {
    delete globalThis.window;
  }
  check('hp2 يعيد استخدام window.amanPbkdf2 (دالة القفل) عند توفره', got === 'stub:pw:150000' && gotHp === 'pbkdf2$150000$stub:pw:150000', `hp2=${got} hp=${gotHp}`);
}

// ---------- وضع التحديث ----------
if (updateMode) {
  const fresh = {
    meta: {
      iters: engD.PBKDF2_ITERS,
      tag: engD.HP2_TAG,
      rememberDays: engD.SESS_DAYS,
      maxDelaySeconds: engD.loginDelay(1000),
    },
    delays: cases.delays.map((c) => ({ n: c.n, d: engD.loginDelay(c.n) })),
    lockout: {
      after3: engD.loginDelay(3),
      after5: engD.loginDelay(5),
      after8: engD.loginDelay(8),
      after10: engD.loginDelay(10),
      afterClear: 0,
      max: engD.loginDelay(1000),
    },
    sessions: cases.sessions.map((c) => ({ name: c.name, want: engD.sessValid(c.s, c.now) })),
    sessRoundTrip: {
      rememberExpDays: engD.SESS_DAYS,
      rememberSv: USERS[0].sv,
      normalExp: 0,
      legacyValid: 'ok',
    },
    passwords: [],
  };
  for (const c of cases.passwords) {
    const stored = await storedHash(c);
    const v = await engD.hpVerify(c.pw, { hash: stored, salt: c.salt });
    fresh.passwords.push({ name: c.name, ok: v.ok, needsUpgrade: v.needsUpgrade });
  }
  const sortDeep = (v) => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
    }
    return v;
  };
  const review = [];
  const diffs = (a, b, where, out) => {
    if (Array.isArray(b)) {
      if (!Array.isArray(a) || a.length !== b.length) { out.push(`${where}: الطول ${Array.isArray(a) ? a.length : typeof a} بدل ${b.length}`); return; }
      b.forEach((e, i) => diffs(a[i], e, `${where}[${i}]`, out));
      return;
    }
    if (b !== null && typeof b === 'object') {
      for (const k of Object.keys(b)) diffs(a ? a[k] : undefined, b[k], `${where}.${k}`, out);
      return;
    }
    if (a !== b) out.push(`${where}: ${JSON.stringify(a)} بدل ${JSON.stringify(b)}`);
  };
  diffs(fresh, expected, 'expected', review);
  writeFileSync(EXPECTED_PATH, `${JSON.stringify(sortDeep(fresh), null, 2)}\n`, 'utf-8');
  if (review.length === 0) console.log('wave1-expected.json أُعيد توليده — بلا أي فرق عن السابق');
  else console.log(`wave1-expected.json أُعيد توليده — راجع هذه الفروق قبل تثبيتها:\n${review.map((r) => `  • ${r}`).join('\n')}`);
  console.log(`== golden-wave1: ${pass} passed • ${fail} failed (وضع التحديث)`);
  process.exit(0);
}

console.log(`== golden-wave1: ${pass} passed • ${fail} failed`);
process.exit(fail ? 1 : 0);
