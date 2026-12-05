// Shape primitives. Everything rounds to whole art pixels, so nothing can
// land between pixels (docs/art.md, "The pixel grid").

import { ALPHA, PAL } from './palette';

type C = CanvasRenderingContext2D;

export function rect(c: C, x: number, y: number, w: number, h: number, colour: string): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const w0 = Math.round(x + w) - x0;
  const h0 = Math.round(y + h) - y0;
  if (w0 <= 0 || h0 <= 0) return;
  c.fillStyle = colour;
  c.fillRect(x0, y0, w0, h0);
}

// Bresenham, one px wide.
export function line(c: C, x0: number, y0: number, x1: number, y1: number, colour: string): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const ex = Math.round(x1);
  const ey = Math.round(y1);
  const dx = Math.abs(ex - x);
  const dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1;
  const sy = y < ey ? 1 : -1;
  let err = dx + dy;
  c.fillStyle = colour;
  for (;;) {
    c.fillRect(x, y, 1, 1);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

// Half-width of the disc of radius r on row dy (-1 if the row is empty).
// A pixel is in when dx^2 + dy^2 <= r^2 + r, which gives round small discs.
export function discHalfWidth(r: number, dy: number): number {
  const lim = r * r + r - dy * dy;
  if (lim < 0) return -1;
  return Math.floor(Math.sqrt(lim));
}

export function circle(c: C, cx: number, cy: number, r: number, colour: string, filled = true): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  const rad = Math.max(0, Math.round(r));
  c.fillStyle = colour;
  for (let dy = -rad; dy <= rad; dy++) {
    const outer = discHalfWidth(rad, dy);
    if (outer < 0) continue;
    const inner = !filled && rad > 0 && Math.abs(dy) <= rad - 1 ? discHalfWidth(rad - 1, dy) : -1;
    if (inner < 0) {
      c.fillRect(x - outer, y + dy, outer * 2 + 1, 1);
    } else {
      c.fillRect(x - outer, y + dy, outer - inner, 1);
      c.fillRect(x + inner + 1, y + dy, outer - inner, 1);
    }
  }
}

// A 2 x 2 checker between two colours. The pattern is anchored to the grid
// (not to x, y), so neighbouring dithers line up.
export function dither(c: C, x: number, y: number, w: number, h: number, a: string, b: string): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = x0 + Math.round(w);
  const y1 = y0 + Math.round(h);
  if (x1 <= x0 || y1 <= y0) return;
  rect(c, x0, y0, x1 - x0, y1 - y0, a);
  c.fillStyle = b;
  for (let cy = Math.floor(y0 / 2) * 2; cy < y1; cy += 2) {
    for (let cx = Math.floor(x0 / 2) * 2; cx < x1; cx += 2) {
      if ((cx / 2 + cy / 2) % 2 === 0) continue;
      const bx = Math.max(cx, x0);
      const by = Math.max(cy, y0);
      const bw = Math.min(cx + 2, x1) - bx;
      const bh = Math.min(cy + 2, y1) - by;
      if (bw > 0 && bh > 0) c.fillRect(bx, by, bw, bh);
    }
  }
}

// The 2 px tall ellipse under a standing figure: cx is its centre, y its top row.
export function shadow(c: C, cx: number, y: number, w: number): void {
  const width = Math.max(2, Math.round(w));
  const left = Math.round(cx) - Math.floor(width / 2);
  const top = Math.round(y);
  const prev = c.globalAlpha;
  c.globalAlpha = ALPHA.shadow;
  c.fillStyle = PAL.ink;
  c.fillRect(left + 1, top, width - 2, 1);
  c.fillRect(left, top + 1, width, 1);
  c.globalAlpha = prev;
}
