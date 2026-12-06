package android.widget;
// Test stand-in: remembers what the widget code put on screen, so the tests can read it back.
public class RemoteViews {
  public final java.util.Map<Integer, String> text = new java.util.HashMap<>();
  public final java.util.Map<Integer, Integer> vis = new java.util.HashMap<>();
  public final int layout;
  public RemoteViews(String p, int l) { layout = l; }
  public final java.util.Map<android.util.SizeF, RemoteViews> sizes = new java.util.HashMap<>();
  public RemoteViews(java.util.Map<android.util.SizeF, RemoteViews> m) { layout = 0; sizes.putAll(m); }
  public void setTextViewText(int id, CharSequence t) { text.put(id, t == null ? null : t.toString()); }
  public void setViewVisibility(int id, int v) { vis.put(id, v); }
  public void setOnClickPendingIntent(int id, android.app.PendingIntent p) {}
  public void setInt(int id, String m, int v) {}
  public void setTextColor(int id, int c) {}
  public void setTextViewTextSize(int id, int u, float s) {}
  public final java.util.Map<Integer, Long> chrono = new java.util.HashMap<>(); public final java.util.Set<Integer> down = new java.util.HashSet<>();
  public void setChronometer(int id, long base, String format, boolean started) { if (started) chrono.put(id, base); else chrono.remove(id); }
  public void setChronometerCountDown(int id, boolean d) { if (d) down.add(id); else down.remove(id); }
  public String get(int id) { return vis.getOrDefault(id, 0) == 8 ? null : text.get(id); }
}
