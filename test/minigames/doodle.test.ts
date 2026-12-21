import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { GAME_MAX_BYTES } from '../../src/shared/constants';
import {
  ADMIRE_MS, DONE_BEAT_MS, DRAW_MS, HANDS, Ink, MAX_ROUND_MS, PASS_MS, RESULT_MS, SETTLE_MS, Show, UNFOLD_MS, VOTE_HOLD_MS,
  VOTE_MS, dealPrompts, makePlan, penToken, pointToken, rankable, undoToken, wrap,
} from '../../src/minigames/doodle/logic';
import { PROMPTS } from '../../src/minigames/doodle/prompts';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('who draws what', () => {
  it('fits every group from 3 to 12: 3 or 4 pictures of 3 or 4 sections, everyone drawing every turn', () => {
    for (let n = 3; n <= 12; n++) {
      for (let seed = 0; seed < 60; seed++) {
        const plan = makePlan(seed * 7919, ids(n));
        const label = `${n} players, seed ${seed}`;
        expect([3, 4], label).toContain(plan.pictures.length);
        for (const pic of plan.pictures) {
          expect([3, 4], label).toContain(pic.slots.length);
          expect(pic.slots.map((s) => s.section), label).toEqual(pic.slots.map((_, i) => i));
          expect(new Set(pic.slots.map((s) => s.player)).size, `${label}: someone has a picture twice`).toBe(pic.slots.length);
        }
        for (let turn = 0; turn < plan.turns; turn++) {
          expect(plan.slots.filter((s) => s.turn === turn).map((s) => s.player).sort(), label).toEqual(ids(n).sort());
        }
        for (const id of ids(n)) {
          const sections = plan.slots.filter((s) => s.player === id).map((s) => s.section);
          expect(new Set(sections).size, `${label}: ${id} draws ${sections}`).toBe(sections.length);
        }
      }
    }
  });

  it('is the table agreed with the owner', () => {
    const table = Object.fromEntries([3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [n, [makePlan(1, ids(n)).turns, makePlan(1, ids(n)).pictures.length]]));
    expect(table).toEqual({ 3: [3, 3], 4: [3, 4], 5: [2, 3], 6: [2, 4], 7: [2, 4], 8: [2, 4], 9: [1, 3], 10: [1, 3], 11: [1, 3], 12: [1, 4] });
  });

  it('still works for one or two (an explicit playlist can start it)', () => {
    for (const n of [1, 2]) {
      const show = new Show(5, ids(n));
      expect(show.plan.pictures).toHaveLength(n);
      expect(show.phaseAt(1e7).kind).toBe('over');
      expect(show.score('p1')).toBe(0);
    }
  });
});

describe('the prompts', () => {
  it('fit their places and use only characters the font has', () => {
    for (const p of PROMPTS) {
      expect(p.short.length, p.short).toBeLessThanOrEqual(12);
      expect(wrap(p.text, 14).length, p.text).toBeLessThanOrEqual(3);
      for (const l of wrap(p.text, 14)) expect(l.length, l).toBeLessThanOrEqual(14);
      expect(wrap(p.text, 12).length, `${p.text} on the stage`).toBeLessThanOrEqual(3);
      const reveal = wrap(p.text, 11); // beside the unfolded picture, over the artists
      expect(reveal.length, `${p.text} at the reveal`).toBeLessThanOrEqual(4);
      for (const l of reveal) expect(l.length, l).toBeLessThanOrEqual(11);
      expect(p.hints).toHaveLength(4);
      for (const h of p.hints) expect(h.length, h).toBeLessThanOrEqual(24);
      for (const ch of [p.short, p.text, ...p.hints].join('')) expect(hasGlyph(ch), `"${ch}" in ${p.text}`).toBe(true);
    }
    expect(new Set(PROMPTS.map((p) => p.short)).size).toBe(PROMPTS.length);
  });

  it('do not come back within a deck', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(HANDS * 4);
    const seen = Array.from({ length: HANDS }, (_, hand) => dealPrompts(1234 * HANDS + hand, 4)).flat();
    expect(new Set(seen).size).toBe(HANDS * 4);
  });
});

describe('ink', () => {
  const line = penToken(2) + pointToken(0, 0) + pointToken(175, 87) + pointToken(40, 9);

  it('comes back as it was drawn, with undo', () => {
    const ink = new Ink();
    ink.push(line);
    expect(ink.strokes).toEqual([{ colour: 2, points: [0, 0, 175, 87, 40, 9] }]);
    ink.push(penToken(0) + pointToken(500, -4));
    expect(ink.strokes[1]).toEqual({ colour: 0, points: [175, 0] });
    ink.push(undoToken() + undoToken() + undoToken());
    expect(ink.strokes).toEqual([]);
    expect(ink.undos).toBe(2);
  });

  it('survives chunks cut anywhere, sent twice, or lost and sent again', () => {
    const ink = new Ink();
    ink.add(0, line.slice(0, 4));
    ink.add(8, line.slice(8)); // one before it went missing
    expect(ink.raw).toBe(line.slice(0, 4));
    ink.add(4, line.slice(4, 8));
    ink.add(2, line.slice(2, 8));
    ink.add(8, line.slice(8));
    expect(ink.raw).toBe(line);
    expect(ink.strokes[0]!.points).toHaveLength(6);
  });

  it('ignores junk', () => {
    const ink = new Ink();
    ink.push('!!!' + '___' + pointToken(1, 1));
    expect(ink.strokes).toEqual([]);
    ink.add(-3, 'AAA');
    ink.add(0.5, 'AAA');
    expect(ink.raw).toHaveLength(9);
  });

  it('chunks fit the channel', () => {
    expect(JSON.stringify(['i', 2, 9000, 'A'.repeat(150)]).length).toBeLessThanOrEqual(GAME_MAX_BYTES);
  });
});

