// المساعد الصوتي + الإملاء الصوتي + «ابعتها لأمان» + وضع التأمينات
// + التسجيل بمحادثة (15.11.21).
// منطق نقي بلا DOM وبلا Capacitor وبلا شبكة — يُختبَر ذهبياً من
// desktop/tests/golden/voice-run.mjs.
// القواعد:
//   - البحث الصوتي فوق بيانات التطبيق المحمَّلة أصلاً (موظفون، طلبات،
//     شركات، مستندات، سيارات، مهام) — لا محرك بحث ثانٍ ولا فهرس جديد.
//   - التطبيع هو نفسه normalizeSearchText (أرقام مشرقية ← غربية،
//     أإآ ← ا، ى ← ي، ة ← ه) بعد إزالة التشكيل والتطويل — أي اختلاف
//     عن nz() في index.html يعني نتائج بحث مختلفة.
//   - الأرقام تُقال رقماً رقماً؛ وكلمات الأعداد العربية تُحوَّل لأرقام.
//   - البحث بالرقم القومي/التأميني مقفل افتراضياً (ins_voice_sensitive)
//     لأن الصوت قد يُرسل إلى خوادم جوجل عند توفر الإنترنت.
//   - لا نطق لأرقام قومية ولا أجور بصوت عالٍ أبداً — الرد على الشاشة.
//   - لا حفظ تلقائي من الإملاء أو المشاركة أو المحادثة — مراجعة ثم «تأكيد».
import { normalizeSearchText } from './normalize.js';
import { fileNumberMap } from './fileno.js';

export const VOICE_LANG = 'ar-EG';
export const VOICE_TTS_KEY = 'ins_voice_tts';
export const VOICE_SENSITIVE_KEY = 'ins_voice_sensitive';
export const ONBOARD_DRAFT_KEY = 'ins_onboard_draft';
export const VOICE_MIN_WAGE_FALLBACK = 2700;

// ---------- تطبيع نص صوتي ----------
// إزالة التشكيل والتطويل أولاً، ثم نفس قواعد normalizeSearchText.
export function normalizeVoiceText(s) {
  return normalizeSearchText(
    String(s ?? '')
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, ''),
  );
}

// ---------- كلمات الأعداد العربية ← أرقام ----------
// لهجة مصرية + فصحى: «واحد سبعة تسعة» رقماً رقماً، و«أربعمية
// وخمسين» عدداً كاملاً، و«تلاتة آلاف وميتين» مركباً.
// المفاتيح بصيغتها المطبَّعة (نفس normalizeVoiceText: أ→ا، ة→ه، ى→ي)
// وإلا لن تطابق الكلمات بعد التطبيع أبداً.
const AR_ONES = {
  صفر: 0, واحد: 1, واحده: 1, اثنان: 2, اثنين: 2, اتنين: 2,
  ثلاثه: 3, تلاته: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7,
  ثمانيه: 8, تمانيه: 8, تسعه: 9,
};
const AR_TENS = {
  عشره: 10, عشرين: 20, ثلاثين: 30, تلاتين: 30, اربعين: 40,
  خمسين: 50, ستين: 60, سبعين: 70, ثمانين: 80, تمانين: 80, تسعين: 90,
};
const AR_HUNDREDS = {
  ميه: 100, ميتان: 200, ثلاثميه: 300, تلتميه: 300,
  اربعميه: 400, خمسميه: 500, ستميه: 600,
  سبعميه: 700, ثمانميه: 800, تمنميه: 800,
  تسعميه: 900,
};
const AR_THOUSANDS = {
  الف: 1000, الفان: 2000, الفين: 2000,
};
const AR_WORD_NUM = { ...AR_ONES, ...AR_TENS, ...AR_HUNDREDS, ...AR_THOUSANDS };

// «ثلاثة آلاف» / «خمسة ملايين»: الكلمة مضاعِف لما قبلها.
const AR_MULT = { الاف: 1000, الف: 1000, مليون: 1000000, ملايين: 1000000 };

