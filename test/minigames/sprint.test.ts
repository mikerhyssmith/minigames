import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit';
import {
  DURATION_MS, GUN_MIN_MS, GUN_SPAN_MS, HOLD_MS, MIN_GAP_MS, STEP_MS, TRACK_M, boardEntry, checkMessage, createState, dnfTime, finishMessage,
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
// Fast: nine taps a second from 150 ms after the gun. Steady: six a second. Clumsy: three a second. Idle: none.
const fast = (seed: number) => play(seed, every(gunTime(seed) + 150, 1000 / 9 + 1));
const steady = (seed: number) => play(seed, every(gunTime(seed) + 250, 1000 / 6));
const clumsy = (seed: number) => play(seed, every(gunTime(seed) + 400, 1000 / 3));

describe('100 Metres rules', () => {
  it('matches the kit step and the meta', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 6);
    const m = MINIGAMES['sprint']!;
    expect(m).toMatchObject({ title: '100 Metres', instruction: 'Wait for the gun. Then tap fast!', durationMs: DURATION_MS, scoring: 'lower-wins', goWord: '' });
    expect(m).not.toHaveProperty('par');
  });

  it('fires the gun 1.5 to 3.5 s in, from the seed alone', () => {
    const guns = seeds.map(gunTime);
    for (const g of guns) {
      expect(g).toBeGreaterThanOrEqual(GUN_MIN_MS);
      expect(g).toBeLessThanOrEqual(GUN_MIN_MS + GUN_SPAN_MS);
    }
    expect(new Set(guns).size).toBeGreaterThan(5);
    expect(gunTime(7)).toBe(gunTime(7));
    expect(createState(7).gun).toBe(gunTime(7));
  });

  it('a fast tapper runs it in about 10 to 12 s, a steady one in about 15, and no taps never finish', () => {
    for (const seed of seeds) {
      const f = fast(seed);
      expect(f.timeMs!, `fast ${seed}`).toBeGreaterThan(9000);
      expect(f.timeMs!, `fast ${seed}`).toBeLessThan(12000);
      const st = steady(seed);
      expect(st.timeMs!, `steady ${seed}`).toBeGreaterThan(13500);
      expect(st.timeMs!, `steady ${seed}`).toBeLessThan(16500);
      const idle = play(seed, []);
      expect(idle.timeMs).toBeNull();
      expect(score(idle)).toBe(dnfTime(0));
    }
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

  it('caps the benefit at nine taps a second', () => {
    const seed = 3;
    const gun = gunTime(seed);
    const nine = play(seed, every(gun + 150, MIN_GAP_MS + 1));
    const mash = play(seed, every(gun + 150, 20)); // fifty a second
    expect(mash.taps).toBeLessThanOrEqual(Math.ceil(DURATION_MS / MIN_GAP_MS));
    expect(mash.timeMs!).toBeGreaterThan(nine.timeMs! - 150);
  });

  it('a tap before the gun is a false start: held 0.8 s after the gun, once', () => {
    const seed = 5;
    const gun = gunTime(seed);
    const s = createState(seed);
    expect(sayAt(s, 100)).toBe('SET');
    expect(press(s, gun - 300).map((e) => e.kind)).toEqual(['false']);
    expect(press(s, gun - 100)).toEqual([]); // not a second penalty
    expect(sayAt(s, gun + 10)).toBe('FALSE START');
    expect(press(s, gun + HOLD_MS - 10)).toEqual([]);
    expect(s.taps).toBe(0);
    expect(sayAt(s, gun + HOLD_MS + 1)).toBeNull();
    expect(press(s, gun + HOLD_MS + 5).map((e) => e.kind)).toEqual(['stride']);
    // it costs about 0.8 s against the same player who waited
    const clean = fast(seed);
    const held = play(seed, [gun - 200, ...every(gun + 150, 1000 / 9 + 1)]);
    expect(held.timeMs!).toBeGreaterThan(clean.timeMs! + 500);
    expect(held.timeMs!).toBeLessThan(clean.timeMs! + 1100);
  });

  it('says one thing at a time', () => {
    const s = createState(9);
    const gun = s.gun;
    expect(sayAt(s, 0)).toBe('SET');
    expect(sayAt(s, gun - 1)).toBe('SET');
    expect(sayAt(s, gun)).toBe('GO!');
    expect(sayAt(s, gun + 2000)).toBeNull();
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
    const slow = play(2, every(gunTime(2) + 200, 1000 / 3));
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
