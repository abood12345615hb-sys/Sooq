package com.suoqi.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.io.File;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** سوقي في نافذته الخاصة، بلا اعتماد على Chrome. لا يفتح داخله إلا موقع سوقي الرسمي، وكل رابط آخر يخرج إلى تطبيقه */
public class MainActivity extends Activity {
    private static final int PICK = 1, SAVE = 2, NOTIFY = 3;
    private static final String PREFS = "ui", THEME = "theme";

    private FrameLayout root;
    private WebView web;
    private View splash, offline;
    private ValueCallback<Uri[]> picking;
    private Uri photo;
    private byte[] saving;
    private boolean failed;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        root = new FrameLayout(this);
        setContentView(root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, in) -> {
            Insets i = in.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        paint(getSharedPreferences(PREFS, MODE_PRIVATE).getString(THEME, "light"));
        createWeb();
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        logo.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        logo.setAdjustViewBounds(true);
        FrameLayout cover = new FrameLayout(this);
        cover.setBackgroundColor(Color.WHITE);
        cover.addView(logo, new FrameLayout.LayoutParams(dp(200), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        splash = cover;
        root.addView(splash, full());
        root.postDelayed(this::hideSplash, 8000); // شبكة بطيئة: لا يبقى الشعار بلا نهاية
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);

        Uri link = ours(getIntent());
        if (state == null || web.restoreState(state) == null) web.loadUrl(link != null ? link.toString() : home());
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void createWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " SuoqiApp/" + BuildConfig.VERSION_CODE);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.addJavascriptInterface(new Bridge(), "SuoqiApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, disposition, type, size) -> { if (url.startsWith("https://")) external(Uri.parse(url)); });
        root.addView(web, 0, full());
    }

    // ---- الروابط ----
    private String home() { return getString(R.string.launch_url); }
    private String host() { return Uri.parse(home()).getHost(); }
    private boolean isOurs(Uri u) { return u != null && "https".equals(u.getScheme()) && host().equals(u.getHost()) && u.getUserInfo() == null && (u.getPort() == -1 || u.getPort() == 443); }
    private Uri ours(Intent i) {
        if (i == null) return null;
        String link = i.getStringExtra(Notify.LINK); // من الضغط على إشعار
        if (Notify.safeLink(link)) return Uri.parse("https://" + host() + link);
        Uri d = i.getData();
        // suoqi://auth/callback فقط: لا يفتح أي صفحة أخرى، والموقع يتحقق من الرمز
        if (Intent.ACTION_VIEW.equals(i.getAction()) && d != null && "suoqi".equals(d.getScheme()) && "auth".equals(d.getHost()) && "/callback".equals(d.getPath()))
            return new Uri.Builder().scheme("https").authority(host()).path("/auth/callback").encodedQuery(d.getEncodedQuery()).build();
        return Intent.ACTION_VIEW.equals(i.getAction()) && isOurs(i.getData()) ? i.getData() : null;
    }

    private void external(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        // قائمة محددة: صفحة الويب لا تستطيع تشغيل مكوّنات داخلية عبر intent: أو file:
        if (!scheme.matches("https|http|tel|mailto|sms|whatsapp|geo|market")) return;
        try {
            Intent i = new Intent("tel".equals(scheme) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (isOurs(u)) i.setSelector(new Intent(Intent.ACTION_VIEW, Uri.parse("https://")).addCategory(Intent.CATEGORY_BROWSABLE)); // للمتصفح لا للتطبيق نفسه
            startActivity(i);
        } catch (ActivityNotFoundException | SecurityException e) { toast(R.string.no_app); }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        Uri u = ours(i);
        if (u != null) web.loadUrl(u.toString());
    }

    private void back() {
        if (offline != null || !web.canGoBack()) moveTaskToBack(true); else web.goBack();
    }
    @SuppressWarnings("deprecation") @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { back(); }

    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame()) return false;
            Uri u = r.getUrl();
            // الملف نفسه يُنزَّل في المتصفح حتى يتولى النظام التثبيت
            if (isOurs(u) && !"/get/android".equals(u.getPath())) return false;
            external(u);
            return true;
        }
        @Override public void onPageStarted(WebView v, String url, Bitmap icon) { failed = false; }
        @Override public void onPageCommitVisible(WebView v, String url) { if (!failed) { hideOffline(); hideSplash(); } }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { failed = true; showOffline(); } }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // نفاد الذاكرة يُسقط محرك العرض وحده: نعيد إنشاءه بدل إغلاق التطبيق
            root.removeView(web); web.destroy(); createWeb(); web.loadUrl(home());
            return true;
        }
    }

    // ---- اختيار الملفات والكاميرا ----
    private final class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb; photo = null;
            List<String> types = new ArrayList<>();
            for (String t : p.getAcceptTypes()) for (String x : t.split(",")) if (x.contains("/")) types.add(x.trim());
            boolean images = types.stream().anyMatch(t -> t.startsWith("image/"));
            Intent camera = images ? camera() : null;
            try {
                if (camera != null && p.isCaptureEnabled()) { startActivityForResult(camera, PICK); return true; }
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.size() == 1 ? types.get(0) : "*/*");
                if (types.size() > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                Intent chooser = Intent.createChooser(pick, null);
                if (camera != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
                startActivityForResult(chooser, PICK);
            } catch (ActivityNotFoundException e) { picking = null; toast(R.string.no_app); return false; }
            return true;
        }
    }
    private Intent camera() {
        try {
            File dir = new File(getCacheDir(), "photos");
            dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (f.lastModified() < System.currentTimeMillis() - 3600_000) f.delete();
            photo = FileProvider.getUriForFile(this, getPackageName() + ".files", File.createTempFile("p", ".jpg", dir));
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(android.content.ClipData.newRawUri("", photo));
            return i;
        } catch (java.io.IOException e) { photo = null; return null; }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK && picking != null) {
            List<Uri> out = new ArrayList<>();
            if (result == RESULT_OK) {
                if (data != null && data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) out.add(data.getClipData().getItemAt(i).getUri());
                else if (data != null && data.getData() != null) out.add(data.getData());
                if (out.isEmpty() && photo != null) out.add(photo);
                // لا نقبل ملفًا من داخل التطبيق نفسه يعيده تطبيق آخر، إلا صورة الكاميرا التي أنشأناها
                out.removeIf(u -> u == null || !"content".equals(u.getScheme()) || ((getPackageName() + ".files").equals(u.getAuthority()) && !u.equals(photo)));
            }
            picking.onReceiveValue(out.isEmpty() ? null : out.toArray(new Uri[0]));
            picking = null; photo = null;
        } else if (code == SAVE) {
            byte[] b = saving; saving = null;
            if (result != RESULT_OK || data == null || data.getData() == null || b == null) return;
            try (OutputStream o = getContentResolver().openOutputStream(data.getData(), "wt")) { o.write(b); toast(R.string.saved); }
            catch (Exception e) { toast(R.string.save_failed); }
        }
    }

    // ---- ما يطلبه الموقع من التطبيق (src/lib/native-app.ts) ----
    private final class Bridge {
        @JavascriptInterface public void theme(String v) {
            if (!"teal".equals(v) && !"black".equals(v)) v = "light";
            final String t = v;
            runOnUiThread(() -> { getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(THEME, t).apply(); paint(t); });
        }
        @JavascriptInterface public String pushState() { return Notify.state(MainActivity.this); }
        @JavascriptInterface public void enablePush() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !Notify.allowed(MainActivity.this)) { Notify.markAsked(MainActivity.this); requestPermissions(new String[] {android.Manifest.permission.POST_NOTIFICATIONS}, NOTIFY); }
                else pushReady();
            });
        }
        @JavascriptInterface public void disablePush() { runOnUiThread(() -> { InboxJob.cancel(MainActivity.this); Push.stop(MainActivity.this); Notify.forgetDevice(MainActivity.this); }); }
        @JavascriptInterface public void print() {
            runOnUiThread(() -> ((PrintManager) getSystemService(Context.PRINT_SERVICE)).print("سوقي", web.createPrintDocumentAdapter("suoqi"), new PrintAttributes.Builder().build()));
        }
        @JavascriptInterface public void saveFile(String name, String type, String base64) {
            final byte[] b;
            try { b = Base64.decode(base64, Base64.DEFAULT); } catch (IllegalArgumentException e) { return; }
            runOnUiThread(() -> {
                saving = b;
                String clean = name == null ? "suoqi" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type == null || !type.matches("[\\w.+-]+/[\\w.+-]+") ? "application/octet-stream" : type).putExtra(Intent.EXTRA_TITLE, clean);
                try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { saving = null; toast(R.string.save_failed); }
            });
        }
    }

    // ---- الإشعارات ----
    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == NOTIFY) pushReady();
    }
    /** يعيد للموقع نتيجة الإذن ورمز الجهاز ليربطه بحساب المستخدم */
    private void pushReady() {
        if (!Notify.allowed(this)) { tellPush("{granted:false}"); return; }
        Notify.channel(this);
        String device = Notify.device(this);
        Push.start(this, fcm -> runOnUiThread(() -> {
            if (fcm == null) InboxJob.schedule(this); else InboxJob.cancel(this); // لا يصل الإشعار مرتين
            tellPush("{granted:true,device:'" + device + "'" + (fcm != null && fcm.matches("[A-Za-z0-9_:.-]+") ? ",fcm:'" + fcm + "'" : "") + "}");
        }));
    }
    private void tellPush(String json) {
        if (isOurs(Uri.parse(String.valueOf(web.getUrl())))) web.evaluateJavascript("window.__suoqiPush&&window.__suoqiPush(" + json + ")", null);
    }

    // ---- المظهر ----
    private void paint(String t) {
        boolean dark = !"light".equals(t);
        root.setBackgroundColor(Color.parseColor("black".equals(t) ? "#151517" : dark ? "#102526" : "#FFFFFF"));
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), root);
        c.setAppearanceLightStatusBars(!dark);
        c.setAppearanceLightNavigationBars(!dark);
    }
    private void hideSplash() {
        if (splash == null) return;
        View v = splash; splash = null;
        v.animate().alpha(0).setDuration(200).withEndAction(() -> root.removeView(v));
    }
    private void showOffline() {
        hideSplash();
        if (offline != null) return;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(32), 0, dp(32), 0);
        box.setBackgroundColor(Color.WHITE);
        box.setClickable(true);
        box.addView(text(R.string.offline_title, 20, "#0D2B2C"));
        box.addView(text(R.string.offline_text, 15, "#5B7374"));
        Button b = new Button(this);
        b.setText(R.string.retry);
        b.setTextColor(Color.WHITE);
        b.setAllCaps(false);
        b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#079EA5")));
        b.setOnClickListener(v -> { String u = web.getUrl(); web.loadUrl(u != null && isOurs(Uri.parse(u)) ? u : home()); });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(52));
        lp.topMargin = dp(20);
        box.addView(b, lp);
        offline = box;
        root.addView(offline, full());
    }
    private void hideOffline() { if (offline != null) { root.removeView(offline); offline = null; } }
    private TextView text(int res, int sp, String color) {
        TextView t = new TextView(this);
        t.setText(res); t.setTextSize(sp); t.setTextColor(Color.parseColor(color)); t.setGravity(Gravity.CENTER); t.setPadding(0, dp(6), 0, dp(6));
        return t;
    }
    private static FrameLayout.LayoutParams full() { return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT); }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private void toast(int res) { Toast.makeText(this, res, Toast.LENGTH_SHORT).show(); }

    // ---- دورة الحياة ----
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); } // حتى لا يضيع تسجيل الدخول
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { root.removeAllViews(); web.destroy(); super.onDestroy(); }
}
