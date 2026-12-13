// Slalom rules: pure, seeded, no DOM and no kit. Units are the course's own (u along and across the slope), fixed
// 1/60 s steps from game time, so every phone and the stage see the same gates and a skier who presses at the same
// moments gets the same time on every phone.
//
// One run: a 1 s push-off, 36 gates 240 to 460 u apart (340 u on average), a finish line. Every clean gate in a row adds STREAK_BOOST u/s to the
// skier's speed (up to STREAK_MAX gates); a missed gate drops it back to the base speed. Hold the left or right half to carve (the skier's
// sideways speed leans towards +-240 u/s and slows it down), let go to tuck (sideways speed bleeds off, the skier
// speeds up). A gate is missed when the skier's centre crosses its line outside the gap: +2 s. The nets at the edges
// stop the sideways motion and cost 40% of the speed. Nothing here reads another player's message.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the course
export const GATES = 36;
export const GATE_SPACING = 340;                          // the mean gap down the slope (from gate 5 it varies)
export const GAP_UNITS: number[][] = [[240, 460], [340], [320]]; // a double-gate block: these units in a seeded order, 1360 u (4 x 340); the short gap is followed by the long one
export const GAP_UNITS_EASY: number[][] = [[310, 350], [335], [335]]; // the other blocks: 1330 u, no double gate
export const GAP_BLOCK_LEN = 4;
export const SHORT_GAP = 240;                             // the shortest gap: the gate after it stays near the one before
export const SHORT_SHIFT = 10;                            // u of sideways change allowed after the shortest gap
export const LONG_GAP = 460;                              // the longest gap
export const AFTER_LONG_OFFSET = 40;                      // the largest offset of the gate after a long gap (the skier is fast there)
export const TEACH_SPACING = [360, 360, 360, 370];         // the gaps into gates 5 to 8: room for the first turns (+90 u, paid back by the 3 easy blocks)
export const VARY_FROM = 9;                               // the gaps and widths vary from this gate
export const FIRST_GATE_D = 600;                          // the first gate is this far below the start
export const FINISH_D = FIRST_GATE_D + GATE_SPACING * (GATES - 1) + 100; // 12 600
export const START_X = 180;
export const NET_L = 20;
export const NET_R = 340;
export const WIDE_GAP = 140;       // wide (gates 1 to 4 are also fixed and gently offset: T3, not seeded)
export const NORMAL_GAP = 116;
export const NARROW_GAP = 96;
export const NARROW_GATES = 4;     // of gates 9 to 36: 4 narrow, 16 wide, 8 normal
export const WIDE_COUNT = 16;
export const FIXED_GATES = 4;
export const WIDE_GATES = 8;       // gates 1 to 8 have the wide gap
export const TEACH_GATES = 8;      // gates 5 to 8 are the teaching turns: wide, but offset TEACH_MIN to TEACH_MAX, so straight misses
export const TEACH_MIN = 85;       // polish 3: at 65 to 75 u an idle skier (x 180, half-gap 70 + 4 u tolerance) still passed them
export const TEACH_MAX = 89;       // not 95: a 140 u gap at 180 + 90 u would reach the nets (340): every gate stays clear of them
export const EASY_OFFSET = 50;       // from gate 9 the offsets grow from here to OFFSET_MAX
export const SMOOTH_FROM = 26;     // from this gate the offset changes by at most SMOOTH_STEP u a gate (no jump into the last eight)
export const SMOOTH_STEP = 10;
export const GATE_TOL = 4;        // u of tolerance either side of the gap, for the skier's boots
export const FINAL_GATE = 29;      // FINAL GATES: the leader reaching this gate (the last eight)
export const OFFSET_MIN = 40;      // gate centre = 180 +- (OFFSET_MIN to OFFSET_MAX), alternating sides
export const OFFSET_MAX = 88;     // the last gates swing furthest from the centre line
const FIXED_CENTRES = [210, 140, 225, 125]; // gates 1 to 4 (offsets 30, 40, 45, 55: they alternate)

export const DURATION_MS = 45000;  // meta.durationMs (test/minigames/skiing.test.ts checks)
export const STEP_MS = 1000 / 60;  // the kit's fixed step (the test checks)
const DT = 1 / 60;

