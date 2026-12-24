// Home Run Derby rules: pure, seeded, no DOM. Ten pitches on a shared schedule, one tap a pitch, judged at the touch.
// The first three pitches are slow, then each is quicker than a slow one by its number, with a little seeded
// variation; everything else is the clock, so every phone faces the same pitch at the same moment and a tap at the
// same time gives the same result.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the schedule (game time, ms)
// Every pitch has the same beats: SET (the pitcher stands still), WIND-UP (WINDUP_MS, the same every time), RELEASE, the
// flight. The next wind-up starts GAP_MS after the swing window closes, so the round has a steady groove.
export const PITCHES = 10;
export const FIRST_WINDUP_MS = 800;
export const WINDUP_MS = 1000;      // from the start of the wind-up to the release: the same for every pitch
export const GAP_MS = 900;          // from the swing window closing to the next wind-up
export const SWING_MS = 33;         // from the touch to the bat across the plate: two frames (picture and result only)
// The windows are on e = touch - arrival (negative is early). They lean late because a phone shows the ball and hears
// the finger a little late.
export const HR_EARLY_MS = 55;      // this early to HR_LATE_MS late: a home run
export const HR_LATE_MS = 85;
export const HIT_EARLY_MS = 190;    // beyond that, this far: a hit
export const HIT_LATE_MS = 220;
export const FOUL_EARLY_MS = 270;   // beyond that, this far: a foul; further still a miss
export const FOUL_LATE_MS = 300;
export const BEST_MS = (HR_LATE_MS - HR_EARLY_MS) / 2; // the middle of the home run window: the longest hit
export const CATCH_MS = 320;        // the swing window closes this long after the ball arrives
export const WORD_MS = 1500;        // the last word stays up this long before the round is reported finished
export const STEP_MS = 1000 / 60;   // the kit's fixed step (the test checks)
export const EPS = 1e-6;

export const SLOW_FLIGHT_MS = 1300; // the first SLOW_PITCHES take this long from the hand to the plate
export const SLOW_PITCHES = 3;
export const RAMP_FLIGHT_MS = [1200, 1130, 1060, 1000, 950, 900, 850] as const; // pitches 4 to 10, before the variation
export const FLIGHT_JITTER_MS = 50; // the seed moves each of those up or down by this much at most
export const MIN_FLIGHT_MS = 800;   // no pitch is quicker

export interface PitchSpec {
  flight: number;
  start: number;   // when this pitch's wind-up starts
}
export interface Round {
  pitches: PitchSpec[];
}

export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const pitches: PitchSpec[] = [];
  let start = FIRST_WINDUP_MS;
  for (let k = 0; k < PITCHES; k++) {
    const jitter = Math.round((rng.next() * 2 - 1) * FLIGHT_JITTER_MS);
    const flight = k < SLOW_PITCHES ? SLOW_FLIGHT_MS : Math.max(MIN_FLIGHT_MS, RAMP_FLIGHT_MS[k - SLOW_PITCHES]! + jitter);
    pitches.push({ flight, start });
    start += WINDUP_MS + flight + CATCH_MS + GAP_MS;
  }
  return { pitches };
}

export const windupStart = (round: Round, k: number): number => round.pitches[k]!.start;
export const releaseAt = (round: Round, k: number): number => windupStart(round, k) + WINDUP_MS;
export const arrivalAt = (round: Round, k: number): number => releaseAt(round, k) + round.pitches[k]!.flight;
// A tap counts from the release until CATCH_MS after the ball arrives.
export const swingCloseAt = (round: Round, k: number): number => arrivalAt(round, k) + CATCH_MS;

// The last pitch whose wind-up has started (-1 before the first).
export function pitchAt(round: Round, t: number): number {
  let k = -1;
  for (let i = 0; i < PITCHES; i++) if (t + EPS >= windupStart(round, i)) k = i;
  return k;
}

// The ball's fraction of its flight at game time t (0 at the pitcher's hand, 1 at the plate), null while not flying.
export function flightFraction(round: Round, k: number, t: number): number | null {
  const r = releaseAt(round, k);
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

export const angleOf = (e: number): number => {
  const d = e - BEST_MS;
  return Math.sign(d) * Math.min(45, Math.round((Math.abs(d) / (FOUL_LATE_MS - BEST_MS)) * 45)) + 0;
};

const within = (e: number, early: number, late: number): boolean => e >= -early - EPS && e <= late + EPS;

// e = touch - arrival: how far from the ball reaching the plate the finger landed.
// Home run: -55 to +85 ms, 470 ft in the middle falling to 400 ft at the edges.
// Hit: out to -190 / +220, 380 ft falling to 200 ft. Foul: out to -270 / +300, no distance. Beyond that a miss.
export function judge(touch: number, arrival: number): Judged {
  const e = touch - arrival;
  if (within(e, HR_EARLY_MS, HR_LATE_MS)) {
    const half = (HR_EARLY_MS + HR_LATE_MS) / 2;
    return { kind: 'hr', e, feet: Math.round(470 - (70 * Math.abs(e - BEST_MS)) / half), angle: angleOf(e) };
  }
  if (within(e, HIT_EARLY_MS, HIT_LATE_MS)) {
    const u = e < 0 ? (-e - HR_EARLY_MS) / (HIT_EARLY_MS - HR_EARLY_MS) : (e - HR_LATE_MS) / (HIT_LATE_MS - HR_LATE_MS);
    return { kind: 'hit', e, feet: Math.round(380 - 180 * u), angle: angleOf(e) };
  }
  if (within(e, FOUL_EARLY_MS, FOUL_LATE_MS)) return { kind: 'foul', e, feet: 0, angle: 0 };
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
  resolveAt: number;     // when the pitch is decided: the bat across the plate, or the window closing with no swing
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
// tap in a windup, or after the swing window has closed, does nothing.
export function pressDown(s: BaseballState, t: number): void {
  if (t < 0) return;
  for (let k = 0; k < PITCHES; k++) {
    if (t + EPS < releaseAt(s.round, k)) return; // in this pitch's windup (or before the first): nothing counts
    if (t + EPS >= swingCloseAt(s.round, k)) continue;
    if (s.swings[k]) return; // already swung
    const j = judge(t, arrivalAt(s.round, k));
    // decided as the bat comes across, so EARLY or LATE is said at once
    s.swings[k] = { touch: t, kind: j.kind, e: j.e, feet: j.feet, angle: j.angle, resolveAt: t + SWING_MS, resolved: false };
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
// What a decided pitch says: HOME RUN! and the distance, or EARLY or LATE for a swing that was not one, or MISS for a
// pitch nobody swung at.
export function wordsOf(sw: Swing): { top: string; side: string } {
  if (sw.kind === 'hr') return { top: 'HOME RUN!', side: `${sw.feet} FT` };
  if (sw.e === null) return { top: sw.kind.toUpperCase(), side: '' };
  return { top: sw.e < BEST_MS ? 'EARLY' : 'LATE', side: '' };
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
