// Canvas drawing helpers in the theme's palette: background, rounded
// rectangles, the player avatar, text and a standard HUD line. All take the
// context from the arena and use logical units.

import { ARENA_H, ARENA_W } from './geometry';
import { darken, FONT, lighten, PALETTE, rgba } from './colour';

export function fillBackground(c: CanvasRenderingContext2D, colour: string = PALETTE.bg): void {
  c.fillStyle = colour;
  c.fillRect(0, 0, ARENA_W, ARENA_H);
}

export function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

export function fillRoundRect(
  c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string,
): void {
  roundRectPath(c, x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

// A clean circle in the player's colour with a darker rim and a simple
// highlight. `alpha` makes ghosts; `scale` animates.
export function drawAvatar(
  c: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string,
  opts: { alpha?: number; scale?: number } = {},
): void {
  const r = radius * (opts.scale ?? 1);
  if (r <= 0) return;
  c.save();
  c.globalAlpha *= opts.alpha ?? 1;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = darken(colour, 0.3);
  c.fill();
  c.beginPath();
  c.arc(x, y - r * 0.06, r * 0.88, 0, Math.PI * 2);
  c.fillStyle = colour;
  c.fill();
  c.beginPath();
  c.ellipse(x - r * 0.3, y - r * 0.38, r * 0.34, r * 0.2, -0.6, 0, Math.PI * 2);
  c.fillStyle = rgba(lighten(colour, 0.7), 0.85);
  c.fill();
  c.restore();
}

// Another player, seen through the game channel: the avatar translucent, with
// the first letter of their name. Never drawn for the local player.
export function drawGhostAvatar(
  c: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string, name: string, alpha = 1,
): void {
  c.save();
  c.globalAlpha *= 0.55 * alpha;
  drawAvatar(c, x, y, radius, colour);
  c.restore();
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '';
  if (initial) {
    drawText(c, initial, x, y + radius * 0.06, { size: Math.round(radius * 1.05), colour: PALETTE.text, alpha: 0.9 * alpha });
  }
}

export interface TextOpts {
  size?: number;
  colour?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: number;
  alpha?: number;
}

export function drawText(c: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts = {}): void {
  c.save();
  c.font = `${o.weight ?? 800} ${o.size ?? 20}px ${FONT}`;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = o.baseline ?? 'middle';
  c.globalAlpha *= o.alpha ?? 1;
  c.fillStyle = o.colour ?? PALETTE.text;
  c.fillText(text, x, y);
  c.restore();
}

// The size (at most `size`) at which `text` is no wider than maxW. Fonts differ from phone to
// phone, so a headline that fits on one machine can run off its panel on another.
export function fitSize(c: CanvasRenderingContext2D, text: string, size: number, maxW: number, weight = 800): number {
  c.save();
  c.font = `${weight} ${size}px ${FONT}`;
  const w = c.measureText(text).width;
  c.restore();
  return w > maxW ? Math.max(8, Math.floor((size * maxW) / w)) : size;
}

// The standard line along the top of every arena game: a label on the left
// (usually the game's title) and a live value on the right (time, score).
export function drawHud(c: CanvasRenderingContext2D, left: string, right: string): void {
  drawText(c, left, 16, 26, { size: 15, colour: PALETTE.textDim, align: 'left' });
  drawText(c, right, ARENA_W - 16, 26, { size: 20, colour: PALETTE.text, align: 'right' });
}
