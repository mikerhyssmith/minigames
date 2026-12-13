// Bike Race, the rules: one winding road seen from above, the same for everyone (from the seed), and a rider with one
// input: hold to pedal, let go to ease off. The rider follows the road by himself. In a bend there is a comfortable speed
// (bend sharpness decides it); above it he drifts towards the outside edge in proportion to how far over he is, and
// below it he holds the middle. Reach the outside edge and he hits the bales: a 1.0 s tumble, then back on the road at a
// walking pace. The score is the finish time in ms (lower wins). No I/O, no DOM: the phone, the stage, the bots and the
// tests all run this.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;         // the kit's fixed step (the test checks)
export const DURATION_MS = 40000;
export const V_MAX = 140;                 // px/s flat out (one px of road is one art px on the phone)
export const ACCEL = 117;                 // px/s^2 while held: rest to top speed in 1.2 s
export const DRAG = 117;                  // px/s^2 when let go: half the speed gone in 0.6 s
export const WALK = 12;                   // px/s: the speed back on the road after a crash
export const CRASH_MS = 1000;
export const ROAD_HALF = 30;              // half the road width, px
export const EDGE = 26;                   // the rider's offset from the middle at which he reaches the bales
export const WIDE_PX = 3;                 // from this far out the drift is plainly visible (tyre marks, lean)
const DRIFT_K = 60;                       // px of drift aimed at per unit of "how far over the comfortable speed"
const DRIFT_TAU = 0.25;                   // s: how quickly the rider goes where the drift aims
const DRIFT_SLEW = 55;                    // px/s: the most he can slide sideways, so a crash is always seen coming
const LAT_ACCEL = 32;                     // comfortable speed in a bend of curvature k is sqrt(LAT_ACCEL / k)
const DT = 1 / 60;

// ---------------------------------------------------------------- the road
export interface Track {
  len: number;          // the race, px of road from the line to the line
  kappa: Float32Array;  // signed bend (heading change per px, + is to the right), one entry per px, past the end too
  heading: Float32Array;// radians from straight up the screen
  x: Float32Array;      // the middle of the road, px sideways from where it starts
  vs: Float32Array;     // the comfortable speed there, px/s (more than V_MAX on a gentle curve or straight)
  sharp: Array<{ at: number; dir: 1 | -1 }>; // the middle of each sharp bend, for its chevron board
}

const PAD = 400; // road tabulated this far past the line (a straight run-out)
const smooth = (u: number): number => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };

type Kind = 'sharp' | 'medium' | 'gentle' | 'sbend';

export function buildTrack(seed: number): Track {
  const rng = createRng((Math.imul(seed, 2654435761) + 11) >>> 0).next;
  const between = (a: number, b: number): number => a + rng() * (b - a);
  const pool: Kind[] = ['sharp', 'sharp', 'sharp', 'sharp', 'sharp', 'sharp', 'medium', 'medium', 'medium', 'gentle', 'gentle', 'sbend'];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  // a segment is [from, to, peak curvature]; a bend swells in and out so the road never kinks
  const segs: Array<{ a: number; b: number; k: number }> = [];
  const sharp: Array<{ at: number; dir: 1 | -1 }> = [];
  let at = Math.round(between(90, 120)); // the run-in from the line
  let theta = 0;
  const bend = (len: number, peak: number, want: 1 | -1): 1 | -1 => {
    let dir = Math.abs(theta) > 0.15 ? (theta > 0 ? -1 : 1) : want;
    if (Math.abs(theta + dir * peak * len * 0.78) > 0.8) dir = dir === 1 ? -1 : 1;
    segs.push({ a: at, b: at + len, k: dir * peak });
    theta += dir * peak * len * 0.78;
    at += len;
    return dir as 1 | -1;
  };
  for (const kind of pool) {
    const want: 1 | -1 = rng() < 0.5 ? -1 : 1;
    if (kind === 'sharp') {
      const len = Math.round(between(90, 110));
      const dir = bend(len, between(0.0080, 0.0095), want);
      sharp.push({ at: at - len / 2, dir });
    } else if (kind === 'medium') bend(Math.round(between(100, 130)), between(0.0042, 0.0050), want);
    else if (kind === 'gentle') bend(Math.round(between(140, 200)), between(0.0012, 0.0016), want);
    else {
      const d1 = bend(Math.round(between(75, 90)), between(0.0044, 0.0052), want);
      bend(Math.round(between(75, 90)), between(0.0044, 0.0052), d1 === 1 ? -1 : 1);
    }
    at += Math.round(between(35, 65)); // road between features
  }
  const len = at + Math.round(between(50, 70)); // the finish
  const n = len + PAD;
  const kappa = new Float32Array(n);
  for (const s of segs) {
    for (let d = s.a; d < s.b; d++) {
      const u = (d - s.a + 0.5) / (s.b - s.a);
      kappa[d] = s.k * smooth(Math.min(u, 1 - u) / 0.3);
    }
  }
  const heading = new Float32Array(n);
  const x = new Float32Array(n);
  const vs = new Float32Array(n);
  for (let d = 0; d < n; d++) {
    if (d > 0) {
      heading[d] = heading[d - 1]! + kappa[d - 1]!;
      x[d] = x[d - 1]! + Math.tan(heading[d - 1]!);
    }
    vs[d] = Math.min(400, Math.sqrt(LAT_ACCEL / Math.max(1e-9, Math.abs(kappa[d]!))));
  }
  return { len, kappa, heading, x, vs, sharp };
}

