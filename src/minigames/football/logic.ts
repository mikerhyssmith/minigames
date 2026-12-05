// Penalty Save rules: pure, seeded, no DOM and no kit. Twelve shots on a shared schedule fixed by game time;
// a keeper dives where the player presses and is judged at the touch. Units are the arena's logical units
// (360 x 640, y down). Rivals are pictures: nothing here reads another player's message into the rules (the
// ShootoutBook at the end only feeds drawing).

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the goal
export const GOAL = { l: 60, r: 300, top: 220, line: 320 };
export const KEEPER = { x: 180, y: 290 };   // the keeper's centre when he stands
export const SPOT = { x: 180, y: 130 };     // the penalty spot
export const GLOVE_REACH = 30;              // gloves this close to the ball save it
export const BODY_REACH = 34;               // a keeper who has not dived: the ball this close to his centre
export const PAR_SAVES = 6;
export const PAR_SCORE = PAR_SAVES * 10000; // meta.par

// ---------------------------------------------------------------- the schedule (game time, ms)
export const SHOTS = 12;
export const FIRST_RUN_UP = 1000;
export const SHOT_MS = 3200;
export const RUN_UP_MS = 1000;
export const FINISH_AFTER_MS = 1000;        // the last label stands this long, then the game ends
export const STEP_MS = 1000 / 60;
const EPS = 1e-6;

export const runStart = (k: number): number => FIRST_RUN_UP + k * SHOT_MS;
export const kickAt = (k: number): number => runStart(k) + RUN_UP_MS;
// Shots 1 and 2 are slow (T3); from shot 3 the flight falls from 700 to 480 ms by shot 12.
export const FIXED_FLIGHT_MS = 800;
export const flightMs = (k: number): number => (k < 2 ? FIXED_FLIGHT_MS : Math.round(700 - ((k - 2) * 260) / (SHOTS - 3)));
export const crossAt = (k: number): number => kickAt(k) + flightMs(k);
export const finishAt = (): number => crossAt(SHOTS - 1) + FINISH_AFTER_MS;
// The shot (0..11) shown at time t: the latest whose run-up has begun.
export const shotNumberAt = (t: number): number => Math.min(SHOTS, Math.max(1, Math.floor((t - FIRST_RUN_UP + EPS) / SHOT_MS) + 1));

// ---------------------------------------------------------------- the dive
export const DIVE_BASE_MS = 120;
export const DIVE_SPEED = 900; // u/s
export const TAKEOFF_MS = 100; // the take-off frame; then the full stretch

export interface Point { x: number; y: number }

export const clampToMouth = (p: Point): Point => ({
  x: Math.min(GOAL.r, Math.max(GOAL.l, Math.round(p.x))),
  y: Math.min(GOAL.line, Math.max(GOAL.top, Math.round(p.y))),
});

export const diveMs = (to: Point): number => DIVE_BASE_MS + (Math.hypot(to.x - KEEPER.x, to.y - KEEPER.y) / DIVE_SPEED) * 1000;

export interface Dive extends Point {
  t: number;  // game time of the touch, whole ms
  ms: number; // how long the gloves take to get there
}

export function makeDive(p: Point, t: number): Dive {
  const to = clampToMouth(p);
  return { ...to, t: Math.round(t), ms: diveMs(to) };
}

// Where the gloves are at time t: on the straight line from the keeper to the tapped point.
export function glovesAt(d: Dive, t: number): Point {
  const k = Math.min(1, Math.max(0, (t - d.t) / d.ms));
  if (t - d.t >= d.ms - 1e-6) return { x: d.x, y: d.y };
  return { x: KEEPER.x + (d.x - KEEPER.x) * k, y: KEEPER.y + (d.y - KEEPER.y) * k };
}

