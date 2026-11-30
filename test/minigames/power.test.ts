import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  K, WIN_DIFF, applyMessage, finalWinner, initPower, leadSize, leader, maxPlausibleCount, powerScore, powerStatus, splitTeams, stepMarker, tapsFromStream,
  teamMean, teamShare, type Marker, type PowerState,
} from '../../src/minigames/power/logic';

const DUR = MINIGAMES.power!.durationMs;
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);

// Both sides tap in step up to n each (level all the way), every 100 ms from 4 s.
function pace(a: string, b: string, n: number): Array<[string, number, number]> {
  const out: Array<[string, number, number]> = [];
  for (let c = 10; c <= n; c += 10) out.push([a, 4000 + c * 100, c], [b, 4000 + c * 100 + 50, c]);
  return out;
}

// Feeds counts as [from, at, count] into the reducer, in order.
function feed(state: PowerState, ...msgs: Array<[string, number, number]>): PowerState {
  let s = state;
  for (const [from, at, n] of msgs) s = applyMessage(s, { from, at, data: ['c', n] }, DUR);
  return s;
}

describe('power meta', () => {
  it('is registered as the design says', () => {
    const m = MINIGAMES.power!;
    expect(m.title).toBe('Power Struggle');
    expect(m.icon).toBe('🪢');
    expect(m.durationMs).toBe(20000);
    expect(m.scoring).toBe('higher-wins');
    expect(m.live).toBe('custom');
    expect(m.minPlayers).toBe(2);
    expect(m.instruction).toBe('Two teams, one meter. Tap as fast as you can to drag it to your side!');
  });
});

describe('power teams', () => {
  it.each([[2, 1, 1], [3, 0, 0], [5, 0, 0], [12, 6, 6]])('splits %i players in two', (n, ea, eb) => {
    const t = splitTeams(7, ids(n));
    expect(t.a.length + t.b.length).toBe(n);
    expect(new Set([...t.a, ...t.b]).size).toBe(n);
    expect(Math.abs(t.a.length - t.b.length)).toBe(n % 2);
    if (n % 2 === 0) expect([t.a.length, t.b.length]).toEqual([ea, eb]);
  });

  it('is the same for the same seed and players, and varies with the seed', () => {
    for (const n of [2, 3, 5, 12]) {
      expect(splitTeams(99, ids(n))).toEqual(splitTeams(99, ids(n)));
    }
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(JSON.stringify(splitTeams(seed, ids(5))));
    expect(seen.size).toBeGreaterThan(8);
  });

  it('gives the extra player to either team, depending on the seed', () => {
    let aBigger = 0;
    for (let seed = 1; seed <= 200; seed++) if (splitTeams(seed, ids(5)).a.length === 3) aBigger++;
    expect(aBigger).toBeGreaterThan(60);
    expect(aBigger).toBeLessThan(140);
  });

  it('keeps each team in the round order', () => {
    const t = splitTeams(5, ids(12));
    expect(t.a).toEqual([...t.a].sort((x, y) => ids(12).indexOf(x) - ids(12).indexOf(y)));
    expect(t.b).toEqual([...t.b].sort((x, y) => ids(12).indexOf(x) - ids(12).indexOf(y)));
  });
});

// Two players, one each side: p1 and p2 (which one is team A depends on the seed).
function duel(): { s: PowerState; a: string; b: string } {
  const s = initPower(3, ids(2));
  return { s, a: s.teams.a[0]!, b: s.teams.b[0]! };
}

describe('power meter', () => {
  it('is K times the difference of the team means, clamped', () => {
    expect(K).toBeCloseTo(1 / WIN_DIFF);
    const { s, a, b } = duel();
    const s1 = feed(s, [a, 1000, 6], [b, 1100, 2]);
    expect(s1.meter).toBeCloseTo(K * 4);
    const s2 = feed(s, [b, 1000, 8]);
    expect(s2.meter).toBeCloseTo(-K * 8);
    expect(teamShare(s1, a)).toBeCloseTo((1 + K * 4) / 2);
    expect(teamShare(s1, b)).toBeCloseTo((1 - K * 4) / 2);
  });

  it('judges uneven teams by means, not totals', () => {
    const s = initPower(1, ids(3));
    const [x, y] = s.teams.a.length === 2 ? s.teams.a : s.teams.b;
    const [z] = s.teams.a.length === 2 ? s.teams.b : s.teams.a;
    const two = s.teams.a.length === 2 ? 'a' : 'b';
    // x and y tap 10 each (mean 10) against z's 10: level, though the pair has twice the taps.
    const lvl = feed(s, [x!, 1000, 10], [y!, 1100, 10], [z!, 1200, 10]);
    expect(lvl.meter).toBe(0);
    expect(teamMean(lvl, two)).toBe(10);
    expect(leader(lvl)).toBeNull();
    // z pulls ahead of the pair's mean by 5.
    const ahead = feed(lvl, [z!, 1500, 15]);
    expect(Math.abs(ahead.meter)).toBeCloseTo(K * 5);
    expect(leader(ahead)).toBe(two === 'a' ? 'b' : 'a');
  });
});

