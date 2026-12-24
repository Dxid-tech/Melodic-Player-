package app.melodic.player;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Size;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MelodicLoopbackServer {

    private static final String USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    public interface AuthCallbackListener {
        void onAuthComplete(String nonce, org.json.JSONObject payload);
    }

    private final Context appContext;
    private ServerSocket serverSocket;
    private ServerSocket ipv6ServerSocket;
    private ExecutorService acceptExecutor;
    private ExecutorService ipv6AcceptExecutor;
    private ExecutorService requestExecutor;
    private volatile boolean running = false;
    private volatile int port = 0;
    private volatile AuthCallbackListener authCallbackListener;

    public MelodicLoopbackServer(Context context) {
        this.appContext = context.getApplicationContext();
    }

    public void setAuthCallbackListener(AuthCallbackListener listener) {
        this.authCallbackListener = listener;
    }

    public synchronized int start() {
        if (running && port > 0 && serverSocket != null && !serverSocket.isClosed()) {
            return port;
        }
        try {
            InetAddress loopback = InetAddress.getByName("127.0.0.1");
            serverSocket = new ServerSocket(0, 50, loopback);
            port = serverSocket.getLocalPort();
            running = true;
            requestExecutor = Executors.newCachedThreadPool();
            acceptExecutor = Executors.newSingleThreadExecutor();
            acceptExecutor.execute(() -> acceptLoop(serverSocket));
            try {
                InetAddress loopback6 = InetAddress.getByName("::1");
                ipv6ServerSocket = new ServerSocket(port, 50, loopback6);
                ipv6AcceptExecutor = Executors.newSingleThreadExecutor();
                ipv6AcceptExecutor.execute(() -> acceptLoop(ipv6ServerSocket));
            } catch (Exception ignored) {
                ipv6ServerSocket = null;
            }
            return port;
        } catch (IOException e) {
            running = false;
            port = 0;
            return 0;
        }
    }

    public int getPort() {
        return port;
    }

    public String getOrigin() {
        int p = port > 0 ? port : start();
        return p > 0 ? "http://127.0.0.1:" + p : "";
    }

    public String getLocalhostOrigin() {
        int p = port > 0 ? port : start();
        return p > 0 ? "http://localhost:" + p : "";
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {}
            serverSocket = null;
        }
        if (ipv6ServerSocket != null) {
            try {
                ipv6ServerSocket.close();
            } catch (IOException ignored) {}
            ipv6ServerSocket = null;
        }
        if (acceptExecutor != null) {
            acceptExecutor.shutdownNow();
            acceptExecutor = null;
        }
        if (ipv6AcceptExecutor != null) {
            ipv6AcceptExecutor.shutdownNow();
            ipv6AcceptExecutor = null;
        }
        if (requestExecutor != null) {
            requestExecutor.shutdownNow();
            requestExecutor = null;
        }
        port = 0;
    }

    private void acceptLoop(ServerSocket socket) {
        while (running && socket != null && !socket.isClosed()) {
            try {
                Socket client = socket.accept();
                if (requestExecutor != null && !requestExecutor.isShutdown()) {
                    requestExecutor.execute(() -> handleClient(client));
                } else {
                    client.close();
                }
            } catch (IOException ignored) {
                if (!running) break;
            }
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(30000);
            InputStream rawIn = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();

            String requestLine = readLine(rawIn);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Bad Request".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String method = parts[0].toUpperCase(Locale.ROOT);
            String fullTarget = parts[1];

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(rawIn)) != null && !line.isEmpty()) {
                int colon = line.indexOf(':');
                if (colon > 0) {
                    headers.put(
                        line.substring(0, colon).trim().toLowerCase(Locale.ROOT),
                        line.substring(colon + 1).trim()
                    );
                }
            }

            if ("OPTIONS".equals(method)) {
                writeHeaders(out, 204, "No Content", null, 0, null);
                out.flush();
                return;
            }

            boolean isPost = "POST".equals(method);
            if (!"GET".equals(method) && !"HEAD".equals(method) && !isPost) {
                sendSimpleResponse(out, 405, "Method Not Allowed", "text/plain", "Method Not Allowed".getBytes(StandardCharsets.UTF_8));
                return;
            }

            boolean headOnly = "HEAD".equals(method);
            String path = fullTarget;
            String query = "";
            int qIdx = fullTarget.indexOf('?');
            if (qIdx >= 0) {
                path = fullTarget.substring(0, qIdx);
                query = fullTarget.substring(qIdx + 1);
            }
            Map<String, String> params = parseQuery(query);

            if (isPost) {
                if ("/google-auth-complete".equals(path) || "/google-auth-cancel".equals(path)) {
                    handleAuthCallbackPost(rawIn, out, headers, "/google-auth-cancel".equals(path));
                } else {
                    sendSimpleResponse(out, 404, "Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
                }
                return;
            }

            if ("/health".equals(path)) {
                sendSimpleResponse(out, 200, "OK", "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
            } else if ("/local-media".equals(path)) {
                handleLocalMedia(out, params, headers, headOnly);
            } else if ("/local-art".equals(path)) {
                handleLocalArt(out, params, headOnly);
            } else if ("/local-lyrics".equals(path)) {
                handleLocalLyrics(out, params, headOnly);
            } else if ("/local-meta".equals(path)) {
                handleLocalMeta(out, params, headOnly);
            } else if ("/saf-media".equals(path)) {
                handleSafMedia(out, params, headers, headOnly);
            } else if ("/saf-art".equals(path)) {
                handleSafArt(out, params, headOnly);
            } else if ("/saf-lyrics".equals(path)) {
                handleSafLyrics(out, params, headOnly);
            } else if ("/saf-meta".equals(path)) {
                handleSafMeta(out, params, headOnly);
            } else if ("/proxy".equals(path)) {
                handleRemoteProxy(out, params, headers, headOnly);
            } else if ("/auth-bridge".equals(path) || "/".equals(path)) {
                handlePublicAsset(out, "/index.html", headOnly, true);
            } else if (path.startsWith("/assets/") || "/favicon.ico".equals(path)) {
                handlePublicAsset(out, path, headOnly, false);
            } else {
                sendSimpleResponse(out, 404, "Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
            // Connection closed by WebView audio element during seek/skip
        }
    }

    private void handleAuthCallbackPost(
        InputStream rawIn,
        OutputStream out,
        Map<String, String> headers,
        boolean isCancel
    ) throws IOException {
        int contentLen = 0;
        try {
            String cl = headers.get("content-length");
            if (cl != null) contentLen = Math.max(0, Math.min(65536, Integer.parseInt(cl.trim())));
        } catch (NumberFormatException ignored) {}

        byte[] buf = new byte[contentLen];
        int readTotal = 0;
        while (readTotal < contentLen) {
            int r = rawIn.read(buf, readTotal, contentLen - readTotal);
            if (r == -1) break;
            readTotal += r;
        }
        String bodyStr = new String(buf, 0, readTotal, StandardCharsets.UTF_8);
        try {
            org.json.JSONObject json = bodyStr.trim().isEmpty()
                ? new org.json.JSONObject()
                : new org.json.JSONObject(bodyStr);
            if (isCancel) {
                json.put("cancelled", true);
            }
            String nonce = json.optString("nonce", "").trim();
            AuthCallbackListener listener = this.authCallbackListener;
            if (!nonce.isEmpty() && listener != null) {
                listener.onAuthComplete(nonce, json);
            }
            sendSimpleResponse(out, 200, "OK", "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            sendSimpleResponse(out, 400, "Bad Request", "application/json", "{\"error\":\"Invalid JSON\"}".getBytes(StandardCharsets.UTF_8));
        }
    }

    private void handlePublicAsset(OutputStream out, String rawPath, boolean headOnly, boolean noCache) throws IOException {
        String clean = rawPath == null ? "" : rawPath;
        if (clean.contains("..") || clean.contains("\\") || !clean.matches("^/[A-Za-z0-9_./-]+$")) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Bad Path".getBytes(StandardCharsets.UTF_8));
            return;
        }
        String assetPath = "public" + clean;
        try (InputStream is = appContext.getAssets().open(assetPath)) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int r;
            while ((r = is.read(buf)) != -1) {
                baos.write(buf, 0, r);
            }
            byte[] bytes = baos.toByteArray();
            String mime = guessAssetMime(clean);
            Map<String, String> extra = new HashMap<>();
            extra.put("Cache-Control", noCache ? "no-store, no-cache" : "public, max-age=3600");
            writeHeaders(out, 200, "OK", mime, bytes.length, extra);
            if (!headOnly && bytes.length > 0) {
                out.write(bytes);
            }
            out.flush();
        } catch (IOException e) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String guessAssetMime(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json; charset=utf-8";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private void handleLocalMedia(
        OutputStream out,
        Map<String, String> params,
        Map<String, String> reqHeaders,
        boolean headOnly
    ) throws IOException {
        String idRaw = params.get("id");
        long mediaId;
        try {
            mediaId = Long.parseLong(idRaw != null ? idRaw.trim() : "");
        } catch (NumberFormatException e) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Invalid media id".getBytes(StandardCharsets.UTF_8));
            return;
        }

        Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
        ContentResolver resolver = appContext.getContentResolver();
        String mimeType = resolver.getType(contentUri);
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "audio/mpeg";
        }

        AssetFileDescriptor afd = null;
        try {
            afd = resolver.openAssetFileDescriptor(contentUri, "r");
        } catch (Exception ignored) {}

        if (afd == null) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", "Audio not found".getBytes(StandardCharsets.UTF_8));
            return;
        }

        try (AssetFileDescriptor closeableAfd = afd; FileInputStream fis = closeableAfd.createInputStream()) {
            long totalLen = closeableAfd.getLength();
            if (totalLen <= 0) {
                try {
                    totalLen = fis.getChannel().size();
                } catch (Exception ignored) {}
            }

            String rangeHeader = reqHeaders.get("range");
            if (rangeHeader != null && totalLen > 0 && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
                String spec = rangeHeader.substring(6).split(",")[0].trim();
                String[] bounds = spec.split("-", -1);
                long start = 0;
                long end = totalLen - 1;
                try {
                    if (!bounds[0].isEmpty()) {
                        start = Long.parseLong(bounds[0]);
                    } else if (bounds.length > 1 && !bounds[1].isEmpty()) {
                        long suffix = Long.parseLong(bounds[1]);
                        start = Math.max(0, totalLen - suffix);
                    }
                    if (bounds.length > 1 && !bounds[1].isEmpty() && !bounds[0].isEmpty()) {
                        end = Math.min(totalLen - 1, Long.parseLong(bounds[1]));
                    }
                } catch (NumberFormatException e) {
                    start = 0;
                    end = totalLen - 1;
                }

                if (start < 0 || start >= totalLen || end < start) {
                    Map<String, String> extra = new HashMap<>();
                    extra.put("Content-Range", "bytes */" + totalLen);
                    writeHeaders(out, 416, "Range Not Satisfiable", "text/plain", 0, extra);
                    out.flush();
                    return;
                }

                long contentLen = (end - start) + 1;
                Map<String, String> extra = new HashMap<>();
                extra.put("Accept-Ranges", "bytes");
                extra.put("Content-Range", "bytes " + start + "-" + end + "/" + totalLen);
                writeHeaders(out, 206, "Partial Content", mimeType, contentLen, extra);

                if (!headOnly) {
                    long baseOffset = closeableAfd.getStartOffset();
                    if (baseOffset > 0 || start > 0) {
                        try {
                            fis.getChannel().position((baseOffset > 0 ? baseOffset : 0) + start);
                        } catch (Exception e) {
                            skipFully(fis, start);
                        }
                    }
                    copyBounded(fis, out, contentLen);
                }
                out.flush();
                return;
            }

            Map<String, String> extra = new HashMap<>();
            extra.put("Accept-Ranges", "bytes");
            writeHeaders(out, 200, "OK", mimeType, totalLen > 0 ? totalLen : -1, extra);
            if (!headOnly) {
                long baseOffset = closeableAfd.getStartOffset();
                if (baseOffset > 0) {
                    try {
                        fis.getChannel().position(baseOffset);
                    } catch (Exception ignored) {}
                }
                copyBounded(fis, out, totalLen > 0 ? totalLen : Long.MAX_VALUE);
            }
            out.flush();
        }
    }

    private void handleLocalArt(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        String idRaw = params.get("id");
        String albumIdRaw = params.get("albumId");
        long mediaId = -1;
        long albumId = -1;
        try {
            if (idRaw != null && !idRaw.isEmpty()) mediaId = Long.parseLong(idRaw.trim());
        } catch (NumberFormatException ignored) {}
        try {
            if (albumIdRaw != null && !albumIdRaw.isEmpty()) albumId = Long.parseLong(albumIdRaw.trim());
        } catch (NumberFormatException ignored) {}

        byte[] artBytes = null;
        String mime = "image/jpeg";

        if (mediaId >= 0) {
            Uri songUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    Bitmap thumb = appContext.getContentResolver().loadThumbnail(songUri, new Size(512, 512), null);
                    if (thumb != null) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        thumb.compress(Bitmap.CompressFormat.JPEG, 88, baos);
                        artBytes = baos.toByteArray();
                        thumb.recycle();
                    }
                } catch (Exception ignored) {}
            }

            if (artBytes == null) {
                MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                try {
                    mmr.setDataSource(appContext, songUri);
                    byte[] embedded = mmr.getEmbeddedPicture();
                    if (embedded != null && embedded.length > 0) {
                        artBytes = embedded;
                    }
                } catch (Exception ignored) {
                } finally {
                    try {
                        mmr.release();
                    } catch (Exception ignored) {}
                }
            }
        }

        if (artBytes == null && albumId > 0) {
            Uri albumArtUri = ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId);
            try (InputStream is = appContext.getContentResolver().openInputStream(albumArtUri)) {
                if (is != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int r;
                    while ((r = is.read(buf)) != -1) {
                        baos.write(buf, 0, r);
                    }
                    if (baos.size() > 0) {
                        artBytes = baos.toByteArray();
                    }
                }
            } catch (Exception ignored) {}
        }

        if (artBytes == null && mediaId >= 0) {
            File sidecarCover = findSidecarCoverFile(queryMediaFilePath(mediaId));
            if (sidecarCover != null) {
                byte[] loaded = readFileBounded(sidecarCover, 8 * 1024 * 1024);
                if (loaded != null && loaded.length > 0) {
                    artBytes = loaded;
                    mime = guessImageMimeByName(sidecarCover.getName());
                }
            }
        }

        if (artBytes == null || artBytes.length == 0) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }

        if (artBytes.length > 4 && (artBytes[0] & 0xFF) == 0x89 && artBytes[1] == 0x50) {
            mime = "image/png";
        } else if (
            artBytes.length > 12 &&
            artBytes[0] == 'R' && artBytes[1] == 'I' && artBytes[2] == 'F' && artBytes[3] == 'F' &&
            artBytes[8] == 'W' && artBytes[9] == 'E' && artBytes[10] == 'B' && artBytes[11] == 'P'
        ) {
            mime = "image/webp";
        }
        Map<String, String> extra = new HashMap<>();
        extra.put("Cache-Control", "public, max-age=86400");
        writeHeaders(out, 200, "OK", mime, artBytes.length, extra);
        if (!headOnly) {
            out.write(artBytes);
        }
        out.flush();
    }

    private void handleLocalLyrics(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        long mediaId = parseMediaIdParam(params.get("id"));
        if (mediaId < 0) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", new byte[0]);
            return;
        }

        File lyricsFile = findSidecarLyricsFile(queryMediaFilePath(mediaId));
        if (lyricsFile == null) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }

        byte[] data = readFileBounded(lyricsFile, 512 * 1024);
        if (data == null || data.length == 0) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }

        Map<String, String> extra = new HashMap<>();
        extra.put("X-Lyrics-File", sanitizeHeaderValue(lyricsFile.getName()));
        extra.put("Cache-Control", "no-store");
        writeHeaders(out, 200, "OK", "text/plain; charset=utf-8", data.length, extra);
        if (!headOnly) {
            out.write(data);
        }
        out.flush();
    }

    private void handleLocalMeta(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        long mediaId = parseMediaIdParam(params.get("id"));
        if (mediaId < 0) {
            sendSimpleResponse(out, 400, "Bad Request", "application/json", "{\"error\":\"Invalid id\"}".getBytes(StandardCharsets.UTF_8));
            return;
        }

        JSONObject json = new JSONObject();
        Uri songUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(appContext, songUri);
            putIfNotEmpty(json, "title", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
            putIfNotEmpty(json, "artist", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
            putIfNotEmpty(json, "album", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
            putIfNotEmpty(json, "albumArtist", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST));
            putIfNotEmpty(json, "genre", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE));
            putIfNotEmpty(json, "year", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR));
            putIfNotEmpty(json, "composer", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COMPOSER));
            putIfNotEmpty(json, "trackNumber", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER));
            putIfNotEmpty(json, "discNumber", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER));
            String durMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (durMs != null) {
                try {
                    long ms = Long.parseLong(durMs.trim());
                    if (ms > 0) json.put("duration", Math.round(ms / 1000.0));
                } catch (Exception ignored) {}
            }
            String bitrate = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE);
            if (bitrate != null) {
                try {
                    long bps = Long.parseLong(bitrate.trim());
                    if (bps > 0) json.put("bitrate", Math.round(bps / 1000.0));
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {}
        }

        String path = queryMediaFilePath(mediaId);
        File lyricsFile = findSidecarLyricsFile(path);
        File coverFile = findSidecarCoverFile(path);
        try {
            if (lyricsFile != null) json.put("sidecarLyricsFile", lyricsFile.getName());
            if (coverFile != null) json.put("sidecarCoverFile", coverFile.getName());
        } catch (Exception ignored) {}

        byte[] body = json.toString().getBytes(StandardCharsets.UTF_8);
        Map<String, String> extra = new HashMap<>();
        extra.put("Cache-Control", "private, max-age=300");
        writeHeaders(out, 200, "OK", "application/json; charset=utf-8", body.length, extra);
        if (!headOnly && body.length > 0) {
            out.write(body);
        }
        out.flush();
    }

    private static long parseMediaIdParam(String idRaw) {
        if (idRaw == null || idRaw.trim().isEmpty()) return -1;
        try {
            long id = Long.parseLong(idRaw.trim());
            return id >= 0 ? id : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static void putIfNotEmpty(JSONObject obj, String key, String value) {
        if (value == null) return;
        String trimmed = value.trim();
        if (trimmed.isEmpty()) return;
        try {
            obj.put(key, trimmed);
        } catch (Exception ignored) {}
    }

    @SuppressWarnings("deprecation")
    private String queryMediaFilePath(long mediaId) {
        if (mediaId < 0) return null;
        Uri uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
        String[] proj = new String[] { MediaStore.Audio.Media.DATA };
        Cursor cursor = null;
        try {
            cursor = appContext.getContentResolver().query(uri, proj, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                if (idx >= 0) {
                    String path = cursor.getString(idx);
                    if (path != null && !path.trim().isEmpty()) return path.trim();
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private static File findSidecarCoverFile(String audioPath) {
        String[] exts = new String[] { ".jpg", ".jpeg", ".png", ".webp" };
        String[] commonNames = new String[] {
            "cover", "folder", "front", "albumart", "album", "artwork", "portada", "caratula"
        };
        return findSidecarFile(audioPath, exts, commonNames, 8 * 1024 * 1024);
    }

    private static File findSidecarLyricsFile(String audioPath) {
        // Order matters: prefer synced .lrc before plain .txt
        String[] exts = new String[] { ".lrc", ".vtt", ".srt", ".txt" };
        return findSidecarFile(audioPath, exts, null, 512 * 1024);
    }

    private static File findSidecarFile(String audioPath, String[] exts, String[] commonNames, long maxBytes) {
        if (audioPath == null || audioPath.isEmpty()) return null;
        try {
            File audioFile = new File(audioPath);
            File parent = audioFile.getParentFile();
            if (parent == null || !parent.isDirectory() || !parent.canRead()) return null;

            String name = audioFile.getName();
            int dot = name.lastIndexOf('.');
            String baseLower = (dot > 0 ? name.substring(0, dot) : name).toLowerCase(Locale.ROOT).trim();

            File[] children = parent.listFiles();
            if (children == null || children.length == 0) return null;

            // 1. Exact track basename match in extension priority order
            for (String ext : exts) {
                String target = baseLower + ext;
                for (File f : children) {
                    if (!f.isFile() || !f.canRead()) continue;
                    long len = f.length();
                    if (len <= 0 || len > maxBytes) continue;
                    if (f.getName().toLowerCase(Locale.ROOT).equals(target)) {
                        return f;
                    }
                }
            }

            // 2. Common folder cover names (only when provided)
            if (commonNames != null) {
                for (String common : commonNames) {
                    for (String ext : exts) {
                        String target = common + ext;
                        for (File f : children) {
                            if (!f.isFile() || !f.canRead()) continue;
                            long len = f.length();
                            if (len <= 0 || len > maxBytes) continue;
                            if (f.getName().toLowerCase(Locale.ROOT).equals(target)) {
                                return f;
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static byte[] readFileBounded(File file, int maxBytes) {
        if (file == null || !file.isFile() || !file.canRead()) return null;
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int total = 0;
            int r;
            while ((r = fis.read(buf)) != -1) {
                total += r;
                if (total > maxBytes) return null;
                baos.write(buf, 0, r);
            }
            return baos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    private static String guessImageMimeByName(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        return "image/jpeg";
    }

    private static String sanitizeHeaderValue(String value) {
        if (value == null) return "";
        return value.replace('\r', ' ').replace('\n', ' ').replaceAll("[^\\x20-\\x7E]", "_");
    }

    private static Uri parseSafeContentUri(String rawUri) {
        if (rawUri == null || rawUri.trim().isEmpty()) return null;
        try {
            Uri uri = Uri.parse(rawUri.trim());
            if (!"content".equalsIgnoreCase(uri.getScheme())) return null;
            return uri;
        } catch (Exception e) {
            return null;
        }
    }

    private void handleSafMedia(
        OutputStream out,
        Map<String, String> params,
        Map<String, String> reqHeaders,
        boolean headOnly
    ) throws IOException {
        Uri contentUri = parseSafeContentUri(params.get("uri"));
        if (contentUri == null) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Invalid content uri".getBytes(StandardCharsets.UTF_8));
            return;
        }

        ContentResolver resolver = appContext.getContentResolver();
        String mimeType = resolver.getType(contentUri);
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }

        AssetFileDescriptor afd = null;
        try {
            afd = resolver.openAssetFileDescriptor(contentUri, "r");
        } catch (Exception ignored) {}

        if (afd == null) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", "Content not found".getBytes(StandardCharsets.UTF_8));
            return;
        }

        try (AssetFileDescriptor closeableAfd = afd; FileInputStream fis = closeableAfd.createInputStream()) {
            long totalLen = closeableAfd.getLength();
            if (totalLen <= 0) {
                try {
                    totalLen = fis.getChannel().size();
                } catch (Exception ignored) {}
            }

            String rangeHeader = reqHeaders.get("range");
            if (rangeHeader != null && totalLen > 0 && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
                String spec = rangeHeader.substring(6).split(",")[0].trim();
                String[] bounds = spec.split("-", -1);
                long start = 0;
                long end = totalLen - 1;
                try {
                    if (!bounds[0].isEmpty()) {
                        start = Long.parseLong(bounds[0]);
                    } else if (bounds.length > 1 && !bounds[1].isEmpty()) {
                        long suffix = Long.parseLong(bounds[1]);
                        start = Math.max(0, totalLen - suffix);
                    }
                    if (bounds.length > 1 && !bounds[1].isEmpty() && !bounds[0].isEmpty()) {
                        end = Math.min(totalLen - 1, Long.parseLong(bounds[1]));
                    }
                } catch (NumberFormatException e) {
                    start = 0;
                    end = totalLen - 1;
                }

                if (start < 0 || start >= totalLen || end < start) {
                    Map<String, String> extra = new HashMap<>();
                    extra.put("Content-Range", "bytes */" + totalLen);
                    writeHeaders(out, 416, "Range Not Satisfiable", "text/plain", 0, extra);
                    out.flush();
                    return;
                }

                long contentLen = (end - start) + 1;
                Map<String, String> extra = new HashMap<>();
                extra.put("Accept-Ranges", "bytes");
                extra.put("Content-Range", "bytes " + start + "-" + end + "/" + totalLen);
                writeHeaders(out, 206, "Partial Content", mimeType, contentLen, extra);

                if (!headOnly) {
                    long baseOffset = closeableAfd.getStartOffset();
                    if (baseOffset > 0 || start > 0) {
                        try {
                            fis.getChannel().position((baseOffset > 0 ? baseOffset : 0) + start);
                        } catch (Exception e) {
                            skipFully(fis, start);
                        }
                    }
                    copyBounded(fis, out, contentLen);
                }
                out.flush();
                return;
            }

            Map<String, String> extra = new HashMap<>();
            extra.put("Accept-Ranges", "bytes");
            writeHeaders(out, 200, "OK", mimeType, totalLen > 0 ? totalLen : -1, extra);
            if (!headOnly) {
                long baseOffset = closeableAfd.getStartOffset();
                if (baseOffset > 0) {
                    try {
                        fis.getChannel().position(baseOffset);
                    } catch (Exception ignored) {}
                }
                copyBounded(fis, out, totalLen > 0 ? totalLen : Long.MAX_VALUE);
            }
            out.flush();
        }
    }

    private void handleSafArt(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        Uri contentUri = parseSafeContentUri(params.get("uri"));
        if (contentUri == null) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", new byte[0]);
            return;
        }
        byte[] artBytes = null;
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(appContext, contentUri);
            byte[] embedded = mmr.getEmbeddedPicture();
            if (embedded != null && embedded.length > 0) {
                artBytes = embedded;
            }
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {}
        }

        if (artBytes == null || artBytes.length == 0) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }
        String mime = "image/jpeg";
        if (artBytes.length > 4 && (artBytes[0] & 0xFF) == 0x89 && artBytes[1] == 0x50) {
            mime = "image/png";
        } else if (
            artBytes.length > 12 &&
            artBytes[0] == 'R' && artBytes[1] == 'I' && artBytes[2] == 'F' && artBytes[3] == 'F' &&
            artBytes[8] == 'W' && artBytes[9] == 'E' && artBytes[10] == 'B' && artBytes[11] == 'P'
        ) {
            mime = "image/webp";
        }
        Map<String, String> extra = new HashMap<>();
        extra.put("Cache-Control", "public, max-age=86400");
        writeHeaders(out, 200, "OK", mime, artBytes.length, extra);
        if (!headOnly) {
            out.write(artBytes);
        }
        out.flush();
    }

    private void handleSafLyrics(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        Uri contentUri = parseSafeContentUri(params.get("uri"));
        if (contentUri == null) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", new byte[0]);
            return;
        }
        byte[] data = null;
        try (InputStream is = appContext.getContentResolver().openInputStream(contentUri);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            if (is != null) {
                byte[] buf = new byte[8192];
                int total = 0;
                int r;
                while ((r = is.read(buf)) != -1) {
                    total += r;
                    if (total > 512 * 1024) {
                        data = null;
                        break;
                    }
                    baos.write(buf, 0, r);
                    data = baos.toByteArray();
                }
            }
        } catch (Exception ignored) {}

        if (data == null || data.length == 0) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }
        Map<String, String> extra = new HashMap<>();
        extra.put("Cache-Control", "no-store");
        writeHeaders(out, 200, "OK", "text/plain; charset=utf-8", data.length, extra);
        if (!headOnly) {
            out.write(data);
        }
        out.flush();
    }

    private void handleSafMeta(OutputStream out, Map<String, String> params, boolean headOnly) throws IOException {
        Uri contentUri = parseSafeContentUri(params.get("uri"));
        if (contentUri == null) {
            sendSimpleResponse(out, 400, "Bad Request", "application/json", "{\"error\":\"Invalid uri\"}".getBytes(StandardCharsets.UTF_8));
            return;
        }
        JSONObject json = new JSONObject();
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(appContext, contentUri);
            putIfNotEmpty(json, "title", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
            putIfNotEmpty(json, "artist", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
            putIfNotEmpty(json, "album", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
            putIfNotEmpty(json, "albumArtist", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST));
            putIfNotEmpty(json, "genre", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE));
            putIfNotEmpty(json, "year", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR));
            putIfNotEmpty(json, "composer", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COMPOSER));
            putIfNotEmpty(json, "trackNumber", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER));
            putIfNotEmpty(json, "discNumber", mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER));
            String durMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (durMs != null) {
                try {
                    long ms = Long.parseLong(durMs.trim());
                    if (ms > 0) json.put("duration", Math.round(ms / 1000.0));
                } catch (Exception ignored) {}
            }
            String bitrate = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE);
            if (bitrate != null) {
                try {
                    long bps = Long.parseLong(bitrate.trim());
                    if (bps > 0) json.put("bitrate", Math.round(bps / 1000.0));
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {}
        }
        byte[] body = json.toString().getBytes(StandardCharsets.UTF_8);
        Map<String, String> extra = new HashMap<>();
        extra.put("Cache-Control", "private, max-age=300");
        writeHeaders(out, 200, "OK", "application/json; charset=utf-8", body.length, extra);
        if (!headOnly && body.length > 0) {
            out.write(body);
        }
        out.flush();
    }

    private void handleRemoteProxy(
        OutputStream out,
        Map<String, String> params,
        Map<String, String> reqHeaders,
        boolean headOnly
    ) throws IOException {
        String targetUrl = params.get("url");
        if (targetUrl == null || !isSafeExternalUrl(targetUrl)) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Invalid URL".getBytes(StandardCharsets.UTF_8));
            return;
        }

        HttpURLConnection conn = null;
        try {
            String currentUrl = targetUrl;
            for (int hop = 0; hop < 5; hop++) {
                if (!isSafeExternalUrl(currentUrl)) {
                    sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Blocked redirect".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(25000);
                conn.setRequestMethod(headOnly ? "HEAD" : "GET");
                conn.setRequestProperty("User-Agent", USER_AGENT);
                String range = reqHeaders.get("range");
                if (range != null && !range.isEmpty()) {
                    conn.setRequestProperty("Range", range);
                }
                int status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (location == null || location.isEmpty()) {
                        sendSimpleResponse(out, 502, "Bad Gateway", "text/plain", new byte[0]);
                        return;
                    }
                    currentUrl = new URL(new URL(currentUrl), location).toString();
                    continue;
                }

                String reason = conn.getResponseMessage();
                if (reason == null || reason.isEmpty()) reason = status == 206 ? "Partial Content" : "OK";
                String contentType = conn.getContentType();
                long contentLen = conn.getContentLengthLong();
                Map<String, String> extra = new HashMap<>();
                String acceptRanges = conn.getHeaderField("Accept-Ranges");
                if (acceptRanges != null) extra.put("Accept-Ranges", acceptRanges);
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null) extra.put("Content-Range", contentRange);

                writeHeaders(out, status, reason, contentType, contentLen, extra);
                if (!headOnly && status < 400) {
                    try (InputStream upIn = conn.getInputStream()) {
                        byte[] buf = new byte[16384];
                        int read;
                        while ((read = upIn.read(buf)) != -1) {
                            out.write(buf, 0, read);
                        }
                    }
                }
                out.flush();
                return;
            }
            sendSimpleResponse(out, 502, "Too Many Redirects", "text/plain", new byte[0]);
        } catch (IOException e) {
            try {
                sendSimpleResponse(out, 502, "Bad Gateway", "text/plain", new byte[0]);
            } catch (IOException ignored) {}
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static boolean isSafeExternalUrl(String rawUrl) {
        try {
            URL u = new URL(rawUrl);
            String proto = u.getProtocol().toLowerCase(Locale.ROOT);
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = u.getHost().toLowerCase(Locale.ROOT);
            if (
                host.isEmpty() ||
                "localhost".equals(host) ||
                "127.0.0.1".equals(host) ||
                "0.0.0.0".equals(host) ||
                "::1".equals(host) ||
                host.startsWith("10.") ||
                host.startsWith("192.168.") ||
                host.startsWith("169.254.") ||
                host.matches("^172\\.(1[6-9]|2\\d|3[0-1])\\..*") ||
                host.endsWith(".local") ||
                host.endsWith(".internal")
            ) {
                return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void writeHeaders(
        OutputStream out,
        int status,
        String reason,
        String contentType,
        long contentLength,
        Map<String, String> extra
    ) throws IOException {
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        sb.append("Access-Control-Allow-Origin: *\r\n");
        sb.append("Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\r\n");
        sb.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");
        sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\n");
        sb.append("Cross-Origin-Resource-Policy: cross-origin\r\n");
        sb.append("Connection: close\r\n");
        if (contentType != null && !contentType.isEmpty()) {
            sb.append("Content-Type: ").append(contentType).append("\r\n");
        }
        if (contentLength >= 0) {
            sb.append("Content-Length: ").append(contentLength).append("\r\n");
        }
        if (extra != null) {
            for (Map.Entry<String, String> e : extra.entrySet()) {
                if (e.getValue() != null) {
                    sb.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
                }
            }
        }
        sb.append("\r\n");
        out.write(sb.toString().getBytes(StandardCharsets.US_ASCII));
    }

    private static void sendSimpleResponse(
        OutputStream out,
        int status,
        String reason,
        String contentType,
        byte[] body
    ) throws IOException {
        writeHeaders(out, status, reason, contentType, body.length, null);
        if (body.length > 0) {
            out.write(body);
        }
        out.flush();
    }

    private static void copyBounded(InputStream in, OutputStream out, long remaining) throws IOException {
        byte[] buf = new byte[16384];
        while (remaining > 0) {
            int toRead = (int) Math.min(buf.length, remaining);
            int read = in.read(buf, 0, toRead);
            if (read == -1) break;
            out.write(buf, 0, read);
            remaining -= read;
        }
    }

    private static void skipFully(InputStream in, long bytes) throws IOException {
        long left = bytes;
        while (left > 0) {
            long skipped = in.skip(left);
            if (skipped <= 0) {
                if (in.read() == -1) break;
                left--;
            } else {
                left -= skipped;
            }
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(128);
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') baos.write(b);
        }
        if (b == -1 && baos.size() == 0) return null;
        return baos.toString(StandardCharsets.UTF_8.name());
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        for (String pair : query.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                String k = decode(pair.substring(0, eq));
                String v = decode(pair.substring(eq + 1));
                map.put(k, v);
            } else if (!pair.isEmpty()) {
                map.put(decode(pair), "");
            }
        }
        return map;
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return s;
        }
    }
}
