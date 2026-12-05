// Curling rules: pure, seeded, no DOM and no kit. Four stones on a shared schedule, thrown from the hack
// up a sheet at the house. Everything advances in fixed 1/60 s steps from game time, so every phone plays
// out the same round and a stone thrown at the same moment lands in the same place (the same seed gives
// the same guard and the same curl on every phone).
//
// Units are the arena's logical units (360 x 640, y down). The phone draws the sheet at half size.
// Rivals are pictures: nothing here reads another player's message (see the result helpers at the end,
// which only the drawing uses).

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the sheet
export const SHEET_L = 50;          // side lines: a stone whose edge touches one is OUT
export const SHEET_R = 310;
export const BACK_Y = 96;           // back line: a stone whose centre crosses it is OUT
export const HOG_Y = 390;           // a thrown stone must stop with its rear edge past this line
export const HACK = { x: 180, y: 500 };
export const BUTTON = { x: 180, y: 176 };
export const RING_OUTER = 72;
export const RING_MID = 48;
export const RING_INNER = 24;
export const BUTTON_R = 8;
export const STONE_R = 12;
export const HOUSE_REACH = RING_OUTER + STONE_R; // a stone whose centre is this close touches the house: 84
export const PAR_RADIUS = 46;       // a stone inside it is worth more than 45, the par pace per stone
export const PAR_SCORE = 180;       // meta.par: the solo yardstick (test/minigames/curling.test.ts checks they agree)

// ---------------------------------------------------------------- the schedule (game time, ms)
export const STONES = 4;
export const WINDOW_MS = 11000;     // stone k opens at k * WINDOW_MS, on every phone at once
export const AIM_MS = 6500;         // up to this long to throw, then TOO SLOW
export const STEP_MS = 1000 / 60;   // the kit's fixed step (test/minigames/curling.test.ts checks)
const EPS = 1e-6;

export const windowStart = (k: number): number => k * WINDOW_MS;
export const windowEnd = (k: number): number => (k + 1) * WINDOW_MS;
// Which stone's window game time t is in (0..3; the last window runs on to the end of the round).
export const stoneAt = (t: number): number => Math.min(STONES - 1, Math.max(0, Math.floor((t + EPS) / WINDOW_MS)));

// ---------------------------------------------------------------- the throw
export const MAX_PULL = 130;        // drag length that gives full power, u
export const MIN_PULL = 14;         // a shorter pull cancels the throw
export const AIM_LINE = 90;         // the direction line shown while aiming, u
export const MAX_AIM_DEG = 75;      // a throw is at most this far off straight up the sheet
export const POWER = 3;             // launch speed per unit of pull, u/s
export const FRICTION = 120;        // u/s^2
export const SWEEP_FRICTION = 80;   // while the finger sweeps
export const CURL = 14;             // sideways acceleration towards the curl side, u/s^2
export const FIRST_CURL = 8;        // stone 1's curl: gentle, to the right, never seeded
export const SWEEP_CURL = 0.4;      // the curl that is left while sweeping
export const RESTITUTION = 0.9;

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------- the round, from the seed
export interface Round {
  guard: Point;
  // The second guard that joins when stone 3's window opens, where the seed puts it: opposite the first guard, 45 to
  // 60 u off the centre line (it moves further out if a stone is in the way: see placeSecondGuard).
  guard2: Point;
  // Signed curl acceleration per stone: positive curls right, negative left. Stone 1 is fixed.
  curl: number[];
}

// The same on every phone and on the stage. Guard: y 270 to 300, 40 to 70 u off the centre line (so the
// centre line stays open), side seeded. Curl: stone 1 gentle and to the right; the rest 14 to a seeded side.
export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const gy = 270 + rng.int(31);
  const off = 40 + rng.int(31);
  const gside = rng.next() < 0.5 ? -1 : 1;
  const curl = [FIRST_CURL];
  for (let k = 1; k < STONES; k++) curl.push((rng.next() < 0.5 ? -1 : 1) * CURL);
  // Drawn last, so every value above is what it was before the second guard existed.
  const g2y = 300 + rng.int(31);
  const g2off = 45 + rng.int(16);
  return { guard: { x: BUTTON.x + gside * off, y: gy }, guard2: { x: BUTTON.x - gside * g2off, y: g2y }, curl };
}

