import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../lib/audioEngine';

interface VisualizerCanvasProps {
  active: boolean;
  accentColor?: string;
  bars?: number;
  className?: string;
}

type ParticleKind = 'bokeh' | 'ember' | 'spark' | 'star';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  phaseSpeed: number;
  kind: ParticleKind;
  colorIdx: number;
  bandIdx: number;
}

interface PulseRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  colorIdx: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [255, 132, 32];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function createParticle(w: number, h: number, bands: number, spawnBottom = false): Particle {
  const roll = Math.random();
  let kind: ParticleKind = 'ember';
  if (roll < 0.22) kind = 'bokeh';
  else if (roll < 0.54) kind = 'ember';
  else if (roll < 0.8) kind = 'spark';
  else kind = 'star';

  const size =
    kind === 'bokeh'
      ? 14 + Math.random() * 28
      : kind === 'ember'
      ? 2.4 + Math.random() * 4.2
      : kind === 'spark'
      ? 1.2 + Math.random() * 2.2
      : 1.5 + Math.random() * 2.8;

  const vy =
    kind === 'bokeh'
      ? -(0.12 + Math.random() * 0.24)
      : kind === 'ember'
      ? -(0.35 + Math.random() * 0.65)
      : kind === 'spark'
      ? -(0.6 + Math.random() * 0.95)
      : -(0.04 + Math.random() * 0.12);

  const vx =
    kind === 'spark'
      ? (Math.random() - 0.5) * 0.7
      : (Math.random() - 0.5) * 0.28;

  return {
    x: Math.random() * w,
    y: spawnBottom ? h + Math.random() * 40 : Math.random() * h,
    vx,
    vy,
    size,
    alpha:
      kind === 'bokeh'
        ? 0.08 + Math.random() * 0.14
        : kind === 'ember'
        ? 0.35 + Math.random() * 0.45
        : kind === 'spark'
        ? 0.45 + Math.random() * 0.5
        : 0.25 + Math.random() * 0.55,
    phase: Math.random() * Math.PI * 2,
    phaseSpeed: 0.015 + Math.random() * 0.035,
    kind,
    colorIdx: Math.floor(Math.random() * 4),
    bandIdx: Math.floor(Math.random() * Math.max(8, bands)),
  };
}

