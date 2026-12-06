package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;

/** Small widget (2×1 down to 1×1; lock screen, cover screen): where to go — the room of the lesson that's on now
 *  or comes next, big, with its subject and time. Highlighted while the lesson is on. Tap → the day. */
public class NextWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, NextWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /** A room is short ("306", "001 → 031"); a parallel block's rooms ("Tüdrukud 126A · Poisid 001") are not. */
    static boolean roomFirst(Schedule.Item it) {
        return !it.r.isEmpty() && it.r.length() <= 11;
    }

    static RemoteViews build(Context c) {
        Schedule d = Schedule.load(c);
        long now = Schedule.now();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_next);
        v.setOnClickPendingIntent(R.id.nroot, Schedule.openApp(c, "day"));
        Schedule.Item cur = d.name.isEmpty() ? null : d.current(now), it = cur != null ? cur : d.name.isEmpty() ? null : d.nextAfter(now);
        style(v, cur != null);
        if (it == null) {
            v.setTextViewText(R.id.nlbl, d.name.isEmpty() ? c.getString(R.string.app_name) : d.name);
            v.setTextViewText(R.id.nbig, "—");
            v.setTextViewText(R.id.nsub, d.name.isEmpty() ? c.getString(R.string.pick) : d.str("none", "No more lessons"));
            return v;
        }
        v.setTextViewText(R.id.nlbl, cur != null
                ? Schedule.cap(d.str("now", "Now"), d) + " · " + d.str("until", "until") + " " + Schedule.hm(cur.e)
                : Schedule.cap(d.str("next", "Next"), d) + " · " + d.when(it.s, now));
        boolean room = roomFirst(it);
        v.setTextViewText(R.id.nbig, room ? it.r : it.t);
        v.setTextViewText(R.id.nsub, room ? it.t : it.r);
        return v;
    }

    private static void style(RemoteViews v, boolean live) {
        v.setInt(R.id.nroot, "setBackgroundResource", live ? R.drawable.widget_bg_now : R.drawable.widget_bg);
        v.setTextColor(R.id.nlbl, live ? 0xB31A1D23 : 0xFF9AA3B1);
        v.setTextColor(R.id.nbig, live ? 0xFF1A1D23 : 0xFFFFFFFF);
        v.setTextColor(R.id.nsub, live ? 0xCC1A1D23 : 0xCCE8EBF0);
    }
}
