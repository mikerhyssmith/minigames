// 100 Metres rules: pure, seeded, no DOM and no kit. One race. The platform's 3-2-1 countdown ends on GO!, and that
// instant is game time 0: the race clock starts there and the first tap at or after it is the first stride (the kit
// delivers no input before go). EVERY tap is a stride, whichever finger and wherever on the screen, however close to
// the last one. The score is the time from GO to the line, in ms; a runner who has not finished when the round ends
// scores worse than any finisher, by distance.
//
// Momentum is the heart of it. A tap adds to the speed (KICK, a little more when you are slow, none above TOP_SPEED),
// and drag takes speed away all the time: DRAG_LIN * v + DRAG_SQ * v^2 per second, so the faster you go the more taps
// it takes just to hold it. The drag is light, so a steady tapper is still gaining speed at the line: 8 taps a second
// is at about 3.6 m/s after 1 s, 9 after 3 s, 12 after 5 s, 14 at 60 m and 15 at the line (9.5 s); 4 a second finishes
// in about 13.2 s still climbing through 11 m/s; only mashing reaches TOP_SPEED, about half way. Speed bleeds slowly
// when the taps stop. Between taps the speed is exact (closed form), so the moment the line is crossed is solved.
//
// GEARS: the speed is shown in five stages (0 to 4: GEAR_UP). Each has its own stride and lean (run.ts), the camera
// pushes in, the lines and dust grow, and reaching a stage buzzes. A stage is held with a little hysteresis, so a
// stage is dropped only once the speed is clearly below it. The gear travels with the ghost's pose code
// (pose + 8 * gear) so the rivals show the same wind-up.
//
// Your legs turn with the speed (strideRate), a function of the game clock only: `cyc` counts run cycles (two steps).
// Rivals' legs, seen from afar, turn by the distance they cover (turn, CYCLE_PX).

import type { GameMessage } from '../types';
import type { AnimName } from '../pixel/rig/types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;      // the kit's fixed step (the test checks)
export const DURATION_MS = 20000;
export const TRACK_M = 100;
export const OVERRUN_M = 12;            // the track goes on past the line, for the slowing down
export const KICK = 0.26;               // m/s added by one stride at the top, ...
export const KICK_BOOST = 1.2;            // ... and up to twice that from a standstill: KICK * (1 + KICK_BOOST * (1 - v / TOP_SPEED))
export const DRAG_LIN = 0.1;           // 1/s: speed lost per second is DRAG_LIN * v + DRAG_SQ * v * v
export const DRAG_SQ = 0.002;          // 1/m
export const PULL_UP = 1.4;              // 1/s more drag once past the line
export const TOP_SPEED = 16;          // m/s: the cap, so mashing only holds top speed
export const GEAR_UP = [3, 6.5, 10, 13.5] as const; // m/s that enters gears 1 to 4
export const GEAR_DOWN_MARGIN = 0.6;    // m/s below its entry a gear is held before it is dropped
export const GEARS = GEAR_UP.length + 1;
export const DIP_MS = 450;              // the lunge at the line
export const FINISH_FLASH_MS = 300;     // the white flash at the line
export const CYCLE_PX = [12, 18, 24, 29, 32] as const; // for runners seen from afar (rivals, the stage): screen px of ground per run cycle (two steps) in a gear, their legs turn by distance
export const LEAN_PX = [0, 1, 3, 4, 6] as const;       // forward lean in art px, by gear (your runner is drawn 3x: obvious by gear 2)
export const GROUND_PX_PER_M = 26;      // the track under your feet: fixed, so how fast it passes is your real speed and nothing else
export const RIVAL_PX_PER_M = 9;        // rivals' gaps to you are drawn closer than the ground's scale, so they stay in the picture
export const PX_PER_M_MID = 9;          // for runners whose scale is not ours (rivals, the stage)
export const GEAR_FLASH_MS = 220;       // the lines that mark a gear reached stay this long
export const RECENT = 8;                // strides remembered for the dust puffs
export const END_HOLD_MS = 1500;        // a finished runner waits this long before handing in the time

// Unfinished at the end: worse than any finish (a finish is at most DURATION - 1500 after go).
export const dnfTime = (dist: number): number => Math.round(DURATION_MS + 150 * Math.max(0, TRACK_M - Math.min(TRACK_M, dist)));

// Your own legs turn by speed, not by ground: strides a second (two a cycle) from 2 at a jog to 5 flat out, so the legs
// look quick at every gear and the foot slides a little on the ground at low speed. Dead still: no turning.
export const strideRate = (v: number): number => (v < 0.05 ? 0 : Math.min(5, 2 + (2.9 * v) / 14.5));

export const pxPerM = (_v: number): number => GROUND_PX_PER_M;

// ---------------------------------------------------------------- pose codes (on the wire, in ghosts)
export const POSE = { set: 1, start: 2, run: 3, dip: 4, idle: 6, cheer: 7 } as const;
export type PoseCode = (typeof POSE)[keyof typeof POSE];
export const POSE_ANIM: Record<number, AnimName> = { 1: 'sprintSet', 2: 'sprintStart', 3: 'run', 4: 'dip', 6: 'idle', 7: 'cheer' };
// What a ghost sends as its pose: the pose code and the gear (0 to 4) above it.
export const packPose = (pose: number, gear: number): number => pose + 8 * Math.max(0, Math.min(GEARS - 1, Math.round(gear)));
export const poseOf = (code: number): number => code & 7;
export const gearOfCode = (code: number): number => Math.min(GEARS - 1, code >> 3);

