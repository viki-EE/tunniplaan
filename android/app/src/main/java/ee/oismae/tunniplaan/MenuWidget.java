package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

/** Home-screen widget: today's school lunch (main dish, vegetarian option, sides, kcal). Tap → Söökla. */
public class MenuWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c);
        if (Menu.stale(c)) {
            final PendingResult pr = goAsync();
            Menu.refresh(c, () -> {
                updateAll(c);
                pr.finish();
            });
        }
    }

    static boolean any(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m == null ? null : m.getAppWidgetIds(new ComponentName(c, MenuWidget.class));
        return ids != null && ids.length > 0;
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, MenuWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews build(Context c) {
        Schedule s = Schedule.load(c);
        long now = System.currentTimeMillis();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_menu);
        v.setOnClickPendingIntent(R.id.mroot, Schedule.openApp(c, "menu"));
        Menu.Day d = Menu.pick(Menu.load(c), s.lang, now, s.alg);
        String lunch = s.str("lunch", c.getString(R.string.lunch));
        if (d == null) {
            // e.g. Friday evening: next week's menu isn't out yet. Say which day it is about, quietly.
            long day = Menu.nextSchoolDay(now);
            String when = Schedule.sameDay(day, now) ? s.str("today", c.getString(R.string.today))
                    : Schedule.sameDay(day, now + 86_400_000L) ? s.str("tomorrow", c.getString(R.string.tomorrow))
                    : Schedule.dayName(day, s.locale());
            v.setTextViewText(R.id.mhead, lunch + " · " + when);
            v.setTextViewText(R.id.mkcal, "");
            v.setTextViewText(R.id.mmain, s.str("nomenu", c.getString(R.string.no_menu)));
            v.setTextViewTextSize(R.id.mmain, TypedValue.COMPLEX_UNIT_SP, 15);
            v.setTextColor(R.id.mmain, 0xFF9AA3B1);
            for (int id : new int[]{R.id.malg, R.id.minfo, R.id.mveg, R.id.msides}) v.setViewVisibility(id, View.GONE);
            return v;
        }
        String when = Schedule.sameDay(d.date, now) ? s.str("today", c.getString(R.string.today))
                : Schedule.sameDay(d.date, now + 86_400_000L) ? s.str("tomorrow", c.getString(R.string.tomorrow))
                : Schedule.dayName(d.date, s.locale());
        v.setTextViewText(R.id.mhead, lunch + " · " + when);
        v.setTextViewText(R.id.mkcal, d.kcal > 0 ? d.kcal + " kcal" : "");
        v.setTextViewText(R.id.mmain, d.main.isEmpty() ? d.veg : d.main);
        // "Contains {a}" from the page, in its language; the main dish is the one this is about.
        show(v, R.id.malg, d.warn.isEmpty() ? "" : s.str("has", "Contains {a}").replace("{a}", d.warn));
        show(v, R.id.minfo, d.info);
        show(v, R.id.mveg, d.veg.isEmpty() || d.main.isEmpty() ? "" : s.str("veg", "Vegetarian") + ": " + d.veg);
        show(v, R.id.msides, d.sides);
        return v;
    }

    private static void show(RemoteViews v, int id, String text) {
        v.setViewVisibility(id, text.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(id, text);
    }
}
