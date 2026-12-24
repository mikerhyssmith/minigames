// Velodrome drawing: the side-on view on the 180 x 320 buffer (whole art pixels, the pixel kit's palette). The
// ground scrolls under the wheels at GROUND_PPM screen pixels a metre of real distance, linearly, never eased (the
// lane lines, plank seams, boards and posts are layers of it at their own fractions), and the rider sits further up
// the screen the faster they go, so a burst surges up the track. The rivals are placed at POS_PPM pixels a metre
// from the rider (a wider span than the ground's), dithered ghosts up the banking; one out of the span is a small
// marker at the edge. The race has a shape to see: a line across the top with everyone's face on the way to the flag,
// a halfway arch and a LAST 100 M arch to ride under, a crowd that thickens towards the end and the finish line itself.
// Speed also shows in the cadence of the legs and the speed lines, effort in the stance (head
// down above half the bar, sagging when spent) and sweat in the red. The one extra thing on screen is the bar.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, dither, drawCharacter, drawHead, rect, shadow, teamRamp, text, textHeight, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { HALF_M, LAST_M, RACE_M, RED_AT, SPENT_MS, gapText, inLast, type VeloState } from './logic';

type C = CanvasRenderingContext2D;

export const RIDER_X = 44;       // the screen x of the rider at a gentle cruise (the bike's centre); a faster ride moves them up the screen
export const GY = 252;           // the ground under the wheels
const WALL_TOP = 40;
const STANDS_BOT = 74;
const TRACK_TOP = 96;
const TRACK_BOT = 270;
const ROW_FEET = [146, 172, 198] as const; // the rivals' rows up the banking
const BAR = { x: 8, y: 284, w: 164, h: 18 };
const SEGMENTS = 20;
const BELL_MS = 1600;
export const GROUND_PPM = 9.5;    // screen px a metre of the ground under the wheels: 4 strokes a second is about 195 px/s
export const POS_PPM = 1.25;     // screen px a metre between riders (the rivals' places), a wider view than the ground's
const RANGE = 60;                // px the rider moves up the screen, from the gentle cruise to flat out
const V_LO = 16;                 // m/s: the gentle cruise (3 strokes a second), where the rider is at RIDER_X
const V_HI = 46;                 // m/s: flat out (10 strokes a second)
const hash = (n: number): number => (Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0) >>> 8;
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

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
  bellAt: number;         // game ms the last 100 m began (-1 until it does)
  gear: number;           // 0 to 4: the speed step reached (logic.ts gearOf)
  gearAt: number;         // game ms it was reached
}

// ---------------------------------------------------------------- the camera
// What the picture keeps between frames: the speed smoothed twice, shortly for the legs and longer for the rider's place
// on screen (so a tap's jump does not jerk them), and the crank's turns. The ground itself is never smoothed.
interface Cam {
  vs: number;      // m/s, short smoothing (legs)
  vp: number;      // m/s, long smoothing (the rider's place)
  x: number;       // the rider's screen x
  crank: number;   // pedal turns so far
  at: number;      // the clock of the last frame
}
const CAM: Cam = { vs: 0, vp: 0, x: RIDER_X, crank: 0, at: -1 };
export const TURNS_PER_M = 0.135;   // pedal turns per metre: about 2 a second at the gentle cruise, 3 at 4 strokes, 5 to 6 flat out
export const turnsPerSec = (v: number): number => (v < 0.8 ? 0 : Math.min(6.4, v * TURNS_PER_M));
export const riderX = (vp: number): number => RIDER_X + Math.round(RANGE * clamp01((vp - V_LO) / (V_HI - V_LO)));

function stepCam(v: PhoneView): Cam {
  const { s } = v;
  const dt = v.clock - CAM.at;
  if (v.phase === 'ready' || CAM.at < 0 || dt < 0 || dt > 250) {
    CAM.vs = s.v;
    CAM.vp = s.v;
    if (v.phase === 'ready') CAM.crank = 0;
  } else {
    CAM.vs += (s.v - CAM.vs) * (1 - Math.exp(-dt / 120));
    CAM.vp += (s.v - CAM.vp) * (1 - Math.exp(-dt / 450));
    CAM.crank += (turnsPerSec(CAM.vs) * (s.spentLeft > 0 ? 0.55 : 1) * dt) / 1000;
  }
  CAM.at = v.clock;
  CAM.x = riderX(CAM.vp);
  return CAM;
}

