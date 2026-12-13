// 100 Metres drawing: the phone's side view (a flat track in shallow perspective, your lane in front, the rivals as
// dithered ghosts in the lanes behind), the rival strip and one readout. Whole art pixels from the pixel kit's palette
// (docs/art.md); a function of the state and the game clock. There is no word on the playfield: the countdown's GO!
// is the start, and the race is felt in the scenery: ground marks and 10 m boards that rush past, a crowd and
// hoardings with parallax, speed lines and dust that grow with speed, and a camera that pushes in as you speed up; the speed comes in five gears (logic.ts) with a longer stride and a deeper
// lean each, more lines and bigger dust, a flash of lines when a gear is reached and a streak behind you at the top.
//
// Layout (px, 180 x 320): the strip and the time on top (0 to 30); the stands (30 to 80); the track (80 to 262), your
// runner at x = 54 (the left third), 6 to 7.5 px per metre by speed, the camera following you; the foreground apron
// below, scrolling faster than the track; the hand until you have taken a few strides.

import type { MinigamePlayer } from '../types';
import { PAL, PX_H, PX_W, drawCharacter, drawGestureHint, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { isKeyed, sprintRun } from './run';
import { CYCLE_MS, FINISH_FLASH_MS, GEARS, GEAR_UP, GEAR_FLASH_MS, POSE_ANIM, TRACK_M, gapText, pxPerM, type PoseCode, type RunnerView, type SprintState } from './logic';

type C = CanvasRenderingContext2D;

export const ME_X = 62;
export const ME_SCALE = 3;          // your runner is drawn three times the size of the rivals
const RIVAL_GAP = 56;               // the rivals' lanes start this far above your feet: clear of your head
export const FEET_Y = 250;          // your lane: the runner's feet
const LANE_LINE = 3;                // a lane line sits this far under the feet of the lane it closes
const STANDS_TOP = 30;
const TRACK_TOP = 80;
const WALL_H = 6;
const BOTTOM = FEET_Y + LANE_LINE + 4;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const screenX = (d: number, myD: number, ppm: number): number => Math.round(ME_X + (d - myD) * ppm);
export const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);
const wrap = (v: number, n: number): number => ((v % n) + n) % n;

export const runAnim = sprintRun;

// The lanes behind yours share the whole track; your lane stays full size.
export function laneSpacing(rivals: number): number {
  return clamp(Math.floor((FEET_Y - RIVAL_GAP - (TRACK_TOP + 14)) / Math.max(1, rivals - 1)), 4, 22);
}
export const laneFeet = (spacing: number, lane: number): number => (lane === 0 ? FEET_Y : FEET_Y - RIVAL_GAP - (lane - 1) * spacing);

export interface Fig {
  player: MinigamePlayer;
  lane: number;      // 1 = the lane behind yours
  d: number;         // metres
  pose: PoseCode;
  animT: number;
  gear: number;      // 0 to 4, from their pose code
  figure: boolean;   // drawn as a dithered runner (the nearest six), else as a marker
}

// Two layers of crowd, the far one slow: heads in rows.
function drawStands(c: C, myD: number, ppm: number, gear: number, t: number): void {
  const bottom = TRACK_TOP - WALL_H;
  rect(c, 0, STANDS_TOP, PX_W, bottom - STANDS_TOP, PAL.navy);
  for (let y = STANDS_TOP + 3; y < bottom; y += 6) rect(c, 0, y, PX_W, 1, PAL.indigo);
  if (gear >= GEARS - 1) {
    // top gear: the crowd goes by too fast to see, long horizontal bands that shift with the ground
    const off = Math.floor(myD * ppm * 0.35);
    for (let y = STANDS_TOP + 5, i = 0; y < bottom - 1; y += 6, i++) {
      for (let x = 0, j = 0; x < PX_W + 40; x += 22 + ((j * 7) % 13), j++) {
        const w = 14 + ((j * 5 + i * 3) % 12);
        rect(c, wrap(x - off * (1 + (i % 2)) - (Math.floor(t / 33) % 4) * 6, PX_W + 40) - 20, y, w, 2, (j + i) % 3 === 0 ? PAL.pink : (j + i) % 3 === 1 ? PAL.lavender : PAL.slate);
      }
    }
    return;
  }
  const layers: [number, number][] = [[0.15, 0], [0.35, 3]];
  for (const [k, row] of layers) {
    const off = Math.floor(myD * ppm * k);
    for (let y = STANDS_TOP + 5 + row; y < bottom - 1; y += 6) {
      for (let x = 0; x < PX_W + 4; x += 4) {
        const wx = x + off;
        const h = (Math.floor(wx / 4) * 31 + y * 17) % 11;
        if (h < 4) rect(c, wrap(x - off, PX_W + 4) - 2, y, 2, 2, h === 0 ? PAL.lavender : h === 1 ? PAL.pink : h === 2 ? PAL.slate : PAL.indigo);
      }
    }
  }
}

