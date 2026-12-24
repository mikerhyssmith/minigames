import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { FRONT_WHEEL, RIDER_X, crowdAt, lineX } from '../../src/minigames/cycling/draw';
import {
  BAR_DRAIN, BAR_PER_TAP, DNF_BASE, DURATION_MS, HALF_M, KICK, LAST_M, MAX_SPEED, RACE_M, RED_AT, SPENT_MS, STEP_MS, TAP_HOLD,
  boardEntry, checkMessage, createState, dnfScore, finishMessage, inLast, inRed, parseFinish, press, resultSpec, restoreFrom, step,
  type VeloEvent, type VeloState,
} from '../../src/minigames/cycling/logic';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

// A scripted rider: `rate(s)` is the strokes a second now, evenly spaced from a seed-dependent phase.
type Rule = (s: VeloState) => number;
const masher: Rule = () => 10;
const steady = (r: number): Rule => () => r;
const idle: Rule = () => 0;
// Fills the bar to the edge of the red, holds it there, and bursts so the bar fills as the line arrives.
const paced: Rule = (s) => {
  const burstS = (1 - s.bar) / (10 * BAR_PER_TAP - BAR_DRAIN);
  if (RACE_M - s.x <= Math.max(1, s.v) * burstS) return 10;
  return s.bar < 0.72 ? 4.8 : TAP_HOLD * 0.97;
};
function ride(rule: Rule, seed: number, from?: Partial<VeloState>, limitMs = DURATION_MS + 20000): { s: VeloState; events: VeloEvent[] } {
  const s = Object.assign(createState(seed), from);
  const events: VeloEvent[] = [];
  let acc = seed / 21;
  while (s.timeMs === null && s.t < limitMs) {
    acc += (rule(s) * STEP_MS) / 1000;
    while (acc >= 1) { acc -= 1; press(s); }
    events.push(...step(s));
  }
  return { s, events };
}
const times = (rule: Rule): number[] => SEEDS.map((seed) => ride(rule, seed).s.timeMs ?? Infinity);
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;

describe('meta and score text', () => {
  it('matches the kit step and the meta', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(MINIGAMES['cycling']).toMatchObject({
      title: 'Velodrome', instruction: "Tap to pedal. Don't burn out.", durationMs: DURATION_MS, gesture: 'tap-spot', scoring: 'lower-wins',
    });
    expect('par' in MINIGAMES['cycling']!).toBe(false);
    expect(MINIGAMES['cycling']!.scoreRange).toEqual([expect.any(Number), DNF_BASE + RACE_M]);
    expect(formatScore('cycling', 28450)).toBe('28.45s');
    expect(formatScore('cycling', dnfScore(400))).toBe('Did not finish');
    expect([RACE_M, DURATION_MS, DNF_BASE]).toEqual([500, 40000, 40001]);
  });
});

