// تفضيلات الواجهة (15 الألوان والخط والخلفية، 16 الثيمات، 17 إخفاء القوائم، 20 العروض المحفوظة، 21 شاشة البداية، 48 تاريخ البحث).
// التخزين: مفتاح جديد واحد للواجهة فقط `ins_ui_prefs` — لا يُمَسّ ins_sys_v1 ولا أي مفتاح قائم.
// الوضع الفاتح/الداكن (22) يبقى كما هو: مفتاح ins_theme وزر th() القديم.
import { createBus, lsGet, lsSet, isHex } from './util.js';

export const PREFS_KEY = 'ins_ui_prefs';
export const NAV_PROTECTED = ['dash', 'set'];          // لا يمكن إخفاؤهما حتى لا يُقفل المستخدم خارج الإعدادات

export const THEMES = {
  aman:    { name: 'أمان (الهوية الجديدة)', pri: '#0B2D5B', pri2: '#F4B400' },
  plum:    { name: 'بنفسجي (القديم)', pri: '#714b67', pri2: '#017e84' },
  royal:   { name: 'أزرق ملكي',       pri: '#2b4fc4', pri2: '#0b8aa6' },
  emerald: { name: 'أخضر زمردي',      pri: '#0b8a63', pri2: '#0e7490' }
};
export const BGS = {
  default: { name: 'الافتراضية' },
  cool:    { name: 'سماوية هادئة', l: '#eef2f8', d: '#0e1320' },
  warm:    { name: 'دافئة',        l: '#f7f3ec', d: '#16120e' },
  pure:    { name: 'نقية',         l: '#ffffff', d: '#08080c' }
};
// لون الخلفية لكل وضع على حدة (15.11.26 — طلب المستخدم: يختار براحته
// من الإعدادات). فارغ = الافتراضي الحالي بلا أي تغيير؛ والاختيار
// يغيّر --bg فقط وتبقى البطاقات/الأسطح كما هي لثبات التباين.
export const BG_DEFAULTS = { light: '#edf1f7', dark: '#100e17' };
export const BG_LIGHT_PRESETS = [
  { name: 'رمادي مزرقّ هادئ (الافتراضي)', value: '#edf1f7' },
  { name: 'أبيض ناعم', value: '#f8fafc' },
  { name: 'رمادي فاتح', value: '#e5e7eb' },
  { name: 'بيج دافئ', value: '#f3ead9' },
  { name: 'نعناعي باهت', value: '#e3f2ec' },
  { name: 'لافندر باهت', value: '#ebe7f7' }
];
export const BG_DARK_PRESETS = [
  { name: 'بنفسجي داكن (الافتراضي)', value: '#100e17' },
  { name: 'كحلي عميق', value: '#0a1f3d' },
  { name: 'فحمي', value: '#17181c' },
  { name: 'تركوازي عميق', value: '#062a2a' },
  { name: 'عنبري داكن', value: '#1d1508' },
  { name: 'أخضر غابات داكن', value: '#0a2018' }
];
// لون البطاقات لكل وضع على حدة (15.11.27 — طلب المستخدم: البطاقات
// البيضاء فاقعة في النهاري وعايز يتحكم في لونها زي الخلفية). فارغ =
// الافتراضي الحالي بلا أي تغيير؛ والاختيار يحرّك متغيرات الأسطح
// (--card/--surface/--side/--elev/--subtle) والأشرطة العائمة في وضعه فقط.
export const CARD_DEFAULTS = { light: '#f8fafc', dark: '#1c182b' };
export const CARD_LIGHT_PRESETS = [
  { name: 'أبيض ناعم (الافتراضي)', value: '#f8fafc' },
  { name: 'رمادي مزرقّ', value: '#eef2f7' },
  { name: 'رمادي أعمق', value: '#e2e8f2' },
  { name: 'بيج دافئ', value: '#f3ead9' },
  { name: 'نعناعي باهت', value: '#e3f2ec' },
  { name: 'لافندر باهت', value: '#ebe7f7' }
];
export const CARD_DARK_PRESETS = [
  { name: 'بنفسجي داكن (الافتراضي)', value: '#1c182b' },
  { name: 'كحلي', value: '#16233d' },
  { name: 'فحمي', value: '#1f2126' },
  { name: 'تركوازي عميق', value: '#12302e' },
  { name: 'عنبري داكن', value: '#2a2013' },
  { name: 'أخضر غابات داكن', value: '#14281e' }
];
// متغيرات الأسطح الافتراضية كما هي في aman-v9.css حرفياً — تُعاد كما
// هي للوضع غير المختار حتى لا يتغير مظهره بأي درجة.
const CARD_VARS_DEFAULT = {
  light: '--card:#f8fafc;--surface:#f8fafc;--side:#f8fafc;--elev:#eef2f7;--subtle:#e2e8f0',
  dark: '--card:#1c182b;--surface:#181524;--side:#13111c;--elev:#201c30;--subtle:#27223b'
};
export const FONTS = {
  readex: { name: 'Readex Pro (هوية أمان)', css: "'Readex Pro','IBM Plex Sans Arabic','Space Grotesk',Tahoma,sans-serif" },
  cairo:  { name: 'Cairo (القديم)',        css: "Cairo,Tahoma,Arial,sans-serif" },
  plex:   { name: 'IBM Plex Sans Arabic',  css: "'IBM Plex Sans Arabic',Cairo,Tahoma,sans-serif" },
  system: { name: 'خط النظام',             css: "'Segoe UI',Tahoma,Arial,sans-serif" }
};
export const SIZES = [{ k: 90, l: 'صغير' }, { k: 100, l: 'عادي' }, { k: 112, l: 'كبير' }, { k: 125, l: 'كبير جدًا' }];
export const VIEW_MODES = { req: ['kanban', 'list'], cars: ['cards', 'table'] };

