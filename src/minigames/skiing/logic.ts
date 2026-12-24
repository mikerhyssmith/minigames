// Slalom rules: pure, seeded, no DOM and no kit. Units are the course's own (u along and across the slope), fixed
// 1/60 s steps from game time, so every phone and the stage see the same gates and a skier who taps at the same
// moments gets the same time on every phone.
//
// One input: a tap swaps the carve. The skier is always carving, at a fixed angle to the fall line (sideways speed =
// CARVE x forward speed), so the path on the snow is the same at any speed and only the time to draw it changes: the
// faster the hill, the quicker the rhythm and the more a late tap costs. The gates alternate left and right, one tap a
// gate. The hill steepens, and every clean gate adds speed (a close one more). A missed gate or the netting costs
// speed there and then; nothing is added to the time afterwards. Nothing here reads another player's message.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the course
export const START_X = 180;
export const NET_L = 20;
export const NET_R = 340;
export const GATE_TOL = 4;          // u of tolerance either side of the gap, for the skier's boots
export const FIRST_GATE_D = 170;    // the first gate is passed by the push-off itself
export const EASY_GATES = 5;        // wide gates that teach the rhythm, the same on every seed but for the side
export const GATES = 44;
export const FINAL_GATE = GATES - 7; // FINAL GATES: the leader reaching this gate (the last eight)
export const RUN_OUT = 150;         // u from the last gate to the finish line

export interface Gate {
  n: number;      // 1-based
  d: number;      // distance down the course
  cx: number;     // centre of the gap
  gap: number;
  side: 1 | -1;   // which side of the centre line it sits on (+1: right)
}

// The shapes a course is made of: each gate is [u below the one before, u off the centre line].
export type SectionName = 'rhythm' | 'double' | 'traverse' | 'tight';
export const SECTIONS: Record<SectionName, ReadonlyArray<readonly [number, number]>> = {
  rhythm: [[270, 66], [270, 66], [270, 66], [270, 66]],
  double: [[280, 66], [210, 56], [210, 56], [290, 68]],      // two quick ones
  traverse: [[310, 82], [310, 82], [270, 68]],            // long swings right across
  tight: [[230, 60], [230, 60], [230, 60], [230, 60], [230, 60]],
};
export const GAP_EASY = 160;                 // gap of the first gates
export const GAP_FIRST = 128;                // gap after them...
export const GAP_LAST = 108;                 // ...narrowing to this at the finish

const cache = new Map<number, Gate[]>();

// The gates for a seed: EASY_GATES wide ones, then the four sections in seeded orders until there are GATES of them.
export function buildCourse(seed: number): Gate[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const rng = createRng(seed);
  const steps: Array<readonly [number, number]> = [[FIRST_GATE_D, 64], [310, 66], [300, 68], [290, 68], [290, 68]];
  let bag: SectionName[] = [];
  while (steps.length < GATES) {
    if (bag.length === 0) {
      bag = ['rhythm', 'double', 'traverse', 'tight'];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      }
    }
    steps.push(...SECTIONS[bag.pop()!]);
  }
  let side: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
  const gates: Gate[] = [];
  let d = 0;
  for (let i = 0; i < GATES; i++) {
    const [down, off] = steps[i]!;
    d += down;
    const jitter = i < EASY_GATES ? 0 : Math.round((rng.next() - 0.5) * 8);
    const gap = i < EASY_GATES ? GAP_EASY : Math.round(GAP_FIRST + ((GAP_LAST - GAP_FIRST) * (i - EASY_GATES)) / (GATES - 1 - EASY_GATES));
    gates.push({ n: i + 1, d, cx: START_X + side * (off + jitter), gap, side });
    side = (-side) as 1 | -1;
  }
  cache.set(seed, gates);
  return gates;
}

export const finishD = (gates: Gate[]): number => gates[gates.length - 1]!.d + RUN_OUT;
export const COURSE_MAX = 16000;     // no course is longer than this (the test checks)

// Is a skier crossing the gate's line at x through it? The one judge: the drawing puts the poles at cx -+ gap/2.
export const gatePassed = (x: number, g: Gate): boolean => Math.abs(x - g.cx) <= g.gap / 2 + GATE_TOL;

export const DURATION_MS = 45000;  // meta.durationMs (test/minigames/skiing.test.ts checks)
export const STEP_MS = 1000 / 60;  // the kit's fixed step (the test checks)
const DT = 1 / 60;

