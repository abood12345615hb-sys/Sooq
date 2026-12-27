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
@Config(sdk = {24, 28, 33, 35})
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
}
