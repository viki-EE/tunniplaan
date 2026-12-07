package ee.oismae.tunniplaan;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/**
 * What the system says about an update the app installed (Updater.install): done (the new version is already
 * running), failed (the download goes; next check tries again), or it wants the user's OK, shown right away when
 * the app is on screen, otherwise as a notification.
 */
public class UpdateReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE), code = i.getIntExtra("code", 0);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @SuppressWarnings("deprecation") Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm == null) return;
            confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (MainActivity.onScreen) {
                try { c.startActivity(confirm); return; } catch (RuntimeException ignored) { /* fall back to the notification */ }
            }
            Updater.notifyReady(c, confirm, code);
        } else if (st != PackageInstaller.STATUS_SUCCESS) {
            Updater.apk(c, code).delete();
            Schedule.prefs(c).edit().putInt("updWaiting", 0).apply();
        }
    }
}
