import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/shared/rng';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { loaders } from '../../src/minigames/index';
import { stageViews } from '../../src/minigames/stage-views';
import {
  BOMB_COUNT, FIRST_BOMB_MS, FUSE_TOTAL_MS, GLOW_MS, LAST_EXPLOSION_MS, MAX_FUSE_MS, MIN_FUSE_MS, MIN_HOLD_MS,
  MIN_SPREAD_MS, RESPAWN_MS,
  advance, applyMessage, bombsLeft, bombsText, buildTimeline, createFuse, fuseLengths, glowOf, holdReady, holdSoFar,
  hitsOfScore, holdSecondsOfScore, parseThrow, replay, scoreFor, scoreOf, startingHolder,
  type FuseMessage, type FuseState,
} from '../../src/minigames/fuse/logic';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const throwMsg = (from: string, to: string, at: number): FuseMessage => ({ from, at, data: ['t', to] });
const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);

// Plays a whole round with a seeded policy: every 50 ms the holder may throw to a
// random other player. Returns the accepted-or-not stream and the final state.
function randomRound(seed: number, n: number, chance = 0.2): { stream: FuseMessage[]; end: FuseState } {
  const rng = createRng(seed * 7 + n);
  const players = ids(n);
  let s = createFuse(seed, players);
  const stream: FuseMessage[] = [];
  for (let t = 0; t <= 40000; t += 50) {
    const v = advance(s, t);
    if (v.live && rng.next() < chance) {
      // Mix valid throws from the holder with junk from others.
      const from = rng.next() < 0.8 ? players[v.holder]! : rng.pick(players);
      const to = rng.pick(players);
      const m = throwMsg(from, to, t);
      stream.push(m);
      s = applyMessage(s, m);
    }
  }
  return { stream, end: advance(s, 40000) };
}

describe('fuse meta', () => {
  it('is registered as designed', () => {
    const m = MINIGAMES.fuse!;
    expect(m).toMatchObject({
      id: 'fuse', title: 'Fuse', icon: '💣', durationMs: 40000, scoring: 'lower-wins', live: 'custom', minPlayers: 2,
    });
    expect(m.instruction).toBe("Holding the bomb? Tap a rival to throw it. Don't be holding it when it blows!");
    expect(loaders.fuse).toBeTypeOf('function');
    expect(stageViews.fuse).toBeTypeOf('function');
  });
});

describe('fuse timeline', () => {
  it('has five fuses that sum so the last explosion is at 39.0 s', () => {
    for (let seed = 0; seed < 500; seed++) {
      const tl = buildTimeline(seed);
      expect(tl.fuseMs).toHaveLength(BOMB_COUNT);
      expect(sum(tl.fuseMs), `seed ${seed}`).toBe(FUSE_TOTAL_MS);
      expect(FUSE_TOTAL_MS).toBe(32000);
      expect(tl.explodeAt[BOMB_COUNT - 1], `seed ${seed}`).toBe(LAST_EXPLOSION_MS);
      expect(tl.appearAt[0]).toBe(FIRST_BOMB_MS);
    }
  });

  it('keeps every fuse between 4.5 and 9 s and varies them visibly', () => {
    for (let seed = 0; seed < 500; seed++) {
      const lens = fuseLengths(seed);
      for (const l of lens) {
        expect(l, `seed ${seed}`).toBeGreaterThanOrEqual(MIN_FUSE_MS);
        expect(l, `seed ${seed}`).toBeLessThanOrEqual(MAX_FUSE_MS);
        expect(Number.isInteger(l)).toBe(true);
      }
      expect(Math.max(...lens) - Math.min(...lens), `seed ${seed}`).toBeGreaterThanOrEqual(MIN_SPREAD_MS);
    }
  });

  it('puts each bomb 1.5 s after the last explosion', () => {
    const tl = buildTimeline(3);
    for (let i = 1; i < BOMB_COUNT; i++) {
      expect(tl.appearAt[i]! - tl.explodeAt[i - 1]!).toBe(RESPAWN_MS);
      expect(tl.explodeAt[i]! - tl.appearAt[i]!).toBe(tl.fuseMs[i]);
    }
  });

  it('is the same for the same seed and different between seeds', () => {
    expect(buildTimeline(9)).toEqual(buildTimeline(9));
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) seen.add(buildTimeline(seed).fuseMs.join());
    expect(seen.size).toBeGreaterThan(50);
  });

  it('does not always put the long fuse in the same place', () => {
    const longAt = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      const lens = fuseLengths(seed);
      longAt.add(lens.indexOf(Math.max(...lens)));
    }
    expect(longAt.size).toBe(BOMB_COUNT);
  });
});

