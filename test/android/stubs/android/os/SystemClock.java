package android.os;
// Test stand-in: a fixed "time since boot", so the tests can read back what a Chronometer counts down to.
public final class SystemClock { public static final long BOOT = 1_000_000_000L; public static long elapsedRealtime() { return BOOT; } }