// ---------------------------------------------------------------- bodies and physics
export const GUARD_ID = -1;        // the seeded side guard, on the sheet from the start
export const GUARD2_ID = -2;       // the second guard that joins when stone 3's window opens
export const GUARD2_WINDOW = 2;    // ... the window (0-based) it joins in
export const GUARD2_STEP = 4;      // u it moves out from the centre line per try, if a stone is in the way
export const isGuard = (id: number): boolean => id < 0;

// A stone on the sheet. A thrown stone is `curling`: it slides along its launch direction (vx, vy, friction acts
// on that) and gathers sideways speed vl along (lx, ly) at the curl acceleration. A collision turns it into a
// plain stone (velocity vx, vy; friction on the whole speed; no curl), like the stones it hits.
export interface Body extends Point {
  id: number; // the stone's number 0..3, or GUARD_ID
  vx: number;
  vy: number;
  vl: number;
  lx: number;
  ly: number;
  acc: number;
  curling: boolean;
}

export function restBody(id: number, x: number, y: number): Body {
  return { id, x, y, vx: 0, vy: 0, vl: 0, lx: 0, ly: 0, acc: 0, curling: false };
}

export const isMoving = (b: Body): boolean => b.vx !== 0 || b.vy !== 0 || b.vl !== 0;

// The way a pull (the finger's drag) sends the stone: opposite to the drag, at most MAX_AIM_DEG off straight up
// the sheet. Null for a pull too short to count. The aim line, the throw and predict all use this.
export function aimDirection(pull: Point): Point | null {
  const len = Math.hypot(pull.x, pull.y);
  if (len < MIN_PULL) return null;
  const a = Math.max(-MAX_AIM_DEG, Math.min(MAX_AIM_DEG, (Math.atan2(-pull.x, pull.y) * 180) / Math.PI)) * (Math.PI / 180);
  return { x: Math.sin(a), y: -Math.cos(a) };
}

export const pullLength = (pull: Point): number => Math.hypot(pull.x, pull.y);
export const pullPower = (pull: Point): number => Math.min(1, pullLength(pull) / MAX_PULL);

// The stone as thrown by a pull, on the hack, curling by `curl` (signed acceleration).
export function throwBody(id: number, pull: Point, curl: number): Body | null {
  const dir = aimDirection(pull);
  if (!dir) return null;
  const speed = Math.min(pullLength(pull), MAX_PULL) * POWER;
  const side = curl < 0 ? -1 : 1;
  return {
    id, x: HACK.x, y: HACK.y, vx: dir.x * speed, vy: dir.y * speed,
    vl: 0, lx: side * -dir.y, ly: side * dir.x, acc: Math.abs(curl), curling: true,
  };
}

function detach(b: Body): void {
  if (!b.curling) return;
  b.vx += b.vl * b.lx;
  b.vy += b.vl * b.ly;
  b.vl = 0;
  b.curling = false;
}

