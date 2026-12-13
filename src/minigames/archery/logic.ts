// Archery rules: pure, seeded, no DOM and no kit drawing. A target drifts side to side at the top of the screen.
// First person, from behind the bow. Touch anywhere, pull back (down) like a bow string: the aim swings the opposite
// way sideways and rises with the pull (straight down aims at the middle line); let go and the arrow
// flies for FLIGHT_MS and sticks where it lands. Eight arrows, shot whenever you like, no waiting between them.
// Everything is a function of the seed and game time, so every phone sees the same target in the same place.
//
// Units are the arena's logical units (360 x 640, y down). An impact is kept relative to the target's centre at the
// moment of landing, in whole units: the ring is computed from it, so the stage gets the same number.
// Score units: ring points * 1000 (meta's formatScore shows `63 pts`), so the best round is 80000.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the range
export const ARROWS = 8;
export const DURATION_MS = 30000;   // meta.durationMs
export const FLIGHT_MS = 350;
export const TARGET_Y = 150;        // the target's centre height, u
export const FACE_R = 80;           // ten rings of 8 u: the bullseye (10) is inside 8 u
export const RING_W = 8;
export const STEP_MS = 1000 / 60;   // the kit's fixed step

// ---------------------------------------------------------------- the aim
export const BASE = { x: 180, y: 230 };  // where the arrow would land with no pull at all
export const GAIN = 1;                    // u of aim per u of pull: a finger move is the same aim move
export const PULL_MAX = 150;              // the pull is capped at this length, u
export const PULL_MIN = 8;                // let go with less than this and nothing is shot

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------- the target's drift, from the seed
export interface Round {
  amp: number;      // u either side of the middle
  phase: number;    // radians at t = 0
  f0: number;       // cycles per ms at the start ...
  f1: number;       // ... and at the end of the round
}

export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const period = 4200 + rng.next() * 1400;    // 4.2 to 5.6 s a swing at the start
  const amp = 85 + rng.next() * 10;
  const phase = rng.next() * Math.PI * 2;
  return { amp, phase, f0: 1 / period, f1: 1.5 / period };
}

// The target's centre x at game time t: a sine whose speed rises steadily over the round.
export function targetX(round: Round, t: number): number {
  const h = Math.max(0, t);
  const cycles = round.f0 * h + ((round.f1 - round.f0) * h * h) / (2 * DURATION_MS);
  return 180 + round.amp * Math.sin(round.phase + 2 * Math.PI * cycles);
}

// ---------------------------------------------------------------- scoring
// 10 inside 8 u of the centre, then one less for every 8 u, 0 from 80 u out. A line is the lower ring.
export function ringOf(x: number, y: number): number {
  const d = Math.hypot(x, y);
  return d >= FACE_R ? 0 : 10 - Math.floor(d / RING_W);
}

export const pointsOf = (score: number): number => Math.floor(score / 1000);
export const scoreOf = (shots: Array<{ ring: number }>): number => shots.reduce((n, s) => n + s.ring, 0) * 1000;

export const aimOf = (pull: Point): Point => ({ x: BASE.x - pull.x * GAIN, y: BASE.y - pull.y * GAIN });
export const ringWord = (ring: number): string => (ring >= 10 ? '10!' : ring === 0 ? 'MISS' : String(ring));

// ---------------------------------------------------------------- the round's state
export interface Shot {
  ring: number;
  x: number;          // relative to the target's centre when it lands, whole units
  y: number;
  at: number;         // game time of the release
  landAt: number;
  landed: boolean;
}

export interface ArcheryState {
  seed: number;
  round: Round;
  steps: number;
  t: number;                                     // game ms
  shots: Shot[];                                 // in the order they were let go
  pull: { x: number; y: number; at: number } | null;  // while a finger is down: how far it has pulled back, and when it began
  points: number;                                // ring points of the arrows that have landed
}

export type ArcheryEvent = { kind: 'shot'; k: number } | { kind: 'land'; k: number };

export function createState(seed: number): ArcheryState {
  return { seed, round: buildRound(seed), steps: 0, t: 0, shots: [], pull: null, points: 0 };
}

export const arrowsLeft = (s: ArcheryState): number => ARROWS - s.shots.length;
// The score of every arrow let go so far (landed or still flying): what time-up reports and the result message says.
export const scoreNow = (s: ArcheryState): number => scoreOf(s.shots);

// ---------------------------------------------------------------- input
// Finger down: a pull begins, if there is an arrow left. No waiting: an arrow still in the air does not matter.
export function pressDown(s: ArcheryState, t: number): void {
  if (s.pull || t < 0 || t >= DURATION_MS || s.shots.length >= ARROWS) return;
  s.pull = { x: 0, y: 0, at: t };
}

// Relative drag: the pull grows by the thumb, 1:1, capped at PULL_MAX.
export function addDrag(s: ArcheryState, dx: number, dy: number): void {
  const p = s.pull;
  if (!p) return;
  p.x += dx;
  p.y += dy;
  const len = Math.hypot(p.x, p.y);
  if (len > PULL_MAX) {
    p.x = (p.x * PULL_MAX) / len;
    p.y = (p.y * PULL_MAX) / len;
  }
}