// ---------------------------------------------------------------- the skier
export const CARVE = 0.6;          // sideways u for every u down the hill
export const TURN_MS = 180;        // from a full carve one way to a full carve the other
export const PUSH_MS = 1000;       // the push-off at go
export const PUSH_FROM = 0.5;      // share of the hill's speed at go
export const V_START = 310;        // u/s: the hill at the top...
export const V_END = 540;          // ...and at the bottom
export const CLEAN_BOOST = 6;      // u/s more for every clean gate...
export const CLOSE_BOOST = 5;      // ...and this much more for one close to a pole
export const CLOSE_U = 20;         // "close": within this of a pole
export const BOOST_MAX = 150;
export const MISS_SLOW = 0.2;      // share of speed left at a miss...
export const RECOVER_MS = 1800;    // ...coming back evenly over this
export const MISS_KEEP = 0.4;      // share of the built-up speed a miss leaves
export const NET_DRAG = 0.6;       // share of speed while sliding along the netting
export const NET_CLEAR = 6;        // u away from the nets before they can cut again
export const STUMBLE_MS = 600;     // the wobble and the snow plume
export const DNF_BASE = 200000;    // an unfinished run scores DNF_BASE + units left
export const SCORE_MIN = 15000;    // meta.scoreRange (the test checks the rules stay inside it)
export const SCORE_MAX = DNF_BASE + COURSE_MAX;

// ---------------------------------------------------------------- the model
export type Dir = -1 | 1; // carving left, carving right

// What the model needs to run (the real state extends it; the look-aheads copy it).
export interface Core {
  step: number;
  d: number;          // down the course
  x: number;          // across the slope
  dir: Dir;           // the way the last tap sent it
  lean: number;       // -1..1: the carve right now, swinging towards dir over TURN_MS
  v: number;          // forward speed
  boost: number;      // u/s built up from clean gates
  slow: number;       // 1, or less while recovering from a miss or the netting
  next: number;       // index of the next gate to cross (gates.length: the finish is next)
  missed: number;
  streak: number;     // clean gates in a row
  onNet: boolean;
  netAt: number;      // step of the last net hit, -1e9 for none
  missAt: number;     // step of the last missed gate
  finishMs: number;   // the finish time once the line is crossed, else -1
}

export function newCore(dir: Dir = 1): Core {
  return { step: 0, d: 0, x: START_X, dir, lean: 0, v: 0, boost: 0, slow: 1, next: 0, missed: 0, streak: 0, onNet: false, netAt: -1e9, missAt: -1e9, finishMs: -1 };
}

export const copyCore = (c: Core): Core => ({ ...c });

export const tapCore = (c: Core): void => { c.dir = (-c.dir) as Dir; };

export type StepEvent =
  | { kind: 'pass'; gate: number; close: boolean }
  | { kind: 'miss'; gate: number }
  | { kind: 'net'; side: 1 | -1 }
  | { kind: 'finish'; ms: number };

const toward = (v: number, target: number, rate: number): number => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));

// The hill's own speed at distance d, on a course that ends at `end`.
export const hillSpeed = (d: number, end: number): number => V_START + (V_END - V_START) * Math.max(0, Math.min(1, d / end));

