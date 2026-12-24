import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  MessageCircle,
  Music2,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { extractYouTubeId, formatTime, resolveTrackCover } from '../lib/importers';
import { safeApiFetchJson } from '../lib/directResolver';
import { isPersistentLocalUri, resolveLocalAudioBlobUrl } from '../lib/storage';
import {
  isAndroidApkRuntime,
  openExternalUrl,
  resolveBackendUrl,
  shareNativeMediaWithCard,
} from '../lib/androidBridge';
import { getShortTrackCodec } from '../lib/libraryLabels';
import { resolveLanguage } from '../i18n';
import type { Language, Track } from '../types';

interface ShareTrackModalProps {
  track: Track | null;
  lang: Language;
  accentColor: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

type ShareFormat = 'card' | 'text' | 'audio' | 'video';
type CardAspect = 'square' | 'story';

function safeExternalHttpUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeFileName(name: string): string {
  return String(name || 'melodic-track')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 64) || 'melodic-track';
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [line, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(clipped !== rest ? `${clipped}…` : clipped);
        return lines;
      }
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

async function loadImageForCanvas(coverUrl: string, fallbackYtId?: string | null): Promise<HTMLImageElement | null> {
  const candidates: string[] = [];
  if (coverUrl) candidates.push(coverUrl);
  if (coverUrl && /i\.ytimg\.com\/vi\/([^/]+)\/maxresdefault\.jpg/i.test(coverUrl)) {
    candidates.push(coverUrl.replace(/maxresdefault\.jpg/i, 'hqdefault.jpg'));
  }
  if (fallbackYtId && /^[\w-]{11}$/.test(fallbackYtId)) {
    const hq = `https://i.ytimg.com/vi/${fallbackYtId}/hqdefault.jpg`;
    if (!candidates.includes(hq)) candidates.push(hq);
  }
  if (!candidates.length) return null;

  const tryLoad = (src: string, crossOrigin?: 'anonymous' | 'use-credentials') =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = crossOrigin;
      const timer = window.setTimeout(() => resolve(null), 5000);
      img.onload = () => {
        window.clearTimeout(timer);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
        else resolve(null);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });

  const tryFetchBlobImg = async (url: string): Promise<HTMLImageElement | null> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob.size || !blob.type.startsWith('image/')) return null;
      const objUrl = URL.createObjectURL(blob);
      const loaded = await tryLoad(objUrl);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
      return loaded;
    } catch {
      return null;
    }
  };

  for (const candidate of candidates) {
    if (candidate.startsWith('data:') || candidate.startsWith('blob:')) {
      const loaded = await tryLoad(candidate);
      if (loaded) return loaded;
      continue;
    }
    if (typeof window !== 'undefined' && candidate.startsWith(window.location.origin)) {
      const loaded = (await tryLoad(candidate, 'anonymous')) || (await tryFetchBlobImg(candidate));
      if (loaded) return loaded;
      continue;
    }
    if (/^https?:\/\//i.test(candidate)) {
      const proxied = resolveBackendUrl(`/api/image-proxy?url=${encodeURIComponent(candidate)}`);
      const viaProxy = (await tryLoad(proxied, 'anonymous')) || (await tryFetchBlobImg(proxied));
      if (viaProxy) return viaProxy;
      const direct = (await tryLoad(candidate, 'anonymous')) || (await tryFetchBlobImg(candidate));
      if (direct) return direct;
      continue;
    }
    const loaded = await tryLoad(candidate);
    if (loaded) return loaded;
  }
  return null;
}

