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
export const WINDUP_MS = 1100;     // pitch 1 only; from pitch 2 the windup is seeded between WINDUP_MIN_MS and WINDUP_MAX_MS
export const WINDUP_MIN_MS = 900;
export const WINDUP_MAX_MS = 1400;
export const FIRST_FLIGHT_MS = 600; // pitches 1 and 2: a slow, fixed pitch down the middle
export const MIN_CHANGEUPS = 4;
export const SWING_MS = 120;        // from the touch to the bat meeting the ball
export const HR_WINDOW_MS = 35;     // |e| up to this: a home run (pitches 1 to 9) ...
export const HR_WINDOW_LATE_MS = 25; // ... and on pitches 10 to 12
export const TIGHT_FROM = 9;         // the first (0-based) pitch with the tighter window
export const PLAY_WINDOW_MS = 100;  // |e| up to this: the ball is in play; beyond it a strike
export const CATCH_MS = 80;         // a pitch nobody swung at is decided this long after it arrives
export const HIT_FLIGHT_MS = 600;   // a struck ball's flight on the field map
export const STRIKE_WORD_MS = 1000; // the last word stays up this long before the round is reported finished
export const FENCE_FT = 400;
export const PAR_SCORE = 50000;     // meta.par: five home runs, the weak newcomer's median (test/minigames/baseball.test.ts checks they agree)
export const STEP_MS = 1000 / 60;   // the kit's fixed step (the test checks)
export const EPS = 1e-6;

export type PitchType = 'fastball' | 'changeup' | 'curve';
export const TYPE_NAME: Record<PitchType, string> = { fastball: 'FASTBALL', changeup: 'CHANGEUP', curve: 'CURVEBALL' };

export const windupStart = (k: number): number => FIRST_WINDUP_MS + k * PITCH_GAP_MS;

// The fastball's flight: 600 ms for the first two pitches, then 500 ms falling in a straight line to 420 ms at pitch 12.
export const fastballFlight = (k: number): number => (k < 2 ? FIRST_FLIGHT_MS : Math.round(500 - (80 * (k - 2)) / (PITCHES - 3)));
export const CHANGEUP_FLIGHT = 780;
export const CURVE_FLIGHT = 620;
export const CURVE_DROP = 30;       // u, in the last third of its flight: a picture, the timing is what counts

export interface PitchSpec {
  type: PitchType;
  flight: number;
  windup: number;   // ms from the windup's start to the release: the only thing the seed moves besides the type
}

export interface Round {
  pitches: PitchSpec[];
}

// Pitches 1 and 2 are fixed 600 ms pitches with a 1100 ms windup (never seeded). Pitches 3 to 6: 70% fastball, 20%
// changeup, 10% curve. Pitches 7 to 12: 40%, 35%, 25%: the last third is where the mix gets hard. Then a fix-up: at
// least one changeup in pitches 3 to 6 and at least four in the round. The windup of pitches 3 to 12 is seeded between
// 900 and 1400 ms, so a blind metronome on the 3.4 s schedule has nothing to count on: only the release can be seen.
export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const types: PitchType[] = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = rng.next(); // drawn for every pitch, so the later ones do not depend on how the first two are made
    if (k < 2) {
      types.push('fastball');
      continue;
    }
    const [fast, change] = k < 6 ? [0.7, 0.9] : [0.4, 0.75];
    types.push(u < fast ? 'fastball' : u < change ? 'changeup' : 'curve');
  }
  const windups: number[] = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = rng.next();
    windups.push(k < 1 ? WINDUP_MS : WINDUP_MIN_MS + Math.floor(u * (WINDUP_MAX_MS - WINDUP_MIN_MS + 1)));
  }
  if (!types.slice(2, 6).includes('changeup')) types[2 + rng.int(4)] = 'changeup';
  while (types.filter((t) => t === 'changeup').length < MIN_CHANGEUPS) {
    const open: number[] = [];
    for (let k = 6; k < PITCHES; k++) if (types[k] !== 'changeup') open.push(k);
    types[open[rng.int(open.length)]!] = 'changeup';
  }
  const pitches = types.map((type, k): PitchSpec => ({
    type, windup: windups[k]!,
    flight: type === 'fastball' ? fastballFlight(k) : type === 'changeup' ? CHANGEUP_FLIGHT : CURVE_FLIGHT,
  }));
  return { pitches };
}

export const releaseAt = (round: Round, k: number): number => windupStart(k) + round.pitches[k]!.windup;
export const arrivalAt = (round: Round, k: number): number => releaseAt(round, k) + round.pitches[k]!.flight;
// The first press after the windup ends is the swing, until the ball is in the catcher's mitt.
export const swingCloseAt = (round: Round, k: number): number => arrivalAt(round, k) + CATCH_MS;

// Which pitch's cycle game time t is in: the last whose windup has started (-1 before the first).
export const pitchAt = (t: number): number => Math.min(PITCHES - 1, Math.floor((t - FIRST_WINDUP_MS + EPS) / PITCH_GAP_MS));

