import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { createRng } from '../../src/shared/rng';
import {
  ALL_IN_MS, Cauldron, DROP_MS, HIGH, LOW, MAX_ROUND_MS, MAX_SCORE, MOST, OPEN_MS, PICK_MS, POTS, RESULT_MS, TAIL_MS,
  boilAt, dropMs, landsAt, makeLimits,
} from '../../src/minigames/hotpot/logic';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const add = (k: Cauldron, pot: number, picks: number[], at: number): void =>
  picks.forEach((n, i) => k.handle({ from: `p${i + 1}`, at, data: ['p', pot, n] }));

describe('the pots', () => {
  it('can take from 1 to 4.5 chillies a player, a different fifth of that range each', () => {
    for (let n = 3; n <= 12; n++) {
      for (let seed = 0; seed < 100; seed++) {
        const limits = makeLimits(seed, n);
        expect(limits).toHaveLength(POTS);
        const fifth = ((HIGH - LOW) / POTS) * n;
        [...limits].sort((a, b) => a - b).forEach((l, i) => {
          expect(l).toBeGreaterThanOrEqual(Math.round(n * LOW + i * fifth));
          expect(l).toBeLessThanOrEqual(Math.round(n * LOW + (i + 1) * fifth));
        });
      }
    }
  });
});

describe('a pot', () => {
  it('pays everyone what they put in if it can take it', () => {
    const k = new Cauldron(3, ids(3));
    const limit = k.limits[0]!;
    const picks = [Math.min(5, limit), Math.min(5, limit - Math.min(5, limit)), 0];
    add(k, 0, picks, 1000);
    expect(k.outcome(0)).toMatchObject({ boils: false, burnt: [] });
    expect(ids(3).map((id) => k.won(0, id))).toEqual(picks);
  });
  it('boils over one chilli past its mark, and burns all the greediest and nobody else', () => {
    const rng = createRng(1);
    for (let seed = 0; seed < 500; seed++) {
      const n = 3 + rng.int(10);
      const k = new Cauldron(seed, ids(n));
      const picks = ids(n).map(() => rng.int(MOST + 1));
      add(k, 0, picks, 1000);
      const total = picks.reduce((a, b) => a + b, 0);
      const out = k.outcome(0);
      expect(out.total).toBe(total);
      expect(out.boils).toBe(total > k.limits[0]!);
      picks.forEach((v, i) => expect(k.won(0, `p${i + 1}`)).toBe(out.boils && v === Math.max(...picks) ? 0 : v));
    }
  });
  it('drops its chillies faster and faster, all in before it boils', () => {
    for (let total = 1; total <= 60; total++) {
      const at = Array.from({ length: total }, (_, i) => landsAt(i, total));
      expect(at.at(-1)!).toBeLessThanOrEqual(dropMs(total));
      expect(dropMs(total)).toBeLessThanOrEqual(DROP_MS);
      expect(boilAt(total)).toBeGreaterThan(at.at(-1)!);
      for (let i = 2; i < total; i++) expect(at[i]! - at[i - 1]!).toBeLessThanOrEqual(at[i - 1]! - at[i - 2]! + 1);
    }
  });
});