// ---------------------------------------------------------------- the skier
export const PUSH_MS = 1000;       // the push-off at go: the skier speeds up by itself
export const PUSH_ACCEL = 260;     // u/s^2 during it
export const V_MAX = 520;          // tucking adds TUCK_ACCEL up to this
export const TUCK_ACCEL = 110;
export const V_MIN = 260;          // carving subtracts CARVE_DECEL down to this
export const CARVE_DECEL = 70;
export const LAT_V = 240;          // holding pushes the sideways speed towards +-LAT_V at LAT_ACCEL...
export const LAT_ACCEL = 1200;
export const LAT_BRAKE = 900;      // ...letting go brings it to 0 at this
export const STREAK_BOOST = 24;    // u/s more for every clean gate in a row...
export const STREAK_MAX = 6;       // ...up to this many (a top speed of V_MAX + 144 u/s)
export const NET_CUT = 0.6;        // forward speed after the nets: 40% lost
export const NET_FALL_MS = 600;    // the fall pose
export const NET_CLEAR = 6;        // u away from the nets before they can cut again
export const MISS_MS = 2000;       // per missed gate
export const FACE_V = 30;          // |lateral speed| above this turns the skier to face the way it is going
export const DNF_BASE = 200000;    // an unfinished run scores DNF_BASE + units left + MISS_MS per miss
export const SCORE_MIN = 19000;    // meta.scoreRange (the test checks the rules stay inside it)
export const SCORE_MAX = DNF_BASE + FINISH_D + MISS_MS * GATES;

export interface Gate {
  n: number;      // 1-based
  d: number;      // distance down the course
  cx: number;     // centre of the gap
  gap: number;
  side: 1 | -1;   // which side of the centre line it sits on (+1: right)
}

const cache = new Map<number, Gate[]>();

// The 36 gates for a seed. Gates 1 to 4 do not depend on it. Gates 5 to 8 are wide too but offset 85 to 89 u
// (they teach the turn). From gate 9 the spacing runs in blocks of four gaps (a short and a long one together, and two medium ones, in a
// seeded order: GAP_UNITS, the same total as 4 x 340 u), the widths are a seeded mix (WIDTH_PLAN) and the
// offsets grow to 88 with a seeded jitter (at most 10 u a gate from gate 26). The slalom alternates sides from a seeded first
// side, except after the shortest gap: that gate stays on the same side within SHORT_SHIFT u (a quick double gate).
export function buildCourse(seed: number): Gate[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const rng = createRng(seed);
  const shuffle = <T>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  // the gap down the slope before each gate (index n - 1): even to gate 8, then the blocks
  const before: number[] = [0];
  for (let n = 2; n <= GATES; n++) before.push(n >= TEACH_GATES - 3 && n <= TEACH_GATES ? TEACH_SPACING[n - TEACH_GATES + 3]! : GATE_SPACING);
  for (let n = VARY_FROM; n <= GATES; n += GAP_BLOCK_LEN) {
    const units = ((n - VARY_FROM) / GAP_BLOCK_LEN) % 2 === 0 ? GAP_UNITS : GAP_UNITS_EASY;
    const blk = shuffle(units.map((u) => u)).flat();
    for (let k = 0; k < blk.length && n + k <= GATES; k++) before[n + k - 1] = blk[k]!;
  }
  // the widths: gates 1 to 8 wide; after that NARROW_GATES narrow ones, one in each stretch (never right after the shortest
  // gap), the rest WIDE_COUNT wide and the others normal, shuffled
  const widths: number[] = new Array(GATES).fill(WIDE_GAP);
  const varied = GATES - VARY_FROM + 1;
  const isNarrowOk = (n: number): boolean => before[n - 1]! > SHORT_GAP && before[n - 2]! < LONG_GAP; // never right after the shortest gap, nor the gate after a long one
  const narrow = new Set<number>();
  for (let k = 0; k < NARROW_GATES; k++) {
    const lo = VARY_FROM + Math.floor((k * varied) / NARROW_GATES);
    const hi = VARY_FROM + Math.floor(((k + 1) * varied) / NARROW_GATES) - 1;
    const ok: number[] = [];
    for (let n = lo; n <= hi; n++) if (isNarrowOk(n) && !narrow.has(n - 1)) ok.push(n);
    narrow.add(ok[Math.floor(rng.next() * ok.length)]!);
  }
  const rest = shuffle(Array.from({ length: varied - NARROW_GATES }, (_, i) => (i < WIDE_COUNT ? WIDE_GAP : NORMAL_GAP)));
  for (let n = VARY_FROM; n <= GATES; n++) widths[n - 1] = narrow.has(n) ? NARROW_GAP : rest.pop()!;
  const gates: Gate[] = [];
  let d = FIRST_GATE_D;
  for (let i = 0; i < GATES; i++) {
    const n = i + 1;
    d += i === 0 ? 0 : before[i]!;
    const cx = n <= FIXED_GATES ? FIXED_CENTRES[i]! : START_X;
    gates.push({ n, d, cx, gap: widths[i]!, side: cx > START_X ? 1 : -1 });
  }
  // offsets and sides: the teaching turns (gates 5 to 8), then growing from EASY_OFFSET to OFFSET_MAX with a seeded jitter
  const firstSide: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
  let prevOff = Math.abs(FIXED_CENTRES[FIXED_GATES - 1]! - START_X);
  let prevSide = gates[FIXED_GATES - 1]!.side;
  for (let n = FIXED_GATES + 1; n <= GATES; n++) {
    let off: number;
    if (n <= TEACH_GATES) off = TEACH_MIN + Math.round(rng.next() * (TEACH_MAX - TEACH_MIN));
    else {
      const k = (n - TEACH_GATES - 1) / (GATES - TEACH_GATES - 1); // 0..1
      const base = EASY_OFFSET + (OFFSET_MAX - EASY_OFFSET) * k;
      const jitter = (rng.next() - 0.5) * 2 * 14 * (1 - 0.5 * k);
      off = Math.round(Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, base + jitter)));
    }
    if (n > VARY_FROM && before[n - 2]! >= LONG_GAP) off = Math.max(OFFSET_MIN, Math.min(AFTER_LONG_OFFSET, off));
    if (n >= SMOOTH_FROM) off = Math.max(prevOff - SMOOTH_STEP, Math.min(prevOff + SMOOTH_STEP, off));
    const g = gates[n - 1]!;
    if (n === FIXED_GATES + 1) g.side = firstSide;
    else if (n >= VARY_FROM && before[n - 1]! <= SHORT_GAP) {
      g.side = prevSide; // the quick double gate: no big sideways change
      off = Math.max(OFFSET_MIN, Math.max(prevOff - SHORT_SHIFT, Math.min(prevOff + SHORT_SHIFT, off)));
    } else g.side = (-prevSide) as 1 | -1;
    g.cx = START_X + g.side * off;
    prevOff = off;
    prevSide = g.side;
  }
  cache.set(seed, gates);
  return gates;
}

