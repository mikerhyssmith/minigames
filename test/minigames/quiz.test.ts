import { describe, expect, it } from 'vitest';
import { loaders } from '../../src/minigames/index';
import { stageViews } from '../../src/minigames/stage-views';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { hasGlyph } from '../../src/minigames/pixel/font';
import * as bagsy from '../../src/minigames/bagsy/logic';
import * as pindrop from '../../src/minigames/pindrop/logic';
import * as quickfire from '../../src/minigames/quickfire/logic';
import { mapInfo, project } from '../../src/minigames/quiz/maps';
import { PINS } from '../../src/minigames/quiz/bank-pins';
import { HANDS, type QuizShow } from '../../src/minigames/quiz/show';
import { THEMES } from '../../src/minigames/quiz/themes';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const say = (show: QuizShow, from: string, at: number, ...data: unknown[]): void => show.handle({ from, at, data });
const GAMES = { quickfire, bagsy, pindrop };

describe('the quiz pack', () => {
  it('has a meta entry, a loader and a stage view for each game, and is on the menu', () => {
    for (const [id, logic] of Object.entries(GAMES)) {
      const m = MINIGAMES[id]!;
      expect(m).toMatchObject({ id, pack: 'quiz', dealt: true, presence: true, ownClock: true });
      expect(m!.parked).toBeFalsy();
      expect(m.scoreRange).toEqual([0, logic.MAX_SCORE]);
      expect(m.durationMs).toBeGreaterThan(logic.MAX_ROUND_MS);
      expect(m.howTo!.length).toBeLessThanOrEqual(30);
      for (const ch of m.title + m.instruction + m.howTo) expect(hasGlyph(ch), `${id}: ${ch}`).toBe(true);
      expect(loaders[id]).toBeTypeOf('function');
      expect(stageViews[id]).toBeTypeOf('function');
    }
    expect(formatScore('quickfire', 4390)).toBe('4 right');
    expect(formatScore('bagsy', 210)).toBe('210 pts');
  });

  it('asks nothing twice in eight rounds, and mixes the themes in every round', () => {
    for (let deck = 0; deck < 30; deck++) {
      const seen = { quickfire: [] as string[], bagsy: [] as string[], pindrop: [] as string[] };
      for (let hand = 0; hand < HANDS; hand++) {
        const seed = deck * HANDS + hand;
        const q = quickfire.makeQuestions(seed);
        const b = bagsy.makeQuestions(seed, 5);
        const p = pindrop.makeQuestions(seed);
        seen.quickfire.push(...q.map((x) => x.text));
        seen.bagsy.push(...b.map((x) => x.theme + x.prompt));
        seen.pindrop.push(...p.map((x) => x.pin.question));
        expect(new Set(q.map((x) => x.theme)).size).toBe(THEMES.length);
        expect(new Set(b.map((x) => x.theme)).size).toBe(3);
        expect(new Set(p.map((x) => x.theme)).size).toBe(4);
        expect(q.map((x) => x.level)).toEqual(q.map((x) => x.level).sort());
      }
      for (const list of Object.values(seen)) expect(new Set(list).size).toBe(list.length);
    }
  });

  it('with nobody answering takes its full time and no more', () => {
    for (const logic of Object.values(GAMES)) {
      for (const n of [1, 4, 12]) {
        const show = new logic.Show(77, ids(n));
        expect(show.overAt).toBeLessThanOrEqual(logic.MAX_ROUND_MS);
        expect(show.phaseAt(show.overAt - 1).kind).toBe('reveal');
        expect(show.phaseAt(show.overAt).kind).toBe('over');
        expect(show.score('p1')).toBe(0);
      }
    }
  });
});