// The screen x of a place m metres along on the ground, on a layer that moves k times the ground's speed: a pure
// function of the distance ridden, anchored at RIDER_X whatever the rider's place on screen.
const xAt = (m: number, me: number, k = 1): number => Math.round(RIDER_X + (m - me) * GROUND_PPM * k);
const xOf = (m: number, me: number): number => xAt(m, me, 1);
// A rival's screen x: the true gap to the rider at POS_PPM, from the rider's own place.
const rivalX = (m: number, me: number, cam: Cam): number => Math.round(cam.x + (m - me) * POS_PPM);
const cadence = (x: number): number => (x * PEDAL_MS) / (1 / TURNS_PER_M); // ms of the ghosts' pedal animation: the same turns a metre as the rider's
const PEDAL_MS = 560;      // one turn of the 'pedal' and 'pedalSprint' animations
const SPRINT_MS = 480;

const CROWD = [PAL.pink, PAL.lavender, PAL.teal, PAL.slate, PAL.mist, PAL.yellow, PAL.indigo, PAL.blue] as const;
const BOARDS = [PAL.pink, PAL.blue, PAL.yellow, PAL.teal, PAL.orange, PAL.white] as const;

// ---------------------------------------------------------------- the venue
// How full the stands are at a place in the race, out of 100: thin at the start, packed at the line.
export const crowdAt = (m: number): number => Math.round(30 + 70 * clamp01(m / RACE_M));
// A row of heads in the stands, on a layer of the world k times the ground's pace. Flat out they smear into bands.
// `from`: the share of the race before which this row is empty (the rows that fill the stands towards the end).
function drawCrowdRow(c: C, y: number, k: number, gap: number, seed: number, me: number, cam: Cam, gear: number, from = 0): void {
  const lo = Math.floor((me - RIDER_X / (GROUND_PPM * k)) / gap) - 1;
  const hi = Math.ceil((me + (PX_W - RIDER_X) / (GROUND_PPM * k)) / gap) + 1;
  for (let n = lo; n <= hi; n++) {
    const h = hash(n * 13 + seed);
    const full = from > 0 ? clamp01((n * gap / RACE_M - from) / (1 - from)) * 100 : crowdAt(n * gap);
    if ((h >>> 3) % 100 >= full) continue;
    const x = xAt(n * gap, me, k);
    const col = CROWD[h % CROWD.length]!;
    if (gear >= 4) rect(c, x - 6, y, 14 + (h % 3) * 8, 2, col);
    else if (gear === 3) rect(c, x - 2, y, 6 + (h % 3), 2, col);
    else {
      rect(c, x, y, 2, 2, h % 5 === 0 ? PAL.skin2 : PAL.skin1);
      rect(c, x, y + 2, 2, 2, col);
    }
  }
}