// Constant deceleration: after dt the speed is s - f dt, the distance is exact for the whole step
// (and for the last partial one), so a straight throw stops at (speed^2 / 2f) as the formula says.
function advance(b: Body, dt: number, friction: number, curlK: number): void {
  if (b.curling) {
    const vf = Math.hypot(b.vx, b.vy);
    if (vf === 0) {
      b.vl = 0;
      return;
    }
    b.vl += b.acc * curlK * dt;
    const ux = b.vx / vf;
    const uy = b.vy / vf;
    const nvf = vf - friction * dt;
    if (nvf <= 0) {
      const ts = vf / friction;
      const dist = (vf * ts) / 2;
      b.x += ux * dist + b.lx * b.vl * ts;
      b.y += uy * dist + b.ly * b.vl * ts;
      b.vx = b.vy = b.vl = 0;
    } else {
      const dist = ((vf + nvf) / 2) * dt;
      b.x += ux * dist + b.lx * b.vl * dt;
      b.y += uy * dist + b.ly * b.vl * dt;
      b.vx = ux * nvf;
      b.vy = uy * nvf;
    }
    return;
  }
  const s = Math.hypot(b.vx, b.vy);
  if (s === 0) return;
  const ns = s - friction * dt;
  if (ns <= 0) {
    const dist = (s * s) / (2 * friction);
    b.x += (b.vx / s) * dist;
    b.y += (b.vy / s) * dist;
    b.vx = b.vy = 0;
  } else {
    const dist = ((s + ns) / 2) * dt;
    b.x += (b.vx / s) * dist;
    b.y += (b.vy / s) * dist;
    b.vx *= ns / s;
    b.vy *= ns / s;
  }
}

// Equal discs, restitution 0.9, equal masses: along the line of centres the relative speed is reversed to 0.9 of
// what it was, so momentum is kept and a hit stone leaves with the thrown stone's speed (about 0.95 of it).
function collide(bodies: Body[]): void {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lim = 2 * STONE_R;
        if (dx * dx + dy * dy >= lim * lim) continue;
        if (!isMoving(a) && !isMoving(b)) continue;
        const d = Math.hypot(dx, dy);
        const nx = d > 1e-9 ? dx / d : 0;
        const ny = d > 1e-9 ? dy / d : -1;
        detach(a);
        detach(b);
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const j2 = (-(1 + RESTITUTION) * rv) / 2;
          a.vx -= j2 * nx;
          a.vy -= j2 * ny;
          b.vx += j2 * nx;
          b.vy += j2 * ny;
        }
        const push = (lim - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

export interface Removed {
  id: number;
  x: number;
  y: number;
}

const isOut = (b: Body): boolean => b.x - STONE_R <= SHEET_L || b.x + STONE_R >= SHEET_R || b.y < BACK_Y;

// One fixed step of every stone on the sheet. `thrown` is the stone the finger is sweeping (if any).
// Stones that touch a side line or cross the back line are taken off the sheet and returned.
export function stepBodies(bodies: Body[], thrown: Body | null, sweeping: boolean, dtMs: number): Removed[] {
  const dt = dtMs / 1000;
  for (const b of bodies) {
    if (!isMoving(b)) continue;
    const swept = sweeping && b === thrown;
    advance(b, dt, swept ? SWEEP_FRICTION : FRICTION, swept ? SWEEP_CURL : 1);
  }
  collide(bodies);
  const removed: Removed[] = [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i]!;
    if (isOut(b)) {
      removed.push({ id: b.id, x: b.x, y: b.y });
      bodies.splice(i, 1);
    }
  }
  return removed;
}

// ---------------------------------------------------------------- scoring
// What a stone at rest at p is worth: 100 on the button, falling to 0 at HOUSE_REACH (its edge just touches).
export function stoneValue(p: Point): number {
  const d = Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y);
  return d >= HOUSE_REACH ? 0 : Math.round(100 * (1 - d / HOUSE_REACH));
}

export const houseScore = (stones: Point[]): number => stones.reduce((n, p) => n + stoneValue(p), 0);

const mine = (bodies: Body[]): Body[] => bodies.filter((b) => !isGuard(b.id));

// Where the second guard stands: the seeded spot, or the first free one further from the centre line in 4 u steps
// if any stone on the sheet is in the way. The same on every phone that has the same stones.
export function placeSecondGuard(round: Round, bodies: Body[]): Body {
  let { x } = round.guard2;
  const { y } = round.guard2;
  const out = x < BUTTON.x ? -1 : 1;
  const free = (): boolean => bodies.every((b) => Math.hypot(b.x - x, b.y - y) >= 2 * STONE_R);
  while (!free() && x + out * (STONE_R + 4) > SHEET_L && x + out * (STONE_R + 4) < SHEET_R) x += out * GUARD2_STEP;
  return restBody(GUARD2_ID, x, y);
}

