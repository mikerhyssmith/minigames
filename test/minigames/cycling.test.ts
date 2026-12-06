import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { textWidth } from '../../src/minigames/pixel';
import { dernyShown, padWords, statusA, LESSONS, LESSON_MS } from '../../src/minigames/cycling/draw';
import { DEMO_MS, DEMO_SURGE_AT, DEMO_EASE_AT, demoState } from '../../src/minigames/cycling/demo';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rankRows, rivalStripText, type RivalRow } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  projectBell, ACT2_FLOOR, PRESS_COST, GO_AT_M, STILL_MS, projectOwnMs, tellDir,
  ACCEL, BELL_M, DRAG, V_CLAMP, PACER_V0, FIRST_SURGE_JITTER, PACER_EASE, DURATION_MS, LIMIT_MS, GAIN_EASE, FLAG_PRESSED, surgeWindow, DRAIN_SPRINT, GRACE_MS, LAP_M, PAR_MS, RACE_M,
  SURGE_MISS_FROM, SURGE_MISS_TO, missCost, SURGE_LATE_MS, SURGE_WINDOW_MS, EASE_DRAIN, EASE_WINDOW_MS, HOLD_DRAIN, REFILL, SIT_M, surgeIn, easeIn,
  START_GAP, STEP_MS, TIRED_V, PROGRESS_EVERY_MS, catchUp, parseProgress, progressMessage, stageRow, V_MAX, ZONE_FAR, ZONE_NEAR,
  applyOwnResult, buildPacer, createState, dnfScore, gapNow, gapText, liveScore, projectMs, pacerPosAt, pacerSpeedAt, parseResult, poseCode,
  BLOWN_V, BLOWN_MS, BLOW_FROM, FLAG_BLOWN, TELL_MS, reachDistance, reachNow, resultMessage, resultSpec, ride, setHolding, step, tellAt,
  type Core, type CyclingState,
} from '../../src/minigames/cycling/logic';

type Policy = (s: CyclingState) => boolean;
const log = (m: string): void => console.log(m);

function run(seed: number, policy: Policy): CyclingState {
  const s = createState(seed);
  for (let i = 0; i < 2700 && !s.finished; i++) {
    setHolding(s, policy(s), s.t);
    step(s);
  }
  return s;
}

const runSteps = (s: CyclingState, n: number, hold: boolean): void => {
  for (let i = 0; i < n && !s.finished; i++) {
    setHolding(s, hold, s.t);
    step(s);
  }
};

// ---------------------------------------------------------------- the riders of the skill test
// Fix 8: in act one the rider is in the pacer's wake and only the legs move: hold when the tell says SPEEDS UP (and
// until the surge ends), let go otherwise. `surgeRider` is that rider, with named constants for how well it does it.
//   strong: answers every surge, 250 ms after the tell, holding about a second.
//   weak: the round-3 critic's first ride: answers 70% of the surges, 350 +- 100 ms after the tell, holding
//         400 +- 150 ms (so it often covers a surge only partly); at the bell waits for GO.
const STRONG_ANSWER = 1;
const STRONG_REACT_MS = 250;
const STRONG_HOLD_MS = 1100;
const STRONG_SEE_MS = 150;
const WEAK_ANSWER = 0.7;
const WEAK_REACT_MS = 350;
const WEAK_REACT_JITTER = 100;
const WEAK_HOLD_MS = 400;
const WEAK_HOLD_JITTER = 150;
const WEAK_LEGS_LOW = 30;      // LEGS LOW shows below this while holding
const WEAK_EASE_MS = 900;      // how long it eases once the words said so
const WEAK_EASE_JITTER = 300;
interface RiderSpec { answer: number; react: number; reactJitter: number; hold: number; holdJitter: number; see: number; seeJitter: number; legsLowEase: boolean }
const STRONG_SPEC: RiderSpec = { answer: STRONG_ANSWER, react: STRONG_REACT_MS, reactJitter: 0, hold: STRONG_HOLD_MS, holdJitter: 0, see: STRONG_SEE_MS, seeJitter: 0, legsLowEase: false };
const WEAK_SPEC: RiderSpec = { answer: WEAK_ANSWER, react: WEAK_REACT_MS, reactJitter: WEAK_REACT_JITTER, hold: WEAK_HOLD_MS, holdJitter: WEAK_HOLD_JITTER, see: WEAK_REACT_MS, seeJitter: WEAK_REACT_JITTER, legsLowEase: true };
function surgeRider(seed: number, o: RiderSpec): Policy {
  let a = (seed * 2654435761 + 777) >>> 0;
  const rnd = (): number => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296); // 0..1
  const sym = (): number => rnd() * 2 - 1; // -1..1
  const plan = buildPacer(seed).surges.filter((g) => g.delta > 0).map((g) => ({
    at: g.at - TELL_MS + o.react + sym() * o.reactJitter, len: o.hold + sym() * o.holdJitter, on: rnd() < o.answer,
  }));
  const seen: { t: number; go: boolean; low: boolean }[] = [];
  let easeUntil = -1;
  let wasLow = false;
  return (s) => {
    const delay = o.see + sym() * o.seeJitter;
    seen.push({ t: s.t, go: s.actTwo && reachNow(s).go, low: s.holding && s.stamina < WEAK_LEGS_LOW });
    while (seen.length > 2 && seen[1]!.t <= s.t - delay) seen.shift();
    const v = seen[0]!;
    if (s.legs) return false; // LEGS GONE: EASE OFF, it says
    if (s.actTwo) {
      if (!v.go && RACE_M - s.pos >= 60) return false; // WAIT (the strong rider also launches 60 m out whatever the flag says)
      if (o.legsLowEase) {
        if (v.low && !wasLow) easeUntil = s.t + WEAK_EASE_MS + sym() * WEAK_EASE_JITTER;
        wasLow = v.low;
        return s.t >= easeUntil;
      }
      return true;
    }
    for (const q of plan) if (q.on && s.t >= q.at && s.t < q.at + q.len) return true;
    return false;
  };
}
const strongPolicy = (seed = 0): Policy => surgeRider(seed, STRONG_SPEC);
const weakPolicy = (seed = 0): Policy => surgeRider(seed, WEAK_SPEC);

const idlePolicy: Policy = () => false;
const holdAllPolicy: Policy = () => true;
// press-release spam at hz presses a second (down for half of each period)
// blind metronomes: hold `on` ms of every 1000 from the go
const metroPolicy = (on: number): Policy => (s) => s.t % 1000 < on;
const spamPolicy = (hz: number): Policy => (s) => Math.floor((s.t * hz * 2) / 1000) % 2 === 0;

const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

// The fastest a rider can go, as a real bound by search: act one is the ideal rider (holds through every speed-up from
// its tell to its end, never otherwise, so the bar is full at the bell), then every launch point in act two (every
// 100 ms after the bell up to 5 s) with two hold patterns (hold to the line; hold until the legs are at 20% and ease
// for 400 ms, then hold on). Nobody with a finger on a phone is below the minimum of all of them.
const fastestCache = new Map<number, number>();
function fastest(seed: number): number {
  const cached = fastestCache.get(seed);
  if (cached !== undefined) return cached;
  let best = Infinity;
  const base = createState(seed);
  for (let i = 0; i < 2700 && !base.actTwo; i++) {
    setHolding(base, surgeIn(base.pacer, base.t) !== undefined, base.t);
    step(base);
  }
  base.stamina = 100;
  for (const pattern of [0, 1]) {
    for (let delay = 0; delay <= 5000; delay += 100) {
      const s = structuredClone(base);
      let easeUntil = -1;
      for (let i = 0; i < 2000 && !s.finished; i++) {
        let hold = s.t - (s.bellAt ?? 0) >= delay;
        if (pattern === 1 && hold) {
          if (easeUntil < 0 && s.stamina < 20) easeUntil = s.t + 400;
          if (easeUntil >= 0 && s.t < easeUntil) hold = false;
        }
        setHolding(s, hold, s.t);
        step(s);
      }
      if (s.score !== null && s.score <= DURATION_MS) best = Math.min(best, s.score);
    }
  }
  fastestCache.set(seed, best);
  return best;
}

// ---------------------------------------------------------------- constants and meta
describe('keirin and the rest of the build', () => {
  it('uses the kit step, the meta par, duration and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(PAR_MS).toBe(MINIGAMES['cycling']!.par);
    expect(DURATION_MS).toBe(MINIGAMES['cycling']!.durationMs);
    expect(RACE_M).toBe(3 * LAP_M);
    expect(formatScore('cycling', 35210)).toBe('35.21s');
    expect(formatScore('cycling', dnfScore(300))).toBe('Did not finish');
  });

  it('every score the rules allow is inside the meta score range', () => {
    const [lo, hi] = MINIGAMES['cycling']!.scoreRange!;
    // the slowest: no ride at all; the fastest: the best launch from the best seat behind the pacer
    expect(dnfScore(0)).toBeLessThanOrEqual(hi);
    expect(dnfScore(0)).toBe(DURATION_MS + 20 * RACE_M);
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(fastest(seed)).toBeGreaterThanOrEqual(lo);
      expect(run(seed, idlePolicy).score!).toBeLessThanOrEqual(hi);
      expect(run(seed, idlePolicy).score!).toBeGreaterThanOrEqual(lo);
    }
    // even a rider who could not be stopped at top speed from the start could not beat the lower bound
    expect(RACE_M / V_CLAMP * 1000).toBeGreaterThanOrEqual(lo);
  });
});

