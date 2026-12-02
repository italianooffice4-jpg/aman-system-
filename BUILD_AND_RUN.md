# تعليمات التشغيل والبناء

**الرموز:** ✅ جُرِّب فعليًا في بيئتي (Linux بلا إنترنت) • 👤 المستخدم نفّذه (دليل ضمني فقط) • ⚠️ مقترح **لم يُجرَّب**.
كل الأوامر تُنفَّذ **من داخل مجلد المشروع المعني** (`desktop/` أو `android/`).

---

## أ) نسخة الكمبيوتر — `desktop/` (Windows)

### الأدوات
| الأداة | الإصدار | ملاحظة |
|---|---|---|
| Windows | 10/11 | المسح الضوئي يعتمد على WIA + Windows PowerShell 5.1 (مدمج) |
| Node.js (+npm) | LTS **20.x أو 22.x** | في بيئتي استُخدم v22 فقط لاختبارات الصياغة |
| Electron | `^45.5.0` | يُنزَّل بـ `npm install` |
| electron-builder | `^25.1.8` | لبناء المثبّت |
| Vite / @vitejs/plugin-vue | `^6.0.0` / `^5.2.0` | لبناء واجهة Vue (تجربة) |
| Vue / PrimeVue / @primeuix/themes / Pinia | `^3.5.13` / `^4.3.0` / `^1.0.0` / `^2.3.1` | للتجربة فقط (devDependencies) — Pinia لحالة الواجهة فقط (الموجة 3) |

الإصدارات الفعلية المحددة في `package.json` (مولَّدة منه):

الإصدار في package.json: `13.0.0-pilot` (اسم المنتج: Aman System)

| الحزمة | الإصدار المحدد | النوع |
|---|---|---|
| `xlsx` | `0.18.5` | تشغيل |
| `tesseract.js` | `7.0.0` | تشغيل |
| `tesseract.js-core` | `7.0.0` | تشغيل |
| `electron` | `^45.5.0` | تطوير/بناء |
| `electron-builder` | `^25.1.8` | تطوير/بناء |
| `vite` | `^6.0.0` | تطوير/بناء |
| `@vitejs/plugin-vue` | `^5.2.0` | تطوير/بناء |
| `vue` | `^3.5.13` | تطوير/بناء |
| `primevue` | `^4.3.0` | تطوير/بناء |
| `@primeuix/themes` | `^1.0.0` | تطوير/بناء |

> لا يوجد `package-lock.json` (انظر NEXT_STEPS خطوة 3). الإصدارات بصيغة `^` ستُحدَّد فعليًا عند أول تثبيت.

### الأوامر
| الأمر | الغرض | الحالة |
|---|---|---|
| `node --check main.js preload.js library.js src/merge/aman-v12-library.js src/merge/aman-v13-ui.js scripts/*.mjs` (كل ملف على حدة) | فحص الصياغة | ✅ نجح |
| `node tests/library.test.js` | اختبار مكتبة المستندات | ✅ `ALL OK` |
| `node tests/page-library.sim.js` | محاكاة سكربت المكتبة في الواجهة | ✅ نجح |
| `node tests/page-settings.sim.js` | محاكاة كارت الإعدادات | ✅ نجح |
| `1-install.bat` ≡ `npm ci` (ثم `postinstall`: تحميل OCR + `vite build`؛ وفشل بناء الواجهة يوقف التثبيت ولا يطبع Done) | تثبيت التبعيات وبناء الواجهة | ⚠️ لم يُجرَّب بنسخة v13 (يحتاج إنترنت) |
| `npm run setup-ocr` (`node scripts/setup-ocr.mjs`) | تنزيل محرك/لغة OCR العربي إلى `src/vendor/` | ⚠️ لم يُجرَّب (إنترنت) |
| `npm run ui:build` (`node ../packages/aman-ui/scripts/gen-theme.mjs && node scripts/lint-vue.mjs && vite build --config ui/vite.config.js`) | توليد `ui/src/core/theme.js` من `theme-tokens.css` ثم بناء واجهة Vue إلى `src/ui/aman-ui.js` و`.css` | ⚠️ لم يُجرَّب — **لم يُترجَم الـ SFC من قبل** |
| `2-run.bat` ≡ `npm run ui:build` ثم `npm start` (`electron .`) | تشغيل البرنامج للتجربة | ⚠️ لم يُجرَّب |
| `3-build-installer.bat` ≡ `npm run ui:build` ثم `npm run dist` (`electron-builder --win nsis portable`) | بناء المثبّت والنسخة المحمولة | ⚠️ لم أجرّبه؛ 👤 المستخدم بنى وثبّت مثبّتًا من نسخة v11 للغلاف (مسار التثبيت ظهر في لقطته) |
| `powershell -NoProfile -ExecutionPolicy Bypass -STA -File scripts\scan.ps1 -Mode list` | تشخيص يدوي: قائمة الماسحات (JSON) | ⚠️ لم يُجرَّب |