describe('the exhaustion bar', () => {
  const barAfter = (rate: number, bar: number, ms: number): number => {
    const { s } = ride(steady(rate), 1, { bar }, ms);
    return s.bar;
  };
  it('holds level at the hold rate, rises above it and falls below it', () => {
    expect(TAP_HOLD).toBeCloseTo(4, 9);
    expect(Math.abs(barAfter(4, 0.5, 4000) - 0.5)).toBeLessThan(0.09);
    expect(barAfter(6, 0.3, 2000)).toBeGreaterThan(0.45);
    expect(barAfter(2, 0.6, 2000)).toBeLessThan(0.35);
    expect(barAfter(0, 0.6, 1000)).toBeCloseTo(0.6 - BAR_DRAIN, 1);
  });

  it('spends the rider when it fills: taps barely count, the bar empties over SPENT_MS, then it is level again', () => {
    const s = createState(1);
    s.bar = 0.98;
    s.v = 30;
    press(s);
    const ev = step(s);
    expect(ev.map((e) => e.kind)).toContain('spent');
    expect(s.v).toBeLessThan(30 * 0.8); // the instant of blowing up costs speed
    expect(s.spentLeft).toBe(SPENT_MS);
    expect(s.blowups).toBe(1);
    // taps while spent add a tenth of a stroke and do not refill the bar
    const v0 = s.v;
    for (let i = 0; i < 5; i++) press(s);
    step(s);
    expect(s.v).toBeLessThan(v0 + KICK * 5 * 0.11);
    expect(s.bar).toBeLessThan(1);
    let prev = s.bar;
    let rested = false;
    for (let t = 0; t < SPENT_MS + 100; t += STEP_MS) {
      for (const e of step(s)) if (e.kind === 'rested') rested = true;
      expect(s.bar).toBeLessThanOrEqual(prev + 1e-9);
      prev = s.bar;
    }
    expect(rested).toBe(true);
    expect(s.bar).toBe(0);
    expect(s.spentLeft).toBe(0);
  });

  it('says when it enters the red', () => {
    const s = createState(1);
    s.bar = RED_AT - 0.01;
    press(s);
    expect(step(s).map((e) => e.kind)).toContain('red');
    expect(inRed(s)).toBe(true);
  });

  it('a rider who keeps mashing blows up again and again', () => {
    expect(ride(masher, 1).s.blowups).toBeGreaterThanOrEqual(5);
    expect(ride(paced, 1).s.blowups).toBe(0);
  });
});

describe('every pointerdown counts', () => {
  it('adds a stroke of speed each, a second finger included, and caps at MAX_SPEED', () => {
    const s = createState(1);
    press(s);
    press(s);
    press(s);
    expect(s.pending).toBe(3);
    step(s);
    expect(s.taps).toBe(3);
    expect(s.v).toBeGreaterThan(KICK * 2.8);
    const one = createState(1);
    press(one);
    step(one);
    expect(s.v).toBeCloseTo(one.v * 3, 0);
    for (let i = 0; i < 20; i++) press(s);
    step(s);
    expect(s.v).toBeLessThanOrEqual(MAX_SPEED);
  });

  it('speed bleeds off when you stop, and an idle rider never finishes', () => {
    const s = createState(1);
    s.v = 20;
    for (let i = 0; i < 60; i++) step(s);
    expect(s.v).toBeLessThan(14);
    expect(s.v).toBeGreaterThan(9); // but not at once: a second off the pedals keeps about half
    expect(ride(idle, 1).s.timeMs).toBeNull();
    expect(dnfScore(0)).toBe(DNF_BASE + RACE_M);
  });
});

// The mean speed over the last seconds of a steady ride at `rate` strokes a second (taps make it ripple).
const cruise = (rate: number): number => {
  const s = createState(1);
  let acc = 0;
  let sum = 0;
  let n = 0;
  for (let t = 0; t < 14000; t += STEP_MS) {
    acc += (rate * STEP_MS) / 1000;
    while (acc >= 1) { acc -= 1; press(s); }
    step(s);
    s.bar = 0; // measure the speed alone: the bar is not what is under test here
    if (t > 8000) { sum += s.v; n++; }
  }
  return sum / n;
};

describe('effort buys real speed', () => {
  it('speed climbs with the stroke rate across the whole human range', () => {
    const v = [3, 4, 6, 8, 10].map(cruise);
    expect(v[0]).toBeGreaterThan(14);
    expect(v[0]).toBeLessThan(19);
    expect(v[1]).toBeGreaterThan(19);
    expect(v[1]).toBeLessThan(24);
    for (let i = 1; i < v.length; i++) expect(v[i]! - v[i - 1]!).toBeGreaterThan(3); // every extra stroke is worth speed
    expect(v[3]! / v[1]!).toBeGreaterThanOrEqual(1.6); // 8 a second against the 4 pace
    expect(v[3]! / v[1]!).toBeLessThan(2.2);
    expect(v[4]).toBeLessThan(MAX_SPEED);
    expect(cruise(11)).toBeLessThan(MAX_SPEED); // the cap sits above what a finger reaches
  });
});

