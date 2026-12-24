import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  BAR, BEAT, Board, DURATION_MS, FULL_MS, HALF, MAX_SCORE, OFFSET, OUT_MS, type Menu, makeMenu, pieces, worth,
} from '../../src/minigames/chop/logic';
import { createRng } from '../../src/shared/rng';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 104729);

describe('the lines', () => {
  it('fall on the tune, seen well before the first and ending in time to see it', () => {
    for (const seed of SEEDS) {
      const { lines } = makeMenu(seed);
      for (const at of lines) expect(Math.abs((at - OFFSET) / HALF - Math.round((at - OFFSET) / HALF))).toBeLessThan(0.01);
      expect(lines[0]).toBeGreaterThanOrEqual(1600);
      expect(lines.at(-1)).toBeLessThanOrEqual(38700);
      expect(lines.at(-1)).toBeGreaterThan(DURATION_MS - 3000);
    }
  });
  it('start with four slow single chops and never run more than four half beats', () => {
    for (const seed of SEEDS) {
      const { lines } = makeMenu(seed);
      for (let i = 1; i < 4; i++) expect(Math.abs(lines[i]! - lines[i - 1]! - 2 * BEAT)).toBeLessThanOrEqual(1);
      let run = 1;
      for (let i = 1; i < lines.length; i++) {
        run = lines[i]! - lines[i - 1]! < HALF + 2 ? run + 1 : 1;
        expect(run).toBeLessThanOrEqual(4);
      }
      expect(lines.filter((at) => at > OFFSET + 20 * BAR).length).toBeGreaterThan(lines.filter((at) => at < OFFSET + 5 * BAR).length);
    }
  });
  it('are each on one vegetable, and the vegetables do not touch', () => {
    for (const seed of SEEDS) {
      const { lines, vegs } = makeMenu(seed);
      for (const at of lines) expect(vegs.filter((v) => at > v.lead && at < v.tail)).toHaveLength(1);
      vegs.slice(1).forEach((v, i) => expect(v.lead).toBeGreaterThan(vegs[i]!.tail + 50));
    }
  });
});

describe('a chop', () => {
  const lines = [1000, 1200];
  it('is worth everything near the line, less further off, nothing at all beyond', () => {
    expect([worth(0), worth(-FULL_MS), worth(OUT_MS)]).toEqual([1, 1, 0]);
    expect(worth(80)).toBeGreaterThan(worth(100));
    const b = new Board(lines);
    expect(b.chop(1000)).toMatchObject({ kind: 'perfect', line: 0 });
    expect(b.chop(1200 + 90)).toMatchObject({ kind: 'ok', line: 1 });
  });
  it('at nothing, or at a line already cut, costs', () => {
    const b = new Board(lines);
    b.chop(1000);
    expect(b.chop(1010)).toMatchObject({ kind: 'stray' });
    expect(b.score()).toBeLessThan(500);
    expect(new Board(lines).chop(500)).toMatchObject({ kind: 'stray', line: -1 });
  });
  it('cuts the vegetable where it was made: the picture and the score are the same number', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const { lines: all, vegs } = makeMenu(seed);
      const rng = createRng(seed);
      const b = new Board(all);
      for (const at of all) if (rng.next() < 0.8) b.chop(at + rng.int(160) - 80);
      for (const veg of vegs) {
        const cuts = pieces(veg, b.chops).slice(1).map((p) => p[0]);
        all.forEach((at, i) => {
          if (at <= veg.lead || at >= veg.tail) return;
          const near = cuts.some((t) => Math.abs(t - at) <= 80);
          expect(near).toBe(b.hit.has(i)); // a missed line stays uncut: two slices in one
        });
        expect(pieces(veg, b.chops).at(-1)![1]).toBe(veg.tail);
      }
    }
  });
});

// Ways of playing, over many seeds.
function play(seed: number, taps: (menu: Menu, normal: (mean: number, sd: number) => number) => number[]): number {
  const rng = createRng(seed ^ 0x5eed);
  const normal = (mean: number, sd: number): number =>
    mean + sd * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const menu = makeMenu(seed);
  const b = new Board(menu.lines);
  for (const t of taps(menu, normal).sort((x, y) => x - y)) b.chop(t);
  return b.score();
}
const every = (ms: number, from = 0): number[] => Array.from({ length: Math.floor((DURATION_MS - from) / ms) }, (_, i) => from + i * ms);
const mean = (taps: Parameters<typeof play>[1]): number => SEEDS.reduce((n, s) => n + play(s, taps), 0) / SEEDS.length;

describe('over 200 seeds', () => {
  const good = mean((m, n) => m.lines.map((l) => n(l, 25)));
  const ordinary = mean((m, n) => m.lines.map((l) => n(l + 20, 55)));
  const clumsy = mean((m, n) => m.lines.map((l) => n(l, 110)));
  it('good beats ordinary beats clumsy beats doing nothing', () => {
    expect(good).toBeGreaterThan(900);
    expect(ordinary).toBeGreaterThan(600);
    expect(ordinary).toBeLessThan(800);
    expect(clumsy).toBeLessThan(ordinary - 200);
    expect(clumsy).toBeGreaterThan(200);
    expect(mean(() => [])).toBe(0);
    for (const s of SEEDS) expect(play(s, (m) => [...m.lines])).toBe(MAX_SCORE);
  });
  it('mashing and drumming along without looking come nowhere near', () => {
    for (const rate of [3, 5, 8, 10, 12]) expect(mean(() => every(1000 / rate, 7)), `${rate} a second`).toBeLessThan(250);
    expect(mean(() => every(BEAT, OFFSET))).toBeLessThan(ordinary - 150);
    expect(mean(() => every(HALF, OFFSET))).toBeLessThan(ordinary / 2);
  });
});

it('the meta entry', () => {
  expect(MINIGAMES.chop).toMatchObject({ pack: 'cooking', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
  expect(formatScore('chop', 742)).toBe('74% on the beat');
});
