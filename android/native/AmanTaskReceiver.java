// Receiver إشعارات مهمات المساعد الشخصي (15.11.40).
// الـ plugin يزامن قائمة المنبهات المستقبلية إلى SharedPreferences،
// وهذا الـ receiver يجدولها بـ AlarmManager ويستعيدها بعد إعادة
// التشغيل/تحديث التطبيق/تغيّر الوقت أو المنطقة الزمنية. عند حلول
// الموعد: لو أمان في الواجهة فعلاً يتولى remindBox داخل التطبيق
// التنبيه فلا يُبعت إشعار نظام مكرر؛ وفي الخلفية أو والتطبيق
// مقفول يُبعت إشعار نظام عالي الأهمية، والضغطة تفتح المساعد الشخصي.
package com.aman.system;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

public class AmanTaskReceiver extends BroadcastReceiver {
    static final String ACTION_TASK_ALARM = "com.aman.system.TASK_ALARM";
    static final String PREFS = "aman_tasks";
    static final String ITEMS_KEY = "items";
    static final String FIRED_KEY = "fired";
    static final String OPEN_ASST_KEY = "open_asst";
    private static final String NOSI_PREFS = "nosi_sms";
    private static final String FG_KEY = "nosi_fg_at";
    private static final long FG_WINDOW_MS = 60_000L;
    private static final long MISSED_WINDOW_MS = 24L * 60L * 60L * 1000L;
    private static final int MAX_ITEMS = 500;
    private static final int MAX_FIRED = 500;
    private static final String CHANNEL_ID = "tasks";
    private static final String CHANNEL_NAME = "تذكيرات المهام";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        try {
            String action = intent.getAction();
            if (ACTION_TASK_ALARM.equals(action)) {
                fire(context, intent.getStringExtra("key"));
            } else if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                    || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                    || Intent.ACTION_TIME_CHANGED.equals(action)
                    || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
                restore(context, true);
            }
        } catch (Exception ignored) {
            // الـ receiver يجب ألا يعطّل أبداً.
        }
    }

    static JSONArray sanitize(JSONArray raw) {
        JSONArray out = new JSONArray();
        if (raw == null) return out;
        Set<String> seen = new HashSet<String>();
        try {
            int n = Math.min(raw.length(), MAX_ITEMS);
            for (int i = 0; i < n; i++) {
                JSONObject o = raw.optJSONObject(i);
                if (o == null) continue;
                String key = clean(o.optString("key", ""), 260);
                String id = clean(o.optString("id", ""), 120);
                String kind = clean(o.optString("kind", ""), 20);
                String title = clean(o.optString("title", ""), 200);
                long fireAt = o.optLong("fireAt", 0L);
                if (key.isEmpty() || id.isEmpty() || title.isEmpty() || fireAt <= 0L) continue;
                if (!"reminder".equals(kind) && !"snooze".equals(kind)) continue;
                if (!seen.add(key)) continue;
                JSONObject item = new JSONObject();
                item.put("key", key);
                item.put("id", id);
                item.put("kind", kind);
                item.put("title", title);
                item.put("body", clean(o.optString("body", ""), 300));
                item.put("fireAt", fireAt);
                item.put("dueAt", o.optLong("dueAt", fireAt));
                item.put("dueDate", clean(o.optString("dueDate", ""), 10));
                item.put("dueTime", clean(o.optString("dueTime", ""), 5));
                item.put("remMinutes", Math.max(0, Math.min(525600, o.optInt("remMinutes", 0))));
                out.put(item);
            }
        } catch (Exception ignored) {
            // بيانات تالفة: أعد ما صلح منها فقط.
        }
        return out;
    }

    static synchronized int sync(Context context, JSONArray rawItems) {
        JSONArray next = sanitize(rawItems);
        JSONArray previous = readItems(context);
        Set<String> nextKeys = keys(next);
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            String key = old.optString("key", "");
            if (!key.isEmpty() && !nextKeys.contains(key)) cancelAlarm(context, key);
        }
        writeItems(context, next);
        return scheduleAll(context, next, false);
    }

    static synchronized int restore(Context context, boolean notifyMissed) {
        JSONArray items = readItems(context);
        // إلغاء كل القديم أولاً: إعادة حساب المنطقة الزمنية قد
        // تغيّر مفتاح المنبه، فلا يبقى منبه يتيم بالمفتاح السابق.
        for (int i = 0; i < items.length(); i++) {
            JSONObject old = items.optJSONObject(i);
            if (old != null) cancelAlarm(context, old.optString("key", ""));
        }
        JSONArray kept = new JSONArray();
        long now = System.currentTimeMillis();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            recomputeReminder(item);
            long fireAt = item.optLong("fireAt", 0L);
            if (fireAt > now) {
                kept.put(item);
            } else if (notifyMissed && fireAt > 0L && now - fireAt <= MISSED_WINDOW_MS) {
                // الهاتف كان مطفأً/الوقت تغيّر: لا تضيّع التذكير
                // داخل نفس نافذة 24 ساعة التي يستخدمها tick().
                kept.put(item);
                try { item.put("fireAt", now + 1000L); } catch (Exception ignored) {}
            }
        }
        writeItems(context, kept);
        return scheduleAll(context, kept, true);
    }

    static int scheduledCount(Context context) {
        JSONArray items = readItems(context);
        long now = System.currentTimeMillis();
        int count = 0;
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null && item.optLong("fireAt", 0L) > now) count++;
        }
        return count;
    }

    static boolean canScheduleExact(Context context) {
        try {
            if (Build.VERSION.SDK_INT < 31) return true;
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            return am != null && am.canScheduleExactAlarms();
        } catch (Exception e) {
            return false;
        }
    }

    private static int scheduleAll(Context context, JSONArray items, boolean replaceAll) {
        int scheduled = 0;
        long now = System.currentTimeMillis();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            String key = item.optString("key", "");
            long fireAt = item.optLong("fireAt", 0L);
            if (key.isEmpty() || fireAt <= now) continue;
            if (replaceAll) cancelAlarm(context, key);
            if (scheduleOne(context, key, fireAt)) scheduled++;
        }
        return scheduled;
    }

    private static boolean scheduleOne(Context context, String key, long fireAt) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return false;
            PendingIntent pi = alarmPendingIntent(context, key);
            if (canScheduleExact(context)) {
                if (Build.VERSION.SDK_INT >= 23) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pi);
                } else if (Build.VERSION.SDK_INT >= 19) {
                    am.setExact(AlarmManager.RTC_WAKEUP, fireAt, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, fireAt, pi);
                }
            } else if (Build.VERSION.SDK_INT >= 23) {
                // بديل غير دقيق فقط عند غياب إذن المنبهات الدقيقة؛
                // الواجهة تعرض زر فتح إعدادات النظام لتفعيله.
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, fireAt, pi);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void cancelAlarm(Context context, String key) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(alarmPendingIntent(context, key));
        } catch (Exception ignored) {}
    }

    private static PendingIntent alarmPendingIntent(Context context, String key) {
        Intent intent = new Intent(context, AmanTaskReceiver.class);
        intent.setAction(ACTION_TASK_ALARM);
        intent.putExtra("key", key);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, requestCode(key), intent, flags);
    }

    private static int requestCode(String key) {
        int h = ("aman-task|" + (key == null ? "" : key)).hashCode();
        return h == 0 ? 1 : h;
    }

    private static synchronized void fire(Context context, String key) {
        if (key == null || key.isEmpty()) return;
        JSONArray items = readItems(context);
        JSONObject found = null;
        JSONArray kept = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            if (found == null && key.equals(item.optString("key", ""))) found = item;
            else kept.put(item);
        }
        if (found == null) return;
        // احذف قبل الإشعار: إعادة البث لا تنبّه مرتين.
        writeItems(context, kept);
        if (isForeground(context)) return;
        if (postNotification(context, found)) recordFired(context, found);
    }

    private static boolean isForeground(Context context) {
        try {
            SharedPreferences sp = context.getSharedPreferences(NOSI_PREFS, Context.MODE_PRIVATE);
            long fgAt = sp.getLong(FG_KEY, 0L);
            return fgAt > 0L && (System.currentTimeMillis() - fgAt) < FG_WINDOW_MS;
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean postNotification(Context context, JSONObject item) {
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("تذكيرات مهمات المساعد الشخصي في أمان");
                try { nm.createNotificationChannel(ch); } catch (Exception ignored) {}
            }
            Intent open = new Intent();
            open.setClassName(context, "com.aman.system.MainActivity");
            open.putExtra("aman_task_open", 1);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            String key = item.optString("key", "");
            PendingIntent pi = PendingIntent.getActivity(context, requestCode(key), open, flags);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(context, CHANNEL_ID);
            else b = new Notification.Builder(context);
            String title = clean(item.optString("title", "مهمة"), 200);
            String body = clean(item.optString("body", ""), 300);
            b.setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle("تذكير بمهمة")
                .setContentText(body.isEmpty() ? title : title + " — " + body)
                .setStyle(new Notification.BigTextStyle().bigText(body.isEmpty() ? title : title + "\n" + body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PRIVATE);
            if (Build.VERSION.SDK_INT >= 16) b.setPriority(Notification.PRIORITY_HIGH);
            nm.notify(requestCode(key), b.build());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void recordFired(Context context, JSONObject item) {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray fired;
            try {
                String raw = sp.getString(FIRED_KEY, "");
                fired = raw == null || raw.isEmpty() ? new JSONArray() : new JSONArray(raw);
            } catch (Exception e) {
                fired = new JSONArray();
            }
            JSONObject f = new JSONObject();
            f.put("key", item.optString("key", ""));
            f.put("id", item.optString("id", ""));
            f.put("kind", item.optString("kind", ""));
            // للـ snooze الذي أُعيد جدولته بعد الإقلاع، fireAt الأصلي
            // محفوظ في المفتاح؛ لكن الغراء يقارن sn الأصلي، لذا
            // استخرجه من آخر جزء في المفتاح عند الإمكان.
            f.put("fireAt", originalFireAt(item));
            fired.put(f);
            while (fired.length() > MAX_FIRED) fired.remove(0);
            sp.edit().putString(FIRED_KEY, fired.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static long originalFireAt(JSONObject item) {
        try {
            String key = item.optString("key", "");
            int at = key.lastIndexOf('|');
            if (at >= 0) return Long.parseLong(key.substring(at + 1));
        } catch (Exception ignored) {}
        return item.optLong("fireAt", 0L);
    }

    private static void recomputeReminder(JSONObject item) {
        try {
            if (!"reminder".equals(item.optString("kind", ""))) return;
            String dueDate = item.optString("dueDate", "");
            String dueTime = item.optString("dueTime", "09:00");
            if (!dueDate.matches("\\d{4}-\\d{2}-\\d{2}") || !dueTime.matches("\\d{2}:\\d{2}")) return;
            int y = Integer.parseInt(dueDate.substring(0, 4));
            int mo = Integer.parseInt(dueDate.substring(5, 7));
            int d = Integer.parseInt(dueDate.substring(8, 10));
            int hh = Integer.parseInt(dueTime.substring(0, 2));
            int mm = Integer.parseInt(dueTime.substring(3, 5));
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.YEAR, y);
            cal.set(Calendar.MONTH, mo - 1);
            cal.set(Calendar.DAY_OF_MONTH, d);
            cal.set(Calendar.HOUR_OF_DAY, hh);
            cal.set(Calendar.MINUTE, mm);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            if (cal.get(Calendar.YEAR) != y || cal.get(Calendar.MONTH) != mo - 1
                    || cal.get(Calendar.DAY_OF_MONTH) != d) return;
            long dueAt = cal.getTimeInMillis();
            long fireAt = dueAt - (long) item.optInt("remMinutes", 0) * 60000L;
            item.put("dueAt", dueAt);
            item.put("fireAt", fireAt);
            item.put("key", item.optString("id", "") + "|reminder|" + fireAt);
        } catch (Exception ignored) {}
    }

    static JSONArray readItems(Context context) {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = sp.getString(ITEMS_KEY, "");
            if (raw == null || raw.isEmpty() || raw.length() > 512000) return new JSONArray();
            return sanitize(new JSONArray(raw));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void writeItems(Context context, JSONArray items) {
        try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(ITEMS_KEY, sanitize(items).toString()).apply();
        } catch (Exception ignored) {}
    }

    private static Set<String> keys(JSONArray items) {
        Set<String> out = new HashSet<String>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null) out.add(item.optString("key", ""));
        }
        return out;
    }

    private static String clean(String value, int max) {
        if (value == null) return "";
        String s = value.replaceAll("\\s+", " ").trim();
        return s.length() > max ? s.substring(0, max) : s;
    }
}
