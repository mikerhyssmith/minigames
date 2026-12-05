// Home Run Derby rules: pure, seeded, no DOM and no kit drawing. Twelve pitches on a shared schedule, one swing a
// pitch, judged at the touch. Everything is a function of the seed and game time, so every phone faces the same
// pitch at the same moment and a swing at the same time gives the same result.
//
// Rivals are pictures: nothing here reads another player's message except HitBook (below), which only the drawing
// uses.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the schedule (game time, ms)
export const PITCHES = 12;
export const FIRST_WINDUP_MS = 800;
export const PITCH_GAP_MS = 3400;   // pitch k's windup starts at 800 + k * 3400, on every phone at once
export const WINDUP_MS = 1100;
export const SWING_MS = 120;        // from the touch to the bat meeting the ball
export const HR_WINDOW_MS = 35;     // |e| up to this: a home run
export const PLAY_WINDOW_MS = 100;  // |e| up to this: the ball is in play; beyond it a strike
export const CATCH_MS = 80;         // a pitch nobody swung at is decided this long after it arrives
export const HIT_FLIGHT_MS = 600;   // a struck ball's flight on the field map
export const STRIKE_WORD_MS = 1000; // the last word stays up this long before the round is reported finished
export const FENCE_FT = 400;
export const PAR_SCORE = 40000;     // meta.par: four home runs (test/minigames/baseball.test.ts checks they agree)
export const STEP_MS = 1000 / 60;   // the kit's fixed step (the test checks)
export const EPS = 1e-6;

export type PitchType = 'fastball' | 'changeup' | 'curve';
export const TYPE_NAME: Record<PitchType, string> = { fastball: 'FASTBALL', changeup: 'CHANGEUP', curve: 'CURVEBALL' };

export const windupStart = (k: number): number => FIRST_WINDUP_MS + k * PITCH_GAP_MS;
export const releaseAt = (k: number): number => windupStart(k) + WINDUP_MS;

// The fastball's flight: 520 ms for the first two pitches, then falling in a straight line to 420 ms at pitch 12.
export const fastballFlight = (k: number): number => (k < 2 ? 520 : Math.round(520 - (100 * k) / (PITCHES - 1)));
export const CHANGEUP_FLIGHT = 780;
export const CURVE_FLIGHT = 620;
export const CURVE_DROP = 30;       // u, in the last third of its flight: a picture, the timing is what counts

export interface PitchSpec {
  type: PitchType;
  flight: number;
}

export interface Round {
  pitches: PitchSpec[];
}

// Pitches 1 and 2 are fixed fastballs (never seeded). Pitches 3 to 6: 70% fastball, 20% changeup, 10% curve.
// Pitches 7 to 12: 40%, 35%, 25%: the last third is where the mix gets hard.
export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const pitches: PitchSpec[] = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = rng.next(); // drawn for every pitch, so the later ones do not depend on how the first two are made
    if (k < 2) {
      pitches.push({ type: 'fastball', flight: fastballFlight(k) });
      continue;
    }
    const [fast, change] = k < 6 ? [0.7, 0.9] : [0.4, 0.75];
    const type: PitchType = u < fast ? 'fastball' : u < change ? 'changeup' : 'curve';
    pitches.push({ type, flight: type === 'fastball' ? fastballFlight(k) : type === 'changeup' ? CHANGEUP_FLIGHT : CURVE_FLIGHT });
  }
  return { pitches };
}

export const arrivalAt = (round: Round, k: number): number => releaseAt(k) + round.pitches[k]!.flight;
// The first press after the windup ends is the swing, until the ball is in the catcher's mitt.
export const swingCloseAt = (round: Round, k: number): number => arrivalAt(round, k) + CATCH_MS;

// Which pitch's cycle game time t is in: the last whose windup has started (-1 before the first).
export const pitchAt = (t: number): number => Math.min(PITCHES - 1, Math.floor((t - FIRST_WINDUP_MS + EPS) / PITCH_GAP_MS));

