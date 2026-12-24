import { loadKv, saveKv, listOfflineDownloadEntries, getOfflineDownloadBlob } from './storage';
import type { Track } from '../types';

export type StorageFolderSlot = 'cache' | 'backup';
export type FolderPermissionState = 'granted' | 'prompt' | 'denied' | 'none';
export type BackupDestinationMode = 'save_as' | 'folder' | 'share' | 'download';

export interface StorageFolderPrefs {
  cacheFolderName?: string;
  backupFolderName?: string;
  autoSaveCacheToFolder: boolean;
  lastBackupAt?: number;
  lastBackupFileName?: string;
  lastBackupLocation?: string;
}

const PREFS_KEY = 'melodic_storage_folder_prefs';
const handleKvKey = (slot: StorageFolderSlot) => `storage_dir_handle_${slot}`;

interface SaveFileWritable {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface SaveFileHandle {
  name?: string;
  createWritable: () => Promise<SaveFileWritable>;
}

interface PickerWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    id?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<SaveFileHandle>;
}

interface PermDirHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

function isCrossOriginIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof (window as PickerWindow).showDirectoryPicker !== 'function') return false;
  return !isCrossOriginIframe();
}

export function supportsSaveFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof (window as PickerWindow).showSaveFilePicker !== 'function') return false;
  return !isCrossOriginIframe();
}

export function supportsFileShare(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    const sample = new File(['{}'], 'backup.json', { type: 'application/json' });
    return navigator.canShare({ files: [sample] });
  } catch {
    return false;
  }
}

export async function isPersistentStorageGranted(): Promise<boolean | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return null;
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function safeJsonStringify(data: unknown, space = 2): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(
    data,
    (_key, value: unknown) => {
      if (typeof value === 'bigint') return value.toString();
      if (value instanceof Set) return Array.from(value);
      if (value instanceof Map) return Object.fromEntries(value.entries());
      if (typeof value === 'function' || typeof value === 'symbol') return undefined;
      if (value && typeof value === 'object') {
        if (seen.has(value)) return undefined;
        seen.add(value);
        // Strip non-serializable FileSystem handles
        if (typeof (value as { getFileHandle?: unknown }).getFileHandle === 'function') {
          return undefined;
        }
      }
      return value;
    },
    space
  );
}

export function loadStorageFolderPrefs(): StorageFolderPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { autoSaveCacheToFolder: true };
    const parsed = JSON.parse(raw) as Partial<StorageFolderPrefs>;
    return {
      cacheFolderName: parsed.cacheFolderName || undefined,
      backupFolderName: parsed.backupFolderName || undefined,
      autoSaveCacheToFolder: parsed.autoSaveCacheToFolder !== false,
      lastBackupAt: parsed.lastBackupAt,
      lastBackupFileName: parsed.lastBackupFileName,
      lastBackupLocation: parsed.lastBackupLocation,
    };
  } catch {
    return { autoSaveCacheToFolder: true };
  }
}

