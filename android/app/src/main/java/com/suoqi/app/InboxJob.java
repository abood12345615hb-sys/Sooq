package com.suoqi.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** كل ربع ساعة تقريبًا (وهو أقل ما يسمح به أندرويد) يسأل الخادم عن إشعارات جديدة ويعرضها، والتطبيق مغلق */
public class InboxJob extends JobService {
    private static final int ID = 7;
    private Thread work;

    static void schedule(Context c) {
        JobScheduler s = (JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE);
        if (s.getPendingJob(ID) != null) return;
        s.schedule(new JobInfo.Builder(ID, new ComponentName(c, InboxJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60_000L).setPersisted(true).build());
    }
    static void cancel(Context c) { ((JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE)).cancel(ID); }

    @Override public boolean onStartJob(JobParameters p) {
        String device = Notify.deviceOrNull(this);
        if (device == null || !Notify.allowed(this)) { cancel(this); return false; }
        work = new Thread(() -> { try { if (!check(device)) cancel(this); } catch (Exception e) { /* الشبكة ضعيفة: المحاولة القادمة في موعدها */ } jobFinished(p, false); });
        work.start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { if (work != null) work.interrupt(); return false; }

    private boolean check(String device) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL("https://" + Uri.parse(getString(R.string.launch_url)).getHost() + "/api/app/inbox").openConnection();
        try {
            h.setConnectTimeout(15_000); h.setReadTimeout(20_000);
            h.setRequestMethod("POST"); h.setDoOutput(true); h.setInstanceFollowRedirects(false);
            h.setRequestProperty("Content-Type", "text/plain");
            h.setRequestProperty("User-Agent", "SuoqiApp/" + BuildConfig.VERSION_CODE);
            h.getOutputStream().write(device.getBytes(StandardCharsets.US_ASCII));
            if (h.getResponseCode() != 200) return true;
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) { byte[] b = new byte[4096]; for (int n; (n = in.read(b)) > 0 && o.size() < 65536; ) o.write(b, 0, n); }
            return handle(this, o.toString("UTF-8"));
        } finally { h.disconnect(); }
    }
    /** false = خرج المستخدم من حسابه، فلا داعي للسؤال ثانية */
    static boolean handle(Context c, String json) throws Exception {
        JSONObject r = new JSONObject(json);
        if (!r.optBoolean("known", true)) return false;
        JSONArray items = r.optJSONArray("items");
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject x = items.getJSONObject(i);
            Notify.show(c, x.getString("id"), x.optString("title"), x.isNull("body") ? "" : x.optString("body"), x.isNull("link") ? null : x.optString("link"));
        }
        return true;
    }
}
