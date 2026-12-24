import React, { useEffect, useMemo, useRef, useState } from 'react';
import { resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import type { Track } from '../types';

interface DotMatrixCoverProps {
  src?: string;
  track?: Track;
  alt: string;
  className?: string;
  cols?: number;
  rows?: number;
}

export const DotMatrixCover: React.FC<DotMatrixCoverProps> = ({
  src,
  track,
  alt,
  className = 'w-full h-36',
  cols = 38,
  rows = 26,
}) => {
  const resolvedSrc = useMemo(() => {
    if (src) return upgradeCoverUrl(src);
    if (track) return resolveTrackCover(track);
    return '';
  }, [src, track]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackImage, setFallbackImage] = useState(false);

  useEffect(() => {
    setFallbackImage(false);
    const canvas = canvasRef.current;
    if (!canvas || !resolvedSrc) {
      setFallbackImage(true);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      if (cancelled) return;
      try {
        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = cols;
        sampleCanvas.height = rows;
        const sCtx = sampleCanvas.getContext('2d');
        if (!sCtx) {
          setFallbackImage(true);
          return;
        }
        sCtx.drawImage(img, 0, 0, cols, rows);
        const pixels = sCtx.getImageData(0, 0, cols, rows).data;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth || 240;
        const h = canvas.clientHeight || 156;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, w, h);

        const cellW = w / cols;
        const cellH = h / rows;
        const maxR = Math.min(cellW, cellH) * 0.43;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = (r * cols + c) * 4;
            const red = pixels[idx];
            const green = pixels[idx + 1];
            const blue = pixels[idx + 2];
            const luma = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;

            // Boost brightness & contrast slightly so dark covers still reveal crisp dot grids
            const strength = Math.min(1, Math.max(0.16, Math.pow(luma, 0.72) * 1.15));
            const boost = 1.28;
            const cr = Math.min(255, Math.round(red * boost + 18));
            const cg = Math.min(255, Math.round(green * boost + 18));
            const cb = Math.min(255, Math.round(blue * boost + 18));

            const radius = Math.max(0.9, strength * maxR);
            ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
            ctx.beginPath();
            ctx.arc(cellW * (c + 0.5), cellH * (r + 0.5), radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } catch {
        // Cross-origin image tainted canvas -> fall back to masked CSS halftone overlay
        setFallbackImage(true);
      }
    };

    img.onerror = () => {
      if (!cancelled) setFallbackImage(true);
    };

    const corsSrc =
      resolvedSrc.startsWith('http://') || resolvedSrc.startsWith('https://')
        ? `${resolvedSrc}${resolvedSrc.includes('?') ? '&' : '?'}melodic_cors=1`
        : resolvedSrc;

    img.src = corsSrc;

    return () => {
      cancelled = true;
    };
  }, [resolvedSrc, cols, rows]);

  if (fallbackImage && resolvedSrc) {
    return (
      <div className={`relative overflow-hidden bg-[#0a0a0c] ${className}`}>
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover contrast-125 saturate-125"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, transparent 42%, #050507 62%)',
            backgroundSize: '7px 7px',
          }}
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#09090b] ${className}`}>
      <canvas ref={canvasRef} className="w-full h-full block" aria-label={alt} />
    </div>
  );
};
