import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { type CookBeat, DURATION_MS, GRACE_MS, SCORE_RANGE, SEND_BACK, TRIP, Thief, cookAt, makeShift, scoreShort } from '../../src/minigames/roast/logic';

const STEP = 1000 / 60;
type Hold = (b: CookBeat, t: number) => boolean;
function play(seed: number, hold: Hold): Thief {
  const shift = makeShift(seed);
  const thief = new Thief(shift);
  for (let t = STEP; t <= DURATION_MS; t += STEP) thief.step(STEP, t, hold(cookAt(shift, t), t));
  return thief;
}
const SEEDS = Array.from({ length: 100 }, (_, i) => i * 7919);
const careful: Hold = (b, t) => (b.kind === 'work' && t - b.from > 250) || (b.kind === 'tell' && t - b.from < 350);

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
  it('looks round at least twice while a careful player is on the way, and cries wolf sometimes', () => {
    for (const s of SEEDS) {
      const { score } = play(s, careful);
      expect(makeShift(s).filter((b) => b.kind === 'look' && b.from < score).length).toBeGreaterThanOrEqual(2);
    }
    const fakes = SEEDS.filter((s) => makeShift(s).some((b, i, all) => b.kind === 'work' && all[i - 1]?.kind === 'tell'));
    expect(fakes.length).toBeGreaterThan(SEEDS.length / 2);
  });
});

describe('the thief', () => {
  it('is caught for moving while he looks, runs back a way, and can go again', () => {
    const thief = new Thief([{ kind: 'work', from: 0, to: 6000 }, { kind: 'look', from: 6000, to: 7000 }, { kind: 'work', from: 7000, to: 1e6 }]);
    let t = 0;
    const run = (to: number): void => { while (t < to) thief.step(STEP, (t += STEP), true); };
    run(6000 + GRACE_MS - 20);
    expect(thief.seen).toBe(0);
    const { p } = thief;
    run(6960);
    expect(thief.seen).toBe(1);
    expect(thief.p).toBeGreaterThan(p - SEND_BACK - 1);
    expect(thief.p).toBeLessThan(p - SEND_BACK + 20);
    run(8000); // off again without lifting the finger
    expect(thief.p).toBeGreaterThan(p - SEND_BACK + 50);
  });
  it('gets there once, and the time stands whatever happens next', () => {
    const thief = new Thief([{ kind: 'work', from: 0, to: 12000 }, { kind: 'look', from: 12000, to: 1e6 }]);
    for (let t = STEP; t < 15000; t += STEP) thief.step(STEP, t, true);
    expect(thief).toMatchObject({ p: TRIP, mode: 'done', seen: 0, score: thief.doneAt });
    expect(thief.doneAt).toBeGreaterThan(SCORE_RANGE[0]!);
    expect(thief.doneAt).toBeLessThan(9000);
  });
  it('care gets there every time, well before never letting go; doing nothing comes last', () => {
    for (const s of SEEDS) {
      const good = play(s, careful).score;
      expect(good).toBeLessThan(20000);
      expect(play(s, () => true).score).toBeGreaterThan(good);
      expect(play(s, () => false).score).toBe(SCORE_RANGE[1]);
    }
  });
});

it('the meta entry', () => {
  expect(MINIGAMES.roast).toMatchObject({ pack: 'animals', scoring: 'lower-wins', durationMs: DURATION_MS, scoreRange: SCORE_RANGE });
  expect([formatScore('roast', 13240), formatScore('roast', scoreShort(1200)), formatScore('roast', scoreShort(0))]).toEqual(['13.24s', '60% there', '0% there']);
});