// ---------------------------------------------------------------- the model
export type Hold = -1 | 0 | 1; // carving left, tucking, carving right

// What the model needs to run (the real state extends it; the look-aheads copy it).
export interface Core {
  step: number;
  d: number;          // down the course
  x: number;          // across the slope
  vx: number;
  v: number;          // forward speed
  next: number;       // index of the next gate to cross (GATES: the finish is next)
  missed: number;
  streak: number;     // clean gates in a row (at most STREAK_MAX): each adds STREAK_BOOST u/s
  onNet: boolean;     // in contact with the nets until it has moved NET_CLEAR away
  netAt: number;      // step of the last net hit, -1e9 for none
  finishMs: number;   // the finish time once the line is crossed, else -1
}

export function newCore(): Core {
  return { step: 0, d: 0, x: START_X, vx: 0, v: 0, next: 0, missed: 0, streak: 0, onNet: false, netAt: -1e9, finishMs: -1 };
}

export const copyCore = (c: Core): Core => ({ ...c });

export type StepEvent =
  | { kind: 'pass'; gate: number }
  | { kind: 'miss'; gate: number }
  | { kind: 'net'; side: 1 | -1 }
  | { kind: 'finish'; ms: number };

const toward = (v: number, target: number, rate: number): number => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));

// One 1/60 s step of the skier on this course. Pushes events into `out` when given.
export function advance(c: Core, hold: Hold, gates: Gate[], out?: StepEvent[]): void {
  c.step++;
  const t = c.step * STEP_MS;
  c.vx = hold === 0 ? toward(c.vx, 0, LAT_BRAKE * DT) : toward(c.vx, hold * LAT_V, LAT_ACCEL * DT);
  if (t <= PUSH_MS + 1e-6) c.v = Math.min(V_MIN, c.v + PUSH_ACCEL * DT);
  else if (hold !== 0) c.v = c.v > V_MIN ? Math.max(V_MIN, c.v - CARVE_DECEL * DT) : c.v;
  else c.v = Math.min(V_MAX, c.v + TUCK_ACCEL * DT);
  const x0 = c.x;
  const d0 = c.d;
  c.x += c.vx * DT;
  c.d += (c.v + c.streak * STREAK_BOOST) * DT;
  // the nets
  if (c.x <= NET_L || c.x >= NET_R) {
    const side: 1 | -1 = c.x >= NET_R ? 1 : -1;
    c.x = side === 1 ? NET_R : NET_L;
    if (c.vx * side > 0) c.vx = 0;
    if (!c.onNet) {
      c.onNet = true;
      c.v *= NET_CUT;
      c.netAt = c.step;
      out?.push({ kind: 'net', side });
    }
  } else if (c.onNet && c.x > NET_L + NET_CLEAR && c.x < NET_R - NET_CLEAR) {
    c.onNet = false;
  }
  // the gates between the last step and this one (at the sideways position where the line was crossed)
  while (c.next < GATES && c.next < gates.length && gates[c.next]!.d <= c.d) {
    const g = gates[c.next]!;
    const f = c.d > d0 ? (g.d - d0) / (c.d - d0) : 1;
    const xg = x0 + (c.x - x0) * f;
    if (Math.abs(xg - g.cx) > g.gap / 2 + GATE_TOL) {
      c.missed++;
      c.streak = 0;
      out?.push({ kind: 'miss', gate: g.n });
    } else {
      c.streak = Math.min(STREAK_MAX, c.streak + 1);
      out?.push({ kind: 'pass', gate: g.n });
    }
    c.next++;
  }
  if (c.finishMs < 0 && c.d >= FINISH_D) {
    const f = (FINISH_D - d0) / Math.max(1e-9, c.d - d0);
    c.finishMs = Math.round((c.step - 1 + f) * STEP_MS);
    out?.push({ kind: 'finish', ms: c.finishMs });
  }
}

