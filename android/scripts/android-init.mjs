// يُنشئ مشروع أندرويد (مرة واحدة) ويضبط الأيقونة وصلاحية الكاميرا.
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const run = (c) => execSync(c, { stdio: 'inherit' });
run('npm run prepare-www');
if (!existsSync('android')) run('npx cap add android');
const mf = 'android/app/src/main/AndroidManifest.xml';
let m = readFileSync(mf, 'utf8');
if (!m.includes('android.permission.CAMERA')) {
  m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n</manifest>');
  writeFileSync(mf, m);
}
// رسايل الهيئة (NOSI): إذنا قراءة/استقبال الرسايل + إذن الإشعارات
// (نفس نمط CAMERA). (15.11.16) POST_NOTIFICATIONS: بدونه لا يظهر
// التطبيق في قايمة إشعارات التطبيقات ولا يصل أي إشعار نظام.
// (15.11.21) RECORD_AUDIO: التعرف على الصوت والإملاء الصوتي —
// يُطلب وقت التشغيل الأول من داخل التطبيق، لا عند التثبيت.
for (const perm of ['android.permission.RECEIVE_SMS', 'android.permission.READ_SMS', 'android.permission.POST_NOTIFICATIONS', 'android.permission.RECORD_AUDIO', 'android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.RECEIVE_BOOT_COMPLETED']) {
  if (!m.includes(perm)) {
    m = m.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`);
  }
}
if (m !== readFileSync(mf, 'utf8')) writeFileSync(mf, m);
// plugin رسايل الهيئة (NosiSms): يُنسخ من مسار ملتزم به (native/)
// إلى المشروع المولَّد في كل تشغيل — idempotent (يُنسخ فقط عند الاختلاف).
try {
  const pluginSrc = 'native/NosiSmsPlugin.java';
  const pluginDst = 'android/app/src/main/java/com/aman/system/NosiSmsPlugin.java';
  if (existsSync(pluginSrc)) {
    mkdirSync('android/app/src/main/java/com/aman/system', { recursive: true });
    let needCopy = true;
    try { needCopy = readFileSync(pluginDst, 'utf8') !== readFileSync(pluginSrc, 'utf8'); } catch (e) { needCopy = true; }
    if (needCopy) { copyFileSync(pluginSrc, pluginDst); console.log('نُسخ plugin رسايل الهيئة (NosiSms)'); }
  } else {
    console.warn('تحذير: لم يُعثر على native/NosiSmsPlugin.java — تُخطَّى نسخة الـ plugin');
  }
} catch (e) { console.warn('تعذرت نسخة plugin رسايل الهيئة:', e.message); }
// plugin رسايل الهيئة (NosiSms): تسجيل يدوي في MainActivity —
// Capacitor 8 مفيهوش اكتشاف تلقائي بالـ annotation؛ وcap sync بيملا
// capacitor.plugins.json من حزم npm بس، وNosiSms مش حزمة npm،
// فمن غير التسجيل ده الـ plugin مش موجود في خريطة الـ Bridge أصلاً
// وwindow.Capacitor.Plugins.NosiSms بيبقى غايب (15.11.12).
// registerPlugin قبل super.onCreate (bridgeBuilder حقل final متاح
// قبل onCreate — انظر BridgeActivity).
try {
  const maPath = 'android/app/src/main/java/com/aman/system/MainActivity.java';
  if (existsSync(maPath)) {
    let ma = readFileSync(maPath, 'utf8');
    const maOrig = ma;
    if (!ma.includes('NosiSmsPlugin')) {
      ma = ma.replace(/(package\s+[\w.]+;\n)/, '$1\nimport com.aman.system.NosiSmsPlugin;\n');
      if (/void\s+onCreate\s*\(/.test(ma)) {
        ma = ma.replace(/(void\s+onCreate\s*\([^)]*\)\s*\{)/, '$1\n        registerPlugin(NosiSmsPlugin.class);');
      } else {
        ma = ma.replace(/(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/, '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(NosiSmsPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
      }
    }
    if (ma !== maOrig) { writeFileSync(maPath, ma); console.log('سُجّل plugin رسايل الهيئة (NosiSms) في MainActivity'); }
  } else {
    console.warn('تحذير: لم يُعثر على MainActivity.java — تُخطَّى تسجيل الـ plugin');
  }
} catch (e) { console.warn('تعذر تسجيل plugin رسايل الهيئة في MainActivity:', e.message); }
// (15.11.16) الفتح من إشعار رسالة هيئة: الـ receiver يضع extra
// aman_nosi_open في الـ Intent؛ يُنسخ هنا إلى SharedPreferences
// (مفتاح open_nosi) ليلتقطه الغراء بعد التشغيل ويفتح شاشة رسايل
// الهيئة مباشرة. idempotent — يُحقن مرة واحدة فقط.
try {
  const maPath = 'android/app/src/main/java/com/aman/system/MainActivity.java';
  if (existsSync(maPath)) {
    let ma = readFileSync(maPath, 'utf8');
    const maOrig = ma;
    if (!ma.includes('aman_nosi_open')) {
      const anchor = 'registerPlugin(NosiSmsPlugin.class);';
      if (ma.includes(anchor)) {
        ma = ma.replace(anchor, anchor + '\n        try { android.os.Bundle _nx = getIntent() != null ? getIntent().getExtras() : null; if (_nx != null && _nx.containsKey("aman_nosi_open")) { getSharedPreferences("nosi_sms", 0).edit().putString("open_nosi", "1").apply(); } } catch (Exception ignored) {}');
      } else {
        console.warn('تحذير: لم يُعثر على تسجيل NosiSmsPlugin في MainActivity — تُخطَّى نسخة extra الإشعار');
      }
    }
    if (ma !== maOrig) { writeFileSync(maPath, ma); console.log('نُسخ extra فتح الإشعار (aman_nosi_open) في MainActivity'); }
  }
} catch (e) { console.warn('تعذر نسخ extra فتح الإشعار في MainActivity:', e.message); }
// receiver رسايل الهيئة (NosiSmsReceiver): يُنسخ من مسار ملتزم به
// (native/) إلى المشروع المولَّد في كل تشغيل — idempotent.
try {
  const recvSrc = 'native/NosiSmsReceiver.java';
  const recvDst = 'android/app/src/main/java/com/aman/system/NosiSmsReceiver.java';
  if (existsSync(recvSrc)) {
    mkdirSync('android/app/src/main/java/com/aman/system', { recursive: true });
    let needCopy = true;
    try { needCopy = readFileSync(recvDst, 'utf8') !== readFileSync(recvSrc, 'utf8'); } catch (e) { needCopy = true; }
    if (needCopy) { copyFileSync(recvSrc, recvDst); console.log('نُسخ receiver رسايل الهيئة (NosiSmsReceiver)'); }
  } else {
    console.warn('تحذير: لم يُعثر على native/NosiSmsReceiver.java — تُخطَّى نسخة الـ receiver');
  }
} catch (e) { console.warn('تعذرت نسخة receiver رسايل الهيئة:', e.message); }
// receiver رسايل الهيئة في الـ manifest: يستقبل SMS الواصلة حتى
// والتطبيق مقفول تماماً فيخزّن رسايل الهيئة، فيفرّغها الغراء عند
// التشغيل (15.11.13 — الاستقبال التلقائي الكامل: مفتوح/خلفية/مقفول).
// android:exported=true إجباري (API 31+) لمستقبِل فيه intent-filter،
// وandroid:permission=BROADCAST_SMS يقصر البث على النظام فقط.
// idempotent: يُحقن مرة واحدة فقط.
try {
  const mf2 = 'android/app/src/main/AndroidManifest.xml';
  let m2 = readFileSync(mf2, 'utf8');
  const m2Orig = m2;
  if (!m2.includes('NosiSmsReceiver')) {
    const recv = `        <receiver
            android:name="com.aman.system.NosiSmsReceiver"
            android:enabled="true"
            android:exported="true"
            android:permission="android.permission.BROADCAST_SMS">
            <intent-filter android:priority="999">
                <action android:name="android.provider.Telephony.SMS_RECEIVED" />
            </intent-filter>
        </receiver>
`;
    if (m2.includes('</application>')) {
      m2 = m2.replace('</application>', recv + '    </application>');
    } else {
      console.warn('تحذير: لم يُعثر على </application> في AndroidManifest.xml — تُخطَّى حقن الـ receiver');
    }
  }
  if (m2 !== m2Orig) { writeFileSync(mf2, m2); console.log('حُقن receiver رسايل الهيئة (NosiSmsReceiver) في AndroidManifest.xml'); }
} catch (e) { console.warn('تعذر حقن receiver رسايل الهيئة في AndroidManifest.xml:', e.message); }
// «ابعتها لأمان» (15.11.21): plugin المشاركة (AmanShare) — يُنسخ من
// مسار ملتزم به (native/) إلى المشروع المولَّد في كل تشغيل —
// idempotent (يُنسخ فقط عند الاختلاف)، ثم يُسجَّل يدوياً في
// MainActivity (نفس نمط NosiSmsPlugin — Capacitor 8 مفيهوش
// اكتشاف تلقائي).
try {
  const pluginSrc = 'native/AmanSharePlugin.java';
  const pluginDst = 'android/app/src/main/java/com/aman/system/AmanSharePlugin.java';
  if (existsSync(pluginSrc)) {
    mkdirSync('android/app/src/main/java/com/aman/system', { recursive: true });
    let needCopy = true;
    try { needCopy = readFileSync(pluginDst, 'utf8') !== readFileSync(pluginSrc, 'utf8'); } catch (e) { needCopy = true; }
    if (needCopy) { copyFileSync(pluginSrc, pluginDst); console.log('نُسخ plugin المشاركة (AmanShare)'); }
  } else {
    console.warn('تحذير: لم يُعثر على native/AmanSharePlugin.java — تُخطَّى نسخة الـ plugin');
  }
} catch (e) { console.warn('تعذرت نسخة plugin المشاركة:', e.message); }
try {
  const maPath = 'android/app/src/main/java/com/aman/system/MainActivity.java';
  if (existsSync(maPath)) {
    let ma = readFileSync(maPath, 'utf8');
    const maOrig = ma;
    if (!ma.includes('AmanSharePlugin')) {
      ma = ma.replace(/(package\s+[\w.]+;\n)/, '$1\nimport com.aman.system.AmanSharePlugin;\n');
      if (/void\s+onCreate\s*\(/.test(ma)) {
        ma = ma.replace(/(void\s+onCreate\s*\([^)]*\)\s*\{)/, '$1\n        registerPlugin(AmanSharePlugin.class);');
      } else {
        ma = ma.replace(/(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/, '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(AmanSharePlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
      }
    }
    if (ma !== maOrig) { writeFileSync(maPath, ma); console.log('سُجّل plugin المشاركة (AmanShare) في MainActivity'); }
  } else {
    console.warn('تحذير: لم يُعثر على MainActivity.java — تُخطَّى تسجيل الـ plugin');
  }
} catch (e) { console.warn('تعذر تسجيل plugin المشاركة في MainActivity:', e.message); }
// «ابعتها لأمان» (15.11.21): intent-filter للمشاركة (ACTION_SEND
// نصي) على نشاط MainActivity في الـ manifest — بدونه لا يظهر
// «Aman System» في ورقة مشاركة واتساب. يُحقن قبل إغلاق أول
// <activity> (هو MainActivity) — idempotent: يُحقن مرة واحدة فقط.
try {
  const mf3 = 'android/app/src/main/AndroidManifest.xml';
  let m3 = readFileSync(mf3, 'utf8');
  const m3Orig = m3;
  if (!m3.includes('android.intent.action.SEND')) {
    const sendFilter = `        <intent-filter>
            <action android:name="android.intent.action.SEND" />
            <category android:name="android.intent.category.DEFAULT" />
            <data android:mimeType="text/plain" />
        </intent-filter>
`;
    if (m3.includes('</activity>')) {
      m3 = m3.replace('</activity>', sendFilter + '    </activity>');
    } else {
      console.warn('تحذير: لم يُعثر على </activity> في AndroidManifest.xml — تُخطَّى حقن intent-filter المشاركة');
    }
  }
  if (m3 !== m3Orig) { writeFileSync(mf3, m3); console.log('حُقن intent-filter المشاركة (ACTION_SEND) في AndroidManifest.xml'); }
} catch (e) { console.warn('تعذر حقن intent-filter المشاركة في AndroidManifest.xml:', e.message); }
// إشعارات مهمات المساعد الشخصي (15.11.40): plugin + receiver
// يُنسخان من native/ ويُسجَّل الـ plugin يدوياً في MainActivity
// (Capacitor 8 بلا اكتشاف تلقائي). الـ receiver بمدخلين: منبه
// المهمة exported=false حتى لا يستطيع تطبيق آخر تزويره، وأحداث
// النظام المحمية (إقلاع/تحديث/وقت/منطقة زمنية) exported=true.
// كل الحقن idempotent.
for (const name of ['AmanTasksPlugin.java', 'AmanTaskReceiver.java']) {
  try {
    const src = 'native/' + name;
    const dst = 'android/app/src/main/java/com/aman/system/' + name;
    if (existsSync(src)) {
      mkdirSync('android/app/src/main/java/com/aman/system', { recursive: true });
      let needCopy = true;
      try { needCopy = readFileSync(dst, 'utf8') !== readFileSync(src, 'utf8'); } catch (e) { needCopy = true; }
      if (needCopy) { copyFileSync(src, dst); console.log('نُسخ ' + name + ' (إشعارات المهام)'); }
    } else {
      console.warn('تحذير: لم يُعثر على native/' + name + ' — تُخطَّى نسخته');
    }
  } catch (e) { console.warn('تعذرت نسخة ' + name + ':', e.message); }
}
try {
  const maPath = 'android/app/src/main/java/com/aman/system/MainActivity.java';
  if (existsSync(maPath)) {
    let ma = readFileSync(maPath, 'utf8');
    const maOrig = ma;
    if (!ma.includes('AmanTasksPlugin')) {
      ma = ma.replace(/(package\s+[\w.]+;\n)/, '$1\nimport com.aman.system.AmanTasksPlugin;\n');
      if (/void\s+onCreate\s*\(/.test(ma)) {
        ma = ma.replace(/(void\s+onCreate\s*\([^)]*\)\s*\{)/, '$1\n        registerPlugin(AmanTasksPlugin.class);');
      } else {
        ma = ma.replace(/(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/, '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(AmanTasksPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
      }
    }
    if (ma !== maOrig) { writeFileSync(maPath, ma); console.log('سُجّل plugin إشعارات المهام (AmanTasks) في MainActivity'); }
  } else {
    console.warn('تحذير: لم يُعثر على MainActivity.java — تُخطَّى تسجيل AmanTasks');
  }
} catch (e) { console.warn('تعذر تسجيل AmanTasks في MainActivity:', e.message); }
try {
  const mf4 = 'android/app/src/main/AndroidManifest.xml';
  let m4 = readFileSync(mf4, 'utf8');
  const m4Orig = m4;
  if (!m4.includes('com.aman.system.TASK_ALARM')) {
    const recv = `        <receiver
            android:name="com.aman.system.AmanTaskReceiver"
            android:enabled="true"
            android:exported="false">
            <intent-filter>
                <action android:name="com.aman.system.TASK_ALARM" />
            </intent-filter>
        </receiver>
        <receiver
            android:name="com.aman.system.AmanTaskReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
`;
    if (m4.includes('</application>')) {
      m4 = m4.replace('</application>', recv + '    </application>');
    } else {
      console.warn('تحذير: لم يُعثر على </application> في AndroidManifest.xml — تُخطَّى حقن AmanTaskReceiver');
    }
  }
  if (m4 !== m4Orig) { writeFileSync(mf4, m4); console.log('حُقن receiver إشعارات المهام (AmanTaskReceiver) في AndroidManifest.xml'); }
} catch (e) { console.warn('تعذر حقن AmanTaskReceiver في AndroidManifest.xml:', e.message); }
// رقم الإصدار: لازم يزيد مع كل تحديث وإلا يرفض أندرويد التثبيت فوق القديم
try {
  const ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const [a, b, c] = ver.split('.').map(Number);
  const code = a * 10000 + b * 100 + c;
  const gf = 'android/app/build.gradle';
  let g = readFileSync(gf, 'utf8');
  const g2 = g.replace(/versionCode\s+\d+/, 'versionCode ' + code).replace(/versionName\s+"[^"]*"/, 'versionName "' + ver + '"');
  if (g2 === g) console.warn('تحذير: لم أجد versionCode/versionName في build.gradle');
  writeFileSync(gf, g2);
  console.log('الإصدار', ver, '(versionCode ' + code + ')');
} catch (e) { console.warn('تعذر ضبط رقم الإصدار:', e.message); }
try { run('npx capacitor-assets generate --android --iconBackgroundColor "#0B2D5B" --iconBackgroundColorDark "#0B2D5B"'); }
catch (e) { console.warn('تخطي توليد الأيقونة (غير حرج)'); }
run('npx cap sync android');
console.log('\nتم. افتح مجلد android في Android Studio أو شغّل: cd android && gradlew assembleDebug');