// ---------------------------------------------------------------- the round's state
export type Phase = 'aim' | 'travel' | 'result' | 'done';
export type Outcome = 'rest' | 'hog' | 'out' | 'slow';
export type Tone = 'good' | 'warn' | 'bad';

// A word label on the sheet (T5), placed where the thing happened. Drawn from the game time `at`.
export interface Label {
  text: string;
  tone: Tone;
  x: number;       // where it happened (u): the label is centred on it, clamped to the sheet
  at: number;
  // Every label stands in the open ice between the hog line and the hack (y 400 to 470 u), row 0 first and the next
  // row under it, so it never covers the house or a guard.
  row: number;
  last: boolean;   // stone 4's: stays solid a little longer, then the end card takes over
  ring: Point | null; // the stone this label names: it blinks a ring while the label shows
}

export interface CurlingState {
  seed: number;
  round: Round;
  steps: number;
  t: number;               // game ms
  k: number;               // the stone whose window it is, 0..3
  phase: Phase;
  bodies: Body[];          // every stone on the sheet: the guard and the player's stones in play
  thrown: Body | null;     // the stone that is sliding
  pulling: boolean;        // finger down and aiming
  pull: Point;             // accumulated finger drag, capped at MAX_PULL
  releasedAt: number | null; // game time of the lift that throws (judged at the touch)
  sweeping: boolean;
  launchedAt: number;      // game time the current stone was thrown
  resultAt: number;        // game time the current result began (cosmetic)
  inputAt: number;         // game time of the last press, drag or lift (for bringing the hint back)
  everThrown: boolean;     // the player has thrown at least once (the hint stays until then)
  total: number;           // what the house is worth after the last stone to settle
  points: Array<number | null>;
  outcomes: Array<Outcome | null>;
  labels: Label[];
  guard2At: number | null; // game time the second guard joined (announced once)
  sweptEver: boolean;      // the player has swept at least once (the sweep prompt goes away)
  sweptEarly: boolean;     // swept within 1 s of the throw, on this stone
  aimPressed: boolean;     // the finger has gone down in this stone's aim (FINAL STONE goes at the first press)
}

export type CurlingEvent =
  | { kind: 'launch'; k: number }
  | { kind: 'result'; k: number; outcome: Outcome; value: number };

export function createState(seed: number): CurlingState {
  const round = buildRound(seed);
  return {
    seed, round, steps: 0, t: 0, k: 0, phase: 'aim',
    bodies: [restBody(GUARD_ID, round.guard.x, round.guard.y)],
    thrown: null, pulling: false, pull: { x: 0, y: 0 }, releasedAt: null, sweeping: false,
    launchedAt: 0, resultAt: 0, inputAt: 0, everThrown: false, total: 0,
    points: Array<number | null>(STONES).fill(null),
    outcomes: Array<Outcome | null>(STONES).fill(null),
    labels: [], guard2At: null, sweptEver: false, sweptEarly: false, aimPressed: false,
  };
}

export const myStones = (s: CurlingState): Body[] => mine(s.bodies);
export const curlOf = (s: CurlingState, k = s.k): number => s.round.curl[Math.min(STONES - 1, Math.max(0, k))]!;
export const curlSide = (s: CurlingState, k = s.k): 'left' | 'right' => (curlOf(s, k) < 0 ? 'left' : 'right');

// ---------------------------------------------------------------- input
// Finger down: while aiming it starts a fresh pull, while a stone slides it starts sweeping. Otherwise nothing.
export function pressDown(s: CurlingState): void {
  if (s.phase === 'aim') {
    s.pulling = true;
    s.aimPressed = true;
    s.pull = { x: 0, y: 0 };
    s.releasedAt = null;
    s.inputAt = s.t;
  } else if (s.phase === 'travel') {
    s.sweeping = true;
  }
}