const DEFAULTS = {
  v: 1, theme: 'aman', primary: '#0B2D5B', secondary: '#F4B400', bg: 'default', bgLight: '', bgDark: '', cardLight: '', cardDark: '', font: 'readex', size: 100,
  hideNav: [], start: 'dash', last: 'dash', view: {}, views: [], search: [],
  // المرحلة 2 — لوحة التحكم: co الشركة (فارغ = الكل) • per الفترة بالأشهر • auto تحديث تلقائي • summary ملخص يومي عند الفتح • sumDay آخر يوم عُرض فيه الملخص
  dash: { co: '', per: 12, auto: true, summary: true, sumDay: '' },
  // المرحلة 3 — نموذج الموظف: review = عرض شاشة المراجعة قبل كل حفظ
  form: { review: true },
  // المرحلة 4 — التنبيهات: fileDays مهلة تقديم الطلب بالأيام (61) • retDays نافذة التنبيه قبل سن المعاش بالأيام (60) • off أنواع تنبيهات مُوقَفة
  alerts: { fileDays: 7, retDays: 180, off: [] }
};
const ID_RE = /^[a-z0-9_-]{1,24}$/i;
const bus = createBus();

function sanitize(o) {
  const p = JSON.parse(JSON.stringify(DEFAULTS));
  if (!o || typeof o !== 'object') return p;
  if (THEMES[o.theme] || o.theme === 'custom') p.theme = o.theme;
  if (isHex(o.primary)) p.primary = o.primary.toLowerCase();
  if (isHex(o.secondary)) p.secondary = o.secondary.toLowerCase();
  // ترحيل 3-0: القيم البنفسجية القديمة للثيم plum (#7c3aed/#0d9488) إلى
  // القانونية (#714b67/#017e84) — فقط عندما يكون الثيم plum (الثيم
  // custom لا يُمس — قد يكون اختياراً مقصوداً).
  if (p.theme === 'plum') {
    if (p.primary === '#7c3aed') p.primary = '#714b67';
    if (p.secondary === '#0d9488') p.secondary = '#017e84';
  }
  // ترحيل 15.11.25 (هوية أمان): ثيم plum الافتراضي القديم (#714b67/#017e84)
  // يصبح ثيم أمان (#0B2D5B/#F4B400)، وخط Cairo الافتراضي يصبح Readex Pro —
  // فقط عندما تكون القيم هي الافتراضيات القديمة (اختيار مخصَّص لا يُمس).
  if (p.theme === 'plum' && p.primary === '#714b67' && p.secondary === '#017e84') { p.theme = 'aman'; p.primary = '#0B2D5B'; p.secondary = '#F4B400'; }
  if (p.font === 'cairo') p.font = 'readex';
  if (BGS[o.bg]) p.bg = o.bg;
  if (isHex(o.bgLight)) p.bgLight = o.bgLight.toLowerCase();
  if (isHex(o.bgDark)) p.bgDark = o.bgDark.toLowerCase();
  if (isHex(o.cardLight)) p.cardLight = o.cardLight.toLowerCase();
  if (isHex(o.cardDark)) p.cardDark = o.cardDark.toLowerCase();
  // ترحيل الخلفية القديمة (cool/warm/pure) إلى لونين صريحين حتى لا
  // يتغير مظهر من اختارها قبل 15.11.26؛ الافتراضي يبقى فارغاً.
  if (!p.bgLight && !p.bgDark && p.bg !== 'default' && BGS[p.bg]) { p.bgLight = BGS[p.bg].l; p.bgDark = BGS[p.bg].d; }
  if (FONTS[o.font]) p.font = o.font;
  if (SIZES.some(s => s.k === +o.size)) p.size = +o.size;
  if (Array.isArray(o.hideNav)) p.hideNav = [...new Set(o.hideNav.filter(x => typeof x === 'string' && ID_RE.test(x) && !NAV_PROTECTED.includes(x)))];
  if (typeof o.start === 'string' && (o.start === 'last' || ID_RE.test(o.start))) p.start = o.start;
  if (typeof o.last === 'string' && ID_RE.test(o.last)) p.last = o.last;
  if (o.view && typeof o.view === 'object') Object.keys(VIEW_MODES).forEach(k => { if (VIEW_MODES[k].includes(o.view[k])) p.view[k] = o.view[k]; });
  if (Array.isArray(o.views)) {
    p.views = o.views.filter(v => v && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.page === 'string' && v.state && typeof v.state === 'object')
      .map(v => ({ id: v.id.slice(0, 30), page: v.page.slice(0, 20), name: v.name.slice(0, 40), state: v.state, at: +v.at || 0 })).slice(-30);
  }
  if (o.dash && typeof o.dash === 'object') {
    const d = o.dash;
    if (typeof d.co === 'string' && d.co.length <= 40) p.dash.co = d.co;
    if ([3, 6, 12].includes(+d.per)) p.dash.per = +d.per;
    if (typeof d.auto === 'boolean') p.dash.auto = d.auto;
    if (typeof d.summary === 'boolean') p.dash.summary = d.summary;
    if (typeof d.sumDay === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.sumDay)) p.dash.sumDay = d.sumDay;
  }
  if (o.form && typeof o.form === 'object' && typeof o.form.review === 'boolean') p.form.review = o.form.review;
  if (o.alerts && typeof o.alerts === 'object') {
    const a = o.alerts, n = (v, lo, hi) => (Number.isFinite(+v) && +v >= lo && +v <= hi ? Math.round(+v) : null);
    const fd = n(a.fileDays, 1, 60), rd = n(a.retDays, 30, 730);
    if (fd !== null) p.alerts.fileDays = fd;
    if (rd !== null) p.alerts.retDays = rd;
    if (Array.isArray(a.off)) p.alerts.off = [...new Set(a.off.filter(x => typeof x === 'string' && ID_RE.test(x)))];
  }
  if (Array.isArray(o.search)) p.search = o.search.filter(x => typeof x === 'string' && x.trim()).map(x => x.slice(0, 80)).slice(0, 12);
  return p;
}
function load() { try { return sanitize(JSON.parse(lsGet(PREFS_KEY, 'null'))); } catch (e) { return sanitize(null); } }