// Hoardings along the track's far edge at full ground speed, 5 m a board, and the 10 m boards with big numbers.
function drawWall(c: C, myD: number, ppm: number): void {
  const y = TRACK_TOP - WALL_H;
  const first = Math.floor((myD - ME_X / ppm) / 5) - 1;
  const last = Math.ceil((myD + (PX_W - ME_X) / ppm) / 5) + 1;
  for (let i = first; i <= last; i++) {
    const x0 = screenX(i * 5, myD, ppm);
    const w = Math.round(5 * ppm);
    rect(c, x0, y, w, WALL_H, i % 2 === 0 ? PAL.indigo : PAL.slate);
    rect(c, x0, y, w, 1, PAL.lavender);
  }
  rect(c, 0, TRACK_TOP - 1, PX_W, 1, PAL.ink);
  for (let m = 10; m <= TRACK_M - 10; m += 10) {
    const x = screenX(m, myD, ppm);
    if (x < -24 || x > PX_W + 24) continue;
    const str = String(m);
    const w = textWidth(str, 2) + 6;
    rect(c, x - w / 2 - 1, y - 18, w + 2, 18, PAL.ink);
    rect(c, x - w / 2, y - 17, w, 16, PAL.white);
    text(c, str, x - textWidth(str, 2) / 2, y - 17 + 3, { scale: 2, colour: PAL.ink });
  }
}

function drawTrack(c: C, myD: number, ppm: number, spacing: number, speed: number): void {
  rect(c, 0, TRACK_TOP, PX_W, BOTTOM - TRACK_TOP, PAL.track);
  rect(c, 0, FEET_Y + LANE_LINE + 1, PX_W, BOTTOM - (FEET_Y + LANE_LINE + 1), PAL.trackD);
  for (let k = 0; laneFeet(spacing, k) + LANE_LINE > TRACK_TOP + 2; k++) rect(c, 0, laneFeet(spacing, k) + LANE_LINE, PX_W, 1, PAL.snow);
  const lo = myD - ME_X / ppm - 2;
  const hi = myD + (PX_W - ME_X) / ppm + 2;
  // ground marks in your lane every metre, longer the faster you go: what the legs are measured against
  const mw = 2 + Math.floor(speed / 2);
  for (let i = Math.floor(lo); i <= Math.ceil(hi); i++) rect(c, screenX(i, myD, ppm), FEET_Y + LANE_LINE + 1, mw, 3, PAL.track);
  // a stripe over every lane each 10 m
  for (let m = Math.ceil(lo / 10) * 10; m <= hi; m += 10) if (m > 0 && m < TRACK_M) rect(c, screenX(m, myD, ppm), TRACK_TOP, 2 + Math.floor(speed / 4), FEET_Y + LANE_LINE - TRACK_TOP, PAL.snow);
  // the start line
  rect(c, screenX(0, myD, ppm) - 1, TRACK_TOP, 2, BOTTOM - TRACK_TOP, PAL.snow);
  // the finish: checkers over every lane, the gantry post and its banner
  const fx = screenX(TRACK_M, myD, ppm);
  for (let y = TRACK_TOP, i = 0; y < BOTTOM; y += 2, i++) {
    rect(c, fx, y, 2, 2, i % 2 === 0 ? PAL.white : PAL.ink);
    rect(c, fx + 2, y, 2, 2, i % 2 === 0 ? PAL.ink : PAL.white);
  }
  if (fx > -30 && fx < PX_W + 10) {
    rect(c, fx + 1, TRACK_TOP - 34, 2, 28, PAL.ink);
    for (let x = 0; x < 24; x += 3) for (let y = 0; y < 6; y += 3) rect(c, fx - 22 + x, TRACK_TOP - 34 + y, 3, 3, ((x + y) / 3) % 2 === 0 ? PAL.white : PAL.ink);
  }
  // the apron: dark floor in front of the rail, its stripes rushing past faster than the track (it is nearer)
  rect(c, 0, BOTTOM, PX_W, 320 - BOTTOM, PAL.navy);
  rect(c, 0, BOTTOM, PX_W, 1, PAL.slate);
  if (speed > 1) {
    const off = Math.floor(myD * ppm * 1.8);
    const len = Math.round(6 + speed * 1.2);
    for (let i = 0; i < 6; i++) for (let row = 0; row < 3; row++) rect(c, wrap(i * 41 + row * 17 - off, PX_W + 40) - 20, BOTTOM + 6 + row * 14, len, 2, PAL.indigo);
  }
}

