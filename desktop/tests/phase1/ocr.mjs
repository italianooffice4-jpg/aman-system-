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
import { createHash } from 'node:crypto';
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

/* ---------- 6) شرائط PaddleOCR: ثوابت وهندسة وملفات vendor وsetup-ocr ---------- */
const PD_SHA256 = 'b58f7d1cc7200566aae1d56ac26c17942881958ed100ac5a07d9a6e67150cbef';
const PADDLE_VENDOR = path.join(ROOT, 'src', 'vendor', 'paddle');
const geomOf = (src, name) => { const m = src.match(new RegExp(name + '=\\[([0-9.,\\s]+)\\]')); return m ? m[1].split(',').map(Number) : null; };
const pdNid = geomOf(v10d, 'PD_NID'), pdN1 = geomOf(v10d, 'PD_NAME1'), pdN2 = geomOf(v10d, 'PD_NAME2');
ok('هندسة شريط الرقم القومي [0.03,0.67,0.98,0.81]', JSON.stringify(pdNid) === JSON.stringify([0.03, 0.67, 0.98, 0.81]), pdNid);
ok('هندسة سطر الاسم الأول [0.38,0.34,0.98,0.41]', JSON.stringify(pdN1) === JSON.stringify([0.38, 0.34, 0.98, 0.41]), pdN1);
ok('هندسة سطر باقي الاسم [0.38,0.40,0.98,0.48]', JSON.stringify(pdN2) === JSON.stringify([0.38, 0.40, 0.98, 0.48]), pdN2);
ok('اسم ملف نموذج PaddleOCR معرّف', v10d.includes("PD_MODEL='arabic_PP-OCRv5_mobile_rec_infer.onnx'"));
ok('اسم ملف قاموس PaddleOCR معرّف', v10d.includes("PD_DICT='ppocrv5_arabic_dict.txt'"));
ok('مسارات wasm محلية فقط (wasmPaths = مجلد vendor)', v10d.includes('ort.env.wasm.wasmPaths=PADDLE_DIR'));
const pdSection = v10d.slice(v10d.indexOf('2ب) PaddleOCR'), v10d.indexOf('/* ---------- تجهيز صورة البطاقة'));
ok('قسم PaddleOCR في aman-v10.js بلا أي رابط (لا CDN)', !!pdSection && !pdSection.includes('http'), pdSection ? pdSection.length : 'مفقود');
ok('paddleStrips يقرأ الرقم من الشريط عبر findNID', v10d.includes('PRS.findNID(r.text)'));
ok('الرقم الصالح من الشريط يُعتمد (r.nidValid=true)', v10d.includes('if(pd.nidValid){r.nid=pd.nid;r.nidValid=true'));
ok('اسم PaddleOCR يفوز فقط إن زادت كلماته (pw>tw)', v10d.includes('if(pw>tw)r.name=pd.name'));
ok('قلب bidi معرّف (flipText) ويُستخدم لسطري الاسم', v10d.includes('const flipText=') && v10d.includes('pdCleanName(flipText(r.text))'));
ok('A.paddle مكشوف للاختبارات', v10d.includes('A.paddle={load:paddleLoad,rec:paddleRec'));
for (const [f, size] of [['arabic_PP-OCRv5_mobile_rec_infer.onnx', 8023442], ['ppocrv5_arabic_dict.txt', 2370], ['ort.wasm.min.js', 53796], ['ort-wasm-simd-threaded.mjs', 24738], ['ort-wasm-simd-threaded.wasm', 14848852]]) {
  const p = path.join(PADDLE_VENDOR, f);
  ok(`vendor/paddle يحوي ${f} بالحجم المتوقع`, fs.existsSync(p) && fs.statSync(p).size === size, fs.existsSync(p) ? fs.statSync(p).size : 'مفقود');
}
const modelHash = createHash('sha256').update(fs.readFileSync(path.join(PADDLE_VENDOR, 'arabic_PP-OCRv5_mobile_rec_infer.onnx'))).digest('hex');
ok('بصمة نموذج PaddleOCR مطابقة', modelHash === PD_SHA256, modelHash);
for (const [lbl, src] of [['ديسكتوب', setupOcrD], ['أندرويد', setupOcrA]]) {
  ok(`${lbl}: setup-ocr.mjs يحوي رابط نموذج PaddleOCR`, src.includes('huggingface.co/snowfluke/ppu-paddle-ocr-models'));
  ok(`${lbl}: setup-ocr.mjs يحوي بصمة النموذج`, src.includes(PD_SHA256));
  ok(`${lbl}: setup-ocr.mjs ينسخ ملفات onnxruntime-web الثلاثة`, ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'].every(f => src.includes("'" + f + "'")));
  ok(`${lbl}: setup-ocr.mjs يتخطى التنزيل إن وُجد الملف صالحاً`, src.includes('موجود وصالح'));
}
const pkgD = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const pkgA = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'android', 'package.json'), 'utf8'));
ok('ديسكتوب: onnxruntime-web 1.31.1 في dependencies', pkgD.dependencies && pkgD.dependencies['onnxruntime-web'] === '1.31.1', pkgD.dependencies && pkgD.dependencies['onnxruntime-web']);
ok('أندرويد: onnxruntime-web 1.31.1 في dependencies', pkgA.dependencies && pkgA.dependencies['onnxruntime-web'] === '1.31.1', pkgA.dependencies && pkgA.dependencies['onnxruntime-web']);