// One 1/60 s step of the skier on this course. Pushes events into `out` when given.
export function advance(c: Core, gates: Gate[], out?: StepEvent[]): void {
  c.step++;
  const t = c.step * STEP_MS;
  const end = finishD(gates);
  c.lean = toward(c.lean, c.dir, (2000 / TURN_MS) * DT);
  c.slow = Math.min(1, c.slow + ((1 - MISS_SLOW) * STEP_MS) / RECOVER_MS);
  const push = t >= PUSH_MS ? 1 : PUSH_FROM + (1 - PUSH_FROM) * (t / PUSH_MS);
  c.v = (hillSpeed(c.d, end) + c.boost) * c.slow * push * (c.onNet ? NET_DRAG : 1);
  const x0 = c.x;
  const d0 = c.d;
  c.x += c.lean * CARVE * c.v * DT;
  c.d += c.v * DT;
  // the netting
  if (c.x <= NET_L || c.x >= NET_R) {
    const side: 1 | -1 = c.x >= NET_R ? 1 : -1;
    c.x = side === 1 ? NET_R : NET_L;
    if (!c.onNet) {
      c.onNet = true;
      c.lean = 0;
      c.slow = Math.min(c.slow, MISS_SLOW);
      c.boost *= MISS_KEEP;
      c.netAt = c.step;
      out?.push({ kind: 'net', side });
    }
  } else if (c.onNet && c.x > NET_L + NET_CLEAR && c.x < NET_R - NET_CLEAR) {
    c.onNet = false;
  }
  // the gates between the last step and this one (at the sideways position where the line was crossed)
  while (c.next < gates.length && gates[c.next]!.d <= c.d) {
    const g = gates[c.next]!;
    const f = c.d > d0 ? (g.d - d0) / (c.d - d0) : 1;
    const xg = x0 + (c.x - x0) * f;
    if (!gatePassed(xg, g)) {
      c.missed++;
      c.streak = 0;
      c.boost *= MISS_KEEP;
      c.slow = MISS_SLOW;
      c.missAt = c.step;
      out?.push({ kind: 'miss', gate: g.n });
    } else {
      const close = g.gap / 2 + GATE_TOL - Math.abs(xg - g.cx) <= CLOSE_U;
      c.streak++;
      c.boost = Math.min(BOOST_MAX, c.boost + CLEAN_BOOST + (close ? CLOSE_BOOST : 0));
      out?.push({ kind: 'pass', gate: g.n, close });
    }
    c.next++;
  }
  if (c.finishMs < 0 && c.d >= end) {
    const f = (end - d0) / Math.max(1e-9, c.d - d0);
    c.finishMs = Math.round((c.step - 1 + f) * STEP_MS);
    out?.push({ kind: 'finish', ms: c.finishMs });
  }
}

export const dnfScore = (c: Core, gates: Gate[]): number => DNF_BASE + Math.round(Math.max(0, finishD(gates) - c.d));

// ---------------------------------------------------------------- state
export interface Label {
  text: string;
  at: number;   // game time, ms
}

export interface TrackPoint {
  t: number;    // game time ms
  x: number;
  d: number;
}

export interface SkiState extends Core {
  seed: number;
  gates: Gate[];
  end: number;              // the finish line
  t: number;                // game time of the last step, ms
  finished: boolean;        // the run is over (the line, or time-up)
  crossed: boolean;         // the line was crossed
  score: number | null;
  finishedAt: number;       // game time, ms
  taps: number;
  turnAt: number;           // game time of the last tap, ms
  missedGates: number[];    // 1-based, in order
  labels: Label[];          // at most one: FINISHED
  flashes: Flash[];         // the last gates' verdicts
  trail: TrackPoint[];      // the last TRAIL_MS
}

export interface Flash {
  gate: number;
  ok: boolean;
  at: number;               // game time, ms
  x: number;                // where the skier crossed
}
export const FLASH_MS = 600;
export const TRAIL_MS = 1600;

export function createState(seed: number): SkiState {
  const gates = buildCourse(seed);
  return {
    ...newCore(gates[0]!.side), seed, gates, end: finishD(gates), t: 0, finished: false, crossed: false,
    score: null, finishedAt: 0, taps: 0, turnAt: -1e9, missedGates: [], labels: [], flashes: [], trail: [],
  };
}

// The one input: a finger going down anywhere.
export function tap(s: SkiState): boolean {
  if (s.finished) return false;
  tapCore(s);
  s.taps++;
  s.turnAt = s.t;
  return true;
}

export type SkiEvent =
  | { kind: 'pass'; gate: number; close: boolean }
  | { kind: 'miss'; gate: number }
  | { kind: 'net'; side: 1 | -1 }
  | { kind: 'finish'; ms: number; score: number }
  | { kind: 'timeup'; score: number };

// Advances one step (call tap first). Returns what happened.
export function step(s: SkiState): SkiEvent[] {
  const events: SkiEvent[] = [];
  if (s.finished) return events;
  const raw: StepEvent[] = [];
  advance(s, s.gates, raw);
  s.t = s.step * STEP_MS;
  s.trail.push({ t: s.t, x: s.x, d: s.d });
  while (s.trail.length > 0 && s.t - s.trail[0]!.t > TRAIL_MS) s.trail.shift();
  for (const e of raw) {
    if (e.kind === 'pass' || e.kind === 'miss') {
      if (e.kind === 'miss') s.missedGates.push(e.gate);
      s.flashes.push({ gate: e.gate, ok: e.kind === 'pass', at: s.t, x: s.x });
      events.push(e);
    } else if (e.kind === 'net') {
      events.push(e);
    } else {
      s.crossed = true;
      s.finished = true;
      s.score = s.finishMs;
      s.finishedAt = s.t;
      s.labels = [{ text: 'FINISHED', at: s.t }];
      events.push({ kind: 'finish', ms: e.ms, score: s.score });
    }
  }
  s.flashes = s.flashes.filter((f) => s.t - f.at <= FLASH_MS);
  if (!s.finished && s.t >= DURATION_MS - 1e-6) {
    s.finished = true;
    s.score = dnfScore(s, s.gates);
    s.finishedAt = s.t;
    events.push({ kind: 'timeup', score: s.score });
  }
  return events;
}

