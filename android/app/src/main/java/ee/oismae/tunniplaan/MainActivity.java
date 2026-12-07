package ee.oismae.tunniplaan;

import android.Manifest;
import android.app.Activity;
import android.app.WallpaperManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;

/** A full-screen WebView around the live site, plus a small bridge for the widget, reminders and sharing. */
public class MainActivity extends Activity {
    static volatile boolean onScreen; // UpdateReceiver: show the system's install prompt at once
    static final String HOST = "viki-ee.github.io";
    static final String HOME = "https://" + HOST + "/tunniplaan/";

    private WebView web;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Start in the page's last colours (light or dark, saved by setBars) so there is no flash while it loads.
        SharedPreferences p = Schedule.prefs(this);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = p.getInt("barColor", night ? 0xFF15181E : 0xFFF3F5F8);
        applyBars(bg, p.getBoolean("barLight", !night));
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(bg);
        web = new WebView(this);
        web.setBackgroundColor(bg);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // Android 15 draws apps edge-to-edge: keep the page clear of the status bar, nav bar and keyboard.
        root.setOnApplyWindowInsetsListener((v, ins) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else {
                l = ins.getSystemWindowInsetLeft(); t = ins.getSystemWindowInsetTop();
                r = ins.getSystemWindowInsetRight(); b = ins.getSystemWindowInsetBottom();
            }
            v.setPadding(l, t, r, b);
            return ins;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Offline: show the copy the WebView already has instead of an error page.
        s.setCacheMode(online() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " TunniplaanApp/" + version());
        web.addJavascriptInterface(new Bridge(), "TunniplaanApp");
        web.setWebChromeClient(new WebChromeClient());
        // Calendar files and other downloads open in the app that handles them.
        web.setDownloadListener((url, ua, disposition, mime, length) -> openExternal(Uri.parse(url)));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (isOwn(u)) return false;
                openExternal(u);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                // No cached copy either: try the cache once more, then show the offline screen.
                if (view.getSettings().getCacheMode() != WebSettings.LOAD_CACHE_ONLY) {
                    view.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ONLY);
                    view.loadUrl(req.getUrl().toString());
                } else {
                    view.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
                    showOffline();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // Back to normal loading once something is on screen (the page refreshes its data itself).
                if (online()) view.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
            }
        });

        if (saved != null && web.restoreState(saved) != null) {
            // restored
        } else {
            web.loadUrl(startUrl(getIntent()));
        }
        AlarmReceiver.scheduleNext(this);
        Widgets.updateAll(this);
        if (Menu.stale(this)) Menu.refresh(this, () -> MenuWidget.updateAll(getApplicationContext()));
        if (Changes.due(this)) Changes.check(this, null);
    }

    private String startUrl(Intent i) {
        Uri u = i == null ? null : i.getData();
        return u != null && isOwn(u) ? u.toString() : HOME;
    }

    static boolean isOwn(Uri u) {
        if (u == null) return false;
        String path = u.getPath() == null ? "" : u.getPath();
        return "https".equals(u.getScheme()) && HOST.equalsIgnoreCase(u.getHost()) && path.startsWith("/tunniplaan");
    }

    private void openExternal(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    private boolean online() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
            return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    /** Same look as the site: ink on paper, light or dark like the page was last time. */
    private void showOffline() {
        boolean light = Schedule.prefs(this).getBoolean("barLight", false);
        String bg = light ? "#f3f5f8" : "#15181e", fg = light ? "#1a1d23" : "#e8ebf0", mute = light ? "#5d6573" : "#9aa3b1";
        String html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<body style='margin:0;background:" + bg + ";color:" + fg + ";font:16px/1.5 system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center'>"
                + "<div style='padding:28px;max-width:320px'>"
                + "<svg width='40' height='40' viewBox='0 0 24 24' fill='none' stroke='" + mute + "' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>"
                + "<path d='M2 8.8a15 15 0 0 1 4.2-2.7M10.6 5.1A15 15 0 0 1 22 8.8M5 12.6a10 10 0 0 1 3.4-2.1M15.6 10.6A10 10 0 0 1 19 12.6M8.5 16.1a5 5 0 0 1 7 0M12 20h.01M3 3l18 18'/></svg>"
                + "<h2 style='margin:14px 0 6px;font-size:20px;font-weight:600'>" + getString(R.string.offline_title) + "</h2>"
                + "<p style='margin:0;color:" + mute + "'>" + getString(R.string.offline_text) + "</p>"
                + "<button onclick=\"location.href='" + HOME + "'\" style='margin-top:20px;height:44px;padding:0 22px;border-radius:10px;border:0;"
                + "background:" + fg + ";color:" + bg + ";font:600 15px system-ui,sans-serif'>" + getString(R.string.retry) + "</button></div></body>";
        web.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", HOME);
    }

    private void applyBars(int c, boolean lightBg) {
        getWindow().getDecorView().setBackgroundColor(c); // edge-to-edge (Android 15): shows behind the bars
        getWindow().setStatusBarColor(c);
        getWindow().setNavigationBarColor(c);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController ctl = getWindow().getInsetsController();
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (ctl != null) ctl.setSystemBarsAppearance(lightBg ? mask : 0, mask);
        } else {
            View d = getWindow().getDecorView();
            int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            d.setSystemUiVisibility(lightBg ? d.getSystemUiVisibility() | f : d.getSystemUiVisibility() & ~f);
        }
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "1";
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(window.appBack && window.appBack()) ? '1' : '0'", v -> {
            if ("\"1\"".equals(v)) return;
            if (web.canGoBack()) web.goBack();
            else finish();
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri u = intent.getData();
        if (u != null && isOwn(u)) web.loadUrl(u.toString());
    }

    @Override
    protected void onResume() {
        super.onResume();
        onScreen = true;
        web.onResume();
        Updater.onOpen(this); // a newer version on GitHub Releases installs itself
        web.evaluateJavascript("window.appResume && window.appResume()", null);
    }

    @Override
    protected void onPause() {
        onScreen = false;
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** The WebView's print adapter; when the print dialog is done the page goes back to the view it was on. */
    final class BackWhenDone extends PrintDocumentAdapter {
        private final PrintDocumentAdapter inner;

        BackWhenDone(PrintDocumentAdapter inner) {
            this.inner = inner;
        }

        @Override
        public void onStart() {
            inner.onStart();
        }

        @Override
        public void onLayout(PrintAttributes oldAttrs, PrintAttributes newAttrs, CancellationSignal cancel, LayoutResultCallback cb, Bundle extras) {
            inner.onLayout(oldAttrs, newAttrs, cancel, cb, extras);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor dest, CancellationSignal cancel, WriteResultCallback cb) {
            inner.onWrite(pages, dest, cancel, cb);
        }

        @Override
        public void onFinish() {
            inner.onFinish();
            if (web != null) web.evaluateJavascript("window.outBack && outBack()", null);
        }
    }

    /** Called from the page as window.TunniplaanApp.* */
    final class Bridge {
        @JavascriptInterface
        public void setSchedule(String json) {
            Schedule.prefs(MainActivity.this).edit().putString("sched", json).apply();
            AlarmReceiver.scheduleNext(MainActivity.this);
            Widgets.updateAll(MainActivity.this);
        }

        @JavascriptInterface
        public void setMenu(String json) {
            Menu.save(MainActivity.this, json);
            MenuWidget.updateAll(MainActivity.this);
        }

        @JavascriptInterface
        public void setReminders(boolean on) {
            if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7));
            }
        }

        /** The page's theme: status/navigation bar colour and dark or light bar icons. */
        @JavascriptInterface
        public void setBars(String color, boolean lightBg) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(color);
                    applyBars(c, lightBg);
                    if (web != null) web.setBackgroundColor(c);
                    Schedule.prefs(MainActivity.this).edit().putInt("barColor", c).putBoolean("barLight", lightBg).apply();
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void share(String title, String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, title));
                } catch (ActivityNotFoundException ignored) {
                }
            });
        }

        /** A PNG of the day or week (base64 from the page's canvas): kept in the cache, handed to the share sheet. */
        @JavascriptInterface
        public void shareImage(String base64, String name, String title) {
            try {
                byte[] png = Base64.decode(base64, Base64.DEFAULT);
                File dir = ShareProvider.dir(MainActivity.this);
                if (!dir.isDirectory() && !dir.mkdirs()) return;
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete(); // only the latest image is kept
                String safe = String.valueOf(name).replaceAll("[^A-Za-z0-9._-]", "-");
                if (!safe.endsWith(".png")) safe += ".png";
                try (FileOutputStream out = new FileOutputStream(new File(dir, safe))) {
                    out.write(png);
                }
                Uri uri = ShareProvider.uriFor(MainActivity.this, safe);
                runOnUiThread(() -> {
                    Intent send = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
                            .putExtra(Intent.EXTRA_SUBJECT, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    send.setClipData(ClipData.newRawUri(title, uri)); // carries the read grant through the chooser
                    try {
                        startActivity(Intent.createChooser(send, title));
                    } catch (ActivityNotFoundException ignored) {
                    }
                });
            } catch (Exception ignored) {
            }
        }

        /** The phone wallpaper the page drew (this screen's size, PNG as base64) as the lock screen wallpaper only.
         *  Runs off the UI thread; the page hears back through outWallDone(true/false). */
        @JavascriptInterface
        public void setWallpaper(String base64) {
            new Thread(() -> {
                boolean ok = false;
                try {
                    byte[] png = Base64.decode(base64, Base64.DEFAULT);
                    WallpaperManager wm = WallpaperManager.getInstance(MainActivity.this);
                    if (wm.isWallpaperSupported() && wm.isSetWallpaperAllowed()) {
                        try (ByteArrayInputStream in = new ByteArrayInputStream(png)) {
                            ok = wm.setStream(in, null, true, WallpaperManager.FLAG_LOCK) != 0;
                        }
                    }
                } catch (Exception ignored) {
                }
                final boolean done = ok;
                runOnUiThread(() -> {
                    if (web != null) web.evaluateJavascript("window.outWallDone && outWallDone(" + done + ")", null);
                });
            }).start();
        }

        /** Android's print dialog for the page as laid out for print (the drawn sheet, or the day or week itself). */
        @JavascriptInterface
        public void print(String title, boolean landscape) {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (pm == null || web == null) return;
                PrintAttributes.MediaSize a4 = landscape ? PrintAttributes.MediaSize.ISO_A4.asLandscape() : PrintAttributes.MediaSize.ISO_A4.asPortrait();
                pm.print(title, new BackWhenDone(web.createPrintDocumentAdapter(title)), new PrintAttributes.Builder().setMediaSize(a4).build());
            });
        }

        /** The phone's font size setting (1.0 = default); the page uses it as the starting interface size. */
        @JavascriptInterface
        public float fontScale() {
            return getResources().getConfiguration().fontScale;
        }

        @JavascriptInterface
        public String version() {
            return MainActivity.this.version();
        }
    }
}
