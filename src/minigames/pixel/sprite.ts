// Sprites as data: a Bitmap (rows of characters plus a key table) becomes a
// cached image, drawn with an optional team-ramp palette swap.

import { PAL, type TeamRamp } from './palette';
import { makeCanvas } from './canvas';
import type { Bitmap } from './rig/types';

type C = CanvasRenderingContext2D;

export interface Sprite {
  readonly bitmap: Bitmap;
  readonly w: number;
  readonly h: number;
  // Rendered images by ramp and flip; filled on first draw.
  readonly cache: Map<string, HTMLCanvasElement>;
}

export interface SpriteOpts {
  flip?: boolean;
  ramp?: TeamRamp;
  alpha?: number;
}

export function sprite(bitmap: Bitmap): Sprite {
  const w = bitmap.rows.reduce((m, r) => Math.max(m, r.length), 0);
  return { bitmap, w, h: bitmap.rows.length, cache: new Map() };
}

// Neutral ramp for a sprite drawn without one (a team key with no team).
const NO_TEAM: TeamRamp = { light: PAL.silver, mid: PAL.steel, dark: PAL.charcoal };

// One character of a bitmap row to a colour: the key table first, then the
// doc's shorthand ('A' = team light, 'B' = mid, 'C' = dark). null = transparent.
export function resolveKey(bitmap: Bitmap, ch: string, ramp: TeamRamp = NO_TEAM): string | null {
  if (ch === '.' || ch === ' ') return null;
  const key = bitmap.keys[ch] ?? (ch === 'A' ? 'teamLight' : ch === 'B' ? 'teamMid' : ch === 'C' ? 'teamDark' : undefined);
  if (key === undefined) return null;
  if (key === 'teamLight') return ramp.light;
  if (key === 'teamMid') return ramp.mid;
  if (key === 'teamDark') return ramp.dark;
  return PAL[key];
}

// The sprite's pixels as colours, row by row (pure, for tests and renderers).
export function spriteColours(bitmap: Bitmap, ramp?: TeamRamp): (string | null)[][] {
  return bitmap.rows.map((row) => Array.from(row, (ch) => resolveKey(bitmap, ch, ramp)));
}

function render(s: Sprite, ramp: TeamRamp | undefined, flip: boolean): HTMLCanvasElement {
  const canvas = makeCanvas(s.w, s.h);
  const g = canvas.getContext('2d')!;
  const grid = spriteColours(s.bitmap, ramp);
  for (let y = 0; y < s.h; y++) {
    const row = grid[y]!;
    for (let x = 0; x < s.w; x++) {
      const colour = row[x] ?? null;
      if (colour === null) continue;
      g.fillStyle = colour;
      g.fillRect(flip ? s.w - 1 - x : x, y, 1, 1);
    }
  }
  return canvas;
}

export function drawSprite(c: C, s: Sprite, x: number, y: number, opts: SpriteOpts = {}): void {
  const flip = opts.flip === true;
  const key = `${opts.ramp ? opts.ramp.mid : '-'}|${flip ? 1 : 0}`;
  let img = s.cache.get(key);
  if (!img) {
    img = render(s, opts.ramp, flip);
    s.cache.set(key, img);
  }
  const prev = c.globalAlpha;
  if (opts.alpha !== undefined) c.globalAlpha = opts.alpha;
  c.imageSmoothingEnabled = false;
  c.drawImage(img, Math.round(x), Math.round(y));
  c.globalAlpha = prev;
}
