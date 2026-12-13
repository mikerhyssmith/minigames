// Bike Race drawing: the road seen from above on the 180 x 320 buffer, scrolling down towards you as you ride (one px of
// road is one art px, rows nearer the bottom are behind you). The rider sits in the lower third and follows the road by
// himself. Verges, kerbs, hay bales on the outside of bends and a chevron board at each sharp bend say where the road is
// going; the rider's own sideways drift, tyre marks and lean say what your speed is doing. Rivals are dithered ghost
// riders on the same road. Everything is a function of the state and the game clock, whole art pixels from the palette.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, rect, shadow, text } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { CRASH_MS, EDGE, ROAD_HALF, V_MAX, WIDE_PX, gapText, kappaAt, headingAt, roadX, type CyclingState, type Track } from './logic';

type C = CanvasRenderingContext2D;

export interface RivalView {
  player: MinigamePlayer;
  d: number;          // px of road ridden
  lat: number;        // px off the middle
  crashed: boolean;
  finished: boolean;
}

export interface Message {
  text: string;
  colour: string;
}

export interface PhoneView {
  s: CyclingState;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  message: Message | null;
  t: number;          // game ms (what the crash shake and the flicker run on)
}

export const YME = 252;        // the screen y of the rider's wheels
const MID = PX_W / 2;
const SHEAR = 0.45;            // how much of the road's sideways run the screen shows (a steep bend still fits)
const BALE_K = 0.0022;         // a bend sharper than this has bales on its outside
const KERB = 3;

const mod = (a: number, n: number): number => ((a % n) + n) % n;
const hash = (n: number): number => (Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0) >>> 8;

// The screen angle of the road at d, for leaning the riders along it.
const roadAngle = (tr: Track, d: number): number => Math.atan(SHEAR * Math.tan(headingAt(tr, d)));

// The middle of the road on screen at distance d, with the camera on the road under the rider at `dist`.
const centre = (tr: Track, d: number, dist: number): number => MID + SHEAR * (roadX(tr, d) - roadX(tr, dist));

function chevron(c: C, x: number, y: number, dir: number, j: number): void {
  // one row (j = 0..13) of a board 12 wide: dark with two yellow arrows pointing the way the road turns
  rect(c, x, y, 12, 1, PAL.ink);
  const half = Math.round(Math.abs(j - 6.5) * 0.75);
  for (let k = 0; k < 2; k++) {
    const col = dir > 0 ? 7 - half - k * 3 : 3 + half + k * 3;
    rect(c, x + col, y, 2, 1, PAL.yellow);
  }
}

function drawRoad(c: C, tr: Track, dist: number): void {
  for (let y = 0; y < 320; y++) {
    const d = dist + (YME - y);
    const cx = centre(tr, d, dist);
    const k = kappaAt(tr, Math.max(0, d));
    const outside = k > 0 ? -1 : 1; // the side the road bends away from
    const band = Math.floor(d / 6);
    // grass with mowing stripes
    rect(c, 0, y, PX_W, 1, Math.floor(d / 20) % 2 === 0 ? PAL.grass : PAL.grassD);
    // verge details whipping past: tufts and flowers, a white post every 48 px
    for (let side = -1; side <= 1; side += 2) {
      const h = hash(band * 2 + (side > 0 ? 1 : 0));
      const edge = cx + side * (ROAD_HALF + KERB);
      if (h % 3 === 0) rect(c, edge + side * (5 + (h % 40)) - (side > 0 ? 0 : 2), y, 2, 1, h % 9 === 0 ? PAL.yellow : PAL.grassD);
      if (mod(Math.floor(d), 48) < 4) rect(c, edge + side * 7 - 1, y, 2, 1, mod(Math.floor(d), 48) < 1 ? PAL.bad : PAL.snow);
    }
    // the road, kerbs, the dashed middle
    rect(c, cx - ROAD_HALF, y, ROAD_HALF * 2, 1, hash(Math.floor(d / 3)) % 11 === 0 ? PAL.roadD : PAL.road);
    const red = band % 2 === 0;
    rect(c, cx - ROAD_HALF - KERB, y, KERB, 1, red ? PAL.bad : PAL.snow);
    rect(c, cx + ROAD_HALF, y, KERB, 1, red ? PAL.bad : PAL.snow);
    if (mod(Math.floor(d), 20) < 10) rect(c, cx - 1, y, 2, 1, PAL.mist);
    // start and finish lines
    for (const line of [0, tr.len]) {
      const dy = d - line;
      if (dy >= 0 && dy < 4) for (let i = 0; i < ROAD_HALF; i++) rect(c, cx - ROAD_HALF + i * 2, y, 2, 1, (i + Math.floor(dy / 2)) % 2 === 0 ? PAL.ink : PAL.snow);
    }
    if (d < 0) continue;
    // hay bales along the outside of a bend, a chevron board at each sharp one
    if (Math.abs(k) > BALE_K) {
      const bx = outside < 0 ? cx - ROAD_HALF - KERB - 7 : cx + ROAD_HALF + KERB + 1;
      if (mod(Math.floor(d), 8) < 6) {
        rect(c, bx, y, 6, 1, PAL.gold);
        rect(c, bx + 1, y, 4, 1, mod(Math.floor(d), 8) < 1 ? PAL.dirtD : PAL.yellow);
      }
    }
    for (const sh of tr.sharp) {
      const j = Math.floor(d - (sh.at - 120));
      if (j >= 0 && j < 14) {
        const side = -sh.dir; // the outside of the turn
        chevron(c, side < 0 ? cx - ROAD_HALF - KERB - 22 : cx + ROAD_HALF + KERB + 10, y, sh.dir, j);
      }
    }
  }
}