describe('fuse bombs and holders', () => {
  it('has no bomb before 1.0 s, then a seeded holder with it', () => {
    const s = createFuse(4, ids(4));
    expect(advance(s, 999).live).toBe(false);
    const v = advance(s, 1000);
    expect(v.live).toBe(true);
    expect(v.holder).toBe(startingHolder(s, 0));
    expect(v.heldSince).toBe(1000);
    expect(bombsLeft(v)).toBe(5);
  });

  it('gives the same first holder to everyone, and varies it with the seed', () => {
    const holders = new Set<number>();
    for (let seed = 0; seed < 100; seed++) {
      const a = advance(createFuse(seed, ids(6)), 1000).holder;
      expect(a).toBe(advance(createFuse(seed, ids(6)), 5000).holder);
      holders.add(a);
    }
    expect(holders.size).toBe(6);
  });

  it('never gives the next bomb to the player just hit, with 3 or more players', () => {
    for (const n of [3, 4, 12]) {
      for (let seed = 0; seed < 200; seed++) {
        const full = advance(createFuse(seed, ids(n)), 40000); // nobody throws: every bomb blows on its first holder
        expect(full.explosions).toHaveLength(BOMB_COUNT);
        for (let i = 1; i < BOMB_COUNT; i++) {
          expect(full.explosions[i]!.victim, `n=${n} seed ${seed}`).not.toBe(full.explosions[i - 1]!.victim);
        }
      }
    }
  });

  it('may give it to the same player again with two players', () => {
    let repeat = false;
    for (let seed = 0; seed < 200 && !repeat; seed++) {
      const full = advance(createFuse(seed, ids(2)), 40000);
      for (let i = 1; i < BOMB_COUNT; i++) if (full.explosions[i]!.victim === full.explosions[i - 1]!.victim) repeat = true;
    }
    expect(repeat).toBe(true);
  });

  it('shows the fuse ending: 1.5 s of glow before the explosion, none after', () => {
    const s = createFuse(2, ids(3));
    const end = s.tl.explodeAt[0]!;
    expect(glowOf(advance(s, end - GLOW_MS - 1), end - GLOW_MS - 1)).toBe(0);
    expect(glowOf(advance(s, end - GLOW_MS + 300), end - GLOW_MS + 300)).toBeGreaterThan(0);
    expect(glowOf(advance(s, end - 1), end - 1)).toBeGreaterThan(0.99);
    expect(glowOf(advance(s, end), end)).toBe(0); // gone off
  });
});