// يحوّل جملة أعداد منطوقة إلى عدد صحيح، أو null إن لم تكن أعداداً.
// إن كانت كل الكلمات أرقاماً مفردة (0-9) يُرجعها متلاصقة (رقماً رقماً).
export function arWordsToNumber(text) {
  const norm = normalizeVoiceText(text);
  if (!norm) return null;
  let toks = norm.split(' ').filter(Boolean).map((t) => (t.startsWith('و') && t.length > 1 && AR_WORD_NUM[t.slice(1)] != null ? t.slice(1) : t));
  toks = toks.filter((t) => t !== 'و');
  if (!toks.length || toks.some((t) => AR_WORD_NUM[t] == null && AR_MULT[t] == null)) return null;
  // رقماً رقماً: كل الكلمات مفردة (0-9) وعددها 2 على الأقل.
  if (toks.length >= 2 && toks.every((t) => AR_ONES[t] != null)) {
    return { value: parseInt(toks.map((t) => String(AR_ONES[t])).join(''), 10), digits: toks.map((t) => String(AR_ONES[t])).join(''), byDigit: true };
  }
  let result = 0;
  let cur = 0;
  for (const t of toks) {
    if (AR_MULT[t] != null) {
      const base = cur > 0 ? cur : 1;
      result += base * AR_MULT[t];
      cur = 0;
    } else {
      cur += AR_WORD_NUM[t];
    }
  }
  result += cur;
  return { value: result, digits: String(result), byDigit: false };
}

// يستخرج سلاسل الأرقام من نص منطوق: أرقام مكتوبة (مشرقية/غربية)
// وكلمات أعداد. يرجع الأطول أولاً (بلا تكرار).
export function digitsFromSpeech(text) {
  const norm = normalizeVoiceText(text);
  const out = [];
  const push = (d) => { if (d && /^\d+$/.test(d) && !out.includes(d)) out.push(d); };
  // 1) أرقام مكتوبة (قد تتخللها مسافات/شرطات: «1 7 9 5» ← «1795»).
  const m = norm.match(/\d[\d\s\-.,،]{0,24}\d|\d/g) || [];
  m.forEach((x) => push(x.replace(/\D/g, '')));
  // 2) كلمات أعداد: الجملة كلها، ثم كل نافذة كلمات متتالية.
  const toks = norm.split(' ').filter(Boolean);
  const whole = arWordsToNumber(norm);
  if (whole) push(whole.digits);
  for (let n = toks.length; n >= 2; n--) {
    for (let i = 0; i + n <= toks.length; i++) {
      const r = arWordsToNumber(toks.slice(i, i + n).join(' '));
      if (r) push(r.digits);
    }
  }
  // الأطول أولاً، وتُحذف أي سلسلة هي جزء من سلسلة أطول (نوافذ الكلمات
  // الفرعية) حتى لا تطابق أرقاماً قصيرة وهمية في البحث.
  const sorted = out.sort((a, b) => b.length - a.length || b.localeCompare(a));
  const kept = [];
  for (const d of sorted) {
    if (!kept.some((k) => k.includes(d))) kept.push(d);
  }
  return kept;
}

// ---------- التحقق الشكلي من الرقم القومي ----------
// 14 رقماً، قرن 2/3، تاريخ ميلاد صحيح غير مستقبلي. (بلا خريطة
// المحافظات — المراجعة البشرية قبل الحفظ تغطي الباقي.)
export function isNidShape(id) {
  if (!/^\d{14}$/.test(id || '')) return false;
  const c = id[0];
  if (c !== '2' && c !== '3') return false;
  const y = (c === '2' ? 1900 : 2000) + +id.slice(1, 3);
  const mo = +id.slice(3, 5);
  const d = +id.slice(5, 7);
  const b = new Date(y, mo - 1, d);
  return b.getFullYear() === y && b.getMonth() === mo - 1 && b.getDate() === d && b <= new Date();
}

// ---------- الأوامر الثابتة ----------
// الصفحات الـ 12 في التطبيق (NAV + Vue). «افتح/روح/هات/اعرض» + اسم
// الصفحة، و«رجوع» للوحة التحكم، و«رسايل الهيئة» لشاشة الهيئة.
export const VOICE_COMMANDS = [
  { keys: ['لوحه التحكم', 'الرئيسيه', 'الصفحه الرئيسيه', 'البدايه'], page: 'dash', label: 'لوحة التحكم' },
  { keys: ['الشركات', 'شركه'], page: 'comp', label: 'الشركات' },
  { keys: ['المؤمن عليهم', 'الموظفين', 'الموظف', 'المؤمن عليه'], page: 'emp', label: 'الموظفون المؤمن عليهم' },
  { keys: ['طلبات الدخول', 'طلبات الالتحاق', 'طلب دخول', 'الطلبات'], page: 'req', label: 'طلبات الدخول' },
  { keys: ['مطابقه كشوف المرتبات', 'مطابقه المرتبات', 'الكشوف', 'المرتبات'], page: 'rec', label: 'مطابقة كشوف المرتبات' },
  { keys: ['التقارير الماليه', 'التقارير', 'الماليه'], page: 'fin', label: 'التقارير المالية' },
  { keys: ['سجل العمليات', 'السجل', 'العمليات'], page: 'log', label: 'سجل العمليات' },
  { keys: ['الاعدادات', 'الضبط'], page: 'set', label: 'الإعدادات' },
  { keys: ['تراخيص السيارات', 'السيارات', 'العربيات', 'التراخيص'], page: 'cars', label: 'تراخيص السيارات' },
  { keys: ['المساعد الشخصي', 'المهام'], page: 'asst', label: 'المساعد الشخصي' },
  { keys: ['استمارات التامينات', 'الاستمارات', 'النموذج'], page: 'frm', label: 'استمارات التأمينات' },
  { keys: ['رسايل الهيئه', 'رسائل الهيئه', 'الهيئه', 'رسايل التامينات'], page: 'nosi', label: 'رسايل الهيئة' },
];
const CMD_VERBS = ['افتح', 'افتحي', 'روح', 'هات', 'اعرض', 'اعرضي', 'وديني', 'اظهر'];

