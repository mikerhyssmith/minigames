import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import {
  ALIKE, CALL_MS, CLEAR, EASY, HERDS, KINDS, LAST_MS, MAX_SCORE, ROUND_MS, SCENES, SEEN, SEEN_MS, SLACK_MS, Tally,
  headShows, makeHerds, phaseAt, seenTimes, where,
} from '../../src/minigames/headcount/logic';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919);
// Each seed's herds are dealt once: placing them takes a few ms.
const dealt = new Map<number, ReturnType<typeof makeHerds>>();
const deal = (seed: number): ReturnType<typeof makeHerds> => dealt.get(seed) ?? dealt.set(seed, makeHerds(seed)).get(seed)!;

describe('the herds', { timeout: 30_000 }, () => {
  it('hold as many of the animal as the answer says, all of them come and gone within the run', () => {
    for (const seed of SEEDS) {
      const herds = deal(seed);
      expect(new Set(herds.map((h) => h.target)).size).toBe(HERDS.length);
      herds.forEach((h, i) => {
        const [lo, hi] = HERDS[i]!.target;
        expect(h.count).toBeGreaterThanOrEqual(lo);
        expect(h.count).toBeLessThanOrEqual(hi);
        expect(h.runners.filter((r) => r.kind === h.target)).toHaveLength(h.count);
        for (const r of h.runners) {
          expect(r.at).toBeGreaterThanOrEqual(0);
          expect(where(h.scene, r, HERDS[i]!.run)).toBeNull(); // gone by the end...
          expect(where(h.scene, r, r.at + 800)).not.toBeNull(); // ...having been there
        }
      });
    }
  });
  it('every one to be counted shows its head well enough, for long enough, in every kind of scene', () => {
    const met = new Set<string>();
    for (const seed of SEEDS) {
      deal(seed).forEach((h, i) => {
        met.add(h.scene);
        const times = seenTimes(h, HERDS[i]!.run);
        expect(times).toHaveLength(h.count);
        expect(Math.min(...times), `seed ${seed}, ${h.scene}`).toBeGreaterThanOrEqual(SEEN_MS);
      });
    }
    expect([...met].sort()).toEqual([...SCENES].sort());
    expect(SEEN).toBeGreaterThanOrEqual(0.7);
    expect(SEEN_MS).toBeGreaterThanOrEqual(600);
  });
  it('a head behind scenery, down a hole or off the picture does not count as seen', () => {
    const [h] = makeHerds(1);
    const runner = { ...h!.runners[0]!, at: 0, speed: 100, dir: 1 as const, y: 100 };
    const scene = { ...h!, scene: 'hedges' as const, runners: [runner], scenery: [{ kind: 'sheet' as const, x: 150, y: 100, z: 101 }] };
    expect(headShows(scene, 0, 0)).toBe(0); // still off the side
    expect(headShows(scene, 0, 800)).toBe(1); // in the open, at x 64
    expect(headShows(scene, 0, 1640)).toBe(0); // behind the washing
  });
  it('are three different kinds of scene, an easy one first, harder ones after', () => {
    const thirds = new Set<string>();
    for (const seed of SEEDS) {
      const scenes = deal(seed).map((h) => h.scene);
      expect(new Set(scenes).size).toBe(3);
      expect(EASY).toContain(scenes[0]);
      const rank = scenes.map((s) => SCENES.indexOf(s));
      expect(rank).toEqual([...rank].sort((a, b) => a - b));
      thirds.add(scenes.join());
    }
    expect(thirds.size).toBeGreaterThan(10);
  });
  it('the same for every screen', () => {
    expect(makeHerds(12345)).toEqual(makeHerds(12345));
  });
  it('nobody hides behind anybody in a lane', () => {
    for (const seed of SEEDS) {
      deal(seed).forEach((h, i) => {
        if (h.scene !== 'run' && h.scene !== 'hedges') return;
        for (let t = 0; t < HERDS[i]!.run; t += 500) {
          for (const lane of new Set(h.runners.map((r) => r.y))) {
            const xs = h.runners.filter((r) => r.y === lane).map((r) => where(h.scene, r, t)?.x).filter((x) => x !== undefined).sort((a, b) => a - b);
            xs.forEach((x, n) => n > 0 && expect(x - xs[n - 1]!).toBeGreaterThan(CLEAR - 2));
          }
        }
      });
    }
  });
  it('nobody pops up out of a hole that is taken', () => {
    for (const seed of SEEDS) {
      for (const h of deal(seed).filter((x) => x.scene === 'popups')) {
        h.runners.forEach((r, i) => h.runners.slice(i + 1).forEach((o) => {
          if (r.x === o.x && r.y === o.y) expect(Math.abs(r.at - o.at)).toBeGreaterThan(r.hold);
        }));
      }
    }
  });
  it('start with no lookalikes, and have them later', () => {
    for (const k of KINDS) expect(ALIKE[k]).not.toContain(k);
    const alike = (i: number): number => SEEDS.reduce((sum, s) => { const h = deal(s)[i]!; return sum + h.runners.filter((r) => ALIKE[h.target].includes(r.kind)).length; }, 0);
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