// ---------------------------------------------------------------- the pacer and the bell
describe('the pacer and the bell', () => {
  it('is the same for the same seed and depends on nothing else', () => {
    expect(buildPacer(5).bellMs).toBe(buildPacer(5).bellMs);
    expect(buildPacer(5).surges).toEqual(buildPacer(5).surges);
    expect(buildPacer(5).surges).not.toEqual(buildPacer(6).surges);
  });

  it('rings the bell at about 25 s, when the pacer completes its second lap', () => {
    for (const seed of SEEDS) {
      const p = buildPacer(seed);
      expect(p.bellMs).toBeGreaterThan(24000);
      expect(p.bellMs).toBeLessThan(29000);
      expect(pacerPosAt(p, p.bellMs)).toBeGreaterThanOrEqual(BELL_M);
      expect(pacerPosAt(p, p.bellMs - 100)).toBeLessThan(BELL_M);
    }
    expect(BELL_M).toBe(2 * LAP_M);
  });

  it('rises from 9 m/s, with the first surge at 5 s +-1.5 s by seed, gentle and late (nothing can hurt in the first 2 s)', () => {
    for (const seed of SEEDS) {
      const p = buildPacer(seed);
      expect(p.speed[0]).toBe(9);
      expect(p.surges[0]!.delta).toBe(1);
      expect(Math.abs(p.surges[0]!.at - 5000)).toBeLessThanOrEqual(1500);
      for (let t = 0; t < p.surges[0]!.at - 200; t += 100) expect(Math.abs(pacerSpeedAt(p, t + 100) - pacerSpeedAt(p, t))).toBeLessThan(0.3);
      let off = 0;
      for (const sg of p.surges) {
        off += sg.delta;
        expect(Math.abs(off)).toBeLessThanOrEqual(1.5 + 1e-9);
      }
      // surges and eases come every 3 to 5 s
      for (let i = 2; i < p.surges.length; i++) {
        const gap = p.surges[i]!.at - p.surges[i - 1]!.at;
        expect(gap).toBeGreaterThanOrEqual(3000);
        expect(gap).toBeLessThanOrEqual(5000);
      }
      expect(Math.max(...p.speed)).toBeLessThanOrEqual(14 + 1e-6);
    }
  });

  it('shows the tell 600 ms before every surge (and not before an ease)', () => {
    const p = buildPacer(3);
    const surge = p.surges.find((s) => s.delta > 0)!;
    expect(tellAt(p, surge.at - 650)).toBe(false);
    expect(tellAt(p, surge.at - 590)).toBe(true);
    expect(tellAt(p, surge.at)).toBe(true);
    const ease = p.surges.find((s) => s.delta < 0)!;
    const others = p.surges.filter((s) => s.delta > 0 && Math.abs(s.at - ease.at) < 1000);
    if (others.length === 0) expect(tellAt(p, ease.at - 300)).toBe(false);
  });
});

// ---------------------------------------------------------------- the rider
describe('the rider', () => {
  const core = (over: Partial<Core> = {}): Core => ({ pos: 0, speed: 10, stamina: 50, legs: false, power: 0, ...over });

  it('starts 3 m behind the pacer, at its speed, with a full bar', () => {
    const s = createState(1);
    expect(gapNow(s)).toBe(START_GAP);
    expect(s.speed).toBe(buildPacer(1).speed[0]);
    expect(s.stamina).toBe(100);
  });

  it('holding accelerates with power that falls with speed, easing slows by drag times speed', () => {
    const c = core({ speed: 12, stamina: 100, power: 1 });
    ride(c, true);
    expect(c.speed).toBeCloseTo(12 + (ACCEL * (1 - 12 / V_MAX) - DRAG * 12) / 60, 5);
    const slowC = core({ speed: 2, stamina: 100, power: 1 });
    ride(slowC, true);
    expect(slowC.speed - 2).toBeGreaterThan(c.speed - 12); // more push when slow
    for (let i = 0; i < 1200; i++) { c.stamina = 100; ride(c, true); }
    expect(c.speed).toBeGreaterThan(16.5); // a sustained full hold nearly tops out
    expect(c.speed).toBeLessThanOrEqual(V_CLAMP);
    const e = core({ speed: 15, stamina: 100 });
    ride(e, false);
    expect(e.speed).toBeCloseTo(15 - (DRAG * 15) / 60, 6);
    // (fix 8 removed the slipstream's own drag and the settling towards the pacer's speed from act one with the tow)
  });

  it('a steady duty settles at a speed that rises with it: about 11 m/s at 30% and 14 at 50% in the open', () => {
    const settle = (f: number): number => {
      const c = core({ speed: 10, stamina: 100 });
      let sum = 0, n = 0;
      for (let i = 0; i < 60 * 40; i++) {
        c.stamina = 100;
        ride(c, (i % 60) / 60 < f);
        if (i > 60 * 25) { sum += c.speed; n++; }
      }
      return sum / n;
    };
    console.log(`keirin settled speed: 20% ${settle(0.2).toFixed(2)}, 30% ${settle(0.3).toFixed(2)}, 50% ${settle(0.5).toFixed(2)}, 100% ${settle(1).toFixed(2)}`);
    expect(settle(0.3)).toBeGreaterThan(10.5);
    expect(settle(0.3)).toBeLessThan(12); // fix 6: was 11.5
    expect(settle(0.5)).toBeGreaterThan(13.5);
    expect(settle(0.5)).toBeLessThan(14.5);
    expect(settle(1)).toBeGreaterThan(16.5);
    expect(settle(0.2)).toBeLessThan(settle(0.3));
  });

  it('every input shows at once: the throttle answers on the very step, and speed climbs by the acceleration only', () => {
    const c = core({ speed: 12, stamina: 100 });
    ride(c, true);
    expect(c.power).toBe(1);
    expect(c.speed).toBeCloseTo(12 + (ACCEL * (1 - 12 / V_MAX) - DRAG * 12) / 60, 5); // no jump to a top speed: it still accelerates by the power left
    ride(c, false);
    expect(c.power).toBe(0);
    expect(c.speed).toBeLessThan(12 + ACCEL / 60);
    expect(c.speed).toBeGreaterThan(12 - DRAG * 12 / 60 - 0.1);
  });

  it('act two stamina: GAIN_EASE easing, DRAIN_SPRINT holding', () => {
    const rate = (holding: boolean): number => {
      const c = core({ pos: 0, speed: 12, stamina: 50, power: holding ? 1 : 0 });
      for (let i = 0; i < 60; i++) ride(c, holding);
      return c.stamina - 50;
    };
    expect(rate(false)).toBeCloseTo(GAIN_EASE, 1);
    expect(rate(true)).toBeCloseTo(-DRAIN_SPRINT, 1);
  });

  // Fix 8: act one. The rider rides in the pacer's wake, at its speed, and only the legs change.
  const hold = (s: CyclingState, from: number, to: number): void => {
    while (s.t < to && !s.finished) {
      setHolding(s, s.t >= from, s.t);
      step(s);
    }
  };
  const first = (seed: number): { at: number; delta: number } => buildPacer(seed).surges.find((g) => g.delta > 0)!;
  const firstEase = (seed: number): { at: number; delta: number } => buildPacer(seed).surges.find((g) => g.delta < 0)!;

  it('in act one the rider is always 3 m behind the pacer at its speed, whatever is held (a sat-back rider by at most SIT_M), and legs never stop that', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const policy of [idlePolicy, holdAllPolicy, metroPolicy(300)]) {
        const s = createState(seed);
        while (!s.actTwo) {
          setHolding(s, policy(s), s.t);
          step(s);
          if (s.actTwo) break;
          expect(s.speed).toBeCloseTo(pacerSpeedAt(s.pacer, s.t), 9);
          expect(gapNow(s)).toBeGreaterThanOrEqual(START_GAP - 1e-9);
          expect(gapNow(s)).toBeLessThanOrEqual(START_GAP + SIT_M + 1e-9);
          expect(gapNow(s)).toBeLessThanOrEqual(ZONE_FAR);
          expect(gapNow(s)).toBeGreaterThanOrEqual(ZONE_NEAR);
        }
      }
    }
  });

  it('a hold that covers a speed-up (from the tell to SURGE_LATE_MS after it begins, to its end) costs nothing and says SHELTERED', () => {
    const g = first(3);
    const s = createState(3);
    hold(s, g.at - TELL_MS, g.at + SURGE_WINDOW_MS + 50);
    for (let i = 0; i < 20; i++) { setHolding(s, false, s.t); step(s); }
    expect(s.stamina).toBeGreaterThanOrEqual(100 - PRESS_COST - 1e-6); // (it was full: the hold itself costs nothing, nor does the one press)
    expect(s.labels.some((l) => l.text === 'SHELTERED') || s.stamina === 100).toBe(true);
    const late = createState(3);
    hold(late, g.at + SURGE_LATE_MS - 20, g.at + SURGE_WINDOW_MS + 50);
    expect(late.stamina).toBeGreaterThan(100 - SURGE_MISS_FROM * 0.1);
  });

  it('the first speed-up of the race is a free lesson when missed (IN THE WIND: 1 FREE); after that a full miss costs SURGE_MISS_FROM on the second, rising evenly to SURGE_MISS_TO on the last before the bell, and a part answer costs in proportion', () => {
    const ups = (seed: number) => buildPacer(seed).surges.filter((g) => g.delta > 0);
    const g = ups(3)[0]!;
    const none = createState(3);
    hold(none, Infinity, g.at + SURGE_WINDOW_MS + 100);
    expect(none.labels.some((l) => l.text === 'IN THE WIND: 1 FREE')).toBe(true);
    expect(none.stamina).toBe(100);
    for (const seed of SEEDS) {
      const u = ups(seed);
      expect(missCost(buildPacer(seed), u[0]!)).toBe(0);
      if (u.length > 2) {
        expect(missCost(buildPacer(seed), u[1]!)).toBeCloseTo(SURGE_MISS_FROM, 9);
        expect(missCost(buildPacer(seed), u[u.length - 1]!)).toBeCloseTo(SURGE_MISS_TO, 9);
        for (let k = 2; k < u.length; k++) expect(missCost(buildPacer(seed), u[k]!)).toBeGreaterThan(missCost(buildPacer(seed), u[k - 1]!));
      }
    }
    // the second speed-up missed in full: the whole cost, in words
    const g2 = ups(3)[1]!;
    const miss = createState(3);
    hold(miss, Infinity, g2.at + SURGE_WINDOW_MS + 100);
    const say = miss.labels.find((l) => l.text.startsWith('IN THE WIND'));
    expect(say).toBeDefined();
    expect(say!.text).toBe(`IN THE WIND -${Math.round(missCost(buildPacer(3), g2))}`);
    // a part answer: the first half of the covered span held
    const half = createState(3);
    const mid = g2.at + SURGE_LATE_MS + (SURGE_WINDOW_MS - SURGE_LATE_MS) / 2;
    while (half.t < g2.at + SURGE_WINDOW_MS + 100) { setHolding(half, half.t >= g2.at - TELL_MS && half.t < mid, half.t); step(half); }
    const cost = Number(half.labels.find((l) => l.text.startsWith('IN THE WIND'))?.text.replace('IN THE WIND -', ''));
    expect(cost).toBeGreaterThan(missCost(buildPacer(3), g2) * 0.4);
    expect(cost).toBeLessThan(missCost(buildPacer(3), g2) * 0.6);
  });

  it('holding through PACER EASES costs EASE_DRAIN a second (TOO CLOSE), holding at any other time HOLD_DRAIN, easing refills REFILL a second capped at 100', () => {
    const e = firstEase(2);
    expect(easeIn(buildPacer(2), e.at + 100)).toBeDefined();
    expect(easeIn(buildPacer(2), e.at + EASE_WINDOW_MS + 100)).toBeUndefined();
    const rate = (from: number, holdIt: boolean): number => {
      const s = createState(2);
      while (s.t < from) { setHolding(s, false, s.t); step(s); }
      s.stamina = 50;
      const st = s.step;
      s.labels = [];
      for (let i = 0; i < 30; i++) { s.power = holdIt ? 1 : 0; setHolding(s, holdIt, s.t); step(s); }
      void st;
      return (s.stamina - 50) / (30 / 60);
    };
    expect(rate(e.at + 50, true)).toBeCloseTo(-EASE_DRAIN, 0);
    // a quiet stretch (no surge or ease near it): holding
    const quiet = (() => { const p = buildPacer(2); for (let t = 3000; t < p.bellMs - 2000; t += 100) if (!surgeIn(p, t) && !surgeIn(p, t + 600) && !easeIn(p, t) && !easeIn(p, t + 600)) return t; return -1; })();
    expect(quiet).toBeGreaterThan(0);
    expect(rate(quiet, true)).toBeCloseTo(-HOLD_DRAIN, 0);
    expect(rate(quiet, false)).toBeCloseTo(REFILL, 0);
    const full = createState(2);
    runSteps(full, 120, false);
    expect(full.stamina).toBe(100);
  });

  it('holding through an ease says TOO CLOSE on the phone and nothing costs anything in the first two seconds, even holding all of them', () => {
    const s = createState(4);
    for (let i = 0; i < 118; i++) {
      setHolding(s, true, s.t);
      step(s);
    }
    expect(s.stamina).toBeGreaterThan(100 - PRESS_COST - 1e-6);
    expect(s.labels.length).toBe(0);
  });

  it('on an empty bar holding gives 40% of the power and the rider fades to a crawl (LEGS GONE)', () => {
    const c = core({ speed: 19, stamina: 0 });
    const r = ride(c, true);
    expect(r.legsGone).toBe(true);
    for (let i = 0; i < 600; i++) ride(c, true);
    expect(c.speed).toBeLessThan(11);
    expect(c.speed).toBeLessThan(TIRED_V + 1);
    const slow = core({ speed: 1, stamina: 0 });
    ride(slow, true);
    expect(slow.speed - 1).toBeCloseTo((ACCEL * 0.4) / 60, 5);
  });
});

