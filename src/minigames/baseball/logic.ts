// Home Run Derby rules: pure, seeded, no DOM. Ten pitches on a shared schedule, one tap a pitch, judged at the touch.
// The seed gives each pitch a speed (slow, medium, fast); everything else is the clock, so every phone faces the same
// pitch at the same moment and a tap at the same time gives the same result.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the schedule (game time, ms)
export const PITCHES = 10;
export const FIRST_WINDUP_MS = 800;
export const PITCH_GAP_MS = 3200;   // pitch k's windup starts at 800 + k * 3200, on every phone at once
export const WINDUP_MS = 900;       // the same for every pitch: the ball is released when it ends
export const SWING_MS = 50;         // from the touch to the bat meeting the ball
export const HR_WINDOW_MS = 40;     // |e| up to this: a home run
export const HIT_WINDOW_MS = 80;    // up to this: a hit
export const FOUL_WINDOW_MS = 120;  // up to this: a foul; beyond it a miss
export const CATCH_MS = 70;         // a pitch nobody swung at is decided this long after it arrives
export const WORD_MS = 1000;        // the last word stays up this long before the round is reported finished
export const HIT_FLIGHT_MS = 700;   // a struck ball's flight
export const STEP_MS = 1000 / 60;   // the kit's fixed step (the test checks)
export const EPS = 1e-6;

export type Speed = 'slow' | 'medium' | 'fast';
const BASE_FLIGHT: Record<Speed, number> = { slow: 720, medium: 560, fast: 430 };
export const SPEEDUP = 0.015;       // each pitch is 1.5% quicker than the one before (same speed class)

export const windupStart = (k: number): number => FIRST_WINDUP_MS + k * PITCH_GAP_MS;
export const flightOf = (speed: Speed, k: number): number => Math.round(BASE_FLIGHT[speed] * (1 - SPEEDUP * k));

export interface PitchSpec {
  speed: Speed;
  flight: number;
}
export interface Round {
  pitches: PitchSpec[];
}

// The first pitch is slow; the others are drawn from the seed, a third each.
export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const pitches: PitchSpec[] = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = rng.next();
    const speed: Speed = k === 0 ? 'slow' : u < 1 / 3 ? 'slow' : u < 2 / 3 ? 'medium' : 'fast';
    pitches.push({ speed, flight: flightOf(speed, k) });
  }
  return { pitches };
}

export const releaseAt = (k: number): number => windupStart(k) + WINDUP_MS;
export const arrivalAt = (round: Round, k: number): number => releaseAt(k) + round.pitches[k]!.flight;
// A tap counts from the release until the ball is in the catcher's mitt.
export const swingCloseAt = (round: Round, k: number): number => arrivalAt(round, k) + CATCH_MS;

// The last pitch whose windup has started (-1 before the first).
export const pitchAt = (t: number): number => Math.min(PITCHES - 1, Math.floor((t - FIRST_WINDUP_MS + EPS) / PITCH_GAP_MS));

// The ball's fraction of its flight at game time t (0 at the pitcher's hand, 1 at the plate), null while not flying.
export function flightFraction(round: Round, k: number, t: number): number | null {
  const r = releaseAt(k);
  if (t < r) return null;
  const f = (t - r) / round.pitches[k]!.flight;
  return f > 1 ? null : f;
}

// ---------------------------------------------------------------- judging a tap
export type Outcome = 'hr' | 'hit' | 'foul' | 'miss';

export interface Judged {
  kind: Outcome;
  e: number;       // the error in ms: negative is early
  feet: number;    // 0 for a foul or a miss
  angle: number;   // whole degrees, negative is pulled to the left; 0 for a foul or a miss
}

export const angleOf = (e: number): number => Math.sign(e) * Math.min(45, Math.round((Math.abs(e) / FOUL_WINDOW_MS) * 45)) + 0;

