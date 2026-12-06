package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.util.SizeF;
import android.widget.RemoteViews;

import java.util.HashMap;
import java.util.Map;

/** Small widget (2×1 down to 1×1; lock screen, cover screen): where to go — the room of the lesson that's on now
 *  or comes next, big, with its subject and time. Highlighted while the lesson is on. Tap → the day. */
public class NextWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = views(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, NextWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = views(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /** A room is short ("306", "001 → 031"); a parallel block's rooms ("Tüdrukud 126A · Poisid 001") are not. */
    static boolean roomFirst(Schedule.Item it) {
        return !it.r.isEmpty() && it.r.length() <= 11;
    }

    /** Android 12+: the launcher picks the layout by the widget's size — the small one for a 1×1 tile or a low 2×1. */
    static RemoteViews views(Context c) {
        if (Build.VERSION.SDK_INT < 31) return build(c, R.layout.widget_next);
        Map<SizeF, RemoteViews> m = new HashMap<>();
        m.put(new SizeF(1f, 1f), build(c, R.layout.widget_next_small));
        m.put(new SizeF(100f, 72f), build(c, R.layout.widget_next));
        return new RemoteViews(m);
    }

    static RemoteViews build(Context c) {
        return build(c, R.layout.widget_next);
    }

    static RemoteViews build(Context c, int layout) {
        Schedule d = Schedule.load(c);
        long now = Schedule.now();
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        boolean small = layout != R.layout.widget_next;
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
        // the small one has no label line: its time goes with the subject ("Keemia · kuni 10:30", "Keemia · 10:45")
        String time = cur != null ? d.str("until", "until") + " " + Schedule.hm(cur.e) : Schedule.sameDay(it.s, now) ? Schedule.hm(it.s) : d.when(it.s, now);
        v.setTextViewText(R.id.nsub, small ? Schedule.join(room ? it.t : it.r, time) : room ? it.t : it.r);
        return v;
    }

    private static void style(RemoteViews v, boolean live) {
        v.setInt(R.id.nroot, "setBackgroundResource", live ? R.drawable.widget_bg_now : R.drawable.widget_bg);
        v.setTextColor(R.id.nlbl, live ? 0xB31A1D23 : 0xFF9AA3B1);
        v.setTextColor(R.id.nbig, live ? 0xFF1A1D23 : 0xFFFFFFFF);
        v.setTextColor(R.id.nsub, live ? 0xCC1A1D23 : 0xCCE8EBF0);
    }
}
