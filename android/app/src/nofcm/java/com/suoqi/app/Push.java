package com.suoqi.app;

import android.content.Context;
import java.util.function.Consumer;

/** نسخة بلا Firebase: لا رمز فوري، فيعتمد التطبيق على InboxJob */
final class Push {
    private Push() {}
    static void start(Context c, Consumer<String> done) { done.accept(null); }
    static void stop(Context c) {}
}
