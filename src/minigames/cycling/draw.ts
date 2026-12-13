// Velodrome drawing: the side-on view on the 180 x 320 buffer (whole art pixels, the pixel kit's palette). The
// track scrolls past a rider fixed at RIDER_X, drawn at twice the character scale: banked wood under a wall with
// posts, a chequered line at every lap, the rivals as dithered ghosts up the banking at their real places. Speed
// shows in the cadence of the legs and the speed lines, effort in the stance (head down above half the bar, sagging
// when spent) and sweat in the red. The one extra thing on screen is the exhaustion bar along the bottom.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, dither, drawCharacter, rect, shadow, teamRamp, text, textHeight, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { LAPS, LAP_M, RACE_M, RED_AT, SPENT_MS, gapText, lapOf, type VeloState } from './logic';

type C = CanvasRenderingContext2D;

export const RIDER_X = 62;       // the screen x of the rider (the bike's centre)
export const PX_PER_M = 5;
export const GY = 252;           // the ground under the wheels
const WALL_TOP = 40;
const TRACK_TOP = 96;
const TRACK_BOT = 270;
const ROW_FEET = [146, 172, 198] as const; // the rivals' rows up the banking
const BAR = { x: 8, y: 284, w: 164, h: 18 };
const SEGMENTS = 20;
const BELL_MS = 1600;
const hash = (n: number): number => (Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0) >>> 8;
const mod = (a: number, n: number): number => ((a % n) + n) % n;

export interface GhostRider {
  player: MinigamePlayer;
  x: number;        // metres
  bar: number;
  spent: boolean;
  done: boolean;
}

export interface Word {
  text: string;
  colour: string;
}

export interface PhoneView {
  s: VeloState;
  t: number;              // game ms
  clock: number;          // a clock that runs in the countdown too
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  ghosts: GhostRider[];
  word: Word | null;
  bellAt: number;         // game ms the last lap began (-1 until it does)
}

const xOf = (m: number, me: number): number => Math.round(RIDER_X + (m - me) * PX_PER_M);
const cadence = (x: number): number => x * 45; // ms of the pedal animation per metre

// ---------------------------------------------------------------- the venue
function drawVenue(c: C, me: number, lastLap: boolean): void {
  rect(c, 0, WALL_TOP, PX_W, TRACK_TOP - WALL_TOP, PAL.navy);
  rect(c, 0, WALL_TOP, PX_W, 1, PAL.slate);
  // the crowd's heads along the wall: dark dither, scrolling with the track
  dither(c, 0, WALL_TOP + 22, PX_W, 14, PAL.navy, PAL.night);
  const first = Math.floor((me - RIDER_X / PX_PER_M) / 20) * 20;
  for (let m = first; m < me + 32; m += 20) {
    const x = xOf(m, me);
    if (x < -2 || x > PX_W) continue;
    rect(c, x, WALL_TOP + 1, 1, TRACK_TOP - WALL_TOP - 1, PAL.night);
  }
  // the banked track: dark at the top rail, lighter down the slope
  rect(c, 0, TRACK_TOP - 4, PX_W, 4, PAL.woodD);
  rect(c, 0, TRACK_TOP, PX_W, TRACK_BOT - TRACK_TOP, PAL.wood);
  rect(c, 0, TRACK_TOP, PX_W, 14, PAL.woodD);
  dither(c, 0, TRACK_TOP + 14, PX_W, 14, PAL.woodD, PAL.wood);
  for (const y of [TRACK_TOP + 40, TRACK_TOP + 66, TRACK_TOP + 92, TRACK_TOP + 118]) dither(c, 0, y, PX_W, 1, PAL.wood, PAL.woodD);
  rect(c, 0, TRACK_BOT, PX_W, 3, PAL.woodD);
  rect(c, 0, TRACK_BOT + 3, PX_W, 320 - TRACK_BOT - 3, PAL.night);
  // lane dashes every 4 m under the wheels
  const f4 = Math.floor((me - RIDER_X / PX_PER_M) / 4) * 4;
  for (let m = f4; m < me + 32; m += 4) rect(c, xOf(m, me), GY + 6, 10, 1, PAL.woodD);
  if (lastLap) rect(c, 0, TRACK_TOP - 6, PX_W, 2, PAL.bad);
}

