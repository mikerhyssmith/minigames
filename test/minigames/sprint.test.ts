import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit';
import {
  CYCLE_PX, DURATION_MS, KICK, STEP_MS, TOP_SPEED, TRACK_M, boardEntry, checkMessage, createState, dnfTime, finishMessage, leanOf,
  press, pxPerM, resultSpec, restoreFrom, runnerView, score, step, POSE, type SprintState,
} from '../../src/minigames/sprint/logic';

// A player is a list of tap times from go (game time 0); the run goes on to the end of the round.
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
// Fast: nine taps a second from 150 ms after go. Clumsy: three a second. Idle: none.
const rate = (seed: number, perS: number, react = 150) => play(seed, every(react, 1000 / perS));
const fast = (seed: number) => rate(seed, 9);
const clumsy = (seed: number) => rate(seed, 3, 400);

describe('100 Metres rules', () => {
  it('matches the kit step and the meta: the countdown ends on the normal GO!', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 6);
    const m = MINIGAMES['sprint']!;
    expect(m).toMatchObject({ title: '100 Metres', durationMs: DURATION_MS, scoring: 'lower-wins' });
    expect(m).not.toHaveProperty('goWord');
    expect(m).not.toHaveProperty('par');
    expect(m.instruction.length).toBeLessThanOrEqual(40);
  });

  it('the race clock starts at go: a tap at t = 0 is the first stride, and the time is from 0', () => {
    const s = createState(1);
    expect(press(s, 0).map((e) => e.kind)).toEqual(['stride']);
    expect([s.taps, s.v]).toEqual([1, KICK]);
    expect(runnerView(createState(1)).pose).toBe(POSE.start); // springs up at go
    const t0 = play(2, every(0, 100));
    const t1 = play(2, every(150, 100));
    expect(t0.timeMs!).toBeLessThan(t1.timeMs!);
    expect(t1.timeMs! - t0.timeMs!).toBeLessThan(400);
    expect(t0.timeMs).toBe(Math.round(t0.finishAt!)); // no wait before the clock: finish time is the game time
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
    for (let t = 100; t < 4000; t += 110) press(s, t);
    const fastV = s.v;
    while (s.t < 5000) step(s);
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
    const s = createState(seed);
    const taps = every(150, 20); // fifty a second
    for (const at of taps) { if (at > 1000) break; press(s, at); }
    expect(s.taps).toBe(Math.floor(850 / 20) + 1);
    expect(s.v).toBeLessThanOrEqual(TOP_SPEED + 1e-9);
    const mash = play(seed, taps);
    expect(mash.timeMs!).toBeGreaterThan(9000);
    expect(mash.timeMs!).toBeLessThan(rate(seed, 10).timeMs!);
  });

  it('two overlapping fingers all count (a press never looks at what else is down)', () => {
    const alternate = every(150, 125);
    const b = createState(6);
    for (const at of alternate.slice(0, 40)) press(b, at);
    expect(b.taps).toBe(40);
    expect(play(6, alternate).timeMs).toBe(rate(6, 8).timeMs);
  });

  it('the legs turn by distance covered: faster ground, faster legs, and the feet stay on the ground', () => {
    const s = createState(1);
    for (let t = 0; t < 4000; t += 110) press(s, t);
    const cyc0 = s.cyc;
    const d0 = s.dist;
    while (s.t < 4300) step(s);
    // cycles gained = ground covered in px over one cycle's px, at the scale of the moment
    const dd = s.dist - d0;
    expect(s.cyc - cyc0).toBeGreaterThan((dd * pxPerM(0)) / CYCLE_PX - 1e-9);
    expect(s.cyc - cyc0).toBeLessThan((dd * pxPerM(TOP_SPEED)) / CYCLE_PX + 1e-9);
    // no distance, no leg movement; a standstill holds the pose
    const idle = createState(1);
    for (let i = 0; i < 100; i++) step(idle);
    expect(idle.cyc).toBe(0);
    // faster runner: more cycles per second
    const slow = rate(1, 4, 150);
    const quick = rate(1, 9, 150);
    expect(quick.cyc / quick.finishAt!).toBeGreaterThan(slow.cyc / DURATION_MS);
    expect(leanOf(10)).toBe(2);
    expect(leanOf(0)).toBe(0);
  });

  it('the finish time does not depend on the frame', () => {
    const seed = 11;
    const taps = every(150, 125);
    const a = play(seed, taps);
    const b = createState(seed);
    for (const at of taps) { while (b.t + STEP_MS < at) step(b); press(b, at); }
    while (b.t < DURATION_MS) step(b);
    expect(b.timeMs).toBe(a.timeMs);
    expect(a.dist).toBeGreaterThan(TRACK_M);
    expect(runnerView(a).pose === POSE.run || runnerView(a).pose === POSE.cheer).toBe(true);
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
    const live = createState(seed);
    const cps: unknown[] = [];
    let next = 0;
    for (const at of every(150, 125)) {
      if (at > 6000) break;
      press(live, at);
      if (at > next) { cps.push(checkMessage(live)); next = at + 1000; }
    }
    const re = createState(seed);
    for (const m of cps) restoreFrom(re, m);
    while (re.t < 6000) step(re);
    expect(re.dist).toBeGreaterThan(live.dist * 0.6);
    expect(re.dist).toBeLessThan(live.dist + 20);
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
