import type { YouTubeChannelSummary } from '../types';

const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

/**
 * Detects whether a search query is a direct YouTube channel ID (UC...), @handle,
 * or YouTube channel URL (e.g. youtube.com/@name, youtube.com/channel/UC...).
 * Returns the cleaned reference string or null.
 */
export function parseYouTubeChannelQuery(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^UC[A-Za-z0-9_-]{18,32}$/.test(s)) return s;
  if (/^@[A-Za-z0-9._-]{2,64}$/.test(s)) return s;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (!YT_HOSTS.has(u.hostname.toLowerCase())) return null;
      const path = u.pathname || '';
      if (/^\/channel\/UC[A-Za-z0-9_-]{18,32}\b/.test(path)) return s;
      if (/^\/@[A-Za-z0-9._-]{2,64}\b/.test(path)) return s;
      if (/^\/(?:c|user)\/[A-Za-z0-9._%-]{2,80}\b/.test(path)) return s;
    } catch {
      return null;
    }
  }
  return null;
}

export function buildYouTubeChannelUrl(channel: Pick<YouTubeChannelSummary, 'id' | 'handle' | 'url'>): string {
  if (channel.url && /^https?:\/\//i.test(channel.url)) {
    try {
      const u = new URL(channel.url);
      if (YT_HOSTS.has(u.hostname.toLowerCase())) return u.toString();
    } catch {
      // Fallback below
    }
  }
  if (channel.handle && /^@[A-Za-z0-9._-]{2,64}$/.test(channel.handle)) {
    return `https://www.youtube.com/${channel.handle}`;
  }
  return `https://www.youtube.com/channel/${encodeURIComponent(channel.id)}`;
}

export function isYouTubeChannelId(id?: string | null): boolean {
  return Boolean(id && /^UC[A-Za-z0-9_-]{18,32}$/.test(id.trim()));
}
