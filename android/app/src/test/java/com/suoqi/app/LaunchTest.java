package com.suoqi.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import java.util.Collections;
import java.util.Map;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** يفتح التطبيق بإعداداته الحقيقية قبل كل إصدار. أي خطأ يُسقطه عند الإقلاع يوقف النشر قبل أن يصل للمستخدمين */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {28, 35})
public class LaunchTest {
    private MainActivity open(Intent i) { return Robolectric.buildActivity(MainActivity.class, i).setup().get(); }
    private WebView web(View v) {
        if (v instanceof WebView) return (WebView) v;
        if (v instanceof ViewGroup) for (int k = 0; k < ((ViewGroup) v).getChildCount(); k++) { WebView w = web(((ViewGroup) v).getChildAt(k)); if (w != null) return w; }
        return null;
    }
    private WebView web(MainActivity a) { WebView w = web(a.getWindow().getDecorView()); assertNotNull(w); return w; }
    private boolean leaves(WebView w, String url) {
        return shadowOf(w).getWebViewClient().shouldOverrideUrlLoading(w, new WebResourceRequest() {
            public Uri getUrl() { return Uri.parse(url); } public boolean isForMainFrame() { return true; } public boolean isRedirect() { return false; }
            public boolean hasGesture() { return true; } public String getMethod() { return "GET"; } public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        });
    }

    @Test public void opensFromIcon() {
        MainActivity a = open(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER));
        assertFalse(a.isFinishing());
        assertTrue(shadowOf(web(a)).getLastLoadedUrl().startsWith("https://sooq-tau.vercel.app/?source=app&v="));
    }
    @Test public void opensOurLinksOnly() {
        assertEquals("https://sooq-tau.vercel.app/p/x", shadowOf(web(open(new Intent(Intent.ACTION_VIEW, Uri.parse("https://sooq-tau.vercel.app/p/x"))))).getLastLoadedUrl());
        for (String bad : new String[] {"https://evil.com/", "https://sooq-tau.vercel.app.evil.com/", "https://sooq-tau.vercel.app@evil.com/", "http://sooq-tau.vercel.app/", "javascript:alert(1)"})
            assertTrue(bad, shadowOf(web(open(new Intent(Intent.ACTION_VIEW, Uri.parse(bad))))).getLastLoadedUrl().startsWith("https://sooq-tau.vercel.app/?source=app"));
    }
    @Test public void googleSignInComesBack() {
        assertEquals("https://sooq-tau.vercel.app/auth/callback?code=a-1&next=%2Fsell%3Fplan%3D2", shadowOf(web(open(new Intent(Intent.ACTION_VIEW, Uri.parse("suoqi://auth/callback?code=a-1&next=%2Fsell%3Fplan%3D2"))))).getLastLoadedUrl());
        for (String bad : new String[] {"suoqi://evil/callback?code=1", "suoqi://auth/admin", "suoqi://auth/callback/../x"})
            assertTrue(bad, shadowOf(web(open(new Intent(Intent.ACTION_VIEW, Uri.parse(bad))))).getLastLoadedUrl().startsWith("https://sooq-tau.vercel.app/?source=app"));
    }
    @Test public void otherSitesLeaveTheApp() {
        MainActivity a = open(new Intent(Intent.ACTION_MAIN)); WebView w = web(a);
        assertFalse(leaves(w, "https://sooq-tau.vercel.app/cart"));
        assertTrue(leaves(w, "https://wa.me/967778953866"));
        assertEquals("https://wa.me/967778953866", shadowOf(a).getNextStartedActivity().getDataString());
        assertTrue(leaves(w, "tel:777"));
        assertEquals(Intent.ACTION_DIAL, shadowOf(a).getNextStartedActivity().getAction());
        assertTrue(leaves(w, "intent://x#Intent;component=com.suoqi.app/.MainActivity;end"));
        assertTrue(leaves(w, "file:///data/data/com.suoqi.app/"));
        assertNull(shadowOf(a).getNextStartedActivity());
    }
    @Test public void notificationShowsAndOpensItsPage() throws Exception {
        MainActivity a = open(new Intent(Intent.ACTION_MAIN));
        shadowOf(a.getApplication()).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS);
        android.app.NotificationManager m = a.getSystemService(android.app.NotificationManager.class);
        shadowOf(m).setNotificationsEnabled(true);
        assertTrue(InboxJob.handle(a, "{\"known\":true,\"items\":[{\"id\":\"1\",\"title\":\"وصل طلبك\",\"body\":null,\"link\":\"/account/orders\"},{\"id\":\"2\",\"title\":\"ب\",\"body\":\"نص\",\"link\":\"//evil.com\"}]}"));
        assertEquals(2, shadowOf(m).size());
        Intent tap = shadowOf(shadowOf(m).getNotification("1".hashCode()).contentIntent).getSavedIntent();
        assertEquals("https://sooq-tau.vercel.app/account/orders", shadowOf(web(open(tap))).getLastLoadedUrl());
        assertNull(shadowOf(shadowOf(m).getNotification("2".hashCode()).contentIntent).getSavedIntent().getStringExtra("link"));
        assertFalse(InboxJob.handle(a, "{\"known\":false,\"items\":[]}"));
    }
    @Test public void deviceTokenIsRandomAndStable() {
        MainActivity a = open(new Intent(Intent.ACTION_MAIN));
        String d = Notify.device(a);
        assertTrue(d.matches("[0-9a-f]{64}")); assertEquals(d, Notify.device(a));
        Notify.forgetDevice(a); assertFalse(d.equals(Notify.device(a)));
        InboxJob.schedule(a); assertEquals(1, a.getSystemService(android.app.job.JobScheduler.class).getAllPendingJobs().size());
        InboxJob.cancel(a); assertEquals(0, a.getSystemService(android.app.job.JobScheduler.class).getAllPendingJobs().size());
    }
}
