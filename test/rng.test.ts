import { describe, expect, it } from 'vitest';
import { createRng } from '../src/shared/rng';

describe('createRng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
  });
  it('differs between seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });
  it('next is in [0,1) and int in range', () => {
    const r = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const n = r.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
      const k = r.int(5);
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThan(5);
    }
  });
  it('shuffle is a deterministic permutation and does not mutate', () => {
    const src = [1, 2, 3, 4, 5, 6];
    const s1 = createRng(9).shuffle(src);
    const s2 = createRng(9).shuffle(src);
    expect(s1).toEqual(s2);
    expect([...s1].sort()).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('pick returns an element', () => {
    expect(['a', 'b', 'c']).toContain(createRng(3).pick(['a', 'b', 'c']));
  });
});