const at1 = (a: Float32Array, d: number): number => a[Math.min(a.length - 1, Math.max(0, Math.floor(d)))]!;
export const kappaAt = (t: Track, d: number): number => at1(t.kappa, d);
export const headingAt = (t: Track, d: number): number => at1(t.heading, d);
export const vsAt = (t: Track, d: number): number => at1(t.vs, d);
export function roadX(t: Track, d: number): number {
  const i = Math.min(t.x.length - 2, Math.max(0, Math.floor(d)));
  return t.x[i]! + (t.x[i + 1]! - t.x[i]!) * Math.min(1, Math.max(0, d - i));
}

// ---------------------------------------------------------------- the rider
export interface CyclingState {
  track: Track;
  t: number;          // game ms, a whole number of steps
  dist: number;       // px ridden since the start line
  v: number;          // px/s
  lat: number;        // px off the middle of the road, + is to the right; the outside of a bend is where he drifts
  holding: boolean;
  everPressed: boolean;
  crashLeft: number;  // ms of tumble still to run, 0 when riding
  crashSide: number;  // -1 left bales, +1 right bales (the way he went off)
  crashes: number;
  wideMs: number;     // how long he has been plainly wide (|lat| >= WIDE_PX) without a break
  lastCrashWideMs: number; // wideMs at the last crash: how long the warning lasted
  marks: Array<{ d: number; lat: number }>; // tyre marks laid while wide
  finished: boolean;
  score: number | null;
}

export function createState(seed: number): CyclingState {
  return {
    track: buildTrack(seed), t: 0, dist: 0, v: 0, lat: 0, holding: false, everPressed: false, crashLeft: 0, crashSide: 0, crashes: 0,
    wideMs: 0, lastCrashWideMs: 0, marks: [], finished: false, score: null,
  };
}

export function setHolding(s: CyclingState, down: boolean): void {
  s.holding = down;
  if (down) s.everPressed = true;
}

export type CyclingEvent = { kind: 'crash' } | { kind: 'finish'; ms: number } | { kind: 'timeup'; score: number };

export const progressOf = (s: CyclingState): number => Math.min(1, s.dist / s.track.len);

// One 1/60 s step.
export function step(s: CyclingState): CyclingEvent[] {
  if (s.finished) return [];
  s.t += STEP_MS;
  if (s.t > DURATION_MS) {
    s.finished = true;
    s.score = dnfScore(progressOf(s));
    return [{ kind: 'timeup', score: s.score }];
  }
  if (s.crashLeft > 0) {
    s.crashLeft -= STEP_MS;
    if (s.crashLeft <= 1e-6) {
      s.crashLeft = 0;
      s.v = WALK;
      s.lat = 0;
      s.wideMs = 0;
    }
    return [];
  }
  s.v = Math.max(0, Math.min(V_MAX, s.v + (s.holding ? ACCEL : -DRAG) * DT));
  const before = s.dist;
  s.dist += s.v * DT;
  if (s.dist >= s.track.len) {
    s.finished = true;
    s.score = Math.round(s.t - STEP_MS + (STEP_MS * (s.track.len - before)) / (s.v * DT));
    s.dist = s.track.len;
    return [{ kind: 'finish', ms: s.score }];
  }
  // the bend: over the comfortable speed he aims for the outside, in proportion; at or under it, the middle
  const k = kappaAt(s.track, s.dist);
  const over = Math.max(0, s.v / vsAt(s.track, s.dist) - 1);
  const aim = k === 0 ? 0 : -Math.sign(k) * DRIFT_K * over;
  s.lat += Math.max(-DRIFT_SLEW * DT, Math.min(DRIFT_SLEW * DT, ((aim - s.lat) / DRIFT_TAU) * DT));
  if (Math.abs(s.lat) >= WIDE_PX) {
    s.wideMs += STEP_MS;
    const last = s.marks[s.marks.length - 1];
    if (!last || s.dist - last.d >= 3) {
      s.marks.push({ d: s.dist, lat: s.lat });
      if (s.marks.length > 60) s.marks.shift();
    }
  } else s.wideMs = 0;
  if (Math.abs(s.lat) >= EDGE) {
    s.crashSide = Math.sign(s.lat);
    s.lat = s.crashSide * EDGE;
    s.v = 0;
    s.crashLeft = CRASH_MS;
    s.crashes++;
    s.lastCrashWideMs = s.wideMs;
    return [{ kind: 'crash' }];
  }
  return [];
}