let P = load();
const persist = () => lsSet(PREFS_KEY, JSON.stringify(P));

export const getPrefs = () => JSON.parse(JSON.stringify(P));
export const onPrefs = (fn) => bus.on(fn);
// الألوان تُحفظ بصيغة hex صغيرة (sanitize يحوّلها لـ lowercase) بينما ثوابت
// الهوية مكتوبة بأحرف كبيرة (#0B2D5B) — فالمقارنة هنا بلا حساسية لحالة الأحرف،
// وإلا اعتُبرت ألوان أمان الافتراضية «مخصصة» وحُقن CSS الألوان كاملًا بلا داعٍ.
export const isDefaultColors = (p) => String(p.primary).toLowerCase() === THEMES.aman.pri.toLowerCase() && String(p.secondary).toLowerCase() === THEMES.aman.pri2.toLowerCase();

/* ---------------- بناء الـ CSS ---------------- */
const mix = (c, pct, base) => `color-mix(in srgb,${c} ${pct}%,${base})`;
// index.html يعرّف متغيرات الوضع الداكن بمحدِّد أعلى من :root، فنكرر نفس المحدِّدات (وبعدها html:root) ليتغلب الثيم في الوضعين
const modeVars = (light, dark) =>
  `html:root,html:root[data-theme="light"]{${light}}html:root[data-theme="dark"]{${dark}}@media (prefers-color-scheme:dark){html:root:not([data-theme="light"]){${dark}}}`;

