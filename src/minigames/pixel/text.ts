// Text in the bitmap font, whole-number scales only.

import { CELL_H, CELL_W, glyphRuns } from './font';
import { PAL } from './palette';

type C = CanvasRenderingContext2D;

export interface TextOpts {
  colour?: string;
  scale?: number;                       // whole numbers; 1 for labels, 2 headlines, 3 to 6 big numbers
  align?: 'left' | 'center' | 'right';
  shadow?: boolean;                     // an ink copy below, offset by the scale (k px at kx)
}

function wholeScale(scale: number | undefined): number {
  return Math.max(1, Math.round(scale ?? 1));
}

// Width of the drawn pixels (no trailing gap) in art pixels.
export function textWidth(str: string, scale = 1): number {
  const n = Array.from(str).length;
  return n === 0 ? 0 : (n * CELL_W - 1) * wholeScale(scale);
}

// Height of a line (the full cell, descenders included).
export function textHeight(scale = 1): number {
  return CELL_H * wholeScale(scale);
}

function paint(c: C, str: string, x: number, y: number, scale: number, colour: string): void {
  c.fillStyle = colour;
  let gx = x;
  for (const ch of str) {
    for (const [row, from, len] of glyphRuns(ch)) c.fillRect(gx + from * scale, y + row * scale, len * scale, scale);
    gx += CELL_W * scale;
  }
}

// Draws `str` with its top-left (or centre / right edge, per align) at x, y.
export function text(c: C, str: string, x: number, y: number, opts: TextOpts = {}): void {
  const scale = wholeScale(opts.scale);
  const width = textWidth(str, scale);
  let left = Math.round(x);
  if (opts.align === 'center') left = Math.round(x - width / 2);
  else if (opts.align === 'right') left = Math.round(x - width);
  const top = Math.round(y);
  if (opts.shadow) paint(c, str, left, top + scale, scale, PAL.ink);
  paint(c, str, left, top, scale, opts.colour ?? PAL.white);
}
