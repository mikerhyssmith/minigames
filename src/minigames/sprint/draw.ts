// 100 Metres drawing: the phone's side view (a flat track in shallow perspective, your lane in front, the rivals as
// dithered ghosts in the lanes behind), the rival strip, one readout and one message. Whole art pixels from the pixel
// kit's palette (docs/art.md); a function of the state and the game clock.
//
// Layout (px, 180 x 320): the strip and the time on top (0 to 30); the stands (30 to 80), where the one message goes;
// the track (80 to 262), your runner at x = 50, 1 m = 4 px, the camera following you; the apron below, with the hand
// until you have taken a few strides.

import type { MinigamePlayer } from '../types';
import { PAL, PX_H, PX_W, drawCharacter, drawGestureHint, rect, shadow, teamRamp, text, textHeight, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { POSE_ANIM, TRACK_M, gapText, sayAt, type PoseCode, type RunnerView, type SprintState } from './logic';

type C = CanvasRenderingContext2D;

export const PX_PER_M = 4;
export const ME_X = 50;
export const FEET_Y = 250;          // your lane: the runner's feet
const LANE_LINE = 3;                // a lane line sits this far under the feet of the lane it closes
const STANDS_TOP = 30;
const TRACK_TOP = 80;
const WALL_H = 6;
const BOTTOM = FEET_Y + LANE_LINE + 4;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const screenX = (d: number, myD: number): number => Math.round(ME_X + (d - myD) * PX_PER_M);
export const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

// The lanes behind yours share the whole track; your lane stays full size.
export function laneSpacing(rivals: number): number {
  return clamp(Math.floor((FEET_Y - (TRACK_TOP + 14)) / Math.max(1, rivals)), 4, 22);
}
export const laneFeet = (spacing: number, lane: number): number => FEET_Y - lane * spacing;

export interface Fig {
  player: MinigamePlayer;
  lane: number;      // 1 = the lane behind yours
  d: number;         // metres
  pose: PoseCode;
  animT: number;
  figure: boolean;   // drawn as a dithered runner (the nearest six), else as a marker
}

function drawStands(c: C, myD: number): void {
  const bottom = TRACK_TOP - WALL_H;
  rect(c, 0, STANDS_TOP, PX_W, bottom - STANDS_TOP, PAL.navy);
  for (let y = STANDS_TOP + 3; y < bottom; y += 6) rect(c, 0, y, PX_W, 1, PAL.indigo);
  const off = Math.floor(myD * PX_PER_M * 0.25);
  for (let y = STANDS_TOP + 5; y < bottom - 1; y += 6) {
    for (let x = 0; x < PX_W; x += 3) {
      const h = ((x + off) * 31 + y * 17) % 11;
      if (h < 3) rect(c, x, y, 2, 2, h === 0 ? PAL.lavender : h === 1 ? PAL.pink : PAL.slate);
    }
  }
  for (let i = -1; i < 6; i++) rect(c, (((i * 40 - off) % 240) + 240) % 240 - 20, STANDS_TOP, 2, bottom - STANDS_TOP, PAL.night);
}

function drawWall(c: C, myD: number): void {
  const y = TRACK_TOP - WALL_H;
  const first = Math.floor((myD - ME_X / PX_PER_M) / 5) - 1;
  for (let i = first; i <= first + 12; i++) {
    const x0 = screenX(i * 5, myD);
    rect(c, x0, y, 20, WALL_H, i % 2 === 0 ? PAL.indigo : PAL.slate);
    rect(c, x0, y, 20, 1, PAL.lavender);
  }
  rect(c, 0, TRACK_TOP - 1, PX_W, 1, PAL.ink);
}

function drawTrack(c: C, myD: number, spacing: number): void {
  rect(c, 0, TRACK_TOP, PX_W, BOTTOM - TRACK_TOP, PAL.track);
  rect(c, 0, FEET_Y + LANE_LINE + 1, PX_W, BOTTOM - (FEET_Y + LANE_LINE + 1), PAL.trackD);
  for (let k = 0; laneFeet(spacing, k) + LANE_LINE > TRACK_TOP + 2; k++) rect(c, 0, laneFeet(spacing, k) + LANE_LINE, PX_W, 1, PAL.snow);
  // marks every 2 m along the front line: the ground you are covering
  const first = Math.floor((myD - ME_X / PX_PER_M) / 2) - 1;
  for (let i = first; i <= first + 26; i++) rect(c, screenX(i * 2, myD), FEET_Y + LANE_LINE + 1, 1, 3, PAL.track);
  // the start line and the finish line, over every lane
  rect(c, screenX(0, myD) - 1, TRACK_TOP, 2, BOTTOM - TRACK_TOP, PAL.snow);
  const fx = screenX(TRACK_M, myD);
  for (let y = TRACK_TOP, i = 0; y < BOTTOM; y += 2, i++) {
    rect(c, fx, y, 2, 2, i % 2 === 0 ? PAL.white : PAL.ink);
    rect(c, fx + 2, y, 2, 2, i % 2 === 0 ? PAL.ink : PAL.white);
  }
  // the apron under the rail, plain
  rect(c, 0, BOTTOM, PX_W, 320 - BOTTOM, PAL.navy);
  rect(c, 0, BOTTOM, PX_W, 1, PAL.slate);
}

// A rival too far or too many to draw as a runner: a block in their colour with an ink outline.
function marker(c: C, x: number, y: number, colour: string): void {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
}

// The one message, big and in the middle, with an ink outline so it reads over any lane.
function bigMessage(c: C, str: string, colour: string, scale: number): void {
  const w = textWidth(str, scale);
  const x = Math.round((PX_W - w) / 2);
  const y = Math.round(150 - textHeight(scale) / 2);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1], [0, 2], [1, 2]]) text(c, str, x + dx, y + dy, { scale, colour: PAL.ink });
  text(c, str, x, y, { scale, colour });
}

