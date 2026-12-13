// BMX rules: pure, seeded, no DOM and no kit. A side-on dirt track: the bike pedals by itself and the player has one
// input, a tap anywhere, which jumps if the bike is on the ground (one fixed arc, no charge, no double jump). The course
// is built from the seed (the same on every phone): mounds, logs and gaps, spaced so there is always time for a jump and
// a beat after it. Jump so the wheels pass over an obstacle and it is a clean clear: a small speed boost and one more on
// the streak, and every two clears the cruising speed steps up (four steps). Touch one and the rider tumbles for
// CRASH_MS, the streak is gone and the speed starts again from the base. A crash is decided by geometry only: each
// wheel is a circle at the height the sprite draws it, and the obstacle is the same height profile (`surface`) the
// drawing uses, so what hits is what is drawn. The score is the time to the finish line in ms (lower wins); a rider
// still short of it when the round ends scores DNF_BASE plus the pixels to go.
//
// World units are art pixels of the 180 x 320 buffer: the rider stays at RIDER_X and the course scrolls past.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;      // the kit's fixed step (the test checks)
export const DURATION_MS = 40000;
export const DNF_BASE = 44001;         // the did-not-finish scores start here (formatScore in meta.ts)
export const COURSE_PX = 1720;         // the finish line, in px from the start
export const RIDER_X = 44;             // the screen x of the rider (the bike's centre)
export const WHEEL_DX = 18;            // each hub is this far from the centre, at the sprite's scale of 2
export const WHEEL_R = 11;             // the drawn wheel's radius
export const HUB_Y = 11;               // the hub's height above the ground when the bike is on it
export const SPEEDS = [64, 70, 77, 84] as const; // px/s: the cruising speed of each streak step
export const STEP_AT = [0, 1, 3, 5] as const;    // the streak that reaches each step
export const BOOST = 3;                // a clean clear: this much extra speed, which then settles to the cruise
export const ACCEL = 27;               // px/s^2 towards the cruising speed (and from a standstill after a crash)
export const MAX_SPEED = SPEEDS[3] + BOOST;
export const JUMP_PX = 100;             // one fixed arc, as long as this on the ground it flies over, whatever the speed
export const JUMP_H = 72;              // its height at the top, px
export const AIR_FACTOR = 0.92;        // in the air the bike is a little slower
export const CRASH_MS = 800;
export const CRAWL = 6;                // px/s during the tumble
export const OVERLAP = 1;              // px a wheel must sink into an obstacle to hit it
export const GAP_DIP = 5;              // a wheel over a gap at or below this height falls in
export const START_X = 0;
export const FIRST_AT = 190;           // where the first obstacle starts
export const END_HOLD_MS = 1600;       // a finished rider waits this long before handing in the time
export const CHECK_EVERY_MS = 1000;

// ---------------------------------------------------------------- obstacles
export type Kind = 'mound' | 'log' | 'gap';
export interface Obstacle {
  kind: Kind;
  x: number;       // the first px, along the course
  w: number;
  h: number;       // height above the ground (0 for a gap)
}

const SIZE: Record<Kind, { w: [number, number]; h: [number, number] }> = {
  mound: { w: [28, 32], h: [22, 25] },
  log: { w: [15, 17], h: [20, 23] },
  gap: { w: [26, 30], h: [0, 0] },
};
const GAP_MIN = 116;     // between the end of one obstacle and the start of the next, at the least
const GAP_EASY = 162;    // the first three are spread this far
const GAP_MAX = 156;
const EASY = 3;

