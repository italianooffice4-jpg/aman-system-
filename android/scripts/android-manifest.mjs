// تطبيع حقن إشعارات المهام في مشروع أندرويد المولَّد.
// يصلح أيضاً manifest قديماً من 15.11.40 فيه تعريفان لنفس الـreceiver:
// manifest merger يرفض تكرار android:name نفسه، فلا يكفي منع إضافة
// تعريف جديد؛ لازم حذف كل التعريفات القديمة وترك تعريف قانوني واحد.
const TASK_PERMISSIONS = [
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
];

// exported=false مقصود: أندرويد يسلّم للـreceiver غير المصدَّر رسائل
// النظام (إقلاع/تحديث/وقت/منطقة زمنية) ورسائل التطبيق نفسه (منبه
// المهمة الصريح)، ويمنع أي تطبيق آخر من تزوير TASK_ALARM.
const TASK_RECEIVER = `        <receiver
            android:name="com.aman.system.AmanTaskReceiver"
            android:enabled="true"
            android:exported="false">
            <intent-filter>
                <action android:name="com.aman.system.TASK_ALARM" />
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
`;

function removeNamedElements(xml, tag, androidName) {
  const escaped = androidName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `^[ \\t]*<${tag}\\b(?=[^>]*\\bandroid:name\\s*=\\s*(["'])${escaped}\\1)[^>]*?(?:\\/>|>[\\s\\S]*?<\\/${tag}>)[ \\t]*\\r?\\n?`,
    'gm',
  );
  return xml.replace(re, '');
}

export function normalizeAmanTaskManifest(manifest) {
  if (!manifest.includes('</application>') || !manifest.includes('</manifest>')) return manifest;

  let out = removeNamedElements(manifest, 'receiver', 'com.aman.system.AmanTaskReceiver');
  for (const permission of TASK_PERMISSIONS) {
    out = removeNamedElements(out, 'uses-permission', permission);
  }

  const permissions = TASK_PERMISSIONS
    .map((permission) => `    <uses-permission android:name="${permission}" />\n`)
    .join('');
  out = out.replace(/([ \t]*)<\/manifest>/, `${permissions}$1</manifest>`);
  out = out.replace(/([ \t]*)<\/application>/, `${TASK_RECEIVER}$1</application>`);
  return out;
}

export function normalizeAmanTasksPluginRegistration(source) {
  if (!/^package\s+[\w.]+;/m.test(source)) return source;

  let out = source
    .replace(/^[ \t]*import\s+com\.aman\.system\.AmanTasksPlugin;[ \t]*\r?\n/gm, '')
    .replace(/^[ \t]*registerPlugin\(AmanTasksPlugin\.class\);[ \t]*\r?\n/gm, '');

  out = out.replace(/(package\s+[\w.]+;\r?\n)/, '$1import com.aman.system.AmanTasksPlugin;\n');
  if (/void\s+onCreate\s*\(/.test(out)) {
    out = out.replace(
      /(void\s+onCreate\s*\([^)]*\)\s*\{)/,
      '$1\n        registerPlugin(AmanTasksPlugin.class);',
    );
  } else if (/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{/.test(out)) {
    out = out.replace(
      /(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/,
      '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(AmanTasksPlugin.class);\n        super.onCreate(savedInstanceState);\n    }',
    );
  } else {
    return source;
  }
  return out;
}