// Speed lines: pale streaks rushing down the screen, more and longer the faster you go.
function drawSpeedLines(c: C, s: CyclingState): void {
  const f = s.v / V_MAX;
  const n = Math.round(f * f * 16);
  for (let i = 0; i < n; i++) {
    const len = 4 + Math.round(f * 14);
    const y = mod(i * 73 + Math.floor(s.dist * 1.7), 360) - 20;
    const x = (hash(i) % 170) + 4;
    rect(c, x, y, 1, len, i % 3 === 0 ? PAL.white : PAL.mist);
  }
}

function drawMarks(c: C, s: CyclingState): void {
  for (const m of s.marks) {
    const y = YME - (m.d - s.dist);
    if (y < -2 || y > 322) continue;
    const x = centre(s.track, m.d, s.dist) + m.lat;
    rect(c, x - 2, y, 1, 2, PAL.ink);
    rect(c, x + 1, y, 1, 2, PAL.ink);
  }
}

// A cyclist seen from behind and above, about 24 px long, drawn from rects with the wheels' ground contact at (x, y): the
// wheels, the legs pedalling, the back in the player's colour, a helmet, the arms out to the bars. A ghost is the same
// picture in a checker pattern (dithered, never alpha) with a solid outline.
function drawRider(c: C, x: number, y: number, ang: number, o: { player: MinigamePlayer; ghost: boolean; phase: number }): void {
  c.save();
  c.translate(Math.round(x), Math.round(y) - 10);
  c.rotate(ang);
  const g = o.ghost;
  const fill = (rx: number, ry: number, w: number, h: number, col: string): void => {
    if (!g) return rect(c, rx, ry, w, h, col);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i + j + rx + ry) % 2 === 0) rect(c, rx + i, ry + j, 1, 1, col);
  };
  const col = o.player.colour;
  rect(c, -2, -3, 5, 13, PAL.ink);          // rear wheel
  rect(c, 0, -2, 1, 11, PAL.silver);
  rect(c, -2, -14, 5, 10, PAL.ink);         // front wheel, ahead of the rider
  rect(c, 0, -13, 1, 8, PAL.silver);
  const up = o.phase === 0;                 // the legs: one knee up, one down
  rect(c, -5, up ? -5 : -1, 3, 6, PAL.ink);
  rect(c, 3, up ? -1 : -5, 3, 6, PAL.ink);
  fill(-4, up ? -4 : 0, 1, 4, PAL.charcoal);
  fill(4, up ? 0 : -4, 1, 4, PAL.charcoal);
  rect(c, -5, -8, 11, 10, PAL.ink);         // the back
  fill(-4, -7, 9, 8, col);
  rect(c, -7, -9, 15, 3, PAL.ink);          // arms out to the bars
  fill(-6, -8, 13, 1, col);
  rect(c, -4, -13, 9, 7, PAL.ink);          // the helmet
  fill(-3, -12, 7, 5, PAL.snow);
  fill(0, -12, 1, 5, col);
  c.restore();
}

