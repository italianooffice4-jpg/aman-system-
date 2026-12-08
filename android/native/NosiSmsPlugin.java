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
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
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
        @Permission(alias = "read", strings = { Manifest.permission.READ_SMS }),
        // (15.11.16) إذن الإشعارات (أندرويد 13+): بدونه لا يظهر
        // التطبيق في قايمة إشعارات التطبيقات ولا يصل أي إشعار.
        @Permission(alias = "notify", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class NosiSmsPlugin extends Plugin {

    private static final String NOSI_MARKER = "CS-";
    private static final String NOSI_SENDER = "NOSI";
    // (15.11.13) بلا سقف عددي: الفحص يرجّع كل رسايل الهيئة (التاريخ الكامل
    // حسب طلب المستخدم) — السقف القديم 500 كان يقطع الرسايل الأقدم.

    private BroadcastReceiver smsReceiver;
    // (15.11.16) نبضة حياة: الـ plugin يحدّث nosi_alive_at كل 20 ثانية
    // وتموت مع العملية — فيعرف الـ receiver إن كان التطبيق حياً
    // (فلا يبعت إشعار نظام) أو مقفولاً (فيبعت فوراً).
    private Handler heartbeatHandler;
    private Runnable heartbeatRunnable;

    @Override
    public void load() {
        super.load();
        startHeartbeat();
        registerSmsReceiver();
    }

    private void startHeartbeat() {
        try {
            if (heartbeatHandler != null) return;
            heartbeatHandler = new Handler(Looper.getMainLooper());
            heartbeatRunnable = new Runnable() {
                @Override
                public void run() {
                    try {
                        Context ctx = getContext();
                        if (ctx != null) {
                            ctx.getSharedPreferences(STORED_PREFS, Context.MODE_PRIVATE)
                                .edit().putLong(ALIVE_KEY, System.currentTimeMillis()).apply();
                        }
                    } catch (Exception ignored) { /* لا شيء */ }
                    try {
                        if (heartbeatHandler != null) heartbeatHandler.postDelayed(heartbeatRunnable, 20_000L);
                    } catch (Exception ignored) { /* لا شيء */ }
                }
            };
            heartbeatHandler.post(heartbeatRunnable);
        } catch (Exception ignored) { /* لا شيء */ }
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
    // (15.11.16) notify: أندرويد 13+ فقط (SDK ≥ 33) — قبله الإشعارات
    // مفعّلة افتراضياً بلا إذن وقت التشغيل، فيُبلَّغ «granted».
    private String notifyState() {
        try {
            if (Build.VERSION.SDK_INT < 33) return "granted";
            return permissionState(Manifest.permission.POST_NOTIFICATIONS);
        } catch (Exception e) {
            return "prompt";
        }
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("receive", permissionState(Manifest.permission.RECEIVE_SMS));
        ret.put("read", permissionState(Manifest.permission.READ_SMS));
        ret.put("notify", notifyState());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        // Capacitor يطلب الأذونات المعلنة في @CapacitorPlugin.
        // notify تُطلب فقط على SDK ≥ 33 (قبلها ليست إذن وقت تشغيل).
        String[] aliases = Build.VERSION.SDK_INT >= 33
            ? new String[] { "receive", "read", "notify" }
            : new String[] { "receive", "read" };
        requestPermissionForAliases(aliases, call, "nosiPermsCallback");
    }

    @PermissionCallback
    private void nosiPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("receive", permissionState(Manifest.permission.RECEIVE_SMS));
        ret.put("read", permissionState(Manifest.permission.READ_SMS));
        ret.put("notify", notifyState());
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
    // يرجع كل رسايل الهيئة القديمة (نصها فيه CS-) مرتبة من الأقدم
    // للأحدث (الأحدث يكسب لنفس الطلب). بلا حد زمني وبلا سقف عددي
    // (15.11.13 — طلب المستخدم: التاريخ الكامل)؛ وسيط days الاختياري
    // (> 0) يقيّد النطاق إن طُلب صراحةً، وغيابه/صفر = بلا حد.
    @PluginMethod
    public void getInboxNosiMessages(PluginCall call) {
        if (!"granted".equals(permissionState(Manifest.permission.READ_SMS))) {
            call.reject("إذن قراءة الرسايل غير ممنوح");
            return;
        }
        int days = 0;
        try {
            Integer d = call.getInt("days");
            if (d != null && d > 0) days = d;
        } catch (Exception ignored) { /* بلا حد */ }
        List<JSObject> out = new ArrayList<>();
        Cursor cursor = null;
        try {
            Context ctx = getContext();
            if (ctx == null) { call.reject("لا يوجد سياق"); return; }
            Uri uri = Uri.parse("content://sms/inbox");
            String[] projection = new String[] { "_id", "address", "body", "date" };
            String selection;
            String[] selectionArgs;
            if (days > 0) {
                long since = System.currentTimeMillis() - (long) days * 24L * 60L * 60L * 1000L;
                selection = "date >= ? AND body LIKE ?";
                selectionArgs = new String[] { String.valueOf(since), "%" + NOSI_MARKER + "%" };
            } else {
                selection = "body LIKE ?";
                selectionArgs = new String[] { "%" + NOSI_MARKER + "%" };
            }
            String sortOrder = "date ASC";
            cursor = ctx.getContentResolver().query(uri, projection, selection, selectionArgs, sortOrder);
            if (cursor == null) { call.reject("تعذرت قراءة صندوق الرسايل"); return; }
            int idIdx = cursor.getColumnIndex("_id");
            int addrIdx = cursor.getColumnIndex("address");
            int bodyIdx = cursor.getColumnIndex("body");
            int dateIdx = cursor.getColumnIndex("date");
            while (cursor.moveToNext()) {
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

    // ---------- الفتح من إشعار رسالة هيئة (15.11.16) ----------
    // MainActivity ينسخ extra aman_nosi_open من الـ Intent إلى
    // SharedPreferences عند الإقلاع من الإشعار؛ الغراء يقرأ العلم
    // هنا بعد التفريغ فينتقل لشاشة رسايل الهيئة، ويمسحه (مرة واحدة).
    @PluginMethod
    public void consumeLaunchNosi(PluginCall call) {
        JSObject ret = new JSObject();
        boolean open = false;
        try {
            Context ctx = getContext();
            if (ctx != null) {
                android.content.SharedPreferences sp = ctx.getSharedPreferences(STORED_PREFS, Context.MODE_PRIVATE);
                open = "1".equals(sp.getString(OPEN_NOSI_KEY, ""));
                if (open) sp.edit().remove(OPEN_NOSI_KEY).apply();
            }
        } catch (Exception ignored) { /* لا شيء */ }
        ret.put("openNosi", open);
        call.resolve(ret);
    }

    // ---------- تفريغ الرسايل المخزّنة من الـ receiver (التطبيق كان مقفولاً) ----------
    // NosiSmsReceiver (المسجَّل في الـ manifest) يخزّن رسايل الهيئة الواصلة
    // والتطبيق مقفول في SharedPreferences؛ عند تشغيل التطبيق يفرّغها الغراء
    // من هنا (قراءة + مسح) فيعالجها كرسايل واردة عادية. إرجاعها بنفس شكل
    // الـ plugin ({sender, body, at}) فيحوّلها الغراء لشكل النواة.
    private static final String STORED_PREFS = "nosi_sms";
    private static final String STORED_KEY = "stored";
    // (15.11.16) نبضة الحياة + علم الفتح من الإشعار — نفس المخزن.
    private static final String ALIVE_KEY = "nosi_alive_at";
    private static final String OPEN_NOSI_KEY = "open_nosi";
    @PluginMethod
    public void drainStoredMessages(PluginCall call) {
        JSObject ret = new JSObject();
        JSONArray arr = new JSONArray();
        try {
            Context ctx = getContext();
            if (ctx != null) {
                android.content.SharedPreferences sp = ctx.getSharedPreferences(STORED_PREFS, Context.MODE_PRIVATE);
                String raw = sp.getString(STORED_KEY, "");
                if (raw != null && !raw.isEmpty()) {
                    try {
                        org.json.JSONArray stored = new org.json.JSONArray(raw);
                        for (int i = 0; i < stored.length(); i++) {
                            org.json.JSONObject o = stored.optJSONObject(i);
                            if (o == null) continue;
                            JSObject m = new JSObject();
                            m.put("sender", o.optString("sender", ""));
                            m.put("body", o.optString("body", ""));
                            m.put("at", o.optString("at", isoNow()));
                            arr.put(m);
                        }
                    } catch (Exception ignored) { /* مخزن تالف — يُمسح أدناه */ }
                }
                sp.edit().remove(STORED_KEY).apply();
            }
        } catch (Exception ignored) { /* لا شيء */ }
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
