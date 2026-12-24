import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../lib/audioEngine';
import type { PlayerSliderStyle } from '../types';

export interface MiniPlayerProgressBarProps {
  style: PlayerSliderStyle;
  progress: number;
  accentColor: string;
  isPlaying: boolean;
  isCapsule: boolean;
}

export const MiniPlayerProgressBar: React.FC<MiniPlayerProgressBarProps> = ({
  style,
  progress,
  accentColor,
  isPlaying,
  isCapsule,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef(progress);
  const playingRef = useRef(isPlaying);
  const accentRef = useRef(accentColor);
  const styleRef = useRef<PlayerSliderStyle>(style);

  useEffect(() => {
    progressRef.current = Math.min(1, Math.max(0, progress));
  }, [progress]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    accentRef.current = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : '#7ccbf0';
  }, [accentColor]);

  useEffect(() => {
    styleRef.current = style || 'neon_glow';
  }, [style]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let phase = 0;
    let smoothEnergy = 0;
    let lastTs = performance.now();
    let rafId = 0;
    let disposed = false;

    const drawFrame = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 260;
      const h = canvas.clientHeight || 8;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const playing = playingRef.current;
      const accent = accentRef.current;
      const prog = progressRef.current;
      const curStyle = styleRef.current;
      const midY = h * 0.56;
      const padX = 2;
      const span = Math.max(8, w - padX * 2);
      const fillX = padX + prog * span;
      const endX = padX + span;

      let freq: Uint8Array | number[] = [];
      if (playing && !prefersReducedMotion) {
        try {
          freq = audioEngine.getFrequencyData(24);
          let sum = 0;
          for (let i = 0; i < Math.min(12, freq.length); i++) sum += freq[i] || 0;
          const e = freq.length ? sum / Math.min(12, freq.length) : 0;
          smoothEnergy += (e - smoothEnergy) * Math.min(1, dt * 9);
        } catch {
          smoothEnergy *= 0.9;
        }
        phase += dt * (4.2 + smoothEnergy * 2.4);
      } else {
        smoothEnergy *= 0.85;
      }

      const drawTrack = (alpha = 0.14, lineW = 2) => {
        ctx.save();
        ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
        ctx.lineWidth = lineW;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(padX, midY);
        ctx.lineTo(endX, midY);
        ctx.stroke();
        ctx.restore();
      };

      const drawWave = (amp: number, freqMul: number, lineW: number, glow: boolean) => {
        drawTrack(0.12, 1.5);
        if (prog <= 0.002) return;
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = lineW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (glow) {
          ctx.shadowColor = accent;
          ctx.shadowBlur = 6;
        }
        ctx.beginPath();
        const steps = Math.max(8, Math.floor((fillX - padX) / 2.5));
        for (let i = 0; i <= steps; i++) {
          const x = padX + ((fillX - padX) * i) / steps;
          const y = midY + Math.sin(x * freqMul - phase) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      switch (curStyle) {
        case 'slim': {
          drawTrack(0.12, 1.25);
          ctx.save();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(padX, midY);
          ctx.lineTo(fillX, midY);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'capsule': {
          drawTrack(0.15, 3);
          if (prog > 0.002) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.restore();
          }
          break;
        }
        case 'material': {
          drawTrack(0.16, 2.5);
          if (prog > 0.002) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(Math.max(padX, fillX - 3), midY);
            ctx.stroke();
            ctx.restore();
          }
          ctx.save();
          ctx.fillStyle = accent;
          ctx.fillRect(Math.max(padX, Math.min(endX - 2, fillX - 1)), 1, 2, h - 2);
          ctx.restore();
          break;
        }
        case 'wavy': {
          const amp = playing ? 1.85 + smoothEnergy * 0.7 : 1.0;
          drawWave(amp, 0.24, 1.9, false);
          ctx.save();
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(fillX, midY, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'squiggly': {
          const amp = playing ? 2.15 + smoothEnergy * 0.9 : 1.1;
          drawWave(amp, 0.34, 1.75, true);
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.max(padX, Math.min(endX - 2, fillX - 0.9)), 1.5, 1.8, h - 2.5);
          ctx.restore();
          break;
        }
        case 'gradient_flow': {
          drawTrack(0.14, 2.5);
          if (prog > 0.002) {
            const grad = ctx.createLinearGradient(padX, 0, Math.max(padX + 20, fillX), 0);
            const shift = (Math.sin(phase * 0.45) + 1) * 0.5;
            grad.addColorStop(0, accent);
            grad.addColorStop(0.5, shift > 0.5 ? '#ffffff' : '#c084fc');
            grad.addColorStop(1, accent);
            ctx.save();
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'round';
            ctx.shadowColor = accent;
            ctx.shadowBlur = playing ? 7 : 3;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(fillX, midY, 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          break;
        }
        case 'star_cosmic': {
          drawTrack(0.14, 2);
          if (prog > 0.002) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            ctx.shadowColor = accent;
            ctx.shadowBlur = 6;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.shadowBlur = 0;
            const starCount = Math.min(10, Math.max(2, Math.floor((fillX - padX) / 18)));
            for (let i = 0; i < starCount; i++) {
              const sx = padX + ((fillX - padX) * (i + 0.4)) / starCount;
              const tw = 0.5 + 0.5 * Math.sin(phase * 1.4 + i * 2.3);
              const sy = 2 + (i % 2) * (h - 4);
              ctx.fillStyle = `rgba(255,255,255,${0.35 + tw * 0.65})`;
              ctx.beginPath();
              ctx.arc(sx, sy, 0.8 + tw * 0.8, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(fillX, midY, 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          break;
        }
        case 'liquid_lava': {
          drawTrack(0.12, 2);
          if (prog > 0.002) {
            ctx.save();
            ctx.fillStyle = accent;
            ctx.shadowColor = accent;
            ctx.shadowBlur = playing ? 6 : 2;
            const blobs = Math.max(4, Math.floor((fillX - padX) / 10));
            for (let i = 0; i <= blobs; i++) {
              const bx = padX + ((fillX - padX) * i) / blobs;
              const wave = Math.sin(phase * 0.9 + i * 0.95);
              const r = 1.6 + (wave + 1) * 0.75;
              ctx.beginPath();
              ctx.arc(bx, midY + wave * 0.7, r, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          break;
        }
        case 'audio_visualizer': {
          const barW = 2;
          const gap = 2;
          const step = barW + gap;
          const count = Math.floor(span / step);
          for (let i = 0; i < count; i++) {
            const bx = padX + i * step;
            const active = bx <= fillX;
            const bin = freq.length ? (freq[i % freq.length] || 0) : 0;
            const synth = 0.25 + 0.75 * Math.abs(Math.sin(phase * 1.15 + i * 0.65));
            const level = playing ? Math.min(1, Math.max(0.18, bin > 0.02 ? bin * 1.15 : synth * 0.85)) : 0.28 + 0.25 * Math.abs(Math.sin(i * 0.9));
            const bh = Math.max(2, level * (h - 1));
            ctx.fillStyle = active ? accent : 'rgba(255,255,255,0.16)';
            ctx.fillRect(bx, h - bh, barW, bh);
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.max(padX, Math.min(endX - 1.5, fillX - 0.75)), 0.5, 1.5, h - 0.5);
          break;
        }
        case 'retro_dot_matrix': {
          const step = 4;
          const cols = Math.floor(span / step);
          for (let i = 0; i < cols; i++) {
            const dx = padX + i * step;
            const active = dx <= fillX;
            ctx.fillStyle = active ? accent : 'rgba(255,255,255,0.14)';
            ctx.fillRect(dx, midY - 2.3, 2.2, 1.6);
            ctx.fillRect(dx, midY + 0.5, 2.2, 1.6);
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(fillX, midY, 2.2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'vinyl_groove': {
          for (let row = -1; row <= 1; row++) {
            const ry = midY + row * 1.7;
            ctx.strokeStyle = 'rgba(255,255,255,0.14)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(padX, ry);
            ctx.lineTo(endX, ry);
            ctx.stroke();
            if (prog > 0.002) {
              ctx.strokeStyle = row === 0 ? '#ffffff' : accent;
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(padX, ry);
              ctx.lineTo(fillX, ry);
              ctx.stroke();
            }
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.max(padX, Math.min(endX - 3, fillX - 1.5)), 1, 3, h - 2);
          break;
        }
        case 'cyber_beam': {
          drawTrack(0.12, 2);
          if (prog > 0.002) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.6;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 9;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 1;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.arc(fillX, midY, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(Math.max(padX, Math.min(endX - 2, fillX - 0.8)), 0.5, 1.6, h - 1);
            ctx.restore();
          }
          break;
        }
        case 'neon_glow':
        default: {
          drawTrack(0.14, 2);
          if (prog > 0.002) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.shadowColor = accent;
            ctx.shadowBlur = playing ? 10 : 6;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 1;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(padX, midY);
            ctx.lineTo(fillX, midY);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = accent;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(fillX, midY, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          break;
        }
      }

      if (playing && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [style, isPlaying, progress, accentColor]);

  return (
    <div
      className={`absolute bottom-0 h-[8px] overflow-hidden pointer-events-none ${
        isCapsule ? 'inset-x-5' : 'inset-x-1.5'
      }`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};
