package app.melodic.player;

import android.content.Context;
import android.content.SharedPreferences;
import android.text.TextUtils;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MelodicNativeApi {

    private static final String MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private static volatile Context appContext;
    private static final Map<String, String> memorySessions = new ConcurrentHashMap<>();
    private static volatile String cachedVisitorData = "";
    private static volatile long visitorDataExpiresAt = 0L;
    private static volatile String cachedWebRemixVersion = "1.20261213.16.00";
    private static volatile long webRemixVersionExpiresAt = 0L;

    private static final String YTM_ORIGIN = "https://music.youtube.com";
    private static final String YTM_SONGS_FILTER = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";
    private static final String YTM_ARTISTS_FILTER = "EgWKAQIgAWoMEA4QChADEAQQCRAF";
    private static final String YTM_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";

    private static final String KEY_YTM_SESSION = "ytm_session";
    private static final String KEY_METROLIST_SESSION = "metrolist_session";

    public static void init(Context ctx) {
        if (ctx != null && appContext == null) {
            appContext = ctx.getApplicationContext();
        }
    }

    private MelodicNativeApi() {}

    public static final class ApiResult {
        public final int status;
        public final String body;

        public ApiResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    public static ApiResult handleApiRequest(
        String pathWithQuery,
        String method,
        JSONObject headers,
        String body
    ) {
        try {
            String path = pathWithQuery;
            String query = "";
            int qIdx = pathWithQuery.indexOf('?');
            if (qIdx >= 0) {
                path = pathWithQuery.substring(0, qIdx);
                query = pathWithQuery.substring(qIdx + 1);
            }
            Map<String, String> params = parseQuery(query);

            if ("/api/health".equals(path)) {
                return new ApiResult(200, "{\"ok\":true}");
            }
            if ("/api/search".equals(path)) {
                String q = trimOrEmpty(params.get("q"));
                if (q.isEmpty()) return new ApiResult(200, "{\"tracks\":[]}");
                JSONArray tracks = searchYtMusic(q);
                JSONObject out = new JSONObject();
                out.put("tracks", tracks);
                return new ApiResult(200, out.toString());
            }
            if ("/api/ytm/status".equals(path)) {
                return handleYtmStatus();
            }
            if ("/api/ytm/connect".equals(path) && "POST".equalsIgnoreCase(method)) {
                return handleYtmConnect(body);
            }
            if ("/api/ytm/sync".equals(path) && "POST".equalsIgnoreCase(method)) {
                return handleYtmSync(body);
            }
            if ("/api/ytm/disconnect".equals(path) && "POST".equalsIgnoreCase(method)) {
                saveSessionJson(KEY_YTM_SESSION, null);
                return new ApiResult(200, "{\"ok\":true}");
            }
            if ("/api/ytm/google-sync".equals(path) && "POST".equalsIgnoreCase(method)) {
                return handleGoogleYouTubeSync(headers);
            }
            if ("/api/metrolist/status".equals(path)) {
                return handleMetrolistStatus();
            }
            if ("/api/metrolist/connect".equals(path) && "POST".equalsIgnoreCase(method)) {
                return handleMetrolistConnect(body);
            }
            if ("/api/metrolist/sync".equals(path) && "POST".equalsIgnoreCase(method)) {
                return handleMetrolistSync(body);
            }
            if ("/api/metrolist/disconnect".equals(path) && "POST".equalsIgnoreCase(method)) {
                saveSessionJson(KEY_METROLIST_SESSION, null);
                return new ApiResult(200, "{\"ok\":true}");
            }
            if ("/api/ytm-library".equals(path)) {
                return ytmLibrary(body);
            }
            if ("/api/search-collections".equals(path)) {
                String q = trimOrEmpty(params.get("q"));
                boolean artists = "artists".equals(params.get("type"));
                JSONObject out = new JSONObject();
                out.put("items", q.isEmpty() ? new JSONArray() : searchYtMusicCollections(q, artists));
                return new ApiResult(200, out.toString());
            }
            if ("/api/yt-audio".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                if (!videoId.matches("^[\\w-]{11}$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid video ID\"}");
                }
                String url = resolveYtAudioUrl(videoId);
                JSONObject out = new JSONObject();
                out.put("url", url != null ? url : JSONObject.NULL);
                return new ApiResult(200, out.toString());
            }
            if ("/api/spotify-preview".equals(path)) {
                String rawTrackId = trimOrEmpty(params.get("trackId"));
                if (rawTrackId.isEmpty()) rawTrackId = trimOrEmpty(params.get("spotifyTrackId"));
                String trackId = extractSpotifyTrackId(rawTrackId);
                if (trackId == null) {
                    return new ApiResult(400, "{\"error\":\"Invalid Spotify track ID\",\"url\":null,\"source\":null}");
                }
                String url = fetchSpotifyTrackPreview(trackId);
                JSONObject out = new JSONObject();
                out.put("url", url != null ? url : JSONObject.NULL);
                out.put("source", url != null ? "spotify" : JSONObject.NULL);
                return new ApiResult(200, out.toString());
            }
            if ("/api/radio".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                String title = trimOrEmpty(params.get("title"));
                String artist = trimOrEmpty(params.get("artist"));
                String genre = trimOrEmpty(params.get("genre"));
                int limit = parseIntSafe(params.get("limit"), 36);
                int round = parseIntSafe(params.get("round"), 0);
                JSONArray tracks = fetchSongRadio(videoId, title, artist, genre, limit, round);
                JSONObject out = new JSONObject();
                out.put("tracks", tracks);
                return new ApiResult(200, out.toString());
            }
            if ("/api/playlist".equals(path)) {
                String rawUrl = trimOrEmpty(params.get("url"));
                String listId = trimOrEmpty(params.get("listId"));
                String seedVideoId = trimOrEmpty(params.get("videoId"));
                Matcher spMatch = Pattern
                    .compile("open\\.spotify\\.com/(?:intl-[a-z-]+/)?(playlist|album)/([a-zA-Z0-9]+)", Pattern.CASE_INSENSITIVE)
                    .matcher(rawUrl);
                if (spMatch.find()) {
                    JSONObject res = fetchSpotifyEmbed(spMatch.group(1).toLowerCase(Locale.ROOT), spMatch.group(2));
                    return new ApiResult(200, res.toString());
                }
                if (listId.isEmpty() || !listId.matches("^[\\w-]+$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid playlist ID\"}");
                }
                JSONObject res = fetchYtMusicPlaylist(listId, seedVideoId);
                return new ApiResult(200, res.toString());
            }
            if ("/api/oembed".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                if (!videoId.matches("^[\\w-]{11}$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid video ID\"}");
                }
                JSONObject out = fetchOembed(videoId);
                return new ApiResult(200, out.toString());
            }
            if ("/api/artwork".equals(path)) {
                String artist = trimOrEmpty(params.get("artist"));
                String title = trimOrEmpty(params.get("title"));
                String album = trimOrEmpty(params.get("album"));
                JSONObject out = fetchArtwork(artist, title, album);
                return new ApiResult(200, out.toString());
            }
            if ("/api/audio-meta".equals(path)) {
                String rawUrl = trimOrEmpty(params.get("url"));
                if (!isSafeExternalUrl(rawUrl)) {
                    return new ApiResult(400, "{\"error\":\"Invalid URL\"}");
                }
                JSONObject out = probeAudioMeta(rawUrl);
                return new ApiResult(200, out.toString());
            }
            if ("/api/fetch-text".equals(path) && "POST".equalsIgnoreCase(method)) {
                String target = "";
                if (body != null && !body.isEmpty()) {
                    JSONObject reqJson = new JSONObject(body);
                    target = trimOrEmpty(reqJson.optString("url", ""));
                }
                if (!isSafeExternalUrl(target)) {
                    return new ApiResult(400, "{\"error\":\"Invalid or unsafe URL\"}");
                }
                HttpResp resp = httpGet(target, null, 7000);
                if (resp.status < 200 || resp.status >= 300) {
                    return new ApiResult(resp.status > 0 ? resp.status : 502, "{\"error\":\"Failed to fetch resource\"}");
                }
                String text = resp.body != null ? resp.body : "";
                if (text.length() > 500000) text = text.substring(0, 500000);
                JSONObject out = new JSONObject();
                out.put("text", text);
                return new ApiResult(200, out.toString());
            }
            return new ApiResult(404, "{\"error\":\"Not found\"}");
        } catch (Exception e) {
            return new ApiResult(500, "{\"error\":\"Native API error\"}");
        }
    }

    private static String fetchVisitorData() {
        long now = System.currentTimeMillis();
        if (!cachedVisitorData.isEmpty() && now < visitorDataExpiresAt) {
            return cachedVisitorData;
        }
        try {
            JSONObject clientObj = new JSONObject();
            clientObj.put("clientName", "ANDROID_VR");
            clientObj.put("clientVersion", "1.56.21");
            clientObj.put("hl", "en");
            clientObj.put("gl", "US");
            JSONObject ctx = new JSONObject();
            ctx.put("client", clientObj);
            JSONObject payload = new JSONObject();
            payload.put("context", ctx);
            Map<String, String> hdr = new HashMap<>();
            hdr.put("Content-Type", "application/json");
            hdr.put("User-Agent", "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip");
            HttpResp resp = httpPost("https://music.youtube.com/youtubei/v1/visitor_id?prettyPrint=false", payload.toString(), hdr, 1500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject json = new JSONObject(resp.body);
                JSONObject rc = json.optJSONObject("responseContext");
                if (rc != null) {
                    String vd = trimOrEmpty(rc.optString("visitorData", ""));
                    if (!vd.isEmpty()) {
                        cachedVisitorData = vd;
                        visitorDataExpiresAt = now + 600_000L;
                        return vd;
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String resolveYtAudioUrl(String videoId) {
        final String visitorData = fetchVisitorData();
        // YouTube Music Innertube clients, called in parallel from the device's own IP
        final String[][] clients = new String[][] {
            { "ANDROID_VR", "1.56.21", "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip", "28" },
            { "IOS_MUSIC", "7.27.0", "com.google.ios.youtubemusic/7.27.0 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)", "26" },
            { "ANDROID_MUSIC", "7.27.52", "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; en_US) gzip", "21" },
        };
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(clients.length);
        java.util.concurrent.ExecutorCompletionService<String> done = new java.util.concurrent.ExecutorCompletionService<>(pool);
        try {
            for (final String[] c : clients) {
                done.submit(() -> resolveYtAudioWithClient(videoId, c, visitorData));
            }
            long deadline = System.currentTimeMillis() + 9000L;
            for (int i = 0; i < clients.length; i++) {
                long left = deadline - System.currentTimeMillis();
                if (left <= 0) break;
                java.util.concurrent.Future<String> f = done.poll(left, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (f == null) break;
                try {
                    String url = f.get();
                    if (url != null) return url;
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            pool.shutdownNow();
        }
        return null;
    }

    private static String resolveYtAudioWithClient(String videoId, String[] c, String visitorData) {
        try {
            JSONObject clientObj = new JSONObject();
            clientObj.put("clientName", c[0]);
            clientObj.put("clientVersion", c[1]);
            clientObj.put("hl", "en");
            clientObj.put("gl", "US");
            if (c[0].startsWith("ANDROID")) {
                clientObj.put("androidSdkVersion", 34);
            }
            JSONObject ctx = new JSONObject();
            ctx.put("client", clientObj);
            JSONObject payload = new JSONObject();
            payload.put("videoId", videoId);
            payload.put("context", ctx);
            payload.put("contentCheckOk", true);
            payload.put("racyCheckOk", true);

            Map<String, String> hdr = new HashMap<>();
            hdr.put("Content-Type", "application/json");
            hdr.put("User-Agent", c[2]);
            hdr.put("X-YouTube-Client-Name", c[3]);
            hdr.put("X-YouTube-Client-Version", c[1]);
            if (!visitorData.isEmpty()) {
                hdr.put("X-Goog-Visitor-Id", visitorData);
            }
            HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/player?prettyPrint=false", payload.toString(), hdr, 8000);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONObject streamingData = data.optJSONObject("streamingData");
                if (streamingData != null) {
                    String best = pickBestAudioUrl(streamingData.optJSONArray("adaptiveFormats"));
                    if (best == null) {
                        best = pickBestAudioUrl(streamingData.optJSONArray("formats"));
                    }
                    return best;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static String pickBestAudioUrl(JSONArray formats) {
        if (formats == null) return null;
        String bestUrl = null;
        int bestBitrate = -1;
        for (int i = 0; i < formats.length(); i++) {
            JSONObject f = formats.optJSONObject(i);
            if (f == null) continue;
            String url = f.optString("url", "");
            if (!isSafeExternalUrl(url)) continue;
            String mime = (f.optString("mimeType", "") + " " + f.optString("type", "")).toLowerCase(Locale.ROOT);
            if (!mime.isEmpty() && !mime.contains("audio")) continue;
            int br = f.optInt("bitrate", f.optInt("audioBitrate", 0));
            if (mime.contains("audio/mp4")) br += 10000;
            if (br > bestBitrate) {
                bestBitrate = br;
                bestUrl = url;
            }
        }
        return bestUrl;
    }

    private static SharedPreferences sessionPrefs() {
        Context ctx = appContext;
        return ctx == null ? null : ctx.getSharedPreferences("melodic_native_sessions", Context.MODE_PRIVATE);
    }

    private static JSONObject loadSessionJson(String key) {
        try {
            String raw = null;
            SharedPreferences prefs = sessionPrefs();
            if (prefs != null) raw = prefs.getString(key, null);
            if (raw == null || raw.isEmpty()) raw = memorySessions.get(key);
            if (raw == null || raw.isEmpty()) return null;
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void saveSessionJson(String key, JSONObject value) {
        if (value == null) {
            memorySessions.remove(key);
            SharedPreferences prefs = sessionPrefs();
            if (prefs != null) prefs.edit().remove(key).apply();
            return;
        }
        String serialized = value.toString();
        memorySessions.put(key, serialized);
        SharedPreferences prefs = sessionPrefs();
        if (prefs != null) prefs.edit().putString(key, serialized).apply();
    }

    private static String getYtmWebRemixClientVersion() {
        long now = System.currentTimeMillis();
        if (now < webRemixVersionExpiresAt && !cachedWebRemixVersion.isEmpty()) {
            return cachedWebRemixVersion;
        }
        try {
            Map<String, String> hdr = new HashMap<>();
            hdr.put("User-Agent", YTM_UA);
            hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
            HttpResp resp = httpGet(YTM_ORIGIN + "/", hdr, 5000);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                Matcher m1 = Pattern.compile("\"INNERTUBE_CLIENT_VERSION\"\\s*:\\s*\"([^\"]+)\"").matcher(resp.body);
                if (m1.find()) {
                    String v = m1.group(1).trim();
                    if (!v.isEmpty()) {
                        cachedWebRemixVersion = v;
                        webRemixVersionExpiresAt = now + 3_600_000L;
                        return v;
                    }
                }
                Matcher m2 = Pattern.compile("\"clientVersion\"\\s*:\\s*\"(1\\.[^\"]+)\"").matcher(resp.body);
                if (m2.find()) {
                    String v = m2.group(1).trim();
                    if (!v.isEmpty()) {
                        cachedWebRemixVersion = v;
                        webRemixVersionExpiresAt = now + 3_600_000L;
                        return v;
                    }
                }
            }
        } catch (Exception ignored) {}
        return cachedWebRemixVersion;
    }

    // YouTube Music Innertube request (WEB_REMIX client)
    private static JSONObject ytmPost(String endpoint, JSONObject extra, int timeoutMs) throws Exception {
        JSONObject client = new JSONObject();
        client.put("clientName", "WEB_REMIX");
        client.put("clientVersion", getYtmWebRemixClientVersion());
        client.put("hl", "en");
        client.put("gl", "US");
        JSONObject ctx = new JSONObject();
        ctx.put("client", client);
        JSONObject payload = new JSONObject();
        payload.put("context", ctx);
        Iterator<String> keys = extra.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            payload.put(k, extra.get(k));
        }
        Map<String, String> hdr = new HashMap<>();
        hdr.put("Content-Type", "application/json");
        hdr.put("User-Agent", YTM_UA);
        hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
        hdr.put("Origin", YTM_ORIGIN);
        hdr.put("Referer", YTM_ORIGIN + "/");
        HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/" + endpoint + "?prettyPrint=false", payload.toString(), hdr, timeoutMs);
        if (resp.status < 200 || resp.status >= 300 || resp.body == null) return null;
        return new JSONObject(resp.body);
    }

    private static String extractCookieVal(String cookie, String name) {
        if (cookie == null || cookie.isEmpty()) return "";
        Matcher m = Pattern.compile("(?:^|;\\s*)" + Pattern.quote(name) + "=([^;\\s]+)").matcher(cookie);
        if (!m.find()) return "";
        return m.group(1).replaceAll("^[\"']|[\"']$", "");
    }

    private static String extractSapisidFromCookie(String cookie) {
        String s = extractCookieVal(cookie, "SAPISID");
        if (!s.isEmpty()) return s;
        s = extractCookieVal(cookie, "__Secure-3PAPISID");
        if (!s.isEmpty()) return s;
        return extractCookieVal(cookie, "__Secure-1PAPISID");
    }

    private static String makeSapisidHash(String scheme, long ts, String sid) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-1")
            .digest((ts + " " + sid + " " + YTM_ORIGIN).getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : digest) hex.append(String.format("%02x", b));
        return scheme + " " + ts + "_" + hex;
    }

    private static Map<String, String> ytmAuthHeadersFromCred(JSONObject cred) throws Exception {
        if (cred == null) return null;
        Map<String, String> hdr = new HashMap<>();
        hdr.put("Content-Type", "application/json");
        hdr.put("User-Agent", YTM_UA);
        hdr.put("Accept-Language", "es-ES,es;q=0.9,en-US;q=0.8,en;q=0.7");
        hdr.put("Origin", YTM_ORIGIN);
        hdr.put("Referer", YTM_ORIGIN + "/");
        hdr.put("X-Origin", YTM_ORIGIN);
        hdr.put("X-Goog-Api-Format-Version", "1");

        String authUser = trimOrEmpty(cred.optString("authUser", ""));
        hdr.put("X-Goog-AuthUser", authUser.matches("^\\d{1,2}$") ? authUser : "0");

        String visitorData = trimOrEmpty(cred.optString("visitorData", ""));
        if (!visitorData.isEmpty()) hdr.put("X-Goog-Visitor-Id", visitorData);

        String dataSyncId = trimOrEmpty(cred.optString("dataSyncId", ""));
        if (!dataSyncId.isEmpty()) hdr.put("X-Goog-PageId", dataSyncId);

        String cookie = trimOrEmpty(cred.optString("cookie", ""));
        if (!cookie.isEmpty()) {
            String sapisid = extractCookieVal(cookie, "SAPISID");
            String p1 = extractCookieVal(cookie, "__Secure-1PAPISID");
            String p3 = extractCookieVal(cookie, "__Secure-3PAPISID");
            String primary = !sapisid.isEmpty() ? sapisid : (!p3.isEmpty() ? p3 : p1);
            if (primary.isEmpty()) return null;
            long ts = System.currentTimeMillis() / 1000L;
            List<String> parts = new ArrayList<>();
            parts.add(makeSapisidHash("SAPISIDHASH", ts, primary));
            if (!p1.isEmpty()) parts.add(makeSapisidHash("SAPISID1PHASH", ts, p1));
            if (!p3.isEmpty()) parts.add(makeSapisidHash("SAPISID3PHASH", ts, p3));
            hdr.put("Cookie", cookie);
            hdr.put("Authorization", TextUtils.join(" ", parts));
            return hdr;
        }

        String bearer = trimOrEmpty(cred.optString("bearerToken", ""));
        if (!bearer.isEmpty()) {
            hdr.put("Authorization", "Bearer " + bearer);
            return hdr;
        }
        return null;
    }

    private static Map<String, String> ytmAuthHeaders(String cookie) throws Exception {
        JSONObject cred = new JSONObject();
        cred.put("cookie", cookie);
        return ytmAuthHeadersFromCred(cred);
    }

    private static JSONObject ytmPostWithCred(String endpoint, JSONObject extra, JSONObject cred, int timeoutMs) throws Exception {
        Map<String, String> hdr = ytmAuthHeadersFromCred(cred);
        if (hdr == null) throw new Exception("Credencial no válida: falta SAPISID u OAuth");
        JSONObject client = new JSONObject();
        client.put("clientName", "WEB_REMIX");
        client.put("clientVersion", getYtmWebRemixClientVersion());
        client.put("hl", "es");
        client.put("gl", "US");
        String visitorData = trimOrEmpty(cred.optString("visitorData", ""));
        if (!visitorData.isEmpty()) {
            client.put("visitorData", visitorData);
        }
        JSONObject payload = new JSONObject();
        payload.put("context", new JSONObject().put("client", client));
        if (extra != null) {
            Iterator<String> keys = extra.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                payload.put(k, extra.get(k));
            }
        }
        HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/" + endpoint + "?prettyPrint=false", payload.toString(), hdr, timeoutMs);
        if (resp.status < 200 || resp.status >= 300 || resp.body == null) {
            throw new Exception("Innertube " + endpoint + " HTTP " + resp.status);
        }
        return new JSONObject(resp.body);
    }

    private static JSONObject ytmPostAuth(String endpoint, JSONObject extra, String cookie) throws Exception {
        JSONObject cred = new JSONObject();
        cred.put("cookie", cookie);
        return ytmPostWithCred(endpoint, extra, cred, 9000);
    }

    private static String normalizeCookieHeaderStr(String raw) {
        if (raw == null) return "";
        return raw
            .replaceFirst("(?i)^\\s*cookie\\s*:\\s*", "")
            .replaceAll("[\\r\\n]+", " ")
            .replaceAll("^[\"']|[\"']$", "")
            .trim();
    }

    private static String sanitizeHeaderVal(String val, int maxLen) {
        if (val == null) return "";
        String cleaned = val
            .replaceAll("[\\r\\n\\u0000]+", " ")
            .replaceAll("[^\\x20-\\x7E]+", "")
            .trim();
        if (cleaned.isEmpty() || cleaned.length() > maxLen) return "";
        return cleaned;
    }

    private static String normalizeDataSyncId(String val) {
        String cleaned = sanitizeHeaderVal(val, 512);
        if (cleaned.isEmpty()) return "";
        int sep = cleaned.indexOf("||");
        if (sep >= 0) {
            String first = cleaned.substring(0, sep).trim();
            String second = cleaned.substring(sep + 2).trim();
            if (second.isEmpty()) return "";
            return first;
        }
        return cleaned;
    }

    private static String sanitizeAuthUserVal(String val) {
        String c = trimOrEmpty(val);
        return c.matches("^\\d{1,2}$") ? c : "";
    }

    private static boolean isAllowedYtmDomain(String domain) {
        String d = trimOrEmpty(domain).toLowerCase(Locale.ROOT).replaceFirst("^\\.+", "");
        if (d.isEmpty()) return true;
        return "youtube.com".equals(d)
            || d.endsWith(".youtube.com")
            || "google.com".equals(d)
            || d.endsWith(".google.com");
    }

    private static int ytmDomainPriority(String domain) {
        String d = trimOrEmpty(domain).toLowerCase(Locale.ROOT).replaceFirst("^\\.+", "");
        if ("music.youtube.com".equals(d)) return 3;
        if ("youtube.com".equals(d) || d.endsWith(".youtube.com")) return 2;
        if ("google.com".equals(d) || d.endsWith(".google.com")) return 1;
        return 0;
    }

    private static int countCookiePairsStr(String cookieHeader) {
        if (cookieHeader == null || cookieHeader.isEmpty()) return 0;
        int n = 0;
        for (String p : cookieHeader.split(";")) {
            if (p.trim().contains("=")) n++;
        }
        return n;
    }

    private static String joinCookiePriorityMap(Map<String, String> values) {
        if (values.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : values.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append("=").append(e.getValue());
        }
        return sb.toString();
    }

    private static String parseNetscapeYtmCookies(String raw) {
        String[] lines = raw.split("\\r?\\n");
        Map<String, String> values = new LinkedHashMap<>();
        Map<String, Integer> prios = new HashMap<>();
        boolean matchedTab = false;
        for (String orig : lines) {
            String line = orig.trim();
            if (line.isEmpty()) continue;
            if (line.startsWith("#HttpOnly_")) line = line.substring("#HttpOnly_".length());
            else if (line.startsWith("#")) continue;
            String[] cols = line.split("\t", -1);
            if (cols.length < 7) continue;
            matchedTab = true;
            String domain = cols[0];
            if (!isAllowedYtmDomain(domain)) continue;
            int prio = ytmDomainPriority(domain);
            String name = cols[5].replaceAll("[\\r\\n\\u0000;=\\s]+", "").trim();
            String value = cols[6].replaceAll("[\\r\\n\\u0000;]+", "").trim();
            if (!name.isEmpty() && !value.isEmpty()) {
                Integer prev = prios.get(name);
                if (prev == null || prio >= prev) {
                    values.put(name, value);
                    prios.put(name, prio);
                }
            }
        }
        if (!matchedTab || values.isEmpty()) return "";
        return joinCookiePriorityMap(values);
    }

    private static String parseCookieJsonArray(JSONArray arr) {
        Map<String, String> values = new LinkedHashMap<>();
        Map<String, Integer> prios = new HashMap<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject rec = arr.optJSONObject(i);
            if (rec == null) continue;
            String domain = trimOrEmpty(rec.optString("domain", ""));
            if (!domain.isEmpty() && !isAllowedYtmDomain(domain)) continue;
            int prio = domain.isEmpty() ? 2 : ytmDomainPriority(domain);
            String name = rec.optString("name", "").replaceAll("[\\r\\n\\u0000;=\\s]+", "").trim();
            String value = rec.optString("value", "").replaceAll("[\\r\\n\\u0000;]+", "").trim();
            if (!name.isEmpty() && !value.isEmpty()) {
                Integer prev = prios.get(name);
                if (prev == null || prio >= prev) {
                    values.put(name, value);
                    prios.put(name, prio);
                }
            }
        }
        return joinCookiePriorityMap(values);
    }

    private static String readJsonCaseInsensitive(JSONObject obj, String... keys) {
        if (obj == null) return "";
        for (String want : keys) {
            Iterator<String> it = obj.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k.equalsIgnoreCase(want)) {
                    Object v = obj.opt(k);
                    if (v instanceof String || v instanceof Number) {
                        String s = String.valueOf(v).trim();
                        if (!s.isEmpty()) return s;
                    }
                }
            }
        }
        return "";
    }

    private static final class ParsedCred {
        boolean ok;
        String error;
        JSONObject credential;
        String sourceFormat;
        int cookieCount;
    }

    private static ParsedCred parseYtmCredential(
        String rawInput,
        String extraVisitorRaw,
        String extraDataSyncRaw,
        String extraAuthUserRaw,
        boolean requireCookieOnly
    ) {
        ParsedCred res = new ParsedCred();
        String raw = trimOrEmpty(rawInput);
        String extraVisitor = sanitizeHeaderVal(extraVisitorRaw, 512);
        String extraDataSync = normalizeDataSyncId(extraDataSyncRaw);
        String extraAuthUser = sanitizeAuthUserVal(extraAuthUserRaw);

        if (raw.isEmpty()) {
            res.error = requireCookieOnly
                ? "Pega tus cookies de Metrolist / music.youtube.com o importa un archivo cookies.txt / JSON."
                : "Pega un token InnerTune, JSON de sesión, cookies.txt o cookie con SAPISID.";
            return res;
        }
        if (raw.length() > 131072) {
            res.error = "La credencial supera el tamaño máximo (128 KB).";
            return res;
        }

        // 1. Cookie-Editor JSON array
        if (raw.startsWith("[") && raw.endsWith("]")) {
            try {
                JSONArray arr = new JSONArray(raw);
                String cookie = sanitizeHeaderVal(parseCookieJsonArray(arr), 32768);
                if (cookie.isEmpty() || extractSapisidFromCookie(cookie).isEmpty()) {
                    res.error = "El JSON de cookies no contiene SAPISID / __Secure-3PAPISID para youtube.com.";
                    return res;
                }
                JSONObject cred = new JSONObject();
                cred.put("cookie", cookie);
                if (!extraVisitor.isEmpty()) cred.put("visitorData", extraVisitor);
                if (!extraDataSync.isEmpty()) cred.put("dataSyncId", extraDataSync);
                if (!extraAuthUser.isEmpty()) cred.put("authUser", extraAuthUser);
                cred.put("authMode", requireCookieOnly ? "cookie" : "innertune");
                res.ok = true;
                res.credential = cred;
                res.sourceFormat = "cookie_json_array";
                res.cookieCount = countCookiePairsStr(cookie);
                return res;
            } catch (Exception e) {
                res.error = "El JSON de cookies no tiene un formato válido.";
                return res;
            }
        }

        // 2. JSON object
        if (raw.startsWith("{") && raw.endsWith("}")) {
            try {
                JSONObject parsed = new JSONObject(raw);
                JSONObject nested = parsed.optJSONObject("headers") != null ? parsed.optJSONObject("headers") : parsed;
                String jsonCookie = normalizeCookieHeaderStr(
                    !readJsonCaseInsensitive(nested, "cookie", "cookies").isEmpty()
                        ? readJsonCaseInsensitive(nested, "cookie", "cookies")
                        : readJsonCaseInsensitive(parsed, "cookie", "cookies")
                );
                String visitorData = sanitizeHeaderVal(
                    !readJsonCaseInsensitive(nested, "x-goog-visitor-id", "visitorData", "visitor_data", "VISITOR_DATA").isEmpty()
                        ? readJsonCaseInsensitive(nested, "x-goog-visitor-id", "visitorData", "visitor_data", "VISITOR_DATA")
                        : (!readJsonCaseInsensitive(parsed, "x-goog-visitor-id", "visitorData", "visitor_data", "VISITOR_DATA").isEmpty()
                            ? readJsonCaseInsensitive(parsed, "x-goog-visitor-id", "visitorData", "visitor_data", "VISITOR_DATA")
                            : extraVisitor),
                    512
                );
                String dataSyncId = normalizeDataSyncId(
                    !readJsonCaseInsensitive(nested, "x-goog-pageid", "dataSyncId", "data_sync_id", "DATASYNC_ID", "onBehalfOfUser").isEmpty()
                        ? readJsonCaseInsensitive(nested, "x-goog-pageid", "dataSyncId", "data_sync_id", "DATASYNC_ID", "onBehalfOfUser")
                        : (!readJsonCaseInsensitive(parsed, "x-goog-pageid", "dataSyncId", "data_sync_id", "DATASYNC_ID", "onBehalfOfUser").isEmpty()
                            ? readJsonCaseInsensitive(parsed, "x-goog-pageid", "dataSyncId", "data_sync_id", "DATASYNC_ID", "onBehalfOfUser")
                            : extraDataSync)
                );
                String authUser = sanitizeAuthUserVal(
                    !readJsonCaseInsensitive(nested, "x-goog-authuser", "authUser", "auth_user").isEmpty()
                        ? readJsonCaseInsensitive(nested, "x-goog-authuser", "authUser", "auth_user")
                        : (!readJsonCaseInsensitive(parsed, "x-goog-authuser", "authUser", "auth_user").isEmpty()
                            ? readJsonCaseInsensitive(parsed, "x-goog-authuser", "authUser", "auth_user")
                            : extraAuthUser)
                );

                if (!jsonCookie.isEmpty() && !extractSapisidFromCookie(jsonCookie).isEmpty()) {
                    String safeCookie = sanitizeHeaderVal(jsonCookie, 32768);
                    JSONObject cred = new JSONObject();
                    cred.put("cookie", safeCookie);
                    if (!visitorData.isEmpty()) cred.put("visitorData", visitorData);
                    if (!dataSyncId.isEmpty()) cred.put("dataSyncId", dataSyncId);
                    if (!authUser.isEmpty()) cred.put("authUser", authUser);
                    cred.put("authMode", requireCookieOnly ? "cookie" : "innertune");
                    res.ok = true;
                    res.credential = cred;
                    res.sourceFormat = "metrolist_json";
                    res.cookieCount = countCookiePairsStr(safeCookie);
                    return res;
                }

                if (!requireCookieOnly) {
                    String rawAuth = !readJsonCaseInsensitive(nested, "authorization", "access_token", "token", "bearer").isEmpty()
                        ? readJsonCaseInsensitive(nested, "authorization", "access_token", "token", "bearer")
                        : readJsonCaseInsensitive(parsed, "authorization", "access_token", "token", "bearer");
                    String cleanedToken = rawAuth.replaceFirst("(?i)^(?:Bearer|OAuth)\\s+", "").trim();
                    if (!cleanedToken.isEmpty() && !cleanedToken.toUpperCase(Locale.ROOT).startsWith("SAPISIDHASH") && cleanedToken.length() >= 20) {
                        JSONObject cred = new JSONObject();
                        cred.put("bearerToken", sanitizeHeaderVal(cleanedToken, 4096));
                        if (!visitorData.isEmpty()) cred.put("visitorData", visitorData);
                        if (!dataSyncId.isEmpty()) cred.put("dataSyncId", dataSyncId);
                        if (!authUser.isEmpty()) cred.put("authUser", authUser);
                        cred.put("authMode", "innertune");
                        res.ok = true;
                        res.credential = cred;
                        res.sourceFormat = "metrolist_json";
                        return res;
                    }
                }

                res.error = requireCookieOnly
                    ? "El JSON debe incluir una propiedad \"cookie\" válida con SAPISID o __Secure-3PAPISID."
                    : "El JSON no contiene una cookie válida con SAPISID ni un access_token OAuth.";
                return res;
            } catch (Exception e) {
                res.error = "El formato JSON no es válido.";
                return res;
            }
        }

        try {
            // 3. Netscape cookies.txt
            if (raw.contains("\t")) {
                String netscape = sanitizeHeaderVal(parseNetscapeYtmCookies(raw), 32768);
                if (!netscape.isEmpty()) {
                    if (extractSapisidFromCookie(netscape).isEmpty()) {
                        res.error = "El archivo cookies.txt no incluye SAPISID ni __Secure-3PAPISID de youtube.com.";
                        return res;
                    }
                    JSONObject cred = new JSONObject();
                    cred.put("cookie", netscape);
                    if (!extraVisitor.isEmpty()) cred.put("visitorData", extraVisitor);
                    if (!extraDataSync.isEmpty()) cred.put("dataSyncId", extraDataSync);
                    if (!extraAuthUser.isEmpty()) cred.put("authUser", extraAuthUser);
                    cred.put("authMode", requireCookieOnly ? "cookie" : "innertune");
                    res.ok = true;
                    res.credential = cred;
                    res.sourceFormat = "netscape";
                    res.cookieCount = countCookiePairsStr(netscape);
                    return res;
                }
            }

            // 4. Direct OAuth Bearer token
            if (!requireCookieOnly && (raw.matches("(?is)^(?:Bearer|OAuth)\\s+.*") || (raw.matches("^ya29\\.[A-Za-z0-9._-]+$") && !raw.contains(";")))) {
                String cleanedToken = raw.replaceFirst("(?i)^(?:Bearer|OAuth)\\s+", "").trim();
                if (cleanedToken.length() < 20 || cleanedToken.matches(".*[\\r\\n\\s].*")) {
                    res.error = "El token Bearer OAuth no es válido.";
                    return res;
                }
                JSONObject cred = new JSONObject();
                cred.put("bearerToken", sanitizeHeaderVal(cleanedToken, 4096));
                if (!extraVisitor.isEmpty()) cred.put("visitorData", extraVisitor);
                if (!extraDataSync.isEmpty()) cred.put("dataSyncId", extraDataSync);
                if (!extraAuthUser.isEmpty()) cred.put("authUser", extraAuthUser);
                cred.put("authMode", "oauth");
                res.ok = true;
                res.credential = cred;
                return res;
            }

            // 5. InnerTune / OuterTune ***KEY***=VALUE export, key-value lines, or raw Cookie header
            String inlineCookie = "";
            String inlineVisitor = extraVisitor;
            String inlineDataSync = extraDataSync;
            String inlineAuthUser = extraAuthUser;
            String inlineAccountName = "";
            String inlineAccountEmail = "";
            String inlineAccountHandle = "";

            List<String> starKeys = new ArrayList<>();
            List<Integer> starStarts = new ArrayList<>();
            List<Integer> starEnds = new ArrayList<>();
            Matcher starMatcher = Pattern.compile("\\*{2,}\\s*([A-Za-z0-9 _-]+?)\\s*\\*{2,}\\s*[:=]\\s*").matcher(raw);
            while (starMatcher.find()) {
                starKeys.add(starMatcher.group(1));
                starStarts.add(starMatcher.start());
                starEnds.add(starMatcher.end());
            }

            List<String[]> kvPairs = new ArrayList<>();
            if (!starKeys.isEmpty()) {
                for (int i = 0; i < starKeys.size(); i++) {
                    int vStart = starEnds.get(i);
                    int vEnd = (i + 1 < starKeys.size()) ? starStarts.get(i + 1) : raw.length();
                    kvPairs.add(new String[] { starKeys.get(i), raw.substring(vStart, vEnd) });
                }
            } else if (
                raw.contains("\n") &&
                Pattern.compile("(?im)^\\s*(?:\\*{2,})?\\s*(?:[a-z0-9 _-]*cookie|visitor[\\s_]*data|data[\\s_]*sync[\\s_]*id|auth[\\s_]*user|account[\\s_]*(?:name|email|channel[\\s_]*handle)|x-goog-)").matcher(raw).find()
            ) {
                for (String line : raw.split("\\r?\\n")) {
                    Matcher m = Pattern.compile("^\\s*([^:=]+?)\\s*[:=]\\s*(.*)\\s*$").matcher(line);
                    if (!m.find()) continue;
                    kvPairs.add(new String[] { m.group(1), m.group(2) });
                }
            }

            for (String[] pair : kvPairs) {
                String normKey = pair[0]
                    .replaceAll("^\\*+|\\*+$", "")
                    .replaceAll("[\\s_-]+", "")
                    .toLowerCase(Locale.ROOT)
                    .trim();
                String v = pair[1].trim();
                if (v.isEmpty()) continue;
                if ("cookie".equals(normKey) || "cookies".equals(normKey) || normKey.endsWith("cookie")) {
                    inlineCookie = v;
                } else if ("visitordata".equals(normKey) || "xgoogvisitorid".equals(normKey)) {
                    String s = sanitizeHeaderVal(v, 512);
                    if (!s.isEmpty()) inlineVisitor = s;
                } else if ("datasyncid".equals(normKey) || "xgoogpageid".equals(normKey) || "onbehalfofuser".equals(normKey)) {
                    String s = normalizeDataSyncId(v);
                    if (!s.isEmpty()) inlineDataSync = s;
                } else if ("authuser".equals(normKey) || "xgoogauthuser".equals(normKey)) {
                    String s = sanitizeAuthUserVal(v);
                    if (!s.isEmpty()) inlineAuthUser = s;
                } else if ("accountname".equals(normKey)) {
                    inlineAccountName = v;
                } else if ("accountemail".equals(normKey)) {
                    inlineAccountEmail = v;
                } else if ("accountchannelhandle".equals(normKey) || "accounthandle".equals(normKey) || "channelhandle".equals(normKey)) {
                    inlineAccountHandle = v;
                }
            }

            String candidateCookieSource = !starKeys.isEmpty() ? inlineCookie : (inlineCookie.isEmpty() ? raw : inlineCookie);
            String cookie = sanitizeHeaderVal(normalizeCookieHeaderStr(candidateCookieSource), 32768);
            if (!cookie.isEmpty() && !extractSapisidFromCookie(cookie).isEmpty()) {
                JSONObject cred = new JSONObject();
                cred.put("cookie", cookie);
                if (!inlineVisitor.isEmpty()) cred.put("visitorData", inlineVisitor);
                if (!inlineDataSync.isEmpty()) cred.put("dataSyncId", inlineDataSync);
                if (!inlineAuthUser.isEmpty()) cred.put("authUser", inlineAuthUser);
                if (!inlineAccountName.isEmpty()) cred.put("accountName", inlineAccountName);
                if (!inlineAccountEmail.isEmpty()) cred.put("accountEmail", inlineAccountEmail);
                if (!inlineAccountHandle.isEmpty()) cred.put("accountHandle", inlineAccountHandle);
                cred.put(
                    "authMode",
                    requireCookieOnly
                        ? "cookie"
                        : ((!inlineVisitor.isEmpty() || !inlineDataSync.isEmpty() || !starKeys.isEmpty()) ? "innertune" : "cookie")
                );
                res.ok = true;
                res.credential = cred;
                res.sourceFormat = !starKeys.isEmpty() ? "innertune_export" : "cookie_header";
                res.cookieCount = countCookiePairsStr(cookie);
                return res;
            }
        } catch (JSONException e) {
            res.error = "No se pudo procesar el formato de la credencial.";
            return res;
        }

        res.error = requireCookieOnly
            ? "Formato no reconocido. Usa cookies de music.youtube.com con SAPISID (cabecera Cookie, cookies.txt Netscape o JSON de Cookie-Editor / Metrolist)."
            : "Credencial no reconocida. Usa una cookie de YouTube Music con SAPISID, cookies.txt Netscape, JSON de InnerTune/Cookie-Editor o un token OAuth Bearer (ya29...).";
        return res;
    }

    private static boolean hasYtmSessionAuthCookie(String cookie) {
        if (cookie == null || cookie.isEmpty()) return false;
        String[] names = new String[] { "SID", "HSID", "SSID", "__Secure-1PSID", "__Secure-3PSID", "LOGIN_INFO" };
        for (String n : names) {
            if (!extractCookieVal(cookie, n).isEmpty()) return true;
        }
        return false;
    }

    private static boolean isYtmResponseSignedOut(Object root) {
        final boolean[] flags = new boolean[] { false, false, false }; // [signIn, accountHeader, libraryItem]
        walkYtmSignedOut(root, flags);
        if (flags[1] || flags[2]) return false;
        return flags[0];
    }

    private static void walkYtmSignedOut(Object node, boolean[] flags) {
        if (node == null) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) walkYtmSignedOut(arr.opt(i), flags);
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        if (obj.has("activeAccountHeaderRenderer")) flags[1] = true;
        if (obj.has("signInEndpoint")) flags[0] = true;
        if (obj.has("musicResponsiveListItemRenderer") || obj.has("musicTwoRowItemRenderer")) flags[2] = true;
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            walkYtmSignedOut(obj.opt(it.next()), flags);
        }
    }

    private static JSONObject extractYtmAccountInfo(Object root) {
        JSONObject out = new JSONObject();
        walkYtmAccountInfo(root, out);
        return out;
    }

    private static String jsonError(String message) {
        String msg = (message == null || message.trim().isEmpty()) ? "Error" : message.trim();
        return "{\"error\":" + JSONObject.quote(msg) + "}";
    }

    private static void walkYtmAccountInfo(Object node, JSONObject out) {
        if (node == null) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) walkYtmAccountInfo(arr.opt(i), out);
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        JSONObject hdr = obj.optJSONObject("activeAccountHeaderRenderer");
        if (hdr != null) {
            try {
                if (out.optString("accountName", "").isEmpty()) out.put("accountName", readRuns(hdr.opt("accountName")));
                if (out.optString("accountEmail", "").isEmpty()) out.put("accountEmail", readRuns(hdr.opt("email")));
                if (out.optString("accountHandle", "").isEmpty()) out.put("accountHandle", readRuns(hdr.opt("channelHandle")));
                JSONObject photo = hdr.optJSONObject("accountPhoto");
                JSONArray thumbs = photo != null ? photo.optJSONArray("thumbnails") : null;
                if (out.optString("avatarUrl", "").isEmpty() && thumbs != null && thumbs.length() > 0) {
                    JSONObject last = thumbs.optJSONObject(thumbs.length() - 1);
                    String u = last != null ? last.optString("url", "") : "";
                    if (u.toLowerCase(Locale.ROOT).startsWith("https://")) out.put("avatarUrl", u);
                }
            } catch (JSONException ignored) {}
            return;
        }
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            walkYtmAccountInfo(obj.opt(it.next()), out);
        }
    }

    private static JSONObject safeYtmStatusJson(JSONObject s) {
        JSONObject out = new JSONObject();
        try {
            if (s == null) {
                out.put("connected", false);
                out.put("authMode", JSONObject.NULL);
                out.put("accountName", JSONObject.NULL);
                out.put("accountEmail", JSONObject.NULL);
                out.put("accountHandle", JSONObject.NULL);
                out.put("avatarUrl", JSONObject.NULL);
                out.put("hasVisitorData", false);
                out.put("hasDataSyncId", false);
                out.put("updatedAt", JSONObject.NULL);
                return out;
            }
            out.put("connected", true);
            out.put("authMode", s.optString("authMode", "innertune"));
            out.put("accountName", s.optString("accountName", "").isEmpty() ? JSONObject.NULL : s.optString("accountName"));
            String email = !s.optString("accountEmail", "").isEmpty() ? s.optString("accountEmail") : s.optString("gmailEmail", "");
            out.put("accountEmail", email.isEmpty() ? JSONObject.NULL : email);
            out.put("accountHandle", s.optString("accountHandle", "").isEmpty() ? JSONObject.NULL : s.optString("accountHandle"));
            out.put("avatarUrl", s.optString("avatarUrl", "").isEmpty() ? JSONObject.NULL : s.optString("avatarUrl"));
            out.put("hasVisitorData", !s.optString("visitorData", "").isEmpty());
            out.put("hasDataSyncId", !s.optString("dataSyncId", "").isEmpty());
            out.put("updatedAt", s.optLong("updatedAt", System.currentTimeMillis()));
        } catch (JSONException ignored) {}
        return out;
    }

    private static JSONObject safeMetrolistStatusJson(JSONObject s) {
        JSONObject out = new JSONObject();
        try {
            if (s == null) {
                out.put("connected", false);
                out.put("sourceFormat", JSONObject.NULL);
                out.put("cookieCount", 0);
                out.put("accountName", JSONObject.NULL);
                out.put("accountEmail", JSONObject.NULL);
                out.put("accountHandle", JSONObject.NULL);
                out.put("avatarUrl", JSONObject.NULL);
                out.put("hasVisitorData", false);
                out.put("hasDataSyncId", false);
                out.put("authUser", "0");
                out.put("updatedAt", JSONObject.NULL);
                return out;
            }
            out.put("connected", true);
            out.put("sourceFormat", s.optString("sourceFormat", "cookie_header"));
            out.put("cookieCount", s.optInt("cookieCount", 0));
            out.put("accountName", s.optString("accountName", "").isEmpty() ? JSONObject.NULL : s.optString("accountName"));
            out.put("accountEmail", s.optString("accountEmail", "").isEmpty() ? JSONObject.NULL : s.optString("accountEmail"));
            out.put("accountHandle", s.optString("accountHandle", "").isEmpty() ? JSONObject.NULL : s.optString("accountHandle"));
            String avatar = s.optString("avatarUrl", "");
            out.put("avatarUrl", avatar.toLowerCase(Locale.ROOT).startsWith("https://") ? avatar : JSONObject.NULL);
            out.put("hasVisitorData", !s.optString("visitorData", "").isEmpty());
            out.put("hasDataSyncId", !s.optString("dataSyncId", "").isEmpty());
            String au = s.optString("authUser", "0");
            out.put("authUser", au.isEmpty() ? "0" : au);
            out.put("updatedAt", s.optLong("updatedAt", System.currentTimeMillis()));
        } catch (JSONException ignored) {}
        return out;
    }

    private static ApiResult handleYtmStatus() {
        return new ApiResult(200, safeYtmStatusJson(loadSessionJson(KEY_YTM_SESSION)).toString());
    }

    private static ApiResult handleMetrolistStatus() {
        return new ApiResult(200, safeMetrolistStatusJson(loadSessionJson(KEY_METROLIST_SESSION)).toString());
    }

    private static ApiResult handleConnectCommon(String bodyText, boolean isMetrolist) throws Exception {
        JSONObject body = new JSONObject(bodyText == null || bodyText.isEmpty() ? "{}" : bodyText);
        String rawCred = isMetrolist
            ? (!body.optString("cookies", "").trim().isEmpty() ? body.optString("cookies") : body.optString("cookie", ""))
            : (!body.optString("credential", "").trim().isEmpty() ? body.optString("credential") : body.optString("cookie", ""));
        ParsedCred parsed = parseYtmCredential(
            rawCred,
            body.optString("visitorData", ""),
            body.optString("dataSyncId", ""),
            body.optString("authUser", ""),
            isMetrolist
        );
        if (!parsed.ok) {
            return new ApiResult(400, new JSONObject().put("error", parsed.error).toString());
        }
        JSONObject cred = parsed.credential;
        JSONObject menuData = null;
        JSONObject libData = null;
        String libErr = "";
        try {
            menuData = ytmPostWithCred("account/account_menu", new JSONObject(), cred, 7000);
        } catch (Exception ignored) {}
        try {
            libData = ytmPostWithCred("browse", new JSONObject().put("browseId", "FEmusic_liked_playlists"), cred, 7000);
        } catch (Exception e) {
            libErr = String.valueOf(e.getMessage());
        }

        if (menuData == null && libData == null && (!cred.optString("visitorData", "").isEmpty() || !cred.optString("dataSyncId", "").isEmpty())) {
            JSONObject stripped = new JSONObject(cred.toString());
            stripped.remove("visitorData");
            stripped.remove("dataSyncId");
            JSONObject retryMenu = null;
            JSONObject retryLib = null;
            try {
                retryMenu = ytmPostWithCred("account/account_menu", new JSONObject(), stripped, 7000);
            } catch (Exception ignored) {}
            try {
                retryLib = ytmPostWithCred("browse", new JSONObject().put("browseId", "FEmusic_liked_playlists"), stripped, 7000);
            } catch (Exception e) {
                libErr = String.valueOf(e.getMessage());
            }
            if (retryMenu != null || retryLib != null) {
                cred = stripped;
                menuData = retryMenu;
                libData = retryLib;
            }
        }

        if (menuData == null && libData == null) {
            String msg = libErr.matches(".*(401|403).*")
                ? (isMetrolist
                    ? "Cookies de Metrolist caducadas o rechazadas por YouTube Music (HTTP 401/403)."
                    : "Token InnerTune o cookie caducada/rechazada por YouTube Music (HTTP 401/403).")
                : ("No se pudo verificar con YouTube Music: " + (libErr.isEmpty() ? "error de red" : libErr));
            return new ApiResult(401, new JSONObject().put("error", msg).toString());
        }

        JSONObject accountInfo = menuData != null ? extractYtmAccountInfo(menuData) : new JSONObject();
        boolean hasAccount = !accountInfo.optString("accountName", "").isEmpty()
            || !accountInfo.optString("accountEmail", "").isEmpty()
            || !accountInfo.optString("accountHandle", "").isEmpty();
        boolean libSignedOut = libData != null && isYtmResponseSignedOut(libData);
        if (!hasAccount && (libSignedOut || libData == null)) {
            String cookieStr = cred.optString("cookie", "");
            if (!cookieStr.isEmpty() && !hasYtmSessionAuthCookie(cookieStr)) {
                return new ApiResult(400, new JSONObject().put(
                    "error",
                    "Faltan cookies HttpOnly de sesión (SID, HSID, SSID o __Secure-3PSID). Exporta desde Cookie-Editor / cookies.txt o DevTools → Network, no desde document.cookie."
                ).toString());
            }
            return new ApiResult(401, new JSONObject().put(
                "error",
                "YouTube Music respondió sin sesión iniciada. Asegúrate de exportar las cookies completas (incluyendo SID / __Secure-3PSID) o indica el AuthUser correcto si usas cuenta secundaria."
            ).toString());
        }

        String resolvedName = !accountInfo.optString("accountName", "").isEmpty()
            ? accountInfo.optString("accountName", "")
            : cred.optString("accountName", "");
        String resolvedEmail = !accountInfo.optString("accountEmail", "").isEmpty()
            ? accountInfo.optString("accountEmail", "")
            : cred.optString("accountEmail", "");
        String resolvedHandle = !accountInfo.optString("accountHandle", "").isEmpty()
            ? accountInfo.optString("accountHandle", "")
            : cred.optString("accountHandle", "");

        cred.put("accountName", resolvedName);
        cred.put("accountEmail", resolvedEmail);
        cred.put("accountHandle", resolvedHandle);
        cred.put("avatarUrl", accountInfo.optString("avatarUrl", ""));
        cred.put("updatedAt", System.currentTimeMillis());

        if (isMetrolist) {
            cred.put("sourceFormat", parsed.sourceFormat != null ? parsed.sourceFormat : "cookie_header");
            cred.put("cookieCount", parsed.cookieCount);
            saveSessionJson(KEY_METROLIST_SESSION, cred);
            JSONObject st = safeMetrolistStatusJson(cred);
            st.put("ok", true);
            return new ApiResult(200, st.toString());
        } else {
            String gmail = trimOrEmpty(body.optString("gmailEmail", ""));
            if (gmail.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
                cred.put("gmailEmail", gmail);
            }
            saveSessionJson(KEY_YTM_SESSION, cred);
            JSONObject st = safeYtmStatusJson(cred);
            st.put("ok", true);
            return new ApiResult(200, st.toString());
        }
    }

    private static ApiResult handleYtmConnect(String bodyText) {
        try {
            return handleConnectCommon(bodyText, false);
        } catch (Exception e) {
            return new ApiResult(502, jsonError(String.valueOf(e.getMessage())));
        }
    }

    private static ApiResult handleMetrolistConnect(String bodyText) {
        try {
            return handleConnectCommon(bodyText, true);
        } catch (Exception e) {
            return new ApiResult(502, jsonError(String.valueOf(e.getMessage())));
        }
    }

    private static JSONObject fetchYtmLibraryByTypeCred(JSONObject cred, String type) throws Exception {
        JSONObject out = new JSONObject();
        if ("songs".equals(type)) {
            JSONArray tracks = new JSONArray();
            Set<String> seen = new HashSet<>();
            boolean sawSignedOut = false;
            String[] songBrowseIds = new String[] { "VLLM", "FEmusic_liked_videos", "FEmusic_liked_songs" };
            for (String browseId : songBrowseIds) {
                try {
                    JSONObject b = new JSONObject();
                    b.put("browseId", browseId);
                    JSONObject data = ytmPostWithCred("browse", b, cred, 9000);
                    if (isYtmResponseSignedOut(data)) {
                        sawSignedOut = true;
                        continue;
                    }
                    Set<String> tokens = new HashSet<>();
                    for (int page = 0; page < 100 && data != null; page++) {
                        extractYtTracksRecursive(data, "ytliked", "YouTube Music", Integer.MAX_VALUE, seen, tracks);
                        String token = findContinuationToken(data);
                        if (token == null || tokens.contains(token)) break;
                        tokens.add(token);
                        JSONObject cb = new JSONObject();
                        cb.put("continuation", token);
                        data = ytmPostWithCred("browse", cb, cred, 9000);
                    }
                    if (tracks.length() > 0) break;
                } catch (Exception ignored) {}
            }
            if (tracks.length() == 0 && sawSignedOut) {
                throw new Exception("AUTH_EXPIRED");
            }
            out.put("tracks", tracks);
            return out;
        }

        boolean artists = "artists".equals(type);
        String[] browseIds = artists
            ? new String[] { "FEmusic_library_corpus_artists", "FEmusic_library_corpus_track_artists", "FEmusic_library_landing" }
            : new String[] { "FEmusic_liked_playlists", "FEmusic_library_landing" };
        JSONArray items = new JSONArray();
        Set<String> seen = new HashSet<>();
        boolean sawSignedOut = false;

        for (String browseId : browseIds) {
            try {
                JSONObject b = new JSONObject();
                b.put("browseId", browseId);
                JSONObject data = ytmPostWithCred("browse", b, cred, 9000);
                if (isYtmResponseSignedOut(data)) {
                    sawSignedOut = true;
                    continue;
                }
                extractCollectionsRecursive(data, artists, seen, items, 300);
                if (items.length() > 0 && !"FEmusic_library_corpus_artists".equals(browseId)) break;
            } catch (Exception ignored) {}
        }
        if (items.length() == 0 && sawSignedOut) {
            throw new Exception("AUTH_EXPIRED");
        }
        out.put("items", items);
        return out;
    }

    private static ApiResult handleSyncCommon(String bodyText, boolean isMetrolist) {
        String storageKey = isMetrolist ? KEY_METROLIST_SESSION : KEY_YTM_SESSION;
        JSONObject session = loadSessionJson(storageKey);
        if (session == null) {
            return new ApiResult(
                401,
                jsonError(
                    isMetrolist
                        ? "No hay sesión activa de Metrolist Cookies."
                        : "No hay sesión activa de InnerTune / YouTube Music."
                )
            );
        }
        try {
            JSONObject req = new JSONObject(bodyText == null || bodyText.isEmpty() ? "{}" : bodyText);
            String type = trimOrEmpty(req.optString("type", "all"));
            if ("songs".equals(type) || "playlists".equals(type) || "artists".equals(type)) {
                return new ApiResult(200, fetchYtmLibraryByTypeCred(session, type).toString());
            }

            java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(3);
            try {
                java.util.concurrent.Future<JSONObject> plFut = pool.submit(() -> fetchYtmLibraryByTypeCred(session, "playlists"));
                java.util.concurrent.Future<JSONObject> arFut = pool.submit(() -> fetchYtmLibraryByTypeCred(session, "artists"));
                java.util.concurrent.Future<JSONObject> sgFut = pool.submit(() -> fetchYtmLibraryByTypeCred(session, "songs"));

                JSONArray errors = new JSONArray();
                boolean authExpired = false;
                JSONArray playlists = new JSONArray();
                JSONArray artists = new JSONArray();
                JSONArray songs = new JSONArray();

                try {
                    playlists = plFut.get().optJSONArray("items");
                    if (playlists == null) playlists = new JSONArray();
                } catch (Exception ex) {
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    if ("AUTH_EXPIRED".equals(cause.getMessage())) authExpired = true;
                    else errors.put("playlists: " + cause.getMessage());
                }
                try {
                    artists = arFut.get().optJSONArray("items");
                    if (artists == null) artists = new JSONArray();
                } catch (Exception ex) {
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    if ("AUTH_EXPIRED".equals(cause.getMessage())) authExpired = true;
                    else errors.put("artists: " + cause.getMessage());
                }
                try {
                    songs = sgFut.get().optJSONArray("tracks");
                    if (songs == null) songs = new JSONArray();
                } catch (Exception ex) {
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    if ("AUTH_EXPIRED".equals(cause.getMessage())) authExpired = true;
                    else errors.put("songs: " + cause.getMessage());
                }

                if (authExpired && playlists.length() == 0 && artists.length() == 0 && songs.length() == 0) {
                    saveSessionJson(storageKey, null);
                    return new ApiResult(
                        401,
                        jsonError(
                            isMetrolist
                                ? "Las cookies de Metrolist caducaron. Vuelve a importarlas."
                                : "Tu sesión de YouTube Music caducó. Vuelve a conectar tu token o cookie."
                        )
                    );
                }

                JSONObject out = new JSONObject();
                out.put("playlists", playlists);
                out.put("artists", artists);
                out.put("songs", songs);
                out.put("errors", errors);
                return new ApiResult(200, out.toString());
            } finally {
                pool.shutdownNow();
            }
        } catch (Exception e) {
            if ("AUTH_EXPIRED".equals(e.getMessage())) {
                saveSessionJson(storageKey, null);
                return new ApiResult(401, jsonError("La sesión de YouTube Music caducó."));
            }
            return new ApiResult(502, jsonError(String.valueOf(e.getMessage())));
        }
    }

    private static ApiResult handleYtmSync(String bodyText) {
        return handleSyncCommon(bodyText, false);
    }

    private static ApiResult handleMetrolistSync(String bodyText) {
        return handleSyncCommon(bodyText, true);
    }

    private static ApiResult handleGoogleYouTubeSync(JSONObject headers) {
        String authHeader = headerVal(headers, "Authorization");
        String accessToken = authHeader.replaceFirst("(?i)^Bearer\\s+", "").trim();
        if (accessToken.isEmpty() || accessToken.equalsIgnoreCase(authHeader.trim())) {
            return new ApiResult(401, "{\"error\":\"Falta el token OAuth de Google / YouTube.\"}");
        }
        try {
            Map<String, String> gHdr = new HashMap<>();
            gHdr.put("Authorization", "Bearer " + accessToken);
            gHdr.put("Accept", "application/json");
            JSONArray playlists = new JSONArray();
            JSONArray artists = new JSONArray();
            JSONArray songs = new JSONArray();
            JSONArray errors = new JSONArray();
            JSONObject myChannel = null;
            Set<String> seenArtists = new HashSet<>();
            int auth401Count = 0;

            try {
                HttpResp chResp = httpGet(
                    "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true&maxResults=10",
                    gHdr,
                    8000
                );
                if (chResp.status == 401) {
                    auth401Count++;
                } else if (chResp.status >= 200 && chResp.status < 300 && chResp.body != null) {
                    JSONObject chData = new JSONObject(chResp.body);
                    JSONArray items = chData.optJSONArray("items");
                    if (items != null) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject ch = items.optJSONObject(i);
                            if (ch == null) continue;
                            String id = ch.optString("id", "").trim();
                            JSONObject sn = ch.optJSONObject("snippet");
                            JSONObject st = ch.optJSONObject("statistics");
                            if (id.isEmpty() || sn == null) continue;
                            String title = sn.optString("title", "Mi canal de YouTube");
                            String customUrl = sn.optString("customUrl", "").trim();
                            String handle = "";
                            if (!customUrl.isEmpty()) {
                                handle = customUrl.startsWith("@") ? customUrl : ("@" + customUrl.replaceFirst("^@+", ""));
                            }
                            String cover = "";
                            if (sn.optJSONObject("thumbnails") != null) {
                                JSONObject th = sn.optJSONObject("thumbnails");
                                JSONObject best = th.optJSONObject("high") != null ? th.optJSONObject("high") : th.optJSONObject("medium");
                                if (best != null) cover = best.optString("url", "");
                            }
                            String subs = st != null ? st.optString("subscriberCount", "") : "";
                            String vids = st != null ? st.optString("videoCount", "") : "";
                            StringBuilder subB = new StringBuilder();
                            if (!handle.isEmpty()) subB.append(handle);
                            if (!subs.isEmpty()) {
                                if (subB.length() > 0) subB.append(" · ");
                                subB.append(subs).append(" suscriptores");
                            }
                            if (!vids.isEmpty()) {
                                if (subB.length() > 0) subB.append(" · ");
                                subB.append(vids).append(" vídeos");
                            }
                            String subtitle = subB.length() > 0 ? subB.toString() : "Mi canal de YouTube Music";
                            if (myChannel == null) {
                                myChannel = new JSONObject();
                                myChannel.put("id", id);
                                myChannel.put("title", title);
                                if (!handle.isEmpty()) myChannel.put("handle", handle);
                                if (!subs.isEmpty()) myChannel.put("subscribers", subs + " suscriptores");
                                if (!vids.isEmpty()) myChannel.put("videoCount", vids + " vídeos");
                                myChannel.put("subtitle", subtitle);
                                myChannel.put("cover", cover);
                                myChannel.put("url", !handle.isEmpty() ? ("https://www.youtube.com/" + handle) : ("https://www.youtube.com/channel/" + id));
                            }
                            if (!seenArtists.contains(id)) {
                                seenArtists.add(id);
                                JSONObject art = new JSONObject();
                                art.put("kind", "artist");
                                art.put("id", id);
                                art.put("title", title);
                                art.put("subtitle", !handle.isEmpty() ? (handle + " · Mi canal") : "Mi canal de YouTube Music");
                                art.put("cover", cover);
                                artists.put(art);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}

            HttpResp plResp = httpGet(
                "https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50",
                gHdr,
                8000
            );
            if (plResp.status == 401) {
                auth401Count++;
            } else if (plResp.status == 403) {
                errors.put("playlists: permiso youtube.readonly requerido");
            } else if (plResp.status >= 200 && plResp.status < 300 && plResp.body != null) {
                JSONObject plData = new JSONObject(plResp.body);
                JSONArray items = plData.optJSONArray("items");
                if (items != null) {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject p = items.optJSONObject(i);
                        if (p == null) continue;
                        String id = p.optString("id", "");
                        JSONObject sn = p.optJSONObject("snippet");
                        JSONObject cd = p.optJSONObject("contentDetails");
                        String title = sn != null ? sn.optString("title", "YouTube Playlist") : "YouTube Playlist";
                        int count = cd != null ? cd.optInt("itemCount", 0) : 0;
                        String cover = "";
                        if (sn != null && sn.optJSONObject("thumbnails") != null) {
                            JSONObject th = sn.optJSONObject("thumbnails");
                            JSONObject best = th.optJSONObject("high") != null ? th.optJSONObject("high") : th.optJSONObject("medium");
                            if (best != null) cover = best.optString("url", "");
                        }
                        if (!id.isEmpty()) {
                            JSONObject col = new JSONObject();
                            col.put("kind", "playlist");
                            col.put("id", id);
                            col.put("title", title);
                            col.put("subtitle", count + " tracks");
                            col.put("cover", cover);
                            playlists.put(col);
                        }
                    }
                }
            } else {
                errors.put("playlists: HTTP " + plResp.status);
            }

            try {
                HttpResp subResp = httpGet(
                    "https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50",
                    gHdr,
                    8000
                );
                if (subResp.status == 401) {
                    auth401Count++;
                } else if (subResp.status >= 200 && subResp.status < 300 && subResp.body != null) {
                    JSONObject subData = new JSONObject(subResp.body);
                    JSONArray items = subData.optJSONArray("items");
                    if (items != null) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject it = items.optJSONObject(i);
                            if (it == null) continue;
                            JSONObject sn = it.optJSONObject("snippet");
                            JSONObject resId = sn != null ? sn.optJSONObject("resourceId") : null;
                            String chId = resId != null ? resId.optString("channelId", "").trim() : "";
                            String title = sn != null ? sn.optString("title", "").trim() : "";
                            if (chId.isEmpty() || title.isEmpty() || seenArtists.contains(chId)) continue;
                            seenArtists.add(chId);
                            String cover = "";
                            if (sn != null && sn.optJSONObject("thumbnails") != null) {
                                JSONObject th = sn.optJSONObject("thumbnails");
                                JSONObject best = th.optJSONObject("high") != null ? th.optJSONObject("high") : th.optJSONObject("medium");
                                if (best != null) cover = best.optString("url", "");
                            }
                            JSONObject art = new JSONObject();
                            art.put("kind", "artist");
                            art.put("id", chId);
                            art.put("title", title.replaceFirst("\\s*-\\s*Topic$", ""));
                            art.put("subtitle", "YouTube Music");
                            art.put("cover", cover);
                            artists.put(art);
                        }
                    }
                }
            } catch (Exception ignored) {}

            try {
                HttpResp lkResp = httpGet(
                    "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=LL&maxResults=50",
                    gHdr,
                    8000
                );
                if (lkResp.status == 401) {
                    auth401Count++;
                } else if (lkResp.status >= 200 && lkResp.status < 300 && lkResp.body != null) {
                    JSONObject lkData = new JSONObject(lkResp.body);
                    JSONArray items = lkData.optJSONArray("items");
                    if (items != null) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject it = items.optJSONObject(i);
                            if (it == null) continue;
                            JSONObject sn = it.optJSONObject("snippet");
                            JSONObject cd = it.optJSONObject("contentDetails");
                            JSONObject resId = sn != null ? sn.optJSONObject("resourceId") : null;
                            String vid = cd != null ? cd.optString("videoId", "") : "";
                            if (vid.isEmpty() && resId != null) vid = resId.optString("videoId", "");
                            if (!vid.matches("^[\\w-]{11}$")) continue;
                            String title = sn != null ? sn.optString("title", "Track " + vid) : ("Track " + vid);
                            if ("Deleted video".equals(title) || "Private video".equals(title)) continue;
                            String artist = sn != null
                                ? sn.optString("videoOwnerChannelTitle", sn.optString("channelTitle", "YouTube Music"))
                                    .replaceFirst("\\s*-\\s*Topic$", "")
                                : "YouTube Music";
                            String cover = "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg";
                            if (sn != null && sn.optJSONObject("thumbnails") != null) {
                                JSONObject th = sn.optJSONObject("thumbnails");
                                JSONObject best = th.optJSONObject("high") != null ? th.optJSONObject("high") : th.optJSONObject("medium");
                                if (best != null && !best.optString("url", "").isEmpty()) cover = best.optString("url");
                            }
                            JSONObject tr = new JSONObject();
                            tr.put("id", "ytliked_" + vid);
                            tr.put("title", title);
                            tr.put("artist", artist);
                            tr.put("album", "Me gusta · Gmail");
                            tr.put("platform", "youtube");
                            tr.put("youtubeId", vid);
                            tr.put("src", vid);
                            tr.put("cover", cover);
                            tr.put("duration", 0);
                            songs.put(tr);
                        }
                    }
                }
            } catch (Exception ignored) {}

            if (auth401Count >= 2 && myChannel == null && playlists.length() == 0 && artists.length() == 0 && songs.length() == 0) {
                return new ApiResult(401, "{\"error\":\"El permiso de Gmail / YouTube caducó. Vuelve a iniciar sesión con Google.\"}");
            }

            JSONObject out = new JSONObject();
            out.put("playlists", playlists);
            out.put("artists", artists);
            out.put("songs", songs);
            if (myChannel != null) out.put("myChannel", myChannel);
            out.put("errors", errors);
            return new ApiResult(200, out.toString());
        } catch (Exception e) {
            return new ApiResult(502, jsonError(String.valueOf(e.getMessage())));
        }
    }

    private static ApiResult ytmLibrary(String bodyText) {
        try {
            return ytmLibraryInner(bodyText);
        } catch (Exception e) {
            String msg = String.valueOf(e.getMessage()).replace("\\", "").replace("\"", "'");
            return new ApiResult(502, "{\"error\":\"" + msg + "\"}");
        }
    }

    private static ApiResult ytmLibraryInner(String bodyText) throws Exception {
        JSONObject req = new JSONObject(bodyText == null || bodyText.isEmpty() ? "{}" : bodyText);
        String rawCred = trimOrEmpty(req.optString("cookie", ""));
        String type = req.optString("type", "");
        ParsedCred parsed = parseYtmCredential(rawCred, "", "", "", false);
        if (!parsed.ok) {
            return new ApiResult(400, new JSONObject().put("error", parsed.error).toString());
        }
        return new ApiResult(200, fetchYtmLibraryByTypeCred(parsed.credential, type).toString());
    }

    private static JSONArray searchYtMusic(String query) {
        JSONArray list = new JSONArray();
        String[] filters = new String[] { YTM_SONGS_FILTER, "" };
        for (String params : filters) {
            try {
                JSONObject body = new JSONObject();
                body.put("query", query);
                if (!params.isEmpty()) body.put("params", params);
                JSONObject data = ytmPost("search", body, 4500);
                if (data == null) continue;
                Set<String> seen = new HashSet<>();
                extractYtTracksRecursive(data, "yt_live", "YouTube Music", 25, seen, list);
                if (list.length() > 0) return list;
            } catch (Exception ignored) {}
        }
        return list;
    }

    private static String browseIdOf(JSONObject mr) {
        JSONObject nav = mr.optJSONObject("navigationEndpoint");
        JSONObject be = nav != null ? nav.optJSONObject("browseEndpoint") : null;
        if (be != null && !be.optString("browseId", "").isEmpty()) return be.optString("browseId");
        try {
            JSONArray cols = mr.optJSONArray("flexColumns");
            if (cols != null && cols.length() > 0) {
                JSONObject fc = cols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                JSONObject text = fc != null ? fc.optJSONObject("text") : null;
                JSONArray runs = text != null ? text.optJSONArray("runs") : null;
                if (runs != null && runs.length() > 0) {
                    JSONObject runNav = runs.optJSONObject(0).optJSONObject("navigationEndpoint");
                    JSONObject runBe = runNav != null ? runNav.optJSONObject("browseEndpoint") : null;
                    if (runBe != null && !runBe.optString("browseId", "").isEmpty()) {
                        return runBe.optString("browseId");
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static void extractCollectionsRecursive(Object node, boolean artists, Set<String> seen, JSONArray out) throws Exception {
        extractCollectionsRecursive(node, artists, seen, out, 24);
    }

    private static void extractCollectionsRecursive(Object node, boolean artists, Set<String> seen, JSONArray out, int max) throws Exception {
        if (node == null || out.length() >= max) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) extractCollectionsRecursive(arr.opt(i), artists, seen, out, max);
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        JSONObject mr = obj.optJSONObject("musicResponsiveListItemRenderer");
        if (mr != null && !"MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT".equals(mr.optString("musicItemRendererDisplayPolicy", ""))) {
            String rawBrowseId = browseIdOf(mr);
            String browseId = artists ? rawBrowseId.replaceFirst("^MPLA", "") : rawBrowseId;
            boolean ok = artists
                ? browseId.matches("^UC[\\w-]+$")
                : browseId.matches("^(?:VL[\\w-]+|(?:PL|RDCLAK|OLAK|RDAMPL|LM|SE)[\\w-]*)$");
            if (ok && !seen.contains(browseId)) {
                seen.add(browseId);
                JSONArray cols = mr.optJSONArray("flexColumns");
                String title = "";
                String subtitle = "";
                if (cols != null && cols.length() > 0 && cols.optJSONObject(0) != null) {
                    JSONObject c0 = cols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (c0 != null) title = readRuns(c0.opt("text"));
                }
                if (cols != null && cols.length() > 1 && cols.optJSONObject(1) != null) {
                    JSONObject c1 = cols.optJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (c1 != null) subtitle = readRuns(c1.opt("text"));
                }
                String cover = "";
                try {
                    JSONArray thumbs = mr.getJSONObject("thumbnail").getJSONObject("musicThumbnailRenderer")
                        .getJSONObject("thumbnail").getJSONArray("thumbnails");
                    cover = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "")
                        .replaceAll("=w\\d+-h\\d+[^&]*$", "=w544-h544-l90-rj");
                } catch (Exception ignored) {}
                if (!title.isEmpty()) {
                    JSONObject item = new JSONObject();
                    item.put("kind", artists ? "artist" : "playlist");
                    item.put("id", artists ? browseId : browseId.replaceFirst("^VL", ""));
                    item.put("title", title);
                    item.put("subtitle", subtitle);
                    item.put("cover", cover);
                    out.put(item);
                }
            }
        }
        JSONObject mt = obj.optJSONObject("musicTwoRowItemRenderer");
        if (mt != null) {
            String rawBrowseId = "";
            JSONObject ne = mt.optJSONObject("navigationEndpoint");
            if (ne != null && ne.optJSONObject("browseEndpoint") != null) {
                rawBrowseId = ne.optJSONObject("browseEndpoint").optString("browseId", "");
            }
            if (rawBrowseId.isEmpty()) {
                try {
                    JSONObject tObj = mt.optJSONObject("title");
                    JSONArray runs = tObj != null ? tObj.optJSONArray("runs") : null;
                    if (runs != null && runs.length() > 0) {
                        JSONObject rNav = runs.optJSONObject(0).optJSONObject("navigationEndpoint");
                        JSONObject rBe = rNav != null ? rNav.optJSONObject("browseEndpoint") : null;
                        if (rBe != null) rawBrowseId = rBe.optString("browseId", "");
                    }
                } catch (Exception ignored) {}
            }
            String browseId = artists ? rawBrowseId.replaceFirst("^MPLA", "") : rawBrowseId;
            boolean ok = artists
                ? browseId.matches("^UC[\\w-]+$")
                : browseId.matches("^(?:VL[\\w-]+|(?:PL|RDCLAK|OLAK|RDAMPL|LM|SE)[\\w-]*)$");
            if (ok && !seen.contains(browseId)) {
                seen.add(browseId);
                String title = readRuns(mt.opt("title"));
                if (title.isEmpty() && browseId.matches("^(VL)?LM$")) title = "Me gusta";
                String subtitle = readRuns(mt.opt("subtitle"));
                String cover = "";
                try {
                    JSONArray thumbs = mt.getJSONObject("thumbnailRenderer").getJSONObject("musicThumbnailRenderer")
                        .getJSONObject("thumbnail").getJSONArray("thumbnails");
                    cover = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "")
                        .replaceAll("=w\\d+-h\\d+[^&]*$", "=w544-h544-l90-rj");
                } catch (Exception ignored) {}
                if (!title.isEmpty()) {
                    JSONObject item = new JSONObject();
                    item.put("kind", artists ? "artist" : "playlist");
                    item.put("id", artists ? browseId : browseId.replaceFirst("^VL", ""));
                    item.put("title", title);
                    item.put("subtitle", subtitle);
                    item.put("cover", cover);
                    out.put(item);
                }
            }
        }
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            String key = it.next();
            if ("musicResponsiveListItemRenderer".equals(key) || "musicTwoRowItemRenderer".equals(key)) continue;
            extractCollectionsRecursive(obj.opt(key), artists, seen, out, max);
        }
    }

    private static JSONArray searchYtMusicCollections(String query, boolean artists) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        String[] filters = artists
            ? new String[] { YTM_ARTISTS_FILTER }
            : new String[] { "EgeKAQQoAEABagwQDhAKEAMQBBAJEAU%3D", "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D" };
        for (String params : filters) {
            try {
                JSONObject body = new JSONObject();
                body.put("query", query);
                body.put("params", params);
                JSONObject data = ytmPost("search", body, 4500);
                if (data != null) extractCollectionsRecursive(data, artists, seen, out);
            } catch (Exception ignored) {}
        }
        return out;
    }

    private static JSONArray fetchSongRadio(
        String videoId,
        String title,
        String artist,
        String genre,
        int limit,
        int round
    ) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        if (!videoId.isEmpty()) seen.add(videoId);

        if (videoId.matches("^[\\w-]{11}$")) {
            try {
                JSONObject body = new JSONObject();
                body.put("videoId", videoId);
                body.put("playlistId", "RD" + videoId);
                body.put("isAudioOnly", true);
                JSONObject data = ytmPost("next", body, 5500);
                if (data != null) {
                    extractYtTracksRecursive(data, "radio_" + videoId, (title.isEmpty() ? "Radio" : title) + " Mix", limit, seen, out);
                }
            } catch (Exception ignored) {}
        }

        if (out.length() < limit && (!artist.isEmpty() || !title.isEmpty() || !genre.isEmpty())) {
            String cleanArtist = artist.split(",")[0].trim();
            String query = (cleanArtist + " " + title + " mix").trim();
            if (round % 2 == 1) query = (cleanArtist + " similar songs").trim();
            if (!genre.isEmpty()) query = (genre + " " + cleanArtist + " similar artists").trim();
            JSONArray hits = searchYtMusic(query);
            for (int i = 0; i < hits.length() && out.length() < limit; i++) {
                JSONObject t = hits.optJSONObject(i);
                if (t == null) continue;
                String vid = t.optString("youtubeId", "");
                if (!vid.isEmpty() && seen.contains(vid)) continue;
                if (!vid.isEmpty()) seen.add(vid);
                out.put(t);
            }
        }
        return out;
    }

    private static String findContinuationToken(Object node) {
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) {
                String t = findContinuationToken(arr.opt(i));
                if (t != null) return t;
            }
            return null;
        }
        if (!(node instanceof JSONObject)) return null;
        JSONObject obj = (JSONObject) node;
        JSONObject cc = obj.optJSONObject("continuationCommand");
        if (cc != null && !cc.optString("token", "").isEmpty()) return cc.optString("token");
        JSONObject nc = obj.optJSONObject("nextContinuationData");
        if (nc != null && !nc.optString("continuation", "").isEmpty()) return nc.optString("continuation");
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            String t = findContinuationToken(obj.opt(it.next()));
            if (t != null) return t;
        }
        return null;
    }

    private static String findPlaylistTitle(JSONObject data) {
        try {
            JSONObject tabs0 = data.getJSONObject("contents")
                .getJSONObject("twoColumnBrowseResultsRenderer")
                .getJSONArray("tabs").getJSONObject(0)
                .getJSONObject("tabRenderer").getJSONObject("content")
                .getJSONObject("sectionListRenderer").getJSONArray("contents").getJSONObject(0);
            JSONObject header = tabs0.optJSONObject("musicResponsiveHeaderRenderer");
            if (header == null) {
                JSONObject editable = tabs0.optJSONObject("musicEditablePlaylistDetailHeaderRenderer");
                if (editable != null) header = editable.optJSONObject("header") != null
                    ? editable.optJSONObject("header").optJSONObject("musicResponsiveHeaderRenderer")
                    : null;
            }
            if (header != null) {
                String t = readRuns(header.opt("title"));
                if (!t.isEmpty()) return t;
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static JSONObject fetchYtMusicPlaylist(String listId, String seedVideoId) throws Exception {
        String title = "YouTube Music Playlist";
        JSONArray tracks = new JSONArray();
        Set<String> seen = new HashSet<>();

        try {
            boolean isMix = listId.startsWith("RD") || !seedVideoId.isEmpty();
            JSONObject body = new JSONObject();
            if (isMix) {
                body.put("playlistId", listId);
                if (!seedVideoId.isEmpty()) body.put("videoId", seedVideoId);
                body.put("isAudioOnly", true);
            } else {
                body.put("browseId", listId.startsWith("VL") ? listId : ("VL" + listId));
            }
            String ep = isMix ? "next" : "browse";
            JSONObject data = ytmPost(ep, body, 6500);
            if (data != null) {
                String t = findPlaylistTitle(data);
                if (!t.isEmpty()) title = t;
                extractYtTracksRecursive(data, "ytpl_" + listId, title, Integer.MAX_VALUE, seen, tracks);
                Set<String> visited = new HashSet<>();
                String token = findContinuationToken(data);
                while (token != null && !visited.contains(token)) {
                    visited.add(token);
                    JSONObject cb = new JSONObject();
                    cb.put("continuation", token);
                    JSONObject page = ytmPost(ep, cb, 7000);
                    if (page == null) break;
                    int before = tracks.length();
                    extractYtTracksRecursive(page, "ytpl_" + listId, title, Integer.MAX_VALUE, seen, tracks);
                    if (tracks.length() == before) break;
                    token = findContinuationToken(page);
                }
            }
        } catch (Exception ignored) {}

        JSONObject out = new JSONObject();
        out.put("title", title);
        out.put("tracks", tracks);
        return out;
    }

    private static JSONObject fetchSpotifyEmbed(String type, String id) throws Exception {
        String title = "album".equals(type) ? "Spotify Album" : "Spotify Playlist";
        JSONArray tracks = new JSONArray();
        HttpResp resp = httpGet("https://open.spotify.com/embed/" + type + "/" + urlEncode(id), null, 7000);
        if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
            Matcher m = Pattern.compile("<script id=\"__NEXT_DATA__\"[^>]*>([\\s\\S]*?)</script>", Pattern.CASE_INSENSITIVE).matcher(resp.body);
            if (m.find()) {
                JSONObject json = new JSONObject(m.group(1));
                JSONObject props = json.optJSONObject("props");
                JSONObject pageProps = props != null ? props.optJSONObject("pageProps") : null;
                JSONObject state = pageProps != null ? pageProps.optJSONObject("state") : null;
                JSONObject stateData = state != null ? state.optJSONObject("data") : null;
                JSONObject entity = stateData != null ? stateData.optJSONObject("entity") : null;
                if (entity != null) {
                    title = entity.optString("name", entity.optString("title", title));
                    String cover = "";
                    JSONObject coverArt = entity.optJSONObject("coverArt");
                    if (coverArt != null) {
                        JSONArray sources = coverArt.optJSONArray("sources");
                        if (sources != null && sources.length() > 0 && sources.optJSONObject(0) != null) {
                            cover = sources.optJSONObject(0).optString("url", "");
                        }
                    }
                    JSONArray list = entity.optJSONArray("trackList");
                    if (list != null) {
                        for (int i = 0; i < list.length(); i++) {
                            JSONObject item = list.optJSONObject(i);
                            if (item == null) continue;
                            String trTitle = item.optString("title", "").trim();
                            if (trTitle.isEmpty()) continue;
                            String artist = item.optString("subtitle", "Spotify").replace('\u00a0', ' ').trim();
                            String uriTrackId = extractSpotifyTrackId(item.optString("uri", ""));
                            String uid = uriTrackId != null ? uriTrackId : item.optString("uid", String.valueOf(i));
                            JSONObject tr = new JSONObject();
                            tr.put("id", "sp_" + id + "_" + uid);
                            tr.put("title", trTitle);
                            tr.put("artist", artist);
                            tr.put("album", title);
                            tr.put("platform", "youtube");
                            tr.put("cover", cover);
                            tr.put("duration", Math.round(item.optInt("duration", 0) / 1000.0));
                            tr.put("src", "resolve://" + urlEncode(artist + " " + trTitle));
                            tracks.put(tr);
                        }
                    }
                }
            }
        }
        JSONObject out = new JSONObject();
        out.put("title", title);
        out.put("tracks", tracks);
        return out;
    }

    private static String extractSpotifyTrackId(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;
        Matcher urlMatcher = Pattern
            .compile("open\\.spotify\\.com/(?:intl-[a-z-]+/)?track/([A-Za-z0-9]{22})", Pattern.CASE_INSENSITIVE)
            .matcher(s);
        if (urlMatcher.find()) return urlMatcher.group(1);
        Matcher uriMatcher = Pattern
            .compile("spotify:track:([A-Za-z0-9]{22})", Pattern.CASE_INSENSITIVE)
            .matcher(s);
        if (uriMatcher.find()) return uriMatcher.group(1);
        Matcher importedMatcher = Pattern
            .compile("^sp_[^_]+_([A-Za-z0-9]{22})$")
            .matcher(s);
        if (importedMatcher.find()) return importedMatcher.group(1);
        if (s.matches("^[A-Za-z0-9]{22}$")) return s;
        return null;
    }

    private static String fetchSpotifyTrackPreview(String rawTrackId) {
        String trackId = extractSpotifyTrackId(rawTrackId);
        if (trackId == null) return null;
        try {
            HttpResp resp = httpGet("https://open.spotify.com/embed/track/" + urlEncode(trackId), null, 3500);
            if (resp.status < 200 || resp.status >= 300 || resp.body == null) return null;
            String previewUrl = "";
            Matcher nextData = Pattern
                .compile("<script id=\"__NEXT_DATA__\"[^>]*>([\\s\\S]*?)</script>", Pattern.CASE_INSENSITIVE)
                .matcher(resp.body);
            if (nextData.find()) {
                try {
                    JSONObject json = new JSONObject(nextData.group(1));
                    JSONObject props = json.optJSONObject("props");
                    JSONObject pageProps = props != null ? props.optJSONObject("pageProps") : null;
                    JSONObject state = pageProps != null ? pageProps.optJSONObject("state") : null;
                    JSONObject stateData = state != null ? state.optJSONObject("data") : null;
                    JSONObject entity = stateData != null ? stateData.optJSONObject("entity") : null;
                    JSONObject audioPreview = entity != null ? entity.optJSONObject("audioPreview") : null;
                    if (audioPreview != null) {
                        previewUrl = trimOrEmpty(audioPreview.optString("url", ""));
                    }
                } catch (Exception ignored) {}
            }
            if (previewUrl.isEmpty()) {
                Matcher mp3 = Pattern
                    .compile("https://p\\.scdn\\.co/mp3-preview/[A-Za-z0-9]+")
                    .matcher(resp.body);
                if (mp3.find()) previewUrl = mp3.group(0);
            }
            if (!previewUrl.isEmpty() && isSafeExternalUrl(previewUrl)) {
                return previewUrl;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static JSONObject fetchOembed(String videoId) throws Exception {
        JSONObject out = new JSONObject();
        out.put("title", "YouTube Music " + videoId);
        out.put("author_name", "YouTube Music");
        try {
            JSONObject body = new JSONObject();
            body.put("videoId", videoId);
            body.put("isAudioOnly", true);
            JSONObject data = ytmPost("next", body, 5000);
            if (data != null) {
                JSONArray found = new JSONArray();
                extractYtTracksRecursive(data, "meta", "YouTube Music", 5, new HashSet<String>(), found);
                for (int i = 0; i < found.length(); i++) {
                    JSONObject t = found.optJSONObject(i);
                    if (t != null && videoId.equals(t.optString("youtubeId", ""))) {
                        out.put("title", t.optString("title", out.optString("title")));
                        out.put("author_name", t.optString("artist", out.optString("author_name")));
                        break;
                    }
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static JSONObject fetchArtwork(String artist, String title, String album) throws Exception {
        String q = (artist + " " + title).trim();
        if (q.isEmpty()) q = (artist + " " + album).trim();
        JSONObject empty = new JSONObject();
        empty.put("cover", JSONObject.NULL);
        if (q.length() < 2) return empty;

        try {
            HttpResp resp = httpGet("https://itunes.apple.com/search?term=" + urlEncode(q) + "&media=music&entity=song&limit=5", null, 3500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONArray results = data.optJSONArray("results");
                if (results != null && results.length() > 0) {
                    JSONObject r = results.optJSONObject(0);
                    String rawArt = r != null ? r.optString("artworkUrl100", r.optString("artworkUrl60", "")) : "";
                    if (!rawArt.isEmpty()) {
                        JSONObject out = new JSONObject();
                        out.put("cover", rawArt.replaceAll("/\\d+x\\d+bb\\.", "/1000x1000bb."));
                        out.put("album", r.optString("collectionName", ""));
                        out.put("artist", r.optString("artistName", ""));
                        out.put("title", r.optString("trackName", ""));
                        return out;
                    }
                }
            }
        } catch (Exception ignored) {}

        try {
            HttpResp resp = httpGet("https://api.deezer.com/search?q=" + urlEncode(q) + "&limit=5", null, 3500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONArray results = data.optJSONArray("data");
                if (results != null && results.length() > 0) {
                    JSONObject r = results.optJSONObject(0);
                    JSONObject alb = r.optJSONObject("album");
                    String cover = alb != null ? alb.optString("cover_xl", alb.optString("cover_big", "")) : "";
                    if (!cover.isEmpty()) {
                        JSONObject out = new JSONObject();
                        out.put("cover", cover);
                        return out;
                    }
                }
            }
        } catch (Exception ignored) {}

        return empty;
    }

    private static JSONObject probeAudioMeta(String rawUrl) throws Exception {
        JSONObject out = new JSONObject();
        out.put("contentType", "");
        out.put("bitrateKbps", 0);
        out.put("sampleRateHz", 0);
        out.put("contentLength", 0);
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(rawUrl).openConnection();
            conn.setRequestMethod("HEAD");
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(3000);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            conn.setRequestProperty("Icy-MetaData", "1");
            int status = conn.getResponseCode();
            if (status >= 200 && status < 400) {
                String ct = conn.getContentType();
                if (ct != null) out.put("contentType", ct.split(";")[0].trim().toLowerCase(Locale.ROOT));
                String icyBr = conn.getHeaderField("icy-br");
                if (icyBr != null) out.put("bitrateKbps", parseIntSafe(icyBr.split(",")[0], 0));
                String icySr = conn.getHeaderField("icy-sr");
                if (icySr != null) out.put("sampleRateHz", parseIntSafe(icySr, 0));
                long cl = conn.getContentLengthLong();
                if (cl > 0) out.put("contentLength", cl);
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return out;
    }

    private static void extractYtTracksRecursive(
        Object node,
        String idPrefix,
        String fallbackAlbum,
        int maxItems,
        Set<String> seen,
        JSONArray out
    ) throws Exception {
        if (node == null || out.length() >= maxItems) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length() && out.length() < maxItems; i++) {
                extractYtTracksRecursive(arr.opt(i), idPrefix, fallbackAlbum, maxItems, seen, out);
            }
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;

        String[] keys = new String[] { "playlistPanelVideoRenderer", "playlistVideoRenderer" };
        for (String k : keys) {
            JSONObject vr = obj.optJSONObject(k);
            if (vr != null) {
                String vid = vr.optString("videoId", "");
                boolean unplayable = vr.has("unplayableText") || (vr.has("isPlayable") && !vr.optBoolean("isPlayable", true));
                if (!unplayable && vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                    seen.add(vid);
                    String title = readRuns(vr.opt("title"));
                    if (title.isEmpty()) title = "Track " + vid;
                    String artist = readRuns(vr.opt("shortBylineText")).split("•")[0].trim();
                    if (artist.isEmpty()) artist = readRuns(vr.opt("longBylineText")).split("•")[0].trim();
                    if (artist.isEmpty()) artist = "YouTube Music";
                    int dur = parseIntSafe(vr.optString("lengthSeconds", "0"), 0);
                    if (dur == 0) dur = parseDurationText(readRuns(vr.opt("lengthText")));

                    JSONObject tr = new JSONObject();
                    tr.put("id", idPrefix + "_" + vid);
                    tr.put("title", title);
                    tr.put("artist", artist);
                    tr.put("album", fallbackAlbum);
                    tr.put("platform", "youtube");
                    tr.put("youtubeId", vid);
                    tr.put("src", vid);
                    tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                    tr.put("duration", dur);
                    out.put(tr);
                }
            }
        }

        JSONObject mr = obj.optJSONObject("musicResponsiveListItemRenderer");
        if (mr != null && !"MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT".equals(mr.optString("musicItemRendererDisplayPolicy", ""))) {
            JSONObject pid = mr.optJSONObject("playlistItemData");
            String vid = pid != null ? pid.optString("videoId", "") : "";
            if (vid.isEmpty()) {
                try {
                    vid = mr.getJSONObject("overlay").getJSONObject("musicItemThumbnailOverlayRenderer")
                        .getJSONObject("content").getJSONObject("musicPlayButtonRenderer")
                        .getJSONObject("playNavigationEndpoint").getJSONObject("watchEndpoint")
                        .optString("videoId", "");
                } catch (Exception ignored) {}
            }
            if (vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                seen.add(vid);
                JSONArray flexCols = mr.optJSONArray("flexColumns");
                String mTitle = "";
                String mArtist = "";
                String mAlbum = "";
                int mDur = 0;
                if (flexCols != null && flexCols.length() > 0 && flexCols.optJSONObject(0) != null) {
                    JSONObject f0 = flexCols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f0 != null) mTitle = readRuns(f0.opt("text"));
                }
                if (flexCols != null && flexCols.length() > 1 && flexCols.optJSONObject(1) != null) {
                    JSONObject f1 = flexCols.optJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f1 != null) {
                        List<String> parts = new ArrayList<>();
                        for (String piece : readRuns(f1.opt("text")).split("•")) {
                            if (!piece.trim().isEmpty()) parts.add(piece.trim());
                        }
                        if (!parts.isEmpty() && parts.get(0).matches("(?i)^(song|video|canci[oó]n|v[ií]deo)$")) parts.remove(0);
                        List<String> nonDur = new ArrayList<>();
                        for (String part : parts) {
                            if (part.matches("^\\d{1,2}(:\\d{2}){1,2}$")) mDur = parseDurationText(part);
                            else nonDur.add(part);
                        }
                        if (nonDur.size() > 0) mArtist = nonDur.get(0);
                        if (nonDur.size() > 1) mAlbum = nonDur.get(1);
                    }
                }
                if (flexCols != null && flexCols.length() > 2 && flexCols.optJSONObject(2) != null) {
                    JSONObject f2 = flexCols.optJSONObject(2).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f2 != null) {
                        String alb = readRuns(f2.opt("text"));
                        if (!alb.isEmpty()) mAlbum = alb;
                    }
                }
                if (mDur == 0) {
                    JSONArray fixed = mr.optJSONArray("fixedColumns");
                    if (fixed != null && fixed.length() > 0 && fixed.optJSONObject(0) != null) {
                        JSONObject fx = fixed.optJSONObject(0).optJSONObject("musicResponsiveListItemFixedColumnRenderer");
                        if (fx != null) mDur = parseDurationText(readRuns(fx.opt("text")));
                    }
                }
                if (mTitle.isEmpty()) mTitle = "Track " + vid;
                JSONObject tr = new JSONObject();
                tr.put("id", idPrefix + "_" + vid);
                tr.put("title", mTitle);
                tr.put("artist", mArtist.isEmpty() ? "YouTube Music" : mArtist);
                tr.put("album", mAlbum.isEmpty() ? fallbackAlbum : mAlbum);
                tr.put("platform", "youtube");
                tr.put("youtubeId", vid);
                tr.put("src", vid);
                tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                tr.put("duration", mDur);
                out.put(tr);
            }
        }

        Iterator<String> it = obj.keys();
        while (it.hasNext() && out.length() < maxItems) {
            String key = it.next();
            if (
                "playlistVideoRenderer".equals(key) ||
                "playlistPanelVideoRenderer".equals(key) ||
                "musicResponsiveListItemRenderer".equals(key)
            ) continue;
            extractYtTracksRecursive(obj.opt(key), idPrefix, fallbackAlbum, maxItems, seen, out);
        }
    }

    private static String readRuns(Object node) {
        if (!(node instanceof JSONObject)) return "";
        JSONObject obj = (JSONObject) node;
        JSONArray runs = obj.optJSONArray("runs");
        if (runs != null) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < runs.length(); i++) {
                JSONObject r = runs.optJSONObject(i);
                if (r != null) sb.append(r.optString("text", ""));
            }
            return sb.toString().trim();
        }
        return obj.optString("simpleText", "").trim();
    }

    private static final class HttpResp {
        final int status;
        final String body;
        HttpResp(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static HttpResp httpGet(String url, Map<String, String> headers, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            if (headers != null) {
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(), e.getValue());
                }
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            return new HttpResp(code, readAll(is));
        } finally {
            conn.disconnect();
        }
    }

    private static HttpResp httpPost(String url, String body, Map<String, String> headers, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            if (headers != null) {
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(), e.getValue());
                }
            }
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            return new HttpResp(code, readAll(is));
        } finally {
            conn.disconnect();
        }
    }

    private static String readAll(InputStream is) throws Exception {
        if (is == null) return "";
        try (InputStream closeable = is) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int r;
            while ((r = closeable.read(buf)) != -1) {
                baos.write(buf, 0, r);
            }
            return baos.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static boolean isSafeExternalUrl(String rawUrl) {
        try {
            URL u = new URL(rawUrl);
            String proto = u.getProtocol().toLowerCase(Locale.ROOT);
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = u.getHost().toLowerCase(Locale.ROOT);
            return !(
                host.isEmpty() ||
                "localhost".equals(host) ||
                "127.0.0.1".equals(host) ||
                "0.0.0.0".equals(host) ||
                "::1".equals(host) ||
                host.startsWith("10.") ||
                host.startsWith("192.168.") ||
                host.startsWith("169.254.") ||
                host.endsWith(".local") ||
                host.endsWith(".internal")
            );
        } catch (Exception e) {
            return false;
        }
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        for (String pair : query.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                map.put(decode(pair.substring(0, eq)), decode(pair.substring(eq + 1)));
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

    private static String urlEncode(String s) {
        try {
            return URLEncoder.encode(s, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return s;
        }
    }

    private static String headerVal(JSONObject headers, String key) {
        if (headers == null) return "";
        Iterator<String> it = headers.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (k.equalsIgnoreCase(key)) return headers.optString(k, "").trim();
        }
        return "";
    }

    private static String trimOrEmpty(String s) {
        return s == null ? "" : s.trim();
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return Integer.parseInt(s.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static int parseDurationText(String text) {
        String[] parts = trimOrEmpty(text).split(":");
        if (parts.length == 2) {
            return parseIntSafe(parts[0], 0) * 60 + parseIntSafe(parts[1], 0);
        }
        if (parts.length == 3) {
            return parseIntSafe(parts[0], 0) * 3600 + parseIntSafe(parts[1], 0) * 60 + parseIntSafe(parts[2], 0);
        }
        return 0;
    }

    private static String decodeXml(String s) {
        if (s == null) return "";
        return s
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&apos;", "'");
    }
}