async function renderShareCardBlob(opts: {
  title: string;
  artist: string;
  album: string;
  metaLine: string;
  badge: string;
  coverUrl: string;
  fallbackYtId?: string | null;
  aspect: CardAspect;
  accentColor: string;
}): Promise<Blob | null> {
  const width = 1080;
  const height = opts.aspect === 'story' ? 1920 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base dark background
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, width, height);

  const img = await loadImageForCanvas(opts.coverUrl, opts.fallbackYtId);

  // Blurred atmospheric cover backdrop
  if (img) {
    ctx.save();
    ctx.filter = 'blur(46px) brightness(0.45) saturate(1.25)';
    const scale = Math.max(width / img.width, height / img.height) * 1.15;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.35, 60, width * 0.5, height * 0.5, height * 0.8);
    grad.addColorStop(0, `${opts.accentColor}44`);
    grad.addColorStop(1, '#050507');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Dark gradient scrim for legibility
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(0,0,0,0.38)');
  scrim.addColorStop(0.5, 'rgba(0,0,0,0.48)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Glass card area
  const cardPad = opts.aspect === 'story' ? 84 : 76;
  const artSize = opts.aspect === 'story' ? 760 : 540;
  const artX = (width - artSize) / 2;
  const artY = opts.aspect === 'story' ? 300 : 120;

  // Drop shadow behind cover art
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
  ctx.fillStyle = '#18181b';
  ctx.fill();
  ctx.restore();

  // Cover art clipped
  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
  ctx.clip();
  if (img) {
    const scale = Math.max(artSize / img.width, artSize / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, artX + (artSize - dw) / 2, artY + (artSize - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#1c1c21';
    ctx.fillRect(artX, artY, artSize, artSize);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = 'bold 120px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', width / 2, artY + artSize / 2);
  }
  ctx.restore();

  // Subtle glass hairline on cover art
  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Title & Artist text
  const textMaxW = width - cardPad * 2;
  let cursorY = artY + artSize + (opts.aspect === 'story' ? 115 : 82);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${opts.aspect === 'story' ? 68 : 54}px system-ui, -apple-system, sans-serif`;
  const titleLines = wrapCanvasText(ctx, opts.title, textMaxW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += opts.aspect === 'story' ? 82 : 66;
  }

  cursorY += opts.aspect === 'story' ? 12 : 8;
  ctx.fillStyle = 'rgba(244,244,245,0.88)';
  ctx.font = `500 ${opts.aspect === 'story' ? 44 : 34}px system-ui, -apple-system, sans-serif`;
  const artistLines = wrapCanvasText(ctx, opts.artist || 'Unknown', textMaxW, 1);
  ctx.fillText(artistLines[0], width / 2, cursorY);
  cursorY += opts.aspect === 'story' ? 62 : 48;

  if (opts.album) {
    ctx.fillStyle = 'rgba(212,212,216,0.68)';
    ctx.font = `400 ${opts.aspect === 'story' ? 32 : 25}px system-ui, -apple-system, sans-serif`;
    const albLines = wrapCanvasText(ctx, opts.album, textMaxW, 1);
    ctx.fillText(albLines[0], width / 2, cursorY);
    cursorY += opts.aspect === 'story' ? 54 : 42;
  }

  // Metadata capsule
  if (opts.metaLine) {
    ctx.font = `600 ${opts.aspect === 'story' ? 28 : 22}px system-ui, -apple-system, sans-serif`;
    const metaW = Math.min(textMaxW, ctx.measureText(opts.metaLine).width + 58);
    const metaH = opts.aspect === 'story' ? 58 : 46;
    const metaX = (width - metaW) / 2;
    const metaY = opts.aspect === 'story' ? cursorY + 26 : Math.min(height - 140, cursorY + 14);
    ctx.save();
    drawRoundedRect(ctx, metaX, metaY, metaW, metaH, metaH / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f4f4f5';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.metaLine, width / 2, metaY + metaH / 2 + 1);
    ctx.restore();
  }

  // Top & Bottom minimal branding capsules
  if (opts.badge) {
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    const bw = ctx.measureText(opts.badge).width + 48;
    const bh = 48;
    const bx = (width - bw) / 2;
    const by = opts.aspect === 'story' ? 175 : 44;
    ctx.save();
    drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.badge, width / 2, by + bh / 2 + 1);
    ctx.restore();
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Melodic Player', width / 2, height - (opts.aspect === 'story' ? 96 : 36));
  ctx.restore();

  return await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png', 0.94);
  });
}

export const ShareTrackModal: React.FC<ShareTrackModalProps> = ({
  track,
  lang,
  accentColor,
  onClose,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [format, setFormat] = useState<ShareFormat>('card');
  const [aspect, setAspect] = useState<CardAspect>('square');
  const [includeDetails, setIncludeDetails] = useState(true);
  const [includeAudioLink, setIncludeAudioLink] = useState(true);
  const [includeVideoLink, setIncludeVideoLink] = useState(true);
  const [cardUrl, setCardUrl] = useState<string>('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [generatingCard, setGeneratingCard] = useState(false);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const prevCardUrlRef = useRef<string>('');
  const [resolvedYtId, setResolvedYtId] = useState<string | null>(null);
  const [resolvedYtCover, setResolvedYtCover] = useState<string>('');

  const directYtId = useMemo(
    () => (track ? extractYouTubeId(track.youtubeId || track.src) : null),
    [track]
  );

  useEffect(() => {
    setResolvedYtId(null);
    setResolvedYtCover('');
    if (!track || directYtId) return;
    const cleanTitle = String(track.title || '')
      .replace(/\[[^\]]*\]|\([^)]*(?:official|audio|video|lyrics|letra)[^)]*\)/gi, '')
      .replace(/\.(?:mp3|flac|m4a|ogg|opus|wav)$/i, '')
      .trim();
    const cleanArtist = String(track.artist || '').replace(/\s*-\s*Topic$/i, '').trim();
    const q = [cleanTitle, cleanArtist].filter(Boolean).join(' ').trim();
    if (!q) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    void safeApiFetchJson<{ tracks?: Track[] }>(
      `/api/search?q=${encodeURIComponent(q)}&platform=youtube`,
      { signal: controller?.signal, timeoutMs: 5500 }
    ).then((data) => {
      if (controller?.signal.aborted) return;
      const first = (data?.tracks || []).find((t) => extractYouTubeId(t.youtubeId || t.src));
      const matchedId = first ? extractYouTubeId(first.youtubeId || first.src) : null;
      if (matchedId) {
        setResolvedYtId(matchedId);
        if (first?.cover) setResolvedYtCover(first.cover);
      }
    });
    return () => controller?.abort();
  }, [track?.id, directYtId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ytId = directYtId || resolvedYtId;

  const coverUrl = useMemo(() => {
    if (!track) return '';
    const base = resolveTrackCover(track);
    if (base) return base;
    if (resolvedYtCover) return resolvedYtCover;
    if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    return '';
  }, [track, resolvedYtCover, ytId]);

  const videoUrl = useMemo(
    () => (ytId ? `https://youtu.be/${ytId}` : ''),
    [ytId]
  );

  const musicAudioUrl = useMemo(() => {
    if (!track) return '';
    if (ytId) return `https://music.youtube.com/watch?v=${ytId}`;
    return safeExternalHttpUrl(track.src);
  }, [track, ytId]);

  const isLocalAudioAvailable = useMemo(() => {
    if (!track) return false;
    return (
      track.src.startsWith('blob:') ||
      isPersistentLocalUri(track.storageUri) ||
      isPersistentLocalUri(track.src)
    );
  }, [track]);

  const hasAudio = Boolean(musicAudioUrl || isLocalAudioAvailable);
  const hasVideo = Boolean(videoUrl);

  const shortCodec = useMemo(() => (track ? getShortTrackCodec(track) : ''), [track]);

  const detailsMetaLine = useMemo(() => {
    if (!track) return '';
    const parts: string[] = [];
    if (shortCodec) parts.push(shortCodec);
    if (track.duration > 0) parts.push(formatTime(track.duration));
    else if (track.platform === 'radio') parts.push('LIVE');
    if (track.year) parts.push(String(track.year));
    return parts.join(' · ');
  }, [track, shortCodec]);

  const badgeLabel = useMemo(() => {
    if (format === 'video' && hasVideo) return es ? 'VÍDEO' : 'VIDEO';
    if (format === 'audio' && hasAudio) return 'AUDIO';
    if (hasVideo && hasAudio) return es ? 'AUDIO · VÍDEO' : 'AUDIO · VIDEO';
    if (hasVideo) return es ? 'VÍDEO' : 'VIDEO';
    return 'AUDIO';
  }, [format, hasVideo, hasAudio, es]);

  useEffect(() => {
    if (!track) return;
    setFormat('card');
    setAspect('square');
    setIncludeDetails(true);
    setIncludeAudioLink(true);
    setIncludeVideoLink(true);
    setCopied(false);
  }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!track) return;
    let cancelled = false;
    setGeneratingCard(true);
    void renderShareCardBlob({
      title: track.title || (es ? 'Sin título' : 'Untitled'),
      artist: track.artist || (es ? 'Artista desconocido' : 'Unknown artist'),
      album: includeDetails ? track.album || '' : '',
      metaLine: includeDetails ? detailsMetaLine : '',
      badge: badgeLabel,
      coverUrl,
      fallbackYtId: ytId,
      aspect,
      accentColor,
    })
      .then((blob) => {
        if (cancelled) return;
        setCardBlob(blob);
        if (prevCardUrlRef.current) {
          URL.revokeObjectURL(prevCardUrlRef.current);
          prevCardUrlRef.current = '';
        }
        if (blob) {
          const nextUrl = URL.createObjectURL(blob);
          prevCardUrlRef.current = nextUrl;
          setCardUrl(nextUrl);
        } else {
          setCardUrl('');
        }
      })
      .finally(() => {
        if (!cancelled) setGeneratingCard(false);
      });

    return () => {
      cancelled = true;
    };
  }, [track, coverUrl, ytId, aspect, includeDetails, detailsMetaLine, badgeLabel, accentColor, es]);

  useEffect(() => {
    return () => {
      if (prevCardUrlRef.current) {
        URL.revokeObjectURL(prevCardUrlRef.current);
        prevCardUrlRef.current = '';
      }
    };
  }, []);

  if (!track) return null;

  const shareText = (() => {
    const lines: string[] = [];
    lines.push(`${track.title} — ${track.artist || (es ? 'Artista' : 'Artist')}`);
    if (includeDetails) {
      const detailParts: string[] = [];
      if (track.album) detailParts.push(`${es ? 'Álbum' : 'Album'}: ${track.album}`);
      if (detailsMetaLine) detailParts.push(detailsMetaLine);
      if (detailParts.length) lines.push(detailParts.join(' · '));
    }
    if ((format === 'audio' || includeAudioLink) && musicAudioUrl) {
      lines.push(`🎵 Audio: ${musicAudioUrl}`);
    }
    if ((format === 'video' || includeVideoLink) && videoUrl) {
      lines.push(`🎬 ${es ? 'Vídeo' : 'Video'}: ${videoUrl}`);
    }
    return lines.join('\n');
  })();

  const primaryUrl =
    format === 'video' && videoUrl
      ? videoUrl
      : format === 'audio' && musicAudioUrl
      ? musicAudioUrl
      : includeAudioLink && musicAudioUrl
      ? musicAudioUrl
      : includeVideoLink && videoUrl
      ? videoUrl
      : '';

  const copyToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
        onToast(es ? 'Copiado para compartir' : 'Copied to share');
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
        onToast(es ? 'Copiado para compartir' : 'Copied to share');
        return true;
      }
    } catch {
      // Ignore
    }
    onToast(es ? 'No se pudo copiar' : 'Could not copy');
    return false;
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const loadLocalAudioFile = async (): Promise<File | null> => {
    if (!isLocalAudioAvailable) return null;
    try {
      let blobUrl = track.src.startsWith('blob:') ? track.src : '';
      if (!blobUrl && isPersistentLocalUri(track.storageUri || track.src)) {
        blobUrl = (await resolveLocalAudioBlobUrl(track.storageUri || track.src)) || '';
      }
      if (!blobUrl) return null;
      const res = await fetch(blobUrl);
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob.size) return null;
      const ext =
        blob.type.includes('flac')
          ? 'flac'
          : blob.type.includes('ogg')
          ? 'ogg'
          : blob.type.includes('mp4') || blob.type.includes('m4a')
          ? 'm4a'
          : blob.type.includes('wav')
          ? 'wav'
          : blob.type.includes('webm')
          ? 'webm'
          : 'mp3';
      return new File([blob], `${sanitizeFileName(track.title)}.${ext}`, {
        type: blob.type || 'audio/mpeg',
      });
    } catch {
      return null;
    }
  };

  const handleDownloadCard = () => {
    if (!cardBlob) return;
    const suffix = aspect === 'story' ? '_story' : '';
    triggerDownloadBlob(cardBlob, `${sanitizeFileName(track.title)}${suffix}.png`);
    onToast(es ? 'Tarjeta con carátula descargada' : 'Cover card downloaded');
  };

  const handleDownloadAudio = async () => {
    if (isLocalAudioAvailable) {
      const file = await loadLocalAudioFile();
      if (file) {
        triggerDownloadBlob(file, file.name);
        onToast(es ? 'Audio descargado' : 'Audio downloaded');
        return;
      }
    }
    if (musicAudioUrl && !ytId) {
      const a = document.createElement('a');
      a.href = resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(musicAudioUrl)}`);
      a.download = `${sanitizeFileName(track.title)}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast(es ? 'Descargando audio…' : 'Downloading audio…');
      return;
    }
    onToast(es ? 'El audio directo no está disponible para descarga' : 'Direct audio file unavailable');
  };

  const handleNativeShare = async () => {
    setSharingBusy(true);
    try {
      if (isAndroidApkRuntime()) {
        const activeBlob =
          format === 'card' || cardBlob ? cardBlob : null;
        const imageBase64 = activeBlob ? await blobToDataUrl(activeBlob).catch(() => '') : '';
        const res = await shareNativeMediaWithCard({
          title: `${track.title} — ${track.artist}`,
          text: shareText,
          url: primaryUrl || musicAudioUrl || videoUrl || undefined,
          imageBase64: format !== 'text' ? imageBase64 : '',
          fileName: `${sanitizeFileName(track.title)}.png`,
        });
        if (res.shared) {
          onClose();
          return;
        }
      }

      const files: File[] = [];
      if (format === 'audio' && isLocalAudioAvailable) {
        const audioFile = await loadLocalAudioFile();
        if (audioFile) files.push(audioFile);
      } else if (format === 'card' && cardBlob) {
        files.push(
          new File([cardBlob], `${sanitizeFileName(track.title)}.png`, {
            type: 'image/png',
          })
        );
      }

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        if (
          files.length > 0 &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files })
        ) {
          await navigator.share({
            title: `${track.title} — ${track.artist}`,
            text: shareText,
            files,
          });
          onClose();
          return;
        }
        await navigator.share({
          title: `${track.title} — ${track.artist}`,
          text: shareText,
          url: primaryUrl || musicAudioUrl || videoUrl || undefined,
        });
        onClose();
        return;
      }
      await copyToClipboard(shareText);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await copyToClipboard(shareText);
    } finally {
      setSharingBusy(false);
    }
  };

  const encodedText = encodeURIComponent(shareText);
  const resolvedSocialUrl = primaryUrl || musicAudioUrl || videoUrl;
  const encodedUrl = encodeURIComponent(resolvedSocialUrl);

  const socialLinks = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      bg: 'bg-[#25D366]/18 text-[#4ade80] hover:bg-[#25D366]/28',
      icon: <MessageCircle className="w-4 h-4" />,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: resolvedSocialUrl
        ? `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`
        : `https://t.me/share/url?text=${encodedText}`,
      bg: 'bg-[#229ED9]/18 text-[#38bdf8] hover:bg-[#229ED9]/28',
      icon: <Send className="w-4 h-4" />,
    },
    {
      id: 'x',
      label: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedText}`,
      bg: 'bg-white/10 text-white hover:bg-white/20',
      icon: <span className="text-sm font-bold leading-none">𝕏</span>,
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: resolvedSocialUrl
        ? `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`
        : `https://www.facebook.com/sharer/sharer.php?quote=${encodedText}`,
      bg: 'bg-[#1877F2]/20 text-[#60a5fa] hover:bg-[#1877F2]/30',
      icon: <span className="text-sm font-extrabold leading-none">f</span>,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={es ? 'Compartir canción' : 'Share song'}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-[#131418] border border-white/10 shadow-2xl p-4 pb-[max(1.25rem,var(--safe-bottom))] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-zinc-200 shrink-0" />
            <h2 className="text-[15px] font-bold text-white truncate">
              {es ? 'Compartir canción' : 'Share song'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 flex items-center justify-center shrink-0"
            aria-label={es ? 'Cerrar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Share Card Preview */}
        <div className="relative rounded-2xl bg-black/40 border border-white/[0.08] overflow-hidden flex items-center justify-center p-3">
          {cardUrl ? (
            <img
              src={cardUrl}
              alt={`${track.title} — ${track.artist}`}
              className={`w-full rounded-xl object-contain shadow-xl transition-all ${
                aspect === 'story' ? 'max-h-[260px]' : 'max-h-[230px]'
              }`}
            />
          ) : (
            <div className="flex items-center gap-3 w-full py-2 px-1">
              <CoverArt track={track} alt={track.title} className="w-16 h-16 shrink-0" rounded="rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{track.title}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{track.artist}</p>
                {detailsMetaLine && (
                  <p className="text-[11px] text-zinc-500 truncate mt-1 font-mono-tabular">
                    {detailsMetaLine}
                  </p>
                )}
              </div>
            </div>
          )}
          {generatingCard && (
            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/65 text-[10px] font-semibold text-zinc-200 backdrop-blur-sm">
              {es ? 'Creando carátula…' : 'Creating card…'}
            </span>
          )}
        </div>

        {/* Format Capsules */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'card' as ShareFormat, label: es ? 'Carátula' : 'Cover card', icon: ImageIcon, show: true },
              { id: 'audio' as ShareFormat, label: 'Audio', icon: Music2, show: hasAudio },
              { id: 'video' as ShareFormat, label: es ? 'Vídeo' : 'Video', icon: Film, show: hasVideo },
              { id: 'text' as ShareFormat, label: es ? 'Solo texto' : 'Text only', icon: Copy, show: true },
            ] as const
          )
            .filter((item) => item.show)
            .map(({ id, label, icon: Icon }) => {
              const active = format === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFormat(id)}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
        </div>

        {/* Card Aspect & Content Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {format === 'card' && (
            <>
              <button
                type="button"
                onClick={() => setAspect('square')}
                className={`h-8 px-3 rounded-full text-[11px] font-semibold transition-colors ${
                  aspect === 'square'
                    ? 'bg-white/20 text-white'
                    : 'bg-white/[0.06] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                1:1 Feed
              </button>
              <button
                type="button"
                onClick={() => setAspect('story')}
                className={`h-8 px-3 rounded-full text-[11px] font-semibold transition-colors ${
                  aspect === 'story'
                    ? 'bg-white/20 text-white'
                    : 'bg-white/[0.06] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                9:16 Story
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setIncludeDetails((v) => !v)}
            className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
              includeDetails
                ? 'bg-white/20 text-white'
                : 'bg-white/[0.06] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {includeDetails && <Check className="w-3 h-3" />}
            <span>{es ? 'Detalles' : 'Details'}</span>
          </button>
          {hasAudio && (
            <button
              type="button"
              onClick={() => setIncludeAudioLink((v) => !v)}
              className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                includeAudioLink
                  ? 'bg-white/20 text-white'
                  : 'bg-white/[0.06] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {includeAudioLink && <Check className="w-3 h-3" />}
              <span>{es ? 'Link audio' : 'Audio link'}</span>
            </button>
          )}
          {hasVideo && (
            <button
              type="button"
              onClick={() => setIncludeVideoLink((v) => !v)}
              className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                includeVideoLink
                  ? 'bg-white/20 text-white'
                  : 'bg-white/[0.06] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {includeVideoLink && <Check className="w-3 h-3" />}
              <span>{es ? 'Link vídeo' : 'Video link'}</span>
            </button>
          )}
        </div>

        {/* Shareable Text Preview */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3.5 py-2.5 text-[11.5px] text-zinc-300 whitespace-pre-wrap break-all leading-relaxed max-h-28 overflow-y-auto no-scrollbar">
          {shareText}
        </div>

        {/* Primary Native Share CTA */}
        <button
          type="button"
          onClick={() => void handleNativeShare()}
          disabled={sharingBusy}
          className="w-full h-12 rounded-full bg-white hover:bg-zinc-100 text-black text-sm font-bold inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          <Share2 className="w-4 h-4" />
          <span>
            {format === 'audio' && isLocalAudioAvailable
              ? es
                ? 'Compartir archivo de audio'
                : 'Share audio file'
              : format === 'card'
              ? es
                ? 'Compartir con carátula'
                : 'Share with cover'
              : format === 'video'
              ? es
                ? 'Compartir vídeo'
                : 'Share video'
              : es
              ? 'Compartir ahora'
              : 'Share now'}
          </span>
        </button>

        {/* Direct Social Network Capsules */}
        <div className="grid grid-cols-4 gap-2">
          {socialLinks.map((net) => (
            <a
              key={net.id}
              href={net.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (isAndroidApkRuntime()) {
                  e.preventDefault();
                  void openExternalUrl(net.href).catch(() => {
                    void copyToClipboard(shareText);
                  });
                }
              }}
              className={`h-11 rounded-2xl ${net.bg} flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors`}
            >
              {net.icon}
              <span>{net.label}</span>
            </a>
          ))}
        </div>

        {/* Utility Capsules */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyToClipboard(shareText)}
            className="flex-1 min-w-[110px] h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? (es ? 'Copiado' : 'Copied') : (es ? 'Copiar info' : 'Copy info')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCard}
            disabled={!cardBlob}
            className="flex-1 min-w-[110px] h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{es ? 'Guardar PNG' : 'Save PNG'}</span>
          </button>

          {(isLocalAudioAvailable || (Boolean(musicAudioUrl) && !ytId)) && (
            <button
              type="button"
              onClick={() => void handleDownloadAudio()}
              className="flex-1 min-w-[110px] h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5"
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>{es ? 'Audio' : 'Audio'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