describe('power stream rules', () => {
  it('ignores a count lower than the sender previous one, and repeats', () => {
    const { s, a } = duel();
    const s1 = feed(s, [a, 1000, 10]);
    expect(feed(s1, [a, 1200, 7])).toBe(s1);
    expect(feed(s1, [a, 1200, 10])).toBe(s1);
    expect(feed(s1, [a, 1400, 11]).counts[a]).toBe(11);
  });

  it('ignores implausibly high counts (more than 20 taps a second since go)', () => {
    const { s, a } = duel();
    expect(maxPlausibleCount(1000)).toBeGreaterThanOrEqual(20);
    expect(feed(s, [a, 1000, maxPlausibleCount(1000) + 1])).toBe(s);
    expect(feed(s, [a, 1000, maxPlausibleCount(1000)]).counts[a]).toBe(maxPlausibleCount(1000));
    // The same count a little later is fine, and the rejected one did not become the baseline.
    const s2 = feed(s, [a, 1000, 500], [a, 5000, 60]);
    expect(s2.counts[a]).toBe(60);
  });

  it('ignores other messages, strangers, junk and messages after time-up', () => {
    const { s, a } = duel();
    for (const data of [['g', 1, 2], 'c', ['c'], ['c', 'x'], ['c', 1.5], ['c', -1], null, 5, { c: 3 }]) {
      expect(applyMessage(s, { from: a, at: 1000, data }, DUR)).toBe(s);
    }
    expect(applyMessage(s, { from: 'stranger', at: 1000, data: ['c', 3] }, DUR)).toBe(s);
    expect(feed(s, [a, DUR + 1, 5])).toBe(s);
    expect(feed(s, [a, DUR, 5]).counts[a]).toBe(5);
  });
});

describe('power outcome', () => {
  it('wins at exactly WIN_DIFF taps ahead (means), not before', () => {
    const { s, a, b } = duel();
    const almost = feed(s, [a, 3000, WIN_DIFF - 1]);
    expect(almost.winner).toBeNull();
    expect(almost.meter).toBeLessThan(1);
    const won = feed(almost, [a, 3100, WIN_DIFF]);
    expect(won.winner).toBe('a');
    expect(won.decidedAt).toBe(3100);
    expect(won.meter).toBe(1);
    const lost = feed(s, [b, 3000, WIN_DIFF]);
    expect(lost.winner).toBe('b');
    expect(lost.meter).toBe(-1);
  });

  it('ignores counts after the win', () => {
    const { s, a, b } = duel();
    const won = feed(s, [a, 3100, WIN_DIFF]);
    const later = feed(won, [b, 3200, 200], [a, 3300, 150]);
    expect(later).toBe(won);
    expect(later.winner).toBe('a');
    expect(later.counts[b]).toBe(0);
    expect(finalWinner(later)).toBe('a');
  });

  it('judges a win by the stream order, whatever the clocks say', () => {
    const { s, a, b } = duel();
    // Both teams cross at the same time; whichever message the server ordered first decides it.
    const base = feed(s, [a, 1000, 15], [b, 1000, 15]);
    const aFirst = feed(base, [a, 2000, 15 + WIN_DIFF], [b, 2000, 15 + WIN_DIFF]);
    const bFirst = feed(base, [b, 2000, 15 + WIN_DIFF], [a, 2000, 15 + WIN_DIFF]);
    expect(aFirst.winner).toBe('a');
    expect(aFirst.decidedAt).toBe(2000);
    expect(bFirst.winner).toBe('b');
  });

  it('time-up: the team ahead wins', () => {
    const { s, a, b } = duel();
    const st = feed(s, ...pace(a, b, 90), [a, 19000, 100], [b, 19100, 95], [a, 20000, 110]);
    expect(st.winner).toBeNull();
    expect(finalWinner(st)).toBe('a');
    const bAhead = feed(s, ...pace(a, b, 50), [b, 15000, 60]);
    expect(bAhead.winner).toBeNull();
    expect(finalWinner(bAhead)).toBe('b');
  });

  it('time-up with a level meter is a draw: nobody wins', () => {
    const { s, a, b } = duel();
    const steps: Array<[string, number, number]> = [];
    for (let i = 1; i <= 14; i++) steps.push([a, i * 1000, i * 10], [b, i * 1000 + 50, i * 10]);
    const st = feed(s, ...steps);
    expect(st.winner).toBeNull();
    expect(finalWinner(st)).toBeNull();
    expect(finalWinner(s)).toBeNull();
    expect(powerScore(st, a)).toBe(500 + 140);
    expect(powerScore(st, b)).toBe(500 + 140);
  });
});

