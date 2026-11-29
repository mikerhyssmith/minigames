// Pure geometry shared by the kit: the logical arena size, how it fits into a
// container, and the tap test. No DOM, so it is unit-tested in Node.

export const ARENA_W = 360;
export const ARENA_H = 640;

export interface Point {
  x: number;
  y: number;
}

export interface ArenaLayout {
  scale: number;   // CSS pixels per logical unit
  offX: number;    // CSS pixels from the container's left edge to the arena's left edge
  offY: number;
  cssW: number;    // container size in CSS pixels
  cssH: number;
  dpr: number;
  pxW: number;     // canvas backing size in device pixels
  pxH: number;
}

// Fits the portrait arena into a container, centred, keeping the aspect ratio
// (letterboxed). The canvas fills the whole container; the arena is the part
// of it inside offX/offY and scale.
export function fitArena(cssW: number, cssH: number, dpr: number): ArenaLayout {
  const w = Math.max(1, cssW);
  const h = Math.max(1, cssH);
  const d = Math.min(3, Math.max(1, dpr || 1));
  const scale = Math.min(w / ARENA_W, h / ARENA_H);
  return {
    scale,
    offX: (w - ARENA_W * scale) / 2,
    offY: (h - ARENA_H * scale) / 2,
    cssW: w,
    cssH: h,
    dpr: d,
    pxW: Math.max(1, Math.round(w * d)),
    pxH: Math.max(1, Math.round(h * d)),
  };
}

// Client (CSS pixel) position relative to the canvas -> logical arena units.
// Not clamped: a touch in the letterbox gives values outside 0..ARENA_W/H.
export function toLogicalPoint(layout: ArenaLayout, localX: number, localY: number): Point {
  return { x: (localX - layout.offX) / layout.scale, y: (localY - layout.offY) / layout.scale };
}

export const TAP_MAX_MS = 350;
export const TAP_MAX_MOVE = 14; // CSS pixels

export function isTap(durationMs: number, movedPx: number): boolean {
  return durationMs <= TAP_MAX_MS && movedPx <= TAP_MAX_MOVE;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