// e = touch + 50 ms (the swing) - arrival. Home run: |e| up to 40 ms, 470 ft at e = 0 falling to 400 ft at its edge.
// Hit: up to 80 ms, 380 ft falling to 200 ft. Foul: up to 120 ms, no distance. Beyond that a miss.
export function judge(touch: number, arrival: number): Judged {
  const e = touch + SWING_MS - arrival;
  const a = Math.abs(e);
  if (a <= HR_WINDOW_MS + EPS) return { kind: 'hr', e, feet: Math.round(470 - (70 * a) / HR_WINDOW_MS), angle: angleOf(e) };
  if (a <= HIT_WINDOW_MS + EPS) {
    return { kind: 'hit', e, feet: Math.round(380 - (180 * (a - HR_WINDOW_MS)) / (HIT_WINDOW_MS - HR_WINDOW_MS)), angle: angleOf(e) };
  }
  if (a <= FOUL_WINDOW_MS + EPS) return { kind: 'foul', e, feet: 0, angle: 0 };
  return { kind: 'miss', e, feet: 0, angle: 0 };
}

// ---------------------------------------------------------------- scoring
// homeRuns * 10000 + the total distance of the hits.
export const HR_FEET = 400; // a result with at least this many feet is a home run (a hit is at most 380)
export const isHr = (feet: number): boolean => feet >= HR_FEET;
export const scoreOf = (results: Array<{ feet: number } | null | undefined>): number => {
  let hr = 0;
  let feet = 0;
  for (const r of results) {
    if (!r) continue;
    feet += r.feet;
    if (isHr(r.feet)) hr++;
  }
  return hr * 10000 + feet;
};
export const hrOf = (score: number): number => Math.floor(score / 10000);

// ---------------------------------------------------------------- the round's state
export interface Swing {
  touch: number | null;  // game time of the tap; null for a pitch nobody swung at
  kind: Outcome;
  e: number | null;
  feet: number;
  angle: number;
  resolveAt: number;     // when the pitch is decided: the bat meets the ball, or the ball passes
  resolved: boolean;
}

export interface BaseballState {
  seed: number;
  round: Round;
  steps: number;
  t: number;
  swings: Array<Swing | null>;
  sent: boolean[];          // the result message for pitch k has gone out (or was adopted from the replay)
  total: number;            // the score of the pitches decided so far
}

export type BaseballEvent = { kind: 'result'; k: number };

export function createState(seed: number): BaseballState {
  return {
    seed, round: buildRound(seed), steps: 0, t: 0,
    swings: Array<Swing | null>(PITCHES).fill(null),
    sent: Array<boolean>(PITCHES).fill(false),
    total: 0,
  };
}

export const decided = (s: BaseballState): number => s.swings.filter((x) => x?.resolved).length;
// The round is over when every pitch is decided and the last word has had its moment.
export const finishAt = (s: BaseballState): number => Math.max(...s.swings.map((x) => x?.resolveAt ?? 0)) + WORD_MS;
export const allDecided = (s: BaseballState): boolean => decided(s) === PITCHES;

// Finger down at game time t, judged at the touch. The first tap after a release is the swing; one swing a pitch; a
// tap in a windup, or after the ball has passed, does nothing.
export function pressDown(s: BaseballState, t: number): void {
  if (t < 0) return;
  for (let k = 0; k < PITCHES; k++) {
    if (t + EPS < releaseAt(k)) return; // in this pitch's windup (or before the first): nothing counts
    if (t + EPS >= swingCloseAt(s.round, k)) continue;
    if (s.swings[k]) return; // already swung
    const j = judge(t, arrivalAt(s.round, k));
    // a hit is decided when the bat meets the ball; a miss when the ball has passed
    const resolveAt = j.kind === 'hr' || j.kind === 'hit' ? t + SWING_MS : Math.max(t + SWING_MS, arrivalAt(s.round, k));
    s.swings[k] = { touch: t, kind: j.kind, e: j.e, feet: j.feet, angle: j.angle, resolveAt, resolved: false };
    return;
  }
}

