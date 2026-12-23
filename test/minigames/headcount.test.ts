import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import {
  ALIKE, CALL_MS, CLEAR, HERDS, KINDS, LAST_MS, MAX_SCORE, ROUND_MS, SLACK_MS, Tally, makeHerds, phaseAt, runnerX,
} from '../../src/minigames/headcount/logic';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919);

describe('the herds', () => {
  it('hold as many of the animal as the answer says, all seen from side to side within the run', () => {
    for (const seed of SEEDS) {
      const herds = makeHerds(seed);
      expect(new Set(herds.map((h) => h.target)).size).toBe(HERDS.length);
      herds.forEach((h, i) => {
        expect(h.runners.filter((r) => r.kind === h.target)).toHaveLength(h.count);
        for (const r of h.runners) {
          expect(r.at).toBeGreaterThanOrEqual(0);
          expect(runnerX(r, HERDS[i]!.run)).toBeNull(); // gone by the end...
          expect(runnerX(r, r.at + 1500)).not.toBeNull(); // ...having been there
        }
      });
    }
  });
  it('nobody hides behind anybody in a lane', () => {
    for (const seed of SEEDS) {
      makeHerds(seed).forEach((h, i) => {
        for (let t = 0; t < HERDS[i]!.run; t += 500) {
          for (let lane = 0; lane < 4; lane++) {
            const xs = h.runners.filter((r) => r.lane === lane).map((r) => runnerX(r, t)).filter((x) => x !== null).sort((a, b) => a - b);
            xs.forEach((x, n) => n > 0 && expect(x - xs[n - 1]!).toBeGreaterThan(CLEAR - 1));
          }
        }
      });
    }
  });
  it('start with no lookalikes, and have them later', () => {
    for (const k of KINDS) expect(ALIKE[k]).not.toContain(k);
    const alike = (i: number): number => SEEDS.reduce((sum, s) => { const h = makeHerds(s)[i]!; return sum + h.runners.filter((r) => ALIKE[h.target].includes(r.kind)).length; }, 0);
    expect(alike(0)).toBe(0);
    expect(alike(2)).toBeGreaterThan(alike(1));
  });
});

describe('the count', () => {
  it('spot on 100, one out 50, two out 20, otherwise nothing; the last click counts', () => {
    const t = new Tally(4, ['a', 'b', 'c', 'd', 'e']);
    const { count } = t.herds[0]!;
    const say = (from: string, n: number, at = 5000): void => t.handle({ from, at, data: ['n', 0, n] });
    say('a', count + 1);
    say('a', count, 6000);
    say('b', count - 1);
    say('c', count + 2);
    say('d', count + 3);
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => t.score(id))).toEqual([100, 50, 20, 0, 0]);
    expect(t.answer(0, 'e')).toBeNull();
  });
  it('closes with the herd, a click under way let in; the wrong herd, strangers and rubbish are ignored', () => {
    const t = new Tally(4, ['a']);
    const end = CALL_MS + HERDS[0].run + LAST_MS;
    t.handle({ from: 'a', at: end + SLACK_MS, data: ['n', 0, 6] });
    t.handle({ from: 'a', at: end + SLACK_MS + 1, data: ['n', 0, 7] });
    for (const data of [['n', 1, 5], ['n', 9, 5], ['n', 0, -1], ['n', 0, 2.5], ['n', 0, '3'], ['n', 'x', 3], null]) t.handle({ from: 'a', at: 5000, data });
    t.handle({ from: 'z', at: 5000, data: ['n', 0, 5] });
    expect([t.answer(0, 'a'), t.answer(1, 'a'), t.answer(0, 'z')]).toEqual([6, null, null]);
  });
});

it('the show, and the meta entry', () => {
  const kinds: string[] = [];
  for (let t = 0; t < ROUND_MS; t += 100) if (phaseAt(t).kind !== kinds.at(-1)) kinds.push(phaseAt(t).kind);
  expect(kinds).toEqual([...HERDS.flatMap(() => ['call', 'run', 'last', 'show']), 'result']);
  expect(phaseAt(ROUND_MS).kind).toBe('over');
  expect(MINIGAMES.headcount).toMatchObject({ pack: 'animals', scoreRange: [0, MAX_SCORE] });
  expect(MINIGAMES.headcount!.durationMs).toBeGreaterThanOrEqual(ROUND_MS);
});
