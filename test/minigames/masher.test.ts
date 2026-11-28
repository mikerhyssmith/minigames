import { describe, expect, it } from 'vitest';
import { applyTap, initialMasherState, nextSides, progressFor, recentRate, TARGET_TAPS } from '../../src/minigames/masher/logic';
import type { MasherState, Side } from '../../src/minigames/masher/logic';

function play(sides: Side[]): { state: MasherState; valid: boolean[] } {
  let state = initialMasherState();
  const valid: boolean[] = [];
  for (const s of sides) {
    const r = applyTap(state, s);
    state = r.state;
    valid.push(r.valid);
  }
  return { state, valid };
}

describe('masher logic', () => {
  it('counts strictly alternating taps', () => {
    expect(play(['left', 'right', 'left', 'right', 'left']).state.taps).toBe(5);
    expect(play(['right', 'left', 'right']).state.taps).toBe(3);
  });

  it('ignores a repeated side and keeps expecting the other', () => {
    const { state, valid } = play(['left', 'left', 'left', 'right', 'right', 'left']);
    expect(valid).toEqual([true, false, false, true, false, true]);
    expect(state.taps).toBe(3);
    expect(state.last).toBe('left');
  });

  it('suggests the opposite pad next', () => {
    expect(nextSides(initialMasherState())).toEqual(['left', 'right']);
    expect(nextSides(play(['left']).state)).toEqual(['right']);
  });

  it('caps progress at the target', () => {
    expect(progressFor(0)).toBe(0);
    expect(progressFor(TARGET_TAPS / 2)).toBe(0.5);
    expect(progressFor(120)).toBeLessThan(1); // a very fast 10 s run still has room to go
    expect(progressFor(TARGET_TAPS * 3)).toBe(1);
  });

  it('computes the recent tap rate', () => {
    expect(recentRate([100, 400, 900, 1200], 1500)).toBe(2);
    expect(recentRate([], 1500)).toBe(0);
  });
});
