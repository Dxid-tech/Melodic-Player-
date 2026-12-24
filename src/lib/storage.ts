import type { Playlist, Track } from '../types';
import { resolveAndroidMediaStoreUrl } from './androidBridge';

const DB_NAME = 'melodic_db';
const DB_VERSION = 3;
const STORE_NAME = 'kv';
const DOWNLOADS_STORE = 'downloads';
const LOCAL_AUDIO_STORE = 'local_audio';
const FOLDER_HANDLES_STORE = 'folder_handles';
const FILE_HANDLES_STORE = 'file_handles';
const PLAYLISTS_KEY = 'playlists';

interface OfflineDownloadRecord {
  id: string;
  track: Track;
  blob: Blob;
}

interface LocalAudioRecord {
  id: string;
  track: Track;
  blob: Blob;
  savedAt: number;
}

export interface FolderHandleRecord {
  id: string;
  name: string;
  source: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
  lastScannedAt: number;
  trackCount: number;
}

interface FileHandleRecord {
  id: string;
  folderId: string;
  relativePath: string;
  handle: FileSystemFileHandle;
}

// Cache created ObjectURLs per persistent URI within this tab session so we do not leak Blob URLs
const sessionBlobUrlCache = new Map<string, string>();

export function getCachedSessionBlobUrl(uri: string): string | null {
  return sessionBlobUrlCache.get(uri) || null;
}

export function cacheSessionBlobUrl(uri: string, blob: Blob): string {
  const existing = sessionBlobUrlCache.get(uri);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  sessionBlobUrlCache.set(uri, url);
  return url;
}

export function isLiveSessionBlobUrl(url: string): boolean {
  if (!url.startsWith('blob:')) return false;
  for (const cached of sessionBlobUrlCache.values()) {
    if (cached === url) return true;
  }
  return false;
}

export function revokeSessionBlobUrl(uri: string) {
  const existing = sessionBlobUrlCache.get(uri);
  if (existing) {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore
    }
    sessionBlobUrlCache.delete(uri);
  }
}

export function isPersistentLocalUri(src?: string): boolean {
  if (!src) return false;
  return (
    src.startsWith('localdb://') ||
    src.startsWith('offline://') ||
    src.startsWith('fshandle://') ||
    src.startsWith('mediastore://')
  );
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(DOWNLOADS_STORE)) {
        db.createObjectStore(DOWNLOADS_STORE);
      }
      if (!db.objectStoreNames.contains(LOCAL_AUDIO_STORE)) {
        db.createObjectStore(LOCAL_AUDIO_STORE);
      }
      if (!db.objectStoreNames.contains(FOLDER_HANDLES_STORE)) {
        db.createObjectStore(FOLDER_HANDLES_STORE);
      }
      if (!db.objectStoreNames.contains(FILE_HANDLES_STORE)) {
        db.createObjectStore(FILE_HANDLES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveOfflineDownload(track: Track, blob: Blob): Promise<Track> {
  const db = await openDb();
  const storageUri = `offline://${encodeURIComponent(track.id)}`;
  const savedTrack: Track = {
    ...track,
    src: storageUri,
    storageUri,
    mime: blob.type || track.mime,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readwrite');
    tx.objectStore(DOWNLOADS_STORE).put({ id: track.id, track: savedTrack, blob }, track.id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Offline download save failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Offline download save aborted'));
    };
  });
  const objectUrl = cacheSessionBlobUrl(storageUri, blob);
  return { ...savedTrack, src: objectUrl, storageUri };
}

export async function loadOfflineDownloads(): Promise<Track[]> {
  const db = await openDb();
  const records = await new Promise<OfflineDownloadRecord[]>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
    const request = tx.objectStore(DOWNLOADS_STORE).getAll();
    request.onsuccess = () => {
      db.close();
      resolve((request.result as OfflineDownloadRecord[]) || []);
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('Offline downloads could not be loaded'));
    };
  });
  return records
    .filter((r) => r?.blob && r.blob.size > 0)
    .map(({ id, track, blob }) => {
      const storageUri = track.storageUri || `offline://${encodeURIComponent(id || track.id)}`;
      return {
        ...track,
        storageUri,
        src: cacheSessionBlobUrl(storageUri, blob),
      };
    });
}