// A phone that reloaded after its run was over: its own result came back in the replay.
export function applyOwnResult(s: SkiState, score: number): void {
  if (s.finished) return;
  s.finished = true;
  s.score = Math.round(score);
  s.finishedAt = s.t;
  if (score >= DNF_BASE) {
    s.d = Math.max(0, s.end - (score - DNF_BASE));
  } else {
    s.crossed = true;
    s.d = s.end;
  }
}

// ---------------------------------------------------------------- the run, told every 2 s (a reload rebuilds from it)
// ['p', t, d, x, carve, boost, missed] in whole units (carve: the way the last tap sent it): with no taps on the channel,
// this and the replayed ['x', gate] are all a phone that reloads has of its own run; it carries on from the newest one.
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 2000;
export interface Progress { t: number; d: number; x: number; dir: Dir; boost: number; missed: number }
export const progressMessage = (s: Core & { t: number }): unknown[] => [
  PROGRESS_TAG, Math.round(s.t), Math.round(s.d), Math.round(s.x), s.dir, Math.round(s.boost), s.missed,
];
export function parseProgress(data: unknown): Progress | null {
  if (!Array.isArray(data) || data[0] !== PROGRESS_TAG || data.length !== 7) return null;
  const [t, d, x, dir, boost, missed] = data.slice(1) as unknown[];
  for (const n of [t, d, x, dir, boost, missed]) if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const p = { t: t as number, d: d as number, x: x as number, dir: dir as Dir, boost: boost as number, missed: missed as number };
  if (p.t < 0 || p.t > DURATION_MS || p.d < 0 || p.d > COURSE_MAX || p.x < 0 || p.x > 360 || (p.dir !== 1 && p.dir !== -1) || p.boost < 0 || p.boost > BOOST_MAX || p.missed < 0 || p.missed > GATES || !Number.isInteger(p.missed)) return null;
  return p;
}

// Puts a fresh state where the player was when it last said so: gates already crossed counted by distance, the misses it
// had told the channel (`missedGates`, the replayed ['x', gate]) kept.
export function restoreFrom(s: SkiState, p: Progress, missedGates: Iterable<number>): void {
  s.step = Math.round(p.t / STEP_MS);
  s.t = s.step * STEP_MS;
  s.d = p.d;
  s.x = p.x;
  s.dir = p.dir;
  s.lean = p.dir;
  s.boost = p.boost;
  s.slow = 1;
  s.next = s.gates.filter((g) => g.d <= p.d).length;
  s.missed = p.missed;
  s.missedGates = Array.from(new Set(missedGates)).filter((n) => n <= s.next).sort((a, b) => a - b).slice(0, p.missed);
  s.streak = s.next - Math.max(0, ...s.missedGates);
  s.onNet = false;
  s.netAt = -1e9;
  s.missAt = -1e9;
  s.turnAt = -1e9;
  s.trail = [];
  s.labels = [];
  s.flashes = [];
}

// Runs a state forward with no taps to game time `toMs` (a reload catching up); the events on the way.
export function catchUp(s: SkiState, toMs: number): SkiEvent[] {
  const out: SkiEvent[] = [];
  while (!s.finished && s.step * STEP_MS < toMs - 1e-6) out.push(...step(s));
  return out;
}

// ---------------------------------------------------------------- pose codes on the wire
// ['g', x, d, code]: x in arena units, d the distance down the course in whole units.
export const POSE_CARVE_R = 2;
export const POSE_CARVE_L = 3;
export const POSE_PUSH = 4;
export const POSE_FALL = 5;
export const POSE_DONE = 6;
export type SkiAnim = 'skiLeanLeft' | 'skiPushOff' | 'fall' | 'cheer';

export const stumbling = (c: Core): boolean => (c.step - Math.max(c.netAt, c.missAt)) * STEP_MS < STUMBLE_MS;

