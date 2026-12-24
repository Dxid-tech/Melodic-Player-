import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Track } from '../types';

export const DEFAULT_APK_API_ORIGIN =
  'https://ais-pre-ylnzeeqm6eayt2v5277cpi-1041445951080.europe-west2.run.app';

const API_ORIGIN_KEY = 'melodic_api_origin';
let bridgeInitialized = false;
let notifPermissionRequested = false;
let cachedLoopbackOrigin = '';
let loopbackOriginPromise: Promise<string> | null = null;
let remoteApiBackoffUntil = 0;

export type NativeMediaActionType =
  | 'play'
  | 'pause'
  | 'focusLoss'
  | 'next'
  | 'prev'
  | 'seek'
  | 'duck'
  | 'unduck'
  | 'reconnect'
  | 'nativeBgStarted';

export interface NativeMediaActionEvent {
  action: NativeMediaActionType;
  position?: number;
}

export interface NativeAppResumeEvent {
  isPlaybackActive?: boolean;
  userPaused?: boolean;
  nativeActive?: boolean;
}

export interface NativeAppBackgroundEvent {
  isPlaybackActive?: boolean;
  userPaused?: boolean;
  nativeActive?: boolean;
}

export interface AndroidBackgroundSettingsStatus {
  batteryIgnored: boolean;
  hasAutostartScreen: boolean;
  manufacturer: string;
}

export interface NativePlaybackPayload {
  title: string;
  artist: string;
  album: string;
  cover: string;
  isPlaying: boolean;
  userPaused?: boolean;
  duration: number;
  position: number;
  url?: string;
  mediaStoreId?: number;
  volume?: number;
  playbackRate?: number;
}

export interface NativeEqualizerPayload {
  enabled: boolean;
  preamp: number;
  gains: number[];
}

export interface NativeBackgroundStartPayload {
  url: string;
  mediaStoreId?: number;
  position: number;
  duration: number;
  volume: number;
  playbackRate: number;
  title: string;
  artist: string;
  album: string;
  cover: string;
  eqEnabled?: boolean;
  eqPreamp?: number;
  eqGains?: number[];
}

export interface NativeBackgroundState {
  active: boolean;
  playing: boolean;
  ended: boolean;
  position: number;
  duration: number;
  url: string;
  mediaStoreId: number;
}

export interface AndroidScannedTrack {
  id: string;
  mediaStoreId?: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  mime: string;
  fileSize?: number;
  fileName?: string;
  folder?: string;
  relativePath?: string;
  year?: string;
  storageUri: string;
  src: string;
  cover?: string;
}

