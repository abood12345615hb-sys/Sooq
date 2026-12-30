package com.suoqi.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import java.security.SecureRandom;

/** إظهار إشعارات النظام، ورمز الجهاز العشوائي الذي يعرفه الخادم به */
final class Notify {
    static final String LINK = "link", CHANNEL = "suoqi";
    private Notify() {}
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("push", Context.MODE_PRIVATE); }
    private static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    static boolean allowed(Context c) { return manager(c).areNotificationsEnabled(); }
    static String state(Context c) { return allowed(c) ? "granted" : Build.VERSION.SDK_INT >= 33 && !prefs(c).getBoolean("asked", false) ? "default" : "denied"; }
    static void markAsked(Context c) { prefs(c).edit().putBoolean("asked", true).apply(); }
    static boolean safeLink(String l) { return l != null && l.length() < 400 && l.matches("/([^/\\\\\\s][^\\\\\\s]*)?"); }

    static String device(Context c) {
        String d = prefs(c).getString("device", null);
        if (d != null) return d;
        byte[] b = new byte[32];
        new SecureRandom().nextBytes(b);
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format(java.util.Locale.ROOT, "%02x", x));
        prefs(c).edit().putString("device", s.toString()).apply();
        return s.toString();
    }
    static String deviceOrNull(Context c) { return prefs(c).getString("device", null); }
    static void forgetDevice(Context c) { prefs(c).edit().remove("device").apply(); }

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) manager(c).createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.channel), NotificationManager.IMPORTANCE_HIGH));
    }
    @SuppressWarnings("deprecation")
    static void show(Context c, String id, String title, String body, String link) {
        if (!allowed(c) || title == null || title.isEmpty()) return;
        channel(c);
        Intent open = new Intent(c, MainActivity.class).setAction("open:" + id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (safeLink(link)) open.putExtra(LINK, link);
        Notification.Builder n = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        n.setSmallIcon(R.drawable.ic_notify).setColor(Color.parseColor("#079EA5")).setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true).setContentIntent(PendingIntent.getActivity(c, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager(c).notify(id.hashCode(), n.build());
    }
}
