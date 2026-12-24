import { loadKv, saveKv } from './storage';

export interface LyricLine {
  time: number;
  text: string;
}

export type LyricLanguageCode = 'auto' | 'es' | 'en' | 'orig';

export interface LyricsResult {
  synced: LyricLine[];
  plain: string;
  source?: 'custom' | 'embedded' | 'online';
  fileName?: string;
  lang?: LyricLanguageCode;
}

export interface SavedCustomLyric {
  raw: string;
  fileName?: string;
  lang?: LyricLanguageCode;
  updatedAt: number;
}

const CUSTOM_LYRICS_KV_KEY = 'custom_lyrics_map_v1';
const OFFSETS_STORAGE_KEY = 'melodic_lyrics_offsets';
const LYRICS_LANG_STORAGE_KEY = 'melodic_lyrics_lang';
const LYRICS_FONT_PX_STORAGE_KEY = 'melodic_lyrics_font_px';
const cache = new Map<string, LyricsResult | null>();

function parseTimestampToSeconds(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function stripInlineTags(text: string): string {
  // Remove enhanced LRC inline word timestamps like <00:12.34> and simple VTT/SRT HTML tags
  return text
    .replace(/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
    .replace(/<\/?(?:i|b|u|c|v|lang)[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let offsetSec = 0;

  for (const raw of lrc.split(/\r?\n/)) {
    const offsetMatch = raw.match(/^\s*\[offset\s*:\s*([+-]?\d+)\s*\]\s*$/i);
    if (offsetMatch) {
      offsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }

    const stamps = [...raw.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = stripInlineTags(raw.replace(/\[[^\]]*\]/g, ''));
    for (const m of stamps) {
      const frac = m[3] ? Number(`0.${m[3]}`) : 0;
      const baseTime = Number(m[1]) * 60 + Number(m[2]) + frac + offsetSec;
      lines.push({ time: Math.max(0, baseTime), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function parseVttOrSrt(raw: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);

  for (const block of blocks) {
    const rows = block
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean);
    if (!rows.length) continue;
    if (rows[0].toUpperCase().startsWith('WEBVTT') || rows[0].toUpperCase().startsWith('NOTE')) {
      continue;
    }

    const arrowIdx = rows.findIndex((r) => r.includes('-->'));
    if (arrowIdx < 0) continue;

    const startRaw = rows[arrowIdx].split('-->')[0]?.trim().split(/\s+/)[0] || '';
    const start = parseTimestampToSeconds(startRaw);
    const text = stripInlineTags(rows.slice(arrowIdx + 1).join(' '));
    if (text) {
      lines.push({ time: Math.max(0, start), text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

export function parseAnyLyrics(
  raw: string,
  opts?: { fileName?: string; source?: LyricsResult['source']; lang?: LyricLanguageCode }
): LyricsResult {
  const text = String(raw || '').replace(/^\uFEFF/, '').trim();
  const ext = opts?.fileName?.split('.').pop()?.toLowerCase() || '';
  if (!text) {
    return { synced: [], plain: '', source: opts?.source, fileName: opts?.fileName, lang: opts?.lang };
  }

  let synced: LyricLine[] = [];
  if (ext === 'vtt' || ext === 'srt' || /^\s*WEBVTT/i.test(text) || /\d{1,2}:\d{2}[.,]\d{2,3}\s*-->/.test(text)) {
    synced = parseVttOrSrt(text);
  } else {
    synced = parseLrc(text);
  }

  const plain =
    synced.length > 0
      ? synced.map((l) => l.text).filter(Boolean).join('\n')
      : text
          .split(/\r?\n/)
          .filter((r) => !/^\s*\[(?:ar|ti|al|au|by|length|offset|re|ve):[^\]]*\]\s*$/i.test(r))
          .join('\n')
          .trim();

  return {
    synced,
    plain,
    source: opts?.source,
    fileName: opts?.fileName,
    lang: opts?.lang,
  };
}

function formatLrcTimestamp(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}]`;
}

export function formatLyricsAsLrc(
  lyrics: LyricsResult,
  meta?: { title?: string; artist?: string; album?: string }
): string {
  const out: string[] = [];
  if (meta?.title) out.push(`[ti:${meta.title}]`);
  if (meta?.artist) out.push(`[ar:${meta.artist}]`);
  if (meta?.album) out.push(`[al:${meta.album}]`);
  if (out.length) out.push('');

  if (lyrics.synced.length > 0) {
    for (const line of lyrics.synced) {
      out.push(`${formatLrcTimestamp(line.time)}${line.text}`);
    }
    return out.join('\n');
  }
  return [...out, lyrics.plain].join('\n');
}

export async function loadCustomTrackLyrics(trackId: string): Promise<SavedCustomLyric | null> {
  if (!trackId) return null;
  const map = (await loadKv<Record<string, SavedCustomLyric>>(CUSTOM_LYRICS_KV_KEY)) || {};
  return map[trackId] || null;
}

export async function saveCustomTrackLyrics(
  trackId: string,
  raw: string,
  fileName?: string,
  lang?: LyricLanguageCode
): Promise<void> {
  if (!trackId) return;
  const map = (await loadKv<Record<string, SavedCustomLyric>>(CUSTOM_LYRICS_KV_KEY)) || {};
  map[trackId] = { raw, fileName, lang, updatedAt: Date.now() };
  await saveKv(CUSTOM_LYRICS_KV_KEY, map);
}

export async function removeCustomTrackLyrics(trackId: string): Promise<void> {
  if (!trackId) return;
  const map = (await loadKv<Record<string, SavedCustomLyric>>(CUSTOM_LYRICS_KV_KEY)) || {};
  if (trackId in map) {
    delete map[trackId];
    await saveKv(CUSTOM_LYRICS_KV_KEY, map);
  }
}

export function getTrackLyricOffset(trackId?: string): number {
  if (!trackId) return 0;
  try {
    const raw = localStorage.getItem(OFFSETS_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const val = Number(map[trackId] ?? 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function setTrackLyricOffset(trackId: string, offsetSeconds: number): number {
  const rounded = Math.round(offsetSeconds * 10) / 10;
  try {
    const raw = localStorage.getItem(OFFSETS_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    if (rounded === 0) {
      delete map[trackId];
    } else {
      map[trackId] = rounded;
    }
    localStorage.setItem(OFFSETS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
  return rounded;
}

export function getLyricsLangPref(): LyricLanguageCode {
  try {
    const val = localStorage.getItem(LYRICS_LANG_STORAGE_KEY);
    if (val === 'es' || val === 'en' || val === 'orig' || val === 'auto') return val;
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function setLyricsLangPref(lang: LyricLanguageCode): LyricLanguageCode {
  try {
    localStorage.setItem(LYRICS_LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
  return lang;
}

export function formatLyricLanguageLabel(lang: LyricLanguageCode, es: boolean): string {
  switch (lang) {
    case 'es':
      return 'ES';
    case 'en':
      return 'EN';
    case 'orig':
      return es ? 'Orig' : 'Orig';
    default:
      return 'Auto';
  }
}

export function getLyricsFontPx(): number {
  try {
    const raw = Number(localStorage.getItem(LYRICS_FONT_PX_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 9 && raw <= 22) return Math.round(raw);
  } catch {
    // Ignore storage errors
  }
  return 11;
}

export function setLyricsFontPx(px: number): number {
  const clamped = Math.min(22, Math.max(9, Math.round(px)));
  try {
    localStorage.setItem(LYRICS_FONT_PX_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage errors
  }
  return clamped;
}

const cleanTitle = (s: string) =>
  s
    .replace(/\((?:official|lyrics?|audio|video|visualizer|remaster)[^)]*\)/gi, '')
    .replace(/\[(?:official|lyrics?|audio|video|visualizer)[^\]]*\]/gi, '')
    .trim();

export async function fetchLyrics(
  title: string,
  artist: string,
  duration?: number
): Promise<LyricsResult | null> {
  const t = cleanTitle(title);
  const a = artist.replace(/\s*-\s*topic$/i, '').trim();
  const key = `${a}|${t}`.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  const pick = (item: { syncedLyrics?: string | null; plainLyrics?: string | null } | undefined) => {
    if (!item) return null;
    const synced = item.syncedLyrics ? parseLrc(item.syncedLyrics) : [];
    const plain = item.plainLyrics || '';
    return synced.length || plain ? { synced, plain, source: 'online' as const } : null;
  };

  let result: LyricsResult | null = null;
  try {
    const qs = new URLSearchParams({ track_name: t, artist_name: a });
    if (duration && duration > 0) qs.set('duration', String(Math.round(duration)));
    const res = await fetch(`https://lrclib.net/api/get?${qs}`);
    if (res.ok) result = pick(await res.json());
    if (!result) {
      const sr = await fetch(
        `https://lrclib.net/api/search?${new URLSearchParams({ track_name: t, artist_name: a })}`
      );
      if (sr.ok) {
        const list = (await sr.json()) as Array<{ syncedLyrics?: string | null; plainLyrics?: string | null }>;
        result = pick(list.find((x) => x.syncedLyrics) || list[0]);
      }
    }
  } catch {
    return null; // network error: don't cache so it can be retried
  }
  cache.set(key, result);
  return result;
}
