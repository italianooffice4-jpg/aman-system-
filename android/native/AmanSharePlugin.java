// Plugin «ابعتها لأمان» (Share-to-Aman) — Capacitor (أندرويد) — 15.11.21.
// يستقبل نصاً مشارَكاً من واتساب (أو أي تطبيق) عبر ACTION_SEND
// (text/plain) فيفتح أمان مسودة موظف جاهزة للمراجعة.
// المساران:
//   - إقلاع بارد (التطبيق مقفول): الـ Intent هو intent التشغيل نفسه؛
//     الغراء يقرأه مرة بعد التشغيل عبر getSharedText().
//   - مشاركة والتطبيق شغال/في الخلفية: onNewIntent يصل للـ plugin
//     عبر handleOnNewIntent فيخزّن النص ويُشعِر الغراء فوراً
//     بحدث sharedText فيفتح المسودة من غير إعادة تشغيل.
// التسجيل: @CapacitorPlugin + تسجيل يدوي في MainActivity (Capacitor 8
// مفيهوش اكتشاف تلقائي — نفس نمط NosiSmsPlugin).
// لا أذونات وقت تشغيل: استقبال مشاركة لا يحتاج إذناً.
// النص يُمسح عند القراءة (مرة واحدة) فلا تُفتح المسودة مرتين.
package com.aman.system;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AmanShare")
public class AmanSharePlugin extends Plugin {

    private static final String SHARE_PREFS = "aman_share";
    private static final String SHARE_KEY = "shared_text";

    // مشاركة والتطبيق شغال/في الخلفية: الـ Bridge يمرّر الـ Intent
    // الجديد لكل plugin عبر handleOnNewIntent.
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        try {
            String text = textFromIntent(intent);
            if (text == null || text.isEmpty()) return;
            stash(text);
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("sharedText", data);
        } catch (Exception ignored) { /* لا شيء */ }
    }

    // الإقلاع البارد + القراءة اليدوية: intent التشغيل أولاً، ثم المخزن.
    // يمسح المخزن عند القراءة فلا تُفتح المسودة مرتين.
    @PluginMethod
    public void getSharedText(PluginCall call) {
        JSObject ret = new JSObject();
        String text = "";
        try {
            Activity a = getActivity();
            if (a != null) text = textFromIntent(a.getIntent());
            if (text == null || text.isEmpty()) {
                Context ctx = getContext();
                if (ctx != null) {
                    android.content.SharedPreferences sp = ctx.getSharedPreferences(SHARE_PREFS, Context.MODE_PRIVATE);
                    text = sp.getString(SHARE_KEY, "");
                    if (text != null && !text.isEmpty()) sp.edit().remove(SHARE_KEY).apply();
                }
            }
        } catch (Exception ignored) { /* لا شيء */ }
        ret.put("text", text == null ? "" : text);
        call.resolve(ret);
    }

    private static String textFromIntent(Intent intent) {
        try {
            if (intent == null) return "";
            if (!Intent.ACTION_SEND.equals(intent.getAction())) return "";
            String type = intent.getType();
            if (type == null || !type.startsWith("text/")) return "";
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (cs == null) return "";
            return cs.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    private void stash(String text) {
        try {
            Context ctx = getContext();
            if (ctx == null) return;
            ctx.getSharedPreferences(SHARE_PREFS, Context.MODE_PRIVATE)
                .edit().putString(SHARE_KEY, text).apply();
        } catch (Exception ignored) { /* لا شيء */ }
    }
}