// Drag is relative, so the finger never covers the stone: the pull is the sum of the movement, capped in length.
export function addPull(s: CurlingState, dx: number, dy: number): void {
  if (s.phase !== 'aim' || !s.pulling) return;
  s.pull.x += dx;
  s.pull.y += dy;
  const len = pullLength(s.pull);
  if (len > MAX_PULL) {
    s.pull.x *= MAX_PULL / len;
    s.pull.y *= MAX_PULL / len;
  }
  s.inputAt = s.t;
}

// Finger up. `at` is the game time of the touch: a lift that happened inside the window throws even if the
// step that notices it comes a frame later.
export function releaseFinger(s: CurlingState, at = s.t): void {
  if (s.phase === 'aim' && s.pulling) {
    s.releasedAt = at;
    s.inputAt = s.t;
  }
  s.sweeping = false;
}

// ---------------------------------------------------------------- the round
export const LABEL_SOLID_MS = 1100;  // a label is solid this long, then blinks out (stone 4's does not blink)
export const LABEL_MS = 1500;
export const LAST_LABEL_MS = 1000;   // stone 4's labels are solid this long, then end, and the end card takes their place
// (the kit stops drawing 1.2 s after the game ends, which it does at stone 4's result: the card must be up by then)
export const SWEEP_EARLY_MS = 1000;

export const labelLife = (l: Label): number => (l.last ? LAST_LABEL_MS : LABEL_MS);

// A word on the sheet, in the next free row of the band below the hog line.
function label(s: CurlingState, text: string, tone: Tone, x: number, ring: Point | null = null): void {
  const lx = Math.round(Math.min(SHEET_R - 40, Math.max(SHEET_L + 40, x)));
  const alive = s.labels.filter((l) => s.t - l.at < labelLife(l)).length;
  s.labels.push({ text, tone, x: lx, at: s.t, row: alive, last: s.k === STONES - 1, ring: ring ? { x: Math.round(ring.x), y: Math.round(ring.y) } : null });
  if (s.labels.length > 8) s.labels.shift();
}

const toneOf = (value: number): Tone => (value >= 50 ? 'good' : value > 0 ? 'warn' : 'bad');

function removedLabel(s: CurlingState, r: Removed): void {
  // Where it left the sheet, kept inside it so the word can be read.
  label(s, 'OUT', 'bad', r.x);
}

// What became of the thrown stone, once everything on the sheet is still. Removes it on a hog.
export function settle(bodies: Body[], thrown: Body | null): { outcome: Outcome; value: number } {
  if (!thrown || !bodies.includes(thrown)) return { outcome: 'out', value: 0 };
  if (thrown.y + STONE_R > HOG_Y) {
    bodies.splice(bodies.indexOf(thrown), 1);
    return { outcome: 'hog', value: 0 };
  }
  return { outcome: 'rest', value: stoneValue(thrown) };
}

function resolve(s: CurlingState, outcome: Outcome, value: number, at: Point): CurlingEvent {
  const before = s.total;
  s.points[s.k] = value;
  s.outcomes[s.k] = outcome;
  s.total = houseScore(mine(s.bodies));
  s.thrown = null;
  s.sweeping = false;
  s.pulling = false;
  s.resultAt = s.t;
  if (outcome === 'rest') label(s, `+${value}`, toneOf(value), at.x, at);
  else if (outcome === 'hog') label(s, 'HOG', 'bad', at.x);
  else if (outcome === 'slow') label(s, 'TOO SLOW', 'bad', HACK.x);
  // Every change to the house is said in words: this stone's own value above, and what happened to your other
  // stones here (a raise, a knock-out), so the two lines add up to the change in the HUD total.
  const others = s.total - before - value;
  if (others !== 0) label(s, `OTHERS ${others > 0 ? '+' : '-'}${Math.abs(others)}`, others > 0 ? 'good' : 'bad', at.x);
  s.phase = s.k === STONES - 1 ? 'done' : 'result';
  return { kind: 'result', k: s.k, outcome, value };
}

