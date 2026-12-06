import { useEffect, useRef } from 'react';

/**
 * Returns normalized delta-time relative to a 60Hz reference frame (16.6667ms).
 * At 120fps, dt = ~0.5; at 144fps, dt = ~0.417; at 240fps, dt = ~0.25.
 * Lower bound 0.08 prevents speed-up on high-refresh monitors; upper bound 2.5 prevents tab-switch jumps.
 */
export function computeDelta60(now: number, lastTime: number): number {
  const elapsedMs = now - lastTime;
  if (elapsedMs <= 0) return 0.5;
  return Math.min(2.5, Math.max(0.08, elapsedMs / 16.6667));
}

/**
 * Acquires a HiDPI, low-latency 2D context (`desynchronized: true` when supported)
 * and resizes the backing store only when logical size or DPR changes.
 */
export function prepareCanvas2d(
  canvas: HTMLCanvasElement | null,
  logicalW: number,
  logicalH: number,
  opaque = true
): CanvasRenderingContext2D | null {
  if (!canvas) return null;
  let ctx = canvas.getContext('2d', { alpha: !opaque, desynchronized: true });
  if (!ctx) {
    ctx = canvas.getContext('2d');
  }
  if (!ctx) return null;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetW = Math.round(logicalW * dpr);
  const targetH = Math.round(logicalH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/**
 * Drives a progress bar DOM element via GPU-composited `transform: scaleX(...)` at native display FPS (120Hz+)
 * without triggering React re-renders every frame.
 */
export function useSmoothCountdownBar(
  barRef: React.RefObject<HTMLDivElement | null>,
  secondsLeft: number,
  totalSeconds: number,
  active: boolean,
  resetKey?: string | number
): void {
  const anchorRef = useRef<{ sec: number; at: number }>({
    sec: secondsLeft,
    at: performance.now(),
  });

  useEffect(() => {
    anchorRef.current = { sec: secondsLeft, at: performance.now() };
  }, [secondsLeft, resetKey]);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;

    if (!active || totalSeconds <= 0) {
      const ratio = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
      el.style.transform = `scaleX(${ratio})`;
      return;
    }

    let raf = 0;
    const render = (now: number) => {
      const elapsedSec = (now - anchorRef.current.at) / 1000;
      const smoothRemaining = Math.max(0, anchorRef.current.sec - elapsedSec);
      const ratio = Math.max(0, Math.min(1, smoothRemaining / totalSeconds));
      el.style.transform = `scaleX(${ratio.toFixed(4)})`;
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [barRef, active, totalSeconds, secondsLeft, resetKey]);
}
