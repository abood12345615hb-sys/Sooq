package com.suoqi.app;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** يُستدعى والتطبيق مفتوح؛ وهو مغلق يعرض النظام الإشعار بنفسه */
public class PushService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage m) {
        Map<String, String> d = m.getData();
        Notify.show(this, m.getMessageId() == null ? String.valueOf(m.getSentTime()) : m.getMessageId(), d.get("title"), d.getOrDefault("body", ""), d.get("link"));
    }
}
