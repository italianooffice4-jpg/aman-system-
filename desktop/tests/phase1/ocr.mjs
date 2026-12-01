// اختبار انحدار لمحرك OCR (Tesseract.js) على الديسكتوب.
// الخلفية: قراءة بطاقة الرقم القومي كانت تفشل برسالة
//   RuntimeError: Aborted(missing function: _ZN9tesseract13DotProductSSEEPKfS1_i)
// والسبب أن worker الخاص بـ tesseract.js 7 يختار متغير الـ core تلقائياً من
// كشف المزايا، فيختار relaxedsimd-lstm على أي كروميوم حديث — وملفا
// relaxed-simd في tesseract.js-core 7.0.0 معطوبان (غلاف JS يتوقع الدالة
// DotProductSSE بينما الـ wasm المضمّن لا يصدّرها). الإصلاح يثبّت ملف
// الـ core مباشرة (simd-lstm) بدل تمرير المجلد.
// التشغيل: node tests/phase1/ocr.mjs (يُشغَّل ضمن phase1/run.mjs بعد scan.mjs).
// الجزء الأول فحوص node فقط؛ والجزء الثاني Playwright بصورة اصطناعية
// مولّدة بـ canvas (لا صور بطاقة حقيقية).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PORT = +process.env.AMAN_TEST_PORT_OCR || 8766;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const v10d = fs.readFileSync(path.join(ROOT, 'src', 'merge', 'aman-v10.js'), 'utf8');
const v10a = fs.readFileSync(path.join(ROOT, '..', 'android', 'src', 'merge', 'aman-v10.js'), 'utf8');
const setupOcrD = fs.readFileSync(path.join(ROOT, 'scripts', 'setup-ocr.mjs'), 'utf8');
const setupOcrA = fs.readFileSync(path.join(ROOT, '..', 'android', 'scripts', 'setup-ocr.mjs'), 'utf8');
const VENDOR = path.join(ROOT, 'src', 'vendor', 'tesseract');
const STUB = 'missing function: _ZN9tesseract13DotProductSSEEPKfS1_i';
const pinned = (v10d.match(/CORE_PINNED='([^']+)'/) || [])[1];
const safe = (v10d.match(/CORE_SAFE='([^']+)'/) || [])[1];

/* ---------- 1) تثبيت الـ core في الكود (المنصتان) ---------- */
ok('الملف المثبّت معرّف (CORE_PINNED) وينتهي بـ .js', !!pinned && pinned.endsWith('.js'), pinned);
ok('ملف التراجع معرّف (CORE_SAFE) وينتهي بـ .js', !!safe && safe.endsWith('.js'), safe);
for (const [lbl, src] of [['ديسكتوب', v10d], ['أندرويد', v10a]]) {
  ok(`${lbl}: aman-v10.js يمرّر corePath المثبّت مباشرة`, src.includes('corePath:LOCAL+CORE_PINNED'), null);
  ok(`${lbl}: لا تمرير مجلد عارٍ corePath:LOCAL`, !/corePath:LOCAL[,}]/.test(src));
  ok(`${lbl}: لا mk({}) بلا corePath مثبّت (كان يختار relaxed تلقائياً)`, !/mk\(\{\}\)/.test(src));
  ok(`${lbl}: مسار CDN للـ core مثبّت على نفس الملف`, src.includes('CDN_CORE+CORE_PINNED'));
}
ok('aman-v10.js متطابق بايتاً بين المنصتين', v10d === v10a);

/* ---------- 2) مجلد vendor يحوي الملف المثبّت وملحقاته ---------- */
for (const f of [pinned, safe, 'worker.min.js', 'tesseract.min.js', path.join('lang', 'ara.traineddata.gz')]) {
  const p = path.join(VENDOR, f);
  ok(`vendor يحوي ${f} غير فارغ`, fs.existsSync(p) && fs.statSync(p).size > 0, fs.existsSync(p) ? fs.statSync(p).size : 'مفقود');
}

