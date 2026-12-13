// 100 Metres rules: pure, seeded, no DOM and no kit. One race. SET is up from the start; the gun fires 1.5 to 3.5 s
// into the round (seeded, the same on every phone). After the gun every tap is a stride: it kicks the runner's speed,
// and the speed decays between taps, so tapping faster is running faster. Taps closer together than 1/9 s are not
// counted (the cap is on taps a second, not on how many fingers you have). A tap before the gun is a false start:
// that runner is held on the blocks until 0.8 s after the gun. The score is the time from the gun to the line, in ms;
// a runner who has not finished when the round ends scores worse than any finisher, ordered by distance.
//
// Speed is exact between events: v decays as e^(-t/TAU), so the distance covered is v * TAU * (1 - e^(-dt/TAU)) and the
// moment the line is crossed is solved, not sampled: a press is judged at its own time, whichever frame saw it.
// A steady tapper at r taps a second settles at KICK * TAU * r m/s: 9 a second is about 10 s over 100 m, 6 a second
// about 15 s.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { AnimName } from '../pixel/rig/types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;      // the kit's fixed step (the test checks)
export const DURATION_MS = 20000;
export const TRACK_M = 100;
export const OVERRUN_M = 12;            // the track goes on past the line, for the slowing down
export const GUN_MIN_MS = 1500;
export const GUN_SPAN_MS = 2000;        // the gun falls 1500 to 3500 ms in
export const HOLD_MS = 800;             // a false starter leaves the blocks this long after the gun
export const MAX_TAPS_PER_S = 9;
export const MIN_GAP_MS = 1000 / MAX_TAPS_PER_S;
export const TAU_MS = 600;              // speed decays by e every 0.6 s without taps
export const KICK = 1.9;                // m/s added by one stride
export const GO_FLASH_MS = 700;         // GO! stays up this long
export const END_HOLD_MS = 1500;        // a finished runner waits this long before handing in the time

// Unfinished at the end: worse than any finish (a finish is at most DURATION - 1500 after the gun).
export const dnfTime = (dist: number): number => Math.round(DURATION_MS + 150 * Math.max(0, TRACK_M - Math.min(TRACK_M, dist)));

export function gunTime(seed: number): number {
  return GUN_MIN_MS + createRng(seed).int(GUN_SPAN_MS + 1);
}

// ---------------------------------------------------------------- pose codes (on the wire, in ghosts)
export const POSE = { set: 1, run: 3, idle: 6, cheer: 7 } as const;
export type PoseCode = (typeof POSE)[keyof typeof POSE];
export const POSE_ANIM: Record<number, AnimName> = { 1: 'sprintSet', 3: 'run', 6: 'idle', 7: 'cheer' };
export const RUN_STEP_MS = 240;          // the run cycle: legs advance with the ground covered

// ---------------------------------------------------------------- the state
export interface SprintState {
  seed: number;
  gun: number;
  t: number;                    // game time reached, ms
  steps: number;
  dist: number;                 // metres (past the line too)
  v: number;                    // m/s
  taps: number;                 // strides counted
  lastTap: number;              // game time of the last counted stride
  falseAt: number | null;       // game time of the false start
  timeMs: number | null;        // the finish, from the gun
  finishAt: number | null;      // game time of the finish
  cp: { t: number; dist: number; v: number } | null; // a checkpoint heard after a reload, applied as the clock passes it
}

export type SprintEvent = { kind: 'stride' | 'false' } | { kind: 'finish'; ms: number };

export function createState(seed: number): SprintState {
  return { seed, gun: gunTime(seed), t: 0, steps: 0, dist: 0, v: 0, taps: 0, lastTap: -1e9, falseAt: null, timeMs: null, finishAt: null, cp: null };
}

export const releasedAt = (s: SprintState): number => (s.falseAt !== null ? s.gun + HOLD_MS : s.gun);

function advanceTo(s: SprintState, to: number, out: SprintEvent[]): void {
  const cp = s.cp;
  if (cp && s.t < cp.t && to >= cp.t) {
    s.cp = null;
    advanceTo(s, cp.t, out);
    s.dist = Math.max(s.dist, cp.dist);
    s.v = cp.v;
  }
  const dt = to - s.t;
  if (dt <= 0) return;
  const v0 = s.v;
  const reach = v0 * TAU_MS / 1000;
  const gain = reach * (1 - Math.exp(-dt / TAU_MS));
  if (s.timeMs === null && s.dist < TRACK_M && s.dist + gain >= TRACK_M) {
    const x = -TAU_MS * Math.log(1 - (TRACK_M - s.dist) / reach);
    s.finishAt = s.t + x;
    s.timeMs = Math.max(1, Math.round(s.finishAt - s.gun));
    out.push({ kind: 'finish', ms: s.timeMs });
  }
  s.dist += gain;
  s.v = v0 * Math.exp(-dt / TAU_MS);
  if (s.v < 0.05) s.v = 0;
  s.t = to;
}