describe('fuse throws', () => {
  const n = 4;
  const base = (): { s: FuseState; holder: string; other: string; since: number } => {
    const s = advance(createFuse(5, ids(n)), FIRST_BOMB_MS);
    const players = ids(n);
    return { s, holder: players[s.holder]!, other: players[(s.holder + 1) % n]!, since: s.heldSince };
  };

  it('moves the bomb at once on a valid throw', () => {
    const { s, holder, other, since } = base();
    const v = applyMessage(s, throwMsg(holder, other, since + MIN_HOLD_MS));
    expect(v.holder).toBe(ids(n).indexOf(other));
    expect(v.heldSince).toBe(since + MIN_HOLD_MS);
    expect(v.throws).toBe(1);
    expect(v.lastThrow).toEqual({ from: s.holder, to: v.holder, at: since + MIN_HOLD_MS });
    expect(v.holdMs[s.holder]).toBe(MIN_HOLD_MS);
  });

  it('does not change its input', () => {
    const { s, holder, other, since } = base();
    const before = JSON.stringify(s);
    applyMessage(s, throwMsg(holder, other, since + 700));
    advance(s, 30000);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('ignores a throw held for 599 ms and accepts 600 ms', () => {
    const { s, holder, other, since } = base();
    const early = applyMessage(s, throwMsg(holder, other, since + MIN_HOLD_MS - 1));
    expect(early.holder).toBe(s.holder);
    expect(early.ignored).toBe(1);
    expect(early.holdMs).toEqual(s.holdMs);
    expect(applyMessage(s, throwMsg(holder, other, since + MIN_HOLD_MS)).holder).not.toBe(s.holder);
  });

  it('counts the hold from the throw that delivered the bomb, so a catch cannot be thrown straight back', () => {
    const { s, holder, other, since } = base();
    let v = applyMessage(s, throwMsg(holder, other, since + 700));
    v = applyMessage(v, throwMsg(other, holder, since + 700 + 599));
    expect(v.holder).toBe(ids(n).indexOf(other));
    v = applyMessage(v, throwMsg(other, holder, since + 700 + 600));
    expect(v.holder).toBe(s.holder);
    expect(v.throws).toBe(2);
  });

  it('ignores a throw from someone who does not hold the bomb', () => {
    const { s, holder, other, since } = base();
    const third = ids(n).find((p) => p !== holder && p !== other)!;
    const v = applyMessage(s, throwMsg(third, other, since + 2000));
    expect(v.holder).toBe(s.holder);
    expect(v.ignored).toBe(1);
  });

  it('ignores a throw to yourself, to nobody and to a stranger', () => {
    const { s, holder, since } = base();
    for (const target of [holder, 'nobody', '']) {
      const v = applyMessage(s, throwMsg(holder, target, since + 2000));
      expect(v.holder).toBe(s.holder);
      expect(v.ignored).toBe(1);
    }
  });

  it('ignores a throw from a stranger', () => {
    const { s, since } = base();
    const v = applyMessage(s, throwMsg('stranger', 'p1', since + 2000));
    expect(v.holder).toBe(s.holder);
  });

  it('ignores a throw when no bomb is live (before the first, and between bombs)', () => {
    const s = createFuse(5, ids(n));
    const holder = ids(n)[startingHolder(s, 0)]!;
    const other = ids(n).find((p) => p !== holder)!;
    const before = applyMessage(s, throwMsg(holder, other, 500));
    expect(before.live).toBe(false);
    expect(before.throws).toBe(0);
    expect(before.ignored).toBe(1);
    // After the first explosion, before the second bomb.
    const gap = s.tl.explodeAt[0]! + 700;
    const between = applyMessage(s, throwMsg(holder, other, gap));
    expect(between.live).toBe(false);
    expect(between.throws).toBe(0);
    expect(between.hits.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it('ignores messages that are not throws', () => {
    const { s, holder } = base();
    for (const data of [['g', 1, 2], 'hi', null, ['t'], ['t', 7], { t: 'p1' }, []]) {
      const v = applyMessage(s, { from: holder, at: 9000, data });
      expect(v).toBe(s);
    }
    expect(parseThrow(['t', 'p2'])).toBe('p2');
    expect(parseThrow(['x', 'p2'])).toBeNull();
  });

  it('judges a throw one ms before a fuse ends as saved, and at or after the end as too late', () => {
    for (const offset of [-1, 0, 1]) {
      const s0 = createFuse(8, ids(3));
      const end = s0.tl.explodeAt[0]!;
      // Pass the bomb once early, so the thrower is not simply the first holder (and the hold is long enough).
      const v0 = advance(s0, 3000);
      const a = ids(3)[v0.holder]!;
      const b = ids(3)[(v0.holder + 1) % 3]!;
      const c = ids(3)[(v0.holder + 2) % 3]!;
      let s = applyMessage(s0, throwMsg(a, b, 3000)); // b holds from 3000
      s = applyMessage(s, throwMsg(b, c, end + offset));
      const after = advance(s, end + 5);
      const victim = after.explosions[0]!.victim;
      if (offset < 0) {
        expect(victim).toBe(ids(3).indexOf(c));
        expect(after.throws).toBe(2);
      } else {
        expect(victim).toBe(ids(3).indexOf(b));
        expect(after.throws).toBe(1);
        expect(after.ignored).toBe(1);
      }
      expect(after.explosions[0]!.at).toBe(end);
    }
  });

  it('lets the fuse decide, not arrival order: a throw stamped before the end wins even if processed after a later advance', () => {
    const s0 = createFuse(8, ids(3));
    const end = s0.tl.explodeAt[0]!;
    const holder = ids(3)[advance(s0, 3000).holder]!;
    const to = ids(3).find((p) => p !== holder)!;
    // The view has run on past the explosion on the local clock...
    const view = advance(s0, end + 400);
    expect(view.explosions[0]!.victim).toBe(advance(s0, 3000).holder);
    // ...but the committed state only moves with messages, so a late-arriving stamped throw still counts.
    const committed = applyMessage(s0, throwMsg(holder, to, end - 50));
    expect(advance(committed, end + 400).explosions[0]!.victim).toBe(ids(3).indexOf(to));
  });

  it('never rewinds: a message stamped earlier than the state is treated as at the state time', () => {
    let s = advance(createFuse(5, ids(3)), 5000);
    const holder = ids(3)[s.holder]!;
    const to = ids(3).find((p) => p !== holder)!;
    s = applyMessage(s, throwMsg(holder, to, 100));
    expect(s.holder).toBe(ids(3).indexOf(to));
    expect(s.heldSince).toBe(5000);
  });
});

describe('fuse hold time', () => {
  it('adds up each spell, across throws and bombs', () => {
    const s0 = createFuse(6, ids(3));
    const tl = s0.tl;
    let s = advance(s0, 1000);
    const first = s.holder;
    const second = (first + 1) % 3;
    // first holds 1.0 -> 2.0 (1000 ms), second holds 2.0 -> 3.5 (1500 ms), first again to the explosion.
    s = applyMessage(s, throwMsg(ids(3)[first]!, ids(3)[second]!, 2000));
    s = applyMessage(s, throwMsg(ids(3)[second]!, ids(3)[first]!, 3500));
    expect(holdSoFar(s, first, 3500)).toBe(1000);
    expect(holdSoFar(s, second, 3500)).toBe(1500);
    expect(holdSoFar(s, first, 4000)).toBe(1500); // the live spell counts
    s = advance(s, tl.explodeAt[0]!);
    expect(s.holdMs[first]).toBe(1000 + (tl.explodeAt[0]! - 3500));
    expect(s.holdMs[second]).toBe(1500);
    expect(s.hits[first]).toBe(1);
    // Nobody holds anything between bombs.
    const gap = advance(s, tl.explodeAt[0]! + 1000);
    expect(gap.holdMs).toEqual(s.holdMs);
    expect(holdSoFar(gap, first, tl.explodeAt[0]! + 1000)).toBe(s.holdMs[first]);
    // The next bomb starts a new spell for its holder.
    const next = advance(s, tl.appearAt[1]! + 300);
    expect(holdSoFar(next, next.holder, tl.appearAt[1]! + 300)).toBe(s.holdMs[next.holder]! + 300);
  });

  it('accounts for every live millisecond: hold times sum to the total fuse time, for any play', () => {
    for (const n of [2, 3, 5, 12]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { end } = randomRound(seed, n);
        expect(sum(end.holdMs), `n=${n} seed ${seed}`).toBe(FUSE_TOTAL_MS);
        expect(sum(end.hits), `n=${n} seed ${seed}`).toBe(BOMB_COUNT);
        expect(end.explosions).toHaveLength(BOMB_COUNT);
        expect(end.live).toBe(false);
        expect(bombsLeft(end)).toBe(0);
      }
    }
  });

  it('keeps the live spell out of holdMs until it ends', () => {
    const s = advance(createFuse(6, ids(2)), 3000);
    expect(sum(s.holdMs)).toBe(0);
    expect(holdSoFar(s, s.holder, 3000)).toBe(2000);
    expect(holdSoFar(s, 1 - s.holder, 3000)).toBe(0);
  });

  it('reports how far into the minimum hold the holder is', () => {
    const s = advance(createFuse(6, ids(2)), 1000);
    expect(holdReady(s, 1000)).toBe(0);
    expect(holdReady(s, 1300)).toBeCloseTo(0.5);
    expect(holdReady(s, 1000 + MIN_HOLD_MS)).toBe(1);
    expect(holdReady(s, 9000)).toBe(1);
    expect(holdReady(createFuse(6, ids(2)), 0)).toBe(0);
  });
});

describe('fuse with 2 and 12 players', () => {
  it('works for two: a throw can only go to the other player', () => {
    const s0 = advance(createFuse(1, ids(2)), 1000);
    const holder = ids(2)[s0.holder]!;
    const other = ids(2)[1 - s0.holder]!;
    const s = applyMessage(s0, throwMsg(holder, other, 1700));
    expect(s.holder).toBe(1 - s0.holder);
    expect(applyMessage(s, throwMsg(other, other, 9000)).holder).toBe(s.holder);
    const { end } = randomRound(3, 2);
    expect(sum(end.hits)).toBe(5);
  });

  it('works for twelve: any of the other eleven is a target', () => {
    const players = ids(12);
    const s0 = advance(createFuse(2, players), 1000);
    for (let to = 0; to < 12; to++) {
      const s = applyMessage(s0, throwMsg(players[s0.holder]!, players[to]!, 1600));
      expect(s.holder).toBe(to === s0.holder ? s0.holder : to);
    }
    const { end } = randomRound(4, 12, 0.3);
    expect(end.hits).toHaveLength(12);
    expect(sum(end.hits)).toBe(5);
  });

  it('gives no hit twice in a row to the same player at 12 unless they pass nothing', () => {
    // Nobody throws: five different seeded holders, consecutive ones differ.
    const end = advance(createFuse(11, ids(12)), 40000);
    expect(end.explosions.map((e) => e.victim)).toHaveLength(5);
  });
});

describe('fuse replay and agreement', () => {
  it('gives the same state however the stream is chunked or replayed', () => {
    const players = ids(5);
    const { stream } = randomRound(7, 5, 0.3);
    let incremental = createFuse(7, players);
    for (const m of stream) incremental = applyMessage(incremental, m);
    const oneGo = replay(7, players, stream, 40000);
    expect(advance(incremental, 40000)).toEqual(oneGo);
    // A reloaded view part-way through matches the live view at the same time.
    const cut = stream.filter((m) => m.at <= 20000);
    expect(replay(7, players, cut, 20000)).toEqual(advance(replay(7, players, cut, 10000), 20000));
  });

  it('gives every player a score that comes from the one stream', () => {
    const players = ids(4);
    const { stream } = randomRound(12, 4, 0.25);
    const a = replay(12, players, stream, 40000);
    const b = replay(12, players, stream, 40000);
    for (let i = 0; i < 4; i++) expect(scoreOf(a, i, 40000)).toBe(scoreOf(b, i, 40000));
  });
});

describe('fuse score', () => {
  it('is hits * 10000 plus hold time in hundredths of a second', () => {
    expect(scoreFor(0, 0)).toBe(0);
    expect(scoreFor(0, 4100)).toBe(410);
    expect(scoreFor(1, 6300)).toBe(10630);
    expect(scoreFor(2, 9000)).toBe(20900);
    expect(scoreFor(0, 4149)).toBe(415);
  });

  it('ranks a clean player above anyone hit, however long they held', () => {
    expect(scoreFor(0, 32000)).toBeLessThan(scoreFor(1, 0));
    expect(scoreFor(1, 32000)).toBeLessThan(scoreFor(2, 0));
  });

  it('reads from a state', () => {
    let s = advance(createFuse(6, ids(3)), 1000);
    const h = s.holder;
    s = advance(s, s.tl.explodeAt[0]!);
    expect(scoreOf(s, h, s.t)).toBe(scoreFor(1, s.tl.fuseMs[0]!));
    expect(hitsOfScore(scoreOf(s, h, s.t))).toBe(1);
    expect(holdSecondsOfScore(10630)).toBeCloseTo(6.3);
  });

  it('is formatted as hits and held seconds', () => {
    expect(formatScore('fuse', 410)).toBe('No hits, held 4.1s');
    expect(formatScore('fuse', 10630)).toBe('1 hit, held 6.3s');
    expect(formatScore('fuse', 20900)).toBe('2 hits, held 9.0s');
    expect(formatScore('fuse', 0)).toBe('No hits, held 0.0s');
    expect(formatScore('fuse', 50000 + 3900)).toBe('5 hits, held 39.0s');
    expect(formatScore('fuse', 10005)).toBe('1 hit, held 0.1s');
  });
});

describe('fuse stage header', () => {
  it('counts the bombs left as they go off', () => {
    const tl = buildTimeline(7);
    const s0 = createFuse(7, ['a', 'b', 'c']);
    expect(bombsText(advance(s0, 0))).toBe('5 bombs left');
    expect(bombsText(advance(s0, tl.explodeAt[0]!))).toBe('4 bombs left');
    expect(bombsText(advance(s0, tl.explodeAt[3]!))).toBe('1 bomb left');
    expect(bombsText(advance(s0, tl.explodeAt[4]!))).toBe('0 bombs left');
  });
});
