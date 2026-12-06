package ee.oismae.tunniplaan;

import android.content.Context;

/** Refreshes every kind of home-screen widget. */
final class Widgets {
    private Widgets() {
    }

    static void updateAll(Context c) {
        LessonWidget.updateAll(c);
        DayWidget.updateAll(c);
        MenuWidget.updateAll(c);
        CountdownWidget.updateAll(c);
        NextWidget.updateAll(c);
        BellWidget.updateAll(c);
    }
}
