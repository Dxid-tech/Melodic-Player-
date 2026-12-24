import JSZip from 'jszip';

const AUDIO_EXT_RX =
  /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$/i;
const IMAGE_EXT_RX = /\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|ico|tiff?)$/i;
const PLAYLIST_EXT_RX = /\.(json|txt|m3u8?|csv)$/i;

const MAX_ZIP_ENTRIES = 20_000;
const MAX_SINGLE_ENTRY_BYTES = 128 * 1024 * 1024; // 128 MB per file
const MAX_TOTAL_EXTRACTED_BYTES = 512 * 1024 * 1024; // 512 MB per archive

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  mp2: 'audio/mpeg',
  m4a: 'audio/mp4',
  m4b: 'audio/mp4',
  mp4: 'audio/mp4',
  alac: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  weba: 'audio/webm',
  wma: 'audio/x-ms-wma',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
  dsf: 'audio/dsf',
  dff: 'audio/dff',
  mka: 'audio/x-matroska',
  '3gp': 'audio/3gpp',
  amr: 'audio/amr',
  ape: 'audio/x-ape',
  wv: 'audio/x-wavpack',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  json: 'application/json',
  txt: 'text/plain',
  csv: 'text/csv',
  m3u: 'audio/x-mpegurl',
  m3u8: 'application/vnd.apple.mpegurl',
};

export interface ExtractedZipMediaEntry {
  file: File;
  relativePath: string;
}

export interface ExtractedZipResult {
  archiveName: string;
  mediaEntries: ExtractedZipMediaEntry[];
  playlistEntries: ExtractedZipMediaEntry[];
  audioCount: number;
  imageCount: number;
  playlistCount: number;
  skipped: number;
  encryptedCount: number;
  truncatedByLimit: boolean;
}

export function isZipFileCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'application/x-zip' ||
    mime === 'multipart/x-zip'
  ) {
    return true;
  }
  return /\.zip$/i.test(file.name);
}

function getFileMime(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function sanitizeArchiveBaseName(name: string): string {
  const clean = String(name || 'archive')
    .replace(/\.zip$/i, '')
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return clean || 'archive';
}

/**
 * Normalizes a ZIP entry path and prevents zip-slip traversal or absolute paths.
 */
function sanitizeZipEntryPath(rawPath: string): { relativePath: string; fileName: string } | null {
  const normalized = String(rawPath || '').replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');
  const parts = normalized
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p && p !== '.' && p !== '..');
  if (!parts.length) return null;

  // Ignore macOS / Windows metadata entries
  if (parts[0] === '__MACOSX') return null;
  const fileName = parts[parts.length - 1];
  if (
    fileName.startsWith('._') ||
    fileName === '.DS_Store' ||
    fileName.toLowerCase() === 'thumbs.db' ||
    fileName.toLowerCase() === 'desktop.ini'
  ) {
    return null;
  }

  return { relativePath: parts.join('/'), fileName };
}

function isEntryEncrypted(entry: JSZip.JSZipObject): boolean {
  // JSZip doesn't expose a typed flag; check internal bitfield safely when present
  const raw = entry as JSZip.JSZipObject & { _data?: { bitFlag?: number } };
  if (typeof raw._data?.bitFlag === 'number') {
    return (raw._data.bitFlag & 0x1) !== 0;
  }
  return false;
}

export async function extractZipMediaEntries(
  zipFile: File,
  opts?: {
    onProgress?: (info: { current: number; total: number; fileName: string }) => void;
    includePlaylists?: boolean;
    includeMedia?: boolean;
  }
): Promise<ExtractedZipResult> {
  const includePlaylists = opts?.includePlaylists !== false;
  const includeMedia = opts?.includeMedia !== false;
  const archiveName = sanitizeArchiveBaseName(zipFile.name);

  const zip = await JSZip.loadAsync(zipFile);
  const candidateEntries: Array<{
    entry: JSZip.JSZipObject;
    relativePath: string;
    fileName: string;
    kind: 'audio' | 'image' | 'playlist';
  }> = [];

  let skipped = 0;
  let encryptedCount = 0;
  let truncatedByLimit = false;

  for (const [, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const safe = sanitizeZipEntryPath(entry.name);
    if (!safe) continue;

    let kind: 'audio' | 'image' | 'playlist' | null = null;
    if (includeMedia && AUDIO_EXT_RX.test(safe.fileName)) {
      kind = 'audio';
    } else if (includeMedia && IMAGE_EXT_RX.test(safe.fileName)) {
      kind = 'image';
    } else if (includePlaylists && PLAYLIST_EXT_RX.test(safe.fileName)) {
      kind = 'playlist';
    }
    if (!kind) {
      skipped++;
      continue;
    }

    if (isEntryEncrypted(entry)) {
      encryptedCount++;
      skipped++;
      continue;
    }

    if (candidateEntries.length >= MAX_ZIP_ENTRIES) {
      truncatedByLimit = true;
      skipped++;
      continue;
    }

    candidateEntries.push({
      entry,
      relativePath: safe.relativePath,
      fileName: safe.fileName,
      kind,
    });
  }

  const mediaEntries: ExtractedZipMediaEntry[] = [];
  const playlistEntries: ExtractedZipMediaEntry[] = [];
  let audioCount = 0;
  let imageCount = 0;
  let playlistCount = 0;
  let totalBytes = 0;

  for (let i = 0; i < candidateEntries.length; i++) {
    const item = candidateEntries[i];
    opts?.onProgress?.({
      current: i + 1,
      total: candidateEntries.length,
      fileName: item.fileName,
    });

    try {
      const data = await item.entry.async('uint8array');
      if (data.byteLength === 0 || data.byteLength > MAX_SINGLE_ENTRY_BYTES) {
        skipped++;
        continue;
      }
      if (totalBytes + data.byteLength > MAX_TOTAL_EXTRACTED_BYTES) {
        truncatedByLimit = true;
        skipped++;
        continue;
      }
      totalBytes += data.byteLength;

      const mime = getFileMime(item.fileName);
      const buffer = data.slice().buffer as ArrayBuffer;
      const extractedFile = new File([buffer], item.fileName, {
        type: mime,
        lastModified: item.entry.date ? item.entry.date.getTime() : zipFile.lastModified,
      });

      const prefixedPath = `${archiveName}/${item.relativePath}`;
      if (item.kind === 'playlist') {
        playlistEntries.push({ file: extractedFile, relativePath: prefixedPath });
        playlistCount++;
      } else {
        mediaEntries.push({ file: extractedFile, relativePath: prefixedPath });
        if (item.kind === 'audio') audioCount++;
        else imageCount++;
      }
    } catch {
      skipped++;
    }
  }

  return {
    archiveName,
    mediaEntries,
    playlistEntries,
    audioCount,
    imageCount,
    playlistCount,
    skipped,
    encryptedCount,
    truncatedByLimit,
  };
}
