// Archery drawing: the drifting target (shared by the phone and the stage at different scales), the phone's one
// readout, the aim, the score pop, and the stage's world. Whole art pixels from the pixel kit's palette
// (docs/art.md); every moving thing is a function of the state and the game clock.
//
// Layout of the phone (px, 180 x 320): readout and rival strip y 0..22; the target y 35..115 (1 px = 2 u); your
// archer at the bottom, y 300.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, drawGestureHint, line, rect, shadow, teamRamp, text } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  FACE_R, FLIGHT_MS, TARGET_Y, aimOf, arrowsLeft, ringWord, targetX,
  type ArcherAnim, type ArcheryState, type LandedArrow, type Round,
} from './logic';

type C = CanvasRenderingContext2D;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// ---------------------------------------------------------------- the face
// The standard colours, outside in: white (1, 2), black (3, 4), blue (5, 6), red (7, 8), gold (9, 10); the bullseye
// (10) is the inner dot. Radii in u.
const RINGS: Array<[number, string]> = [
  [FACE_R, PAL.snow], [64, PAL.charcoal], [48, PAL.blue], [32, PAL.bad], [16, PAL.yellow], [8, PAL.gold],
];

// k is px per u.
function drawFace(c: C, cx: number, cy: number, k: number): void {
  circle(c, cx, cy, Math.round(FACE_R * k) + 1, PAL.ink);
  for (const [r, colour] of RINGS) circle(c, cx, cy, Math.max(1, Math.round(r * k)), colour);
}

// An arrow stuck in the face: yours is a solid block in your colour with an ink outline; a rival's is a dithered
// checker without one.
function stuck(c: C, x: number, y: number, colour: string, mine: boolean): void {
  const ramp = teamRamp(colour);
  if (mine) {
    rect(c, x - 3, y - 3, 7, 7, PAL.ink);
    rect(c, x - 2, y - 2, 5, 5, ramp.mid);
    rect(c, x - 2, y - 2, 5, 1, ramp.light);
    return;
  }
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) rect(c, x + dx, y + dy, 1, 1, ramp.mid);
}

function arrowShaft(c: C, x0: number, y0: number, x1: number, y1: number, f: number, colour: string): void {
  const ax = x0 + (x1 - x0) * f;
  const ay = y0 + (y1 - y0) * f;
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const dx = (x1 - x0) / len;
  const dy = (y1 - y0) / len;
  line(c, ax - dx * 6 + 1, ay - dy * 6 + 1, ax + dx * 3 + 1, ay + dy * 3 + 1, PAL.ink);
  line(c, ax - dx * 6, ay - dy * 6, ax + dx * 3, ay + dy * 3, colour);
}

// ---------------------------------------------------------------- the phone
const ME_X = 90;
const FEET_Y = 300;
const BOW_X = ME_X + 13;
const BOW_Y = FEET_Y - 19;
const POP_MS = 900;
const FLASH_MS = 300;

export interface RivalMarks {
  player: MinigamePlayer;
  arrows: LandedArrow[];
}

export interface PhoneView {
  s: ArcheryState;
  now: number;               // game time right now (continuous)
  clock: number;             // a clock that runs in the countdown too, for the hand and the figure
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  marks: RivalMarks[];
}

