import React from 'react';
import { ExternalLink, ShoppingBag } from 'lucide-react';
import { isAndroidApkRuntime, openExternalUrl } from './androidBridge';
import type { Track } from '../types';

export interface StoreLinkItem {
  id: 'beatport' | 'amazon' | 'discogs';
  label: string;
  url: string;
}

const NOISE_TAG_REGEX =
  /\s*[\(\[](?:official\s*(?:music\s*)?video|official\s*audio|lyric(?:s)?\s*video|audio|video\s*oficial|hd|4k|hq|visualizer|feat\.[^)\]]*)[\)\]]/gi;

function cleanQueryPart(raw: string | undefined): string {
  return String(raw || '')
    .replace(NOISE_TAG_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTrackStoreLinks(track: Track, es: boolean): StoreLinkItem[] {
  const artist = cleanQueryPart(track.artist);
  const title = cleanQueryPart(track.title);
  const query = [artist, title].filter(Boolean).join(' ').trim() || title || artist;
  const encoded = encodeURIComponent(query);
  const amazonHost = es ? 'www.amazon.es' : 'www.amazon.com';

  return [
    {
      id: 'beatport',
      label: 'Beatport',
      url: `https://www.beatport.com/search?q=${encoded}`,
    },
    {
      id: 'amazon',
      label: 'Amazon',
      url: `https://${amazonHost}/s?k=${encoded}&i=digital-music`,
    },
    {
      id: 'discogs',
      label: 'Discogs',
      url: `https://www.discogs.com/search/?q=${encoded}&type=all`,
    },
  ];
}

interface TrackStoreLinksProps {
  track: Track;
  es: boolean;
  onOpened?: () => void;
  className?: string;
}

export const TrackStoreLinks: React.FC<TrackStoreLinksProps> = ({
  track,
  es,
  onOpened,
  className = '',
}) => {
  const links = buildTrackStoreLinks(track, es);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (isAndroidApkRuntime()) {
      e.preventDefault();
      openExternalUrl(url).catch(() => {
        // Fallback silently if no external handler is available on device
      });
    }
    onOpened?.();
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center gap-2 px-1">
        <ShoppingBag className="w-4 h-4 shrink-0 mix-neon-icon" strokeWidth={2} />
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
          {es ? 'Comprar en tiendas' : 'Buy on stores'}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {links.map((item) => (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => handleClick(e, item.url)}
            className="mix-neon-chip min-h-[42px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-transform active:scale-95 no-underline"
            aria-label={`${es ? 'Buscar y comprar en' : 'Search and buy on'} ${item.label}`}
          >
            <span className="truncate">{item.label}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 mix-neon-icon" strokeWidth={2} />
          </a>
        ))}
      </div>
    </div>
  );
};
