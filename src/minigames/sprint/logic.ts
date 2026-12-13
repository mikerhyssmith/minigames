// 100 Metres rules: pure, seeded, no DOM and no kit. One race. The platform's 3-2-1 countdown ends on GO!, and that
// instant is game time 0: the race clock starts there and the first tap at or after it is the first stride (the kit
// delivers no input before go). EVERY tap is a stride, whichever finger and wherever on the screen, however close to
// the last one: each adds KICK to the speed, the speed decays between taps, and the speed is capped at TOP_SPEED, so
// very fast tapping just holds top speed. The score is the time from GO to the line, in ms; a runner who has not
// finished when the round ends scores worse than any finisher, by distance.
//
// Speed is exact between events: v decays as e^(-t/TAU), so the distance covered is v * TAU * (1 - e^(-dt/TAU)) and the
// moment the line is crossed is solved, not sampled: a press is judged at its own time, whichever frame saw it.
// Finish times with a steady tapper (about 0.15 s to react): 5 taps a second 14.8 s, 7 a second 10.9 s, 10 a second
// 10.2 s, mashing 9.4 s.
//
// The legs turn by distance, never by time: `cyc` counts run cycles (two steps) and grows by the ground covered in
// screen pixels over the pixels one run cycle takes (CYCLE_PX, run.ts), so a foot on the ground stays put on
// the ground at any speed.

import type { GameMessage } from '../types';
import type { AnimName } from '../pixel/rig/types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;      // the kit's fixed step (the test checks)
export const DURATION_MS = 20000;
export const TRACK_M = 100;
export const OVERRUN_M = 12;            // the track goes on past the line, for the slowing down
export const TAU_MS = 900;              // speed decays by e every 0.9 s without taps
export const KICK = 1.6;                // m/s added by one stride
export const TOP_SPEED = 10.6;          // m/s: the cap, so mashing only holds top speed
export const DIP_MS = 450;              // the lunge at the line
export const FINISH_FLASH_MS = 300;     // the white flash at the line
export const CYCLE_PX = 24;             // screen px the ground moves under one run cycle (two steps): run.ts plants the foot for 45% of it
export const PX_PER_M_SLOW = 6;         // the camera's scale at a standstill ...
export const PX_PER_M_FAST = 7.5;       // ... and at top speed: the push-in
export const CYCLE_M = CYCLE_PX / ((PX_PER_M_SLOW + PX_PER_M_FAST) / 2); // metres per run cycle at the mid scale: for runners whose scale is not ours (rivals, the stage)
export const RECENT = 8;                // strides remembered for the dust puffs
export const END_HOLD_MS = 1500;        // a finished runner waits this long before handing in the time

// Unfinished at the end: worse than any finish (a finish is at most DURATION - 1500 after go).
export const dnfTime = (dist: number): number => Math.round(DURATION_MS + 150 * Math.max(0, TRACK_M - Math.min(TRACK_M, dist)));

export const pxPerM = (v: number): number => PX_PER_M_SLOW + (PX_PER_M_FAST - PX_PER_M_SLOW) * Math.min(1, Math.max(0, v / TOP_SPEED));

// ---------------------------------------------------------------- pose codes (on the wire, in ghosts)
export const POSE = { set: 1, start: 2, run: 3, dip: 4, idle: 6, cheer: 7 } as const;
export type PoseCode = (typeof POSE)[keyof typeof POSE];
export const POSE_ANIM: Record<number, AnimName> = { 1: 'sprintSet', 2: 'sprintStart', 3: 'run', 4: 'dip', 6: 'idle', 7: 'cheer' };
export const CYCLE_MS = 480;             // the ms of animation time one run cycle takes (run.ts: eight frames of 60 ms)

// ---------------------------------------------------------------- the state
export interface SprintState {
  seed: number;
  t: number;                    // game time reached, ms: the race clock (go is 0)
  steps: number;
  dist: number;                 // metres (past the line too)
  v: number;                    // m/s
  cyc: number;                  // run cycles turned: grows with the ground covered, so the feet never skate
  taps: number;                 // strides counted
  recent: { t: number; d: number; v: number }[]; // the last foot-falls (game time, metres, speed), for the dust
  timeMs: number | null;        // the finish, from go
  finishAt: number | null;      // game time of the finish (the same number)
  cp: { t: number; dist: number; v: number } | null; // a checkpoint heard after a reload, applied as the clock passes it
}

