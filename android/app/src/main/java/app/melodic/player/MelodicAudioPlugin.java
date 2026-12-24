package app.melodic.player;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "MelodicAudio",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class MelodicAudioPlugin extends Plugin {

    private static volatile MelodicAudioPlugin instance;
    private static volatile MelodicLoopbackServer sharedLoopbackServer;
    private static volatile PluginCall pendingGoogleAuthCall;
    private static volatile String pendingGoogleAuthNonce;
    private static volatile String pendingLaunchUrl = "";
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ExecutorService executor;

    @Override
    public void load() {
        instance = this;
        MelodicNativeApi.init(getContext().getApplicationContext());
        executor = Executors.newCachedThreadPool();
        if (sharedLoopbackServer == null) {
            sharedLoopbackServer = new MelodicLoopbackServer(getContext().getApplicationContext());
        }
        sharedLoopbackServer.setAuthCallbackListener(MelodicAudioPlugin::onExternalGoogleAuthCallback);
        sharedLoopbackServer.start();
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) {
            instance = null;
        }
        if (pendingGoogleAuthCall != null) {
            PluginCall stale = pendingGoogleAuthCall;
            pendingGoogleAuthCall = null;
            pendingGoogleAuthNonce = null;
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            stale.resolve(ret);
        }
        // Keep the loopback HTTP server alive if music is still playing in the background
        if (!MediaPlaybackService.isPlaybackActive && !MediaPlaybackService.isNativePlayerActive() && sharedLoopbackServer != null) {
            sharedLoopbackServer.stop();
            sharedLoopbackServer = null;
        }
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        super.handleOnDestroy();
    }

    private static volatile long wakeWebViewUntilElapsed = 0L;

    public static void wakeWebViewForTransition(long durationMs) {
        wakeWebViewUntilElapsed = Math.max(
            wakeWebViewUntilElapsed,
            android.os.SystemClock.elapsedRealtime() + Math.max(1500L, durationMs)
        );
        forceResumeWebViewOnUiThread();
    }

    private static void forceResumeWebViewOnUiThread() {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null) return;
        try {
            if (plugin.getBridge() != null && plugin.getBridge().getWebView() != null) {
                final android.webkit.WebView webView = plugin.getBridge().getWebView();
                webView.post(() -> {
                    try {
                        webView.onResume();
                        webView.resumeTimers();
                    } catch (Exception ignored) {}
                });
            }
        } catch (Exception ignored) {}
    }

    public static void emitMediaAction(String action, Double position) {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null) return;
        if (
            "next".equals(action) ||
            "prev".equals(action) ||
            "play".equals(action) ||
            "seek".equals(action) ||
            "reconnect".equals(action)
        ) {
            wakeWebViewForTransition(7000L);
        }
        JSObject data = new JSObject();
        data.put("action", action);
        if (position != null) {
            data.put("position", position);
        }
        plugin.notifyListeners("mediaAction", data);
    }

    public static void emitAppBackground() {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("isPlaybackActive", MediaPlaybackService.isPlaybackActive);
        data.put("userPaused", MediaPlaybackService.userPaused);
        data.put("nativeActive", MediaPlaybackService.isNativePlayerActive());
        plugin.notifyListeners("appBackground", data);
    }

    public static void setPendingLaunchUrl(String url) {
        pendingLaunchUrl = url != null ? url.trim() : "";
    }

    public static void emitIncomingUrl(String url) {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null || url == null || url.trim().isEmpty()) return;
        JSObject data = new JSObject();
        data.put("url", url.trim());
        plugin.notifyListeners("incomingUrl", data);
    }

    public static void emitAppResume() {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null) return;
        wakeWebViewUntilElapsed = 0L;
        JSObject data = new JSObject();
        data.put("isPlaybackActive", MediaPlaybackService.isPlaybackActive);
        data.put("userPaused", MediaPlaybackService.userPaused);
        data.put("nativeActive", MediaPlaybackService.isNativePlayerActive());
        plugin.notifyListeners("appResume", data);

        final PluginCall waitingCall = pendingGoogleAuthCall;
        final String waitingNonce = pendingGoogleAuthNonce;
        if (waitingCall != null && waitingNonce != null) {
            mainHandler.postDelayed(() -> {
                if (pendingGoogleAuthCall == waitingCall && waitingNonce.equals(pendingGoogleAuthNonce)) {
                    pendingGoogleAuthCall = null;
                    pendingGoogleAuthNonce = null;
                    JSObject ret = new JSObject();
                    ret.put("cancelled", true);
                    waitingCall.resolve(ret);
                }
            }, 1800L);
        }
    }

    private static synchronized void onExternalGoogleAuthCallback(String nonce, JSONObject payload) {
        PluginCall call = pendingGoogleAuthCall;
        String activeNonce = pendingGoogleAuthNonce;
        if (call == null || activeNonce == null || !activeNonce.equals(nonce)) {
            return;
        }
        pendingGoogleAuthCall = null;
        pendingGoogleAuthNonce = null;

        JSObject ret = new JSObject();
        if (payload != null) {
            ret.put("ok", payload.optBoolean("ok", false));
            ret.put("cancelled", payload.optBoolean("cancelled", false));
            String err = payload.optString("error", "");
            if (!err.isEmpty()) ret.put("error", err);
            String accessToken = payload.optString("accessToken", "");
            if (!accessToken.isEmpty()) ret.put("accessToken", accessToken);
            String idToken = payload.optString("idToken", "");
            if (!idToken.isEmpty()) ret.put("idToken", idToken);
            String email = payload.optString("email", "");
            if (!email.isEmpty()) ret.put("email", email);
            String name = payload.optString("name", "");
            if (!name.isEmpty()) ret.put("name", name);
            String photoUrl = payload.optString("photoUrl", "");
            if (!photoUrl.isEmpty()) ret.put("photoUrl", photoUrl);
            ret.put("hasYouTubeScope", payload.optBoolean("hasYouTubeScope", false));
        } else {
            ret.put("cancelled", true);
        }
        call.resolve(ret);

        MelodicAudioPlugin plugin = instance;
        if (plugin != null && plugin.getContext() != null) {
            try {
                Intent bringFront = new Intent(plugin.getContext(), MainActivity.class);
                bringFront.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                );
                plugin.getContext().startActivity(bringFront);
            } catch (Exception ignored) {}
        }
    }

    public static void keepWebViewAlive() {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null || !MediaPlaybackService.isPlaybackActive || MediaPlaybackService.userPaused) {
            return;
        }
        boolean inTransitionWake =
            android.os.SystemClock.elapsedRealtime() < wakeWebViewUntilElapsed;
        if (MediaPlaybackService.isNativePlayerActive() && !inTransitionWake) {
            return;
        }
        forceResumeWebViewOnUiThread();
    }

    private String audioPermissionAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "audio" : "storage";
    }

    private boolean hasAudioPermission() {
        return getPermissionState(audioPermissionAlias()) == PermissionState.GRANTED;
    }

    private String ensureLoopbackOrigin() {
        if (sharedLoopbackServer == null) {
            sharedLoopbackServer = new MelodicLoopbackServer(getContext().getApplicationContext());
        }
        return sharedLoopbackServer.getOrigin();
    }

    @PluginMethod
    public void getLocalProxyOrigin(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("origin", ensureLoopbackOrigin());
        call.resolve(ret);
    }

    @PluginMethod
    public void openYouTube(PluginCall call) {
        String videoId = call.getString("videoId", "");
        if (!videoId.matches("^[A-Za-z0-9_-]{11}$")) {
            call.reject("Invalid YouTube video ID");
            return;
        }
        Uri uri = Uri.parse("https://www.youtube.com/watch?v=" + videoId);
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.setPackage("com.google.android.youtube");
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
                call.resolve();
            } catch (ActivityNotFoundException fallbackError) {
                call.reject("No app can open the YouTube link", fallbackError);
            }
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("Missing URL");
            return;
        }
        Uri uri = Uri.parse(rawUrl.trim());
        String scheme = uri.getScheme();
        if (scheme == null || (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme))) {
            call.reject("Unsupported URL scheme");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app can open this link", e);
        }
    }

    @PluginMethod
    public void signInWithGoogleExternal(PluginCall call) {
        if (sharedLoopbackServer == null) {
            sharedLoopbackServer = new MelodicLoopbackServer(getContext().getApplicationContext());
        }
        sharedLoopbackServer.setAuthCallbackListener(MelodicAudioPlugin::onExternalGoogleAuthCallback);
        String localhostOrigin = sharedLoopbackServer.getLocalhostOrigin();
        if (localhostOrigin.isEmpty()) {
            call.reject("Could not start local auth loopback server");
            return;
        }

        if (pendingGoogleAuthCall != null) {
            PluginCall prev = pendingGoogleAuthCall;
            pendingGoogleAuthCall = null;
            pendingGoogleAuthNonce = null;
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            prev.resolve(cancelled);
        }

        boolean includeYt = Boolean.TRUE.equals(call.getBoolean("includeYouTubeScope", false));
        String lang = safeStr(call.getString("lang", "es"));
        if (lang.isEmpty()) lang = "es";
        String nonce = UUID.randomUUID().toString();
        pendingGoogleAuthNonce = nonce;
        pendingGoogleAuthCall = call;

        try {
            String authUrl = localhostOrigin
                + "/auth-bridge?melodic_apk_auth=1"
                + "&nonce=" + URLEncoder.encode(nonce, StandardCharsets.UTF_8.name())
                + "&yt=" + (includeYt ? "1" : "0")
                + "&lang=" + URLEncoder.encode(lang, StandardCharsets.UTF_8.name());
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            android.content.Context launchCtx = getActivity() != null ? getActivity() : getContext();
            launchCtx.startActivity(intent);
        } catch (Exception e) {
            pendingGoogleAuthCall = null;
            pendingGoogleAuthNonce = null;
            call.reject("No browser available for Google sign-in", e);
        }
    }

    @PluginMethod
    public void readClipboardText(PluginCall call) {
        try {
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            String text = "";
            if (cm != null && cm.hasPrimaryClip()) {
                ClipData clip = cm.getPrimaryClip();
                if (clip != null && clip.getItemCount() > 0) {
                    CharSequence cs = clip.getItemAt(0).coerceToText(getContext());
                    if (cs != null) text = cs.toString();
                }
            }
            JSObject ret = new JSObject();
            ret.put("text", text);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("text", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkAudioPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasAudioPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureAudioPermission(PluginCall call) {
        if (hasAudioPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias(audioPermissionAlias(), call, "audioPermsOnlyCallback");
    }

    @PermissionCallback
    private void audioPermsOnlyCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasAudioPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void scanDeviceAudio(PluginCall call) {
        boolean requestIfNeeded = Boolean.TRUE.equals(call.getBoolean("requestPermission", true));
        if (!hasAudioPermission()) {
            if (!requestIfNeeded) {
                JSObject ret = new JSObject();
                ret.put("granted", false);
                ret.put("proxyOrigin", ensureLoopbackOrigin());
                ret.put("tracks", new JSArray());
                call.resolve(ret);
                return;
            }
            requestPermissionForAlias(audioPermissionAlias(), call, "scanAudioPermsCallback");
            return;
        }
        runMediaStoreScanAsync(call);
    }

    @PermissionCallback
    private void scanAudioPermsCallback(PluginCall call) {
        if (!hasAudioPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("proxyOrigin", ensureLoopbackOrigin());
            ret.put("tracks", new JSArray());
            call.resolve(ret);
            return;
        }
        runMediaStoreScanAsync(call);
    }

    private void runMediaStoreScanAsync(PluginCall call) {
        final String origin = ensureLoopbackOrigin();
        ExecutorService exec = executor != null ? executor : Executors.newSingleThreadExecutor();
        exec.execute(() -> {
            JSArray tracks = new JSArray();
            try {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

                boolean hasRelativePath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                String[] projection = hasRelativePath
                    ? new String[] {
                        MediaStore.Audio.Media._ID,
                        MediaStore.Audio.Media.TITLE,
                        MediaStore.Audio.Media.ARTIST,
                        MediaStore.Audio.Media.ALBUM,
                        MediaStore.Audio.Media.DURATION,
                        MediaStore.Audio.Media.MIME_TYPE,
                        MediaStore.Audio.Media.SIZE,
                        MediaStore.Audio.Media.DISPLAY_NAME,
                        MediaStore.Audio.Media.ALBUM_ID,
                        MediaStore.Audio.Media.YEAR,
                        MediaStore.Audio.Media.RELATIVE_PATH,
                        MediaStore.Audio.Media.DATA
                    }
                    : new String[] {
                        MediaStore.Audio.Media._ID,
                        MediaStore.Audio.Media.TITLE,
                        MediaStore.Audio.Media.ARTIST,
                        MediaStore.Audio.Media.ALBUM,
                        MediaStore.Audio.Media.DURATION,
                        MediaStore.Audio.Media.MIME_TYPE,
                        MediaStore.Audio.Media.SIZE,
                        MediaStore.Audio.Media.DISPLAY_NAME,
                        MediaStore.Audio.Media.ALBUM_ID,
                        MediaStore.Audio.Media.YEAR,
                        MediaStore.Audio.Media.DATA
                    };

                String selection = MediaStore.Audio.Media.SIZE + " > 0";

                String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

                try (Cursor cursor = resolver.query(collection, projection, selection, null, sortOrder)) {
                    if (cursor != null) {
                        int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                        int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                        int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                        int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                        int durCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                        int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
                        int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                        int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                        int albumIdCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID);
                        int yearCol = cursor.getColumnIndex(MediaStore.Audio.Media.YEAR);
                        int relCol = hasRelativePath ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH) : -1;
                        int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                        int isMusicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC);

                        while (cursor.moveToNext()) {
                            long id = cursor.getLong(idCol);
                            long durMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                            long size = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                            String fileName = nameCol >= 0 ? safeStr(cursor.getString(nameCol)) : "";
                            String mime = mimeCol >= 0 ? safeStr(cursor.getString(mimeCol)) : "audio/*";
                            int isMusic = isMusicCol >= 0 ? cursor.getInt(isMusicCol) : 1;

                            String lowerName = fileName.toLowerCase(java.util.Locale.ROOT);
                            boolean hasAudioExt = lowerName.matches(".*\\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|weba|wma|webm|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$");
                            boolean hasAudioMime = mime.toLowerCase(java.util.Locale.ROOT).startsWith("audio/") || "application/ogg".equalsIgnoreCase(mime);
                            if (isMusic == 0 && !hasAudioExt && !hasAudioMime) continue;

                            // Skip short UI/notification sounds < 4s unless filesize clearly looks like music
                            if (durMs > 0 && durMs < 4000 && size < 200000) continue;

                            String title = titleCol >= 0 ? safeStr(cursor.getString(titleCol)) : "";
                            if (title.isEmpty() || "<unknown>".equalsIgnoreCase(title)) {
                                title = fileName.replaceFirst("\\.[^.]+$", "");
                            }
                            String artist = artistCol >= 0 ? safeStr(cursor.getString(artistCol)) : "";
                            if ("<unknown>".equalsIgnoreCase(artist)) artist = "";

                            String album = albumCol >= 0 ? safeStr(cursor.getString(albumCol)) : "";
                            if ("<unknown>".equalsIgnoreCase(album)) album = "";

                            long albumId = albumIdCol >= 0 ? cursor.getLong(albumIdCol) : 0L;
                            int year = yearCol >= 0 ? cursor.getInt(yearCol) : 0;

                            String relDir = relCol >= 0 ? safeStr(cursor.getString(relCol)) : "";
                            String dataPath = dataCol >= 0 ? safeStr(cursor.getString(dataCol)) : "";
                            String folder = extractFolderName(relDir, dataPath);
                            String relativePath = !relDir.isEmpty()
                                ? (relDir.endsWith("/") ? relDir + fileName : relDir + "/" + fileName)
                                : (!dataPath.isEmpty() ? dataPath : fileName);

                            String storageUri = "mediastore://" + id;
                            String streamUrl = !origin.isEmpty()
                                ? (origin + "/local-media?id=" + id)
                                : storageUri;
                            String artUrl = !origin.isEmpty()
                                ? (origin + "/local-art?id=" + id + "&albumId=" + albumId)
                                : "";

                            JSObject item = new JSObject();
                            item.put("id", "ms_" + id);
                            item.put("mediaStoreId", id);
                            item.put("title", title.isEmpty() ? ("Audio " + id) : title);
                            item.put("artist", artist);
                            item.put("album", album);
                            item.put("duration", durMs > 0 ? Math.round(durMs / 1000.0) : 0);
                            item.put("mime", mime.isEmpty() ? "audio/*" : mime);
                            item.put("fileSize", size);
                            item.put("fileName", fileName);
                            item.put("folder", folder);
                            item.put("relativePath", relativePath);
                            if (year > 1900) item.put("year", String.valueOf(year));
                            item.put("storageUri", storageUri);
                            item.put("src", streamUrl);
                            if (!artUrl.isEmpty()) item.put("cover", artUrl);
                            tracks.put(item);
                        }
                    }
                }
            } catch (Exception ignored) {
                // Return whatever tracks were scanned cleanly
            }

            JSObject ret = new JSObject();
            ret.put("granted", true);
            ret.put("proxyOrigin", origin);
            ret.put("tracks", tracks);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void apiRequest(PluginCall call) {
        final String path = call.getString("path", "");
        final String method = call.getString("method", "GET");
        final JSObject headersObj = call.getObject("headers", new JSObject());
        final String body = call.getString("body", "");

        if (path == null || !path.startsWith("/api/")) {
            call.reject("Invalid API path");
            return;
        }

        if (getContext() != null) {
            MelodicNativeApi.init(getContext().getApplicationContext());
        }
        ExecutorService exec = executor != null ? executor : Executors.newSingleThreadExecutor();
        exec.execute(() -> {
            JSONObject hdrJson = headersObj != null ? headersObj : new JSONObject();
            MelodicNativeApi.ApiResult result = MelodicNativeApi.handleApiRequest(path, method, hdrJson, body);
            JSObject ret = new JSObject();
            ret.put("status", result.status);
            ret.put("body", result.body);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void updatePlayback(PluginCall call) {
        String title = call.getString("title", "Melodic");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String cover = call.getString("cover", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        boolean userPaused = call.hasOption("userPaused")
            ? Boolean.TRUE.equals(call.getBoolean("userPaused", !isPlaying))
            : !isPlaying;
        double duration = call.getDouble("duration", 0.0);
        double position = call.getDouble("position", 0.0);

        String url = call.hasOption("url") ? safeStr(call.getString("url", "")) : null;
        long mediaStoreId = -1L;
        if (call.hasOption("mediaStoreId")) {
            Double msRaw = call.getDouble("mediaStoreId", -1.0);
            if (msRaw != null && msRaw > 0) mediaStoreId = Math.round(msRaw);
        }
        Double volume = call.hasOption("volume") ? call.getDouble("volume", 0.9) : null;
        Double playbackRate = call.hasOption("playbackRate") ? call.getDouble("playbackRate", 1.0) : null;

        if (!MediaPlaybackService.isNativePlayerActive()) {
            MediaPlaybackService.userPaused = isPlaying ? false : userPaused;
            MediaPlaybackService.isPlaybackActive = isPlaying || !userPaused;
        }
        if (url != null) {
            MediaPlaybackService.cachedSourceUrl = url;
        }
        if (call.hasOption("mediaStoreId")) {
            MediaPlaybackService.cachedMediaStoreId = mediaStoreId;
        }
        if (volume != null && Double.isFinite(volume)) {
            MediaPlaybackService.cachedVolume = (float) Math.max(0.0, Math.min(1.0, volume));
        }
        if (playbackRate != null && Double.isFinite(playbackRate)) {
            MediaPlaybackService.cachedPlaybackRate = (float) Math.max(0.5, Math.min(2.0, playbackRate));
        }
        if (!MediaPlaybackService.isNativePlayerActive()) {
            if (duration > 0) MediaPlaybackService.cachedDurationMs = Math.round(duration * 1000.0);
            if (position >= 0) {
                MediaPlaybackService.cachedPositionMs = Math.round(position * 1000.0);
                MediaPlaybackService.cachedPositionAtElapsed = android.os.SystemClock.elapsedRealtime();
            }
        }

        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE);
        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);
        intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, album);
        intent.putExtra(MediaPlaybackService.EXTRA_COVER, cover);
        intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying);
        intent.putExtra(MediaPlaybackService.EXTRA_USER_PAUSED, userPaused);
        intent.putExtra(MediaPlaybackService.EXTRA_DURATION, duration);
        intent.putExtra(MediaPlaybackService.EXTRA_POSITION, position);
        if (url != null) intent.putExtra(MediaPlaybackService.EXTRA_URL, url);
        if (call.hasOption("mediaStoreId")) intent.putExtra(MediaPlaybackService.EXTRA_MEDIA_STORE_ID, mediaStoreId);
        if (volume != null && Double.isFinite(volume)) intent.putExtra(MediaPlaybackService.EXTRA_VOLUME, volume);
        if (playbackRate != null && Double.isFinite(playbackRate)) intent.putExtra(MediaPlaybackService.EXTRA_PLAYBACK_RATE, playbackRate);

        try {
            if (isPlaying || !userPaused || MediaPlaybackService.isNativePlayerActive()) {
                ContextCompat.startForegroundService(getContext(), intent);
            } else {
                getContext().startService(intent);
            }
        } catch (Exception ignored) {
            // Foreground service may be deferred if app is stopped without playing state
        }
        call.resolve();
    }

    @PluginMethod
    public void setNativeEqualizer(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", MediaPlaybackService.cachedEqEnabled));
        float preamp = call.hasOption("preamp")
            ? (float) Math.max(-12.0, Math.min(12.0, call.getDouble("preamp", 0.0)))
            : MediaPlaybackService.cachedEqPreampDb;
        float[] gains = extractEqGains(call.getArray("gains"));

        MediaPlaybackService.cachedEqEnabled = enabled;
        MediaPlaybackService.cachedEqPreampDb = preamp;
        if (gains != null) {
            MediaPlaybackService.cachedEqGains = gains;
        }

        if (MediaPlaybackService.isNativePlayerActive()) {
            Intent intent = new Intent(getContext(), MediaPlaybackService.class);
            intent.setAction(MediaPlaybackService.ACTION_UPDATE_EQ);
            intent.putExtra(MediaPlaybackService.EXTRA_EQ_ENABLED, enabled);
            intent.putExtra(MediaPlaybackService.EXTRA_EQ_PREAMP, preamp);
            if (gains != null) {
                intent.putExtra(MediaPlaybackService.EXTRA_EQ_GAINS, gains);
            }
            try {
                getContext().startService(intent);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    private float[] extractEqGains(JSArray arr) {
        if (arr == null || arr.length() != 32) return null;
        float[] out = new float[32];
        for (int i = 0; i < 32; i++) {
            try {
                double val = arr.getDouble(i);
                if (Double.isFinite(val)) {
                    out[i] = (float) Math.max(-12.0, Math.min(12.0, val));
                }
            } catch (Exception ignored) {}
        }
        return out;
    }

    @PluginMethod
    public void startNativeBackground(PluginCall call) {
        String url = safeStr(call.getString("url", ""));
        long mediaStoreId = -1L;
        if (call.hasOption("mediaStoreId")) {
            Double msRaw = call.getDouble("mediaStoreId", -1.0);
            if (msRaw != null && msRaw > 0) mediaStoreId = Math.round(msRaw);
        }
        if (mediaStoreId <= 0 && !MediaPlaybackService.isPlayableByNativePlayer(url)) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            call.resolve(ret);
            return;
        }

        double position = Math.max(0.0, call.getDouble("position", 0.0));
        double duration = Math.max(0.0, call.getDouble("duration", 0.0));
        double volume = Math.max(0.0, Math.min(1.0, call.getDouble("volume", 0.9)));
        double playbackRate = Math.max(0.5, Math.min(2.0, call.getDouble("playbackRate", 1.0)));
        if (call.hasOption("eqEnabled")) {
            MediaPlaybackService.cachedEqEnabled = Boolean.TRUE.equals(call.getBoolean("eqEnabled", true));
        }
        if (call.hasOption("eqPreamp")) {
            MediaPlaybackService.cachedEqPreampDb = (float) Math.max(-12.0, Math.min(12.0, call.getDouble("eqPreamp", 0.0)));
        }
        float[] eqGains = extractEqGains(call.getArray("eqGains"));
        if (eqGains != null) {
            MediaPlaybackService.cachedEqGains = eqGains;
        }

        MediaPlaybackService.cachedSourceUrl = url;
        MediaPlaybackService.cachedMediaStoreId = mediaStoreId;
        MediaPlaybackService.cachedVolume = (float) volume;
        MediaPlaybackService.cachedPlaybackRate = (float) playbackRate;
        MediaPlaybackService.cachedPositionMs = Math.round(position * 1000.0);
        MediaPlaybackService.cachedPositionAtElapsed = android.os.SystemClock.elapsedRealtime();
        if (duration > 0) MediaPlaybackService.cachedDurationMs = Math.round(duration * 1000.0);
        MediaPlaybackService.userPaused = false;
        MediaPlaybackService.isPlaybackActive = true;

        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_START_NATIVE_BG);
        intent.putExtra(MediaPlaybackService.EXTRA_URL, url);
        intent.putExtra(MediaPlaybackService.EXTRA_MEDIA_STORE_ID, mediaStoreId);
        intent.putExtra(MediaPlaybackService.EXTRA_POSITION, position);
        intent.putExtra(MediaPlaybackService.EXTRA_DURATION, duration);
        intent.putExtra(MediaPlaybackService.EXTRA_VOLUME, volume);
        intent.putExtra(MediaPlaybackService.EXTRA_PLAYBACK_RATE, playbackRate);
        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, call.getString("title", "Melodic"));
        intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, call.getString("artist", ""));
        intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, call.getString("album", ""));
        intent.putExtra(MediaPlaybackService.EXTRA_COVER, call.getString("cover", ""));
        intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, true);
        intent.putExtra(MediaPlaybackService.EXTRA_USER_PAUSED, false);
        intent.putExtra(MediaPlaybackService.EXTRA_EQ_ENABLED, MediaPlaybackService.cachedEqEnabled);
        intent.putExtra(MediaPlaybackService.EXTRA_EQ_PREAMP, MediaPlaybackService.cachedEqPreampDb);
        intent.putExtra(MediaPlaybackService.EXTRA_EQ_GAINS, MediaPlaybackService.cachedEqGains);

        boolean started = false;
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            started = true;
        } catch (Exception ignored) {
            started = false;
        }
        JSObject ret = new JSObject();
        ret.put("started", started);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopNativeBackground(PluginCall call) {
        boolean wasActive = MediaPlaybackService.isNativePlayerActive();
        MediaPlaybackService.stopNativePlayerIfRunning();

        JSObject ret = new JSObject();
        ret.put("active", wasActive);
        ret.put("playing", MediaPlaybackService.nativePlayerPlaying);
        ret.put("ended", MediaPlaybackService.nativePlayerEnded);
        ret.put("position", MediaPlaybackService.nativePlayerPositionMs / 1000.0);
        ret.put("duration", MediaPlaybackService.nativePlayerDurationMs / 1000.0);
        ret.put("url", MediaPlaybackService.nativePlayerUrl);
        ret.put("mediaStoreId", MediaPlaybackService.nativePlayerMediaStoreId);

        MediaPlaybackService.nativePlayerPlaying = false;
        MediaPlaybackService.nativePlayerEnded = false;
        MediaPlaybackService.nativePlayerPausedByFocus = false;
        call.resolve(ret);
    }

    @PluginMethod
    public void getNativeBackgroundState(PluginCall call) {
        MediaPlaybackService.syncNativeSnapshotNow();
        JSObject ret = new JSObject();
        ret.put("active", MediaPlaybackService.isNativePlayerActive());
        ret.put("playing", MediaPlaybackService.nativePlayerPlaying);
        ret.put("ended", MediaPlaybackService.nativePlayerEnded);
        ret.put("position", MediaPlaybackService.nativePlayerPositionMs / 1000.0);
        ret.put("duration", MediaPlaybackService.nativePlayerDurationMs / 1000.0);
        ret.put("url", MediaPlaybackService.nativePlayerUrl);
        ret.put("mediaStoreId", MediaPlaybackService.nativePlayerMediaStoreId);
        call.resolve(ret);
    }

    @PluginMethod
    public void isBatteryOptimizationIgnored(PluginCall call) {
        boolean ignored = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
                ignored = pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
            } catch (Exception e) {
                ignored = false;
            }
        }
        JSObject ret = new JSObject();
        ret.put("ignored", ignored);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            JSObject ret = new JSObject();
            ret.put("requested", false);
            ret.put("ignored", true);
            call.resolve(ret);
            return;
        }
        try {
            PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
            String pkg = getContext().getPackageName();
            if (pm != null && pm.isIgnoringBatteryOptimizations(pkg)) {
                JSObject ret = new JSObject();
                ret.put("requested", false);
                ret.put("ignored", true);
                call.resolve(ret);
                return;
            }
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + pkg));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("requested", true);
            ret.put("ignored", false);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                JSObject ret = new JSObject();
                ret.put("requested", true);
                ret.put("ignored", false);
                call.resolve(ret);
            } catch (Exception ex) {
                JSObject ret = new JSObject();
                ret.put("requested", false);
                ret.put("ignored", false);
                call.resolve(ret);
            }
        }
    }

    @PluginMethod
    public void consumePendingLaunchUrl(PluginCall call) {
        String url = pendingLaunchUrl != null ? pendingLaunchUrl : "";
        pendingLaunchUrl = "";
        JSObject ret = new JSObject();
        ret.put("url", url);
        call.resolve(ret);
    }

    @PluginMethod
    public void openDefaultLinksSettings(PluginCall call) {
        String pkg = getContext().getPackageName();
        boolean opened = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent intent = new Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS);
                intent.setData(Uri.parse("package:" + pkg));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                opened = true;
            } catch (Exception ignored) {}
        }
        if (!opened) {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + pkg));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                opened = true;
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void shareMediaWithCard(PluginCall call) {
        final String title = safeStr(call.getString("title", "Melodic"));
        final String text = call.getString("text", "");
        final String url = call.getString("url", "");
        final String imageBase64 = call.getString("imageBase64", "");
        final String rawFileName = safeStr(call.getString("fileName", "melodic_share_card.png"));
        final String safeFileName = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");

        String combinedText = text != null ? text.trim() : "";
        if (url != null && !url.trim().isEmpty() && !combinedText.contains(url.trim())) {
            combinedText = combinedText.isEmpty() ? url.trim() : (combinedText + "\n" + url.trim());
        }
        final String finalShareText = combinedText;

        executor.execute(() -> {
            Uri imageUri = null;
            if (imageBase64 != null && !imageBase64.isEmpty()) {
                try {
                    String pureBase64 = imageBase64;
                    int commaIdx = pureBase64.indexOf(',');
                    if (commaIdx >= 0) {
                        pureBase64 = pureBase64.substring(commaIdx + 1);
                    }
                    byte[] bytes = Base64.decode(pureBase64, Base64.DEFAULT);
                    if (bytes != null && bytes.length > 0) {
                        File shareDir = new File(getContext().getCacheDir(), "share");
                        if (!shareDir.exists()) shareDir.mkdirs();
                        File outFile = new File(shareDir, safeFileName.endsWith(".png") ? safeFileName : (safeFileName + ".png"));
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                            fos.flush();
                        }
                        imageUri = FileProvider.getUriForFile(
                            getContext(),
                            getContext().getPackageName() + ".fileprovider",
                            outFile
                        );
                    }
                } catch (Exception ignored) {
                    imageUri = null;
                }
            }

            final Uri finalImageUri = imageUri;
            mainHandler.post(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    if (finalImageUri != null) {
                        sendIntent.setType("image/png");
                        sendIntent.putExtra(Intent.EXTRA_STREAM, finalImageUri);
                        sendIntent.setClipData(ClipData.newRawUri("Carátula", finalImageUri));
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } else {
                        sendIntent.setType("text/plain");
                    }
                    if (!title.isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                    }
                    if (!finalShareText.isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_TEXT, finalShareText);
                    }
                    Intent chooser = Intent.createChooser(sendIntent, title.isEmpty() ? "Compartir canción" : title);
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(chooser);

                    JSObject ret = new JSObject();
                    ret.put("shared", true);
                    ret.put("withImage", finalImageUri != null);
                    call.resolve(ret);
                } catch (Exception e) {
                    JSObject ret = new JSObject();
                    ret.put("shared", false);
                    ret.put("error", e.getMessage() != null ? e.getMessage() : "Error opening Android share sheet");
                    call.resolve(ret);
                }
            });
        });
    }

    private Intent[] buildAutostartIntents() {
        String pkg = getContext().getPackageName();
        return new Intent[] {
            // Xiaomi / Redmi / POCO (MIUI / HyperOS)
            new Intent().setComponent(new ComponentName(
                "com.miui.securitycenter",
                "com.miui.permcenter.autostart.AutoStartManagementActivity"
            )),
            // Huawei / Honor (EMUI / MagicOS)
            new Intent().setComponent(new ComponentName(
                "com.huawei.systemmanager",
                "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.huawei.systemmanager",
                "com.huawei.systemmanager.optimize.process.ProtectActivity"
            )),
            // OPPO / Realme / OnePlus (ColorOS)
            new Intent().setComponent(new ComponentName(
                "com.coloros.safecenter",
                "com.coloros.safecenter.permission.startup.StartupAppListActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.coloros.safecenter",
                "com.coloros.safecenter.startupapp.StartupAppListActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.oppo.safe",
                "com.oppo.safe.permission.startup.StartupAppListActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.oplus.battery",
                "com.oplus.startupapp.view.StartupAppListActivity"
            )),
            // Vivo / iQOO
            new Intent().setComponent(new ComponentName(
                "com.vivo.permissionmanager",
                "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.iqoo.secure",
                "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.iqoo.secure",
                "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"
            )),
            // OnePlus (OxygenOS legacy)
            new Intent().setComponent(new ComponentName(
                "com.oneplus.security",
                "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"
            )),
            // ASUS
            new Intent().setComponent(new ComponentName(
                "com.asus.mobilemanager",
                "com.asus.mobilemanager.entry.FunctionActivity"
            )).setData(Uri.parse("mobilemanager://function/entry/AutoStart")),
            // Samsung
            new Intent().setComponent(new ComponentName(
                "com.samsung.android.lool",
                "com.samsung.android.sm.battery.ui.BatteryActivity"
            )),
            new Intent().setComponent(new ComponentName(
                "com.samsung.android.sm",
                "com.samsung.android.sm.ui.battery.BatteryActivity"
            )),
            // Transsion (Tecno / Infinix)
            new Intent().setComponent(new ComponentName(
                "com.transsion.phonemaster",
                "com.cyin.himgr.autostart.AutoStartActivity"
            )),
            // Meizu
            new Intent("com.meizu.safe.security.SHOW_APPSEC").putExtra("packageName", pkg)
        };
    }

    private Intent findResolvableAutostartIntent() {
        PackageManager pm = getContext().getPackageManager();
        for (Intent intent : buildAutostartIntents()) {
            try {
                List<ResolveInfo> matches = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
                if (matches != null && !matches.isEmpty()) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    return intent;
                }
            } catch (Exception ignored) {
                // Continue checking next OEM intent
            }
        }
        return null;
    }

    @PluginMethod
    public void getBackgroundSettingsStatus(PluginCall call) {
        boolean batteryIgnored = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
                batteryIgnored = pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
            } catch (Exception e) {
                batteryIgnored = false;
            }
        }
        Intent autostartIntent = findResolvableAutostartIntent();
        JSObject ret = new JSObject();
        ret.put("batteryIgnored", batteryIgnored);
        ret.put("hasAutostartScreen", autostartIntent != null);
        ret.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAutostartSettings(PluginCall call) {
        Intent autostartIntent = findResolvableAutostartIntent();
        if (autostartIntent != null) {
            try {
                getContext().startActivity(autostartIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("screen", "autostart");
                call.resolve(ret);
                return;
            } catch (Exception ignored) {
                // Fall through to trying all OEM intents
            }
        }
        for (Intent candidate : buildAutostartIntents()) {
            try {
                candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(candidate);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("screen", "autostart");
                call.resolve(ret);
                return;
            } catch (Exception ignored) {
                // Continue to next OEM screen
            }
        }
        try {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            details.setData(Uri.parse("package:" + getContext().getPackageName()));
            details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(details);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            ret.put("screen", "app_details");
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("screen", "none");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void keepAlive(PluginCall call) {
        if (!MediaPlaybackService.isPlaybackActive || MediaPlaybackService.userPaused) {
            call.resolve();
            return;
        }
        keepWebViewAlive();

        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_KEEP_ALIVE);
        try {
            ContextCompat.startForegroundService(getContext(), intent);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void stopPlayback(PluginCall call) {
        MediaPlaybackService.isPlaybackActive = false;
        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_STOP);
        try {
            getContext().startService(intent);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void pickExternalFolderTree(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            );
            startActivityForResult(call, intent, "handleExternalTreeResult");
        } catch (ActivityNotFoundException e) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("error", "No external folder picker available on this device");
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("error", e.getMessage() != null ? e.getMessage() : "Failed to open folder picker");
            call.resolve(ret);
        }
    }

    @ActivityCallback
    private void handleExternalTreeResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result != null ? result.getData() : null;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri treeUri = data.getData();
        try {
            int takeFlags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if ((takeFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) {
                takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION;
            }
            getContext().getContentResolver().takePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {
            // Some third-party DocumentsProviders grant temporary session read access only
        }
        scanSafTreeAsync(call, treeUri);
    }

    @PluginMethod
    public void rescanExternalFolderTree(PluginCall call) {
        String rawUri = safeStr(call.getString("treeUri", ""));
        if (rawUri.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("error", "Missing treeUri");
            call.resolve(ret);
            return;
        }
        Uri treeUri;
        try {
            treeUri = Uri.parse(rawUri);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("error", "Invalid treeUri");
            call.resolve(ret);
            return;
        }
        if (!"content".equalsIgnoreCase(treeUri.getScheme())) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("error", "Unsupported URI scheme");
            call.resolve(ret);
            return;
        }
        scanSafTreeAsync(call, treeUri);
    }

    private static class SafDirEntry {
        final String docId;
        final String relDir;
        final String folderName;
        SafDirEntry(String docId, String relDir, String folderName) {
            this.docId = docId;
            this.relDir = relDir;
            this.folderName = folderName;
        }
    }

    private void scanSafTreeAsync(PluginCall call, Uri treeUri) {
        final String origin = ensureLoopbackOrigin();
        ExecutorService exec = executor != null ? executor : Executors.newSingleThreadExecutor();
        exec.execute(() -> {
            JSArray tracks = new JSArray();
            int folderCount = 0;
            String rootDocId = "";
            String treeName = "Carpeta externa";
            try {
                ContentResolver resolver = getContext().getContentResolver();
                rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
                treeName = querySafDisplayName(resolver, DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId), rootDocId);
                if (treeName.isEmpty()) treeName = "Carpeta externa";

                String[] proj = new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
                };

                ArrayDeque<SafDirEntry> queue = new ArrayDeque<>();
                Set<String> visitedDirs = new HashSet<>();
                Map<String, String> parentCoverMap = new HashMap<>();
                queue.add(new SafDirEntry(rootDocId, treeName, treeName));
                visitedDirs.add(rootDocId);

                final int MAX_TRACKS = 15000;
                final int MAX_DIRS = 5000;
                int totalTracks = 0;

                while (!queue.isEmpty() && totalTracks < MAX_TRACKS && visitedDirs.size() <= MAX_DIRS) {
                    SafDirEntry curDir = queue.poll();
                    if (curDir == null) break;
                    folderCount++;

                    Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, curDir.docId);
                    Map<String, String> imageByBase = new HashMap<>();
                    String folderCommonCoverUri = "";
                    int folderCommonCoverScore = -1;
                    String inheritedParentCover = parentCoverMap.get(curDir.relDir);
                    Map<String, String[]> lyricsByBase = new HashMap<>(); // [uri, fileName, prioStr]

                    List<String[]> rawAudio = new ArrayList<>(); // [docUri, fileName, mime, sizeStr]
                    List<SafDirEntry> childDirs = new ArrayList<>();

                    try (Cursor cursor = resolver.query(childrenUri, proj, null, null, null)) {
                        if (cursor != null) {
                            int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                            int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                            int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                            int sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);

                            while (cursor.moveToNext()) {
                                String docId = idIdx >= 0 ? safeStr(cursor.getString(idIdx)) : "";
                                if (docId.isEmpty()) continue;
                                String name = nameIdx >= 0 ? safeStr(cursor.getString(nameIdx)) : "";
                                if (name.isEmpty()) name = docId;
                                String mime = mimeIdx >= 0 ? safeStr(cursor.getString(mimeIdx)) : "";
                                long size = sizeIdx >= 0 ? cursor.getLong(sizeIdx) : 0L;

                                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                                    if (!visitedDirs.contains(docId)) {
                                        visitedDirs.add(docId);
                                        String nextRel = curDir.relDir + "/" + name;
                                        childDirs.add(new SafDirEntry(docId, nextRel, name));
                                    }
                                    continue;
                                }

                                String lower = name.toLowerCase(Locale.ROOT);
                                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                                String docUriStr = docUri.toString();

                                if (isSafAudioFile(lower, mime)) {
                                    rawAudio.add(new String[] { docUriStr, name, mime, String.valueOf(size) });
                                } else if (isSafImageFile(lower, mime)) {
                                    String base = stripExtension(lower);
                                    String stripped = stripTrackNumberPrefix(base);
                                    imageByBase.put(base, docUriStr);
                                    if (!stripped.isEmpty()) imageByBase.put(stripped, docUriStr);

                                    int score = scoreSafCoverName(base, curDir.folderName.toLowerCase(Locale.ROOT));
                                    if (score > folderCommonCoverScore) {
                                        folderCommonCoverScore = score;
                                        folderCommonCoverUri = docUriStr;
                                    }
                                } else if (isSafLyricsFile(lower)) {
                                    String base = stripExtension(lower);
                                    int prio = lower.endsWith(".lrc") ? 4 : lower.endsWith(".vtt") ? 3 : lower.endsWith(".srt") ? 2 : 1;
                                    String[] prev = lyricsByBase.get(base);
                                    int prevPrio = prev != null ? Integer.parseInt(prev[2]) : 0;
                                    if (prev == null || prio > prevPrio) {
                                        lyricsByBase.put(base, new String[] { docUriStr, name, String.valueOf(prio) });
                                    }
                                }
                            }
                        }
                    } catch (Exception ignored) {
                        // Continue scanning remaining sibling folders if one provider folder fails
                    }

                    if (folderCommonCoverUri.isEmpty() && !imageByBase.isEmpty()) {
                        folderCommonCoverUri = imageByBase.values().iterator().next();
                    }

                    String effectiveInheritanceCover = !folderCommonCoverUri.isEmpty()
                        ? folderCommonCoverUri
                        : inheritedParentCover;
                    for (SafDirEntry child : childDirs) {
                        if (effectiveInheritanceCover != null && !effectiveInheritanceCover.isEmpty()) {
                            parentCoverMap.put(child.relDir, effectiveInheritanceCover);
                        }
                        queue.add(child);
                    }

                    for (String[] a : rawAudio) {
                        if (totalTracks >= MAX_TRACKS) break;
                        String docUriStr = a[0];
                        String fileName = a[1];
                        String mime = a[2];
                        long size = 0L;
                        try { size = Long.parseLong(a[3]); } catch (Exception ignored) {}

                        String rawBase = stripExtension(fileName);
                        String baseLower = rawBase.toLowerCase(Locale.ROOT);
                        String baseNoTrack = stripTrackNumberPrefix(baseLower);

                        String parsedArtist = "";
                        String parsedTitle = rawBase;
                        int dashIdx = rawBase.indexOf(" - ");
                        if (dashIdx > 0 && dashIdx + 3 < rawBase.length()) {
                            parsedArtist = rawBase.substring(0, dashIdx).trim();
                            parsedTitle = rawBase.substring(dashIdx + 3).trim();
                        }
                        if (parsedTitle.isEmpty()) parsedTitle = rawBase;
                        if (parsedArtist.isEmpty() && !curDir.folderName.equalsIgnoreCase(treeName)) {
                            parsedArtist = curDir.folderName;
                        }

                        String matchedCoverUri = imageByBase.get(baseLower);
                        if ((matchedCoverUri == null || matchedCoverUri.isEmpty()) && !baseNoTrack.isEmpty()) {
                            matchedCoverUri = imageByBase.get(baseNoTrack);
                        }
                        if (matchedCoverUri == null || matchedCoverUri.isEmpty()) {
                            matchedCoverUri = folderCommonCoverUri;
                        }
                        if (matchedCoverUri == null || matchedCoverUri.isEmpty()) {
                            matchedCoverUri = inheritedParentCover;
                        }
                        String[] matchedLyrics = lyricsByBase.get(baseLower);
                        if (matchedLyrics == null && !baseNoTrack.isEmpty()) {
                            matchedLyrics = lyricsByBase.get(baseNoTrack);
                        }

                        String encodedUri = urlEncodeUtf8(docUriStr);
                        String streamUrl = !origin.isEmpty() ? (origin + "/saf-media?uri=" + encodedUri) : docUriStr;
                        String artUrl = "";
                        if (!origin.isEmpty()) {
                            if (matchedCoverUri != null && !matchedCoverUri.isEmpty()) {
                                artUrl = origin + "/saf-art?uri=" + encodedUri + "&fallback=" + urlEncodeUtf8(matchedCoverUri);
                            } else {
                                artUrl = origin + "/saf-art?uri=" + encodedUri;
                            }
                        }

                        JSObject item = new JSObject();
                        item.put("id", "saf_" + stableHash36(docUriStr));
                        item.put("title", parsedTitle.isEmpty() ? fileName : parsedTitle);
                        item.put("artist", parsedArtist);
                        item.put("album", curDir.folderName);
                        item.put("duration", 0);
                        item.put("mime", mime.isEmpty() ? "audio/*" : mime);
                        item.put("fileSize", size);
                        item.put("fileName", fileName);
                        item.put("folder", curDir.folderName);
                        item.put("relativePath", curDir.relDir + "/" + fileName);
                        item.put("storageUri", docUriStr);
                        item.put("src", streamUrl);
                        if (!artUrl.isEmpty()) item.put("cover", artUrl);
                        if (matchedCoverUri != null && !matchedCoverUri.isEmpty()) {
                            item.put("hasSidecarCover", true);
                        }
                        if (matchedLyrics != null) {
                            item.put("lyricsUri", matchedLyrics[0]);
                            item.put("lyricsFileName", matchedLyrics[1]);
                        }
                        tracks.put(item);
                        totalTracks++;
                    }
                }
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("cancelled", false);
                ret.put("error", e.getMessage() != null ? e.getMessage() : "Error scanning external folder");
                ret.put("treeUri", treeUri.toString());
                ret.put("treeName", treeName);
                ret.put("folderCount", folderCount);
                ret.put("proxyOrigin", origin);
                ret.put("tracks", tracks);
                call.resolve(ret);
                return;
            }

            JSObject ret = new JSObject();
            ret.put("cancelled", false);
            ret.put("treeUri", treeUri.toString());
            ret.put("treeName", treeName);
            ret.put("folderCount", folderCount);
            ret.put("proxyOrigin", origin);
            ret.put("tracks", tracks);
            call.resolve(ret);
        });
    }

    private static String querySafDisplayName(ContentResolver resolver, Uri docUri, String fallbackDocId) {
        try (Cursor c = resolver.query(
            docUri,
            new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
            null,
            null,
            null
        )) {
            if (c != null && c.moveToFirst()) {
                String name = safeStr(c.getString(0));
                if (!name.isEmpty()) return name;
            }
        } catch (Exception ignored) {}
        if (fallbackDocId != null && !fallbackDocId.isEmpty()) {
            int colon = fallbackDocId.lastIndexOf(':');
            String tail = colon >= 0 ? fallbackDocId.substring(colon + 1) : fallbackDocId;
            int slash = tail.lastIndexOf('/');
            String last = slash >= 0 ? tail.substring(slash + 1) : tail;
            if (!last.isEmpty()) return last;
        }
        return "Carpeta externa";
    }

    private static boolean isSafAudioFile(String lowerName, String mime) {
        if (mime != null) {
            String lm = mime.toLowerCase(Locale.ROOT);
            if (lm.startsWith("audio/") || "application/ogg".equals(lm)) return true;
        }
        return lowerName.matches(".*\\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$");
    }

    private static boolean isSafImageFile(String lowerName, String mime) {
        if (mime != null && mime.toLowerCase(Locale.ROOT).startsWith("image/")) return true;
        return lowerName.matches(".*\\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|ico|tiff?)$");
    }

    private static boolean isSafLyricsFile(String lowerName) {
        return lowerName.matches(".*\\.(lrc|vtt|srt|txt)$");
    }

    private static String stripTrackNumberPrefix(String baseLower) {
        if (baseLower == null) return "";
        return baseLower.replaceFirst("^\\s*(?:\\d{1,3}|[a-z]?\\d{1,2})\\s*[-._)\\]]+\\s*", "").trim();
    }

    private static int scoreSafCoverName(String baseLower, String folderLower) {
        if (baseLower == null || baseLower.isEmpty()) return 0;
        if (baseLower.matches("^(cover|folder|front|album|albumart|albumartsmall|artwork|portada|caratula|carátula|jacket)$")) {
            return 100;
        }
        if (folderLower != null && !folderLower.isEmpty() && (baseLower.equals(folderLower) || baseLower.contains(folderLower))) {
            return 90;
        }
        boolean avoid = baseLower.matches(".*(back|rear|tray|matrix|obi|spine).*");
        if (baseLower.matches(".*(cover|folder|front|portada|caratula|carátula|albumart|artwork|jacket).*") && !avoid) {
            return 85;
        }
        if (baseLower.matches("^(thumb|thumbnail|disc|cd|booklet|sleeve|inlay)$")) {
            return 70;
        }
        if (baseLower.matches(".*\\b(disc|cd|album|booklet|sleeve|inlay)\\b.*") && !avoid) {
            return 55;
        }
        if (avoid) return 15;
        return 10;
    }

    private static String stripExtension(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot).trim() : name.trim();
    }

    private static String urlEncodeUtf8(String value) {
        try {
            return URLEncoder.encode(value, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return value;
        }
    }

    private static String stableHash36(String input) {
        int h = 0x811c9dc5;
        String s = input == null ? "" : input;
        for (int i = 0; i < s.length(); i++) {
            h ^= s.charAt(i);
            h *= 0x01000193;
        }
        return Integer.toUnsignedString(h, 36);
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }

    private static String extractFolderName(String relDir, String dataPath) {
        if (relDir != null && !relDir.isEmpty()) {
            String cleaned = relDir.replace('\\', '/').replaceAll("^/+|/+$", "");
            if (!cleaned.isEmpty()) {
                int lastSlash = cleaned.lastIndexOf('/');
                return lastSlash >= 0 ? cleaned.substring(lastSlash + 1) : cleaned;
            }
        }
        if (dataPath != null && !dataPath.isEmpty()) {
            File parent = new File(dataPath).getParentFile();
            if (parent != null && parent.getName() != null && !parent.getName().isEmpty()) {
                return parent.getName();
            }
        }
        return "Music";
    }
}
