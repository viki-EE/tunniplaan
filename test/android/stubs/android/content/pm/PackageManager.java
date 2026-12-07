package android.content.pm;
public abstract class PackageManager { public static final int PERMISSION_GRANTED=0; public abstract PackageInfo getPackageInfo(String p,int f) throws NameNotFoundException;
 public PackageInfo getPackageArchiveInfo(String path, int f) { return null; } public PackageInstaller getPackageInstaller() { return null; }
 public static class NameNotFoundException extends Exception {} }