// The tape across the line (every lane) until you break it, then two scraps trailing behind the chest.
function drawTape(c: C, s: SprintState, myD: number, ppm: number): void {
  const fx = screenX(TRACK_M, myD, ppm);
  if (s.timeMs === null) {
    if (fx > -4 && fx < PX_W + 4) for (let y = TRACK_TOP; y < FEET_Y + LANE_LINE; y += 4) rect(c, fx + 4, y, 1, 3, y % 8 === 0 ? PAL.pink : PAL.white);
    return;
  }
  const since = Math.max(0, s.t - (s.finishAt ?? s.t));
  const k = Math.floor(since / 40);
  if (since < 700) {
    rect(c, ME_X + 12 - k, FEET_Y - 63 + (k >> 1), 16, 2, PAL.pink);
    rect(c, ME_X + 8 - k * 2, FEET_Y - 55 - (k >> 1), 12, 2, PAL.white);
    rect(c, ME_X + 4 - k * 3, FEET_Y - 59 + (k >> 2), 10, 2, PAL.pink);
  }
}

// A rival too far or too many to draw as a runner: a block in their colour with an ink outline.
function marker(c: C, x: number, y: number, colour: string): void {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
}

// The white flash at the line: solid, then thinning out in rows (no alpha in pixel art).
function finishFlash(c: C, since: number): void {
  if (since < 0 || since >= FINISH_FLASH_MS) return;
  if (since < 100) {
    rect(c, 0, 0, PX_W, PX_H, PAL.white);
    return;
  }
  const every = since < 200 ? 2 : 4;
  for (let y = 0; y < PX_H; y += every) rect(c, 0, y, PX_W, 1, PAL.white);
}

// A puff of dust where a foot came down: it stays where it fell and rises and thins over a third of a second; a
// harder-running foot kicks up a bigger one.
function drawDust(c: C, s: SprintState, myD: number, ppm: number): void {
  for (const r of s.recent) {
    const age = s.t - r.t;
    if (age < 0 || age > 400) continue;
    const k = Math.floor(age / 80);
    const big = (r.v > 9 ? 3 : r.v > 6.5 ? 2 : r.v > 4 ? 1 : 0) * 2 + 3; // a harder-running foot kicks up a bigger puff
    const x = screenX(r.d, myD, ppm) - 12;
    const sz = Math.max(2, big - k);
    rect(c, x - k * 2, FEET_Y - 2 - k, sz, sz, PAL.snow);
    rect(c, x - 6 - k * 4, FEET_Y - 1 - k, 2 + (big >> 1), 2 + (big >> 1), PAL.slate);
    if (k < 4) rect(c, x + 3, FEET_Y - 6 - k * 3 - (big >> 1), 2 + big - k, 2 + (big >> 1), PAL.snow);
    if (big >= 5 && k < 3) rect(c, x - 12 - k * 5, FEET_Y - 4 - k, 4, 2, PAL.snow);
  }
}

// Streaks right at the feet: from the second gear, short bright dashes flying back along the ground, quicker and longer
// with the gear, so the ground itself seems to tear past.
function drawFootStreaks(c: C, v: number, gear: number, myD: number, ppm: number, t: number): void {
  if (gear < 1) return;
  const n = 3 + gear * 2;
  const len = Math.round(8 + v * 3);
  const off = Math.floor(myD * ppm * 2.4) + Math.floor(t / 16) * 3;
  for (let i = 0; i < n; i++) {
    const x = wrap(i * 29 + 70 - off * (1 + (i % 3) * 0.3), PX_W + 80) - 60;
    const y = FEET_Y - 8 + ((i * 5) % 16);
    rect(c, x, y, len, 1, i % 2 === 0 ? PAL.white : PAL.yellow);
  }
}

