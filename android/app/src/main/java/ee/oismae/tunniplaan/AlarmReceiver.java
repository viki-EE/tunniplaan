package ee.oismae.tunniplaan;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import java.util.List;

/**
 * One alarm at a time: fires at the next lesson start/end, reminder time or midnight (to refresh the widgets),
 * then schedules the following one. Also re-arms itself after a reboot or app update.
 */
public class AlarmReceiver extends BroadcastReceiver {
    static final String ACTION_TICK = "ee.oismae.tunniplaan.TICK";
    static final String CHANNEL = "lessons", CH_DAY = "summary", CH_CHG = "changes";

    @Override
    public void onReceive(Context c, Intent intent) {
        Schedule d = Schedule.load(c);
        long now = System.currentTimeMillis();
        if (d.reminders) notifyDue(c, d, now);
        if (d.evening) eveningDue(c, d, now);
        Widgets.updateAll(c);
        scheduleNext(c);
        boolean menu = Menu.stale(c) && MenuWidget.any(c), chg = Changes.due(c), upd = Updater.due(c);
        if (menu || chg || upd) {
            final PendingResult pr = goAsync();
            final int[] left = {(menu ? 1 : 0) + (chg ? 1 : 0) + (upd ? 1 : 0)};
            Runnable done = () -> { synchronized (left) { if (--left[0] == 0) { MenuWidget.updateAll(c); pr.finish(); } } };
            if (menu) Menu.refresh(c, done);
            if (chg) Changes.check(c, done);
            if (upd) Updater.check(c, done); // a newer version on GitHub Releases installs itself
        }
    }

    static void scheduleNext(Context c) {
        Schedule d = Schedule.load(c);
        long now = System.currentTimeMillis(), next = Schedule.nextMidnight(now);
        if (d.evening) for (Schedule.Note n : d.eve) if (n.at > now + 1000) next = Math.min(next, n.at);
        for (Schedule.Item it : d.items) {
            if (d.reminders) {
                long r = it.s - d.minutes * 60_000L;
                if (r > now + 1000) next = Math.min(next, r);
            }
            if (it.s > now) next = Math.min(next, it.s);
            if (it.e > now) next = Math.min(next, it.e);
            for (long g : it.gaps) if (g > now) next = Math.min(next, g); // breaks inside a block: the bell widget switches
        }
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(c, AlarmReceiver.class).setAction(ACTION_TICK);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        // Exact, so reminders and the widget switch at the right minute even in battery saving (Doze).
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next + 500, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next + 500, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next + 500, pi);
        }
    }

    static void notifyDue(Context c, Schedule d, long now) {
        SharedPreferences p = Schedule.prefs(c);
        long last = p.getLong("lastNotified", 0);
        long newest = last;
        for (Schedule.Item it : d.items) {
            long r = it.s - d.minutes * 60_000L;
            if (r <= now + 30_000 && it.s > now - 60_000 && it.s > last) {
                show(c, d, it);
                newest = Math.max(newest, it.s);
            }
        }
        if (newest != last) p.edit().putLong("lastNotified", newest).apply();
    }

    /** The evening summary for the next school day (sent by the page, at 19:00 the day before). */
    static void eveningDue(Context c, Schedule d, long now) {
        SharedPreferences p = Schedule.prefs(c);
        long last = p.getLong("lastEvening", 0), newest = last;
        Schedule.Note show = null;
        for (Schedule.Note n : d.eve) if (n.at <= now + 30_000 && n.at > now - 3 * 3600_000L && n.at > last) { show = n; newest = Math.max(newest, n.at); }
        if (show == null) return;
        p.edit().putLong("lastEvening", newest).apply();
        Notification.Builder b = builder(c, CH_DAY, d.str("eve", c.getString(R.string.channel_day)));
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(show.title).setContentText(show.text)
                .setStyle(new Notification.BigTextStyle().bigText(show.text))
                .setAutoCancel(true).setColor(0xFF2A49C8).setContentIntent(Schedule.openApp(c, "day"));
        post(c, 7001, b);
    }

    /** "Tunniplaani muudatused · 9A" with the changed lessons, one per line. */
    static void showChanges(Context c, Schedule d, List<String> lines) {
        StringBuilder all = new StringBuilder();
        for (int i = 0; i < lines.size() && i < 8; i++) { if (i > 0) all.append('\n'); all.append(lines.get(i)); }
        if (lines.size() > 8) all.append("\n…");
        Notification.Builder b = builder(c, CH_CHG, d.str("chg", c.getString(R.string.channel_chg)));
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(d.str("chg", c.getString(R.string.channel_chg)) + " · " + d.name)
                .setContentText(lines.get(0)).setStyle(new Notification.BigTextStyle().bigText(all.toString()))
                .setAutoCancel(true).setColor(0xFFC63B37).setContentIntent(Schedule.openApp(c, "day"));
        post(c, 7002, b);
    }

    private static Notification.Builder builder(Context c, String channel, String name) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            nm.createNotificationChannel(new NotificationChannel(channel, name, NotificationManager.IMPORTANCE_DEFAULT));
            return new Notification.Builder(c, channel);
        }
        return new Notification.Builder(c);
    }

    private static void post(Context c, int id, Notification.Builder b) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        try {
            nm.notify(id, b.build());
        } catch (SecurityException ignored) {
            // notifications not allowed
        }
    }

    static void show(Context c, Schedule d, Schedule.Item it) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.channel_name), NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = new Notification.Builder(c);
        }
        String room = it.r.isEmpty() ? "" : d.str("room", "Room") + " " + it.r;
        b.setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(it.t + " · " + Schedule.hm(it.s))
                .setContentText(Schedule.join(room, it.x))
                .setWhen(it.s)
                .setShowWhen(true)
                .setAutoCancel(true)
                .setColor(0xFF2A49C8)
                .setContentIntent(Schedule.openApp(c));
        try {
            nm.notify((int) ((it.s / 60_000L) % Integer.MAX_VALUE), b.build());
        } catch (SecurityException ignored) {
            // notifications not allowed
        }
    }
}
