import { createRng } from '../../shared/rng';

export const TRIES = 5;
export const TRY_TIMEOUT_MS = 3000;
export const TIMEOUT_MISS = 100;
export const RESULT_SHOW_MS = 600;
// Half the bar is the largest possible distance from a target at the centre range.
const MAX_DISTANCE = 0.5;

export interface TimingTry {
  center: number; // 0.25..0.75
  speed: number;  // bar lengths per second (a full there-and-back takes 2 / speed)
}

export function generateTries(seed: number): TimingTry[] {
  const rng = createRng(seed);
  const tries: TimingTry[] = [];
  for (let i = 0; i < TRIES; i++) {
    const center = 0.25 + rng.next() * 0.5;
    // Each try is at least 0.1 faster than the one before.
    const speed = 0.5 + i * 0.2 + rng.next() * 0.1;
    tries.push({ center, speed });
  }
  return tries;
}

// Triangle wave: 0 -> 1 -> 0 -> ..., starting at the left end.
export function markerPosition(elapsedMs: number, speed: number): number {
  const phase = ((((elapsedMs / 1000) * speed) % 2) + 2) % 2;
  return phase <= 1 ? phase : 2 - phase;
}

export function missFor(marker: number, target: number): number {
  return Math.min(TIMEOUT_MISS, Math.round((Math.abs(marker - target) / MAX_DISTANCE) * 100));
}

// Sum of finished tries plus 100 for each try not finished.
export function totalWithTimeouts(misses: readonly number[]): number {
  const unfinished = Math.max(0, TRIES - misses.length);
  return misses.reduce((a, b) => a + b, 0) + unfinished * TIMEOUT_MISS;
}

export function verdict(miss: number): string {
  if (miss <= 3) return 'Perfect!';
  if (miss <= 10) return 'Great!';
  if (miss <= 25) return 'Good';
  if (miss < TIMEOUT_MISS) return 'Not quite';
  return 'Too slow!';
}
