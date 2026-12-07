package ee.oismae.tunniplaan;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;

/**
 * The canteen menu (data/menu.json on the site). The page hands it over when it loads it, and the
 * widget fetches it itself every few hours, so the menu widget works without opening the app.
 */
final class Menu {
    static final String URL = MainActivity.HOME + "data/menu.json";
    static final long MAX_AGE = 3 * 3600_000L;
    /** Served every day, so not worth the widget's space (matched on the Estonian name). */
    static final java.util.regex.Pattern BORING = java.util.regex.Pattern.compile("(?i)leib|leiva|sepik|^piim|salatikaste|seemnesegu|\\btee$|vesi$|mahlajook");

    /** One day's lunch, ready to show. */
    static final class Day {
        long date;
        String main = "", info = "", veg = "", sides = "";
        /** The user's allergens in the main dish, as words (e.g. "laktoos, gluteen"). */
        String warn = "";
        int kcal;
    }

    static JSONObject load(Context c) {
        try {
            String raw = Schedule.prefs(c).getString("menu", null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    static void save(Context c, String json) {
        try {
            JSONObject j = new JSONObject(json);
            if (j.optJSONArray("weeks") == null) return;
            Schedule.prefs(c).edit().putString("menu", json).putLong("menuAt", System.currentTimeMillis()).apply();
        } catch (Exception ignored) {
        }
    }

    static boolean stale(Context c) {
        return System.currentTimeMillis() - Schedule.prefs(c).getLong("menuAt", 0) > MAX_AGE;
    }

    /** Downloads menu.json on a background thread, then runs done (on that thread). */
    static void refresh(Context c, Runnable done) {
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
                        save(app, new String(out.toByteArray(), StandardCharsets.UTF_8));
                    }
                }
            } catch (Exception ignored) {
                // offline: keep the cached menu
            } finally {
                if (h != null) h.disconnect();
                if (done != null) done.run();
            }
        }).start();
    }

    static String iso(Calendar d) {
        return String.format(Locale.ROOT, "%04d-%02d-%02d", d.get(Calendar.YEAR), d.get(Calendar.MONTH) + 1, d.get(Calendar.DAY_OF_MONTH));
    }

    /** Text of a dish in the page's language (translations are in dish.tr.{en,ru,uk}). */
    static String text(JSONObject dish, String key, String lang) {
        JSONObject tr = dish.optJSONObject("tr");
        JSONObject l = tr == null || "et".equals(lang) ? null : tr.optJSONObject(lang);
        String v = l == null ? "" : l.optString(key, "");
        return v.isEmpty() ? dish.optString(key, "") : v;
    }

    /** Which of the user's allergens the dish has, named from the menu's legend (translated if possible). */
    static String warn(JSONObject week, JSONObject dish, String lang, java.util.Set<String> alg) {
        JSONArray tags = dish.optJSONArray("tags");
        if (tags == null || alg == null || alg.isEmpty()) return "";
        JSONObject lg = week.optJSONObject("legend"), tr = week.optJSONObject("tr");
        JSONObject tl = tr == null || "et".equals(lang) ? null : tr.optJSONObject(lang);
        JSONObject lg2 = tl == null ? null : tl.optJSONObject("legend");
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < tags.length(); i++) {
            String c = tags.optString(i, "");
            if (!alg.contains(c)) continue;
            String n = lg2 != null && lg2.has(c) ? lg2.optString(c) : lg != null && lg.has(c) ? lg.optString(c) : c;
            if (b.length() > 0) b.append(", ");
            b.append(n);
        }
        return b.toString();
    }

    /** The day the widget is about: today until 15:00 on a weekday, else the next weekday (noon). */
    static long nextSchoolDay(long now) {
        Calendar d = Calendar.getInstance();
        d.setTimeInMillis(now);
        boolean afterLunch = d.get(Calendar.HOUR_OF_DAY) >= 15;
        for (int k = 0; k < 8; k++, d.add(Calendar.DAY_OF_MONTH, 1)) {
            int wd = (d.get(Calendar.DAY_OF_WEEK) + 5) % 7;
            if (wd > 4 || (k == 0 && afterLunch)) continue;
            d.set(Calendar.HOUR_OF_DAY, 12);
            d.set(Calendar.MINUTE, 0);
            return d.getTimeInMillis();
        }
        return now;
    }

    /** Today's lunch until 15:00, then the next school day's. Null if the menu doesn't have it. */
    static Day pick(JSONObject menu, String lang, long now) {
        return pick(menu, lang, now, java.util.Collections.<String>emptySet());
    }

    static Day pick(JSONObject menu, String lang, long now, java.util.Set<String> alg) {
        if (menu == null) return null;
        JSONArray weeks = menu.optJSONArray("weeks");
        if (weeks == null) return null;
        Calendar d = Calendar.getInstance();
        d.setTimeInMillis(now);
        boolean afterLunch = d.get(Calendar.HOUR_OF_DAY) >= 15;
        for (int k = 0; k < 14; k++, d.add(Calendar.DAY_OF_MONTH, 1)) {
            int wd = (d.get(Calendar.DAY_OF_WEEK) + 5) % 7; // Mon = 0
            if (wd > 4 || (k == 0 && afterLunch)) continue;
            String day = iso(d);
            for (int i = 0; i < weeks.length(); i++) {
                JSONObject w = weeks.optJSONObject(i);
                if (w == null || !"lunch".equals(w.optString("kind", "")) || day.compareTo(w.optString("from", "9")) < 0 || day.compareTo(w.optString("to", "0")) > 0) continue;
                JSONArray days = w.optJSONArray("days");
                JSONArray items = days == null ? null : days.optJSONArray(wd);
                if (items == null || items.length() == 0 || items.optJSONObject(0) == null) continue;
                Day out = new Day();
                Calendar c0 = (Calendar) d.clone();
                c0.set(Calendar.HOUR_OF_DAY, 12);
                out.date = c0.getTimeInMillis();
                JSONArray kc = w.optJSONArray("kcal");
                out.kcal = kc == null ? 0 : kc.optInt(wd, 0);
                StringBuilder sides = new StringBuilder();
                for (int j = 0; j < items.length(); j++) {
                    JSONObject x = items.optJSONObject(j);
                    if (x == null) continue;
                    String name = text(x, "name", lang);
                    // the vegetarian dish is the alternative marked T; other alternatives (older menus) aren't shown as one
                    if (x.optBoolean("alt")) { if (out.veg.isEmpty() && hasTag(x, "T")) out.veg = name; }
                    else if (out.main.isEmpty()) { out.main = name; out.info = text(x, "info", lang); out.warn = warn(w, x, lang, alg); }
                    else if (!BORING.matcher(x.optString("name", "")).find()) { if (sides.length() > 0) sides.append(" · "); sides.append(name); }
                }
                out.sides = sides.toString();
                return out.main.isEmpty() && out.veg.isEmpty() ? null : out;
            }
        }
        return null;
    }
    private static boolean hasTag(JSONObject x, String tag) {
        JSONArray t = x.optJSONArray("tags");
        if (t != null) for (int i = 0; i < t.length(); i++) if (tag.equals(t.optString(i))) return true;
        return false;
    }
}