// The gear for a speed, given the one held now: up as soon as the speed reaches a stage, down only below it by the margin.
export function gearFor(v: number, held: number): number {
  let g = held;
  while (g < GEARS - 1 && v >= GEAR_UP[g]!) g++;
  while (g > 0 && v < GEAR_UP[g - 1]! - GEAR_DOWN_MARGIN) g--;
  return g;
}

// The legs of someone seen from afar (a rival, the stage): their cycle count follows the metres covered, at the
// stride of the gear they are in. `at` is the last distance counted.
export interface Turner {
  at: number;
  cyc: number;
}
export function turn(r: Turner, d: number, gear: number): number {
  if (d > r.at) r.cyc += ((d - r.at) * PX_PER_M_MID) / CYCLE_PX[Math.max(0, Math.min(GEARS - 1, gear))]!;
  r.at = d;
  return r.cyc * CYCLE_MS;
}
export const CYCLE_MS = 480;             // the ms of animation time one run cycle takes (run.ts: eight frames of 60 ms)

// ---------------------------------------------------------------- the state
export interface SprintState {
  seed: number;
  t: number;                    // game time reached, ms: the race clock (go is 0)
  steps: number;
  dist: number;                 // metres (past the line too)
  v: number;                    // m/s
  gear: number;                 // 0 to 4, from the speed (gearFor)
  gearAt: number;               // game time the gear was last raised (the lines that mark it)
  cyc: number;                  // run cycles turned: grows with the ground covered, so the feet never skate
  taps: number;                 // strides counted
  recent: { t: number; d: number; v: number }[]; // the last foot-falls (game time, metres, speed), for the dust
  timeMs: number | null;        // the finish, from go
  finishAt: number | null;      // game time of the finish (the same number)
  cp: { t: number; dist: number; v: number } | null; // a checkpoint heard after a reload, applied as the clock passes it
}

export type SprintEvent = { kind: 'stride' } | { kind: 'gear'; gear: number } | { kind: 'finish'; ms: number };

export function createState(seed: number): SprintState {
  return { seed, t: 0, steps: 0, dist: 0, v: 0, gear: 0, gearAt: -1e9, cyc: 0, taps: 0, recent: [], timeMs: null, finishAt: null, cp: null };
}

function advanceTo(s: SprintState, to: number, out: SprintEvent[]): void {
  const cp = s.cp;
  if (cp && s.t < cp.t && to >= cp.t) {
    s.cp = null;
    advanceTo(s, cp.t, out);
    s.dist = Math.max(s.dist, cp.dist);
    s.v = cp.v;
    s.gear = gearFor(s.v, 0);
    s.cyc = Math.max(s.cyc, (cp.t / 1000) * 1.2);
  }
  const dt = to - s.t;
  if (dt <= 0) return;
  const v0 = s.v;
  const sec = dt / 1000;
  const over = s.timeMs !== null; // past the line: the runner pulls up inside the overrun
  // v' = -(DRAG_LIN v + DRAG_SQ v^2): solved, so the result does not depend on how the time is cut into steps
  const e = Math.exp(-DRAG_LIN * sec);
  const k = (DRAG_SQ * v0 * (1 - e)) / DRAG_LIN;
  const gain = v0 > 0 ? Math.log(1 + k) / DRAG_SQ : 0;
  if (s.timeMs === null && s.dist < TRACK_M && s.dist + gain >= TRACK_M) {
    const need = Math.exp(DRAG_SQ * (TRACK_M - s.dist)) - 1; // = DRAG_SQ * v0 * (1 - e(x)) / DRAG_LIN
    const x = -Math.log(Math.max(1e-9, 1 - (need * DRAG_LIN) / (DRAG_SQ * v0))) / DRAG_LIN;
    s.finishAt = s.t + x * 1000;
    s.timeMs = Math.max(1, Math.round(s.finishAt));
    out.push({ kind: 'finish', ms: s.timeMs });
  }
  const v1 = (v0 > 0 ? (v0 * e) / (1 + k) : 0) * (over ? Math.exp(-PULL_UP * sec) : 1);
  const before = Math.floor(s.cyc * 2);
  s.cyc += (sec * strideRate((v0 + v1) / 2)) / 2;
  s.dist += gain;
  s.v = v1 < 0.05 ? 0 : v1;
  s.t = to;
  s.gear = gearFor(s.v, s.gear);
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
  s.v = Math.min(TOP_SPEED, s.v + KICK * (1 + KICK_BOOST * Math.max(0, 1 - s.v / TOP_SPEED)));
  s.taps++;
  out.push({ kind: 'stride' });
  const g = gearFor(s.v, s.gear);
  if (g > s.gear) {
    s.gearAt = at;
    out.push({ kind: 'gear', gear: g });
  }
  s.gear = g;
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
  gear: number;        // 0 to 4: the stride and the lean
}

// The run cycle's own time for a cycle count: a pure function of the ground covered.
export const cycleTime = (cyc: number): number => cyc * CYCLE_MS;

export function runnerView(s: SprintState): RunnerView {
  const gear = s.gear;
  if (s.timeMs !== null) {
    const since = Math.max(0, s.t - (s.finishAt ?? s.t));
    if (since < DIP_MS) return { dist: s.dist, pose: POSE.dip, animT: since, gear: 0 };
    return { dist: s.dist, pose: s.v > 0.5 ? POSE.run : POSE.cheer, animT: s.v > 0.5 ? cycleTime(s.cyc) : since, gear };
  }
  if (s.taps === 0) return { dist: s.dist, pose: POSE.start, animT: s.t, gear: 0 };  // springs up at go
  return { dist: s.dist, pose: s.v > 0.8 ? POSE.run : POSE.idle, animT: cycleTime(s.cyc), gear };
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