interface MelodicAudioNativePlugin {
  openYouTube(options: { videoId: string }): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  signInWithGoogleExternal(options?: {
    includeYouTubeScope?: boolean;
    lang?: string;
  }): Promise<{
    ok?: boolean;
    cancelled?: boolean;
    error?: string;
    accessToken?: string;
    idToken?: string;
    email?: string;
    name?: string;
    photoUrl?: string;
    hasYouTubeScope?: boolean;
  }>;
  readClipboardText(): Promise<{ text?: string }>;
  ensureNotificationPermission(): Promise<{ granted?: boolean }>;
  checkAudioPermission(): Promise<{ granted?: boolean }>;
  ensureAudioPermission(): Promise<{ granted?: boolean }>;
  getLocalProxyOrigin(): Promise<{ origin?: string }>;
  scanDeviceAudio(options?: { requestPermission?: boolean }): Promise<{
    granted?: boolean;
    proxyOrigin?: string;
    tracks?: AndroidScannedTrack[];
  }>;
  pickExternalFolderTree(): Promise<{
    cancelled?: boolean;
    error?: string;
    treeUri?: string;
    treeName?: string;
    folderCount?: number;
    proxyOrigin?: string;
    tracks?: Array<
      AndroidScannedTrack & {
        hasSidecarCover?: boolean;
        lyricsUri?: string;
        lyricsFileName?: string;
      }
    >;
  }>;
  rescanExternalFolderTree(options: { treeUri: string }): Promise<{
    cancelled?: boolean;
    error?: string;
    treeUri?: string;
    treeName?: string;
    folderCount?: number;
    proxyOrigin?: string;
    tracks?: Array<
      AndroidScannedTrack & {
        hasSidecarCover?: boolean;
        lyricsUri?: string;
        lyricsFileName?: string;
      }
    >;
  }>;
  apiRequest(options: {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; body: string }>;
  updatePlayback(options: NativePlaybackPayload): Promise<void>;
  setNativeEqualizer(options: NativeEqualizerPayload): Promise<void>;
  startNativeBackground(options: NativeBackgroundStartPayload): Promise<{ started?: boolean }>;
  stopNativeBackground(): Promise<Partial<NativeBackgroundState>>;
  getNativeBackgroundState(): Promise<Partial<NativeBackgroundState>>;
  keepAlive(): Promise<void>;
  isBatteryOptimizationIgnored(): Promise<{ ignored?: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<{ requested?: boolean; ignored?: boolean }>;
  getBackgroundSettingsStatus(): Promise<{
    batteryIgnored?: boolean;
    hasAutostartScreen?: boolean;
    manufacturer?: string;
  }>;
  openAutostartSettings(): Promise<{ opened?: boolean; screen?: string }>;
  consumePendingLaunchUrl(): Promise<{ url?: string }>;
  openDefaultLinksSettings(): Promise<{ opened?: boolean }>;
  shareMediaWithCard(options: {
    title: string;
    text: string;
    url?: string;
    imageBase64?: string;
    fileName?: string;
  }): Promise<{ shared?: boolean; withImage?: boolean; error?: string }>;
  stopPlayback(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NativeMediaActionEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appResume',
    listenerFunc: (event: NativeAppResumeEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appBackground',
    listenerFunc: (event: NativeAppBackgroundEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'incomingUrl',
    listenerFunc: (event: { url?: string }) => void
  ): Promise<PluginListenerHandle>;
}

const MelodicAudio = registerPlugin<MelodicAudioNativePlugin>('MelodicAudio');

export async function openYouTubeVideo(videoId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error('Invalid YouTube video ID');
  if (isAndroidApkRuntime()) {
    await MelodicAudio.openYouTube({ videoId });
  } else {
    const opened = window.open(`https://www.youtube.com/watch?v=${videoId}`, '_blank');
    if (!opened) throw new Error('YouTube window was blocked');
    opened.opener = null;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  const trimmed = String(url || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Unsupported URL scheme');
  }
  if (isAndroidApkRuntime()) {
    await MelodicAudio.openExternalUrl({ url: trimmed });
  }
}

export async function signInWithAndroidExternalBrowser(opts?: {
  includeYouTubeScope?: boolean;
  lang?: string;
}): Promise<{
  ok?: boolean;
  cancelled?: boolean;
  error?: string;
  accessToken?: string;
  idToken?: string;
  email?: string;
  name?: string;
  photoUrl?: string;
  hasYouTubeScope?: boolean;
}> {
  return MelodicAudio.signInWithGoogleExternal({
    includeYouTubeScope: Boolean(opts?.includeYouTubeScope),
    lang: opts?.lang || 'es',
  });
}

export async function readAndroidClipboardText(): Promise<string> {
  if (!isAndroidApkRuntime()) return '';
  try {
    const res = await MelodicAudio.readClipboardText();
    return String(res?.text || '');
  } catch {
    return '';
  }
}

export function isAndroidApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location?.search?.includes('melodic_apk_auth=1')) return false;
  try {
    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() === 'android') {
      return true;
    }
  } catch {
    // Ignore Capacitor detection fallback errors in plain browser
  }
  const { protocol, hostname, port } = window.location || {};
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if (hostname === 'localhost' && !port && protocol === 'https:') return true;
  return false;
}

export function normalizeOriginUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function hasCustomAndroidApiOrigin(): boolean {
  try {
    return Boolean(localStorage.getItem(API_ORIGIN_KEY)?.trim());
  } catch {
    return false;
  }
}

export function getAndroidApiOrigin(): string {
  try {
    const saved = localStorage.getItem(API_ORIGIN_KEY);
    if (saved) {
      const normalized = normalizeOriginUrl(saved);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  const envOrigin =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_ORIGIN
      ? normalizeOriginUrl(String(import.meta.env.VITE_API_ORIGIN))
      : '';
  return envOrigin || DEFAULT_APK_API_ORIGIN;
}

export function setAndroidApiOrigin(url: string): string {
  const normalized = normalizeOriginUrl(url);
  remoteApiBackoffUntil = 0;
  try {
    if (normalized) {
      localStorage.setItem(API_ORIGIN_KEY, normalized);
    } else {
      localStorage.removeItem(API_ORIGIN_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
  return getAndroidApiOrigin();
}

export function getCachedLocalProxyOrigin(): string {
  return cachedLoopbackOrigin;
}

export async function ensureLocalProxyOrigin(): Promise<string> {
  if (!isAndroidApkRuntime()) return '';
  if (cachedLoopbackOrigin) return cachedLoopbackOrigin;
  if (!loopbackOriginPromise) {
    loopbackOriginPromise = MelodicAudio.getLocalProxyOrigin()
      .then((res) => {
        const origin = String(res?.origin || '').trim().replace(/\/+$/, '');
        if (origin) cachedLoopbackOrigin = origin;
        return cachedLoopbackOrigin;
      })
      .catch(() => '')
      .finally(() => {
        loopbackOriginPromise = null;
      });
  }
  return loopbackOriginPromise;
}

export async function resolveAndroidMediaStoreUrl(uri: string): Promise<string | null> {
  if (!isAndroidApkRuntime() || !uri.startsWith('mediastore://')) return null;
  const mediaId = decodeURIComponent(uri.slice('mediastore://'.length)).trim();
  if (!mediaId) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  return `${origin}/local-media?id=${encodeURIComponent(mediaId)}`;
}

export function resolveBackendUrl(path: string): string {
  if (!path.startsWith('/api/')) return path;
  if (!isAndroidApkRuntime()) return path;
  if (cachedLoopbackOrigin && path.startsWith('/api/audio-proxy?')) {
    return `${cachedLoopbackOrigin}/proxy?${path.slice('/api/audio-proxy?'.length)}`;
  }
  return `${getAndroidApiOrigin()}${path}`;
}

export function hasConfiguredRemoteApiOrigin(): boolean {
  if (hasCustomAndroidApiOrigin()) return true;
  try {
    const envOrigin =
      typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_ORIGIN
        ? normalizeOriginUrl(String(import.meta.env.VITE_API_ORIGIN))
        : '';
    return Boolean(envOrigin && envOrigin !== DEFAULT_APK_API_ORIGIN);
  } catch {
    return false;
  }
}

export async function resolveProxyAudioUrl(rawAudioUrl: string): Promise<string> {
  if (!isAndroidApkRuntime()) {
    return `/api/audio-proxy?url=${encodeURIComponent(rawAudioUrl)}`;
  }
  const localOrigin = await ensureLocalProxyOrigin();
  if (localOrigin) {
    return `${localOrigin}/proxy?url=${encodeURIComponent(rawAudioUrl)}`;
  }
  return `${getAndroidApiOrigin()}/api/audio-proxy?url=${encodeURIComponent(rawAudioUrl)}`;
}

export async function checkAndroidAudioPermission(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.checkAudioPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function ensureAndroidAudioPermission(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.ensureAudioPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function scanAndroidDeviceAudio(opts?: {
  requestPermission?: boolean;
}): Promise<{ granted: boolean; tracks: Track[]; proxyOrigin: string }> {
  if (!isAndroidApkRuntime()) {
    return { granted: false, tracks: [], proxyOrigin: '' };
  }
  try {
    const res = await MelodicAudio.scanDeviceAudio({
      requestPermission: opts?.requestPermission ?? true,
    });
    const proxyOrigin = String(res?.proxyOrigin || '').trim().replace(/\/+$/, '');
    if (proxyOrigin) cachedLoopbackOrigin = proxyOrigin;
    const rawTracks = Array.isArray(res?.tracks) ? res.tracks : [];
    const tracks: Track[] = rawTracks.map((item) => ({
      id: item.id,
      title: item.title || item.fileName || 'Audio',
      artist: item.artist || 'Archivo local',
      album: item.album || item.folder || 'Music',
      folder: item.folder || 'Music',
      relativePath: item.relativePath || item.fileName || '',
      fileName: item.fileName || '',
      fileSize: item.fileSize || 0,
      year: item.year,
      platform: 'local',
      src: item.src || item.storageUri,
      storageUri: item.storageUri,
      mime: item.mime || 'audio/*',
      cover: item.cover || undefined,
      duration: Number(item.duration) || 0,
      addedAt: Date.now(),
    }));
    return {
      granted: Boolean(res?.granted),
      tracks,
      proxyOrigin,
    };
  } catch {
    return { granted: false, tracks: [], proxyOrigin: cachedLoopbackOrigin };
  }
}

export interface AndroidLocalMeta {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: string;
  composer?: string;
  trackNumber?: string;
  discNumber?: string;
  duration?: number;
  bitrate?: number;
  codec?: string;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  mimeType?: string;
  hasEmbeddedCover?: boolean;
  sidecarLyricsFile?: string;
  sidecarCoverFile?: string;
}

export interface AndroidLocalLyrics {
  raw: string;
  fileName?: string;
}

export async function fetchAndroidLocalMeta(
  mediaStoreId: number
): Promise<AndroidLocalMeta | null> {
  if (!isAndroidApkRuntime() || !Number.isFinite(mediaStoreId) || mediaStoreId < 0) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(`${origin}/local-meta?id=${encodeURIComponent(String(mediaStoreId))}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AndroidLocalMeta;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchAndroidLocalLyrics(
  mediaStoreId: number
): Promise<AndroidLocalLyrics | null> {
  if (!isAndroidApkRuntime() || !Number.isFinite(mediaStoreId) || mediaStoreId < 0) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(`${origin}/local-lyrics?id=${encodeURIComponent(String(mediaStoreId))}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const raw = (await res.text()).replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    const fileName = res.headers.get('X-Lyrics-File') || undefined;
    return { raw, fileName };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface AndroidSafTreeResult {
  cancelled: boolean;
  error?: string;
  treeUri: string;
  treeName: string;
  folderCount: number;
  proxyOrigin: string;
  tracks: Array<Track & { hasSidecarCover?: boolean; lyricsUri?: string; lyricsFileName?: string }>;
}

function mapSafResult(
  res: Awaited<ReturnType<MelodicAudioNativePlugin['pickExternalFolderTree']>>
): AndroidSafTreeResult {
  const proxyOrigin = String(res?.proxyOrigin || '').trim().replace(/\/+$/, '');
  if (proxyOrigin) cachedLoopbackOrigin = proxyOrigin;
  const rawTracks = Array.isArray(res?.tracks) ? res.tracks : [];
  const tracks = rawTracks.map((item) => ({
    id: item.id,
    title: item.title || item.fileName || 'Audio',
    artist: item.artist || 'Archivo externo',
    album: item.album || item.folder || 'Music',
    folder: item.folder || 'Music',
    relativePath: item.relativePath || item.fileName || '',
    fileName: item.fileName || '',
    fileSize: item.fileSize || 0,
    year: item.year,
    platform: 'local' as const,
    src: item.src || item.storageUri,
    storageUri: item.storageUri,
    mime: item.mime || 'audio/*',
    cover: item.cover || undefined,
    duration: Number(item.duration) || 0,
    addedAt: Date.now(),
    hasSidecarCover: Boolean(item.hasSidecarCover),
    lyricsUri: item.lyricsUri || undefined,
    lyricsFileName: item.lyricsFileName || undefined,
  }));
  return {
    cancelled: Boolean(res?.cancelled),
    error: res?.error,
    treeUri: String(res?.treeUri || ''),
    treeName: String(res?.treeName || 'Carpeta externa'),
    folderCount: Number(res?.folderCount) || 0,
    proxyOrigin,
    tracks,
  };
}

export async function pickAndroidExternalFolderTree(): Promise<AndroidSafTreeResult> {
  if (!isAndroidApkRuntime()) {
    return { cancelled: true, treeUri: '', treeName: '', folderCount: 0, proxyOrigin: '', tracks: [] };
  }
  try {
    const res = await MelodicAudio.pickExternalFolderTree();
    return mapSafResult(res);
  } catch (err) {
    return {
      cancelled: true,
      error: err instanceof Error ? err.message : 'Folder picker failed',
      treeUri: '',
      treeName: '',
      folderCount: 0,
      proxyOrigin: cachedLoopbackOrigin,
      tracks: [],
    };
  }
}

export async function rescanAndroidExternalFolderTree(
  treeUri: string
): Promise<AndroidSafTreeResult> {
  if (!isAndroidApkRuntime() || !treeUri) {
    return { cancelled: true, treeUri: '', treeName: '', folderCount: 0, proxyOrigin: '', tracks: [] };
  }
  try {
    const res = await MelodicAudio.rescanExternalFolderTree({ treeUri });
    return mapSafResult(res);
  } catch (err) {
    return {
      cancelled: true,
      error: err instanceof Error ? err.message : 'Folder rescan failed',
      treeUri,
      treeName: '',
      folderCount: 0,
      proxyOrigin: cachedLoopbackOrigin,
      tracks: [],
    };
  }
}

export async function fetchAndroidSafMeta(
  contentUri: string
): Promise<AndroidLocalMeta | null> {
  if (!isAndroidApkRuntime() || !contentUri.startsWith('content://')) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3600);
  try {
    const res = await fetch(`${origin}/saf-meta?uri=${encodeURIComponent(contentUri)}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AndroidLocalMeta;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchAndroidSafLyrics(
  lyricsContentUri: string,
  fileName?: string
): Promise<AndroidLocalLyrics | null> {
  if (!isAndroidApkRuntime() || !lyricsContentUri.startsWith('content://')) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3600);
  try {
    const res = await fetch(`${origin}/saf-lyrics?uri=${encodeURIComponent(lyricsContentUri)}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const raw = (await res.text()).replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    return { raw, fileName };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function requestNativeNotificationPermission(): void {
  if (notifPermissionRequested || !isAndroidApkRuntime()) return;
  notifPermissionRequested = true;
  try {
    void MelodicAudio.ensureNotificationPermission().catch(() => {});
  } catch {
    // Ignore when plugin is unavailable
  }
}

export function syncNativeBackgroundPlayback(payload: NativePlaybackPayload): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.updatePlayback(payload).catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export function syncNativeEqualizer(payload: NativeEqualizerPayload): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.setNativeEqualizer(payload).catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export async function startNativeBackgroundPlayback(
  payload: NativeBackgroundStartPayload
): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.startNativeBackground(payload);
    return Boolean(res?.started);
  } catch {
    return false;
  }
}

export async function reclaimNativeBackgroundPlayback(): Promise<NativeBackgroundState> {
  const empty: NativeBackgroundState = {
    active: false,
    playing: false,
    ended: false,
    position: 0,
    duration: 0,
    url: '',
    mediaStoreId: -1,
  };
  if (!isAndroidApkRuntime()) return empty;
  try {
    const res = await MelodicAudio.stopNativeBackground();
    return {
      active: Boolean(res?.active),
      playing: Boolean(res?.playing),
      ended: Boolean(res?.ended),
      position: Number.isFinite(Number(res?.position)) ? Math.max(0, Number(res?.position)) : 0,
      duration: Number.isFinite(Number(res?.duration)) ? Math.max(0, Number(res?.duration)) : 0,
      url: String(res?.url || ''),
      mediaStoreId: Number.isFinite(Number(res?.mediaStoreId)) ? Number(res?.mediaStoreId) : -1,
    };
  } catch {
    return empty;
  }
}

export async function getNativeBackgroundState(): Promise<NativeBackgroundState> {
  const empty: NativeBackgroundState = {
    active: false,
    playing: false,
    ended: false,
    position: 0,
    duration: 0,
    url: '',
    mediaStoreId: -1,
  };
  if (!isAndroidApkRuntime()) return empty;
  try {
    const res = await MelodicAudio.getNativeBackgroundState();
    return {
      active: Boolean(res?.active),
      playing: Boolean(res?.playing),
      ended: Boolean(res?.ended),
      position: Number.isFinite(Number(res?.position)) ? Math.max(0, Number(res?.position)) : 0,
      duration: Number.isFinite(Number(res?.duration)) ? Math.max(0, Number(res?.duration)) : 0,
      url: String(res?.url || ''),
      mediaStoreId: Number.isFinite(Number(res?.mediaStoreId)) ? Number(res?.mediaStoreId) : -1,
    };
  } catch {
    return empty;
  }
}

export function sendNativeKeepAlive(): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.keepAlive().catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export async function checkAndroidBatteryOptimizationIgnored(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return true;
  try {
    const res = await MelodicAudio.isBatteryOptimizationIgnored();
    return Boolean(res?.ignored);
  } catch {
    return false;
  }
}

export async function requestAndroidIgnoreBatteryOptimizations(): Promise<{
  requested: boolean;
  ignored: boolean;
}> {
  if (!isAndroidApkRuntime()) return { requested: false, ignored: true };
  try {
    const res = await MelodicAudio.requestIgnoreBatteryOptimizations();
    return {
      requested: Boolean(res?.requested),
      ignored: Boolean(res?.ignored),
    };
  } catch {
    return { requested: false, ignored: false };
  }
}

export async function getAndroidBackgroundSettingsStatus(): Promise<AndroidBackgroundSettingsStatus> {
  if (!isAndroidApkRuntime()) {
    return { batteryIgnored: true, hasAutostartScreen: false, manufacturer: '' };
  }
  try {
    const res = await MelodicAudio.getBackgroundSettingsStatus();
    return {
      batteryIgnored: Boolean(res?.batteryIgnored),
      hasAutostartScreen: Boolean(res?.hasAutostartScreen),
      manufacturer: String(res?.manufacturer || ''),
    };
  } catch {
    return { batteryIgnored: false, hasAutostartScreen: false, manufacturer: '' };
  }
}

export async function openAndroidAutostartSettings(): Promise<{
  opened: boolean;
  screen: 'autostart' | 'app_details' | 'none';
}> {
  if (!isAndroidApkRuntime()) return { opened: false, screen: 'none' };
  try {
    const res = await MelodicAudio.openAutostartSettings();
    const screen =
      res?.screen === 'autostart' || res?.screen === 'app_details' ? res.screen : 'none';
    return {
      opened: Boolean(res?.opened),
      screen,
    };
  } catch {
    return { opened: false, screen: 'none' };
  }
}

export function stopNativeBackgroundPlayback(): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.stopPlayback().catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export async function consumeAndroidLaunchUrl(): Promise<string> {
  if (!isAndroidApkRuntime()) return '';
  try {
    const res = await MelodicAudio.consumePendingLaunchUrl();
    return String(res?.url || '').trim();
  } catch {
    return '';
  }
}

export async function openAndroidDefaultLinksSettings(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.openDefaultLinksSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function shareNativeMediaWithCard(options: {
  title: string;
  text: string;
  url?: string;
  imageBase64?: string;
  fileName?: string;
}): Promise<{ shared: boolean; withImage?: boolean; error?: string }> {
  if (!isAndroidApkRuntime()) return { shared: false };
  try {
    const res = await MelodicAudio.shareMediaWithCard(options);
    return {
      shared: Boolean(res?.shared),
      withImage: Boolean(res?.withImage),
      error: res?.error,
    };
  } catch (err) {
    return { shared: false, error: err instanceof Error ? err.message : 'Share failed' };
  }
}

export function onAndroidIncomingUrl(listener: (url: string) => void): () => void {
  if (!isAndroidApkRuntime()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  const globalWindow = window as typeof window & {
    __melodicHandleIncomingUrl?: (url: string) => void;
  };
  const prevHandler = globalWindow.__melodicHandleIncomingUrl;
  globalWindow.__melodicHandleIncomingUrl = (rawUrl: string) => {
    const cleaned = String(rawUrl || '').trim();
    if (!cancelled && cleaned) listener(cleaned);
    if (prevHandler) prevHandler(rawUrl);
  };
  try {
    void MelodicAudio.addListener('incomingUrl', (ev) => {
      const cleaned = String(ev?.url || '').trim();
      if (!cancelled && cleaned) listener(cleaned);
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore on web
  }
  return () => {
    cancelled = true;
    if (globalWindow.__melodicHandleIncomingUrl !== prevHandler) {
      globalWindow.__melodicHandleIncomingUrl = prevHandler;
    }
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export function onNativeMediaAction(listener: (event: NativeMediaActionEvent) => void): () => void {
  if (!isAndroidApkRuntime()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  try {
    void MelodicAudio.addListener('mediaAction', (ev) => {
      if (!cancelled) listener(ev);
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore on web
  }
  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export function onNativeAppResume(listener: (event: NativeAppResumeEvent) => void): () => void {
  if (!isAndroidApkRuntime()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  try {
    void MelodicAudio.addListener('appResume', (ev) => {
      if (!cancelled) listener(ev);
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore on web
  }
  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export function onNativeAppBackground(
  listener: (event: NativeAppBackgroundEvent) => void
): () => void {
  if (!isAndroidApkRuntime()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  try {
    void MelodicAudio.addListener('appBackground', (ev) => {
      if (!cancelled) listener(ev);
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore on web
  }
  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };
}

function normalizeHeadersRecord(raw?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(raw)) {
    raw.forEach(([k, v]) => {
      out[k] = v;
    });
    return out;
  }
  Object.entries(raw).forEach(([k, v]) => {
    if (v !== undefined) out[k] = String(v);
  });
  return out;
}

async function callNativeApiFallback(
  pathWithQuery: string,
  init?: RequestInit
): Promise<Response | null> {
  try {
    if (init?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const method = (init?.method || 'GET').toUpperCase();
    const headers = normalizeHeadersRecord(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : '';
    const request = MelodicAudio.apiRequest({
      path: pathWithQuery,
      method,
      headers,
      body,
    });
    const signal = init?.signal;
    const res = signal
      ? await new Promise<Awaited<typeof request>>((resolve, reject) => {
          const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
          signal.addEventListener('abort', onAbort, { once: true });
          if (signal.aborted) onAbort();
          request.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
        })
      : await request;
    return new Response(res.body || '{}', {
      status: res.status || 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

export function initAndroidBridge(): void {
  if (typeof window === 'undefined' || bridgeInitialized) return;
  bridgeInitialized = true;

  const isApk = isAndroidApkRuntime();
  document.documentElement.dataset.runtime = isApk ? 'android-apk' : 'web';

  if (!isApk) return;

  void ensureLocalProxyOrigin();

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let apiPath = '';
    if (typeof input === 'string' && input.startsWith('/api/')) {
      apiPath = input;
    } else if (
      input instanceof URL &&
      input.origin === window.location.origin &&
      input.pathname.startsWith('/api/')
    ) {
      apiPath = `${input.pathname}${input.search}`;
    } else if (input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          apiPath = `${parsed.pathname}${parsed.search}`;
        }
      } catch {
        // Fallback to native fetch
      }
    }

    if (!apiPath) {
      return nativeFetch(input, init);
    }

    // Route binary streaming proxy through the local Android loopback server
    if (apiPath.startsWith('/api/audio-proxy')) {
      const localOrigin = cachedLoopbackOrigin || (await ensureLocalProxyOrigin());
      if (localOrigin && apiPath.startsWith('/api/audio-proxy?')) {
        return nativeFetch(`${localOrigin}/proxy?${apiPath.slice('/api/audio-proxy?'.length)}`, init);
      }
      return nativeFetch(resolveBackendUrl(apiPath), init);
    }

    // Only attempt remote server when the user explicitly configured a custom backend URL
    const useConfiguredRemote = hasConfiguredRemoteApiOrigin();
    if (useConfiguredRemote && Date.now() >= remoteApiBackoffUntil) {
      const targetUrl = `${getAndroidApiOrigin()}${apiPath}`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
      try {
        const mergedSignal = init?.signal || controller?.signal;
        const remoteResp = await nativeFetch(targetUrl, {
          ...(init || {}),
          signal: mergedSignal,
        });
        const contentType = remoteResp.headers.get('content-type') || '';
        if (remoteResp.ok && contentType.toLowerCase().includes('application/json')) {
          return remoteResp;
        }
        remoteApiBackoffUntil = Date.now() + 30_000;
      } catch {
        if (init?.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        remoteApiBackoffUntil = Date.now() + 30_000;
      } finally {
        if (timer) window.clearTimeout(timer);
      }
    }

    const nativeResp = await callNativeApiFallback(apiPath, init);
    if (nativeResp && nativeResp.status !== 404 && nativeResp.status < 500) {
      return nativeResp;
    }

    if (Date.now() >= remoteApiBackoffUntil) {
      const targetUrl = `${getAndroidApiOrigin()}${apiPath}`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 8000) : null;
      try {
        const mergedSignal = init?.signal || controller?.signal;
        const remoteResp = await nativeFetch(targetUrl, {
          ...(init || {}),
          signal: mergedSignal,
        });
        const contentType = remoteResp.headers.get('content-type') || '';
        if (remoteResp.ok && contentType.toLowerCase().includes('application/json')) {
          return remoteResp;
        }
      } catch {
        if (init?.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        remoteApiBackoffUntil = Date.now() + 15_000;
      } finally {
        if (timer) window.clearTimeout(timer);
      }
    }

    if (nativeResp) return nativeResp;

    return new Response(JSON.stringify({ tracks: [], url: null, cover: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