// Advance one fixed step. Returns what happened (a launch, a result), in order.
export function step(s: CurlingState, dtMs = STEP_MS): CurlingEvent[] {
  if (s.phase === 'done') return [];
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: CurlingEvent[] = [];
  const start = windowStart(s.k);

  if (s.phase === 'aim') {
    if (s.releasedAt !== null && s.t + EPS >= s.releasedAt) {
      const pull = s.pull;
      s.releasedAt = null;
      s.pulling = false;
      s.pull = { x: 0, y: 0 };
      const body = pullLength(pull) >= MIN_PULL ? throwBody(s.k, pull, curlOf(s)) : null;
      if (body) {
        s.bodies.push(body);
        s.thrown = body;
        s.phase = 'travel';
        s.launchedAt = s.t;
        s.sweptEarly = false;
        s.everThrown = true;
        s.sweeping = false;
        events.push({ kind: 'launch', k: s.k });
        return events;
      }
    }
    if (s.t + EPS >= start + AIM_MS) events.push(resolve(s, 'slow', 0, HACK));
    return events;
  }

  if (s.phase === 'travel') {
    if (s.sweeping) {
      s.sweptEver = true;
      if (s.t - s.launchedAt <= SWEEP_EARLY_MS) s.sweptEarly = true;
    }
    for (const r of stepBodies(s.bodies, s.thrown, s.sweeping, dtMs)) {
      removedLabel(s, r);
    }
    // The next window opens on time: a stone still sliding is brought to a stop where it is.
    const last = s.t + EPS >= windowEnd(s.k);
    if (last) for (const b of s.bodies) b.vx = b.vy = b.vl = 0;
    if (!s.bodies.some(isMoving)) {
      const end = s.thrown ? { x: s.thrown.x, y: s.thrown.y } : { x: HACK.x, y: BACK_Y + 40 };
      const { outcome, value } = settle(s.bodies, s.thrown);
      events.push(resolve(s, outcome, value, end));
    }
    return events;
  }

  // result: wait for the next window
  if (s.t + EPS >= windowEnd(s.k)) {
    s.k++;
    s.phase = 'aim';
    s.aimPressed = false;
    if (s.k === GUARD2_WINDOW) {
      s.bodies.push(placeSecondGuard(s.round, s.bodies));
      s.guard2At = s.t;
    }
    s.pulling = false;
    s.pull = { x: 0, y: 0 };
    s.releasedAt = null;
    s.inputAt = s.t;
  }
  return events;
}

// ---------------------------------------------------------------- prediction (for scripted players and tests)
export interface Prediction {
  x: number;
  y: number;
  outcome: Outcome;
  value: number;     // what the thrown stone is worth where it stops
  total: number;     // what the house is worth afterwards (the other stones included)
  travelMs: number;
}

// Where a pull would send the stone from the hack, by the very same steps as the real throw, with the stones
// now on the sheet in the way. `sweepFromMs` starts sweeping that long after the throw and keeps on to the end.
// The drawing never uses this.
export function predict(s: CurlingState, pull: Point, sweepFromMs?: number): Prediction {
  const bodies = s.bodies.filter((b) => b.id !== s.k).map((b) => ({ ...b }));
  const thrown = throwBody(s.k, pull, curlOf(s));
  if (!thrown) return { x: HACK.x, y: HACK.y, outcome: 'hog', value: 0, total: houseScore(mine(bodies)), travelMs: 0 };
  bodies.push(thrown);
  let n = 0;
  while (n < 3000 && bodies.some(isMoving)) {
    stepBodies(bodies, thrown, sweepFromMs !== undefined && n * STEP_MS >= sweepFromMs, STEP_MS);
    n++;
  }
  const end = { x: thrown.x, y: thrown.y };
  const { outcome, value } = settle(bodies, thrown);
  return { x: end.x, y: end.y, outcome, value, total: houseScore(mine(bodies)), travelMs: n * STEP_MS };
}

