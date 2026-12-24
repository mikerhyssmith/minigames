// Curling rules: pure, seeded, no DOM and no kit. Five stones thrown from the hack up a sheet at the house, each
// one whenever the player likes once the last has stopped (plus a short pause). Everything advances in fixed 1/60 s
// steps from game time, so a throw made by the same pull lands in the same place on every phone. A stone slides
// in a straight line along the aim.
//
// Units are the arena's logical units (360 x 640, y down). The phone draws the sheet at half size.
// Rivals are pictures: nothing here reads another player's message into the rules (see the helpers at the end,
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

// ---------------------------------------------------------------- the pace (game time, ms)
export const STONES = 5;
export const READY_MS = 800;        // the next stone is ready this long after the last one (and what it hit) stops
export const STEP_MS = 1000 / 60;   // the kit's fixed step (test/minigames/curling.test.ts checks)
const EPS = 1e-6;

// ---------------------------------------------------------------- the throw
export const MAX_PULL = 130;        // drag length that gives full power, u
export const MIN_PULL = 14;         // a shorter pull cancels the throw
export const AIM_LINE = 90;         // the direction line shown while aiming, u
export const MAX_AIM_DEG = 75;      // a throw is at most this far off straight up the sheet
export const POWER = 3;             // launch speed per unit of pull, u/s
export const FRICTION = 120;        // u/s^2
export const RESTITUTION = 0.9;

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------- the round, from the seed
export interface Round {
  guard: Point;
}

// The same on every phone and on the stage. Guard: y 270 to 300, 40 to 70 u off the centre line (so the
// centre line stays open), side seeded.
export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const gy = 270 + rng.int(31);
  const off = 40 + rng.int(31);
  const gside = rng.next() < 0.5 ? -1 : 1;
  return { guard: { x: BUTTON.x + gside * off, y: gy } };
}

// ---------------------------------------------------------------- bodies and physics
export const GUARD_ID = -1;        // the seeded side guard, on the sheet from the start
export const isGuard = (id: number): boolean => id < 0;

// A stone on the sheet: it slides along its velocity and friction acts on the whole speed.
export interface Body extends Point {
  id: number; // the stone's number 0..4, or GUARD_ID
  vx: number;
  vy: number;
}

export function restBody(id: number, x: number, y: number): Body {
  return { id, x, y, vx: 0, vy: 0 };
}

export const isMoving = (b: Body): boolean => b.vx !== 0 || b.vy !== 0;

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

// The stone as thrown by a pull, on the hack.
export function throwBody(id: number, pull: Point): Body | null {
  const dir = aimDirection(pull);
  if (!dir) return null;
  const speed = Math.min(pullLength(pull), MAX_PULL) * POWER;
  return { id, x: HACK.x, y: HACK.y, vx: dir.x * speed, vy: dir.y * speed };
}