// Advance one fixed step. Returns what happened, in order.
export function step(s: BaseballState): BaseballEvent[] {
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: BaseballEvent[] = [];
  for (let k = 0; k < PITCHES; k++) {
    if (!s.swings[k] && s.t + EPS >= swingCloseAt(s.round, k)) {
      s.swings[k] = { touch: null, kind: 'miss', e: null, feet: 0, angle: 0, resolveAt: swingCloseAt(s.round, k), resolved: false };
    }
    const sw = s.swings[k];
    if (sw && !sw.resolved && s.t + EPS >= sw.resolveAt) {
      sw.resolved = true;
      s.total = scoreOf(s.swings.filter((x) => x?.resolved));
      if (!s.sent[k]) {
        s.sent[k] = true;
        events.push({ kind: 'result', k });
      }
    }
  }
  return events;
}

// ---------------------------------------------------------------- results on the channel
// ['r', pitch, feet, angle, total] when a pitch is decided, a foul or a miss (feet 0) and a pitch nobody swung at
// included, so every player has a result for every pitch. total is the sender's score after it.
export const RESULT_TAG = 'r';

export function resultMessage(s: BaseballState, k: number): unknown[] {
  const sw = s.swings[k]!;
  return [RESULT_TAG, k + 1, sw.feet, sw.angle, s.total];
}

export interface ParsedResult {
  pitch: number;   // 1..10
  feet: number;    // 0 for a foul or a miss
  angle: number;
  total: number;
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const [, pitch, feet, angle, total] = data as unknown[];
  if (typeof pitch !== 'number' || !Number.isInteger(pitch) || pitch < 1 || pitch > PITCHES) return null;
  if (typeof feet !== 'number' || typeof angle !== 'number' || typeof total !== 'number') return null;
  if (!Number.isFinite(feet) || !Number.isFinite(angle) || !Number.isFinite(total)) return null;
  return { pitch, feet: Math.max(0, Math.round(feet)), angle: Math.max(-45, Math.min(45, Math.round(angle))), total: Math.round(total) };
}

// The leaderboard and strip: a player's score is the total of their latest result, shown as `3 HR`.
export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev && (prev.attempts ?? 0) > r.pitch) return undefined; // an older pitch's result arriving late
    if (prev && prev.attempts === r.pitch && prev.score > r.total) return undefined;
    return { score: r.total, text: `${hrOf(r.total)} HR`, attempts: r.pitch, done: r.pitch >= PITCHES };
  },
};

// A reloaded phone: take its own earlier result (from the replayed stream) as done, so catching up neither sends it
// again nor reports less than it had.
export function adoptOwn(s: BaseballState, r: ParsedResult, at: number): void {
  const k = r.pitch - 1;
  if (k < 0 || k >= PITCHES || s.swings[k]?.resolved) return;
  const kind: Outcome = isHr(r.feet) ? 'hr' : r.feet > 0 ? 'hit' : 'miss';
  s.swings[k] = { touch: null, kind, e: null, feet: r.feet, angle: r.angle, resolveAt: at, resolved: true };
  s.sent[k] = true;
  s.total = scoreOf(s.swings.filter((x) => x?.resolved));
}

// ---------------------------------------------------------------- the word
// What a decided pitch says: HOME RUN!, or HIT, FOUL, MISS with EARLY or LATE beside it when there was a tap.
export function wordsOf(sw: Swing): { top: string; side: string } {
  const top = sw.kind === 'hr' ? 'HOME RUN!' : sw.kind.toUpperCase();
  const side = sw.kind === 'hr' || sw.e === null ? '' : sw.e < 0 ? 'EARLY' : 'LATE';
  return { top, side };
}

// ---------------------------------------------------------------- what everyone has hit (pictures only)
export interface Hit {
  pitch: number;   // 1..10
  feet: number;    // 0: a foul or a miss
  angle: number;
  at: number;      // the result's time on the shared clock
}

// Every player's results from the stream (phones and stage alike). Messages are fed once, in order; each pitch is
// listed once per player.
export class HitBook {
  private hits = new Map<string, Hit[]>();

  push(m: GameMessage): void {
    const r = parseResult(m.data);
    if (!r) return;
    let list = this.hits.get(m.from);
    if (!list) this.hits.set(m.from, (list = []));
    if (list.some((h) => h.pitch === r.pitch)) return;
    list.push({ pitch: r.pitch, feet: r.feet, angle: r.angle, at: m.at });
  }

  of(id: string): Hit[] {
    return this.hits.get(id) ?? [];
  }
}
