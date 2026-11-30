// Overcharge rules, pure and seeded. Hold to charge a cell, release to bank
// what is on the meter. Each attempt has a hidden blow limit; still holding at
// the limit and the cell blows, banking nothing. Below the limit the cell
// flickers, more as it gets closer: reading that tell is the skill.

import { createRng } from '../../shared/rng';

export const ATTEMPTS = 3;
export const ATTEMPT_MS = 7000;   // time to press and bank, per attempt
export const RESULT_MS = 1200;    // pause showing the result before the next attempt
export const CHARGE_MS = 6000;    // holding this long would reach 100
export const CURVE = 1.5;         // charge = 100 * (hold / CHARGE_MS) ^ CURVE: accelerating
export const LIMIT_MIN = 35;
export const LIMIT_MAX = 97;
export const TELL_RANGE = 15;     // the tell starts this many points below the limit

// Charge on the meter after holding for holdMs.
export function chargeAt(holdMs: number): number {
  return Math.min(100, 100 * Math.pow(Math.max(0, holdMs) / CHARGE_MS, CURVE));
}

export function buildLimits(seed: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: ATTEMPTS }, () => LIMIT_MIN + rng.int(LIMIT_MAX - LIMIT_MIN + 1));
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const isTelling = (meter: number, limit: number): boolean => meter >= limit - TELL_RANGE;

// 0 when the tell starts, rising to 1 at the limit.
export const tellLevel = (meter: number, limit: number): number => clamp01((meter - (limit - TELL_RANGE)) / TELL_RANGE);

// Deterministic hash of an integer to 0..1.
export function hash01(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// Brightness of the cell during the tell, 1 = steady. A pure function of game
// time and the tell level, so every phone shows the same flicker. Dips are
// shallow and rare at first, then faster, deeper and more frequent.
export function flicker(t: number, level: number): number {
  const cell = 120 - 80 * level;
  const n = Math.floor(t / cell);
  if (hash01(n) >= 0.3 + 0.45 * level) return 1;
  return 1 - (0.3 + 0.6 * level) * (0.5 + 0.5 * hash01(n + 7919));
}

export type AttemptKind = 'bank' | 'blow' | 'timeout';
export type Phase = 'wait' | 'charge' | 'result';
export type ChargeEvent = 'start' | 'bank' | 'blow' | 'timeout' | 'next' | null;

export interface Result {
  kind: AttemptKind;
  value: number;
}

export interface ChargeState {
  limits: number[];
  attempt: number;
  phase: Phase;
  attemptMs: number;   // ms since this attempt began
  holdMs: number;
  meter: number;       // 0..100, real-valued
  resultMs: number;    // ms since the result of this attempt
  down: boolean;       // a press arrived since the last step
  up: boolean;         // a release arrived since the last step
  results: Result[];
  done: boolean;
}

export function createState(seed: number): ChargeState {
  return {
    limits: buildLimits(seed),
    attempt: 0,
    phase: 'wait',
    attemptMs: 0,
    holdMs: 0,
    meter: 0,
    resultMs: 0,
    down: false,
    up: false,
    results: [],
    done: false,
  };
}

export const totalBanked = (s: ChargeState): number => s.results.reduce((a, r) => a + r.value, 0);
export const limitOf = (s: ChargeState): number => s.limits[s.attempt]!;
export const meterInt = (s: ChargeState): number => Math.floor(s.meter);

export function pressDown(s: ChargeState): void {
  if (s.phase === 'wait') s.down = true;
}

export function pressUp(s: ChargeState): void {
  if (s.phase === 'charge' || s.down) s.up = true;
}

function settle(s: ChargeState, kind: AttemptKind, value: number): ChargeEvent {
  s.results.push({ kind, value });
  s.phase = 'result';
  s.resultMs = 0;
  if (kind === 'blow') s.meter = limitOf(s);
  if (s.results.length === ATTEMPTS) s.done = true;
  return kind;
}

// One fixed step. A release is judged against the meter as the last frame
// showed it, so what you saw when you let go is what you bank.
export function step(s: ChargeState, dtMs: number): ChargeEvent {
  if (s.done) return null;
  const down = s.down;
  const up = s.up;
  s.down = false;
  s.up = false;

  if (s.phase === 'result') {
    s.resultMs += dtMs;
    if (s.resultMs < RESULT_MS) return null;
    s.attempt++;
    s.phase = 'wait';
    s.attemptMs = 0;
    s.holdMs = 0;
    s.meter = 0;
    return 'next';
  }

  s.attemptMs += dtMs;
  let ev: ChargeEvent = null;

  if (s.phase === 'wait') {
    if (down) {
      s.phase = 'charge';
      s.holdMs = 0;
      ev = 'start';
    } else if (s.attemptMs >= ATTEMPT_MS) {
      return settle(s, 'timeout', 0);
    } else {
      return null;
    }
  }

  // charging
  if (up) return settle(s, 'bank', Math.floor(s.meter));
  s.holdMs += dtMs;
  s.meter = chargeAt(s.holdMs);
  if (s.meter >= limitOf(s)) return settle(s, 'blow', 0);
  if (s.attemptMs >= ATTEMPT_MS) return settle(s, 'bank', Math.floor(s.meter));
  return ev;
}
