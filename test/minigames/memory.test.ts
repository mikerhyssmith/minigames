import { describe, expect, it } from 'vitest';
import {
  checkTap,
  flashMs,
  generateSequence,
  levelLength,
  levelSequence,
  progressFor,
  scoreFor,
  showState,
  speedBonus,
  stepMs,
  LEAD_IN_MS,
} from '../../src/minigames/memory/logic';

describe('memory logic', () => {
  it('generates a deterministic sequence of pads 0..3', () => {
    const a = generateSequence(7);
    expect(generateSequence(7)).toEqual(a);
    expect(generateSequence(8)).not.toEqual(a);
    expect(a.every((p) => Number.isInteger(p) && p >= 0 && p <= 3)).toBe(true);
  });

  it('level n shows the first n + 2 items', () => {
    const seq = generateSequence(5);
    expect(levelLength(1)).toBe(3);
    expect(levelSequence(seq, 1)).toEqual(seq.slice(0, 3));
    expect(levelSequence(seq, 6)).toEqual(seq.slice(0, 8));
    expect(levelSequence(seq, 6).slice(0, 3)).toEqual(levelSequence(seq, 1));
  });

  it('flashes get faster each level but stay readable', () => {
    expect(stepMs(2)).toBeLessThan(stepMs(1));
    expect(stepMs(30)).toBeGreaterThanOrEqual(380);
    expect(flashMs(1)).toBeLessThan(stepMs(1));
  });

  it('plays the show on a timeline', () => {
    expect(showState(1, 0)).toEqual({ lit: -1, done: false });
    expect(showState(1, LEAD_IN_MS + 10)).toEqual({ lit: 0, done: false });
    expect(showState(1, LEAD_IN_MS + stepMs(1) + 10)).toEqual({ lit: 1, done: false });
    expect(showState(1, LEAD_IN_MS + flashMs(1) + 5)).toEqual({ lit: -1, done: false });
    expect(showState(1, LEAD_IN_MS + 3 * stepMs(1)).done).toBe(true);
  });

  it('checks taps against the target', () => {
    const target = [2, 0, 3];
    expect(checkTap(target, 0, 2)).toBe('ok');
    expect(checkTap(target, 1, 0)).toBe('ok');
    expect(checkTap(target, 2, 3)).toBe('cleared');
    expect(checkTap(target, 1, 1)).toBe('wrong');
  });

  it('scores levels * 100 plus a speed bonus under 100', () => {
    expect(scoreFor(0, 20000, 25000)).toBe(0);
    expect(scoreFor(3, 25000, 25000)).toBe(399);
    expect(scoreFor(3, 12500, 25000)).toBe(349);
    expect(scoreFor(3, 0, 25000)).toBe(300);
    expect(scoreFor(2, -50, 25000)).toBe(200);
    expect(speedBonus(25000, 25000)).toBe(99);
    expect(Math.floor(scoreFor(4, 9999, 25000) / 100)).toBe(4);
  });

  it('caps progress at 8 levels', () => {
    expect(progressFor(0)).toBe(0);
    expect(progressFor(4)).toBe(0.5);
    expect(progressFor(12)).toBe(1);
  });
});
