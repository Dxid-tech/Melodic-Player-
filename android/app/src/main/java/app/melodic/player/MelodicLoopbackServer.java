package app.melodic.player;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Point;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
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

            if (artBytes == null) {
                artBytes = extractEmbeddedArtDirect(songUri);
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

        mime = detectImageMime(artBytes, mime);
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
            enrichJsonWithCodecInfo(json, songUri, mmr);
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
        String[] exts = new String[] { ".jpg", ".jpeg", ".jfif", ".png", ".webp", ".gif", ".bmp" };
        String[] commonNames = new String[] {
            "cover", "folder", "front", "albumart", "album", "artwork", "portada", "caratula", "thumb", "disc"
        };
        File direct = findSidecarFile(audioPath, exts, commonNames, 8 * 1024 * 1024);
        if (direct != null) return direct;
        if (audioPath == null || audioPath.isEmpty()) return null;
        try {
            File audioFile = new File(audioPath);
            File parent = audioFile.getParentFile();
            if (parent != null && parent.isDirectory() && parent.canRead()) {
                File[] children = parent.listFiles();
                if (children != null) {
                    File best = pickBestImageInDirectory(children, exts, 8 * 1024 * 1024);
                    if (best != null) return best;
                }
                File grandParent = parent.getParentFile();
                if (grandParent != null && grandParent.isDirectory() && grandParent.canRead()) {
                    File[] parentChildren = grandParent.listFiles();
                    if (parentChildren != null) {
                        return pickBestImageInDirectory(parentChildren, exts, 8 * 1024 * 1024);
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static File pickBestImageInDirectory(File[] files, String[] exts, long maxBytes) {
        File best = null;
        int bestScore = -1;
        for (File f : files) {
            if (!f.isFile() || !f.canRead()) continue;
            long len = f.length();
            if (len <= 0 || len > maxBytes) continue;
            String lower = f.getName().toLowerCase(Locale.ROOT);
            boolean hasImgExt = false;
            for (String ext : exts) {
                if (lower.endsWith(ext)) {
                    hasImgExt = true;
                    break;
                }
            }
            if (!hasImgExt) continue;
            int dot = lower.lastIndexOf('.');
            String base = dot > 0 ? lower.substring(0, dot) : lower;
            boolean avoid = base.matches(".*(back|rear|tray|matrix|obi|spine).*");
            int score = 10;
            if (base.matches("^(cover|folder|front|albumart|album|artwork|portada|caratula)$")) score = 100;
            else if (base.matches(".*(cover|folder|front|albumart|artwork|portada|caratula).*") && !avoid) score = 85;
            else if (base.matches("^(thumb|disc|cd|booklet|sleeve)$")) score = 70;
            else if (avoid) score = 15;
            if (score > bestScore) {
                bestScore = score;
                best = f;
            }
        }
        return best;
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
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".bmp")) return "image/bmp";
        if (lower.endsWith(".avif")) return "image/avif";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
        return "image/jpeg";
    }

    private static String detectImageMime(byte[] bytes, String fallbackMime) {
        if (bytes != null && bytes.length > 4) {
            if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8) return "image/jpeg";
            if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47) return "image/png";
            if (bytes[0] == 'G' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == '8') return "image/gif";
            if (bytes[0] == 'B' && bytes[1] == 'M') return "image/bmp";
            if (
                bytes.length > 12 &&
                bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F' &&
                bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P'
            ) {
                return "image/webp";
            }
            if (
                bytes.length > 12 &&
                bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p' &&
                bytes[8] == 'a' && bytes[9] == 'v' && bytes[10] == 'i' && bytes[11] == 'f'
            ) {
                return "image/avif";
            }
        }
        return (fallbackMime != null && !fallbackMime.isEmpty()) ? fallbackMime : "image/jpeg";
    }

    private byte[] extractEmbeddedArtDirect(Uri contentUri) {
        if (contentUri == null) return null;
        try (InputStream is = appContext.getContentResolver().openInputStream(contentUri)) {
            if (is == null) return null;
            byte[] head = readStreamBounded(is, 6 * 1024 * 1024);
            if (head == null || head.length < 16) return null;

            // FLAC stream
            if (head[0] == 'f' && head[1] == 'L' && head[2] == 'a' && head[3] == 'C') {
                return extractFlacPicture(head, 4);
            }
            // ID3v2 tag (MP3, WAV/AIFF-wrapped or DSF/FLAC prepended)
            if (head[0] == 'I' && head[1] == 'D' && head[2] == '3' && head.length >= 10) {
                byte[] id3Art = extractId3v2Picture(head);
                if (id3Art != null) return id3Art;
            }
            // OGG container (METADATA_BLOCK_PICTURE=)
            if (head[0] == 'O' && head[1] == 'g' && head[2] == 'g' && head[3] == 'S') {
                byte[] oggArt = extractOggPicture(head);
                if (oggArt != null) return oggArt;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static byte[] readStreamBounded(InputStream is, int maxBytes) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int total = 0;
        int r;
        while (total < maxBytes && (r = is.read(buf, 0, Math.min(buf.length, maxBytes - total))) != -1) {
            baos.write(buf, 0, r);
            total += r;
        }
        return baos.toByteArray();
    }

    private static byte[] extractFlacPicture(byte[] data, int offset) {
        int pos = offset;
        while (pos + 4 <= data.length) {
            int header = data[pos] & 0xFF;
            boolean isLast = (header & 0x80) != 0;
            int blockType = header & 0x7F;
            int blockLen = ((data[pos + 1] & 0xFF) << 16) | ((data[pos + 2] & 0xFF) << 8) | (data[pos + 3] & 0xFF);
            pos += 4;
            if (blockLen <= 0 || pos + blockLen > data.length) break;
            if (blockType == 6) {
                byte[] pic = parseFlacPictureBlock(data, pos, pos + blockLen);
                if (pic != null) return pic;
            }
            pos += blockLen;
            if (isLast) break;
        }
        return null;
    }

    private static byte[] parseFlacPictureBlock(byte[] data, int start, int end) {
        int p = start;
        if (p + 32 > end) return null;
        p += 4; // pictureType
        int mimeLen = readUInt32BE(data, p);
        p += 4 + Math.max(0, mimeLen);
        if (p + 4 > end) return null;
        int descLen = readUInt32BE(data, p);
        p += 4 + Math.max(0, descLen) + 16; // skip width, height, depth, colors
        if (p + 4 > end) return null;
        int picLen = readUInt32BE(data, p);
        p += 4;
        if (picLen <= 0 || p + picLen > end) return null;
        byte[] out = new byte[picLen];
        System.arraycopy(data, p, out, 0, picLen);
        return out;
    }

    private static byte[] extractId3v2Picture(byte[] data) {
        int major = data[3] & 0xFF;
        int flags = data[5] & 0xFF;
        int tagSize = ((data[6] & 0x7F) << 21) | ((data[7] & 0x7F) << 14) | ((data[8] & 0x7F) << 7) | (data[9] & 0x7F);
        int limit = Math.min(data.length, 10 + tagSize);
        int pos = 10;
        if ((flags & 0x40) != 0 && pos + 4 <= limit) {
            int extSize = (major == 4)
                ? (((data[pos] & 0x7F) << 21) | ((data[pos + 1] & 0x7F) << 14) | ((data[pos + 2] & 0x7F) << 7) | (data[pos + 3] & 0x7F))
                : readUInt32BE(data, pos);
            pos += Math.max(4, extSize);
        }
        int frameHdrLen = major == 2 ? 6 : 10;
        while (pos + frameHdrLen <= limit) {
            if (data[pos] == 0) break;
            String frameId = new String(data, pos, major == 2 ? 3 : 4, StandardCharsets.ISO_8859_1);
            int frameSize;
            if (major == 2) {
                frameSize = ((data[pos + 3] & 0xFF) << 16) | ((data[pos + 4] & 0xFF) << 8) | (data[pos + 5] & 0xFF);
            } else if (major == 4) {
                frameSize = ((data[pos + 4] & 0x7F) << 21) | ((data[pos + 5] & 0x7F) << 14) | ((data[pos + 6] & 0x7F) << 7) | (data[pos + 7] & 0x7F);
            } else {
                frameSize = readUInt32BE(data, pos + 4);
            }
            pos += frameHdrLen;
            if (frameSize <= 0 || pos + frameSize > limit) break;

            if ("APIC".equals(frameId) || "PIC".equals(frameId)) {
                int p = pos;
                int fEnd = pos + frameSize;
                int enc = data[p++] & 0xFF;
                if ("PIC".equals(frameId)) {
                    p += 3; // 3-byte image format
                } else {
                    while (p < fEnd && data[p] != 0) p++;
                    p++; // null byte after MIME
                }
                if (p < fEnd) p++; // picture type
                boolean utf16 = (enc == 1 || enc == 2);
                if (utf16) {
                    while (p + 1 < fEnd && !(data[p] == 0 && data[p + 1] == 0)) p += 2;
                    p += 2;
                } else {
                    while (p < fEnd && data[p] != 0) p++;
                    p++;
                }
                if (p < fEnd) {
                    byte[] out = new byte[fEnd - p];
                    System.arraycopy(data, p, out, 0, out.length);
                    return out;
                }
            }
            pos += frameSize;
        }
        return null;
    }

    private static byte[] extractOggPicture(byte[] data) {
        // Reassemble logical packet payloads across OggS pages up to first 2MB
        ByteArrayOutputStream packetStream = new ByteArrayOutputStream();
        int pos = 0;
        int limit = Math.min(data.length, 2 * 1024 * 1024);
        while (pos + 27 <= limit) {
            if (data[pos] != 'O' || data[pos + 1] != 'g' || data[pos + 2] != 'g' || data[pos + 3] != 'S') break;
            int segCount = data[pos + 26] & 0xFF;
            if (pos + 27 + segCount > limit) break;
            int bodyLen = 0;
            for (int i = 0; i < segCount; i++) {
                bodyLen += (data[pos + 27 + i] & 0xFF);
            }
            int bodyStart = pos + 27 + segCount;
            if (bodyStart + bodyLen > limit) break;
            packetStream.write(data, bodyStart, bodyLen);
            pos = bodyStart + bodyLen;
        }
        byte[] joined = packetStream.toByteArray();
        String key = "METADATA_BLOCK_PICTURE=";
        byte[] keyBytes = key.getBytes(StandardCharsets.US_ASCII);
        int idx = indexOfBytes(joined, keyBytes);
        if (idx < 0) return null;
        int valStart = idx + keyBytes.length;
        int valEnd = valStart;
        while (valEnd < joined.length) {
            byte b = joined[valEnd];
            if (b == 0 || b < 0x20 || b == '=' && valEnd - valStart > 16) {
                // Keep trailing '=' padding of base64
                if (b != '=') break;
            }
            if ((b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9') || b == '+' || b == '/' || b == '=' || b == '-' || b == '_') {
                valEnd++;
            } else {
                break;
            }
        }
        if (valEnd - valStart < 32) return null;
        try {
            String b64 = new String(joined, valStart, valEnd - valStart, StandardCharsets.US_ASCII);
            byte[] block = Base64.decode(b64, Base64.DEFAULT);
            return parseFlacPictureBlock(block, 0, block.length);
        } catch (Exception e) {
            return null;
        }
    }

    private static int indexOfBytes(byte[] hay, byte[] needle) {
        for (int i = 0; i <= hay.length - needle.length; i++) {
            boolean match = true;
            for (int j = 0; j < needle.length; j++) {
                if ((hay[i + j] | 0x20) != (needle[j] | 0x20)) {
                    match = false;
                    break;
                }
            }
            if (match) return i;
        }
        return -1;
    }

    private static int readUInt32BE(byte[] b, int p) {
        return ((b[p] & 0xFF) << 24) | ((b[p + 1] & 0xFF) << 16) | ((b[p + 2] & 0xFF) << 8) | (b[p + 3] & 0xFF);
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

    private String queryContentDisplayName(ContentResolver resolver, Uri contentUri) {
        try (Cursor c = resolver.query(
            contentUri,
            new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
            null,
            null,
            null
        )) {
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null && !n.trim().isEmpty()) return n.trim();
            }
        } catch (Exception ignored) {}
        return "";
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
        if (mimeType == null || mimeType.trim().isEmpty() || "application/octet-stream".equalsIgnoreCase(mimeType.trim())) {
            String displayName = queryContentDisplayName(resolver, contentUri).toLowerCase(Locale.ROOT);
            if (displayName.endsWith(".jpg") || displayName.endsWith(".jpeg") || displayName.endsWith(".jfif")) mimeType = "image/jpeg";
            else if (displayName.endsWith(".png")) mimeType = "image/png";
            else if (displayName.endsWith(".webp")) mimeType = "image/webp";
            else if (displayName.endsWith(".gif")) mimeType = "image/gif";
            else if (displayName.endsWith(".bmp")) mimeType = "image/bmp";
            else if (displayName.endsWith(".avif")) mimeType = "image/avif";
            else if (displayName.endsWith(".svg")) mimeType = "image/svg+xml";
            else if (displayName.endsWith(".ico")) mimeType = "image/x-icon";
            else mimeType = inferAudioContentType(displayName, mimeType);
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
        String fallbackMime = "image/jpeg";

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

        if (artBytes == null) {
            artBytes = extractEmbeddedArtDirect(contentUri);
        }

        if (artBytes == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                Bitmap thumb = DocumentsContract.getDocumentThumbnail(
                    appContext.getContentResolver(),
                    contentUri,
                    new Point(512, 512),
                    null
                );
                if (thumb != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    thumb.compress(Bitmap.CompressFormat.JPEG, 88, baos);
                    artBytes = baos.toByteArray();
                    thumb.recycle();
                }
            } catch (Exception ignored) {}
        }

        if (artBytes == null || artBytes.length == 0) {
            Uri fallbackUri = parseSafeContentUri(params.get("fallback"));
            if (fallbackUri != null) {
                try (InputStream is = appContext.getContentResolver().openInputStream(fallbackUri)) {
                    if (is != null) {
                        byte[] loaded = readStreamBounded(is, 8 * 1024 * 1024);
                        if (loaded != null && loaded.length > 0) {
                            artBytes = loaded;
                            fallbackMime = guessImageMimeByName(queryContentDisplayName(appContext.getContentResolver(), fallbackUri));
                        }
                    }
                } catch (Exception ignored) {}
            }
        }

        if (artBytes == null || artBytes.length == 0) {
            sendSimpleResponse(out, 404, "Not Found", "text/plain", new byte[0]);
            return;
        }
        String mime = detectImageMime(artBytes, fallbackMime);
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
            enrichJsonWithCodecInfo(json, contentUri, mmr);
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

    private void enrichJsonWithCodecInfo(JSONObject json, Uri contentUri, MediaMetadataRetriever mmr) {
        String mime = null;
        int sampleRate = 0;
        int bitDepth = 0;
        int channels = 0;
        int bitrateKbps = json.optInt("bitrate", 0);

        boolean hasEmbedded = false;
        try {
            byte[] embedded = mmr.getEmbeddedPicture();
            hasEmbedded = embedded != null && embedded.length > 0;
        } catch (Exception ignored) {}
        if (!hasEmbedded) {
            hasEmbedded = extractEmbeddedArtDirect(contentUri) != null;
        }
        try {
            json.put("hasEmbeddedCover", hasEmbedded);
        } catch (Exception ignored) {}

        try {
            mime = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE);
        } catch (Exception ignored) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                String sr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_SAMPLERATE);
                if (sr != null) sampleRate = Integer.parseInt(sr.trim());
            } catch (Exception ignored) {}
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                String bps = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITS_PER_SAMPLE);
                if (bps != null) bitDepth = Integer.parseInt(bps.trim());
            } catch (Exception ignored) {}
        }

        MediaExtractor extractor = new MediaExtractor();
        try {
            extractor.setDataSource(appContext, contentUri, null);
            int trackCount = extractor.getTrackCount();
            for (int i = 0; i < trackCount; i++) {
                MediaFormat format = extractor.getTrackFormat(i);
                String tMime = format.containsKey(MediaFormat.KEY_MIME)
                    ? format.getString(MediaFormat.KEY_MIME)
                    : null;
                if (tMime != null && tMime.toLowerCase(Locale.ROOT).startsWith("audio/")) {
                    mime = tMime;
                    if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                        int sr = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                        if (sr > 0) sampleRate = sr;
                    }
                    if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                        int ch = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                        if (ch > 0) channels = ch;
                    }
                    if (bitrateKbps <= 0 && format.containsKey(MediaFormat.KEY_BIT_RATE)) {
                        int br = format.getInteger(MediaFormat.KEY_BIT_RATE);
                        if (br > 0) bitrateKbps = Math.round(br / 1000.0f);
                    }
                    if (bitDepth <= 0 && format.containsKey("bits-per-sample")) {
                        int b = format.getInteger("bits-per-sample");
                        if (b > 0) bitDepth = b;
                    }
                    break;
                }
            }
        } catch (Exception ignored) {
        } finally {
            try {
                extractor.release();
            } catch (Exception ignored) {}
        }

        try {
            if (mime != null && !mime.trim().isEmpty()) json.put("mimeType", mime.trim());
            if (sampleRate > 0) json.put("sampleRate", sampleRate);
            if (bitDepth > 0) json.put("bitDepth", bitDepth);
            if (channels > 0) json.put("channels", channels);
            if (bitrateKbps > 0) json.put("bitrate", bitrateKbps);
            String label = buildCodecLabel(mime, bitrateKbps, sampleRate, bitDepth, channels);
            if (!label.isEmpty()) json.put("codec", label);
        } catch (Exception ignored) {}
    }

    private static String buildCodecLabel(String mime, int bitrateKbps, int sampleRate, int bitDepth, int channels) {
        String lower = mime == null ? "" : mime.toLowerCase(Locale.ROOT);
        String base = "";
        if (lower.contains("flac")) base = "FLAC";
        else if (lower.contains("alac")) base = "ALAC";
        else if (lower.contains("mpeg") || lower.contains("mp3")) base = "MP3";
        else if (lower.contains("opus")) base = "Opus";
        else if (lower.contains("vorbis")) base = "Vorbis";
        else if (lower.contains("mp4a") || lower.contains("aac")) base = "AAC";
        else if (lower.contains("raw") || lower.contains("wav") || lower.contains("pcm")) base = "PCM WAV";
        else if (lower.contains("eac3") || lower.contains("e-ac-3")) base = "E-AC-3";
        else if (lower.contains("ac3") || lower.contains("ac-3")) base = "AC-3";
        else if (lower.contains("amr")) base = "AMR";
        else if (lower.contains("dsd")) base = "DSD";
        else if (!lower.isEmpty()) {
            int slash = lower.indexOf('/');
            base = (slash >= 0 ? lower.substring(slash + 1) : lower).toUpperCase(Locale.ROOT);
        }

        if (base.isEmpty() && bitrateKbps <= 0 && sampleRate <= 0) return "";

        StringBuilder sb = new StringBuilder();
        if (!base.isEmpty()) sb.append(base);
        if (bitDepth >= 8 && bitDepth <= 32 && (base.equals("FLAC") || base.equals("ALAC") || base.startsWith("PCM"))) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(bitDepth).append("-bit");
        } else if (bitrateKbps > 0) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(bitrateKbps).append(" kbps");
        }
        if (sampleRate >= 8000) {
            if (sb.length() > 0) sb.append(" · ");
            if (sampleRate % 1000 == 0) {
                sb.append(sampleRate / 1000).append(" kHz");
            } else {
                sb.append(String.format(Locale.US, "%.1f kHz", sampleRate / 1000.0));
            }
        }
        if (channels == 1) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append("Mono");
        } else if (channels == 2) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append("Estéreo");
        } else if (channels > 2) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(channels).append("ch");
        }
        return sb.toString();
    }

    private static String inferAudioContentType(String urlStr, String upstreamType) {
        String raw = upstreamType == null ? "" : upstreamType.trim();
        String base = raw.split(";")[0].trim().toLowerCase(Locale.ROOT);
        if (!base.isEmpty() && !"application/octet-stream".equals(base) && !"binary/octet-stream".equals(base)) {
            return raw;
        }
        String path = urlStr == null ? "" : urlStr.split("\\?")[0].split("#")[0].toLowerCase(Locale.ROOT);
        if (path.endsWith(".mp3")) return "audio/mpeg";
        if (path.endsWith(".aac") || path.endsWith(".aacp")) return "audio/aac";
        if (path.endsWith(".m4a") || path.endsWith(".mp4")) return "audio/mp4";
        if (path.endsWith(".ogg") || path.endsWith(".oga")) return "audio/ogg";
        if (path.endsWith(".opus")) return "audio/opus";
        if (path.endsWith(".flac")) return "audio/flac";
        if (path.endsWith(".wav")) return "audio/wav";
        if (path.endsWith(".webm")) return "audio/webm";
        if (path.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
        if (path.endsWith(".m3u")) return "audio/x-mpegurl";
        if (path.endsWith(".pls")) return "audio/x-scpls";
        return base.isEmpty() ? "audio/mpeg" : raw;
    }

    private boolean proxyRawShoutcastHttp(
        OutputStream out,
        String targetUrl,
        Map<String, String> reqHeaders,
        boolean headOnly
    ) {
        Socket rawSocket = null;
        try {
            URL u = new URL(targetUrl);
            if (!"http".equalsIgnoreCase(u.getProtocol()) || !isSafeExternalUrl(targetUrl)) {
                return false;
            }
            String host = u.getHost();
            int port = u.getPort() > 0 ? u.getPort() : 80;
            String hostHeader = u.getPort() > 0 ? (host + ":" + port) : host;
            String pathPart = (u.getPath() == null || u.getPath().isEmpty()) ? "/" : u.getPath();
            if (u.getQuery() != null && !u.getQuery().isEmpty()) {
                pathPart = pathPart + "?" + u.getQuery();
            }
            rawSocket = new Socket();
            rawSocket.connect(new java.net.InetSocketAddress(host, port), 10000);
            rawSocket.setSoTimeout(60000);

            StringBuilder reqSb = new StringBuilder();
            reqSb.append(headOnly ? "HEAD " : "GET ").append(pathPart).append(" HTTP/1.0\r\n");
            reqSb.append("Host: ").append(hostHeader).append("\r\n");
            reqSb.append("User-Agent: ").append(USER_AGENT).append("\r\n");
            reqSb.append("Accept: */*\r\n");
            reqSb.append("Icy-MetaData: 0\r\n");
            String range = reqHeaders.get("range");
            if (range != null && !range.isEmpty()) {
                reqSb.append("Range: ").append(range).append("\r\n");
            }
            reqSb.append("Connection: close\r\n\r\n");

            OutputStream upOut = rawSocket.getOutputStream();
            upOut.write(reqSb.toString().getBytes(StandardCharsets.US_ASCII));
            upOut.flush();

            InputStream upIn = rawSocket.getInputStream();
            ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
            int prev = -1;
            int b;
            int state = 0;
            while ((b = upIn.read()) != -1) {
                headerBuf.write(b);
                if (headerBuf.size() > 16384) return false;
                if (state == 0 && b == '\r') state = 1;
                else if (state == 1 && b == '\n') state = 2;
                else if (state == 2 && b == '\r') state = 3;
                else if (state == 3 && b == '\n') break;
                else if (prev == '\n' && b == '\n') break;
                else state = (b == '\r') ? 1 : 0;
                prev = b;
            }
            String headerText = headerBuf.toString("ISO-8859-1");
            String[] lines = headerText.split("\\r?\\n");
            if (lines.length == 0) return false;
            String statusLine = lines[0].trim();
            if (!statusLine.startsWith("ICY ") && !statusLine.startsWith("HTTP/")) return false;
            String[] parts = statusLine.split("\\s+");
            int status = parts.length >= 2 ? Integer.parseInt(parts[1]) : 200;
            if (status >= 400 || (status >= 300 && status < 400)) return false;

            String contentType = null;
            long contentLen = -1;
            Map<String, String> extra = new HashMap<>();
            extra.put("Cache-Control", "no-store");
            extra.put("X-Accel-Buffering", "no");
            for (int i = 1; i < lines.length; i++) {
                int colon = lines[i].indexOf(':');
                if (colon <= 0) continue;
                String k = lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT);
                String v = lines[i].substring(colon + 1).trim();
                if ("content-type".equals(k)) contentType = v;
                else if ("content-length".equals(k)) {
                    try { contentLen = Long.parseLong(v); } catch (NumberFormatException ignored) {}
                } else if ("accept-ranges".equals(k)) extra.put("Accept-Ranges", v);
                else if ("content-range".equals(k)) extra.put("Content-Range", v);
            }

            writeHeaders(out, status, status == 206 ? "Partial Content" : "OK", inferAudioContentType(targetUrl, contentType), contentLen, extra);
            if (!headOnly && status != 204 && status != 304) {
                byte[] buf = new byte[16384];
                int read;
                while ((read = upIn.read(buf)) != -1) {
                    out.write(buf, 0, read);
                }
            }
            out.flush();
            return true;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (rawSocket != null) {
                try { rawSocket.close(); } catch (IOException ignored) {}
            }
        }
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
        String currentUrl = targetUrl;
        boolean headersSent = false;
        try {
            for (int hop = 0; hop < 6; hop++) {
                if (!isSafeExternalUrl(currentUrl)) {
                    sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Blocked redirect".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(60000);
                conn.setRequestMethod(headOnly ? "HEAD" : "GET");
                conn.setRequestProperty("User-Agent", USER_AGENT);
                conn.setRequestProperty("Accept", "*/*");
                conn.setRequestProperty("Icy-MetaData", "0");
                String range = reqHeaders.get("range");
                if (range != null && !range.isEmpty()) {
                    conn.setRequestProperty("Range", range);
                }
                int status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || location.isEmpty()) {
                        sendSimpleResponse(out, 502, "Bad Gateway", "text/plain", new byte[0]);
                        return;
                    }
                    currentUrl = new URL(new URL(currentUrl), location).toString();
                    continue;
                }

                String reason = conn.getResponseMessage();
                if (reason == null || reason.isEmpty()) reason = status == 206 ? "Partial Content" : "OK";
                String contentType = inferAudioContentType(currentUrl, conn.getContentType());
                long contentLen = conn.getContentLengthLong();
                Map<String, String> extra = new HashMap<>();
                extra.put("Cache-Control", "no-store");
                extra.put("X-Accel-Buffering", "no");
                String acceptRanges = conn.getHeaderField("Accept-Ranges");
                if (acceptRanges != null) extra.put("Accept-Ranges", acceptRanges);
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null) extra.put("Content-Range", contentRange);

                writeHeaders(out, status, reason, contentType, contentLen, extra);
                headersSent = true;
                if (!headOnly && status < 400 && status != 204 && status != 304) {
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
            if (!headersSent && currentUrl.toLowerCase(Locale.ROOT).startsWith("http://")) {
                if (proxyRawShoutcastHttp(out, currentUrl, reqHeaders, headOnly)) {
                    return;
                }
            }
            if (!headersSent) {
                try {
                    sendSimpleResponse(out, 502, "Bad Gateway", "text/plain", new byte[0]);
                } catch (IOException ignored) {}
            }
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
