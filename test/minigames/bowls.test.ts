import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { ALL_IN_MS, Kennel, MAX_ROUND_MS, MAX_SCORE, MEALS, OPEN_MS, PICK_MS, RESULT_MS, SHOW_MS, bowlsFor, makeMeals } from '../../src/minigames/bowls/logic';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('the meals', () => {
  it('always have a 10, no empty bowl, and the same number of bowls', () => {
    for (let n = 3; n <= 12; n++) {
      for (let seed = 0; seed < 50; seed++) {
        const meals = makeMeals(seed, n);
        expect(meals).toHaveLength(MEALS);
        for (const m of meals) {
          expect(m).toHaveLength(bowlsFor(n));
          expect(Math.max(...m)).toBe(10);
          expect(Math.min(...m)).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });
});

describe('a round', () => {
  it('alone eats the lot, together nobody eats, and not picking eats nothing', () => {
    const k = new Kennel(3, ids(4));
    k.handle({ from: 'p1', at: 1000, data: ['p', 0, 0] });
    k.handle({ from: 'p2', at: 1100, data: ['p', 0, 1] });
    k.handle({ from: 'p3', at: 1200, data: ['p', 0, 1] });
    expect(ids(4).map((id) => k.won(0, id))).toEqual([k.meals[0]![0], 0, 0, 0]);
    expect(k.at(0, 1)).toEqual(['p2', 'p3']);
    expect(k.phaseAt(OPEN_MS + PICK_MS - 1)).toMatchObject({ kind: 'pick', meal: 0 }); // p4 is waited for
    expect(k.phaseAt(OPEN_MS + PICK_MS)).toMatchObject({ kind: 'show', meal: 0 });
  });
  it('closes soon after everyone is in; a pick can change until then, which does not hold it open', () => {
    const k = new Kennel(3, ids(3));
    for (const [i, id] of ids(3).entries()) k.handle({ from: id, at: 1000 + i, data: ['p', 0, i] });
    const end = 1002 + ALL_IN_MS;
    k.handle({ from: 'p1', at: 1500, data: ['p', 0, 3] });
    expect(k.pick(0, 'p1')).toBe(3);
    expect(k.phaseAt(end - 1).kind).toBe('pick');
    expect(k.phaseAt(end)).toMatchObject({ kind: 'show', meal: 0 });
    k.handle({ from: 'p1', at: end + 5, data: ['p', 0, 0] });
    expect(k.pick(0, 'p1')).toBe(3);
    expect(k.phaseAt(end + SHOW_MS)).toMatchObject({ kind: 'pick', meal: 1 });
  });
  it('ignores the wrong meal, bowls that are not there, strangers and rubbish', () => {
    const k = new Kennel(3, ids(3));
    for (const data of [['p', 1, 0], ['p', 0, 99], ['p', 0, -1], ['p', 0, 0.5], ['p', 0, '1'], null, 'p']) k.handle({ from: 'p1', at: 1000, data });
    k.handle({ from: 'zz', at: 1000, data: ['p', 0, 0] });
    expect(k.at(0, 0)).toEqual([]);
  });
  it('ends in time with nobody playing, and never scores over the range', () => {
    const k = new Kennel(9, ids(12));
    expect(k.overAt).toBe(MAX_ROUND_MS);
    expect(k.phaseAt(MAX_ROUND_MS - 1)).toMatchObject({ kind: 'result', start: MAX_ROUND_MS - RESULT_MS });
    expect(k.phaseAt(MAX_ROUND_MS).kind).toBe('over');
    expect(MINIGAMES.bowls).toMatchObject({ durationMs: MAX_ROUND_MS, scoreRange: [0, MAX_SCORE], minPlayers: 3 });
  });
});
