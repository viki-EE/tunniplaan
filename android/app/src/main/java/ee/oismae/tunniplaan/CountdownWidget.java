package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/** Home-screen widget: days until the next break, exam or test (dates sent by the page). Tap → Sündmused. */
public class CountdownWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c); // midnight tick counts the days down
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CountdownWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /** Whole days from today to the date (0 = today). */
    static int daysTo(long at, long now) {
        Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
        a.setTimeInMillis(now);
        b.setTimeInMillis(at);
        for (Calendar x : new Calendar[]{a, b}) { x.set(Calendar.HOUR_OF_DAY, 12); x.set(Calendar.MINUTE, 0); x.set(Calendar.SECOND, 0); x.set(Calendar.MILLISECOND, 0); }
        return (int) Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86_400_000.0);
    }

    static RemoteViews build(Context c) {
        Schedule s = Schedule.load(c);
        long now = System.currentTimeMillis();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_count);
        v.setOnClickPendingIntent(R.id.croot, Schedule.openApp(c, "events"));
        v.setTextViewText(R.id.chead, s.str("cd", c.getString(R.string.widget_cd_name)) + (s.name.isEmpty() ? "" : " · " + s.name));
        List<Schedule.Note> up = new ArrayList<>();
        for (Schedule.Note n : s.countdown) if (daysTo(n.at, now) >= 0) up.add(n);
        if (up.isEmpty()) {
            v.setTextViewText(R.id.c1n, "");
            v.setTextViewText(R.id.c1t, s.name.isEmpty() ? c.getString(R.string.pick) : c.getString(R.string.cd_none));
            v.setTextViewText(R.id.c1d, "");
            v.setViewVisibility(R.id.c2, View.GONE);
            v.setViewVisibility(R.id.c3, View.GONE);
            return v;
        }
        Schedule.Note a = up.get(0);
        int n = daysTo(a.at, now);
        v.setTextViewText(R.id.c1n, n == 0 ? "0" : String.valueOf(n));
        v.setTextViewText(R.id.c1t, a.title);
        v.setTextViewText(R.id.c1d, n == 0 ? s.str("today", c.getString(R.string.today)) : n == 1 ? s.str("tomorrow", c.getString(R.string.tomorrow)) : Schedule.dayName(a.at, s.locale()));
        int[] rows = {R.id.c2, R.id.c3};
        for (int i = 0; i < rows.length; i++) {
            if (i + 1 < up.size()) {
                Schedule.Note b = up.get(i + 1);
                int k = daysTo(b.at, now);
                v.setViewVisibility(rows[i], View.VISIBLE);
                v.setTextViewText(rows[i], k + " " + s.str("dleft", c.getString(R.string.cd_days)) + " · " + b.title);
            } else {
                v.setViewVisibility(rows[i], View.GONE);
            }
        }
        return v;
    }
}
