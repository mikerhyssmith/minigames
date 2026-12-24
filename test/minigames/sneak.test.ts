import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { hasGlyph } from '../../src/minigames/pixel/font';
import {
  ALL_IN_MS, ANSWER_MS, DRAW_MS, HANDS, LEAST, MAX_ROUND_MS, MAX_SCORE, RESULT_MS, SETTLE_MS, STYLES, Show, TOP, makeSlots,
  penToken, pointToken, undoToken,
} from '../../src/minigames/sneak/logic';
import { ROWS } from '../../src/minigames/sneak/words';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const LINE = penToken(0) + pointToken(5, 5) + pointToken(60, 60);

describe('the words', () => {
  it('are all different, fit the buttons and the TV, and use characters the font has', () => {
    const all = ROWS.flat();
    expect(ROWS.length).toBeGreaterThanOrEqual(70);
    expect(ROWS.length % 2).toBe(0); // answers come from one half, red herrings from the other
    for (const row of ROWS) expect(row).toHaveLength(4);
    for (const w of all) {
      expect(w.length, w).toBeLessThanOrEqual(11);
      for (const ch of w + w.toUpperCase()) expect(ch === ' ' || hasGlyph(ch), `"${ch}" in ${w}`).toBe(true);
    }
  });

  it('has no word twice, whatever the case', () => {
    const all = ROWS.flat().map((w) => w.toLowerCase());
    expect(all.filter((w, i) => all.indexOf(w) !== i)).toEqual([]);
  });

  it('gets every word drawn sooner or later, across decks', () => {
    const answers = new Set<string>();
    for (let seed = 0; seed < 300 * HANDS; seed++) for (const s of makeSlots(seed, ids(12))) answers.add(s.word);
    expect(answers.size).toBe(ROWS.length * 4);
  });

  it('no answer comes back in a deck, and no word is seen twice in a round, whatever the room', () => {
    for (let deck = 0; deck < 20; deck++) {
      const answers: string[] = [];
      for (let hand = 0; hand < HANDS; hand++) {
        const slots = makeSlots(deck * HANDS + hand, ids(12));
        answers.push(...slots.map((s) => s.word));
        const options = slots.flatMap((s) => s.options);
        expect(new Set(options).size).toBe(options.length); // or a word already seen as a red herring gives itself away
      }
      expect(new Set(answers).size).toBe(HANDS * 12);
    }
  });
});

describe('the drawings', () => {
  it('two each in a small room, one in a big one, never the same artist twice running', () => {
    for (let n = 2; n <= 12; n++) {
      for (let seed = 0; seed < 40; seed++) {
        const slots = makeSlots(seed * 7919, ids(n));
        const turns = n <= 4 ? 2 : 1;
        expect(slots).toHaveLength(n * turns);
        for (const id of ids(n)) expect(slots.filter((s) => s.player === id).map((s) => s.turn).sort()).toEqual(turns === 2 ? [0, 1] : [0]);
        slots.forEach((s, i) => i > 0 && expect(s.player, `${n} players, seed ${seed}`).not.toBe(slots[i - 1]!.player));
      }
    }
  });

  it('each has four answers: the word, one that looks like it, and two that look like each other', () => {
    const rowOf = (w: string): number => ROWS.findIndex((r) => r.includes(w));
    const places = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      for (const s of makeSlots(seed, ids(12))) {
        const rows = s.options.map(rowOf);
        expect(new Set(s.options).size).toBe(4);
        expect(rows.filter((r) => r === rowOf(s.word))).toHaveLength(2);
        expect(new Set(rows).size).toBe(2);
        places.add(s.options.indexOf(s.word));
      }
    }
    expect(places.size).toBe(4);
  });

  it('starts with the peel and uses every reveal before one comes back', () => {
    const styles = makeSlots(99, ids(12)).map((s) => s.style);
    expect(styles[0]).toBe('peel');
    expect(new Set(styles.slice(0, STYLES.length)).size).toBe(STYLES.length);
    styles.forEach((s, i) => i > 0 && expect(s).not.toBe(styles[i - 1]));
  });
});