export function buildCss(p) {
  let css = '';
  if (!isDefaultColors(p)) {
    const P = p.primary, S2 = p.secondary;
    const sh = { 50: mix(P, 8, '#fff'), 100: mix(P, 16, '#fff'), 200: mix(P, 32, '#fff'), 300: mix(P, 52, '#fff'), 400: mix(P, 74, '#fff'), 500: P, 600: mix(P, 88, '#000'), 700: mix(P, 74, '#000'), 800: mix(P, 58, '#000'), 900: mix(P, 42, '#000'), 950: mix(P, 28, '#000') };
    css += `html:root{${Object.keys(sh).map(k => `--p-primary-${k}:${sh[k]}`).join(';')}}`;
    // aman-v9.css يعرّف --pri/--pri2/--pri-glow لكل وضع بمحدِّد أعلى من :root، فنكرر المحدِّدات. في الداكن نفتّح اللون ليبقى مقروءًا.
    css += modeVars(
      `--pri:${P};--pri2:${S2};--pri-glow:${mix(P, 15, 'transparent')};--acc-glow:${mix(S2, 15, 'transparent')}`,
      `--pri:${mix(P, 78, '#fff')};--pri2:${mix(S2, 78, '#fff')};--pri-glow:${mix(P, 25, 'transparent')};--acc-glow:${mix(S2, 25, 'transparent')}`);
    // أماكن ما زالت تحمل ألوانًا مكتوبة حرفيًا (تتجاوز v9): شاشة الدخول والتحميل، الأيقونات الصغيرة، المحادثة، البانر القديم
    const dark = mix('var(--pri)', 80, '#000');
    css += `.hero{background:linear-gradient(120deg,${dark},var(--pri) 40%,var(--pri2))!important}`;
    css += `.lside{background:linear-gradient(135deg,${mix('var(--pri)', 55, '#000')},var(--pri) 55%,var(--pri2))!important}`;
    css += `#splash{background:linear-gradient(135deg,#100e17,${mix('var(--pri)', 40, '#000')} 55%,${mix('var(--pri2)', 40, '#000')})!important}`;
    css += `#chatfab{background:linear-gradient(135deg,var(--pri),var(--pri2))!important}#chatfab .pl{border-color:var(--pri2)!important}`;
    css += `.chd{background:linear-gradient(135deg,${dark},var(--pri) 50%,var(--pri2))!important}.cph{background:linear-gradient(135deg,${dark},var(--pri2))!important}`;
    css += `.kpi .ic[style*="#714b67"]{background:linear-gradient(135deg,var(--pri),${mix('var(--pri)', 73, 'transparent')})!important}`;
    css += `.kpi .ic[style*="#017e84"]{background:linear-gradient(135deg,var(--pri2),${mix('var(--pri2)', 73, 'transparent')})!important}`;
  }
  if (p.bgLight || p.bgDark) css += modeVars(`--bg:${p.bgLight || BG_DEFAULTS.light}`, `--bg:${p.bgDark || BG_DEFAULTS.dark}`);
  if (p.cardLight || p.cardDark) {
    // المختار يحرّك كل أسطح وضعه؛ وغير المختار يُعاد بافتراضياته حرفياً.
    // --elev/--subtle مشتقتان بخلط اللون بلون النص فيبقيان أغمق/أفتح
    // درجة في الوضعين بلا كسر التباين.
    const vars = (c, mode) => c
      ? `--card:${c};--surface:${c};--side:${c};--elev:${mix(c, 90, 'var(--tx)')};--subtle:${mix(c, 82, 'var(--tx)')}`
      : CARD_VARS_DEFAULT[mode];
    css += modeVars(vars(p.cardLight, 'light'), vars(p.cardDark, 'dark'));
    // الأشرطة العائمة وخانة بحثها ألوانها مكتوبة حرفياً في aman-navbar.css
    // وaman-v16-fx.css، فتُعاد كتابتها هنا من اللون المختار لوضعها فقط.
    if (p.cardLight) css += `html:root[data-theme="light"] .fxnav,html:root[data-theme="light"] .fxdock{background:linear-gradient(180deg,${p.cardLight},${mix(p.cardLight, 88, '#94a3b8')})}html:root[data-theme="light"] .fxn-in{background:${p.cardLight}}`;
    if (p.cardDark) {
      const grad = `background:linear-gradient(180deg,${mix(p.cardDark, 88, '#ffffff')},${mix(p.cardDark, 92, '#000000')})`;
      css += `html:root[data-theme="dark"] .fxnav,html:root[data-theme="dark"] .fxdock{${grad}}@media (prefers-color-scheme:dark){html:root:not([data-theme="light"]) .fxnav,html:root:not([data-theme="light"]) .fxdock{${grad}}}`;
    }
  }
  if (p.font !== 'cairo') {
    const f = FONTS[p.font].css;
    css += `html:root{--p-font-family:${f}}body,.p-component{font-family:${f}}`;
  }
  if (p.size !== 100) css += `html:root{font-size:${(16 * p.size / 100).toFixed(2)}px}body{font-size:${(14 * p.size / 100).toFixed(2)}px}`;
  if (p.hideNav.length) css += `${p.hideNav.map(id => `#nav .ni[onclick="nv('${id}')"]`).join(',')}{display:none!important}`;
  return css;
}