describe('the show', () => {
  it('moves on once everyone is in, not waiting for a phone that has gone', () => {
    const show = new quickfire.Show(5, ids(3));
    say(show, 'p1', 1000, 'a', 0, 0);
    say(show, 'p2', 2000, 'a', 0, 1);
    expect(show.phaseAt(5000).kind).toBe('ask');
    say(show, 'p3', 5000, '@away');
    expect(show.phaseAt(5000 + quickfire.ALL_IN_MS)).toMatchObject({ kind: 'reveal', q: 0 });
    // Back again: what is settled stays settled, and the next question waits for them.
    say(show, 'p3', 5100, '@back');
    const next = 5000 + quickfire.ALL_IN_MS + quickfire.REVEAL_MS;
    expect(show.phaseAt(next)).toMatchObject({ kind: 'ask', q: 1, start: next });
    say(show, 'p1', next + 100, 'a', 1, 0);
    say(show, 'p2', next + 200, 'a', 1, 0);
    expect(show.phaseAt(next + 5000).kind).toBe('ask');
  });

  it('an empty room runs on its clock', () => {
    const show = new quickfire.Show(5, ids(2));
    say(show, 'p1', 100, '@away');
    say(show, 'p2', 200, '@away');
    expect(show.phaseAt(quickfire.ASK_MS - 1).kind).toBe('ask');
  });

  it('ignores strangers, rubbish and answers to another question', () => {
    const show = new quickfire.Show(5, ids(2));
    say(show, 'x', 100, 'a', 0, 0);
    say(show, 'p1', 100, 'a', 1, 0);
    say(show, 'p1', 100, 'a', 0, 4);
    say(show, 'p1', 100, 'a', 0, '1');
    say(show, 'p1', 100, 'b', 0, 1);
    show.handle({ from: 'p1', at: 100, data: null });
    say(show, 'p1', quickfire.ASK_MS + 5, 'a', 0, 0); // the answer is out
    expect(show.answersTo(0).size).toBe(0);
  });
});

describe('Quick Fire', () => {
  it('pays for being right, a little for being quick, and takes the first answer only', () => {
    const show = new quickfire.Show(9, ids(3));
    const { right } = show.questions[0]!;
    say(show, 'p1', 0, 'a', 0, right);
    say(show, 'p2', quickfire.ASK_MS / 2, 'a', 0, right);
    say(show, 'p3', quickfire.ASK_MS / 2, 'a', 0, (right + 1) % 4);
    say(show, 'p3', quickfire.ASK_MS / 2 + 1, 'a', 0, right);
    expect(ids(3).map((id) => show.score(id))).toEqual([1100, 1050, 0]);
  });

  it('speed never beats knowing', () => {
    // All the speed there is on every answer but one is still less than one more right answer.
    expect((quickfire.QUESTIONS - 1) * quickfire.QUICKEST).toBeLessThan(quickfire.RIGHT);
    const show = new quickfire.Show(9, ids(2));
    for (let q = 0; q < quickfire.QUESTIONS; q++) {
      const { right } = show.questions[q]!;
      const start = show.startOf(q);
      say(show, 'p1', start, 'a', q, q === 0 ? (right + 1) % 4 : right); // instant, one wrong
      say(show, 'p2', start + quickfire.ASK_MS - 1000, 'a', q, right); // slow, all right
    }
    expect(show.score('p2')).toBeGreaterThan(show.score('p1'));
    expect(formatScore('quickfire', show.score('p1'))).toBe('9 right');
    expect(formatScore('quickfire', quickfire.MAX_SCORE)).toBe('10 right');
  });

  it('puts the right answer in every place', () => {
    const places = new Set(Array.from({ length: 40 }, (_, s) => quickfire.makeQuestions(s * 8)[0]!.right));
    expect(places.size).toBe(4);
  });
});