export type SprintEvent = { kind: 'stride' } | { kind: 'finish'; ms: number };

export function createState(seed: number): SprintState {
  return { seed, t: 0, steps: 0, dist: 0, v: 0, cyc: 0, taps: 0, recent: [], timeMs: null, finishAt: null, cp: null };
}

function advanceTo(s: SprintState, to: number, out: SprintEvent[]): void {
  const cp = s.cp;
  if (cp && s.t < cp.t && to >= cp.t) {
    s.cp = null;
    advanceTo(s, cp.t, out);
    s.dist = Math.max(s.dist, cp.dist);
    s.v = cp.v;
    s.cyc = Math.max(s.cyc, (s.dist * pxPerM(s.v)) / CYCLE_PX);
  }
  const dt = to - s.t;
  if (dt <= 0) return;
  const v0 = s.v;
  const reach = v0 * TAU_MS / 1000;
  const gain = reach * (1 - Math.exp(-dt / TAU_MS));
  if (s.timeMs === null && s.dist < TRACK_M && s.dist + gain >= TRACK_M) {
    const x = -TAU_MS * Math.log(1 - (TRACK_M - s.dist) / reach);
    s.finishAt = s.t + x;
    s.timeMs = Math.max(1, Math.round(s.finishAt));
    out.push({ kind: 'finish', ms: s.timeMs });
  }
  const v1 = v0 * Math.exp(-dt / TAU_MS);
  const before = Math.floor(s.cyc * 2);
  s.cyc += (gain * pxPerM((v0 + v1) / 2)) / CYCLE_PX;
  s.dist += gain;
  s.v = v1 < 0.05 ? 0 : v1;
  s.t = to;
  if (Math.floor(s.cyc * 2) > before && s.v > 1.5) {
    s.recent.push({ t: to, d: s.dist, v: s.v });
    if (s.recent.length > RECENT) s.recent.shift();
  }
}

export function step(s: SprintState): SprintEvent[] {
  const out: SprintEvent[] = [];
  advanceTo(s, s.t + STEP_MS, out);
  s.steps++;
  return out;
}

// A tap, judged at its own game time `at` (0 is go: a tap at 0 counts).
export function press(s: SprintState, at: number): SprintEvent[] {
  const out: SprintEvent[] = [];
  advanceTo(s, at, out);
  if (s.timeMs !== null) return out;
  s.v = Math.min(TOP_SPEED, s.v + KICK);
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
  lean: 0 | 1 | 2;     // forward lean in art px, from the speed
}

export const leanOf = (v: number): 0 | 1 | 2 => (v >= 8 ? 2 : v >= 4.5 ? 1 : 0);
// The run cycle's own time for a cycle count: a pure function of the ground covered.
export const cycleTime = (cyc: number): number => cyc * CYCLE_MS;

export function runnerView(s: SprintState): RunnerView {
  const lean = leanOf(s.v);
  if (s.timeMs !== null) {
    const since = Math.max(0, s.t - (s.finishAt ?? s.t));
    if (since < DIP_MS) return { dist: s.dist, pose: POSE.dip, animT: since, lean: 0 };
    return { dist: s.dist, pose: s.v > 0.5 ? POSE.run : POSE.cheer, animT: s.v > 0.5 ? cycleTime(s.cyc) : since, lean };
  }
  if (s.taps === 0) return { dist: s.dist, pose: POSE.start, animT: s.t, lean: 0 };  // springs up at go
  return { dist: s.dist, pose: s.v > 0.8 ? POSE.run : POSE.idle, animT: cycleTime(s.cyc), lean };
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
      s.finishAt = ms;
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
export function boardEntry(done: number | null, dist: number | null, sinceGoMs: number, over = false): BoardEntry {
  if (done !== null) return { score: done, text: (done / 1000).toFixed(2), tentative: false };
  if (over) return { score: dnfTime(dist ?? 0), text: `${Math.floor(Math.min(dist ?? 0, TRACK_M))}m`, tentative: false };
  if (dist === null || dist < 0.5 || sinceGoMs <= 0) return { score: null, text: '', tentative: false };
  const d = Math.min(dist, TRACK_M);
  return { score: Math.round((sinceGoMs * TRACK_M) / d), text: `${Math.floor(d)}m`, tentative: true };
}

// A gap between two board scores, as the strip says it: `1.2s`.
export const gapText = (diffMs: number): string => `${(Math.abs(diffMs) / 1000).toFixed(1)}s`;
