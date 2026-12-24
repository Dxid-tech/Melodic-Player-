package app.melodic.player;

import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private final Handler keepAliveHandler = new Handler(Looper.getMainLooper());
    private final Runnable resumeWebViewTask = this::applyWebViewResume;
    private volatile boolean isActivityInForeground = true;
    private final Runnable autoHandoffTask = this::triggerAutoHandoffIfNeeded;
    private int cachedSafeTopDp = -1;
    private int cachedSafeBottomDp = -1;
    private int cachedSafeLeftDp = -1;
    private int cachedSafeRightDp = -1;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MelodicAudioPlugin.class);
        super.onCreate(savedInstanceState);

        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.parseColor("#070708"));

        WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        View rootContent = findViewById(android.R.id.content);
        if (rootContent != null) {
            rootContent.setBackgroundColor(Color.parseColor("#070708"));
            ViewCompat.setOnApplyWindowInsetsListener(rootContent, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                float density = Math.max(1f, view.getResources().getDisplayMetrics().density);
                cachedSafeTopDp = Math.max(0, Math.round(bars.top / density));
                cachedSafeBottomDp = Math.max(0, Math.round(bars.bottom / density));
                cachedSafeLeftDp = Math.max(0, Math.round(bars.left / density));
                cachedSafeRightDp = Math.max(0, Math.round(bars.right / density));
                int imeExtra = Math.max(0, ime.bottom - bars.bottom);
                view.setPadding(0, 0, 0, imeExtra);
                injectSafeAreaInsetsToWebView();
                return windowInsets;
            });
            ViewCompat.requestApplyInsets(rootContent);
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(Color.parseColor("#070708"));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setTextZoom(100);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                settings.setOffscreenPreRaster(true);
            }
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            injectSafeAreaInsetsToWebView();
            keepAliveHandler.postDelayed(this::injectSafeAreaInsetsToWebView, 400L);
            keepAliveHandler.postDelayed(this::injectSafeAreaInsetsToWebView, 1200L);
        }

        // Prevent pressing Back at app root from finishing MainActivity and killing active playback
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge != null ? bridge.getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                if (MediaPlaybackService.isPlaybackActive) {
                    moveTaskToBack(true);
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });

        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        isActivityInForeground = false;
        MelodicAudioPlugin.emitAppBackground();
        keepWebAudioAliveIfPlaying();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) {
            keepWebAudioAliveIfPlaying();
        }
    }

    @Override
    public void onPause() {
        isActivityInForeground = false;
        // Re-assert foreground service BEFORE BridgeActivity.onPause() pauses the WebView renderer
        if (MediaPlaybackService.isPlaybackActive && !MediaPlaybackService.userPaused) {
            try {
                Intent keepAliveIntent = new Intent(this, MediaPlaybackService.class);
                keepAliveIntent.setAction(MediaPlaybackService.ACTION_KEEP_ALIVE);
                ContextCompat.startForegroundService(this, keepAliveIntent);
            } catch (Exception ignored) {}
        }
        MelodicAudioPlugin.emitAppBackground();
        super.onPause();
        keepWebAudioAliveIfPlaying();
    }

    @Override
    public void onStop() {
        isActivityInForeground = false;
        super.onStop();
        keepWebAudioAliveIfPlaying();
        triggerAutoHandoffIfNeeded();
    }

    @Override
    public void onResume() {
        isActivityInForeground = true;
        keepAliveHandler.removeCallbacks(resumeWebViewTask);
        keepAliveHandler.removeCallbacks(autoHandoffTask);
        super.onResume();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.onResume();
            webView.resumeTimers();
            injectSafeAreaInsetsToWebView();
        }
        View rootContent = findViewById(android.R.id.content);
        if (rootContent != null) {
            ViewCompat.requestApplyInsets(rootContent);
        }
        if (MediaPlaybackService.isPlaybackActive && !MediaPlaybackService.userPaused) {
            try {
                Intent keepAliveIntent = new Intent(this, MediaPlaybackService.class);
                keepAliveIntent.setAction(MediaPlaybackService.ACTION_KEEP_ALIVE);
                ContextCompat.startForegroundService(this, keepAliveIntent);
            } catch (Exception ignored) {
                // Best-effort foreground service re-assertion
            }
        }
        MelodicAudioPlugin.emitAppResume();
        keepAliveHandler.postDelayed(MelodicAudioPlugin::emitAppResume, 250L);
        keepAliveHandler.postDelayed(this::injectSafeAreaInsetsToWebView, 300L);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        MelodicAudioPlugin.emitAppResume();
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String candidate = extractIncomingMediaUrl(intent);
        if (candidate == null || candidate.isEmpty()) return;
        MelodicAudioPlugin.setPendingLaunchUrl(candidate);
        MelodicAudioPlugin.emitIncomingUrl(candidate);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final WebView webView = this.bridge.getWebView();
            final String safeJsArg = JSONObject.quote(candidate);
            webView.post(() -> {
                try {
                    String js = "try{if(window.__melodicHandleIncomingUrl){window.__melodicHandleIncomingUrl("
                            + safeJsArg
                            + ");}}catch(_){}";
                    webView.evaluateJavascript(js, null);
                } catch (Exception ignored) {}
            });
        }
    }

    private static String extractIncomingMediaUrl(Intent intent) {
        if (intent == null) return null;
        String action = intent.getAction();
        String raw = null;
        if (Intent.ACTION_VIEW.equals(action) && intent.getDataString() != null) {
            raw = intent.getDataString().trim();
        } else if (Intent.ACTION_SEND.equals(action)) {
            String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (shared != null) {
                Matcher m = Pattern.compile("https?://[^\\s<>\"']+", Pattern.CASE_INSENSITIVE).matcher(shared);
                if (m.find()) {
                    raw = m.group().trim();
                } else if (shared.trim().toLowerCase(Locale.ROOT).startsWith("melodic://")) {
                    raw = shared.trim();
                }
            }
        }
        if (raw == null || raw.isEmpty() || raw.length() > 2048) return null;
        if ("app.melodic.player://oauth-done".equalsIgnoreCase(raw) || raw.toLowerCase(Locale.ROOT).startsWith("app.melodic.player://oauth-done")) {
            return null;
        }
        try {
            Uri uri = Uri.parse(raw);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
            if ("melodic".equals(scheme)) {
                return raw;
            }
            if ("http".equals(scheme) || "https".equals(scheme)) {
                String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
                if (
                    host.equals("music.youtube.com") ||
                    host.equals("www.youtube.com") ||
                    host.equals("youtube.com") ||
                    host.equals("m.youtube.com") ||
                    host.equals("youtu.be") ||
                    host.equals("open.spotify.com") ||
                    host.equals("soundcloud.com") ||
                    host.endsWith(".soundcloud.com")
                ) {
                    return raw;
                }
            }
        } catch (Exception ignored) {
            return null;
        }
        return null;
    }

    private void injectSafeAreaInsetsToWebView() {
        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }
        if (cachedSafeTopDp < 0 && cachedSafeBottomDp < 0 && cachedSafeLeftDp < 0 && cachedSafeRightDp < 0) {
            return;
        }
        final int top = Math.max(0, cachedSafeTopDp);
        final int bottom = Math.max(0, cachedSafeBottomDp);
        final int left = Math.max(0, cachedSafeLeftDp);
        final int right = Math.max(0, cachedSafeRightDp);
        WebView webView = this.bridge.getWebView();
        webView.post(() -> {
            try {
                String js = "var r=document.documentElement.style;"
                        + "r.setProperty('--safe-top','" + top + "px');"
                        + "r.setProperty('--safe-bottom','" + bottom + "px');"
                        + "r.setProperty('--safe-left','" + left + "px');"
                        + "r.setProperty('--safe-right','" + right + "px');";
                webView.evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // Best-effort CSS inset sync
            }
        });
    }

    @Override
    public void onDestroy() {
        keepAliveHandler.removeCallbacksAndMessages(null);
        // If we are being destroyed (e.g. task removed / system reclaim) while playing, hand off natively
        if (MediaPlaybackService.isPlaybackActive && !MediaPlaybackService.userPaused && !MediaPlaybackService.isNativePlayerActive() && MediaPlaybackService.hasCacheableNativeSource()) {
            try {
                Intent handoffIntent = new Intent(this, MediaPlaybackService.class);
                handoffIntent.setAction(MediaPlaybackService.ACTION_AUTO_HANDOFF);
                ContextCompat.startForegroundService(this, handoffIntent);
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    private void triggerAutoHandoffIfNeeded() {
        if (isActivityInForeground) return;
        if (!MediaPlaybackService.isPlaybackActive || MediaPlaybackService.userPaused) return;
        if (MediaPlaybackService.isNativePlayerActive()) return;
        if (!MediaPlaybackService.hasCacheableNativeSource()) return;

        try {
            Intent handoffIntent = new Intent(this, MediaPlaybackService.class);
            handoffIntent.setAction(MediaPlaybackService.ACTION_AUTO_HANDOFF);
            ContextCompat.startForegroundService(this, handoffIntent);
        } catch (Exception ignored) {
            // Best-effort native background handoff
        }
    }

    private void applyWebViewResume() {
        if (!MediaPlaybackService.isPlaybackActive || MediaPlaybackService.userPaused || MediaPlaybackService.isNativePlayerActive() || this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }
        WebView webView = this.bridge.getWebView();
        webView.onResume();
        webView.resumeTimers();
    }

    private void keepWebAudioAliveIfPlaying() {
        if (!MediaPlaybackService.isPlaybackActive || MediaPlaybackService.userPaused) {
            keepAliveHandler.removeCallbacks(resumeWebViewTask);
            keepAliveHandler.removeCallbacks(autoHandoffTask);
            return;
        }

        // Re-assert foreground service priority during background transition
        try {
            Intent keepAliveIntent = new Intent(this, MediaPlaybackService.class);
            keepAliveIntent.setAction(MediaPlaybackService.ACTION_KEEP_ALIVE);
            ContextCompat.startForegroundService(this, keepAliveIntent);
        } catch (Exception ignored) {
            // Best-effort foreground reinforcement
        }

        // Schedule native MediaPlayer fallback shortly after leaving in case WebView paused before JS responded
        if (!MediaPlaybackService.isNativePlayerActive() && MediaPlaybackService.hasCacheableNativeSource()) {
            keepAliveHandler.removeCallbacks(autoHandoffTask);
            keepAliveHandler.postDelayed(autoHandoffTask, 180L);
        }

        if (!MediaPlaybackService.isNativePlayerActive()) {
            applyWebViewResume();
            keepAliveHandler.removeCallbacks(resumeWebViewTask);
            keepAliveHandler.postDelayed(resumeWebViewTask, 120L);
            keepAliveHandler.postDelayed(resumeWebViewTask, 450L);
            keepAliveHandler.postDelayed(resumeWebViewTask, 1200L);
        }
    }
}
