// What the phone and the TV both draw for Full Tray: the dining room, the plates, the waiter and the smashes.

import type { CharacterId } from '../../shared/characters';
import { PAL, circle, drawCharacter, getCharacterDef, rect } from '../pixel';
import type { Anim, Pose, XY } from '../pixel/rig/types';
import { type Fall, type Plate, fallAt, offset } from './logic';

type C = CanvasRenderingContext2D;

// Rim, side and underside of each colour of plate.
const CHINA: readonly (readonly [string, string, string])[] = [
  [PAL.white, PAL.snow, PAL.snowShade],
  [PAL.piggy, PAL.pink, PAL.piggyD],
  [PAL.white, PAL.yellow, PAL.gold],
  [PAL.sky, PAL.blue, PAL.waterD],
  [PAL.ice, PAL.teal, PAL.waterD],
  [PAL.yellow, PAL.orange, PAL.track],
];

// The room behind, sliding past. Everything in it is dim: only the plates are bright.
export function restaurant(c: C, w: number, h: number, floor: number, scroll: number): void {
  rect(c, 0, 0, w, floor, PAL.night);
  for (let x = -(Math.floor(scroll / 2) % 24); x < w; x += 24) rect(c, x, 0, 10, floor - 30, PAL.navy);
  rect(c, 0, floor - 30, w, 30, PAL.indigo);
  rect(c, 0, floor - 30, w, 2, PAL.slate);
  rect(c, 0, floor, w, h - floor, PAL.leather);
  rect(c, 0, floor, w, 1, PAL.ink);
  for (let y = floor + 9; y < h; y += 12) rect(c, 0, y, w, 1, PAL.skin4d);
  for (let x = -(Math.floor(scroll) % 34); x < w; x += 34) rect(c, x, floor + 1, 1, h - floor, PAL.skin4d);
  const gap = 108;
  for (let i = Math.floor(scroll / gap) - 1; i * gap - scroll < w + gap; i++) {
    const x = Math.round(i * gap - scroll) + 30;
    const lamp = Math.round(floor * 0.34);
    rect(c, x + 54, 0, 1, lamp, PAL.indigo);
    rect(c, x + 51, lamp, 7, 2, PAL.leather);
    rect(c, x + 48, lamp + 2, 13, 3, PAL.leather);
    rect(c, x + 52, lamp + 5, 5, 2, PAL.gold);
    // A table with a diner each side.
    for (const side of [-1, 1]) {
      const dx = x + side * 24;
      const shirt = (i + side) & 1 ? PAL.slate : PAL.steel;
      circle(c, dx, floor - 33, 6, PAL.ink);
      circle(c, dx, floor - 33, 5, shirt);
      rect(c, dx - 8, floor - 26, 17, 20, PAL.ink);
      rect(c, dx - 7, floor - 25, 15, 18, shirt);
      rect(c, dx + side * 7 - 1, floor - 26, 3, 26, PAL.woodD);
    }
    rect(c, x - 17, floor - 18, 35, 5, PAL.ink);
    rect(c, x - 16, floor - 17, 33, 3, PAL.woodD);
    rect(c, x - 2, floor - 13, 5, 13, PAL.ink);
    rect(c, x - 8, floor - 1, 17, 2, PAL.ink);
    rect(c, x, floor - 24, 2, 6, PAL.lavender);
    rect(c, x, floor - 27, 2, 3, PAL.orange);
  }
}

