import { describe, expect, it } from 'vitest';
import { generateTries, markerPosition, missFor, totalWithTimeouts, verdict } from '../../src/minigames/timing/logic';

describe('timing logic', () => {
  it('generates five deterministic tries in range with rising speed', () => {
    const a = generateTries(42);
    expect(a).toHaveLength(5);
    expect(generateTries(42)).toEqual(a);
    expect(generateTries(43)).not.toEqual(a);
    for (const t of a) {
      expect(t.center).toBeGreaterThanOrEqual(0.25);
      expect(t.center).toBeLessThanOrEqual(0.75);
    }
    for (let i = 1; i < a.length; i++) expect(a[i]!.speed).toBeGreaterThan(a[i - 1]!.speed);
  });

  it('keeps speed increasing for many seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const t = generateTries(seed);
      for (let i = 1; i < t.length; i++) expect(t[i]!.speed).toBeGreaterThan(t[i - 1]!.speed);
    }
  });

  it('sweeps back and forth as a triangle wave', () => {
    expect(markerPosition(0, 1)).toBe(0);
    expect(markerPosition(500, 1)).toBeCloseTo(0.5);
    expect(markerPosition(1000, 1)).toBeCloseTo(1);
    expect(markerPosition(1500, 1)).toBeCloseTo(0.5);
    expect(markerPosition(2000, 1)).toBeCloseTo(0);
    expect(markerPosition(1000, 2)).toBeCloseTo(0);
  });

  it('calculates the miss', () => {
    expect(missFor(0.5, 0.5)).toBe(0);
    expect(missFor(0.55, 0.5)).toBe(10);
    expect(missFor(0.4, 0.5)).toBe(20);
    expect(missFor(0, 0.75)).toBe(100);
    expect(missFor(1, 0.25)).toBe(100);
  });

  it('totals finished tries and counts unfinished ones as 100', () => {
    expect(totalWithTimeouts([])).toBe(500);
    expect(totalWithTimeouts([10, 20])).toBe(330);
    expect(totalWithTimeouts([0, 0, 0, 0, 0])).toBe(0);
    expect(totalWithTimeouts([100, 100, 100, 100, 100])).toBe(500);
  });

  it('praises small misses', () => {
    expect(verdict(0)).toBe('Perfect!');
    expect(verdict(3)).toBe('Perfect!');
    expect(verdict(50)).not.toBe('Perfect!');
  });
});