// The five directions of the dive poses.
export type DiveKind = 'stand' | 'low' | 'mid' | 'high' | 'jump';
export function diveKind(to: Point): DiveKind {
  const dx = to.x - KEEPER.x;
  const dy = KEEPER.y - to.y; // up is positive
  if (Math.hypot(dx, dy) < 16) return 'stand';
  if (Math.abs(dx) < 26 && dy > 24) return 'jump';
  const elevation = (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI;
  return elevation < 18 ? 'low' : elevation < 42 ? 'mid' : 'high';
}

// ---------------------------------------------------------------- the round, from the seed
export interface ShotPlan {
  x: number;          // where the ball crosses the line
  y: number;
  flight: number;     // ms from kick to the line
  hint: -1 | 1;       // which way the run-up leans (true seven times in ten)
  lean: number;       // px the run-up starts away from the spot (18 to 28)
  bend: number;       // sideways swing (u) of the ball in the last 40% of its flight, 0 for a straight shot
}

export const HINT_TRUE = 0.7;
export const BEND_FROM = 7;       // shot 8 on
export const BEND_START = 0.6;    // the last 40% of the flight
export const FIXED_SHOTS: Array<{ x: number; y: number }> = [{ x: 90, y: 310 }, { x: 270, y: 310 }];

// From shot 3 at most one shot per game lands within STRAIGHT_ZONE of the keeper's centre: the first that the
// seed draws as "straight at you", or shot 3 if it draws none. Every other target is kept out of the zone.
export const STRAIGHT_ZONE = BODY_REACH + 10;
export const STRAIGHT_FALLBACK = 2;
export const STRAIGHT_Y = 292;  // the stay-put shot is 292 to 312 u: the lower third of the mouth starts at 287

// The guide: the shadow's remaining path, drawn dotted for this fraction of the flight, by shot.
export const guideFraction = (k: number): number => (k < 4 ? 0.4 : k < 8 ? 0.2 : 0);

export function buildRound(seed: number): ShotPlan[] {
  const rng = createRng(seed);
  // The same number of draws for every shot, so a change to one shot never moves the others.
  const draws = Array.from({ length: SHOTS }, () => ({
    ax: rng.next(), ay: rng.next(), centre: rng.next(), hintRoll: rng.next(), bendRoll: rng.next(), bendSize: rng.next(), lean: 18 + rng.int(11),
  }));
  const natural = draws.findIndex((d, k) => k >= 2 && d.centre < 0.08);
  const straightAt = natural >= 0 ? natural : STRAIGHT_FALLBACK;
  const out: ShotPlan[] = [];
  for (let k = 0; k < SHOTS; k++) {
    const { ax, ay, hintRoll, bendRoll, bendSize, lean } = draws[k]!;
    let x: number;
    let y: number;
    if (k < 2) {
      ({ x, y } = FIXED_SHOTS[k]!);
    } else if (k === straightAt) {
      // Straight at the keeper: standing still saves it.
      // Always low (the lower third of the mouth), so that "straight and low" is true.
      x = KEEPER.x + Math.round((ax - 0.5) * 30);
      y = STRAIGHT_Y + Math.round(ay * 20);
    } else {
      // Over the whole goal, never inside the keeper's standing zone.
      x = 68 + Math.round(ax * 224);
      y = 230 + Math.round(ay * 84);
      const dy = y - KEEPER.y;
      if (Math.hypot(x - KEEPER.x, dy) <= STRAIGHT_ZONE) {
        const dx = Math.ceil(Math.sqrt(Math.max(0, STRAIGHT_ZONE * STRAIGHT_ZONE - dy * dy))) + 1;
        x = KEEPER.x + (x < KEEPER.x ? -dx : dx);
      }
      x = Math.min(292, Math.max(68, x));
    }
    const side: -1 | 1 = x < KEEPER.x ? -1 : 1;
    const hint: -1 | 1 = k < 2 ? side : hintRoll < HINT_TRUE ? side : (-side as -1 | 1);
    const bends = k >= BEND_FROM && bendRoll < 0.5;
    const bend = bends ? Math.round((bendRoll < 0.25 ? -1 : 1) * (26 + bendSize * 18)) : 0;
    out.push({ x, y, flight: flightMs(k), hint, lean, bend });
  }
  return out;
}

// The ball and its ground shadow at fraction f of the flight, in logical units. The shadow runs the straight
// line from the spot to the true crossing point; the ball rides above it and, on a bent shot, swings away from
// it in the last 40% of the flight and comes back to the same point at the line.
export function shadowAt(p: ShotPlan, f: number): Point {
  const k = Math.min(1, Math.max(0, f));
  return { x: SPOT.x + (p.x - SPOT.x) * k, y: SPOT.y + (p.y - SPOT.y) * k };
}
export const LIFT_U = 16; // the highest the ball rides above its shadow, mid-flight

export function ballAt(p: ShotPlan, f: number): Point {
  const k = Math.min(1, Math.max(0, f));
  const s = shadowAt(p, k);
  const lift = Math.sin(Math.PI * k) * LIFT_U;
  const bend = p.bend !== 0 && k > BEND_START ? Math.sin((Math.PI * (k - BEND_START)) / (1 - BEND_START)) * p.bend : 0;
  return { x: s.x + bend, y: s.y - lift };
}

// ---------------------------------------------------------------- judging
export interface ShotResult {
  saved: boolean;
  quality: number;   // 0..99 for a save, 0 otherwise
  dived: boolean;
  early: boolean;    // the dive began before the kick
  late: boolean;     // a goal whose dive was aimed right but the gloves had not arrived
  at: number;        // game time of the judgement (the crossing)
}

export const qualityOf = (d: number, reach: number): number => Math.max(0, Math.min(99, Math.round(99 * (1 - d / reach))));

export function judge(plan: ShotPlan, dive: Dive | null, k: number): ShotResult {
  const at = crossAt(k);
  const ball = { x: plan.x, y: plan.y };
  if (!dive) {
    const d = Math.hypot(ball.x - KEEPER.x, ball.y - KEEPER.y);
    const saved = d <= BODY_REACH;
    return { saved, quality: saved ? qualityOf(d, BODY_REACH) : 0, dived: false, early: false, late: false, at };
  }
  const g = glovesAt(dive, at);
  const d = Math.hypot(ball.x - g.x, ball.y - g.y);
  const saved = d <= GLOVE_REACH;
  const early = !saved && dive.t < kickAt(k);
  const aimed = Math.hypot(ball.x - dive.x, ball.y - dive.y) <= GLOVE_REACH;
  return { saved, quality: saved ? qualityOf(d, GLOVE_REACH) : 0, dived: true, early, late: !saved && !early && aimed, at };
}

// ---------------------------------------------------------------- the state
export interface FootballState {
  seed: number;
  plans: ShotPlan[];
  dives: Array<Dive | null>;
  results: Array<ShotResult | null>;
  steps: number;
  t: number;
  total: number;
  saves: number;
  finished: boolean;
  everDived: boolean;
  inputAt: number;     // the last time the player pressed (for the hint's return)
}

export function createState(seed: number): FootballState {
  return {
    seed, plans: buildRound(seed), dives: new Array(SHOTS).fill(null), results: new Array(SHOTS).fill(null),
    steps: 0, t: 0, total: 0, saves: 0, finished: false, everDived: false, inputAt: 0,
  };
}

export type FootballEvent = { kind: 'dive'; k: number; dive: Dive } | { kind: 'result'; k: number } | { kind: 'finish' };

// The shot a press at game time t is for: its run-up has begun and the ball has not yet crossed the line.
export function windowAt(t: number): number {
  for (let k = 0; k < SHOTS; k++) if (t >= runStart(k) && t < crossAt(k)) return k;
  return -1;
}

// A press, judged at the touch. One dive per shot; a dive before the kick is a guess and cannot be changed.
export function press(s: FootballState, p: Point, t: number): FootballEvent | null {
  const k = windowAt(t);
  if (k < 0 || s.dives[k] || s.results[k]) return null;
  const dive = makeDive(p, t);
  s.dives[k] = dive;
  s.everDived = true;
  s.inputAt = t;
  return { kind: 'dive', k, dive };
}

function totals(s: FootballState): void {
  let saves = 0;
  let q = 0;
  for (const r of s.results) {
    if (r?.saved) {
      saves++;
      q += r.quality;
    }
  }
  s.saves = saves;
  s.total = saves * 10000 + q;
}

// One fixed 1/60 s step. Judges every shot whose ball has reached the line, in order.
export function step(s: FootballState): FootballEvent[] {
  if (s.finished) return [];
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: FootballEvent[] = [];
  for (let k = 0; k < SHOTS; k++) {
    if (s.results[k] || s.t + EPS < crossAt(k)) continue;
    s.results[k] = judge(s.plans[k]!, s.dives[k] ?? null, k);
    totals(s);
    events.push({ kind: 'result', k });
  }
  if (s.results[SHOTS - 1] && s.t + EPS >= finishAt()) {
    s.finished = true;
    events.push({ kind: 'finish' });
  }
  return events;
}

// ---------------------------------------------------------------- the channel
// ['d', shot, x, y, ms]: at the dive. ['r', shot, saved, quality, total]: when the shot is decided, always.
export const DIVE_TAG = 'd';
export const RESULT_TAG = 'r';

export const diveMessage = (k: number, d: Dive): unknown[] => [DIVE_TAG, k + 1, d.x, d.y, d.t];
export function resultMessage(s: FootballState, k: number): unknown[] {
  const r = s.results[k]!;
  return [RESULT_TAG, k + 1, r.saved ? 1 : 0, r.quality, s.total];
}

export interface ParsedDive { shot: number; x: number; y: number; ms: number }
export interface ParsedResult { shot: number; saved: boolean; quality: number; total: number }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function parseDive(data: unknown): ParsedDive | null {
  if (!Array.isArray(data) || data[0] !== DIVE_TAG) return null;
  const [, shot, x, y, ms] = data;
  if (!num(shot) || !num(x) || !num(y) || !num(ms) || shot < 1 || shot > SHOTS) return null;
  return { shot, x, y, ms };
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const [, shot, saved, quality, total] = data;
  if (!num(shot) || !num(saved) || !num(quality) || !num(total) || shot < 1 || shot > SHOTS) return null;
  return { shot, saved: saved === 1, quality: Math.round(quality), total: Math.round(total) };
}

// A phone that reloads gets its own messages back before its first step. Rebuild what it has done: each
// reported shot with its result, and a dive that was made but not yet judged (the catch-up then judges it as
// it would have been). Call before the first step; ignored after.
export function restoreResult(s: FootballState, r: ParsedResult): void {
  if (s.steps > 0) return;
  const k = r.shot - 1;
  if (s.results[k]) return;
  s.results[k] = { saved: r.saved, quality: r.quality, dived: s.dives[k] !== null, early: false, late: false, at: crossAt(k) };
  totals(s);
}

export function restoreDive(s: FootballState, d: ParsedDive): void {
  if (s.steps > 0) return;
  const k = d.shot - 1;
  if (s.dives[k] || s.results[k]) return;
  s.dives[k] = makeDive({ x: d.x, y: d.y }, d.ms);
  s.everDived = true;
  s.inputAt = d.ms;
}

// The leaderboard and strip: a player's score is the total of their latest result, shown as their saves.
export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev && (prev.attempts ?? 0) > r.shot) return undefined; // an older shot's result arriving late
    return { score: r.total, text: String(Math.floor(r.total / 10000)), attempts: r.shot, done: r.shot >= SHOTS };
  },
};