// The ball's fraction of its flight at game time t (0 at the pitcher's hand, 1 at the plate), null while not flying.
export function flightFraction(round: Round, k: number, t: number): number | null {
  const r = releaseAt(round, k);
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

// The home-run window of pitch k (0-based): 30 ms, and 25 ms on pitches 10 to 12.
export const hrWindow = (k: number): number => (k >= TIGHT_FROM ? HR_WINDOW_LATE_MS : HR_WINDOW_MS);

// e = touch + 120 ms (the swing) - arrival. Home run: |e| up to the window, 470 ft at e = 0 falling to 400 ft at its
// edge. In play: up to 100 ms, 380 ft falling to 150 ft. Beyond that, a strike. The angle is e / 100 * 45 degrees.
export function judge(touch: number, arrival: number, k = 0): Judged {
  const e = touch + SWING_MS - arrival;
  const a = Math.abs(e);
  const w = hrWindow(k);
  if (a <= w + EPS) {
    return { kind: 'hr', e, feet: Math.round(470 - (70 * a) / w), angle: angleOf(e) };
  }
  if (a <= PLAY_WINDOW_MS + EPS) {
    return { kind: 'play', e, feet: Math.round(380 - (230 * (a - w)) / (PLAY_WINDOW_MS - w)), angle: angleOf(e) };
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
  late?: boolean;        // a pitch nobody swung at, and a tap came after the ball had passed: TOO LATE, not NO SWING
}

export interface BaseballState {
  seed: number;
  round: Round;
  steps: number;
  t: number;
  swings: Array<Swing | null>;
  lateTap: boolean[];       // a press came after pitch k had passed (and before the next windup)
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
    lateTap: Array<boolean>(PITCHES).fill(false),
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
    if (t + EPS < releaseAt(s.round, k)) return; // in this pitch's windup (or before the first): nothing counts
    if (t + EPS >= swingCloseAt(s.round, k)) {
      // After the ball has passed and before the next windup: no swing, but the player did tap (said TOO LATE).
      // Known limit: a reload in the 120 ms between a tap and its result loses that swing (see the kit input comment).
      if (!s.swings[k]?.touch && (k === PITCHES - 1 || t < windupStart(k + 1))) {
        s.lateTap[k] = true;
        const sw = s.swings[k];
        if (sw && sw.touch === null) sw.late = true;
      }
      continue;
    }
    if (s.swings[k]) return; // already swung
    const j = judge(t, arrivalAt(s.round, k), k);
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
      s.swings[k] = { touch: null, kind: 'strike', e: null, feet: 0, angle: 0, resolveAt: swingCloseAt(s.round, k), resolved: false, late: s.lateTap[k] };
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

// What a decided pitch says where it happened: HOME RUN! over A BIT LATE, 404 ft, IN PLAY over EARLY, 309 ft, STRIKE over
// WAY EARLY. The grade is the timing error: PERFECT under 10 ms, A BIT up to 60 ms, plain up to 100 ms, WAY beyond.
export const PERFECT_MS = 10;
export const A_BIT_MS = 60;
export function gradeOf(e: number): string {
  const a = Math.abs(e);
  if (a < PERFECT_MS) return 'PERFECT';
  const side = e < 0 ? 'EARLY' : 'LATE';
  return a <= A_BIT_MS ? `A BIT ${side}` : a <= PLAY_WINDOW_MS ? side : `WAY ${side}`;
}
export function wordsOf(sw: Swing): Words {
  const e = sw.e ?? 0;
  const grade = gradeOf(e);
  if (sw.kind === 'hr') return { top: 'HOME RUN!', bottom: `${sw.touch === null ? '' : `${grade}, `}${sw.feet} ft`, tone: 'good' };
  if (sw.kind === 'play') return { top: 'IN PLAY', bottom: `${sw.touch === null ? '' : `${grade}, `}${sw.feet} ft`, tone: 'warn' };
  if (sw.touch === null) return { top: 'STRIKE', bottom: sw.late ? 'TOO LATE' : 'NO SWING', tone: 'bad' };
  return { top: 'STRIKE', bottom: grade, tone: 'bad' };
}

// The pitch number (1-based) the phones show on their pips and the stage shows in its header, from the one pitch clock:
// it turns over at each windup, never at the previous swing window's close.
export const pitchNumber = (t: number): number => Math.max(0, pitchAt(t)) + 1;

// The first changeup and the first curve of a round (0-based pitch index, -1 for none): the game names these before the
// release and shows the timing bar, so each type is taught the first time it comes.
export function teachPitches(round: Round): { changeup: number; curve: number } {
  return { changeup: round.pitches.findIndex((p) => p.type === 'changeup'), curve: round.pitches.findIndex((p) => p.type === 'curve') };
}

// The stage board's row text: home runs then feet (the tie-break), feet in a fixed width, '6 2451' under 'HR  FT'. Six
// characters, so a name keeps three letters of the board's nine.
export const boardText = (score: number): string => `${hrOf(score)} ${String(feetOf(score)).padStart(4)}`;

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