// The gun's flash over the whole screen: solid white, then thinning out in rows (no alpha in pixel art).
function gunFlash(c: C, sinceGun: number): void {
  if (sinceGun < 0 || sinceGun >= 300) return;
  if (sinceGun < 120) {
    rect(c, 0, 0, PX_W, PX_H, PAL.white);
    return;
  }
  const every = sinceGun < 200 ? 2 : 4; // every other row, then every fourth
  for (let y = 0; y < PX_H; y += every) rect(c, 0, y, PX_W, 1, PAL.white);
}

// A puff of dust where a foot came down: three specks that spread and rise over a third of a second.
function drawDust(c: C, s: SprintState, myD: number): void {
  for (const r of s.recent) {
    const age = s.t - r.t;
    if (age < 0 || age > 320) continue;
    const k = Math.floor(age / 80);
    const x = screenX(r.d, myD) - 3;
    rect(c, x - k * 2, FEET_Y - 1 - k, 3 - (k >> 1), 3 - (k >> 1), PAL.snow);
    rect(c, x - 2 - k * 3, FEET_Y - k * 2, 2, 2, PAL.slate);
    if (k < 3) rect(c, x + 1 - k, FEET_Y - 3 - k * 2, 2, 2, PAL.snow);
  }
}

// Speed lines behind the runner: more and longer the faster, sliding back with the ground.
function drawStreaks(c: C, v: number, myD: number): void {
  if (v < 3) return;
  const n = Math.min(5, Math.floor(v / 2));
  const len = Math.round(4 + v * 2);
  for (let i = 0; i < n; i++) {
    const slide = Math.floor(myD * PX_PER_M * 1.6 + i * 23) % 36;
    rect(c, ME_X - 16 - slide - len, FEET_Y - 8 - i * 9, len, 1, PAL.white);
  }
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
  const myD = v.phase === 'ready' ? 0 : v.mePose.dist;
  const spacing = laneSpacing(v.figs.length);
  drawStands(c, myD);
  drawWall(c, myD);
  drawTrack(c, myD, spacing);
  // the blocks at the start line
  const bx = screenX(0, myD);
  for (let k = v.figs.length; k >= 0; k--) rect(c, bx - 6, laneFeet(spacing, k) - 1, 5, 2, PAL.slate);

  const sinceGun = s.t - s.gun;

  // rivals, the furthest lane first, then you
  for (const f of [...v.figs].sort((a, b) => b.lane - a.lane)) {
    const feet = laneFeet(spacing, f.lane);
    const x = screenX(f.d, myD);
    if (x < -8 || x > PX_W + 8) continue;
    if (!f.figure) {
      marker(c, x, feet - 4, f.player.colour);
      continue;
    }
    shadow(c, x, feet + 1, 8);
    drawCharacter(c, x, feet, { character: f.player.character as never, colour: f.player.colour, anim: POSE_ANIM[f.pose] ?? 'idle', t: f.animT, view: 'side', size: 'far', ghost: true });
  }
  drawStreaks(c, s.v, myD);
  drawDust(c, s, myD);
  shadow(c, ME_X, FEET_Y + 1, 14);
  drawCharacter(c, ME_X, FEET_Y, { character: v.me.character as never, colour: v.me.colour, anim: POSE_ANIM[v.mePose.pose] ?? 'idle', t: v.mePose.animT, view: 'side' });

  if (v.hint) drawGestureHint(c, 'tap-rhythm', 90, 282, v.clock, undefined, 1);

  // the strip and the time, over everything but the message
  rect(c, 0, 0, PX_W, STANDS_TOP, PAL.night);
  drawRivalStrip(c, 4, 3, v.rows, v.me.id, { direction: 'lower-wins', gapText, w: 172, tieWithin: 'text' });
  if (v.phase !== 'ready' && sinceGun >= 0) {
    const shown = s.timeMs !== null ? s.timeMs : Math.min(sinceGun, 99999);
    text(c, secs(shown), 176, 19, { align: 'right', colour: s.timeMs !== null ? PAL.yellow : PAL.white });
  }
  // the gun: the whole screen flashes, then the one message
  if (v.phase === 'playing') gunFlash(c, sinceGun);
  const say = v.phase === 'playing' ? sayAt(s, v.t) : v.phase === 'ready' ? 'WAIT...' : null;
  if (say) bigMessage(c, say, say === 'GO!' ? PAL.good : say === 'WAIT...' || say === 'TOO SOON!' ? PAL.bad : PAL.yellow, say === 'GO!' ? 6 : say === 'FINISHED' ? 3 : 4);
}