// A chequered line across the track at every lap; the last one has a banner over it.
function drawLines(c: C, me: number): void {
  for (let k = 0; k <= LAPS; k++) {
    const x = xOf(k * LAP_M, me);
    if (x < -8 || x > PX_W + 4) continue;
    for (let y = TRACK_TOP; y < TRACK_BOT; y += 2) {
      for (let j = 0; j < 2; j++) rect(c, x + j * 2, y, 2, 2, ((y - TRACK_TOP) / 2 + j) % 2 === 0 ? PAL.ink : PAL.snow);
    }
    if (k > 0) {
      rect(c, x, TRACK_TOP - 18, 4, 18, PAL.snow);
      rect(c, x + 4, TRACK_TOP - 18, k === LAPS ? 22 : 12, 8, k === LAPS ? PAL.yellow : PAL.snow);
      if (k === LAPS) for (let i = 0; i < 6; i++) rect(c, x + 4 + i * 4, TRACK_TOP - 18 + (i % 2) * 4, 4, 4, PAL.ink);
    }
  }
}

// ---------------------------------------------------------------- the riders
function drawGhosts(c: C, v: PhoneView): void {
  const near = v.ghosts.filter((g) => { const x = xOf(g.x, v.s.x); return x > -30 && x < PX_W + 30; });
  near.sort((a, b) => b.x - a.x);
  v.ghosts.forEach((g, i) => {
    if (!near.includes(g)) return;
    const x = xOf(g.x, v.s.x);
    const y = ROW_FEET[i % ROW_FEET.length]!;
    shadow(c, x, y + 1, 16);
    drawCharacter(c, x, y, {
      character: g.player.character as never, colour: g.player.colour, ghost: true, view: 'side',
      anim: g.done ? 'bikeArmsUp' : g.spent ? 'bikeSlump' : 'pedal', t: g.spent || g.done ? v.t % 2000 : cadence(g.x),
    });
  });
}

function drawEffects(c: C, v: PhoneView): void {
  const { s } = v;
  // speed lines along the track, longer and more of them as you go faster
  const n = Math.round(s.v / 4);
  for (let i = 0; i < n; i++) {
    const y = TRACK_TOP + 20 + (hash(i * 7 + 3) % 150);
    const len = 6 + Math.round(s.v / 2) + (i % 3) * 3;
    const x = mod(i * 53 - Math.floor(s.x * PX_PER_M * (1.1 + (i % 3) * 0.25)), PX_W + 60) - 30;
    if (x > RIDER_X - 36 && x < RIDER_X + 40 && y > GY - 66 && y < GY + 4) continue; // never across the rider
    rect(c, x, y, len, 1, PAL.woodD);
  }
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const spent = s.spentLeft > 0;
  const done = s.timeMs !== null;
  const sagY = spent ? 3 : 0;
  const anim = done ? 'bikeArmsUp' : spent ? 'bikeSlump' : s.v < 0.8 ? 'bikeIdle' : s.bar >= 0.5 ? 'pedalSprint' : 'pedal';
  const t = done ? Math.max(0, v.t - (s.finishAt ?? v.t)) : spent ? Math.max(0, SPENT_MS - s.spentLeft) : s.v < 0.8 ? v.clock : cadence(s.x);
  shadow(c, RIDER_X, GY + 1, 34);
  drawCharacter(c, RIDER_X, GY + sagY, { character: v.me.character as never, colour: v.me.colour, view: 'side', scale: 2, anim, t });
  // sweat flung off the head in the red, and while spent
  if (!done && (s.bar >= RED_AT || spent)) {
    for (let k = 0; k < 3; k++) {
      const age = mod(v.clock / 4 + k * 110, 330);
      rect(c, RIDER_X + 8 - Math.round(age / 8) - k * 2, GY - 54 + sagY + Math.round(age / 9) + k, 2, 3, PAL.snow);
    }
  }
}

