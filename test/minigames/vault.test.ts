import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  MIN_LEG, REST_MS, TICKS, TICK_RAD, TUMBLERS,
  buildCombination, currentTarget, currentTurn, displayNumber, finishScore, gap, newState, onTarget, progressOf,
  stepVault, travel, turnDial, unfinishedScore, type VaultState,
} from '../../src/minigames/vault/logic';

const STEP = 1000 / 60;

// Run steps for `ms` of game time from time t, returning the new time.
function rest(s: VaultState, t: number, ms: number): number {
  const steps = Math.round(ms / STEP);
  for (let i = 0; i < steps; i++) {
    t += STEP;
    stepVault(s, STEP, t);
  }
  return t;
}

// Put the dial exactly on the current target.
function setOn(s: VaultState): void {
  s.pos = currentTarget(s);
}

describe('vault combination', () => {
  it('has four targets, 0 to 39, turning right, left, right, left', () => {
    const c = buildCombination(1);
    expect(c.targets).toHaveLength(TUMBLERS);
    expect(c.turns).toEqual(['right', 'left', 'right', 'left']);
    for (const n of c.targets) {
      expect(Number.isInteger(n) && n >= 0 && n < TICKS).toBe(true);
    }
  });

  it('keeps every target well away from the one before it, for many seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const c = buildCombination(seed);
      let last = 0;
      for (const n of c.targets) {
        expect(gap(n, last), `seed ${seed}`).toBeGreaterThanOrEqual(MIN_LEG);
        last = n;
      }
    }
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(buildCombination(9)).toEqual(buildCombination(9));
    expect(buildCombination(9).targets).not.toEqual(buildCombination(10).targets);
  });

  it('measures travel in each direction', () => {
    expect(travel(10, 15, 'right')).toBe(5);
    expect(travel(10, 15, 'left')).toBe(35);
    expect(travel(2, 38, 'left')).toBe(4);
    expect(gap(1, 39)).toBe(2);
  });
});

describe('turning the dial', () => {
  it('turns with clockwise finger movement for a right turn, 1:1 with the angle', () => {
    const s = newState(buildCombination(1));
    expect(currentTurn(s)).toBe('right');
    expect(turnDial(s, TICK_RAD * 3)).toBe('turned');
    expect(s.pos).toBeCloseTo(3);
    expect(displayNumber(s)).toBe(3);
  });

  it('ignores movement in the wrong direction', () => {
    const s = newState(buildCombination(1));
    s.pos = 10;
    expect(turnDial(s, -TICK_RAD * 5)).toBe('wrong');
    expect(s.pos).toBe(10);
  });

  it('turns the other way, with numbers going down, for a left turn', () => {
    const s = newState(buildCombination(1));
    s.open = 1;
    expect(currentTurn(s)).toBe('left');
    s.pos = 10;
    expect(turnDial(s, TICK_RAD * 4)).toBe('wrong');
    expect(s.pos).toBe(10);
    expect(turnDial(s, -TICK_RAD * 4)).toBe('turned');
    expect(s.pos).toBeCloseTo(6);
  });

  it('wraps round the dial', () => {
    const s = newState(buildCombination(1));
    s.pos = 38;
    turnDial(s, TICK_RAD * 4);
    expect(s.pos).toBeCloseTo(2);
    expect(displayNumber(s)).toBe(2);
  });

  it('needs a full lap to come back after overshooting', () => {
    const s = newState(buildCombination(1));
    const target = currentTarget(s);
    s.pos = target + 3; // overshot a right turn by three ticks
    expect(onTarget(s)).toBe(false);
    turnDial(s, -TICK_RAD * 3); // turning back does nothing
    expect(s.pos).toBeCloseTo(target + 3);
    turnDial(s, TICK_RAD * (TICKS - 3)); // all the way round
    expect(s.pos).toBeCloseTo(target % TICKS);
    expect(onTarget(s)).toBe(true);
  });
});

describe('opening tumblers', () => {
  it('opens after 300 ms resting on the target, not before', () => {
    const s = newState(buildCombination(4));
    setOn(s);
    let t = rest(s, 0, REST_MS - 2 * STEP);
    expect(s.open).toBe(0);
    t = rest(s, t, 2 * STEP);
    expect(s.open).toBe(1);
    expect(s.openedAt[0]).toBeCloseTo(t);
    expect(currentTurn(s)).toBe('left');
    expect(s.restMs).toBe(0);
  });

  it('counts a position within half a tick, and not beyond it', () => {
    const s = newState(buildCombination(4));
    s.pos = currentTarget(s) + 0.49;
    expect(onTarget(s)).toBe(true);
    s.pos = currentTarget(s) + 0.52;
    expect(onTarget(s)).toBe(false);
    rest(s, 0, 2000);
    expect(s.open).toBe(0);
  });

  it('starts the rest again if the dial leaves the window', () => {
    const s = newState(buildCombination(4));
    setOn(s);
    const t = rest(s, 0, REST_MS - 3 * STEP);
    s.pos += 1; // nudged off
    rest(s, t, STEP);
    expect(s.restMs).toBe(0);
    setOn(s);
    rest(s, t, REST_MS - 3 * STEP);
    expect(s.open).toBe(0);
  });

  it('does not count passing through the target', () => {
    const s = newState(buildCombination(4));
    const target = currentTarget(s);
    s.pos = target - 4;
    let t = 0;
    for (let i = 0; i < 120; i++) {
      turnDial(s, TICK_RAD * (8 / 120)); // sweep across in two seconds... fast enough
      t += STEP;
      stepVault(s, STEP, t);
    }
    expect(s.open).toBe(0);
  });

  it('opens all four in order and finishes at the last', () => {
    const s = newState(buildCombination(6));
    let t = 0;
    for (let i = 0; i < TUMBLERS; i++) {
      setOn(s);
      t = rest(s, t, REST_MS + STEP);
      expect(s.open).toBe(i + 1);
    }
    expect(s.finishedAt).toBeCloseTo(s.openedAt[3]!);
    expect(progressOf(s)).toBe(1);
    expect(turnDial(s, 1)).toBe('none');
  });
});

describe('vault score and progress', () => {
  it('scores the time of the last tumbler as whole milliseconds', () => {
    expect(finishScore(14823.4)).toBe(14823);
    expect(formatScore('vault', 14820)).toBe('14.82s');
  });

  it('scores the duration plus five seconds per tumbler left when time runs out', () => {
    const s = newState(buildCombination(6));
    const d = MINIGAMES['vault']!.durationMs;
    expect(unfinishedScore(s, d)).toBe(d + 4 * 5000);
    s.open = 3;
    expect(unfinishedScore(s, d)).toBe(d + 5000);
    expect(formatScore('vault', unfinishedScore(s, d))).toBe('Did not finish');
  });

  it('reports progress as tumblers open over four', () => {
    const s = newState(buildCombination(6));
    expect(progressOf(s)).toBe(0);
    s.open = 2;
    expect(progressOf(s)).toBe(0.5);
  });
});
