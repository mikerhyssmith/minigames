import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { GAME_MAX_BYTES } from '../../src/shared/constants';
import {
  ADMIRE_MS, DONE_BEAT_MS, DRAW_MS, HANDS, Ink, MAX_ROUND_MS, PAPER_H, PAPER_W, PASS_MS, READ_MS, RESULT_MS, SETTLE_MS, Show, UNFOLD_MS, VOTE_HOLD_MS,
  VOTE_MS, dealPrompts, fillToken, makePlan, penToken, pointToken, rankable, undoToken, wrap,
} from '../../src/minigames/doodle/logic';
import { Raster, guideOf } from '../../src/minigames/doodle/raster';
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
      expect(wrap(p.text, 14).length, p.text).toBeLessThanOrEqual(2);
      for (const l of wrap(p.text, 14)) expect(l.length, l).toBeLessThanOrEqual(14);
      expect(wrap(p.text, 12).length, `${p.text} on the stage`).toBeLessThanOrEqual(3);
      const reveal = wrap(p.text, 11); // beside the unfolded picture, over the artists
      expect(reveal.length, `${p.text} at the reveal`).toBeLessThanOrEqual(4);
      for (const l of reveal) expect(l.length, l).toBeLessThanOrEqual(11);
      expect(p.hints).toHaveLength(4);
      for (const h of p.hints) {
        expect(wrap(h, 14).length, h).toBeLessThanOrEqual(2);
        for (const l of wrap(h, 14)) expect(l.length, l).toBeLessThanOrEqual(14);
      }
      for (const ch of [p.short, p.text, ...p.hints].join('')) expect(hasGlyph(ch), `"${ch}" in ${p.text}`).toBe(true);
    }
  });

  it('are plenty, with no short name or prompt twice, whatever the case', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(130);
    for (const all of [PROMPTS.map((p) => p.short), PROMPTS.map((p) => p.text)]) {
      expect(new Set(all.map((s) => s.toLowerCase())).size).toBe(all.length);
    }
  });

  it('all get dealt sooner or later, across decks', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 300 * HANDS; seed++) for (const p of dealPrompts(seed, 4)) seen.add(p.short);
    expect(seen.size).toBe(PROMPTS.length);
  });

  it('do not come back within a deck', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(HANDS * 4);
    const seen = Array.from({ length: HANDS }, (_, hand) => dealPrompts(1234 * HANDS + hand, 4)).flat();
    expect(new Set(seen).size).toBe(HANDS * 4);
  });
});