export function poseCode(s: SkiState): number {
  if (s.crossed) return POSE_DONE;
  if ((s.step - s.netAt) * STEP_MS < STUMBLE_MS) return POSE_FALL;
  if (s.taps === 0 && s.step * STEP_MS < PUSH_MS / 2) return POSE_PUSH;
  return s.dir > 0 ? POSE_CARVE_R : POSE_CARVE_L;
}

// What a rival's code means for drawing: the animation and the way it faces.
export function poseView(code: number | undefined, last: 'left' | 'right' = 'right'): { anim: SkiAnim; facing: 'left' | 'right' } {
  switch (code) {
    case POSE_CARVE_R: return { anim: 'skiLeanLeft', facing: 'right' };
    case POSE_CARVE_L: return { anim: 'skiLeanLeft', facing: 'left' };
    case POSE_FALL: return { anim: 'fall', facing: last };
    case POSE_DONE: return { anim: 'cheer', facing: last };
    default: return { anim: 'skiPushOff', facing: last };
  }
}

// ---------------------------------------------------------------- results on the channel
// ['f', score] at the line, and at time-up (if unfinished) the did-not-finish score: every player has a result.
// ['x', gate] on a missed gate, for the stage's puff of snow.
export const RESULT_TAG = 'f';
export const MISS_TAG = 'x';
export const resultMessage = (score: number): unknown[] => [RESULT_TAG, Math.round(score)];
export const missMessage = (gate: number): unknown[] => [MISS_TAG, gate];

export function parseResult(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const v = data[1];
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
}
export function parseMiss(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== MISS_TAG) return null;
  const v = data[1];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= GATES ? v : null;
}

export const resultText = (score: number): string => (score >= DNF_BASE ? 'DNF' : (score / 1000).toFixed(2));

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const score = parseResult(m.data);
    if (score === null) return undefined;
    if (prev) return undefined; // the first result stands
    return { score, text: resultText(score), done: true };
  },
};

// ---------------------------------------------------------------- the race order while it runs
// Like with like: a skier still on the course is shown as the finish time they are on for, projected from where they
// are (the rest of the course at PROJECT_SPEED, plus 2 s for every gate they missed), against finish times. Nobody
// whose distance is not known is projected: they show `--` and rank last.
export const PROJECT_SPEED = 500; // u/s
export function projectMs(nowMs: number, d: number, end: number): number | null {
  if (!(nowMs > 0) || !(d > 0)) return null;
  return Math.round(nowMs + ((end - Math.min(end, d)) / PROJECT_SPEED) * 1000);
}

// Scores within `within` ms of the first of their group are one tie: each takes the group's first score (the lowest), so
// the strip and the chips read them as equal. Rows keep their order; nobody without a score changes.
export function snapTies<T extends { score: number | null }>(rows: T[], within: number): T[] {
  const order = rows.map((r, i) => ({ i, s: r.score })).filter((x): x is { i: number; s: number } => x.s !== null).sort((a, b) => a.s - b.s || a.i - b.i);
  const snapped = new Map<number, number>();
  let first = 0;
  order.forEach((x, k) => {
    if (k === 0 || x.s - first > within) first = x.s;
    snapped.set(x.i, first);
  });
  return rows.map((r, i) => (snapped.has(i) ? { ...r, score: snapped.get(i)! } : r));
}

// The stage's clock box: the run clock while anybody is still skiing, and `WINNER` with the best final only once every
// skier is in (never the first or last to finish while the others are out there). All did-not-finish: the clock stays.
export function clockBox(scores: ReadonlyArray<number | null>, nowMs: number): { label: 'TIME' | 'WINNER'; ms: number } {
  const allIn = scores.length > 0 && scores.every((x) => x !== null);
  const best = allIn ? Math.min(...(scores as number[])) : null;
  return best !== null && best < DNF_BASE ? { label: 'WINNER', ms: best } : { label: 'TIME', ms: Math.max(0, nowMs) };
}

