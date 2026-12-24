package app.melodic.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MediaPlaybackService extends Service {

    public static final String ACTION_UPDATE = "app.melodic.player.action.UPDATE";
    public static final String ACTION_KEEP_ALIVE = "app.melodic.player.action.KEEP_ALIVE";
    public static final String ACTION_STOP = "app.melodic.player.action.STOP";
    public static final String ACTION_PLAY_PAUSE = "app.melodic.player.action.PLAY_PAUSE";
    public static final String ACTION_NEXT = "app.melodic.player.action.NEXT";
    public static final String ACTION_PREV = "app.melodic.player.action.PREV";
    public static final String ACTION_START_NATIVE_BG = "app.melodic.player.action.START_NATIVE_BG";
    public static final String ACTION_STOP_NATIVE_BG = "app.melodic.player.action.STOP_NATIVE_BG";
    public static final String ACTION_AUTO_HANDOFF = "app.melodic.player.action.AUTO_HANDOFF";
    public static final String ACTION_UPDATE_EQ = "app.melodic.player.action.UPDATE_EQ";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_COVER = "cover";
    public static final String EXTRA_IS_PLAYING = "isPlaying";
    public static final String EXTRA_DURATION = "duration";
    public static final String EXTRA_POSITION = "position";
    public static final String EXTRA_USER_PAUSED = "userPaused";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_MEDIA_STORE_ID = "mediaStoreId";
    public static final String EXTRA_VOLUME = "volume";
    public static final String EXTRA_PLAYBACK_RATE = "playbackRate";
    public static final String EXTRA_EQ_ENABLED = "eqEnabled";
    public static final String EXTRA_EQ_PREAMP = "eqPreamp";
    public static final String EXTRA_EQ_GAINS = "eqGains";

    private static final String CHANNEL_ID = "melodic_playback_v1";
    private static final int NOTIFICATION_ID = 7401;
    private static final long SERVICE_KEEP_ALIVE_INTERVAL_MS = 2500L;
    private static final long NATIVE_PROGRESS_INTERVAL_MS = 1000L;
    private static final String STREAM_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    public static volatile boolean isPlaybackActive = false;
    public static volatile boolean userPaused = false;

    // Shared snapshot of the native background MediaPlayer for instant JS reclaim
    public static volatile boolean nativePlayerActive = false;
    public static volatile boolean nativePlayerPrepared = false;
    public static volatile boolean nativePlayerPlaying = false;
    public static volatile boolean nativePlayerEnded = false;
    public static volatile boolean nativePlayerPausedByFocus = false;
    public static volatile long nativePlayerPositionMs = 0L;
    public static volatile long nativePlayerDurationMs = 0L;
    public static volatile String nativePlayerUrl = "";
    public static volatile long nativePlayerMediaStoreId = -1L;
    public static volatile long nativePlayerStartedAtElapsed = 0L;

    // Cached snapshot of the latest track pushed from WebView so Java can auto-handoff on exit
    public static volatile String cachedSourceUrl = "";
    public static volatile long cachedMediaStoreId = -1L;
    public static volatile float cachedVolume = 0.9f;
    public static volatile float cachedPlaybackRate = 1.0f;
    public static volatile long cachedPositionMs = 0L;
    public static volatile long cachedPositionAtElapsed = 0L;
    public static volatile long cachedDurationMs = 0L;

    // Cached 32-band EQ state for native MediaPlayer background sessions
    public static volatile boolean cachedEqEnabled = true;
    public static volatile float cachedEqPreampDb = 0.0f;
    public static volatile float[] cachedEqGains = new float[32];

    private static final double[] EQ_32_FREQS = new double[] {
        20, 25, 31.5, 40, 50, 63, 80, 100,
        125, 160, 200, 250, 315, 400, 500, 630,
        800, 1000, 1250, 1600, 2000, 2500, 3150, 4000,
        5000, 6300, 8000, 10000, 12500, 16000, 18000, 20000
    };

    private static volatile MediaPlaybackService runningInstance;

    private final Handler keepAliveHandler = new Handler(Looper.getMainLooper());
    private int keepAliveTickCount = 0;

    private final Runnable serviceKeepAliveTask = new Runnable() {
        @Override
        public void run() {
            if (!isPlaybackActive || userPaused) {
                keepAliveTickCount = 0;
                return;
            }
            acquirePlaybackResources();
            if (nativePlayerActive) {
                syncNativePlayerSnapshot();
                updateSessionState();
                if (!foregroundStarted) {
                    publishNotification();
                }
                MelodicAudioPlugin.keepWebViewAlive();
                keepAliveHandler.postDelayed(this, NATIVE_PROGRESS_INTERVAL_MS);
                return;
            }
            MelodicAudioPlugin.keepWebViewAlive();
            if (!currentIsPlaying) {
                keepAliveTickCount++;
                if (keepAliveTickCount % 2 == 0) {
                    MelodicAudioPlugin.emitMediaAction("reconnect", null);
                }
            } else {
                keepAliveTickCount = 0;
            }
            if (!foregroundStarted) {
                publishNotification();
            }
            keepAliveHandler.postDelayed(this, SERVICE_KEEP_ALIVE_INTERVAL_MS);
        }
    };

    private MediaSession mediaSession;
    private NotificationManager notificationManager;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private boolean hasAudioFocus = false;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private ExecutorService artExecutor;
    private MediaPlayer nativePlayer;
    private Equalizer nativeEqualizer;
    private LoudnessEnhancer nativeLoudnessEnhancer;
    private long pendingSeekMs = 0L;
    private float pendingVolume = 0.9f;
    private float pendingRate = 1.0f;
    private int nativeLoadSeq = 0;

    private String currentTitle = "Melodic";
    private String currentArtist = "";
    private String currentAlbum = "";
    private String currentCoverUrl = "";
    private Bitmap currentArtworkBitmap = null;
    private boolean currentIsPlaying = false;
    private long currentDurationMs = 0L;
    private long currentPositionMs = 0L;
    private boolean foregroundStarted = false;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (nativePlayerActive) {
            handleNativeAudioFocusChange(focusChange);
            return;
        }
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            MelodicAudioPlugin.emitMediaAction("pause", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            MelodicAudioPlugin.emitMediaAction("focusLoss", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            MelodicAudioPlugin.emitMediaAction("duck", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            MelodicAudioPlugin.emitMediaAction("unduck", null);
        }
    };

    public static boolean isNativePlayerActive() {
        return nativePlayerActive;
    }

    public static boolean hasCacheableNativeSource() {
        if (cachedMediaStoreId > 0) return true;
        String u = cachedSourceUrl;
        return isPlayableByNativePlayer(u);
    }

    public static boolean isPlayableByNativePlayer(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        String lower = url.trim().toLowerCase();
        return lower.startsWith("http://") || lower.startsWith("https://");
    }

    public static long getEstimatedCachedPositionMs() {
        long base = cachedPositionMs;
        if (cachedPositionAtElapsed <= 0L || userPaused || !isPlaybackActive) {
            return Math.max(0L, base);
        }
        long elapsed = Math.max(0L, SystemClock.elapsedRealtime() - cachedPositionAtElapsed);
        // Cap drift estimation at 12 seconds to avoid jumping far ahead if a sync stalled
        long delta = Math.min(elapsed, 12000L);
        long est = base + Math.round(delta * Math.max(0.5f, cachedPlaybackRate));
        if (cachedDurationMs > 0L) {
            return Math.min(cachedDurationMs, Math.max(0L, est));
        }
        return Math.max(0L, est);
    }

    public static void stopNativePlayerIfRunning() {
        MediaPlaybackService svc = runningInstance;
        if (svc != null) {
            svc.stopNativePlaybackInternal(true);
        } else {
            nativePlayerActive = false;
            nativePlayerPrepared = false;
            nativePlayerPlaying = false;
        }
    }

    public static void syncNativeSnapshotNow() {
        MediaPlaybackService svc = runningInstance;
        if (svc != null && nativePlayerActive) {
            svc.syncNativePlayerSnapshot();
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        runningInstance = this;
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        artExecutor = Executors.newSingleThreadExecutor();
        createNotificationChannel();
        initMediaSession();
        initLocks();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Reproducción de audio",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Controles de música en segundo plano");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            notificationManager.createNotificationChannel(channel);
        }
    }

    private void initLocks() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Melodic::AudioPlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            int wifiMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifiLock = wm.createWifiLock(wifiMode, "Melodic::AudioWifiLock");
            wifiLock.setReferenceCounted(false);
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "MelodicMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                if (nativePlayerActive) {
                    resumeNativePlayback();
                    return;
                }
                MelodicAudioPlugin.emitMediaAction("play", null);
            }

            @Override
            public void onPause() {
                if (nativePlayerActive) {
                    pauseNativePlayback(true);
                    return;
                }
                MelodicAudioPlugin.emitMediaAction("pause", null);
            }

            @Override
            public void onSkipToNext() {
                MelodicAudioPlugin.emitMediaAction("next", null);
            }

            @Override
            public void onSkipToPrevious() {
                MelodicAudioPlugin.emitMediaAction("prev", null);
            }

            @Override
            public void onSeekTo(long pos) {
                if (nativePlayerActive) {
                    seekNativePlayback(pos);
                    return;
                }
                MelodicAudioPlugin.emitMediaAction("seek", pos / 1000.0);
            }

            @Override
            public void onStop() {
                if (nativePlayerActive) {
                    stopNativePlaybackInternal(false);
                }
                MelodicAudioPlugin.emitMediaAction("pause", null);
                releasePlaybackResources();
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_STICKY;
        }
        String action = intent.getAction();

        if (ACTION_START_NATIVE_BG.equals(action) || ACTION_AUTO_HANDOFF.equals(action)) {
            boolean isAuto = ACTION_AUTO_HANDOFF.equals(action);
            if (isAuto && (!isPlaybackActive || userPaused || nativePlayerActive)) {
                return START_STICKY;
            }
            applyMetadataExtras(intent);
            applyEqExtras(intent);
            String url = intent.hasExtra(EXTRA_URL) ? safeStr(intent.getStringExtra(EXTRA_URL)) : cachedSourceUrl;
            long mediaStoreId = intent.hasExtra(EXTRA_MEDIA_STORE_ID)
                ? intent.getLongExtra(EXTRA_MEDIA_STORE_ID, -1L)
                : cachedMediaStoreId;
            long posMs = intent.hasExtra(EXTRA_POSITION)
                ? Math.max(0L, Math.round(intent.getDoubleExtra(EXTRA_POSITION, 0.0) * 1000.0))
                : getEstimatedCachedPositionMs();
            float vol = intent.hasExtra(EXTRA_VOLUME)
                ? clampFloat((float) intent.getDoubleExtra(EXTRA_VOLUME, cachedVolume), 0f, 1f)
                : cachedVolume;
            float rate = intent.hasExtra(EXTRA_PLAYBACK_RATE)
                ? clampFloat((float) intent.getDoubleExtra(EXTRA_PLAYBACK_RATE, cachedPlaybackRate), 0.5f, 2.0f)
                : cachedPlaybackRate;

            if (mediaStoreId <= 0 && !isPlayableByNativePlayer(url)) {
                // Keep foreground service alive even when track cannot be handed to native MediaPlayer (e.g. blob:)
                if (isPlaybackActive && !userPaused) {
                    acquirePlaybackResources();
                    updateSessionState();
                    publishNotification();
                    scheduleServiceKeepAlive();
                }
                return START_STICKY;
            }

            // Avoid double-preparing the exact same active track if JS + auto-handoff raced
            boolean sameTrackActive =
                nativePlayerActive &&
                !nativePlayerEnded &&
                ((mediaStoreId > 0 && mediaStoreId == nativePlayerMediaStoreId) ||
                    (!url.isEmpty() && url.equals(nativePlayerUrl)));
            if (sameTrackActive && (SystemClock.elapsedRealtime() - nativePlayerStartedAtElapsed < 2000L)) {
                if (isAuto) {
                    return START_STICKY;
                }
                // JS has a more accurate timestamp right as we enter background; nudge seek if drifted >1.2s
                if (nativePlayerPrepared && nativePlayer != null && Math.abs(currentNativePositionSafe() - posMs) > 1200L) {
                    seekNativePlayback(posMs);
                }
                return START_STICKY;
            }

            startNativePlayback(url, mediaStoreId, posMs, vol, rate);
            return START_STICKY;
        }

        if (ACTION_UPDATE_EQ.equals(action)) {
            applyEqExtras(intent);
            applyNativeEqualizerSettings();
            return START_STICKY;
        }

        if (ACTION_STOP_NATIVE_BG.equals(action)) {
            stopNativePlaybackInternal(true);
            return START_STICKY;
        }

        if (ACTION_KEEP_ALIVE.equals(action)) {
            if (isPlaybackActive && !userPaused) {
                acquirePlaybackResources();
                if (!foregroundStarted) {
                    updateSessionState();
                    publishNotification();
                }
                if (!nativePlayerActive) {
                    MelodicAudioPlugin.keepWebViewAlive();
                    if (!currentIsPlaying) {
                        MelodicAudioPlugin.emitMediaAction("reconnect", null);
                    }
                }
                scheduleServiceKeepAlive();
            }
            return START_STICKY;
        }

        if (ACTION_STOP.equals(action)) {
            stopNativePlaybackInternal(false);
            isPlaybackActive = false;
            userPaused = true;
            currentIsPlaying = false;
            stopServiceKeepAlive();
            releasePlaybackResources();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            foregroundStarted = false;
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_PLAY_PAUSE.equals(action)) {
            if (nativePlayerActive) {
                if (nativePlayerPlaying) {
                    pauseNativePlayback(true);
                } else {
                    resumeNativePlayback();
                }
            } else {
                MelodicAudioPlugin.emitMediaAction(currentIsPlaying ? "pause" : "play", null);
            }
            return START_STICKY;
        }

        if (ACTION_NEXT.equals(action)) {
            MelodicAudioPlugin.emitMediaAction("next", null);
            return START_STICKY;
        }

        if (ACTION_PREV.equals(action)) {
            MelodicAudioPlugin.emitMediaAction("prev", null);
            return START_STICKY;
        }

        applyMetadataExtras(intent);

        // Cache playable source details for zero-race background handoff
        if (intent.hasExtra(EXTRA_URL)) {
            cachedSourceUrl = safeStr(intent.getStringExtra(EXTRA_URL));
        }
        if (intent.hasExtra(EXTRA_MEDIA_STORE_ID)) {
            cachedMediaStoreId = intent.getLongExtra(EXTRA_MEDIA_STORE_ID, -1L);
        }
        if (intent.hasExtra(EXTRA_VOLUME)) {
            cachedVolume = clampFloat((float) intent.getDoubleExtra(EXTRA_VOLUME, cachedVolume), 0f, 1f);
        }
        if (intent.hasExtra(EXTRA_PLAYBACK_RATE)) {
            cachedPlaybackRate = clampFloat((float) intent.getDoubleExtra(EXTRA_PLAYBACK_RATE, cachedPlaybackRate), 0.5f, 2.0f);
        }

        // While native MediaPlayer owns playback, it is the source of truth for play/pause/position
        if (nativePlayerActive) {
            syncNativePlayerSnapshot();
            currentIsPlaying = nativePlayerPlaying;
            currentPositionMs = nativePlayerPositionMs;
            if (nativePlayerDurationMs > 0L) {
                currentDurationMs = nativePlayerDurationMs;
            }
            updateSessionState();
            publishNotification();
            return START_STICKY;
        }

        if (intent.hasExtra(EXTRA_IS_PLAYING)) {
            currentIsPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false);
        }
        boolean incomingUserPaused = intent.hasExtra(EXTRA_USER_PAUSED)
            ? intent.getBooleanExtra(EXTRA_USER_PAUSED, !currentIsPlaying)
            : !currentIsPlaying;
        userPaused = currentIsPlaying ? false : incomingUserPaused;

        if (intent.hasExtra(EXTRA_DURATION)) {
            double durSec = intent.getDoubleExtra(EXTRA_DURATION, 0.0);
            currentDurationMs = durSec > 0 ? Math.round(durSec * 1000.0) : 0L;
            cachedDurationMs = currentDurationMs;
        }
        if (intent.hasExtra(EXTRA_POSITION)) {
            double posSec = intent.getDoubleExtra(EXTRA_POSITION, 0.0);
            currentPositionMs = posSec >= 0 ? Math.round(posSec * 1000.0) : 0L;
            cachedPositionMs = currentPositionMs;
            cachedPositionAtElapsed = SystemClock.elapsedRealtime();
        }

        // Stay active in foreground during transient background pauses when userPaused is false
        boolean keepAliveActive = currentIsPlaying || !userPaused;
        isPlaybackActive = keepAliveActive;
        if (keepAliveActive) {
            acquirePlaybackResources();
            scheduleServiceKeepAlive();
        } else {
            stopServiceKeepAlive();
            releasePlaybackResources();
        }

        updateSessionState();
        publishNotification();
        return START_STICKY;
    }

    private void applyMetadataExtras(Intent intent) {
        if (intent.hasExtra(EXTRA_TITLE)) {
            String t = intent.getStringExtra(EXTRA_TITLE);
            currentTitle = (t != null && !t.trim().isEmpty()) ? t : "Melodic";
        }
        if (intent.hasExtra(EXTRA_ARTIST)) {
            String a = intent.getStringExtra(EXTRA_ARTIST);
            currentArtist = a != null ? a : "";
        }
        if (intent.hasExtra(EXTRA_ALBUM)) {
            String al = intent.getStringExtra(EXTRA_ALBUM);
            currentAlbum = al != null ? al : "";
        }
        if (intent.hasExtra(EXTRA_COVER)) {
            String nextCover = intent.getStringExtra(EXTRA_COVER);
            if (nextCover == null) nextCover = "";
            if (!nextCover.equals(currentCoverUrl)) {
                currentCoverUrl = nextCover;
                if (nextCover.isEmpty()) {
                    currentArtworkBitmap = null;
                } else {
                    loadArtworkAsync(nextCover);
                }
            }
        }
    }

    private void startNativePlayback(String url, long mediaStoreId, long seekPosMs, float volume, float rate) {
        final int seq = ++nativeLoadSeq;
        stopNativePlaybackInternal(false);

        nativePlayerActive = true;
        nativePlayerPrepared = false;
        nativePlayerPlaying = false;
        nativePlayerEnded = false;
        nativePlayerPausedByFocus = false;
        nativePlayerPositionMs = Math.max(0L, seekPosMs);
        nativePlayerDurationMs = currentDurationMs;
        nativePlayerUrl = url != null ? url : "";
        nativePlayerMediaStoreId = mediaStoreId;
        nativePlayerStartedAtElapsed = SystemClock.elapsedRealtime();
        pendingSeekMs = Math.max(0L, seekPosMs);
        pendingVolume = clampFloat(volume, 0f, 1f);
        pendingRate = clampFloat(rate, 0.5f, 2.0f);

        cachedSourceUrl = nativePlayerUrl;
        cachedMediaStoreId = mediaStoreId;
        cachedVolume = pendingVolume;
        cachedPlaybackRate = pendingRate;
        cachedPositionMs = pendingSeekMs;
        cachedPositionAtElapsed = SystemClock.elapsedRealtime();

        isPlaybackActive = true;
        userPaused = false;
        currentIsPlaying = true;
        currentPositionMs = pendingSeekMs;

        acquirePlaybackResources();
        requestNativeAudioFocus();
        updateSessionState();
        publishNotification();
        scheduleServiceKeepAlive();

        // Notify WebView immediately to silence its <audio> element so there is never double audio
        MelodicAudioPlugin.emitMediaAction("nativeBgStarted", pendingSeekMs / 1000.0);

        try {
            MediaPlayer mp = new MediaPlayer();
            nativePlayer = mp;
            mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            mp.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );
            mp.setVolume(pendingVolume, pendingVolume);

            if (mediaStoreId > 0) {
                Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaStoreId);
                mp.setDataSource(getApplicationContext(), contentUri);
            } else if (isPlayableByNativePlayer(url)) {
                Map<String, String> headers = new HashMap<>();
                headers.put("User-Agent", STREAM_USER_AGENT);
                mp.setDataSource(getApplicationContext(), Uri.parse(url), headers);
            } else {
                throw new IllegalArgumentException("No playable source for native MediaPlayer");
            }

            mp.setOnPreparedListener(player -> {
                if (seq != nativeLoadSeq || player != nativePlayer || !nativePlayerActive) return;
                nativePlayerPrepared = true;
                int dur = 0;
                try {
                    dur = player.getDuration();
                } catch (Exception ignored) {}
                if (dur > 0) {
                    nativePlayerDurationMs = dur;
                    currentDurationMs = dur;
                    cachedDurationMs = dur;
                }
                if (pendingSeekMs > 0L && (dur <= 0 || pendingSeekMs < dur - 500L)) {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            player.seekTo(pendingSeekMs, MediaPlayer.SEEK_CLOSEST_SYNC);
                        } else {
                            player.seekTo((int) pendingSeekMs);
                        }
                    } catch (Exception ignored) {}
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Math.abs(pendingRate - 1.0f) > 0.02f) {
                    try {
                        PlaybackParams params = player.getPlaybackParams();
                        params.setSpeed(pendingRate);
                        params.setPitch(pendingRate);
                        player.setPlaybackParams(params);
                    } catch (Exception ignored) {}
                }
                try {
                    player.setVolume(pendingVolume, pendingVolume);
                } catch (Exception ignored) {}
                setupNativeEqualizer(player);
                applyNativeEqualizerSettings();

                if (!userPaused) {
                    try {
                        player.start();
                        nativePlayerPlaying = true;
                        currentIsPlaying = true;
                    } catch (Exception e) {
                        nativePlayerPlaying = false;
                        currentIsPlaying = false;
                    }
                }
                syncNativePlayerSnapshot();
                updateSessionState();
                publishNotification();
            });

            mp.setOnCompletionListener(player -> {
                if (seq != nativeLoadSeq || player != nativePlayer) return;
                nativePlayerPlaying = false;
                nativePlayerEnded = true;
                nativePlayerActive = false;
                nativePlayerPrepared = false;
                currentIsPlaying = false;
                isPlaybackActive = true;
                userPaused = false;
                nativePlayerPositionMs = nativePlayerDurationMs;
                acquirePlaybackResources();
                updateSessionState();
                publishNotification();
                MelodicAudioPlugin.wakeWebViewForTransition(8000L);
                MelodicAudioPlugin.emitMediaAction("next", null);
                keepAliveHandler.postDelayed(MelodicAudioPlugin::keepWebViewAlive, 350L);
                keepAliveHandler.postDelayed(MelodicAudioPlugin::keepWebViewAlive, 1200L);
                scheduleServiceKeepAlive();
            });

            mp.setOnErrorListener((player, what, extra) -> {
                if (seq != nativeLoadSeq || player != nativePlayer) return true;
                // If MediaStore URI failed, retry once via loopback URL if available
                if (mediaStoreId > 0 && isPlayableByNativePlayer(url)) {
                    startNativePlayback(url, -1L, pendingSeekMs, pendingVolume, pendingRate);
                    return true;
                }
                stopNativePlaybackInternal(false);
                nativePlayerEnded = false;
                updateSessionState();
                publishNotification();
                MelodicAudioPlugin.emitMediaAction("reconnect", null);
                return true;
            });

            mp.prepareAsync();
        } catch (Exception e) {
            if (mediaStoreId > 0 && isPlayableByNativePlayer(url)) {
                startNativePlayback(url, -1L, pendingSeekMs, pendingVolume, pendingRate);
                return;
            }
            stopNativePlaybackInternal(false);
            updateSessionState();
            publishNotification();
        }
    }

    private void pauseNativePlayback(boolean byUser) {
        if (!nativePlayerActive) return;
        if (byUser) {
            userPaused = true;
            nativePlayerPausedByFocus = false;
        }
        try {
            if (nativePlayer != null && nativePlayerPrepared && nativePlayer.isPlaying()) {
                nativePlayer.pause();
            }
        } catch (Exception ignored) {}
        nativePlayerPlaying = false;
        currentIsPlaying = false;
        syncNativePlayerSnapshot();
        if (byUser) {
            isPlaybackActive = false;
            stopServiceKeepAlive();
            releasePlaybackResources();
            abandonNativeAudioFocus();
        }
        updateSessionState();
        publishNotification();
    }

    private void resumeNativePlayback() {
        if (!nativePlayerActive) return;
        userPaused = false;
        nativePlayerPausedByFocus = false;
        isPlaybackActive = true;
        acquirePlaybackResources();
        requestNativeAudioFocus();
        try {
            if (nativePlayer != null && nativePlayerPrepared) {
                nativePlayer.start();
                nativePlayerPlaying = true;
                currentIsPlaying = true;
                nativePlayerEnded = false;
            } else if (!nativePlayerUrl.isEmpty() || nativePlayerMediaStoreId > 0) {
                startNativePlayback(nativePlayerUrl, nativePlayerMediaStoreId, nativePlayerPositionMs, pendingVolume, pendingRate);
                return;
            }
        } catch (Exception ignored) {}
        syncNativePlayerSnapshot();
        scheduleServiceKeepAlive();
        updateSessionState();
        publishNotification();
    }

    private void seekNativePlayback(long posMs) {
        long clamped = Math.max(0L, posMs);
        pendingSeekMs = clamped;
        nativePlayerPositionMs = clamped;
        currentPositionMs = clamped;
        cachedPositionMs = clamped;
        cachedPositionAtElapsed = SystemClock.elapsedRealtime();
        try {
            if (nativePlayer != null && nativePlayerPrepared) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    nativePlayer.seekTo(clamped, MediaPlayer.SEEK_CLOSEST_SYNC);
                } else {
                    nativePlayer.seekTo((int) clamped);
                }
            }
        } catch (Exception ignored) {}
        updateSessionState();
    }

    private void handleNativeAudioFocusChange(int focusChange) {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            nativePlayerPausedByFocus = false;
            pauseNativePlayback(true);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (nativePlayerPlaying) {
                nativePlayerPausedByFocus = true;
                pauseNativePlayback(false);
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (nativePlayer != null) {
                try {
                    float ducked = pendingVolume * 0.3f;
                    nativePlayer.setVolume(ducked, ducked);
                } catch (Exception ignored) {}
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            if (nativePlayer != null) {
                try {
                    nativePlayer.setVolume(pendingVolume, pendingVolume);
                } catch (Exception ignored) {}
            }
            if (nativePlayerPausedByFocus && !userPaused) {
                nativePlayerPausedByFocus = false;
                resumeNativePlayback();
            }
        }
    }

    private void requestNativeAudioFocus() {
        if (audioManager == null || hasAudioFocus) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusListener, keepAliveHandler)
                    .build();
                hasAudioFocus = audioManager.requestAudioFocus(audioFocusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            } else {
                hasAudioFocus = audioManager.requestAudioFocus(
                    focusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                ) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            }
        } catch (Exception ignored) {
            hasAudioFocus = false;
        }
    }

    private void abandonNativeAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
        } catch (Exception ignored) {}
        hasAudioFocus = false;
    }

    private long currentNativePositionSafe() {
        try {
            if (nativePlayer != null && nativePlayerPrepared) {
                return Math.max(0L, nativePlayer.getCurrentPosition());
            }
        } catch (Exception ignored) {}
        return nativePlayerPositionMs;
    }

    private void syncNativePlayerSnapshot() {
        if (nativePlayer != null && nativePlayerPrepared) {
            try {
                nativePlayerPositionMs = Math.max(0L, nativePlayer.getCurrentPosition());
                int dur = nativePlayer.getDuration();
                if (dur > 0) nativePlayerDurationMs = dur;
                nativePlayerPlaying = nativePlayer.isPlaying();
                currentPositionMs = nativePlayerPositionMs;
                if (nativePlayerDurationMs > 0L) currentDurationMs = nativePlayerDurationMs;
                currentIsPlaying = nativePlayerPlaying;
                cachedPositionMs = nativePlayerPositionMs;
                cachedPositionAtElapsed = SystemClock.elapsedRealtime();
            } catch (Exception ignored) {}
        }
    }

    private void stopNativePlaybackInternal(boolean preserveSnapshot) {
        if (preserveSnapshot) {
            syncNativePlayerSnapshot();
        }
        MediaPlayer mp = nativePlayer;
        nativePlayer = null;
        nativePlayerActive = false;
        nativePlayerPrepared = false;
        if (preserveSnapshot) {
            // Keep nativePlayerPlaying / nativePlayerPositionMs / nativePlayerEnded readable by JS reclaim
        } else {
            nativePlayerPlaying = false;
            nativePlayerEnded = false;
            nativePlayerPausedByFocus = false;
        }
        abandonNativeAudioFocus();
        releaseNativeEqualizer();
        if (mp != null) {
            try {
                mp.setOnPreparedListener(null);
                mp.setOnCompletionListener(null);
                mp.setOnErrorListener(null);
                if (mp.isPlaying()) {
                    mp.stop();
                }
            } catch (Exception ignored) {}
            try {
                mp.reset();
                mp.release();
            } catch (Exception ignored) {}
        }
    }

    private void applyEqExtras(Intent intent) {
        if (intent.hasExtra(EXTRA_EQ_ENABLED)) {
            cachedEqEnabled = intent.getBooleanExtra(EXTRA_EQ_ENABLED, cachedEqEnabled);
        }
        if (intent.hasExtra(EXTRA_EQ_PREAMP)) {
            cachedEqPreampDb = clampFloat(intent.getFloatExtra(EXTRA_EQ_PREAMP, cachedEqPreampDb), -12f, 12f);
        }
        if (intent.hasExtra(EXTRA_EQ_GAINS)) {
            float[] incoming = intent.getFloatArrayExtra(EXTRA_EQ_GAINS);
            if (incoming != null && incoming.length == 32) {
                float[] copy = new float[32];
                for (int i = 0; i < 32; i++) {
                    copy[i] = clampFloat(incoming[i], -12f, 12f);
                }
                cachedEqGains = copy;
            }
        }
    }

    private void setupNativeEqualizer(MediaPlayer mp) {
        releaseNativeEqualizer();
        if (mp == null) return;
        int sessionId;
        try {
            sessionId = mp.getAudioSessionId();
        } catch (Throwable t) {
            return;
        }
        if (sessionId <= 0) return;
        try {
            nativeEqualizer = new Equalizer(0, sessionId);
        } catch (Throwable ignored) {
            nativeEqualizer = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            try {
                nativeLoudnessEnhancer = new LoudnessEnhancer(sessionId);
            } catch (Throwable ignored) {
                nativeLoudnessEnhancer = null;
            }
        }
    }

    private void applyNativeEqualizerSettings() {
        boolean eqOn = cachedEqEnabled;
        float preampDb = eqOn ? cachedEqPreampDb : 0f;
        float[] gains = cachedEqGains;

        if (nativeEqualizer != null) {
            try {
                short numBands = nativeEqualizer.getNumberOfBands();
                short[] range = nativeEqualizer.getBandLevelRange();
                short minMb = range != null && range.length >= 2 ? range[0] : (short) -1500;
                short maxMb = range != null && range.length >= 2 ? range[1] : (short) 1500;
                float negPreampOffset = preampDb < 0f ? preampDb : 0f;

                for (short b = 0; b < numBands; b++) {
                    double centerHz = Math.max(20.0, nativeEqualizer.getCenterFreq(b) / 1000.0);
                    double interpDb = eqOn ? interpolate32BandGain(gains, centerHz) + negPreampOffset : 0.0;
                    int mb = (int) Math.round(interpDb * 100.0);
                    short clampedMb = (short) Math.max(minMb, Math.min(maxMb, mb));
                    nativeEqualizer.setBandLevel(b, clampedMb);
                }
                nativeEqualizer.setEnabled(eqOn);
            } catch (Throwable ignored) {}
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT && nativeLoudnessEnhancer != null) {
            try {
                if (eqOn && preampDb > 0.05f) {
                    nativeLoudnessEnhancer.setTargetGain(Math.round(preampDb * 100f));
                    nativeLoudnessEnhancer.setEnabled(true);
                } else {
                    nativeLoudnessEnhancer.setTargetGain(0);
                    nativeLoudnessEnhancer.setEnabled(false);
                }
            } catch (Throwable ignored) {}
        }
    }

    private void releaseNativeEqualizer() {
        if (nativeEqualizer != null) {
            try {
                nativeEqualizer.release();
            } catch (Throwable ignored) {}
            nativeEqualizer = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT && nativeLoudnessEnhancer != null) {
            try {
                nativeLoudnessEnhancer.release();
            } catch (Throwable ignored) {}
            nativeLoudnessEnhancer = null;
        }
    }

    private static double interpolate32BandGain(float[] gains, double targetHz) {
        if (gains == null || gains.length != EQ_32_FREQS.length) return 0.0;
        if (targetHz <= EQ_32_FREQS[0]) return gains[0];
        int last = EQ_32_FREQS.length - 1;
        if (targetHz >= EQ_32_FREQS[last]) return gains[last];
        double logTarget = Math.log10(targetHz);
        for (int i = 0; i < last; i++) {
            double f0 = EQ_32_FREQS[i];
            double f1 = EQ_32_FREQS[i + 1];
            if (targetHz >= f0 && targetHz <= f1) {
                double l0 = Math.log10(f0);
                double l1 = Math.log10(f1);
                double frac = l1 > l0 ? (logTarget - l0) / (l1 - l0) : 0.0;
                return gains[i] + (gains[i + 1] - gains[i]) * frac;
            }
        }
        return 0.0;
    }

    private void scheduleServiceKeepAlive() {
        keepAliveHandler.removeCallbacks(serviceKeepAliveTask);
        long delay = nativePlayerActive ? NATIVE_PROGRESS_INTERVAL_MS : SERVICE_KEEP_ALIVE_INTERVAL_MS;
        keepAliveHandler.postDelayed(serviceKeepAliveTask, delay);
    }

    private void stopServiceKeepAlive() {
        keepAliveHandler.removeCallbacks(serviceKeepAliveTask);
    }

    private void acquirePlaybackResources() {
        if (wakeLock != null && !wakeLock.isHeld()) {
            try {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            } catch (Exception ignored) {}
        }
        if (wifiLock != null && !wifiLock.isHeld()) {
            try {
                wifiLock.acquire();
            } catch (Exception ignored) {}
        }
    }

    private void releasePlaybackResources() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try {
                wifiLock.release();
            } catch (Exception ignored) {}
        }
    }

    private void updateSessionState() {
        if (mediaSession == null) return;

        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_SEEK_TO
            | PlaybackState.ACTION_STOP;

        int state = currentIsPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState playbackState = new PlaybackState.Builder()
            .setActions(actions)
            .setState(state, currentPositionMs, currentIsPlaying ? pendingRate : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);

        MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs);

        if (currentArtworkBitmap != null && !currentArtworkBitmap.isRecycled()) {
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentArtworkBitmap);
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, currentArtworkBitmap);
        }

        mediaSession.setMetadata(metaBuilder.build());
    }

    private PendingIntent serviceActionIntent(String action, int reqCode) {
        Intent i = new Intent(this, MediaPlaybackService.class);
        i.setAction(action);
        return PendingIntent.getService(
            this,
            reqCode,
            i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void publishNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification.Action prevAction = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_previous),
            "Anterior",
            serviceActionIntent(ACTION_PREV, 101)
        ).build();

        Notification.Action playPauseAction = new Notification.Action.Builder(
            Icon.createWithResource(
                this,
                currentIsPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
            ),
            currentIsPlaying ? "Pausar" : "Reproducir",
            serviceActionIntent(ACTION_PLAY_PAUSE, 102)
        ).build();

        Notification.Action nextAction = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_next),
            "Siguiente",
            serviceActionIntent(ACTION_NEXT, 103)
        ).build();

        builder
            .setSmallIcon(R.drawable.ic_melodic_note)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist.isEmpty() ? currentAlbum : currentArtist)
            .setSubText(currentAlbum.isEmpty() ? null : currentAlbum)
            .setContentIntent(contentIntent)
            .setOngoing(currentIsPlaying || nativePlayerActive)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(prevAction)
            .addAction(playPauseAction)
            .addAction(nextAction)
            .setStyle(
                new Notification.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            );

        if (currentArtworkBitmap != null && !currentArtworkBitmap.isRecycled()) {
            builder.setLargeIcon(currentArtworkBitmap);
        }

        Notification notification = builder.build();

        if (currentIsPlaying || !userPaused || nativePlayerActive) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    );
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
                foregroundStarted = true;
            } catch (Exception ignored) {
                if (notificationManager != null) {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                }
            }
        } else {
            if (foregroundStarted) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_DETACH);
                }
                foregroundStarted = false;
            }
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, notification);
            }
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep playing when music is active or handed to the native MediaPlayer
        if (!currentIsPlaying && !nativePlayerActive && userPaused) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            stopSelf();
        } else if (!nativePlayerActive && isPlaybackActive && !userPaused && hasCacheableNativeSource()) {
            startNativePlayback(
                cachedSourceUrl,
                cachedMediaStoreId,
                getEstimatedCachedPositionMs(),
                cachedVolume,
                cachedPlaybackRate
            );
        }
        super.onTaskRemoved(rootIntent);
    }

    private void loadArtworkAsync(final String coverSource) {
        if (artExecutor == null || coverSource == null || coverSource.isEmpty()) return;
        artExecutor.execute(() -> {
            Bitmap decoded = null;
            try {
                if (coverSource.startsWith("data:image/")) {
                    int comma = coverSource.indexOf(',');
                    if (comma > 0) {
                        byte[] raw = Base64.decode(coverSource.substring(comma + 1), Base64.DEFAULT);
                        decoded = decodeBoundedBitmap(raw);
                    }
                } else if (coverSource.startsWith("http://") || coverSource.startsWith("https://")) {
                    HttpURLConnection conn = (HttpURLConnection) new URL(coverSource).openConnection();
                    conn.setConnectTimeout(4500);
                    conn.setReadTimeout(4500);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android)");
                    try {
                        if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                            try (InputStream is = conn.getInputStream()) {
                                Bitmap rawBmp = BitmapFactory.decodeStream(is);
                                if (rawBmp != null) {
                                    decoded = scaleDownIfLarge(rawBmp, 512);
                                }
                            }
                        }
                    } finally {
                        conn.disconnect();
                    }
                }
            } catch (Exception ignored) {
                decoded = null;
            }

            if (decoded != null && coverSource.equals(currentCoverUrl)) {
                final Bitmap finalBmp = decoded;
                currentArtworkBitmap = finalBmp;
                updateSessionState();
                publishNotification();
            }
        });
    }

    private static Bitmap decodeBoundedBitmap(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (maxDim / sample > 512) {
            sample *= 2;
        }
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        return bmp != null ? scaleDownIfLarge(bmp, 512) : null;
    }

    private static Bitmap scaleDownIfLarge(Bitmap bmp, int maxSize) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        if (w <= maxSize && h <= maxSize) return bmp;
        float ratio = Math.min((float) maxSize / w, (float) maxSize / h);
        return Bitmap.createScaledBitmap(
            bmp,
            Math.max(1, Math.round(w * ratio)),
            Math.max(1, Math.round(h * ratio)),
            true
        );
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }

    private static float clampFloat(float v, float min, float max) {
        if (Float.isNaN(v) || Float.isInfinite(v)) return min;
        return Math.max(min, Math.min(max, v));
    }

    @Override
    public void onDestroy() {
        if (runningInstance == this) {
            runningInstance = null;
        }
        stopNativePlaybackInternal(false);
        isPlaybackActive = false;
        userPaused = true;
        stopServiceKeepAlive();
        releasePlaybackResources();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        if (artExecutor != null) {
            artExecutor.shutdownNow();
            artExecutor = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
