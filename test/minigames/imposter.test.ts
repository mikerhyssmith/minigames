import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { loaders } from '../../src/minigames/index';
import { stageViews } from '../../src/minigames/stage-views';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { AWAY_TAG, BACK_TAG } from '../../src/shared/constants';
import { CARDS, CARD_SIZE, MAX_WORD } from '../../src/minigames/imposter/cards';
import { imposterLines, verdictLine } from '../../src/minigames/imposter/spoken';
import {
  ALL_CLUES_MS, ALL_VOTED_MS, CLUE_GRACE_MS, CLUE_MS, DISCUSS_MS, GUESS_HOLD_MS, LAST_CALL_MS, MAX_CLUE, MAX_ROUND_MS, REVEAL_MS,
  SCORE, STEAL_GRACE_MS, STEAL_MS, UNMASK_AT, WORD_AFTER_MS,
  accused, apply, caught, cleanClue, clockText, clueProblem, phaseAt, scoreOf, setup, start, stealEnd, stealStart, stolen, tally,
  timeLeft, tooClose, wordAt, type State,
} from '../../src/minigames/imposter/logic';

const players = ['Ann', 'Ben', 'Cy', 'Di', 'Ed'].map((name, i) => ({ id: `p${i + 1}`, name }));
const ids = players.map((p) => p.id);
const meta = MINIGAMES.imposter!;
const breakfast = CARDS.findIndex((c) => c.topic === 'Breakfast');

type Msg = [from: string, at: number, ...data: string[]];
const play = (s: State, ...msgs: Msg[]): State => msgs.reduce((acc, [from, at, ...data]) => apply(acc, { from, at, data }), s);
const fresh = (seed = breakfast): State => start(setup(seed, players));
const allClue = (s: State, at = 5000): State => play(s, ...ids.map((id): Msg => [id, at, 'a', 'Lovely']));

// Everyone clues, then everyone but the imposter votes for them.
const s0 = allClue(fresh());
const imp = s0.setup.imposter;
const crew = ids.filter((id) => id !== imp);
const secret = s0.setup.secret;
const wrongWord = s0.setup.card.words.find((w) => w !== secret)!;
const busted = play(s0, ...crew.map((id): Msg => [id, 10_000, 'v', imp]), [imp, 10_000, 'v', crew[0]!]);

describe('the cards', () => {
  it('are at least sixty, and match the meta, so a room sees each once before any again', () => {
    expect(CARDS.length).toBeGreaterThanOrEqual(60);
    expect(meta.variants).toBe(CARDS.length);
    expect(new Set(CARDS.map((c) => c.topic)).size).toBe(CARDS.length);
  });

  it('have twelve different short words each, none inside another, that the font can show', () => {
    for (const { topic, words } of CARDS) {
      expect(words, topic).toHaveLength(CARD_SIZE);
      const low = words.map((w) => w.toLowerCase());
      expect(new Set(low).size, topic).toBe(CARD_SIZE);
      for (const w of low) {
        expect(w.length, `${topic}: ${w}`).toBeLessThanOrEqual(MAX_WORD);
        expect(low.filter((o) => o.includes(w)), `${topic}: ${w}`).toEqual([w]);
      }
      for (const ch of `${topic}${words.join('')}${words.join('').toUpperCase()}`) expect(hasGlyph(ch), `"${ch}" in ${topic}`).toBe(true);
    }
  });
});