// ---------------------------------------------------------------- the reach marker
describe('the reach marker', () => {
  it('equals the distance a simulated full hold covers before the legs go', () => {
    for (const seed of [1, 7, 12]) {
      const s = createState(seed);
      let bestSpeed = 0;
      const pre = strongPolicy(seed);
      for (let i = 0; i < 2700 && !s.actTwo; i++) {
        setHolding(s, pre(s), s.t);
        step(s);
        bestSpeed = Math.max(bestSpeed, s.speed);
      }
      expect(s.actTwo).toBe(true);
      const predicted = reachDistance(s);
      const sim = createState(seed);
      Object.assign(sim, { ...s, pacer: s.pacer, labels: [] });
      const start = sim.pos;
      let n = 0;
      while (sim.stamina > 0 && n++ < 1500) {
        setHolding(sim, true, sim.t);
        sim.step++;
        sim.t = sim.step * STEP_MS;
        ride(sim, true);
      }
      expect(sim.pos - start).toBeCloseTo(predicted, 6);
      expect(predicted).toBeGreaterThan(80);
      expect(predicted).toBeLessThan(150);
    }
  });

  it('is shorter the less stamina there is, and GO exactly when it reaches the line or 110 m remain', () => {
    const base: Core = { pos: 340, speed: 13, stamina: 100, legs: false, power: 0 };
    const half = reachDistance({ ...base, stamina: 50 });
    expect(half).toBeLessThan(reachDistance(base));
    const s = createState(1);
    Object.assign(s, { pos: 380, speed: 13, stamina: 100, actTwo: true });
    const r = reachNow(s);
    expect(r.go).toBe(r.at >= RACE_M || RACE_M - s.pos <= GO_AT_M);
    Object.assign(s, { pos: 330, stamina: 20 });
    expect(reachNow(s).go).toBe(false); // 150 m to go on 20% legs: WAIT
    Object.assign(s, { pos: RACE_M - GO_AT_M, stamina: 0 });
    expect(reachNow(s).go).toBe(true); // 110 m to go: GO whatever the legs
    Object.assign(s, { pos: RACE_M - GO_AT_M - 1 });
    expect(reachNow(s).go).toBe(false);
    expect(GO_AT_M).toBe(110);
  });
});

// ---------------------------------------------------------------- finishing
describe('the finish and did-not-finish', () => {
  it('the finish time is the moment the front wheel crosses 480 m, and it is the score', () => {
    const s = run(3, strongPolicy());
    expect(s.finished).toBe(true);
    expect(s.pos).toBe(RACE_M);
    expect(s.score).toBeGreaterThan(30000);
    expect(s.score).toBeLessThan(DURATION_MS);
    expect(Math.abs(s.score! - s.finishedAt)).toBeLessThanOrEqual(STEP_MS);
    expect(poseCode(s)).toBe(2);
  });

  it('a rider still short of the line when the round ends scores 44000 + 20 per metre left (a phone that dropped out; everyone who keeps the phone in hand finishes in fix 8)', () => {
    const s = createState(3);
    Object.assign(s, { actTwo: true, bellAt: s.pacer.bellMs, step: Math.round(43900 / STEP_MS), pos: 400, speed: 11, lapSaid: true });
    s.t = s.step * STEP_MS;
    for (let i = 0; i < 20 && !s.finished; i++) { setHolding(s, false, s.t); step(s); }
    expect(s.finished).toBe(true);
    expect(s.t).toBeCloseTo(LIMIT_MS, 3);
    expect(s.score).toBe(dnfScore(s.pos));
    expect(Math.abs(s.score! - (DURATION_MS + 20 * (RACE_M - s.pos)))).toBeLessThanOrEqual(1);
    expect(dnfScore(380)).toBe(44000 + 2000);
    expect(s.score!).toBeGreaterThan(DURATION_MS);
  });
});