// The ball's fraction of its flight at game time t (0 at the pitcher's hand, 1 at the plate), null while not flying.
export function flightFraction(round: Round, k: number, t: number): number | null {
  const r = releaseAt(k);
  if (t < r) return null;
  const f = (t - r) / round.pitches[k]!.flight;
  return f > 1 ? null : f;
}

// ---------------------------------------------------------------- judging a swing
export type Outcome = 'hr' | 'play' | 'strike';

export interface Judged {
  kind: Outcome;
  e: number;       // the error in ms: negative is early
  feet: number;    // 0 for a strike
  angle: number;   // whole degrees, negative is pulled to left field, 0 for a strike
}

// e = touch + 120 ms (the swing) - arrival. Home run: |e| up to 35 ms, 470 ft at e = 0 falling to 400 ft. In play:
// up to 100 ms, 380 ft falling to 150 ft. Beyond that, a strike. The angle is e / 100 * 45 degrees.
export function judge(touch: number, arrival: number): Judged {
  const e = touch + SWING_MS - arrival;
  const a = Math.abs(e);
  if (a <= HR_WINDOW_MS + EPS) {
    return { kind: 'hr', e, feet: Math.round(470 - (70 * a) / HR_WINDOW_MS), angle: angleOf(e) };
  }
  if (a <= PLAY_WINDOW_MS + EPS) {
    return { kind: 'play', e, feet: Math.round(380 - (230 * (a - HR_WINDOW_MS)) / (PLAY_WINDOW_MS - HR_WINDOW_MS)), angle: angleOf(e) };
  }
  return { kind: 'strike', e, feet: 0, angle: 0 };
}
export const angleOf = (e: number): number => Math.sign(e) * Math.min(45, Math.round((Math.abs(e) / 100) * 45)) + 0;

// ---------------------------------------------------------------- scoring
// homeRuns * 10000 + total feet (every ball in play, home runs included).
export const HR_FEET = 400; // a result with at least this many feet is a home run (a ball in play is at most 380)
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
export const feetOf = (score: number): number => score % 10000;

// ---------------------------------------------------------------- the round's state
export interface Swing {
  touch: number | null;  // game time of the press; null for a pitch nobody swung at
  kind: Outcome;         // a swing that misses is a strike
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
  everSwung: boolean;
  inputAt: number;          // game time of the last press (for bringing the hint back)
  lastResolved: number;     // the pitch decided last (-1 for none)
}

export type BaseballEvent = { kind: 'result'; k: number };

export function createState(seed: number): BaseballState {
  return {
    seed, round: buildRound(seed), steps: 0, t: 0,
    swings: Array<Swing | null>(PITCHES).fill(null),
    sent: Array<boolean>(PITCHES).fill(false),
    total: 0, everSwung: false, inputAt: 0, lastResolved: -1,
  };
}

export const decided = (s: BaseballState): number => s.swings.filter((x) => x?.resolved).length;
export const hrCount = (s: BaseballState): number => hrOf(s.total);
// The round is over when every pitch is decided and the last word has had its moment.
export const finishAt = (s: BaseballState): number => Math.max(...s.swings.map((x) => x?.resolveAt ?? 0)) + STRIKE_WORD_MS;
export const allDecided = (s: BaseballState): boolean => decided(s) === PITCHES;

// Finger down at game time t, judged at the touch. The first press after the windup ends is the swing; one swing a
// pitch; a press in a windup, or after the ball has passed, does nothing.
export function pressDown(s: BaseballState, t: number): void {
  if (t < 0) return;
  for (let k = 0; k < PITCHES; k++) {
    if (t + EPS < releaseAt(k)) return; // in this pitch's windup (or before the first): nothing counts
    if (t + EPS >= swingCloseAt(s.round, k)) continue;
    if (s.swings[k]) return; // already swung
    const j = judge(t, arrivalAt(s.round, k));
    // a hit is decided when the bat meets the ball; a miss when the ball has passed
    const resolveAt = j.kind === 'strike' ? Math.max(t + SWING_MS, arrivalAt(s.round, k)) : t + SWING_MS;
    s.swings[k] = { touch: t, kind: j.kind, e: j.e, feet: j.feet, angle: j.angle, resolveAt, resolved: false };
    s.everSwung = true;
    s.inputAt = t;
    return;
  }
}