export function buildCourse(seed: number): Obstacle[] {
  const rng = createRng(seed ^ 0x6b1c);
  const out: Obstacle[] = [];
  let x = FIRST_AT + rng.int(30);
  let last: Kind | null = null;
  while (x < COURSE_PX - 130) {
    const kinds: Kind[] = out.length < EASY ? ['mound', 'log'] : ['mound', 'log', 'gap'];
    let kind = kinds[rng.int(kinds.length)]!;
    if (kind === last && rng.int(2) === 0) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length]!; // not too many of one kind in a row
    const z = SIZE[kind];
    const w = z.w[0] + rng.int(z.w[1] - z.w[0] + 1);
    const h = z.h[0] + rng.int(z.h[1] - z.h[0] + 1);
    out.push({ kind, x: Math.round(x), w, h });
    last = kind;
    x += w + (out.length <= EASY ? GAP_EASY + rng.int(24) : GAP_MIN + rng.int(GAP_MAX - GAP_MIN + 1));
  }
  return out;
}

// The height of an obstacle's top at `dx` px from its start (0 outside it): one function for the drawing and the
// collision, so a crash is exactly where the picture touches.
export function surface(o: Obstacle, dx: number): number {
  if (dx < 0 || dx >= o.w || o.kind === 'gap') return 0;
  const u = (dx + 0.5) / o.w;
  if (o.kind === 'mound') return Math.round(o.h * Math.min(1, 2.4 * Math.min(u, 1 - u)));
  const r = 2 * u - 1; // a log is a rounded block
  return Math.round(o.h * Math.min(1, Math.sqrt(Math.max(0, 1 - r * r * r * r)) * 1.5));
}

// Does a wheel with its centre at (cx, h above the ground) touch this obstacle? cx is in course px.
export function wheelHits(o: Obstacle, cx: number, h: number): boolean {
  if (o.kind === 'gap') return cx > o.x + 4 && cx < o.x + o.w - 4 && h < GAP_DIP;
  const cy = HUB_Y + h;
  for (let px = Math.floor(cx - WHEEL_R); px <= Math.ceil(cx + WHEEL_R); px++) {
    const top = surface(o, px - o.x);
    if (top <= 0) continue;
    const dx = px + 0.5 - cx;
    if (Math.abs(dx) >= WHEEL_R) continue;
    const bottom = cy - Math.sqrt(WHEEL_R * WHEEL_R - dx * dx); // the wheel's lowest point over this column
    if (top > bottom + OVERLAP) return true;
  }
  return false;
}

// ---------------------------------------------------------------- the state
export interface BmxState {
  seed: number;
  course: Obstacle[];
  t: number;                  // game time reached, ms
  steps: number;
  x: number;                  // the rider's place along the course, px
  v: number;                  // px/s
  jumpT: number;              // ms since take-off; -1 on the ground
  jumpD: number;              // px flown since take-off
  crashLeft: number;          // ms of tumble to go
  crashes: number;
  streak: number;
  stepIx: number;             // the streak step, 0 to 3
  state: Uint8Array;          // per obstacle: 0 ahead, 1 cleared, 2 hit
  cleared: number;
  clearedInJump: number;      // clears since this take-off, for the landing tick
  want: boolean;              // a tap waiting for the next step
  jumps: number;
  timeMs: number | null;
  finishAt: number | null;
  cp: { t: number; x: number; v: number; streak: number; air: number } | null; // a checkpoint heard after a reload
}

export type BmxEvent =
  | { kind: 'jump' }
  | { kind: 'land'; clean: boolean }
  | { kind: 'clear'; streak: number; stepUp: boolean }
  | { kind: 'crash' }
  | { kind: 'finish'; ms: number };

export function createState(seed: number): BmxState {
  const course = buildCourse(seed);
  return {
    seed, course, t: 0, steps: 0, x: START_X, v: SPEEDS[0], jumpT: -1, jumpD: 0, crashLeft: 0, crashes: 0, streak: 0, stepIx: 0,
    state: new Uint8Array(course.length), cleared: 0, clearedInJump: 0, want: false, jumps: 0, timeMs: null, finishAt: null, cp: null,
  };
}