// ---------------------------------------------------------------- results on the channel
// ['r', stone, total, x1, y1, x2, y2, ...]: after every stone, whatever happened, with every stone of the sender's
// that is still in play (whole units). A player who never throws still sends one per stone.
export const RESULT_TAG = 'r';

export function resultMessage(s: CurlingState, k: number): unknown[] {
  const msg: unknown[] = [RESULT_TAG, k + 1, s.total];
  for (const b of mine(s.bodies)) msg.push(Math.round(b.x), Math.round(b.y));
  return msg;
}

export interface ParsedResult {
  stone: number;   // 1..4
  total: number;
  stones: Point[];
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const stone = data[1];
  const total = data[2];
  if (typeof stone !== 'number' || typeof total !== 'number' || !Number.isFinite(total)) return null;
  const stones: Point[] = [];
  for (let i = 3; i + 1 < data.length; i += 2) {
    const x = data[i];
    const y = data[i + 1];
    if (typeof x === 'number' && typeof y === 'number') stones.push({ x, y });
  }
  return { stone, total: Math.round(total), stones };
}

// A phone that reloads mid-round: rebuild this player's state from their latest own result (the channel's replay
// carries it). The stones in play, the total and the stones done come back, and the round resumes in the result
// phase of the last reported stone, so the catch-up starts at the next window and never reports a stone again.
// Call it before the first step. Which stone each position was is not in the message: they are numbered in order.
export function restoreFromResult(s: CurlingState, r: ParsedResult): void {
  if (s.steps > 0 || r.stone < 1 || r.stone > STONES) return;
  const k = r.stone - 1;
  s.k = k;
  s.phase = k === STONES - 1 ? 'done' : 'result';
  s.total = r.total;
  s.bodies = [s.bodies[0]!, ...r.stones.map((p, i) => restBody(i, p.x, p.y))];
  if (k >= GUARD2_WINDOW) {
    s.bodies.push(placeSecondGuard(s.round, s.bodies));
    s.guard2At = null; // it was announced before the reload
  }
  s.thrown = null;
  s.everThrown = true;
  s.sweptEver = true;
  s.outcomes = s.outcomes.map((_, i) => (i <= k ? 'rest' : null));
  s.resultAt = k === STONES - 1 ? 0 : windowEnd(k); // (after the last stone the frozen clock never reaches windowEnd)
}

// The leaderboard and strip: a player's score is the total of their latest result, shown as the number alone.
export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev && (prev.attempts ?? 0) > r.stone) return undefined; // an older stone's result arriving late
    return { score: r.total, text: String(r.total), attempts: r.stone, done: r.stone >= STONES };
  },
};

// What every player's house looks like now: the stones of their latest result. Fed with the same stream as the
// ResultBook (phones and stage alike).
export class HouseBook {
  private houses = new Map<string, ParsedResult>();
  private times = new Map<string, number>();

  push(m: GameMessage): boolean {
    const r = parseResult(m.data);
    if (!r) return false;
    const prev = this.houses.get(m.from);
    if (prev && prev.stone > r.stone) return false;
    this.houses.set(m.from, r);
    this.times.set(m.from, m.at);
    return true;
  }

  // When the player's latest result came (the stage draws the most recent on top).
  updatedAt(id: string): number {
    return this.times.get(id) ?? -1;
  }

  stones(id: string): Point[] {
    return this.houses.get(id)?.stones ?? [];
  }

  // The stone closest to the button that touches the house, or null.
  best(id: string): Point | null {
    let best: Point | null = null;
    let bd = HOUSE_REACH;
    for (const p of this.stones(id)) {
      const d = Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }
}