/* ---------- 5) Playwright: المحرك المثبّت يتهيأ ويتعرّف بلا إجهاض ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.onnx': 'application/octet-stream', '.txt': 'text/plain' };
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
const PAGE2 = `<!doctype html><html><head><meta charset="utf-8"><title>ocr paddle test</title></head><body>
<script>
window.enter = () => {}; window.docs = () => {}; window.form = () => {}; window.userM = () => {}; window.scanDoc = () => {};
</script>
<script src="/src/vendor/paddle/ort.wasm.min.js"></script>
<script src="/src/merge/aman-ocr-parse.js"></script>
<script src="/src/merge/aman-v10.js"></script>
<script>
window.__paddle = async () => {
  const out = { error: null, sessionMs: 0, loaded: false };
  try {
    const t0 = Date.now();
    const pd = await window.a9.paddle.load();
    out.sessionMs = Date.now() - t0;
    out.loaded = !!(pd && pd.session);
    if (!out.loaded) return out;
    const AD = '٠١٢٣٤٥٦٧٨٩';
    const digOnly = (s) => String(s || '').replace(/[٠-٩]/g, d => AD.indexOf(d)).replace(/[^0-9]/g, '');
    // (أ) شريط اصطناعي: أرقام مخترعة، مرسومة رقماً رقماً من اليسار
    const synth = document.createElement('canvas'); synth.width = 1400; synth.height = 120;
    const g = synth.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 120);
    g.fillStyle = '#000'; g.font = 'bold 72px sans-serif'; g.textBaseline = 'middle';
    const want = '28503151234567', east = '٢٨٥٠٣١٥١٢٣٤٥٦٧';
    for (let i = 0; i < 14; i++) g.fillText(east[i], 60 + i * 92, 62);
    const rs = await window.a9.paddle.rec(synth);
    const got = digOnly(rs.text);
    let match = 0; for (let i = 0; i < 14; i++) if (got[i] === want[i]) match++;
    out.syntheticNid = { conf: +rs.confidence.toFixed(3), digitsFound: got.length, match };
    // (ب) سطرا اسم اصطناعيان (اسمان مخترعان)، تعرّف كل سطر + قلب عبر دوال التطبيق
    const nameCv = (line) => {
      const c = document.createElement('canvas'); c.width = 1400; c.height = 140;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1400, 140);
      x.fillStyle = '#000'; x.font = 'bold 64px sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle';
      x.fillText(line, 1350, 70); return c;
    };
    const r1 = await window.a9.paddle.rec(nameCv('أحمد'));
    const r2 = await window.a9.paddle.rec(nameCv('محمد السيد علي'));
    out.syntheticName = {
      line1: window.a9.paddle.cleanName(window.a9.paddle.flip(r1.text)),
      line2: window.a9.paddle.cleanName(window.a9.paddle.flip(r2.text)),
      conf1: +r1.confidence.toFixed(3), conf2: +r2.confidence.toFixed(3)
    };
    // (ج) بطاقة اصطناعية كاملة بهندسة الشرائط الحقيقية: شريط الرقم + سطرا الاسم
    const card = document.createElement('canvas'); card.width = 2267; card.height = 1700;
    const cg = card.getContext('2d'); cg.fillStyle = '#fff'; cg.fillRect(0, 0, 2267, 1700);
    cg.fillStyle = '#000'; cg.textBaseline = 'middle';
    cg.font = 'bold 110px sans-serif';
    for (let i = 0; i < 14; i++) cg.fillText(east[i], 120 + i * 150, 1258);
    cg.font = 'bold 90px sans-serif'; cg.textAlign = 'right';
    cg.fillText('أحمد', 2220, 638);
    cg.fillText('محمد السيد علي', 2220, 748);
    const st = await window.a9.paddle.strips(card);
    out.syntheticCard = st ? { nidValid: !!st.nidValid, nid: st.nid || '', name: st.name || '', nameWords: String(st.name || '').split(/\\s+/).filter(Boolean).length } : null;
  } catch (e) { out.error = String((e && e.message) || e).slice(0, 500); }
  return out;
};
</script></body></html>`;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__ocr_test.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
  if (url === '/__ocr_paddle.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE2); }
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
/* ---------- 7) Playwright: شرائط PaddleOCR على صور اصطناعية (عبر كود التطبيق نفسه) ---------- */
  const ctx2 = await browser.newContext();
  const page2 = await ctx2.newPage();
  page2.setDefaultTimeout(180000);
  const vendorReq = [], externalReq = [];
  page2.on('request', req => {
    const u = req.url();
    if (u.startsWith(`http://localhost:${PORT}/`)) { if (u.includes('/src/vendor/paddle/')) vendorReq.push(u.split('/src/vendor/paddle/')[1]); }
    else externalReq.push(u);
  });
  page2.on('pageerror', e => console.log('  (pageerror:', e.message.slice(0, 200) + ')'));
  await page2.goto(`http://localhost:${PORT}/__ocr_paddle.html`, { waitUntil: 'load' });
  const pres = await page2.evaluate(() => window.__paddle());
  ok('جلسة PaddleOCR تُحمَّل من الملفات المحلية', pres.loaded && !pres.error, pres);
  ok('شريط اصطناعي: 14/14 رقماً عبر دالة التطبيق paddle.rec', pres.syntheticNid && pres.syntheticNid.match === 14, pres.syntheticNid);
  ok('سطران اصطناعيان: الاسم بعد القلب يطابق المرسوم', pres.syntheticName && pres.syntheticName.line1 === 'أحمد' && pres.syntheticName.line2 === 'محمد السيد علي', pres.syntheticName);
  ok('بطاقة اصطناعية كاملة: strips تعيد رقماً صالحاً واسماً من 4 كلمات', pres.syntheticCard && pres.syntheticCard.nidValid && pres.syntheticCard.nid === '28503151234567' && pres.syntheticCard.nameWords === 4, pres.syntheticCard);
  ok('كل طلبات PaddleOCR محلية (لا CDN)', externalReq.length === 0, externalReq);
  ok('النموذج والقاموس طُلبا من المجلد المحلي', vendorReq.includes('arabic_PP-OCRv5_mobile_rec_infer.onnx') && vendorReq.includes('ppocrv5_arabic_dict.txt'), [...new Set(vendorReq)]);
  console.log('  (جلسة PaddleOCR استغرقت:', pres.sessionMs + 'ms)');
  await ctx2.close();
} finally {
  await browser.close();
  server.close();
}

console.log(`\n=== ocr: ${pass} نجح / ${fail} فشل ===`);
process.exit(fail ? 1 : 0);
