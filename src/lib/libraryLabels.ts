import type { Track } from '../types';

export const LIBRARY_LABELS_STORAGE_KEY = 'melodic_library_card_labels_v1';
export const LIBRARY_LABELS_EVENT = 'melodic-library-labels-changed';

export function readLibraryLabels(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LIBRARY_LABELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getLibraryLabel(key: string, fallback: string): string {
  const labels = readLibraryLabels();
  const custom = labels[key];
  return custom && custom.trim() ? custom.trim() : fallback;
}

export function saveLibraryLabel(key: string, nextValue: string): Record<string, string> {
  const next = { ...readLibraryLabels() };
  const trimmed = nextValue.trim();
  if (!trimmed) {
    delete next[key];
  } else {
    next[key] = trimmed;
  }
  try {
    localStorage.setItem(LIBRARY_LABELS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIBRARY_LABELS_EVENT, { detail: next }));
  }
  return next;
}

export function formatByteSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function getShortTrackCodec(track: Track): string {
  if (track.codec) {
    const first = track.codec.split('·')[0].trim().toUpperCase();
    if (first) return first.slice(0, 8);
  }
  const m = String(track.mime || '').toLowerCase();
  const s = String(track.src || '').toLowerCase();
  if (m.includes('flac') || /\.flac(\?|$)/i.test(s)) return 'FLAC';
  if (m.includes('alac')) return 'ALAC';
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(s)) return 'MP3';
  if (m.includes('opus') || /\.opus(\?|$)/i.test(s)) return 'OPUS';
  if (m.includes('vorbis') || /\.ogg(\?|$)/i.test(s)) return 'OGG';
  if (m.includes('aac') || m.includes('mp4') || /\.(m4a|aac)(\?|$)/i.test(s)) return 'AAC';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(s)) return 'WAV';
  if (m.includes('aiff') || /\.(aif|aiff)(\?|$)/i.test(s)) return 'AIFF';
  if (m.includes('dsd') || /\.(dsf|dff)(\?|$)/i.test(s)) return 'DSD';
  if (track.youtubeId || track.platform === 'youtube') return 'YT';
  if (track.platform === 'radio') return 'LIVE';
  return String(track.platform || 'LOCAL').toUpperCase().slice(0, 8);
}

export interface CollectionCharacteristics {
  trackCount: number;
  totalDurationLabel: string;
  totalSizeLabel: string;
  codecSummary: string[];
  yearLabel: string;
  genreLabel: string;
  videoCount: number;
  artistCount: number;
}

export function summarizeCollectionCharacteristics(
  tracks: Track[],
  es: boolean
): CollectionCharacteristics {
  let totalSec = 0;
  let totalBytes = 0;
  let videoCount = 0;
  const codecs = new Map<string, number>();
  const years = new Set<string>();
  const genres = new Set<string>();
  const artists = new Set<string>();

  for (const t of tracks) {
    if (t.duration > 0) totalSec += t.duration;
    if (t.fileSize && t.fileSize > 0) totalBytes += t.fileSize;
    if (
      t.youtubeId ||
      t.platform === 'youtube' ||
      /\.(mp4|webm|mkv|mov)(\?|$)/i.test(String(t.src || ''))
    ) {
      videoCount += 1;
    }
    const c = getShortTrackCodec(t);
    if (c) codecs.set(c, (codecs.get(c) || 0) + 1);
    if (t.year && /^\d{4}/.test(String(t.year).trim())) years.add(String(t.year).trim().slice(0, 4));
    if (t.genre && t.genre.trim()) genres.add(t.genre.trim());
    if (t.artist && t.artist.trim()) artists.add(t.artist.trim().toLowerCase());
  }

  let totalDurationLabel = '';
  if (totalSec > 0) {
    const mins = Math.round(totalSec / 60);
    if (mins < 60) {
      totalDurationLabel = `${mins} min`;
    } else {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      totalDurationLabel = es ? `${h} h ${m} min` : `${h} hr ${m} min`;
    }
  }

  const codecSummary = [...codecs.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  const sortedYears = [...years].sort();
  const yearLabel =
    sortedYears.length === 1
      ? sortedYears[0]
      : sortedYears.length > 1
      ? `${sortedYears[0]}–${sortedYears[sortedYears.length - 1]}`
      : '';

  return {
    trackCount: tracks.length,
    totalDurationLabel,
    totalSizeLabel: formatByteSize(totalBytes),
    codecSummary,
    yearLabel,
    genreLabel: [...genres].slice(0, 2).join(', '),
    videoCount,
    artistCount: artists.size,
  };
}
