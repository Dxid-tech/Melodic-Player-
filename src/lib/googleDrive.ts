import type { Track } from '../types';
import { extractAudioMetadata, parseTrackFromFilename } from './audioMetadata';
import { saveOfflineDownload } from './storage';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const MAX_CACHE_FILE_BYTES = 512 * 1024 * 1024; // 512 MB

const AUDIO_EXTENSIONS = [
  'mp3',
  'flac',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'wav',
  'wma',
  'webm',
  'alac',
  'aiff',
  'aif',
  'ape',
  'wv',
];

const EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  wma: 'audio/x-ms-wma',
  webm: 'audio/webm',
  alac: 'audio/mp4',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
  ape: 'audio/ape',
  wv: 'audio/wavpack',
};

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  thumbnailLink?: string;
}

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

export function isDriveFolder(item: DriveFileItem): boolean {
  return item.mimeType === FOLDER_MIME;
}

export function getFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function isDriveAudioFile(item: DriveFileItem): boolean {
  if (isDriveFolder(item)) return false;
  if (item.mimeType && item.mimeType.startsWith('audio/')) return true;
  if (item.mimeType === 'application/ogg') return true;
  const ext = getFileExtension(item.name);
  return AUDIO_EXTENSIONS.includes(ext);
}

export function inferAudioMime(fileName: string, mimeType?: string): string {
  if (mimeType && mimeType.startsWith('audio/')) return mimeType;
  if (mimeType === 'application/ogg') return 'audio/ogg';
  const ext = getFileExtension(fileName);
  return EXTENSION_MIME_MAP[ext] || 'audio/mpeg';
}

export function formatDriveFileSize(raw?: string | number): string {
  const bytes = Number(raw || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function driveTrackId(fileId: string): string {
  return `gdrive_${fileId}`;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function assertValidFolderId(folderId: string): string {
  const trimmed = String(folderId || 'root').trim();
  if (trimmed === 'root') return 'root';
  if (/^[a-zA-Z0-9_-]{3,}$/.test(trimmed)) return trimmed;
  throw new Error('Invalid Google Drive folder ID');
}

function buildAudioOrFolderQuery(options: { folderId?: string; searchQuery?: string }): string {
  const clauses: string[] = ['trashed = false'];
  const search = options.searchQuery?.trim();
  if (search) {
    clauses.push(`name contains '${escapeDriveQueryValue(search)}'`);
  } else {
    const safeFolder = assertValidFolderId(options.folderId || 'root');
    clauses.push(`'${safeFolder}' in parents`);
  }

  const extClauses = AUDIO_EXTENSIONS.map((ext) => `name contains '.${ext}'`);
  clauses.push(
    `(mimeType = '${FOLDER_MIME}' or mimeType contains 'audio/' or mimeType = 'application/ogg' or ${extClauses.join(
      ' or '
    )})`
  );
  return clauses.join(' and ');
}

async function handleDriveError(res: Response): Promise<never> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string; status?: string } };
    detail = body?.error?.message || '';
  } catch {
    // Ignore JSON parse errors
  }

  if (res.status === 401) {
    throw new DriveAuthError(
      detail || 'Google Drive session expired. Please reconnect your Google account.',
      401
    );
  }
  if (res.status === 403 && /insufficient|scope|permission|access/i.test(detail)) {
    throw new DriveAuthError(
      detail || 'Google Drive permission is missing. Please reconnect and allow read access.',
      403
    );
  }
  throw new Error(detail || `Google Drive request failed (HTTP ${res.status})`);
}

export async function listDriveChildren(
  accessToken: string,
  options: {
    folderId?: string;
    searchQuery?: string;
    pageToken?: string;
    pageSize?: number;
    signal?: AbortSignal;
  } = {}
): Promise<{ items: DriveFileItem[]; nextPageToken?: string }> {
  const q = buildAudioOrFolderQuery({
    folderId: options.folderId,
    searchQuery: options.searchQuery,
  });

  const params = new URLSearchParams({
    q,
    fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,thumbnailLink)',
    orderBy: 'folder,name_natural',
    pageSize: String(Math.min(Math.max(options.pageSize || 100, 1), 200)),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: options.signal,
  });

  if (!res.ok) {
    await handleDriveError(res);
  }

  const data = (await res.json()) as {
    files?: DriveFileItem[];
    nextPageToken?: string;
  };

  const filtered = (data.files || []).filter((f) => isDriveFolder(f) || isDriveAudioFile(f));
  filtered.sort((a, b) => {
    const af = isDriveFolder(a) ? 0 : 1;
    const bf = isDriveFolder(b) ? 0 : 1;
    if (af !== bf) return af - bf;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });

  return {
    items: filtered,
    nextPageToken: data.nextPageToken,
  };
}