// ---------------------------------------------------------------- the bar
function drawBar(c: C, v: PhoneView): void {
  const { s } = v;
  const { x, y, w, h } = BAR;
  const spent = s.spentLeft > 0;
  rect(c, x - 2, y - 2, w + 4, h + 4, PAL.ink);
  rect(c, x - 1, y - 1, w + 2, h + 2, PAL.slate);
  rect(c, x, y, w, h, PAL.night);
  const seg = w / SEGMENTS;
  const lit = Math.ceil(s.bar * SEGMENTS - 1e-9);
  const flash = !spent && s.bar >= RED_AT && Math.floor(v.clock / 110) % 2 === 0; // the last fifth flashes
  for (let i = 0; i < SEGMENTS; i++) {
    const sx = x + Math.round(i * seg);
    const sw = Math.round((i + 1) * seg) - Math.round(i * seg) - 1;
    const red = i >= SEGMENTS * RED_AT;
    const on = i < lit;
    let col: string = PAL.night;
    if (on) col = spent ? PAL.steel : red ? (flash ? PAL.snow : PAL.bad) : i >= SEGMENTS * 0.5 ? PAL.yellow : PAL.good;
    rect(c, sx, y + 1, sw, h - 2, col);
    // the unlit red zone is a dithered red, so the danger is visible from the first tap
    if (!on && red) dither(c, sx, y + 1, sw, h - 2, PAL.night, PAL.bad);
    if (on && !spent && !(red && flash)) rect(c, sx, y + 1, sw, 2, PAL.snow);
  }
}

// ---------------------------------------------------------------- the top band and messages
function drawBand(c: C, v: PhoneView): void {
  const { s } = v;
  rect(c, 0, 0, PX_W, WALL_TOP, PAL.night);
  drawRivalStrip(c, 4, 3, v.rows, v.me.id, { direction: 'lower-wins', gapText, w: 172, tieWithin: 'text' });
  const secs = (Math.max(0, s.timeMs ?? v.t) / 1000).toFixed(1);
  const lap = s.timeMs !== null ? LAPS : lapOf(s.x);
  if (v.phase !== 'ready') text(c, `LAP ${lap}/${LAPS}  ${secs}`, 176, 17, { align: 'right', colour: PAL.white });
  // the race along the top: a line in three laps, you and the rivals on it
  const at = (m: number): number => 4 + Math.round(171 * Math.max(0, Math.min(1, m / RACE_M)));
  rect(c, 4, 31, 172, 1, PAL.slate);
  for (let k = 0; k <= LAPS; k++) rect(c, at(k * LAP_M), 29, 1, 5, PAL.mist);
  for (const g of v.ghosts) rect(c, at(g.x) - 1, 30, 3, 3, teamRamp(g.player.colour).mid);
  rect(c, at(s.x) - 2, 29, 5, 5, PAL.ink);
  rect(c, at(s.x) - 1, 30, 3, 3, teamRamp(v.me.colour).light);
}

function drawBell(c: C, v: PhoneView): void {
  const age = v.t - v.bellAt;
  if (v.bellAt < 0 || age < 0 || age > BELL_MS) return;
  if (Math.floor(age / 160) % 2 === 1) return; // it flashes
  const x = 82;
  const y = 52;
  const px = (dx: number, dy: number, w: number, h: number, col: string): void => rect(c, x + dx * 2, y + dy * 2, w * 2, h * 2, col);
  px(3, 0, 2, 1, PAL.ink);
  px(2, 1, 4, 1, PAL.yellow);
  px(1, 2, 6, 3, PAL.yellow);
  px(0, 5, 8, 2, PAL.yellow);
  px(1, 2, 1, 4, PAL.white);
  px(0, 7, 8, 1, PAL.ink);
  px(3, 8, 2, 1, PAL.ink);
}

function drawWord(c: C, w: Word): void {
  const scale = 2;
  const x = Math.round((PX_W - textWidth(w.text, scale)) / 2);
  const y = 112 - Math.round(textHeight(scale) / 2);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) text(c, w.text, x + dx, y + dy, { scale, colour: PAL.ink });
  text(c, w.text, x, y, { scale, colour: w.colour });
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const lastLap = s.timeMs === null && lapOf(s.x) === LAPS && s.x > 0;
  rect(c, 0, 0, PX_W, 320, PAL.night);
  drawVenue(c, s.x, lastLap);
  drawLines(c, s.x);
  drawEffects(c, v);
  drawGhosts(c, v);
  drawMe(c, v);
  drawBand(c, v);
  drawBell(c, v);
  drawBar(c, v);
  if (v.word && v.phase === 'playing') drawWord(c, v.word);
}
