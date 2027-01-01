import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// يبني واجهة Vue كملف واحد عادي (IIFE) داخل src/ui ليُحمَّل من index.html بدون أي خادم.
export default defineConfig({
  root: 'ui',
  plugins: [vue()],
  define: {
    'process.env.NODE_ENV': '"production"',
    // مفتاح ترخيص PrimeUI (Community): يُمرَّر وقت البناء فقط عبر متغير
    // البيئة PRIMEUI_LICENSE_KEY، ولا يُكتب أبداً في الكود أو الريبو.
    // غيابه = سلوك اليوم (تظهر شارة الترخيص حتى يوجد المفتاح).
    '__PRIMEUI_LICENSE_KEY__': JSON.stringify(process.env.PRIMEUI_LICENSE_KEY || '')
  },
  build: {
    outDir: '../src/ui',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: 'src/main.js', name: 'AmanUIBundle', formats: ['iife'], fileName: () => 'aman-ui.js', cssFileName: 'aman-ui' }
  }
});
