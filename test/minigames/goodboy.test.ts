import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import {
  AFTER_MS, DURATION_MS, FAST_GAP, FOOLED, HELD, LEAST, MAX_SCORE, PAIR_MS, Pupil, REACH_MS, STUN_MS, SWIPE, TOP,
  type Dir, dirOf, makeThrows, meetAt, worth,
} from '../../src/minigames/goodboy/logic';
import { createRng } from '../../src/shared/rng';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 104729);

describe('the throws', () => {
  it('teach first: left, right, above, then a cucumber', () => {
    for (const seed of SEEDS) {
      const all = makeThrows(seed);
      expect(all.slice(0, 3).map((c) => [c.dir, c.treat])).toEqual([['left', true], ['right', true], ['up', true]]);
      expect(all[3]!.treat).toBe(false);
      expect(all.slice(4, 6).every((c) => c.treat)).toBe(true);
    }
  });
  it('fill the round; a cucumber has the air to itself and never follows another; a pair is two sides', () => {
    let pairs = 0;
    for (const seed of SEEDS) {
      const all = makeThrows(seed);
      expect(all.at(-1)!.end).toBeLessThanOrEqual(DURATION_MS);
      expect(all.at(-1)!.end).toBeGreaterThan(DURATION_MS - 3500);
      all.forEach((c, i) => {
        expect(c.index).toBe(i);
        const before = all[i - 1];
        if (!before) return;
        const gap = c.at - before.at;
        if (gap === PAIR_MS) {
          pairs++;
          expect(c.treat && before.treat).toBe(true);
          expect(c.dir).not.toBe(before.dir);
          expect(c.at - (all[i - 2]?.at ?? -1e9)).toBeGreaterThan(PAIR_MS * 2);
        } else expect(gap).toBeGreaterThanOrEqual(FAST_GAP);
        expect(c.treat || before.treat).toBe(true);
        if (!c.treat) expect(c.at).toBeGreaterThanOrEqual(before.end);
        if (!before.treat) expect(c.at).toBeGreaterThanOrEqual(before.end);
        if (i > 1) expect(c.dir === before.dir && c.dir === all[i - 2]!.dir).toBe(false);
      });
    }
    expect(pairs).toBeGreaterThan(SEEDS.length);
  });
});

describe('swipes', () => {
  const all = makeThrows(5);
  const [a, b, , cuke] = all;
  it('catch what is in reach, from early on until it is on the floor, once', () => {
    const p = new Pupil(all);
    expect(p.swipe('left', a!.at + REACH_MS - 1)).toBeNull();
    expect(p.swipe('left', a!.at + REACH_MS)).toMatchObject({ kind: 'catch', points: TOP });
    expect(p.swipe('left', a!.at + 600)).toBeNull();
    expect(p.swipe('right', b!.end - 1)).toMatchObject({ kind: 'catch', points: LEAST });
    const late = new Pupil(all);
    expect(late.swipe('left', a!.end)).toBeNull();
    expect(worth(b!, b!.at + 650)).toBeLessThan(TOP);
  });
  it('the wrong way gets nothing and uses up the treat', () => {
    const p = new Pupil(all);
    expect(p.swipe('up', a!.at + 400)).toMatchObject({ kind: 'wrong', points: 0 });
    expect(p.swipe('left', a!.at + 500)).toBeNull();
  });
  it('a late swipe in a pair goes to the treat it was meant for', () => {
    for (const seed of SEEDS) {
      const th = makeThrows(seed);
      const i = th.findIndex((c, k) => k > 0 && c.at - th[k - 1]!.at === PAIR_MS);
      if (i < 0) continue;
      const [one, two] = [th[i - 1]!, th[i]!];
      const p = new Pupil(th);
      const when = Math.min(one.end - 1, two.at + REACH_MS + 20);
      expect(p.swipe(one.dir, when)).toMatchObject({ th: one, kind: 'catch' });
      expect(p.swipe(two.dir, two.at + 500)).toMatchObject({ th: two, kind: 'catch' });
      const q = new Pupil(th);
      expect(q.swipe(two.dir, two.at + REACH_MS + 20)).toMatchObject({ th: two, kind: 'catch' });
    }
  });
  it('a cucumber let past pays; bitten it costs, never below nothing, and stops you for a moment', () => {
    const p = new Pupil(all);
    expect(p.tick(cuke!.end - 1)).toEqual([]);
    expect(p.tick(cuke!.end)).toMatchObject([{ kind: 'held', points: HELD }]);
    expect(p.tick(cuke!.end + 1)).toEqual([]);
    const q = new Pupil(all);
    q.swipe('left', a!.at + 300);
    expect(q.swipe(cuke!.dir, cuke!.at + 400)).toMatchObject({ kind: 'bite', points: -Math.min(TOP, FOOLED) });
    expect(q.total).toBe(0);
    expect(STUN_MS).toBeLessThan(600);
    expect(q.swipe('left', cuke!.at + 400 + STUN_MS - 1)).toBeNull();
    expect(q.tick(cuke!.end)).toEqual([]);
  });
  it('a swipe elsewhere at a cucumber loses the reward, and it can still be bitten', () => {
    const p = new Pupil(all);
    const away = (['left', 'right', 'up'] as Dir[]).find((d) => d !== cuke!.dir)!;
    expect(p.swipe(away, cuke!.at + 300)).toMatchObject({ kind: 'wrong' });
    expect(p.tick(cuke!.end)).toEqual([]);
    expect(p.swipe(cuke!.dir, cuke!.at + 500)).toMatchObject({ kind: 'bite' });
  });
  it('the animal meets the thing after its leap and before it is down', () => {
    for (const c of all) {
      for (const t of [c.at + REACH_MS, c.at + 600, c.end - 1]) {
        expect(meetAt(c, t)).toBeGreaterThan(t);
        expect(meetAt(c, t)).toBeLessThanOrEqual(c.end);
      }
    }
    expect(AFTER_MS).toBeGreaterThan(200);
  });
});

