package android.content;
public abstract class Context { public static final int MODE_PRIVATE=0; public static final String ALARM_SERVICE="alarm", NOTIFICATION_SERVICE="notification", CONNECTIVITY_SERVICE="connectivity", PRINT_SERVICE="print";
 public abstract String getPackageName(); public abstract String getString(int id); public abstract SharedPreferences getSharedPreferences(String n,int m);
 public abstract Object getSystemService(String n); public abstract Context getApplicationContext(); public abstract void startActivity(Intent i);
 public abstract android.content.pm.PackageManager getPackageManager(); public abstract int checkSelfPermission(String p); public android.content.res.Resources getResources(){return null;} public java.io.File getCacheDir(){return null;} }