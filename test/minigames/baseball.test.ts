import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  CATCH_MS, CURVE_FLIGHT, CHANGEUP_FLIGHT, FIRST_WINDUP_MS, HR_WINDOW_MS, HitBook, PAR_SCORE, PITCHES, PITCH_GAP_MS, PLAY_WINDOW_MS,
  STEP_MS, SWING_MS, WINDUP_MS, adoptOwn, allDecided, arrivalAt, buildRound, createState, fastballFlight, feetOf, finishAt, flightFraction, hrOf,
  judge, parseResult, pitchAt, pressDown, releaseAt, resultMessage, resultSpec, scoreOf, step, swingCloseAt, windupStart, wordsOf,
  type BaseballState,
} from '../../src/minigames/baseball/logic';

// Runs the real state machine to `ms`, pressing at the given times (game time, ascending) as the kit would.
function run(s: BaseballState, ms: number, presses: number[] = [], sent: unknown[][] = []): unknown[][] {
  let i = presses.findIndex((p) => p >= s.t - STEP_MS);
  if (i < 0) i = presses.length;
  while (s.t + STEP_MS / 2 < ms) {
    // a press between the last step and the next one is judged at its own time, then the step runs
    while (i < presses.length && presses[i]! <= s.t + STEP_MS) pressDown(s, presses[i++]!);
    for (const e of step(s)) sent.push(resultMessage(s, e.k));
  }
  return sent;
}

const gauss = (rng: ReturnType<typeof createRng>, sd: number): number => {
  const u = Math.max(1e-9, rng.next());
  return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
};

type Player = (seed: number, rng: ReturnType<typeof createRng>) => number[]; // touch times, one per swing
const arrival = (seed: number, k: number): number => arrivalAt(buildRound(seed), k);

// Strong: knows the pitch type 150 ms into the flight (so its arrival), timing error sd 25 ms.
const strong: Player = (seed, rng) => Array.from({ length: PITCHES }, (_, k) => arrival(seed, k) - SWING_MS + gauss(rng, 25));
// Weak: treats every pitch as a fastball of the current speed, timing error sd 60 ms.
const weak: Player = (seed, rng) => Array.from({ length: PITCHES }, (_, k) => releaseAt(k) + fastballFlight(k) - SWING_MS + gauss(rng, 60));
const idle: Player = () => [];
// A fixed-delay tapper: always swings 400 ms after the windup ends.
const tapper: Player = () => Array.from({ length: PITCHES }, (_, k) => releaseAt(k) + 400);
// A spammer at 10 taps a second through the whole round.
const spammer: Player = () => Array.from({ length: 450 }, (_, i) => i * 100);

function scoreFor(player: Player, seed: number): number {
  const s = createState(seed);
  const presses = player(seed, createRng(seed * 7919 + 13)).sort((a, b) => a - b);
  run(s, 42000, presses);
  return s.total;
}
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 37);
const median = (v: number[]): number => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
const hrs = (p: Player): number[] => SEEDS.map((sd) => hrOf(scoreFor(p, sd)));

describe('numbers', () => {
  it('prints the medians', () => {
    for (const [n, p] of [['strong', strong], ['weak', weak], ['idle', idle], ['tapper', tapper], ['spammer', spammer]] as const) {
      const h = hrs(p);
      const sc = SEEDS.map((sd) => scoreFor(p, sd));
      console.log(n, 'median HR', median(h), 'mean', (h.reduce((a, b) => a + b, 0) / h.length).toFixed(2), 'median score', median(sc));
    }
    expect(PAR_SCORE).toBe(MINIGAMES['baseball']!.par);
    void KIT_STEP_MS; void formatScore; void ResultBook; void CATCH_MS; void CURVE_FLIGHT; void CHANGEUP_FLIGHT; void FIRST_WINDUP_MS;
    void HR_WINDOW_MS; void HitBook; void PITCH_GAP_MS; void PLAY_WINDOW_MS; void WINDUP_MS; void adoptOwn; void allDecided; void feetOf;
    void finishAt; void flightFraction; void judge; void parseResult; void pitchAt; void resultSpec; void scoreOf; void swingCloseAt;
    void windupStart; void wordsOf; void ({} as GameMessage); void ({} as MinigamePlayer);
  });
});
