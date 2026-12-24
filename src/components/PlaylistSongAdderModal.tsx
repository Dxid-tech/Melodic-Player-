import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ListMusic, Plus, Search, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { formatTime } from '../lib/importers';
import { searchMusicDirectClient } from '../lib/directResolver';
import { resolveLanguage } from '../i18n';
import type { Language, Playlist, Track } from '../types';

interface PlaylistSongAdderModalProps {
  isOpen: boolean;
  lang: Language;
  accentColor: string;
  playlists: Playlist[];
  allTracks: Track[];
  initialPlaylistId?: string | null;
  onClose: () => void;
  onAddTrackToPlaylist: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onCreatePlaylist?: (name: string) => Playlist | void;
}

export const PlaylistSongAdderModal: React.FC<PlaylistSongAdderModalProps> = ({
  isOpen,
  lang,
  accentColor,
  playlists,
  allTracks,
  initialPlaylistId = null,
  onClose,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onCreatePlaylist,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(initialPlaylistId);
  const [playlistQuery, setPlaylistQuery] = useState('');
  const [songQuery, setSongQuery] = useState('');
  const [remoteMatches, setRemoteMatches] = useState<Track[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedPlaylistId(initialPlaylistId || null);
    setPlaylistQuery('');
    setSongQuery('');
    setRemoteMatches([]);
  }, [isOpen, initialPlaylistId]);

  useEffect(() => {
    if (!isOpen || !selectedPlaylistId) return;
    const q = songQuery.trim();
    if (q.length < 2) {
      setRemoteMatches([]);
      setSearchingRemote(false);
      return;
    }
    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(() => {
      void searchMusicDirectClient(q)
        .then((res) => {
          if (!cancelled) setRemoteMatches(Array.isArray(res) ? res.slice(0, 30) : []);
        })
        .catch(() => {
          if (!cancelled) setRemoteMatches([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingRemote(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, selectedPlaylistId, songQuery]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  const filteredPlaylists = useMemo(() => {
    const q = playlistQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.desc || '').toLowerCase().includes(q)
    );
  }, [playlists, playlistQuery]);

  const playlistTrackIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activePlaylist) return ids;
    for (const t of activePlaylist.tracks) {
      ids.add(t.id);
      if (t.youtubeId) ids.add(`yt:${t.youtubeId}`);
    }
    return ids;
  }, [activePlaylist]);

  const filteredTracks = useMemo(() => {
    const q = songQuery.trim().toLowerCase();
    const local = !q
      ? allTracks
      : allTracks.filter((t) => {
          const title = (t.title || '').toLowerCase();
          const artist = (t.artist || '').toLowerCase();
          const album = (t.album || '').toLowerCase();
          const genre = (t.genre || '').toLowerCase();
          return (
            title.includes(q) ||
            artist.includes(q) ||
            album.includes(q) ||
            genre.includes(q)
          );
        });

    const seen = new Set(local.map((t) => t.youtubeId || t.id));
    const merged = [...local];
    for (const rt of remoteMatches) {
      const k = rt.youtubeId || rt.id;
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(rt);
      }
    }
    return merged.slice(0, 80);
  }, [allTracks, remoteMatches, songQuery]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[98] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-3xl bg-[#121215] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0"
              style={{ color: accentColor }}
            >
              <ListMusic className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {activePlaylist
                  ? activePlaylist.name
                  : es
                  ? 'Buscar playlist para añadirle canciones'
                  : 'Find playlist to add songs'}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {activePlaylist
                  ? es
                    ? `${activePlaylist.tracks.length} canciones · Busca qué quieres añadirle`
                    : `${activePlaylist.tracks.length} tracks · Search songs to add`
                  : es
                  ? 'Elige o busca una playlist primero'
                  : 'Search or pick a playlist first'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
            aria-label={es ? 'Cerrar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Search & Choose Playlist */}
        {!activePlaylist ? (
          <div className="p-4 flex-1 flex flex-col min-h-0 space-y-3">
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={playlistQuery}
                onChange={(e) => setPlaylistQuery(e.target.value)}
                placeholder={es ? 'Buscar playlist por nombre…' : 'Search playlist by name…'}
                className="w-full h-11 pl-10 pr-9 rounded-2xl bg-zinc-900 border border-white/10 focus:border-white/30 focus:outline-none text-sm text-white placeholder:text-zinc-500"
                autoFocus
              />
              {playlistQuery && (
                <button
                  type="button"
                  onClick={() => setPlaylistQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {onCreatePlaylist && playlistQuery.trim() && (
              <button
                type="button"
                onClick={() => {
                  const created = onCreatePlaylist(playlistQuery.trim());
                  if (created && typeof created === 'object' && 'id' in created) {
                    setSelectedPlaylistId(created.id);
                    setPlaylistQuery('');
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center gap-2 shrink-0"
              >
                <Plus className="w-4 h-4" style={{ color: accentColor }} />
                <span className="truncate">
                  {es
                    ? `Crear playlist "${playlistQuery.trim()}" y añadirle canciones`
                    : `Create playlist "${playlistQuery.trim()}" & add songs`}
                </span>
              </button>
            )}

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {filteredPlaylists.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  {es ? 'No se encontraron playlists' : 'No playlists found'}
                </div>
              ) : (
                filteredPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900/75 hover:bg-zinc-800 border border-white/[0.06] text-left transition-colors"
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-950 border border-white/10 shrink-0 flex items-center justify-center">
                      {pl.tracks[0] ? (
                        <CoverArt track={pl.tracks[0]} alt={pl.name} className="w-full h-full" rounded="rounded-xl" />
                      ) : (
                        <ListMusic className="w-5 h-5 text-zinc-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                      <p className="text-xs text-zinc-400 font-mono-tabular truncate">
                        {pl.tracks.length} {es ? 'canciones' : 'tracks'}
                      </p>
                    </div>
                    <span
                      className="px-3 py-1.5 rounded-full text-xs font-semibold text-black shrink-0"
                      style={{ backgroundColor: accentColor }}
                    >
                      {es ? 'Elegir' : 'Select'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Step 2: Search Songs to Add to Selected Playlist */
          <div className="p-4 flex-1 flex flex-col min-h-0 space-y-3">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/[0.05] border border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                  <CoverArt
                    track={activePlaylist.tracks[0]}
                    alt={activePlaylist.name}
                    className="w-full h-full"
                    rounded="rounded-lg"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{activePlaylist.name}</p>
                  <p className="text-[11px] text-zinc-400 font-mono-tabular">
                    {activePlaylist.tracks.length} {es ? 'canciones' : 'tracks'}
                  </p>
                </div>
              </div>

              {playlists.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(null)}
                  className="px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white shrink-0"
                >
                  {es ? 'Cambiar playlist' : 'Change playlist'}
                </button>
              )}
            </div>

            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
                placeholder={
                  es
                    ? 'Buscar canción, artista o álbum para añadir…'
                    : 'Search song, artist, or album to add…'
                }
                className="w-full h-11 pl-10 pr-9 rounded-2xl bg-zinc-900 border border-white/10 focus:border-white/30 focus:outline-none text-sm text-white placeholder:text-zinc-500"
                autoFocus
              />
              {songQuery && (
                <button
                  type="button"
                  onClick={() => setSongQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {searchingRemote && (
              <p className="text-[11px] text-zinc-400 px-1 shrink-0">
                {es ? 'Buscando más canciones…' : 'Searching more songs…'}
              </p>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] rounded-2xl bg-zinc-950/60 border border-white/[0.06]">
              {filteredTracks.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  {es ? 'Sin canciones coincidentes' : 'No matching songs'}
                </div>
              ) : (
                filteredTracks.map((tr) => {
                  const alreadyIn =
                    playlistTrackIds.has(tr.id) ||
                    (tr.youtubeId ? playlistTrackIds.has(`yt:${tr.youtubeId}`) : false);
                  return (
                    <div
                      key={`${tr.id}_${tr.youtubeId || ''}`}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/[0.03]"
                    >
                      <CoverArt
                        track={tr}
                        alt={tr.title}
                        className="w-11 h-11 shrink-0"
                        rounded="rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">{tr.title}</p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {tr.artist || 'Unknown'}
                          {tr.duration > 0 ? ` · ${formatTime(tr.duration)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (alreadyIn && onRemoveTrackFromPlaylist) {
                            onRemoveTrackFromPlaylist(activePlaylist.id, tr.id);
                          } else if (!alreadyIn) {
                            onAddTrackToPlaylist(activePlaylist.id, tr);
                          }
                        }}
                        className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                          alreadyIn
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 hover:bg-emerald-500/30'
                            : 'text-black hover:opacity-90'
                        }`}
                        style={!alreadyIn ? { backgroundColor: accentColor } : undefined}
                      >
                        {alreadyIn ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{es ? 'Añadida' : 'Added'}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>{es ? 'Añadir' : 'Add'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
