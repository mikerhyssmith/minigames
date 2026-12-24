// The vegetables and the knife, the same on the phone and the TV. The phone's board runs down the screen and
// the TV's run across, so everything is drawn by "along" the board and "across" it.

import { PAL, circle, rect } from '../pixel';
import { type Board, type Veg, type VegKind, pieces } from './logic';

type C = CanvasRenderingContext2D;

interface Look { half: number; flesh: string; heart: string; shape(f: number): number; fill(f: number): [string, string, string]; top: 'leaves' | 'stalk' }
// f runs from the end that arrives first (0) to the top (1); fill is [body, shaded side, shine].
const LOOKS: Record<VegKind, Look> = {
  carrot: { half: 17, flesh: PAL.yellow, heart: PAL.orange, shape: (f) => 0.3 + 0.7 * f, fill: () => [PAL.orange, PAL.ballOrange, PAL.yellow], top: 'leaves' },
  cucumber: { half: 15, flesh: PAL.good, heart: PAL.snow, shape: () => 1, fill: () => [PAL.grassD, PAL.charcoal, PAL.grass], top: 'stalk' },
  leek: { half: 14, flesh: PAL.snow, heart: PAL.good, shape: (f) => (f < 0.08 ? 1.1 : f < 0.6 ? 0.85 : 1.1),
    fill: (f) => (f < 0.45 ? [PAL.snow, PAL.snowShade, PAL.white] : f < 0.6 ? [PAL.good, PAL.grass, PAL.snow] : [PAL.grass, PAL.grassD, PAL.good]), top: 'leaves' },
  aubergine: { half: 21, flesh: PAL.skin1, heart: PAL.hairBlond, shape: (f) => (f < 0.45 ? 1 : 1 - (f - 0.45) * 0.9), fill: () => [PAL.indigo, PAL.navy, PAL.lavender], top: 'stalk' },
  chilli: { half: 15, flesh: PAL.piggy, heart: PAL.skin1, shape: (f) => 0.25 + 0.75 * Math.min(1, f * 1.6), fill: () => [PAL.bad, PAL.trackD, PAL.piggy], top: 'stalk' },
  courgette: { half: 16, flesh: PAL.snow, heart: PAL.hairBlond, shape: (f) => (f > 0.8 ? 0.8 : 1), fill: () => [PAL.yellow, PAL.gold, PAL.white], top: 'stalk' },
};

export interface Lane {
  down: boolean;  // along is down the screen (the phone) or to the right (the TV)
  blade: number;  // where the knife's edge is, along
  mid: number;    // the middle of the board, across
  k: number;      // size across: 1 on the phone
  speed: number;  // art px a ms
  from: number;   // the part of the board that shows, along
  to: number;
}

// Where the part of a vegetable that reaches the knife at u is at time t: it comes from the top, or the right.
export const along = (lane: Lane, u: number, t: number): number => Math.round(lane.blade + (lane.down ? t - u : u - t) * lane.speed);

function slab(c: C, lane: Lane, a: number, across: number, len: number, wide: number, colour: string): void {
  if (lane.down) rect(c, across, a, wide, len, colour);
  else rect(c, a, across, len, wide, colour);
}

