package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.List;

/** Home-screen widget: the whole school day (today's, or the next one after school), current lesson highlighted. */
public class DayWidget extends AppWidgetProvider {
    static final int[] ROW = {R.id.d0, R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5, R.id.d6, R.id.d7};
    static final int[] TIME = {R.id.d0t, R.id.d1t, R.id.d2t, R.id.d3t, R.id.d4t, R.id.d5t, R.id.d6t, R.id.d7t};
    static final int[] NAME = {R.id.d0n, R.id.d1n, R.id.d2n, R.id.d3n, R.id.d4n, R.id.d5n, R.id.d6n, R.id.d7n};
    static final int[] ROOM = {R.id.d0r, R.id.d1r, R.id.d2r, R.id.d3r, R.id.d4r, R.id.d5r, R.id.d6r, R.id.d7r};

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, DayWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews build(Context c) {
        Schedule s = Schedule.load(c);
        long now = System.currentTimeMillis();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_day);
        v.setOnClickPendingIntent(R.id.droot, Schedule.openApp(c, "day"));

        // the day of the next lesson that hasn't ended yet
        Schedule.Item first = null;
        for (Schedule.Item it : s.items) if (it.e > now) { first = it; break; }
        List<Schedule.Item> day = new ArrayList<>();
        if (first != null) for (Schedule.Item it : s.items) if (Schedule.sameDay(it.s, first.s)) day.add(it);

        if (s.name.isEmpty() || day.isEmpty()) {
            v.setTextViewText(R.id.dhead, s.name.isEmpty() ? c.getString(R.string.app_name) : s.name);
            v.setTextViewText(R.id.dspan, "");
            v.setTextViewText(R.id.dempty, s.name.isEmpty() ? c.getString(R.string.pick) : s.str("none", "—"));
            v.setViewVisibility(R.id.dempty, View.VISIBLE);
            for (int r : ROW) v.setViewVisibility(r, View.GONE);
            v.setViewVisibility(R.id.dmore, View.GONE);
            return v;
        }
        v.setViewVisibility(R.id.dempty, View.GONE);
        String when = Schedule.sameDay(first.s, now) ? s.str("today", c.getString(R.string.today))
                : Schedule.sameDay(first.s, now + 86_400_000L) ? s.str("tomorrow", c.getString(R.string.tomorrow))
                : Schedule.dayName(first.s, s.locale());
        v.setTextViewText(R.id.dhead, s.name + " · " + when);
        v.setTextViewText(R.id.dspan, Schedule.hm(day.get(0).s) + "–" + Schedule.hm(day.get(day.size() - 1).e));

        for (int i = 0; i < ROW.length; i++) {
            if (i >= day.size()) { v.setViewVisibility(ROW[i], View.GONE); continue; }
            Schedule.Item it = day.get(i);
            boolean live = it.s <= now && now < it.e, past = it.e <= now;
            v.setViewVisibility(ROW[i], View.VISIBLE);
            v.setTextViewText(TIME[i], Schedule.hm(it.s));
            v.setTextViewText(NAME[i], it.t);
            v.setTextViewText(ROOM[i], it.r);
            v.setInt(ROW[i], "setBackgroundResource", live ? R.drawable.widget_now : 0);
            v.setTextColor(NAME[i], live ? 0xFF1A1D23 : past ? 0x66E8EBF0 : 0xFFE8EBF0);
            v.setTextColor(TIME[i], live ? 0xFF1A1D23 : past ? 0x556C7583 : 0xFF9AA3B1);
            v.setTextColor(ROOM[i], live ? 0xFF1A1D23 : past ? 0x556C7583 : 0xFFC4CAD6);
        }
        int more = day.size() - ROW.length;
        v.setViewVisibility(R.id.dmore, more > 0 ? View.VISIBLE : View.GONE);
        if (more > 0) v.setTextViewText(R.id.dmore, s.str("more", "+{n}").replace("{n}", String.valueOf(more)));
        return v;
    }
}
