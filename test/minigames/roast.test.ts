import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { type CookBeat, DASH_MS, DURATION_MS, GRACE_MS, MAX_SCORE, Thief, cookAt, makeShift } from '../../src/minigames/roast/logic';

const STEP = 1000 / 60;
function play(seed: number, hold: (b: CookBeat, t: number) => boolean): Thief {
  const shift = makeShift(seed);
  const thief = new Thief(shift);
  for (let t = STEP; t <= DURATION_MS; t += STEP) thief.step(STEP, t, hold(cookAt(shift, t), t));
  return thief;
}
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919);
const mean = (hold: (b: CookBeat, t: number) => boolean): number => SEEDS.reduce((a, s) => a + play(s, hold).score, 0) / SEEDS.length;

describe('the cook', () => {
  it('covers the round without gaps, and never looks without a tell first', () => {
    for (const seed of SEEDS) {
      const shift = makeShift(seed);
      expect(shift[0]!.from).toBe(0);
      expect(shift.at(-1)!.to).toBeGreaterThanOrEqual(DURATION_MS);
      shift.forEach((b, i) => {
        if (i > 0) expect(b.from).toBe(shift[i - 1]!.to);
        if (b.kind !== 'look') return;
        expect(shift[i - 1]!.kind).toBe('tell');
        expect(b.from - shift[i - 1]!.from + GRACE_MS).toBeGreaterThanOrEqual(600); // time to let go
      });
    }
  });
  it('cries wolf sometimes', () => {
    const fakes = SEEDS.filter((s) => makeShift(s).some((b, i, all) => b.kind === 'work' && all[i - 1]?.kind === 'tell'));
    expect(fakes.length).toBeGreaterThan(SEEDS.length / 2);
  });
});

describe('the thief', () => {
  it('is caught for moving while he looks, loses the trip and keeps its bites', () => {
    const shift: CookBeat[] = [{ kind: 'work', from: 0, to: 6000 }, { kind: 'look', from: 6000, to: 7000 }, { kind: 'work', from: 7000, to: 1e6 }];
    const thief = new Thief(shift);
    let t = 0;
    const run = (to: number, hold: boolean): void => { while (t < to) thief.step(STEP, (t += STEP), hold); };
    run(6000, true);
    expect(thief.bites).toBe(1);
    expect(thief.p).toBeGreaterThan(100);
    run(6000 + GRACE_MS - 20, true);
    expect(thief.seen).toBe(0);
    run(6960, true);
    expect(thief.seen).toBe(1);
    expect(thief.p).toBe(0);
    expect(thief.score).toBe(1000);
    run(8000, true); // off again without lifting the finger
    expect(thief.p).toBeGreaterThan(50);
  });
  it('is safe while it runs home with a bite, and still while it is let go', () => {
    const thief = new Thief([{ kind: 'work', from: 0, to: 5000 }, { kind: 'look', from: 5000, to: 1e6 }]);
    let t = 0;
    while (thief.mode !== 'dash') thief.step(STEP, (t += STEP), true);
    const from = t;
    while (t < from + DASH_MS + 40) thief.step(STEP, (t += STEP), false);
    expect([thief.p, thief.mode, thief.seen]).toEqual([0, 'still', 0]);
  });
  it('pays care over never letting go, and doing nothing not at all', () => {
    const careful = mean((b, t) => (b.kind === 'work' && t - b.from > 250) || (b.kind === 'tell' && t - b.from < 400));
    const reckless = mean(() => true);
    expect(careful).toBeGreaterThan(reckless * 1.5);
    expect(mean(() => false)).toBe(0);
    for (const s of SEEDS) expect(play(s, (b) => b.kind !== 'look').score).toBeLessThanOrEqual(MAX_SCORE);
  });
});

it('the meta entry', () => {
  expect(MINIGAMES.roast).toMatchObject({ pack: 'animals', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
  expect([formatScore('roast', 1400), formatScore('roast', 5000)]).toEqual(['1 bite', '5 bites']);
});