// One slice, between a and b (vegetable time). shiftA, shiftC: how far a cut slice has been nudged along and aside.
function slice(c: C, lane: Lane, veg: Veg, a: number, b: number, t: number, shiftA: number, shiftC: number): void {
  const look = LOOKS[veg.kind];
  const p0 = along(lane, a, t) + shiftA;
  const p1 = along(lane, b, t) + shiftA;
  const lo = Math.min(p0, p1);
  const n = Math.abs(p1 - p0);
  if (n < 1 || lo > lane.to || lo + n < lane.from) return;
  const mid = lane.mid + shiftC;
  const length = veg.tail - veg.lead;
  const cutA = a > veg.lead;
  const cutB = b < veg.tail;
  const cap = Math.max(2, Math.round(5 * lane.k));
  for (let i = 0; i < n; i++) {
    const pos = lo + i;
    if (pos < lane.from || pos > lane.to) continue;
    // Back from the screen to the vegetable: which part of it this row is.
    const u = a + ((lane.down ? n - 1 - i : i) / n) * (b - a);
    const f = (u - veg.lead) / length;
    let w = Math.round(look.half * lane.k * look.shape(f));
    // The vegetable's own ends are round; a cut is square.
    const end = Math.min(u - veg.lead, veg.tail - u) * lane.speed;
    if (end < 6 * lane.k) w = Math.round(w * (0.55 + 0.075 * Math.max(0, end / lane.k)));
    const edge = i === 0 || i === n - 1;
    slab(c, lane, pos, mid - w - 1, 1, w * 2 + 2, PAL.ink);
    if (edge) continue;
    const fromA = (u - a) * lane.speed;
    const fromB = (b - u) * lane.speed;
    if ((cutA && fromA < cap) || (cutB && fromB < cap)) {
      // The cut face.
      slab(c, lane, pos, mid - w + 1, 1, w * 2 - 2, look.flesh);
      slab(c, lane, pos, mid - Math.round(w * 0.45), 1, Math.round(w * 0.9), look.heart);
      continue;
    }
    const [body, shade, shine] = look.fill(f);
    slab(c, lane, pos, mid - w, 1, w * 2, body);
    slab(c, lane, pos, mid + w - Math.ceil(w * 0.4), 1, Math.ceil(w * 0.4), shade);
    slab(c, lane, pos, mid - Math.round(w * 0.6), 1, Math.max(1, Math.round(w * 0.22)), shine);
    // A few marks on the skin, fixed to the vegetable.
    if (Math.floor((u - veg.lead) / 90) % 2 && Math.floor(u / 30) % 3 === 0) slab(c, lane, pos, mid + Math.round(w * 0.1), 1, Math.max(1, Math.round(w * 0.2)), shade);
  }
  // The green at the top goes with the last slice.
  if (!cutB) {
    const at = along(lane, veg.tail, t) + shiftA;
    const out = lane.down ? -1 : 1;
    const s = Math.max(2, Math.round(4 * lane.k));
    // Stems, each with its tuft: a bunch of leaves, or one short stalk.
    for (const [len, side] of look.top === 'leaves' ? [[3, -3], [4, 0], [3, 3]] as const : [[1, 0]] as const) {
      for (let j = 0; j <= len * s; j++) {
        const q = j / (len * s);
        const pa = at + out * j;
        if (pa < lane.from + s || pa > lane.to - s) continue;
        const pc = mid + Math.round(side * s * q);
        const [x, y] = lane.down ? [pc, pa] : [pa, pc];
        const r = look.top === 'leaves' ? (q < 0.5 ? 1 : Math.round(s * 0.9)) : Math.max(1, Math.round(s * 0.7));
        circle(c, x, y, r, PAL.grassD);
        if (j > len * s - 2) circle(c, x, y - 1, Math.max(0, r - 2), PAL.grass);
      }
    }
  }
}

// The dotted line across a vegetable.
function dashes(c: C, lane: Lane, veg: Veg, u: number, t: number): void {
  const at = along(lane, u, t);
  if (at < lane.from || at > lane.to - 2) return;
  const look = LOOKS[veg.kind];
  const w = Math.round(look.half * lane.k * look.shape((u - veg.lead) / (veg.tail - veg.lead))) + Math.max(2, Math.round(6 * lane.k));
  const dash = lane.k < 0.6 ? 2 : 4;
  for (let x = -w; x < w; x += dash + 2) {
    const len = Math.min(dash, w - x);
    slab(c, lane, at - 1, lane.mid + x - 1, 4, len + 2, PAL.ink);
    slab(c, lane, at, lane.mid + x, 2, len, PAL.white);
  }
}

