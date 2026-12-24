import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import {
  DURATION_MS, FLOOR_Y, Hands, MAX_SCORE, MID, PITCH, PLATE_COUNT, SPILL, START, STEP_MS, TRAY_Y, Tray,
  fallAt, landedAt, makeDrops, offset, pileAt, plateAt, spill,
} from '../../src/minigames/tray/logic';
import { createRng } from '../../src/shared/rng';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 104729 + 1);
const STEPS = Math.round(DURATION_MS / STEP_MS);

describe('the pile', () => {
  it('is the same for everyone, never two plates alike in a row, and all of it can be landed', () => {
    for (const seed of SEEDS) {
      const d = makeDrops(seed);
      expect(d).toEqual(makeDrops(seed));
      expect(d).toHaveLength(START + PLATE_COUNT);
      expect(d.every((p, i) => i === 0 || p.colour !== d[i - 1]!.colour)).toBe(true);
      expect(d.at(-1)!.land).toBeLessThan(DURATION_MS);
      expect(d.length).toBeLessThanOrEqual(MAX_SCORE);
    }
  });
  it('curves: each plate further over than the one below, and more so the higher', () => {
    for (let n = 2; n <= START + PLATE_COUNT; n++) {
      for (let i = 1; i < n; i++) expect(offset(i, n, 1)).toBeGreaterThan(offset(i - 1, n, 1));
      expect(offset(n - 1, n, 1)).toBeGreaterThanOrEqual(12);
      expect(offset(n - 1, n, -0.5)).toBeCloseTo(-offset(n - 1, n, 0.5));
    }
    expect(TRAY_Y - (START + PLATE_COUNT) * PITCH).toBeGreaterThan(30); // the tallest stays on the screen
  });
});

describe('a smash', () => {
  it('drops the top three from where they stand, to the floor on that side', () => {
    const pile = makeDrops(3).slice(0, 10);
    for (const side of [-1, 1] as const) {
      const falls = spill(pile, MID, side, 1000);
      expect(falls).toHaveLength(SPILL);
      falls.forEach((f, k) => {
        const at = plateAt(10 - SPILL + k, 10, MID, side);
        expect([f.x, f.y, f.colour]).toEqual([at.x, at.y, pile[10 - SPILL + k]!.colour]);
        const end = fallAt(f, landedAt(f) + 500);
        expect(end.y).toBe(FLOOR_Y);
        expect(end.broken).toBeCloseTo(500);
        expect((end.x - f.x) * side).toBeGreaterThan(0);
        expect(fallAt(f, landedAt(f) - 1).y).toBeCloseTo(FLOOR_Y, -1);
      });
    }
    expect(spill(pile.slice(0, 2), MID, 1, 0)).toHaveLength(2);
  });
  it('happens at the limit, and the rest stands up again', () => {
    const t = new Tray(7);
    let smash = null;
    let before = 0;
    while (!smash) {
      before = t.plates;
      smash = t.step();
    }
    expect(t.plates).toBeGreaterThanOrEqual(before - SPILL);
    expect(t.plates).toBeLessThan(before);
    for (let i = 0; i < 24; i++) t.step();
    expect(Math.abs(t.lean)).toBeLessThan(0.15);
  });
  it('can be told apart afterwards: the TV builds the same pile from the counts', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const t = new Tray(seed);
      const smashes: { t: number; left: number }[] = [];
      for (let i = 0; i < STEPS; i++) {
        if (t.step()) smashes.push({ t: t.t, left: t.plates });
        if (i % 97 === 0) expect(pileAt(t.drops, smashes, t.t)).toEqual(t.pile);
      }
    }
  });
});

describe('the slide', () => {
  it('moving the tray towards the lean takes it out', () => {
    const t = new Tray(1);
    t.lean = 0.5;
    for (let i = 0; i < 30; i++) {
      t.drag(1);
      t.step();
    }
    expect(t.lean).toBeLessThan(0.1);
    expect(t.x).toBeGreaterThan(MID);
  });
  it('one wild swipe goes only so far', () => {
    const t = new Tray(1);
    t.drag(500);
    for (let i = 0; i < 60; i++) t.step();
    expect(t.x - MID).toBeLessThanOrEqual(27);
  });
});

// Ways of playing, over many seeds.
type Style = 'good' | 'clumsy' | 'shake' | 'wobble' | 'idle';
function play(seed: number, style: Style): { score: number; lostEarly: number } {
  const rng = createRng(seed ^ 0x5eed);
  const t = new Tray(seed);
  const hands = style === 'good' ? new Hands(t, 220, 200, 40, () => rng.next())
    : style === 'clumsy' ? new Hands(t, 380, 130, 260, () => rng.next()) : null;
  let lostEarly = 0;
  for (let i = 0; i < STEPS; i++) {
    hands?.step();
    if (style === 'shake' || style === 'wobble') {
      const [every, far] = style === 'shake' ? [18, 6] : [8, 6];
      t.drag(Math.floor(i / every) % 2 ? far : -far);
    }
    t.step();
    if (i === 600) lostEarly = t.lost;
  }
  return { score: t.plates, lostEarly };
}

describe('over 200 seeds', () => {
  const styles: Style[] = ['good', 'clumsy', 'shake', 'wobble', 'idle'];
  const runs = Object.fromEntries(styles.map((s) => [s, SEEDS.map((seed) => play(seed, s))]));
  const mean = (s: Style, of: 'score' | 'lostEarly' = 'score'): number => runs[s]!.reduce((n, r) => n + r[of], 0) / SEEDS.length;
  it('good beats clumsy beats shaking and doing nothing', () => {
    expect(mean('good')).toBeGreaterThan(28);
    expect(mean('good')).toBeLessThan(36);
    expect(mean('clumsy')).toBeGreaterThan(12);
    expect(mean('clumsy')).toBeLessThan(24);
    for (const lazy of ['shake', 'wobble', 'idle'] as const) expect(mean(lazy)).toBeLessThan(8);
    for (const r of runs.good!) expect(r.score).toBeLessThanOrEqual(MAX_SCORE);
  });
  it('is easy at first', () => {
    expect(mean('good', 'lostEarly')).toBeLessThan(0.1);
    expect(mean('clumsy', 'lostEarly')).toBeLessThan(2);
  });
});

it('the meta entry', () => {
  expect(MINIGAMES.tray).toMatchObject({ pack: 'cooking', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
});
