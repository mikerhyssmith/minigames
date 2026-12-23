import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { loaders } from '../../src/minigames/index';
import { stageViews } from '../../src/minigames/stage-views';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { AWAY_TAG, BACK_TAG } from '../../src/shared/constants';
import { QUESTIONS } from '../../src/minigames/imposter/questions';
import {
  ALL_ANSWERED_MS, ALL_VOTED_MS, ANSWER_GRACE_MS, ANSWER_MS, DISCUSS_MS, LAST_CALL_MS, MAX_ANSWER, MAX_ROUND_MS, SCORE, VERDICT_MS,
  accused, apply, caught, cleanAnswer, clockText, phaseAt, questionFor, scoreOf, setup, start, tally, timeLeft, type State,
} from '../../src/minigames/imposter/logic';

const players = ['Ann', 'Ben', 'Cy', 'Di', 'Ed'].map((name, i) => ({ id: `p${i + 1}`, name }));
const ids = players.map((p) => p.id);
const meta = MINIGAMES.imposter!;
const textSeed = QUESTIONS.findIndex((q) => q.kind === 'text');
const whoSeed = QUESTIONS.findIndex((q) => q.kind === 'who');

type Msg = [from: string, at: number, ...data: string[]];
const play = (s: State, ...msgs: Msg[]): State => msgs.reduce((acc, [from, at, ...data]) => apply(acc, { from, at, data }), s);
const fresh = (seed = textSeed): State => start(setup(seed, players));
const allAnswer = (s: State, at = 5000): State => play(s, ...ids.map((id): Msg => [id, at, 'a', 'Cheese']));

describe('the questions', () => {
  it('match the meta, so no two rounds in a room get the same one', () => {
    expect(meta.variants).toBe(QUESTIONS.length);
    expect(new Set(QUESTIONS.flatMap((q) => q.pair)).size).toBe(QUESTIONS.length * 2);
  });

  it('can be drawn, and are short enough for the phone and the TV', () => {
    for (const q of QUESTIONS) {
      for (const s of q.pair) {
        for (const ch of s.replaceAll('{name}', '')) expect(hasGlyph(ch), `"${ch}" in "${s}"`).toBe(true);
        expect(s.replaceAll('{name}', 'Twelve chars').length, s).toBeLessThanOrEqual(75);
      }
      // The same person must be in both, or the answers would not match.
      expect(q.pair[0].includes('{name}'), q.pair[0]).toBe(q.pair[1].includes('{name}'));
    }
  });
});

describe('setup', () => {
  it('gives one player a different question, with names filled in', () => {
    for (let seed = 0; seed < QUESTIONS.length * 3; seed++) {
      const s = setup(seed, players);
      expect(s.real).not.toBe(s.fake);
      expect(`${s.real}${s.fake}`).not.toContain('{');
      expect(ids.filter((id) => questionFor(s, id) !== s.real)).toEqual([s.imposter]);
    }
  });

  it('draws the imposter at random every round: fair, and the same player can be it twice running', () => {
    const N = 5000;
    const seq = Array.from({ length: N }, (_, i) => setup((i * 2654435761) >>> 0, players).imposter);
    for (const id of ids) {
      const share = seq.filter((x) => x === id).length / N;
      expect(share).toBeGreaterThan(0.17);
      expect(share).toBeLessThan(0.23);
    }
    const repeats = seq.filter((x, i) => i > 0 && x === seq[i - 1]).length / N;
    expect(repeats).toBeGreaterThan(0.15); // round robin would be 0
  });

  it('does not tie the imposter to the question', () => {
    const forOne = new Set(Array.from({ length: 60 }, (_, k) => setup(7 + k * QUESTIONS.length, players).imposter));
    expect(forOne.size).toBe(5);
  });
});

describe('the phases', () => {
  it('run on the clock when nobody does anything', () => {
    const s = fresh();
    const answerEnd = ANSWER_MS + ANSWER_GRACE_MS;
    expect(phaseAt(s, 0)).toBe('answer');
    expect(phaseAt(s, answerEnd - 1)).toBe('answer');
    expect(phaseAt(s, answerEnd)).toBe('discuss');
    expect(timeLeft(s, answerEnd)).toBe(120_000);
    expect(phaseAt(s, answerEnd + DISCUSS_MS)).toBe('lastCall');
    expect(phaseAt(s, answerEnd + DISCUSS_MS + LAST_CALL_MS)).toBe('verdict');
    expect(phaseAt(s, MAX_ROUND_MS)).toBe('over');
    expect(meta.durationMs).toBeGreaterThanOrEqual(MAX_ROUND_MS);
  });

  it('move on once everyone has answered, with a full two minutes to talk', () => {
    const s = allAnswer(fresh());
    expect(s.answerEnd).toBe(5000 + ALL_ANSWERED_MS);
    expect(phaseAt(s, s.answerEnd + DISCUSS_MS - 1)).toBe('discuss');
  });

  it('end the argument once everyone has voted, and not before', () => {
    let s = allAnswer(fresh());
    for (const id of ids.slice(0, 4)) s = play(s, [id, 20_000, 'v', id === 'p5' ? 'p1' : 'p5']);
    expect(phaseAt(s, 60_000)).toBe('discuss');
    s = play(s, ['p5', 61_000, 'v', 'p1']);
    expect(s.voteEnd).toBe(61_000 + ALL_VOTED_MS);
    // changing a vote in the last moment counts but does not hold things up
    s = play(s, ['p5', 61_500, 'v', 'p2']);
    expect(s.voteEnd).toBe(61_000 + ALL_VOTED_MS);
    expect(s.votes.get('p5')).toBe('p2');
    expect(phaseAt(s, s.voteEnd + VERDICT_MS)).toBe('over');
  });

  it('do not wait for a phone that has gone, and do wait for one that came back', () => {
    let s = play(fresh(), ...ids.slice(0, 4).map((id): Msg => [id, 5000, 'a', 'Cheese']), ['p5', 6000, AWAY_TAG]);
    expect(s.answerEnd).toBe(6000 + ALL_ANSWERED_MS);
    s = play(s, ['p5', 10_000, BACK_TAG], ...ids.slice(0, 4).map((id): Msg => [id, 20_000, 'v', id === 'p1' ? 'p2' : 'p1']));
    expect(phaseAt(s, 30_000)).toBe('discuss');
    s = play(s, ['p5', 31_000, AWAY_TAG]);
    expect(s.voteEnd).toBe(31_000 + ALL_VOTED_MS);
    // everybody gone: nobody to hurry for
    expect(play(fresh(), ...ids.map((id): Msg => [id, 1000, AWAY_TAG])).answerEnd).toBe(ANSWER_MS + ANSWER_GRACE_MS);
  });
});