export async function getOfflineDownload(id: string): Promise<Track | null> {
  const db = await openDb();
  return new Promise<Track | null>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
    const request = tx.objectStore(DOWNLOADS_STORE).get(id);
    request.onsuccess = () => {
      db.close();
      const record = request.result as OfflineDownloadRecord | undefined;
      if (!record?.blob) {
        resolve(null);
        return;
      }
      const storageUri = record.track.storageUri || `offline://${encodeURIComponent(id)}`;
      resolve({
        ...record.track,
        storageUri,
        src: cacheSessionBlobUrl(storageUri, record.blob),
      });
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('Offline download could not be loaded'));
    };
  });
}

export async function listOfflineDownloadEntries(): Promise<Array<{ id: string; track: Track; size: number; mime: string }>> {
  try {
    const db = await openDb();
    const records = await new Promise<OfflineDownloadRecord[]>((resolve, reject) => {
      const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
      const request = tx.objectStore(DOWNLOADS_STORE).getAll();
      request.onsuccess = () => {
        db.close();
        resolve((request.result as OfflineDownloadRecord[]) || []);
      };
      request.onerror = () => {
        db.close();
        reject(request.error || new Error('Offline downloads could not be listed'));
      };
    });
    return records
      .filter((r) => r?.blob && r.blob.size > 0)
      .map((r) => ({
        id: r.id || r.track.id,
        track: r.track,
        size: r.blob.size,
        mime: r.blob.type || r.track.mime || 'audio/mpeg',
      }));
  } catch {
    return [];
  }
}

export async function getOfflineDownloadBlob(id: string): Promise<{ track: Track; blob: Blob } | null> {
  try {
    const db = await openDb();
    return await new Promise<{ track: Track; blob: Blob } | null>((resolve) => {
      const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
      const request = tx.objectStore(DOWNLOADS_STORE).get(id);
      request.onsuccess = () => {
        db.close();
        const record = request.result as OfflineDownloadRecord | undefined;
        if (!record?.blob || !record.blob.size) {
          resolve(null);
          return;
        }
        resolve({ track: record.track, blob: record.blob });
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearOfflineDownloads(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readwrite');
    tx.objectStore(DOWNLOADS_STORE).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Offline downloads could not be cleared'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Offline download clear aborted'));
    };
  });
}

export async function saveLocalAudioTrack(track: Track, blob: Blob): Promise<Track> {
  const storageUri = `localdb://${encodeURIComponent(track.id)}`;
  const persistedTrack: Track = {
    ...track,
    platform: 'local',
    src: storageUri,
    storageUri,
    mime: blob.type || track.mime || 'audio/*',
    fileSize: track.fileSize ?? blob.size,
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LOCAL_AUDIO_STORE, 'readwrite');
      tx.objectStore(LOCAL_AUDIO_STORE).put(
        { id: track.id, track: persistedTrack, blob, savedAt: Date.now() } satisfies LocalAudioRecord,
        track.id
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Local audio save failed'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error('Local audio save aborted'));
      };
    });
    return {
      ...persistedTrack,
      src: cacheSessionBlobUrl(storageUri, blob),
      storageUri,
    };
  } catch {
    // Quota exceeded or IndexedDB unavailable: fall back to in-session Blob URL
    const fallbackUrl = cacheSessionBlobUrl(`session://${encodeURIComponent(track.id)}`, blob);
    return {
      ...track,
      platform: 'local',
      src: fallbackUrl,
    };
  }
}

export async function loadLocalAudioTracks(): Promise<Track[]> {
  try {
    const db = await openDb();
    const records = await new Promise<LocalAudioRecord[]>((resolve, reject) => {
      const tx = db.transaction(LOCAL_AUDIO_STORE, 'readonly');
      const request = tx.objectStore(LOCAL_AUDIO_STORE).getAll();
      request.onsuccess = () => {
        db.close();
        resolve((request.result as LocalAudioRecord[]) || []);
      };
      request.onerror = () => {
        db.close();
        reject(request.error || new Error('Local audio could not be loaded'));
      };
    });
    return records
      .filter((r) => r?.blob && r.blob.size > 0)
      .map(({ id, track, blob }) => {
        const storageUri = track.storageUri || `localdb://${encodeURIComponent(id || track.id)}`;
        return {
          ...track,
          platform: 'local',
          storageUri,
          src: cacheSessionBlobUrl(storageUri, blob),
        };
      });
  } catch {
    return [];
  }
}

