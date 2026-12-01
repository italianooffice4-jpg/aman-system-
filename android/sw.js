/* تطبيق الويب التقدمي (PWA) — الموجة 4، الخطوة 4-6.
   يخدم الغلاف نفسه الذي يخدمه غلاف Capacitor (www) بلا أي كود مكرر:
   نفس index.html ونفس src/ ونفس aman-core.
   - الكاش موسوم برقم الإصدار: __AMAN_VERSION__ يستبدله
     android/scripts/prepare-www.mjs برقم الإصدار عند التجميع، فكل إصدار
     جديد يبني كاشاً جديداً ويحذف القديم تلقائياً (تحديث بلا APK).
   - بديل index.html للتنقل (mode === 'navigate') فقط — لا لطلب سكربت
     أو CSS (إرجاع HTML لطلب سكربت يرمي SyntaxError 'Unexpected token <'
     — درس من Spike الخطوة 4-6).
   - دون اتصال: الغلاف من الكاش؛ والبيانات أصلاً محلية (localStorage +
     IndexedDB) فالعمل دون اتصال لا يحتاج الشبكة إطلاقاً.
   - لا يلمس بيانات ولا مزامنة: المزامنة (v7/v8 + Outbox) فوقه كما هي. */
var PWA_VERSION = '__AMAN_VERSION__';
var CACHE = 'aman-pwa-' + PWA_VERSION;
var PRECACHE = [
  'index.html',
  'manifest.webmanifest',
  'android-shim.js',
  'src/merge/aman-app-version.js',
  'src/ui/aman-ui.js',
  'src/ui/aman-ui.css',
  'src/merge/aman-core.bundle.js',
  'node_modules/xlsx/dist/xlsx.full.min.js',
  'node_modules/sql.js/dist/sql-wasm.js',
  'node_modules/sql.js/dist/sql-wasm.wasm',
  'src/vendor/sqljs-fts5/sql-wasm.js',
  'src/vendor/sqljs-fts5/sql-wasm.wasm'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
        return res;
      }).catch(function () { return caches.match('index.html'); });
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    });
  }));
});