export const stepOf = (streak: number): number => (streak >= STEP_AT[3] ? 3 : streak >= STEP_AT[2] ? 2 : streak >= STEP_AT[1] ? 1 : 0);
export const jumpHeight = (s: BmxState): number => {
  if (s.jumpT < 0) return 0;
  const u = Math.min(1, s.jumpD / JUMP_PX);
  return JUMP_H * 4 * u * (1 - u);
};
export const inAir = (s: BmxState): boolean => s.jumpT >= 0;

// A tap: a jump at the next step if the bike is on the ground and not tumbling.
export function press(s: BmxState): void {
  if (s.timeMs === null) s.want = true;
}

function applyCheckpoint(s: BmxState): void {
  const cp = s.cp!;
  s.cp = null;
  s.x = Math.max(s.x, cp.x);
  s.v = cp.v;
  s.streak = cp.streak;
  s.stepIx = stepOf(cp.streak);
  s.crashLeft = 0;
  s.jumpT = cp.air >= 0 ? 0 : -1; // a ride in the air carries on in the air
  s.jumpD = Math.max(0, cp.air);
  s.want = false;
  for (let i = 0; i < s.course.length; i++) s.state[i] = s.course[i]!.x + s.course[i]!.w + WHEEL_DX + WHEEL_R < s.x ? 1 : 0;
}

export function step(s: BmxState): BmxEvent[] {
  const out: BmxEvent[] = [];
  const dt = STEP_MS;
  const sec = dt / 1000;
  s.steps++;
  if (s.cp && s.t + dt >= s.cp.t) applyCheckpoint(s);
  s.t += dt;
  if (s.timeMs !== null) {
    // past the line: roll to a stop
    s.v = Math.max(0, s.v - 40 * sec);
    s.x += s.v * sec;
    return out;
  }
  // take-off
  if (s.want) {
    s.want = false;
    if (s.jumpT < 0 && s.crashLeft <= 0) {
      s.jumpT = 0;
      s.jumpD = 0;
      s.clearedInJump = 0;
      s.jumps++;
      out.push({ kind: 'jump' });
    }
  }
  // speed
  const tumbling = s.crashLeft > 0;
  const target = tumbling ? CRAWL : SPEEDS[s.stepIx]!;
  if (s.v < target) s.v = Math.min(target, s.v + ACCEL * sec);
  else if (s.v > target) s.v = Math.max(target, s.v - ACCEL * 0.6 * sec);
  const prevX = s.x;
  const move = s.v * (s.jumpT >= 0 ? AIR_FACTOR : 1) * sec;
  s.x += move;
  if (s.jumpT >= 0) {
    s.jumpT += dt;
    s.jumpD += move;
    if (s.jumpD >= JUMP_PX) {
      s.jumpT = -1;
      out.push({ kind: 'land', clean: s.clearedInJump > 0 });
    }
  }
  if (tumbling) s.crashLeft = Math.max(0, s.crashLeft - dt);
  // the line: solved inside the step
  if (s.x >= COURSE_PX) {
    s.finishAt = s.t - dt + ((COURSE_PX - prevX) / Math.max(1e-9, s.x - prevX)) * dt;
    s.timeMs = Math.max(1, Math.round(s.finishAt));
    out.push({ kind: 'finish', ms: s.timeMs });
    return out;
  }
  // the obstacles
  const h = jumpHeight(s);
  for (let i = 0; i < s.course.length; i++) {
    const o = s.course[i]!;
    if (s.state[i] !== 0) continue;
    const front = s.x + WHEEL_DX;
    const rear = s.x - WHEEL_DX;
    if (front + WHEEL_R < o.x) break; // the rest are further on
    if (s.crashLeft <= 0 && (wheelHits(o, front, h) || wheelHits(o, rear, h))) {
      s.state[i] = 2;
      s.crashes++;
      s.streak = 0;
      s.stepIx = 0;
      s.crashLeft = CRASH_MS;
      s.jumpT = -1;
      s.v = CRAWL;
      out.push({ kind: 'crash' });
      continue;
    }
    if (rear - WHEEL_R > o.x + o.w) {
      s.state[i] = 1;
      s.cleared++;
      s.clearedInJump++;
      s.streak++;
      const next = stepOf(s.streak);
      const stepUp = next > s.stepIx;
      s.stepIx = next;
      s.v = Math.min(MAX_SPEED, s.v + BOOST);
      out.push({ kind: 'clear', streak: s.streak, stepUp });
    }
  }
  return out;
}

