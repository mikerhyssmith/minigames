import { describe, expect, it } from 'vitest';
import {
  championSpeech, countdownLabel, goScale, introSpeech, isOut, joinNames, joinUrl, knockoutSpeech, lastStandingSpeech, leadSpeech, leaderChange, noteSubmissions, podiumGroups, podiumLayout, qrPath, revealTimes,
  rowSize, sortResults, sortStandings, timerFraction, winnerResults, winsSpeech,
} from '../../src/stage/helpers';
import type { RoundResult, Standing } from '../../src/shared/protocol';

const st = (playerId: string, rank: number, previousRank: number | null = null): Standing => ({ playerId, score: 0, rank, previousRank });
const rr = (playerId: string, place: number, score: number | null = 1): RoundResult => ({ playerId, place, score, points: 0 });

describe('stage helpers', () => {
  it('maps time to go onto countdown labels', () => {
    expect([3999, 2999, 1999, 999, 0, -100].map(countdownLabel)).toEqual(['Ready?', '3', '2', '1', 'GO!', 'GO!']);
  });

  it('sizes a longer word than GO! to take the same width', () => {
    expect(goScale(11, 'GO!')).toBe(11);
    expect(goScale(20, 'GO!')).toBe(20);
    expect(goScale(11, 'MARKS')).toBe(7);
    expect(goScale(14, 'STEADY')).toBe(7);
    expect(goScale(11, '')).toBe(11);
    expect(goScale(4, 'STEADY')).toBe(4);
  });

  it('drains the timer to the end of the game', () => {
    expect(timerFraction(1000, 1000, 10000)).toBe(1);
    expect(timerFraction(6000, 1000, 10000)).toBeCloseTo(0.5);
    expect(timerFraction(99999, 1000, 10000)).toBe(0);
  });

  it('spreads reveal times across the beat, ending with the longest pause', () => {
    const t = revealTimes(5, 10500);
    expect(t).toHaveLength(5);
    expect(t[0]).toBeGreaterThan(0);
    expect(t[4]).toBeLessThan(10500);
    const gaps = t.slice(1).map((v, i) => v - t[i]!);
    expect(gaps.every((g) => g > 0)).toBe(true);
    expect(gaps[3]).toBeGreaterThan(gaps[0]!);
    expect(revealTimes(1, 4500)).toHaveLength(1);
    expect(revealTimes(0, 4500)).toEqual([]);
  });

  it('sorts results by place and finds winners', () => {
    const sorted = sortResults([rr('c', 3), rr('a', 1), rr('b', 1), rr('d', 4, null)]);
    expect(sorted.map((r) => r.playerId)).toEqual(['a', 'b', 'c', 'd']);
    expect(winnerResults(sorted).map((r) => r.playerId)).toEqual(['a', 'b']);
    expect(winnerResults([rr('x', 1, null)])).toEqual([]);
  });

  it('orders standings by previous or new rank', () => {
    const s = [st('a', 1, 2), st('b', 2, 1), st('c', 3, 3)];
    expect(sortStandings(s, false).map((x) => x.playerId)).toEqual(['b', 'a', 'c']);
    expect(sortStandings(s, true).map((x) => x.playerId)).toEqual(['a', 'b', 'c']);
  });

  it('builds podium groups with ties and few players', () => {
    expect(podiumGroups([st('a', 1), st('b', 1), st('c', 3), st('d', 4)]).map((g) => [g.rank, g.ids])).toEqual([[1, ['a', 'b']], [3, ['c']]]);
    expect(podiumGroups([st('a', 1)])).toHaveLength(1);
    expect(podiumLayout(podiumGroups([st('a', 1), st('b', 2), st('c', 3)])).map((g) => g.rank)).toEqual([2, 1, 3]);
    expect(podiumLayout(podiumGroups([st('a', 1), st('b', 2)])).map((g) => g.rank)).toEqual([2, 1]);
  });

  it('only calls a new sole leader', () => {
    expect(leaderChange([st('a', 1, 2), st('b', 2, 1)])?.playerId).toBe('a');
    expect(leaderChange([st('a', 1, 1)])).toBeNull();
    expect(leaderChange([st('a', 1, null)])).toBeNull();
    expect(leaderChange([st('a', 1, 2), st('b', 1, 3)])).toBeNull();
  });

  it('sizes rows to fit', () => {
    expect(rowSize(12) * 12).toBeLessThan(45);
    expect(rowSize(1)).toBe(7);
  });

  it('passes a playlist on the stage address into the join address', () => {
    expect(joinUrl('https://x.test', 'ABCD')).toBe('https://x.test/?room=ABCD');
    expect(joinUrl('https://x.test', 'ABCD', '?room=ABCD')).toBe('https://x.test/?room=ABCD');
    expect(joinUrl('https://x.test', 'ABCD', '?room=ABCD&playlist=tiles,beam')).toBe('https://x.test/?room=ABCD&playlist=tiles,beam');
    expect(joinUrl('https://x.test', 'ABCD', '?pack=sports,classic')).toBe('https://x.test/?room=ABCD&pack=sports,classic');
  });

  it('joins names and makes a QR path', () => {
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
    const qr = qrPath('http://localhost:5221/?room=ABCD');
    expect(qr.size).toBeGreaterThan(20);
    expect(qr.path.startsWith('M')).toBe(true);
  });
});

describe('announcer lines', () => {
  it('varies the intro by round and calls the last one the final round', () => {
    const lines = [0, 1, 2, 3].map((r) => introSpeech(r, 5, 'Beam Jump', 'Jump!'));
    expect(lines[0]).toBe('Round one. Beam Jump. Jump!');
    expect(new Set(lines).size).toBeGreaterThan(2);
    expect(introSpeech(4, 5, 'Beam Jump', '')).toMatch(/^Final round/);
    expect(introSpeech(0, 1, 'Beam Jump', '')).toMatch(/^Round one/);
    expect(introSpeech(1, 5, 'Beam Jump', '')).toBe(introSpeech(1, 5, 'Beam Jump', ''));
  });

  it('names winners, singly and tied', () => {
    expect(winsSpeech(['Dad'], 0)).toBe('Dad takes it.');
    expect(winsSpeech(['Dad', 'Mum'], 0)).toContain('Dad and Mum');
    expect(winsSpeech(['Dad'], 1)).not.toBe(winsSpeech(['Dad'], 0));
  });

  it('says something for leads, knockouts, last standing and the champion', () => {
    for (let r = 0; r < 6; r++) {
      expect(leadSpeech('Ann', r)).toContain('Ann');
      expect(knockoutSpeech('Ann', r)).toContain('Ann');
      expect(lastStandingSpeech('Ann', r)).toContain('Ann');
    }
    expect(championSpeech(['Ann'])).toContain('Ann is your champion');
    expect(championSpeech(['Ann', 'Bo'])).toContain('Ann and Bo share the title');
  });
});

describe('survival knockouts', () => {
  it('remembers when a result was first seen', () => {
    const seen = new Map<string, number>();
    noteSubmissions(seen, ['a'], 100);
    noteSubmissions(seen, ['a', 'b'], 200);
    expect([...seen]).toEqual([['a', 100], ['b', 200]]);
  });

  it('counts a result before time-up as out, and one at time-up as still in', () => {
    const goAt = 10_000;
    expect(isOut(undefined, goAt, 30_000)).toBe(false);
    expect(isOut(15_000, goAt, 30_000)).toBe(true);
    expect(isOut(39_700, goAt, 30_000)).toBe(false);
    expect(isOut(40_100, goAt, 30_000)).toBe(false);
  });
});