// Speed lines over the track: none in the first gear, then more of them and longer with every gear, streaming back
// faster than the ground.
const STREAKS = [0, 3, 7, 12, 18] as const;
function drawStreaks(c: C, v: number, gear: number, myD: number, ppm: number): void {
  const n = STREAKS[gear]!;
  if (n === 0) return;
  const len = Math.round(6 + v * 3);
  const span = BOTTOM - TRACK_TOP - 14;
  for (let i = 0; i < n; i++) {
    const x = wrap(i * 53 + 90 - myD * ppm * (1.8 + (i % 3) * 0.45), PX_W + 90) - 45;
    const y = TRACK_TOP + 6 + ((i * 37) % span);
    rect(c, x, y, len, 1, i % 2 === 0 ? PAL.white : PAL.lavender);
  }
}

// The streak behind you at the top gear: seven bands in white and yellow (they read against the red track), long and
// ragged, flickering with the clock, starting behind the runner's back.
function drawTrail(c: C, t: number): void {
  const flick = Math.floor(t / 50) % 3;
  const bands: [number, number, string][] = [[FEET_Y - 62, 44, PAL.yellow], [FEET_Y - 53, 70, PAL.white], [FEET_Y - 44, 96, PAL.yellow], [FEET_Y - 35, 120, PAL.white], [FEET_Y - 26, 96, PAL.yellow], [FEET_Y - 17, 70, PAL.white], [FEET_Y - 8, 44, PAL.yellow]];
  bands.forEach(([y, len, col], i) => {
    const l = len - ((i + flick) % 3) * 6;
    for (let x = 0; x < l; x += 2) if ((x / 2 + i + flick) % 5 !== 0 || x < l / 2) rect(c, ME_X - 26 - x - 2, y, 2, 4, x > l * 0.65 ? PAL.white : col);
  });
}

// A gear reached: three white lines flash through the track at your height, shortening away over GEAR_FLASH_MS.
function drawGearFlash(c: C, s: SprintState): void {
  const age = s.t - s.gearAt;
  if (age < 0 || age >= GEAR_FLASH_MS || s.gear === 0) return;
  const k = Math.floor((age / GEAR_FLASH_MS) * 4);
  for (let i = 0; i < 3; i++) rect(c, 0, FEET_Y - 14 - i * 24, PX_W - k * 36, 2, PAL.white);
}

// Your runner, with the cartoon speed on top of the cycle: from the third gear dithered after-images of the previous key
// poses trail behind (never alpha), the feet leave smears, and at the top gear a whirl of legs (an old cartoon's spinning
// feet) turns under the body between the key poses. Art px are 3 screen px: art (ax, ay) is at (ME_X + (ax - 16) * 3,
// FEET_Y + (ay - 31) * 3).
const art = (ax: number, ay: number): [number, number] => [ME_X + (ax - 16) * ME_SCALE, FEET_Y + (ay - 31) * ME_SCALE];

function drawLegBlur(c: C, hipAt: [number, number], colour: string, t: number): void {
  const ramp = teamRamp(colour);
  const R = 8 * ME_SCALE;
  const cx = hipAt[0] + 3;
  const cy = hipAt[1] + 7 * ME_SCALE;
  const spin = (t / 14) % 8;
  // a checkered disc, then the feet round it in the shirt colour and the shoe's white
  for (let y = -R; y < R; y += ME_SCALE) for (let x = -R; x < R; x += ME_SCALE) {
    const gx = Math.round(x / ME_SCALE);
    const gy = Math.round(y / ME_SCALE);
    if (gx * gx + gy * gy > 64 || (gx + gy) % 2 !== 0) continue;
    rect(c, cx + x, cy + y, ME_SCALE, ME_SCALE, PAL.slate);
  }
  for (let k = 0; k < 8; k += 2) {
    const a = ((k + spin) / 8) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * 6) * ME_SCALE;
    const y = Math.round(Math.sin(a) * 6) * ME_SCALE;
    rect(c, cx + x - 3, cy + y - 3, 9, 6, PAL.ink);
    rect(c, cx + x - 3, cy + y - 3, 6, 3, k % 4 === 0 ? ramp.light : PAL.white);
  }
}

