// Crack the Vault rules, with no DOM: the seeded combination, how the dial
// turns, when a tumbler opens, and the score. index.ts wires input and drawing.

import { createRng } from '../../shared/rng';

export const TICKS = 40;                    // the dial is numbered 0 to 39
export const TICK_RAD = (Math.PI * 2) / TICKS;
export const TUMBLERS = 4;
export const WINDOW_TICKS = 0.5;            // within half a tick of the target
export const REST_MS = 300;                 // how long it must rest there
export const MIN_LEG = 8;                   // each target is at least this many ticks from the last
export const PENALTY_PER_TUMBLER_MS = 5000;

export type Turn = 'right' | 'left';        // right is clockwise: the numbers go up

export interface Combination {
  targets: number[];
  turns: Turn[];
}

// Circular distance between two dial positions, 0 to 20.
export function gap(a: number, b: number): number {
  const d = Math.abs(a - b) % TICKS;
  return Math.min(d, TICKS - d);
}

// Ticks to travel from `from` to `to` going the given way (0 to <40).
export function travel(from: number, to: number, turn: Turn): number {
  const d = turn === 'right' ? to - from : from - to;
  return ((d % TICKS) + TICKS) % TICKS;
}

// The same seed always gives the same combination. Right, left, right, left.
export function buildCombination(seed: number): Combination {
  const rng = createRng(seed);
  const targets: number[] = [];
  let last = 0; // the dial starts at 0
  for (let i = 0; i < TUMBLERS; i++) {
    let n = rng.int(TICKS);
    while (gap(n, last) < MIN_LEG) n = rng.int(TICKS);
    targets.push(n);
    last = n;
  }
  return { targets, turns: ['right', 'left', 'right', 'left'] };
}

export interface VaultState {
  combo: Combination;
  pos: number;              // dial position in ticks, 0 to <40 (fractional)
  open: number;             // tumblers opened so far
  openedAt: number[];       // game time each opened
  restMs: number;           // time spent on the current target
  finishedAt: number | null;
  wrongAt: number;          // game time of the last movement in the wrong direction
}

export function newState(combo: Combination): VaultState {
  return { combo, pos: 0, open: 0, openedAt: [], restMs: 0, finishedAt: null, wrongAt: -1e9 };
}

export const currentTarget = (s: VaultState): number => s.combo.targets[Math.min(s.open, TUMBLERS - 1)]!;
export const currentTurn = (s: VaultState): Turn => s.combo.turns[Math.min(s.open, TUMBLERS - 1)]!;
export const displayNumber = (s: VaultState): number => Math.round(s.pos) % TICKS;
export const onTarget = (s: VaultState): boolean => gap(s.pos, currentTarget(s)) <= WINDOW_TICKS;

// The finger moved by `angle` radians around the dial centre (positive is
// clockwise on screen). Only movement in the required direction turns the dial.
export function turnDial(s: VaultState, angle: number): 'turned' | 'wrong' | 'none' {
  if (s.finishedAt !== null || angle === 0) return 'none';
  const along = currentTurn(s) === 'right' ? angle : -angle;
  if (along <= 0) return 'wrong';
  const next = s.pos + (along / TICK_RAD) * (currentTurn(s) === 'right' ? 1 : -1);
  s.pos = ((next % TICKS) + TICKS) % TICKS;
  return 'turned';
}

// One 1/60 s step at game time t. Opens the tumbler once the dial has rested
// on the target for REST_MS, then the next target (and direction) is live.
export function stepVault(s: VaultState, dtMs: number, t: number): void {
  if (s.finishedAt !== null) return;
  if (!onTarget(s)) {
    s.restMs = 0;
    return;
  }
  s.restMs += dtMs;
  if (s.restMs >= REST_MS - 1e-6) {
    s.open++;
    s.openedAt.push(t);
    s.restMs = 0;
    if (s.open === TUMBLERS) s.finishedAt = t;
  }
}

export const finishScore = (finishedAt: number): number => Math.round(finishedAt);

// Time ran out: the duration plus five seconds per tumbler still shut.
export function unfinishedScore(s: VaultState, durationMs: number): number {
  return durationMs + (TUMBLERS - s.open) * PENALTY_PER_TUMBLER_MS;
}

export const progressOf = (s: VaultState): number => s.open / TUMBLERS;
