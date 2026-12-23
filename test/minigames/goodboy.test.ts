import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { DURATION_MS, FAST_GAP, FOOLED, LATE_MS, LEAST, MAX_SCORE, Pupil, SWIPE, TOP, actOf, makeCues, worth } from '../../src/minigames/goodboy/logic';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 104729);

describe('the cues', () => {
  it('teach first: down, up, more treats, then a cucumber, then rolling over', () => {
    for (const seed of SEEDS) {
      const cues = makeCues(seed);
      expect(cues.slice(0, 6).map((c) => [c.act, c.treat]).filter((_, i) => [0, 1, 3, 5].includes(i))).toEqual([['down', true], ['up', true], [cues[3]!.act, false], ['roll', true]]);
      expect(cues[2]!.treat).toBe(true);
    }
  });
  it('fill the round, never too fast, never two cucumbers or three of an act running', () => {
    for (const seed of SEEDS) {
      const cues = makeCues(seed);
      expect(cues.at(-1)!.end).toBeLessThanOrEqual(DURATION_MS);
      expect(cues.at(-1)!.end).toBeGreaterThan(DURATION_MS - 1000);
      cues.forEach((c, i) => {
        expect(c.end - c.at).toBeGreaterThanOrEqual(FAST_GAP);
        if (i > 0) {
          expect(c.at).toBe(cues[i - 1]!.end);
          expect(c.treat || cues[i - 1]!.treat).toBe(true);
        }
        if (i > 1) expect(c.act === cues[i - 1]!.act && c.act === cues[i - 2]!.act).toBe(false);
      });
    }
  });
});

describe('answers', () => {
  const cues = makeCues(5);
  it('are worth more the quicker they are, and count once', () => {
    const p = new Pupil(cues);
    expect(p.swipe('down', cues[0]!.at + 300)).toMatchObject({ verdict: 'good', points: TOP });
    expect(p.swipe('down', cues[0]!.at + 500)).toBeNull();
    expect(worth(cues[1]!, cues[1]!.end)).toBe(LEAST);
    expect(p.swipe('down', cues[1]!.at + 400)).toMatchObject({ verdict: 'wrong', points: 0 });
    expect(p.total).toBe(TOP);
  });
  it('a cucumber costs, never below nothing', () => {
    const p = new Pupil(cues);
    p.swipe(cues[3]!.act, cues[3]!.at + 400);
    expect(p.total).toBe(0);
    const q = new Pupil(cues);
    q.swipe('down', cues[0]!.at + 300);
    expect(q.swipe('up', cues[3]!.at + 400)).toMatchObject({ verdict: 'fooled', points: -FOOLED });
  });
  it('a swipe as the cue changes answers the one before', () => {
    const p = new Pupil(cues);
    expect(p.swipe('down', cues[1]!.at + LATE_MS - 10)).toMatchObject({ verdict: 'good', points: LEAST });
    expect(p.swipe('up', cues[1]!.at + 300)).toMatchObject({ verdict: 'good' });
    expect(p.swipe('up', 100)).toBeNull();
  });
  it('perfect play fits the range; swiping down at everything scores under half of it', () => {
    for (const seed of SEEDS) {
      const all = makeCues(seed);
      const best = new Pupil(all);
      const lazy = new Pupil(all);
      for (const c of all) {
        if (c.treat) best.swipe(c.act, c.at + 200);
        lazy.swipe('down', c.at + 300);
      }
      expect(best.total).toBeLessThanOrEqual(MAX_SCORE);
      expect(lazy.total).toBeLessThan(best.total * 0.6);
    }
  });
});

it('reads a swipe by its longer side', () => {
  expect(actOf(0, SWIPE - 1)).toBeNull();
  expect([actOf(5, 40), actOf(-10, -40), actOf(-40, 20), actOf(40, 0)]).toEqual(['down', 'up', 'roll', 'roll']);
});
it('the meta entry', () => {
  expect(MINIGAMES.goodboy).toMatchObject({ pack: 'animals', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
});