describe('setup', () => {
  it('takes the card from the seed, and the secret word from the card', () => {
    for (let seed = 0; seed < CARDS.length * 3; seed++) {
      const s = setup(seed, players);
      expect(s.card).toBe(CARDS[seed % CARDS.length]);
      expect(s.card.words).toContain(s.secret);
      expect(ids).toContain(s.imposter);
      expect(setup(seed, players)).toEqual(s);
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

  it('does not tie the imposter or the secret word to the card', () => {
    const rounds = Array.from({ length: 200 }, (_, k) => setup(7 + k * CARDS.length, players));
    expect(new Set(rounds.map((r) => r.imposter)).size).toBe(5);
    expect(new Set(rounds.map((r) => r.secret)).size).toBe(CARD_SIZE);
  });
});

describe('clues', () => {
  const card = CARDS[breakfast]!;

  it('are one word of at most fourteen letters', () => {
    expect(clueProblem('Crunchy', card)).toBeNull();
    expect(clueProblem('  Crunchy!  ', card)).toBeNull();
    expect(clueProblem('Sunny-side', card)).toBeNull();
    expect(clueProblem('very crunchy', card)).toBe('Just one word, please');
    expect(clueProblem('', card)).toBe('Type a word');
    expect(clueProblem('\u{1F600}', card)).toBe('Type a word');
    expect(clueProblem('x'.repeat(MAX_CLUE + 1), card)).not.toBeNull();
    expect(cleanClue('  Caf\u00e9! ')).toBe('Cafe');
    expect(cleanClue('It\u2019s')).toBe("It's");
  });

  it('may not be a word on the card or a form of one, whoever is asking', () => {
    for (const bad of ['toast', 'TOAST', 'Toasts', 'toasted', 'toasting', 'toaster', 'toasty', 'cake', 'pancakes', 'eggs', 'jammy', 'bananas', 'muffins', 'yoghurts']) {
      expect(clueProblem(bad, card), bad).toBe('Too close to a word on the card');
    }
    for (const ok of ['Butter', 'Morning', 'Syrup', 'Crispy', 'Pan', 'Hen', 'Spread']) expect(clueProblem(ok, card), ok).toBeNull();
    expect(tooClose('berries', 'Berry')).toBe(true);
    expect(tooClose('baking', 'Bake')).toBe(true);
    expect(tooClose('rain', 'Train')).toBe(false);
    expect(tooClose('snow', 'Snowman')).toBe(true);
  });

  it('are refused by the fold too, the first good one counts, and late ones do not', () => {
    const s = fresh();
    expect(play(s, ['p1', 1, 'a', 'Toast'])).toBe(s);
    expect(play(s, ['p1', 1, 'a', 'two words'])).toBe(s);
    expect(play(s, ['p1', 1, 'a', 'Crunchy'], ['p1', 2, 'a', 'Sweet']).clues.get('p1')).toBe('Crunchy');
    expect(play(s, ['p1', CLUE_MS + CLUE_GRACE_MS - 1, 'a', 'Late']).clues.size).toBe(1);
    expect(play(s, ['p1', CLUE_MS + CLUE_GRACE_MS, 'a', 'Late'])).toBe(s);
  });
});

describe('the phases', () => {
  it('run on the clock when nobody does anything', () => {
    const s = fresh();
    const clueEnd = CLUE_MS + CLUE_GRACE_MS;
    expect(phaseAt(s, 0)).toBe('clue');
    expect(phaseAt(s, clueEnd - 1)).toBe('clue');
    expect(phaseAt(s, clueEnd)).toBe('discuss');
    expect(timeLeft(s, clueEnd)).toBe(90_000);
    expect(phaseAt(s, clueEnd + DISCUSS_MS)).toBe('lastCall');
    expect(phaseAt(s, clueEnd + DISCUSS_MS + LAST_CALL_MS)).toBe('verdict');
    // no votes: nobody is caught, and there is no steal
    expect(wordAt(s)).toBe(s.voteEnd + UNMASK_AT + WORD_AFTER_MS);
    expect(phaseAt(s, wordAt(s) - 1)).toBe('verdict');
    expect(phaseAt(s, wordAt(s))).toBe('reveal');
    expect(phaseAt(s, wordAt(s) + REVEAL_MS)).toBe('over');
    expect(phaseAt(s, MAX_ROUND_MS)).toBe('over');
    expect(meta.durationMs).toBeGreaterThanOrEqual(MAX_ROUND_MS);
  });

  it('move on once everyone has given a clue, with a full ninety seconds to talk', () => {
    expect(s0.clueEnd).toBe(5000 + ALL_CLUES_MS);
    expect(phaseAt(s0, s0.clueEnd + DISCUSS_MS - 1)).toBe('discuss');
  });

  it('end the argument once everyone has voted, and not before', () => {
    let s = s0;
    for (const id of ids.slice(0, 4)) s = play(s, [id, 20_000, 'v', id === 'p5' ? 'p1' : 'p5']);
    expect(phaseAt(s, 60_000)).toBe('discuss');
    s = play(s, ['p5', 61_000, 'v', 'p1']);
    expect(s.voteEnd).toBe(61_000 + ALL_VOTED_MS);
    // changing a vote in the last moment counts but does not hold things up
    s = play(s, ['p5', 61_500, 'v', 'p2']);
    expect(s.voteEnd).toBe(61_000 + ALL_VOTED_MS);
    expect(s.votes.get('p5')).toBe('p2');
  });

  it('give a caught imposter fifteen seconds, then show the word', () => {
    expect(caught(busted)).toBe(true);
    const open = stealStart(busted);
    expect(phaseAt(busted, busted.voteEnd)).toBe('verdict');
    expect(phaseAt(busted, open - 1)).toBe('verdict');
    expect(phaseAt(busted, open)).toBe('steal');
    expect(timeLeft(busted, open)).toBe(STEAL_MS);
    expect(stealEnd(busted)).toBe(open + STEAL_MS + STEAL_GRACE_MS);
    expect(wordAt(busted)).toBe(stealEnd(busted));
    expect(phaseAt(busted, stealEnd(busted))).toBe('reveal');
    expect(phaseAt(busted, stealEnd(busted) + REVEAL_MS)).toBe('over');
  });

  it('take one guess, from the imposter, of a word on the card, while the window is open', () => {
    const open = stealStart(busted);
    for (const m of [[crew[0]!, open + 1, 'g', secret], [imp, open - 1, 'g', secret], [imp, open + STEAL_MS + STEAL_GRACE_MS, 'g', secret], [imp, open + 1, 'g', 'Nonsense']] as Msg[]) {
      expect(play(busted, m)).toBe(busted);
    }
    const right = play(busted, [imp, open + 3000, 'g', secret]);
    expect(stolen(right)).toBe(true);
    expect(stealEnd(right)).toBe(open + 3000 + GUESS_HOLD_MS);
    expect(play(right, [imp, open + 3500, 'g', wrongWord])).toBe(right);
    expect(phaseAt(right, open + 3000)).toBe('steal');
    expect(phaseAt(right, open + 3000 + GUESS_HOLD_MS)).toBe('reveal');
  });

  it('have no steal for an imposter who got away', () => {
    const s = play(s0, [crew[0]!, 9000, 'v', crew[1]!]);
    expect(play(s, [imp, stealStart(s) + 1, 'g', secret])).toBe(s);
  });

  it('do not wait for a phone that has gone, and do wait for one that came back', () => {
    let s = play(fresh(), ...ids.slice(0, 4).map((id): Msg => [id, 5000, 'a', 'Lovely']), ['p5', 6000, AWAY_TAG]);
    expect(s.clueEnd).toBe(6000 + ALL_CLUES_MS);
    s = play(s, ['p5', 10_000, BACK_TAG], ...ids.slice(0, 4).map((id): Msg => [id, 20_000, 'v', id === 'p1' ? 'p2' : 'p1']));
    expect(phaseAt(s, 30_000)).toBe('discuss');
    s = play(s, ['p5', 31_000, AWAY_TAG]);
    expect(s.voteEnd).toBe(31_000 + ALL_VOTED_MS);
    // everybody gone: nobody to hurry for
    expect(play(fresh(), ...ids.map((id): Msg => [id, 1000, AWAY_TAG])).clueEnd).toBe(CLUE_MS + CLUE_GRACE_MS);
  });

  it('fold the same from a replay, wherever a device reloads', () => {
    const log: Msg[] = [
      ...ids.map((id, i): Msg => [id, 3000 + i, 'a', 'Lovely']),
      ...crew.map((id, i): Msg => [id, 9000 + i, 'v', imp]),
      [imp, 9500, 'v', crew[0]!],
      [imp, 25_000, 'g', secret],
    ];
    const whole = play(fresh(), ...log);
    for (let cut = 0; cut <= log.length; cut++) expect(play(play(fresh(), ...log.slice(0, cut)), ...log.slice(cut))).toEqual(whole);
    expect(stolen(whole)).toBe(true);
  });

  it('ignore early votes, votes for yourself or nobody, and junk', () => {
    const s = fresh();
    expect(play(s, ['p1', 100, 'v', 'p2'])).toBe(s);
    expect(play(s, ['zz', 100, 'a', 'who'])).toBe(s);
    expect(apply(s, { from: 'p1', at: 1, data: 'junk' })).toBe(s);
    expect(apply(s, { from: 'p1', at: 1, data: ['a', 7] })).toBe(s);
    expect(play(s0, ['p1', 9000, 'v', 'p1'])).toBe(s0);
    expect(play(s0, ['p1', 9000, 'v', 'nope'])).toBe(s0);
  });
});

describe('the verdict', () => {
  const pts = (s: State, id: string): number => meta.points![scoreOf(s, id)]!;

  it('pays 5 each to the others when the imposter is caught and cannot name the word', () => {
    for (const s of [busted, play(busted, [imp, stealStart(busted) + 1, 'g', wrongWord])]) {
      expect(tally(s)[0]!.id).toBe(imp);
      expect(scoreOf(s, imp)).toBe(SCORE.busted);
      expect(pts(s, imp)).toBe(0);
      for (const id of crew) expect([scoreOf(s, id), pts(s, id)]).toEqual([SCORE.nice_catch, 5]);
    }
  });

  it('pays the imposter 5 and the others 2 when the word is stolen', () => {
    const s = play(busted, [imp, stealStart(busted) + 1, 'g', secret]);
    expect([scoreOf(s, imp), pts(s, imp)]).toEqual([SCORE.stole_it, 5]);
    for (const id of crew) expect([scoreOf(s, id), pts(s, id)]).toEqual([SCORE.so_close, 2]);
  });

  it('pays the imposter 10 when someone else is accused, on a tie, and when nobody votes', () => {
    const wrong = play(s0, [crew[0]!, 9000, 'v', crew[1]!]);
    const tie = play(s0, [crew[0]!, 9000, 'v', imp], [imp, 9000, 'v', crew[0]!]);
    expect(accused(tie)).toBeNull();
    for (const s of [wrong, tie, s0]) {
      expect([scoreOf(s, imp), pts(s, imp)]).toEqual([SCORE.got_away, 10]);
      for (const id of crew) expect([scoreOf(s, id), pts(s, id)]).toEqual([SCORE.fooled, 0]);
    }
  });

  it('has a word for every outcome, within the scoreRange, and a higher score never earns less', () => {
    const all = Object.values(SCORE).sort();
    expect(all.map((n) => formatScore('imposter', n))).toEqual(['Busted', 'Fooled', 'So close', 'Nice catch', 'Stole it', 'Got away']);
    expect(meta.scoreRange).toEqual([0, 5]);
    for (let i = 1; i < all.length; i++) expect(meta.points![all[i]!]).toBeGreaterThanOrEqual(meta.points![all[i - 1]!]!);
  });
});

it('has a recording asked for every topic', () => {
  const lines = imposterLines();
  for (const c of CARDS) expect(lines).toContain(c.topic);
  expect(verdictLine('Ann', true).plain).toEqual(['Caught!']);
});

it('is a pack of its own with a loader and a stage view; clocks read as minutes', () => {
  expect(meta).toMatchObject({ pack: 'imposter', minPlayers: 3, live: 'custom' });
  expect(loaders.imposter).toBeTypeOf('function');
  expect(stageViews.imposter).toBeTypeOf('function');
  expect(clockText(90_000)).toBe('1:30');
  expect(clockText(9_001)).toBe('0:10');
});
