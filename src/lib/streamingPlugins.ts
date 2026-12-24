import { parseM3uContent } from './importers';
import { getGoogleYouTubeToken } from './googleAuth';
import { fetchYtmSessionStatus, loadYtmCookie, syncYtmLibraryFromSession, syncYtmWithGoogleToken } from './ytmLibrary';
import { fetchMetrolistStatus, syncMetrolistLibrary } from './metrolistLibrary';
import { safeApiFetchJson } from './directResolver';
import type { StreamingPluginEntry, StreamingPluginId, Track } from '../types';

export interface StreamingPluginMeta {
  id: StreamingPluginId;
  name: string;
  shortBadge: string;
  descEs: string;
  descEn: string;
  color: string;
  needsServerUrl: boolean;
  needsAuth: boolean;
  defaultUrl: string;
  urlPlaceholder: string;
}

export const STREAMING_PLUGIN_CATALOG: StreamingPluginMeta[] = [
  {
    id: 'youtube_music',
    name: 'YouTube Music',
    shortBadge: 'YT MUSIC',
    descEs: 'Addon oficial con acceso Gmail y token InnerTune / InnerTube',
    descEn: 'Official addon with Gmail sign-in & InnerTune / InnerTube token',
    color: '#FF0033',
    needsServerUrl: false,
    needsAuth: true,
    defaultUrl: 'https://music.youtube.com',
    urlPlaceholder: 'https://music.youtube.com',
  },
  {
    id: 'metrolist',
    name: 'Metrolist (Cookies)',
    shortBadge: 'METROLIST',
    descEs: 'Addon de acceso directo por cookies (Cookie, Netscape cookies.txt o JSON)',
    descEn: 'Direct cookie-based addon (Cookie header, Netscape cookies.txt or JSON)',
    color: '#22D3EE',
    needsServerUrl: false,
    needsAuth: true,
    defaultUrl: 'https://music.youtube.com',
    urlPlaceholder: 'https://music.youtube.com',
  },
  {
    id: 'navidrome',
    name: 'Navidrome',
    shortBadge: 'NAVIDROME',
    descEs: 'Servidor musical compatible con OpenSubsonic/Subsonic',
    descEn: 'OpenSubsonic/Subsonic self-hosted music server',
    color: '#3b82f6',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://music.tu-servidor.com',
  },
  {
    id: 'subsonic',
    name: 'Subsonic / SBB',
    shortBadge: 'SUBSONIC',
    descEs: 'Protocolo Subsonic / SBB clásico y servidores compatibles',
    descEn: 'Classic Subsonic / SBB protocol & compatible servers',
    color: '#f59e0b',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://subsonic.tu-servidor.com',
  },
  {
    id: 'opensubsonic',
    name: 'OpenSubsonic',
    shortBadge: 'OPENSUBSONIC',
    descEs: 'API moderna OpenSubsonic (Navidrome, Gonic, LMS)',
    descEn: 'Modern OpenSubsonic API (Navidrome, Gonic, LMS)',
    color: '#10b981',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://opensubsonic.tu-servidor.com',
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    shortBadge: 'MONOCHROME',
    descEs: 'Hi-Fi Lossless (Monochrome API, Monochroma u Octo-Fiesta)',
    descEn: 'Hi-Fi Lossless (Monochrome API, Monochroma or Octo-Fiesta)',
    color: '#e4e4e7',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: 'https://api.monochrome.tf',
    urlPlaceholder: 'https://api.monochrome.tf',
  },
  {
    id: 'airsonic',
    name: 'Airsonic',
    shortBadge: 'AIRSONIC',
    descEs: 'Streaming multimedia libre Airsonic / Airsonic-Advanced',
    descEn: 'Airsonic / Airsonic-Advanced media streamer',
    color: '#6366f1',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://airsonic.tu-servidor.com',
  },
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    shortBadge: 'JELLYFIN',
    descEs: 'Biblioteca de audio y carátulas desde servidor Jellyfin',
    descEn: 'Stream audio library & cover art from Jellyfin server',
    color: '#a855f7',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://jellyfin.tu-servidor.com',
  },
  {
    id: 'plex',
    name: 'Plex Music',
    shortBadge: 'PLEX',
    descEs: 'Conector para biblioteca musical Plex Media Server',
    descEn: 'Plex Media Server audio connector',
    color: '#eab308',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://plex.tu-servidor.com:32400',
  },
  {
    id: 'funkwhale',
    name: 'Funkwhale',
    shortBadge: 'FUNKWHALE',
    descEs: 'Pods federados de audio e independientes (API v1)',
    descEn: 'Federated audio pods & indie music (API v1)',
    color: '#ec4899',
    needsServerUrl: true,
    needsAuth: false,
    defaultUrl: 'https://open.audio',
    urlPlaceholder: 'https://open.audio',
  },
  {
    id: 'ampache',
    name: 'Ampache',
    shortBadge: 'AMPACHE',
    descEs: 'Servidor musical Ampache con API Subsonic/JSON',
    descEn: 'Ampache music server via Subsonic/JSON API',
    color: '#14b8a6',
    needsServerUrl: true,
    needsAuth: true,
    defaultUrl: '',
    urlPlaceholder: 'https://ampache.tu-servidor.com',
  },
  {
    id: 'radio_browser',
    name: 'Radio Browser',
    shortBadge: 'RADIO',
    descEs: 'Miles de emisoras de radio online gratuitas en directo',
    descEn: 'Thousands of free live online radio stations',
    color: '#ef4444',
    needsServerUrl: false,
    needsAuth: false,
    defaultUrl: 'https://de1.api.radio-browser.info',
    urlPlaceholder: 'https://de1.api.radio-browser.info',
  },
  {
    id: 'internet_archive',
    name: 'Internet Archive',
    shortBadge: 'ARCHIVE',
    descEs: 'Sesiones, directos y audio libre desde Archive.org',
    descEn: 'Live sessions & open audio collections on Archive.org',
    color: '#06b6d4',
    needsServerUrl: false,
    needsAuth: false,
    defaultUrl: 'https://archive.org',
    urlPlaceholder: 'https://archive.org',
  },
  {
    id: 'custom_m3u',
    name: 'M3U / RSS / URL',
    shortBadge: 'M3U / URL',
    descEs: 'Plugin para listas remotas M3U, M3U8 o fuentes externas',
    descEn: 'Plugin for remote M3U, M3U8 playlists or stream feeds',
    color: '#f97316',
    needsServerUrl: true,
    needsAuth: false,
    defaultUrl: '',
    urlPlaceholder: 'https://ejemplo.com/lista.m3u8',
  },
];

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function fetchJsonWithTimeout<T>(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function syncStreamingPlugin(
  entry: StreamingPluginEntry
): Promise<{ ok: boolean; tracks: Track[]; error?: string }> {
  const baseUrl = trimSlash(entry.serverUrl || '');
  const now = Date.now();

  try {
    // 0. YouTube Music Addon (InnerTune/InnerTube server session or Gmail OAuth YouTube token)
    if (entry.pluginId === 'youtube_music') {
      const mergedTracks: Track[] = [];
      const seenTrackIds = new Set<string>();
      const pushTracks = (list: Track[]) => {
        for (const t of list) {
          if (!t?.id || seenTrackIds.has(t.id)) continue;
          seenTrackIds.add(t.id);
          mergedTracks.push(t);
        }
      };
      const errors: string[] = [];
      let syncedAnySource = false;

      const status = await fetchYtmSessionStatus();
      if (status.connected) {
        syncedAnySource = true;
        try {
          const snap = await syncYtmLibraryFromSession('all');
          pushTracks(snap.songs);
          if (snap.errors.length) errors.push(...snap.errors);
          window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'InnerTune sync error');
        }
      }

      const ytToken = getGoogleYouTubeToken();
      if (ytToken) {
        syncedAnySource = true;
        try {
          const gSnap = await syncYtmWithGoogleToken(ytToken);
          pushTracks(gSnap.songs);
          window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: gSnap }));
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Gmail YouTube sync error');
        }
      }

      if (!syncedAnySource && loadYtmCookie()) {
        syncedAnySource = true;
        window.dispatchEvent(new CustomEvent('melodic-ytm-sync-request'));
        return { ok: true, tracks: [] };
      }

      if (!syncedAnySource) {
        return {
          ok: false,
          tracks: [],
          error: 'Conecta Gmail o añade un token InnerTune primero.',
        };
      }

      if (mergedTracks.length === 0 && errors.length > 0) {
        return { ok: false, tracks: [], error: errors[0] };
      }
      return { ok: true, tracks: mergedTracks };
    }

    // 0b. Metrolist Cookies Addon (server-side HttpOnly cookie session)
    if (entry.pluginId === 'metrolist') {
      const status = await fetchMetrolistStatus();
      if (!status.connected) {
        return {
          ok: false,
          tracks: [],
          error: 'Importa tus cookies de Metrolist primero.',
        };
      }
      const snap = await syncMetrolistLibrary('all');
      window.dispatchEvent(new CustomEvent('melodic-ytm-library-data', { detail: snap }));
      if (snap.songs.length === 0 && snap.errors.length > 0) {
        return { ok: false, tracks: [], error: snap.errors[0] };
      }
      return { ok: true, tracks: snap.songs };
    }

    // 1. Subsonic-family: Navidrome, Subsonic/SBB, OpenSubsonic, Airsonic, Ampache
    if (
      entry.pluginId === 'navidrome' ||
      entry.pluginId === 'subsonic' ||
      entry.pluginId === 'opensubsonic' ||
      entry.pluginId === 'airsonic' ||
      entry.pluginId === 'ampache'
    ) {
      if (!baseUrl) {
        return { ok: false, tracks: [], error: 'Missing server URL' };
      }
      const u = encodeURIComponent(entry.username || 'guest');
      const p = encodeURIComponent(entry.tokenOrPassword || '');
      const authParams = `u=${u}&p=${p}&v=1.16.1&c=Melodic&f=json`;
      const endpoint = `${baseUrl}/rest/getRandomSongs.view?size=60&${authParams}`;
      const json = await fetchJsonWithTimeout<{
        'subsonic-response'?: {
          status?: string;
          error?: { message?: string };
          randomSongs?: {
            song?: Array<{
              id: string;
              title?: string;
              artist?: string;
              album?: string;
              duration?: number;
              year?: number;
              genre?: string;
              coverArt?: string;
              suffix?: string;
            }>;
          };
        };
      }>(endpoint);

      const sub = json?.['subsonic-response'];
      if (sub?.status === 'failed') {
        return { ok: false, tracks: [], error: sub.error?.message || 'Auth failed' };
      }
      const songs = sub?.randomSongs?.song || [];
      const tracks: Track[] = songs.map((s, idx) => ({
        id: `plg_${entry.pluginId}_${entry.id}_${s.id || idx}`,
        title: s.title || `Track ${idx + 1}`,
        artist: s.artist || entry.name,
        album: s.album || entry.name,
        folder: entry.name,
        platform: 'radio',
        src: `${baseUrl}/rest/stream.view?id=${encodeURIComponent(s.id)}&${authParams}`,
        cover: s.coverArt
          ? `${baseUrl}/rest/getCoverArt.view?id=${encodeURIComponent(s.coverArt)}&size=600&${authParams}`
          : undefined,
        duration: Number(s.duration || 0),
        year: s.year ? String(s.year) : undefined,
        genre: s.genre || undefined,
        codec: s.suffix ? s.suffix.toUpperCase() : undefined,
        addedAt: now - idx * 500,
      }));
      return { ok: true, tracks };
    }

    // 1b. Monochrome (supports Monochroma/Octo-Fiesta Subsonic proxy & Monochrome Hi-Fi API)
    if (entry.pluginId === 'monochrome') {
      const host = baseUrl || 'https://api.monochrome.tf';

      // Try Subsonic/Monochroma proxy first when credentials are provided
      if (entry.username || entry.tokenOrPassword) {
        try {
          const u = encodeURIComponent(entry.username || 'guest');
          const p = encodeURIComponent(entry.tokenOrPassword || '');
          const authParams = `u=${u}&p=${p}&v=1.16.1&c=Melodic&f=json`;
          const subRes = await fetchJsonWithTimeout<{
            'subsonic-response'?: {
              status?: string;
              randomSongs?: {
                song?: Array<{
                  id: string;
                  title?: string;
                  artist?: string;
                  album?: string;
                  duration?: number;
                  year?: number;
                  genre?: string;
                  coverArt?: string;
                  suffix?: string;
                }>;
              };
            };
          }>(`${host}/rest/getRandomSongs.view?size=60&${authParams}`);

          const songs = subRes?.['subsonic-response']?.randomSongs?.song;
          if (subRes?.['subsonic-response']?.status === 'ok' && Array.isArray(songs) && songs.length > 0) {
            const tracks: Track[] = songs.map((s, idx) => ({
              id: `plg_mono_${entry.id}_${s.id || idx}`,
              title: s.title || `Track ${idx + 1}`,
              artist: s.artist || 'Monochrome',
              album: s.album || entry.name,
              folder: entry.name,
              platform: 'radio',
              src: `${host}/rest/stream.view?id=${encodeURIComponent(s.id)}&${authParams}`,
              cover: s.coverArt
                ? `${host}/rest/getCoverArt.view?id=${encodeURIComponent(s.coverArt)}&size=600&${authParams}`
                : undefined,
              duration: Number(s.duration || 0),
              year: s.year ? String(s.year) : undefined,
              genre: s.genre || undefined,
              codec: s.suffix ? s.suffix.toUpperCase() : 'FLAC',
              addedAt: now - idx * 500,
            }));
            return { ok: true, tracks };
          }
        } catch {
          // Fall back to Monochrome Hi-Fi JSON endpoints
        }
      }

      // Try Monochrome Hi-Fi API search endpoint
      const searchEndpoints = [
        `${host}/search/?s=ambient`,
        `${host}/api/search?s=ambient`,
      ];

      for (const endpoint of searchEndpoints) {
        try {
          const payload = await fetchJsonWithTimeout<{
            data?: {
              items?: Array<{
                id?: string | number;
                title?: string;
                duration?: number;
                artist?: { name?: string };
                artists?: Array<{ name?: string }>;
                album?: { title?: string; cover?: string };
                audioQuality?: string;
                streamUrl?: string;
                url?: string;
              }>;
            };
            items?: Array<{
              id?: string | number;
              title?: string;
              duration?: number;
              artist?: { name?: string };
              artists?: Array<{ name?: string }>;
              album?: { title?: string; cover?: string };
              audioQuality?: string;
              streamUrl?: string;
              url?: string;
            }>;
          }>(endpoint);

          const items = payload?.data?.items || payload?.items || [];
          if (items.length > 0) {
            const tracks: Track[] = [];
            items.slice(0, 50).forEach((item, idx) => {
              const id = String(item.id ?? idx);
              const artistName =
                item.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
                item.artist?.name ||
                'Monochrome Hi-Fi';
              const coverRaw = item.album?.cover;
              const cover = coverRaw
                ? coverRaw.startsWith('http')
                  ? coverRaw
                  : `https://resources.tidal.com/images/${coverRaw.replace(/-/g, '/')}/640x640.jpg`
                : undefined;
              const streamSrc =
                item.streamUrl ||
                item.url ||
                `${host}/track/?id=${encodeURIComponent(id)}&quality=LOSSLESS`;
              tracks.push({
                id: `plg_mono_${entry.id}_${id}`,
                title: item.title || `Monochrome Track ${idx + 1}`,
                artist: artistName,
                album: item.album?.title || 'Monochrome Hi-Fi',
                folder: entry.name,
                platform: 'radio',
                src: streamSrc,
                cover,
                duration: Number(item.duration || 0),
                codec: item.audioQuality || 'FLAC',
                addedAt: now - idx * 500,
              });
            });
            if (tracks.length > 0) {
              return { ok: true, tracks };
            }
          }
        } catch {
          // Try next endpoint
        }
      }

      return { ok: false, tracks: [], error: 'No Monochrome tracks returned' };
    }

    // 2. Jellyfin Audio
    if (entry.pluginId === 'jellyfin') {
      if (!baseUrl) return { ok: false, tracks: [], error: 'Missing server URL' };
      const token = entry.tokenOrPassword || '';
      const qs = new URLSearchParams({
        IncludeItemTypes: 'Audio',
        Recursive: 'true',
        Limit: '60',
        Fields: 'Genres,ProductionYear',
      });
      if (token) qs.set('api_key', token);
      const data = await fetchJsonWithTimeout<{
        Items?: Array<{
          Id: string;
          Name?: string;
          Artists?: string[];
          AlbumArtist?: string;
          Album?: string;
          RunTimeTicks?: number;
          ProductionYear?: number;
          Genres?: string[];
        }>;
      }>(`${baseUrl}/Items?${qs.toString()}`, {
        headers: token ? { 'X-Emby-Token': token } : undefined,
      });

      const items = data.Items || [];
      const tracks: Track[] = items.map((it, idx) => ({
        id: `plg_jf_${entry.id}_${it.Id}`,
        title: it.Name || `Audio ${idx + 1}`,
        artist: it.Artists?.[0] || it.AlbumArtist || 'Jellyfin',
        album: it.Album || entry.name,
        folder: entry.name,
        platform: 'radio',
        src: `${baseUrl}/Audio/${encodeURIComponent(it.Id)}/stream?static=true${
          token ? `&api_key=${encodeURIComponent(token)}` : ''
        }`,
        cover: `${baseUrl}/Items/${encodeURIComponent(it.Id)}/Images/Primary?maxWidth=600${
          token ? `&api_key=${encodeURIComponent(token)}` : ''
        }`,
        duration: it.RunTimeTicks ? Math.round(it.RunTimeTicks / 10000000) : 0,
        year: it.ProductionYear ? String(it.ProductionYear) : undefined,
        genre: it.Genres?.[0],
        addedAt: now - idx * 500,
      }));
      return { ok: true, tracks };
    }

    // 3. Plex Music
    if (entry.pluginId === 'plex') {
      if (!baseUrl) return { ok: false, tracks: [], error: 'Missing server URL' };
      const token = encodeURIComponent(entry.tokenOrPassword || '');
      const data = await fetchJsonWithTimeout<{
        MediaContainer?: {
          Metadata?: Array<{
            ratingKey?: string;
            title?: string;
            grandparentTitle?: string;
            parentTitle?: string;
            duration?: number;
            thumb?: string;
            Media?: Array<{ Part?: Array<{ key?: string }> }>;
          }>;
        };
      }>(`${baseUrl}/library/all?type=10&X-Plex-Container-Size=60${token ? `&X-Plex-Token=${token}` : ''}`, {
        headers: { Accept: 'application/json' },
      });

      const items = data.MediaContainer?.Metadata || [];
      const tracks: Track[] = [];
      items.forEach((it, idx) => {
        const partKey = it.Media?.[0]?.Part?.[0]?.key;
        if (!partKey) return;
        tracks.push({
          id: `plg_plex_${entry.id}_${it.ratingKey || idx}`,
          title: it.title || `Track ${idx + 1}`,
          artist: it.grandparentTitle || 'Plex',
          album: it.parentTitle || entry.name,
          folder: entry.name,
          platform: 'radio',
          src: `${baseUrl}${partKey}${token ? `?X-Plex-Token=${token}` : ''}`,
          cover: it.thumb ? `${baseUrl}${it.thumb}${token ? `?X-Plex-Token=${token}` : ''}` : undefined,
          duration: it.duration ? Math.round(it.duration / 1000) : 0,
          addedAt: now - idx * 500,
        });
      });
      return { ok: true, tracks };
    }

    // 4. Funkwhale public/self-hosted pods
    if (entry.pluginId === 'funkwhale') {
      const pod = baseUrl || 'https://open.audio';
      const data = await fetchJsonWithTimeout<{
        results?: Array<{
          id: number;
          title?: string;
          artist?: { name?: string };
          album?: { title?: string; cover?: { urls?: { original?: string; medium_square_crop?: string } } };
          listen_url?: string;
          uploads?: Array<{ duration?: number; extension?: string }>;
          tags?: string[];
        }>;
      }>(`${pod}/api/v1/tracks/?playable=true&page_size=40`);

      const tracks: Track[] = (data.results || [])
        .filter((r) => Boolean(r.listen_url))
        .map((r, idx) => {
          const src = r.listen_url!.startsWith('http') ? r.listen_url! : `${pod}${r.listen_url}`;
          const cover =
            r.album?.cover?.urls?.medium_square_crop || r.album?.cover?.urls?.original || undefined;
          return {
            id: `plg_fw_${entry.id}_${r.id}`,
            title: r.title || `Track ${idx + 1}`,
            artist: r.artist?.name || 'Funkwhale',
            album: r.album?.title || 'Funkwhale',
            folder: entry.name,
            platform: 'radio' as const,
            src,
            cover: cover && !cover.startsWith('http') ? `${pod}${cover}` : cover,
            duration: Number(r.uploads?.[0]?.duration || 0),
            genre: r.tags?.[0] || 'Indie',
            codec: r.uploads?.[0]?.extension?.toUpperCase(),
            addedAt: now - idx * 500,
          };
        });
      return { ok: true, tracks };
    }

    // 5. Radio Browser open free directory
    if (entry.pluginId === 'radio_browser') {
      const host = baseUrl || 'https://de1.api.radio-browser.info';
      const stations = await fetchJsonWithTimeout<
        Array<{
          stationuuid: string;
          name?: string;
          url_resolved?: string;
          url?: string;
          favicon?: string;
          tags?: string;
          country?: string;
          codec?: string;
        }>
      >(`${host}/json/stations/topvote/40`);

      const tracks: Track[] = (stations || [])
        .filter((st) => Boolean(st.url_resolved || st.url))
        .map((st, idx) => ({
          id: `plg_rb_${st.stationuuid || idx}`,
          title: (st.name || `Radio ${idx + 1}`).trim(),
          artist: st.country || 'Live Radio',
          album: 'Radio Browser',
          folder: entry.name,
          platform: 'radio' as const,
          src: st.url_resolved || st.url || '',
          cover: st.favicon && /^https?:\/\//i.test(st.favicon) ? st.favicon : undefined,
          duration: 0,
          genre: st.tags ? st.tags.split(',')[0].trim() : 'Radio',
          codec: st.codec ? st.codec.toUpperCase() : 'LIVE',
          addedAt: now - idx * 500,
        }));
      return { ok: true, tracks };
    }

    // 6. Internet Archive public audio
    if (entry.pluginId === 'internet_archive') {
      const searchUrl =
        'https://archive.org/advancedsearch.php?q=mediatype%3Aaudio+AND+format%3A%22VBR+MP3%22&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&sort%5B%5D=downloads+desc&rows=12&output=json';
      const res = await fetchJsonWithTimeout<{
        response?: {
          docs?: Array<{ identifier: string; title?: string; creator?: string | string[] }>;
        };
      }>(searchUrl);

      const docs = res.response?.docs || [];
      const tracks: Track[] = [];
      for (let i = 0; i < Math.min(8, docs.length); i++) {
        const doc = docs[i];
        try {
          const meta = await fetchJsonWithTimeout<{
            files?: Array<{ name?: string; format?: string; length?: string }>;
          }>(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {}, 5000);
          const mp3 = (meta.files || []).find(
            (f) => f.name && /\.mp3$/i.test(f.name) && !f.name.startsWith('__')
          );
          if (mp3?.name) {
            const artistStr = Array.isArray(doc.creator)
              ? doc.creator[0]
              : doc.creator || 'Internet Archive';
            tracks.push({
              id: `plg_ia_${doc.identifier}`,
              title: doc.title || doc.identifier,
              artist: artistStr || 'Internet Archive',
              album: 'Internet Archive',
              folder: entry.name,
              platform: 'radio',
              src: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(mp3.name)}`,
              cover: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
              duration: mp3.length ? Math.round(parseFloat(mp3.length) || 0) : 0,
              codec: 'MP3',
              addedAt: now - i * 500,
            });
          }
        } catch {
          // Skip unavailable item
        }
      }
      return { ok: true, tracks };
    }

    // 7. Custom M3U / Stream feed
    if (entry.pluginId === 'custom_m3u') {
      if (!baseUrl) return { ok: false, tracks: [], error: 'Missing M3U/URL' };
      const looksLikePlaylist = /\.(m3u8?|pls|txt)(\?|$)/i.test(baseUrl);
      if (looksLikePlaylist) {
        const proxyPayload = await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: baseUrl }),
          timeoutMs: 4500,
        });
        let text = String(proxyPayload?.text || '');
        if (!text) {
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), 8000);
          try {
            const res = await fetch(baseUrl, { signal: controller.signal });
            if (res.ok) text = await res.text();
          } finally {
            window.clearTimeout(timer);
          }
        }
        if (text) {
          const parsed = parseM3uContent(text);
          if (parsed.length) {
            return { ok: true, tracks: parsed };
          }
          const plsMatch = text.match(/^File\d+\s*=\s*(https?:\/\/\S+)/im);
          if (plsMatch?.[1]) {
            return {
              ok: true,
              tracks: [
                {
                  id: `plg_url_${entry.id}`,
                  title: entry.name,
                  artist: 'Stream Plugin',
                  album: entry.name,
                  folder: entry.name,
                  platform: 'radio',
                  src: plsMatch[1].trim(),
                  duration: 0,
                  addedAt: now,
                },
              ],
            };
          }
        }
      }
      return {
        ok: true,
        tracks: [
          {
            id: `plg_url_${entry.id}`,
            title: entry.name,
            artist: 'Stream Plugin',
            album: entry.name,
            folder: entry.name,
            platform: 'radio',
            src: baseUrl,
            duration: 0,
            addedAt: now,
          },
        ],
      };
    }

    return { ok: false, tracks: [], error: 'Unsupported plugin' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection failed';
    return { ok: false, tracks: [], error: msg };
  }
}
