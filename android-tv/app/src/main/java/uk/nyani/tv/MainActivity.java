package uk.nyani.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * Обёртка Nya Anime для Android TV: полноэкранный WebView с ТВ-версией сайта (/tv).
 * Весь интерфейс и управление пультом живут на сайте; приложение только
 * передаёт странице кнопку «Назад», показывает видео во весь экран и не даёт уйти на чужие сайты.
 */
public class MainActivity extends Activity {
    private static final String SITE = BuildConfig.SITE_URL;
    private static final String HOME = SITE + "/tv";
    private static final String SITE_HOST = Uri.parse(SITE).getHost();
    /** Сколько экран не гаснет без нажатий на пульте (длинный фильм без пауз — около трёх часов). */
    private static final long KEEP_AWAKE_MS = 3 * 60 * 60 * 1000L;

    /**
     * «Назад» пульта не доходит до страницы сам: WebView отдаёт его приложению.
     * Передаём странице то же событие, что шлют пульты в браузере (key = GoBack).
     * Страница отменяет событие (preventDefault), если обработала его: закрыла окно, вернулась на экран назад.
     */
    private static final String BACK_JS =
        "(function(){var t=document.activeElement||document.body;" +
        "var o={key:'GoBack',code:'GoBack',bubbles:true,cancelable:true};" +
        "var e=new KeyboardEvent('keydown',o);t.dispatchEvent(e);" +
        "t.dispatchEvent(new KeyboardEvent('keyup',o));return e.defaultPrevented;})()";

    private FrameLayout root;
    private WebView web;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private boolean backPending;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable sleepAllowed = () -> getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF17141F);
        web = new WebView(this);
        web.setBackgroundColor(0xFF17141F);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // крупный системный шрифт ломал бы раскладку: ТВ-версия сама масштабируется под экран
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setUserAgentString(s.getUserAgentString() + " NyaTV/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true); // плееру во фрейме нужны свои cookie

        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
        web.requestFocus();
        stayAwake();
    }

    // ── «Назад» ────────────────────────────────────────────────────────────

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (backPending) return;
        backPending = true;
        web.evaluateJavascript(BACK_JS, handled -> {
            backPending = false;
            if ("true".equals(handled)) return;
            if (fullscreenView != null) { hideFullscreen(); return; }
            // ТВ-главная — последний экран: дальше только выход. Иначе — назад по истории.
            if (!atHome() && web.canGoBack()) { web.goBack(); return; }
            finish();
        });
    }

    private boolean atHome() {
        String url = web.getUrl();
        if (url == null) return true;
        Uri u = Uri.parse(url);
        String path = u.getPath() == null ? "" : u.getPath();
        return isSite(u) && (path.equals("/tv") || path.equals("/tv/"));
    }

    // ── Экран не гаснет, пока смотрят ─────────────────────────────────────

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) stayAwake();
        return super.dispatchKeyEvent(event);
    }

    private void stayAwake() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        handler.removeCallbacks(sleepAllowed);
        handler.postDelayed(sleepAllowed, KEEP_AWAKE_MS);
    }

    // ── Видео во весь экран ───────────────────────────────────────────────

    private void hideFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        web.setVisibility(View.VISIBLE);
        if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
        web.requestFocus();
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
            fullscreenView = view;
            fullscreenCallback = callback;
            root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            web.setVisibility(View.GONE);
            view.requestFocus();
        }

        @Override
        public void onHideCustomView() {
            hideFullscreen();
        }

        /** Без серой заглушки с треугольником, пока видео не началось. */
        @Override
        public Bitmap getDefaultVideoPoster() {
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }
    }

    // ── Только наш сайт ───────────────────────────────────────────────────

    private static boolean isSite(Uri u) {
        String scheme = u.getScheme(), host = u.getHost();
        return "https".equals(scheme) && host != null && (host.equals(SITE_HOST) || host.equals("www." + SITE_HOST));
    }

    /** true — переход забрали: чужие ссылки открываются снаружи (если на ТВ есть браузер), но не внутри приложения. */
    private boolean leaveSite(Uri u) {
        if (isSite(u) || "about".equals(u.getScheme())) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(MainActivity.this, R.string.external_link, Toast.LENGTH_LONG).show();
        }
        return true;
    }

    private void showOffline() {
        String html = "<!doctype html><html lang=ru><meta charset=utf-8>" +
            "<meta name=viewport content='width=device-width,initial-scale=1'>" +
            "<body style='margin:0;height:100vh;display:grid;place-items:center;background:#17141f;color:#f4eff6;font:400 3vw system-ui,sans-serif;text-align:center'>" +
            "<div><p style='font-weight:700;font-size:4vw;margin:0 0 1vw'>Нет связи с Nya Anime</p>" +
            "<p style='margin:0 0 3vw;opacity:.75'>Проверь интернет на телевизоре и попробуй ещё раз.</p>" +
            "<button autofocus onclick=\"location.href='" + HOME + "'\" style='font:inherit;font-weight:700;padding:1.2vw 3vw;border:0;border-radius:99px;background:#ff5a6e;color:#fff'>Повторить</button>" +
            "</div><script>document.querySelector('button').focus()</script>";
        web.loadDataWithBaseURL("about:blank", html, "text/html", "utf-8", null);
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return request.isForMainFrame() && leaveSite(request.getUrl());
        }

        @SuppressWarnings("deprecation")
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return leaveSite(Uri.parse(url));
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showOffline();
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onReceivedError(WebView view, int code, String description, String failingUrl) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) showOffline();
        }
    }

    // ── Жизненный цикл ────────────────────────────────────────────────────

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
        stayAwake();
    }

    @Override
    protected void onPause() {
        web.onPause();
        web.pauseTimers();
        handler.removeCallbacks(sleepAllowed);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}
