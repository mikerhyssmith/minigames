// Velodrome rules: pure, seeded (there is nothing to randomise: every phone races the same track), no DOM and no kit.
// One race of RACE_M to one finish line. One input: every pointerdown is a pedal stroke that adds speed, and speed bleeds
// off steadily when you stop. One idea: every stroke also fills the exhaustion bar, which drains at a fixed rate, so
// about TAP_HOLD strokes a second hold it level, more fills it and fewer empty it. A full bar spends the rider for
// SPENT_MS: strokes hardly count and the bar empties over that time. The score is the time to the line in ms (lower
// wins); a rider short of it when the round ends scores DNF_BASE plus the distance to go.

import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;      // the kit's fixed step (the test checks)
export const DURATION_MS = 40000;
export const DNF_BASE = 40001;         // the did-not-finish scores start here (formatScore in meta.ts)
export const RACE_M = 500;             // the race, in game metres: a well-paced rider takes about 23.5 s
export const HALF_M = RACE_M / 2;      // the halfway arch
export const LAST_M = 100;             // the second arch stands this far from the line, and the bell rings under it
export const KICK = 2.76;              // m/s a stroke adds to the speed
export const DRAG = 0.48;              // 1/s: the share of the speed that bleeds off every second ...
export const DRAG_V = 0.00225;        // ... plus this much more for every m/s already held, so speed climbs with effort but less than pro rata
// Steady speeds this settles at (m/s): 3 strokes a second 16, 4 21, 6 30, 8 39 (1.86 x the 4), 10 47.
export const MAX_SPEED = 54;           // m/s, above what 11 strokes a second reaches
export const BAR_PER_TAP = 0.07;       // each stroke fills this much of the bar
export const BAR_DRAIN = 0.28;         // the bar falls this much a second, so 4 strokes a second hold it level
export const TAP_HOLD = BAR_DRAIN / BAR_PER_TAP;
export const RED_AT = 0.8;             // the last fifth of the bar: it flashes
export const SPENT_MS = 2500;
export const SPENT_DRAG = 2.5;          // a spent rider slows this many times as hard
export const BLOWUP_KEEP = 0.7;       // the share of the speed left in the instant the rider blows up
export const SPENT_KICK = 0.1;         // the share of a stroke that still counts while spent
export const END_HOLD_MS = 1600;       // a finished rider waits this long before handing in the time
export const CHECK_EVERY_MS = 1000;

export interface VeloState {
  seed: number;
  t: number;                  // game time reached, ms
  steps: number;
  x: number;                  // metres along the race
  v: number;                  // m/s
  bar: number;                // 0 to 1
  spentLeft: number;          // ms of being spent to go (0 when not)
  pending: number;            // strokes waiting for the next step
  taps: number;
  blowups: number;
  timeMs: number | null;
  finishAt: number | null;
  cp: { t: number; x: number; v: number; bar: number; spent: number } | null; // a checkpoint heard after a reload
}

export type VeloEvent = { kind: 'red' } | { kind: 'spent' } | { kind: 'rested' } | { kind: 'finish'; ms: number };

export function createState(seed: number): VeloState {
  return { seed, t: 0, steps: 0, x: 0, v: 0, bar: 0, spentLeft: 0, pending: 0, taps: 0, blowups: 0, timeMs: null, finishAt: null, cp: null };
}

// The speed in steps for the picture and the buzz: a tick and a flash of lines at each (m/s), held a little below the step.
export const GEAR_UP = [19, 27, 35, 43] as const;
export const GEAR_DOWN_MARGIN = 3;
export function gearOf(v: number, prev: number): number {
  let g = prev;
  while (g < GEAR_UP.length && v >= GEAR_UP[g]!) g++;
  while (g > 0 && v < GEAR_UP[g - 1]! - GEAR_DOWN_MARGIN) g--;
  return g;
}

export const inLast = (x: number): boolean => x >= RACE_M - LAST_M;
export const isSpent = (s: VeloState): boolean => s.spentLeft > 0;
export const inRed = (s: VeloState): boolean => s.bar >= RED_AT && s.spentLeft <= 0;

// A stroke: every pointerdown counts (a second finger too), applied at the next step.
export function press(s: VeloState): void {
  if (s.timeMs === null) s.pending++;
}

function applyCheckpoint(s: VeloState): void {
  const cp = s.cp!;
  s.cp = null;
  s.x = Math.max(s.x, cp.x);
  s.v = cp.v;
  s.bar = cp.bar;
  s.spentLeft = cp.spent;
  s.pending = 0;
}

