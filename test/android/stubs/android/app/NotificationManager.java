package android.app;
public class NotificationManager { public static final int IMPORTANCE_DEFAULT=3; public static java.util.List<Integer> posted = new java.util.ArrayList<>();
 public void createNotificationChannel(NotificationChannel c){} public void notify(int id, Notification n){ posted.add(id); } }
