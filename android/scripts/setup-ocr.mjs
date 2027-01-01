// تجهيز محرك قراءة البطاقة (OCR) ليعمل بدون إنترنت داخل البرنامج.
// الاستخدام (مرة واحدة، على جهاز فيه إنترنت، من مجلد المشروع):
//   npm i tesseract.js@7 tesseract.js-core@7 onnxruntime-web@1.31.1
//   node scripts/setup-ocr.mjs
// النتيجة: مجلد src/vendor/tesseract/ فيه المحرك وبيانات اللغة العربية (النسخة الدقيقة best)،
// ومجلد src/vendor/paddle/ فيه نموذج التعرّف العربي وقاموسه وملفات onnxruntime-web.
import { mkdirSync, copyFileSync, existsSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src', 'vendor', 'tesseract');
const lang = join(out, 'lang');
mkdirSync(lang, { recursive: true });

const nm = join(root, 'node_modules');
const must = (p) => { if (!existsSync(p)) { console.error('ناقص: ' + p + '\nشغّل أولاً: npm i tesseract.js@7 tesseract.js-core@7'); process.exit(1); } return p; };

copyFileSync(must(join(nm, 'tesseract.js', 'dist', 'tesseract.min.js')), join(out, 'tesseract.min.js'));
copyFileSync(must(join(nm, 'tesseract.js', 'dist', 'worker.min.js')), join(out, 'worker.min.js'));
const core = must(join(nm, 'tesseract.js-core'));
let n = 0;
for (const f of readdirSync(core)) if (/^tesseract-core.*\.(js|wasm)$/.test(f)) { copyFileSync(join(core, f), join(out, f)); n++; }
console.log('تم نسخ المحرك +', n, 'ملف core');

// بيانات اللغة (النسخة الدقيقة best). الحجم الإجمالي نحو 10–15 ميجا.
for (const l of ['ara']) { // العربية فقط: الإنجليزية لم تعد مستخدمة في القراءة
  const url = `https://tessdata.projectnaptha.com/4.0.0_best/${l}.traineddata.gz`;
  process.stdout.write('تنزيل ' + l + ' ... ');
  const r = await fetch(url);
  if (!r.ok) { console.error('فشل (' + r.status + ') ' + url); process.exit(1); }
  writeFileSync(join(lang, l + '.traineddata.gz'), Buffer.from(await r.arrayBuffer()));
  console.log('تم');
}

// PaddleOCR (شرائط الرقم القومي والاسم): نموذج التعرّف العربي PP-OCRv5
// + القاموس + ملفات onnxruntime-web. تُنزَّل مرة واحدة هنا (لا عند كل
// تشغيل)؛ التطبيق يعمل بلا الشرائط إن غابت الملفات (يرجع للمسار الحالي).
const paddle = join(root, 'src', 'vendor', 'paddle');
mkdirSync(paddle, { recursive: true });
const ortDist = join(nm, 'onnxruntime-web', 'dist');
for (const f of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  const p = join(ortDist, f);
  if (!existsSync(p)) { console.error('ناقص: ' + p + '\nشغّل أولاً: npm i onnxruntime-web@1.31.1'); process.exit(1); }
  copyFileSync(p, join(paddle, f));
}
console.log('تم نسخ onnxruntime-web (3 ملفات)');

// نموذج التعرّف العربي (8 ميجا) + القاموس — من Hugging Face
// (نفس المصدر الذي تستخدمه حزمة ppu-paddle-ocr).
const PD_BASE = 'https://huggingface.co/snowfluke/ppu-paddle-ocr-models/resolve/main/recognition/multi/arabic/v5';
const PD_SHA256 = 'b58f7d1cc7200566aae1d56ac26c17942881958ed100ac5a07d9a6e67150cbef';
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const dl = async (url, dest, sha) => {
  if (existsSync(dest) && (!sha || sha256(dest) === sha)) { console.log('موجود وصالح: ' + dest.split(/[\\/]/).pop()); return; }
  process.stdout.write('تنزيل ' + dest.split(/[\\/]/).pop() + ' ... ');
  const r = await fetch(url);
  if (!r.ok) { console.error('فشل (' + r.status + ') ' + url); process.exit(1); }
  writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  if (sha && sha256(dest) !== sha) { console.error('بصمة غير مطابقة ' + dest); process.exit(1); }
  console.log('تم');
};
await dl(PD_BASE + '/arabic_PP-OCRv5_mobile_rec_infer.onnx', join(paddle, 'arabic_PP-OCRv5_mobile_rec_infer.onnx'), PD_SHA256);
await dl(PD_BASE + '/ppocrv5_arabic_dict.txt', join(paddle, 'ppocrv5_arabic_dict.txt'), null);
console.log('اكتمل PaddleOCR.');
console.log('اكتمل. أعد تشغيل البرنامج وجرّب «قراءة بطاقة».');