describe('ink', () => {
  const line = penToken(2) + pointToken(0, 0) + pointToken(175, 159) + pointToken(40, 9);

  it('comes back as it was drawn, with undo', () => {
    const ink = new Ink();
    ink.push(line);
    expect(ink.strokes).toEqual([{ colour: 2, points: [0, 0, 175, 159, 40, 9] }]);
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

describe('the marker and the fill', () => {
  const at = (r: Raster, x: number, y: number): number => r.px[y * PAPER_W + x]!;
  const box = (c: number, x0: number, y0: number, x1: number, y1: number): string =>
    penToken(c) + pointToken(x0, y0) + pointToken(x1, y0) + pointToken(x1, y1) + pointToken(x0, y1) + pointToken(x0, y0);
  const drawn = (section: number, raw: string): Raster => {
    const ink = new Ink();
    ink.push(raw);
    const r = new Raster(section);
    r.sync(ink);
    return r;
  };

  it('fills a closed shape and nothing else, even across the faint body', () => {
    const r = drawn(1, box(0, 20, 40, 150, 120) + fillToken(4) + pointToken(88, 80));
    for (const [x, y] of [[30, 50], [88, 80], [140, 110]] as const) expect(at(r, x, y)).toBe(5);
    expect(at(r, 20, 80)).toBe(1);
    expect(at(r, 88, 20)).toBe(0);
    expect(at(r, 5, 5)).toBe(0);
  });

  it('is held in by the faint body when nothing else is there', () => {
    for (const section of [0, 1, 2]) {
      const body = drawn(section, fillToken(1) + pointToken(88, section === 2 ? 20 : 90));
      expect(at(body, 88, section === 2 ? 20 : 90)).toBe(2);
      expect(at(body, 3, 60), `section ${section} leaks`).toBe(0);
      const behind = drawn(section, fillToken(1) + pointToken(3, 60));
      expect([at(behind, 3, 60), at(behind, 172, 60)]).toEqual([2, 2]);
      expect(at(behind, 88, section === 2 ? 20 : 90)).toBe(0);
    }
    expect(at(drawn(3, fillToken(4) + pointToken(88, 120)), 10, 20)).toBe(0);
  });

  it('changes the colour of what is there, and comes off with undo', () => {
    const ink = new Ink();
    const r = new Raster(0);
    ink.push(box(0, 60, 60, 110, 110) + fillToken(2) + pointToken(80, 80));
    r.sync(ink);
    ink.push(fillToken(8) + pointToken(80, 80));
    expect(r.sync(ink)).toBe(true);
    expect(at(r, 90, 90)).toBe(9);
    ink.push(undoToken());
    r.sync(ink);
    expect(at(r, 90, 90)).toBe(3);
    expect(r.sync(ink)).toBe(false);
  });

  it('comes out the same however the ink was cut up on the way', () => {
    const raw = box(0, 40, 30, 130, 120) + fillToken(3) + pointToken(80, 70) + undoToken() + fillToken(5) + pointToken(80, 70) + box(1, 60, 60, 90, 90);
    const whole = drawn(1, raw);
    const ink = new Ink();
    const r = new Raster(1);
    for (let i = 0; i < raw.length; i += 2) {
      ink.add(i, raw.slice(i, i + 2));
      r.sync(ink);
    }
    expect(Buffer.from(r.px).equals(Buffer.from(whole.px))).toBe(true);
  });

  it('has a faint body that meets at the folds', () => {
    const outside = (section: number, row: number): number[] => {
      const line = guideOf(section).subarray(row * PAPER_W, (row + 1) * PAPER_W);
      return [line.indexOf(1), line.lastIndexOf(1)];
    };
    expect(outside(0, PAPER_H - 1)).toEqual(outside(1, 0));
    const waist = outside(1, PAPER_H - 1);
    outside(2, 0).forEach((x, i) => expect(Math.abs(x - waist[i]!)).toBeLessThanOrEqual(1));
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
    const turn = READ_MS + DRAW_MS; // nobody draws a line, so the clocks start by themselves
    expect(show.phaseAt(turn)).toMatchObject({ kind: 'draw', turn: 1, open: turn + PASS_MS });
    const reveal = 3 * turn + 2 * PASS_MS + SETTLE_MS;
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
    expect(show.turnTimes(0).end).toBe(READ_MS + DRAW_MS);
    say(show, 'p1', 9000, 'd', 0, 1);
    expect(show.turnTimes(0).end).toBe(9000 + DONE_BEAT_MS);
    say(show, 'p1', 9100, 'd', 1, 1); // not that turn yet
    expect(show.isDone(1, 'p1')).toBe(false);
  });

  it('starts each player\'s clock at their own first line', () => {
    const show = new Show(3, ids(3));
    const line = penToken(0) + pointToken(5, 5);
    say(show, 'p1', 2000, 'i', 0, 0, line);
    expect(show.ownTimes(0, 'p1')).toEqual({ began: true, start: 2000, end: 2000 + DRAW_MS });
    expect(show.turnTimes(0).end).toBe(READ_MS + DRAW_MS); // the others have not begun
    say(show, 'p2', 3000, 'i', 0, 0, line);
    say(show, 'p3', 4000, 'i', 0, 0, line);
    say(show, 'p3', 9000, 'i', 0, 6, pointToken(9, 9));
    expect(show.turnTimes(0).end).toBe(4000 + DRAW_MS);
    say(show, 'p3', 10000, 'd', 0, 1); // the slowest is done: the turn waits for the next slowest
    expect(show.turnTimes(0).end).toBe(3000 + DRAW_MS);
  });

  it('gives nobody longer for sitting and thinking', () => {
    const show = new Show(3, ids(3));
    say(show, 'p1', READ_MS + 9000, 'i', 0, 0, penToken(0) + pointToken(5, 5));
    expect(show.ownTimes(0, 'p1').end).toBe(READ_MS + DRAW_MS);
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
