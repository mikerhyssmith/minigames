// What Order Up's phone and TV share: the eight ingredients, the buns and a burger built of them. One
// drawing of each, so that the ticket, the buttons, the plate and the TV cannot disagree.

import { PAL, rect } from '../pixel';
import type { Kind } from './logic';

type C = CanvasRenderingContext2D;

// A block with rounded corners: radius r, rows narrowing towards the top and bottom.
export function round(c: C, x: number, y: number, w: number, h: number, r: number, colour: string, rb = r): void {
  for (let i = 0; i < h; i++) {
    const top = i < r ? r - i - 0.5 : 0;
    const foot = h - 1 - i < rb ? rb - (h - 1 - i) - 0.5 : 0;
    const q = top > foot ? r : rb;
    const d = Math.max(top, foot);
    const inset = d > 0 ? Math.round(q - Math.sqrt(q * q - d * d)) : 0;
    rect(c, x + inset, y + i, w - inset * 2, 1, colour);
  }
}

// The same with a 1 px ink outline.
export function blob(c: C, x: number, y: number, w: number, h: number, r: number, fill: string, rb = r): void {
  round(c, x, y, w, h, r, PAL.ink, rb);
  round(c, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1), fill, Math.max(0, rb - 1));
}

// A wavy band, column by column: `wave` gives each column's drop.
function band(c: C, x: number, y: number, w: number, h: number, wave: (i: number) => number, fill: string, stripe: string): void {
  for (let i = -1; i <= w; i++) {
    const at = y + wave(Math.max(0, Math.min(w - 1, i)));
    rect(c, x + i, at, 1, h, PAL.ink);
    if (i < 0 || i === w) continue;
    rect(c, x + i, at + 1, 1, h - 2, fill);
    rect(c, x + i, at + Math.floor(h / 2) - (h < 6 ? 1 : 0), 1, Math.max(1, Math.floor(h / 6)), stripe);
  }
}

const zig = (i: number, period: number, deep: number): number => Math.round((Math.abs((i % period) / period - 0.5) * 2) * deep);

// One ingredient, w wide and h thick, its top left at (cx - w/2, y). Some hang or poke a little outside that.
export function layer(c: C, kind: Kind, cx: number, y: number, w: number, h: number): void {
  const x = Math.round(cx - w / 2);
  const deep = Math.max(1, Math.round(h / 5));
  switch (kind) {
    case 'patty': {
      blob(c, x, y, w, h, Math.floor(h / 2), PAL.leather);
      rect(c, x + 3, y + h - 3, w - 6, 2, PAL.skin4);
      for (let i = 5; i < w - 5; i += 7) rect(c, x + i, y + 2 + ((i >> 2) % 2), Math.min(3, w - 5 - i), Math.max(1, deep), PAL.skin4d);
      break;
    }
    case 'cheese': {
      // Thick enough in a stack to leave no daylight above it; thinner on a button, to show off its drips.
      const slab = h < 12 ? h - 1 : Math.round(h * 0.6);
      // It lies on what is under it, at the foot of its band.
      const top = y + h - slab;
      blob(c, x - 2, top, w + 4, slab, 1, PAL.yellow);
      // Pointed corners melting over whatever is below.
      for (const [at, wide, long] of [[0.22, 0.34, 0.75], [0.74, 0.24, 0.5]] as const) {
        const half = Math.round((w * wide) / 2);
        const drop = Math.round(h * long) + 1;
        const mid = x + Math.round(w * at);
        for (let i = 0; i <= drop; i++) {
          const r = Math.max(1, Math.round(half * (1 - i / (drop + 1))));
          rect(c, mid - r - 1, top + slab - 1 + i, r * 2 + 2, 1, PAL.ink);
          if (i < drop) rect(c, mid - r, top + slab - 1 + i, r * 2, 1, PAL.yellow);
        }
      }
      rect(c, x, top + 1, w, 1, PAL.white);
      for (const at of [0.45, 0.9]) rect(c, x + Math.round(w * at), top + Math.floor(slab / 2), 2, Math.max(1, deep - 1), PAL.gold);
      break;
    }
    case 'lettuce':
      band(c, x - 2, y, w + 4, h - deep + 1, (i) => zig(i, Math.max(6, Math.round(w / 7)), deep + 1), PAL.grass, PAL.good);
      break;
    case 'tomato': {
      const half = Math.floor(w / 2) + 1;
      for (const sx of [x, x + w - half]) {
        blob(c, sx, y, half, h, Math.floor(h / 2), PAL.bad);
        round(c, sx + 3, y + 2, half - 6, h - 4, Math.floor((h - 4) / 2), PAL.orange);
        for (let i = 6; i < half - 5; i += 5) rect(c, sx + i, y + Math.floor(h / 2) - 1, 2, 2, PAL.snow);
      }
      break;
    }
    case 'onion': {
      const each = Math.floor(w / 3) + 2;
      for (const sx of [x - 1, x + w - each + 1, x + Math.floor((w - each) / 2)]) {
        blob(c, sx, y, each, h, Math.floor(h / 2), PAL.piggyD);
        round(c, sx + 2, y + 2, each - 4, h - 4, Math.floor((h - 4) / 2), PAL.white);
        round(c, sx + 5, y + Math.floor(h / 2) - 1, each - 10, Math.max(2, h - 8), 1, PAL.lavender);
      }
      break;
    }
    case 'gherkin': {
      const each = Math.round(w * 0.38);
      // The middle one lies over the other two.
      for (const sx of [x, x + w - each, x + Math.floor((w - each) / 2)]) {
        blob(c, sx, y, each, h, Math.floor(h / 2), PAL.grassD);
        round(c, sx + 2, y + 2, each - 4, h - 4, Math.floor((h - 4) / 2), PAL.grass);
        for (let i = 4; i < each - 3; i += 3) rect(c, sx + i, y + Math.floor(h / 2) - 1 + ((i / 3) & 1), 1, 1, PAL.snow);
      }
      break;
    }
    case 'egg': {
      const white = Math.max(4, Math.round(h * 0.7));
      band(c, x, y + h - white - 1, w, white, (i) => zig(i + 3, Math.max(9, Math.round(w / 3)), deep), PAL.snow, PAL.snow);
      const yolk = Math.round(w * 0.36);
      const rise = h - 1;
      blob(c, Math.round(cx - yolk / 2), y - 1, yolk, rise, Math.floor(rise * 0.65), PAL.ballOrange, 2);
      round(c, Math.round(cx - yolk / 2) + 2, y + 1, yolk - 4, Math.max(1, rise - 5), 2, PAL.yellow);
      rect(c, Math.round(cx - yolk / 4), y + 1, 2, 1, PAL.white);
      break;
    }
    case 'bacon': {
      const strip = Math.max(4, Math.round(h * 0.65));
      const wave = (shift: number) => (i: number): number => zig(i + shift, Math.max(8, Math.round(w / 3.5)), deep + 1);
      band(c, x - 1, y + h - strip - deep, w + 2, strip, wave(5), PAL.track, PAL.piggy);
      band(c, x + 1, y - 1, w - 2, strip, wave(0), PAL.bad, PAL.piggy);
      break;
    }
  }
}