describe('Bagsy', () => {
  it('has something left for the last to tap, whatever the room', () => {
    for (let n = 1; n <= 12; n++) {
      for (const q of bagsy.makeQuestions(n * 31, n)) {
        expect(q.options.length).toBeGreaterThanOrEqual(n + 2);
        expect(q.options.map((o) => o.rank).sort((a, b) => a - b)).toEqual(q.options.map((_, i) => i + 1));
        const byRank = [...q.options].sort((a, b) => a.rank - b.rank).map((o) => o.points);
        expect(byRank[0]).toBe(100);
        expect(byRank.at(-1)).toBe(10);
        expect(new Set(byRank).size).toBe(byRank.length);
      }
    }
  });

  it('gives an item to whoever was first; the other goes again at once', () => {
    const show = new bagsy.Show(3, ids(3));
    const best = show.questions[0]!.options.findIndex((o) => o.rank === 1);
    const second = show.questions[0]!.options.findIndex((o) => o.rank === 2);
    say(show, 'p1', 900, 'b', 0, best);
    say(show, 'p2', 900, 'b', 0, best);
    expect(show.pickOf(0, 'p1')).toBe(best);
    expect(show.isIn(0, 'p2')).toBe(false);
    say(show, 'p2', 1000, 'b', 0, second);
    say(show, 'p1', 1100, 'b', 0, show.questions[0]!.options.findIndex((o) => o.rank === 3)); // one each
    expect(show.pickOf(0, 'p1')).toBe(best);
    expect(show.score('p1')).toBe(100);
    expect(show.score('p2')).toBeLessThan(100);
    expect(show.score('p3')).toBe(0);
  });

  it('turns the list over from the bottom, all of it before the next', () => {
    const show = new bagsy.Show(3, ids(12));
    const n = show.questions[0]!.options.length;
    expect(show.outFrom(0, 0)).toBe(n + 1);
    expect(show.outFrom(0, bagsy.BEAT_MS - 1)).toBe(n + 1); // the board is still first
    expect(show.outFrom(0, bagsy.BEAT_MS)).toBe(n);
    expect(show.outFrom(0, show.revealMs(0) - bagsy.HOLD_MS - 1)).toBe(2);
    expect(show.outFrom(0, show.revealMs(0) - bagsy.HOLD_MS)).toBe(1);
  });

  it('takes its time over the reveal, longest before the top three, and never too long', () => {
    for (let n = 6; n <= bagsy.LIST_LENGTH; n++) {
      for (let rank = n - 1; rank >= 1; rank--) {
        expect(bagsy.turnAt(n, rank) - bagsy.turnAt(n, rank + 1)).toBe(rank <= 3 ? bagsy.TOP_STEP_MS : bagsy.STEP_MS);
      }
      expect(bagsy.turnAt(n, n)).toBe(bagsy.BEAT_MS);
      expect(bagsy.turnAt(n, 1) + bagsy.HOLD_MS).toBeLessThanOrEqual(18_000);
    }
  });

  it('remembers when each was taken, on the show clock', () => {
    const show = new bagsy.Show(3, ids(1));
    say(show, 'p1', 900, 'b', 0, 2);
    expect(show.takenAt(0, 2)).toBe(900);
    const next = show.startOf(1);
    say(show, 'p1', next + 400, 'b', 1, 3);
    expect(show.takenAt(1, 3)).toBe(next + 400);
  });
});

describe('Pin Drop', () => {
  it('pays full marks on the spot and less the further off, on every map', () => {
    for (const pin of THEMES.flatMap((t) => [...PINS[t]])) {
      const at = project(pin.map, pin.lat, pin.lon);
      expect(pindrop.judge(pin, at), pin.answer).toEqual({ km: 0, points: 1000 });
      const { w } = mapInfo(pin.map);
      const dir = at.x > w / 2 ? -1 : 1;
      const at25 = pindrop.judge(pin, { x: at.x + dir * 25, y: at.y }).points;
      const at60 = pindrop.judge(pin, { x: at.x + dir * 60, y: at.y }).points;
      expect(at60, pin.answer).toBeLessThan(at25);
      if (!pin.within) {
        expect(at25, pin.answer).toBeLessThan(700);
        expect(at25, pin.answer).toBeGreaterThan(300);
      }
    }
  });

  it('counts the last pin before the lock, or before time is up', () => {
    const show = new pindrop.Show(4, ids(2));
    const { at, pin } = show.questions[0]!;
    const { w } = mapInfo(pin.map);
    say(show, 'p1', 500, 'l', 0); // nothing to lock yet
    expect(show.isIn(0, 'p1')).toBe(false);
    say(show, 'p1', 1000, 'p', 0, 0, 0);
    say(show, 'p1', 2000, 'p', 0, Math.round(at.x * 10), Math.round(at.y * 10));
    say(show, 'p1', 2500, 'l', 0);
    say(show, 'p1', 2600, 'p', 0, 0, 0);
    expect(show.resultOf(0, 'p1')).toEqual({ km: 0, points: 1000 });
    say(show, 'p2', 3000, 'p', 0, 999999, -5);
    expect(show.pinsAt(0).get('p2')).toEqual({ x: w, y: 0 });
    expect(show.phaseAt(pindrop.ASK_MS - 1).kind).toBe('ask'); // p2 has not locked
    say(show, 'p2', 4000, 'p', 0, NaN, 3);
    expect(show.pinsAt(0).get('p2')).toEqual({ x: w, y: 0 });
  });
});
