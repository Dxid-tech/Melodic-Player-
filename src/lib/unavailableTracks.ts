import { extractYouTubeId } from './importers';
import { isPersistentLocalUri } from './storage';
import type { Track } from '../types';

export function isUnavailableYouTubeError(code: number): boolean {
  return code === 100 || code === 101 || code === 150;
}

export function isUnavailableTrack(track: Track, videoIds: Set<string>): boolean {
  if (track.platform === 'local' || isPersistentLocalUri(track.storageUri) || isPersistentLocalUri(track.src)) {
    return false;
  }
  const videoId = extractYouTubeId(track.youtubeId || track.src);
  return Boolean(videoId && videoIds.has(videoId));
}

export function removeUnavailableFromQueue(tracks: Track[], videoId: string, currentIndex: number) {
  const unavailable = new Set([videoId]);
  const remaining = tracks.filter((track) => !isUnavailableTrack(track, unavailable));
  const removedBefore = tracks.slice(0, Math.max(currentIndex, 0))
    .filter((track) => isUnavailableTrack(track, unavailable)).length;
  const nextIndex = remaining.length ? Math.min(Math.max(0, currentIndex - removedBefore), remaining.length - 1) : -1;
  return { remaining, nextIndex };
}