describe('a round', () => {
  it('closes soon after everyone is in; a pick can change until then, which does not hold it open', () => {
    const k = new Cauldron(3, ids(3));
    add(k, 0, [1, 2, 3], 1000);
    const end = 1000 + ALL_IN_MS;
    k.handle({ from: 'p1', at: 1500, data: ['p', 0, 5] });
    expect(k.pick(0, 'p1')).toBe(5);
    expect(k.phaseAt(end - 1).kind).toBe('pick');
    expect(k.phaseAt(end)).toMatchObject({ kind: 'show', pot: 0 });
    k.handle({ from: 'p1', at: end + 5, data: ['p', 0, 0] });
    expect(k.pick(0, 'p1')).toBe(5);
    expect(k.phaseAt(end + dropMs(10) + TAIL_MS)).toMatchObject({ kind: 'pick', pot: 1 });
  });
  it('waits for a player who has not picked, and takes that as none', () => {
    const k = new Cauldron(3, ids(3));
    add(k, 0, [2, 2], 1000);
    expect(k.phaseAt(OPEN_MS + PICK_MS - 1)).toMatchObject({ kind: 'pick', pot: 0 });
    expect(k.phaseAt(OPEN_MS + PICK_MS)).toMatchObject({ kind: 'show', pot: 0 });
    expect(k.won(0, 'p3')).toBe(0);
  });
  it('ignores the wrong pot, amounts that are not allowed, strangers and rubbish', () => {
    const k = new Cauldron(3, ids(3));
    for (const data of [['p', 1, 1], ['p', 0, 6], ['p', 0, -1], ['p', 0, 0.5], ['p', 0, '1'], null, 'p']) k.handle({ from: 'p1', at: 1000, data });
    k.handle({ from: 'zz', at: 1000, data: ['p', 0, 1] });
    expect(k.pick(0, 'p1')).toBeNull();
    expect(k.outcome(0).total).toBe(0);
  });
  it('ends within the time the meta gives, and fits the score range', () => {
    const empty = new Cauldron(9, ids(12));
    expect(empty.phaseAt(MAX_ROUND_MS).kind).toBe('over');
    const full = new Cauldron(9, ids(12));
    let t = OPEN_MS;
    for (let pot = 0; pot < POTS; pot++) {
      add(full, pot, ids(12).map(() => MOST), t + PICK_MS - ALL_IN_MS);
      t += PICK_MS + DROP_MS + TAIL_MS;
    }
    expect(full.phaseAt(MAX_ROUND_MS - 1)).toMatchObject({ kind: 'result', start: MAX_ROUND_MS - RESULT_MS });
    expect(full.phaseAt(MAX_ROUND_MS).kind).toBe('over');
    expect(MINIGAMES.hotpot).toMatchObject({ durationMs: MAX_ROUND_MS, scoreRange: [0, MAX_SCORE], minPlayers: 3 });
  });
});

describe('greed', () => {
  const rng = createRng(7);
  type Way = (limit: number, n: number) => number;
  const share = (limit: number, n: number, lean: number): number => Math.max(0, Math.min(MOST, Math.round(limit / n) + lean));
  const sensible: Way = (l, n) => share(l, n, rng.int(3) - 1);
  const ways: Record<string, Way> = { none: () => 0, two: () => 2, three: () => 3, five: () => MOST, any: () => rng.int(MOST + 1), greedy: (l, n) => share(l, n, rng.int(3)), sensible };
  const mixed = [sensible, sensible, sensible, ways.greedy!, ways.any!, ways.two!, ways.three!, ways.five!];

  // Mean score of one way of playing at a table of `others`, off the limits alone: no clock needed.
  function score(mine: Way, others: Way[], players: number): number {
    let sum = 0;
    const games = 1500;
    for (let seed = 0; seed < games; seed++) {
      for (const l of makeLimits(seed, players)) {
        const picks = [mine(l, players), ...Array.from({ length: players - 1 }, () => others[rng.int(others.length)]!(l, players))];
        if (!(picks.reduce((a, b) => a + b, 0) > l && picks[0] === Math.max(...picks))) sum += picks[0]!;
      }
    }
    return sum / games;
  }

  it('beats adding nothing, and always five is far worse than judging the pot', () => {
    for (const n of [3, 4, 6, 8, 12]) {
      const judged = score(sensible, mixed, n);
      expect(score(ways.none!, mixed, n)).toBe(0);
      expect(score(ways.five!, mixed, n)).toBeLessThan(judged * 0.65);
      expect(score(ways.any!, mixed, n)).toBeLessThan(judged);
    }
  });
  it('has no number that is clearly best among three', () => {
    const judged = score(sensible, mixed, 3);
    for (let k = 0; k <= MOST; k++) expect(score(() => k, mixed, 3)).toBeLessThan(judged * 1.15);
  });
  it('boils over about half the time among sensible players', () => {
    for (const n of [3, 4, 6, 8, 12]) {
      let boils = 0;
      for (let seed = 0; seed < 1000; seed++) for (const l of makeLimits(seed, n)) if (Array.from({ length: n }, () => sensible(l, n)).reduce((a, b) => a + b, 0) > l) boils++;
      expect(boils / 5000).toBeGreaterThan(0.33);
      expect(boils / 5000).toBeLessThan(0.55);
    }
  });
});