// One plate, its underside at y, `h` px thick (5 on the phone, 2 on the TV).
export function plate(c: C, cx: number, y: number, w: number, h: number, colour: number, warn = false): void {
  const [rim, side, under] = CHINA[colour] ?? CHINA[0]!;
  const x = Math.round(cx - w / 2);
  if (h < 4) {
    rect(c, x - 1, y - h, w + 2, h, PAL.ink);
    rect(c, x, y - h, w, 1, warn ? PAL.bad : side);
    rect(c, x + 2, y - 1, w - 4, 1, under);
    return;
  }
  rect(c, x + 1, y - 5, w - 2, 1, PAL.ink);
  rect(c, x - 1, y - 4, w + 2, 2, PAL.ink);
  rect(c, x, y - 4, w, 1, warn ? PAL.bad : rim);
  rect(c, x, y - 3, w, 1, side);
  rect(c, x + 2, y - 2, w - 4, 1, under);
  rect(c, x + 2, y - 2, 1, 1, PAL.ink);
  rect(c, x + w - 3, y - 2, 1, 1, PAL.ink);
  rect(c, x + 5, y - 1, w - 10, 1, PAL.ink);
}

// A dome: ink outline, then rows of the given colours from the top, each a little wider.
function mound(c: C, cx: number, y: number, rows: readonly (readonly [number, string])[]): void {
  const top = y - rows.length;
  rows.forEach(([w], i) => rect(c, cx - w / 2 - 1, top + i - 1, w + 2, 2, PAL.ink));
  rows.forEach(([w, colour], i) => rect(c, cx - w / 2, top + i, w, 1, colour));
}

// What is served on the top plate, standing on y.
export function food(c: C, cx: number, y: number, kind: number): void {
  const x = Math.round(cx);
  if (kind === 1) {
    mound(c, x, y, [[8, PAL.wood], [14, PAL.wood], [16, PAL.wood], [18, PAL.good], [16, PAL.bad], [18, PAL.leather], [16, PAL.wood], [14, PAL.woodD]]);
    for (const [dx, dy] of [[-3, 7], [2, 8], [4, 6]] as const) rect(c, x + dx, y - dy, 1, 1, PAL.snow);
    rect(c, x + 3, y - 3, 4, 2, PAL.yellow);
  } else if (kind === 2) {
    mound(c, x, y, [[6, PAL.good], [14, PAL.good], [18, PAL.grass], [22, PAL.good], [20, PAL.grassD]]);
    for (const [dx, dy] of [[-7, 3], [1, 5], [6, 3]] as const) rect(c, x + dx, y - dy, 3, 2, PAL.bad);
    rect(c, x - 2, y - 2, 3, 2, PAL.yellow);
  } else if (kind === 3) {
    mound(c, x, y, [[16, PAL.white], [16, PAL.piggy], [16, PAL.hairBlond], [16, PAL.pink], [16, PAL.hairBlond], [16, PAL.woodD]]);
    for (const dx of [-6, -1, 5]) rect(c, x + dx, y - 5, 2, 2, PAL.white);
    rect(c, x - 2, y - 10, 4, 3, PAL.ink);
    rect(c, x - 1, y - 9, 2, 2, PAL.bad);
    rect(c, x + 1, y - 11, 1, 2, PAL.grassD);
  }
}

// A bit of what was on a covered plate, hanging over its edge.
const SCRAP = [null, PAL.yellow, PAL.good, PAL.pink] as const;

export interface Stack {
  x: number;       // the tray's middle
  y: number;       // its top
  lean: number;
  w: number;       // a plate's width
  h: number;       // and thickness
  k: number;       // how much of the phone's sideways offset
  warn?: boolean;
  jitter?: number; // ms, while the pile rattles
}

// Where plate i of n is drawn: the rules' own curve.
export function standAt(s: Stack, i: number, n: number): { x: number; y: number } {
  const shake = s.jitter === undefined ? 0 : (Math.floor(s.jitter / 60) + i) % 2;
  return { x: Math.round(s.x + offset(i, n, s.lean) * s.k) + shake, y: s.y - i * s.h };
}