// The stage board's score text, row by row (in the order the rows are given): the first row at the best score shows the
// time, every other row its gap to it, whatever its place (a tie reads +0.00); a projection to a tenth, a result to a
// hundredth; a did-not-finish says DNF; nobody known shows nothing.
export function boardText(rows: ReadonlyArray<{ score: number | null; done: boolean }>): string[] {
  const finishers = rows.filter((r) => r.score !== null && r.score < DNF_BASE);
  const pool = finishers.length > 0 ? finishers : rows.filter((r) => r.score !== null);
  const best = pool.length > 0 ? Math.min(...pool.map((r) => r.score!)) : 0;
  const leader = rows.findIndex((r) => r.score !== null && r.score === best);
  return rows.map((r, i) => {
    if (r.score === null) return '';
    if (r.done && r.score >= DNF_BASE) return 'DNF';
    const dp = 2;
    return i === leader ? (r.score / 1000).toFixed(dp) : `+${(Math.max(0, r.score - best) / 1000).toFixed(dp)}`;
  });
}

export function gapText(diffMs: number): string {
  return `${(Math.abs(diffMs) / 1000).toFixed(2)}s`;
}

// ---------------------------------------------------------------- players (the skill test, the e2e player)
// All of them play the real model and can only tap. A player is asked once a step and says whether it taps now.
export type Player = (c: Core, gates: Gate[]) => boolean;

// Where a skier would cross the line of gate `idx` if it tapped once, `wait` steps from now, and not again.
export function crossingAfter(c: Core, gates: Gate[], idx: number, wait: number): number {
  const sim = copyCore(c);
  const g = gates[idx]!;
  for (let i = 0; i < 240; i++) {
    if (i === wait) tapCore(sim);
    const d0 = sim.d;
    const x0 = sim.x;
    advance(sim, gates);
    if (sim.d >= g.d) {
      const f = sim.d > d0 ? (g.d - d0) / (sim.d - d0) : 1;
      return x0 + (sim.x - x0) * f;
    }
  }
  return sim.x;
}

export interface HumanOpts {
  sdMs: number;          // scatter of the tap about the moment meant
  lookMs: number;        // the tap is decided this long before it lands, and cannot be changed
  inner: number;         // u it aims inside the gate's centre, towards the middle of the slope (0: the centre)
}
const TOO_LATE_U = 90;
export const GOOD: HumanOpts = { sdMs: 40, lookMs: 250, inner: 0 };
export const CLUMSY: HumanOpts = { sdMs: 130, lookMs: 250, inner: 0 };
export const EXPERT: HumanOpts = { sdMs: 10, lookMs: 250, inner: 36 };

// A person: looks at the next gate on the other side, sees when to tap to cross it where they mean to, and has a
// finger that lands sdMs either side of that moment. Everything it wants is lookMs ahead: once committed it taps.
export function humanPlayer(seed: number, o: HumanOpts): Player {
  const rng = createRng((seed * 7919 + 13) >>> 0);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const look = Math.round(o.lookMs / STEP_MS);
  let at = -1;  // the step the committed tap lands on
  return (c, gates) => {
    if (at < 0) {
      let m = c.next;
      // (a gate it is all but on is past doing anything about)
      while (m < gates.length && (gates[m]!.side === c.dir || gates[m]!.d - c.d < TOO_LATE_U)) m++;
      if (m >= gates.length) return false;
      const g = gates[m]!;
      const aim = (g.cx - g.side * o.inner) * c.dir;
      // the earliest wait from which the skier still carries on as far as the aim (later tap: further this way)
      let wait = -1;
      if (c.onNet && (c.x - START_X) * c.dir > 0) wait = look; // off the netting first
      else if (crossingAfter(c, gates, m, look) * c.dir >= aim) {
        let lo = 0;
        let hi = look;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (crossingAfter(c, gates, m, mid) * c.dir >= aim) hi = mid;
          else lo = mid + 1;
        }
        wait = lo;
      }
      if (wait >= 0) at = c.step + Math.max(0, wait + Math.round((o.sdMs * gauss()) / STEP_MS));
    }
    if (at >= 0 && c.step >= at) {
      at = -1;
      return true;
    }
    return false;
  };
}

export const idlePlayer: Player = () => false;
// taps every `periodMs` from `firstMs`, looking at nothing
export const metronome = (periodMs: number, firstMs = periodMs): Player => {
  let n = 0;
  return (c) => {
    if (c.step * STEP_MS < firstMs + n * periodMs) return false;
    n++;
    return true;
  };
};

// A whole run of a player (no rendering): returns the finished state.
export function runPlayer(seed: number, player: Player): SkiState {
  const s = createState(seed);
  for (let i = 0; i < 2800 && !s.finished; i++) {
    if (player(s, s.gates)) tap(s);
    step(s);
  }
  return s;
}
