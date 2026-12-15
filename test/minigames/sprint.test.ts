import { describe, expect, it } from 'vitest';
import { MINIGAMES } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit';
import {
  CYCLE_PX, DURATION_MS, GEARS, GEAR_UP, STEP_MS, TOP_SPEED, TRACK_M, boardEntry, checkMessage, createState, dnfTime, finishMessage, gearFor, strideRate,
  gearOfCode, packPose, poseOf, press, pxPerM, resultSpec, restoreFrom, runnerView, score, step, turn, POSE, type SprintState,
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
    expect(s.taps).toBe(1);
    expect(s.v).toBeGreaterThan(0.5);
    expect(runnerView(createState(1)).pose).toBe(POSE.start); // springs up at go
    const t0 = play(2, every(0, 100));
    const t1 = play(2, every(150, 100));
    expect(t0.timeMs!).toBeLessThan(t1.timeMs!);
    expect(t1.timeMs! - t0.timeMs!).toBeLessThan(400);
    expect(t0.timeMs).toBe(Math.round(t0.finishAt!)); // no wait before the clock: finish time is the game time
  });

  // A steady tapper's run as a function of time: the speed (and the metres) at the given times, and when 60 m passes.
  function steady(perS: number, react = 150): { v: (ms: number) => number; at60: { t: number; v: number }; time: number } {
    const s = createState(1);
    const taps = every(react, 1000 / perS);
    const vAt = new Map<number, number>();
    let i = 0;
    let at60 = { t: 0, v: 0 };
    while (s.t < DURATION_MS) {
      while (i < taps.length && taps[i]! <= s.t + STEP_MS) press(s, taps[i++]!);
      step(s);
      for (const m of [1000, 3000, 5000, 7000]) if (s.t >= m && !vAt.has(m)) vAt.set(m, s.v);
      if (!at60.t && s.dist >= 60) at60 = { t: s.t, v: s.v };
    }
    return { v: (ms) => vAt.get(ms)!, at60, time: s.timeMs ?? Infinity };
  }

  it('speed builds through the race: a good tapper (8 a second) is at about 22% of top after 1 s, 57% after 3 s, and still climbing at 60 m', () => {
    const g = steady(8);
    expect(g.v(1000) / TOP_SPEED).toBeGreaterThan(0.18);
    expect(g.v(1000) / TOP_SPEED).toBeLessThan(0.3);
    expect(g.v(3000) / TOP_SPEED).toBeGreaterThan(0.5);
    expect(g.v(3000) / TOP_SPEED).toBeLessThan(0.65);
    expect(g.v(5000)).toBeGreaterThan(g.v(3000) + 0.8); // still climbing at 5 s ...
    expect(g.v(7000)).toBeGreaterThan(g.v(5000));        // ... and at 7 s
    expect(g.at60.v / TOP_SPEED).toBeGreaterThan(0.8);   // about the 60 m mark the climb is nearly done
    expect(g.at60.t).toBeGreaterThan(6000);
    // the faster you tap the higher the speed settles: it takes the tap rate to hold a high speed
    expect(steady(10).v(7000)).toBeGreaterThan(g.v(7000) + 1);
    expect(steady(5).v(7000)).toBeLessThan(g.v(7000) - 1.5);
    expect(steady(14).v(5000)).toBeGreaterThan(TOP_SPEED * 0.95); // mashing holds the cap
  });

  it('finish times: 8 a second 9 to 10.2 s, 4 a second 12.5 to 14 s, idle never', () => {
    for (const seed of seeds) {
      const eight = rate(seed, 8).timeMs!;
      const four = rate(seed, 4).timeMs!;
      expect(eight, `8/s ${seed}`).toBeGreaterThan(9000);
      expect(eight, `8/s ${seed}`).toBeLessThan(10200);
      expect(four, `4/s ${seed}`).toBeGreaterThan(12500);
      expect(four, `4/s ${seed}`).toBeLessThan(14000);
      expect(rate(seed, 10).timeMs!).toBeLessThan(eight);
      const idle = play(seed, []);
      expect(idle.timeMs).toBeNull();
      expect(score(idle)).toBe(dnfTime(0));
    }
  });

  it('stopping costs the momentum steadily: a 1 s pause loses speed but not all, and the speed keeps falling', () => {
    const s = createState(1);
    for (let t = 150; t < 5000; t += 125) press(s, t);
    const v0 = s.v;
    while (s.t < 6000) step(s);
    const v1 = s.v;
    while (s.t < 7000) step(s);
    const v2 = s.v;
    expect(v1).toBeLessThan(v0 * 0.95);
    expect(v1).toBeGreaterThan(v0 * 0.4);
    expect(v2).toBeLessThan(v1 * 0.97);
    expect(v2).toBeGreaterThan(0);
    // and a runner who picks the taps up again gets back to speed sooner than one who starts from nothing
    const back = createState(1);
    for (let t = 150; t < 5000; t += 125) press(back, t);
    while (back.t < 6000) step(back);
    for (let t = 6000; t < 7000; t += 125) press(back, t);
    expect(back.v).toBeGreaterThan(v1 + 1);
  });

  it('the gears: five stages that come in order with the speed, and are held a little past their entry', () => {
    expect(GEARS).toBe(5);
    expect(gearFor(0, 0)).toBe(0);
    expect(gearFor(GEAR_UP[0]! + 0.01, 0)).toBe(1);
    expect(gearFor(GEAR_UP[3]! + 0.01, 0)).toBe(4);
    expect(gearFor(GEAR_UP[3]! - 0.3, 4)).toBe(4); // held
    expect(gearFor(GEAR_UP[3]! - 1, 4)).toBe(3);   // dropped
    const s = createState(1);
    const seen: number[] = [];
    const events: number[] = [];
    for (const at of every(150, 100)) {
      if (at > 6000) break;
      while (s.t + STEP_MS < at) step(s);
      for (const e of press(s, at)) if (e.kind === 'gear') events.push(e.gear);
      if (seen[seen.length - 1] !== s.gear) seen.push(s.gear);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    expect(events).toEqual([1, 2, 3, 4]); // one tick per stage reached
    // a stage dropped after a lapse is not a tick
    const before = s.gear;
    while (s.t < 12000) step(s);
    expect(s.gear).toBeLessThan(before);
  });

  it('the gear rides on the ghost pose code, so rivals show the same wind-up', () => {
    for (let g = 0; g < GEARS; g++) {
      const code = packPose(POSE.run, g);
      expect(poseOf(code)).toBe(POSE.run);
      expect(gearOfCode(code)).toBe(g);
    }
    expect(gearOfCode(POSE.run)).toBe(0); // an old bare code is gear 0
    const r = { at: 0, cyc: 0 };
    const slow = turn(r, 10, 0);
    const r2 = { at: 0, cyc: 0 };
    expect(turn(r2, 10, 4)).toBeLessThan(slow); // a longer stride turns the legs less over the same ground
    expect(CYCLE_PX[4]!).toBeGreaterThan(CYCLE_PX[0]!);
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
    expect(mash.timeMs!).toBeGreaterThan(6000);
    expect(mash.timeMs!).toBeLessThan(rate(seed, 10).timeMs!);
  });

  it('two overlapping fingers all count (a press never looks at what else is down)', () => {
    const alternate = every(150, 125);
    const b = createState(6);
    for (const at of alternate.slice(0, 40)) press(b, at);
    expect(b.taps).toBe(40);
    expect(play(6, alternate).timeMs).toBe(rate(6, 8).timeMs);
  });

  it('your legs turn with the speed: about 2 strides a second at a jog, near 5 flat out, never at a standstill', () => {
    expect(strideRate(0)).toBe(0);
    expect(strideRate(1)).toBeGreaterThanOrEqual(2);
    expect(strideRate(1)).toBeLessThan(2.5);
    expect(strideRate(TOP_SPEED)).toBeGreaterThanOrEqual(4.5);
    expect(strideRate(TOP_SPEED)).toBeLessThanOrEqual(5);
    const s = createState(1);
    for (let t = 0; t < 4000; t += 110) press(s, t);
    const cyc0 = s.cyc;
    const v0 = s.v;
    while (s.t < 4300) step(s);
    // cycles gained = seconds times strides a second over two, at the speed of the moment
    const sec = (s.t - 4000) / 1000 + (4000 - 3960) / 1000;
    expect(s.cyc - cyc0).toBeGreaterThan(0);
    expect(s.cyc - cyc0).toBeLessThan((sec * strideRate(Math.max(v0, s.v))) / 2 + 0.2);
    // no distance, no leg movement; a standstill holds the pose
    const idle = createState(1);
    for (let i = 0; i < 100; i++) step(idle);
    expect(idle.cyc).toBe(0);
    // faster runner: more cycles per second
    const slow = rate(1, 4, 150);
    const quick = rate(1, 9, 150);
    expect(quick.cyc / quick.finishAt!).toBeGreaterThan(slow.cyc / DURATION_MS);
    expect(runnerView(quick).gear).toBe(0); // the run is over: stopped
    expect(runnerView(s).gear).toBe(s.gear);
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
    const slow = rate(2, 1, 200);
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