export const finishScore = (c: Core): number => c.finishMs + MISS_MS * c.missed;
export const dnfScore = (c: Core): number => DNF_BASE + Math.round(Math.max(0, FINISH_D - c.d)) + MISS_MS * c.missed;

// Which way the skier faces: right above +30 u/s sideways, left below -30, else as it was.
export const faceOf = (vx: number, last: 'left' | 'right'): 'left' | 'right' => (vx > FACE_V ? 'right' : vx < -FACE_V ? 'left' : last);

// ---------------------------------------------------------------- state
export type Tone = 'good' | 'warn' | 'bad';
export interface Label {
  text: string;
  tone: Tone;
  at: number;   // game time, ms
  gate?: number;
}

export interface TrackPoint {
  t: number;    // game time ms
  x: number;
  d: number;
}

export interface SkiState extends Core {
  seed: number;
  gates: Gate[];
  t: number;                // game time of the last step, ms
  hold: Hold;
  facing: 'left' | 'right';
  finished: boolean;        // the run is over (the line, or time-up)
  crossed: boolean;         // the line was crossed
  score: number | null;
  finishedAt: number;       // game time, ms
  everTurned: boolean;
  lastPressStep: number;
  gatesSincePress: number;  // gates passed since the last press (the hint comes back at two)
  missedGates: number[];    // 1-based, in order
  labels: Label[];          // at most one: a new word replaces the old
  flashes: Flash[];         // the last gates' verdicts, for the short flash and the miss pop
  trail: TrackPoint[];      // the last 0.8 s
  netsSeen: boolean;        // the first net contact has been explained
  cam: number;              // the camera's lead in px, easing towards the streak
}

export interface Flash {
  gate: number;
  ok: boolean;
  at: number;               // game time, ms
}
export const FLASH_MS = 600;
export const CAM_PER_STREAK = 2;   // px the camera leads the skier per clean gate in a row

export const TRAIL_MS = 800;
export const LABEL_KEEP_MS = 800;

export function createState(seed: number): SkiState {
  return {
    ...newCore(), seed, gates: buildCourse(seed), t: 0, hold: 0, facing: 'right', finished: false, crossed: false,
    score: null, finishedAt: 0, everTurned: false, lastPressStep: 0, gatesSincePress: 0, missedGates: [], labels: [], flashes: [], trail: [], netsSeen: false, cam: 0,
  };
}

// Input: the side is decided where the press started (the left half of the arena or the right).
export const sideOfPress = (arenaX: number, arenaW = 360): Hold => (arenaX < arenaW / 2 ? -1 : 1);

export function setHold(s: SkiState, hold: Hold): void {
  if (s.finished) return;
  if (hold !== 0) {
    if (s.hold === 0 || s.hold !== hold) {
      s.lastPressStep = s.step;
      s.gatesSincePress = 0;
    }
    s.everTurned = true;
  }
  s.hold = hold;
}

export type SkiEvent =
  | { kind: 'pass'; gate: number }
  | { kind: 'miss'; gate: number }
  | { kind: 'net'; side: 1 | -1 }
  | { kind: 'finish'; ms: number; score: number }
  | { kind: 'timeup'; score: number };

function say(s: SkiState, text: string, tone: Tone, gate?: number): void {
  s.labels = [gate === undefined ? { text, tone, at: s.t } : { text, tone, at: s.t, gate }]; // one word at a time
}