export const VisualizerCanvas: React.FC<VisualizerCanvasProps> = ({
  active,
  accentColor = '#ff7b00',
  bars = 48,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accentRgb = hexToRgb(accentColor);
    const mixWithWhite = (rgb: [number, number, number], amount: number): [number, number, number] => [
      Math.round(rgb[0] + (255 - rgb[0]) * amount),
      Math.round(rgb[1] + (255 - rgb[1]) * amount),
      Math.round(rgb[2] + (255 - rgb[2]) * amount),
    ];
    const mixWithDark = (rgb: [number, number, number], amount: number): [number, number, number] => [
      Math.round(rgb[0] * (1 - amount)),
      Math.round(rgb[1] * (1 - amount)),
      Math.round(rgb[2] * (1 - amount)),
    ];
    const palette: Array<[number, number, number]> = [
      accentRgb,
      mixWithDark(accentRgb, 0.14),
      mixWithWhite(accentRgb, 0.35),
      mixWithWhite(accentRgb, 0.78),
    ];

    const rgbStr = (c: [number, number, number], a: number) =>
      `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let rings: PulseRing[] = [];
    let rafId = 0;
    let tick = 0;
    let lastRingAt = 0;
    let smoothBass = 0;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(180, Math.floor(rect.width));
      const nextH = Math.max(160, Math.floor(rect.height));
      if (nextW !== w || nextH !== h) {
        w = nextW;
        h = nextH;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const count = Math.min(82, Math.max(42, Math.round((w * h) / 14000)));
        particles = Array.from({ length: count }, () => createParticle(w, h, bars, false));
      }
    };

    const drawStar = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const ox = cx + Math.cos(angle) * r * 2.1;
        const oy = cy + Math.sin(angle) * r * 2.1;
        const midAngle = angle + Math.PI / 4;
        const ix = cx + Math.cos(midAngle) * r * 0.45;
        const iy = cy + Math.sin(midAngle) * r * 0.45;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.fill();
    };

    const render = (now: number) => {
      syncSize();
      tick += 1;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const data = audioEngine.getFrequencyData(bars);
      let bassSum = 0;
      for (let i = 0; i < Math.min(8, data.length); i++) bassSum += data[i] || 0;
      const bassRaw = active ? bassSum / Math.min(8, Math.max(1, data.length)) : 0.08;
      smoothBass += (bassRaw - smoothBass) * 0.14;

      // Subtle atmospheric bottom glow reacting softly to bass
      const bgGlow = ctx.createRadialGradient(
        w * 0.5,
        h * 0.92,
        12,
        w * 0.5,
        h * 0.88,
        Math.max(w, h) * (0.55 + smoothBass * 0.12)
      );
      bgGlow.addColorStop(0, rgbStr(palette[1], active ? 0.16 + smoothBass * 0.18 : 0.05));
      bgGlow.addColorStop(0.5, rgbStr(palette[0], active ? 0.06 + smoothBass * 0.06 : 0.02));
      bgGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      // Spawn soft expanding ripple rings on bass energy
      if (active && smoothBass > 0.34 && now - lastRingAt > 950 && rings.length < 4) {
        lastRingAt = now;
        rings.push({
          x: w * (0.2 + Math.random() * 0.6),
          y: h * (0.25 + Math.random() * 0.55),
          radius: 8,
          maxRadius: Math.min(w, h) * (0.24 + Math.random() * 0.18),
          alpha: 0.28 + smoothBass * 0.2,
          colorIdx: Math.random() < 0.5 ? 1 : 2,
        });
      }

      // Draw expanding harmonic rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.radius += 0.9 + smoothBass * 1.4;
        ring.alpha *= 0.985;
        if (ring.radius >= ring.maxRadius || ring.alpha < 0.01) {
          rings.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = rgbStr(palette[ring.colorIdx], ring.alpha);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Update particles
      const speedMult = active ? 0.9 + smoothBass * 1.15 : 0.32;
      const nodesForLines: Array<{ x: number; y: number; a: number; c: number }> = [];

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const energy = active ? (data[p.bandIdx] || 0.08) : 0.05;
        p.phase += p.phaseSpeed * (active ? 1 + energy * 0.8 : 0.5);

        p.x += p.vx * speedMult + Math.sin(p.phase + tick * 0.004) * (p.kind === 'bokeh' ? 0.16 : 0.32);
        p.y += p.vy * speedMult * (p.kind === 'ember' || p.kind === 'spark' ? 1 + energy * 0.8 : 1);

        if (p.y < -p.size * 3 || p.x < -p.size * 4 || p.x > w + p.size * 4) {
          particles[i] = createParticle(w, h, bars, true);
          continue;
        }

        const twinkle = 0.55 + 0.45 * Math.sin(p.phase * 1.7);
        const col = palette[p.colorIdx];
        const boost = 0.72 + energy * 0.95;

        if (p.kind === 'bokeh') {
          const rad = p.size * (0.9 + smoothBass * 0.25 + twinkle * 0.08);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          const a = p.alpha * twinkle * (active ? 1 + smoothBass * 0.6 : 0.6);
          g.addColorStop(0, rgbStr(col, a));
          g.addColorStop(0.55, rgbStr(col, a * 0.38));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'ember') {
          const rad = p.size * (0.85 + energy * 0.7);
          const a = Math.min(0.95, p.alpha * twinkle * boost);
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 3.1);
          halo.addColorStop(0, rgbStr(palette[3], a * 0.9));
          halo.addColorStop(0.35, rgbStr(col, a * 0.55));
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 3.1, 0, Math.PI * 2);
          ctx.fill();
          nodesForLines.push({ x: p.x, y: p.y, a: a * 0.22, c: p.colorIdx });
        } else if (p.kind === 'spark') {
          const a = Math.min(1, p.alpha * twinkle * boost);
          ctx.strokeStyle = rgbStr(col, a);
          ctx.lineWidth = Math.max(0.8, p.size * 0.65);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 6, p.y - p.vy * (4 + energy * 6));
          ctx.stroke();
        } else {
          const a = Math.min(0.92, p.alpha * twinkle * boost);
          ctx.fillStyle = rgbStr(p.colorIdx === 3 ? palette[3] : col, a);
          drawStar(p.x, p.y, p.size * (0.75 + energy * 0.45));
          nodesForLines.push({ x: p.x, y: p.y, a: a * 0.2, c: p.colorIdx });
        }
      }

      // Delicate glowing constellation threads connecting nearby particles
      const maxDist = 92;
      const maxDistSq = maxDist * maxDist;
      ctx.lineWidth = 0.7;
      for (let i = 0; i < nodesForLines.length; i++) {
        const a = nodesForLines[i];
        let connections = 0;
        for (let j = i + 1; j < nodesForLines.length && connections < 2; j++) {
          const b = nodesForLines[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < maxDistSq) {
            connections++;
            const fade = 1 - Math.sqrt(d2) / maxDist;
            ctx.strokeStyle = rgbStr(palette[a.c], Math.min(a.a, b.a) * fade);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    syncSize();
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [active, accentColor, bars]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
};