// ---------------------------------------------------------------- scores
// A finisher's score is their time (at most DURATION_MS). A rider short of the line when the round ends gets a score
// above 44 000, the less road still to ride the lower, so the order of the unfinished is the order on the road.
export const DNF_BASE = 44001;
export const DNF_SPAN = 15000;
export const SCORE_MIN = 18000;
export const SCORE_MAX = DNF_BASE + DNF_SPAN;
export const dnfScore = (progress: number): number => DNF_BASE + Math.round((1 - Math.min(1, Math.max(0, progress))) * DNF_SPAN);
export const timeText = (ms: number): string => (ms > 44000 ? 'DNF' : `${(ms / 1000).toFixed(2)}s`);

// A rider on the road for the strip and the board: ranked by distance below every finisher (a score a million
// far up, so a gap between two of them is never read as seconds), text the percentage ridden. Distance counts in
// whole percent, so riders level on the road are level on the board.
export const RUNNING_BASE = 1e9;
export function riderRow(result: PlayerResult | null | undefined, progress: number): { score: number; text: string; tentative: boolean } {
  if (result) return { score: result.score, text: result.text, tentative: false };
  const pct = Math.min(99, Math.max(0, Math.round(progress * 100)));
  return { score: RUNNING_BASE + (100 - pct) * 1e5, text: `${pct}%`, tentative: true };
}
export const gapText = (d: number): string => (d < 40000 ? (d / 1000).toFixed(2) + 's' : d < 1e8 ? `${Math.round(d / 1e5)}%` : 'FAR');

// ---------------------------------------------------------------- the channel
export const RESULT_TAG = 'f';
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 1000;
export const resultMessage = (score: number): unknown[] => [RESULT_TAG, Math.round(score)];

export function parseResult(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const ms = data[1];
  return typeof ms === 'number' && Number.isFinite(ms) ? Math.round(ms) : null;
}

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev, m: GameMessage): PlayerResult | undefined {
    const score = parseResult(m.data);
    if (score === null || prev) return prev; // the first result stands
    return { score, text: timeText(score), done: true };
  },
};

// The rider's own state once a second, reliable, so a phone that reloads picks up where it was.
export interface Progress { t: number; dist: number; v: number; lat: number; crashLeft: number; crashSide: number; crashes: number }
export const progressMessage = (s: CyclingState): unknown[] => [
  PROGRESS_TAG, Math.round(s.t), Math.round(s.dist * 10), Math.round(s.v), Math.round(s.lat * 10), Math.round(s.crashLeft), s.crashSide, s.crashes,
];
export function parseProgress(d: unknown): Progress | null {
  if (!Array.isArray(d) || d[0] !== PROGRESS_TAG || d.length < 8 || !d.slice(1, 8).every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
  return { t: d[1] as number, dist: (d[2] as number) / 10, v: d[3] as number, lat: (d[4] as number) / 10, crashLeft: d[5] as number, crashSide: d[6] as number, crashes: d[7] as number };
}
export function restoreFrom(s: CyclingState, p: Progress): void {
  s.dist = Math.min(p.dist, s.track.len - 1);
  s.v = p.v;
  s.lat = p.lat;
  s.crashLeft = p.crashLeft;
  s.crashSide = p.crashSide;
  s.crashes = p.crashes;
  s.everPressed = true;
}

// The ghost message carries the lateral offset (x) and the fraction of the race in thousandths (y), plus a pose code, so
// riders are drawn at the same place on the road on every phone and the stage.
export const POSE_RIDE = 0;
export const POSE_CRASH = 1;
export const poseCode = (s: CyclingState): number => (s.crashLeft > 0 ? POSE_CRASH : POSE_RIDE);
export const ghostY = (s: CyclingState): number => Math.round((s.dist / s.track.len) * 1000);

// A reference rider for the tests, the e2e and tuning: holds only if, after this step's push, it could still brake in time
// for every stretch of the next 320 px down to `margin` of the comfortable speed there (plus `lead` px to spare).
export function carefulHold(s: CyclingState, margin = 0.97, lead = 0): boolean {
  const v = Math.min(V_MAX, s.v + ACCEL * DT);
  for (let ahead = 0; ahead < 320; ahead += 2) {
    const limit = vsAt(s.track, s.dist + ahead) * margin;
    if (v <= limit) continue;
    if (ahead === 0 || (v * v - limit * limit) / (2 * DRAG) + lead + v * DT > ahead) return false;
  }
  return true;
}
