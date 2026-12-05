package ee.oismae.tunniplaan;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** The selected timetable as sent by the web page (see appPayload() in index.html). */
final class Schedule {
    static final String PREFS = "tunniplaan";

    static final class Item {
        long s, e;
        String t = "", r = "", x = "";
    }

    /** Evening summary (19:00 the day before) or an upcoming date for the countdown widget. */
    static final class Note {
        long at;
        String title = "", text = "", type = "";
    }

    String name = "", lang = "et";
    boolean reminders, evening, chgOn = true;
    int minutes = 5;
    String chgType = "", chgKey = "";
    final List<Note> eve = new ArrayList<>(), countdown = new ArrayList<>();
    JSONArray days = new JSONArray();
    /** Allergen codes (L, G, …) the user marked on the Söökla page. */
    final java.util.Set<String> alg = new java.util.HashSet<>();
    JSONObject str = new JSONObject();
    final List<Item> items = new ArrayList<>();

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static Schedule load(Context c) {
        Schedule d = new Schedule();
        String raw = prefs(c).getString("sched", null);
        if (raw == null) return d;
        try {
            JSONObject j = new JSONObject(raw);
            d.name = j.optString("name", "");
            d.lang = j.optString("lang", "et");
            d.reminders = j.optBoolean("reminders", false);
            d.minutes = Math.max(1, j.optInt("minutes", 5));
            JSONObject s = j.optJSONObject("str");
            if (s != null) d.str = s;
            d.evening = j.optBoolean("evening", false);
            JSONArray al = j.optJSONArray("alg");
            if (al != null) for (int i = 0; i < al.length(); i++) d.alg.add(al.optString(i));
            JSONArray dn = j.optJSONArray("days");
            if (dn != null) d.days = dn;
            JSONObject ch = j.optJSONObject("chg");
            if (ch != null) {
                d.chgOn = ch.optBoolean("on", true);
                d.chgType = ch.optString("type", "");
                d.chgKey = ch.optString("key", "");
            }
            notes(j.optJSONArray("eve"), d.eve, "title", "text");
            notes(j.optJSONArray("cd"), d.countdown, "t", "y");
            JSONArray a = j.optJSONArray("items");
            if (a != null) {
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o == null) continue;
                    Item it = new Item();
                    it.s = o.optLong("s");
                    it.e = o.optLong("e");
                    it.t = o.optString("t", "");
                    it.r = o.optString("r", "");
                    it.x = o.optString("x", "");
                    if (it.s > 0 && it.e > it.s) d.items.add(it);
                }
            }
        } catch (Exception ignored) {
        }
        d.items.sort((p, q) -> Long.compare(p.s, q.s));
        return d;
    }

    private static void notes(JSONArray a, List<Note> out, String titleKey, String textKey) {
        if (a == null) return;
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || o.optLong("at") <= 0) continue;
            Note n = new Note();
            n.at = o.optLong("at");
            n.title = o.optString(titleKey, "");
            if ("y".equals(textKey)) n.type = o.optString("y", ""); else n.text = o.optString(textKey, "");
            out.add(n);
        }
    }

    String str(String k, String def) {
        String v = str.optString(k, "");
        return v.isEmpty() ? def : v;
    }

    Locale locale() {
        switch (lang) {
            case "en": return Locale.UK;
            case "ru": return new Locale("ru", "RU");
            case "uk": return new Locale("uk", "UA");
            default: return new Locale("et", "EE");
        }
    }

    Item current(long now) {
        for (Item it : items) if (it.s <= now && now < it.e) return it;
        return null;
    }

    Item nextAfter(long t) {
        for (Item it : items) if (it.s > t) return it;
        return null;
    }

    static String hm(long ms) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(ms);
        return c.get(Calendar.HOUR_OF_DAY) + ":" + String.format(Locale.ROOT, "%02d", c.get(Calendar.MINUTE));
    }

    static boolean sameDay(long a, long b) {
        Calendar x = Calendar.getInstance(), y = Calendar.getInstance();
        x.setTimeInMillis(a);
        y.setTimeInMillis(b);
        return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR);
    }

    /** "9:45" today, "Tomorrow 9:00", otherwise "Mon 7 Dec 9:00" in the page's language. */
    String when(long ms, long now) {
        if (sameDay(ms, now)) return hm(ms);
        if (sameDay(ms, now + 86400000L)) return str("tomorrow", "Tomorrow") + " " + hm(ms);
        return new SimpleDateFormat("en".equals(lang) ? "EEE d MMM" : "EEE d. MMM", locale()).format(new Date(ms)) + " " + hm(ms);
    }

    static String join(String a, String b) {
        if (a == null || a.isEmpty()) return b == null ? "" : b;
        if (b == null || b.isEmpty()) return a;
        return a + " · " + b;
    }

    static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Opens the app on one view of the page ("day", "menu", …). */
    static PendingIntent openApp(Context c, String view) {
        Intent i = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(MainActivity.HOME + "#|" + view))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 10 + Math.abs(view.hashCode() % 1000), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** "Esmaspäev 7. dets" in the page's language. */
    static String dayName(long ms, Locale l) {
        String s = new SimpleDateFormat("EEEE d. MMM", l).format(new Date(ms));
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(l) + s.substring(1);
    }

    /** Next local midnight (+1 min), so "tomorrow" turns into "today" on the widgets. */
    static long nextMidnight(long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.add(Calendar.DAY_OF_MONTH, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 1);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }
}