function drawVenue(c: C, me: number, cam: Cam, gear: number, lastStretch: boolean): void {
  // the stands: two layers of crowd, the far one slow
  rect(c, 0, WALL_TOP, PX_W, STANDS_BOT - WALL_TOP, PAL.navy);
  rect(c, 0, WALL_TOP, PX_W, 1, PAL.slate);
  dither(c, 0, WALL_TOP + 1, PX_W, 4, PAL.navy, PAL.night);
  const far = [WALL_TOP + 6, WALL_TOP + 12, WALL_TOP + 18];
  const near = [WALL_TOP + 24, WALL_TOP + 30];
  far.forEach((y, i) => drawCrowdRow(c, y, 0.16, 6, 7 + i * 5, me, cam, gear));
  near.forEach((y, i) => drawCrowdRow(c, y, 0.3, 4, 31 + i * 9, me, cam, gear));
  [...far, ...near].forEach((y, i) => drawCrowdRow(c, y + 3, i < far.length ? 0.16 : 0.3, i < far.length ? 6 : 4, 71 + i * 11, me, cam, gear, 0.5 + (i % 3) * 0.08));
  // the hoardings along the wall: advertising boards, a different colour and mark each
  rect(c, 0, STANDS_BOT, PX_W, 16, PAL.night);
  const bw = 6;
  const bk = 0.55;
  const lo = Math.floor((me - RIDER_X / (GROUND_PPM * bk)) / bw) - 1;
  const hi = Math.ceil((me + (PX_W - RIDER_X) / (GROUND_PPM * bk)) / bw) + 1;
  for (let i = lo; i <= hi; i++) {
    const x0 = xAt(i * bw, me, bk);
    const w = Math.round(bw * GROUND_PPM * bk) - 1;
    const col = BOARDS[mod(hash(i) , BOARDS.length)]!;
    rect(c, x0, STANDS_BOT + 1, w, 14, col);
    rect(c, x0, STANDS_BOT + 1, w, 1, PAL.snow);
    rect(c, x0, STANDS_BOT + 11, w, 4, PAL.ink); // the shaded foot of the board
    const m = hash(i + 99) % 4;
    if (w > 8) {
      rect(c, x0 + 3, STANDS_BOT + 4, Math.max(2, Math.round(w / 3)), 3, PAL.ink);
      if (m > 0) rect(c, x0 + 3 + Math.round(w / 3) + 2, STANDS_BOT + 4, 2, 5, PAL.ink);
      if (m > 1) rect(c, x0 + 3, STANDS_BOT + 8, w - 6, 1, PAL.ink);
    }
  }
  // upright posts and the rail along the top of the wall
  const pk = 0.7;
  const pgap = 12;
  const plo = Math.floor((me - RIDER_X / (GROUND_PPM * pk)) / pgap) - 1;
  const phi = Math.ceil((me + (PX_W - RIDER_X) / (GROUND_PPM * pk)) / pgap) + 1;
  for (let i = plo; i <= phi; i++) {
    const x = xAt(i * pgap, me, pk);
    rect(c, x, WALL_TOP + 20, 3, TRACK_TOP - WALL_TOP - 20, PAL.steel);
    rect(c, x, WALL_TOP + 20, 1, TRACK_TOP - WALL_TOP - 20, PAL.silver);
    rect(c, x - 1, WALL_TOP + 19, 5, 2, PAL.silver);
  }
  rect(c, 0, TRACK_TOP - 6, PX_W, 2, PAL.steel);
  rect(c, 0, TRACK_TOP - 6, PX_W, 1, PAL.silver);
  rect(c, 0, TRACK_TOP - 4, PX_W, 4, PAL.ink);
  // the banked track: dark at the rail and lightening down the slope
  rect(c, 0, TRACK_TOP, PX_W, TRACK_BOT - TRACK_TOP, PAL.wood);
  rect(c, 0, TRACK_TOP, PX_W, 22, PAL.woodD);
  dither(c, 0, TRACK_TOP + 22, PX_W, 12, PAL.woodD, PAL.wood);
  dither(c, 0, TRACK_TOP + 34, PX_W, 4, PAL.wood, PAL.woodD);
  rect(c, 0, TRACK_BOT, PX_W, 3, PAL.woodD);
  rect(c, 0, TRACK_BOT + 3, PX_W, 320 - TRACK_BOT - 3, PAL.night);
  // lane lines, dashed, each layer of the banking at its own pace: the far ones slow, the ones under the wheels fastest
  const lanes: [number, number, number, number][] = [[TRACK_TOP + 40, 0.62, 5, 1], [TRACK_TOP + 66, 0.74, 5, 1], [TRACK_TOP + 92, 0.87, 5, 1], [TRACK_TOP + 118, 1, 5, 1], [GY + 6, 1.18, 4, 2]];
  lanes.forEach(([y, k, gap, h], li) => {
    const l0 = Math.floor((me - RIDER_X / (GROUND_PPM * k)) / gap) - 1;
    const l1 = Math.ceil((me + (PX_W - RIDER_X) / (GROUND_PPM * k)) / gap) + 1;
    for (let m = l0 * gap; m <= l1 * gap; m += gap) rect(c, xAt(m, me, k), y, Math.max(3, Math.round(gap * 0.55 * GROUND_PPM * k)), h, PAL.woodD);
    // plank seams between this lane and the next: short ticks that whip by
    if (li < lanes.length - 1) {
      const y2 = lanes[li + 1]![0];
      const sgap = 3;
      const s0 = Math.floor((me - RIDER_X / (GROUND_PPM * k)) / sgap) - 1;
      const s1 = Math.ceil((me + (PX_W - RIDER_X) / (GROUND_PPM * k)) / sgap) + 1;
      for (let n = s0; n <= s1; n++) rect(c, xAt(n * sgap, me, k), y + 1, 1, y2 - y - 1, PAL.woodD);
    }
  });
  if (lastStretch) rect(c, 0, TRACK_TOP - 8, PX_W, 2, PAL.bad);
}