export interface CollectedDriveAudioFile {
  file: DriveFileItem;
  folderName: string;
}

export async function collectDriveFolderAudioFiles(
  accessToken: string,
  rootFolderId: string,
  rootFolderName: string,
  options?: {
    maxFiles?: number;
    maxDepth?: number;
    signal?: AbortSignal;
    onProgress?: (scannedFolders: number, foundAudio: number) => void;
  }
): Promise<CollectedDriveAudioFile[]> {
  const maxFiles = options?.maxFiles ?? 250;
  const maxDepth = options?.maxDepth ?? 4;
  const visited = new Set<string>();
  const collected: CollectedDriveAudioFile[] = [];
  let scannedFolders = 0;

  const queue: Array<{ id: string; name: string; depth: number }> = [
    { id: rootFolderId, name: rootFolderName, depth: 0 },
  ];

  while (queue.length > 0 && collected.length < maxFiles) {
    if (options?.signal?.aborted) break;
    const current = queue.shift()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    scannedFolders += 1;

    let pageToken: string | undefined;
    do {
      if (options?.signal?.aborted) break;
      const { items, nextPageToken } = await listDriveChildren(accessToken, {
        folderId: current.id,
        pageToken,
        pageSize: 100,
        signal: options?.signal,
      });

      for (const item of items) {
        if (isDriveFolder(item)) {
          if (current.depth < maxDepth && !visited.has(item.id)) {
            queue.push({ id: item.id, name: item.name, depth: current.depth + 1 });
          }
        } else if (isDriveAudioFile(item)) {
          collected.push({ file: item, folderName: current.name });
          if (collected.length >= maxFiles) break;
        }
      }

      pageToken = nextPageToken;
      options?.onProgress?.(scannedFolders, collected.length);
    } while (pageToken && collected.length < maxFiles);
  }

  return collected;
}

export async function downloadDriveFileBlob(
  accessToken: string,
  file: DriveFileItem,
  signal?: AbortSignal
): Promise<Blob> {
  const declaredSize = Number(file.size || 0);
  if (declaredSize > MAX_CACHE_FILE_BYTES) {
    throw new Error('File exceeds the 512 MB offline cache limit');
  }

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });

  if (!res.ok) {
    await handleDriveError(res);
  }

  const blob = await res.blob();
  if (!blob.size) {
    throw new Error('Downloaded audio file is empty');
  }
  if (blob.size > MAX_CACHE_FILE_BYTES) {
    throw new Error('File exceeds the 512 MB offline cache limit');
  }

  const mime = inferAudioMime(file.name, blob.type || file.mimeType);
  return blob.type ? blob : new Blob([blob], { type: mime });
}

export async function downloadAndCacheDriveTrack(
  accessToken: string,
  file: DriveFileItem,
  folderName: string,
  signal?: AbortSignal
): Promise<Track> {
  const blob = await downloadDriveFileBlob(accessToken, file, signal);
  const mime = inferAudioMime(file.name, blob.type || file.mimeType);
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const fallback = parseTrackFromFilename(baseName);
  const ext = getFileExtension(file.name).toUpperCase();

  let meta: Awaited<ReturnType<typeof extractAudioMetadata>> = {};
  try {
    const audioFile = new File([blob], file.name, { type: mime });
    meta = await extractAudioMetadata(audioFile, { probeDurationFallback: true });
  } catch {
    meta = {};
  }

  const track: Track = {
    id: driveTrackId(file.id),
    title: meta.title || fallback.title || baseName,
    artist: meta.artist || fallback.artist || 'Google Drive',
    album: meta.album || folderName || 'Google Drive',
    folder: folderName || 'Google Drive',
    platform: 'local',
    cover: meta.coverDataUrl,
    duration: typeof meta.duration === 'number' && Number.isFinite(meta.duration) ? meta.duration : 0,
    src: '',
    fileName: file.name,
    fileSize: blob.size || Number(file.size || 0) || undefined,
    year: meta.year,
    genre: meta.genre,
    mime,
    codec: meta.codec || (ext || undefined),
    addedAt: Date.now(),
    albumArtist: meta.albumArtist,
    trackNumber: meta.trackNumber,
    discNumber: meta.discNumber,
    composer: meta.composer,
    comment: meta.comment,
    lyrics: meta.lyrics,
    bpm: meta.bpm,
  };

  return saveOfflineDownload(track, blob);
}