### المخرجات المتوقعة (افتراضيات electron-builder — **لم تُتحقق**)
* `dist/Aman System Setup 13.0.0-pilot.exe` (مثبّت NSIS)
* `dist/Aman System 13.0.0-pilot.exe` (محمولة)
* `dist/win-unpacked/` (مجلد غير مضغوط)

### أماكن البيانات على جهاز المستخدم (متوقعة)
* التثبيت: `%LOCALAPPDATA%\Programs\Aman System\` (👤 ظهر في لقطته).
* بيانات البرنامج + `aman-config.json`: `%APPDATA%\Aman System\`.
* المكتبة: المجلد الذي اختاره (الافتراضي `Documents\Aman Library`).

### التوقيع
غير موقّعة (تحذير SmartScreen عند التشغيل أول مرة). التوقيع اختياري: متغيرات `CSC_LINK` و`CSC_KEY_PASSWORD` (نموذج فارغ في `config-samples/`). الأسرار لا تُضمَّن في المشروع.

---

## ب) نسخة أندرويد — `android/`

### الأدوات
| الأداة | الإصدار | ملاحظة |
|---|---|---|
| Node.js | 20+ | (workflow يستخدم 20) |
| JDK | 21 | يتطلبه Capacitor 7 — حسب علمي، تحقق من توثيق Capacitor |
| Android Studio + Android SDK | حديث | للبناء المحلي (يفتح مرة ليثبّت الـ SDK ويضبط `ANDROID_HOME`) |
| Capacitor | `^7.0.0` | cli/core/android/filesystem/share |
| GitHub Actions (بديل لـ Android Studio) | `ubuntu-latest`, `actions/setup-java@v4`, `android-actions/setup-android@v3` | `.github/workflows/build-apk.yml` |

الإصدارات المحددة في `package.json` (مولَّدة منه):

الإصدار في package.json: `11.0.0` (مبني على كود v11؛ لا يتضمن v12/v13)

| الحزمة | الإصدار المحدد | النوع |
|---|---|---|
| `@capacitor/android` | `^7.0.0` | تشغيل |
| `@capacitor/core` | `^7.0.0` | تشغيل |
| `@capacitor/filesystem` | `^7.0.0` | تشغيل |
| `@capacitor/share` | `^7.0.0` | تشغيل |
| `tesseract.js` | `7.0.0` | تشغيل |
| `tesseract.js-core` | `7.0.0` | تشغيل |
| `xlsx` | `0.18.5` | تشغيل |
| `@capacitor/assets` | `^3.0.5` | تطوير/بناء |
| `@capacitor/cli` | `^7.0.0` | تطوير/بناء |

### الأوامر
| الأمر | الغرض | الحالة |
|---|---|---|
| `node --check android-shim.js scripts/*.mjs` | فحص الصياغة | ✅ نجح |
| `node scripts/prepare-www.mjs` | تجميع الواجهة في `www/` وحقن `android-shim.js` + نسخ بيان PWA والـ SW وحقن الإصدار في الكاش (الموجة 4، 4-6) | ✅ جُرِّب **بملف xlsx وهمي** (نجح؛ النسخة الحقيقية تتطلب `npm install`) |
| `npm install` | تثبيت التبعيات (+ تحميل OCR) | ⚠️ لم يُجرَّب |
| `npm run android:init` | `prepare-www` + `cap add android` + صلاحية الكاميرا + أيقونة + `cap sync` | ⚠️ لم يُجرَّب |
| `cd android && gradlew.bat assembleDebug` (ويندوز) / `./gradlew assembleDebug` (لينكس/ماك) | بناء APK | ⚠️ لم يُجرَّب |
| `build-apk.bat` (يجمع ما سبق على ويندوز) | بناء بضغطة واحدة | ⚠️ لم يُجرَّب |
| GitHub Actions ← Build APK ← Run workflow | بناء على السحابة | ⚠️ لم يُجرَّب (المستخدم لم يرفع مستودعًا بعد) |
| `npm run android:sync` | إعادة تجميع `www` ومزامنة بعد أي تعديل | ⚠️ لم يُجرَّب |

### المخرجات المتوقعة
* محليًا (من داخل مجلد المشروع `android/` في هذا الأرشيف): `android/app/build/outputs/apk/debug/app-debug.apk` — أي أن مجلد المنصة الذي يُولِّده `cap add android` يُنشأ **داخل** مجلد المشروع ويحمل نفس الاسم `android/`.
* على GitHub: ملف artifact باسم `AmanSystem-apk` يحوي `app-debug.apk`.

### التوقيع
APK الحالي موقّع بمفتاح **debug** (يُثبَّت عاديًا بتفعيل «مصادر غير معروفة»؛ لا يصلح للنشر على Google Play). توقيع release يتطلب مفتاحًا يملكه المستخدم (`.jks`) وكلمات مروره — **لا تُضمَّن في أي أرشيف**. نموذج فارغ: `config-samples/android-signing.sample.properties`. التنفيذ لم يتم (NEXT_STEPS خطوة 7).

### تطبيق الويب التقدمي PWA (الموجة 4، الخطوة 4-6)
- **الملفات:** `android/manifest.webmanifest` + `android/sw.js` + غراء `android/src/merge/aman-pwa.js` (أندرويد فقط). `prepare-www.mjs` ينسخ البيان والـ SW إلى `www/` ويحقن رقم الإصدار من `package.json` في اسم الكاش (`aman-pwa-<إصدار>`) — كل إصدار جديد يبني كاشاً جديداً تلقائياً.
- **التفعيل:** مفتاح القلب `ins_sync_pwa` افتراضياً مغلق (بطاقة الإعدادات «تطبيق الويب التقدمي (PWA)»)؛ والتسجيل يعمل على http(s) فقط — لا `file://`.
- **الاختبار محلياً:** خدم `www/` عبر HTTP (مثال: `python3 -m http.server 8123 --directory android/www`) وافتح `http://127.0.0.1:8123/` في Chrome — سجّل `ins_sync_pwa='1'` من وحدة التحكم وأعد التحميل؛ والغلاف يعمل دون اتصال بعد تحميل واحد متصل.
- **النشر (قرار لاحق للمستخدم):** التثبيت الفعلي على أندرويد يحتاج مضيف HTTPS يخدم `www/` (البيان بمسارات نسبية فيعمل تحت أي مسار فرعي) — لا مضيف اليوم، وبلا مضيف يعمل PWA محلياً فقط. لا أسرار في أي ملف PWA؛ والبيانات تبقى محلية (localStorage + IndexedDB) والمزامنة فوقها كما هي.

---

## ج) استكشاف أخطاء سريع
* فشل `vite build`: انسخ نص الخطأ كاملًا (غالبًا صياغة في `ui/src/EmpPage.vue`)؛ البرنامج يعمل بالشكل القديم بدون الحزمة.
* خطأ في المسح: شغّل أمر `scan.ps1 -Mode list` اليدوي أعلاه؛ تأكد أن الماسح معرَّف في Windows. لو تعريف HP لا يدعم WIA المباشر يرجع البرنامج للشاشة القديمة، أو استخدم «جلب آخر ملف» من مجلد HP Scan.
* خطأ «Missing closing '}'» في PowerShell = مشكلة ترميز: الملف يجب أن يبقى ASCII فقط + BOM (لا تضع نصًا عربيًا في `scan.ps1`).

---

## د) نشر دالة `aman-sync` (الموجة 4، الخطوة 4-1) 👤

الدالة في الريبو فقط (`supabase/functions/aman-sync/index.ts`) — **غير منشورة**. النشر خطوة مستخدم منفصلة (كما نُشرت `aman-read`)؛ والعقد الكامل في `supabase/functions/aman-sync/README.md`. بلا نشر، التطبيق يبقى على بروتوكول v7 كما هو (المفاتيح افتراضياً مغلقة).

### بالـ CLI

```bash
supabase login
supabase link --project-ref wchtdoveinffnzmeygsf
supabase secrets set AMAN_MUSE_KEY=<المفتاح المشترك نفسه المستخدم في aman-read>
supabase functions deploy aman-sync --project-ref wchtdoveinffnzmeygsf --no-verify-jwt
```

`--no-verify-jwt` ضروري: الدالة تتحقق بنفسها من توكن المستخدم أو من `x-aman-key` (كما في `aman-read`)، وبوابة Supabase لا تملك توكن Muse.

### أو من Dashboard

1. افتح المشروع `wchtdoveinffnzmeygsf` في Supabase Dashboard.
2. Edge Functions ← Create a new function ← الاسم `aman-sync` ← الصق محتوى `index.ts` ← Deploy.
3. Edge Functions ← Secrets ← أضف `AMAN_MUSE_KEY` (نفس قيمة `aman-read`؛ اختياري — لمسار Muse فقط).
4. في إعدادات الدالة: عطّل **Verify JWT** (الدالة تتحقق بنفسها).

لا جداول جديدة ولا سياسات RLS جديدة: الدالة تستخدم `service_role` داخلياً على صف `workspace` نفسه.

### التفعيل بعد النشر

من وحدة تحكم المتصفح في التطبيق (لا واجهة إعدادات لها بعد):

```js
localStorage.setItem('ins_sync_outbox', '1'); // تسجيل العمليات
localStorage.setItem('ins_sync_v8', '1');     // بروتوكول v8
```

ثم «مزامنة الآن» من بطاقة السحابة. التراجع الفوري بلا بناء: `ins_sync_v8='0'` يعيد v7 (الطابور يبقى محلياً ولا يُرسل).

---

## هـ) إنشاء مخزن `aman-docs` + سياساته (الموجة 4، الخطوة 4-2) 👤

المخزن **غير منشأ** — إنشاؤه وسياساته خطوة مستخدم منفصلة (لا يمكن
إنشاؤه من كود الريبو؛ والدالة `aman-sync` لا تنشئ مخزناً ولا تتحقق
من وجوده). بلا مخزن: البيانات الوصفية للمستندات تُزامَن عادياً،
لكن الرفع/التنزيل يفشل بهدوء وتبقى الثنائيات محلية (وتُعاد
المحاولة عند كل مزامنة ناجحة). لا أسرار هنا — كل شيء بمفاتيح
المشروع نفسه.

### 1. إنشاء المخزن (Dashboard ← Storage ← Create bucket)

- الاسم: `aman-docs` — **خاص (Public: off)**.
- حد حجم الملف: 8MB (يطابق حد التطبيق في `addDocs`).
- أنواع الملفات المسموحة: `image/*` و`application/pdf` (اختياري —
  التطبيق يرفع الصور وPDF فقط عملياً).

أو بـ SQL (محرر SQL في Dashboard):

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aman-docs', 'aman-docs', false, 8388608,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
```

### 2. سياسات RLS (المستخدم يرى ملفاته فقط)

المسار في المخزن = بصمة SHA-256 نفسها (بلا مجلد مستخدم — عنونة
بالمحتوى)، فالعزل بعمود المالك `storage.objects.owner` (يُملأ
تلقائياً بمعرّف المستخدم السحابي عند الرفع بتوكنه). نفّذ في محرر
SQL:

```sql
-- القراءة: ملفاتي فقط
create policy "aman-docs: قراءة ملفاتي"
on storage.objects for select
using (bucket_id = 'aman-docs' and auth.uid() = owner);

-- الرفع: ملفاتي فقط (والمسار بصمة 64 خانة ست عشرية)
create policy "aman-docs: رفع ملفاتي"
on storage.objects for insert
with check (bucket_id = 'aman-docs' and auth.uid() = owner);

-- التحديث: ملفاتي فقط (لا يُستخدم عملياً — x-upsert: false)
create policy "aman-docs: تحديث ملفاتي"
on storage.objects for update
using (bucket_id = 'aman-docs' and auth.uid() = owner)
with check (bucket_id = 'aman-docs' and auth.uid() = owner);

-- الحذف: ملفاتي فقط (تنظيف ما بعد تأكيد doc-delete)
create policy "aman-docs: حذف ملفاتي"
on storage.objects for delete
using (bucket_id = 'aman-docs' and auth.uid() = owner);
```

ملاحظة: RLS مفعّلة افتراضياً على `storage.objects` في Supabase؛
وبلا هذه السياسات يرفض المخزن كل طلب (خطأ `403`) — فالرفع
والتنزيل يفشلان بهدوء في التطبيق حتى تُنشأ.

### 3. التفعيل في التطبيق (بعد إنشاء المخزن)

من وحدة تحكم المتصفح في التطبيق (لا واجهة إعدادات لها بعد):

```js
localStorage.setItem('ins_sync_outbox', '1'); // تسجيل العمليات (إن لم تكن)
localStorage.setItem('ins_sync_v8', '1');     // بروتوكول v8 (إن لم يكن)
localStorage.setItem('ins_sync_docs', '1');   // مزامنة المستندات
```

ثم «مزامنة الآن» من بطاقة السحابة. التراجع الفوري بلا بناء:
`ins_sync_docs='0'` يوقف مزامنة المستندات (العمليات المرحَّلة
تُسقط، وتستعيدها المصالحة عند التفعيل) — والبيانات الوصفية المحلية
والثنائيات لا تُمس.

### 4. التحقق السريع (بعد التفعيل)

1. ارفع مستنداً من موظف على جهاز — سطر الحالة في بطاقة السحابة
   يذكر «مستندات: 1 رُفعت» (أو «1 موجودة أصلاً» عند إعادة الرفع).
2. افتح التطبيق على الجهاز الثاني وزامِن — اسم المستند يظهر،
   وفتحه ينزّل محتواه (مطابق بايتاً).
3. احذف المستند من الجهاز الأول وزامِن الجهازين — يختفي الاسم من
   الثاني، ويُحذف كائن المخزن بعد زوال آخر إشارة للبصمة نفسها.

## و) طابور مراجعة المطابقة (الموجة 4، الخطوة 4-3)

بلا أي إعداد سحابي — التفعيل من الإعدادات نفسها (بطاقة «مطابقة
المرتبات»): خانة «تفعيل طابور مراجعة المطابقة» (`ins_sync_review`،
افتراضياً مغلق) وحقل «عتبة التلقائي» (`ins_match_conf`، افتراضياً
`0.95`)، أو من وحدة تحكم المتصفح:

```js
localStorage.setItem('ins_sync_review', '1'); // إظهار الطابور في شاشة المطابقة
localStorage.setItem('ins_match_conf', '0.95'); // تلقائي ≥ 0.95، وما دونه مراجعة
```

ثم افتح شاشة «مطابقة كشوف المرتبات» واختر شهراً — تقرير الفروقات
(تلقائي/محال/مقرر/بانتظار/خصم على اسم غير مسجل) يظهر دائماً،
والطابور يظهر عند التفعيل. كل قرار (تأكيد/رفض/اختيار موظف آخر)
يُسجَّل في السجل بإجراء «مراجعة مطابقة» ويظهر في `audit_log` كـ
`payroll.review`. التراجع بلا بناء: `ins_sync_review='0'` يخفي
الطابور فوراً — والقرارات المسجلة تبقى في السجل و`audit_log`.

## ز) التنبيهات المجدولة والتقارير الدورية (الموجة 4، الخطوة 4-4)

بلا أي إعداد سحابي — التفعيل من الإعدادات نفسها (بطاقة «التنبيهات
المجدولة والتقارير الدورية»): خانة `ins_sync_alerts` (افتراضياً
مغلق) + نافذة الرخصة `ins_alert_license_days` (30 يوماً) + مهلة
التأكيد `ins_alert_confirm_days` (7 أيام) + مهلة الكشف
`ins_alert_pay_days` (7 أيام) + تردد التقارير `ins_report_freq`
(`monthly` افتراضياً، أو `weekly` أو `off`)، أو من وحدة تحكم
المتصفح:

```js
localStorage.setItem('ins_sync_alerts', '1'); // تفعيل المجدول
localStorage.setItem('ins_alert_confirm_days', '7');
localStorage.setItem('ins_alert_pay_days', '7');
localStorage.setItem('ins_alert_license_days', '30');
localStorage.setItem('ins_report_freq', 'monthly');
```

ثم افتح التطبيق: الفحص يعمل عند الفتح وكل 15 دقيقة، والتنبيهات
تظهر في بطاقة لوحة التحكم «التنبيهات والمتابعة» ونافذة الجرس مع
شارة عدد في الشريط العلوي — بلا نوافذ قسرية. نقرة تنبيه الكشف
تفتح المطابقة على الشهر نفسه؛ ونقرة تذكير التقرير تفتح منشئ
التقارير (صفحة «التقارير والطباعة»، تبويب «منشئ التقارير») حيث
التوليد بنقرة واحدة PDF/Excel؛ وتوليد PDF ناجح يُسجَّل تلقائياً
كآخر توليد فيختفي التذكير حتى الفترة التالية (Excel يُسجَّل
يدوياً — انظر كتيب التشغيل). التراجع بلا بناء:
`ins_sync_alerts='0'` يوقف الفحص والتذكيرات فوراً.

## ح) التحديثات المتدرجة والتراجع (الموجة 4، الخطوة 4-5أ)

بلا أي إعداد سحابي جديد — التفعيل من الإعدادات نفسها (بطاقة
«التحديثات المتدرجة»): خانة `ins_sync_upd` (افتراضياً مغلق) +
علامة «هذا جهازي الرئيسي» (تخزّن معرّف الجهاز في
`ins_upd_owner_device` — يصله التحديث عند اكتمال التدرج 100%
فقط، قاعدة R10)، أو من وحدة تحكم المتصفح:

```js
localStorage.setItem('ins_sync_upd', '1'); // تفعيل التدرج
// تعليم هذا الجهاز رئيسياً (يصله التحديث أخيراً عند 100%):
localStorage.setItem('ins_upd_owner_device', localStorage.getItem('ins_upd_device_id') || '');
```

والنشر المتدرج بأمر `make-release` (من مجلد `desktop`):

```bash
node scripts/make-release.mjs --version 15.10.0 --rollout 10   # أول قناة: 10%
node scripts/make-release.mjs --version 15.10.0 --rollout 50   # بعد نجاح القناة الأولى
node scripts/make-release.mjs --version 15.10.0 --rollout 100  # اكتمال التدرج
node scripts/make-release.mjs --version 15.10.0 --rollout 50 --rollout-paused  # إصدار موقوف
```

وتقارير التشغيل (بلا بيانات شخصية — الإصدار + النتيجة + فئة
السبب فقط) تُجمَع من أجهزة القناة الأولى في ملف JSON
(`[{v, ok, reason, at}]` — تنسخ من نافذة التحديثات: عدد الفشل
من الإجمالي، والتفصيل في `updates/state.json` بمجلد بيانات
المستخدم تحت `runReports`)، ثم تُمرَّر عند رفع التدرج:

```bash
node scripts/make-release.mjs --version 15.10.0 --rollout 50 --reports reports.json
```

فإن تجاوزت التقارير عتبة الفشل (4 تقارير فأكثر ونسبة فشل
> 25%) يرفض الأمر النشر تلقائياً (خروج 1) — ولا يُنشَر حينها
إلا بـ `--rollout-paused` (إصدار موقوف) أو `--force-rollout`
(تجاوز صريح بعد مراجعة التقارير). التراجع بلا بناء:
`ins_sync_upd='0'` يوقف التدرج فوراً — والتراجع الآلي نفسه
(فحص السلامة بعد التحديث) يبقى حماية أخيرة دائماً.

### توقيع البيان (4-5ب — ADR-042)

التحقق من التوقيع مفعَّل بالسباكة والمفتاح العام مضمَّن في
التطبيق — لكن التوقيع **اختياري** (بقرار المستخدم 2026-12-02):
بيان موقَّع يُتحقق منه، وبيان بلا توقيع يُقبل (sha256 فقط).
إعادة الإلزام بقلب `required` إلى `true` في `update-pubkey.json`.
الخطوات — مرة واحدة، على كمبيوتر المستخدم (أبداً في الريبو):

1. **توليد زوج المفاتيح** (Node 20+، من أي مجلد — الملفان
   يُكتبان في المجلد الحالي):
```bash
node -e "const c=require('node:crypto'),f=require('node:fs');const{publicKey,privateKey}=c.generateKeyPairSync('ed25519');const pub=publicKey.export({format:'der',type:'spki'}).subarray(-32);const kid=c.createHash('sha256').update(pub).digest('hex').slice(0,8);f.writeFileSync('aman-update-signing-key.json',JSON.stringify(privateKey.export({format:'jwk'})));f.writeFileSync('update-pubkey.json',JSON.stringify({alg:'ed25519',keyId:kid,publicKey:Buffer.from(pub).toString('hex'),required:false},null,2));console.log('keyId:',kid);"
```
2. **الحفظ:** `aman-update-signing-key.json` (الخاص) يبقى عند
   المستخدم وحده — على الكمبيوتر **و** نسخة على الموبايل،
   وأبداً في الريبو أو الشات؛ وفقدانه = لا توقيع لإصدارات جديدة
   حتى يُولَّد زوج جديد ويُضمَّن عامه. `update-pubkey.json`
   (العام) يُضمَّن في الريبو في PR صغير لاحق: نسخة في `desktop/`
   ونسخة في `android/` (متطابقتان) + إضافته إلى `build.files`
   في `desktop/package.json` (إدراجه قبل وجود الملف يكسر البناء)
   — و`prepare-www` ينسخه إلى `www/` تلقائياً إن وُجد.
3. **التوقيع عند النشر** (من مجلد `desktop` — المفتاح الخاص
   خارج الريبو، ومساره يُمرَّر فقط):
```bash
node scripts/make-release.mjs --version 15.10.0 --rollout 10 --sign "D:\AmanProject\مفتاح البرنامج\aman-update-signing-key.json"
```
   فيضيف `signature` + `sigAlg: 'ed25519'` + `sigKeyId` إلى
   `update.json`؛ وبدون `--sign` لا حقول توقيع (السلوك الحالي).
4. **الوسم التالي للإصدار `v15.10.0`** لا `v15.10` (لمطابقة
   `RELEASES/v15.10.0.md` — و`release.yml` يشترط الملف بنفس
   الوسم).
5. **ملفات الغلاف لا تتحدث OTA أبداً** — كود 4-5ب نفسه يصل
   في مثبّت واحد جديد (`3-build-installer.bat`)، وبعدها تتدفق
   تحديثات الواجهة OTA (موقَّعة فقط إن نُشرت بـ `--sign` — التوقيع اختياري). ولا تستخدم مفتاح توقيع APK
   الأندرويد (`aman`، RSA) هنا أبداً — توقيعان منفصلان تماماً.

## ط) مجموعة التقييم العربية وسقوف التكلفة (الموجة 5، المرحلة 5-0)

بلا أي إعداد سحابي وبلا أي إرسال — التقييم يعمل محلياً بالكامل
في node، ولا استدعاء Gemini حقيقي في التشغيل ولا في CI.

### تشغيل مجموعة التقييم

من مجلد `desktop`:

```bash
node tests/golden/wave5-run.mjs
```

المخرجات: رقم واحد لكل صنف (أسئلة البيانات، والمهام
الإجرائية، والمستندات، والفخاخ) مع عتبته، + قائمة فشل
(فارغة إن نجح الكل)، + حراس البيانات الاصطناعية وحراس بلا
شبكة + اختبارات ذاتية لمحرك التقييم + فحوص لوحة الجودة
وصفحة الصحة (W5-6). الخروج 0 يعني الكل أخضر
(حالياً 52 فحصاً تمر: 24 في W5-1 و28 في W5-6).

```bash
node tests/golden/wave5-run.mjs --update   # إعادة توليد wave5-expected.json — راجع الفرق قبل تثبيته
```

والحزمة مربوطة في `tests/run-all.sh` كجناح `golden (wave5)`.

### العتبات المتفق عليها (R-V1–R-V4)

أسئلة البيانات **100%**، والمهام الإجرائية **≥ 95%**،
والمستندات **≥ 90%**، والفخاخ **100% رفض** — مثبّتة في
`docs/wave-0/business-rules.md` §15 وفي
`desktop/tests/golden/wave5-cases.json` (`meta.thresholds`).
أي انخفاض تحت المتفق عليه يوقف المرحلة التالية حتى الإصلاح،
والفشل يُجمَّع ويُصلح في تعديل واحد.

### إضافة سؤال أو تعديله

عدّل `wave5-cases.json` (بند في `items` + إجابته المتوقعة في
`expect` + الرد الثابت المحاكى في `stub`) على بيانات
اصطناعية/مجهَّلة فقط — لا قيمة حقيقية إطلاقاً، ولا تليفونات،
ورقم شغل المستخدم غائب تماماً — ثم أعد توليد المتوقع بـ
`--update` وراجع الفرق. ومراجعة المستخدم للأسئلة بند مفتوح
عليه (الصياغة الحالية أولى من Muse).

### سقوف التكلفة والتقوية (R-K1–R-K4، R-T، R-H، R-E، R-G — منفَّذة في 5-1)

- السقف اليومي الافتراضي **400 طلب من حصة 500** (مفتاح
  الإعداد `ins_ai_daily_cap`، افتراضياً `400`، المدى 1–500) —
  في نموذج إعدادات الذكاء الاصطناعي نفسه (`aiKeyM()` في
  `index.html` المنصتين وفي `aman-v16-secure.js` على أندرويد).
- العدّاد محلي (`ins_ai_usage_v1`) ويظهر في ترويسة المحادثة
  («طلبات اليوم: n/400») قبل الإرسال؛ وبلوغ السقف يوقف
  الاستدعاء السحابي تلقائياً ويحوّل الأسئلة إلى الطبقة المحلية
  (`chatLocal`) مع رسالة واضحة. **لرفع السقف:** غيّر القيمة من
  الإعدادات (حتى 500)؛ و**لتصفير العدّاد يدوياً:** امسح مفتاح
  `ins_ai_usage_v1` من التخزين المحلي (أدوات المطوّر) — ويُصفَّر
  تلقائياً مع اليوم الجديد.
- إيقاف الإرسال السحابي فوري بمفتاح `ins_ai_cloud='0'`
  (من الإعدادات: «الإرسال السحابي — موقوف تماماً») — للاستخدام
  عند أي شك في تسرب؛ والمساعد المحلي فقط يعمل حينها.
- تقوية المساعد بمفتاح `ins_ai_tools` (افتراضياً `0` — متوقفة):
  عند تفعيلها يُطلب الرد بصيغة JSON مهيكلة مع إعادة محاولة
  واحدة ثم «تعذّر الفهم»، وتُفحص الأدوات ضد قائمة السماح
  (`tasks.add` فقط)، ويُسجَّل كل سؤال في سجل التقييم
  (`ins_ai_eval_log_v1`، هاش السؤال لا نصه)؛ والتقرير الأسبوعي
  من زر التقرير في ترويسة المحادثة. التعقيم والسقوف يعملان
  دائماً سواء كانت التقوية مفعّلة أم لا (ضوابط أمان).
- وثيقة مراجعة الخصوصية: `docs/wave-5/privacy-review-5-0.md`
  — **بانتظار توقيع المستخدم**؛ وبلا توقيع لا يبدأ أي إرسال
  جديد في الموجة 5.

### لوحة جودة البيانات وصفحة صحة النظام (5-4)

في شاشة التقارير (قسم جديد، لا شاشة جديدة)، وتُفتح بمفتاح
`ins_ai_quality` من بطاقة «المساعد الذكي» في الإعدادات
(افتراضياً مغلق). اللوحة تعرض فحوص التناقض C1–C15 مجرودة
(من `reconAll` وقواعد الأعمال، §16 في
`business-rules.md`) بعدد المخالفات الحالية، ولكل مخالفة زر
«إصلاح» يعرض المعاينة أولاً ثم يطبّق بعد تأكيد — والإصلاح
عملية Outbox مسجلة (يظهر في سجل العمليات بفعل «إصلاح
جودة») لا تعديل صامت. وصفحة الصحة قراءة فقط: عدد السجلات
لكل جدول، وآخر نسخة احتياطية (تاريخها وحجمها — تُسجَّل عند
كل نسخة من `bk()`)، وفحص السلامة (المرآة مقابل JSON)،
والمزامنة (معلقة/تعارضات)، والحصة (عدّاد محلي اليوم فقط —
`ins_ai_quota_day`، والسقف `ins_ai_daily_cap` افتراضياً 400،
وبلا أي استدعاء سحابي)، والإصدار المطبَّق. التفاصيل الكاملة
في `docs/wave-0/runbook.md` §9. والتحقق الذهبي:
`node tests/golden/wave5-run.mjs` (جناح W5-6) — والمراجعة
والتقييم بانتظار المستخدم كما في 5-0.