import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit';
import {
  DURATION_MS, GUN_MIN_MS, KICK, GUN_SPAN_MS, SOON_MS, STEP_MS, TOP_SPEED, TRACK_M, boardEntry, checkMessage, createState, dnfTime, finishMessage,
  gunTime, press, resultSpec, restoreFrom, sayAt, score, step, type SprintState,
} from '../../src/minigames/sprint/logic';

// A player is a list of tap times; the run goes on to the end of the round.
function play(seed: number, taps: number[]): SprintState {
  const s = createState(seed);
  for (const at of taps) press(s, at);
  while (s.t < DURATION_MS) step(s);
  return s;
}
const every = (from: number, gap: number): number[] => {
  const out: number[] = [];
  for (let t = from; t < DURATION_MS; t += gap) out.push(t);
  return out;
};
const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
// Fast: nine taps a second from 150 ms after the gun. Clumsy: three a second. Idle: none.
const rate = (seed: number, perS: number, react = 150) => play(seed, every(gunTime(seed) + react, 1000 / perS));
const fast = (seed: number) => rate(seed, 9);
const clumsy = (seed: number) => rate(seed, 3, 400);

describe('100 Metres rules', () => {
  it('matches the kit step and the meta', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 6);
    const m = MINIGAMES['sprint']!;
    expect(m).toMatchObject({ title: '100 Metres', instruction: 'Wait for the gun. Then tap fast!', durationMs: DURATION_MS, scoring: 'lower-wins', goWord: 'READY' });
    expect(m.goWord).toMatch(/^[A-Z!?]{3,6}$/);
    expect(m).not.toHaveProperty('par');
  });

  it('fires the gun 1.0 to 2.5 s in, from the seed alone', () => {
    const guns = seeds.map(gunTime);
    for (const g of guns) {
      expect(g).toBeGreaterThanOrEqual(GUN_MIN_MS);
      expect(g).toBeLessThanOrEqual(GUN_MIN_MS + GUN_SPAN_MS);
    }
    expect(new Set(guns).size).toBeGreaterThan(5);
    expect(gunTime(7)).toBe(gunTime(7));
    expect(createState(7).gun).toBe(gunTime(7));
  });

  it('5, 7 and 10 taps a second finish in about 15, 11.5 and 10 s; no taps never finish', () => {
    for (const seed of seeds) {
      const five = rate(seed, 5).timeMs!;
      const seven = rate(seed, 7).timeMs!;
      const ten = rate(seed, 10).timeMs!;
      expect(five, `5/s ${seed}`).toBeGreaterThan(14000);
      expect(five, `5/s ${seed}`).toBeLessThan(15500);
      expect(seven, `7/s ${seed}`).toBeGreaterThan(10500);
      expect(seven, `7/s ${seed}`).toBeLessThan(12000);
      expect(ten, `10/s ${seed}`).toBeGreaterThan(9700);
      expect(ten, `10/s ${seed}`).toBeLessThan(10600);
      const idle = play(seed, []);
      expect(idle.timeMs).toBeNull();
      expect(score(idle)).toBe(dnfTime(0));
    }
  });

  it('stopping tapping slows the runner within about a second', () => {
    const s = createState(1);
    for (let t = s.gun + 100; t < s.gun + 4000; t += 110) press(s, t);
    const fastV = s.v;
    while (s.t < s.gun + 5000) step(s);
    expect(s.v).toBeLessThan(fastV * 0.4);
  });

  it('a good player beats a clumsy one, who beats idle, on every seed', () => {
    for (const seed of seeds) {
      const a = score(fast(seed));
      const b = score(clumsy(seed));
      const c = score(play(seed, []));
      expect(a, `seed ${seed}`).toBeLessThan(b);
      expect(b, `seed ${seed}`).toBeLessThan(c);
      expect(a).toBeGreaterThanOrEqual(MINIGAMES['sprint']!.scoreRange![0]);
      expect(c).toBeLessThanOrEqual(MINIGAMES['sprint']!.scoreRange![1]);
    }
  });

  it('every tap counts however close, and mashing only holds top speed', () => {
    const seed = 3;
    const gun = gunTime(seed);
    const s = createState(seed);
    const taps = every(gun + 150, 20); // fifty a second
    for (const at of taps) { if (at > gun + 1000) break; press(s, at); }
    expect(s.taps).toBe(Math.floor(850 / 20) + 1);
    expect(s.v).toBeLessThanOrEqual(TOP_SPEED + 1e-9);
    const mash = play(seed, taps);
    expect(mash.timeMs!).toBeGreaterThan(9000);
    expect(mash.timeMs!).toBeLessThan(rate(seed, 10).timeMs!);
  });

  it('two overlapping fingers all count (a press never looks at what else is down)', () => {
    const seed = 6;
    const gun = gunTime(seed);
    const alternate = every(gun + 150, 125); // thumb A lands, thumb B lands 125 ms later with A still down: one press each
    const a = play(seed, alternate);
    const b = createState(seed);
    for (const at of alternate.slice(0, 40)) press(b, at);
    expect(b.taps).toBe(40);
    expect(a.timeMs).toBe(rate(seed, 8).timeMs);
  });

  it('taps before the gun do nothing but mark TOO SOON, and block nothing', () => {
    const seed = 5;
    const gun = gunTime(seed);
    const s = createState(seed);
    expect(sayAt(s, 100)).toBe('WAIT...');
    expect(press(s, 300).map((e) => e.kind)).toEqual(['soon']);
    for (let t = 320; t < gun; t += 15) expect(press(s, t)).toEqual([]);
    expect([s.dist, s.v, s.taps]).toEqual([0, 0, 0]);
    expect(sayAt(s, 330)).toBe('TOO SOON!');
    expect(sayAt(s, gun)).toBe('GO!');
    // the first press after the gun is a stride at once, at half push for the first 0.4 s
    const first = press(s, gun + 10);
    expect(first.map((e) => e.kind)).toEqual(['gun', 'stride']);
    expect(s.v).toBeCloseTo(KICK / 2, 6);
    press(s, gun + SOON_MS + 10);
    expect(s.v).toBeGreaterThan(KICK);
    // spamming early never beats waiting; it costs only a little (about a tenth of a second)
    const clean = rate(seed, 9);
    const spam = createState(seed);
    for (let t = 100; t < gun; t += 10) press(spam, t);
    for (const at of every(gun + 150, 1000 / 9)) press(spam, at);
    while (spam.t < DURATION_MS) step(spam);
    expect(spam.timeMs!).toBeGreaterThan(clean.timeMs!);
    expect(spam.timeMs!).toBeLessThan(clean.timeMs! + 400);
  });

  it('says one thing at a time', () => {
    const s = createState(9);
    const gun = s.gun;
    expect(sayAt(s, 0)).toBe('WAIT...');
    expect(sayAt(s, gun - 1)).toBe('WAIT...');
    expect(sayAt(s, gun)).toBe('GO!');
    expect(sayAt(s, gun + 1000)).toBeNull();
    const f = fast(9);
    expect(sayAt(f, DURATION_MS)).toBe('FINISHED');
  });

  it('the finish time counts from the gun and does not depend on the frame', () => {
    const seed = 11;
    const taps = every(gunTime(seed) + 150, 125);
    const a = play(seed, taps);
    const b = createState(seed);
    for (const at of taps) { while (b.t + STEP_MS < at) step(b); press(b, at); }
    while (b.t < DURATION_MS) step(b);
    expect(b.timeMs).toBe(a.timeMs);
    expect(a.dist).toBeGreaterThan(TRACK_M);
  });

  it('an unfinished runner scores worse than any finisher, ordered by distance', () => {
    expect(dnfTime(99)).toBeGreaterThan(DURATION_MS);
    expect(dnfTime(40)).toBeGreaterThan(dnfTime(60));
    const slow = rate(2, 3, 200);
    expect(slow.timeMs).toBeNull();
    expect(score(slow)).toBe(dnfTime(slow.dist));
    expect(score(slow)).toBeGreaterThan(score(fast(2)));
    expect(score(slow)).toBeLessThan(score(play(2, [])));
  });

  it('a reload restores the run from the replayed messages', () => {
    const seed = 4;
    const gun = gunTime(seed);
    const live = createState(seed);
    const taps = every(gun + 150, 125);
    const cps: unknown[] = [];
    let next = 0;
    for (const at of taps) {
      if (at > gun + 6000) break;
      press(live, at);
      if (at > next) { cps.push(checkMessage(live)); next = at + 1000; }
    }
    // the reloaded phone hears the checkpoints before its first step, then catches up with no taps
    const re = createState(seed);
    for (const m of cps) restoreFrom(re, m);
    while (re.t < gun + 6000) step(re);
    expect(re.dist).toBeGreaterThan(live.dist * 0.6);
    expect(re.dist).toBeLessThan(live.dist + 20);
    // a finish heard again is a finished run
    const done = createState(seed);
    restoreFrom(done, finishMessage(11234));
    expect(done.timeMs).toBe(11234);
    expect(score(done)).toBe(11234);
  });

  it('folds finish messages into results and rows', () => {
    const m = { from: 'a', at: 1, data: finishMessage(10500) };
    expect(resultSpec.fold(undefined, m)).toMatchObject({ score: 10500, text: '10.50' });
    expect(resultSpec.fold(undefined, { ...m, data: ['g', 0, 10] })).toBeUndefined();
    expect(boardEntry(10500, 50, 6000).score).toBe(10500);
    expect(boardEntry(null, 60, 6000).score).toBeLessThan(boardEntry(null, 40, 6000).score!);
    expect(boardEntry(null, 50, 5000)).toMatchObject({ score: 10000, text: '50m', tentative: true });
    expect(boardEntry(null, 0, 5000).score).toBeNull();
  });
});
