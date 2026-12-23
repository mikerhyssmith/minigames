// What Good Boy's phone and TV share: the hand with the treat (or the cucumber), the living room and the tricks.

import type { Anim, Bitmap } from '../pixel/rig/types';
import { PAL, drawSprite, rect, sprite } from '../pixel';
import { pose } from '../pixel/rig/poses';
import { rotatePose } from '../pixel/rig/geometry';
import { type Act, AWAY_MS, type Cue, LURE_MS } from './logic';

type C = CanvasRenderingContext2D;

const KEYS: Bitmap['keys'] = { w: 'snow', W: 'snowShade', s: 'skin1', d: 'skin1d', g: 'grass', G: 'grassD', l: 'good', b: 'blue', B: 'waterD' };
const BONE = sprite({ keys: KEYS, rows: [
  '.ww..........ww.', 'wwww........wwww', 'wwwww......wwwww', '.wwwwwwwwwwwwww.', '.wwwwwwwwwwwwww.', 'WWWWWWWWWWWWWWWW', 'wwww........wwww', '.WW..........WW.',
] });
const CUCUMBER = sprite({ keys: KEYS, rows: [
  '....gggggggg....', '..gglggggglggg..', '.ggggggggggggggg', 'gglggglgggglgggg', 'gggggggggggggggG', '.GgggglgggggglG.', '..GGGgggggGGGG..', '....GGGGGGGG....',
] });
// A hand from above, the arm going up out of the picture.
const HAND = sprite({ keys: KEYS, rows: [
  '....bbbbbbbb....', '....bbbbbbbb....', '....bbbbbbbb....', '....BBBBBBBB....', '....ssssssss....', '...ssssssssss...', '..ssssssssssss..', '..ssssssssssss..', '..ssdssdssdsss..', '..ssdssdssdsss..', '...s.ss.ss.sss..',
] });

function outlined(c: C, s: ReturnType<typeof sprite>, x: number, y: number, k: number): void {
  c.save();
  c.translate(Math.round(x), Math.round(y));
  c.scale(k, k);
  drawSprite(c, silhouette(s), -1, 0);
  drawSprite(c, silhouette(s), 1, 0);
  drawSprite(c, silhouette(s), 0, -1);
  drawSprite(c, silhouette(s), 0, 1);
  drawSprite(c, s, 0, 0);
  c.restore();
}
const inks = new Map<object, ReturnType<typeof sprite>>();
function silhouette(s: ReturnType<typeof sprite>): ReturnType<typeof sprite> {
  let o = inks.get(s);
  if (!o) inks.set(s, (o = sprite({ rows: s.bitmap.rows.map((r) => r.replace(/[^.]/g, 'k')), keys: { k: 'ink' } })));
  return o;
}

// How far the hand has gone at t, 0 to 1: out in LURE_MS, held, and back just before the next cue.
export function reach(cue: Cue, t: number): number {
  const out = Math.min(1, Math.max(0, (t - cue.at) / LURE_MS));
  const back = Math.min(1, Math.max(0, (cue.end - t) / AWAY_MS));
  return Math.min(out, back);
}
const WAY: Record<Act, (side: number) => [number, number]> = { down: () => [0, 1], up: () => [0, -1], roll: (side) => [side, 0] };

// The hand, which starts at (cx, cy) and goes up to `far` px, with arrows along the way it went. An idle
// hand (no cue) hovers in the middle, empty.
export function hand(c: C, cue: Cue | null, t: number, cx: number, cy: number, far: { x: number; y: number }, k: number): void {
  const go = cue ? reach(cue, t) : 0;
  const [wx, wy] = cue ? WAY[cue.act](cue.side) : [0, 0];
  const x = Math.round(cx + wx * far.x * go);
  const y = Math.round(cy + wy * far.y * go);
  // Arrows only for a treat: a cucumber gives no order.
  if (cue?.treat && go > 0.5) {
    for (let i = 0; i < 3; i++) {
      const ax = cx + wx * far.x * (0.08 + i * 0.2);
      const ay = cy + wy * far.y * (0.08 + i * 0.2);
      chevron(c, ax, ay, wx, wy, k * 4, PAL.yellow);
    }
  }
  // The sleeve reaches the top of the picture.
  rect(c, x - 4 * k - k, -4, 8 * k + 2 * k, y - 8 * k + 4, PAL.ink);
  rect(c, x - 4 * k, -4, 8 * k, y - 8 * k + 4, PAL.blue);
  if (cue) outlined(c, cue.treat ? BONE : CUCUMBER, x - 8 * k, y + k, k);
  outlined(c, HAND, x - 8 * k, y - 9 * k, k);
  if (cue && !cue.treat) cross(c, x, y + 5 * k, 5 * k, k);
}
// "No": a cross over the cucumber.
function cross(c: C, x: number, y: number, r: number, k: number): void {
  for (const [grow, colour] of [[1, PAL.ink], [0, PAL.white]] as const) {
    for (let i = -r; i <= r; i++) for (const s of [1, -1]) rect(c, x + i - k / 2 - grow, y + s * i - k / 2 - grow, k + 2 * grow, k + 2 * grow, colour);
  }
}
function chevron(c: C, x: number, y: number, wx: number, wy: number, r: number, colour: string): void {
  for (let i = -r; i <= r; i++) {
    const back = Math.abs(i);
    const px = x + (wx !== 0 ? -wx * back : i);
    const py = y + (wy !== 0 ? -wy * back : i);
    rect(c, px - 1, py - 1, 3, 3, colour);
  }
}