describe('messages', () => {
  it('ignores late answers, early votes, votes for yourself or nobody, and junk', () => {
    const s = fresh();
    expect(play(s, ['p1', 100, 'v', 'p2'])).toBe(s);
    expect(play(s, ['p1', ANSWER_MS + ANSWER_GRACE_MS, 'a', 'late'])).toBe(s);
    expect(play(s, ['zz', 100, 'a', 'who?'])).toBe(s);
    expect(apply(s, { from: 'p1', at: 1, data: 'junk' })).toBe(s);
    expect(apply(s, { from: 'p1', at: 1, data: ['a', 7] })).toBe(s);
    const talk = allAnswer(s);
    expect(play(talk, ['p1', 9000, 'v', 'p1'])).toBe(talk);
    expect(play(talk, ['p1', 9000, 'v', 'nope'])).toBe(talk);
  });

  it('keeps the first answer, and takes only players for a who question', () => {
    expect(play(fresh(), ['p1', 1, 'a', 'One'], ['p1', 2, 'a', 'Two']).answers.get('p1')).toBe('One');
    const s = fresh(whoSeed);
    expect(play(s, ['p1', 1, 'a', 'Dave'])).toBe(s);
    expect(play(s, ['p1', 1, 'a', 'p3']).answers.get('p1')).toBe('p3');
  });

  it('cleans what was typed to what the font can show, within the limit', () => {
    expect(cleanAnswer('  Caf\u00e9   cr\u00e8me \u{1F600} ')).toBe('Cafe creme');
    expect(cleanAnswer('It\u2019s me')).toBe("It's me");
    expect(cleanAnswer('\u{1F600}')).toBe('');
    expect(cleanAnswer('about 1,200!', 'number')).toBe('1200');
    expect(cleanAnswer('lots', 'number')).toBe('');
    expect(cleanAnswer('x'.repeat(99))).toHaveLength(MAX_ANSWER);
  });
});

describe('the verdict', () => {
  const s0 = allAnswer(fresh());
  const imp = s0.setup.imposter;
  const crew = ids.filter((id) => id !== imp);

  it('pays the team when the imposter has the most votes', () => {
    const s = play(s0, [crew[0]!, 9000, 'v', imp], [crew[1]!, 9000, 'v', imp], [imp, 9000, 'v', crew[0]!]);
    expect(caught(s)).toBe(true);
    expect(tally(s)[0]).toEqual({ id: imp, voters: ids.filter((id) => id === crew[0] || id === crew[1]) });
    expect(scoreOf(s, imp)).toBe(SCORE.busted);
    for (const id of crew) expect(meta.points![scoreOf(s, id)]).toBe(5);
    expect(meta.points![scoreOf(s, imp)]).toBe(0);
  });

  it('pays the imposter when someone else has, on a tie, and when nobody votes', () => {
    const wrong = play(s0, [crew[0]!, 9000, 'v', crew[1]!]);
    const tie = play(s0, [crew[0]!, 9000, 'v', imp], [imp, 9000, 'v', crew[0]!]);
    expect(accused(tie)).toBeNull();
    for (const s of [wrong, tie, s0]) {
      expect(meta.points![scoreOf(s, imp)]).toBe(10);
      for (const id of crew) expect(meta.points![scoreOf(s, id)]).toBe(0);
    }
  });

  it('has a word for every score, within the scoreRange', () => {
    expect([0, 1, 2, 3].map((n) => formatScore('imposter', n))).toEqual(['Busted', 'Fooled', 'Nice catch', 'Got away']);
    expect(meta.scoreRange).toEqual([0, 3]);
  });
});

it('is a pack of its own with a loader and a stage view; clocks read as minutes', () => {
  expect(meta).toMatchObject({ pack: 'imposter', minPlayers: 3, live: 'custom' });
  expect(loaders.imposter).toBeTypeOf('function');
  expect(stageViews.imposter).toBeTypeOf('function');
  expect(clockText(120_000)).toBe('2:00');
  expect(clockText(9_001)).toBe('0:10');
});