// يرجع {page,label} إن كان النص أمر تنقّل معروفاً، وإلا null.
// «رجوع» وحدها ← لوحة التحكم.
export function routeVoiceCommand(text) {
  const q = normalizeVoiceText(text);
  if (!q) return null;
  if (q === 'رجوع' || q === 'رجوع للرئيسيه') return { page: 'dash', label: 'لوحة التحكم' };
  for (const c of VOICE_COMMANDS) {
    for (const k of c.keys) {
      if (q === k || CMD_VERBS.some((v) => q === v + ' ' + k)) {
        return { page: c.page, label: c.label };
      }
    }
  }
  // «افتح شركة النور»: أمر بصفحة + قيد (يُمرَّر القيد للبحث العام).
  for (const c of VOICE_COMMANDS) {
    for (const k of c.keys) {
      for (const v of CMD_VERBS) {
        if (q.startsWith(v + ' ' + k + ' ')) {
          return { page: c.page, label: c.label, rest: q.slice((v + ' ' + k + ' ').length) };
        }
      }
    }
  }
  return null;
}

// ---------- البحث الصوتي العام ----------
// data: {emps, companies, reqs, cars, tasks}
// opts: {allowSensitive=false} — البحث بالرقم القومي/التأميني مقفل
// افتراضياً؛ الكود وأرقام الطلبات متاحة دائماً.
// يرجع [{type:'emp'|'company'|'req'|'car'|'task', id, label, sub, field, score}]
// مرتبة بالأقوى، بحد 8.
function scoreTokens(qtoks, hay) {
  let s = 0;
  let hit = 0;
  const words = hay.split(' ').filter(Boolean);
  for (const t of qtoks) {
    if (!t) continue;
    if (hay.includes(t)) { s += 10; hit++; continue; }
    if (words.some((w) => w.startsWith(t))) { s += 7; hit++; continue; }
    // مطابقة جزئية: أول 3 حروف مشتركة (للأسماء المسموعة ناقصة).
    if (t.length >= 4 && words.some((w) => w.slice(0, 3) === t.slice(0, 3))) { s += 4; hit++; }
  }
  return { score: s, hit };
}