function drawRunner(c: C, v: PhoneView, t: number, ready: boolean): void {
  const gear = ready ? 0 : v.mePose.gear;
  const running = !ready && v.mePose.pose === 3;
  const drive = Math.floor((v.s.v / GEAR_UP[0]!) * 4);
  const anim = ready ? 'sprintSet' : running ? sprintRun(gear, drive) : POSE_ANIM[v.mePose.pose] ?? 'idle';
  const animT = ready ? 0 : v.mePose.animT;
  const opts = { character: v.me.character as never, colour: v.me.colour, view: 'side' as const, scale: ME_SCALE };
  if (running && gear >= 2) {
    const quarter = CYCLE_MS / (isKeyed(gear) ? 4 : 8);
    // after-images: the poses a moment ago, further behind, dithered
    const lag = quarter * (isKeyed(gear) ? 1 : 2);
    if (gear >= 3) drawCharacter(c, ME_X - 24, FEET_Y, { ...opts, anim, t: Math.max(1, animT - lag), ghost: true });
    if (gear === 4) drawCharacter(c, ME_X - 51, FEET_Y, { ...opts, anim, t: Math.max(1, animT - 2 * lag), ghost: 'crowd' });
    // smears behind the feet
    const fr2 = sprintRun(gear).frames;
    const f2 = fr2[Math.floor((animT % CYCLE_MS) / (CYCLE_MS / fr2.length)) % fr2.length]!;
    for (const foot of [f2.legFront[1], f2.legBack[1]]) {
      const [x, y] = art(foot[0], foot[1]);
      const len = 6 + gear * 5;
      rect(c, x - len - 6, y - 1, len, 2, PAL.white);
      rect(c, x - Math.round(len * 0.6) - 6, y + 2, Math.round(len * 0.6), 2, PAL.yellow);
    }
    if (gear === GEARS - 1) {
      const fr = sprintRun(gear).frames;
      const f = fr[Math.floor((animT % CYCLE_MS) / (CYCLE_MS / fr.length)) % fr.length]!;
      drawLegBlur(c, art(f.hip[0], f.hip[1]), v.me.colour, t);
    }
  }
  drawCharacter(c, ME_X, FEET_Y, { ...opts, anim, t: animT });
}

export interface PhoneView {
  s: SprintState;
  t: number;                 // the frame's game time (0 in the ready state)
  clock: number;             // a clock that runs in the countdown too (the hand)
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  figs: Fig[];
  mePose: RunnerView;
  hint: boolean;
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const ready = v.phase === 'ready';
  const myD = ready ? 0 : v.mePose.dist;
  const ppm = ready ? pxPerM(0) : pxPerM(s.v);
  const spacing = laneSpacing(v.figs.length);
  drawStands(c, myD, ppm, ready ? 0 : s.gear, v.t);
  drawWall(c, myD, ppm);
  drawTrack(c, myD, ppm, spacing, ready ? 0 : s.v);
  // the blocks at the start line
  const bx = screenX(0, myD, ppm);
  for (let k = v.figs.length; k >= 0; k--) rect(c, bx - 6, laneFeet(spacing, k) - 1, 5, 2, PAL.slate);

  drawTape(c, s, myD, ppm);

  // rivals, the furthest lane first, then you
  for (const f of [...v.figs].sort((a, b) => b.lane - a.lane)) {
    const feet = laneFeet(spacing, f.lane);
    const x = screenX(f.d, myD, ppm);
    if (x < -8 || x > PX_W + 8) continue;
    if (!f.figure) {
      marker(c, x, feet - 4, f.player.colour);
      continue;
    }
    shadow(c, x, feet + 1, 8);
    const anim = f.pose === 3 ? runAnim(f.gear) : POSE_ANIM[f.pose] ?? 'idle';
    drawCharacter(c, x, feet, { character: f.player.character as never, colour: f.player.colour, anim, t: f.animT, view: 'side', size: 'far', ghost: true });
  }
  if (!ready) {
    drawStreaks(c, s.v, s.gear, myD, ppm);
    drawDust(c, s, myD, ppm);
    drawFootStreaks(c, s.v, s.gear, myD, ppm, s.t);
    drawGearFlash(c, s);
    if (s.gear === GEARS - 1 && s.timeMs === null) drawTrail(c, s.t);
  }
  shadow(c, ME_X, FEET_Y + 1, 30);
  drawRunner(c, v, v.t, ready);

  if (v.hint) drawGestureHint(c, 'tap-rhythm', 90, 282, v.clock, undefined, 1);

  // the strip and the time, over everything
  rect(c, 0, 0, PX_W, STANDS_TOP, PAL.night);
  drawRivalStrip(c, 4, 3, v.rows, v.me.id, { direction: 'lower-wins', gapText, w: 172, tieWithin: 'text' });
  if (!ready) text(c, secs(s.timeMs !== null ? s.timeMs : Math.min(s.t, 99999)), 176, 19, { align: 'right', colour: s.timeMs !== null ? PAL.yellow : PAL.white });
  if (s.timeMs !== null && s.finishAt !== null) finishFlash(c, s.t - s.finishAt);
}
