// BMX drawing: the side-on view on the 180 x 320 buffer (whole art pixels, the pixel kit's palette). The rider is at
// RIDER_X at twice the character scale, the dirt track scrolls under them, and every obstacle is drawn from the same
// `surface` height profile the rules test the wheels against, so a crash is where the picture touches. Speed shows in
// the scroll, the pedalling, speed lines and dust, more of each at every streak step. The screen carries the rival
// strip, the time, a thin progress line and at most one short word.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, drawCharacter, rect, shadow, text, textHeight, textWidth, teamRamp } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { COURSE_PX, CRASH_MS, HUB_Y, RIDER_X, SPEEDS, WHEEL_DX, WHEEL_R, jumpHeight, surface, gapText, type BmxState, type Obstacle } from './logic';

type C = CanvasRenderingContext2D;

export const GY = 262;           // the ground line: the wheels' lowest point
const BAND = 30;                 // the top band: strip, time, progress line
const SCALE = 2;                 // the rider, at twice the pixel kit's character
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const hash = (n: number): number => (Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0) >>> 8;

export interface GhostRider {
  player: MinigamePlayer;
  x: number;        // course px
  h: number;        // jump height, px
  crashed: boolean;
  done: boolean;
}

export interface Word {
  text: string;
  colour: string;
}

export interface PhoneView {
  s: BmxState;
  t: number;              // game ms
  clock: number;          // a clock that runs in the countdown too
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  ghosts: GhostRider[];
  word: Word | null;
  landAt: number;         // game ms of the latest landing, for its puff
  landX: number;
}

const sx = (x: number, myX: number): number => Math.round(RIDER_X + (x - myX));

// ---------------------------------------------------------------- the world behind and under
function drawSky(c: C, myX: number): void {
  rect(c, 0, BAND, PX_W, GY - BAND, PAL.sky);
  rect(c, 138, 52, 14, 14, PAL.yellow);
  rect(c, 140, 50, 10, 18, PAL.yellow);
  rect(c, 136, 54, 18, 10, PAL.yellow);
  // two ridges of hills, far and near, scrolling slower than the track
  for (const [k, base, amp, col, par] of [[0, 0, 70, PAL.teal, 0.12], [1, 0, 46, PAL.grass, 0.3]] as const) {
    for (let x = 0; x < PX_W; x++) {
      const w = Math.floor(x + myX * par);
      const hgt = base + Math.round(amp * 0.35 + Math.sin(w / (24 + 9 * k)) * amp * 0.28 + Math.sin(w / (11 + 4 * k) + k) * 4 + (k === 0 ? 8 : 0));
      rect(c, x, GY - hgt, 1, hgt, col);
    }
  }
  // clouds: dithered white blocks in the near sky
  for (let i = 0; i < 4; i++) {
    const cx = mod(i * 71 - Math.floor(myX * 0.08), PX_W + 40) - 20;
    const cy = 46 + (i * 23) % 46;
    rect(c, cx, cy, 22, 5, PAL.white);
    rect(c, cx + 5, cy - 3, 12, 3, PAL.white);
  }
}

function drawGround(c: C, myX: number): void {
  rect(c, 0, GY, PX_W, 320 - GY, PAL.dirtD);
  rect(c, 0, GY, PX_W, 3, PAL.dirt);
  rect(c, 0, GY + 3, PX_W, 1, PAL.woodD);
  // stones and ruts at three depths, so the near ones race by faster
  for (const [row, off, par] of [[10, 0, 1], [24, 7, 1.25], [44, 3, 1.6], [66, 11, 2]] as const) {
    for (let k = -2; k < 14; k++) {
      const wx = Math.floor(k * 22 + off - mod(myX * par, 22));
      const hs = hash(k + Math.floor(myX * par / 22) * 13 + row);
      if (hs % 3 === 0) continue;
      rect(c, wx, GY + row, 5 + (hs % 6), 1 + (row > 20 ? 1 : 0), hs % 2 === 0 ? PAL.woodD : PAL.leather);
    }
  }
}

// ---------------------------------------------------------------- obstacles
const squash = (o: Obstacle, hit: boolean): Obstacle => (hit ? { ...o, h: Math.round(o.h * 0.4) } : o);