// Every vegetable in view, as it has been chopped, with the lines still to cut.
export function produce(c: C, lane: Lane, vegs: readonly Veg[], board: Board, t: number): void {
  const reach = Math.max(Math.abs(lane.to - lane.from), 40) / lane.speed + 400;
  for (const veg of vegs) {
    if (veg.tail < t - reach || veg.lead > t + reach) continue;
    const parts = pieces(veg, board.chops);
    const cut = parts.length - 1; // cuts made so far
    parts.forEach(([a, b], i) => {
      // A slice past the knife is pushed clear of its neighbours, alternate ones to either side.
      const age = i < cut ? Math.min(1, Math.max(0, (t - b) / 90)) : 0;
      const on = lane.down ? 1 : -1;
      slice(c, lane, veg, a, b, t,
        on * Math.round(age * lane.k * Math.min(9, 3 * (cut - i))),
        Math.round(age * lane.k * (i % 2 ? 5 : -5)));
    });
    board.lines.forEach((u, i) => {
      if (u > veg.lead && u < veg.tail && !board.hit.has(i)) dashes(c, lane, veg, u, t);
    });
  }
}

export const CHOP_MS = 90;

// The cleaver across the board, its edge on the blade line, with the hand that holds it. `since`: ms since
// the last chop. half: half the board's width. kind: what that chop was. arm: how long the handle, the hand
// and the sleeve are (the TV's boards leave little room beside them).
export type Arm = readonly [handle: number, hand: number, sleeve: number];

export function cleaver(c: C, lane: Lane, half: number, colour: string, since: number, kind: 'perfect' | 'ok' | 'stray' | null, arm: Arm = [12, 13, 39]): void {
  const down = since >= 0 && since < CHOP_MS;
  const k = lane.down ? 1 : Math.max(0.45, lane.k);
  const tall = Math.max(4, Math.round((down ? 9 : 15) * k));
  const red = kind === 'stray' && since >= 0 && since < 260;
  const shake = red ? (Math.floor(since / 40) % 2 ? 2 : -2) : 0;
  // The body lies on the far side of the edge from what is coming, so nothing hides a line.
  const s = lane.down ? 1 : -1;
  const box = (a: number, across: number, len: number, wide: number, fill: string): void =>
    slab(c, lane, s > 0 ? lane.blade + a : lane.blade - a - len + 1, across + shake, len, wide, fill);
  const over = lane.down ? 5 : 1;
  const left = lane.mid - half - over;
  const wide = half * 2 + over * 2 - 1;
  // Raised, it casts a shadow; down, it is on the board.
  if (!down) box(tall + 2, left + 3, Math.max(2, Math.round(3 * k)), wide - 6, PAL.woodD);
  box(-1, left - 1, tall + 3, wide + 2, PAL.ink);
  box(0, left, 2, wide, red ? PAL.bad : PAL.white);
  box(2, left, Math.max(1, tall - 2), wide, PAL.silver);
  box(Math.max(2, tall - 3), left, 3, wide, PAL.steel);
  box(3, left + 4, 1, Math.round(wide * 0.6), PAL.snow);
  // The handle and the hand, off the board.
  const [handle, hand, sleeve] = arm;
  const grip = left + wide;
  const h = Math.max(3, Math.round(9 * k));
  box(0, grip, h + 2, handle + hand, PAL.ink);
  box(1, grip, h, handle, PAL.leather);
  box(2, grip, 1, handle, PAL.woodD);
  const fist = grip + handle;
  box(-2, fist, h + 6, hand + 2, PAL.ink);
  box(-1, fist + 1, h + 4, hand, PAL.skin1);
  for (let i = 1; i < 3; i++) box(h - 1, fist + Math.round((i * hand) / 3), 4, 1, PAL.skin1d);
  const cuff = fist + hand + 2;
  box(-3, cuff - 1, h + 8, sleeve + 1, PAL.ink);
  box(-2, cuff, h + 6, sleeve, colour);
  box(-2, cuff, h + 6, 1, PAL.white);
  if (down) {
    // Thunk, and a spark that says how good it was.
    const spark = kind === 'perfect' ? PAL.yellow : kind === 'stray' ? PAL.bad : PAL.white;
    for (const side of [-1, 1]) {
      const edge = side < 0 ? left - 2 : left + wide + 1;
      for (let i = 0; i < 3; i++) box((i - 1) * Math.round(6 * k) - 1, edge + side * (i === 1 ? 4 : 2) - 1, 2, Math.round(5 * k), spark);
    }
  }
}
