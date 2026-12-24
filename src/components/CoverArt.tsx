import React, { useEffect, useMemo, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { extractYouTubeId, getYouTubeCoverCandidates, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import type { Track } from '../types';

interface CoverArtProps {
  track?: Partial<Track> | null;
  src?: string;
  alt?: string;
  className?: string;
  rounded?: string;
  // When true, tapping opens the full-size cover instead of the title toast
  zoom?: boolean;
}

export const CoverArt: React.FC<CoverArtProps> = ({
  track,
  src,
  alt = 'Album cover',
  className = 'w-12 h-12',
  rounded = 'rounded-xl',
  zoom = false,
}) => {
  const ytId = useMemo(
    () => track?.youtubeId || extractYouTubeId(track?.src || '') || null,
    [track?.youtubeId, track?.src]
  );

  const candidates = useMemo(() => {
    const primary = src ? upgradeCoverUrl(src) : resolveTrackCover(track);
    const list: string[] = [];
    if (primary) {
      list.push(primary);
      if (/\/1000x1000bb\./i.test(primary)) {
        list.push(primary.replace(/\/1000x1000bb\./i, '/600x600bb.'));
      }
    }
    if (ytId) {
      for (const c of getYouTubeCoverCandidates(ytId)) {
        if (!list.includes(c)) list.push(c);
      }
    }
    return list;
  }, [src, track, ytId]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCandidateIdx(0);
    setFailed(false);
  }, [candidates.join('|')]);

  const imgSrc = candidates[candidateIdx] || '';

  const tryNextCandidate = () => {
    if (candidateIdx + 1 < candidates.length) {
      setCandidateIdx((i) => i + 1);
    } else {
      setFailed(true);
    }
  };

  const announce = (e?: React.MouseEvent) => {
    const title = track?.title || alt;
    if (!title && !track) return;
    const hasImg = Boolean(imgSrc) && !failed;
    const canInspect = zoom && (hasImg || Boolean(track));
    if (canInspect) e?.stopPropagation();
    window.dispatchEvent(
      new CustomEvent('melodic-cover-tap', {
        detail: {
          title: title || 'Melodic',
          artist: track?.artist || '',
          src: hasImg && zoom ? imgSrc : undefined,
          track: zoom ? track || undefined : undefined,
        },
      })
    );
  };

  if (failed || !imgSrc) {
    return (
      <div
        className={`${className} ${rounded} bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-white/10 flex items-center justify-center shrink-0 overflow-hidden ${
          zoom ? 'cursor-pointer' : ''
        }`}
        aria-label={alt}
        onClick={(e) => announce(e)}
      >
        <Disc3 className="w-1/2 h-1/2 text-zinc-500" />
      </div>
    );
  }

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        // YouTube returns a 120x90 gray placeholder when maxresdefault.jpg is unavailable
        if (imgSrc.includes('ytimg.com') && e.currentTarget.naturalWidth <= 120) {
          tryNextCandidate();
        }
      }}
      onError={tryNextCandidate}
      onClick={(e) => announce(e)}
      className={`${className} ${rounded} object-cover bg-zinc-900 shrink-0 ${zoom ? 'cursor-pointer' : ''}`}
    />
  );
};
