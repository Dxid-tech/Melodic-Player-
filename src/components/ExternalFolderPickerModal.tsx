import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  ListTree,
  Loader2,
  Minus,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import {
  pickAndroidExternalFolderTree,
  scanAndroidDeviceAudio,
} from '../lib/androidBridge';
import type { Track } from '../types';

export interface StagedLocalFileEntry {
  file: File;
  relativePath: string;
  folderId?: string;
  rootFolderName?: string;
  fileHandle?: FileSystemFileHandle;
}

export type ExternalSafTrack = Track & {
  hasSidecarCover?: boolean;
  lyricsUri?: string;
  lyricsFileName?: string;
};

type SortMode = 'name-asc' | 'name-desc' | 'count-desc';
type ViewMode = 'tree' | 'grid';
type ActiveSource = 'none' | 'staged' | 'saf' | 'mediastore';

interface ExternalFolderPickerModalProps {
  open: boolean;
  es: boolean;
  accentColor: string;
  isAndroidApk: boolean;
  stagedEntries: StagedLocalFileEntry[];
  stagedFolderMeta?: { folderId?: string; name?: string; handle?: FileSystemDirectoryHandle } | null;
  onClearStaged: () => void;
  onPickExternalFolder: () => void;
  onPickExternalFiles: () => void;
  onImportStagedEntries: (
    entries: StagedLocalFileEntry[],
    folderMeta?: { folderId?: string; name?: string; handle?: FileSystemDirectoryHandle } | null
  ) => void;
  onImportMediaStoreTracks: (tracks: ExternalSafTrack[], safMeta?: { treeUri: string; treeName: string }) => void;
  onClose: () => void;
}

interface FolderNode {
  key: string;
  name: string;
  pathSegments: string[];
  depth: number;
  children: FolderNode[];
  childMap: Map<string, FolderNode>;
  ownAudioCount: number;
  totalAudioCount: number;
  ownCoverCount: number;
  totalCoverCount: number;
  ownLyricsCount: number;
  totalLyricsCount: number;
  ownTrackIds: string[];
  allTrackIds: string[];
  ownStagedIndices: number[];
  allStagedIndices: number[];
  ownCompanionIndices: number[];
}

const AUDIO_EXT_RX =
  /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka|mp2|m4b|mp4|3gp|amr|ape|wv)$/i;
const IMAGE_EXT_RX = /\.(jpe?g|png|webp|gif|bmp)$/i;
const LYRICS_EXT_RX = /\.(lrc|vtt|srt|txt)$/i;

function isAudioEntry(file: File): boolean {
  if (file.type?.startsWith('audio/')) return true;
  return AUDIO_EXT_RX.test(file.name || '');
}

function isImageEntry(file: File): boolean {
  if (file.type?.startsWith('image/')) return true;
  return IMAGE_EXT_RX.test(file.name || '');
}

function isLyricsEntry(file: File): boolean {
  return LYRICS_EXT_RX.test(file.name || '');
}

function getDirSegmentsFromPath(relativePath?: string, fallbackFolder?: string): string[] {
  const clean = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length > 1) {
    parts.pop();
    return parts;
  }
  if (fallbackFolder) {
    const fParts = String(fallbackFolder)
      .replace(/\\/g, '/')
      .split('/')
      .filter(Boolean);
    if (fParts.length) return fParts;
  }
  return ['Music'];
}

function createNode(key: string, name: string, pathSegments: string[], depth: number): FolderNode {
  return {
    key,
    name,
    pathSegments,
    depth,
    children: [],
    childMap: new Map(),
    ownAudioCount: 0,
    totalAudioCount: 0,
    ownCoverCount: 0,
    totalCoverCount: 0,
    ownLyricsCount: 0,
    totalLyricsCount: 0,
    ownTrackIds: [],
    allTrackIds: [],
    ownStagedIndices: [],
    allStagedIndices: [],
    ownCompanionIndices: [],
  };
}

