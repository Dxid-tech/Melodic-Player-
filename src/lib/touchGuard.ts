import type React from 'react';

let lastGlobalScrollTs = 0;
let lastLongPressTs = 0;
let listenersAttached = false;

export function markLongPressFired() {
  lastLongPressTs = Date.now();
}

export function wasRecentLongPress(windowMs = 650): boolean {
  return Date.now() - lastLongPressTs < windowMs;
}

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
  /** Cooldown window in ms after any scroll event where taps are ignored (default: 90ms). */
  scrollCooldownMs?: number;
  /** Maximum hold duration in ms for a tap to remain valid (default: 700ms). */
  maxDurationMs?: number;
}

/**
 * Suppresses accidental clicks fired while scrolling vertically, swiping
 * horizontal carousels, after a long-press gesture, or resting a thumb during page ticks.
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
      if (wasRecentLongPress(650)) {
        e.preventDefault();
        e.stopPropagation();
        activeGesture.active = false;
        activeGesture.moved = false;
        return;
      }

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

export interface LongPressOptions {
  /** Hold duration in ms before triggering long press (default: 420ms). */
  delayMs?: number;
  /** Movement tolerance in px before canceling hold (default: 10px). */
  moveTolerancePx?: number;
  /** Whether to stop event propagation when triggering (default: true). */
  stopPropagation?: boolean;
}

const longPressTimers = new WeakMap<EventTarget, number>();
const longPressOrigins = new WeakMap<EventTarget, { x: number; y: number }>();

function clearTargetTimer(target: EventTarget | null) {
  if (!target) return;
  const id = longPressTimers.get(target);
  if (id !== undefined) {
    window.clearTimeout(id);
    longPressTimers.delete(target);
  }
  longPressOrigins.delete(target);
}

/**
 * Adds smooth press-and-hold (plus right-click / contextmenu) behavior to any
 * cover art or card while canceling on scroll/drag and suppressing the trailing click.
 */
export function createLongPressHandlers<T extends HTMLElement = HTMLElement>(
  onLongPress: () => void,
  options: LongPressOptions = {}
) {
  ensureGlobalTouchAndScrollListeners();

  const delayMs = options.delayMs ?? 420;
  const moveTolerancePx = options.moveTolerancePx ?? 10;
  const stopPropagation = options.stopPropagation ?? true;

  const fire = (target: EventTarget | null) => {
    clearTargetTimer(target);
    markLongPressFired();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(18);
      } catch {
        // Ignore blocked vibrate calls
      }
    }
    onLongPress();
  };

  return {
    onPointerDown: (e: React.PointerEvent<T>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.currentTarget;
      clearTargetTimer(target);
      const scrollStart = lastGlobalScrollTs;
      longPressOrigins.set(target, { x: e.clientX, y: e.clientY });
      const timerId = window.setTimeout(() => {
        if (lastGlobalScrollTs > scrollStart) {
          clearTargetTimer(target);
          return;
        }
        fire(target);
      }, delayMs);
      longPressTimers.set(target, timerId);
    },
    onPointerMove: (e: React.PointerEvent<T>) => {
      const target = e.currentTarget;
      const origin = longPressOrigins.get(target);
      if (!origin) return;
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > moveTolerancePx) {
        clearTargetTimer(target);
      }
    },
    onPointerUp: (e: React.PointerEvent<T>) => {
      clearTargetTimer(e.currentTarget);
    },
    onPointerLeave: (e: React.PointerEvent<T>) => {
      clearTargetTimer(e.currentTarget);
    },
    onPointerCancel: (e: React.PointerEvent<T>) => {
      clearTargetTimer(e.currentTarget);
    },
    onContextMenu: (e: React.MouseEvent<T>) => {
      e.preventDefault();
      if (stopPropagation) e.stopPropagation();
      fire(e.currentTarget);
    },
  };
}

/**
 * Combines calm tap and press-and-hold handlers for cards/rows where a normal
 * tap opens or plays, and pressing & holding opens characteristics & options.
 */
export function createTapAndLongPressHandlers<T extends HTMLElement = HTMLElement>(
  onTap: (e: React.SyntheticEvent<T>) => void,
  onLongPress: () => void,
  tapOptions?: CalmTapOptions,
  longPressOptions?: LongPressOptions
) {
  const tap = createCalmTapHandler<T>(onTap, tapOptions);
  const hold = createLongPressHandlers<T>(onLongPress, longPressOptions);
  return {
    ...tap,
    ...hold,
    style: {
      WebkitTouchCallout: 'none' as const,
      WebkitUserSelect: 'none' as const,
    },
  };
}
