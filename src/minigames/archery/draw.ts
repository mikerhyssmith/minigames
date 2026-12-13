// Archery drawing: the drifting target (shared by the phone and the stage at different scales), the phone's one
// readout, the aim, the score pop, and the stage's world. Whole art pixels from the pixel kit's palette
// (docs/art.md); every moving thing is a function of the state and the game clock.
//
// Layout of the phone (px, 180 x 320): readout and rival strip y 0..22; the target y 35..115 (1 px = 2 u); your
// bow at the bottom, y 270..320. Before the first arrow the bow itself shows how: a hand pulls the string back and lets go.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, line, rect, shadow, teamRamp, text } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  FACE_R, FLIGHT_MS, TARGET_Y, aimOf, ringWord, targetX,
  type ArcherAnim, type ArcheryState, type Point, type LandedArrow, type Round,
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
// One view, from behind your bow: the target stands down-range in the upper half (1 px = 2 u), your bow is at the
// bottom centre, and the sight ring sits on the target plane where the arrow will land.
const GRIP = { x: 90, y: 276 };      // the bow's grip, px
const HORIZON = 122;
const POP_MS = 900;
const FLASH_MS = 300;
const SHAKE_MS = 160;
const STEP_PULSE_MS = 600;          // the ring that flies out of the target when it speeds up
const OWN_SHOWN = 12;               // your newest arrows left in the face (more would just be clutter)

// The teaching loop on the bow (clock ms): rest, pull back with the hand, hold, let go, rest. Returns how far the
// string is drawn (0..1) and whether the hand is on it; null once the loop is in its resting part.
const DEMO_MS = 2600;
function demoPull(clock: number): { draw: number; hand: boolean; burst: number } {
  const u = ((clock % DEMO_MS) + DEMO_MS) % DEMO_MS;
  if (u < 400) return { draw: 0, hand: u > 150, burst: -1 };
  if (u < 1300) {
    const f = (u - 400) / 900;
    return { draw: 0.55 * (1 - (1 - f) * (1 - f)), hand: true, burst: -1 };
  }
  if (u < 1650) return { draw: 0.55, hand: true, burst: -1 };
  return { draw: 0, hand: false, burst: u < 1900 ? u - 1650 : -1 };
}

// A big glove pinching the nock at (x, y) from the right, so the bottom of the picture never cuts it off, with
// chevrons under the nock that march down: pull this way.
function glove(c: C, x: number, y: number, clock: number): void {
  rect(c, x + 1, y - 3, 9, 7, PAL.ink);       // finger and thumb on the nock
  rect(c, x + 2, y - 2, 8, 2, PAL.white);
  rect(c, x + 2, y + 1, 8, 2, PAL.white);
  rect(c, x + 8, y - 8, 16, 17, PAL.ink);     // the hand
  rect(c, x + 9, y - 7, 14, 15, PAL.white);
  rect(c, x + 9, y + 6, 14, 2, PAL.silver);
  rect(c, x + 22, y - 5, 6, 11, PAL.ink);     // the cuff
  rect(c, x + 23, y - 4, 4, 9, PAL.yellow);
  const step = Math.floor(clock / 150) % 3;
  for (let i = 0; i < 2; i++) {
    const cy = y + 8 + i * 6 + step * 2;
    line(c, x - 4, cy, x, cy + 3, PAL.yellow);
    line(c, x, cy + 3, x + 4, cy, PAL.yellow);
  }
}

export interface RivalMarks {
  player: MinigamePlayer;
  arrows: LandedArrow[];
}

export interface PhoneView {
  s: ArcheryState;
  now: number;               // game time right now (continuous)
  clock: number;             // a clock that runs in the countdown too, for the hand
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  marks: RivalMarks[];
}

// An arrow from (x, y) towards (dx, dy) (unit), `len` px long, head at the far end.
function arrowAt(c: C, x: number, y: number, dx: number, dy: number, len: number, colour: string): void {
  const hx = x + dx * len;
  const hy = y + dy * len;
  line(c, x + 1, y + 1, hx + 1, hy + 1, PAL.ink);
  line(c, x, y, hx, hy, colour);
  if (len >= 8) {
    rect(c, Math.round(hx) - 1, Math.round(hy) - 1, 3, 3, PAL.snow);
    rect(c, Math.round(x) - 1, Math.round(y) - 1, 3, 2, PAL.bad);
  }
}