export function saveStorageFolderPrefs(patch: Partial<StorageFolderPrefs>): StorageFolderPrefs {
  const next: StorageFolderPrefs = { ...loadStorageFolderPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export async function pickAndSaveStorageFolder(
  slot: StorageFolderSlot
): Promise<{ name: string } | null> {
  if (!supportsDirectoryPicker()) return null;
  const picker = (window as PickerWindow).showDirectoryPicker!;
  const handle = await picker({
    mode: 'readwrite',
    id: slot === 'cache' ? 'melodic-cache-folder' : 'melodic-backup-folder',
  });
  await saveKv(handleKvKey(slot), handle);
  saveStorageFolderPrefs(
    slot === 'cache' ? { cacheFolderName: handle.name } : { backupFolderName: handle.name }
  );
  return { name: handle.name };
}

export async function clearSavedStorageFolder(slot: StorageFolderSlot): Promise<void> {
  await saveKv(handleKvKey(slot), null);
  saveStorageFolderPrefs(
    slot === 'cache' ? { cacheFolderName: undefined } : { backupFolderName: undefined }
  );
}

export async function getFolderPermissionState(
  slot: StorageFolderSlot
): Promise<FolderPermissionState> {
  try {
    const raw = await loadKv<PermDirHandle | null>(handleKvKey(slot));
    if (!raw || typeof raw.getFileHandle !== 'function') return 'none';
    if (!raw.queryPermission) return 'granted';
    return await raw.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'none';
  }
}

export async function requestFolderPermission(
  slot: StorageFolderSlot
): Promise<FolderPermissionState> {
  try {
    const raw = await loadKv<PermDirHandle | null>(handleKvKey(slot));
    if (!raw || typeof raw.getFileHandle !== 'function') return 'none';
    if (!raw.requestPermission) return 'granted';
    return await raw.requestPermission({ mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

export async function getSavedFolderHandle(
  slot: StorageFolderSlot,
  requestPermission = false
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const raw = await loadKv<PermDirHandle | null>(handleKvKey(slot));
    if (!raw || typeof raw.getFileHandle !== 'function') return null;
    if (raw.queryPermission) {
      let perm = await raw.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && requestPermission && raw.requestPermission) {
        perm = await raw.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export function sanitizeFileName(raw: string, fallback = 'audio.mp3'): string {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export function ensureJsonFileName(raw: string): string {
  const safe = sanitizeFileName(raw, 'Melodic_Backup.json');
  return safe.toLowerCase().endsWith('.json') ? safe : `${safe}.json`;
}

export function deriveTrackExportFileName(track: Track, mime?: string): string {
  if (track.fileName) return sanitizeFileName(track.fileName);
  const extByMime: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/flac': 'flac',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/ogg': 'ogg',
    'audio/opus': 'opus',
    'audio/wav': 'wav',
    'audio/webm': 'webm',
  };
  const resolvedMime = (mime || track.mime || '').split(';')[0].trim().toLowerCase();
  const ext = extByMime[resolvedMime] || 'mp3';
  const base = [track.artist, track.title].filter(Boolean).join(' - ') || track.id;
  return sanitizeFileName(`${base}.${ext}`);
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const safeName = sanitizeFileName(fileName, 'melodic_export.json');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep object URL alive long enough for large files and mobile WebViews to finish reading
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }, 15_000);
}

export async function writeBlobToConfiguredFolder(
  slot: StorageFolderSlot,
  fileName: string,
  blob: Blob,
  opts?: { requestPermission?: boolean; fallbackDownload?: boolean }
): Promise<{ savedToFolder: boolean; location: string; fileName: string }> {
  const safeName = sanitizeFileName(fileName, 'melodic_export.bin');
  const handle = await getSavedFolderHandle(slot, opts?.requestPermission ?? false);

  if (handle) {
    try {
      const fileHandle = await handle.getFileHandle(safeName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { savedToFolder: true, location: handle.name, fileName: safeName };
    } catch {
      // Fall through to browser download if requested
    }
  }

  if (opts?.fallbackDownload) {
    triggerBrowserDownload(blob, safeName);
    return { savedToFolder: false, location: 'Downloads', fileName: safeName };
  }

  return { savedToFolder: false, location: '', fileName: safeName };
}

export async function saveBackupToPickedDestination(
  data: unknown,
  requestedFileName: string,
  mode: BackupDestinationMode
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  savedToFolder: boolean;
  mode: BackupDestinationMode;
  location: string;
  fileName: string;
  error?: string;
}> {
  const fileName = ensureJsonFileName(requestedFileName);
  try {
    const jsonText = safeJsonStringify(data, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });

    if (mode === 'save_as' && supportsSaveFilePicker()) {
      const savePicker = (window as PickerWindow).showSaveFilePicker!;
      const fileHandle = await savePicker({
        suggestedName: fileName,
        id: 'melodic-backup-save-as',
        types: [
          {
            description: 'Melodic Backup JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      const savedName = fileHandle.name || fileName;
      saveStorageFolderPrefs({
        lastBackupAt: Date.now(),
        lastBackupFileName: savedName,
        lastBackupLocation: savedName,
      });
      return {
        ok: true,
        savedToFolder: true,
        mode: 'save_as',
        location: savedName,
        fileName: savedName,
      };
    }

    if (mode === 'folder') {
      const result = await writeBlobToConfiguredFolder('backup', fileName, blob, {
        requestPermission: true,
        fallbackDownload: false,
      });
      if (!result.savedToFolder) {
        return {
          ok: false,
          savedToFolder: false,
          mode: 'folder',
          location: '',
          fileName,
          error: 'NO_FOLDER_ACCESS',
        };
      }
      saveStorageFolderPrefs({
        lastBackupAt: Date.now(),
        lastBackupFileName: result.fileName,
        lastBackupLocation: result.location,
      });
      return {
        ok: true,
        savedToFolder: true,
        mode: 'folder',
        location: result.location,
        fileName: result.fileName,
      };
    }

    if (mode === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([blob], fileName, { type: 'application/json' });
      await navigator.share({
        title: fileName,
        files: [file],
      });
      saveStorageFolderPrefs({
        lastBackupAt: Date.now(),
        lastBackupFileName: fileName,
        lastBackupLocation: 'Compartido',
      });
      return {
        ok: true,
        savedToFolder: true,
        mode: 'share',
        location: 'Sistema',
        fileName,
      };
    }

    triggerBrowserDownload(blob, fileName);
    saveStorageFolderPrefs({
      lastBackupAt: Date.now(),
      lastBackupFileName: fileName,
      lastBackupLocation: 'Descargas',
    });
    return {
      ok: true,
      savedToFolder: false,
      mode: 'download',
      location: 'Descargas',
      fileName,
    };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return {
        ok: false,
        cancelled: true,
        savedToFolder: false,
        mode,
        location: '',
        fileName,
      };
    }
    return {
      ok: false,
      savedToFolder: false,
      mode,
      location: '',
      fileName,
      error: err instanceof Error ? err.message : 'Backup export failed',
    };
  }
}

export async function saveBackupWithFolderSupport(
  data: unknown,
  fileName: string
): Promise<{ savedToFolder: boolean; cancelled?: boolean; location: string; fileName: string; error?: string }> {
  try {
    const safeName = ensureJsonFileName(fileName);
    const jsonText = safeJsonStringify(data, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });

    // Prefer saved backup folder if configured and accessible
    const savedHandle = await getSavedFolderHandle('backup', true);
    if (savedHandle) {
      try {
        const fh = await savedHandle.getFileHandle(safeName, { create: true });
        const writable = await fh.createWritable();
        await writable.write(blob);
        await writable.close();
        saveStorageFolderPrefs({
          lastBackupAt: Date.now(),
          lastBackupFileName: safeName,
          lastBackupLocation: savedHandle.name,
        });
        return { savedToFolder: true, location: savedHandle.name, fileName: safeName };
      } catch {
        // Fall through to Save-As or Downloads
      }
    }

    // If no folder is saved yet and native Save-As picker is supported, let user choose destination
    if (supportsSaveFilePicker()) {
      const saveRes = await saveBackupToPickedDestination(data, safeName, 'save_as');
      return {
        savedToFolder: saveRes.savedToFolder,
        cancelled: saveRes.cancelled,
        location: saveRes.location,
        fileName: saveRes.fileName,
        error: saveRes.error,
      };
    }

    triggerBrowserDownload(blob, safeName);
    saveStorageFolderPrefs({
      lastBackupAt: Date.now(),
      lastBackupFileName: safeName,
      lastBackupLocation: 'Descargas',
    });
    return { savedToFolder: false, location: 'Downloads', fileName: safeName };
  } catch (err) {
    return {
      savedToFolder: false,
      location: '',
      fileName: ensureJsonFileName(fileName),
      error: err instanceof Error ? err.message : 'Backup export failed',
    };
  }
}

export async function exportSingleCachedTrack(
  trackId: string
): Promise<{ ok: boolean; savedToFolder: boolean; location: string; fileName: string }> {
  const rec = await getOfflineDownloadBlob(trackId);
  if (!rec) {
    return { ok: false, savedToFolder: false, location: '', fileName: '' };
  }
  const fileName = deriveTrackExportFileName(rec.track, rec.blob.type);
  const res = await writeBlobToConfiguredFolder('cache', fileName, rec.blob, {
    requestPermission: true,
    fallbackDownload: true,
  });
  return { ok: true, ...res };
}

export async function exportAllCachedTracks(): Promise<{
  exported: number;
  failed: number;
  savedToFolder: boolean;
  location: string;
}> {
  const entries = await listOfflineDownloadEntries();
  if (!entries.length) {
    return { exported: 0, failed: 0, savedToFolder: false, location: '' };
  }
  const handle = await getSavedFolderHandle('cache', true);
  let exported = 0;
  let failed = 0;

  for (const entry of entries) {
    const fileName = deriveTrackExportFileName(entry.track, entry.mime);
    const rec = await getOfflineDownloadBlob(entry.id);
    if (!rec) {
      failed += 1;
      continue;
    }
    if (handle) {
      try {
        const fh = await handle.getFileHandle(fileName, { create: true });
        const writable = await fh.createWritable();
        await writable.write(rec.blob);
        await writable.close();
        exported += 1;
      } catch {
        // Fall back to direct browser download if folder write fails
        try {
          triggerBrowserDownload(rec.blob, fileName);
          exported += 1;
        } catch {
          failed += 1;
        }
      }
    } else {
      try {
        triggerBrowserDownload(rec.blob, fileName);
        exported += 1;
      } catch {
        failed += 1;
      }
    }
  }

  return {
    exported,
    failed,
    savedToFolder: Boolean(handle),
    location: handle ? handle.name : 'Downloads',
  };
}

export async function getStorageQuotaEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const est = await navigator.storage.estimate();
    return {
      usageBytes: Number(est.usage || 0),
      quotaBytes: Number(est.quota || 0),
    };
  } catch {
    return null;
  }
}

export async function getCachedFilesBreakdown(): Promise<{
  count: number;
  totalBytes: number;
  items: Array<{ id: string; title: string; artist: string; fileName: string; size: number; mime: string }>;
}> {
  const entries = await listOfflineDownloadEntries();
  const totalBytes = entries.reduce((sum, e) => sum + e.size, 0);
  const items = entries.map((e) => ({
    id: e.id,
    title: e.track.title,
    artist: e.track.artist,
    fileName: deriveTrackExportFileName(e.track, e.mime),
    size: e.size,
    mime: e.mime,
  }));
  return { count: items.length, totalBytes, items };
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