function drawObstacle(c: C, o0: Obstacle, myX: number, hit: boolean): void {
  const o = squash(o0, hit);
  const x0 = sx(o.x, myX);
  if (x0 > PX_W + 2 || x0 + o.w < -2) return;
  if (o.kind === 'gap') {
    // a trench cut across the dirt with water at the bottom
    rect(c, x0 - 1, GY, o.w + 2, 14, PAL.ink);
    rect(c, x0, GY + 4, o.w, 10, PAL.waterD);
    rect(c, x0, GY + 4, o.w, 3, PAL.water);
    for (let i = 0; i < o.w; i += 6) rect(c, x0 + i + (Math.floor(myX / 5) % 2) * 2, GY + 8, 3, 1, PAL.white);
    rect(c, x0 - 1, GY, 1, 3, PAL.dirt);
    rect(c, x0 + o.w, GY, 1, 3, PAL.dirt);
    return;
  }
  const mound = o.kind === 'mound';
  for (let dx = -1; dx <= o.w; dx++) {
    const top = surface(o, dx);
    const l = surface(o, dx - 1);
    const r = surface(o, dx + 1);
    const x = x0 + dx;
    if (dx < 0 || dx >= o.w) {
      // the outline's side pixels
      const edge = dx < 0 ? r : l;
      if (edge > 0) rect(c, x, GY - edge, 1, edge, PAL.ink);
      continue;
    }
    if (top <= 0) continue;
    const body = mound ? PAL.wood : PAL.leather;
    rect(c, x, GY - top, 1, top, body);
    // the lit crest and the shaded foot
    rect(c, x, GY - top, 1, mound ? 3 : 2, mound ? PAL.yellow : PAL.wood);
    if (mound && top > 5) rect(c, x, GY - 2, 1, 2, PAL.woodD);
    if (!mound) {
      if (top > 6) rect(c, x, GY - Math.round(top * 0.45), 1, 1, PAL.woodD);
      if (top > 9) rect(c, x, GY - Math.round(top * 0.2) - 1, 1, 1, PAL.woodD);
    }
    // ink above (and beside, where the profile steps up or down)
    rect(c, x, GY - top - 1, 1, 1, PAL.ink);
    if (l < top - 1) rect(c, x, GY - top, 1, top - l, PAL.ink);
    if (r < top - 1) rect(c, x, GY - top, 1, top - r, PAL.ink);
  }
  if (!mound) {
    // the sawn end of the log: a lighter disc with a ring
    const ex = x0 + 2;
    const ey = GY - Math.round(o.h / 2);
    rect(c, ex, ey - 2, 4, 5, PAL.wood);
    rect(c, ex + 1, ey - 1, 2, 3, PAL.yellow);
    rect(c, ex + 1, ey, 1, 1, PAL.leather);
  }
}

// ---------------------------------------------------------------- riders

function animOf(crashed: boolean, done: boolean, air: boolean, step: number): 'bikeSlump' | 'bikeArmsUp' | 'pedal' | 'pedalSprint' {
  return crashed ? 'bikeSlump' : done ? 'bikeArmsUp' : air || step < 2 ? 'pedal' : 'pedalSprint';
}

function drawGhosts(c: C, v: PhoneView): void {
  const { s } = v;
  const near = v.ghosts
    .filter((g) => { const x = sx(g.x, s.x); return x > -30 && x < PX_W + 30; })
    .sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x))
    .slice(0, 4);
  for (const g of near.sort((a, b) => a.x - b.x)) {
    const x = sx(g.x, s.x);
    const hop = g.crashed ? Math.round(10 * Math.sin(Math.PI * ((v.t % CRASH_MS) / CRASH_MS))) : 0;
    shadow(c, x, GY + 1, 30);
    drawCharacter(c, x, GY - g.h - hop, {
      character: g.player.character as never, colour: g.player.colour, ghost: true, view: 'side', scale: SCALE,
      anim: animOf(g.crashed, g.done, g.h > 0, 0), t: g.crashed ? v.t % CRASH_MS : g.h > 0 ? 0 : g.x * 9,
    });
  }
}

function drawEffects(c: C, v: PhoneView): void {
  const { s } = v;
  const air = s.jumpT >= 0;
  // speed lines in the sky and over the dirt, more and longer at each step
  const lines = [0, 3, 5, 8][s.stepIx]!;
  for (let i = 0; i < lines; i++) {
    const y = BAND + 40 + ((hash(i * 7 + 3) % 150) | 0);
    const len = 10 + s.stepIx * 8 + (i % 3) * 4;
    const x = mod(i * 53 - Math.floor(s.x * (1.5 + (i % 3) * 0.3)), PX_W + 60) - 30;
    if (x > RIDER_X - 30 && x < RIDER_X + 36 && y > GY - 62 - jumpHeight(s)) continue; // never across the rider
    rect(c, x, y, len, 1, PAL.white);
  }
  // dust behind the rear wheel, more at each step
  if (!air && s.crashLeft <= 0) {
    const every = [30, 22, 16, 11][s.stepIx]!;
    for (let k = Math.floor((s.x - 90) / every); k * every <= s.x; k++) {
      const age = (s.x - k * every) / SPEEDS[s.stepIx]!; // seconds
      if (age < 0 || age > 0.8) continue;
      const px = RIDER_X - WHEEL_DX - 8 - Math.round(s.x - k * every);
      const size = Math.max(1, 4 - Math.floor(age * 6));
      rect(c, px, GY - 2 - Math.round(age * 14), size, size, hash(k) % 2 === 0 ? PAL.dirt : PAL.wood);
    }
  }
  // the landing puff
  const since = v.t - v.landAt;
  if (since >= 0 && since < 360) {
    const k = Math.floor(since / 90);
    const lx = sx(v.landX, s.x);
    rect(c, lx - 22 - k * 3, GY - 3 - k, 5 - k, 3 - (k >> 1), PAL.wood);
    rect(c, lx + 18 + k * 3, GY - 3 - k, 5 - k, 3 - (k >> 1), PAL.wood);
  }
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const h = jumpHeight(s);
  const crashed = s.crashLeft > 0;
  const done = s.timeMs !== null;
  const ct = crashed ? CRASH_MS - s.crashLeft : 0;
  const tumble = crashed ? Math.round(24 * Math.sin(Math.PI * Math.min(1, ct / CRASH_MS))) : 0;
  const flick = crashed && ct > CRASH_MS * 0.55 && Math.floor(ct / 80) % 2 === 1;
  shadow(c, RIDER_X, GY + 1, Math.max(14, 34 - Math.round((h + tumble) / 3)));
  if (!flick) {
    drawCharacter(c, RIDER_X, GY - Math.round(h) - tumble, {
      character: v.me.character as never, colour: v.me.colour, view: 'side', scale: SCALE,
      anim: animOf(crashed, done, h > 0, s.stepIx), t: crashed ? ct : done ? Math.max(0, v.t - (s.finishAt ?? v.t)) : h > 0 ? 0 : s.x * 9,
    });
  }
  if (crashed) {
    // sparks and dirt thrown off at the point of the crash
    for (let k = 0; k < 5; k++) {
      const an = (ct / 1000) * 11 + (k * Math.PI * 2) / 5;
      const rr = 10 + Math.min(ct, 400) / 20;
      rect(c, RIDER_X + WHEEL_DX + 4 + Math.cos(an) * rr, GY - 14 - tumble / 2 + Math.sin(an) * rr * 0.7, 2, 2, k % 2 === 0 ? PAL.yellow : PAL.white);
    }
  }
}

