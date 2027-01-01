# sql.js مخصص بفتس5 — `src/vendor/sqljs-fts5/`

بناء مخصص من sql.js ‏1.17.0 بفتس5 مفعَّل — الموجة 2ج (§5.1، Q1).

## لماذا بناء مخصص؟

الحزمة الرسمية `sql.js` (التي تأتي مع `npm install`) **بلا فتس5 إطلاقاً**
— `CREATE VIRTUAL TABLE ... USING fts5` يفشل بـ `no such module: fts5`
(أُثبت بالتجربة في `docs/wave-2/sqlite-spike.md` وفي حزمة 2ج الذهبية
C-4.1). والبحث النصي في التطبيق يحتاج تطابقاً جزئياً داخل الكلمة
(«حمد» تجد «محمد») — وهذا لا يحققه إلا مُجزِّئ trigram في فتس5.

## كيف بُني

- المصدر: `sql-js` ‏1.17.0 (نفس إصدار الاعتماد في `package.json`).
- الأداة: Emscripten (`emcc`) — ملف `Makefile` في المصدر مع العلم
  `-s SQLITE_ENABLE_FTS5=1` (إعداد `SQLITE_ENABLE_FTS5` في `sqlite3.c`
  المضمَّن). لا تعديل على كود SQLite نفسه — تفعيل علم بناء فقط.
- المخرجات هنا فقط: `sql-wasm.js` (المُحمِّل) + `sql-wasm.wasm`
  (الثنائية، SQLite ‏3.54.1). لا ملفات أخرى من البناء.

## البصمات (SHA-256)

- `sql-wasm.js`: `18f2087e78c5d6fd6f9f7246a4575039acecde61f5fff29025adfe82312304a3`
- `sql-wasm.wasm`: `94dfdb2a0657bdf88f8a32cd4438e35c3bd75c7944edda9426500da47b4b56f1`

الملفان متطابقان بايتاً بين الديسكتوب والأندرويد (تتحقق منهما الحزمة
الذهبية wave2c في C-6.4a). إن أعدت البناء فحدِّث البصمتين هنا.

## كيف يُستخدم

- `desktop/src/merge/aman-v18-relational.js` (`loadSqlJs`): يجرّب هذا
  البناء أولاً، ويفحص `sqlite_compileoption_used('ENABLE_FTS5')`؛
  فإن غاب (أو فشل التحميل) يرجع للبناء الرسمي من
  `node_modules/sql.js/dist/` — والبحث حينها بمسار LIKE (أبطأ،
  لكن النتائج نفسها — C-4.3).
- `android/scripts/prepare-www.mjs`: يفشل البناء مبكراً إن غاب أحد
  الملفين بدل أن يرجع التطبيق صامتاً إلى LIKE على الجهاز.
- الهجرة `0005_fts5_trigram.sql` تحمل العلامة `aman:requires-fts5`:
  المرآة تتخطاها على المحرك الرسمي ويبقى المخطط `0004` (C-4.1d).

## إعادة البناء (عند ترقية sql.js)

1. احصل على مصدر sql.js بالإصدار الجديد.
2. ابنِ بـ Emscripten مع تفعيل FTS5.
3. انسخ `sql-wasm.js` + `sql-wasm.wasm` إلى هنا وإلى
   `android/src/vendor/sqljs-fts5/` (نفس الملفين).
4. حدِّث البصمتين أعلاه وشغّل `node tests/golden/wave2c-run.mjs`
   (C-4.1 + C-6.4).