function drawRivals(c: C, v: PhoneView): void {
  const { s } = v;
  for (const r of v.rivals.slice().sort((a, b) => b.d - a.d)) {
    const y = YME - (r.d - s.dist);
    if (y < -20 || y > 350) continue;
    if (r.crashed && Math.floor(v.t / 90) % 2 === 1) continue;
    const x = centre(s.track, r.d, s.dist) + r.lat;
    drawRider(c, x, y, roadAngle(s.track, r.d) + (r.crashed ? (v.t / 1000) * 6 : 0), { player: r.player, ghost: true, phase: Math.floor(r.d / 7) % 2 });
  }
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const crashT = s.crashLeft > 0 ? CRASH_MS - s.crashLeft : -1;
  let x = MID + s.lat;
  let ang = roadAngle(s.track, s.dist) + (s.lat / EDGE) * 0.3; // lean: the wider he runs, the more the bike skews
  let y = YME;
  if (crashT >= 0) {
    const u = crashT / CRASH_MS;
    x = MID + s.crashSide * (EDGE + 4 * Math.sin(Math.PI * Math.min(1, u * 2)));
    y = YME - 6 * Math.sin(Math.PI * u);
    ang += u * Math.PI * 3 * s.crashSide;
    // hay flying off the bales
    for (let k = 0; k < 8; k++) {
      const a = k * 0.8 + 0.4;
      const r = Math.min(1, u * 2.2) * (10 + (k % 3) * 8);
      rect(c, x + s.crashSide * 6 + Math.cos(a + 1.2) * r * 0.7 * s.crashSide, y - 8 - Math.sin(a) * r, 2, 2, k % 2 === 0 ? PAL.yellow : PAL.gold);
    }
  } else {
    // dust off the tyres when running wide
    if (Math.abs(s.lat) >= WIDE_PX && Math.floor(v.t / 60) % 2 === 0) rect(c, x - Math.sign(s.lat) * 5, y + 2, 2, 2, PAL.snow);
  }
  const hidden = crashT >= CRASH_MS * 0.7 && Math.floor(crashT / 80) % 2 === 1;
  shadow(c, x, y + 1, 14);
  if (!hidden) {
    drawRider(c, x, y, ang, { player: v.me, ghost: false, phase: Math.floor(s.dist / 7) % 2 });
  }
}

// A thin line down the right edge, the finish at the top, with a dot for every rider.
function drawProgress(c: C, v: PhoneView): void {
  const x = 174;
  const y0 = 30;
  const y1 = 300;
  rect(c, x - 1, y0 - 2, 4, y1 - y0 + 4, PAL.ink);
  rect(c, x, y0, 2, y1 - y0, PAL.mist);
  for (let i = 0; i < 2; i++) rect(c, x - 1 + i * 2, y0 - 2, 2, 2, i === 0 ? PAL.snow : PAL.ink);
  const at = (p: number): number => y1 - Math.min(1, Math.max(0, p)) * (y1 - y0);
  for (const r of v.rivals) {
    const y = at(r.finished ? 1 : r.d / v.s.track.len);
    rect(c, x - 1, y - 2, 4, 4, PAL.ink);
    rect(c, x, y - 1, 2, 2, r.player.colour);
  }
  const y = at(v.s.dist / v.s.track.len);
  rect(c, x - 3, y - 3, 8, 6, PAL.ink);
  rect(c, x - 2, y - 2, 6, 4, v.me.colour);
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const shake = s.crashLeft > CRASH_MS - 160 ? (Math.floor(v.t / 40) % 2 === 0 ? 1 : -1) : 0;
  c.save();
  c.translate(shake, 0);
  drawRoad(c, s.track, s.dist);
  drawMarks(c, s);
  drawRivals(c, v);
  drawMe(c, v);
  drawSpeedLines(c, s);
  c.restore();
  drawProgress(c, v);
  drawRivalStrip(c, 4, 4, v.rows, v.me.id, { direction: 'lower-wins', gapText });
  if (v.message) text(c, v.message.text, PX_W / 2, 36, { align: 'center', scale: 2, colour: v.message.colour, shadow: true });
}