// Where a place in the race is drawn across the track: under the front wheel as the rider gets there, wherever on the
// screen the rider is.
export const FRONT_WHEEL = 24;
export const lineX = (at: number, me: number, riderAt: number): number => xOf(at, me) + (riderAt - RIDER_X) + FRONT_WHEEL;

// A chequered line across the track at the start and at the finish.
function drawLines(c: C, me: number, cam: Cam): void {
  for (const at of [0, RACE_M]) {
    const x = lineX(at, me, cam.x);
    if (x < -40 || x > PX_W + 4) continue;
    const w = Math.max(4, Math.round(GROUND_PPM * 0.8));
    for (let y = TRACK_TOP; y < TRACK_BOT; y += 2) {
      for (let j = 0; j * 2 < w; j++) rect(c, x + j * 2, y, 2, 2, ((y - TRACK_TOP) / 2 + j) % 2 === 0 ? PAL.ink : PAL.snow);
    }
  }
}

// The arches over the track: two posts and a banner above the rider's head, so you ride under it.
const ARCH = { w: 108, top: 150, h: 20 }; // w: the least it spans; a longer label widens it
const ARCHES = [
  { at: HALF_M, label: 'HALF WAY', face: PAL.yellow, ink: PAL.ink },
  { at: RACE_M - LAST_M, label: `LAST ${LAST_M} M`, face: PAL.bad, ink: PAL.white },
  { at: RACE_M, label: 'FINISH', face: PAL.white, ink: PAL.ink },
] as const;

function drawArches(c: C, me: number, cam: Cam): void {
  for (const a of ARCHES) {
    const mid = lineX(a.at, me, cam.x);
    const w = Math.max(ARCH.w, a.at === RACE_M ? 0 : textWidth(a.label, 2) + 12);
    const x = mid - Math.round(w / 2);
    if (x > PX_W + 4 || x + w < -4) continue;
    for (const px of [x, x + w - 4]) {
      rect(c, px - 1, ARCH.top, 6, TRACK_BOT - ARCH.top, PAL.ink);
      rect(c, px, ARCH.top, 4, TRACK_BOT - ARCH.top, PAL.silver);
    }
    rect(c, x - 2, ARCH.top - 1, w + 4, ARCH.h + 2, PAL.ink);
    rect(c, x - 1, ARCH.top, w + 2, ARCH.h, a.face);
    if (a.at === RACE_M) {
      for (let i = 0; i * 4 < w; i++) {
        rect(c, x + i * 4, ARCH.top + (i % 2) * 4, 4, 4, PAL.ink);
        rect(c, x + i * 4, ARCH.top + ARCH.h - 8 + (i % 2) * 4, 4, 4, PAL.ink);
      }
      const tw = textWidth(a.label, 1) + 6;
      rect(c, mid - Math.round(tw / 2), ARCH.top + 5, tw, 10, a.face);
      text(c, a.label, mid, ARCH.top + 6, { align: 'center', colour: a.ink });
    } else {
      text(c, a.label, mid, ARCH.top + Math.round((ARCH.h - textHeight(2)) / 2), { scale: 2, align: 'center', colour: a.ink });
    }
  }
}