export function searchVoice(query, data, opts) {
  const o = opts || {};
  const q = normalizeVoiceText(query);
  if (!q) return [];
  const d = data || {};
  const emps = d.emps || [];
  const companies = d.companies || [];
  const reqs = d.reqs || [];
  const cars = d.cars || [];
  const tasks = d.tasks || [];
  const cname = (id) => (companies.find((c) => c.id === id) || {}).name || '';
  const results = [];
  const push = (r) => { if (r.score > 0) results.push(r); };

  // 1) استعلام رقمي: أرقام مكتوبة أو منطوقة (رقماً رقماً أو كلمات).
  // «ملف N» / «رقم الملف N» / #N بحث برقم الملف فقط؛ والرقم المجرد
  // يطابق رقم الملف أيضاً (الأدق أولاً) بجانب الكود وأرقام الطلبات.
  const fileM = /^(?:ملف|رقم الملف|file|#)\s*(.+)$/i.exec(q);
  const numQ = fileM ? fileM[1].trim() : q;
  const digits = digitsFromSpeech(numQ);
  const qtoks = numQ.split(' ').filter(Boolean);
  const isMostlyDigits = digits.length > 0 && qtoks.every((t) => /^\d+$/.test(t) || arWordsToNumber(t) != null);
  if (isMostlyDigits) {
    const numFields = [
      ['code', 'الكود'], ['reqIn', 'طلب الالتحاق'], ['reqOut', 'طلب الاستقالة'],
    ];
    if (o.allowSensitive) numFields.push(['insno', 'الرقم التأميني'], ['nid', 'الرقم القومي']);
    const fnm = fileNumberMap({ emps, cfg: d.cfg || {} });
    for (const dg of digits) {
      for (const e of emps) {
        const fno = String(fnm.get(e.id) || '');
        if (fno) {
          if (fno === dg) push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · رقم الملف ' + fno, field: 'رقم الملف', score: 110 });
          else if (!fileM && dg.length >= 2 && fno.startsWith(dg)) push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · رقم الملف ' + fno, field: 'رقم الملف', score: 60 });
        }
        if (fileM) continue;
        for (const [k, label] of numFields) {
          const v = String(e[k] || '');
          if (!v) continue;
          if (v === dg) push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · ' + label + ' ' + v, field: label, score: 100 });
          else if (v.startsWith(dg) && dg.length >= 3) push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · ' + label + ' ' + v, field: label, score: 70 });
          else if (dg.length === 4 && v.endsWith(dg)) push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · ' + label + ' ' + v + ' (آخر 4 أرقام)', field: label, score: 50 });
        }
      }
      for (const r of reqs) {
        if (String(r.code || '') === dg) push({ type: 'req', id: r.id, label: r.name, sub: 'طلب دخول · الكود ' + dg, field: 'الكود', score: 90 });
      }
    }
    if (results.length) {
      return results.sort((a, b) => b.score - a.score || String(a.label).localeCompare(String(b.label), 'ar')).slice(0, 8);
    }
    // رقم بلا مطابقة: لا نرجع نتائج نصية وهمية.
    return [{ type: 'none', id: '', label: '', sub: '', field: '', score: 0, noMatch: true, digits: digits[0] || '' }];
  }

  // 2) بحث نصي تقريبي فوق نص البحث المطبَّع لكل سجل.
  const hayOf = (o2) => {
    const p = [];
    for (const k in o2) {
      const v = o2[k];
      if (['id', 'docs', '_u', 'photo', 'hist', 'nf', 'rows', 'sn'].includes(k) || v === '' || v == null || typeof v === 'object') continue;
      p.push(String(v));
    }
    return normalizeVoiceText(p.join(' '));
  };
  for (const e of emps) {
    const hay = hayOf(e) + ' ' + normalizeVoiceText(cname(e.cid)) + ' ' + normalizeVoiceText((e.docs || []).map((x) => x.name + ' ' + (x.kind || '')).join(' '));
    const { score, hit } = scoreTokens(qtoks, hay);
    let s = score;
    if (hit === qtoks.length && qtoks.length > 0) s += 15;
    if (hay.includes(q)) s += 25;
    push({ type: 'emp', id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · ' + (e.job || '') + (e.insno ? ' · ' + e.insno : ''), field: '', score: s });
  }
  for (const c of companies) {
    const hay = normalizeVoiceText((c.name || '') + ' ' + (c.no || '') + ' ' + (c.comReg || '') + ' ' + (c.comRegU || ''));
    const { score, hit } = scoreTokens(qtoks, hay);
    let s = score;
    if (hit === qtoks.length && qtoks.length > 0) s += 15;
    if (hay.includes(q)) s += 25;
    push({ type: 'company', id: c.id, label: c.name, sub: 'شركة · رقم المنشأة ' + (c.no || '—'), field: '', score: s });
  }
  for (const r of reqs) {
    const hay = normalizeVoiceText((r.name || '') + ' ' + (r.code || '') + ' ' + (r.job || '') + ' ' + (r.cname || ''));
    const { score, hit } = scoreTokens(qtoks, hay);
    let s = score;
    if (hit === qtoks.length && qtoks.length > 0) s += 15;
    push({ type: 'req', id: r.id, label: r.name, sub: 'طلب دخول · ' + (r.job || '') + ' · ' + (r.status || ''), field: '', score: s });
  }
  for (const car of cars) {
    const hay = normalizeVoiceText((car.plate || '') + ' ' + (car.type || ''));
    const { score } = scoreTokens(qtoks, hay);
    push({ type: 'car', id: car.id, label: car.plate, sub: 'سيارة · ' + (car.type || ''), field: '', score });
  }
  for (const t of tasks) {
    const hay = normalizeVoiceText(t.title || '');
    const { score } = scoreTokens(qtoks, hay);
    push({ type: 'task', id: t.id, label: t.title, sub: 'مهمة', field: '', score });
  }
  // أزل الضعيف: لازم كل كلمة في الاستعلام لها أثر، أو عبارة كاملة.
  const kept = results.filter((r) => r.score >= 14);
  kept.sort((a, b) => b.score - a.score || String(a.label).localeCompare(String(b.label), 'ar'));
  return kept.slice(0, 8);
}

// ---------- الأوامر التنفيذية ----------
// توجيه فقط — التنفيذ الفعلي في غراء الواجهة (خارج النواة):
//   { kind:'action', action:'open-emp-file', name, rest:name }
//     «افتح ملف <اسم>» — الغراء يبحث بالاسم ويفتح ملف الموظف.
//   { kind:'action', action:'print-form', form:'1'|'6', name, rest:name }
//     «اطبع استمارة 1/6 <اسم>» — الغراء يطبع الاستمارة للموظف.
//   { kind:'action', action:'open-lists', page:'lists', label, name:'', rest:'' }
//     «افتح مركز الإضافات» — الغراء يفتح صفحة lists.
// name هو الاسم المطبَّع كما سُمع (rest مرادف له لنمط الأوامر).
const PRINT_FORM_WORDS = { 1: '1', 6: '6', واحد: '1', واحده: '1', سته: '6', ست: '6' };
export function routeVoiceAction(text) {
  const q = normalizeVoiceText(text);
  if (!q) return null;
  // مركز الإضافات (صفحة lists) — بفعل أو بدونه.
  if (q === 'مركز الاضافات' || CMD_VERBS.some((v) => q === v + ' مركز الاضافات')) {
    return { kind: 'action', action: 'open-lists', page: 'lists', label: 'مركز الإضافات', name: '', rest: '' };
  }
  // «اطبع استمارة 1/6 <اسم>» (الاسم اختياري — الغراء يسأل إن غاب).
  let m = /^(?:اطبع|اطبعي|طباعه)\s+(?:استماره|نموذج)\s+(?:رقم\s+)?(1|6|واحد|واحده|سته|ست)(?:\s+(?:للموظف|ل)\s+|\s+)?(.*)$/.exec(q);
  if (m) {
    const name = (m[2] || '').trim();
    return { kind: 'action', action: 'print-form', form: PRINT_FORM_WORDS[m[1]], name, rest: name };
  }
  // «افتح ملف <اسم>» — الاسم لازم، وإلا بحث عادي («ملف N» بحث برقم الملف).
  m = /^(?:افتح|افتحي|هات|اعرض|اعرضي)\s+ملف\s+(?:الموظف\s+)?(.+)$/.exec(q);
  if (m) {
    const name = m[1].trim();
    if (name) return { kind: 'action', action: 'open-emp-file', name, rest: name };
  }
  return null;
}

// يختار أقوى نتيجة من بدائل التعرف (حتى 3) — يجربها كلها ويأخذ
// الأعلى مطابقة. يرجع {kind:'action',...} أو {kind:'command',...}
// أو {kind:'search',results} أو {kind:'none'}.
export function routeVoice(text, alternatives, data, opts) {
  const cands = [text, ...(alternatives || [])].filter(Boolean).slice(0, 3);
  for (const c of cands) {
    const act = routeVoiceAction(c);
    if (act) return { ...act, heard: c };
  }
  for (const c of cands) {
    const cmd = routeVoiceCommand(c);
    if (cmd) return { kind: 'command', page: cmd.page, label: cmd.label, rest: cmd.rest || '', heard: c };
  }
  let best = null;
  for (const c of cands) {
    const res = searchVoice(c, data, opts);
    const top = res && res[0] ? res[0].score : 0;
    if (!best || top > best.top) best = { results: res, top, heard: c };
  }
  if (best && best.top > 0) return { kind: 'search', results: best.results, heard: best.heard };
  return { kind: 'none', heard: cands[0] || '' };
}

// ---------- «ابعتها لأمان»: تحليل نص رسالة ----------
// يستخرج حقول موظف من نص حر (رسالة واتساب منسوخة/مشاركة).
// كل حقل معه مقتطف المصدر وثقة high/low. لا OCR — النص فقط.
// labels: تسميات الحقول الشائعة في الرسائل.
const FIELD_LABELS = {
  name: ['اسم الموظف', 'الاسم', 'اسم', 'الموظف'],
  insno: ['الرقم التاميني', 'رقم التامين', 'الرقم التاميني', 'تامين', 'التاميني'],
  nid: ['الرقم القومي', 'رقم القومي', 'القومي', 'البطاقه', 'رقم البطاقه'],
  phone: ['التليفون', 'رقم التليفون', 'الموبايل', 'الجوال', 'الهاتف', 'تليفون'],
  wage: ['الاجر التاميني', 'الاجر', 'المرتب', 'الراتب', 'اجر'],
  job: ['الوظيفه', 'المهنه', 'المسمي', 'المسمي الوظيفي'],
  start: ['تاريخ الدخول', 'تاريخ الالتحاق', 'تاريخ التعيين', 'الدخول', 'الالتحاق'],
  reqIn: ['رقم طلب الدخول', 'رقم طلب الالتحاق', 'طلب الدخول', 'طلب الالتحاق'],
  reqOut: ['رقم طلب الاستقاله', 'طلب الاستقاله', 'طلب الخروج'],
};

function labeledValue(lines, labels) {
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    for (const lb of labels) {
      const j = ln.indexOf(lb);
      if (j >= 0) {
        let v = ln.slice(j + lb.length).replace(/^[\s:：\-—–]+/, '').trim();
        if (v) return { value: v, src: ln.trim(), index: i };
      }
    }
  }
  return null;
}

export function parseSharedText(text, companies) {
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const normLines = lines.map((l) => normalizeVoiceText(l));
  const fields = {};
  const src = {};
  const confidence = {};
  const warnings = [];
  const set = (k, v, s, conf) => { if (v != null && v !== '') { fields[k] = v; src[k] = s; confidence[k] = conf || 'high'; } };

  // الأرقام أولاً: قومي 14، تليفون 01xxxxxxxxx، تأميني/طلب 8.
  const allDigits = [];
  lines.forEach((ln) => {
    (normalizeVoiceText(ln).match(/\d[\d\s\-.,،]{0,20}\d|\d/g) || []).forEach((x) => {
      const d = x.replace(/\D/g, '');
      if (d) allDigits.push({ d, line: ln.trim() });
    });
  });
  const nidHit = allDigits.find((x) => isNidShape(x.d));
  if (nidHit) set('nid', nidHit.d, nidHit.line, 'high');
  const phoneHit = allDigits.find((x) => /^01\d{9}$/.test(x.d));
  if (phoneHit) set('phone', phoneHit.d, phoneHit.line, 'high');
  const eight = allDigits.filter((x) => x.d.length === 8);
  const reqInHit = eight.find((x) => /طلب (الدخول|الالتحاق)/.test(normalizeVoiceText(x.line)));
  const reqOutHit = eight.find((x) => /طلب (الاستقاله|الخروج)/.test(normalizeVoiceText(x.line)));
  if (reqInHit) set('reqIn', reqInHit.d, reqInHit.line, 'high');
  if (reqOutHit) set('reqOut', reqOutHit.d, reqOutHit.line, 'high');
  if (!fields.insno) {
    const lv = labeledValue(normLines, FIELD_LABELS.insno);
    const m = lv ? (lv.value.match(/\d{8}/) || [])[0] : null;
    if (m) set('insno', m, lines[lv.index] || lv.value, 'high');
    else if (eight.length === 1 && !reqInHit && !reqOutHit) set('insno', eight[0].d, eight[0].line, 'low');
    else if (eight.length > 1) warnings.push('أرقام من 8 خانات متعددة — راجع الرقم التأميني بنفسك');
  }

  // الأجر: تسمية + رقم (أرقام أو كلمات).
  const wageLv = labeledValue(normLines, FIELD_LABELS.wage);
  if (wageLv) {
    const dg = digitsFromSpeech(wageLv.value);
    if (dg.length) set('wage', dg.sort((a, b) => b.length - a.length)[0], wageLv.src, 'high');
  }
  // التواريخ: dd/mm/yyyy أو yyyy-mm-dd.
  const dateRe = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})|(\d{4})-(\d{1,2})-(\d{1,2})/;
  for (let i = 0; i < lines.length; i++) {
    const m = normLines[i].match(dateRe);
    if (!m) continue;
    const iso = m[4] ? m[4] + '-' + m[5].padStart(2, '0') + '-' + m[6].padStart(2, '0')
      : m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    const ln = normLines[i];
    if (/تاريخ (الدخول|الالتحاق|التعيين)/.test(ln) && !fields.start) set('start', iso, lines[i], 'high');
    else if (/تاريخ (الاستقاله|الخروج)/.test(ln) && !fields.end) set('end', iso, lines[i], 'high');
    else if (!fields.start) set('start', iso, lines[i], 'low');
  }
  // الوظيفة والشركة والاسم (تسمية أولاً).
  const jobLv = labeledValue(normLines, FIELD_LABELS.job);
  if (jobLv) set('job', jobLv.value.split(/[,،]/)[0].trim().slice(0, 60), jobLv.src, 'high');
  if (companies && companies.length) {
    for (let i = 0; i < lines.length; i++) {
      const hit = companies.find((c) => c.name && normLines[i].includes(normalizeVoiceText(c.name)));
      if (hit) { set('cid', hit.id, lines[i], 'high'); set('companyName', hit.name, lines[i], 'high'); break; }
    }
  }
  const nameLv = labeledValue(normLines, FIELD_LABELS.name);
  if (nameLv) {
    const v = nameLv.value.split(/[,،\-–]/)[0].trim();
    if (/^[\u0600-\u06FF\s]+$/.test(v) && v.split(' ').filter(Boolean).length >= 2) {
      set('name', v.slice(0, 80), nameLv.src, 'high');
    }
  }
  if (!fields.name) {
    // احتياطي: أطول سطر كلمات عربية بلا أرقام ولا تسميات — ثقة منخفضة.
    let best = '';
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/\d/.test(ln)) continue;
      if (FIELD_LABELS.name.some((lb) => normalizeVoiceText(ln).startsWith(normalizeVoiceText(lb)))) continue;
      const words = ln.split(/\s+/).filter((w) => /^[\u0600-\u06FF]+$/.test(w));
      if (words.length >= 2 && words.length <= 5 && ln.length > best.length) best = ln;
    }
    if (best) set('name', best.slice(0, 80), best, 'low');
  }
  return { fields, src, confidence, warnings };
}