// Advances one step (call setHold first). Returns what happened.
export function step(s: SkiState): SkiEvent[] {
  const events: SkiEvent[] = [];
  if (s.finished) return events;
  const raw: StepEvent[] = [];
  advance(s, s.hold, s.gates, raw);
  s.t = s.step * STEP_MS;
  s.facing = faceOf(s.vx, s.facing);
  s.cam += (s.streak * CAM_PER_STREAK - s.cam) * 0.04;
  s.trail.push({ t: s.t, x: s.x, d: s.d });
  while (s.trail.length > 0 && s.t - s.trail[0]!.t > TRAIL_MS) s.trail.shift();
  for (const e of raw) {
    if (e.kind === 'pass') {
      s.flashes.push({ gate: e.gate, ok: true, at: s.t });
      s.gatesSincePress++;
      events.push(e);
    } else if (e.kind === 'miss') {
      s.missedGates.push(e.gate);
      s.flashes.push({ gate: e.gate, ok: false, at: s.t });
      s.gatesSincePress++;
      events.push(e);
    } else if (e.kind === 'net') {
      events.push(e);
    } else {
      s.crossed = true;
      s.finished = true;
      s.hold = 0;
      s.score = finishScore(s);
      s.finishedAt = s.t;
      say(s, 'FINISHED', 'good');
      events.push({ kind: 'finish', ms: e.ms, score: s.score });
    }
  }
  s.labels = s.labels.filter((l) => l.text === 'FINISHED' || s.t - l.at <= LABEL_KEEP_MS);
  s.flashes = s.flashes.filter((f) => s.t - f.at <= FLASH_MS);
  if (!s.finished && s.t >= DURATION_MS - 1e-6) {
    s.finished = true;
    s.hold = 0;
    s.score = dnfScore(s);
    s.finishedAt = s.t;
    events.push({ kind: 'timeup', score: s.score });
  }
  return events;
}

// A phone that reloaded after its run was over: its own result came back in the replay.
export function applyOwnResult(s: SkiState, score: number): void {
  if (s.finished) return;
  s.finished = true;
  s.hold = 0;
  s.score = Math.round(score);
  s.finishedAt = s.t;
  if (score >= DNF_BASE) {
    s.d = Math.max(0, FINISH_D - (score - DNF_BASE) % MISS_MS);
  } else {
    s.crossed = true;
    s.d = FINISH_D;
  }
}

// ---------------------------------------------------------------- warnings (the model, looked ahead)
// Where the skier will be on the line of gate `idx` if it holds `hold` for `steps` steps and then lets go (null: it
// never gets there in 3 s). `steps` defaults to holding all the way.
export function xAtGate(c: Core, hold: Hold, gates: Gate[], idx: number, steps = 1e9): number | null {
  const sim = copyCore(c);
  const g = gates[idx];
  if (!g) return null;
  for (let i = 0; i < 180; i++) {
    const d0 = sim.d;
    const x0 = sim.x;
    advance(sim, i < steps ? hold : 0, gates);
    if (sim.d >= g.d) {
      const f = sim.d > d0 ? (g.d - d0) / (sim.d - d0) : 1;
      return x0 + (sim.x - x0) * f;
    }
  }
  return null;
}

// TURN NOW: carrying on as it is, the skier misses the next gate, and holding towards it for some while and then
// letting go would still make it (with a little room). Returns the side to turn to, or 0.
export const WARN_MARGIN = 6;
export function turnNow(s: Core, gates: Gate[], hold: Hold): Hold {
  const g = gates[s.next];
  if (!g || s.step * STEP_MS < 1500) return 0;
  const half = g.gap / 2;
  const keep = xAtGate(s, hold, gates, s.next);
  if (keep === null || Math.abs(keep - g.cx) <= half) return 0;
  const way: Hold = keep < g.cx ? 1 : -1; // the way the skier has to move
  for (let k = 2; k <= 90; k += 2) {
    const turn = xAtGate(s, way, gates, s.next, k);
    if (turn !== null && Math.abs(turn - g.cx) <= half - WARN_MARGIN) return way;
  }
  return 0;
}

// The turn prompt: from the moment the skier crosses the previous gate (gate 1: from 450 u before it) until 50 u before the
// next one, while it is not touching the screen and carrying on as it is would miss that gate (with a little room): the side
// the gate is on. It never speaks while a finger is down (so it cannot point away from the turn you are making).
export const TURN_FIRST_U = 450;
export const TURN_LAST_U = 50;
export function turnPrompt(s: Core, gates: Gate[], hold: Hold): Hold {
  const g = gates[s.next];
  if (!g || hold !== 0 || s.step * STEP_MS < 1500) return 0;
  const from = s.next === 0 ? g.d - TURN_FIRST_U : gates[s.next - 1]!.d - 20;
  if (s.d < from || g.d - s.d < TURN_LAST_U) return 0;
  const keep = xAtGate(s, 0, gates, s.next);
  if (keep === null) return 0;
  if (Math.abs(keep - g.cx) <= g.gap / 2 - WARN_MARGIN) return 0;
  return keep < g.cx ? 1 : -1;
}

