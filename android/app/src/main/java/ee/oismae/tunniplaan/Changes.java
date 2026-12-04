package ee.oismae.tunniplaan;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Timetable change alerts: the site's build keeps a history in data/changes.json. Every few hours the app
 * looks at it and, if an entry newer than the last one seen touches the selected class / teacher / room,
 * shows a notification. The first check only remembers where we are, so installing doesn't spam old changes.
 */
final class Changes {
    static final String URL = MainActivity.HOME + "data/changes.json";
    static final long EVERY = 2 * 3600_000L;

    static boolean due(Context c) {
        Schedule d = Schedule.load(c);
        return d.chgOn && !d.chgKey.isEmpty() && System.currentTimeMillis() - Schedule.prefs(c).getLong("chgCheckedAt", 0) > EVERY;
    }

    /** Downloads changes.json on a background thread, notifies if needed, then runs done. */
    static void check(Context c, Runnable done) {
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(URL).openConnection();
                h.setConnectTimeout(8000);
                h.setReadTimeout(8000);
                h.setUseCaches(false);
                if (h.getResponseCode() == 200) {
                    try (InputStream in = h.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[16384];
                        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                        handle(app, new JSONArray(new String(out.toByteArray(), StandardCharsets.UTF_8)));
                    }
                }
            } catch (Exception ignored) {
                // offline: try again next time
            } finally {
                if (h != null) h.disconnect();
                if (done != null) done.run();
            }
        }).start();
    }

    static void handle(Context c, JSONArray list) {
        Schedule d = Schedule.load(c);
        SharedPreferences p = Schedule.prefs(c);
        String seen = p.getString("chgSeen", ""), newest = seen, key = d.chgType + ":" + d.chgKey;
        boolean first = seen.isEmpty() || !key.equals(p.getString("chgFor", ""));
        List<String> lines = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject e = list.optJSONObject(i);
            if (e == null) continue;
            String at = e.optString("at", "");
            if (at.compareTo(newest) > 0) newest = at;
            if (first || at.compareTo(seen) <= 0) continue;
            if (e.optBoolean("big")) { lines.add(d.str("chg_big", "New timetable")); continue; }
            collect(e.optJSONArray("added"), "+ ", d, lines);
            collect(e.optJSONArray("removed"), "− ", d, lines);
        }
        p.edit().putString("chgSeen", newest).putString("chgFor", key).putLong("chgCheckedAt", System.currentTimeMillis()).apply();
        if (!lines.isEmpty() && d.chgOn) AlarmReceiver.showChanges(c, d, lines);
    }

    static void collect(JSONArray a, String sign, Schedule d, List<String> out) {
        if (a == null) return;
        String field = "teacher".equals(d.chgType) ? "teachers" : "room".equals(d.chgType) ? "rooms" : "classes";
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            JSONArray who = x == null ? null : x.optJSONArray(field);
            if (who == null) continue;
            boolean mine = false;
            for (int k = 0; k < who.length(); k++) if (d.chgKey.equalsIgnoreCase(who.optString(k))) mine = true;
            if (!mine) continue;
            int day = x.optInt("d", 0), s = x.optInt("start", 0);
            String dn = d.days.optString(day, "");
            out.add(sign + dn + " " + (s / 60) + ":" + String.format(Locale.ROOT, "%02d", s % 60) + " " + x.optString("subj", ""));
        }
    }
}
