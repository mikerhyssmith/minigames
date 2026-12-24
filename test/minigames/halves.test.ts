import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import {
  ALL_IN_MS, Board, CUT_MS, type Cut, FOODS, type Food, GRID, MAX_ROUND_MS, MAX_SCORE, OPEN_MS, RESULT_MS, SHOW_MS,
  areas, bestCut, cuts, halfway, lineAt, makeFoods, pointsFor, shareOf, side,
} from '../../src/minigames/halves/logic';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const points = (f: Food, cut: Cut): number => (cuts(f, cut) ? pointsFor(shareOf(f, cut)) : 0);

describe('the foods', () => {
  it('are a pizza in the middle and four different others, all on the picture and big enough to cut', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const foods = makeFoods(seed);
      expect(foods).toHaveLength(FOODS);
      expect(foods[0]!.name).toBe('Pizza');
      expect(new Set(foods.map((f) => f.name)).size).toBe(FOODS);
      for (const f of foods) {
        seen.add(f.name);
        expect(f.cells.filter(Boolean).length).toBeGreaterThan(500);
        // nothing runs off the edge
        for (let i = 0; i < GRID; i++) for (const j of [i, i * GRID, i * GRID + GRID - 1, GRID * (GRID - 1) + i]) expect(f.cells[j]).toBeNull();
      }
    }
    expect(seen.size).toBe(10);
  });
  it('are the same for the same seed', () => {
    expect(makeFoods(7).map((f) => f.cells)).toEqual(makeFoods(7).map((f) => f.cells));
  });
});

describe('a cut', () => {
  it('counts every drawn cell on one side or the other, the side the picture parts it to', () => {
    const f = makeFoods(3)[2]!;
    const drawn = f.cells.filter(Boolean).length;
    for (let i = 0; i < 100; i++) {
      const cut = lineAt(i * 0.7, (i % 30) - 15);
      const [a, b] = areas(f, cut);
      expect(a + b).toBe(drawn);
      expect(a).toBe(f.cells.filter((c, k) => c && side(cut, (k % GRID) + 0.5, Math.floor(k / GRID) + 0.5) === 0).length);
    }
  });
  it('must be a real swipe that leaves something on both sides', () => {
    const f = makeFoods(3)[0]!;
    expect(cuts(f, [40, 36, 40, 44])).toBe(false); // too short
    expect(cuts(f, [0, 1, 80, 1])).toBe(false);    // misses the food
    expect(cuts(f, [0, 40, 80, 40])).toBe(true);
  });
  it('scores 100 for half, 5 less a point off, and nothing from 70', () => {
    expect([50, 52, 69, 70, 90].map(pointsFor)).toEqual([100, 90, 5, 0, 0]);
  });
});

describe('a round', () => {
  it('takes the first cut that divides the food, and only for the food that is up', () => {
    const b = new Board(3, ids(2));
    b.handle({ from: 'p1', at: 1000, data: ['h', 0, 0, 1, 80, 1] });   // a miss does not use up the go
    b.handle({ from: 'p1', at: 1100, data: ['h', 1, 0, 40, 80, 40] }); // the next food
    for (const data of [null, 'h', ['h', 0, 0, 40, 80], ['h', 0, 0, 40, 80, '40'], ['h', 0, 0, 40, 80, NaN]]) b.handle({ from: 'p1', at: 1200, data });
    b.handle({ from: 'zz', at: 1200, data: ['h', 0, 0, 40, 80, 40] });
    expect(b.cut(0, 'p1')).toBeNull();
    b.handle({ from: 'p1', at: 1300, data: ['h', 0, 0, 40, 80, 40] });
    b.handle({ from: 'p1', at: 1400, data: ['h', 0, 40, 0, 40, 80] });
    expect(b.cut(0, 'p1')).toEqual([0, 40, 80, 40]);
    expect(b.score('p1')).toBe(b.points(0, 'p1'));
  });
  it('closes soon after the last cut, turns them up worst first, and ends in time with nobody playing', () => {
    const b = new Board(3, ids(3));
    b.handle({ from: 'p2', at: 1000, data: ['h', 0, ...bestCut(b.foods[0]!)] });
    b.handle({ from: 'p3', at: 2000, data: ['h', 0, ...lineAt(0, 20)] });
    expect(b.order(0)).toEqual(['p1', 'p3', 'p2']);
    expect(b.phaseAt(OPEN_MS + CUT_MS - 1)).toMatchObject({ kind: 'cut', food: 0 }); // p1 is waited for
    b.handle({ from: 'p1', at: 3000, data: ['h', 0, ...lineAt(1, 3)] });
    expect(b.phaseAt(3000 + ALL_IN_MS - 1).kind).toBe('cut');
    expect(b.phaseAt(3000 + ALL_IN_MS)).toMatchObject({ kind: 'show', food: 0 });
    expect(b.phaseAt(3000 + ALL_IN_MS + SHOW_MS)).toMatchObject({ kind: 'cut', food: 1 });

    const idle = new Board(9, ids(12));
    expect(idle.phaseAt(MAX_ROUND_MS - 1)).toMatchObject({ kind: 'result', start: MAX_ROUND_MS - RESULT_MS });
    expect(idle.phaseAt(MAX_ROUND_MS).kind).toBe('over');
    expect(MINIGAMES.halves).toMatchObject({ durationMs: MAX_ROUND_MS, scoreRange: [0, MAX_SCORE] });
  });
});

describe('playing well', () => {
  it('can be exact, and beats a careless hand, a habit and luck', () => {
    let r = 1;
    const rand = (): number => (r = (r * 48271) % 2147483647) / 2147483647;
    const off = (sd: number): number => sd * Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
    const total = { good: 0, clumsy: 0, habit: [0, 0, 0, 0], random: 0 };
    const N = 30;
    for (let seed = 0; seed < N; seed++) {
      for (const f of makeFoods(seed)) {
        expect(shareOf(f, bestCut(f))).toBe(50);
        const aimed = (sd: number): number => {
          const a = rand() * Math.PI;
          return points(f, lineAt(a, halfway(f, a)).map((v) => v + off(sd)) as Cut);
        };
        total.good += aimed(1) / N;
        total.clumsy += aimed(4) / N;
        [0, 0.8, 1.6, 2.4].forEach((a, i) => (total.habit[i]! += points(f, lineAt(a, 0)) / N)); // through the middle, always
        total.random += points(f, lineAt(rand() * Math.PI, (rand() - 0.5) * 50)) / N;
      }
    }
    expect(total.good).toBeGreaterThan(420);
    expect(total.clumsy).toBeLessThan(total.good - 60);
    for (const h of total.habit) expect(h).toBeLessThan(total.good * 0.65);
    expect(total.random).toBeLessThan(total.good * 0.35);
  }, 30_000);
});
