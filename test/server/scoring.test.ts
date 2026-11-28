import { describe, expect, it } from 'vitest';
import { computeStandings, finaleAwards, rankRound, rankTotals, roundAwards } from '../../src/server/scoring';

describe('rankRound', () => {
  it('ranks higher-wins best to worst with points', () => {
    const r = rankRound(
      [
        { playerId: 'a', score: 10 },
        { playerId: 'b', score: 30 },
        { playerId: 'c', score: 20 },
      ],
      'higher-wins',
    );
    expect(r.map((x) => [x.playerId, x.place, x.points])).toEqual([['b', 1, 10], ['c', 2, 7], ['a', 3, 5]]);
  });

  it('ranks lower-wins', () => {
    const r = rankRound([{ playerId: 'a', score: 50 }, { playerId: 'b', score: 5 }], 'lower-wins');
    expect(r.map((x) => x.playerId)).toEqual(['b', 'a']);
  });

  it('shares places on ties (1,1,3) and gives participation points past the table', () => {
    const entries = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ playerId: id, score: i < 2 ? 9 : 8 - i }));
    const r = rankRound(entries, 'higher-wins');
    expect(r.map((x) => x.place)).toEqual([1, 1, 3, 4, 5, 6, 7]);
    expect(r.map((x) => x.points)).toEqual([10, 10, 5, 3, 2, 1, 1]);
  });

  it('puts players without a result last, tied, with no points', () => {
    const r = rankRound(
      [{ playerId: 'a', score: null }, { playerId: 'b', score: 1 }, { playerId: 'c', score: null }],
      'higher-wins',
    );
    expect(r).toEqual([
      { playerId: 'b', score: 1, place: 1, points: 10 },
      { playerId: 'a', score: null, place: 2, points: 0 },
      { playerId: 'c', score: null, place: 2, points: 0 },
    ]);
  });
});

describe('standings and awards', () => {
  it('ranks totals with ties', () => {
    const ranks = rankTotals([{ playerId: 'a', score: 5 }, { playerId: 'b', score: 9 }, { playerId: 'c', score: 5 }]);
    expect([...ranks]).toEqual([['b', 1], ['a', 2], ['c', 2]]);
  });

  it('awards biggest climber for 2+ places and on-a-roll for back-to-back wins', () => {
    const standings = computeStandings(
      [{ playerId: 'a', score: 5 }, { playerId: 'b', score: 8 }, { playerId: 'c', score: 20 }],
      new Map([['a', 1], ['b', 2], ['c', 3]]),
    );
    const awards = roundAwards({ standings, joinOrder: ['a', 'b', 'c'], winnersByRound: [['c'], ['c']] });
    expect(awards.map((a) => [a.id, a.playerId])).toEqual([['biggest-climber', 'c'], ['on-a-roll', 'c']]);
    expect(awards[0]!.detail).toBe('Up 2 places');
  });

  it('gives no climber award for a one place gain', () => {
    const standings = computeStandings([{ playerId: 'a', score: 5 }, { playerId: 'b', score: 8 }], new Map([['a', 1], ['b', 2]]));
    expect(roundAwards({ standings, joinOrder: ['a', 'b'], winnersByRound: [['a'], ['b']] })).toEqual([]);
  });

  it('finale: champion is earliest tied player; most-wins only if someone else with 2+ wins', () => {
    const standings = computeStandings([{ playerId: 'a', score: 20 }, { playerId: 'b', score: 20 }, { playerId: 'c', score: 3 }], null);
    const awards = finaleAwards({ standings, joinOrder: ['a', 'b', 'c'], winnersByRound: [['b'], ['b'], ['a']] });
    expect(awards.map((a) => [a.id, a.playerId])).toEqual([['champion', 'a'], ['most-wins', 'b']]);
    const same = finaleAwards({ standings, joinOrder: ['a', 'b', 'c'], winnersByRound: [['a'], ['a'], ['b']] });
    expect(same.map((a) => a.id)).toEqual(['champion']);
    const single = finaleAwards({ standings, joinOrder: ['a', 'b', 'c'], winnersByRound: [['b'], ['c'], ['a']] });
    expect(single.map((a) => a.id)).toEqual(['champion']);
  });
});