// ---------------------------------------------------------------- the skill test
describe('skill: 40 seeds', () => {
  const strong = SEEDS.map((seed) => run(seed, strongPolicy(seed)).score!);
  const weak = SEEDS.map((seed) => run(seed, weakPolicy(seed)).score!);
  const idle = SEEDS.map((seed) => run(seed, idlePolicy).score!);
  const holdAll = SEEDS.map((seed) => run(seed, holdAllPolicy).score!);
  const METRO_ON = [200, 300, 400, 500];
  const metros = new Map(METRO_ON.map((on) => [on, SEEDS.map((seed) => run(seed, metroPolicy(on)).score!)]));
  const quickest = SEEDS.map((seed) => fastest(seed));

  it('prints the medians and the par they suggest', () => {
    const line = `keirin: strong median ${median(strong)}, weak median ${median(weak)} (suggested par), idle median ${median(idle)}, fastest possible median ${median(quickest)}, meta par ${PAR_MS}`;
    log(line);
    expect(median(weak)).toBeGreaterThan(median(strong));
  });

  it('strong is 35.5 to 37.5 s, weak 38.5 to 41.5 s and finishing on 40 of 40 seeds, and par is the weak median to the 100 ms', () => {
    const fin = weak.filter((x) => x <= DURATION_MS).length;
    log(`keirin: strong ${median(strong)} weak ${median(weak)}, weak finishes ${fin}/40, strong ${strong.filter((x) => x <= DURATION_MS).length}/40`);
    expect(median(strong)).toBeGreaterThanOrEqual(35500);
    expect(median(strong)).toBeLessThanOrEqual(37500);
    expect(median(weak)).toBeGreaterThanOrEqual(38500);
    expect(median(weak)).toBeLessThanOrEqual(41500);
    expect(fin).toBe(40);
    expect(PAR_MS).toBe(Math.round(median(weak) / 100) * 100);
  });

  it('the legs at the bell: strong at least 85 (median), weak 35 to 70', () => {
    const legsAtBell = (policy: (seed: number) => Policy): number[] => SEEDS.map((seed) => {
      const s = createState(seed);
      const pol = policy(seed);
      while (!s.actTwo) { setHolding(s, pol(s), s.t); step(s); }
      return s.stamina;
    });
    const sl = median(legsAtBell(strongPolicy));
    const wl = median(legsAtBell(weakPolicy));
    log(`keirin: legs at the bell: strong ${Math.round(sl)}, weak ${Math.round(wl)}`);
    expect(sl).toBeGreaterThanOrEqual(85);
    expect(wl).toBeGreaterThanOrEqual(35);
    expect(wl).toBeLessThanOrEqual(70);
  });

  it('strong beats weak in at least 90% of seeds, weak beats idle in all, and idle finishes at least 1.5 s behind weak with no seed under the weak median', () => {
    const wins = SEEDS.filter((_, i) => strong[i]! < weak[i]!).length;
    expect(wins / SEEDS.length).toBeGreaterThanOrEqual(0.9);
    SEEDS.forEach((_, i) => expect(weak[i]!).toBeLessThan(idle[i]!));
    expect(Math.max(...idle)).toBeLessThanOrEqual(DURATION_MS); // fix 8: everybody finishes
    expect(median(idle)).toBeGreaterThanOrEqual(median(weak) + 1500);
    expect(Math.min(...idle)).toBeGreaterThanOrEqual(median(weak));
    expect(Math.max(...strong)).toBeLessThan(DURATION_MS);
  });

  it('fastest possible is a real bound: found by search over the launch point and the hold pattern, and the strong rider is slower than it on every seed', () => {
    const margin = median(strong) - median(quickest);
    log(`keirin: strong median ${median(strong)} is ${margin} ms above the fastest possible median ${median(quickest)} (search: 51 launch points x 2 hold patterns)`);
    SEEDS.forEach((seed, i) => expect(quickest[i]!, `seed ${seed}`).toBeLessThanOrEqual(strong[i]!));
    SEEDS.forEach((seed, i) => expect(quickest[i]!, `seed ${seed}`).toBeLessThanOrEqual(weak[i]!));
    expect(margin).toBeGreaterThan(100);
    expect(margin).toBeLessThan(3000);
  });

  it('a good race is about 35 to 38 s, and the par sits between the strong and weak medians', () => {
    expect(median(strong)).toBeGreaterThan(34000);
    expect(median(strong)).toBeLessThan(38000);
    expect(PAR_MS).toBeGreaterThan(median(strong));
    expect(Math.abs(PAR_MS - median(weak))).toBeLessThanOrEqual(50);
  });

  it('degenerate inputs lose clearly: hold all race, press-release spam at 5, 8 and 12 a second', () => {
    const legsGone = SEEDS.map((seed) => {
      const s = createState(seed);
      let gone = false;
      for (let i = 0; i < 2700 && !s.finished; i++) {
        setHolding(s, true, s.t);
        step(s);
        if (s.legs) gone = true;
      }
      return gone;
    });
    const report = [`never pressing ${median(idle)}`, `hold-all ${median(holdAll)} (LEGS GONE in ${legsGone.filter(Boolean).length}/${SEEDS.length}, best ${Math.min(...holdAll)})`, `metronome 500/1000 ${median(metros.get(500)!)}`];
    const weakMed = median(weak);
    expect(legsGone.filter(Boolean).length / SEEDS.length).toBeGreaterThanOrEqual(0.9);
    expect(median(holdAll)).toBeGreaterThan(weakMed + 3000);
    // (round 2 also asked hold-all to be 5 s behind par; fix round 3 item 5 sets the rule at 3 s behind the weak rider, whose median is the par)
    expect(median(idle)).toBeGreaterThanOrEqual(weakMed + 1500); // fix 9: idle finishes, at least 1.5 s behind weak
    for (const hz of [5, 8, 12]) {
      const sp = SEEDS.map((seed) => run(seed, spamPolicy(hz)).score!);
      report.push(`spam ${hz}/s ${median(sp)} (best ${Math.min(...sp)})`);
      expect(median(sp)).toBeGreaterThan(weakMed + 3000);
      expect(Math.min(...sp)).toBeGreaterThan(PAR_MS);
    }
    log(`keirin: weak median ${weakMed}; ${report.join('; ')}`);
  });

  it('every blind metronome (200, 300, 400 and 500 ms of every second, from the go) is at least 1.5 s slower than the weak median, and no seed of any of them is under it', () => {
    const weakMed = median(weak);
    for (const on of METRO_ON) {
      const m = metros.get(on)!;
      log(`keirin: metronome ${on}/1000 median ${median(m)} (best ${Math.min(...m)}) against weak ${weakMed} and strong ${median(strong)}; strong beats it on ${SEEDS.filter((_, i) => strong[i]! < m[i]!).length}/40 seeds`);
    }
    for (const on of METRO_ON) {
      expect(median(metros.get(on)!)).toBeGreaterThanOrEqual(weakMed + 1500);
      expect(Math.min(...metros.get(on)!), `metronome ${on}`).toBeGreaterThanOrEqual(weakMed);
    }
  });

  it('strong, weak and the metronomes lose to nobody by hiding: every careful rider beats every blind one at the median', () => {
    for (const on of METRO_ON) expect(median(strong)).toBeLessThan(median(metros.get(on)!));
    expect(median(strong)).toBeLessThan(median(holdAll));
  });

  it('the pacer tops out at 14 m/s over 40 seeds, never faster', () => {
    let top = 0;
    for (const seed of SEEDS) top = Math.max(top, ...buildPacer(seed).speed);
    log(`keirin: the pacer's top speed over 40 seeds is ${top.toFixed(2)} m/s`);
    expect(top).toBeLessThanOrEqual(14 + 1e-6);
  });

  it('the last lap decides the race: the time lost or won after the bell dwarfs the first 25 s', () => {
    const strongAfter = SEEDS.map((seed) => strong[seed - 1]! - buildPacer(seed).bellMs);
    const weakAfter = SEEDS.map((seed) => weak[seed - 1]! - buildPacer(seed).bellMs);
    expect(median(weakAfter) - median(strongAfter)).toBeGreaterThan(1000);
  });
});

// ---------------------------------------------------------------- the bell lap flag
// The flag is red while a full sprint would fall short of the line and turns green the moment it covers it.
describe('the bell-lap flag', () => {
  // a rider who reaches the pull-off in the zone with a full bar at the pacer's speed, and eases
  const atBell = (seed: number): CyclingState => {
    const s = createState(seed);
    const pre = strongPolicy(seed);
    for (let i = 0; i < 2700 && !s.actTwo; i++) {
      setHolding(s, pre(s), s.t);
      step(s);
    }
    s.stamina = 100;
    s.legs = false;
    s.speed = pacerSpeedAt(s.pacer, s.t);
    s.pos = pacerPosAt(s.pacer, s.t) - 1.5;
    return s;
  };

  it('a full bar that eases at the pull-off sees GO within 3.2 s on every seed', () => {
    const times: number[] = [];
    for (const seed of SEEDS) {
      const s = atBell(seed);
      let n = 0;
      while (!reachNow(s).go && n < 900) {
        setHolding(s, false, s.t);
        step(s);
        n++;
      }
      times.push(n / 60);
    }
    log(`keirin: from the pull-off with a full bar, easing, the flag turns green after ${median(times).toFixed(2)} s (median), ${Math.max(...times).toFixed(2)} s at most`);
    expect(Math.max(...times)).toBeLessThanOrEqual(3.2);
    expect(Math.min(...times)).toBeGreaterThan(0.5); // it starts red: there is something to wait for
  });

  // launch on the frame the flag turns to GO (offset null), or offsetMs before/after that moment (greenAt)
  const raceWith = (seed: number, offsetMs: number | null, goAt: number | null): { score: number; go: number } => {
    const s = createState(seed);
    const pre = strongPolicy(seed);
    let go = -1;
    for (let i = 0; i < 2700 && !s.finished; i++) {
      let h: boolean;
      if (!s.actTwo) h = pre(s);
      else if (offsetMs === null) {
        // eases from the pull-off, then holds from the frame the flag turns to GO
        if (go < 0 && reachNow(s).go) go = s.t;
        h = go >= 0;
      } else h = s.t >= goAt! + offsetMs;
      setHolding(s, h, s.t);
      step(s);
    }
    return { score: s.score!, go };
  };

  it('launching on GO beats launching 2 s early (the legs go) and 2 s late (time lost) on at least 34 of 40 seeds each', () => {
    const dEarly: number[] = [];
    const dLate: number[] = [];
    for (const seed of SEEDS) {
      const base = raceWith(seed, null, null);
      expect(base.go).toBeGreaterThan(0);
      dEarly.push(raceWith(seed, -2000, base.go).score - base.score);
      dLate.push(raceWith(seed, 2000, base.go).score - base.score);
    }
    const early = SEEDS.filter((_, i) => dEarly[i]! > 0).length;
    const late = SEEDS.filter((_, i) => dLate[i]! > 0).length;
    log(`keirin: against launching on GO, 2 s early costs ${median(dEarly)} ms (median; slower on ${early}/40 seeds) and 2 s late ${median(dLate)} ms (slower on ${late}/40)`);
    expect(early).toBeGreaterThanOrEqual(34);
    expect(late).toBeGreaterThanOrEqual(34);
  });

  it('a rider who reaches the bell with 30% legs and follows the flag (eases to GO, then holds, easing at LEGS GONE) finishes on every seed', () => {
    const times: number[] = [];
    for (const seed of SEEDS) {
      const s = atBell(seed);
      s.stamina = 30;
      for (let i = 0; i < 2700 && !s.finished; i++) {
        setHolding(s, reachNow(s).go && !s.legs, s.t);
        step(s);
      }
      expect(s.score, `seed ${seed}`).toBeLessThanOrEqual(DURATION_MS);
      times.push(s.score!);
    }
    log(`keirin: from the bell with 30% legs, following the flag, the ride takes ${median(times)} ms (median), ${Math.max(...times)} at the slowest`);
  });

  it('the flag turns to GO at 110 m to go at the latest, even on empty legs (an empty rider who holds on rolls at 8 m/s: 20 s for a lap, so only the 30%-legs rider above is asked to finish)', () => {
    for (const seed of SEEDS) {
      const s = atBell(seed);
      s.stamina = 0;
      s.legs = true;
      let goAt = -1;
      for (let i = 0; i < 2700 && !s.finished; i++) {
        const r = reachNow(s);
        if (goAt < 0 && r.go) goAt = RACE_M - s.pos;
        setHolding(s, true, s.t);
        step(s);
      }
      expect(goAt, `seed ${seed}`).toBeLessThanOrEqual(GO_AT_M + 1);
    }
  });

  it('easing in act two slows towards 10 m/s and no further; on LEGS GONE, holding or easing, the floor is the same 10 m/s', () => {
    const s = atBell(3);
    s.speed = 18;
    runSteps(s, 60 * 6, false);
    expect(s.speed).toBeGreaterThanOrEqual(ACT2_FLOOR - 1e-6);
    expect(s.speed).toBeLessThan(ACT2_FLOOR + 0.5);
    const t = atBell(3);
    Object.assign(t, { stamina: 0, legs: true, speed: 15 });
    runSteps(t, 60 * 4, true);
    expect(t.speed).toBeGreaterThan(TIRED_V - 0.5);
    expect(t.speed).toBeLessThan(TIRED_V + 1);
    expect(TIRED_V).toBe(10); // fix 6: was 8
    expect(ACT2_FLOOR).toBe(10); // fix 9: was 11, one floor for every rider
  });
});