function sortFolderList(nodes: FolderNode[], mode: SortMode): FolderNode[] {
  return [...nodes].sort((a, b) => {
    if (mode === 'count-desc' && b.totalAudioCount !== a.totalAudioCount) {
      return b.totalAudioCount - a.totalAudioCount;
    }
    const cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    return mode === 'name-desc' ? -cmp : cmp;
  });
}

function finalizeNode(node: FolderNode): void {
  node.children = Array.from(node.childMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
  node.totalAudioCount = node.ownAudioCount;
  node.totalCoverCount = node.ownCoverCount;
  node.totalLyricsCount = node.ownLyricsCount;
  node.allTrackIds = [...node.ownTrackIds];
  node.allStagedIndices = [...node.ownStagedIndices];
  for (const child of node.children) {
    finalizeNode(child);
    node.totalAudioCount += child.totalAudioCount;
    node.totalCoverCount += child.totalCoverCount;
    node.totalLyricsCount += child.totalLyricsCount;
    node.allTrackIds.push(...child.allTrackIds);
    node.allStagedIndices.push(...child.allStagedIndices);
  }
}

function collectAllExpandableKeys(nodes: FolderNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children.length > 0) {
      out.push(n.key);
      collectAllExpandableKeys(n.children, out);
    }
  }
  return out;
}

function countAllNodes(nodes: FolderNode[]): number {
  let count = 0;
  for (const n of nodes) {
    count += 1 + countAllNodes(n.children);
  }
  return count;
}

function filterTreeByQuery(nodes: FolderNode[], query: string, mode: SortMode): FolderNode[] {
  if (!query) {
    return sortFolderList(nodes, mode).map((n) => ({
      ...n,
      children: filterTreeByQuery(n.children, '', mode),
    }));
  }
  const out: FolderNode[] = [];
  for (const n of sortFolderList(nodes, mode)) {
    const selfMatch = n.name.toLowerCase().includes(query) || n.key.toLowerCase().includes(query);
    const matchingChildren = filterTreeByQuery(n.children, query, mode);
    if (selfMatch || matchingChildren.length > 0) {
      out.push({
        ...n,
        children:
          selfMatch && matchingChildren.length === 0
            ? filterTreeByQuery(n.children, '', mode)
            : matchingChildren,
      });
    }
  }
  return out;
}

function collectDirectAudioKeys(node: FolderNode, out: string[]): void {
  if (node.ownAudioCount > 0) out.push(node.key);
  for (const c of node.children) collectDirectAudioKeys(c, out);
}

function getFolderCheckState(
  node: FolderNode,
  selectedKeys: Set<string>
): 'checked' | 'indeterminate' | 'unchecked' {
  const leafKeys: string[] = [];
  collectDirectAudioKeys(node, leafKeys);
  if (leafKeys.length === 0) {
    return selectedKeys.has(node.key) ? 'checked' : 'unchecked';
  }
  let count = 0;
  for (const k of leafKeys) {
    if (selectedKeys.has(k)) count++;
  }
  if (count === 0) return 'unchecked';
  if (count === leafKeys.length) return 'checked';
  return 'indeterminate';
}