export function step(s: SprintState): SprintEvent[] {
  const out: SprintEvent[] = [];
  advanceTo(s, s.t + STEP_MS, out);
  s.steps++;
  return out;
}

// A tap, judged at its own game time `at`.
export function press(s: SprintState, at: number): SprintEvent[] {
  const out: SprintEvent[] = [];
  advanceTo(s, at, out);
  if (s.timeMs !== null) return out;
  if (at < s.gun) {
    if (s.falseAt === null) {
      s.falseAt = at;
      out.push({ kind: 'false' });
    }
    return out;
  }
  if (at < releasedAt(s) || at - s.lastTap < MIN_GAP_MS) return out;
  s.v += KICK;
  s.lastTap = at;
  s.taps++;
  out.push({ kind: 'stride' });
  return out;
}

// What the round is worth if it ended now.
export function score(s: SprintState): number {
  return s.timeMs ?? dnfTime(s.dist);
}

// ---------------------------------------------------------------- what the runner looks like
export interface RunnerView {
  dist: number;
  pose: PoseCode;
  animT: number;
}

export function runnerView(s: SprintState): RunnerView {
  const animT = s.dist * 70;
  if (s.timeMs !== null) return { dist: s.dist, pose: s.v > 0.5 ? POSE.run : POSE.cheer, animT: s.v > 0.5 ? animT : Math.max(0, s.t - (s.finishAt ?? s.t)) };
  if (s.taps === 0) return { dist: s.dist, pose: POSE.set, animT: Math.max(0, s.t - s.gun) };
  return { dist: s.dist, pose: s.v > 0.8 ? POSE.run : POSE.idle, animT };
}

// ---------------------------------------------------------------- what is said on the screen (one at a time)
export type Say = 'SET' | 'GO!' | 'FALSE START' | 'FINISHED' | null;
export function sayAt(s: SprintState, t: number): Say {
  if (s.timeMs !== null) return 'FINISHED';
  if (s.falseAt !== null && t < releasedAt(s)) return 'FALSE START';
  if (t < s.gun) return 'SET';
  if (t - s.gun < GO_FLASH_MS && s.falseAt === null) return 'GO!';
  return null;
}

// ---------------------------------------------------------------- the channel
// ['f', ms] at the line; ['c', t, decimetres, cm/s] once a second while running, so a reload picks the run up.
export const FINISH_TAG = 'f';
export const CHECK_TAG = 'c';
export const CHECK_EVERY_MS = 1000;

export const finishMessage = (ms: number): unknown[] => [FINISH_TAG, ms];
export const checkMessage = (s: SprintState): unknown[] => [CHECK_TAG, Math.round(s.t), Math.round(s.dist * 10), Math.round(s.v * 100)];

export function parseFinish(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== FINISH_TAG || typeof data[1] !== 'number' || !Number.isFinite(data[1]) || data[1] <= 0) return null;
  return Math.round(data[1]);
}

// Your own messages, heard again after a reload (or as the echo): rebuilt, never sent twice.
export function restoreFrom(s: SprintState, data: unknown): void {
  const ms = parseFinish(data);
  if (ms !== null) {
    if (s.timeMs === null) {
      s.timeMs = ms;
      s.finishAt = s.gun + ms;
      s.dist = Math.max(s.dist, TRACK_M);
      s.v = 0;
    }
    return;
  }
  if (!Array.isArray(data) || data[0] !== CHECK_TAG) return;
  const [, t, dm, cm] = data;
  if (typeof t !== 'number' || typeof dm !== 'number' || typeof cm !== 'number') return;
  if (s.steps > 0 || (s.cp && s.cp.t >= t)) return;
  s.cp = { t, dist: dm / 10, v: cm / 100 };
}

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(_prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const ms = parseFinish(m.data);
    return ms === null ? undefined : { score: ms, text: (ms / 1000).toFixed(2), done: true };
  },
};

// A runner as one row of the strip or the stage board: the finish time, or while running the time they are on course
// for at their average pace so far (a projection, `tentative`), so that the order on the board is the order on the
// track and a gap reads as seconds either way. Before they have moved there is nothing to show.
export interface BoardEntry {
  score: number | null;
  text: string;
  tentative: boolean;
}
// Once the round is over `over` makes it the round's own score: an unfinished runner counts as dnfTime says.
export function boardEntry(done: number | null, dist: number | null, sinceGunMs: number, over = false): BoardEntry {
  if (done !== null) return { score: done, text: (done / 1000).toFixed(2), tentative: false };
  if (over) return { score: dnfTime(dist ?? 0), text: `${Math.floor(Math.min(dist ?? 0, TRACK_M))}m`, tentative: false };
  if (dist === null || dist < 0.5 || sinceGunMs <= 0) return { score: null, text: '', tentative: false };
  const d = Math.min(dist, TRACK_M);
  return { score: Math.round((sinceGunMs * TRACK_M) / d), text: `${Math.floor(d)}m`, tentative: true };
}

// A gap between two board scores, as the strip says it: `1.2s`.
export const gapText = (diffMs: number): string => `${(Math.abs(diffMs) / 1000).toFixed(1)}s`;