// ---------------------------------------------------------------- the finish
function drawFinish(c: C, myX: number): void {
  const fx = sx(COURSE_PX, myX);
  if (fx < -20 || fx > PX_W + 20) return;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) rect(c, fx - 3 + j * 2, GY + i * 2, 2, 2, (i + j) % 2 === 0 ? PAL.white : PAL.ink); // chequered strip on the dirt
  rect(c, fx - 4, GY - 96, 3, 96, PAL.snow);
  rect(c, fx + 5, GY - 96, 3, 96, PAL.snow);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) rect(c, fx - 1 + i * 1, GY - 98 + j * 3, 1, 3, (i + j) % 2 === 0 ? PAL.ink : PAL.white);
  rect(c, fx - 6, GY - 100, 16, 4, PAL.yellow);
  rect(c, fx - 6, GY - 100, 16, 1, PAL.white);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) rect(c, fx - 5 + i * 2, GY - 99 + j * 1, 2, 1, (i + j) % 2 === 0 ? PAL.ink : PAL.white);
}

// ---------------------------------------------------------------- top band
export const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

function drawBand(c: C, v: PhoneView): void {
  const { s } = v;
  rect(c, 0, 0, PX_W, BAND, PAL.night);
  drawRivalStrip(c, 4, 3, v.rows, v.me.id, { direction: 'lower-wins', gapText, w: 172, tieWithin: 'text' });
  // the time, once the round runs
  if (v.phase !== 'ready') text(c, secs(s.timeMs ?? v.t), 176, 15, { align: 'right', colour: s.timeMs !== null ? PAL.yellow : PAL.white });
  // the thin progress line: you, and the others as ticks
  rect(c, 4, 25, 172, 1, PAL.slate);
  for (const g of v.ghosts) rect(c, 4 + Math.round(Math.min(1, g.x / COURSE_PX) * 171), 24, 1, 3, teamRamp(g.player.colour).mid);
  rect(c, 4, 25, Math.round(Math.min(1, s.x / COURSE_PX) * 172), 1, PAL.yellow);
  rect(c, 4 + Math.round(Math.min(1, s.x / COURSE_PX) * 171), 23, 2, 5, PAL.white);
}

function drawWord(c: C, w: Word): void {
  const scale = 2;
  const x = Math.round((PX_W - textWidth(w.text, scale)) / 2);
  const y = 56 - Math.round(textHeight(scale) / 2);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1], [0, 2], [1, 2]]) text(c, w.text, x + dx, y + dy, { scale, colour: PAL.ink });
  text(c, w.text, x, y, { scale, colour: w.colour });
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const shake = s.crashLeft > CRASH_MS - 160 ? (Math.floor(v.t / 40) % 2 === 0 ? 2 : -2) : 0;
  c.save();
  c.translate(shake, 0);
  drawSky(c, s.x);
  drawGround(c, s.x);
  // a hit mound or log stays whole while the rider tumbles against it, then is flattened as the bike rolls on
  for (let i = 0; i < s.course.length; i++) drawObstacle(c, s.course[i]!, s.x, s.state[i] === 2 && s.crashLeft <= 0);
  drawFinish(c, s.x);
  drawGhosts(c, v);
  drawEffects(c, v);
  drawMe(c, v);
  c.restore();
  drawBand(c, v);
  if (v.word && v.phase === 'playing') drawWord(c, v.word);
}

// The geometry the picture and the rules share, for the tests and the dev checks.
export const DRAWN = { wheelDx: WHEEL_DX, wheelR: WHEEL_R, hubY: HUB_Y };
