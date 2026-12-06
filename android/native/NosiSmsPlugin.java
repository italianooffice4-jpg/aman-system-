// Plugin رسايل الهيئة (NOSI) — Capacitor (أندرويد).
// يستقبل رسايل SMS الجديدة من الهيئة بالتوازي مع تطبيق الرسايل،
// ويقرأ صندوق الرسايل لفحص رسايل الهيئة القديمة (backfill).
//
// المسار (يُثبَّت صباحاً — انظر INTEGRATION.md):
//   android/app/src/main/java/com/aman/system/NosiSmsPlugin.java
// التسجيل: @CapacitorPlugin + تسجيل يدوي في MainActivity (احتياطي).
// الأذونات: RECEIVE_SMS (رسالة جديدة) + READ_SMS (صندوق الرسايل).
//
// ملاحظة: التطبيق يُوزَّع من GitHub (APK مباشر)، مش من Google Play،
// فسياسة Play لأذونات SMS لا تنطبق على التثبيت هنا؛ والإذن يُطلب
// من المستخدم مرة واحدة من داخل التطبيق ويُمنح صراحةً.
package com.aman.system;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

@CapacitorPlugin(
    name = "NosiSms",
    permissions = {
        @Permission(alias = "receive", strings = { Manifest.permission.RECEIVE_SMS }),
        @Permission(alias = "read", strings = { Manifest.permission.READ_SMS })
    }
)
public class NosiSmsPlugin extends Plugin {

    private static final String NOSI_MARKER = "CS-";
    private static final String NOSI_SENDER = "NOSI";
    private static final int INBOX_LIMIT = 500;

    private BroadcastReceiver smsReceiver;

    @Override
    public void load() {
        super.load();
        registerSmsReceiver();
    }

    // ---------- استقبال رسالة جديدة ----------
    private void registerSmsReceiver() {
        if (smsReceiver != null) return;
        smsReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null) return;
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
                    JSObject data = new JSObject();
                    data.put("sender", sender);
                    data.put("body", text);
                    data.put("at", isoNow());
                    notifyListeners("nosiSms", data);
                } catch (Exception ignored) {
                    // لا شيء — رسالة غير هيئة أو غير قابلة للقراءة.
                }
            }
        };
        try {
            Context ctx = getContext();
            if (ctx != null) {
                IntentFilter filter = new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION);
                // RECEIVE_SMS إذن — يُمنح من التطبيق قبل تفعيل الاستقبال.
                // أندرويد 13+ (API 33): لازم RECEIVER_EXPORTED عشان
                // بث النظام (SMS) يوصل لمستقبِل مسجَّل ديناميكياً؛
                // وبدونه (NOT_EXPORTED) البث مش هيوصل أصلاً.
                if (android.os.Build.VERSION.SDK_INT >= 33) {
                    ctx.registerReceiver(smsReceiver, filter, Context.RECEIVER_EXPORTED);
                } else {
                    ctx.registerReceiver(smsReceiver, filter);
                }
            }
        } catch (Exception ignored) {
            smsReceiver = null;
        }
    }

    // ---------- الأذونات ----------
    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("receive", permissionState(Manifest.permission.RECEIVE_SMS));
        ret.put("read", permissionState(Manifest.permission.READ_SMS));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        // Capacitor يطلب الأذونات المعلنة في @CapacitorPlugin.
        requestPermissionForAliases(
            new String[] { "receive", "read" },
            call,
            "nosiPermsCallback"
        );
    }

    @PermissionCallback
    private void nosiPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("receive", permissionState(Manifest.permission.RECEIVE_SMS));
        ret.put("read", permissionState(Manifest.permission.READ_SMS));
        call.resolve(ret);
    }

    private String permissionState(String perm) {
        try {
            Context ctx = getContext();
            if (ctx == null) return "prompt";
            int st = ContextCompat.checkSelfPermission(ctx, perm);
            return st == PackageManager.PERMISSION_GRANTED ? "granted" : "prompt";
        } catch (Exception e) {
            return "prompt";
        }
    }

    // ---------- فحص صندوق الرسايل (backfill) ----------
    // يرجع رسايل الهيئة القديمة (نصها فيه CS-) مرتبة من الأقدم
    // للأحدث (الأحدث يكسب لنفس الطلب). days = نطاق الأيام (افتراضي 180).
    @PluginMethod
    public void getInboxNosiMessages(PluginCall call) {
        if (!"granted".equals(permissionState(Manifest.permission.READ_SMS))) {
            call.reject("إذن قراءة الرسايل غير ممنوح");
            return;
        }
        int days = 180;
        try {
            Integer d = call.getInt("days");
            if (d != null && d > 0) days = d;
        } catch (Exception ignored) { /* الافتراضي */ }
        long since = System.currentTimeMillis() - (long) days * 24L * 60L * 60L * 1000L;
        List<JSObject> out = new ArrayList<>();
        Cursor cursor = null;
        try {
            Context ctx = getContext();
            if (ctx == null) { call.reject("لا يوجد سياق"); return; }
            Uri uri = Uri.parse("content://sms/inbox");
            String[] projection = new String[] { "_id", "address", "body", "date" };
            String selection = "date >= ? AND body LIKE ?";
            String[] selectionArgs = new String[] { String.valueOf(since), "%" + NOSI_MARKER + "%" };
            String sortOrder = "date ASC";
            cursor = ctx.getContentResolver().query(uri, projection, selection, selectionArgs, sortOrder);
            if (cursor == null) { call.reject("تعذرت قراءة صندوق الرسايل"); return; }
            int idIdx = cursor.getColumnIndex("_id");
            int addrIdx = cursor.getColumnIndex("address");
            int bodyIdx = cursor.getColumnIndex("body");
            int dateIdx = cursor.getColumnIndex("date");
            int count = 0;
            while (cursor.moveToNext() && count < INBOX_LIMIT) {
                String body = bodyIdx >= 0 ? cursor.getString(bodyIdx) : "";
                if (body == null || !body.contains(NOSI_MARKER)) continue;
                String sender = addrIdx >= 0 ? cursor.getString(addrIdx) : "";
                if (sender == null) sender = "";
                // رسايل الهيئة فقط: المرسل NOSI.
                if (!sender.isEmpty() && !NOSI_SENDER.equalsIgnoreCase(sender)) continue;
                JSObject m = new JSObject();
                m.put("id", idIdx >= 0 ? String.valueOf(cursor.getLong(idIdx)) : "");
                m.put("sender", sender);
                m.put("body", body);
                long ms = dateIdx >= 0 ? cursor.getLong(dateIdx) : 0;
                m.put("at", ms > 0 ? isoOf(new Date(ms)) : isoNow());
                out.add(m);
                count++;
            }
        } catch (Exception e) {
            call.reject("تعذرت قراءة صندوق الرسايل");
            return;
        } finally {
            if (cursor != null) { try { cursor.close(); } catch (Exception ignored) { /* لا شيء */ } }
        }
        JSObject ret = new JSObject();
        JSONArray arr = new JSONArray();
        for (JSObject m : out) arr.put(m);
        ret.put("messages", arr);
        call.resolve(ret);
    }

    private static String isoNow() {
        return isoOf(new Date());
    }

    private static String isoOf(Date d) {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.format(d);
        } catch (Exception e) {
            return "";
        }
    }
}