describe('the race', () => {
  it('is deterministic', () => {
    const a = ride(paced, 3).s;
    const b = ride(paced, 3).s;
    expect([a.timeMs, a.taps, a.x]).toEqual([b.timeMs, b.taps, b.x]);
    expect(ride(paced, 4).s.timeMs).not.toBeNull();
  });

  it('is one race to one line, with arches at halfway and 100 m out', () => {
    const s = createState(1);
    expect([HALF_M, LAST_M]).toEqual([250, 100]);
    expect([0, 399, 400, 500].map(inLast)).toEqual([false, false, true, true]);
    s.x = RACE_M - 0.0001;
    s.v = 20;
    expect(step(s).map((e) => e.kind)).toContain('finish');
    expect(s.timeMs).toBeLessThan(5);
  });

  it('the time targets over 20 seeds', () => {
    const p = times(paced);
    const m = times(masher);
    const g = times(steady(3));
    const f = times(steady(4));
    for (const t of p) expect(t).toBeGreaterThan(22000), expect(t).toBeLessThan(26000);
    for (const t of g) expect(t).toBeGreaterThan(31000), expect(t).toBeLessThan(35000);
    for (const t of times(steady(2.5))) expect(t).toBeLessThan(40000); // a slow family member still gets home
    expect(Math.max(...times(idle))).toBe(Infinity);
    // pacing is the point: the well-paced rider beats the masher by 3 s and a steady 4 a second by 2 s, on every seed
    for (let i = 0; i < SEEDS.length; i++) {
      expect(m[i]! - p[i]!).toBeGreaterThan(3000);
      expect(f[i]! - p[i]!).toBeGreaterThan(2000);
    }
    expect(mean(f)).toBeLessThan(mean(g));
  });

  it('a rider short of the line scores by the metres to go, worse than any finisher', () => {
    const { s } = ride(steady(1.5), 1, undefined, DURATION_MS);
    expect(s.timeMs).toBeNull();
    expect(dnfScore(s.x)).toBeGreaterThan(DNF_BASE);
    expect(dnfScore(s.x)).toBeLessThan(DNF_BASE + RACE_M);
  });
});

describe('the shape of the race', () => {
  it('a line is under the front wheel as the rider gets there, wherever the rider is on the screen', () => {
    for (const riderAt of [RIDER_X, RIDER_X + 30, RIDER_X + 60]) expect(lineX(RACE_M, RACE_M, riderAt)).toBe(riderAt + FRONT_WHEEL);
  });

  it('the crowd thickens all the way to the line', () => {
    const c = [0, 100, 250, 400, 500].map(crowdAt);
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThan(c[i - 1]!);
    expect(c[0]).toBeLessThan(40);
    expect(c[4]).toBe(100);
  });
});

describe('the channel and a reload', () => {
  it('restores a ride from its last checkpoint and its finish from the echo', () => {
    const a = ride(steady(5), 2, undefined, 9000).s;
    const b = createState(2);
    restoreFrom(b, checkMessage(a));
    while (b.cp) step(b);
    expect(b.x).toBeCloseTo(a.x, 0);
    expect(b.bar).toBeCloseTo(a.bar, 1);
    restoreFrom(b, finishMessage(28123));
    expect(b.timeMs).toBe(28123);
    restoreFrom(b, ['f', -3]);
    expect(parseFinish(['f', -3])).toBeNull();
    expect(parseFinish(finishMessage(28123))).toBe(28123);
  });

  it('puts finish times in the strip, and projects a rider still on the road', () => {
    const book = new ResultBook([{ id: 'a' }, { id: 'b' }] as never, resultSpec);
    book.push({ from: 'a', at: 0, data: finishMessage(28500) } as never);
    expect(book.get('a')?.score).toBe(28500);
    expect(book.get("b") ?? null).toBeNull();
    expect(boardEntry(28500, null, 0)).toMatchObject({ score: 28500, text: '28.50', tentative: false });
    const e = boardEntry(null, 250, 14000);
    expect(e).toMatchObject({ score: 28000, text: '50%', tentative: true });
    expect(boardEntry(null, 300, 40000, true).score).toBe(dnfScore(300));
  });
});
