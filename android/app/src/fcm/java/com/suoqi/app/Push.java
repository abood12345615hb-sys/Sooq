package com.suoqi.app;

import android.content.Context;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.function.Consumer;

/** إشعارات فورية عبر Firebase. إن تعذّرت (جهاز بلا خدمات Google) يعود التطبيق إلى InboxJob */
final class Push {
    private Push() {}
    static void start(Context c, Consumer<String> done) {
        try { FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> done.accept(t.isSuccessful() ? t.getResult() : null)); }
        catch (RuntimeException e) { done.accept(null); }
    }
    static void stop(Context c) { try { FirebaseMessaging.getInstance().deleteToken(); } catch (RuntimeException e) { /* غير مهيأ */ } }
}
