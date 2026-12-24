import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Music,
  RefreshCw,
  Save,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { resolveLanguage } from '../../i18n';
import {
  checkAndroidAudioPermission,
  ensureAndroidAudioPermission,
  isAndroidApkRuntime,
} from '../../lib/androidBridge';
import {
  clearSavedStorageFolder,
  ensureJsonFileName,
  exportAllCachedTracks,
  exportSingleCachedTrack,
  formatStorageBytes,
  getCachedFilesBreakdown,
  getFolderPermissionState,
  getStorageQuotaEstimate,
  isPersistentStorageGranted,
  loadStorageFolderPrefs,
  pickAndSaveStorageFolder,
  requestFolderPermission,
  requestPersistentStorage,
  saveBackupToPickedDestination,
  saveStorageFolderPrefs,
  supportsDirectoryPicker,
  supportsFileShare,
  supportsSaveFilePicker,
  type BackupDestinationMode,
  type FolderPermissionState,
  type StorageFolderPrefs,
  type StorageFolderSlot,
} from '../../lib/folderStorage';
import type { Language } from '../../types';

interface StorageFoldersPanelProps {
  lang: Language;
  accentColor: string;
  onExportData: () => void;
  onBuildBackupData?: () => unknown;
  onTriggerRestoreBackup: () => void;
  onToast: (msg: string) => void;
}

function defaultBackupName(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `Melodic_Backup_${y}-${m}-${day}.json`;
}

