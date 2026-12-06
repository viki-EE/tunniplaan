package ee.oismae.tunniplaan;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.util.SizeF;
import android.widget.RemoteViews;

import java.util.HashMap;
import java.util.Map;

/** Small widget (2×1 down to 1×1; lock screen, cover screen): the next bell. During a lesson it counts down to its
 *  end, in a break (or before school) to the next lesson today; the count ticks by itself (a Chronometer), so the
 *  widget is only redrawn at the bells. After the last lesson: when the next school day starts. Tap → the day. */
public class BellWidget extends AppWidgetProvider {
    /** Further away than this, the time is shown instead of a count. */
    static final long MAX = 3 * 3_600_000L;

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = views(c);
        for (int id : ids) mgr.updateAppWidget(id, v);
        AlarmReceiver.scheduleNext(c);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, BellWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = views(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /** The moment the widget counts down to (0: none today), for the widget and the tests. */
    static long target(Schedule d, long now) {
        Schedule.Item cur = d.current(now);
        if (cur != null) return cur.e;
        Schedule.Item nx = d.nextAfter(now);
        return nx != null && Schedule.sameDay(nx.s, now) ? nx.s : 0;
    }

    /** Android 12+: the launcher picks the layout by the widget's size — the small one for a 1×1 tile or a low 2×1. */
    static RemoteViews views(Context c) {
        if (Build.VERSION.SDK_INT < 31) return build(c, R.layout.widget_bell);
        Map<SizeF, RemoteViews> m = new HashMap<>();
        m.put(new SizeF(1f, 1f), build(c, R.layout.widget_bell_small));
        m.put(new SizeF(100f, 72f), build(c, R.layout.widget_bell));
        return new RemoteViews(m);
    }

    static RemoteViews build(Context c) {
        return build(c, R.layout.widget_bell);
    }

    static RemoteViews build(Context c, int layout) {
        Schedule d = Schedule.load(c);
        long now = Schedule.now();
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        boolean small = layout != R.layout.widget_bell;
        v.setOnClickPendingIntent(R.id.broot, Schedule.openApp(c, "day"));
        Schedule.Item cur = d.name.isEmpty() ? null : d.current(now);
        Schedule.Item nx = d.name.isEmpty() ? null : d.nextAfter(cur != null ? cur.e - 1 : now);
        long at = d.name.isEmpty() ? 0 : target(d, now);
        boolean live = cur != null;
        v.setInt(R.id.broot, "setBackgroundResource", live ? R.drawable.widget_bg_now : R.drawable.widget_bg);
        v.setTextColor(R.id.blbl, live ? 0xB31A1D23 : 0xFF9AA3B1);
        v.setTextColor(R.id.btimer, live ? 0xFF1A1D23 : 0xFFFFFFFF);
        v.setTextColor(R.id.btime, live ? 0xFF1A1D23 : 0xFFFFFFFF);
        v.setTextColor(R.id.bsub, live ? 0xCC1A1D23 : 0xCCE8EBF0);

        if (at == 0) { // nothing more today: when the next school day starts
            v.setTextViewText(R.id.blbl, d.name.isEmpty() ? c.getString(R.string.app_name) : d.str("none", "No more lessons"));
            showTime(v, nx != null ? d.when(nx.s, now) : "—");
            v.setTextViewText(R.id.bsub, d.name.isEmpty() ? c.getString(R.string.pick) : nx != null ? nx.t : "");
            return v;
        }
        boolean started = false; // has a lesson today ended already? Then it's "the next lesson", else "the first"
        for (Schedule.Item it : d.items) if (Schedule.sameDay(it.s, now) && it.s < now) { started = true; break; }
        v.setTextViewText(R.id.blbl, live ? d.str("bell_end", c.getString(R.string.bell_end))
                : started ? d.str("bell_next", c.getString(R.string.bell_next)) : d.str("bell_first", c.getString(R.string.bell_first)));
        if (at - now <= MAX) {
            v.setViewVisibility(R.id.btimer, View.VISIBLE);
            v.setViewVisibility(R.id.btime, View.GONE);
            v.setChronometer(R.id.btimer, SystemClock.elapsedRealtime() + (at - now), null, true);
            v.setChronometerCountDown(R.id.btimer, true);
        } else showTime(v, Schedule.hm(at));
        // what comes after the bell: the next lesson (with its time while this one is on), and its room
        Schedule.Item then = live ? nx : d.nextAfter(now);
        v.setTextViewText(R.id.bsub, then == null || !Schedule.sameDay(then.s, now) ? ""
                : (live ? Schedule.hm(then.s) + " " : "") + (small ? then.t : Schedule.join(then.t, then.r)));
        return v;
    }

    private static void showTime(RemoteViews v, String s) {
        v.setViewVisibility(R.id.btimer, View.GONE);
        v.setViewVisibility(R.id.btime, View.VISIBLE);
        v.setTextViewText(R.id.btime, s);
    }
}
