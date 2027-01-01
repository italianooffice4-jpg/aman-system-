// نقطة دخول حزمة المتصفح (الموجة 2ب) — تُبنى بـ esbuild إلى IIFE
// window.amanCore (scripts/build-bundle.mjs).
// الهجرات تُحقن في البناء عبر الاستيراد الافتراضي 'aman:migrations'
// (نصوص SQL من drizzle/sqlite/*.sql مرتبة) فلا تحتاج قراءة ملفات
// في المتصفح. sql.js نفسه يُحمَّل منفصلًا (sql-wasm.js) ويُمرَّر
// كـ window.SQL إلى createDataService.
import { MIGRATIONS, MIGRATIONS_SOURCE_HASH } from 'aman:migrations';
export * from './index.js';
export { MIGRATIONS, MIGRATIONS_SOURCE_HASH };
