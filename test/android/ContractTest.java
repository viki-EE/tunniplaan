package ee.oismae.tunniplaan;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/**
 * The page ↔ app contract, run on a plain JVM (test/android.test.js builds the inputs with the real page):
 * the app stores what the page sends (appPayload(), the menu JSON), then the widgets are drawn at many moments
 * of a school week and must show what the page shows at that moment — current/next lesson, the day's lessons,
 * today's lunch (with the allergen warning), the countdown — plus the change alerts and the evening summary.
 */
public class ContractTest {
    static final Map<String, Object> M = new HashMap<>();
    static final SharedPreferences prefs = new SharedPreferences() {
        public String getString(String k, String d) { Object o = M.get(k); return o == null ? d : (String) o; }
        public long getLong(String k, long d) { Object o = M.get(k); return o == null ? d : (Long) o; }
        public int getInt(String k, int d) { Object o = M.get(k); return o == null ? d : (Integer) o; }
        public boolean getBoolean(String k, boolean d) { Object o = M.get(k); return o == null ? d : (Boolean) o; }
        public Editor edit() {
            return new Editor() {
                public Editor putString(String k, String v) { M.put(k, v); return this; }
                public Editor putLong(String k, long v) { M.put(k, v); return this; }
                public Editor putInt(String k, int v) { M.put(k, v); return this; }
                public Editor putBoolean(String k, boolean v) { M.put(k, v); return this; }
                public void apply() {}
            };
        }
    };
    static final Context ctx = new Context() {
        public String getPackageName() { return "ee.oismae.tunniplaan"; }
        public String getString(int id) { return "@" + id; }
        public SharedPreferences getSharedPreferences(String n, int m) { return prefs; }
        public Object getSystemService(String n) { return null; }
        public Context getApplicationContext() { return this; }
        public void startActivity(Intent i) {}
        public android.content.pm.PackageManager getPackageManager() { return null; }
        public int checkSelfPermission(String p) { return 0; }
    };

    static int checks = 0;
    static final List<String> fails = new ArrayList<>();
    static void ok(boolean c, String m) { checks++; if (!c && fails.size() < 40) fails.add(m); }
    static String hm(long ms) { return Schedule.hm(ms); }

