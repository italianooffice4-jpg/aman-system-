// Receiver رسايل الهيئة (NOSI) في الـ manifest —
// يستقبل رسايل SMS الواصلة حتى والتطبيق مقفول تماماً، ويخزّن رسايل
// الهيئة في SharedPreferences؛ وعند تشغيل التطبيق يفرّغها الغراء
// (drainStoredMessages في NosiSmsPlugin) فيعالجها كرسايل واردة عادية
// (قراءة → تنفيذ → إشعار في التنبيهات).
// التسجيل: android-init.mjs يحقن <receiver> في AndroidManifest.xml
// (وينسخ هذا الملف للمشروع المولَّد، نفس نمط NosiSmsPlugin.java).
// ملاحظة: الـ receiver يعمل في عملية قصيرة العمر بلا Capacitor Bridge،
// فلا يفعل شيئاً غير تحليل الرسالة وتخزينها (سريع وآمن)؛ ولو التخزين
// فشل لأي سبب، الفحص اليدوي للتاريخ الكامل يلتقط الرسالة لاحقاً.
// التكرار مع الـ receiver الديناميكي (في NosiSmsPlugin.load) مقصود:
// الرسالة الواصلة والتطبيق شغال تصل للمسارين معاً، والغراء يمنع
// التكرار بمفتاح الرسالة reqNo|status|reqDate — فالمسار الثاني
// يُتخطى كـ duplicate بصمت.
package com.aman.system;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public class NosiSmsReceiver extends BroadcastReceiver {
    private static final String NOSI_MARKER = "CS-";
    private static final String NOSI_SENDER = "NOSI";
    private static final String STORED_PREFS = "nosi_sms";
    private static final String STORED_KEY = "stored";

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