// NETS AHEAD: within NET_WARN_U of a net and heading for it (carving towards it, or already drifting that way); the side of
// the net, or 0. Silent anywhere else on the slope.
export const NET_WARN_U = 40;
export function netsAhead(s: Core, _gates: Gate[], hold: Hold): 1 | -1 | 0 {
  if (s.onNet) return 0;
  if (s.x - NET_L <= NET_WARN_U && (s.vx < -20 || (hold === -1 && s.vx <= 0))) return -1;
  if (NET_R - s.x <= NET_WARN_U && (s.vx > 20 || (hold === 1 && s.vx >= 0))) return 1;
  return 0;
}

// ---------------------------------------------------------------- the run, told every 2 s (a reload rebuilds from it)
// ['p', t, d, x, vx, v, missed] in whole units: with no input on the channel, this and the replayed ['x', gate] are all a
// phone that reloads has of its own run; it carries on from the newest one with no input (the skier drifts on, then tucks).
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 2000;
export interface Progress { t: number; d: number; x: number; vx: number; v: number; missed: number }
export const progressMessage = (s: Core & { t: number }): unknown[] => [
  PROGRESS_TAG, Math.round(s.t), Math.round(s.d), Math.round(s.x), Math.round(s.vx), Math.round(s.v), s.missed,
];
export function parseProgress(data: unknown): Progress | null {
  if (!Array.isArray(data) || data[0] !== PROGRESS_TAG || data.length !== 7) return null;
  const [t, d, x, vx, v, missed] = data.slice(1) as unknown[];
  for (const n of [t, d, x, vx, v, missed]) if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const p = { t: t as number, d: d as number, x: x as number, vx: vx as number, v: v as number, missed: missed as number };
  if (p.t < 0 || p.t > DURATION_MS || p.d < 0 || p.d > FINISH_D || p.x < 0 || p.x > 360 || p.missed < 0 || p.missed > GATES || !Number.isInteger(p.missed)) return null;
  return p;
}

// Puts a fresh state where the player was when it last said so: no steering since, gates already crossed counted by
// distance, the misses it had told the channel (`missedGates`, the replayed ['x', gate]) kept.
export function restoreFrom(s: SkiState, p: Progress, missedGates: Iterable<number>): void {
  s.step = Math.round(p.t / STEP_MS);
  s.t = s.step * STEP_MS;
  s.d = p.d;
  s.x = p.x;
  s.vx = p.vx;
  s.v = p.v;
  s.hold = 0;
  s.next = s.gates.filter((g) => g.d <= p.d).length;
  s.missed = p.missed;
  const lastMiss = Math.max(0, ...Array.from(missedGates).filter((n) => n <= s.next));
  s.streak = Math.min(STREAK_MAX, s.next - lastMiss);
  s.cam = s.streak * CAM_PER_STREAK;
  s.missedGates = Array.from(new Set(missedGates)).filter((n) => n <= s.next).sort((a, b) => a - b).slice(0, p.missed);
  s.facing = faceOf(p.vx, s.facing);
  s.onNet = false;
  s.netAt = -1e9;
  s.trail = [];
  s.labels = [];
  s.flashes = [];
}

// Runs a state forward with no input to game time `toMs` (a reload catching up); the events on the way.
export function catchUp(s: SkiState, toMs: number): SkiEvent[] {
  const out: SkiEvent[] = [];
  while (!s.finished && s.step * STEP_MS < toMs - 1e-6) out.push(...step(s));
  return out;
}

// ---------------------------------------------------------------- pose codes on the wire
// ['g', x, d, code]: x in arena units, d the distance down the course in whole units.
export const POSE_TUCK_R = 0;
export const POSE_TUCK_L = 1;
export const POSE_CARVE_R = 2;
export const POSE_CARVE_L = 3;
export const POSE_PUSH = 4;
export const POSE_FALL = 5;
export const POSE_DONE = 6;
export type SkiAnim = 'skiTuck' | 'skiLeanLeft' | 'skiPushOff' | 'fall' | 'cheer';

export function poseCode(s: SkiState): number {
  if (s.crossed) return POSE_DONE;
  if ((s.step - s.netAt) * STEP_MS < NET_FALL_MS) return POSE_FALL;
  if (s.hold !== 0) return s.facing === 'right' ? POSE_CARVE_R : POSE_CARVE_L;
  if (s.t < PUSH_MS) return POSE_PUSH;
  return s.facing === 'right' ? POSE_TUCK_R : POSE_TUCK_L;
}