    public static void main(String[] args) throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Tallinn"));
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(args[0], "cases.json")), StandardCharsets.UTF_8));
        for (int ci = 0; ci < cases.length(); ci++) {
            JSONObject k = cases.optJSONObject(ci);
            String name = k.optString("name");
            M.clear();
            M.put("sched", k.optString("payload"));
            if (k.optString("menu", "").length() > 0) Menu.save(ctx, k.optString("menu"));
            Schedule d = Schedule.load(ctx);
            ok(!d.name.isEmpty() && d.items.size() == k.optInt("items", -1), name + ": items " + d.items.size() + " vs " + k.optInt("items", -1));

            // now / next widget
            JSONArray probes = k.optJSONArray("probes");
            for (int i = 0; probes != null && i < probes.length(); i++) {
                JSONObject p = probes.optJSONObject(i);
                Schedule.fakeNow = p.optLong("at");
                RemoteViews v = LessonWidget.build(ctx);
                String title = v.get(R.id.nowtitle), lbl = v.get(R.id.nowlbl), then = v.get(R.id.nexttitle);
                String at = p.optString("t");
                if (p.optBoolean("live")) {
                    ok(p.optString("title").equals(title) && lbl.startsWith(Schedule.load(ctx).str("now", "Now")), name + " " + at + ": now \"" + title + "\" (" + lbl + "), page \"" + p.optString("title") + "\"");
                } else if (p.optString("title").length() > 0) {
                    ok(p.optString("title").equals(title) && !lbl.startsWith(d.str("now", "Now")), name + " " + at + ": next \"" + title + "\" (" + lbl + "), page \"" + p.optString("title") + "\"");
                } else {
                    // nothing more today on the page (night, after school, weekend, a day off): no widget says "now", and no bell counts down
                    RemoteViews nv0 = NextWidget.build(ctx), bv0 = BellWidget.build(ctx);
                    String nl0 = nv0.get(R.id.nlbl);
                    ok((lbl == null || !lbl.startsWith(d.str("now", "Now"))) && (nl0 == null || !nl0.startsWith(d.str("now", "Now"))),
                            name + " " + at + ": a widget says now (\"" + lbl + "\" / \"" + nl0 + "\") while the page has nothing on");
                    ok(bv0.vis.getOrDefault(R.id.btimer, 0) == 8, name + " " + at + ": the bell counts down while the page has nothing more today");
                    continue;
                }
                // small "where next" widget: the same lesson, its room big (or the subject when the rooms are long)
                RemoteViews nv = NextWidget.build(ctx);
                String nlbl = nv.get(R.id.nlbl), nbig = nv.get(R.id.nbig), nsub = nv.get(R.id.nsub);
                ok((p.optString("title").equals(nbig) || p.optString("title").equals(nsub)) && nlbl.startsWith(p.optBoolean("live") ? d.str("now", "Now") : Schedule.cap(d.str("next", "Next"), d)),
                        name + " " + at + ": next widget \"" + nbig + "\" / \"" + nsub + "\" (" + nlbl + "), page \"" + p.optString("title") + "\"");
                // its smallest layout (a 1×1 / cover screen tile) shows the same lesson, and both sizes are offered
                RemoteViews ns = NextWidget.build(ctx, R.layout.widget_next_small);
                ok((p.optString("title").equals(ns.get(R.id.nbig)) || (ns.get(R.id.nsub) != null && ns.get(R.id.nsub).startsWith(p.optString("title")))) && NextWidget.views(ctx).sizes.size() == 2,
                        name + " " + at + ": small next widget \"" + ns.get(R.id.nbig) + "\" / \"" + ns.get(R.id.nsub) + "\", page \"" + p.optString("title") + "\"");
                // bell widget: counts down to the end of the lesson that's on, or to the next lesson today
                RemoteViews bv = BellWidget.build(ctx);
                long want = p.optBoolean("live") ? p.optLong("endAt") : p.optLong("nextAt");
                Long base = bv.chrono.get(R.id.btimer);
                if (want > 0 && want - p.optLong("at") <= BellWidget.MAX) {
                    long got = base == null ? 0 : p.optLong("at") + (base - android.os.SystemClock.BOOT);
                    // (parallel groups ending at different times: the page names one group's end, the widget the whole block's)
                    ok(base != null && bv.down.contains(R.id.btimer) && (got == want || (p.optBoolean("live") && got == p.optLong("cendAt"))) && bv.vis.getOrDefault(R.id.btimer, 0) == 0, name + " " + at + ": bell counts down to " + (base == null ? "nothing" : hm(got)) + ", page " + hm(want));
                    ok(bv.get(R.id.blbl) != null && !bv.get(R.id.blbl).isEmpty() && !bv.get(R.id.blbl).contains("null"), name + " " + at + ": bell label \"" + bv.get(R.id.blbl) + "\"");
                    RemoteViews bs = BellWidget.build(ctx, R.layout.widget_bell_small);
                    ok(base.equals(bs.chrono.get(R.id.btimer)) && BellWidget.views(ctx).sizes.size() == 2, name + " " + at + ": the small bell widget counts down to another time");
                } else if (want == 0) ok(bv.vis.getOrDefault(R.id.btimer, 0) == 8 && bv.get(R.id.btime) != null, name + " " + at + ": bell counts down with nothing left today");
                String pt = p.optString("then", "");
                // (the page can name another group's lesson in the same parallel block as "next"; the widget names the block after it)
                if (pt.length() > 0 && !pt.equals(p.optString("title"))) ok(then != null && then.startsWith(pt), name + " " + at + ": then \"" + then + "\", page \"" + pt + "\"");
            }
            // whole-day widget
            JSONArray days = k.optJSONArray("days");
            for (int i = 0; days != null && i < days.length(); i++) {
                JSONObject p = days.optJSONObject(i);
                Schedule.fakeNow = p.optLong("at");
                RemoteViews v = DayWidget.build(ctx);
                ok(p.optString("span").equals(v.get(R.id.dspan)), name + " " + p.optString("t") + ": day " + v.get(R.id.dspan) + ", page " + p.optString("span"));
                int shown = 0; for (int r : DayWidget.ROW) if (v.vis.getOrDefault(r, 8) == 0) shown++;
                ok(shown == Math.min(p.optInt("n"), DayWidget.ROW.length), name + " " + p.optString("t") + ": " + shown + " rows, page has " + p.optInt("n") + " lessons");
                ok(p.optString("first").equals(v.get(R.id.d0n)), name + " " + p.optString("t") + ": first row \"" + v.get(R.id.d0n) + "\", page \"" + p.optString("first") + "\"");
            }
            // lunch widget
            JSONArray menu = k.optJSONArray("menuProbes");
            for (int i = 0; menu != null && i < menu.length(); i++) {
                JSONObject p = menu.optJSONObject(i);
                Schedule.fakeNow = p.optLong("at");
                RemoteViews v = MenuWidget.build(ctx);
                String main = v.get(R.id.mmain), warn = v.get(R.id.malg);
                ok(p.optString("main").equals(main), name + " " + p.optString("t") + ": lunch \"" + main + "\", page \"" + p.optString("main") + "\"");
                String w = p.optString("warn", "");
                ok(w.isEmpty() ? warn == null || warn.isEmpty() : w.equals(warn), name + " " + p.optString("t") + ": allergen warning \"" + warn + "\", page \"" + w + "\"");
            }
            // countdown widget
            JSONArray cd = k.optJSONArray("cdProbes");
            for (int i = 0; cd != null && i < cd.length(); i++) {
                JSONObject p = cd.optJSONObject(i);
                Schedule.fakeNow = p.optLong("at");
                RemoteViews v = CountdownWidget.build(ctx);
                ok(p.optString("title").equals(v.get(R.id.c1t)) && p.optString("n").equals(v.get(R.id.c1n)), name + " " + p.optString("t") + ": countdown " + v.get(R.id.c1n) + " \"" + v.get(R.id.c1t) + "\", page " + p.optString("n") + " \"" + p.optString("title") + "\"");
            }
            // evening summary: due exactly once, at 19:00 the day before
            if (d.evening && !d.eve.isEmpty()) {
                Schedule.Note n = d.eve.get(0);
                AlarmReceiver.eveningDue(ctx, d, n.at - 60_000);
                ok(!M.containsKey("lastEvening") || (Long) M.get("lastEvening") != n.at, name + ": evening summary shown early");
                AlarmReceiver.eveningDue(ctx, d, n.at + 1000);
                ok(M.containsKey("lastEvening") && (Long) M.get("lastEvening") == n.at, name + ": evening summary not shown at 19:00");
                ok(n.title.length() > 0 && !n.title.contains("undefined") && !n.text.contains("undefined"), name + ": evening text " + n.title + " | " + n.text);
            }
            // change alerts: the lines for this class/teacher/room
            JSONObject ch = k.optJSONObject("changes");
            if (ch != null) {
                JSONArray list = new JSONArray(ch.optString("json"));
                JSONObject last = list.optJSONObject(list.length() - 1);
                List<String> lines = new ArrayList<>();
                Changes.collect(last.optJSONArray("added"), "+ ", d, lines);
                Changes.collect(last.optJSONArray("removed"), "− ", d, lines);
                ok(lines.size() == ch.optInt("n"), name + ": " + lines.size() + " change lines, expected " + ch.optInt("n") + " " + lines);
                for (String l : lines) ok(!l.contains("null") && l.matches("^[+−] \\S+ \\d{1,2}:\\d\\d .+"), name + ": change line \"" + l + "\"");
                // the first check only stores a baseline, the next one with something new alerts
                Changes.handle(ctx, list);
                ok(M.get("chgSeen") != null, name + ": baseline stored");
            }
        }
        if (!fails.isEmpty()) {
            System.out.println("FAIL android contract: " + fails.size() + " of " + checks + " checks\n  " + String.join("\n  ", fails));
            System.exit(1);
        }
        System.out.println("PASS android contract: " + cases.length() + " page payloads replayed in the widgets, " + checks + " checks");
    }
}
