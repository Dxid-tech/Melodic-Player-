import type React from 'react';

let lastGlobalScrollTs = 0;
let listenersAttached = false;

const activeGesture = {
  active: false,
  startX: 0,
  startY: 0,
  startTime: 0,
  scrollAtStart: 0,
  moved: false,
};

function ensureGlobalTouchAndScrollListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  const markScroll = () => {
    lastGlobalScrollTs = Date.now();
    if (activeGesture.active) {
      activeGesture.moved = true;
    }
  };

  const onStart = (x: number, y: number) => {
    activeGesture.active = true;
    activeGesture.startX = x;
    activeGesture.startY = y;
    activeGesture.startTime = Date.now();
    activeGesture.scrollAtStart = lastGlobalScrollTs;
    activeGesture.moved = false;
  };

  const onMove = (x: number, y: number) => {
    if (!activeGesture.active || activeGesture.moved) return;
    if (Math.hypot(x - activeGesture.startX, y - activeGesture.startY) > 10) {
      activeGesture.moved = true;
    }
  };

  window.addEventListener('scroll', markScroll, { capture: true, passive: true });
  window.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      if (t) onStart(t.clientX, t.clientY);
    },
    { capture: true, passive: true }
  );
  window.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (t) onMove(t.clientX, t.clientY);
    },
    { capture: true, passive: true }
  );
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') return;
      if (e.button !== 0) return;
      onStart(e.clientX, e.clientY);
    },
    { capture: true, passive: true }
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      onMove(e.clientX, e.clientY);
    },
    { capture: true, passive: true }
  );
}

export interface CalmTapOptions {
  /** Cooldown window in ms after any scroll event where taps are ignored (default: 240ms). */
  scrollCooldownMs?: number;
  /** Maximum hold duration in ms for a tap to remain valid (default: 700ms). */
  maxDurationMs?: number;
}

/**
 * Suppresses accidental clicks fired while scrolling vertically, swiping
 * horizontal carousels, or resting a thumb during page ticks/re-renders.
 */
export function createCalmTapHandler<T extends HTMLElement = HTMLElement>(
  onTap: (e: React.SyntheticEvent<T>) => void,
  options: CalmTapOptions = {}
) {
  ensureGlobalTouchAndScrollListeners();

  const scrollCooldownMs = options.scrollCooldownMs ?? 90;
  const maxDurationMs = options.maxDurationMs ?? 700;

  return {
    onClick: (e: React.MouseEvent<T>) => {
      const now = Date.now();
      const scrolledRecently = now - lastGlobalScrollTs < scrollCooldownMs;
      const scrolledDuringTouch =
        activeGesture.active &&
        lastGlobalScrollTs > activeGesture.scrollAtStart &&
        lastGlobalScrollTs - activeGesture.startTime > 20;
      const heldTooLong =
        activeGesture.active && now - activeGesture.startTime > maxDurationMs;

      if (activeGesture.moved || (scrolledRecently && scrolledDuringTouch) || heldTooLong) {
        e.preventDefault();
        e.stopPropagation();
        activeGesture.active = false;
        activeGesture.moved = false;
        return;
      }

      activeGesture.active = false;
      activeGesture.moved = false;
      onTap(e);
    },
    onKeyDown: (e: React.KeyboardEvent<T>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onTap(e);
      }
    },
  };
}