// What a rival's code means for drawing: the animation and the way it faces (rivals keep `last` for the codes that
// do not say: the push-off, the fall, the finish).
export function poseView(code: number | undefined, last: 'left' | 'right' = 'right'): { anim: SkiAnim; facing: 'left' | 'right'; carving: boolean } {
  switch (code) {
    case POSE_TUCK_L: return { anim: 'skiTuck', facing: 'left', carving: false };
    case POSE_CARVE_R: return { anim: 'skiLeanLeft', facing: 'right', carving: true };
    case POSE_CARVE_L: return { anim: 'skiLeanLeft', facing: 'left', carving: true };
    case POSE_PUSH: return { anim: 'skiPushOff', facing: last, carving: false };
    case POSE_FALL: return { anim: 'fall', facing: last, carving: false };
    case POSE_DONE: return { anim: 'cheer', facing: last, carving: false };
    default: return { anim: 'skiTuck', facing: 'right', carving: false };
  }
}

// ---------------------------------------------------------------- results on the channel
// ['f', score] at the line, and at time-up (if unfinished) the did-not-finish score: every player has a result.
// ['x', gate] on a missed gate, for the stage's `+2`.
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
export function projectMs(nowMs: number, d: number, missed: number): number | null {
  if (!(nowMs > 0) || !(d > 0)) return null;
  return Math.round(nowMs + ((FINISH_D - Math.min(FINISH_D, d)) / PROJECT_SPEED) * 1000 + MISS_MS * missed);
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

export function lineX(gates: Gate[], d: number): number {
  // a cosine blend between the centres of the gates either side of d
  if (d <= 0) return START_X;
  const first = gates[0]!;
  if (d <= first.d) return START_X + (first.cx - START_X) * (1 - Math.cos((Math.PI * d) / first.d)) / 2;
  const last = gates[GATES - 1]!;
  if (d >= last.d) return last.cx;
  let i = 0;
  while (i < GATES - 2 && gates[i + 1]!.d <= d) i++;
  const a = gates[i]!;
  const b = gates[i + 1]!;
  const u = (d - a.d) / (b.d - a.d);
  return a.cx + (b.cx - a.cx) * (1 - Math.cos(Math.PI * u)) / 2;
}
// ---------------------------------------------------------------- controllers (the skill test, the e2e player)
// All of them play the real model. A controller returns the hold it wants now; `delayed` makes any of them react
// late (a queue of what it decided, applied `reactionMs` later).

// Where a skier that wants to pass gate g and then head for gate h should cross the line: on the inside of its
// turn, `margin` u inside the pole that is nearer the next gate.
export function aimPoint(g: Gate, h: Gate | undefined, margin: number): number {
  const half = g.gap / 2 - margin;
  if (!h) return g.cx;
  return g.cx + Math.sign(h.cx - g.cx) * half;
}

// The one-gate controller: hold towards the aim point of the next gate until letting go would carry the skier there
// (the momentum, 500 u/s^2, is part of the prediction), then tuck.
export function coastPolicy(c: Core, gates: Gate[], margin: number, ahead = 1): Hold {
  const g = gates[c.next];
  if (!g) return 0;
  const target = aimPoint(g, ahead > 0 ? gates[c.next + 1] : undefined, margin);
  const stop = c.x + (c.vx * Math.abs(c.vx)) / (2 * LAT_BRAKE);
  if (stop < target - 1) return 1;
  if (stop > target + 1) return -1;
  return 0;
}

export interface StrongOpts {
  margin: number;         // u inside the pole it aims for (a worse eye: a bigger margin)
  horizon: number;        // gates ahead to rank the plans over
  plans: ReadonlyArray<number>; // how many steps a trial hold is kept for before the base policy takes over
}
export const STRONG: StrongOpts = { margin: 14, horizon: 2, plans: [2, 8, 16, 28] };

// Rolls a plan out: hold `first` for `n` steps (n = 0: the simple coast policy from the start), then the coast policy,
// until the skier has crossed gate next + horizon. The cost is the game time that takes plus 2 s a miss (and a heavy
// price for the nets). `pending` is what the skier has already decided and not yet applied (its reaction time).
function rollout(c: Core, gates: Gate[], first: Hold, n: number, o: StrongOpts, pending: ReadonlyArray<Hold>): number {
  const sim = copyCore(c);
  const goal = Math.min(GATES, c.next + o.horizon);
  for (const h of pending) advance(sim, h, gates);
  for (let i = 0; i < 400 && sim.next < goal && sim.finishMs < 0; i++) {
    const h = i < n ? first : coastPolicy(sim, gates, o.margin);
    advance(sim, h, gates);
  }
  return sim.step * STEP_MS + MISS_MS * (sim.missed - c.missed) + (sim.onNet ? 400 : 0) + (sim.next < goal ? 5000 : 0);
}

// The strong skier: looks at the next gates, tries "ski the gate the simple way" and "hold left / right / let go for
// n steps first, then the simple way", and does the first step of the cheapest. It starts a turn early because the
// plan that starts early gets to the next gate sooner.
export function strongPolicy(c: Core, gates: Gate[], o: StrongOpts = STRONG, pending: ReadonlyArray<Hold> = []): Hold {
  const sim = copyCore(c);
  for (const h of pending) advance(sim, h, gates);
  let best: Hold = coastPolicy(sim, gates, o.margin);
  let bestCost = rollout(c, gates, 0, 0, o, pending);
  for (const n of o.plans) {
    for (const h of [-1, 0, 1] as const) {
      const cost = rollout(c, gates, h, n, o, pending) + 0.001 * n; // ties go to the simple way
      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        best = h;
      }
    }
  }
  return best;
}