// ---------- وضع التأمينات: المعلَّق اليوم ----------
// تأكيدات دخول/خروج بانتظار التأكيد، طلبات دخول قيد الانتظار،
// نشطون بلا رقم تأميني. يُحسب من البيانات المحمَّلة — بلا شبكة.
export function fieldModePending(data) {
  const d = data || {};
  const emps = d.emps || [];
  const reqs = d.reqs || [];
  const companies = d.companies || [];
  const cname = (id) => (companies.find((c) => c.id === id) || {}).name || '';
  const pendingConfirm = emps
    .filter((e) => e.inSt === 'بانتظار التأكيد' || e.outSt === 'بانتظار التأكيد')
    .map((e) => ({ id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · ' + (e.inSt === 'بانتظار التأكيد' ? 'تأكيد دخول' : 'تأكيد خروج') + (e.insno ? ' · ' + e.insno : '') }));
  const pendingReqs = reqs
    .filter((r) => r.status === 'قيد الانتظار')
    .map((r) => ({ id: r.id, label: r.name, sub: (r.job || '') + ' · ' + (r.cname || '') }));
  const missingIns = emps
    .filter((e) => e.status === 'active' && !e.insno)
    .slice(0, 20)
    .map((e) => ({ id: e.id, label: e.name, sub: (cname(e.cid) || '') + ' · بلا رقم تأميني' }));
  return { pendingConfirm, pendingReqs, missingIns };
}

// ---------- التسجيل بمحادثة: خطوات + تحقق ----------
// الترتيب المتفق عليه: الاسم، التأميني، القومي (اختياري)، الوظيفة،
// الأجر، الشركة (أزرار)، تاريخ الدخول (تقويم أو «النهاردة»).
export const ONBOARD_STEPS = [
  { key: 'name', label: 'اسم الموظف', type: 'text', required: true, mic: true, hint: 'الاسم بالكامل' },
  { key: 'insno', label: 'الرقم التأميني', type: 'digits', required: true, mic: true, len: 8, hint: '8 أرقام — قولها رقم رقم' },
  { key: 'nid', label: 'الرقم القومي', type: 'digits', required: false, mic: true, len: 14, hint: '14 رقماً — أو «تخطي»' },
  { key: 'job', label: 'الوظيفة', type: 'text', required: false, mic: true, hint: 'مثال: عامل، مسئول إداري' },
  { key: 'wage', label: 'الأجر التأميني', type: 'number', required: true, mic: true, hint: 'بالجنيه' },
  { key: 'cid', label: 'الشركة', type: 'company', required: true, mic: false, hint: 'اختار من الشركات' },
  { key: 'start', label: 'تاريخ الدخول', type: 'date', required: true, mic: false, hint: 'من التقويم أو «النهاردة»' },
];

export function onboardNextStep(answers) {
  const a = answers || {};
  return ONBOARD_STEPS.find((s) => s.required && (a[s.key] == null || a[s.key] === '')) || null;
}

// التقدّم سؤالاً سؤالاً بالترتيب — يشمل الاختياري (القومي/الوظيفة) مع زر «تخطي»:
// يرجع أول خطوة بعد currentKey (أو من البداية لو null) لم تُجَب ولم تُتخطَّ.
// onboardNextStep يبقى بوابة الحفظ فقط (أول إجباري ناقص)، لأنه لو استُخدم للتقدّم
// لتخطّى القومي والوظيفة نهائياً ولم يُسأل عنهما أبداً.
export function onboardStepAfter(answers, currentKey, skipped) {
  const a = answers || {};
  const sk = skipped || {};
  const start = currentKey ? ONBOARD_STEPS.findIndex((s) => s.key === currentKey) + 1 : 0;
  for (let i = Math.max(0, start); i < ONBOARD_STEPS.length; i++) {
    const s = ONBOARD_STEPS[i];
    if (sk[s.key]) continue;
    if (a[s.key] == null || a[s.key] === '') return s;
  }
  return null;
}

// يتحقق من إجابة واحدة. ctx: {emps, minWage}.
// يرجع {ok, error?, warning?}.
export function validateOnboardAnswer(step, value, ctx) {
  const c = ctx || {};
  const emps = c.emps || [];
  const minWage = c.minWage || VOICE_MIN_WAGE_FALLBACK;
  const v = String(value == null ? '' : value).trim();
  if (!v) {
    if (step.required) return { ok: false, error: 'الحقل ده مطلوب' };
    return { ok: true, skipped: true };
  }
  if (step.type === 'digits' || step.key === 'insno' || step.key === 'nid') {
    const d = v.replace(/\D/g, '');
    if (d !== v.replace(/[\s\-]/g, '')) return { ok: false, error: 'اكتب أرقام بس' };
    if (step.len && d.length !== step.len) return { ok: false, error: 'الرقم ده ' + d.length + ' أرقام، المفروض ' + step.len };
    if (step.key === 'nid' && !isNidShape(d)) return { ok: false, error: 'الرقم القومي مش صحيح (تاريخ الميلاد؟)' };
    const dup = emps.find((e) => e[step.key] && String(e[step.key]) === d);
    if (dup) return { ok: false, error: (step.key === 'nid' ? 'الرقم القومي' : 'الرقم التأميني') + ' مسجل بالفعل للموظف «' + dup.name + '»' };
    return { ok: true, value: d };
  }
  if (step.type === 'number' || step.key === 'wage') {
    const n = Number(v.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'اكتب مبلغ صحيح' };
    if (n < minWage) return { ok: true, value: String(n), warning: 'الأجر أقل من الحد الأدنى (' + minWage + ') — هيتظبط تلقائياً لـ ' + minWage };
    return { ok: true, value: String(n) };
  }
  if (step.type === 'date' || step.key === 'start') {
    if (v === 'النهاردة' || v === 'اليوم') {
      const t = new Date();
      const iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      return { ok: true, value: iso };
    }
    if (!/^\d{4}-\d\d-\d\d$/.test(v)) return { ok: false, error: 'التاريخ بصيغة سنة-شهر-يوم' };
    return { ok: true, value: v };
  }
  if (step.type === 'company' || step.key === 'cid') {
    if (!(c.companies || []).some((x) => x.id === v)) return { ok: false, error: 'اختار شركة من القائمة' };
    return { ok: true, value: v };
  }
  if (step.key === 'name' && v.split(/\s+/).filter(Boolean).length < 2) {
    return { ok: true, value: v, warning: 'الاسم من كلمة واحدة — تأكد إنه كامل' };
  }
  return { ok: true, value: v };
}

export function onboardSummary(answers, companies) {
  const cname = (id) => (companies || []).find((c) => c.id === id)?.name || '';
  return ONBOARD_STEPS.map((s) => {
    const v = (answers || {})[s.key];
    return { key: s.key, label: s.label, value: s.key === 'cid' ? cname(v) : (v || '—') };
  });
}

export function onboardToEmployee(answers) {
  const a = answers || {};
  return {
    name: a.name || '', insno: a.insno || '', nid: a.nid || '', job: a.job || '',
    wage: +(a.wage || 0), cid: a.cid || '', start: a.start || '',
    status: 'active', end: '', docs: [], inSt: 'بانتظار التأكيد',
  };
}
