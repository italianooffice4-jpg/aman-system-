// Plugin إشعارات مهمات المساعد الشخصي (15.11.40) — Capacitor.
// الغراء يرسل قائمة المنبهات المستقبلية المحسوبة من S.tasks،
// والـ plugin يمررها إلى AmanTaskReceiver للمزامنة/الجدولة
// الأصلية. لا اعتماد جديد: AlarmManager + NotificationManager
// بنفس نمط إشعارات رسايل الهيئة.
package com.aman.system;

import android.Manifest;
import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "AmanTasks",
    permissions = {
        @Permission(alias = "notify", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class AmanTasksPlugin extends Plugin {
    private static boolean lifecycleRegistered = false;

    @Override
    public void load() {
        super.load();
        registerLaunchTracking();
        try {
            Context ctx = getContext();
            if (ctx != null) AmanTaskReceiver.restore(ctx, false);
        } catch (Exception ignored) {}
    }

    // الضغطة على إشعار مهمة تحمل extra aman_task_open. نلتقطها عند
    // استئناف النشاط (مقفول/خلفية) ونحفظ علماً يستهلكه الغراء مرة
    // واحدة، مع حدث فوري لو الواجهة جاهزة.
    private void registerLaunchTracking() {
        try {
            if (lifecycleRegistered) return;
            Context ctx = getContext();
            if (ctx == null) return;
            Context appCtx = ctx.getApplicationContext();
            if (!(appCtx instanceof Application)) return;
            Application app = (Application) appCtx;
            app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                @Override public void onActivityCreated(Activity a, Bundle b) { captureLaunch(a); }
                @Override public void onActivityStarted(Activity a) { }
                @Override public void onActivityResumed(Activity a) { captureLaunch(a); }
                @Override public void onActivityPaused(Activity a) { }
                @Override public void onActivityStopped(Activity a) { }
                @Override public void onActivitySaveInstanceState(Activity a, Bundle b) { }
                @Override public void onActivityDestroyed(Activity a) { }
            });
            lifecycleRegistered = true;
        } catch (Exception ignored) {}
    }

    private void captureLaunch(Activity activity) {
        try {
            if (activity == null || activity.getIntent() == null) return;
            Intent intent = activity.getIntent();
            if (!intent.hasExtra("aman_task_open")) return;
            intent.removeExtra("aman_task_open");
            activity.setIntent(intent);
            activity.getSharedPreferences(AmanTaskReceiver.PREFS, Context.MODE_PRIVATE)
                .edit().putString(AmanTaskReceiver.OPEN_ASST_KEY, "1").apply();
            notifyListeners("taskOpen", new JSObject());
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void sync(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx == null) { call.reject("لا يوجد سياق"); return; }
            JSONArray items = call.getArray("items");
            if (items == null) items = new JSONArray();
            if (items.length() > 500) {
                JSONArray capped = new JSONArray();
                for (int i = 0; i < 500; i++) capped.put(items.opt(i));
                items = capped;
            }
            int scheduled = AmanTaskReceiver.sync(ctx, items);
            JSObject ret = state(ctx);
            ret.put("scheduled", scheduled);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("تعذرت مزامنة إشعارات المهام");
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("لا يوجد سياق"); return; }
        call.resolve(state(ctx));
    }

    @PluginMethod
    public void requestNotifyPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || "granted".equals(notifyState())) {
            Context ctx = getContext();
            if (ctx == null) { call.reject("لا يوجد سياق"); return; }
            call.resolve(state(ctx));
            return;
        }
        requestPermissionForAliases(new String[] { "notify" }, call, "taskNotifyPermsCallback");
    }

    @PermissionCallback
    private void taskNotifyPermsCallback(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("لا يوجد سياق"); return; }
        try { AmanTaskReceiver.restore(ctx, false); } catch (Exception ignored) {}
        call.resolve(state(ctx));
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("لا يوجد سياق"); return; }
        try {
            if (Build.VERSION.SDK_INT >= 31 && !AmanTaskReceiver.canScheduleExact(ctx)) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
        } catch (Exception ignored) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + ctx.getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
            } catch (Exception ignoredAgain) {}
        }
        call.resolve(state(ctx));
    }

    @PluginMethod
    public void consumeLaunchTask(PluginCall call) {
        JSObject ret = new JSObject();
        boolean open = false;
        try {
            Context ctx = getContext();
            if (ctx != null) {
                SharedPreferences sp = ctx.getSharedPreferences(AmanTaskReceiver.PREFS, Context.MODE_PRIVATE);
                open = "1".equals(sp.getString(AmanTaskReceiver.OPEN_ASST_KEY, ""));
                if (open) sp.edit().remove(AmanTaskReceiver.OPEN_ASST_KEY).apply();
            }
        } catch (Exception ignored) {}
        ret.put("openAsst", open);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumeFired(PluginCall call) {
        JSObject ret = new JSObject();
        JSONArray out = new JSONArray();
        try {
            Context ctx = getContext();
            if (ctx != null) {
                SharedPreferences sp = ctx.getSharedPreferences(AmanTaskReceiver.PREFS, Context.MODE_PRIVATE);
                String raw = sp.getString(AmanTaskReceiver.FIRED_KEY, "");
                if (raw != null && !raw.isEmpty() && raw.length() <= 512000) {
                    try {
                        JSONArray fired = new JSONArray(raw);
                        int n = Math.min(fired.length(), 500);
                        for (int i = 0; i < n; i++) {
                            JSONObject f = fired.optJSONObject(i);
                            if (f == null) continue;
                            JSObject item = new JSObject();
                            item.put("key", f.optString("key", ""));
                            item.put("id", f.optString("id", ""));
                            item.put("kind", f.optString("kind", ""));
                            item.put("fireAt", f.optLong("fireAt", 0L));
                            out.put(item);
                        }
                    } catch (Exception ignored) {}
                }
                sp.edit().remove(AmanTaskReceiver.FIRED_KEY).apply();
            }
        } catch (Exception ignored) {}
        ret.put("fired", out);
        call.resolve(ret);
    }

    private JSObject state(Context ctx) {
        JSObject ret = new JSObject();
        ret.put("native", true);
        ret.put("notify", notifyState());
        ret.put("exact", AmanTaskReceiver.canScheduleExact(ctx));
        ret.put("scheduled", AmanTaskReceiver.scheduledCount(ctx));
        ret.put("error", "");
        return ret;
    }

    private String notifyState() {
        try {
            if (Build.VERSION.SDK_INT < 33) return "granted";
            Context ctx = getContext();
            if (ctx == null) return "prompt";
            int st = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS);
            return st == PackageManager.PERMISSION_GRANTED ? "granted" : "prompt";
        } catch (Exception e) {
            return "prompt";
        }
    }
}