describe('the round', () => {
  const say = (show: Show, from: string, at: number, ...data: unknown[]): void => show.handle({ from, at, data });
  // A room where everyone draws a line at once and is done 5 s later, turn by turn.
  const drawn = (n: number, seed = 5): Show => {
    const show = new Show(seed, ids(n));
    for (let turn = 0; turn < show.turns; turn++) {
      const { open } = show.turnTimes(turn);
      for (const id of ids(n)) say(show, id, open + 100, 'i', turn, 0, LINE);
      for (const id of ids(n)) say(show, id, open + 5000, 'd', turn, 1);
    }
    return show;
  };
  const optionOf = (show: Show, slot: number, right: boolean): number => {
    const s = show.slots[slot]!;
    return right ? s.options.indexOf(s.word) : s.options.findIndex((w) => w !== s.word);
  };

  it('never outlasts the time the server gives it, nor the scores their range', () => {
    expect(MAX_ROUND_MS).toBeLessThan(MINIGAMES.sneak!.durationMs);
    expect(MINIGAMES.sneak!.scoreRange).toEqual([0, MAX_SCORE]);
    for (let n = 1; n <= 12; n++) {
      const show = new Show(3, ids(n));
      for (let turn = 0; turn < show.turns; turn++) for (const id of ids(n)) say(show, id, show.turnTimes(turn).open + 7000, 'i', turn, 0, LINE);
      expect(show.overAt, `${n} players`).toBeLessThanOrEqual(MAX_ROUND_MS);
      expect(show.phaseAt(MAX_ROUND_MS).kind).toBe('over');
    }
  });

  it('shows each drawing, then its answer, then the wall', () => {
    const show = drawn(5);
    const t = show.showStart;
    expect(show.phaseAt(t - 1).kind).toBe('settle');
    expect(show.phaseAt(t)).toMatchObject({ kind: 'guess', slot: 0 });
    expect(show.phaseAt(t + show.revealMs)).toMatchObject({ kind: 'answer', slot: 0 });
    expect(show.phaseAt(t + show.revealMs + ANSWER_MS)).toMatchObject({ kind: 'guess', slot: 1 });
    const end = t + 5 * (show.revealMs + ANSWER_MS);
    expect(show.phaseAt(end).kind).toBe('result');
    expect(show.phaseAt(end + RESULT_MS).kind).toBe('over');
  });

  it('skips blank paper, including a drawing rubbed out with undo', () => {
    const show = new Show(5, ids(5));
    for (const id of ['p1', 'p2', 'p3']) say(show, id, 100, 'i', 0, 0, LINE);
    say(show, 'p3', 300, 'i', 0, LINE.length, undoToken());
    expect(show.shown().map((s) => s.player).sort()).toEqual(['p1', 'p2']);
    const none = new Show(5, ids(5));
    expect(none.phaseAt(none.showStart).kind).toBe('over');
    expect(none.score('p1')).toBe(0);
  });

  it('pays more for a quicker guess, and the artist what the others got on average', () => {
    const show = drawn(5);
    const t = show.showStart;
    const artist = show.slots[0]!.player;
    const [a, b, c, d] = ids(5).filter((id) => id !== artist) as [string, string, string, string];
    say(show, a, t, 'g', 0, optionOf(show, 0, true));
    say(show, b, t + show.revealMs / 2, 'g', 0, optionOf(show, 0, true));
    say(show, c, t + show.revealMs / 2, 'g', 0, optionOf(show, 0, false));
    expect(show.score(a)).toBe(TOP);
    expect(show.score(b)).toBe((TOP + LEAST) / 2);
    expect(show.score(c)).toBe(0);
    expect(show.score(d)).toBe(0);
    expect(show.score(artist)).toBe(Math.round((TOP + (TOP + LEAST) / 2) / 4));
  });

  it('moves on as soon as everyone has guessed', () => {
    const show = drawn(5);
    const t = show.showStart;
    for (const id of ids(5)) say(show, id, t + 2000, 'g', 0, 1); // the artist's own does not count
    expect(show.guessesAt(0).size).toBe(4);
    expect(show.phaseAt(t + 2000 + ALL_IN_MS)).toMatchObject({ kind: 'answer', slot: 0 });
  });

  it('takes one guess each, for the drawing on show, from the players in the round', () => {
    const show = drawn(5);
    const t = show.showStart;
    const me = ids(5).find((id) => id !== show.slots[0]!.player && id !== show.slots[1]!.player)!;
    say(show, me, t - 1, 'g', 0, 0);
    say(show, me, t + 1, 'g', 1, 0);
    say(show, me, t + 1, 'g', 0, 4);
    say(show, me, t + 1, 'g', 0, 'x');
    say(show, 'stranger', t + 1, 'g', 0, 0);
    show.handle({ from: me, at: t + 1, data: null });
    expect(show.guessesAt(0).size).toBe(0);
    say(show, me, t + 5, 'g', 0, optionOf(show, 0, false));
    say(show, me, t + 6, 'g', 0, optionOf(show, 0, true)); // no second go
    expect(show.guessesAt(0).get(me)).toMatchObject({ right: false, points: 0 });
    say(show, me, t + show.revealMs + 10, 'g', 0, 0); // the answer is out
    expect(show.guessesAt(0).size).toBe(1);
  });

  it('takes no more ink once the drawings are on show', () => {
    const show = drawn(5);
    const before = show.ink(0, 'p1').raw;
    say(show, 'p1', show.showStart, 'i', 0, before.length, LINE);
    expect(show.ink(0, 'p1').raw).toBe(before);
    expect(show.showStart).toBeLessThan(DRAW_MS + SETTLE_MS);
  });
});