// ---------------------------------------------------------------- the riders
function drawGhosts(c: C, v: PhoneView, cam: Cam): void {
  const edge = (g: GhostRider, i: number, ahead: boolean): void => {
    // out of the span: a small arrow in their colour on the screen's edge, on their row (no text)
    const y = ROW_FEET[i % ROW_FEET.length]! - 12;
    const col = teamRamp(g.player.colour).mid;
    for (let k = 0; k < 5; k++) {
      const x = ahead ? PX_W - 6 + k : 5 - k;
      const half = 4 - k;
      rect(c, x - (ahead ? 0 : 0), y - half - 1, 1, half * 2 + 3, PAL.ink);
      rect(c, x, y - half, 1, half * 2 + 1, col);
    }
  };
  v.ghosts.forEach((g, i) => {
    const x = rivalX(g.x, v.s.x, cam);
    if (x <= -30 || x >= PX_W + 30) return edge(g, i, x > 0);
    const y = ROW_FEET[i % ROW_FEET.length]!;
    shadow(c, x, y + 1, 16);
    drawCharacter(c, x, y, {
      character: g.player.character as never, colour: g.player.colour, ghost: true, view: 'side',
      anim: g.done ? 'bikeArmsUp' : g.spent ? 'bikeSlump' : 'pedal', t: g.spent || g.done ? v.t % 2000 : cadence(g.x),
    });
  });
}

// Speed lines across the track, more and longer with every gear, streaming back faster than the ground; at the top
// gear a few right under the wheels, thick and white.
const STREAKS = [0, 3, 8, 14, 20] as const;
function drawEffects(c: C, v: PhoneView, cam: Cam): void {
  const { s } = v;
  const gear = v.gear;
  if (s.timeMs !== null && s.v < 3) return;
  const n = STREAKS[gear]!;
  const len0 = 8 + Math.round(cam.vs * 1.1);
  const span = GY + 16 - (TRACK_TOP + 10);
  for (let i = 0; i < n; i++) {
    const y = TRACK_TOP + 10 + (hash(i * 7 + 3) % span);
    const kk = 1.5 + (i % 4) * 0.45;
    const len = len0 + (i % 3) * 5;
    const x = mod(i * 53 + 17 - Math.floor(s.x * GROUND_PPM * kk), PX_W + 120) - 60;
    if (x > cam.x - 60 && x < cam.x + 40 && y > GY - 62 && y < GY + 4) continue; // never across the rider
    rect(c, x, y, len, 1, i % 3 === 0 ? PAL.snow : i % 3 === 1 ? PAL.mist : PAL.woodD);
    if (gear >= 3 && i % 2 === 0) rect(c, x + 3, y + 1, Math.round(len * 0.6), 1, PAL.woodD);
  }
  // under the wheels: bright dashes tearing back along the ground
  if (gear >= 2) {
    const m = 3 + gear * 2;
    for (let i = 0; i < m; i++) {
      const kk = 2.4 + (i % 3) * 0.5;
      const x = mod(i * 37 + 5 - Math.floor(s.x * GROUND_PPM * kk), PX_W + 100) - 50;
      const y = GY - 6 + ((i * 5) % 18);
      rect(c, x, y, 14 + gear * 5, 2, i % 2 === 0 ? PAL.white : PAL.yellow);
    }
  }
}

// A gear reached: lines flash across the whole track, shortening away.
const GEAR_FLASH_MS = 240;
function drawGearFlash(c: C, v: PhoneView): void {
  const age = v.t - v.gearAt;
  if (v.gear === 0 || v.gearAt < 0 || age < 0 || age >= GEAR_FLASH_MS) return;
  const k = Math.floor((age / GEAR_FLASH_MS) * 4);
  for (let i = 0; i < 5; i++) rect(c, 0, GY - 8 - i * 30, PX_W - k * 40, i % 2 === 0 ? 3 : 2, PAL.white);
}