function drawBow(c: C, v: PhoneView, sight: Point | null): void {
  const { s } = v;
  const ramp = teamRamp(v.me.colour);
  const demo = !s.pull && s.shots.length === 0 && v.phase !== 'over' ? demoPull(v.clock) : null;
  const p = s.pull ?? (demo && demo.draw > 0 ? { x: 0, y: demo.draw * 90 } : null);
  const draw = p ? clamp(Math.hypot(p.x, p.y) / 90, 0, 1) : 0;
  const fx = Math.round(GRIP.x + (p ? clamp(p.x * 0.25, -18, 18) : 0));
  const fy = Math.round(GRIP.y + 20 + draw * 22);
  const tipY = 298 - Math.round(draw * 3);
  const tipL = { x: 38 + Math.round(draw * 8), y: tipY };
  const tipR = { x: 142 - Math.round(draw * 8), y: tipY };
  // limbs: grip to each tip, in two bent segments
  for (const [tip, sgn] of [[tipL, -1], [tipR, 1]] as const) {
    const mid = { x: GRIP.x + sgn * 30, y: GRIP.y + 8 };
    for (const [o, col] of [[2, PAL.ink], [1, PAL.ink], [0, ramp.mid], [-1, ramp.light]] as const) {
      line(c, GRIP.x + o, GRIP.y + o, mid.x + o, mid.y + o, col);
      line(c, mid.x + o, mid.y + o, tip.x + o, tip.y + o, col);
    }
  }
  rect(c, GRIP.x - 3, GRIP.y - 2, 7, 8, PAL.ink);
  rect(c, GRIP.x - 2, GRIP.y - 1, 5, 6, ramp.dark);
  // string: tips to the finger (or straight across when at rest)
  const rest = !p;
  const sx = rest ? GRIP.x : fx;
  const sy = rest ? tipY : fy;
  line(c, tipL.x, tipL.y, sx, sy, PAL.snow);
  line(c, tipR.x, tipR.y, sx, sy, PAL.snow);
  line(c, tipL.x + 1, tipL.y, sx + 1, sy, PAL.mist);
  line(c, tipR.x - 1, tipR.y, sx - 1, sy, PAL.mist);
  // the arrow, nocked: it points at the sight when pulling, straight up at rest
  if (v.now >= s.readyAt || v.phase !== 'playing') {
    let dx = 0;
    let dy = -1;
    if (sight) {
      const d = Math.hypot(sight.x - sx, sight.y - sy) || 1;
      dx = (sight.x - sx) / d;
      dy = (sight.y - sy) / d;
    }
    arrowAt(c, sx, sy, dx, dy, rest ? 36 : 42 + draw * 8, PAL.snow);
  }
  if (s.pull) {
    rect(c, fx - 2, fy + 1, 5, 4, PAL.ink);
    rect(c, fx - 1, fy + 1, 3, 3, ramp.light);
  }
  if (demo) {
    // the hand on the nock and string, and a little burst along the arrow when it lets go
    if (demo.hand) {
      circle(c, fx, fy, 6 + (Math.floor(v.clock / 250) % 2), PAL.yellow, false);
      glove(c, fx, fy, v.clock);
    }
    else if (demo.burst < 0) circle(c, GRIP.x, tipY, 5 + (Math.floor(v.clock / 300) % 2), PAL.yellow, false);
    if (demo.burst >= 0) for (const ox of [-5, 0, 5]) line(c, GRIP.x + ox, tipY - 8 - Math.floor(demo.burst / 25) * 3, GRIP.x + ox, tipY - 2 - Math.floor(demo.burst / 25) * 3, PAL.yellow);
  }
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s, now } = v;
  const playing = v.phase === 'playing';
  const tx = targetX(s.round, playing || v.phase === 'over' ? now : 0);
  const cx = Math.round(tx / 2);
  const cy = TARGET_Y / 2;
  const px = (shot: { x: number; y: number }): { x: number; y: number } => ({ x: clamp(Math.round(cx + shot.x / 2), 3, 176), y: clamp(Math.round(cy + shot.y / 2), 24, 200) });
  const newest = s.shots[s.shots.length - 1];
  const thud = newest && newest.landed && now - newest.landAt >= 0 && now - newest.landAt < SHAKE_MS ? (Math.floor((now - newest.landAt) / 40) % 2 === 0 ? 1 : -1) : 0;

  // the range: sky, a horizon, the ground running up to it
  rect(c, 0, 0, PX_W, HORIZON, PAL.indigo);
  dither(c, 0, 22, PX_W, 4, PAL.night, PAL.indigo);
  dither(c, 0, HORIZON - 8, PX_W, 8, PAL.indigo, PAL.grassD);
  rect(c, 0, HORIZON, PX_W, 320 - HORIZON, PAL.night);
  rect(c, 0, HORIZON, PX_W, 9, PAL.grassD);
  dither(c, 0, HORIZON + 9, PX_W, 14, PAL.grassD, PAL.night);
  dither(c, 0, HORIZON + 23, PX_W, 14, PAL.night, PAL.grassD);
  rect(c, 0, HORIZON, PX_W, 1, PAL.ink);
  c.save();
  c.translate(thud, 0);
  // the stand, then the face
  rect(c, cx - 1, cy + 38, 3, HORIZON - cy - 36, PAL.ink);
  line(c, cx, cy + 40, cx - 14, HORIZON + 2, PAL.ink);
  line(c, cx, cy + 40, cx + 14, HORIZON + 2, PAL.ink);
  drawFace(c, cx, cy, 0.5);

  // arrows in the face: each rival's newest two (dithered), then all of yours
  for (const r of v.marks) {
    for (const a of r.arrows.slice(-2)) {
      const p = px(a);
      stuck(c, p.x, p.y, r.player.colour, false);
    }
  }
  for (const sh of s.shots.slice(-OWN_SHOWN)) {
    if (!sh.landed) continue;
    const p = px(sh);
    stuck(c, p.x, p.y, v.me.colour, true);
  }

  // the target speeds up: a ring flies out of the face
  for (const u of s.round.ups) {
    const age = now - u;
    if (age < 0 || age >= STEP_PULSE_MS) continue;
    const r = 41 + Math.floor(age / 18);
    circle(c, cx, cy, r, age < 150 ? PAL.white : PAL.yellow, false);
    if (age < 400) circle(c, cx, cy, r - 3, PAL.yellow, false);
  }

  // the pop for the newest arrow, and a flash on a bullseye
  if (newest && newest.landed) {
    const age = now - newest.landAt;
    const p = px(newest);
    if (newest.ring >= 10 && age >= 0 && age < FLASH_MS) {
      circle(c, p.x, p.y, 4 + Math.floor(age / 40), PAL.white, false);
      circle(c, p.x, p.y, 6 + Math.floor(age / 25), PAL.yellow, false);
    }
    if (age >= 0 && age < POP_MS) {
      const colour = newest.ring >= 10 ? PAL.yellow : newest.ring === 0 ? PAL.bad : newest.ring >= 7 ? PAL.good : PAL.white;
      text(c, ringWord(newest.ring), p.x, clamp(p.y - 16 - Math.floor(age / 60), 24, 200), { align: 'center', scale: 2, colour, shadow: true });
    }
  }
  c.restore();

  // your arrows in the air: out of the bow, straight to the point, shrinking as they go into the picture
  for (const sh of s.shots) {
    if (sh.landed || now < sh.at) continue;
    const f = clamp((now - sh.at) / FLIGHT_MS, 0, 1);
    const e = 1 - (1 - f) * (1 - f);
    const end = px({ x: sh.x + (targetX(s.round, sh.landAt) - tx), y: sh.y });
    const x0 = GRIP.x;
    const y0 = GRIP.y;
    const ax = x0 + (end.x - x0) * e;
    const ay = y0 + (end.y - y0) * e;
    const d = Math.hypot(end.x - x0, end.y - y0) || 1;
    arrowAt(c, ax, ay, (end.x - x0) / d, (end.y - y0) / d, Math.max(2, Math.round(26 * (1 - e) + 2)), PAL.snow);
  }

  // the sight: one small ring on the target plane where the arrow will land
  let sight: Point | null = null;
  if (playing && s.pull) {
    const a = aimOf(s.pull);
    sight = { x: clamp(Math.round(a.x / 2), 4, 175), y: clamp(Math.round(a.y / 2), 24, 200) };
    circle(c, sight.x, sight.y, 4, PAL.ink, false);
    circle(c, sight.x, sight.y, 3, PAL.white, false);
    rect(c, sight.x, sight.y, 1, 1, PAL.white);
  }

  // your bow, seen from behind
  drawBow(c, v, sight);

  // the readout and the rival strip
  rect(c, 0, 0, PX_W, 22, PAL.night);
  text(c, `${s.points} PTS`, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', w: 172, gapText: (d) => String(Math.max(1, Math.round(d / 1000))) });
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 212, h: 166 };
const SK = 0.42;           // px per u
const S_FEET = 153;
const S_CY = Math.round(TARGET_Y * SK);
const STAGE_SHOWN = 8;       // each archer's newest arrows left in the face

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
    for (const r of a.arrows.slice(-STAGE_SHOWN)) {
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