function myAnim(v: PhoneView): { anim: ArcherAnim | 'bowDraw' | 'bowHold'; t: number } {
  const { s, now } = v;
  if (v.phase === 'ready') return { anim: 'idle', t: v.clock };
  if (s.pull) {
    const since = Math.max(0, now - s.pull.at);
    return since < 440 ? { anim: 'bowDraw', t: since } : { anim: 'bowHold', t: since - 440 };
  }
  const last = s.shots[s.shots.length - 1];
  if (last) {
    const since = now - last.at;
    if (since < FLIGHT_MS) return { anim: 'bowRelease', t: Math.max(0, since) };
    if (since < FLIGHT_MS + 1200 && last.ring >= 10) return { anim: 'cheer', t: since - FLIGHT_MS };
  }
  return { anim: 'idle', t: v.clock };
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s, now } = v;
  const playing = v.phase === 'playing';
  const tx = targetX(s.round, playing || v.phase === 'over' ? now : 0);
  const cx = Math.round(tx / 2);
  const cy = TARGET_Y / 2;
  const px = (shot: { x: number; y: number }): { x: number; y: number } => ({ x: clamp(Math.round(cx + shot.x / 2), 3, 176), y: clamp(Math.round(cy + shot.y / 2), 24, 200) });

  // the range
  rect(c, 0, 0, PX_W, 272, PAL.indigo);
  dither(c, 0, 22, PX_W, 4, PAL.night, PAL.indigo);
  rect(c, 0, 272, PX_W, 48, PAL.grassD);
  dither(c, 0, 272, PX_W, 4, PAL.indigo, PAL.grassD);
  drawFace(c, cx, cy, 0.5);

  // arrows in the face: each rival's newest two (dithered), then all of yours
  for (const r of v.marks) {
    for (const a of r.arrows.slice(-2)) {
      const p = px(a);
      stuck(c, p.x, p.y, r.player.colour, false);
    }
  }
  for (const sh of s.shots) {
    if (!sh.landed) continue;
    const p = px(sh);
    stuck(c, p.x, p.y, v.me.colour, true);
  }

  // your arrow in the air
  for (const sh of s.shots) {
    if (sh.landed || now < sh.at) continue;
    const p = px({ x: sh.x + (targetX(s.round, sh.landAt) - tx), y: sh.y });
    arrowShaft(c, BOW_X, BOW_Y, p.x, p.y, clamp((now - sh.at) / FLIGHT_MS, 0, 1), PAL.snow);
  }

  // the aim: a dotted line from the bow to the crosshair where the arrow would land
  if (playing && s.pull) {
    const a = aimOf(s.pull);
    const ax = clamp(Math.round(a.x / 2), 4, 175);
    const ay = clamp(Math.round(a.y / 2), 24, 200);
    const d = Math.hypot(ax - BOW_X, ay - BOW_Y) || 1;
    for (let r = 6; r < d - 6; r += 6) rect(c, Math.round(BOW_X + ((ax - BOW_X) * r) / d), Math.round(BOW_Y + ((ay - BOW_Y) * r) / d), 2, 2, PAL.white);
    circle(c, ax, ay, 4, PAL.ink, false);
    circle(c, ax, ay, 3, PAL.white, false);
    rect(c, ax - 6, ay, 13, 1, PAL.white);
    rect(c, ax, ay - 6, 1, 13, PAL.white);
    rect(c, ax, ay, 1, 1, PAL.ink);
  }

  // your archer
  const me = myAnim(v);
  shadow(c, ME_X, FEET_Y + 1, 18);
  drawCharacter(c, ME_X, FEET_Y, { character: v.me.character as never, colour: v.me.colour, anim: me.anim as never, t: me.t, prop: 'bow' });

  // the pop for the newest arrow, and a flash on a bullseye
  const last = s.shots[s.shots.length - 1];
  if (last && last.landed) {
    const age = now - last.landAt;
    const p = px(last);
    if (last.ring >= 10 && age >= 0 && age < FLASH_MS) {
      circle(c, p.x, p.y, 4 + Math.floor(age / 40), PAL.white, false);
      circle(c, p.x, p.y, 6 + Math.floor(age / 25), PAL.yellow, false);
    }
    if (age >= 0 && age < POP_MS) {
      const colour = last.ring >= 10 ? PAL.yellow : last.ring === 0 ? PAL.bad : last.ring >= 7 ? PAL.good : PAL.white;
      text(c, ringWord(last.ring), p.x, clamp(p.y - 16 - Math.floor(age / 60), 24, 200), { align: 'center', scale: 2, colour, shadow: true });
    }
  }

  // the readout and the rival strip
  rect(c, 0, 0, PX_W, 22, PAL.night);
  text(c, `${arrowsLeft(s)} LEFT`, 4, 2, { colour: PAL.mist });
  text(c, `${s.points} PTS`, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', w: 172, gapText: (d) => String(Math.max(1, Math.round(d / 1000))) });

  // the countdown shows the hand; nothing is drawn over the range once it is under way
  if (v.phase === 'ready') drawGestureHint(c, 'hold-drag-release', 90, 215, v.clock, undefined, 1);
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 212, h: 166 };
const SK = 0.42;           // px per u
const S_FEET = 153;
const S_CY = Math.round(TARGET_Y * SK);

export interface StageArcher {
  player: MinigamePlayer;
  anim: ArcherAnim;
  t: number;
  arrows: LandedArrow[];       // every arrow of theirs heard of (landed or in the air)
}

export interface StageView {
  t: number;
  round: Round;
  archers: StageArcher[];
}

const stageSlot = (i: number, n: number): number => Math.round(((i + 0.5) * STAGE_WORLD.w) / n);

export function drawStageWorld(c: C, v: StageView): void {
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  const cxAt = (t: number): number => Math.round(106 + (targetX(v.round, t) - 180) * SK);
  rect(c, 0, 0, w, 124, PAL.indigo);
  dither(c, 0, 0, w, 4, PAL.night, PAL.indigo);
  rect(c, 0, 124, w, h - 124, PAL.grassD);
  dither(c, 0, 124, w, 4, PAL.indigo, PAL.grassD);
  rect(c, 0, 156, w, 2, PAL.snow);
  const cx = cxAt(Math.max(0, v.t));
  drawFace(c, cx, S_CY, SK);

  // every arrow stuck in the face, in its shooter's colour
  for (const a of v.archers) {
    for (const r of a.arrows) {
      if (r.landAt > v.t) continue;
      const x = clamp(cx + Math.round(r.x * SK), 2, w - 3);
      const y = clamp(S_CY + Math.round(r.y * SK), 2, 120);
      rect(c, x - 2, y - 2, 5, 5, PAL.ink);
      rect(c, x - 1, y - 1, 3, 3, teamRamp(a.player.colour).mid);
    }
  }

  // the shooting line: every archer, and their arrows in the air
  const n = Math.max(1, v.archers.length);
  const far = n > 6;
  v.archers.forEach((a, i) => {
    const x = stageSlot(i, n);
    shadow(c, x, S_FEET + 1, far ? 10 : 18);
    drawCharacter(c, x, S_FEET, {
      character: a.player.character as never, colour: a.player.colour, anim: a.anim, t: a.t, prop: 'bow', ...(far ? { size: 'far' as const } : {}),
    });
    const name = far ? initial(a.player) : a.player.name.toUpperCase().slice(0, 5);
    text(c, name, x, S_FEET + 6, { align: 'center', colour: teamRamp(a.player.colour).light, shadow: true });
    const bx = x + (far ? 5 : 11);
    const by = S_FEET - (far ? 10 : 19);
    for (const r of a.arrows) {
      if (v.t < r.at || v.t >= r.landAt) continue;
      const tipX = cxAt(r.landAt) + Math.round(r.x * SK);
      const tipY = S_CY + Math.round(r.y * SK);
      arrowShaft(c, bx, by, tipX, tipY, clamp((v.t - r.at) / FLIGHT_MS, 0, 1), teamRamp(a.player.colour).light);
    }
  });
}