// أزرار نافذة الديسكتوب (15.11.29): شريط عنوان ويندوز الأبيض أُخفي
// (titleBarOverlay في main.js) والأزرار مدمجة فوق الشريط الجانبي،
// فلونها = لون الشريط الجانبي (--side) في الوضع الحالي ويتحدث مع
// تبديل النهاري/الليلي واختيار لون البطاقات. على أندرويد لا desk فلا شيء.
const SIDE_DEFAULTS = { light: '#f8fafc', dark: '#13111c' };
export const titleBarColors = (p, mode) => ({
  color: (mode === 'dark' ? p.cardDark : p.cardLight) || SIDE_DEFAULTS[mode],
  symbolColor: mode === 'dark' ? '#ecebf2' : '#1d2130'
});
let tbObserved = false;
function notifyTitleBar() {
  try {
    if (typeof window === 'undefined' || !window.desk || !window.desk.titleBar) return;
    const mode = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    window.desk.titleBar(titleBarColors(P, mode));
    if (!tbObserved && typeof MutationObserver !== 'undefined') {
      tbObserved = true;
      new MutationObserver(notifyTitleBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
  } catch (e) { /* أندرويد/متصفح: لا أزرار نافذة */ }
}

export function applyPrefs() {
  if (typeof document === 'undefined') return;
  let st = document.getElementById('aman-ui-prefs');
  if (!st) { st = document.createElement('style'); st.id = 'aman-ui-prefs'; document.head.appendChild(st); }
  st.textContent = buildCss(P);
  document.documentElement.dataset.amanTheme = P.theme;
  notifyTitleBar();
}

export function setPrefs(patch) {
  P = sanitize({ ...P, ...patch });
  persist(); applyPrefs(); bus.emit(getPrefs());
  return getPrefs();
}

/* ---------------- ثيمات وألوان (15، 16) ---------------- */
export function setTheme(id) {
  const t = THEMES[id]; if (!t) return getPrefs();
  return setPrefs({ theme: id, primary: t.pri, secondary: t.pri2 });
}
export function setColors(primary, secondary) {
  // مطابقة بلا حساسية لحالة الأحرف: الألوان المخزنة lowercase دائمًا،
  // وثوابت الثيمات قد تحوي أحرفًا كبيرة (هوية أمان #0B2D5B).
  const m = Object.keys(THEMES).find(k => THEMES[k].pri.toLowerCase() === String(primary).toLowerCase() && THEMES[k].pri2.toLowerCase() === String(secondary).toLowerCase());
  return setPrefs({ primary, secondary, theme: m || 'custom' });
}
export const effectiveBackground = (p, mode) => (mode === 'dark' ? (p.bgDark || BG_DEFAULTS.dark) : (p.bgLight || BG_DEFAULTS.light));
export function setBackground(mode, color) {
  if ((mode !== 'light' && mode !== 'dark') || !isHex(color)) return getPrefs();
  return setPrefs(mode === 'dark' ? { bg: 'default', bgDark: color } : { bg: 'default', bgLight: color });
}
export const effectiveCard = (p, mode) => (mode === 'dark' ? (p.cardDark || CARD_DEFAULTS.dark) : (p.cardLight || CARD_DEFAULTS.light));
export function setCardColor(mode, color) {
  if ((mode !== 'light' && mode !== 'dark') || !isHex(color)) return getPrefs();
  return setPrefs(mode === 'dark' ? { cardDark: color } : { cardLight: color });
}
export const resetAppearance = () => setPrefs({ theme: 'aman', primary: THEMES.aman.pri, secondary: THEMES.aman.pri2, bg: 'default', bgLight: '', bgDark: '', cardLight: '', cardDark: '', font: 'readex', size: 100 });

/* ---------------- القوائم وشاشة البداية (17، 21) ---------------- */
export function setNavHidden(id, hidden) {
  if (NAV_PROTECTED.includes(id)) return getPrefs();
  const s = new Set(P.hideNav); hidden ? s.add(id) : s.delete(id);
  return setPrefs({ hideNav: [...s] });
}
export const isNavHidden = (id) => P.hideNav.includes(id);
export function rememberPage(id) {                       // بدون إعلان/إعادة تطبيق: يُستدعى مع كل تنقل
  if (!ID_RE.test(String(id)) || P.last === id) return;
  P.last = id; persist();
}
export function resolveStart(validIds) {
  const want = P.start === 'last' ? P.last : P.start;
  return validIds.includes(want) && !P.hideNav.includes(want) ? want : 'dash';
}

/* ---------------- طرق العرض (20) ---------------- */
export const getViewMode = (page) => P.view[page] || '';
export function setViewMode(page, mode) {
  if (!VIEW_MODES[page] || !VIEW_MODES[page].includes(mode) || P.view[page] === mode) return;
  P.view = { ...P.view, [page]: mode }; persist();
}

/* ---------------- العروض المحفوظة (20) ---------------- */
export const listViews = (page) => P.views.filter(v => v.page === page).map(v => ({ ...v, state: JSON.parse(JSON.stringify(v.state)) }));
export function saveView(page, name, state) {
  name = String(name || '').trim().slice(0, 40);
  if (!name) return null;
  const rest = P.views.filter(v => !(v.page === page && v.name === name));
  const v = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), page, name, state: JSON.parse(JSON.stringify(state || {})), at: Date.now() };
  setPrefs({ views: [...rest, v].slice(-30) });
  return v.id;
}
export const removeView = (id) => setPrefs({ views: P.views.filter(v => v.id !== id) });

/* ---------------- تاريخ البحث (48) ---------------- */
export const getHistory = () => P.search.slice();
export function pushHistory(q) {
  q = String(q || '').trim().slice(0, 80);
  if (q.length < 2) return;
  if (P.search[0] === q) return;
  P.search = [q, ...P.search.filter(x => x !== q)].slice(0, 12); persist(); bus.emit(getPrefs());
}
export const removeHistory = (q) => setPrefs({ search: P.search.filter(x => x !== q) });
export const clearHistory = () => setPrefs({ search: [] });

/* ---------------- نموذج الموظف (المرحلة 3) ---------------- */
export const getForm = () => ({ ...P.form });
export const setForm = (patch) => setPrefs({ form: { ...P.form, ...patch } });
export const getAlertPrefs = () => ({ ...P.alerts, off: [...P.alerts.off] });
export const setAlertPrefs = (patch) => setPrefs({ alerts: { ...P.alerts, ...patch } });