export const StorageFoldersPanel: React.FC<StorageFoldersPanelProps> = ({
  lang,
  accentColor,
  onExportData,
  onBuildBackupData,
  onTriggerRestoreBackup,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const isApk = isAndroidApkRuntime();
  const canPickFolder = supportsDirectoryPicker();
  const canSaveAs = supportsSaveFilePicker();
  const canShareFile = supportsFileShare();

  const [prefs, setPrefs] = useState<StorageFolderPrefs>(() => loadStorageFolderPrefs());
  const [quota, setQuota] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [breakdown, setBreakdown] = useState<{
    count: number;
    totalBytes: number;
    items: Array<{ id: string; title: string; artist: string; fileName: string; size: number; mime: string }>;
  }>({ count: 0, totalBytes: 0, items: [] });
  const [loading, setLoading] = useState(true);
  const [showFiles, setShowFiles] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);

  // Storage & folder permissions
  const [androidAudioPerm, setAndroidAudioPerm] = useState<boolean | null>(isApk ? null : null);
  const [persistedStorage, setPersistedStorage] = useState<boolean | null>(null);
  const [cacheFolderPerm, setCacheFolderPerm] = useState<FolderPermissionState>('none');
  const [backupFolderPerm, setBackupFolderPerm] = useState<FolderPermissionState>('none');
  const [requestingPerm, setRequestingPerm] = useState(false);

  // Backup destination picker modal
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupFileName, setBackupFileName] = useState(() => defaultBackupName());
  const [savingBackup, setSavingBackup] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setPrefs(loadStorageFolderPrefs());
    const [est, info, pers, cacheP, backupP, androidP] = await Promise.all([
      getStorageQuotaEstimate(),
      getCachedFilesBreakdown(),
      isPersistentStorageGranted(),
      getFolderPermissionState('cache'),
      getFolderPermissionState('backup'),
      isApk ? checkAndroidAudioPermission() : Promise.resolve(null),
    ]);
    setQuota(est);
    setBreakdown(info);
    setPersistedStorage(pers);
    setCacheFolderPerm(cacheP);
    setBackupFolderPerm(backupP);
    setAndroidAudioPerm(androidP);
    setLoading(false);
  }, [isApk]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleGrantStoragePermissions = async () => {
    setRequestingPerm(true);
    try {
      const messages: string[] = [];

      if (isApk) {
        const ok = await ensureAndroidAudioPermission();
        setAndroidAudioPerm(ok);
        messages.push(
          ok
            ? es
              ? 'Almacenamiento y audio concedidos'
              : 'Storage & audio granted'
            : es
            ? 'Permiso denegado en Android'
            : 'Permission denied on Android'
        );
      }

      if (persistedStorage !== true) {
        const granted = await requestPersistentStorage();
        setPersistedStorage(granted);
        if (!isApk) {
          messages.push(
            granted
              ? es
                ? 'Almacenamiento persistente activado'
                : 'Persistent storage enabled'
              : es
              ? 'El navegador controla el espacio automáticamente'
              : 'Browser manages storage quota automatically'
          );
        }
      }

      if (cacheFolderPerm === 'prompt' || cacheFolderPerm === 'denied') {
        const next = await requestFolderPermission('cache');
        setCacheFolderPerm(next);
      }
      if (backupFolderPerm === 'prompt' || backupFolderPerm === 'denied') {
        const next = await requestFolderPermission('backup');
        setBackupFolderPerm(next);
      }

      onToast(
        messages[0] ||
          (es ? 'Permisos de almacenamiento comprobados' : 'Storage permissions checked')
      );
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleGrantFolderPerm = async (slot: StorageFolderSlot) => {
    const next = await requestFolderPermission(slot);
    if (slot === 'cache') setCacheFolderPerm(next);
    else setBackupFolderPerm(next);
    onToast(
      next === 'granted'
        ? es
          ? 'Acceso a la carpeta concedido'
          : 'Folder access granted'
        : es
        ? 'No se concedió acceso a la carpeta'
        : 'Folder access not granted'
    );
  };

  const handlePickFolder = async (slot: StorageFolderSlot) => {
    if (!canPickFolder) {
      onToast(
        es
          ? 'Tu navegador/WebView no permite fijar carpeta fija; usa "Elegir destino" al guardar la copia.'
          : 'Your browser/WebView does not support persistent folders; use "Choose destination" when saving a backup.'
      );
      return;
    }
    try {
      const picked = await pickAndSaveStorageFolder(slot);
      if (picked) {
        setPrefs(loadStorageFolderPrefs());
        if (slot === 'cache') setCacheFolderPerm('granted');
        else setBackupFolderPerm('granted');
        onToast(
          slot === 'cache'
            ? es
              ? `Carpeta de caché: ${picked.name}`
              : `Cache folder set: ${picked.name}`
            : es
            ? `Carpeta de backup: ${picked.name}`
            : `Backup folder set: ${picked.name}`
        );
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      onToast(
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo seleccionar la carpeta'
          : 'Could not select folder'
      );
    }
  };

  const handleClearFolder = async (slot: StorageFolderSlot) => {
    await clearSavedStorageFolder(slot);
    setPrefs(loadStorageFolderPrefs());
    if (slot === 'cache') setCacheFolderPerm('none');
    else setBackupFolderPerm('none');
    onToast(es ? 'Carpeta restablecida a Descargas' : 'Folder reset to Downloads');
  };

  const handleExportAll = async () => {
    if (!breakdown.count) {
      onToast(es ? 'No hay archivos en caché para exportar' : 'No cached files to export');
      return;
    }
    setExportingAll(true);
    try {
      const res = await exportAllCachedTracks();
      onToast(
        res.savedToFolder
          ? es
            ? `${res.exported} archivos guardados en "${res.location}"`
            : `${res.exported} files saved to "${res.location}"`
          : es
          ? `${res.exported} archivos enviados a Descargas`
          : `${res.exported} files sent to Downloads`
      );
    } finally {
      setExportingAll(false);
    }
  };

  const handleExportSingle = async (id: string) => {
    setExportingId(id);
    try {
      const res = await exportSingleCachedTrack(id);
      if (res.ok) {
        onToast(
          res.savedToFolder
            ? es
              ? `Guardado en "${res.location}/${res.fileName}"`
              : `Saved to "${res.location}/${res.fileName}"`
            : es
            ? `Descargado: ${res.fileName}`
            : `Downloaded: ${res.fileName}`
        );
      } else {
        onToast(es ? 'No se encontró el archivo en caché' : 'Cached file not found');
      }
    } finally {
      setExportingId(null);
    }
  };

  const handleSaveBackupWithMode = async (mode: BackupDestinationMode) => {
    if (!onBuildBackupData) {
      setBackupModalOpen(false);
      onExportData();
      window.setTimeout(() => setPrefs(loadStorageFolderPrefs()), 500);
      return;
    }
    setSavingBackup(true);
    try {
      const data = onBuildBackupData();
      const targetName = ensureJsonFileName(backupFileName || defaultBackupName());
      const res = await saveBackupToPickedDestination(data, targetName, mode);
      if (res.cancelled) return;
      if (!res.ok) {
        if (res.error === 'NO_FOLDER_ACCESS') {
          onToast(
            es
              ? 'Primero concede acceso o elige una carpeta de backup.'
              : 'Grant access or pick a backup folder first.'
          );
          return;
        }
        onToast(
          es
            ? `No se pudo guardar la copia: ${res.error || 'error'}`
            : `Could not save backup: ${res.error || 'error'}`
        );
        return;
      }
      setPrefs(loadStorageFolderPrefs());
      setBackupModalOpen(false);
      onToast(
        mode === 'share'
          ? es
            ? `Copia enviada: ${res.fileName}`
            : `Backup shared: ${res.fileName}`
          : res.savedToFolder
          ? es
            ? `Copia guardada en "${res.location}"`
            : `Backup saved to "${res.location}"`
          : es
          ? `Copia guardada en Descargas: ${res.fileName}`
          : `Backup saved to Downloads: ${res.fileName}`
      );
    } finally {
      setSavingBackup(false);
    }
  };

  const lastBackupText = prefs.lastBackupAt
    ? `${new Date(prefs.lastBackupAt).toLocaleString()} · ${prefs.lastBackupLocation || (es ? 'Descargas' : 'Downloads')}`
    : es
    ? 'Aún no has creado una copia de seguridad'
    : 'No backup created yet';

  const permGrantedOverall = isApk ? androidAudioPerm === true : persistedStorage === true;

  return (
    <div className="space-y-4">
      {/* Storage Permissions Card */}
      <div className="rounded-2xl bg-zinc-900/75 border border-white/10 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck
              className="w-5 h-5 shrink-0 mt-0.5"
              style={{ color: permGrantedOverall ? '#34d399' : accentColor }}
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">
                {es ? 'Permisos de almacenamiento' : 'Storage permissions'}
              </p>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                {isApk
                  ? androidAudioPerm
                    ? es
                      ? 'Permiso de audio y almacenamiento concedido en Android.'
                      : 'Audio and storage permission granted on Android.'
                    : es
                    ? 'Concede acceso para leer tu música local y gestionar carpetas en el dispositivo.'
                    : 'Grant access to read local music and manage folders on the device.'
                  : persistedStorage
                  ? es
                    ? 'Almacenamiento persistente activo para proteger tu biblioteca, playlists y caché.'
                    : 'Persistent storage enabled to protect your library, playlists, and cache.'
                  : es
                  ? 'Activa el almacenamiento persistente para evitar que el navegador borre tus datos y concede acceso a las carpetas que elijas.'
                  : 'Enable persistent storage to prevent data eviction and grant access to folders you choose.'}
              </p>
            </div>
          </div>
          {permGrantedOverall && (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={requestingPerm}
            onClick={() => void handleGrantStoragePermissions()}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 disabled:opacity-60"
            style={{ backgroundColor: permGrantedOverall ? '#34d399' : accentColor }}
          >
            {requestingPerm ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>
              {isApk
                ? androidAudioPerm
                  ? es
                    ? 'Permiso concedido'
                    : 'Permission granted'
                  : es
                  ? 'Conceder permisos'
                  : 'Grant permissions'
                : persistedStorage
                ? es
                  ? 'Almacenamiento protegido'
                  : 'Storage protected'
                : es
                ? 'Conceder almacenamiento persistente'
                : 'Grant persistent storage'}
            </span>
          </button>

          {prefs.backupFolderName && backupFolderPerm !== 'granted' && backupFolderPerm !== 'none' && (
            <button
              type="button"
              onClick={() => void handleGrantFolderPerm('backup')}
              className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{es ? 'Re-autorizar carpeta backup' : 'Re-authorize backup folder'}</span>
            </button>
          )}

          {prefs.cacheFolderName && cacheFolderPerm !== 'granted' && cacheFolderPerm !== 'none' && (
            <button
              type="button"
              onClick={() => void handleGrantFolderPerm('cache')}
              className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{es ? 'Re-autorizar carpeta caché' : 'Re-authorize cache folder'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Real storage summary */}
      <div className="rounded-2xl bg-zinc-900/75 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-5 h-5 shrink-0" style={{ color: accentColor }} />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {es ? 'Dónde se guardan tus archivos' : 'Where your files are stored'}
              </p>
              <p className="text-xs text-zinc-400">
                {loading
                  ? es
                    ? 'Calculando tamaño…'
                    : 'Calculating size…'
                  : `${breakdown.count} ${es ? 'pistas en caché' : 'cached tracks'} · ${formatStorageBytes(
                      breakdown.totalBytes
                    )}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300 shrink-0"
            aria-label={es ? 'Actualizar' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="rounded-xl bg-zinc-950/70 border border-white/[0.06] p-3 text-xs text-zinc-300 space-y-1.5 leading-relaxed">
          <p>
            <span className="font-semibold text-white">{es ? 'Caché interna:' : 'Internal cache:'}</span>{' '}
            {isApk
              ? es
                ? 'Almacenamiento privado de la app Melodic (IndexedDB: melodic_db). Los archivos exportados van a tu carpeta elegida o a Descargas del móvil.'
                : 'Melodic app private storage (IndexedDB: melodic_db). Exported files go to your chosen folder or Downloads.'
              : es
              ? 'Base de datos privada del navegador (IndexedDB: melodic_db). No aparece como archivos sueltos en el explorador salvo que elijas una carpeta o los exportes.'
              : 'Private browser database (IndexedDB: melodic_db). Choose a folder or export to see them in your file manager.'}
          </p>
          {quota && quota.quotaBytes > 0 && (
            <p className="text-zinc-400 font-mono-tabular">
              {es ? 'Uso total de la app:' : 'Total app usage:'}{' '}
              {formatStorageBytes(quota.usageBytes)} / {formatStorageBytes(quota.quotaBytes)}
            </p>
          )}
        </div>
      </div>

      {/* Cache Download Folder */}
      <div className="rounded-2xl bg-zinc-900/75 border border-white/10 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">
              {es ? 'Carpeta de descargas en caché' : 'Offline cache folder'}
            </p>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {prefs.cacheFolderName
                ? `${es ? 'Carpeta elegida:' : 'Selected folder:'} ${prefs.cacheFolderName}`
                : canPickFolder
                ? es
                  ? 'Predeterminado: Descargas (al exportar)'
                  : 'Default: Downloads (when exporting)'
                : es
                ? 'Descargas del dispositivo (al exportar)'
                : 'Device Downloads folder (when exporting)'}
            </p>
          </div>
          {prefs.cacheFolderName && (
            <button
              type="button"
              onClick={() => void handleClearFolder('cache')}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-rose-400 shrink-0"
              aria-label={es ? 'Quitar carpeta' : 'Clear folder'}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handlePickFolder('cache')}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
            style={{ backgroundColor: accentColor }}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>
              {prefs.cacheFolderName
                ? es
                  ? 'Cambiar carpeta'
                  : 'Change folder'
                : es
                ? 'Elegir carpeta'
                : 'Choose folder'}
            </span>
          </button>

          <button
            type="button"
            disabled={exportingAll || breakdown.count === 0}
            onClick={() => void handleExportAll()}
            className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            {exportingAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {es
                ? `Exportar caché (${breakdown.count})`
                : `Export cache (${breakdown.count})`}
            </span>
          </button>
        </div>

        {prefs.cacheFolderName && (
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06]">
            <span className="text-xs text-zinc-300">
              {es
                ? 'Guardar copia automática en esta carpeta al descargar'
                : 'Auto-copy new offline downloads to this folder'}
            </span>
            <button
              type="button"
              onClick={() => {
                const next = saveStorageFolderPrefs({
                  autoSaveCacheToFolder: !prefs.autoSaveCacheToFolder,
                });
                setPrefs(next);
              }}
              className={`settings-toggle w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                prefs.autoSaveCacheToFolder ? '' : 'bg-zinc-700'
              }`}
              style={prefs.autoSaveCacheToFolder ? { backgroundColor: accentColor } : undefined}
              role="switch"
              aria-checked={prefs.autoSaveCacheToFolder}
              aria-label={es ? 'Auto-guardar en carpeta' : 'Auto-save to folder'}
            >
              <div
                className={`settings-toggle-thumb w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  prefs.autoSaveCacheToFolder ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* List of cached files */}
        {breakdown.count > 0 && (
          <div className="pt-1 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setShowFiles((v) => !v)}
              className="w-full py-1.5 flex items-center justify-between text-xs font-semibold text-zinc-200 hover:text-white"
            >
              <span>
                {es
                  ? `Ver archivos en caché (${breakdown.count})`
                  : `View cached files (${breakdown.count})`}
              </span>
              {showFiles ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showFiles && (
              <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {breakdown.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-zinc-950/70 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Music className="w-4 h-4 text-zinc-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{item.fileName}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {item.artist} · {formatStorageBytes(item.size)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={exportingId === item.id}
                      onClick={() => void handleExportSingle(item.id)}
                      className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white shrink-0 inline-flex items-center gap-1 disabled:opacity-50"
                      title={es ? 'Guardar archivo en carpeta' : 'Save file to folder'}
                    >
                      {exportingId === item.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      <span>{es ? 'Guardar' : 'Save'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Backup Folder & Destination Picker */}
      <div className="rounded-2xl bg-zinc-900/75 border border-white/10 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">
              {es ? 'Destino de copia de seguridad (backup)' : 'Backup destination'}
            </p>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {prefs.backupFolderName
                ? `${es ? 'Carpeta fija:' : 'Saved folder:'} ${prefs.backupFolderName}`
                : canSaveAs
                ? es
                  ? 'Elige dónde guardarla en cada backup (o fija una carpeta)'
                  : 'Choose location on each backup (or set a default folder)'
                : es
                ? 'Usa "Elegir destino" para enviarla a Archivos, Drive o Descargas'
                : 'Use "Choose destination" to save via Files, Drive, or Downloads'}
            </p>
          </div>
          {prefs.backupFolderName && (
            <button
              type="button"
              onClick={() => void handleClearFolder('backup')}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-rose-400 shrink-0"
              aria-label={es ? 'Quitar carpeta' : 'Clear folder'}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-[11px] text-zinc-400">
          {es ? 'Último backup:' : 'Last backup:'} {lastBackupText}
        </p>

        <div className="flex flex-wrap gap-2">
          {canPickFolder && (
            <button
              type="button"
              onClick={() => void handlePickFolder('backup')}
              className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>
                {prefs.backupFolderName
                  ? es
                    ? 'Cambiar carpeta'
                    : 'Change folder'
                  : es
                  ? 'Fijar carpeta'
                  : 'Set folder'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setBackupFileName(defaultBackupName());
              setBackupModalOpen(true);
            }}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
            style={{ backgroundColor: accentColor }}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{es ? 'Elegir destino y guardar' : 'Choose destination & save'}</span>
          </button>

          <button
            type="button"
            onClick={onTriggerRestoreBackup}
            className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{es ? 'Restaurar' : 'Restore'}</span>
          </button>
        </div>
      </div>

      {/* Backup Destination Chooser Modal */}
      {backupModalOpen && (
        <div
          className="fixed inset-0 z-[99] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => !savingBackup && setBackupModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">
                  {es ? 'Destino de la copia de seguridad' : 'Backup destination'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {es
                    ? 'Ponle nombre y elige dónde quieres guardarla.'
                    : 'Name your file and choose where to save it.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBackupModalOpen(false)}
                disabled={savingBackup}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">
                {es ? 'Nombre del archivo' : 'File name'}
              </label>
              <input
                type="text"
                value={backupFileName}
                onChange={(e) => setBackupFileName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-950 border border-white/15 text-xs text-white focus:outline-none focus:border-white/35"
                placeholder="Melodic_Backup.json"
              />
            </div>

            <div className="space-y-2">
              {canSaveAs && (
                <button
                  type="button"
                  disabled={savingBackup}
                  onClick={() => void handleSaveBackupWithMode('save_as')}
                  className="w-full px-3.5 py-3 rounded-2xl text-left flex items-center gap-3 text-zinc-950 font-semibold text-xs transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: accentColor }}
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-bold">
                      {es ? 'Elegir carpeta exacta (Guardar como…)' : 'Pick exact folder (Save As…)'}
                    </p>
                    <p className="text-[11px] text-black/75">
                      {es ? 'Abre el explorador del sistema' : 'Opens the system file picker'}
                    </p>
                  </div>
                </button>
              )}

              {prefs.backupFolderName && (
                <button
                  type="button"
                  disabled={savingBackup}
                  onClick={() => void handleSaveBackupWithMode('folder')}
                  className="w-full px-3.5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-left flex items-center gap-3 text-white text-xs transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {es ? `Guardar en "${prefs.backupFolderName}"` : `Save to "${prefs.backupFolderName}"`}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {es ? 'Usa tu carpeta fijada' : 'Uses your pinned folder'}
                    </p>
                  </div>
                </button>
              )}

              {canShareFile && (
                <button
                  type="button"
                  disabled={savingBackup}
                  onClick={() => void handleSaveBackupWithMode('share')}
                  className="w-full px-3.5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-left flex items-center gap-3 text-white text-xs transition-colors disabled:opacity-50"
                >
                  <Share2 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <div className="min-w-0">
                    <p className="font-bold">
                      {es ? 'Archivos / Drive / Compartir' : 'Files / Drive / Share'}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {es
                        ? 'Elige app o carpeta con el menú del móvil'
                        : 'Pick any app or folder with your device sheet'}
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                disabled={savingBackup}
                onClick={() => void handleSaveBackupWithMode('download')}
                className={`w-full px-3.5 py-3 rounded-2xl text-left flex items-center gap-3 text-xs transition-colors disabled:opacity-50 ${
                  !canSaveAs && !prefs.backupFolderName && !canShareFile
                    ? 'text-zinc-950 font-semibold'
                    : 'bg-white/[0.06] hover:bg-white/10 text-zinc-200'
                }`}
                style={
                  !canSaveAs && !prefs.backupFolderName && !canShareFile
                    ? { backgroundColor: accentColor }
                    : undefined
                }
              >
                <Download className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">
                    {es ? 'Guardar en Descargas' : 'Save to Downloads'}
                  </p>
                  <p
                    className={`text-[11px] ${
                      !canSaveAs && !prefs.backupFolderName && !canShareFile
                        ? 'text-black/75'
                        : 'text-zinc-400'
                    }`}
                  >
                    {es ? 'Descarga directa con ese nombre' : 'Direct download with that name'}
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