/* ---------- 3) حارس مباشر: الملف المثبّت سليم وملفا relaxed معطوبان ---------- */
const readCore = (f) => fs.readFileSync(path.join(VENDOR, f), 'utf8');
ok('الملف المثبّت لا يحوي stub الدالة المفقودة', !readCore(pinned).includes(STUB));
ok('ملف التراجع لا يحوي stub الدالة المفقودة', !readCore(safe).includes(STUB));
for (const f of ['tesseract-core-relaxedsimd.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  ok(`فحص ضابط: ${f} يحوي stub الدالة المفقودة (يثبت أن الحارس يكشف المتغير المعطوب)`, readCore(f).includes(STUB));
}

/* ---------- 4) نمط النسخ في setup-ocr.mjs يطابق الملف المثبّت ---------- */
for (const [lbl, src] of [['ديسكتوب', setupOcrD], ['أندرويد', setupOcrA]]) {
  const rxSrc = src.match(/\/\^tesseract-core[^/]*\//);
  ok(`${lbl}: setup-ocr.mjs يحوي نمط نسخ ملفات الـ core`, !!rxSrc, rxSrc && rxSrc[0]);
  const rx = rxSrc ? new RegExp(rxSrc[0].slice(1, -1)) : null;
  ok(`${lbl}: نمط النسخ يطابق اسم الملف المثبّت`, !!rx && rx.test(pinned), rxSrc && rxSrc[0]);
}
ok('setup-ocr.mjs متطابق بين المنصتين', setupOcrD === setupOcrA);

/* ---------- 5) Playwright: المحرك المثبّت يتهيأ ويتعرّف بلا إجهاض ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.gz': 'application/gzip' };
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>ocr test</title></head><body>
<script src="/src/vendor/tesseract/tesseract.min.js"></script>
<script>
window.__run = async (pinned) => {
  const out = { stage: '', error: null, text: null, coreRequested: null };
  const LOCAL = location.origin + '/src/vendor/tesseract/';
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 300;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 300);
  g.fillStyle = '#000'; g.font = 'bold 42px sans-serif';
  g.fillText('TEST 12345678901234', 40, 90);
  g.fillRect(40, 130, 720, 14); g.fillRect(40, 170, 520, 14); g.fillRect(40, 210, 640, 14);
  const img = cv.toDataURL('image/png');
  try {
    out.stage = 'createWorker';
    const worker = await Tesseract.createWorker('ara', 1, {
      workerPath: LOCAL + 'worker.min.js',
      corePath: LOCAL + pinned,
      langPath: LOCAL + 'lang',
      gzip: true, workerBlobURL: false
    });
    out.stage = 'recognize';
    const r = await worker.recognize(img);
    out.text = (r.data.text || '').slice(0, 200);
    await worker.terminate();
    out.stage = 'done';
  } catch (e) {
    out.error = String((e && e.message) || e);
  }
  return out;
};
</script></body></html>`;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__ocr_test.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
  const p = path.join(ROOT, url);
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(PORT, r));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  const coreFiles = [];
  page.on('request', req => { const u = req.url(); if (u.includes('tesseract-core')) coreFiles.push(u.split('/').pop()); });
  page.on('pageerror', e => console.log('  (pageerror:', e.message.slice(0, 200) + ')'));
  await page.goto(`http://localhost:${PORT}/__ocr_test.html`, { waitUntil: 'load' });
  const result = await page.evaluate((p) => window.__run(p), pinned);
  ok('المحرك المثبّت يُكمل recognize على صورة اصطناعية بلا استثناء', result.stage === 'done' && !result.error, result);
  ok('الملف المطلوب فعلاً هو الملف المثبّت (لا relaxed)', [...new Set(coreFiles)].length === 1 && coreFiles[0] === pinned, [...new Set(coreFiles)]);
  console.log('  (نص مقروء — للتشخيص فقط:', JSON.stringify(result.text) + ')');
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

console.log(`\n=== ocr: ${pass} نجح / ${fail} فشل ===`);
process.exit(fail ? 1 : 0);
