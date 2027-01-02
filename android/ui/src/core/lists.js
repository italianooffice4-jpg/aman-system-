// مركز الإضافات (15.11.45) — منطق القائمة الموحدة: حسابات وتنبيهات وأدوات.
// يقرأ بيانات البرنامج (S) ولا يكتب إلا بإجراء صريح من المستخدم.
export const WORK_PHONE = '01201087984';
const dig = (s) => String(s == null ? '' : s).replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632);
export const digits = (s) => dig(s).replace(/\D/g, '');
export const normAr = (s) => dig(s).toLowerCase().replace(/[\u064B-\u065F]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
export const todayIso = () => (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10));
export const dayDiff = (iso, from) => Math.round((new Date(iso + 'T00:00:00') - new Date((from || todayIso()) + 'T00:00:00')) / 864e5);
export const addMonths = (iso, n) => { const d = new Date(iso + 'T00:00:00'); if (isNaN(d)) return ''; d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
export const clampWage = (w, cfg, date) => { const r = date && window.amanCore ? window.amanCore.ruleForDate(cfg, date, todayIso()) : cfg; return Math.min(Math.max(+w || 0, +r.min || 0), +r.max || Infinity); };
export function contrib(wage, cfg, date) {
  const rule = date && window.amanCore ? window.amanCore.ruleForDate(cfg, date, todayIso()) : cfg;
  const w = clampWage(wage, cfg, date);
  const emp = Math.round(w * (+rule.emp || 0)) / 100, er = Math.round(w * (+rule.er || 0)) / 100;
  return { wage: w, emp, er, total: emp + er, rule };
}
export const isActive = (e) => e.status === 'active';
export const phoneOf = (e) => { const p = digits(e.phone); return p && p !== WORK_PHONE ? p : ''; };
export function pendingReqs(emps, days) {
  const out = [];
  for (const e of emps) {
    if (e.reqIn && e.inSt !== 'تم التأكيد' && e.reqInDate && -dayDiff(e.reqInDate) >= (days || 0)) out.push({ e, kind: 'دخول', no: e.reqIn, date: e.reqInDate, st: e.inSt || 'بانتظار التأكيد', age: -dayDiff(e.reqInDate) });
    if (e.reqOut && e.outSt !== 'تم التأكيد' && e.reqOutDate && -dayDiff(e.reqOutDate) >= (days || 0)) out.push({ e, kind: 'خروج', no: e.reqOut, date: e.reqOutDate, st: e.outSt || 'بانتظار التأكيد', age: -dayDiff(e.reqOutDate) });
  }
  return out.sort((a, b) => b.age - a.age);
}
export function duplicates(emps) {
  const groups = [];
  for (const [key, label, get] of [['nid', 'الرقم القومي', (e) => digits(e.nid)], ['insno', 'الرقم التأميني', (e) => digits(e.insno)], ['phone', 'التليفون', phoneOf]]) {
    const map = new Map();
    for (const e of emps) { const v = get(e); if (!v) continue; if (!map.has(v)) map.set(v, []); map.get(v).push(e); }
    for (const [v, list] of map) if (list.length > 1) groups.push({ key, label, value: v, list });
  }
  return groups;
}
export function serviceMonths(e, until) {
  if (!e.start) return 0;
  const end = e.end || until || todayIso();
  const a = new Date(e.start + 'T00:00:00'), b = new Date(end + 'T00:00:00');
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) m--;
  // فترات سابقة مسجلة في الانتقالات/الملف إن وجدت
  const prev = +(e.prevMonths || 0);
  return Math.max(0, m) + (isFinite(prev) ? prev : 0);
}
export const endServiceEstimate = (e) => { // تقديري داخلي: شهر عن كل سنة (أول 5 بنصف شهر) — للعرض فقط
  const years = serviceMonths(e) / 12, w = +e.wage || 0;
  const months = Math.min(years, 5) * 0.5 + Math.max(0, years - 5);
  return { years: Math.round(years * 10) / 10, amount: Math.round(months * w) };
};
export function birthFromNid(nid) {
  const n = digits(nid); if (!/^[23]\d{13}$/.test(n)) return '';
  const y = (n[0] === '2' ? 1900 : 2000) + +n.slice(1, 3);
  const mo = +n.slice(3, 5), dy = +n.slice(5, 7);
  if (mo < 1 || mo > 12 || dy < 1 || dy > 31) return '';
  return y + '-' + n.slice(3, 5) + '-' + n.slice(5, 7);
}
export function retireDate(e, cfg) {
  const b = birthFromNid(e.nid); if (!b) return '';
  const female = +digits(e.nid)[12] % 2 === 0;
  const age = female ? 55 : ((cfg && +cfg.retAge) || 60);
  const d = new Date(b + 'T00:00:00'); d.setFullYear(d.getFullYear() + age);
  return d.toISOString().slice(0, 10);
}
export function searchEmps(emps, q) {
  const nq = normAr(q), dq = digits(q);
  if (!nq && !dq) return [];
  return emps.filter((e) => !e.settlement && (normAr(e.name).includes(nq) || (dq && [e.reqIn, e.reqOut, e.code, e.insno].some((v) => digits(v) === dq || (dq.length >= 4 && digits(v).includes(dq)))))).slice(0, 30);
}
export function health(emps, cfg) {
  emps = emps.filter((e) => !e.settlement);
  const act = emps.filter(isActive);
  return {
    active: act.length, resigned: emps.length - act.length,
    noIns: act.filter((e) => !digits(e.insno)).length,
    noPhone: act.filter((e) => !phoneOf(e)).length,
    noDocs: act.filter((e) => !(e.docs || []).length).length,
    atMin: act.filter((e) => +e.wage <= +(window.amanCore ? window.amanCore.ruleForDate(cfg, todayIso(), todayIso()).min : cfg.min)).length,
    atMax: act.filter((e) => +e.wage >= +(window.amanCore ? window.amanCore.ruleForDate(cfg, todayIso(), todayIso()).max : cfg.max)).length,
    pending: pendingReqs(emps, 7).length,
    dups: duplicates(emps).length,
    ununderstood: emps.filter((e) => e.inSt === 'غير مفهوم' || e.outSt === 'غير مفهوم').length,
  };
}
export function comparePay(pay, m1, m2) {
  const rows = (m) => { const map = new Map(); (pay || []).filter((b) => b.month === m).forEach((b) => (b.rows || []).forEach((r) => map.set(digits(r.nid) || normAr(r.name), r))); return map; };
  const a = rows(m1), b = rows(m2), out = [];
  for (const [k, r] of b) if (!a.has(k)) out.push({ type: 'جديد', name: r.name, wage: r.wage });
  for (const [k, r] of a) { if (!b.has(k)) out.push({ type: 'خرج', name: r.name, wage: r.wage }); else if (+b.get(k).wage !== +r.wage) out.push({ type: 'تغيّر أجر', name: r.name, wage: r.wage, wage2: b.get(k).wage }); }
  return out;
}
export const waLink = (e, text) => { const p = phoneOf(e); return p ? 'https://wa.me/2' + p + '?text=' + encodeURIComponent(text) : ''; };
export const WA_TEMPLATES = [
  ['مستند ناقص', (e) => 'أهلًا ' + e.name + '، محتاجين منك مستند ناقص لملف التأمينات، ياريت تبعته أو تجيبه المكتب. شكرًا.'],
  ['تأكيد دخول', (e) => 'أهلًا ' + e.name + '، تم تأكيد إضافة حضرتك في التأمينات الاجتماعية. بالتوفيق.'],
  ['تنبيه انقطاع', (e) => 'أهلًا ' + e.name + '، لاحظنا انقطاعك عن العمل، ياريت تتواصل معانا فورًا لتوضيح الموقف.'],
];
const dmyL = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
export function letterText(kind, e, comp) {
  const legal = 'إيطاليانو HT للملابس الجاهزة';
  const head = legal + '\n' + (comp ? comp.name : '') + '\nتحريرًا في ' + dmyL(todayIso()) + '\n\n';
  if (kind === 'خبرة') return head + 'شهادة خبرة\nتشهد الشركة بأن السيد/ة ' + e.name + ' عمل لدينا بوظيفة ' + (e.job || '—') + ' من ' + dmyL(e.start) + ' حتى ' + (e.end ? dmyL(e.end) : 'تاريخه') + '، وقد كان مثالًا في الالتزام وحسن السلوك.\n\nالتوقيع: ....................';
  if (kind === 'إفادة تأمين') return head + 'إفادة تأمينات\nتفيد الشركة بأن السيد/ة ' + e.name + ' مؤمن عليه لدينا برقم تأميني ' + (e.insno || '—') + ' اعتبارًا من ' + dmyL(e.start) + '.\n\nالتوقيع: ....................';
  return head + 'لمن يهمه الأمر\nتشهد الشركة بأن السيد/ة ' + e.name + ' يعمل لدينا بوظيفة ' + (e.job || '—') + ' اعتبارًا من ' + dmyL(e.start) + '.\n\nالتوقيع: ....................';
}
export function ics(events) {
  const esc = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aman System//Lists//AR'];
  events.forEach((ev, i) => { const d = String(ev.date || '').replace(/-/g, ''); if (!/^\d{8}$/.test(d)) return; lines.push('BEGIN:VEVENT', 'UID:aman-' + d + '-' + i + '@aman', 'DTSTART;VALUE=DATE:' + d, 'SUMMARY:' + esc(ev.title), 'END:VEVENT'); });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
export function download(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function exportXlsx(title, cols, rows, sub) {
  const sheets = [{ name: title.slice(0, 31), cols: cols.map((l) => ({ l })), rows: rows.map((raw) => ({ raw })) }];
  if (window.AmanRpt && window.AmanRpt.buildXlsx) {
    const data = await window.AmanRpt.buildXlsx(sheets, title, sub || '');
    if (data) { download(title + '-' + todayIso() + '.xlsx', new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); return true; }
  }
  download(title + '-' + todayIso() + '.csv', '\ufeff' + [cols.join(','), ...rows.map((r) => r.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(','))].join('\n'), 'text/csv;charset=utf-8');
  return false;
}
export function printHtml(title, bodyHtml, stamp) {
  const w = window.open('', '_blank'); if (!w) { toast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + title + '</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#111}h1{color:#0B2D5B;font-size:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:6px;text-align:right}th{background:#0B2D5B;color:#fff}.stamp{margin-top:40px;color:#0B2D5B;font-weight:700;border:2px solid #0B2D5B;display:inline-block;padding:8px 18px;border-radius:8px;transform:rotate(-4deg)}</style></head><body><h1>' + title + '</h1>' + bodyHtml + (stamp ? '<div class="stamp">' + stamp + '</div>' : '') + '<script>onload=()=>print()<\/script></body></html>');
  w.document.close();
}
// ---------- إعدادات محلية: قراءة فقط / ليلي مجدول / قفل / ختم / نسخة احتياطية ----------
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
export const getSet = (k, d) => { try { const v = JSON.parse(LS('ins_lists_' + k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
export const setSet = (k, v) => LS('ins_lists_' + k, JSON.stringify(v));
export const readOnly = () => getSet('readonly', false);
export function applyDarkSchedule() {
  const s = getSet('dark', { mode: 'manual', from: '19:00', to: '07:00' });
  if (s.mode === 'system') { document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; return; }
  if (s.mode !== 'schedule') return;
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes();
  const mins = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
  const dark = mins(s.from) <= mins(s.to) ? cur >= mins(s.from) && cur < mins(s.to) : cur >= mins(s.from) || cur < mins(s.to);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
const hashPin = async (pin) => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('aman:' + pin)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); };
export async function setPin(pin) { setSet('pin', pin ? await hashPin(pin) : ''); }
export async function checkPin(pin) { const h = getSet('pin', ''); return !h || h === await hashPin(pin); }
export const hasPin = () => !!getSet('pin', '');
export async function bioUnlock() {
  if (!window.PublicKeyCredential) return false;
  try { await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(16)), timeout: 30000, userVerification: 'preferred' } }); return true; } catch (e) { return false; }
}
let installed = false;
const hist = [];
export function goBack() {
  const prev = hist.pop();
  if (prev && typeof nv === 'function') { nv(prev); return prev; }
  if (typeof nv === 'function') nv('dash');
  return 'dash';
}
export function syncStatus() {
  try {
    const g = window.__amanSync;
    if (g) return { pending: g.pendingOps ? g.pendingOps() : 0, conflicts: g.openConflicts ? g.openConflicts() : 0, enabled: g.enabled ? !!g.enabled() : false, last: '' };
  } catch (e) {}
  return { pending: 0, conflicts: 0, enabled: false, last: '' };
}
export function installLists() {
  if (installed) return; installed = true;
  applyDarkSchedule(); setInterval(applyDarkSchedule, 60000);
  // زرار رجوع بالشريط العلوي على أندرويد فقط — حُذف من الديسكتوب بأمر المستخدم
  // (كان يظهر فوق لوجو أمان أعلى الشريط الجانبي). رجوع أندرويد المنظم بالأسفل باقٍ.
  const isNative = (() => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();
  if (isNative) {
    const bar = document.createElement('button');
    bar.textContent = 'رجوع'; bar.id = 'aman-back-btn';
    bar.style.cssText = 'position:fixed;top:8px;inset-inline-start:8px;z-index:900;padding:6px 14px;border-radius:10px;border:1px solid var(--bd,#ccc);background:var(--card,#fff);color:var(--tx,#111);font-weight:700;cursor:pointer';
    bar.onclick = () => goBack();
    document.body.appendChild(bar);
  }
  let lastBack = 0;
  document.addEventListener('backbutton', (ev) => {
    ev.preventDefault();
    const modal = document.querySelector('#modal.on,.ef-ov,.ocr-ov');
    if (modal) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
    const curPage = (typeof cur !== 'undefined' ? cur : '');
    if (curPage && curPage !== 'dash') { nv('dash'); return; }
    const now = Date.now();
    if (now - lastBack < 2000) { try { navigator.app && navigator.app.exitApp(); } catch (e) {} }
    else { lastBack = now; try { toast('اضغط رجوع مرة تانية للخروج'); } catch (e) {} }
  }, false);
  const _nv = window.nv;
  if (typeof _nv === 'function' && !_nv.__amanHist) {
    window.nv = function (page) { try { if (typeof cur !== 'undefined' && cur && cur !== page) hist.push(cur); } catch (e) {} return _nv.apply(this, arguments); };
    window.nv.__amanHist = true;
  }
  document.addEventListener('click', (ev) => {
    if (!readOnly()) return;
    const b = ev.target.closest && ev.target.closest('button,a');
    if (!b) return;
    const t = (b.textContent || '').trim();
    if (/حذف|حفظ|تعديل|إضافة|جديد|تأكيد|تنفيذ|استيراد|مسح/.test(t) && !/قراءة فقط|إلغاء/.test(t)) { ev.preventDefault(); ev.stopPropagation(); try { toast('وضع القراءة فقط مفعّل — عطّله من الإعدادات للتعديل'); } catch (e) {} }
  }, true);
  if (hasPin() && !sessionStorage.getItem('aman_unlocked')) {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0B2D5B;color:#fff;display:grid;place-items:center;text-align:center;padding:20px';
    ov.innerHTML = '<div><h2>أمان مقفول</h2><p>ادخل الرقم السري</p><input type="password" inputmode="numeric" style="font-size:22px;text-align:center;padding:10px;border-radius:10px;border:0" id="aman-pin"><div style="margin-top:12px"><button id="aman-pin-ok" style="padding:10px 28px;border-radius:10px;border:0;background:#F4B400;font-weight:700">فتح</button> <button id="aman-pin-bio" style="padding:10px 20px;border-radius:10px;border:0">بصمة</button></div></div>';
    document.body.appendChild(ov);
    const open = () => { sessionStorage.setItem('aman_unlocked', '1'); ov.remove(); };
    ov.querySelector('#aman-pin-ok').onclick = async () => { if (await checkPin(ov.querySelector('#aman-pin').value)) open(); else toast('رقم سري غلط'); };
    ov.querySelector('#aman-pin-bio').onclick = async () => { if (await bioUnlock()) open(); else toast('البصمة غير متاحة هنا — استخدم الرقم السري'); };
  }
}
