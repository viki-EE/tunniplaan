package android.app; public class WallpaperManager { public static final int FLAG_SYSTEM = 1, FLAG_LOCK = 2;
 public static WallpaperManager getInstance(android.content.Context c){return new WallpaperManager();} public boolean isWallpaperSupported(){return true;} public boolean isSetWallpaperAllowed(){return true;}
 public int setStream(java.io.InputStream in, android.graphics.Rect crop, boolean backup, int which) throws java.io.IOException {return 1;} }
