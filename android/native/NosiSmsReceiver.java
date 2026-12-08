// Receiver رسايل الهيئة (NOSI) في الـ manifest —
// يستقبل رسايل SMS الواصلة حتى والتطبيق مقفول تماماً، ويخزّن رسايل
// الهيئة في SharedPreferences؛ وعند تشغيل التطبيق يفرّغها الغراء
// (drainStoredMessages في NosiSmsPlugin) فيعالجها كرسايل واردة عادية
// (قراءة → تنفيذ → إشعار في التنبيهات).
// (15.11.16) إشعار فوري: لو التطبيق مقفول لحظة الوصول، يبعت الـ
// receiver نفسه إشعار نظام فوري (قناة «رسايل الهيئة») برقم الطلب
// والحالة — لأن التنبيهات داخل التطبيق لا تصل والمقفول. الضغطة
// على الإشعار تفتح أمان على شاشة رسايل الهيئة مباشرة.
// منع التكرار: مفتاح الرسالة reqNo|status|reqDate (نفس مفتاح النواة
// في packages/aman-core/src/nosi.js) يُسجَّل في مجموعة notified؛
// ولو التطبيق في الواجهة فعلاً (طابع nosi_fg_at حديث — يكتبه
// الـ plugin فقط ونشاط مستأنَف) لا يُبعت إشعار نظام لأن المسار
// الديناميكي + التنبيهات داخل التطبيق يتوليان التنبيه والمرئية.
// أما والتطبيق في الخلفية أو مقفول (طابع الواجهة غائب أو قديم)
// فيُبعت إشعار النظام فوراً — (15.11.19) درس 16:24 في 2026-12-08:
// نبضة الحياة القديمة كانت تتحدّث ما دامت العملية حية حتى في
// الخلفية، فكان الـ receiver يتخطّى الإشعار والمستخدم لا ينظر
// للتطبيق أصلاً.
// التسجيل: android-init.mjs يحقن <receiver> في AndroidManifest.xml
// (وينسخ هذا الملف للمشروع المولَّد، نفس نمط NosiSmsPlugin.java).
// ملاحظة: الـ receiver يعمل في عملية قصيرة العمر بلا Capacitor Bridge،
// فلا يعرف الموظفين — نص الإشعار الحالة + رقم الطلب فقط، والاسم
// يظهر في التنبيهات داخل التطبيق بعد التفريغ.
// التكرار مع الـ receiver الديناميكي (في NosiSmsPlugin.load) مقصود:
// الرسالة الواصلة والتطبيق شغال تصل للمسارين معاً، والغراء يمنع
// التكرار بمفتاح الرسالة reqNo|status|reqDate — فالمسار الثاني
// يُتخطى كـ duplicate بصمت.
package com.aman.system;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class NosiSmsReceiver extends BroadcastReceiver {
    private static final String NOSI_MARKER = "CS-";
    private static final String NOSI_SENDER = "NOSI";
    private static final String STORED_PREFS = "nosi_sms";
    private static final String STORED_KEY = "stored";
    // (15.11.16) الإشعار الفوري والتطبيق مقفول.
    private static final String NOTIFIED_KEY = "notified";
    // (15.11.19) طابع الواجهة: يكتبه الـ plugin فقط ونشاط مستأنَف.
    private static final String FG_KEY = "nosi_fg_at";
    private static final long FG_WINDOW_MS = 60_000L;
    private static final int NOTIFIED_MAX = 1000;
    private static final String CHANNEL_ID = "nosi";
    private static final String CHANNEL_NAME = "رسايل الهيئة";
    private static final Pattern CS_RE = Pattern.compile("CS-(\\d{8})-(\\d{1,12})");

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        try {
            SmsMessage[] msgs = Telephony.Sms.Intents.getMessagesFromIntent(intent);
            if (msgs == null || msgs.length == 0) return;
            String sender = "";
            StringBuilder body = new StringBuilder();
            for (SmsMessage m : msgs) {
                if (m == null) continue;
                if (sender.isEmpty() && m.getOriginatingAddress() != null) {
                    sender = m.getOriginatingAddress();
                }
                if (m.getMessageBody() != null) body.append(m.getMessageBody());
            }
            String text = body.toString();
            // رسايل الهيئة فقط: المرسل NOSI ونصها فيه رقم طلب CS-.
            if (text.isEmpty() || !text.contains(NOSI_MARKER)) return;
            if (!sender.isEmpty() && !NOSI_SENDER.equalsIgnoreCase(sender)) return;
            store(context, sender, text);
            // (15.11.16) إشعار فوري لو التطبيق مقفول — بلا تعطيل
            // للتخزين لو فشل الإشعار لأي سبب.
            try { maybeNotify(context, text); } catch (Exception ignored) { /* لا شيء */ }
        } catch (Exception ignored) {
            // لا شيء — رسالة غير هيئة أو غير قابلة للقراءة.
        }
    }

    private static void store(Context context, String sender, String body) {
        try {
            SharedPreferences sp = context.getSharedPreferences(STORED_PREFS, Context.MODE_PRIVATE);
            String raw = sp.getString(STORED_KEY, "");
            JSONArray arr;
            try {
                arr = (raw == null || raw.isEmpty()) ? new JSONArray() : new JSONArray(raw);
            } catch (Exception e) {
                arr = new JSONArray();
            }
            JSONObject o = new JSONObject();
            o.put("sender", sender);
            o.put("body", body);
            o.put("at", isoNow());
            arr.put(o);
            sp.edit().putString(STORED_KEY, arr.toString()).apply();
        } catch (Exception ignored) {
            // لا شيء — التخزين فشل، والفحص اليدوي يلتقط الرسالة لاحقاً.
        }
    }

    // ---------- الإشعار الفوري (15.11.16) ----------
    // مرآة جافا لتحليل النواة (packages/aman-core/src/nosi.js):
    // normalizeAr (إزالة التشكيل والمسافات، توحيد الألف والياء والتاء
    // المربوطة)، رقم CS- (CS-YYYYMMDD-reqNo)، وكشف الحالة بنفس
    // الأولوية: ملغي ← مضافة ← مكتمل ← قيد المراجعة.
    private static String normalizeAr(String s) {
        try {
            if (s == null) return "";
            String n = s.replaceAll("[\\s\\u064B-\\u065F]", "");
            n = n.replaceAll("[\\u0623\\u0625\\u0622]", "\\u0627");
            n = n.replace('\u0649', '\u064A');
            n = n.replace('\u0629', '\u0647');
            return n;
        } catch (Exception e) {
            return "";
        }
    }

    // {reqNo, reqDate} أو null إن لم يوجد رقم CS- صالح.
    private static String[] parseCsNumber(String text) {
        try {
            Matcher m = CS_RE.matcher(text == null ? "" : text);
            if (!m.find()) return null;
            String ymd = m.group(1);
            int y = Integer.parseInt(ymd.substring(0, 4));
            int mo = Integer.parseInt(ymd.substring(4, 6));
            int d = Integer.parseInt(ymd.substring(6, 8));
            if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
            String reqDate = ymd.substring(0, 4) + "-" + ymd.substring(4, 6) + "-" + ymd.substring(6, 8);
            return new String[]{ m.group(2), reqDate };
        } catch (Exception e) {
            return null;
        }
    }

    // كود الحالة الإنجليزي (added/completed/review/cancelled) أو "".
    private static String detectNosiStatus(String text) {
        try {
            String n = normalizeAr(text);
            if (n.isEmpty()) return "";
            if (n.contains(normalizeAr("تم الغاء الطلب")) || n.contains(normalizeAr("تم إلغاء الطلب"))) return "cancelled";
            if (n.contains(normalizeAr("تم إضافة المؤمن عليه"))) return "added";
            if (n.contains(normalizeAr("تم اكتمال الطلب"))) return "completed";
            if (n.contains(normalizeAr("قيد المراجعة"))) return "review";
            return "";
        } catch (Exception e) {
            return "";
        }
    }

    private static String statusAr(String status) {
        if ("added".equals(status)) return "تم إضافة المؤمن عليه";
        if ("completed".equals(status)) return "تم اكتمال الطلب";
        if ("review".equals(status)) return "قيد المراجعة";
        if ("cancelled".equals(status)) return "تم الغاء الطلب";
        return "";
    }

    // مفتاح الرسالة — نفس msgKey في النواة: reqNo|status|reqDate.
    private static String msgKey(String reqNo, String status, String reqDate) {
        return (reqNo == null ? "" : reqNo) + "|" + (status == null ? "" : status) + "|" + (reqDate == null ? "" : reqDate);
    }

    private static void maybeNotify(Context context, String text) {
        try {
            String[] cs = parseCsNumber(text);
            if (cs == null) return;
            String reqNo = cs[0];
            String reqDate = cs[1];
            String status = detectNosiStatus(text);
            String key = msgKey(reqNo, status, reqDate);
            SharedPreferences sp = context.getSharedPreferences(STORED_PREFS, Context.MODE_PRIVATE);
            // منع التكرار: نفس الرسالة (أو إعادة بثها) لا تنبّه مرتين.
            Set<String> notified = readNotified(sp);
            if (notified.contains(key)) return;
            // التطبيق في الواجهة؟ الطابع يكتبه الـ plugin فقط
            // ونشاط مستأنَف (ويُمسح فور الخروج للخلفية) — حديث
            // يعني المسار الديناميكي والتنبيهات داخل التطبيق
            // يتوليان التنبيه والمرئية. غير ذلك (خلفية أو
            // مقفول) يبعت إشعار النظام فوراً.
            long fgAt = 0L;
            try { fgAt = sp.getLong(FG_KEY, 0L); } catch (Exception ignored) { fgAt = 0L; }
            if (fgAt > 0L && (System.currentTimeMillis() - fgAt) < FG_WINDOW_MS) return;
            // أنشئ القناة (idempotent) ثم ابعت الإشعار.
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH);
                try { nm.createNotificationChannel(ch); } catch (Exception ignored) { /* لا شيء */ }
            }
            String statusText = statusAr(status);
            String body = statusText.isEmpty()
                ? "وصلت رسالة هيئة جديدة — افتح أمان لمراجعتها"
                : statusText + " (طلب " + reqNo + ")";
            Intent open = new Intent();
            open.setClassName(context, "com.aman.system.MainActivity");
            open.putExtra("aman_nosi_open", 1);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(context, 0, open, flags);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                b = new Notification.Builder(context, CHANNEL_ID);
            } else {
                b = new Notification.Builder(context);
            }
            b.setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle("رسالة هيئة جديدة")
                .setContentText(body)
                .setContentIntent(pi)
                .setAutoCancel(true);
            if (Build.VERSION.SDK_INT >= 16) {
                b.setPriority(Notification.PRIORITY_HIGH);
            }
            nm.notify(("nosi|" + key).hashCode(), b.build());
            // سجّل المفتاح كمنبَّه — بحد أقصى لمنع النمو بلا سقف.
            notified.add(key);
            try {
                JSONArray arr = new JSONArray();
                for (String k : notified) arr.put(k);
                while (arr.length() > NOTIFIED_MAX) arr.remove(0);
                sp.edit().putString(NOTIFIED_KEY, arr.toString()).apply();
            } catch (Exception ignored) { /* لا شيء */ }
        } catch (Exception ignored) {
            // لا شيء — الـ receiver يجب ألا يعطّل أبداً.
        }
    }

    private static Set<String> readNotified(SharedPreferences sp) {
        Set<String> out = new HashSet<String>();
        try {
            String raw = sp.getString(NOTIFIED_KEY, "");
            if (raw == null || raw.isEmpty()) return out;
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) out.add(k);
            }
        } catch (Exception ignored) { /* مخزن تالف — ابدأ فارغاً */ }
        return out;
    }

    private static String isoNow() {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.format(new Date());
        } catch (Exception e) {
            return "";
        }
    }
}