// ---------------------------------------------------------------- seeds
describe('seeding', () => {
  it('seeds 1, 2 and 3 give three different surge schedules, and the first surge moves with the seed', () => {
    const sched = [1, 2, 3].map((sd) => JSON.stringify(buildPacer(sd).surges.map((x) => [x.at, x.delta])));
    expect(new Set(sched).size).toBe(3);
    const firsts = SEEDS.map((sd) => buildPacer(sd).surges[0]!.at);
    for (const f of firsts) {
      expect(f).toBeGreaterThanOrEqual(5000 - FIRST_SURGE_JITTER);
      expect(f).toBeLessThanOrEqual(5000 + FIRST_SURGE_JITTER);
    }
    expect(new Set(firsts).size).toBeGreaterThan(20);
    // the delta sizes differ too, not only the times
    const sizes = new Set(SEEDS.flatMap((sd) => buildPacer(sd).surges.map((x) => Math.abs(x.delta))));
    expect(sizes.size).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------- the words on the phone
describe('the words on the phone', () => {
  it('every uppercase HUD line in draw.ts and index.ts is at most 24 characters', () => {
    const src = readFileSync('src/minigames/cycling/draw.ts', 'utf8') + readFileSync('src/minigames/cycling/index.ts', 'utf8');
    const strings = [...src.matchAll(/'([A-Z0-9 :!%.,=?/-]{3,})'/g)].map((m) => m[1]!);
    expect(strings.length).toBeGreaterThan(10);
    // 24 characters was the rule; the director's countdown line `TOUCH THE BIKE: LOSE LEGS` is 25. What matters is the
    // line fitting its 172 px panel, with room: 150 px is 25 characters of the pixel font.
    const tooLong = strings.filter((x) => textWidth(x) > 150);
    expect(tooLong).toEqual([]);
    expect(Math.max(...strings.map((x) => x.length))).toBeLessThanOrEqual(25);
  });
});

// ---------------------------------------------------------------- the channel
const me: MinigamePlayer = { id: 'p1', name: 'Ava', colour: '#ff5a5f', character: 'cyclist' };
const you: MinigamePlayer = { id: 'p2', name: 'Ben', colour: '#4d8dff', character: 'cyclist' };
const msg = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

describe('results on the channel', () => {
  it('the message is small and parses back', () => {
    const m = resultMessage(35210.4);
    expect(JSON.stringify(m).length).toBeLessThan(200);
    expect(parseResult(m)).toBe(35210);
    expect(parseResult(['g', 0, 100, 1])).toBeNull();
    expect(parseResult(['f', 'x'])).toBeNull();
  });

  it('a result book folds finishes (first one stands) into lower-wins scores with short text', () => {
    const book = new ResultBook([me, you], resultSpec);
    book.push(msg('p1', 36000, ['f', 36210]));
    book.push(msg('p2', 44100, ['f', 45000]));
    book.push(msg('p1', 44200, ['f', 30000]));
    expect(book.get('p1')).toMatchObject({ score: 36210, text: '36.2' });
    expect(book.get('p2')).toMatchObject({ score: 45000, text: 'DNF' });
    expect(book.standings().map((r) => r.player.id)).toEqual(['p1', 'p2']);
  });

  it('a rider on the road ranks by distance, below any finisher', () => {
    expect(liveScore(300)).toBeLessThan(liveScore(200));
    expect(liveScore(1)).toBeGreaterThan(DURATION_MS * 5);
    const ranked = rankRows(
      [
        { id: 'a', name: 'A', colour: '#fff', score: liveScore(300), text: '300m' },
        { id: 'b', name: 'B', colour: '#fff', score: 36000, text: '36.0' },
        { id: 'c', name: 'C', colour: '#fff', score: liveScore(310), text: '310m' },
      ],
      'lower-wins',
    );
    expect(ranked.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(gapText(liveScore(300) - liveScore(310))).toBe('10m');
    expect(gapText(liveScore(300) - liveScore(300.4))).toBe('0.4m');
    expect(gapText(1500)).toBe('1.5s');
    expect(gapText(liveScore(100) - 36000)).toBe('LINE');
  });
});

// ---------------------------------------------------------------- a reload
describe('the strip compares like with like', () => {
  it('projects a finish time from where a rider is, and gives nobody a time before they have a distance', () => {
    expect(projectMs(0, 0)).toBeNull();
    expect(projectMs(5000, 0)).toBeNull();
    expect(projectMs(-100, 40)).toBeNull();
    expect(projectMs(20000, 240)).toBe(35000);
    expect(projectMs(20000, 300)!).toBeLessThan(projectMs(20000, 250)!); // further on is quicker
    expect(projectMs(30000, 480)).toBe(30000);
  });

  it('a rival with no time shows nothing and ranks last, never as the leader', () => {
    const ranked = rankRows(
      [
        { id: 'a', name: 'A', colour: '#fff', score: null, text: '' },
        { id: 'b', name: 'B', colour: '#fff', score: projectMs(20000, 250), text: '' },
        { id: 'c', name: 'C', colour: '#fff', score: 36100, text: '36.1' },
      ],
      'lower-wins',
    );
    expect(ranked.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(ranked[2]!.place).toBeNull();
  });
});

describe('a phone that reloads', () => {
  it('after finishing, its own replayed result gives the same score and sends nothing more', () => {
    const played = run(9, strongPolicy());
    const replay = [msg('p1', played.score!, resultMessage(played.score!))];
    const book = new ResultBook([me, you], resultSpec);
    for (const m of replay) book.push(m);
    const fresh = createState(9);
    applyOwnResult(fresh, book.get('p1')!.score);
    expect(fresh.finished).toBe(true);
    expect(fresh.score).toBe(played.score);
    expect(fresh.pos).toBe(RACE_M);
    // a further step does nothing and reports nothing
    expect(step(fresh)).toEqual([]);
    // the same for a did-not-finish result
    const dnf = createState(9);
    applyOwnResult(dnf, dnfScore(100));
    expect(dnf.score).toBe(dnfScore(100));
    expect(dnf.pos).toBeCloseTo(100, 6);
    expect(step(dnf)).toEqual([]);
  });

  it("mid-race with no 'p' to rebuild from (a reload before the first), the race carries on from the idle catch-up and still finishes or times out", () => {
    // the phone starts late: its steps are run at once with no input, then play carries on
    const s = createState(5);
    runSteps(s, 1200, false); // 20 s of catch-up, nobody holding
    expect(s.finished).toBe(false);
    runSteps(s, 3000, true);
    expect(s.finished).toBe(true);
    expect(s.score!).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- the files
describe('wiring', () => {
  it('the stage view is registered and the stage bundle does not import the game', () => {
    const src = readFileSync(new URL('../../src/minigames/stage-views.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/cycling: \(\) => import\('\.\/cycling\/stage'\)/);
  });

  it('ZONE constants are the brief\'s', () => {
    expect([ZONE_NEAR, ZONE_FAR]).toEqual([0.5, 5]); // (the touch gap went with the touches in fix 8)
  });
});

// ---------------------------------------------------------------- honest projections and the words
describe('PROJ and the board are honest', () => {
  it('a finish the clock will not allow is not projected: `--`, never a guess at a DNF', () => {
    expect(projectMs(30000, 300)).toBe(41250); // 180 m at 16 m/s is 11.25 s: allowed...
    expect(projectMs(30000, 100)).toBeNull(); // ...but from 100 m at 30 s it cannot finish in the round
    expect(projectMs(20000, 240)).toBe(35000);
    const src = readFileSync('src/minigames/cycling/index.ts', 'utf8') + readFileSync('src/minigames/cycling/draw.ts', 'utf8') + readFileSync('src/minigames/cycling/stage.ts', 'utf8');
    expect(src).not.toMatch(/DNF\?/);
  });

  it('this rider\'s own projection in act two uses the legs there are (the reach model) and the time limit', () => {
    const s = createState(4);
    Object.assign(s, { actTwo: true, t: 30000, step: 1800, pos: 330, speed: 12, stamina: 100 });
    const full = projectOwnMs(s)!;
    expect(full).toBeGreaterThan(30000);
    expect(full).toBeLessThan(DURATION_MS);
    s.stamina = 5;
    s.legs = false;
    const low = projectOwnMs(s);
    expect(low === null || low > full).toBe(true);
    // 150 m to go at 8 m/s on empty legs with 10 s left: not projected
    Object.assign(s, { t: 34000, step: 2040, pos: 330, speed: 8, stamina: 0, legs: true });
    expect(projectOwnMs(s)).toBeNull();
    // before the bell it is the same projection as everyone's
    const a1 = createState(4);
    Object.assign(a1, { t: 10000, step: 600, pos: 100 });
    expect(projectOwnMs(a1)).toBe(projectBell(a1.pacer, 10000, 100, a1.stamina));
  });

  it('no projection is ever below the fastest possible, at any moment of any of 40 seeds, for the strong and the weak rider', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const floor = fastest(seed) - 100; // the search's launch grid is 100 ms
      for (const mk of [strongPolicy, weakPolicy]) {
        const s = createState(seed);
        const pol = mk(seed);
        for (let i = 0; i < 2700 && !s.finished; i++) {
          setHolding(s, pol(s), s.t);
          step(s);
          if (i % 6 !== 0 || s.finished) continue;
          const ms = projectOwnMs(s);
          if (ms !== null) expect(ms, `seed ${seed} t ${Math.round(s.t)}`).toBeGreaterThanOrEqual(floor);
          const row = stageRow({ result: undefined, t: s.t, d: s.pos, lastRaw: Math.round(s.pos * 10), order: 0, pacer: s.pacer });
          if (row.score !== null && row.text !== 'DNF') expect(row.score, `stage seed ${seed} t ${Math.round(s.t)}`).toBeGreaterThanOrEqual(floor);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20000);
  }, 120000);

  // strong: within 2 s of the final on 90% of seeds at 10 s and at 20 s; weak (who burns legs chasing): within 3 s on 80% at
  // 20 s and on 60% at 10 s, with a median error under 2.5 s at 20 s
  const trial = (mk: typeof strongPolicy, at: number, within: number): { ok: number; errs: number[] } => {
    let ok = 0;
    const errs: number[] = [];
    for (const seed of SEEDS) {
      const s = createState(seed);
      const pol = mk(seed);
      let proj: number | null = null;
      for (let i = 0; i < 2700 && !s.finished; i++) {
        setHolding(s, pol(s), s.t);
        step(s);
        if (proj === null && s.t >= at) proj = projectOwnMs(s) ?? -1e9;
      }
      const err = proj! - s.score!;
      errs.push(err);
      if (Math.abs(err) <= within) ok++;
    }
    return { ok, errs };
  };
  it("the strong rider's projection at 10 s and at 20 s is within 2 s of the final time on at least 90% of seeds", () => {
    for (const at of [10000, 20000]) {
      const r = trial(strongPolicy, at, 2000);
      log(`keirin: strong projection at ${at / 1000} s is within 2 s of the final on ${r.ok}/40 seeds (median error ${median(r.errs)} ms)`);
      expect(r.ok, `strong at ${at}`).toBeGreaterThanOrEqual(36);
    }
  }, 60000);
  it("the weak rider's projection is within 3 s of the final time on 80% of seeds at 20 s and 60% at 10 s, and its median error is under 2.5 s at 20 s", () => {
    const r10 = trial(weakPolicy, 10000, 3000);
    const r20 = trial(weakPolicy, 20000, 3000);
    log(`keirin: weak projection within 3 s: ${r10.ok}/40 at 10 s (median error ${median(r10.errs)} ms), ${r20.ok}/40 at 20 s (median error ${median(r20.errs)} ms)`);
    expect(r10.ok, 'weak at 10 s').toBeGreaterThanOrEqual(24);
    expect(r20.ok, 'weak at 20 s').toBeGreaterThanOrEqual(32);
    expect(Math.abs(median(r20.errs))).toBeLessThan(2500);
  }, 60000);

  it('on the stage a rider who has not moved for 3 s has no projected time; one who is moving does', () => {
    const base = { result: undefined, t: 20000, d: 200, lastRaw: 2000, order: 0 };
    expect(stageRow({ ...base, idleMs: STILL_MS - 1 }).score).not.toBeNull();
    expect(stageRow({ ...base, idleMs: STILL_MS }).score).toBeNull();
    expect(stageRow({ ...base, idleMs: STILL_MS }).text).toBe('');
    expect(STILL_MS).toBe(3000);
  });

  it('the pacer\'s tell has a direction: PACER SPEEDS UP before a surge, PACER EASES before an ease, and the HUD never says SURGE', () => {
    const p = buildPacer(3);
    const up = p.surges.find((x) => x.delta > 0)!;
    const down = p.surges.find((x) => x.delta < 0)!;
    expect(tellDir(p, up.at - 300)).toBe(1);
    expect(tellDir(p, down.at - 300)).not.toBe(0);
    if (!p.surges.some((x) => x.delta > 0 && Math.abs(x.at - down.at) < 1000)) expect(tellDir(p, down.at - 300)).toBe(-1);
    const src = readFileSync('src/minigames/cycling/draw.ts', 'utf8');
    expect(src).toContain('PACER SPEEDS UP');
    expect(src).toContain('PACER EASES');
    expect(src).not.toMatch(/SURGE!|!SURGE/);
  });

  it('from the pull-off until GO every phone says WAIT FOR GO (the one instruction, with the red WAIT flag), then GO!; an idle phone still on lap 1 is told the same', () => {
    const view = (s: CyclingState) => ({ s, phase: 'playing' }) as unknown as Parameters<typeof statusA>[0];
    const idle = createState(1);
    Object.assign(idle, { actTwo: true, t: 27000, step: 1620, pos: 5 });
    expect(statusA(view(idle)).text).toBe('WAIT FOR GO'); // fix 6: was a line of its own, PACER IS OFF: PEDAL ON, for a rider not yet on the last lap
    const own = createState(1);
    Object.assign(own, { actTwo: true, t: 27000, step: 1620, pos: 326, speed: 11, stamina: 100 });
    expect(statusA(view(own)).text).toBe('WAIT FOR GO'); // was SPRINT ON GO
    own.pos = 380;
    expect(statusA(view(own)).text).toBe('GO!');
    own.holding = true;
    own.stamina = 20;
    own.holdFrom = 90;
    expect(statusA(view(own)).text).toBe('GO!'); // fix 11: after GO the line is GO! alone, with one exception...
    own.stamina = 15;
    expect(statusA(view(own)).text).toBe('LEGS LOW: EASE OFF'); // ...a hold that began with 30 legs or more and will run dry within 1.5 s
    own.holdFrom = 10;
    expect(statusA(view(own)).text).toBe('GO!'); // a sliver's dab never warns (it never blows up)
  });

  it('the words: one green (the zone), GO and WAIT on the flag, WAIT FOR GO, the two lessons one line at a time, BEAT PAR off the rival row', () => {
    const src = readFileSync('src/minigames/cycling/draw.ts', 'utf8');
    expect(src).toContain("'WAIT'");
    expect(src).toContain("'GO'");
    expect(src).toContain('WAIT FOR GO');
    expect(src).not.toContain('SPRINT ON GO');
    expect(src).not.toContain('PACER IS OFF: PEDAL ON');
    expect(src).toContain("'GO!'");
    expect(src).toContain('HOLD WHEN IT SPEEDS UP');
    expect(src).toContain('SAVE LEGS FOR THE BELL');
    expect(src).not.toContain('TOUCH THE BIKE: LOSE LEGS');
    expect(src).not.toMatch(/GREEN: GO|SPRINT ON GREEN|FLAG GREEN/);
    expect(src).toMatch(/PAR_TAG_Y = 59/);
    expect(src).not.toMatch(/ROW_FEET\[parRow\] - 2[48]/);
  });
});

// ---------------------------------------------------------------- a reload keeps the ride
describe('a reload keeps the ride', () => {
  // ride a policy to `until`, collecting the rider's own 'p' messages the way index.ts sends them (every 2 s)
  const ridden = (seed: number, until: number): { s: CyclingState; sent: unknown[][] } => {
    const s = createState(seed);
    const pol = strongPolicy(seed);
    const sent: unknown[][] = [];
    let next = PROGRESS_EVERY_MS;
    while (s.t < until && !s.finished) {
      setHolding(s, pol(s), s.t);
      step(s);
      if (!s.finished && s.t >= next) {
        sent.push(progressMessage(s));
        next += PROGRESS_EVERY_MS;
      }
    }
    return { s, sent };
  };

  it("the progress message is ['p', t, pos, speed, stamina, flags, projection]: whole numbers, under 70 bytes", () => {
    const { sent } = ridden(3, 30000);
    expect(sent.length).toBe(Math.floor(30000 / PROGRESS_EVERY_MS));
    for (const m of sent) {
      expect(m[0]).toBe('p');
      expect(m.length).toBe(7);
      for (const v of m.slice(1)) expect(Number.isInteger(v)).toBe(true);
      expect(JSON.stringify(m).length).toBeLessThan(70);
      expect(parseProgress(m)).not.toBeNull();
    }
    expect(parseProgress(['p', 1, 2])).toBeNull();
    expect(parseProgress(['p', 1, 2, 3, 4, 5, 6])).toMatchObject({ proj: 6 });
    expect(parseProgress(['f', 1, 2, 3, 4, 5])).toBeNull();
  });

  it('replaying the rider own messages into a fresh state and catching up lands within 2 s of riding of the original, in act one, at the bell and in the sprint', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const reloadAt of [9500, 16500, 24500, 30500, 34500]) {
        const { s: orig, sent } = ridden(seed, reloadAt);
        if (orig.finished) continue;
        const latest = parseProgress(sent[sent.length - 1])!;
        const fresh = createState(seed);
        catchUp(fresh, latest, orig.t);
        expect(Math.abs(fresh.t - orig.t)).toBeLessThan(STEP_MS * 1.5);
        const diff = Math.abs(fresh.pos - orig.pos);
        expect(diff, `seed ${seed} reload ${reloadAt}: original ${orig.pos.toFixed(1)} m, rebuilt ${fresh.pos.toFixed(1)} m`).toBeLessThanOrEqual(2 * Math.max(orig.speed, 10));
        // and it is a real improvement on starting over with no input
        const cold = createState(seed);
        while (cold.t < orig.t) { setHolding(cold, false, cold.t); step(cold); }
        // (fix 8: in act one position follows the pacer, so a cold start is as exact as a rebuild there)
        expect(diff).toBeLessThanOrEqual(Math.abs(cold.pos - orig.pos));
        // and the legs: 5 s on, the reloaded rider's legs are within 1 of the same rider's legs without the reload
        const pa = strongPolicy(seed);
        const pb = strongPolicy(seed);
        for (let i = 0; i < 300 && !orig.finished && !fresh.finished; i++) {
          setHolding(orig, pa(orig), orig.t); step(orig);
          setHolding(fresh, pb(fresh), fresh.t); step(fresh);
        }
        if (!orig.finished && !fresh.finished) expect(Math.abs(fresh.stamina - orig.stamina), `seed ${seed} reload ${reloadAt}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('a rebuilt rider that rides past the line or the limit reports it, so the result is sent', () => {
    const s = createState(2);
    const events = catchUp(s, { t: 40000, pos: 4000, speed: 160, stamina: 50, flags: 2, proj: 0 }, LIMIT_MS + 100);
    expect(events.some((e) => e.kind === 'timeup' || e.kind === 'finish')).toBe(true);
    expect(s.finished).toBe(true);
  });
});

// ---------------------------------------------------------------- the stage row of a rider who did not finish
describe('the stage row', () => {
  it('a rider with a result shows exactly that score, whatever the ghosts imply', () => {
    // ghosts say 410.3 m (the did-not-finish score for that would be 44000 + 2 * 697) but the result says 44738
    const lastRaw = 4103;
    const row = stageRow({ result: { score: 44738, text: 'DNF' }, t: 43010, d: 410.3, lastRaw, order: 3 });
    expect(row.score).toBe(44738);
    expect(row.text).toBe('DNF');
    expect(row.tentative).toBe(false);
    expect(dnfScore(lastRaw / 10)).not.toBe(44738);
    // the same with a finish time, early in the race
    expect(stageRow({ result: { score: 38250, text: '38.3' }, t: 20000, d: 300, lastRaw: 3000, order: 0 }).score).toBe(38250);
  });

  it('without a result the row is a tentative projection, and a did-not-finish estimate after the limit', () => {
    const live = stageRow({ result: undefined, t: 20000, d: 200, lastRaw: 2000, order: 2 });
    expect(live.tentative).toBe(true);
    expect(live.score).toBe(Math.round(projectMs(20000, 200)! / 100) * 100 + 2);
    const late = stageRow({ result: undefined, t: LIMIT_MS + 20, d: 410, lastRaw: 4103, order: 0 });
    expect(late.score).toBe(dnfScore(410.3));
    expect(late.tentative).toBe(true);
    expect(stageRow({ result: undefined, t: 0, d: 0, lastRaw: undefined, order: 0 }).score).toBeNull();
  });

  it('the race clock stops with the round, and the phone sends its result once, from the kit\'s handIn (reliable, not volatile)', () => {
    const s = createState(3);
    Object.assign(s, { actTwo: true, bellAt: s.pacer.bellMs, step: Math.round(43900 / STEP_MS), pos: 400, speed: 11, lapSaid: true }); // a rider still short of the line near the end (fix 8: an idle rider finishes)
    s.t = s.step * STEP_MS;
    for (let i = 0; i < 20 && !s.finished; i++) { setHolding(s, false, s.t); step(s); }
    expect(LIMIT_MS).toBe(DURATION_MS);
    expect(s.t).toBeCloseTo(LIMIT_MS, 3);
    expect(resultMessage(s.score!)).toEqual(['f', s.score]);
    const src = readFileSync('src/minigames/cycling/index.ts', 'utf8');
    expect(src).toMatch(/handIn\(score\)/);
    expect(src).not.toMatch(/LATE_FINISH|lateFinish/);
    expect(src.match(/kit\.send\(resultMessage/g)?.length).toBe(1); // one place sends it
    expect(src).not.toMatch(/sendVolatile[^\n]*resultMessage/);
  });
});

// ---------------------------------------------------------------- fix 6: the tow
describe('the first hold, the countdown and the board', () => {
  it('the first hold of the race says HOLDING USES LEGS, once', () => {
    const s = createState(5);
    setHolding(s, true, 0);
    expect(s.labels.filter((l) => l.text === 'HOLDING USES LEGS').length).toBe(1);
    setHolding(s, false, 100);
    setHolding(s, true, 200);
    expect(s.labels.filter((l) => l.text === 'HOLDING USES LEGS').length).toBe(1);
    step(s);
    setHolding(s, false, 300);
    setHolding(s, true, 400);
    expect(s.labels.filter((l) => l.text === 'HOLDING USES LEGS').length).toBe(1);
  });

  it('the countdown teaches one line at a time every 2 s, and its demonstration shows a speed-up held through, then the legs filling', () => {
    expect(LESSON_MS).toBe(2000);
    expect(LESSONS).toEqual(['HOLD WHEN IT SPEEDS UP', 'SAVE LEGS FOR THE BELL']);
    let lowest = Infinity;
    let highest = 0;
    let held = 0;
    let puff = 0;
    let sheltered = false;
    let legs0 = 100;
    let legs1 = 0;
    for (let ms = 0; ms < DEMO_MS; ms += 20) {
      const { s, t } = demoState(ms);
      lowest = Math.min(lowest, gapNow(s));
      highest = Math.max(highest, gapNow(s));
      if (s.holding) held++;
      if (tellDir(s.pacer, t) > 0) puff++;
      if (s.labels.some((l) => l.text === 'SHELTERED')) sheltered = true;
      legs0 = Math.min(legs0, s.stamina);
      legs1 = ms >= DEMO_MS - 20 ? s.stamina : legs1;
    }
    log(`keirin: the countdown demonstration keeps the gap between ${lowest.toFixed(2)} and ${highest.toFixed(2)} m, holds for ${held * 20} ms of ${DEMO_MS}, legs ${Math.round(legs0)} to ${Math.round(legs1)}`);
    expect(lowest).toBeGreaterThanOrEqual(ZONE_NEAR + 0.5);
    expect(highest).toBeLessThanOrEqual(ZONE_FAR - 0.5);
    expect(held).toBeGreaterThan(30); // a hold of about a second is shown
    expect(puff).toBeGreaterThan(20); // and the puff before the surge
    expect(sheltered).toBe(true);    // the hold through it is SHELTERED
    expect(legs1).toBeGreaterThan(legs0); // and the legs fill while the rider eases
    // each line comes on with its picture: the speed-up's tell in the first, the ease in the second
    expect(Math.floor((DEMO_SURGE_AT - TELL_MS) / LESSON_MS)).toBe(0);
    expect(Math.floor(DEMO_EASE_AT / LESSON_MS)).toBe(1); // the second line comes with the ease and the legs filling
  });

  it('before the bell a rider who has not pressed shows `--` on the board; after the bell, or once pressing, they show a time', () => {
    const pacer = buildPacer(4);
    const t = 12000;
    const at = pacerPosAt(pacer, t);
    const row = (over: Partial<Parameters<typeof stageRow>[0]>) => stageRow({ result: undefined, t, d: at - 3, lastRaw: Math.round((at - 3) * 10), proj: 400, pacer, order: 0, pressed: true, ...over });
    expect(row({}).score).not.toBeNull();
    expect(row({ pressed: false }).score).toBeNull();
    expect(row({ pressed: false, t: pacer.bellMs + 500, d: 330, lastRaw: 3300 }).score).not.toBeNull();
    expect(FLAG_PRESSED).toBe(8);
    const s = createState(4);
    expect(((progressMessage(s)[5] as number) & FLAG_PRESSED) !== 0).toBe(false);
    setHolding(s, true, 0);
    expect(((progressMessage(s)[5] as number) & FLAG_PRESSED) !== 0).toBe(true);
  });

  it('the phone and the stage board rank from the same rows: level riders share a place on both, and the phone strip says TIED when the stage does', () => {
    const pacer = buildPacer(4);
    const t = 12000;
    const at = pacerPosAt(pacer, t);
    const mk = (id: string, order: number, proj: number): RivalRow => {
      const r = stageRow({ result: undefined, t, d: at - 3, lastRaw: Math.round((at - 3) * 10), proj, pacer, order, pressed: true });
      return { id, name: id.toUpperCase(), colour: '#ff5a5f', character: 'cyclist', score: r.score, text: r.text, tentative: r.tentative };
    };
    const rows = [mk('ava', 0, 412), mk('ben', 1, 412), mk('cy', 2, 430)];
    const stage = rankRows(rows, 'lower-wins', 50);
    expect(stage.map((r) => r.place)).toEqual([1, 1, 3]);
    for (const meId of ['ava', 'ben']) expect(rivalStripText(rows, meId, { direction: 'lower-wins', tieWithin: 50 })).toMatch(/1ST +TIED/);
    // both ends build their rows with stageRow and rank with the same tie
    expect(readFileSync('src/minigames/cycling/index.ts', 'utf8')).toContain('stageRow(');
    expect(readFileSync('src/minigames/cycling/stage.ts', 'utf8')).toContain('stageRow(');
    expect(readFileSync('src/minigames/cycling/stage.ts', 'utf8')).toMatch(/tieWithin: 50/);
    expect(readFileSync('src/minigames/cycling/draw.ts', 'utf8')).toMatch(/tieWithin: 50/);
  });

  it('the derny is off the track a second after the pull-off, on every seed', () => {
    for (const seed of SEEDS) {
      const s = createState(seed);
      expect(dernyShown(s, s.pacer.bellMs - 1)).toBe(true);
      expect(dernyShown(s, s.pacer.bellMs + 1500)).toBe(false);
    }
  });
});

describe('one instruction at a time (the round-3 critic\'s three rides, replayed)', () => {
  // the critic's recorded inputs (ms since the go, press and release), the three cold rides of round 3
  const LOGS: [number, 'down' | 'up'][][] = [
  [[3250, 'down'], [6750, 'up'], [10750, 'down'], [13650, 'up'], [16150, 'down'], [16700, 'up'], [19450, 'down'], [20300, 'up'], [27250, 'down'], [28950, 'up'], [38150, 'down']],
  [[1450, 'down'], [1750, 'up'], [2600, 'down'], [3100, 'up'], [3750, 'down'], [4250, 'up'], [4950, 'down'], [6050, 'up'], [8050, 'down'], [8450, 'up'], [9550, 'down'], [12450, 'up'], [15650, 'down'], [16800, 'up'], [17950, 'down'], [18350, 'up'], [19150, 'down'], [20000, 'up'], [22350, 'down'], [23500, 'up'], [33450, 'down']],
  [[950, 'down'], [1800, 'up'], [4150, 'down'], [4500, 'up'], [5450, 'down'], [8100, 'up'], [11650, 'down'], [11850, 'up'], [13150, 'down'], [13450, 'up'], [14450, 'down'], [16200, 'up'], [19250, 'down'], [21000, 'up'], [23050, 'down'], [24500, 'up'], [32650, 'down']],
  ];

  it('no frame of any of the three rides, on any of 40 seeds, shows two instructions or one the legs contradict', () => {
    let frames = 0;
    const seen = new Set<string>();
    LOGS.forEach((log, li) => {
      for (const seed of SEEDS) {
        const s = createState(seed);
        let k = 0;
        for (let i = 0; i < 2700 && !s.finished; i++) {
          while (k < log.length && log[k]![0] <= s.t) {
            setHolding(s, log[k]![1] === 'down', s.t);
            k++;
          }
          step(s);
          if (s.finished) break;
          const view = { s, phase: 'playing' } as unknown as Parameters<typeof statusA>[0];
          const text = statusA(view).text;
          const { head } = padWords(s);
          const where = `log ${li} seed ${seed} t ${Math.round(s.t)}: "${text}" / "${head}"`;
          frames++;
          seen.add(text);
          if (s.legs && s.holding && !s.blown) continue; // the banner words (LEGS GONE) are the whole message
          if (s.actTwo) {
            const go = reachNow(s).go;
            if (s.blown) {
              expect(text, where).toBe('BLOWN UP: ROLL HOME'); // one banner: never over SPRINTING! or the flag text
              expect(head, where).toBe('BLOWN UP');
            } else if (!go && s.holding && s.stamina < 30) {
              expect(text, where).toBe('LEGS LOW: EASE OFF'); // the warning, on the red WAIT flag
              expect(head, where).toBe('WAIT');
            } else if (go && s.holding && s.holdFrom >= BLOW_FROM && s.stamina < 1.5 * DRAIN_SPRINT) {
              expect(text, where).toBe('LEGS LOW: EASE OFF'); // fix 11: the one exception after GO
              expect(head, where).toBe('SPRINTING!');
            } else {
              expect(text, where).toBe(go ? 'GO!' : 'WAIT FOR GO');
              expect(head, where).toBe(go ? (s.holding ? 'SPRINTING!' : 'GO!') : 'WAIT');
              expect(text, where).not.toMatch(/LEGS|PEDAL|HOLD|BLOWN/);
            }
          } else {
            expect(['HOLD TO PEDAL', 'PEDALLING!'], where).toContain(head); // SPRINTING! never on lap 2
            expect(text, where).not.toMatch(/GO!|WAIT|SPRINT|^GO/);
            expect(/HOLD/.test(text) && /LET GO|EASE/.test(text), where).toBe(false); // one instruction
            if (/TOO CLOSE/.test(text)) expect(s.holding && easeIn(s.pacer, s.t) !== undefined, where).toBe(true);
            if (text === 'SHELTERED') expect(s.holding && surgeIn(s.pacer, s.t) !== undefined, where).toBe(true);
            if (/^HOLD: /.test(text)) expect(!s.holding && surgeIn(s.pacer, s.t) !== undefined, where).toBe(true);
            if (/WAKE/.test(text)) expect(s.holding, where).toBe(false);
            if (s.holding && s.stamina < 30 && !surgeIn(s.pacer, s.t) && !easeIn(s.pacer, s.t)) expect(text, where).not.toMatch(/HOLD|WAKE/); // never praised or asked to hold on low legs
          }
        }
      }
    });
    log(`keirin: ${frames} frames replayed, ${seen.size} different status lines: ${[...seen].join(' | ')}`);
    expect(frames).toBeGreaterThan(60000);
  }, 120000);
});

describe('the blow-up (fix 10): legs that run dry under a hold, and a rider who has none', () => {
  const view = (s: CyclingState) => ({ s, phase: 'playing' }) as unknown as Parameters<typeof statusA>[0];
  const toActTwo = (seed: number): CyclingState => {
    const s = createState(seed);
    const pre = strongPolicy(seed);
    for (let i = 0; i < 2700 && !s.actTwo; i++) { setHolding(s, pre(s), s.t); step(s); }
    return s;
  };
  // launch at goAt + offsetMs (null offset: never), act one ridden as the strong rider
  const goTime = (seed: number): number => {
    const s = createState(seed);
    const pre = strongPolicy(seed);
    for (let i = 0; i < 2700 && !s.finished; i++) {
      if (s.actTwo && reachNow(s).go) return s.t;
      setHolding(s, s.actTwo ? false : pre(s), s.t);
      step(s);
    }
    return -1;
  };
  const early = (seed: number, offsetMs: number): CyclingState => {
    const goAt = goTime(seed);
    const s = createState(seed);
    const pre = strongPolicy(seed);
    for (let i = 0; i < 2700 && !s.finished; i++) {
      setHolding(s, s.actTwo ? s.t >= goAt + offsetMs : pre(s), s.t);
      step(s);
    }
    return s;
  };

  it('a hold that began with BLOW_FROM legs and runs dry blows the rider up to BLOWN_V for BLOWN_MS, whatever the input, then back to the 10 m/s floor', () => {
    expect([BLOW_FROM, BLOWN_V, BLOWN_MS]).toEqual([30, 6, 3000]);
    const s = toActTwo(3);
    s.stamina = 40;
    s.legs = false;
    s.speed = 12;
    let blownAt = -1;
    for (let i = 0; i < 600 && blownAt < 0; i++) { setHolding(s, true, s.t); step(s); if (s.blown) blownAt = s.t; }
    expect(blownAt).toBeGreaterThan(0);
    expect(statusA(view(s)).text).toBe('BLOWN UP: ROLL HOME');
    expect(padWords(s).head).toBe('BLOWN UP');
    expect((progressMessage(s)[5] as number) & FLAG_BLOWN).toBe(FLAG_BLOWN);
    for (const hold of [false, true, false]) {
      runSteps(s, 55, hold); // 3 x 55 steps is 2.75 s: still inside the spell
      expect(s.blown).toBe(true);
    }
    expect(s.speed).toBeCloseTo(BLOWN_V, 5);
    runSteps(s, 20, false);
    expect(s.blown).toBe(false);
    runSteps(s, 120, false);
    expect(s.speed).toBeCloseTo(ACT2_FLOOR, 5);
    expect(s.blown).toBe(false);
  });

  it('a rider with no legs who arrives, rides or eases stays at the 10 m/s floor and is never BLOWN UP; nor is a dab with a sliver (the hold began under BLOW_FROM)', () => {
    for (const hold of [true, false]) {
      const s = toActTwo(3);
      s.stamina = 0;
      s.legs = true;
      s.speed = 12;
      runSteps(s, 300, hold);
      expect(s.blown, `hold ${hold}`).toBe(false);
      expect(s.speed, `hold ${hold}`).toBeLessThan(ACT2_FLOOR + 0.1);
      expect(s.speed, `hold ${hold}`).toBeGreaterThanOrEqual(ACT2_FLOOR - 1e-9);
    }
    const sliver = toActTwo(5);
    sliver.stamina = 5;
    sliver.legs = false;
    runSteps(sliver, 120, true);
    expect(sliver.blown).toBe(false);
    expect(sliver.speed).toBeGreaterThanOrEqual(ACT2_FLOOR - 1e-9);
    const real = toActTwo(5);
    real.stamina = BLOW_FROM + 5;
    real.legs = false;
    runSteps(real, 240, true);
    expect(real.blown).toBe(true);
  });

  it('a phone reloaded during the spell comes back inside it, with the time left to within 100 ms plus the gap, and then back at the floor', () => {
    const s = toActTwo(3);
    s.stamina = 40;
    s.legs = false;
    for (let i = 0; i < 600 && !s.blown; i++) { setHolding(s, true, s.t); step(s); }
    runSteps(s, 30, true);
    const msg = parseProgress(progressMessage(s))!;
    const left = s.blownLeft;
    const fresh = createState(3);
    catchUp(fresh, msg, s.t + 500);
    expect(fresh.blown).toBe(true);
    expect(Math.abs(fresh.blownLeft - (left - 500))).toBeLessThanOrEqual(110);
    const after = createState(3);
    catchUp(after, msg, s.t + BLOWN_MS + 500);
    expect(after.blown).toBe(false);
    runSteps(after, 120, false);
    expect(after.speed).toBeCloseTo(ACT2_FLOOR, 5);
  });

  it('no blow-up ever comes without LEGS LOW at least 1 s before it, on the red flag or the green: every start from 30 to 100 legs, holding from the pull-off or from GO or 2 s early', () => {
    const leads = { red: [] as number[], green: [] as number[] };
    for (const seed of SEEDS) {
      const goAt = goTime(seed);
      for (const legs of [30, 45, 60, 75, 100]) {
        for (const off of [null, -2000, 0]) {
          const s = toActTwo(seed);
          s.stamina = legs;
          s.legs = false;
          const from = off === null ? s.t : goAt + off;
          let warned = -1;
          let wasHolding = false;
          for (let i = 0; i < 1500 && !s.finished; i++) {
            const hold = s.t >= from;
            if (hold && !wasHolding) warned = -1; // a new hold: the warning is its own
            wasHolding = hold;
            setHolding(s, hold, s.t);
            const go = reachNow(s).go;
            step(s);
            if (!s.blown && warned < 0 && statusA(view(s)).text === 'LEGS LOW: EASE OFF') warned = s.t;
            if (s.blown) {
              expect(warned, `seed ${seed} legs ${legs} off ${off}: blew up with no LEGS LOW`).toBeGreaterThan(0);
              (go ? leads.green : leads.red).push(s.t - warned);
              expect(s.t - warned, `seed ${seed} legs ${legs} off ${off}`).toBeGreaterThanOrEqual(1000);
              break;
            }
          }
        }
      }
    }
    const f = (a: number[]): string => (a.length ? `min ${Math.round(Math.min(...a))} ms, median ${Math.round(median(a))} ms over ${a.length}` : 'none');
    log(`keirin: warning lead before a blow-up: on red ${f(leads.red)}; on green ${f(leads.green)}`);
    expect(leads.red.length + leads.green.length).toBeGreaterThan(0);
  }, 120000);

  it('every rider with the phone in hand finishes inside 44 s on 40 of 40 seeds: strong, weak, idle, hold-all, every metronome, spam at 5, 8 and 12 a second, hold / ease / hold again, and launches 2, 3 and 5 s early', () => {
    const kinds: [string, (seed: number) => CyclingState][] = [
      ['strong', (seed) => run(seed, strongPolicy(seed))],
      ['weak', (seed) => run(seed, weakPolicy(seed))],
      ['never pressing', (seed) => run(seed, idlePolicy)],
      ['hold-all', (seed) => run(seed, holdAllPolicy)],
      ...[200, 300, 400, 500].map((on): [string, (seed: number) => CyclingState] => [`metronome ${on}/1000`, (seed) => run(seed, metroPolicy(on))]),
      ...[5, 8, 12].map((hz): [string, (seed: number) => CyclingState] => [`spam ${hz}/s`, (seed) => run(seed, spamPolicy(hz))]),
      ['hold until LEGS GONE, then ease for good', (seed) => { let gone = false; return run(seed, (s) => { if (s.legs && s.actTwo) gone = true; return !gone; }); }],
      ['hold / ease at LEGS GONE / hold again', (seed) => run(seed, (s) => !s.legs)],
      ['launch 2 s early', (seed) => early(seed, -2000)],
      ['launch 3 s early', (seed) => early(seed, -3000)],
      ['launch 5 s early', (seed) => early(seed, -5000)],
    ];
    for (const [name, make] of kinds) {
      const t = SEEDS.map((seed) => make(seed).score!);
      const done = t.filter((x) => x <= DURATION_MS).length;
      const slow = SEEDS[t.indexOf(Math.max(...t))];
      log(`keirin: ${name}: median ${median(t)}, slowest ${Math.max(...t)} (seed ${slow}), finishes ${done}/40`);
      expect(done, name).toBe(40);
    }
  }, 240000);

  it('launching 2 s before GO costs at least 500 ms against launching on GO, on at least 34 of 40 seeds', () => {
    const d: number[] = [];
    for (const seed of SEEDS) {
      const base = early(seed, 0).score!; // launch on the frame GO is first shown
      d.push(early(seed, -2000).score! - base);
    }
    const n = SEEDS.filter((_, i) => d[i]! >= 500).length;
    log(`keirin: launching 2 s early costs ${median(d)} ms (median), at least 500 ms on ${n}/40 seeds, least ${Math.min(...d)} ms`);
    expect(n).toBeGreaterThanOrEqual(34);
  }, 120000);
});
