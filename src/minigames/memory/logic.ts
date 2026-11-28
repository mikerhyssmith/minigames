import { createRng } from '../../shared/rng';

export const PAD_COUNT = 4;
export const SEQUENCE_LENGTH = 40; // far longer than anyone can clear in 25 s
export const LEVELS_FOR_FULL_PROGRESS = 8;
export const LEAD_IN_MS = 700; // pause before a sequence is shown (also covers the buzz)

export function generateSequence(seed: number, length = SEQUENCE_LENGTH): number[] {
  const rng = createRng(seed);
  const out: number[] = [];
  for (let i = 0; i < length; i++) out.push(rng.int(PAD_COUNT));
  return out;
}

// Level 1 has 3 items.
export function levelLength(level: number): number {
  return level + 2;
}

export function levelSequence(sequence: readonly number[], level: number): number[] {
  return sequence.slice(0, levelLength(level));
}

// Time between the start of one flash and the next; a bit faster every level.
export function stepMs(level: number): number {
  return Math.max(380, 760 - (level - 1) * 55);
}

export function flashMs(level: number): number {
  return Math.round(stepMs(level) * 0.65);
}

// Which pad index (position in the shown sequence) is lit sinceShowStart ms
// after the lead-in began, or -1 when none is, plus whether the show is over.
export function showState(level: number, sinceShowStart: number): { lit: number; done: boolean } {
  const t = sinceShowStart - LEAD_IN_MS;
  const count = levelLength(level);
  if (t < 0) return { lit: -1, done: false };
  const step = stepMs(level);
  const i = Math.floor(t / step);
  if (i >= count) return { lit: -1, done: true };
  return { lit: t - i * step < flashMs(level) ? i : -1, done: false };
}

export type TapResult = 'ok' | 'cleared' | 'wrong';

// position = how many items the player has already repeated correctly.
export function checkTap(target: readonly number[], position: number, pad: number): TapResult {
  if (target[position] !== pad) return 'wrong';
  return position + 1 >= target.length ? 'cleared' : 'ok';
}

export function speedBonus(remainingMs: number, durationMs: number): number {
  const r = Math.max(0, Math.min(durationMs, remainingMs));
  return Math.floor((99 * r) / durationMs);
}

export function scoreFor(levelsCleared: number, remainingAtLastClearMs: number, durationMs: number): number {
  if (levelsCleared <= 0) return 0;
  return levelsCleared * 100 + speedBonus(remainingAtLastClearMs, durationMs);
}

export function progressFor(levelsCleared: number): number {
  return Math.min(1, levelsCleared / LEVELS_FOR_FULL_PROGRESS);
}