export function stack(c: C, s: Stack, pile: readonly Plate[]): void {
  const n = pile.length;
  pile.forEach((p, i) => {
    const at = standAt(s, i, n);
    plate(c, at.x, at.y, s.w, s.h, p.colour, s.warn);
    const scrap = SCRAP[p.food];
    if (scrap && i < n - 1 && s.h >= 4) {
      const side = i % 2 ? 1 : -1;
      const x = at.x + side * (s.w / 2 - 3) - 1;
      rect(c, x, at.y - 4, 4, 2, scrap);
      rect(c, x + (side > 0 ? 2 : 0), at.y - 2, 2, 2, scrap);
    }
  });
  const top = pile[n - 1];
  if (top && s.h >= 4) {
    const at = standAt(s, n - 1, n);
    food(c, at.x, at.y - 4, top.food);
  }
}

export function tray(c: C, cx: number, y: number, w: number): void {
  const x = Math.round(cx - w / 2);
  rect(c, x, y - 1, w, 6, PAL.ink);
  rect(c, x - 1, y, w + 2, 4, PAL.ink);
  rect(c, x, y, w, 1, PAL.white);
  rect(c, x, y + 1, w, 2, PAL.silver);
  rect(c, x + 3, y + 3, w - 6, 1, PAL.steel);
}

// Walking on the spot with one arm up under the tray. `lift` raises that hand for short and tall characters.
const WALKS = new Map<number, Anim>();
function walk(lift: number): Anim {
  let a = WALKS.get(lift);
  if (!a) {
    const frame = (bob: number, front: readonly [XY, XY], back: readonly [XY, XY], swing: number): Pose => ({
      head: [15, 6 + bob], chest: [15, 11 + bob], hip: [15, 19 + bob],
      armFront: [[22, 9 + bob], [21, 1 + lift]], armBack: [[13 - swing, 15 + bob], [13 - swing * 2, 19 + bob]],
      legFront: front, legBack: back,
    });
    a = {
      frames: [
        frame(1, [[18, 24], [20, 29]], [[13, 25], [10, 29]], -1),
        frame(0, [[16, 24], [16, 29]], [[17, 23], [13, 27]], 0),
        frame(1, [[14, 25], [11, 29]], [[18, 24], [20, 29]], 1),
        frame(0, [[18, 23], [15, 27]], [[15, 24], [15, 29]], 0),
      ],
      ms: [170, 170, 170, 170],
      loop: true,
    };
    WALKS.set(lift, a);
  }
  return a;
}

export interface Who { character: string; colour: string }

// The waiter whose raised hand is at x, feet on y.
export function waiter(c: C, who: Who, x: number, y: number, scale: number, t: number): void {
  const character = who.character as CharacterId;
  const lift = getCharacterDef(character).tall ?? 0;
  drawCharacter(c, x - 6 * scale, y, { character, colour: who.colour, anim: walk(lift), t, scale, prop: 'none' });
}

// A plate that has left the pile: falling, then bits flying from where it hit, then lying there.
export function smash(c: C, f: Fall, t: number, w: number, h: number, floor: number, map: (x: number, y: number) => { x: number; y: number }, k: number): void {
  if (t < f.t) return;
  const at = fallAt(f, t);
  const p = map(at.x, at.y);
  if (at.broken <= 0) {
    plate(c, p.x, p.y, w, h, f.colour);
    return;
  }
  if (at.broken > 1600) return;
  const [rim, side] = CHINA[f.colour] ?? CHINA[0]!;
  const s = Math.min(at.broken, 420) / 1000;
  for (let i = 0; i < 9; i++) {
    const vx = (i - 4) * 26 * k;
    const vy = -(60 + ((i * 47) % 70)) * k;
    const x = p.x + vx * s;
    const y = Math.min(floor - (i % 3) * k * 2, floor + vy * s + 260 * k * s * s);
    const size = k >= 1 ? 2 + (i % 2) * 2 : 1 + (i % 2);
    rect(c, x - 1, y - size, size + 2, size + 1, PAL.ink);
    rect(c, x, y - size + 1, size, Math.max(1, size - 1), i % 3 ? side : rim);
  }
  if (at.broken < 140) {
    rect(c, p.x - 12 * k, floor - 2, 24 * k, 2, PAL.white);
    rect(c, p.x - 1, floor - 14 * k, 2, 10 * k, PAL.white);
  }
}
