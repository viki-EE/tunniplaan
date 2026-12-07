package android.content.pm;
/** Stand-in: records what the app does, so test/android/ContractTest.java can check the self-update. */
public class PackageInstaller {
    public static final String EXTRA_STATUS = "android.content.pm.extra.STATUS";
    public static final int STATUS_PENDING_USER_ACTION = -1, STATUS_SUCCESS = 0, STATUS_FAILURE = 1;
    public static java.util.List<String> log = new java.util.ArrayList<>();
    public static java.io.ByteArrayOutputStream written = new java.io.ByteArrayOutputStream();
    public static class SessionParams {
        public static final int MODE_FULL_INSTALL = 1, USER_ACTION_NOT_REQUIRED = 2;
        public SessionParams(int mode) { log.add("params " + mode); }
        public void setAppPackageName(String p) { log.add("package " + p); }
        public void setSize(long s) { log.add("size " + s); }
        public void setRequireUserAction(int a) { log.add("userAction " + a); }
    }
    public static class Session implements java.io.Closeable {
        public java.io.OutputStream openWrite(String name, long off, long len) { log.add("write " + name + " " + len); written.reset(); return written; }
        public void fsync(java.io.OutputStream o) { log.add("fsync"); }
        public void commit(android.content.IntentSender s) { log.add("commit " + (s != null)); }
        public void abandon() { log.add("abandon"); }
        public void close() { log.add("close"); }
    }
    public int createSession(SessionParams p) { log.add("create"); return 42; }
    public Session openSession(int id) { log.add("open " + id); return new Session(); }
}