function resolve(s: BaseballState, k: number): void {
  const sw = s.swings[k]!;
  sw.resolved = true;
  s.total = scoreOf(s.swings.filter((x) => x?.resolved));
  s.lastResolved = k;
}

// Advance one fixed step. Returns what happened, in order.
export function step(s: BaseballState, dtMs = STEP_MS): BaseballEvent[] {
  void dtMs;
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: BaseballEvent[] = [];
  for (let k = 0; k < PITCHES; k++) {
    if (!s.swings[k] && s.t + EPS >= swingCloseAt(s.round, k)) {
      s.swings[k] = { touch: null, kind: 'strike', e: null, feet: 0, angle: 0, resolveAt: swingCloseAt(s.round, k), resolved: false };
    }
    const sw = s.swings[k];
    if (sw && !sw.resolved && s.t + EPS >= sw.resolveAt) {
      resolve(s, k);
      if (!s.sent[k]) {
        s.sent[k] = true;
        events.push({ kind: 'result', k });
      }
    }
  }
  return events;
}

// ---------------------------------------------------------------- results on the channel
// ['r', pitch, feet, angle, total] when a pitch is decided, a strike (feet 0) and a pitch nobody swung at included,
// so every player has a result for every pitch. total is the sender's score after it.
export const RESULT_TAG = 'r';

export function resultMessage(s: BaseballState, k: number): unknown[] {
  const sw = s.swings[k]!;
  return [RESULT_TAG, k + 1, sw.feet, sw.angle, s.total];
}

export interface ParsedResult {
  pitch: number;   // 1..12
  feet: number;    // 0 for a strike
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
  const kind: Outcome = isHr(r.feet) ? 'hr' : r.feet > 0 ? 'play' : 'strike';
  s.swings[k] = { touch: null, kind, e: null, feet: r.feet, angle: r.angle, resolveAt: at, resolved: true };
  s.sent[k] = true;
  s.everSwung = true;
  s.total = Math.max(scoreOf(s.swings.filter((x) => x?.resolved)), 0);
  s.lastResolved = Math.max(s.lastResolved, k);
}

// ---------------------------------------------------------------- the words (T5)
export type Tone = 'good' | 'warn' | 'bad';
export interface Words {
  top: string;
  bottom: string;
  tone: Tone;
}

// What a decided pitch says where it happened: HOME RUN! over 431 ft, IN PLAY over 262 ft, STRIKE over EARLY or LATE
// (or NO SWING).
export function wordsOf(sw: Swing): Words {
  if (sw.kind === 'hr') return { top: 'HOME RUN!', bottom: `${sw.feet} ft`, tone: 'good' };
  if (sw.kind === 'play') return { top: 'IN PLAY', bottom: `${sw.feet} ft`, tone: 'warn' };
  if (sw.touch === null) return { top: 'STRIKE', bottom: 'NO SWING', tone: 'bad' };
  return { top: 'STRIKE', bottom: (sw.e ?? 0) < 0 ? 'EARLY' : 'LATE', tone: 'bad' };
}

// ---------------------------------------------------------------- what everyone has hit (pictures only)
export interface Hit {
  pitch: number;   // 1..12
  feet: number;    // 0: a strike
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

  // The balls this player hit on `pitch` (1..12), nothing for a strike.
  hitOn(id: string, pitch: number): Hit | null {
    const h = this.of(id).find((x) => x.pitch === pitch);
    return h && h.feet > 0 ? h : null;
  }
}
