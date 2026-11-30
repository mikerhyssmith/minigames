import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  AVATAR_R, FLOOR, GRACE_MS, MAX_SPEED, PLAY, SILENT_MS, STRIKE_R, WARN_MS,
  addDrag, allCountedOut, applyMessage, assignRoles, cooldownMs, dodgersInText, gunnerScore, isHit, isStale, judgeTime, nearFloor, newRound, outShare,
  parseStrike, replay, startMover, startPositions, stepMover, strikeReadyAt, strikesOpen, survivalOf, survivedMs, warnProgress,
  type Msg, type Round,
} from '../../src/minigames/crossfire/logic';

const D = 25000;
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}` }));
const strike = (from: string, at: number, x = 180, y = 300): Msg => ({ from, at, data: ['s', x, y] });
const out = (from: string, ms: number, at = ms): Msg => ({ from, at, data: ['o', ms] });
const pos = (from: string, at: number, x = 100, y = 200): Msg => ({ from, at, data: ['g', x, y] });

describe('crossfire meta', () => {
  it('matches the design', () => {
    const m = MINIGAMES.crossfire!;
    expect(m).toMatchObject({
      id: 'crossfire', title: 'Crossfire', icon: '💥', durationMs: 25000, scoring: 'higher-wins', live: 'custom', minPlayers: 2,
      instruction: 'One gunner calls the strikes. Everyone else: keep moving and stay out of the circles!',
    });
  });

  it('shows both scores as seconds with a decimal', () => {
    expect(formatScore('crossfire', 14200)).toBe('14.2s');
    expect(formatScore('crossfire', 25000)).toBe('25.0s');
    expect(formatScore('crossfire', 0)).toBe('0.0s');
    expect(formatScore('crossfire', 9949)).toBe('9.9s');
  });
});

describe('crossfire roles and start positions', () => {
  it('picks the same gunner for the same seed and players', () => {
    for (const n of [2, 3, 12]) {
      expect(assignRoles(42, players(n))).toEqual(assignRoles(42, players(n)));
    }
  });

  it('has exactly one gunner, and every other player is a dodger, in order', () => {
    for (const n of [2, 5, 12]) {
      for (let seed = 0; seed < 40; seed++) {
        const r = assignRoles(seed, players(n));
        expect(r.dodgerIds).toHaveLength(n - 1);
        expect(r.dodgerIds).not.toContain(r.gunnerId);
        const all = [...r.dodgerIds, r.gunnerId].sort();
        expect(all).toEqual(players(n).map((p) => p.id).sort());
        expect(r.dodgerIds).toEqual(players(n).map((p) => p.id).filter((id) => id !== r.gunnerId));
      }
    }
  });

  it('gives every player the gunner role for some seed', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 300; seed++) seen.add(assignRoles(seed, players(4)).gunnerId);
    expect(seen.size).toBe(4);
  });

  it('is deterministic and different between seeds', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(startPositions(7, ids)).toEqual(startPositions(7, ids));
    expect(startPositions(7, ids)).not.toEqual(startPositions(8, ids));
  });

  it.each([1, 2, 11])('starts %i dodgers inside the floor, whole units, apart from each other', (n) => {
    const ids = Array.from({ length: n }, (_, i) => `d${i}`);
    for (let seed = 0; seed < 60; seed++) {
      const pts = Object.values(startPositions(seed, ids));
      expect(pts).toHaveLength(n);
      for (const p of pts) {
        expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(PLAY.x + 24);
        expect(p.x).toBeLessThanOrEqual(PLAY.x + PLAY.w - 24);
        expect(p.y).toBeGreaterThanOrEqual(PLAY.y + 24);
        expect(p.y).toBeLessThanOrEqual(PLAY.y + PLAY.h - 24);
      }
      // spread: no two within a circle's width of each other for a few dodgers, and never stacked
      let min = Infinity;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) min = Math.min(min, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      if (n === 2) expect(min).toBeGreaterThan(80);
      if (n === 11) expect(min).toBeGreaterThan(25);
    }
  });
});

describe('crossfire movement', () => {
  it('caps speed at 220 u/s however far the finger runs', () => {
    const m = startMover({ x: 40, y: 300 });
    for (let i = 0; i < 60; i++) {
      addDrag(m, 50, 0); // the finger runs ahead of the avatar the whole second
      stepMover(m, 1000 / 60);
    }
    expect(m.x - 40).toBeLessThanOrEqual(MAX_SPEED + 0.001);
    expect(m.x - 40).toBeGreaterThan(MAX_SPEED - 1);
  });

  it('keeps the avatar inside the floor on every side', () => {
    const m = startMover({ x: 180, y: 300 });
    for (const [dx, dy] of [[-400, 0], [400, 0], [0, -400], [0, 400]] as const) {
      for (let i = 0; i < 120; i++) {
        addDrag(m, dx / 10, dy / 10);
        stepMover(m, 1000 / 60);
      }
      expect(m.x - AVATAR_R).toBeGreaterThanOrEqual(FLOOR.x);
      expect(m.x + AVATAR_R).toBeLessThanOrEqual(FLOOR.x + FLOOR.w);
      expect(m.y - AVATAR_R).toBeGreaterThanOrEqual(FLOOR.y);
      expect(m.y + AVATAR_R).toBeLessThanOrEqual(FLOOR.y + FLOOR.h);
    }
  });

  it('stands still with no drag', () => {
    const m = startMover({ x: 100, y: 200 });
    stepMover(m, 16);
    expect([m.x, m.y]).toEqual([100, 200]);
  });
});

describe('crossfire strikes', () => {
  const gun = 'g';
  const mk = (): Round => newRound(1, [{ id: gun }, { id: 'a' }, { id: 'b' }]);
  const forceGunner = (r: Round): Round => {
    r.gunnerId = gun;
    r.dodgerIds = ['a', 'b'];
    return r;
  };

  it('reads a strike message in whole units and clamps it to the floor', () => {
    expect(parseStrike(['s', 100, 200])).toEqual({ x: 100, y: 200 });
    expect(parseStrike(['s', 100.4, 200.6])).toEqual({ x: 100, y: 201 });
    expect(parseStrike(['s', -50, 9999])).toEqual({ x: FLOOR.x, y: FLOOR.y + FLOOR.h });
    expect(parseStrike(['s', 'a', 2])).toBeNull();
    expect(parseStrike(['s', NaN, 2])).toBeNull();
    expect(parseStrike(['g', 1, 2])).toBeNull();
    expect(parseStrike(null)).toBeNull();
  });

  it('counts the first strike and detonates it 800 ms after the message', () => {
    const r = forceGunner(mk());
    const a = applyMessage(r, strike(gun, 2234, 150, 250), D);
    expect(a.kind).toBe('strike');
    expect(r.strikes).toEqual([{ x: 150, y: 250, at: 2234, detonateAt: 2234 + WARN_MS }]);
    expect(WARN_MS).toBe(800);
  });

  it('applies the cooldown at the boundary: 549 ms is too soon, 550 ms counts', () => {
    const r = forceGunner(mk());
    expect(applyMessage(r, strike(gun, 3000), D).kind).toBe('strike');
    expect(applyMessage(r, strike(gun, 3000 + 549), D).kind).toBe('rejected');
    expect(applyMessage(r, strike(gun, 3000 + 550), D).kind).toBe('strike');
    expect(r.strikes.map((s) => s.at)).toEqual([3000, 3550]);
  });

  it('shortens the cooldown with the number of dodgers: 550 up to 4, 420 for 5 to 7, 320 from 8', () => {
    expect([1, 2, 3, 4].map(cooldownMs)).toEqual([550, 550, 550, 550]);
    expect([5, 6, 7].map(cooldownMs)).toEqual([420, 420, 420]);
    expect([8, 9, 11].map(cooldownMs)).toEqual([320, 320, 320]);
  });

  it('applies the rule with the cooldown of the round it is in', () => {
    for (const [dodgers, cd] of [[4, 550], [5, 420], [7, 420], [8, 320], [11, 320]] as const) {
      const r = newRound(1, players(dodgers + 1));
      const g = r.gunnerId;
      expect(applyMessage(r, strike(g, 2000), D).kind).toBe('strike');
      expect(applyMessage(r, strike(g, 2000 + cd - 1), D).kind).toBe('rejected');
      expect(applyMessage(r, strike(g, 2000 + cd), D).kind).toBe('strike');
    }
  });

  it('measures the cooldown from the last counted strike, not from a rejected one', () => {
    const r = forceGunner(mk());
    for (const at of [0, 300, 549, 550, 800, 1099, 1100].map((t) => t + GRACE_MS)) applyMessage(r, strike(gun, at), D);
    expect(r.strikes.map((s) => s.at)).toEqual([2000, 2550, 3100]);
  });

  it('does not count a strike before the first two seconds: 1999 ms is rejected, 2000 ms counts', () => {
    expect(GRACE_MS).toBe(2000);
    expect([0, 1, 1000, 1999].map(strikesOpen)).toEqual([false, false, false, false]);
    expect([2000, 2001, 25000].map(strikesOpen)).toEqual([true, true, true]);
    const r = forceGunner(mk());
    expect(applyMessage(r, strike(gun, 0), D).kind).toBe('rejected');
    expect(applyMessage(r, strike(gun, 1999), D).kind).toBe('rejected');
    expect(r.strikes).toHaveLength(0);
    expect(r.lastStrikeAt).toBeNull();
    expect(applyMessage(r, strike(gun, 2000), D).kind).toBe('strike');
    expect(r.strikes.map((s) => s.at)).toEqual([2000]);
  });

  it('a rejected early strike does not start the cooldown for the first real one', () => {
    const r = forceGunner(mk());
    applyMessage(r, strike(gun, 1900), D);
    expect(applyMessage(r, strike(gun, 2000), D).kind).toBe('strike');
  });

  it('tells the gunner when to strike next: not before 2 s, then one cooldown after the last strike or message', () => {
    expect(strikeReadyAt(null, -Infinity, 3)).toBe(2000);
    expect(strikeReadyAt(null, 1500, 3)).toBe(2050); // 1500 + 550 is past 2000
    expect(strikeReadyAt(null, 1000, 3)).toBe(2000);
    expect(strikeReadyAt(2000, 2000, 3)).toBe(2550);
    expect(strikeReadyAt(3000, 2000, 3)).toBe(3550);
    expect(strikeReadyAt(2000, -Infinity, 8)).toBe(2320);
  });

  it('counts strikes only from the gunner', () => {
    const r = forceGunner(mk());
    expect(applyMessage(r, strike('a', 500), D).kind).toBe('none');
    expect(applyMessage(r, strike('nobody', 500), D).kind).toBe('none');
    expect(r.strikes).toHaveLength(0);
  });

  it('ignores a malformed strike without starting a cooldown', () => {
    const r = forceGunner(mk());
    applyMessage(r, { from: gun, at: 2100, data: ['s', 'x'] }, D);
    expect(applyMessage(r, strike(gun, 2120), D).kind).toBe('strike');
  });

  it('reads the same stream the same way every time', () => {
    const stream: Msg[] = [strike(gun, 300), strike(gun, 2300), strike(gun, 2600), pos('a', 2650), strike(gun, 2900), out('a', 3100, 3150), strike(gun, 4000)];
    const one = replay(1, [{ id: gun }, { id: 'a' }, { id: 'b' }], stream, D);
    const two = replay(1, [{ id: gun }, { id: 'a' }, { id: 'b' }], stream, D);
    expect(one).toEqual(two);
  });

  it('warns for 800 ms: progress runs 0 to 1 and stays at 1', () => {
    const s = { x: 0, y: 0, at: 1000, detonateAt: 1800 };
    expect(warnProgress(s, 900)).toBe(0);
    expect(warnProgress(s, 1000)).toBe(0);
    expect(warnProgress(s, 1400)).toBeCloseTo(0.5);
    expect(warnProgress(s, 1800)).toBe(1);
    expect(warnProgress(s, 2500)).toBe(1);
  });

  it('judges at the detonation, or at arrival when the message came later', () => {
    const s = { x: 0, y: 0, at: 1000, detonateAt: 1800 };
    expect(judgeTime(s, 1100)).toBe(1800);
    expect(judgeTime(s, 1800)).toBe(1800);
    expect(judgeTime(s, 2100)).toBe(2100);
  });
});

describe('crossfire hit test', () => {
  const s = { x: 180, y: 300, at: 0, detonateAt: 800 };

  it('is out at the centre and just inside the radius', () => {
    expect(isHit(180, 300, s)).toBe(true);
    expect(isHit(180 + STRIKE_R - 0.01, 300, s)).toBe(true);
    expect(isHit(180, 300 - STRIKE_R + 0.01, s)).toBe(true);
  });

  it('counts the edge itself as inside and just past it as safe', () => {
    expect(isHit(180 + STRIKE_R, 300, s)).toBe(true);
    expect(isHit(180 + STRIKE_R + 0.01, 300, s)).toBe(false);
    expect(isHit(180 + 45, 300 + 60, s)).toBe(true); // 3-4-5 triangle: exactly 75
    expect(isHit(180 + 45.1, 300 + 60.1, s)).toBe(false);
  });

  it('uses a radius of 75 u', () => {
    expect(STRIKE_R).toBe(75);
  });
});

describe('crossfire outs and survival', () => {
  it('records the first out of a dodger and its ms, clamped to the round', () => {
    const r = newRound(3, players(3));
    const d = r.dodgerIds[0]!;
    expect(applyMessage(r, out(d, 8000), D)).toEqual({ kind: 'out', id: d, ms: 8000 });
    expect(applyMessage(r, out(d, 9000), D).kind).toBe('none');
    expect(r.out.get(d)).toBe(8000);
    const e = r.dodgerIds[1]!;
    applyMessage(r, out(e, 99999), D);
    expect(r.out.get(e)).toBe(D);
    expect(survivedMs(-5, D)).toBe(0);
    expect(survivedMs(7000.6, D)).toBe(7001);
  });

  it('ignores an out from the gunner or from a stranger', () => {
    const r = newRound(3, players(3));
    expect(applyMessage(r, out(r.gunnerId, 500), D).kind).toBe('none');
    expect(applyMessage(r, out('zzz', 500), D).kind).toBe('none');
    expect(r.out.size).toBe(0);
  });
});

describe('crossfire gunner score', () => {
  const setup = (n: number): Round => newRound(5, players(n));
  const heard = (r: Round, ids: string[], at = 100): void => {
    for (const id of ids) applyMessage(r, pos(id, at), D);
  };

  it('is 25000 minus the mean survival of the dodgers', () => {
    const r = setup(3);
    const [a, b] = r.dodgerIds as [string, string];
    heard(r, [a, b]);
    applyMessage(r, out(a, 6000), D);
    applyMessage(r, out(b, 10000), D);
    expect(gunnerScore(r, D)).toBe(D - 8000);
    expect(formatScore('crossfire', gunnerScore(r, D))).toBe('17.0s');
  });

  it('counts a dodger still in as the whole 25000', () => {
    const r = setup(3);
    const [a, b] = r.dodgerIds as [string, string];
    heard(r, [a, b], 24900);
    applyMessage(r, out(a, 5000), D);
    expect(survivalOf(r, b, D)).toBe(D);
    expect(gunnerScore(r, D)).toBe(Math.round(D - (5000 + D) / 2));
  });

  it('scores 0 when nobody is out', () => {
    const r = setup(4);
    heard(r, r.dodgerIds, 24950);
    expect(gunnerScore(r, D)).toBe(0);
  });

  it('counts a dodger who went silent as surviving until last heard', () => {
    const r = setup(3);
    const [a, b] = r.dodgerIds as [string, string];
    heard(r, [a], 24900);
    heard(r, [b], 9000);
    applyMessage(r, pos(b, 9500), D); // last heard at 9500, then nothing
    expect(survivalOf(r, b, D)).toBe(9500);
    expect(gunnerScore(r, D)).toBe(Math.round(D - (D + 9500) / 2));
  });

  it('does not call a dodger silent within the ghost silence window of the end', () => {
    const r = setup(2);
    const a = r.dodgerIds[0]!;
    heard(r, [a], D - SILENT_MS);
    expect(survivalOf(r, a, D)).toBe(D);
    heard(r, [a], D - SILENT_MS - 1);
    // the later message wins: last heard stays D - SILENT_MS
    expect(survivalOf(r, a, D)).toBe(D);
    const r2 = setup(2);
    heard(r2, [r2.dodgerIds[0]!], D - SILENT_MS - 1);
    expect(survivalOf(r2, r2.dodgerIds[0]!, D)).toBe(D - SILENT_MS - 1);
  });

  it('counts a quiet dodger as in during the round, for the live figure', () => {
    const r = setup(2);
    const a = r.dodgerIds[0]!;
    heard(r, [a], 1000);
    expect(gunnerScore(r, D, 2000)).toBe(0); // 1 s of quiet is not silence yet
    expect(gunnerScore(r, D, 1000 + SILENT_MS)).toBe(0);
    expect(gunnerScore(r, D, 1000 + SILENT_MS + 1)).toBe(D - 1000); // past the window: until last heard
  });

  it('leaves out a dodger never heard from, and scores 0 if nobody was', () => {
    const r = setup(3);
    const [a] = r.dodgerIds as [string, string];
    heard(r, [a]);
    applyMessage(r, out(a, 4000), D);
    expect(r.heard.has(r.dodgerIds[1]!)).toBe(false);
    expect(gunnerScore(r, D)).toBe(D - 4000);
    expect(gunnerScore(setup(3), D)).toBe(0);
  });

  it('counts a dodger heard only through its out message', () => {
    const r = setup(2);
    const a = r.dodgerIds[0]!;
    applyMessage(r, out(a, 3000), D);
    expect(r.heard.has(a)).toBe(true);
    expect(gunnerScore(r, D)).toBe(D - 3000);
  });

  it('ends the round early only when every counted dodger is out', () => {
    const r = setup(3);
    const [a, b] = r.dodgerIds as [string, string];
    expect(allCountedOut(r)).toBe(false); // nobody heard
    heard(r, [a]);
    expect(allCountedOut(r)).toBe(false);
    applyMessage(r, out(a, 2000), D);
    expect(allCountedOut(r)).toBe(true); // b was never heard, so b is not counted
    heard(r, [b]);
    expect(allCountedOut(r)).toBe(false);
    applyMessage(r, out(b, 3000), D);
    expect(allCountedOut(r)).toBe(true);
    expect(gunnerScore(r, D)).toBe(D - 2500);
  });

  it('reports the share of dodgers out', () => {
    const r = setup(5);
    expect(outShare(r)).toBe(0);
    applyMessage(r, out(r.dodgerIds[0]!, 1000), D);
    expect(outShare(r)).toBe(0.25);
  });

  it('is an integer', () => {
    const r = setup(4);
    heard(r, r.dodgerIds);
    applyMessage(r, out(r.dodgerIds[0]!, 1001), D);
    expect(Number.isInteger(gunnerScore(r, D))).toBe(true);
  });

  it.each([2, 12])('works with %i players, everyone out', (n) => {
    const r = setup(n);
    r.dodgerIds.forEach((id, i) => {
      heard(r, [id]);
      applyMessage(r, out(id, 5000 + i * 100), D);
    });
    expect(r.dodgerIds).toHaveLength(n - 1);
    const mean = r.dodgerIds.reduce((s, _, i) => s + 5000 + i * 100, 0) / (n - 1);
    expect(gunnerScore(r, D)).toBe(Math.round(D - mean));
    expect(allCountedOut(r)).toBe(true);
    expect(outShare(r)).toBe(1);
  });

  it('with 12 players: the gunner and 11 dodgers, some in, some out, one silent', () => {
    const r = setup(12);
    const ids = r.dodgerIds;
    expect(ids).toHaveLength(11);
    for (const id of ids) heard(r, [id], 24980);
    ids.slice(0, 4).forEach((id, i) => applyMessage(r, out(id, 2000 * (i + 1)), D)); // 2, 4, 6, 8 s
    // ids[4] fell silent at 12 s
    const quiet = ids[4]!;
    r.heard.set(quiet, 12000);
    const total = 2000 + 4000 + 6000 + 8000 + 12000 + 6 * D;
    expect(gunnerScore(r, D)).toBe(Math.round(D - total / 11));
  });
});

describe('crossfire geometry helpers', () => {
  it('accepts taps on the floor and a little beside it, not far off', () => {
    expect(nearFloor({ x: 180, y: 300 })).toBe(true);
    expect(nearFloor({ x: FLOOR.x - 10, y: FLOOR.y + 10 })).toBe(true);
    expect(nearFloor({ x: 180, y: 20 })).toBe(false);
    expect(nearFloor({ x: 180, y: 620 })).toBe(false);
  });

  it('keeps the floor about 320 x 420 inside the 360 x 640 arena', () => {
    expect(FLOOR.w).toBe(320);
    expect(FLOOR.h).toBe(420);
    expect(FLOOR.x + FLOOR.w).toBeLessThanOrEqual(360);
    expect(FLOOR.y + FLOOR.h).toBeLessThanOrEqual(640);
  });
});

describe('crossfire stage header', () => {
  it('counts the dodgers still in, with a fall counting from its timestamp', () => {
    expect(dodgersInText(3, [], 5000)).toBe('3 dodgers in');
    expect(dodgersInText(3, [4000, 9000], 5000)).toBe('2 dodgers in');
    expect(dodgersInText(3, [4000, 9000], 9000)).toBe('1 dodger in');
    expect(dodgersInText(1, [100], 100)).toBe('0 dodgers in');
  });
});

describe('crossfire replayed strikes', () => {
  const s = { x: 100, y: 200, at: 1000, detonateAt: 1800 };

  it('judges a strike that arrives late by a normal amount, at its arrival', () => {
    expect(isStale(s, 1700)).toBe(false);
    expect(isStale(s, 2300)).toBe(false);
    expect(isStale(s, 2800)).toBe(false); // exactly STALE_MS after the detonation
  });

  it('does not judge a strike that went off more than a second before the phone heard of it', () => {
    expect(isStale(s, 2801)).toBe(true);
    expect(isStale(s, 12000)).toBe(true); // the replay after a reload ten seconds in
  });
});
