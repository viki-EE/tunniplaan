package ee.oismae.tunniplaan;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The app updates itself. Every few hours (and when it's opened) it asks GitHub for the latest release ("app-1.N",
 * built by .github/workflows/android.yml); when N is newer than this app's versionCode it downloads tunniplaan.apk
 * and installs it with PackageInstaller. From Android 12 on, once the app has installed an update itself (it is then
 * its own installer), updates go in without asking. The first time, or on older Android, the system asks once: the
 * app opens that prompt when it's on screen, otherwise a notification "update ready" opens it.
 */
final class Updater {
    static final String API = "https://api.github.com/repos/viki-EE/tunniplaan/releases/latest";
    static final String DOWNLOADS = "https://github.com/viki-EE/tunniplaan/releases/download/";
    static final long EVERY = 6 * 3600_000L, ASK_AGAIN = 20 * 3600_000L;
    static final String CHANNEL = "updates";
    static final int NOTE_ID = 7300;
    private static final Pattern TAG = Pattern.compile("^app-1\\.(\\d+)$");
    private static volatile boolean busy;

    static final class Release {
        final int code;
        final String url;
        Release(int code, String url) { this.code = code; this.url = url; }
    }

    /** The latest release if it is newer than `current` and has the APK (from this repo only); otherwise null. */
    static Release newer(String json, long current) throws JSONException {
        JSONObject o = new JSONObject(json);
        if (o.optBoolean("draft", false) || o.optBoolean("prerelease", false)) return null;
        Matcher m = TAG.matcher(o.optString("tag_name", ""));
        if (!m.find()) return null;
        int code;
        try { code = Integer.parseInt(m.group(1)); } catch (NumberFormatException e) { return null; }
        if (code <= current) return null;
        JSONArray a = o.optJSONArray("assets");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x == null || !"tunniplaan.apk".equals(x.optString("name", ""))) continue;
            String u = x.optString("browser_download_url", "");
            if (u.startsWith(DOWNLOADS)) return new Release(code, u);
        }
        return null;
    }

    static SharedPreferences prefs(Context c) { return Schedule.prefs(c); }

    static long current(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) { return Long.MAX_VALUE; } // unknown: never "update"
    }

    static boolean due(Context c) {
        return System.currentTimeMillis() - prefs(c).getLong("updCheckedAt", 0) > EVERY;
    }

    /** Looks for a newer release on a background thread and installs it; then runs done (may be null). */
    static void check(Context c, Runnable done) {
        final Context app = c.getApplicationContext();
        if (busy) { if (done != null) done.run(); return; }
        busy = true;
        prefs(app).edit().putLong("updCheckedAt", System.currentTimeMillis()).apply();
        new Thread(() -> {
            try {
                long cur = current(app);
                clean(app, cur);
                Release r = newer(get(API), cur);
                if (r != null) {
                    File f = apk(app, r.code);
                    if (!f.exists() || f.length() == 0) download(r.url, f);
                    if (valid(app, f, r.code)) install(app, f, r.code);
                    else f.delete();
                }
            } catch (Exception ignored) {
                // offline or GitHub unreachable: next time
            } finally {
                busy = false;
                if (done != null) done.run();
            }
        }).start();
    }

    /** When the app is opened: a downloaded update still waiting for the user's OK is offered again (not every time). */
    static void onOpen(Context c) {
        SharedPreferences p = prefs(c);
        int waiting = p.getInt("updWaiting", 0);
        long now = System.currentTimeMillis();
        if (waiting > current(c) && apk(c, waiting).exists() && now - p.getLong("updAskedAt", 0) > ASK_AGAIN) {
            p.edit().putLong("updAskedAt", now).apply();
            final Context app = c.getApplicationContext();
            new Thread(() -> { try { install(app, apk(app, waiting), waiting); } catch (Exception ignored) { } }).start();
        } else if (due(c)) check(c, null);
    }

    static File apk(Context c, int code) { return new File(c.getCacheDir(), "update-" + code + ".apk"); }

    /** Old downloads (this version or older) go. */
    static void clean(Context c, long cur) {
        File[] fs = c.getCacheDir() == null ? null : c.getCacheDir().listFiles();
        if (fs == null) return;
        for (File f : fs) {
            Matcher m = Pattern.compile("^update-(\\d+)\\.apk(\\.part)?$").matcher(f.getName());
            if (m.find() && (Long.parseLong(m.group(1)) <= cur || m.group(2) != null)) f.delete();
        }
    }

    /** The download is this app (same package) at the release's version; the system also checks the signature. */
    static boolean valid(Context c, File f, int code) {
        PackageInfo p = c.getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
        if (p == null || !c.getPackageName().equals(p.packageName)) return false;
        long v = Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        return v == code;
    }

    static void install(Context c, File f, int code) throws IOException {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(c.getPackageName());
        sp.setSize(f.length());
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(sp);
        PackageInstaller.Session s = pi.openSession(id);
        try {
            try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("tunniplaan.apk", 0, f.length())) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                s.fsync(out);
            }
            prefs(c).edit().putInt("updWaiting", code).apply();
            Intent i = new Intent(c, UpdateReceiver.class).putExtra("code", code);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // the installer adds its status
            s.commit(PendingIntent.getBroadcast(c, 7, i, flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            s.abandon();
            throw e;
        } finally {
            s.close();
        }
    }

    /** The system wants the user's OK (first self-update, or Android before 12): a notification that opens it. */
    static void notifyReady(Context c, Intent confirm, int code) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.ch_updates), NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, NOTE_ID, confirm, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        nm.notify(NOTE_ID, b.setSmallIcon(R.drawable.ic_stat).setContentTitle(c.getString(R.string.update_title))
                .setContentText(String.format(c.getString(R.string.update_text), "1." + code))
                .setAutoCancel(true).setContentIntent(open).build());
    }

    private static String get(String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(10000);
            h.setReadTimeout(15000);
            h.setUseCaches(false);
            h.setRequestProperty("Accept", "application/vnd.github+json");
            h.setRequestProperty("User-Agent", "Tunniplaan-Android");
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally { h.disconnect(); }
    }

    private static void download(String url, File to) throws IOException {
        File part = new File(to.getPath() + ".part");
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(); // github.com → its file host (https → https)
        try {
            h.setConnectTimeout(15000);
            h.setReadTimeout(60000);
            h.setInstanceFollowRedirects(true);
            h.setRequestProperty("User-Agent", "Tunniplaan-Android");
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            if (!part.renameTo(to)) throw new IOException("rename");
        } finally {
            h.disconnect();
            part.delete();
        }
    }
}