export function step(s: VeloState): VeloEvent[] {
  const out: VeloEvent[] = [];
  const dt = STEP_MS;
  const sec = dt / 1000;
  s.steps++;
  if (s.cp && s.t + dt >= s.cp.t) applyCheckpoint(s);
  s.t += dt;
  if (s.timeMs !== null) {
    // past the line: roll to a stop
    s.v = Math.max(0, s.v - 16 * sec);
    s.x += s.v * sec;
    s.pending = 0;
    return out;
  }
  const strokes = s.pending;
  s.pending = 0;
  s.taps += strokes;
  if (s.spentLeft > 0) {
    s.v = Math.min(MAX_SPEED, s.v + strokes * KICK * SPENT_KICK);
    s.v = Math.max(0, s.v * (1 - (DRAG + DRAG_V * s.v) * (SPENT_DRAG - 1) * sec));
    s.spentLeft = Math.max(0, s.spentLeft - dt);
    s.bar = s.spentLeft / SPENT_MS; // it empties over the time
    if (s.spentLeft === 0) {
      s.bar = 0;
      out.push({ kind: 'rested' });
    }
  } else {
    const was = s.bar;
    s.v = Math.min(MAX_SPEED, s.v + strokes * KICK);
    s.bar = Math.max(0, s.bar + strokes * BAR_PER_TAP - BAR_DRAIN * sec);
    if (s.bar >= 1) {
      s.bar = 1;
      s.spentLeft = SPENT_MS;
      s.v *= BLOWUP_KEEP;
      s.blowups++;
      out.push({ kind: 'spent' });
    } else if (was < RED_AT && s.bar >= RED_AT) out.push({ kind: 'red' });
  }
  s.v = Math.max(0, s.v * (1 - (DRAG + DRAG_V * s.v) * sec));
  const prevX = s.x;
  s.x += s.v * sec;
  if (s.x >= RACE_M) {
    s.finishAt = s.t - dt + ((RACE_M - prevX) / Math.max(1e-9, s.x - prevX)) * dt;
    s.timeMs = Math.max(1, Math.round(s.finishAt));
    out.push({ kind: 'finish', ms: s.timeMs });
  }
  return out;
}

// What the round is worth if it ended now.
export const dnfScore = (x: number): number => DNF_BASE + Math.round(Math.max(0, RACE_M - x));
export const score = (s: VeloState): number => s.timeMs ?? dnfScore(s.x);

// ---------------------------------------------------------------- pose codes (in ghosts)
export const POSE = { ride: 0, spent: 1, done: 2 } as const;
export const poseCode = (s: VeloState): number => (s.timeMs !== null ? POSE.done : s.spentLeft > 0 ? POSE.spent : POSE.ride);

// ---------------------------------------------------------------- the channel
// ['f', ms] at the line; ['c', t, x, v, bar, spent ms] once a second while riding, so a reload picks the ride up.
export const FINISH_TAG = 'f';
export const CHECK_TAG = 'c';

export const finishMessage = (ms: number): unknown[] => [FINISH_TAG, ms];
export const checkMessage = (s: VeloState): unknown[] => [CHECK_TAG, Math.round(s.t), Math.round(s.x * 10) / 10, Math.round(s.v * 10) / 10, Math.round(s.bar * 100) / 100, Math.round(s.spentLeft)];

export function parseFinish(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== FINISH_TAG || typeof data[1] !== 'number' || !Number.isFinite(data[1]) || data[1] <= 0) return null;
  return Math.round(data[1]);
}

// Your own messages, heard again after a reload (or as the echo): rebuilt, never sent twice.
export function restoreFrom(s: VeloState, data: unknown): void {
  const ms = parseFinish(data);
  if (ms !== null) {
    if (s.timeMs === null) {
      s.timeMs = ms;
      s.finishAt = ms;
      s.x = Math.max(s.x, RACE_M);
      s.v = 0;
    }
    return;
  }
  if (!Array.isArray(data) || data[0] !== CHECK_TAG) return;
  const [, t, x, v, bar, spent] = data;
  if (typeof t !== 'number' || typeof x !== 'number' || typeof v !== 'number' || typeof bar !== 'number' || typeof spent !== 'number') return;
  if (s.steps > 0 || (s.cp && s.cp.t >= t)) return;
  s.cp = { t, x, v, bar, spent };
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
  const d = Math.min(RACE_M, Math.max(0, x ?? 0));
  if (over) return { score: dnfScore(d), text: `${Math.floor((d / RACE_M) * 100)}%`, tentative: false };
  if (d < 10 || sinceMs <= 0) return { score: null, text: '', tentative: false };
  return { score: Math.round((sinceMs * RACE_M) / d), text: `${Math.floor((d / RACE_M) * 100)}%`, tentative: true };
}

// A gap between two board scores, as the strip says it: `1.2s`.
export const gapText = (diffMs: number): string => `${(Math.abs(diffMs) / 1000).toFixed(1)}s`;