// Ways of playing, over many seeds.
type Style = 'good' | 'clumsy' | 'everything' | 'left' | 'idle';
function play(seed: number, style: Style): { score: number; firstSix: number } {
  const rng = createRng(seed ^ 0x5eed);
  const normal = (mean: number, sd: number): number =>
    mean + sd * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const all = makeThrows(seed);
  const p = new Pupil(all);
  const swipes: { t: number; dir: Dir }[] = [];
  for (const c of all) {
    if (style === 'idle' || (!c.treat && (style === 'good' || style === 'clumsy'))) continue;
    const t = c.at + Math.max(REACH_MS, style === 'clumsy' ? normal(550, 150) : normal(350, 80));
    const astray = style === 'clumsy' && rng.next() < 0.1;
    const other = (['left', 'right', 'up'] as Dir[]).filter((d) => d !== c.dir);
    swipes.push({ t, dir: style === 'left' ? 'left' : astray ? rng.pick(other) : c.dir });
  }
  for (const s of swipes.sort((x, y) => x.t - y.t)) {
    p.tick(s.t);
    p.swipe(s.dir, s.t);
  }
  p.tick(DURATION_MS);
  const firstSix = all.filter((c) => c.treat).slice(0, 6).filter((c) => p.results.get(c.index)?.kind === 'catch').length;
  return { score: p.total, firstSix };
}

describe('over 200 seeds', () => {
  const styles: Style[] = ['good', 'clumsy', 'everything', 'left', 'idle'];
  const runs = Object.fromEntries(styles.map((s) => [s, SEEDS.map((seed) => play(seed, s))]));
  const mean = (s: Style): number => runs[s]!.reduce((n, r) => n + r.score, 0) / SEEDS.length;
  it('good beats clumsy beats biting everything beats doing nothing or one thing', () => {
    console.log(styles.map((s) => `${s} ${Math.round(mean(s))} (${Math.min(...runs[s]!.map((r) => r.score))}..${Math.max(...runs[s]!.map((r) => r.score))}, first six ${(runs[s]!.reduce((n, r) => n + r.firstSix, 0) / SEEDS.length).toFixed(1)})`).join('; '));
    expect(mean('good')).toBeGreaterThan(mean('clumsy') * 1.15);
    expect(mean('clumsy')).toBeGreaterThan(mean('everything') * 1.25);
    expect(mean('everything')).toBeGreaterThan(mean('left') * 2);
    expect(mean('everything')).toBeGreaterThan(mean('idle') * 2);
    for (const r of runs.good!) expect(r.score).toBeLessThanOrEqual(MAX_SCORE);
  });
  it('a first-timer catches most of the first six', () => {
    expect(runs.clumsy!.reduce((n, r) => n + r.firstSix, 0) / SEEDS.length).toBeGreaterThan(4.8);
  });
});

it('reads a swipe by its longer side; down is nothing', () => {
  expect(dirOf(0, -(SWIPE - 1))).toBeNull();
  expect([dirOf(5, -40), dirOf(-40, -20), dirOf(40, 0), dirOf(0, 40)]).toEqual(['up', 'left', 'right', null]);
});
it('the meta entry', () => {
  expect(MINIGAMES.goodboy).toMatchObject({ pack: 'animals', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
});