export const ExternalFolderPickerModal: React.FC<ExternalFolderPickerModalProps> = ({
  open,
  es,
  accentColor,
  isAndroidApk,
  stagedEntries,
  stagedFolderMeta,
  onClearStaged,
  onPickExternalFolder,
  onPickExternalFiles,
  onImportStagedEntries,
  onImportMediaStoreTracks,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [safTracks, setSafTracks] = useState<ExternalSafTrack[]>([]);
  const [safMeta, setSafMeta] = useState<{ treeUri: string; treeName: string } | null>(null);
  const [msTracks, setMsTracks] = useState<ExternalSafTrack[]>([]);
  const [explicitMsMode, setExplicitMsMode] = useState(false);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortMode, setSortMode] = useState<SortMode>('name-asc');
  const [gridPath, setGridPath] = useState<string[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [selectedFolderKeys, setSelectedFolderKeys] = useState<Set<string>>(() => new Set());
  const lastModeRef = useRef<ActiveSource>('none');

  const sourceMode: ActiveSource =
    stagedEntries.length > 0
      ? 'staged'
      : safTracks.length > 0
      ? 'saf'
      : explicitMsMode && msTracks.length > 0
      ? 'mediastore'
      : 'none';

  const activeTracksList: ExternalSafTrack[] = sourceMode === 'saf' ? safTracks : msTracks;

  const handlePickNativeExternalFolder = useCallback(async () => {
    if (!isAndroidApk) {
      onPickExternalFolder();
      return;
    }
    setErrorMsg('');
    setLoading(true);
    setLoadingLabel(
      es
        ? 'Abriendo selector externo y leyendo todas las subcarpetas…'
        : 'Opening external picker and scanning all subfolders…'
    );
    try {
      const res = await pickAndroidExternalFolderTree();
      if (res.cancelled) {
        if (res.error) setErrorMsg(res.error);
        return;
      }
      if (!res.tracks.length) {
        setErrorMsg(
          res.error ||
            (es
              ? 'No se encontraron archivos de audio dentro de esa carpeta externa.'
              : 'No audio files were found inside that external folder.')
        );
        return;
      }
      onClearStaged();
      setExplicitMsMode(false);
      setSafMeta({ treeUri: res.treeUri, treeName: res.treeName });
      setSafTracks(res.tracks);
      lastModeRef.current = 'none';
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : es
          ? 'No se pudo leer la carpeta externa.'
          : 'Could not read external folder.'
      );
    } finally {
      setLoading(false);
      setLoadingLabel('');
    }
  }, [isAndroidApk, onPickExternalFolder, onClearStaged, es]);

  const handleLoadPhoneMediaStore = useCallback(async () => {
    if (!isAndroidApk) return;
    setErrorMsg('');
    setLoading(true);
    setLoadingLabel(es ? 'Leyendo música del teléfono…' : 'Reading device music…');
    try {
      const res = await scanAndroidDeviceAudio({ requestPermission: true });
      if (!res.granted) {
        setErrorMsg(
          es
            ? 'Permiso de audio requerido para leer la música del teléfono.'
            : 'Audio permission required to scan device music.'
        );
        return;
      }
      onClearStaged();
      setSafTracks([]);
      setSafMeta(null);
      setMsTracks(res.tracks || []);
      setExplicitMsMode(true);
      lastModeRef.current = 'none';
    } catch {
      setErrorMsg(
        es ? 'Error al escanear el almacenamiento del teléfono.' : 'Failed to scan device storage.'
      );
    } finally {
      setLoading(false);
      setLoadingLabel('');
    }
  }, [isAndroidApk, onClearStaged, es]);

  const rootNodes = useMemo<FolderNode[]>(() => {
    const virtualRoot = createNode('', '', [], -1);

    const ensurePath = (segments: string[]): FolderNode => {
      let cur = virtualRoot;
      const acc: string[] = [];
      segments.forEach((seg, idx) => {
        acc.push(seg);
        let child = cur.childMap.get(seg);
        if (!child) {
          child = createNode(acc.join('/'), seg, [...acc], idx);
          cur.childMap.set(seg, child);
        }
        cur = child;
      });
      return cur;
    };

    if (sourceMode === 'staged') {
      stagedEntries.forEach((entry, idx) => {
        const segs = getDirSegmentsFromPath(entry.relativePath, entry.rootFolderName);
        const node = ensurePath(segs);
        if (isAudioEntry(entry.file)) {
          node.ownAudioCount++;
          node.ownStagedIndices.push(idx);
        } else if (isImageEntry(entry.file)) {
          node.ownCoverCount++;
          node.ownCompanionIndices.push(idx);
        } else if (isLyricsEntry(entry.file)) {
          node.ownLyricsCount++;
          node.ownCompanionIndices.push(idx);
        }
      });
    } else if (sourceMode === 'saf' || sourceMode === 'mediastore') {
      activeTracksList.forEach((tr) => {
        const segs = getDirSegmentsFromPath(tr.relativePath, tr.folder);
        const node = ensurePath(segs);
        node.ownAudioCount++;
        node.ownTrackIds.push(tr.id);
        if (tr.hasSidecarCover || (tr.cover && !tr.cover.startsWith('data:image/svg'))) {
          node.ownCoverCount++;
        }
        if (tr.lyricsUri) {
          node.ownLyricsCount++;
        }
      });
    }

    finalizeNode(virtualRoot);
    return virtualRoot.children;
  }, [sourceMode, stagedEntries, activeTracksList]);

  const totalFolderCount = useMemo(() => countAllNodes(rootNodes), [rootNodes]);

  const allDirectAudioKeys = useMemo(() => {
    const keys: string[] = [];
    for (const n of rootNodes) collectDirectAudioKeys(n, keys);
    return keys;
  }, [rootNodes]);

  const expandableKeys = useMemo(() => collectAllExpandableKeys(rootNodes, []), [rootNodes]);

  const nodeByKey = useMemo(() => {
    const map = new Map<string, FolderNode>();
    const walk = (nodes: FolderNode[]) => {
      for (const n of nodes) {
        map.set(n.key, n);
        walk(n.children);
      }
    };
    walk(rootNodes);
    return map;
  }, [rootNodes]);

  // Pre-select ALL folders & subfolders for one-tap bulk import; start collapsed at root
  useEffect(() => {
    if (!open) {
      lastModeRef.current = 'none';
      return;
    }
    if (sourceMode !== 'none' && allDirectAudioKeys.length > 0 && lastModeRef.current !== sourceMode) {
      lastModeRef.current = sourceMode;
      setSelectedFolderKeys(new Set(allDirectAudioKeys));
      setGridPath([]);
      setExpandedKeys(new Set());
    }
  }, [open, sourceMode, allDirectAudioKeys]);

  const sortedTreeNodes = useMemo(
    () => filterTreeByQuery(rootNodes, query.trim().toLowerCase(), sortMode),
    [rootNodes, query, sortMode]
  );

  const currentGridFolder = useMemo<FolderNode | null>(() => {
    if (!gridPath.length) return null;
    let list = rootNodes;
    let hit: FolderNode | null = null;
    for (const seg of gridPath) {
      const next = list.find((n) => n.name === seg);
      if (!next) return null;
      hit = next;
      list = next.children;
    }
    return hit;
  }, [rootNodes, gridPath]);

  const visibleGridNodes = useMemo<FolderNode[]>(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const flat: FolderNode[] = [];
      const walk = (nodes: FolderNode[]) => {
        for (const n of nodes) {
          if (n.name.toLowerCase().includes(q) || n.key.toLowerCase().includes(q)) {
            flat.push(n);
          }
          walk(n.children);
        }
      };
      walk(rootNodes);
      return sortFolderList(flat, sortMode);
    }
    const base = currentGridFolder ? currentGridFolder.children : rootNodes;
    return sortFolderList(base, sortMode);
  }, [currentGridFolder, rootNodes, query, sortMode]);

  const selectedSummary = useMemo(() => {
    let folders = 0;
    let tracks = 0;
    let covers = 0;
    let lyrics = 0;
    for (const key of selectedFolderKeys) {
      const node = nodeByKey.get(key);
      if (!node || node.ownAudioCount === 0) continue;
      folders++;
      tracks += node.ownAudioCount;
      covers += node.ownCoverCount;
      lyrics += node.ownLyricsCount;
    }
    return { folders, tracks, covers, lyrics };
  }, [selectedFolderKeys, nodeByKey]);

  const totalAudioTracksAll = useMemo(
    () => rootNodes.reduce((sum, n) => sum + n.totalAudioCount, 0),
    [rootNodes]
  );

  const allSelected =
    allDirectAudioKeys.length > 0 &&
    allDirectAudioKeys.every((k) => selectedFolderKeys.has(k));

  const anyExpanded = expandedKeys.size > 0;

  const toggleAllFolders = () => {
    if (allSelected) setSelectedFolderKeys(new Set());
    else setSelectedFolderKeys(new Set(allDirectAudioKeys));
  };

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const collapseAll = () => {
    setExpandedKeys(new Set());
    setGridPath([]);
  };

  const expandAll = () => {
    setExpandedKeys(new Set(expandableKeys));
  };

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'name-asc' ? 'name-desc' : prev === 'name-desc' ? 'count-desc' : 'name-asc'
    );
  };

  const sortLabel =
    sortMode === 'name-asc' ? 'A–Z' : sortMode === 'name-desc' ? 'Z–A' : es ? 'Más' : 'Top';

  const toggleNodeSelection = (node: FolderNode) => {
    const leafKeys: string[] = [];
    collectDirectAudioKeys(node, leafKeys);
    if (!leafKeys.length) return;
    const state = getFolderCheckState(node, selectedFolderKeys);
    setSelectedFolderKeys((prev) => {
      const next = new Set(prev);
      if (state === 'checked') leafKeys.forEach((k) => next.delete(k));
      else leafKeys.forEach((k) => next.add(k));
      return next;
    });
  };

  const handleConfirmImport = () => {
    if (sourceMode === 'staged') {
      const chosenIndices = new Set<number>();
      for (const key of selectedFolderKeys) {
        const node = nodeByKey.get(key);
        if (!node) continue;
        node.ownStagedIndices.forEach((idx) => chosenIndices.add(idx));
        node.ownCompanionIndices.forEach((idx) => chosenIndices.add(idx));
      }
      stagedEntries.forEach((entry, idx) => {
        if ((isImageEntry(entry.file) || isLyricsEntry(entry.file)) && !chosenIndices.has(idx)) {
          const segs = getDirSegmentsFromPath(entry.relativePath, entry.rootFolderName);
          if (segs.length === 1 && selectedFolderKeys.size > 0) {
            chosenIndices.add(idx);
          }
        }
      });
      const chosenEntries = Array.from(chosenIndices)
        .sort((a, b) => a - b)
        .map((idx) => stagedEntries[idx]);
      if (!chosenEntries.length) return;
      onClose();
      onImportStagedEntries(chosenEntries, stagedFolderMeta);
      return;
    }

    const chosenTrackIds = new Set<string>();
    for (const key of selectedFolderKeys) {
      const node = nodeByKey.get(key);
      if (!node) continue;
      node.ownTrackIds.forEach((id) => chosenTrackIds.add(id));
    }
    const chosenTracks = activeTracksList.filter((tr) => chosenTrackIds.has(tr.id));
    if (!chosenTracks.length) return;
    onClose();
    onImportMediaStoreTracks(chosenTracks, sourceMode === 'saf' && safMeta ? safMeta : undefined);
  };

  const renderTreeNode = (node: FolderNode): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedKeys.has(node.key) || query.trim().length > 0;
    const checkState = getFolderCheckState(node, selectedFolderKeys);
    const padLeft = 8 + Math.min(node.depth, 5) * 16;

    return (
      <div key={node.key}>
        <div
          className="flex items-center gap-1.5 pr-2.5 py-2 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.09] transition select-none"
          style={{ paddingLeft: `${padLeft}px` }}
        >
          <button
            type="button"
            onClick={() => (hasChildren ? toggleExpand(node.key) : toggleNodeSelection(node))}
            aria-label={hasChildren ? (es ? 'Expandir carpeta' : 'Toggle folder') : node.name}
            className="w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0"
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )
            ) : (
              <span className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleNodeSelection(node)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition"
              style={
                checkState === 'checked' || checkState === 'indeterminate'
                  ? { backgroundColor: accentColor, borderColor: accentColor }
                  : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.28)' }
              }
            >
              {checkState === 'checked' ? (
                <Check className="w-3.5 h-3.5 text-black stroke-[3]" />
              ) : checkState === 'indeterminate' ? (
                <Minus className="w-3.5 h-3.5 text-black stroke-[3]" />
              ) : null}
            </span>

            {hasChildren && isExpanded ? (
              <FolderOpen className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
            ) : (
              <Folder className="w-4 h-4 shrink-0 text-zinc-400" />
            )}

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">{node.name}</p>
              {hasChildren && !isExpanded && (
                <p className="text-[10px] text-zinc-500 truncate">
                  {node.children.length} {es ? 'subcarpetas' : 'subfolders'}
                </p>
              )}
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {node.totalCoverCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-1 py-0.5">
                <ImageIcon className="w-2.5 h-2.5" />
                {node.totalCoverCount}
              </span>
            )}
            {node.totalLyricsCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-md px-1 py-0.5">
                <FileText className="w-2.5 h-2.5" />
                {node.totalLyricsCount}
              </span>
            )}
            <span className="font-mono-tabular text-[11px] text-zinc-300 bg-white/[0.06] rounded-md px-1.5 py-0.5 min-w-[26px] text-center">
              {node.totalAudioCount}
            </span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="border-l border-white/[0.07] ml-5">
            {node.children.map((child) => renderTreeNode(child))}
          </div>
        )}
      </div>
    );
  };

  if (!open || typeof document === 'undefined') return null;

  const headerSubtitle =
    sourceMode === 'staged' && stagedFolderMeta?.name
      ? `${stagedFolderMeta.name} · ${totalFolderCount} ${es ? 'carpetas' : 'folders'}`
      : sourceMode === 'saf' && safMeta?.treeName
      ? `${safMeta.treeName} · ${totalFolderCount} ${es ? 'carpetas' : 'folders'} · ${totalAudioTracksAll} ${es ? 'temas' : 'tracks'}`
      : sourceMode === 'mediastore'
      ? es
        ? `Teléfono (MediaStore) · ${totalFolderCount} carpetas · ${totalAudioTracksAll} temas`
        : `Phone (MediaStore) · ${totalFolderCount} folders · ${totalAudioTracksAll} tracks`
      : es
      ? 'Carpetas externas, Murglar, SD o escritorio'
      : 'External folders, Murglar, SD or desktop';

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-white/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">
              {es ? 'Carpetas externas' : 'External folders'}
            </h2>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{headerSubtitle}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {sourceMode !== 'none' && (
              <div className="inline-flex rounded-xl bg-white/[0.06] p-0.5 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title={es ? 'Vista cuadrícula' : 'Grid view'}
                  className={`w-8 h-7 rounded-lg flex items-center justify-center transition ${
                    viewMode === 'grid' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('tree')}
                  title={es ? 'Vista árbol' : 'Tree view'}
                  className={`w-8 h-7 rounded-lg flex items-center justify-center transition ${
                    viewMode === 'tree' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={es ? 'Cerrar' : 'Close'}
              className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toolbar (only once folders are loaded) */}
        {sourceMode !== 'none' && !loading && (
          <div className="px-3.5 py-2.5 space-y-2 border-b border-white/[0.06] bg-zinc-900/50">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={es ? 'Buscar artista o subcarpeta…' : 'Search artist or subfolder…'}
                  className="w-full h-9 pl-8.5 pr-8 rounded-xl bg-black/50 border border-white/10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={cycleSort}
                title={es ? 'Ordenar carpetas' : 'Sort folders'}
                className="h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-200 shrink-0"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
                <span>{sortLabel}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleAllFolders}
                  disabled={allDirectAudioKeys.length === 0}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-xs font-semibold text-white disabled:opacity-40 transition"
                >
                  <span
                    className="w-4 h-4 rounded flex items-center justify-center border"
                    style={
                      allSelected
                        ? { backgroundColor: accentColor, borderColor: accentColor }
                        : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.3)' }
                    }
                  >
                    {allSelected && <Check className="w-3 h-3 text-black stroke-[3]" />}
                  </span>
                  <span>{allSelected ? (es ? 'Ninguna' : 'None') : es ? 'Todas' : 'All'}</span>
                </button>

                {(expandableKeys.length > 0 || gridPath.length > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      viewMode === 'grid'
                        ? collapseAll()
                        : anyExpanded
                        ? collapseAll()
                        : expandAll()
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition"
                  >
                    {viewMode === 'grid' || anyExpanded ? (
                      <>
                        <ChevronsDownUp className="w-3.5 h-3.5 text-zinc-300" />
                        <span>{es ? 'Contraer todo' : 'Collapse all'}</span>
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-300" />
                        <span>{es ? 'Expandir todo' : 'Expand all'}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <span className="text-[11px] text-zinc-400 font-mono-tabular truncate">
                {selectedSummary.folders} {es ? 'carp.' : 'dir'} · {selectedSummary.tracks}{' '}
                {es ? 'temas' : 'tracks'}
                {selectedSummary.covers > 0 ? ` · ${selectedSummary.covers} img` : ''}
                {selectedSummary.lyrics > 0 ? ` · ${selectedSummary.lyrics} lrc` : ''}
              </span>
            </div>

            {viewMode === 'grid' && rootNodes.length > 0 && !query.trim() && (
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[11px] no-scrollbar">
                <button
                  type="button"
                  onClick={() => setGridPath([])}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg shrink-0 transition ${
                    gridPath.length === 0
                      ? 'bg-white/15 text-white font-semibold'
                      : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                  }`}
                >
                  <Home className="w-3 h-3" />
                  <span>{es ? 'Raíz' : 'Root'}</span>
                </button>
                {gridPath.map((seg, i) => {
                  const isLast = i === gridPath.length - 1;
                  return (
                    <React.Fragment key={`${i}_${seg}`}>
                      <ChevronRight className="w-3 h-3 text-zinc-600 shrink-0" />
                      <button
                        type="button"
                        onClick={() => setGridPath(gridPath.slice(0, i + 1))}
                        className={`px-2 py-1 rounded-lg shrink-0 max-w-[140px] truncate transition ${
                          isLast
                            ? 'bg-white/15 text-white font-semibold'
                            : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {seg}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-2.5 py-2 min-h-[250px]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center px-6">
              <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
              <p className="text-sm font-medium text-white">
                {loadingLabel || (es ? 'Escaneando subcarpetas…' : 'Scanning subfolders…')}
              </p>
              <p className="text-xs text-zinc-500">
                {es
                  ? 'Recorriendo todas las carpetas, portadas y letras externas'
                  : 'Collecting all subfolders, covers and sidecar lyrics'}
              </p>
            </div>
          ) : sourceMode === 'none' ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-center px-5">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center border border-white/10"
                style={{ backgroundColor: `${accentColor}18` }}
              >
                <FolderPlus className="w-7 h-7" style={{ color: accentColor }} />
              </div>
              <div className="space-y-1 max-w-sm">
                <p className="text-base font-bold text-white">
                  {es ? 'Elegir carpeta raíz externa' : 'Pick external root folder'}
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {isAndroidApk
                    ? es
                      ? 'Se abrirá el selector externo (ej. Vkontakte / Murglar, SD o nube). Selecciona la carpeta madre y pulsa «Usar esta carpeta» para traer todas sus subcarpetas, carátulas y letras en un solo paso.'
                      : 'Opens the external document tree picker (e.g. Vkontakte / Murglar, SD card, cloud). Pick the parent folder and tap "Use this folder" to import all subfolders, covers and lyrics at once.'
                    : es
                    ? 'Selecciona la carpeta externa desde tu escritorio o navegador para cargar todas sus subcarpetas, carátulas y letras (.lrc / .txt) de forma masiva.'
                    : 'Pick the external folder from your desktop or browser to load all its subfolders, covers and lyrics (.lrc / .txt) in bulk.'}
                </p>
              </div>

              {errorMsg && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 max-w-sm break-words">
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handlePickNativeExternalFolder()}
                className="mt-1 inline-flex items-center justify-center gap-2 px-5 h-11 rounded-2xl text-sm font-bold text-black transition active:scale-[0.99] w-full max-w-xs"
                style={{ backgroundColor: accentColor }}
              >
                <FolderPlus className="w-4 h-4" />
                {es ? 'Elegir carpeta externa' : 'Choose external folder'}
              </button>

              <div className="flex flex-wrap items-center justify-center gap-2 w-full max-w-xs">
                <button
                  type="button"
                  onClick={onPickExternalFiles}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 h-9 rounded-xl text-xs font-medium text-zinc-200 bg-white/[0.07] hover:bg-white/[0.12]"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  {es ? 'Archivos sueltos' : 'Single files'}
                </button>
                {isAndroidApk && (
                  <button
                    type="button"
                    onClick={() => void handleLoadPhoneMediaStore()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 h-9 rounded-xl text-xs font-medium text-zinc-300 bg-white/[0.05] hover:bg-white/[0.1]"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {es ? 'Del teléfono' : 'From phone'}
                  </button>
                )}
              </div>
            </div>
          ) : (viewMode === 'tree' ? sortedTreeNodes : visibleGridNodes).length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-center px-6">
              <FolderOpen className="w-10 h-10 text-zinc-600" />
              <p className="text-sm font-semibold text-white">
                {es ? 'Sin carpetas coincidentes' : 'No matching folders'}
              </p>
              <p className="text-xs text-zinc-400">
                {es ? 'Prueba con otro nombre de artista o carpeta.' : 'Try another artist or folder name.'}
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-2 p-0.5">
              {visibleGridNodes.map((node) => {
                const hasChildren = node.children.length > 0;
                const checkState = getFolderCheckState(node, selectedFolderKeys);
                const isSelected = checkState !== 'unchecked';
                return (
                  <div
                    key={node.key}
                    className={`rounded-xl border transition overflow-hidden flex items-center gap-2 px-2.5 py-2.5 ${
                      isSelected
                        ? 'bg-zinc-900 border-white/25'
                        : 'bg-zinc-900/50 border-white/[0.08]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleNodeSelection(node)}
                      aria-label={node.name}
                      className="w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition"
                      style={
                        isSelected
                          ? { backgroundColor: accentColor, borderColor: accentColor }
                          : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.28)' }
                      }
                    >
                      {checkState === 'checked' ? (
                        <Check className="w-3.5 h-3.5 text-black stroke-[3]" />
                      ) : checkState === 'indeterminate' ? (
                        <Minus className="w-3.5 h-3.5 text-black stroke-[3]" />
                      ) : null}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hasChildren) {
                          setQuery('');
                          setGridPath(node.pathSegments);
                        } else {
                          toggleNodeSelection(node);
                        }
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <Folder
                        className="w-4 h-4 shrink-0"
                        style={hasChildren ? { color: accentColor } : { color: '#a1a1aa' }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">{node.name}</p>
                        <p className="text-[10px] text-zinc-500 truncate font-mono-tabular">
                          {node.totalAudioCount}
                          {hasChildren ? ` · ${node.children.length} ${es ? 'sub.' : 'sub'}` : ''}
                          {node.totalLyricsCount > 0 ? ` · ${node.totalLyricsCount} lrc` : ''}
                        </p>
                      </div>
                      {hasChildren && <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-0.5">{sortedTreeNodes.map((n) => renderTreeNode(n))}</div>
          )}
        </div>

        {/* Footer Actions (when folders are loaded) */}
        {sourceMode !== 'none' && (
          <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-zinc-900/70 space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handlePickNativeExternalFolder()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 transition"
              >
                <FolderPlus className="w-3.5 h-3.5" style={{ color: accentColor }} />
                {es ? 'Otra carpeta externa' : 'Other external folder'}
              </button>
              <button
                type="button"
                onClick={onPickExternalFiles}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 transition"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-zinc-300" />
                {es ? 'Añadir archivos' : 'Add files'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={selectedSummary.tracks === 0}
              className="w-full h-11 rounded-2xl text-sm font-bold text-black disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-[0.99]"
              style={{ backgroundColor: accentColor }}
            >
              {allSelected && totalAudioTracksAll > 0
                ? es
                  ? `Importar todo en segundo plano (${selectedSummary.tracks})`
                  : `Bulk import all in background (${selectedSummary.tracks})`
                : es
                ? `Importar en segundo plano (${selectedSummary.tracks})`
                : `Import in background (${selectedSummary.tracks})`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
