import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  ChevronRight,
  ChevronsDownUp,
  Folder,
  FolderOpen,
  Home,
  LayoutGrid,
  List,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { CollectionDetailTarget } from './CollectionDetailView';
import type { Track } from '../types';

interface FolderTreeProps {
  tracks: Track[];
  es: boolean;
  accentColor: string;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onRemoveTracks: (tracks: Track[]) => void;
}

interface Node {
  name: string;
  path: string[];
  children: Map<string, Node>;
  own: Track[];
  total: Track[];
}

const newNode = (name: string, path: string[]): Node => ({
  name,
  path,
  children: new Map(),
  own: [],
  total: [],
});

function dirSegments(t: Track): string[] {
  const rel = String(t.relativePath || '').replace(/\\/g, '/');
  const parts = rel.split('/').filter(Boolean);
  parts.pop(); // file name
  if (parts.length) return parts;
  return t.folder ? [t.folder] : [];
}

export const FolderTree: React.FC<FolderTreeProps> = ({
  tracks,
  es,
  accentColor,
  onOpenCollection,
  onRemoveTracks,
}) => {
  const [path, setPath] = useState<string[]>([]);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [sortMode, setSortMode] = useState<'name-asc' | 'name-desc' | 'count-desc'>('name-asc');

  const root = useMemo(() => {
    const r = newNode('', []);
    for (const t of tracks) {
      if (t.platform !== 'local') continue;
      let node = r;
      node.total.push(t);
      for (const seg of dirSegments(t)) {
        let child = node.children.get(seg);
        if (!child) {
          child = newNode(seg, [...node.path, seg]);
          node.children.set(seg, child);
        }
        node = child;
        node.total.push(t);
      }
      node.own.push(t);
    }
    return r;
  }, [tracks]);

  if (!root.total.length) return null;

  let current = root;
  for (const seg of path) {
    const next = current.children.get(seg);
    if (!next) break;
    current = next;
  }

  const children = [...current.children.values()].sort((a, b) => {
    if (sortMode === 'count-desc' && b.total.length !== a.total.length) {
      return b.total.length - a.total.length;
    }
    const cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    return sortMode === 'name-desc' ? -cmp : cmp;
  });

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'name-asc' ? 'name-desc' : prev === 'name-desc' ? 'count-desc' : 'name-asc'
    );
  };

  const sortLabel =
    sortMode === 'name-asc' ? 'A–Z' : sortMode === 'name-desc' ? 'Z–A' : es ? 'Más' : 'Top';

  const allSelected =
    children.length > 0 && children.every((c) => selectedKeys.has(c.path.join('/')));

  const selectedTracks = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const c of children) {
      if (!selectedKeys.has(c.path.join('/'))) continue;
      for (const t of c.total) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
      }
    }
    return out;
  }, [children, selectedKeys]);

  const toggleSelect = (key: string) => {
    setConfirmBulk(false);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setConfirmBulk(false);
    if (allSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(children.map((c) => c.path.join('/'))));
    }
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelectedKeys(new Set());
    setConfirmBulk(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-white">
          {es ? 'Carpetas indexadas' : 'Indexed folders'}
        </h3>
        {children.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {path.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPath([]);
                  setConfirmKey(null);
                  exitSelect();
                }}
                className="min-h-[32px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
                <span>{es ? 'Contraer' : 'Collapse'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={cycleSort}
              title={es ? 'Ordenar' : 'Sort'}
              className="min-h-[32px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
            >
              <ArrowUpDown className="w-3 h-3" />
              <span>{sortLabel}</span>
            </button>
            <div className="inline-flex rounded-full bg-white/10 border border-white/10 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={es ? 'Vista cuadrícula' : 'Grid view'}
                className={`w-7 h-7 rounded-full flex items-center justify-center ${
                  viewMode === 'grid' ? 'bg-white/20 text-white' : 'text-zinc-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label={es ? 'Vista lista' : 'List view'}
                className={`w-7 h-7 rounded-full flex items-center justify-center ${
                  viewMode === 'list' ? 'bg-white/20 text-white' : 'text-zinc-400'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
            {selectMode ? (
              <>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                >
                  {allSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  <span>{allSelected ? (es ? 'Desmarcar' : 'Clear') : es ? 'Marcar todas' : 'Select all'}</span>
                </button>
                <button
                  type="button"
                  onClick={exitSelect}
                  className="min-w-[32px] min-h-[32px] rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
                  aria-label={es ? 'Cancelar selección' : 'Cancel selection'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setSelectMode(true)}
                className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{es ? 'Seleccionar' : 'Select'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {selectMode && selectedTracks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5">
          <span className="text-xs font-semibold text-rose-200">
            {es
              ? `${selectedKeys.size} carpetas · ${selectedTracks.length} canciones marcadas`
              : `${selectedKeys.size} folders · ${selectedTracks.length} songs selected`}
          </span>
          {confirmBulk ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onRemoveTracks(selectedTracks);
                  exitSelect();
                }}
                className="min-h-[32px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
              >
                {es ? 'Sí, eliminar' : 'Yes, delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulk(false)}
                className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
              >
                {es ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmBulk(true)}
              className="min-h-[32px] px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{es ? `Eliminar (${selectedTracks.length})` : `Delete (${selectedTracks.length})`}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 text-xs text-zinc-400">
        <button
          type="button"
          onClick={() => {
            setPath([]);
            setConfirmKey(null);
            exitSelect();
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 text-zinc-100"
        >
          <Home className="w-3 h-3" />
          {es ? 'Raíz' : 'Root'}
        </button>
        {path.map((seg, i) => (
          <React.Fragment key={`${i}_${seg}`}>
            <ChevronRight className="w-3 h-3" />
            <button
              type="button"
              onClick={() => {
                setPath(path.slice(0, i + 1));
                setConfirmKey(null);
                exitSelect();
              }}
              className="px-2 py-1 rounded-full bg-white/10 text-zinc-100 max-w-[40vw] truncate"
            >
              {seg}
            </button>
          </React.Fragment>
        ))}
      </div>

      <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
        {children.map((child) => {
          const key = child.path.join('/');
          const checked = selectedKeys.has(key);
          const isConfirming = confirmKey === key;

          if (viewMode === 'grid') {
            return (
              <div
                key={key}
                className={`rounded-xl border px-3 py-2.5 flex items-center gap-2 transition-colors ${
                  checked
                    ? 'bg-rose-500/12 border-rose-500/40'
                    : 'bg-zinc-900/75 border-white/10 hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (selectMode) {
                      toggleSelect(key);
                    } else if (child.children.size > 0) {
                      setPath(child.path);
                    } else {
                      onOpenCollection({ kind: 'folder', title: child.name, tracks: child.total });
                    }
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  {selectMode ? (
                    <span className="shrink-0 text-rose-400">
                      {checked ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4 text-zinc-500" />
                      )}
                    </span>
                  ) : (
                    <Folder
                      className="w-5 h-5 shrink-0"
                      style={{
                        color: child.children.size > 0 ? accentColor : '#a1a1aa',
                        fill: child.children.size > 0 ? `${accentColor}33` : 'rgba(161,161,170,0.25)',
                      }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">{child.name}</p>
                    <p className="text-[10px] text-zinc-400 truncate font-mono-tabular">
                      {child.total.length}
                      {child.children.size > 0 ? ` · ${child.children.size} sub.` : ''}
                    </p>
                  </div>
                </button>
              </div>
            );
          }

          return (
            <div
              key={key}
              className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-2.5 transition-colors ${
                checked
                  ? 'bg-rose-500/10 border-rose-500/40'
                  : 'bg-zinc-900/75 border-white/10'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (selectMode) toggleSelect(key);
                  else setPath(child.path);
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                {selectMode ? (
                  <span className="shrink-0 text-rose-400">
                    {checked ? (
                      <CheckSquare className="w-5 h-5" />
                    ) : (
                      <Square className="w-5 h-5 text-zinc-500" />
                    )}
                  </span>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <Folder className="w-5 h-5 text-white fill-white/80" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{child.name}</p>
                  <p className="text-xs text-zinc-400 truncate">
                    {child.total.length} {es ? 'pistas' : 'tracks'}
                    {child.children.size > 0 &&
                      ` · ${child.children.size} ${es ? 'subcarpetas' : 'subfolders'}`}
                  </p>
                </div>
              </button>

              {!selectMode && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCollection({ kind: 'folder', title: child.name, tracks: child.total })
                    }
                    className="min-h-[34px] px-3 rounded-full text-[11px] font-semibold text-zinc-950 shrink-0"
                    style={{ backgroundColor: accentColor }}
                  >
                    {es ? 'Abrir' : 'Open'}
                  </button>
                  {isConfirming ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveTracks(child.total);
                          setConfirmKey(null);
                          setPath((p) => (p.join('/').startsWith(key) ? p.slice(0, child.path.length - 1) : p));
                        }}
                        className="min-h-[32px] px-2.5 rounded-full bg-rose-500 text-[11px] font-bold text-white"
                      >
                        {es ? 'Eliminar' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmKey(null)}
                        className="min-w-[30px] min-h-[30px] rounded-full bg-white/10 text-zinc-300 flex items-center justify-center"
                        aria-label="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={es ? 'Eliminar carpeta de la biblioteca' : 'Remove folder from library'}
                      onClick={() => setConfirmKey(key)}
                      className="min-w-[34px] min-h-[34px] rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-2">

        {current.own.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onOpenCollection({
                kind: 'folder',
                title: current.name || (es ? 'Biblioteca' : 'Library'),
                tracks: current.own,
              })
            }
            className="w-full rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3 flex items-center gap-3 text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Pistas en esta carpeta' : 'Tracks in this folder'}
              </p>
              <p className="text-xs text-zinc-400">
                {current.own.length} {es ? 'pistas' : 'tracks'}
              </p>
            </div>
          </button>
        )}
      </div>
    </div>
  );
};