// A chunky sweat drop, outlined so it reads on the tan track: 5 wide and 6 tall (big), else 3 by 3.
function drop(c: C, x: number, y: number, big: boolean): void {
  if (big) {
    rect(c, x + 1, y, 3, 6, PAL.waterD);
    rect(c, x, y + 2, 5, 3, PAL.waterD);
    rect(c, x + 2, y + 1, 1, 1, PAL.ice);
    rect(c, x + 1, y + 2, 3, 2, PAL.white);
    rect(c, x + 2, y + 4, 1, 1, PAL.ice);
  } else {
    rect(c, x, y, 3, 3, PAL.waterD);
    rect(c, x + 1, y + 1, 1, 1, PAL.white);
  }
}

function drawMe(c: C, v: PhoneView, cam: Cam): void {
  const { s } = v;
  const spent = s.spentLeft > 0;
  const done = s.timeMs !== null;
  const red = !done && !spent && s.bar >= RED_AT;
  const yellow = !done && !spent && s.bar >= 0.5;
  const rolling = cam.vs >= 0.8 || s.v >= 0.8;
  const turns = cam.crank;
  const sag = spent ? 3 : 0;
  const slumped = spent && cam.vs < 6;
  const anim = done ? 'bikeArmsUp' : slumped ? 'bikeSlump' : !rolling && !spent ? 'bikeIdle' : yellow ? 'pedalSprint' : 'pedal';
  const t = done ? Math.max(0, v.t - (s.finishAt ?? v.t)) : spent ? (slumped ? Math.max(0, SPENT_MS - s.spentLeft) : turns * PEDAL_MS) : !rolling ? v.clock : turns * (yellow ? SPRINT_MS : PEDAL_MS);
  // out of the saddle in the red: the whole bike rocks from side to side with each turn, and bobs
  const ph = turns * Math.PI * 2;
  const rock = red ? Math.round(Math.sin(ph / 2) * 3) : 0;
  const bob = red ? -Math.round(Math.abs(Math.sin(ph / 2)) * 2) : 0;
  const rx = cam.x + rock;
  const ry = GY + sag + bob;
  // the streak behind the rider: bands in white and teal, which read against the tan track
  const trail = !done && !spent && (red || (yellow && v.gear >= 3));
  if (trail) {
    const flick = Math.floor(v.clock / 50) % 3;
    const base = red ? 1 : 0.55;
    const bands: [number, number, string][] = [[GY - 46, 40, PAL.teal], [GY - 38, 70, PAL.white], [GY - 30, 96, PAL.teal], [GY - 22, 120, PAL.white], [GY - 14, 96, PAL.teal], [GY - 6, 62, PAL.white]];
    bands.forEach(([y, len, col], i) => {
      const l = Math.round(len * base) - ((i + flick) % 3) * 6;
      for (let x = 0; x < l; x += 2) if ((x / 2 + i + flick) % 5 !== 0 || x < l / 2) rect(c, cam.x - 22 - x - 2, y, 2, 3, x > l * 0.65 ? PAL.white : col);
    });
  }
  shadow(c, cam.x, GY + 1, 34);
  // a red glow behind the head, pulsing, in the red
  const pulse = Math.floor(v.clock / 90) % 2 === 0;
  if (red) dither(c, rx + 2, ry - 62, 26, 18, pulse ? PAL.bad : PAL.night, pulse ? PAL.night : PAL.bad);
  drawCharacter(c, rx, ry, { character: v.me.character as never, colour: v.me.colour, view: 'side', scale: 2, anim, t });
  // wheels: spokes turning with the ground; flat out they blur into a spinning disc
  if (rolling && !done) {
    const ang = (s.x * GROUND_PPM) / 8; // a wheel of radius 8 rolling on the ground
    for (const hx of [-18, 18]) {
      const cx = rx + hx;
      const cy = ry - 12;
      if (v.gear >= 2) {
        const r = 8;
        for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
          if (xx * xx + yy * yy > r * r) continue;
          const a = Math.atan2(yy, xx) + ang;
          const wedge = Math.floor(mod(a, Math.PI * 2) / (Math.PI / 4)) % 2;
          if ((xx + yy + wedge + Math.floor(v.clock / 33)) % 2 === 0) rect(c, cx + xx, cy + yy, 1, 1, wedge ? PAL.silver : PAL.charcoal);
        }
      } else {
        for (let k = 0; k < 4; k++) {
          const a = ang + (k * Math.PI) / 4;
          for (let r = 1; r < 9; r++) { rect(c, cx + Math.round(Math.cos(a) * r), cy + Math.round(Math.sin(a) * r), 1, 1, PAL.silver); rect(c, cx - Math.round(Math.cos(a) * r), cy - Math.round(Math.sin(a) * r), 1, 1, PAL.silver); }
        }
      }
    }
  }
  // the helmet flushes red with the effort
  if (red && pulse) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) if ((i + j) % 2 === 0) rect(c, rx + 10 + i * 2, ry - 62 + j * 2, 2, 2, PAL.bad);
  }
  // sweat: small drops in the yellow, big flung drops in the red, drips while spent
  if (!done && (yellow || spent)) {
    const nDrops = red ? 6 : spent ? 3 : 2;
    for (let k = 0; k < nDrops; k++) {
      const age = mod(v.clock + k * 97, 560) / 560;
      if (spent) drop(c, rx + 12 + k * 4, ry - 46 + Math.round(age * 30), true);
      else {
        const dx = Math.round(-6 - age * (28 + k * 6));
        const dy = Math.round(-6 - age * 12 + age * age * 30 + k * 3);
        drop(c, rx + 10 + dx, ry - 52 + dy, red);
      }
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
  if (v.phase !== 'ready') text(c, secs, 176, 17, { align: 'right', colour: PAL.white });
  drawCourse(c, v);
}

// The race as one slim line along the top: everyone's face on it, on the way to the chequered flag. Yours is on top.
const COURSE = { x0: 9, x1: 162, y: 34 };
function drawCourse(c: C, v: PhoneView): void {
  const at = (m: number): number => COURSE.x0 + Math.round((COURSE.x1 - COURSE.x0) * clamp01(m / RACE_M));
  rect(c, COURSE.x0, COURSE.y, COURSE.x1 - COURSE.x0, 2, PAL.slate);
  rect(c, COURSE.x0, COURSE.y, at(v.s.x) - COURSE.x0, 2, teamRamp(v.me.colour).mid);
  for (const m of [HALF_M, RACE_M - LAST_M]) rect(c, at(m), COURSE.y - 2, 1, 6, PAL.mist);
  // the flag
  rect(c, COURSE.x1 + 6, COURSE.y - 9, 1, 14, PAL.snow);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) rect(c, COURSE.x1 + 7 + i * 2, COURSE.y - 9 + j * 2, 2, 2, (i + j) % 2 === 0 ? PAL.snow : PAL.slate);
  for (const g of v.ghosts) drawHead(c, at(g.x) - 5, COURSE.y - 7, { character: g.player.character as never, colour: g.player.colour });
  drawHead(c, at(v.s.x) - 5, COURSE.y - 7, { character: v.me.character as never, colour: v.me.colour });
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
  const lastStretch = s.timeMs === null && inLast(s.x);
  const cam = stepCam(v);
  rect(c, 0, 0, PX_W, 320, PAL.night);
  drawVenue(c, s.x, cam, v.gear, lastStretch);
  drawLines(c, s.x, cam);
  drawArches(c, s.x, cam);
  drawEffects(c, v, cam);
  drawGearFlash(c, v);
  drawGhosts(c, v, cam);
  drawMe(c, v, cam);
  drawBand(c, v);
  drawBell(c, v);
  drawBar(c, v);
  if (v.word && v.phase === 'playing') drawWord(c, v.word);
}