// What the round is worth if it ended now.
export const dnfScore = (x: number): number => DNF_BASE + Math.round(Math.max(0, COURSE_PX - x));
export const score = (s: BmxState): number => s.timeMs ?? dnfScore(s.x);

// ---------------------------------------------------------------- pose codes (in ghosts)
export const POSE = { ride: 0, crash: 1, done: 2 } as const;
export const poseCode = (s: BmxState): number => (s.timeMs !== null ? POSE.done : s.crashLeft > 0 ? POSE.crash : POSE.ride);

// ---------------------------------------------------------------- the channel
// ['f', ms] at the line; ['c', t, x, v, streak, px flown in a jump or -1] once a second while riding, so a reload picks the ride up.
export const FINISH_TAG = 'f';
export const CHECK_TAG = 'c';

export const finishMessage = (ms: number): unknown[] => [FINISH_TAG, ms];
export const checkMessage = (s: BmxState): unknown[] => [CHECK_TAG, Math.round(s.t), Math.round(s.x), Math.round(s.v), s.streak, s.jumpT >= 0 ? Math.round(s.jumpD) : -1];

export function parseFinish(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== FINISH_TAG || typeof data[1] !== 'number' || !Number.isFinite(data[1]) || data[1] <= 0) return null;
  return Math.round(data[1]);
}

// Your own messages, heard again after a reload (or as the echo): rebuilt, never sent twice.
export function restoreFrom(s: BmxState, data: unknown): void {
  const ms = parseFinish(data);
  if (ms !== null) {
    if (s.timeMs === null) {
      s.timeMs = ms;
      s.finishAt = ms;
      s.x = Math.max(s.x, COURSE_PX);
      s.v = 0;
    }
    return;
  }
  if (!Array.isArray(data) || data[0] !== CHECK_TAG) return;
  const [, t, x, v, streak, air] = data;
  if (typeof t !== 'number' || typeof x !== 'number' || typeof v !== 'number' || typeof streak !== 'number' || typeof air !== 'number') return;
  if (s.steps > 0 || (s.cp && s.cp.t >= t)) return;
  s.cp = { t, x, v, streak, air };
}

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const ms = parseFinish(m.data);
    return ms === null || prev ? undefined : { score: ms, text: ms >= DNF_BASE ? 'DNF' : (ms / 1000).toFixed(2), done: ms < DNF_BASE };
  },
};

// A rider as one row of the strip or the stage board: the finish time, or while riding the time they are on course for
// at their average pace so far (a projection, `tentative`), so the order on the board is the order on the track.
export interface BoardEntry {
  score: number | null;
  text: string;
  tentative: boolean;
}
export function boardEntry(done: number | null, x: number | null, sinceMs: number, over = false): BoardEntry {
  if (done !== null) return { score: done, text: done >= DNF_BASE ? 'DNF' : (done / 1000).toFixed(2), tentative: false };
  const d = Math.min(COURSE_PX, Math.max(0, x ?? 0));
  if (over) return { score: dnfScore(d), text: `${Math.floor((d / COURSE_PX) * 100)}%`, tentative: false };
  if (d < 20 || sinceMs <= 0) return { score: null, text: '', tentative: false };
  return { score: Math.round((sinceMs * COURSE_PX) / d), text: `${Math.floor((d / COURSE_PX) * 100)}%`, tentative: true };
}

// A gap between two board scores, as the strip says it: `1.2s`.
export const gapText = (diffMs: number): string => `${(Math.abs(diffMs) / 1000).toFixed(1)}s`;