export async function updateLocalAudioTrackMetadata(trackId: string, patch: Partial<Track>): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(LOCAL_AUDIO_STORE, 'readwrite');
      const store = tx.objectStore(LOCAL_AUDIO_STORE);
      const req = store.get(trackId);
      req.onsuccess = () => {
        const record = req.result as LocalAudioRecord | undefined;
        if (record) {
          store.put({ ...record, track: { ...record.track, ...patch } }, trackId);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function removeLocalAudioTrack(id: string): Promise<void> {
  revokeSessionBlobUrl(`localdb://${encodeURIComponent(id)}`);
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(LOCAL_AUDIO_STORE, 'readwrite');
      tx.objectStore(LOCAL_AUDIO_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function clearLocalAudioTracks(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([LOCAL_AUDIO_STORE, FOLDER_HANDLES_STORE, FILE_HANDLES_STORE], 'readwrite');
      tx.objectStore(LOCAL_AUDIO_STORE).clear();
      tx.objectStore(FOLDER_HANDLES_STORE).clear();
      tx.objectStore(FILE_HANDLES_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function saveFolderHandleRecord(record: FolderHandleRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FOLDER_HANDLES_STORE, 'readwrite');
      tx.objectStore(FOLDER_HANDLES_STORE).put(record, record.id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function loadFolderHandleRecords(): Promise<FolderHandleRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<FolderHandleRecord[]>((resolve) => {
      const tx = db.transaction(FOLDER_HANDLES_STORE, 'readonly');
      const req = tx.objectStore(FOLDER_HANDLES_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as FolderHandleRecord[]) || []);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export async function removeFolderHandleRecord(folderId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([FOLDER_HANDLES_STORE, FILE_HANDLES_STORE], 'readwrite');
      tx.objectStore(FOLDER_HANDLES_STORE).delete(folderId);
      const fileStore = tx.objectStore(FILE_HANDLES_STORE);
      const req = fileStore.getAll();
      req.onsuccess = () => {
        const all = (req.result as FileHandleRecord[]) || [];
        all.forEach((rec) => {
          if (rec.folderId === folderId) {
            revokeSessionBlobUrl(`fshandle://${encodeURIComponent(rec.id)}`);
            fileStore.delete(rec.id);
          }
        });
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function saveFileHandleRecord(record: FileHandleRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FILE_HANDLES_STORE, 'readwrite');
      tx.objectStore(FILE_HANDLES_STORE).put(record, record.id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function resolveLocalAudioBlobUrl(
  uri: string,
  opts?: { requestPermission?: boolean }
): Promise<string | null> {
  if (!uri) return null;
  const cached = getCachedSessionBlobUrl(uri);
  if (cached) return cached;

  try {
    if (uri.startsWith('mediastore://')) {
      return await resolveAndroidMediaStoreUrl(uri);
    }

    if (uri.startsWith('localdb://')) {
      const id = decodeURIComponent(uri.slice('localdb://'.length));
      const db = await openDb();
      return await new Promise<string | null>((resolve) => {
        const tx = db.transaction(LOCAL_AUDIO_STORE, 'readonly');
        const req = tx.objectStore(LOCAL_AUDIO_STORE).get(id);
        req.onsuccess = () => {
          db.close();
          const rec = req.result as LocalAudioRecord | undefined;
          if (!rec?.blob || !rec.blob.size) {
            resolve(null);
            return;
          }
          resolve(cacheSessionBlobUrl(uri, rec.blob));
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      });
    }

    if (uri.startsWith('offline://')) {
      const id = decodeURIComponent(uri.slice('offline://'.length));
      const track = await getOfflineDownload(id);
      return track?.src || null;
    }

    if (uri.startsWith('fshandle://')) {
      const id = decodeURIComponent(uri.slice('fshandle://'.length));
      const db = await openDb();
      const rec = await new Promise<FileHandleRecord | null>((resolve) => {
        const tx = db.transaction(FILE_HANDLES_STORE, 'readonly');
        const req = tx.objectStore(FILE_HANDLES_STORE).get(id);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as FileHandleRecord | undefined) || null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      });
      if (!rec?.handle) return null;

      type PermHandle = FileSystemFileHandle & {
        queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
        requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
      };
      const handle = rec.handle as PermHandle;
      if (handle.queryPermission) {
        let perm = await handle.queryPermission({ mode: 'read' });
        if (perm !== 'granted' && opts?.requestPermission && handle.requestPermission) {
          perm = await handle.requestPermission({ mode: 'read' });
        }
        if (perm !== 'granted') return null;
      }

      const file = await handle.getFile();
      if (!file || !file.size) return null;
      return cacheSessionBlobUrl(uri, file);
    }
  } catch {
    return null;
  }

  return null;
}

export async function findLocalAudioMatchByMeta(candidate: {
  id?: string;
  title?: string;
  artist?: string;
  fileName?: string;
}): Promise<{ storageUri: string; blobUrl: string; track: Track } | null> {
  try {
    const db = await openDb();
    const [localRecs, dlRecs] = await new Promise<[LocalAudioRecord[], OfflineDownloadRecord[]]>((resolve) => {
      const tx = db.transaction([LOCAL_AUDIO_STORE, DOWNLOADS_STORE], 'readonly');
      const r1 = tx.objectStore(LOCAL_AUDIO_STORE).getAll();
      const r2 = tx.objectStore(DOWNLOADS_STORE).getAll();
      tx.oncomplete = () => {
        db.close();
        resolve([
          (r1.result as LocalAudioRecord[]) || [],
          (r2.result as OfflineDownloadRecord[]) || [],
        ]);
      };
      tx.onerror = () => {
        db.close();
        resolve([[], []]);
      };
    });

    const norm = (v?: string) => String(v || '').trim().toLowerCase();
    const targetTitle = norm(candidate.title);
    const targetArtist = norm(candidate.artist);
    const targetFile = norm(candidate.fileName);

    const all: Array<{ uri: string; track: Track; blob: Blob }> = [
      ...localRecs
        .filter((r) => r?.blob?.size)
        .map((r) => ({
          uri: r.track.storageUri || `localdb://${encodeURIComponent(r.id)}`,
          track: r.track,
          blob: r.blob,
        })),
      ...dlRecs
        .filter((r) => r?.blob?.size)
        .map((r) => ({
          uri: r.track.storageUri || `offline://${encodeURIComponent(r.id)}`,
          track: r.track,
          blob: r.blob,
        })),
    ];

    const byId = candidate.id ? all.find((x) => x.track.id === candidate.id) : undefined;
    const byFile = targetFile ? all.find((x) => norm(x.track.fileName) === targetFile) : undefined;
    const byMeta = targetTitle
      ? all.find(
          (x) =>
            norm(x.track.title) === targetTitle &&
            (!targetArtist || norm(x.track.artist) === targetArtist || norm(x.track.artist) === 'archivo local')
        )
      : undefined;

    const hit = byId || byFile || byMeta;
    if (!hit) return null;
    const blobUrl = cacheSessionBlobUrl(hit.uri, hit.blob);
    return { storageUri: hit.uri, blobUrl, track: hit.track };
  } catch {
    return null;
  }
}

export async function loadPlaylistsFromDb(): Promise<Playlist[] | null> {
  try {
    const db = await openDb();
    return await new Promise<Playlist[] | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(PLAYLISTS_KEY);
      req.onsuccess = () => {
        db.close();
        const val = req.result;
        resolve(Array.isArray(val) ? (val as Playlist[]) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function savePlaylistsToDb(playlists: Playlist[]): Promise<void> {
  const sanitized = playlists.map((pl) => ({
    ...pl,
    tracks: pl.tracks.map((tr) =>
      tr.storageUri ? { ...tr, src: tr.storageUri } : tr
    ),
  }));
  try {
    localStorage.setItem('melodic_playlists', JSON.stringify(sanitized));
  } catch {
    // Exceeded localStorage quota (e.g. huge unlimited playlist); IndexedDB handles full storage
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(sanitized, PLAYLISTS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function clearPlaylistsDb(): Promise<void> {
  try {
    localStorage.removeItem('melodic_playlists');
  } catch {
    // Ignore
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(PLAYLISTS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export type CustomVisualSlot = 'home_hero' | 'home_header' | 'app_bg';

export async function saveCustomVisualBlob(slot: CustomVisualSlot, file: Blob): Promise<string> {
  const uri = `customvisual://${slot}`;
  revokeSessionBlobUrl(uri);
  const url = cacheSessionBlobUrl(uri, file);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(
        { blob: file, mime: file.type || 'image/png', updatedAt: Date.now() },
        `visual_${slot}`
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore IndexedDB quota/errors; session objectURL remains live
  }
  return url;
}

export async function loadCustomVisualBlobUrl(slot: CustomVisualSlot): Promise<string | null> {
  const uri = `customvisual://${slot}`;
  const cached = getCachedSessionBlobUrl(uri);
  if (cached) return cached;
  try {
    const db = await openDb();
    return await new Promise<string | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`visual_${slot}`);
      req.onsuccess = () => {
        db.close();
        const rec = req.result as { blob?: Blob } | undefined;
        if (rec?.blob instanceof Blob && rec.blob.size > 0) {
          resolve(cacheSessionBlobUrl(uri, rec.blob));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearCustomVisualBlob(slot: CustomVisualSlot): Promise<void> {
  revokeSessionBlobUrl(`customvisual://${slot}`);
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`visual_${slot}`);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}


export async function saveKv(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function loadKv<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}