describe('the round', () => {
  const say = (show: Show, from: string, at: number, ...data: unknown[]): void => show.handle({ from, at, data });

  it('never outlasts the time the server gives it', () => {
    for (let n = 1; n <= 12; n++) {
      const show = new Show(3, ids(n));
      expect(show.voteEnd + RESULT_MS, `${n} players`).toBeLessThanOrEqual(MAX_ROUND_MS);
    }
    expect(MAX_ROUND_MS).toBeLessThan(MINIGAMES.doodle!.durationMs);
  });

  it('goes through its phases on time when nobody hurries', () => {
    const show = new Show(3, ids(4));
    expect(show.phaseAt(-500)).toMatchObject({ kind: 'draw', turn: 0 });
    expect(show.phaseAt(DRAW_MS)).toMatchObject({ kind: 'draw', turn: 1, open: DRAW_MS + PASS_MS });
    const reveal = 3 * DRAW_MS + 2 * PASS_MS + SETTLE_MS;
    expect(show.phaseAt(reveal - 1).kind).toBe('settle');
    expect(show.phaseAt(reveal)).toMatchObject({ kind: 'reveal', picture: 0 });
    const vote = reveal + 4 * (3 * UNFOLD_MS + ADMIRE_MS);
    expect(show.phaseAt(vote)).toMatchObject({ kind: 'vote', end: vote + VOTE_MS });
    expect(show.phaseAt(vote + VOTE_MS).kind).toBe('result');
  });

  it('ends a turn early once everyone is done, and not if someone picks the pen up again', () => {
    const show = new Show(3, ids(3));
    say(show, 'p1', 5000, 'd', 0, 1);
    say(show, 'p2', 6000, 'd', 0, 1);
    say(show, 'p1', 7000, 'd', 0, 0);
    say(show, 'p3', 8000, 'd', 0, 1);
    expect(show.turnTimes(0).end).toBe(DRAW_MS);
    say(show, 'p1', 9000, 'd', 0, 1);
    expect(show.turnTimes(0).end).toBe(9000 + DONE_BEAT_MS);
    say(show, 'p1', 9100, 'd', 1, 1); // not that turn yet
    expect(show.isDone(1, 'p1')).toBe(false);
  });

  it('counts a ranking: best first, artists share their pictures, unranked pictures split what is left', () => {
    const show = new Show(11, ids(4));
    const t = show.voteStart;
    for (const id of ids(4)) say(show, id, t + 1000, 'v', 2, 0, 1, 3);
    expect(show.voteEnd).toBe(t + 1000 + VOTE_HOLD_MS);
    expect(show.ranking().map((r) => [r.picture, r.place])).toEqual([[2, 1], [0, 2], [1, 3], [3, 4]]);
    expect([0, 1, 2, 3].map((p) => Math.round(show.pictureShare(p) * 100))).toEqual([67, 33, 100, 0]);
    for (const id of ids(4)) {
      const shares = show.plan.pictures.filter((p) => p.slots.some((s) => s.player === id)).map((p) => show.pictureShare(p.index));
      expect(show.score(id)).toBe(Math.round((1000 * shares.reduce((a, b) => a + b)) / shares.length));
    }
    const half = new Show(11, ids(4));
    say(half, 'p1', t + 1, 'v', 2);
    expect(half.pictureShare(2)).toBe(1);
    expect(half.pictureShare(0)).toBeCloseTo(1 / 3);
    expect(half.voteEnd).toBe(t + VOTE_MS);
  });

  it('with one turn each, nobody can rank the picture they drew on', () => {
    for (const n of [9, 10, 11, 12]) {
      const show = new Show(4, ids(n));
      const own = show.plan.slots.find((s) => s.player === 'p1')!.picture;
      expect(rankable(show.plan, 'p1')).not.toContain(own);
      say(show, 'p1', show.voteStart + 5, 'v', own);
      expect(show.ballots.size).toBe(0);
      say(show, 'p1', show.voteStart + 5, 'v', ...rankable(show.plan, 'p1'));
      expect(show.hasVoted('p1')).toBe(true);
    }
  });

  it('with three players, votes go to a section, never your own', () => {
    const show = new Show(4, ids(3));
    const t = show.voteStart + 10;
    const of = (id: string) => show.plan.slots.find((s) => s.player === id)!.index;
    say(show, 'p1', t, 'p', of('p1'));
    expect(show.hasVoted('p1')).toBe(false);
    say(show, 'p1', t, 'p', of('p2'));
    say(show, 'p3', t, 'p', of('p2'));
    say(show, 'p2', t, 'p', of('p3'));
    expect(['p1', 'p2', 'p3'].map((id) => show.score(id))).toEqual([0, 1000, 500]);
  });

  it('does not count votes from outside the vote, or nonsense', () => {
    const show = new Show(4, ids(6));
    const t = show.voteStart;
    say(show, 'p1', t - 1, 'v', 0);
    say(show, 'p1', t + 1, 'v', 0, 0);
    say(show, 'p1', t + 1, 'v', 9);
    say(show, 'p1', t + 1, 'v', 'x');
    say(show, 'stranger', t + 1, 'v', 0);
    say(show, 'p1', t + VOTE_MS, 'v', 0);
    show.handle({ from: 'p1', at: t, data: null });
    expect(show.ballots.size).toBe(0);
  });
});