export function bunBottom(c: C, cx: number, y: number, w: number, h: number): void {
  const x = Math.round(cx - w / 2);
  blob(c, x, y, w, h, 1, PAL.wood, Math.floor(h * 0.6));
  rect(c, x + 2, y + 1, w - 4, Math.max(1, Math.floor(h / 4)), PAL.hairBlond);
}

export function bunTop(c: C, cx: number, y: number, w: number, h: number): void {
  const x = Math.round(cx - w / 2);
  blob(c, x, y, w, h, h - 3, PAL.wood, 2);
  rect(c, x + 3, y + h - 3, w - 6, 2, PAL.woodD);
  round(c, x + Math.round(w * 0.18), y + 2, Math.round(w * 0.42), Math.max(1, Math.round(h * 0.2)), 1, PAL.hairBlond);
  const seeds = w < 30 ? [[0.3, 0.4], [0.6, 0.3]] : [[0.22, 0.55], [0.36, 0.28], [0.5, 0.5], [0.64, 0.25], [0.76, 0.55]];
  for (const [sx, sy] of seeds) rect(c, x + Math.round(w * sx!), y + Math.round(h * sy!), w < 30 ? 1 : 2, 1, PAL.snow);
}

export const topHeight = (w: number): number => Math.round(w * 0.27);

// A burger standing on `base`, each layer `pitch` further up; `lid`: with its top bun. drop: how high the
// newest thing still is.
export function burger(c: C, cx: number, base: number, kinds: readonly Kind[], w: number, pitch: number, lid: boolean, drop = 0): void {
  bunBottom(c, cx, base - pitch, w, pitch + 1);
  kinds.forEach((kind, i) => layer(c, kind, cx, base - pitch * (i + 2) - (!lid && i === kinds.length - 1 ? drop : 0), w - 2, pitch + 1));
  if (lid) bunTop(c, cx, base - pitch * (kinds.length + 1) - topHeight(w) + 1 - drop, w, topHeight(w));
}

export function cross(c: C, cx: number, cy: number, r: number): void {
  for (let i = -r; i <= r; i++) {
    for (const s of [1, -1]) rect(c, cx + i - 2, cy + i * s - 2, 5, 5, PAL.ink);
  }
  for (let i = -r; i <= r; i++) {
    for (const s of [1, -1]) rect(c, cx + i - 1, cy + i * s - 1, 3, 3, PAL.bad);
  }
}