// Constant deceleration: after dt the speed is s - f dt, the distance is exact for the whole step
// (and for the last partial one), so a throw stops at (speed^2 / 2f) as the formula says.
function advance(b: Body, dt: number): void {
  const s = Math.hypot(b.vx, b.vy);
  if (s === 0) return;
  const ns = s - FRICTION * dt;
  if (ns <= 0) {
    const dist = (s * s) / (2 * FRICTION);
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

// One fixed step of every stone on the sheet. Stones that touch a side line or cross the back line are taken off the sheet and returned.
export function stepBodies(bodies: Body[], dtMs: number): Removed[] {
  const dt = dtMs / 1000;
  for (const b of bodies) {
    if (!isMoving(b)) continue;
    advance(b, dt);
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


// ---------------------------------------------------------------- the round's state
export type Phase = 'aim' | 'travel' | 'result' | 'count' | 'done';

// The count-up after the last stone: a moment to see where everything lies, then each stone in the house sends its
// number into the total, one after another. About 1.8 s with all five in.
export const COUNT_LEAD_MS = 350;
export const COUNT_EACH_MS = 220;
export const COUNT_FLY_MS = 220;
export const COUNT_TAIL_MS = 350;
export const FLY_MS = 350;          // a settled stone's number on its way to the total (stones 1 to 4)
export const POP_MS = 1200;         // a `-60` at the spot

// What one of your stones gained or lost by the last throw: `-60` where it was knocked from, or where it now lies.
export interface Pop {
  x: number;
  y: number;
  delta: number;
  at: number;
}

// The new stone's number, on its way from the stone to the total.
export interface Fly {
  x: number;
  y: number;
  value: number;
  at: number;
}

interface Held extends Point {
  id: number;
  value: number;
}
export type Outcome = 'rest' | 'hog' | 'out';
export type Tone = 'good' | 'warn' | 'bad';

// The one short pop when a stone stops: its points, or MISS. Drawn from the game time `at`.
export interface Label {
  text: string;
  tone: Tone;
  x: number;       // where the stone stopped (u): the pop is centred on it, clamped to the sheet
  at: number;
}

export interface CurlingState {
  seed: number;
  round: Round;
  steps: number;
  t: number;               // game ms
  k: number;               // the stone being played (or just played), 0..4
  phase: Phase;
  bodies: Body[];          // every stone on the sheet: the guard and the player's stones in play
  thrown: Body | null;     // the stone that is sliding
  pulling: boolean;        // finger down and aiming
  pull: Point;             // accumulated finger drag, capped at MAX_PULL
  releasedAt: number | null; // game time of the lift that throws (judged at the touch)
  launchedAt: number;      // game time the current stone was thrown
  readyAt: number;         // game time the next stone is ready (set when the last one stops)
  inputAt: number;         // game time of the last press, drag or lift (for bringing the hint back)
  everThrown: boolean;     // the player has thrown at least once (the hint stays until then)
  total: number;           // what the house is worth after the last stone to settle
  points: Array<number | null>;
  outcomes: Array<Outcome | null>;
  labels: Label[];
  held: Held[];            // your stones and their points as they lay at the last throw
  pops: Pop[];             // what that throw changed
  fly: Fly | null;
  countAt: number | null;  // when the final count-up began
}

export type CurlingEvent =
  | { kind: 'launch'; k: number; pull: Point }
  | { kind: 'result'; k: number; outcome: Outcome; value: number }
  | { kind: 'done' };      // the count-up after the last stone has finished

export function createState(seed: number): CurlingState {
  const round = buildRound(seed);
  return {
    seed, round, steps: 0, t: 0, k: 0, phase: 'aim',
    bodies: [restBody(GUARD_ID, round.guard.x, round.guard.y)],
    thrown: null, pulling: false, pull: { x: 0, y: 0 }, releasedAt: null,
    launchedAt: 0, readyAt: 0, inputAt: 0, everThrown: false, total: 0,
    points: Array<number | null>(STONES).fill(null),
    outcomes: Array<Outcome | null>(STONES).fill(null),
    labels: [], held: [], pops: [], fly: null, countAt: null,
  };
}

export const myStones = (s: CurlingState): Body[] => mine(s.bodies);

// ---------------------------------------------------------------- input
// Finger down while aiming starts a fresh pull. Otherwise nothing.
export function pressDown(s: CurlingState): void {
  if (s.phase === 'aim') {
    s.pulling = true;
    s.pull = { x: 0, y: 0 };
    s.releasedAt = null;
    s.inputAt = s.t;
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

// Finger up. `at` is the game time of the touch: a lift is judged at the touch even if the step that notices it
// comes a frame later.
export function releaseFinger(s: CurlingState, at = s.t): void {
  if (s.phase === 'aim' && s.pulling) {
    s.releasedAt = at;
    s.inputAt = s.t;
  }
}

// ---------------------------------------------------------------- the round
export const LABEL_MS = 1000;        // the pop is up this long

function label(s: CurlingState, text: string, tone: Tone, x: number): void {
  const lx = Math.round(Math.min(SHEET_R - 40, Math.max(SHEET_L + 40, x)));
  s.labels = [{ text, tone, x: lx, at: s.t }];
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
  s.points[s.k] = value;
  // the numbers that changed: a stone of yours that was knocked out of the house, or moved within it
  s.pops = [];
  for (const h of s.held) {
    const b = s.bodies.find((x) => x.id === h.id);
    const now = b ? stoneValue(b) : 0;
    if (now === h.value) continue;
    const spot = b && now > 0 ? b : h;
    s.pops.push({ x: spot.x, y: spot.y, delta: now - h.value, at: s.t });
  }
  s.outcomes[s.k] = outcome;
  s.total = houseScore(mine(s.bodies));
  s.thrown = null;
  s.pulling = false;
  s.readyAt = s.t + READY_MS;
  const last = s.k === STONES - 1;
  s.fly = value > 0 && !last ? { x: at.x, y: at.y, value, at: s.t } : null;
  if (value === 0) label(s, outcome === 'rest' ? '+0' : 'MISS', 'bad', at.x);
  else s.labels = [];
  s.phase = last ? 'count' : 'result';
  s.countAt = last ? s.t : null;
  return { kind: 'result', k: s.k, outcome, value };
}

// Advance one fixed step. Returns what happened (a launch, a result), in order.
export function step(s: CurlingState, dtMs = STEP_MS): CurlingEvent[] {
  if (s.phase === 'done') return [];
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: CurlingEvent[] = [];

  if (s.phase === 'aim') {
    if (s.releasedAt !== null && s.t + EPS >= s.releasedAt) {
      const pull = s.pull;
      s.releasedAt = null;
      s.pulling = false;
      s.pull = { x: 0, y: 0 };
      const body = pullLength(pull) >= MIN_PULL ? throwBody(s.k, pull) : null;
      if (body) {
        s.bodies.push(body);
        s.thrown = body;
        s.held = mine(s.bodies).filter((b) => b !== body).map((b) => ({ id: b.id, x: b.x, y: b.y, value: stoneValue(b) }));
        s.fly = null;
        s.phase = 'travel';
        s.launchedAt = s.t;
        s.everThrown = true;
        events.push({ kind: 'launch', k: s.k, pull });
      }
    }
    return events;
  }

  if (s.phase === 'travel') {
    stepBodies(s.bodies, dtMs);
    if (!s.bodies.some(isMoving)) {
      const end = s.thrown ? { x: s.thrown.x, y: s.thrown.y } : { x: HACK.x, y: BACK_Y + 40 };
      const { outcome, value } = settle(s.bodies, s.thrown);
      events.push(resolve(s, outcome, value, end));
    }
    return events;
  }

  if (s.phase === 'count') {
    if (s.t + EPS >= s.countAt! + countMs(s)) {
      s.phase = 'done';
      events.push({ kind: 'done' });
    }
    return events;
  }

  // result: the next stone is ready a moment after everything has stopped
  if (s.t + EPS >= s.readyAt) {
    s.k++;
    s.phase = 'aim';
    s.pulling = false;
    s.pull = { x: 0, y: 0 };
    s.releasedAt = null;
    s.inputAt = s.t;
  }
  return events;
}

// ---------------------------------------------------------------- the total on screen
// Your stones that are worth something, in the order they were thrown: what the final count goes through.
export const countStones = (s: CurlingState): Body[] => mine(s.bodies).filter((b) => stoneValue(b) > 0).sort((a, b) => a.id - b.id);

export const countMs = (s: CurlingState): number => COUNT_LEAD_MS + countStones(s).length * COUNT_EACH_MS + COUNT_TAIL_MS;

// The total as the screen shows it at game time `now`: a number still flying to it is not in it yet, and the final
// count starts again from 0 and adds stone by stone. At rest it is always the sum of the numbers on your stones.
export function shownTotal(s: CurlingState, now: number): number {
  if (s.countAt !== null) {
    const age = now - s.countAt;
    if (age < COUNT_LEAD_MS) return s.total;
    return countStones(s).reduce((n, b, i) => (age >= COUNT_LEAD_MS + i * COUNT_EACH_MS + COUNT_FLY_MS ? n + stoneValue(b) : n), 0);
  }
  return s.fly && now - s.fly.at < FLY_MS ? s.total - s.fly.value : s.total;
}

// ---------------------------------------------------------------- what changed, for the stage
// ['k', x, y, delta, ...]: sent with a result when a throw changed the points of stones already in the house.
export const CHANGE_TAG = 'k';

export const changeMessage = (s: CurlingState): unknown[] => [CHANGE_TAG, ...s.pops.flatMap((p) => [Math.round(p.x), Math.round(p.y), p.delta])];

export function parseChange(data: unknown): Array<Point & { delta: number }> {
  if (!Array.isArray(data) || data[0] !== CHANGE_TAG) return [];
  const out: Array<Point & { delta: number }> = [];
  for (let i = 1; i + 2 < data.length; i += 3) {
    const [x, y, delta] = data.slice(i, i + 3) as unknown[];
    if (typeof x === 'number' && typeof y === 'number' && typeof delta === 'number') out.push({ x, y, delta });
  }
  return out;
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
// now on the sheet in the way. The drawing never uses this.
export function predict(s: CurlingState, pull: Point): Prediction {
  const bodies = s.bodies.filter((b) => b.id !== s.k).map((b) => ({ ...b }));
  const thrown = throwBody(s.k, pull);
  if (!thrown) return { x: HACK.x, y: HACK.y, outcome: 'hog', value: 0, total: houseScore(mine(bodies)), travelMs: 0 };
  bodies.push(thrown);
  let n = 0;
  while (n < 3000 && bodies.some(isMoving)) {
    stepBodies(bodies, STEP_MS);
    n++;
  }
  const end = { x: thrown.x, y: thrown.y };
  const { outcome, value } = settle(bodies, thrown);
  return { x: end.x, y: end.y, outcome, value, total: houseScore(mine(bodies)), travelMs: n * STEP_MS };
}

// ---------------------------------------------------------------- a rival's throw, replayed
// ['t', stone, pullX, pullY]: sent at the moment of a throw (whole units). A phone or the stage that gets it plays the
// stone up the sheet from the arrival, past the seeded guard, and draws it as a ghost.
export const THROW_TAG = 't';

export function throwMessage(k: number, pull: Point): unknown[] {
  return [THROW_TAG, k + 1, Math.round(pull.x), Math.round(pull.y)];
}

export function parseThrow(data: unknown): Point | null {
  if (!Array.isArray(data) || data[0] !== THROW_TAG) return null;
  const x = data[2];
  const y = data[3];
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

// Where the stone is at each fixed step after the throw (index 0 is the hack), until it stops or leaves the sheet.
export function trajectory(round: Round, pull: Point): Point[] {
  const thrown = throwBody(0, pull);
  if (!thrown) return [];
  const bodies = [restBody(GUARD_ID, round.guard.x, round.guard.y), thrown];
  const out: Point[] = [{ x: thrown.x, y: thrown.y }];
  for (let n = 0; n < 1200 && bodies.includes(thrown) && bodies.some(isMoving); n++) {
    stepBodies(bodies, STEP_MS);
    if (bodies.includes(thrown)) out.push({ x: thrown.x, y: thrown.y });
  }
  return out;
}

// Where a replayed throw is `ageMs` after it began, or null once it has stopped.
export function trajectoryAt(path: Point[], ageMs: number): Point | null {
  if (ageMs < 0) return null;
  const i = Math.floor(ageMs / STEP_MS);
  return i >= path.length - 1 ? null : path[i]!;
}

// ---------------------------------------------------------------- results on the channel
// ['r', stone, total, x1, y1, x2, y2, ...]: after every stone, whatever happened, with every stone of the sender's
// that is still in play (whole units). A player who never throws sends none.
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
// carries it). The stones in play, the total and the stones done come back, and the round resumes with the next
// stone ready, so the catch-up never reports a stone again. Call it before the first step. Which stone each position
// was is not in the message: they are numbered in order.
export function restoreFromResult(s: CurlingState, r: ParsedResult): void {
  if (s.steps > 0 || r.stone < 1 || r.stone > STONES) return;
  const k = r.stone - 1;
  s.k = k;
  s.phase = k === STONES - 1 ? 'done' : 'result';
  s.total = r.total;
  s.bodies = [s.bodies[0]!, ...r.stones.map((p, i) => restBody(i, p.x, p.y))];
  s.thrown = null;
  s.everThrown = true;
  s.outcomes = s.outcomes.map((_, i) => (i <= k ? 'rest' : null));
  s.readyAt = 0;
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