// Finger up at game time t: the arrow goes (unless the pull was a mere touch), judged at that moment. It lands at
// the aim point, and the ring is where that is on the target as it stands FLIGHT_MS later.
export function release(s: ArcheryState, t: number): ArcheryEvent[] {
  const p = s.pull;
  if (!p) return [];
  s.pull = null;
  if (Math.hypot(p.x, p.y) < PULL_MIN || t >= DURATION_MS || s.shots.length >= ARROWS) return [];
  const aim = aimOf(p);
  const landAt = t + FLIGHT_MS;
  const x = Math.round(aim.x - targetX(s.round, landAt));
  const y = Math.round(aim.y - TARGET_Y);
  s.shots.push({ ring: ringOf(x, y), x, y, at: t, landAt, landed: false });
  return [{ kind: 'shot', k: s.shots.length - 1 }];
}

// Advance one fixed step: arrows that have arrived stick.
export function step(s: ArcheryState): ArcheryEvent[] {
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: ArcheryEvent[] = [];
  s.shots.forEach((sh, k) => {
    if (!sh.landed && s.t + 1e-6 >= sh.landAt) {
      sh.landed = true;
      s.points = s.shots.reduce((n, x) => n + (x.landed ? x.ring : 0), 0);
      events.push({ kind: 'land', k });
    }
  });
  return events;
}

// A reloaded phone: take its own earlier results (from the replayed stream) as done, so catching up neither sends
// them again nor forgets them.
export function adoptOwn(s: ArcheryState, r: ParsedResult, at: number): void {
  if (r.arrow <= s.shots.length || r.arrow < 1 || r.arrow > ARROWS) return;
  s.shots.push({ ring: r.ring, x: r.x, y: r.y, at, landAt: at + FLIGHT_MS, landed: false });
}

// ---------------------------------------------------------------- results on the channel
// ['r', arrow, ring, x, y, total] when an arrow leaves the bow (x, y relative to the target's centre at landing),
// total the sender's score after it.
export const RESULT_TAG = 'r';

// Sent once at the start, so a player who never shoots still has a row on the boards.
export const startMessage = (): unknown[] => [RESULT_TAG, 0, 0, 0, 0, 0];

export const resultMessage = (s: ArcheryState, k: number): unknown[] => {
  const sh = s.shots[k]!;
  return [RESULT_TAG, k + 1, sh.ring, sh.x, sh.y, scoreOf(s.shots.slice(0, k + 1))];
};

export interface ParsedResult {
  arrow: number;       // 1..ARROWS, or 0 for the opening message (nothing shot yet, 0 points)
  ring: number;
  x: number;
  y: number;
  total: number;
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const [, arrow, ring, x, y, total] = data as unknown[];
  if (typeof arrow !== 'number' || !Number.isInteger(arrow) || arrow < 0 || arrow > ARROWS) return null;
  for (const v of [ring, x, y, total]) if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return { arrow, ring: ring as number, x: x as number, y: y as number, total: Math.round(total as number) };
}

// The leaderboard and strip: a player's score is the total of their latest result, shown as the points alone.
export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev && (prev.attempts ?? 0) > r.arrow) return undefined; // an older arrow's result arriving late
    return { score: r.total, text: String(pointsOf(r.total)), attempts: r.arrow, done: r.arrow >= ARROWS };
  },
};

// ---------------------------------------------------------------- what everyone has shot (pictures only)
export interface LandedArrow {
  arrow: number;
  ring: number;
  x: number;
  y: number;
  at: number;          // the result's time
  landAt: number;
}

export type ArcherAnim = 'idle' | 'bowRelease' | 'cheer';
export const CHEER_MS = 1200;

// Every player's arrows, from the stream (phones and stage alike). Messages are fed once, in order; each arrow is
// listed once.
export class ArrowBook {
  private arrows = new Map<string, LandedArrow[]>();

  push(m: GameMessage): void {
    const r = parseResult(m.data);
    if (!r || r.arrow === 0) return;
    let list = this.arrows.get(m.from);
    if (!list) this.arrows.set(m.from, (list = []));
    if (list.some((a) => a.arrow === r.arrow)) return;
    list.push({ arrow: r.arrow, ring: r.ring, x: r.x, y: r.y, at: m.at, landAt: m.at + FLIGHT_MS });
  }

  arrowsOf(id: string): LandedArrow[] {
    return this.arrows.get(id) ?? [];
  }

  // The arrows of `id` that have arrived by game time `now`.
  landed(id: string, now: number): LandedArrow[] {
    return this.arrowsOf(id).filter((a) => a.landAt <= now);
  }

  // What this player's archer is doing at game time `now`, and for how long it has been doing it.
  pose(id: string, now: number): { anim: ArcherAnim; t: number } {
    let last: LandedArrow | null = null;
    for (const a of this.arrowsOf(id)) if (a.at <= now && (!last || a.at > last.at)) last = a;
    if (last) {
      const since = now - last.at;
      if (since < FLIGHT_MS) return { anim: 'bowRelease', t: since };
      if (since < FLIGHT_MS + CHEER_MS && last.ring >= 10) return { anim: 'cheer', t: since - FLIGHT_MS };
    }
    return { anim: 'idle', t: Math.max(0, now) };
  }
}

// Feeds the leaderboard when an arrow arrives rather than when it is let go, so the board never says a score
// before the arrow has landed.
export class LandingFeed {
  private pending: GameMessage[] = [];

  constructor(private push: (m: GameMessage) => void) {}

  add(m: GameMessage): void {
    if (parseResult(m.data)) this.pending.push(m);
  }

  drain(now: number): void {
    if (this.pending.length === 0) return;
    const keep: GameMessage[] = [];
    for (const m of this.pending) {
      if (m.at + FLIGHT_MS <= now) this.push(m);
      else keep.push(m);
    }
    this.pending = keep;
  }
}