// The demo's finger: a dot that goes the way of the cue over and over.
export function swipeHint(c: C, act: Act, x: number, y: number, t: number): void {
  const [wx, wy] = WAY[act](1);
  const go = Math.min(1, (t % 700) / 350);
  for (let i = 0; i <= 4; i++) rect(c, x + wx * (go * 24 - i * 5 * go) - 1, y + wy * (go * 24 - i * 5 * go) - 1, 3, 3, PAL.lavender);
  const px = Math.round(x + wx * go * 24);
  const py = Math.round(y + wy * go * 24);
  rect(c, px - 5, py - 4, 11, 9, PAL.ink);
  rect(c, px - 4, py - 5, 9, 11, PAL.ink);
  rect(c, px - 4, py - 4, 9, 9, PAL.white);
}

// The living room (its wall goes red for a cucumber): a wall with a skirting board, floorboards and a rug.
export function room(c: C, w: number, h: number, floorY: number, rug: { x: number; y: number; w: number; h: number }, no = false): void {
  rect(c, 0, 0, w, floorY, no ? PAL.bad : PAL.indigo);
  for (let x = 6; x < w; x += 16) rect(c, x, 0, 1, floorY, no ? PAL.trackD : PAL.navy);
  rect(c, 0, floorY - 5, w, 5, PAL.lavender);
  rect(c, 0, floorY - 1, w, 1, PAL.ink);
  rect(c, 0, floorY, w, h - floorY, PAL.woodD);
  for (let y = floorY + 9; y < h; y += 10) rect(c, 0, y, w, 1, PAL.leather);
  rect(c, rug.x, rug.y, rug.w, rug.h, PAL.trackD);
  rect(c, rug.x + 2, rug.y + 2, rug.w - 4, rug.h - 4, PAL.track);
  rect(c, rug.x + 5, rug.y + 5, rug.w - 10, 1, PAL.hairBlond);
  rect(c, rug.x + 5, rug.y + rug.h - 6, rug.w - 10, 1, PAL.hairBlond);
}

// ---- the tricks, seen from the front

const G = 29;
const loop = (frames: Anim['frames'], ms: number): Anim => ({ frames, ms: frames.map(() => ms), loop: true });
const paws = (y: number) => pose({ chest: [16, 12], hip: [16, 20], ff: [19, G], fb: [13, G], hf: [19, y], hb: [13, y], elbowF: [1, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [-1, 0] });
const BEG = loop([paws(12), paws(10)], 130);
const flat = rotatePose(pose({ chest: [16, 11], hip: [16, 19], ff: [18, G], fb: [14, G], hf: [18, 4], hb: [14, 4] }), 90, [16, 20], [0, 5]);
const LIE = loop([flat], 400);
const curl = pose({ chest: [16, 14], hip: [16, 20], ff: [21, 21], fb: [11, 21], hf: [21, 14], hb: [11, 14], kneeF: [1, 1], kneeB: [-1, 1] });
const ROLL = loop([0, 90, 180, 270].map((a) => rotatePose(curl, a, [16, 18], [0, 4])), 90);
const SIT = loop([pose({ chest: [16, 13], hip: [16, 21], ff: [20, G], fb: [12, G], hf: [18, 23], hb: [14, 23], kneeF: [1, 0], kneeB: [-1, 0] })], 400);
export const TRICKS: Record<Act, Anim> = { down: LIE, up: BEG, roll: ROLL };
export { SIT };
