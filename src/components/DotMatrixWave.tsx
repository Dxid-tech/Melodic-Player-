import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../lib/audioEngine';

interface DotMatrixWaveProps {
  isPlaying: boolean;
  accentColor?: string;
  className?: string;
}

export const DotMatrixWave: React.FC<DotMatrixWaveProps> = ({
  isPlaying,
  className = 'w-full h-56 sm:h-64',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(isPlaying);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0.6;
    let smoothEnergy = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 340;
      const height = canvas.clientHeight || 220;

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      let targetEnergy = 0;
      if (playingRef.current) {
        const freq = audioEngine.getFrequencyData();
        if (freq && freq.length > 0) {
          let sum = 0;
          const bins = Math.min(18, freq.length);
          for (let i = 0; i < bins; i++) sum += freq[i];
          targetEnergy = sum / bins;
        }
        if (targetEnergy < 0.04) {
          targetEnergy = 0.2 + 0.12 * Math.sin(phase * 1.9);
        }
      }

      smoothEnergy += (targetEnergy - smoothEnergy) * 0.14;
      if (!prefersReducedMotion) {
        phase += playingRef.current ? 0.032 + smoothEnergy * 0.035 : 0.008;
      }

      const spacing = width < 400 ? 7.2 : 8.2;
      const cols = Math.floor(width / spacing);
      const rows = Math.floor(height / spacing);
      const offsetX = (width - (cols - 1) * spacing) / 2;
      const offsetY = (height - (rows - 1) * spacing) / 2;

      const cx = (cols - 1) / 2;
      const cy = (rows - 1) / 2;

      for (let r = 0; r < rows; r++) {
        const ny = (r - cy) / (rows * 0.44);
        for (let c = 0; c < cols; c++) {
          const nx = (c - cx) / (cols * 0.44);

          // Organic sculpted cloud / audio wave field with dual peaks
          const angle = Math.atan2(ny, nx);
          const waveContour =
            0.16 * Math.sin(nx * 3.1 + phase) +
            0.13 * Math.cos(ny * 2.7 - phase * 0.85) +
            0.11 * Math.sin(angle * 3 + phase * 0.7) +
            0.09 * Math.cos(nx * 5.2 - ny * 3.4 + phase * 1.15);

          const energyBoost = smoothEnergy * 0.24;
          const dist = Math.sqrt(nx * nx * 0.82 + ny * ny * 1.38) - waveContour - energyBoost;

          // Smooth falloff from dense white center to faint outer halftone edges
          const density = 1 - Math.max(0, Math.min(1, (dist - 0.18) / 0.72));
          if (density <= 0.02) continue;

          const eased = Math.pow(density, 1.35);
          const maxRadius = spacing * 0.39;
          const radius = Math.max(0.55, eased * maxRadius);
          const alpha = Math.min(0.98, 0.12 + eased * 0.88);

          ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(offsetX + c * spacing, offsetY + r * spacing, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
};