// The weak skier is a person, not a tuned chaser. Each time a new gate becomes the next one it takes REACT_MS +- REACT_SD
// (Gaussian) to notice, and carries on with what it was doing meanwhile; it only starts turning for a gate once that
// gate is START_AHEAD u away; it picks a line across the gate with an error of AIM_SD u (sd) from the centre, holds
// towards it and lets go when it is within LET_GO u of it (so it coasts a little past), and tucks when lined up.
export interface PersonOpts {
  reactMs: number;
  reactSd: number;
  startAhead: number;
  letGo: number;
  aimSd: number;
  cut: number;          // u it aims towards the next gate's side of the centre (0: the centre)
  anticipate: boolean;  // lets go early enough for its own coasting to carry it to the line (a practised skier)
}
export const WEAK_PERSON: PersonOpts = { reactMs: 300, reactSd: 80, startAhead: 250, letGo: 20, aimSd: 15, cut: 0, anticipate: false };
export const STRONG_PERSON: PersonOpts = { reactMs: 150, reactSd: 30, startAhead: 450, letGo: 6, aimSd: 6, cut: 24, anticipate: true };

export function personPolicy(seed: number, o: PersonOpts = WEAK_PERSON): (c: Core, gates: Gate[]) => Hold {
  const rng = createRng((seed * 7919 + 13) >>> 0);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  let lastNext = -1;
  let noticeAt = 0;
  let pendingAim = START_X;
  let aim = START_X;     // the line it is steering for now (the old gate's until it notices the new one)
  let aimGate = -1;      // index of the gate that line belongs to
  return (c, gates) => {
    const time = c.step * STEP_MS;
    if (c.next !== lastNext) {
      lastNext = c.next;
      noticeAt = time + Math.max(120, o.reactMs + o.reactSd * gauss());
      const gn = gates[c.next];
      const gm = gates[c.next + 1];
      pendingAim = (gn ? gn.cx + (gm ? Math.sign(gm.cx - gn.cx) * o.cut : 0) : START_X) + o.aimSd * gauss();
    }
    if (time >= noticeAt && aimGate !== c.next) {
      aimGate = c.next;
      aim = pendingAim;
    }
    const g = gates[aimGate];
    if (!g || g.d - c.d > o.startAhead) return 0;
    const at = o.anticipate ? c.x + (c.vx * Math.abs(c.vx)) / (2 * LAT_BRAKE) : c.x;
    const e = aim - at;
    return Math.abs(e) <= o.letGo ? 0 : e > 0 ? 1 : -1;
  };
}

// Wraps a policy with a reaction time: the hold it returns is the one it decided `reactionMs` ago.
export function withReaction(policy: (c: Core, gates: Gate[], pending: ReadonlyArray<Hold>) => Hold, reactionMs: number): (c: Core, gates: Gate[]) => Hold {
  const n = Math.max(0, Math.round(reactionMs / STEP_MS));
  const queue: Hold[] = Array.from({ length: n }, () => 0 as Hold);
  return (c, gates) => {
    queue.push(policy(c, gates, queue.slice()));
    return queue.shift() ?? 0;
  };
}

// A whole run of a policy (no rendering): returns the finished state.
export function runPolicy(seed: number, policy: (c: Core, gates: Gate[]) => Hold): SkiState {
  const s = createState(seed);
  for (let i = 0; i < 2800 && !s.finished; i++) {
    setHold(s, policy(s, s.gates));
    step(s);
  }
  return s;
}