describe('power score', () => {
  it('is 1000 for a win, 500 for a draw, 0 for a loss, plus the echoed taps, capped at 400', () => {
    const { s, a, b } = duel();
    const won = feed(s, ...pace(a, b, 40), [a, 9000, 40 + WIN_DIFF]);
    expect(won.winner).toBe('a');
    expect(powerScore(won, a)).toBe(1000 + 40 + WIN_DIFF);
    expect(powerScore(won, b)).toBe(40);
    const big = feed(s, [a, 20000, 1500]);
    expect(big.counts[a]).toBe(0); // 1500 taps in 20 s is implausible and ignored
    const s3 = initPower(1, ids(2));
    const huge: PowerState = { ...s3, counts: { ...s3.counts, [s3.teams.a[0]!]: 1200 }, lead: 1200 };
    expect(powerScore(huge, s3.teams.a[0]!)).toBe(1400);
    expect(powerScore(huge, s3.teams.b[0]!)).toBe(0);
  });

  it('a drawn round scores 500 plus taps for everyone, taps capped at 400', () => {
    const s2 = initPower(1, ids(2));
    const [x, y] = [s2.teams.a[0]!, s2.teams.b[0]!];
    const level: PowerState = { ...s2, counts: { ...s2.counts, [x]: 700, [y]: 3 } };
    expect(finalWinner(level)).toBeNull();
    expect(powerScore(level, x)).toBe(900);
    expect(powerScore(level, y)).toBe(503);
  });

  it('formats as Won / Draw / Lost with taps', () => {
    expect(formatScore('power', 500)).toBe('Draw, 0 taps');
    expect(formatScore('power', 501)).toBe('Draw, 1 tap');
    expect(formatScore('power', 640)).toBe('Draw, 140 taps');
    expect(formatScore('power', 900)).toBe('Draw, 400 taps');
    expect(formatScore('power', 499)).toBe('Lost, 499 taps');
    expect(formatScore('power', 1000)).toBe('Won, 0 taps');
    expect(formatScore('power', 1400)).toBe('Won, 400 taps');
    expect(formatScore('power', 1084)).toBe('Won, 84 taps');
    expect(formatScore('power', 91)).toBe('Lost, 91 taps');
    expect(formatScore('power', 1001)).toBe('Won, 1 tap');
    expect(formatScore('power', 1)).toBe('Lost, 1 tap');
    expect(formatScore('power', 0)).toBe('Lost, 0 taps');
  });
});

describe('power marker ease', () => {
  it('moves smoothly to the target, never teleports, never leaves -1..1', () => {
    const m: Marker = { pos: 0, vel: 0 };
    stepMarker(m, 1, 16);
    expect(m.pos).toBeGreaterThan(0);
    expect(m.pos).toBeLessThan(0.1);
    for (let i = 0; i < 200; i++) {
      stepMarker(m, 1, 16);
      expect(m.pos).toBeLessThanOrEqual(1);
    }
    expect(m.pos).toBeGreaterThan(0.98);
    const n: Marker = { pos: 0, vel: 0 };
    for (let i = 0; i < 200; i++) stepMarker(n, -0.3, 16);
    expect(n.pos).toBeCloseTo(-0.3, 2);
  });
});

describe('power stage header', () => {
  const two = (): PowerState => initPower(5, ids(2));
  const [a, b] = (() => {
    const t = splitTeams(5, ids(2));
    return [t.a[0]!, t.b[0]!];
  })();

  it('says Level before anyone has tapped, and for equal counts', () => {
    expect(powerStatus(two(), 1000, DUR)).toBe('Level');
    expect(powerStatus(feed(two(), [a, 1000, 5], [b, 1100, 5]), 2000, DUR)).toBe('Level');
  });

  it('names the leader and the lead in mean taps', () => {
    expect(powerStatus(feed(two(), [a, 1000, 4], [b, 1100, 2]), 2000, DUR)).toBe('Teal +2');
    expect(powerStatus(feed(two(), [a, 1000, 2], [b, 1100, 5]), 2000, DUR)).toBe('Pink +3');
  });

  it('never shows +0 for a team that leads', () => {
    const s = feed(initPower(5, ids(4)), [splitTeams(5, ids(4)).a[0]!, 500, 1]);
    expect(leader(s)).toBe('a');
    expect(leadSize(s)).toBe(1);
    expect(powerStatus(s, 600, DUR)).toBe('Teal +1');
  });

  it('gives the verdict when the meter reaches an end, even before time-up', () => {
    const s = feed(two(), [b, 3000, 20]);
    expect(s.winner).toBe('b');
    expect(powerStatus(s, 3100, DUR)).toBe('Pink wins!');
  });

  it('gives the verdict at time-up: the leader wins, a level meter is a draw', () => {
    expect(powerStatus(feed(two(), [a, 1000, 6], [b, 1100, 2]), DUR, DUR)).toBe('Teal wins!');
    expect(powerStatus(feed(two(), [a, 1000, 6], [b, 1100, 6]), DUR, DUR)).toBe('Draw');
  });
});

describe('power after a reload', () => {
  it('carries on from the count the stream holds for the player, never below its own', () => {
    const [a] = splitTeams(5, ids(2)).a;
    const s = feed(initPower(5, ids(2)), [a!, 2000, 17]);
    expect(tapsFromStream(s, a!, 0)).toBe(17); // reloaded: the replay says 17
    expect(tapsFromStream(s, a!, 25)).toBe(25); // normal play: the phone is ahead of its own echo
    expect(tapsFromStream(s, 'stranger', 3)).toBe(3);
  });
});