// What every player did on every shot: dives (for the world) and results (the pips, the ticks). Fed with the
// same stream as the ResultBook, phones and stage alike.
export interface BookDive extends ParsedDive { at: number }
export interface BookResult extends ParsedResult { at: number }

export class ShootoutBook {
  private dives = new Map<string, Array<BookDive | undefined>>();
  private results = new Map<string, Array<BookResult | undefined>>();

  push(m: GameMessage): void {
    const d = parseDive(m.data);
    if (d) {
      let a = this.dives.get(m.from);
      if (!a) this.dives.set(m.from, (a = []));
      a[d.shot - 1] ??= { ...d, at: m.at };
      return;
    }
    const r = parseResult(m.data);
    if (r) {
      let a = this.results.get(m.from);
      if (!a) this.results.set(m.from, (a = []));
      a[r.shot - 1] ??= { ...r, at: m.at };
    }
  }

  dive(id: string, k: number): BookDive | undefined {
    return this.dives.get(id)?.[k];
  }

  result(id: string, k: number): BookResult | undefined {
    return this.results.get(id)?.[k];
  }

  // The newest shot this player has a result for, or -1.
  lastResult(id: string): number {
    const a = this.results.get(id);
    if (!a) return -1;
    for (let k = a.length - 1; k >= 0; k--) if (a[k]) return k;
    return -1;
  }
}
