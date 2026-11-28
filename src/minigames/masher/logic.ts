export type Side = 'left' | 'right';

// Fast thumbs reach 12 taps a second (120 in 10 s), so the finish line sits
// beyond that and the stage's race bar never fills before time is up.
export const TARGET_TAPS = 160;

export interface MasherState {
  taps: number;
  last: Side | null;
}

export function initialMasherState(): MasherState {
  return { taps: 0, last: null };
}

// A tap counts only when it is on the opposite pad from the previous valid tap.
// The first tap may be on either pad. A wrong tap leaves the state unchanged,
// so the player still has to hit the other pad next.
export function applyTap(state: MasherState, side: Side): { state: MasherState; valid: boolean } {
  if (state.last === side) return { state, valid: false };
  return { state: { taps: state.taps + 1, last: side }, valid: true };
}

export function nextSides(state: MasherState): Side[] {
  if (state.last === null) return ['left', 'right'];
  return [state.last === 'left' ? 'right' : 'left'];
}

export function progressFor(taps: number): number {
  return Math.min(1, taps / TARGET_TAPS);
}

// Taps per second over the last windowMs, given ascending tap timestamps.
export function recentRate(tapTimes: readonly number[], now: number, windowMs = 1000): number {
  let count = 0;
  for (let i = tapTimes.length - 1; i >= 0; i--) {
    if (now - (tapTimes[i] as number) > windowMs) break;
    count++;
  }
  return (count * 1000) / windowMs;
}
