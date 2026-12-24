import {
  getDoc,
  getDocs,
  deleteDoc,
  setDoc,
  updateDoc,
  doc,
  collection,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import type {
  EqPresetId,
  HomeSourceFilter,
  Language,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RemoteCollection,
  RestoreMode,
  Track,
} from '../types';
import {
  getFirebaseAuthSafe,
  getFirestoreDbSafe,
  handleFirestoreError,
  OperationType,
} from './firebase';

const VALID_LANGS: readonly Language[] = ['system', 'es', 'en'];
const VALID_PLATFORMS: readonly PlatformId[] = [
  'youtube',
  'soundcloud',
  'spotify',
  'deezer',
  'yandex',
  'vk',
  'radio',
  'all',
];
const VALID_HOME_FILTERS: readonly HomeSourceFilter[] = ['all', 'local', 'network'];
const VALID_LAYOUTS: readonly PlayerLayout[] = ['standard', 'vinyl', 'big'];
const VALID_BGS: readonly PlayerBackground[] = ['none', 'tint', 'unified', 'cover', 'color'];
const VALID_RESTORE: readonly RestoreMode[] = ['nothing', 'track'];
const VALID_INSERT: readonly ('start' | 'end')[] = ['start', 'end'];
const VALID_EQ_PRESETS: readonly EqPresetId[] = [
  'flat',
  'bass',
  'pop',
  'rock',
  'electronic',
  'vocal',
  'jazz',
  'custom',
];
const VALID_TRACK_PLATFORMS = new Set<Track['platform']>([
  'youtube',
  'soundcloud',
  'spotify',
  'deezer',
  'vk',
  'yandex',
  'radio',
  'local',
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (cleaned && SAFE_ID_RE.test(cleaned)) return cleaned;
  let hash = 2166136261;
  const src = String(raw || fallbackPrefix);
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${fallbackPrefix}_${(hash >>> 0).toString(36)}`;
}

function sanitizeString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim() : fallback;
  return str.slice(0, maxLen);
}

function sanitizeHttpsUrl(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed.startsWith('https://')) return '';
  return trimmed.slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems: number, maxItemLen = 160): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

function sanitizeTrackSnapshot(track: Track): Record<string, string | number> {
  const platform: Track['platform'] = VALID_TRACK_PLATFORMS.has(track.platform)
    ? track.platform
    : 'youtube';
  const safeCover = sanitizeHttpsUrl(track.cover, 512);
  const rawSrc = typeof track.src === 'string' ? track.src.trim() : '';
  const safeSrc = rawSrc.startsWith('https://') ? rawSrc.slice(0, 600) : '';
  const out: Record<string, string | number> = {
    id: sanitizeString(track.id, 160, 'track'),
    title: sanitizeString(track.title, 200, 'Sin título'),
    artist: sanitizeString(track.artist, 160, 'Artista'),
    platform,
    duration: Number.isFinite(track.duration) ? Math.max(0, Math.round(track.duration)) : 0,
    src: safeSrc,
  };
  if (track.album) out.album = sanitizeString(track.album, 160);
  if (safeCover) out.cover = safeCover;
  if (track.youtubeId) out.youtubeId = sanitizeString(track.youtubeId, 40);
  if (track.genre) out.genre = sanitizeString(track.genre, 60);
  if (track.year) out.year = sanitizeString(track.year, 10);
  if (Number.isFinite(track.addedAt)) out.addedAt = Math.max(0, Math.round(Number(track.addedAt)));
  return out;
}

function hydrateTrackFromSnapshot(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id) return null;
  const rawPlat = typeof r.platform === 'string' ? r.platform : 'youtube';
  const platform: Track['platform'] = VALID_TRACK_PLATFORMS.has(rawPlat as Track['platform'])
    ? (rawPlat as Track['platform'])
    : 'youtube';
  return {
    id,
    title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'Track',
    artist: typeof r.artist === 'string' && r.artist.trim() ? r.artist.trim() : 'Artist',
    album: typeof r.album === 'string' ? r.album : undefined,
    platform,
    cover: typeof r.cover === 'string' && r.cover.startsWith('https://') ? r.cover : undefined,
    duration: typeof r.duration === 'number' && Number.isFinite(r.duration) ? r.duration : 0,
    youtubeId: typeof r.youtubeId === 'string' ? r.youtubeId : undefined,
    src: typeof r.src === 'string' && r.src.startsWith('https://') ? r.src : '',
    genre: typeof r.genre === 'string' ? r.genre : undefined,
    year: typeof r.year === 'string' ? r.year : undefined,
    addedAt: typeof r.addedAt === 'number' ? r.addedAt : undefined,
  };
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// Per-UID in-memory caches to avoid redundant Firestore reads/writes and respect quotas
const knownExistingDocs = new Set<string>();
const lastSavedHashes = new Map<string, string>();

export function resetCloudSyncCache(): void {
  knownExistingDocs.clear();
  lastSavedHashes.clear();
}

export interface CloudProfileInput {
  name: string;
  handle: string;
  tags: string;
  email?: string;
  photoUrl?: string;
  lang: Language;
  accentColor: string;
  tasteGenres: string[];
  likedTrackIds: string[];
  hiddenTrackIds: string[];
  hiddenAlbumKeys: string[];
  totalPlays: number;
}

export interface CloudSettingsInput {
  platform: PlatformId;
  homeSourceFilter: HomeSourceFilter;
  playerLayout: PlayerLayout;
  playerBg: PlayerBackground;
  visualizerEnabled: boolean;
  showPlatformTag: boolean;
  restoreMode: RestoreMode;
  insertPos: 'start' | 'end';
  continueQueue: boolean;
  infinityQueue: boolean;
  uiScale: number;
  disableTabletLayout: boolean;
  reduceEffects: boolean;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
}

export interface CloudUserData {
  profile: Partial<CloudProfileInput> | null;
  settings: Partial<CloudSettingsInput> | null;
  playlists: Playlist[];
  subscriptions: RemoteCollection[];
}

function getVerifiedCurrentUid(expectedUid: string): string | null {
  const auth = getFirebaseAuthSafe();
  const user = auth?.currentUser;
  if (!user || user.uid !== expectedUid || !SAFE_ID_RE.test(expectedUid)) return null;
  if (!user.emailVerified) return null;
  return user.uid;
}

export async function loadCloudUserData(uid: string): Promise<CloudUserData | null> {
  const db = getFirestoreDbSafe();
  const auth = getFirebaseAuthSafe();
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid || !SAFE_ID_RE.test(uid)) {
    return null;
  }

  const profilePath = `users/${uid}/profile/info`;
  const settingsPath = `users/${uid}/settings/preferences`;
  const playlistsPath = `users/${uid}/playlists`;
  const subsPath = `users/${uid}/subscriptions`;

  let profile: Partial<CloudProfileInput> | null = null;
  let settings: Partial<CloudSettingsInput> | null = null;
  const playlists: Playlist[] = [];
  const subscriptions: RemoteCollection[] = [];

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'info'));
    if (snap.exists()) {
      knownExistingDocs.add(profilePath);
      const d = snap.data() as Record<string, unknown>;
      profile = {
        name: typeof d.name === 'string' ? d.name : undefined,
        handle: typeof d.handle === 'string' ? d.handle : undefined,
        tags: typeof d.tags === 'string' ? d.tags : undefined,
        email: typeof d.email === 'string' ? d.email : undefined,
        photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : undefined,
        lang: pickEnum<Language>(d.lang, VALID_LANGS, 'es'),
        accentColor:
          typeof d.accentColor === 'string' && HEX_COLOR_RE.test(d.accentColor)
            ? d.accentColor
            : undefined,
        tasteGenres: sanitizeStringArray(d.tasteGenres, 20, 60),
        likedTrackIds: sanitizeStringArray(d.likedTrackIds, 500, 160),
        hiddenTrackIds: sanitizeStringArray(d.hiddenTrackIds, 500, 160),
        hiddenAlbumKeys: sanitizeStringArray(d.hiddenAlbumKeys, 300, 200),
        totalPlays:
          typeof d.totalPlays === 'number' && Number.isFinite(d.totalPlays)
            ? Math.max(0, Math.round(d.totalPlays))
            : undefined,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
    if (snap.exists()) {
      knownExistingDocs.add(settingsPath);
      const d = snap.data() as Record<string, unknown>;
      settings = {
        platform: pickEnum<PlatformId>(d.platform, VALID_PLATFORMS, 'youtube'),
        homeSourceFilter: pickEnum<HomeSourceFilter>(d.homeSourceFilter, VALID_HOME_FILTERS, 'all'),
        playerLayout: pickEnum<PlayerLayout>(d.playerLayout, VALID_LAYOUTS, 'standard'),
        playerBg: pickEnum<PlayerBackground>(d.playerBg, VALID_BGS, 'tint'),
        visualizerEnabled: typeof d.visualizerEnabled === 'boolean' ? d.visualizerEnabled : true,
        showPlatformTag: typeof d.showPlatformTag === 'boolean' ? d.showPlatformTag : true,
        restoreMode: pickEnum<RestoreMode>(d.restoreMode, VALID_RESTORE, 'track'),
        insertPos: pickEnum<'start' | 'end'>(d.insertPos, VALID_INSERT, 'end'),
        continueQueue: typeof d.continueQueue === 'boolean' ? d.continueQueue : true,
        infinityQueue: typeof d.infinityQueue === 'boolean' ? d.infinityQueue : true,
        uiScale:
          typeof d.uiScale === 'number' && Number.isFinite(d.uiScale)
            ? Math.min(140, Math.max(80, Math.round(d.uiScale)))
            : 100,
        disableTabletLayout: Boolean(d.disableTabletLayout),
        reduceEffects: Boolean(d.reduceEffects),
        eqEnabled: Boolean(d.eqEnabled),
        eqPreset: pickEnum<EqPresetId>(d.eqPreset, VALID_EQ_PRESETS, 'flat'),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'playlists'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const docPath = `${playlistsPath}/${docSnap.id}`;
      knownExistingDocs.add(docPath);
      const d = docSnap.data() as Record<string, unknown>;
      const tracks = Array.isArray(d.tracks)
        ? d.tracks
            .map(hydrateTrackFromSnapshot)
            .filter((t): t is Track => Boolean(t))
        : [];
      playlists.push({
        id: docSnap.id,
        name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : 'Playlist',
        desc: typeof d.desc === 'string' ? d.desc : '',
        tracks,
        created:
          typeof d.created === 'number' && Number.isFinite(d.created)
            ? Math.max(0, Math.round(d.created))
            : Date.now(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, playlistsPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'subscriptions'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const docPath = `${subsPath}/${docSnap.id}`;
      knownExistingDocs.add(docPath);
      const d = docSnap.data() as Record<string, unknown>;
      const rawKind = d.kind === 'artist' ? 'artist' : 'playlist';
      subscriptions.push({
        id: docSnap.id,
        kind: rawKind,
        title: typeof d.title === 'string' && d.title.trim() ? d.title.trim() : 'Collection',
        subtitle: typeof d.subtitle === 'string' ? d.subtitle : '',
        cover: typeof d.cover === 'string' && d.cover.startsWith('https://') ? d.cover : '',
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, subsPath);
  }

  return { profile, settings, playlists, subscriptions };
}

export async function saveCloudProfile(
  uid: string,
  input: CloudProfileInput,
  force = false
): Promise<boolean> {
  const db = getFirestoreDbSafe();
  const auth = getFirebaseAuthSafe();
  const verifiedUid = getVerifiedCurrentUid(uid);
  if (!db || !verifiedUid) return false;

  const path = `users/${verifiedUid}/profile/info`;
  const authEmail = auth?.currentUser?.email?.trim() || '';
  const safeAccent = HEX_COLOR_RE.test(input.accentColor) ? input.accentColor : '#f59e0b';
  const safePhotoUrl = sanitizeHttpsUrl(input.photoUrl, 512);

  const fields: Record<string, unknown> = {
    name: sanitizeString(input.name, 120, 'Melodic Listener') || 'Melodic Listener',
    handle: sanitizeString(input.handle, 80, ''),
    tags: sanitizeString(input.tags, 240, ''),
    lang: pickEnum<Language>(input.lang, VALID_LANGS, 'es'),
    accentColor: safeAccent,
    tasteGenres: sanitizeStringArray(input.tasteGenres, 20, 60),
    likedTrackIds: sanitizeStringArray(input.likedTrackIds, 500, 160),
    hiddenTrackIds: sanitizeStringArray(input.hiddenTrackIds, 500, 160),
    hiddenAlbumKeys: sanitizeStringArray(input.hiddenAlbumKeys, 300, 200),
    totalPlays: Math.min(100000000, Math.max(0, Math.round(Number(input.totalPlays) || 0))),
  };

  // Only include email when it exactly matches the verified Firebase Auth token email
  if (authEmail && authEmail.length <= 254) {
    fields.email = authEmail;
  }
  if (safePhotoUrl) {
    fields.photoUrl = safePhotoUrl;
  }

  const hash = simpleHash(JSON.stringify(fields));
  if (!force && lastSavedHashes.get(path) === hash) return false;

  const ref = doc(db, 'users', verifiedUid, 'profile', 'info');
  let exists = knownExistingDocs.has(path);
  if (!exists) {
    try {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) knownExistingDocs.add(path);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  try {
    if (exists) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: verifiedUid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownExistingDocs.add(path);
    }
    lastSavedHashes.set(path, hash);
    return true;
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveCloudSettings(
  uid: string,
  input: CloudSettingsInput,
  force = false
): Promise<boolean> {
  const db = getFirestoreDbSafe();
  const verifiedUid = getVerifiedCurrentUid(uid);
  if (!db || !verifiedUid) return false;

  const path = `users/${verifiedUid}/settings/preferences`;
  const fields: Record<string, unknown> = {
    platform: pickEnum<PlatformId>(input.platform, VALID_PLATFORMS, 'youtube'),
    homeSourceFilter: pickEnum<HomeSourceFilter>(input.homeSourceFilter, VALID_HOME_FILTERS, 'all'),
    playerLayout: pickEnum<PlayerLayout>(input.playerLayout, VALID_LAYOUTS, 'standard'),
    playerBg: pickEnum<PlayerBackground>(input.playerBg, VALID_BGS, 'tint'),
    visualizerEnabled: Boolean(input.visualizerEnabled),
    showPlatformTag: Boolean(input.showPlatformTag),
    restoreMode: pickEnum<RestoreMode>(input.restoreMode, VALID_RESTORE, 'track'),
    insertPos: pickEnum<'start' | 'end'>(input.insertPos, VALID_INSERT, 'end'),
    continueQueue: Boolean(input.continueQueue),
    infinityQueue: Boolean(input.infinityQueue),
    uiScale: Math.min(140, Math.max(80, Math.round(Number(input.uiScale) || 100))),
    disableTabletLayout: Boolean(input.disableTabletLayout),
    reduceEffects: Boolean(input.reduceEffects),
    eqEnabled: Boolean(input.eqEnabled),
    eqPreset: pickEnum<EqPresetId>(input.eqPreset, VALID_EQ_PRESETS, 'flat'),
  };

  const hash = simpleHash(JSON.stringify(fields));
  if (!force && lastSavedHashes.get(path) === hash) return false;

  const ref = doc(db, 'users', verifiedUid, 'settings', 'preferences');
  let exists = knownExistingDocs.has(path);
  if (!exists) {
    try {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) knownExistingDocs.add(path);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  try {
    if (exists) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: verifiedUid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownExistingDocs.add(path);
    }
    lastSavedHashes.set(path, hash);
    return true;
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function syncCloudPlaylists(
  uid: string,
  playlists: Playlist[],
  force = false
): Promise<number> {
  const db = getFirestoreDbSafe();
  const verifiedUid = getVerifiedCurrentUid(uid);
  if (!db || !verifiedUid) return 0;

  let synced = 0;
  const subset = playlists.slice(0, 25);

  for (const pl of subset) {
    const docId = sanitizeDocId(pl.id, 'pl');
    const path = `users/${verifiedUid}/playlists/${docId}`;
    const safeTracks = (Array.isArray(pl.tracks) ? pl.tracks : [])
      .slice(0, 200)
      .map(sanitizeTrackSnapshot);

    const fields = {
      name: sanitizeString(pl.name, 160, 'Playlist') || 'Playlist',
      desc: sanitizeString(pl.desc, 500, ''),
      trackCount: Math.min(1000, safeTracks.length),
      created: Number.isFinite(pl.created) ? Math.max(0, Math.round(pl.created)) : Date.now(),
      tracks: safeTracks,
    };

    const hash = simpleHash(JSON.stringify(fields));
    if (!force && lastSavedHashes.get(path) === hash) continue;

    const ref = doc(db, 'users', verifiedUid, 'playlists', docId);
    let exists = knownExistingDocs.has(path);
    if (!exists) {
      try {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownExistingDocs.add(path);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }

    try {
      if (exists) {
        await updateDoc(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: verifiedUid,
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownExistingDocs.add(path);
      }
      lastSavedHashes.set(path, hash);
      synced++;
    } catch (err) {
      handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  }

  return synced;
}

export async function deleteCloudPlaylist(uid: string, playlistId: string): Promise<void> {
  const db = getFirestoreDbSafe();
  const auth = getFirebaseAuthSafe();
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid || !SAFE_ID_RE.test(uid)) return;
  const docId = sanitizeDocId(playlistId, 'pl');
  const path = `users/${uid}/playlists/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'playlists', docId));
    knownExistingDocs.delete(path);
    lastSavedHashes.delete(path);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncCloudSubscriptions(
  uid: string,
  subscriptions: RemoteCollection[],
  force = false
): Promise<number> {
  const db = getFirestoreDbSafe();
  const verifiedUid = getVerifiedCurrentUid(uid);
  if (!db || !verifiedUid) return 0;

  let synced = 0;
  const subset = subscriptions.slice(0, 50);

  for (const sub of subset) {
    const docId = sanitizeDocId(sub.id, 'sub');
    const path = `users/${verifiedUid}/subscriptions/${docId}`;
    const fields = {
      title: sanitizeString(sub.title, 200, 'Collection') || 'Collection',
      subtitle: sanitizeString(sub.subtitle, 200, ''),
      kind: sub.kind === 'artist' ? 'artist' : 'playlist',
      platform: 'youtube',
      cover: sanitizeHttpsUrl(sub.cover, 600),
      url: '',
    };

    const hash = simpleHash(JSON.stringify(fields));
    if (!force && lastSavedHashes.get(path) === hash) continue;

    const ref = doc(db, 'users', verifiedUid, 'subscriptions', docId);
    let exists = knownExistingDocs.has(path);
    if (!exists) {
      try {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownExistingDocs.add(path);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }

    try {
      if (exists) {
        await updateDoc(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: verifiedUid,
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownExistingDocs.add(path);
      }
      lastSavedHashes.set(path, hash);
      synced++;
    } catch (err) {
      handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  }

  return synced;
}
