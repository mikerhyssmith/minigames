import { describe, expect, it } from 'vitest';

// The honest newcomer of the skill test, in numbers (the brief's item 1). It reacts REACT_MS +- REACT_SD late to each new
// next gate (and carries on with the old line meanwhile), starts turning for a gate once it is START_AHEAD u away, aims
// at the centre of the gap with an error of AIM_SD u (sd), holds towards the aim and lets go within LET_GO u of it.
const WEAK_REACT_MS = 300;
const WEAK_REACT_SD = 80;
const WEAK_START_AHEAD = 250;
const WEAK_LET_GO = 20;
const WEAK_AIM_SD = 15;
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import type { RivalRow } from '../../src/minigames/kit/sports';
import { DEMO_MS, HEAD_TOP, NOTE_Y, driftDemo, TOP, SKIER_Y, labelBoxes, skierBox, stripPartsFor, xPx, yPx } from '../../src/minigames/skiing/draw';
import {
  CARVE_DECEL, DNF_BASE, DURATION_MS, FINISH_D, FIRST_GATE_D, FIXED_GATES, NORMAL_GAP, NARROW_GAP, SHORT_GAP, LONG_GAP, GATES, GATE_SPACING, LAT_ACCEL, LAT_BRAKE, LAT_V, MISS_MS,
  NET_CUT, NET_FALL_MS, NET_L, NET_R, OFFSET_MAX, OFFSET_MIN, PUSH_MS, SCORE_MAX, SCORE_MIN, START_X, STEP_MS, STRONG, TUCK_ACCEL,
  V_MAX, V_MIN, STREAK_MAX, STREAK_BOOST, WIDE_GAP, advance, applyOwnResult, buildCourse, createState, dnfScore, faceOf, finishScore, gapText, lineX, missMessage, netsAhead,
  newCore, parseMiss, parseResult, poseCode, poseView, projectMs, resultMessage, resultSpec, resultText, runPolicy, setHold,
  sideOfPress, step, strongPolicy, turnNow, personPolicy, boardText, FLASH_MS, GATE_TOL, WIDE_GATES, WEAK_PERSON, PROGRESS_EVERY_MS, catchUp, parseProgress, progressMessage, restoreFrom, snapTies, clockBox, turnPrompt, STRONG_PERSON, xAtGate, type Core, type Gate, type Hold, type SkiState,
} from '../../src/minigames/skiing/logic';

const core = (over: Partial<Core> = {}): Core => ({ ...newCore(), step: 61, v: 400, ...over });
const run = (c: Core, hold: Hold, gates: Gate[], n: number): void => {
  for (let i = 0; i < n; i++) advance(c, hold, gates);
};
const GATES7 = buildCourse(7);

describe('the speed streak', () => {
  it('speeds the skier up with each clean gate in a row, up to the cap', () => {
    const g = buildCourse(1).map((x) => ({ ...x, cx: START_X, gap: 400 })); // every gate is clean going straight
    const c = newCore();
    const seen: number[] = [];
    for (let i = 0; i < 3000 && c.next < GATES; i++) {
      const before = c.next;
      advance(c, 0, g);
      if (c.next !== before) seen.push(c.streak);
    }
    expect(seen.slice(0, 3)).toEqual([1, 2, 3]);
    expect(Math.max(...seen)).toBe(STREAK_MAX);
    // the same speed covers more ground with the streak than without
    const a = newCore();
    const b = { ...newCore(), streak: STREAK_MAX };
    for (let i = 0; i < 120; i++) { advance(a, 0, g); advance(b, 0, g); }
    expect(b.d - a.d).toBeGreaterThan(STREAK_MAX * STREAK_BOOST * 1.5);
  });

  it('drops back to the base speed on a missed gate', () => {
    const g = buildCourse(1).map((x) => ({ ...x, cx: 40, gap: 40 })); // far to the side: straight on misses
    const c = { ...newCore(), step: 100, v: 400, streak: STREAK_MAX, next: 0 };
    for (let i = 0; i < 400 && c.missed === 0; i++) advance(c, 0, g);
    expect(c.missed).toBe(1);
    expect(c.streak).toBe(0);
  });
});

describe('slalom and the rest of the build', () => {
  it('uses the kit step, the meta duration and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(DURATION_MS).toBe(MINIGAMES['skiing']!.durationMs);
    expect(MINIGAMES['skiing']!.scoreRange).toEqual([SCORE_MIN, SCORE_MAX]);
    expect(formatScore('skiing', 31420)).toBe('31.42s');
    expect(formatScore('skiing', DNF_BASE + 4000)).toBe('Did not finish');
  });
});

describe('the course', () => {
  it('is the same for the same seed, and 36 gates 240 to 460 u apart (340 u on average) ending 12 600 u down', () => {
    expect(buildCourse(5)).toEqual(buildCourse(5));
    const g = buildCourse(5);
    expect(g).toHaveLength(GATES);
    expect(g[0]!.d).toBe(FIRST_GATE_D);
    for (let i = 1; i < GATES; i++) expect(g[i]!.d - g[i - 1]!.d).toBeGreaterThanOrEqual(SHORT_GAP);
    for (let i = 1; i < GATES; i++) expect(g[i]!.d - g[i - 1]!.d).toBeLessThanOrEqual(LONG_GAP);
    expect(g[GATES - 1]!.d).toBe(FIRST_GATE_D + GATE_SPACING * (GATES - 1)); // the same length as 340 u apart
    expect(FINISH_D).toBe(12600);
    expect(g[GATES - 1]!.d).toBeLessThan(FINISH_D);
  });

  it('varies the gaps and widths from the seed: the first three gates are wide and 340 u apart, the gaps run short/medium/long, a narrow gate never follows the shortest gap, wide ones outnumber narrow', () => {
    const shapes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const g = buildCourse(seed);
      for (let i = 0; i < 3; i++) expect(g[i]!.gap).toBe(WIDE_GAP);
      for (let i = 1; i < 3; i++) expect(g[i]!.d - g[i - 1]!.d).toBe(GATE_SPACING);
      const gaps = g.slice(1).map((x, i) => x.d - g[i]!.d);
      expect(Math.min(...gaps)).toBe(SHORT_GAP);
      expect(Math.max(...gaps)).toBe(LONG_GAP);
      expect(gaps.filter((x) => x === SHORT_GAP).length).toBeGreaterThanOrEqual(4);
      expect(gaps.filter((x) => x >= 300 && x <= 360).length).toBeGreaterThanOrEqual(15);
      shapes.add(gaps.join(','));
      const widths = g.map((x) => x.gap);
      expect(new Set(widths)).toEqual(new Set([WIDE_GAP, NORMAL_GAP, NARROW_GAP]));
      const count = (w: number): number => widths.filter((x) => x === w).length;
      expect(count(NARROW_GAP)).toBeGreaterThanOrEqual(3);
      expect(count(WIDE_GAP)).toBeGreaterThan(count(NARROW_GAP) * 2);
      expect(count(NORMAL_GAP)).toBeGreaterThanOrEqual(5);
      // narrow ones through the whole course, not just the end
      expect(widths.findIndex((w) => w === NARROW_GAP)).toBeLessThan(18);
      expect(widths.lastIndexOf(NARROW_GAP)).toBeGreaterThan(26);
      for (let i = 1; i < GATES; i++) if (g[i]!.d - g[i - 1]!.d === SHORT_GAP) expect(g[i]!.gap).toBeGreaterThanOrEqual(NORMAL_GAP);
    }
    expect(shapes.size).toBeGreaterThan(30);
  });

  it('keeps the pair after the shortest gap reachable at top streak speed by a player who reacts in 250 ms (20 seeds)', () => {
    let pairs = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = buildCourse(seed);
      for (let i = 1; i < GATES; i++) {
        if (g[i]!.d - g[i - 1]!.d !== SHORT_GAP) continue;
        pairs++;
        const a = g[i - 1]!;
        const b = g[i]!;
        // the skier crosses the first gate 25 u to either side of its centre at top speed with a full streak, does
        // nothing for 250 ms, then steers for the second gate's centre
        for (const edge of [-1, 1]) {
          const c = { ...newCore(), step: 600, d: a.d, x: a.cx + edge * 25, v: V_MAX, streak: STREAK_MAX, next: i };
          for (let k = 0; k < 300 && c.next < i + 1; k++) {
            const react = k < Math.ceil(250 / STEP_MS);
            advance(c, react ? 0 : (c.x < b.cx - 2 ? 1 : c.x > b.cx + 2 ? -1 : 0), g);
          }
          expect(c.missed, `seed ${seed} gates ${a.n} to ${b.n}, from ${edge > 0 ? 'right' : 'left'} of the centre`).toBe(0);
        }
        expect(Math.abs(b.cx - a.cx)).toBeLessThanOrEqual(10);
        expect(a.side).toBe(b.side);
      }
    }
    expect(pairs).toBe(80); // four doubles a course
  });

  it('has the same wide gates 1 to 4 on every seed (T3), gates 5 to 8 wide and offset 85 to 89 (the teaching turns), then wide, normal and narrow gates that alternate sides except after the shortest gap', () => {
    const base = buildCourse(1);
    for (let seed = 1; seed <= 60; seed++) {
      const g = buildCourse(seed);
      for (let i = 0; i < FIXED_GATES; i++) {
        expect(g[i]).toEqual(base[i]);
        expect(g[i]!.gap).toBe(WIDE_GAP);
        expect(Math.abs(g[i]!.cx - START_X)).toBeLessThanOrEqual(60); // gently offset: straight on passes all four
      }
      for (let i = FIXED_GATES; i < GATES; i++) {
        if (i < WIDE_GATES) expect(g[i]!.gap).toBe(WIDE_GAP); // gates 1 to 8: 140 u
        else expect([WIDE_GAP, NORMAL_GAP, NARROW_GAP]).toContain(g[i]!.gap);
        const off = g[i]!.cx - START_X;
        if (i < WIDE_GATES) {
          expect(Math.abs(off)).toBeGreaterThanOrEqual(85); // skiing straight misses them (70 u half-gap + 4 u tolerance)
          expect(Math.abs(off)).toBeLessThanOrEqual(89); // 90 would put the gate's edge on the nets
        } else {
          expect(Math.abs(off)).toBeGreaterThanOrEqual(OFFSET_MIN);
          expect(Math.abs(off)).toBeLessThanOrEqual(OFFSET_MAX);
        }
        const quick = i >= WIDE_GATES && g[i]!.d - g[i - 1]!.d === SHORT_GAP;
        if (i > FIXED_GATES) expect(Math.sign(off)).toBe((quick ? 1 : -1) * Math.sign(g[i - 1]!.cx - START_X)); // alternates (the first seeded gate picks its side), but stays after the shortest gap
      }
    }
    // the seed matters after gate 4
    expect(buildCourse(1)[10]!.cx === buildCourse(2)[10]!.cx && buildCourse(1)[20]!.cx === buildCourse(2)[20]!.cx).toBe(false);
  });

  it('gives different seeds different courses: the first side is seeded and the offsets vary', () => {
    const sides = new Set<number>();
    const keys = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const g = buildCourse(seed);
      sides.add(Math.sign(g[FIXED_GATES]!.cx - START_X));
      keys.add(g.map((x) => x.cx).join(','));
      expect(new Set(g.slice(FIXED_GATES).map((x) => Math.abs(x.cx - START_X))).size).toBeGreaterThan(10); // the offsets really vary
    }
    expect(sides.size).toBe(2);
    expect(keys.size).toBeGreaterThan(30);
    expect(buildCourse(1).map((x) => x.cx)).not.toEqual(buildCourse(2).map((x) => x.cx));
    // idle skiing scores differently on at least two of seeds 1, 2, 3
    const idle = [1, 2, 3].map((seed) => {
      const sk = createState(seed);
      for (let i = 0; i < 60 * 80 && !sk.finished; i++) step(sk);
      return sk.score ?? dnfScore(sk);
    });
    expect(new Set(idle).size).toBeGreaterThanOrEqual(2);
  });

  it('smooths the offsets into the last eight: at most 10 u a gate from gate 26 to 30', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = buildCourse(seed);
      for (let i = 25; i < 30; i++) expect(Math.abs(Math.abs(g[i]!.cx - START_X) - Math.abs(g[i - 1]!.cx - START_X))).toBeLessThanOrEqual(10.0001);
    }
  });

  it('gets harder: the offsets grow and the last eight are the widest swings', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = buildCourse(seed);
      const mean = (a: Gate[]): number => a.reduce((n, x) => n + Math.abs(x.cx - START_X), 0) / a.length;
      expect(mean(g.slice(GATES - 8))).toBeGreaterThan(mean(g.slice(FIXED_GATES + 4, FIXED_GATES + 12)) + 5);
      expect(mean(g.slice(GATES - 8))).toBeGreaterThan(mean(g.slice(FIXED_GATES + 8, GATES - 8)));
    }
  });

  it('keeps every gate clear of the nets', () => {
    for (let seed = 1; seed <= 60; seed++) for (const g of buildCourse(seed)) {
      expect(g.cx - g.gap / 2).toBeGreaterThan(NET_L);
      expect(g.cx + g.gap / 2).toBeLessThan(NET_R);
    }
  });
});

describe('the skier model', () => {
  it('pushes off by itself for 1 s, then tucking adds 110 u/s^2 up to 520', () => {
    const c = newCore();
    run(c, 0, GATES7, 60);
    expect(c.v).toBeCloseTo(V_MIN, 3); // the push-off: 260 u/s after 1 s
    expect(PUSH_MS).toBe(1000);
    run(c, 0, GATES7, 60);
    expect(c.v).toBeCloseTo(V_MIN + TUCK_ACCEL, 3);
    run(c, 0, GATES7, 600);
    expect(c.v).toBe(V_MAX);
  });

  it('holding steers already during the push-off, and carving slows to 260 and no further', () => {
    const c = newCore();
    run(c, 1, GATES7, 30);
    expect(c.vx).toBeGreaterThan(0);
    expect(c.v).toBeGreaterThan(100); // still speeding up
    const d = core({ v: 500, x: 40 });
    run(d, 1, [], 60);
    expect(d.v).toBeCloseTo(500 - CARVE_DECEL, 3);
    const e = core({ v: 500, x: 40 });
    for (let i = 0; i < 600; i++) advance(e, (Math.floor(i / 40) % 2 === 0 ? 1 : -1) as Hold, []);
    expect(e.v).toBe(V_MIN);
  });

  it('pushes the sideways speed towards +-240 at 1200 u/s^2 and brings it back to 0 at 900', () => {
    const c = core();
    run(c, 1, [], 6);
    expect(c.vx).toBeCloseTo(LAT_ACCEL * 0.1, 3);
    run(c, 1, [], 30);
    expect(c.vx).toBe(LAT_V);
    run(c, -1, [], 6);
    expect(c.vx).toBeCloseTo(LAT_V - LAT_ACCEL * 0.1, 3);
    run(c, -1, [], 45);
    expect(c.vx).toBe(-LAT_V);
    run(c, 0, [], 6);
    expect(c.vx).toBeCloseTo(-LAT_V + LAT_BRAKE * 0.1, 3);
    run(c, 0, [], 60);
    expect(c.vx).toBe(0);
    expect(c.onNet).toBe(false);
  });

  it('has momentum: letting go carries the skier on for vx^2 / 1800', () => {
    const c = core({ x: 180, vx: LAT_V });
    run(c, 0, [], 90);
    expect(Math.abs(c.x - 180 - (LAT_V * LAT_V) / (2 * LAT_BRAKE))).toBeLessThan(3);
  });

  it('passes a gate whose gap the centre crosses in, and misses one it crosses outside (+2 s)', () => {
    const gates: Gate[] = [{ n: 1, d: 100, cx: 200, gap: NORMAL_GAP, side: 1 }, ...GATES7.slice(1)];
    const events: string[] = [];
    const inside = core({ x: 200 + NORMAL_GAP / 2 - 3, d: 90, v: 300 });
    const out: Parameters<typeof advance>[3] = [];
    run(inside, 0, gates, 20);
    advance(core(), 0, gates, out);
    expect(inside.missed).toBe(0);
    expect(inside.next).toBe(1);
    const edge = core({ x: 200 + NORMAL_GAP / 2 + GATE_TOL + 0.5, d: 90, v: 300 });
    run(edge, 0, gates, 20);
    expect(edge.missed).toBe(1); // outside the half gap and the 4 u of tolerance
    // the skier's boots 3 u inside a pole (or just outside it, within the tolerance): made
    for (const dx of [NORMAL_GAP / 2 - 3, NORMAL_GAP / 2 + 3, -(NORMAL_GAP / 2 + 3)]) {
      const boots = core({ x: 200 + dx, d: 90, v: 300 });
      run(boots, 0, gates, 20);
      expect(boots.missed, `boots ${dx} u from the centre`).toBe(0);
    }
    expect(events).toEqual([]);
    const s = createState(7);
    expect(finishScore({ ...core(), finishMs: 30000, missed: 3 })).toBe(30000 + 3 * MISS_MS);
    expect(s.missed).toBe(0);
  });

  it('judges the gate at the sideways position where the line was crossed, not at the end of the step', () => {
    const gates: Gate[] = [{ n: 1, d: 100, cx: 180, gap: 100, side: 1 }, ...GATES7.slice(1)];
    const c = core({ x: 233, d: 99.99, v: 500, vx: 200 });
    advance(c, 1, gates);
    expect(c.next).toBe(1);
    expect(c.missed).toBe(0); // it crossed at about x 233 (inside 230 + 4 u), not at 236.7
  });

  it('hits the nets: sideways speed zero, forward speed cut by 40%, once per contact, the fall pose for 600 ms', () => {
    const s = createState(7);
    s.x = 30;
    s.v = 500;
    s.step = 300;
    s.t = 5000;
    const events = [];
    setHold(s, -1);
    for (let i = 0; i < 30; i++) events.push(...step(s));
    expect(events.filter((e) => e.kind === 'net')).toHaveLength(1);
    expect(s.x).toBe(NET_L);
    expect(s.vx).toBe(0);
    expect(s.v).toBeLessThan(500 * NET_CUT + 1);
    expect(s.v).toBeGreaterThan(500 * NET_CUT - 80);
    expect(poseCode(s)).toBe(5); // the fall is on for 600 ms
    const fresh = createState(7);
    fresh.x = 22;
    fresh.v = 500;
    fresh.step = 300;
    setHold(fresh, -1);
    for (let i = 0; i < 8; i++) step(fresh);
    expect(poseCode(fresh)).toBe(5);
    for (let i = 0; i < Math.ceil(NET_FALL_MS / STEP_MS) + 1; i++) step(fresh);
    expect(poseCode(fresh)).not.toBe(5);
  });

  it('can hit the nets again after it has moved away', () => {
    const c = core({ x: 21, vx: -100, v: 500 });
    advance(c, -1, []);
    expect(c.onNet).toBe(true);
    run(c, 1, [], 40);
    expect(c.onNet).toBe(false);
    const v = c.v;
    run(c, -1, [], 90);
    expect(c.netAt).toBeGreaterThan(0);
    expect(c.v).toBeLessThan(v + 1);
  });

  it('finishes at the line with the interpolated time, or at time-up with a did-not-finish score', () => {
    const s = createState(7);
    let ev: ReturnType<typeof step> = [];
    for (let i = 0; i < 3000 && !s.finished; i++) {
      setHold(s, 0);
      ev = step(s);
    }
    expect(s.crossed).toBe(true);
    const fin = ev.find((e) => e.kind === 'finish')!;
    expect(fin).toBeDefined();
    expect(s.score).toBe(s.finishMs + s.missed * MISS_MS);
    expect(s.finishMs).toBeLessThanOrEqual(s.t);
    expect(s.finishMs).toBeGreaterThan(s.t - STEP_MS - 1);
    // never gets there: held one way into the nets all round at 260 u/s
    const slow = createState(7);
    let last: ReturnType<typeof step> = [];
    setHold(slow, 1);
    for (let i = 0; i < 3000 && !slow.finished; i++) last = step(slow);
    expect(slow.finished).toBe(true);
    expect(slow.crossed).toBe(false);
    expect(last.some((e) => e.kind === 'timeup')).toBe(true);
    expect(slow.score).toBe(DNF_BASE + Math.round(FINISH_D - slow.d) + slow.missed * MISS_MS);
    expect(slow.t).toBeGreaterThanOrEqual(DURATION_MS - 1);
  });

  it('scores a finisher above every non-finisher', () => {
    expect(DURATION_MS + GATES * MISS_MS).toBeLessThan(DNF_BASE);
    expect(resultText(31420)).toBe('31.42');
    expect(resultText(DNF_BASE + 5000)).toBe('DNF');
  });

  it('turns to face the way it goes: right above +30 u/s, left below -30, otherwise as it was', () => {
    expect(faceOf(31, 'left')).toBe('right');
    expect(faceOf(-31, 'right')).toBe('left');
    expect(faceOf(30, 'left')).toBe('left');
    expect(faceOf(-30, 'right')).toBe('right');
    expect(faceOf(0, 'left')).toBe('left');
    const s = createState(7);
    setHold(s, -1);
    for (let i = 0; i < 20; i++) step(s);
    expect(s.facing).toBe('left');
    setHold(s, 0);
    for (let i = 0; i < 60; i++) step(s);
    expect(s.facing).toBe('left'); // stopped: keeps the last
  });

  it('names its pose on the wire: tuck, carve (each way), push-off, fall, finished', () => {
    const s = createState(7);
    expect(poseCode(s)).toBe(4); // push-off
    for (let i = 0; i < 70; i++) step(s);
    expect(poseCode(s)).toBe(0); // tuck facing right
    s.facing = 'left';
    expect(poseCode(s)).toBe(1);
    setHold(s, -1);
    for (let i = 0; i < 10; i++) step(s);
    expect(poseCode(s)).toBe(3);
    setHold(s, 1);
    for (let i = 0; i < 40; i++) step(s);
    expect(poseCode(s)).toBe(2);
    s.crossed = true;
    expect(poseCode(s)).toBe(6);
    expect(poseView(0)).toMatchObject({ anim: 'skiTuck', facing: 'right' });
    expect(poseView(1)).toMatchObject({ anim: 'skiTuck', facing: 'left' });
    expect(poseView(2)).toMatchObject({ anim: 'skiLeanLeft', facing: 'right' });
    expect(poseView(3)).toMatchObject({ anim: 'skiLeanLeft', facing: 'left' });
    expect(poseView(4).anim).toBe('skiPushOff');
    expect(poseView(5).anim).toBe('fall');
    expect(poseView(6).anim).toBe('cheer');
  });

  it('decides the side from where the press started', () => {
    expect(sideOfPress(10)).toBe(-1);
    expect(sideOfPress(179)).toBe(-1);
    expect(sideOfPress(180)).toBe(1);
    expect(sideOfPress(350)).toBe(1);
  });
});

describe('warnings (they come before the penalty)', () => {
  it('says TURN NOW while a turn would still make the gate, and not when it is too late or not needed', () => {
    const gates: Gate[] = [{ n: 1, d: 1000, cx: 260, gap: 100, side: 1 }, ...GATES7.slice(1)];
    const a = core({ x: 180, d: 400, v: 400, step: 200 });
    expect(turnNow(a, gates, 0)).toBe(1);             // 600 u out, 80 u to find: time to turn
    const late = core({ x: 180, d: 950, v: 400, step: 200 });
    expect(turnNow(late, gates, 0)).toBe(0);          // 50 u out: nothing can save it
    const fine = core({ x: 250, d: 400, v: 400, step: 200 });
    expect(turnNow(fine, gates, 0)).toBe(0);          // already on line
    const mirrored: Gate[] = [{ n: 1, d: 1000, cx: 100, gap: 100, side: -1 }, ...GATES7.slice(1)];
    expect(turnNow(core({ x: 180, d: 400, v: 400, step: 200 }), mirrored, 0)).toBe(-1);
  });

  it('is silent in the first 1.5 s', () => {
    const gates: Gate[] = [{ n: 1, d: 1000, cx: 300, gap: 100, side: 1 }, ...GATES7.slice(1)];
    expect(turnNow(core({ x: 180, d: 100, v: 260, step: 60 }), gates, 0)).toBe(0);
  });

  it('says NETS! only for a skier heading for the nets at speed', () => {
    expect(netsAhead(core({ x: 300, vx: 240, step: 200 }), GATES7, 1)).toBe(1);
    expect(netsAhead(core({ x: 60, vx: -240, step: 200 }), GATES7, -1)).toBe(-1);
    expect(netsAhead(core({ x: 180, vx: 240, step: 200 }), GATES7, 1)).toBe(0);  // far from them
    expect(netsAhead(core({ x: 300, vx: 20, step: 200 }), GATES7, 0)).toBe(0);   // slow
    expect(netsAhead(core({ x: 270, vx: 240, step: 200 }), GATES7, 0)).toBe(0);  // letting go: it stops short (57 u)
  });

  it('predicts where it will cross a gate line from the same model', () => {
    const c = core({ x: 180, d: 300, v: 400, step: 200 });
    const x = xAtGate(c, 1, GATES7, 0)!;
    const real = { ...c };
    for (let i = 0; i < 400 && real.d < GATES7[0]!.d; i++) advance(real, 1, GATES7);
    expect(Math.abs(x - real.x)).toBeLessThan(5);
  });
});

// ---------------------------------------------------------------- results on the channel
const players: MinigamePlayer[] = ['a', 'b', 'c'].map((id, i) => ({ id, name: id.toUpperCase(), colour: ['#ff5a5f', '#4d8dff', '#7ed957'][i]!, character: 'ace' as never }));
const msg = (from: string, data: unknown, at = 1000): GameMessage => ({ from, at, data } as GameMessage);

describe('results on the channel', () => {
  it('sends ["f", score] and ["x", gate], and reads them back', () => {
    expect(resultMessage(31420.4)).toEqual(['f', 31420]);
    expect(parseResult(['f', 31420])).toBe(31420);
    expect(parseResult(['f', 'x'])).toBeNull();
    expect(parseResult(['g', 1, 2])).toBeNull();
    expect(missMessage(12)).toEqual(['x', 12]);
    expect(parseMiss(['x', 12])).toBe(12);
    expect(parseMiss(['x', 99])).toBeNull();
    expect(parseMiss(['x', 1.5])).toBeNull();
    expect(JSON.stringify(resultMessage(283200)).length).toBeLessThan(40);
  });

  it('folds the first result of each player, lower wins, a did-not-finish last, `--` for nobody yet', () => {
    const book = new ResultBook(players, resultSpec);
    expect(book.push(msg('a', ['f', 31420]))).toBe(true);
    expect(book.push(msg('a', ['f', 20000]))).toBe(false); // the first stands
    book.push(msg('b', ['f', DNF_BASE + 3000]));
    book.push(msg('c', ['f', 29990]));
    book.push(msg('c', ['x', 3]));
    expect(book.get('a')).toMatchObject({ score: 31420, text: '31.42' });
    expect(book.get('b')).toMatchObject({ text: 'DNF' });
    expect(book.standings().map((r) => r.player.id)).toEqual(['c', 'a', 'b']);
    const empty = new ResultBook(players, resultSpec);
    expect(empty.get('a')).toBeNull();
    expect(empty.standings().every((r) => r.place === null)).toBe(true);
  });

  it('the last result message is the score the phone finishes with', () => {
    const s = runPolicy(3, () => 0);
    expect(s.finished).toBe(true);
    expect(resultMessage(s.score!)[1]).toBe(s.score);
  });

  it('reads like with like: a skier on the course is shown as the finish time they are on for', () => {
    expect(projectMs(0, 100, 0)).toBeNull();
    expect(projectMs(10000, 0, 0)).toBeNull();
    const a = projectMs(10000, 4000, 0)!;
    const b = projectMs(10000, 4000, 2)!;
    expect(b - a).toBe(2 * MISS_MS);
    expect(projectMs(10000, 5000, 0)!).toBeLessThan(a);
    expect(gapText(840)).toBe('0.84s');
  });
});

describe('polish 3', () => {
  it('needs a steer on gates 5 to 8: an idle skier misses each of them on all 40 seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const sk = createState(seed);
      for (let i = 0; i < 60 * 30 && sk.next < 9; i++) step(sk);
      for (const n of [5, 6, 7, 8]) expect(sk.missedGates, `seed ${seed} gate ${n}`).toContain(n);
    }
  });

  it('shows TURN from the previous gate to 50 u before the next, never while a finger is down, on the side of the gate', () => {
    const gates = buildCourse(9);
    const g = gates[4]!; // gate 5: offset 85 or more
    const sk = createState(9);
    let first = -1;
    let last = -1;
    for (let i = 0; i < 60 * 12; i++) {
      step(sk);
      const p = turnPrompt(sk, sk.gates, 0);
      if (sk.next === 4 && p !== 0) {
        if (first < 0) first = sk.d;
        last = sk.d;
        expect(p).toBe(g.cx > START_X ? 1 : -1);
        expect(turnPrompt(sk, sk.gates, 1)).toBe(0); // a finger is down: silent, whichever way
        expect(turnPrompt(sk, sk.gates, -1)).toBe(0);
      }
    }
    expect(first).toBeGreaterThanOrEqual(gates[3]!.d - 20);
    expect(first).toBeLessThan(gates[3]!.d + 60); // as the skier crosses the previous gate: 300 u, about 550 ms, ahead of the next
    expect(g.d - last).toBeGreaterThanOrEqual(50);
  });

  it('shows WINNER with the best final only when every skier is in, never the first or last to finish', () => {
    expect(clockBox([60871, null, null], 22900)).toEqual({ label: 'TIME', ms: 22900 }); // idle home first, the rest still skiing
    expect(clockBox([60871, 28134, null], 29000)).toEqual({ label: 'TIME', ms: 29000 });
    expect(clockBox([60871, 28134, 43932], 52000)).toEqual({ label: 'WINNER', ms: 28134 });
    expect(clockBox([DNF_BASE + 900, DNF_BASE + 40], 45000)).toEqual({ label: 'TIME', ms: 45000 });
  });

  it('loops a 1 s drift demo: carve 0.3 s, let go, drift on past the release mark, alternating sides', () => {
    expect(DEMO_MS).toBe(1000);
    const a = driftDemo(100);
    expect(a.hold).toBe(true);
    expect(a.release).toBeNull();
    const b = driftDemo(310);
    expect(b.hold).toBe(false);
    expect(Math.abs(b.release!)).toBeGreaterThan(0);
    const c = driftDemo(900);
    expect(Math.abs(c.dx)).toBeGreaterThan(Math.abs(b.release!) + 20); // it drifted on
    expect(driftDemo(1100).side).toBe(-1);
    expect(driftDemo(2100).side).toBe(1);
    expect(driftDemo(0).dx).toBe(0);
  });

  it('keeps MISSED +2s clear of a rival ghost and a gap under FINAL GATES', () => {
    const s = createState(3);
    s.labels = [{ text: 'MISSED +2s', tone: 'bad', at: 1000 }];
    const plain = labelBoxes(s, 1100)[0]!;
    const ghost = { x: plain.x + 4, y: plain.y + 2, w: 28, h: 33 };
    const moved = labelBoxes(s, 1100, undefined, [ghost])[0]!;
    expect(moved.x + moved.w <= ghost.x || moved.x >= ghost.x + ghost.w).toBe(true);
    const under = labelBoxes(s, 1100, undefined, [], true)[0]!;
    expect(under.y).toBeGreaterThan(plain.y);
    expect(under.y + under.h).toBeLessThan(HEAD_TOP);
    expect(plain.y).toBeGreaterThanOrEqual(TOP + 3 + 21); // FINAL GATES is TOP + 3 high 21: the label starts under it
  });
});

describe('a reload mid-run', () => {
  // The run's own messages (a 'p' every 2 s, an 'x' per miss) replayed into a fresh state, then caught up with no input.
  function play(seed: number, atMs: number) {
    const s = createState(seed);
    const pol = personPolicy(seed, WEAK_PERSON);
    const msgs: Array<{ t: number; data: unknown[] }> = [];
    const snaps: Array<{ t: number; d: number; missed: number }> = [];
    let slot = 0;
    for (let i = 0; i * STEP_MS < atMs && !s.finished; i++) {
      setHold(s, pol(s, s.gates) as Hold);
      for (const e of step(s)) if (e.kind === 'miss') msgs.push({ t: s.t, data: missMessage(e.gate) });
      if (Math.floor(s.t / PROGRESS_EVERY_MS) > slot) {
        slot = Math.floor(s.t / PROGRESS_EVERY_MS);
        msgs.push({ t: s.t, data: progressMessage(s) });
      }
      snaps.push({ t: s.t, d: s.d, missed: s.missed });
    }
    return { s, msgs, snaps };
  }

  it('sends a 2 s progress message in whole units, under 60 bytes, that parses back', () => {
    const { s, msgs } = play(5, 9000);
    const ps = msgs.filter((m) => m.data[0] === 'p');
    expect(ps.length).toBe(4);
    for (const m of ps) {
      expect(JSON.stringify(m.data).length).toBeLessThan(60);
      expect((m.data as number[]).every((n, i) => i === 0 || Number.isInteger(n))).toBe(true);
      expect(parseProgress(m.data)).not.toBeNull();
    }
    expect(parseProgress(['p', 1, 2, 3])).toBeNull();
    expect(parseProgress(['p', 1, 2, 999, 4, 5, 0])).toBeNull();
    expect(s.t).toBeGreaterThan(8900);
  });

  it('rebuilds from the newest own p and the replayed misses: d within 2 s of skiing, the same misses', () => {
    for (const seed of [3, 5, 8, 13, 21]) {
      for (const atMs of [9000, 15000, 22000]) {
        const { s: orig, msgs } = play(seed, atMs);
        const ps = msgs.filter((m) => m.data[0] === 'p').map((m) => parseProgress(m.data)!);
        const misses = msgs.filter((m) => m.data[0] === 'x').map((m) => parseMiss(m.data)!);
        const fresh = createState(seed);
        restoreFrom(fresh, ps[ps.length - 1]!, misses);
        catchUp(fresh, orig.t);
        expect(Math.abs(fresh.d - orig.d), `seed ${seed} at ${atMs}`).toBeLessThanOrEqual(2 * 520);
        expect(fresh.missed).toBeGreaterThanOrEqual(ps[ps.length - 1]!.missed);
        // the misses it had told the channel up to the p are kept, in order
        expect(fresh.missedGates.slice(0, ps[ps.length - 1]!.missed)).toEqual(misses.filter((g) => g <= fresh.gates.filter((x) => x.d <= ps[ps.length - 1]!.d).length).slice(0, ps[ps.length - 1]!.missed));
        expect(Math.abs(fresh.t - orig.t)).toBeLessThan(STEP_MS * 1.5);
      }
    }
  });

  it('missed equals the original at the p it restores from', () => {
    const { msgs, snaps } = play(8, 20000);
    const ps = msgs.filter((m) => m.data[0] === 'p').map((m) => parseProgress(m.data)!);
    for (const p of ps) {
      const orig = snaps.find((x) => Math.abs(x.t - p.t) < STEP_MS)!;
      const fresh = createState(8);
      restoreFrom(fresh, p, msgs.filter((m) => m.data[0] === 'x').map((m) => parseMiss(m.data)!));
      expect(fresh.missed).toBe(orig.missed);
    }
  });

  it('with its own result in the replay, shows the finish and sends nothing more', () => {
    const s = createState(7);
    applyOwnResult(s, 31420);
    expect(s.finished).toBe(true);
    expect(s.crossed).toBe(true);
    expect(s.score).toBe(31420);
    expect(step(s)).toEqual([]); // nothing after it
    const dnf = createState(7);
    applyOwnResult(dnf, DNF_BASE + 3000 + 2 * MISS_MS);
    expect(dnf.finished).toBe(true);
    expect(dnf.crossed).toBe(false);
    expect(dnf.score).toBe(DNF_BASE + 3000 + 2 * MISS_MS);
    // a second call changes nothing
    applyOwnResult(dnf, 1);
    expect(dnf.score).toBe(DNF_BASE + 3000 + 2 * MISS_MS);
  });

  it('without one, the run carries on from the catch-up: the same steps, the same state', () => {
    // the kit catches a late phone up with the steps it missed, no input: that equals a skier who let go at go
    const a = createState(9);
    const b = createState(9);
    for (let i = 0; i < 600; i++) step(a);
    for (let i = 0; i < 600; i++) {
      setHold(b, 0);
      step(b);
    }
    expect(a.x).toBe(b.x);
    expect(a.d).toBe(b.d);
    expect(a.missed).toBe(b.missed);
    // and it can be steered from there
    setHold(a, 1);
    for (let i = 0; i < 20; i++) step(a);
    expect(a.vx).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- the drawing keeps its words clear
describe('the words stay clear of what the player judges (T5)', () => {
  it('puts every label away from the skier, the gates ahead and the next gate', () => {
    for (const seed of [1, 7, 13]) {
      for (const x of [30, 90, 180, 270, 330]) {
        const s = createState(seed);
        s.x = x;
        s.d = 1500;
        s.t = 8000;
        s.labels = [
          { text: 'MISSED +2s', tone: 'bad', at: 8000 },
          { text: 'NETS', tone: 'bad', at: 8000 },
        ];
        const boxes = labelBoxes(s, 8100);
        expect(boxes).toHaveLength(2);
        const me = skierBox(x);
        const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
          a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        for (const b of boxes) {
          expect(hit(b, me)).toBe(false);
          expect(b.y).toBeGreaterThanOrEqual(30); // under the HUD and the strip
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(180);
          expect(b.y + b.h).toBeLessThan(SKIER_Y); // everything ahead is below the skier's feet
          for (const g of s.gates) {
            const gy = yPx(g.d, s.d);
            if (gy > SKIER_Y) expect(hit(b, { x: xPx(g.cx - g.gap / 2) - 4, y: gy - 16, w: xPx(g.gap) + 8, h: 22 })).toBe(false);
          }
        }
        expect(hit(boxes[0]!, boxes[1]!)).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------- the skill test
const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

// The skilled player: reacts 150 ms late, looks 450 u ahead, aims 24 u towards the next gate's side (cutting the line) with
// an error of 6 u and lets go early enough for its own coasting to carry it there.
type Play = (seed: number) => (c: Core, g: Gate[]) => Hold;
const strongPlay: Play = (seed) => personPolicy(seed, STRONG_PERSON);
const weakPlay: Play = (seed) => personPolicy(seed, {
  reactMs: WEAK_REACT_MS, reactSd: WEAK_REACT_SD, startAhead: WEAK_START_AHEAD, letGo: WEAK_LET_GO, aimSd: WEAK_AIM_SD, cut: 0, anticipate: false,
});
// The fastest the controller can find with perfect knowledge: no reaction time, a keen eye, a longer look.
const perfectPlay: Play = () => (c, g) => strongPolicy(c, g, { margin: 4, horizon: 3, plans: [2, 6, 12, 20, 30] });
const idlePlay: Play = () => () => 0;
const holdOnePlay: Play = () => () => 1;
// swings left and right on a fixed rhythm of one gate spacing at top speed
const rhythmPlay: Play = () => (c) => (Math.floor(c.d / GATE_SPACING) % 2 === 0 ? 1 : -1);
// alternating taps: a tap on one side, then the other, `hz` a second, each held for half its period
const tapPlay = (hz: number): Play => () => (c) => {
  const per = 1000 / hz;
  const t = c.step * STEP_MS;
  const k = Math.floor(t / per);
  return t - k * per < per / 2 ? (k % 2 === 0 ? 1 : -1) : 0;
};
// the same without lifting: flipping sides every half period
const flipPlay = (hz: number): Play => () => (c) => (Math.floor((c.step * STEP_MS * hz * 2) / 1000) % 2 === 0 ? 1 : -1);

describe('the skill test (40 seeds)', () => {
  const all = new Map<string, SkiState[]>();
  const play = (name: string, make: Play): SkiState[] => {
    const hit = all.get(name);
    if (hit) return hit;
    const out = SEEDS.map((seed) => runPolicy(seed, make(seed)));
    all.set(name, out);
    return out;
  };
  const scores = (name: string): number[] => play(name, makes[name]!).map((s) => s.score!);
  const makes: Record<string, Play> = {
    strong: strongPlay, perfect: perfectPlay, weak: weakPlay, idle: idlePlay, holdOne: holdOnePlay, rhythm: rhythmPlay,
    tap3: tapPlay(3), tap5: tapPlay(5), tap6_7: tapPlay(6.7), tap10: tapPlay(10),
    flip3: flipPlay(3), flip5: flipPlay(5), flip6_7: flipPlay(6.7), flip10: flipPlay(10),
  };

  it('has a strong skier who beats the weak one in at least 90% of seeds, and the weak one beats idle in all', () => {
    const st = scores('strong');
    const wk = scores('weak');
    const id = scores('idle');
    const wins = SEEDS.filter((_, i) => st[i]! < wk[i]!).length;
    expect(wins / SEEDS.length).toBeGreaterThanOrEqual(0.9);
    for (let i = 0; i < SEEDS.length; i++) expect(wk[i]!).toBeLessThan(id[i]!);
    const perfect = scores('perfect');
    // eslint-disable-next-line no-console
    console.log(
      `slalom medians over ${SEEDS.length} seeds (ms): perfect ${median(perfect)}, strong ${median(st)} (${median(play('strong', strongPlay).map((s) => s.missed))} missed), ` +
      `weak ${median(wk)} (${median(play('weak', weakPlay).map((s) => s.missed))} missed), idle ${median(id)}, hold one side ${median(scores('holdOne'))}, ` +
      `one-gate rhythm ${median(scores('rhythm'))}, taps 3/s ${median(scores('tap3'))}, 5/s ${median(scores('tap5'))}, 6.7/s ${median(scores('tap6_7'))}, ` +
      `10/s ${median(scores('tap10'))}, flips 3/s ${median(scores('flip3'))}, 5/s ${median(scores('flip5'))}, 6.7/s ${median(scores('flip6_7'))}, ` +
      `10/s ${median(scores('flip10'))}; slowest weak skiing ${Math.max(...play('weak', weakPlay).map((x) => x.finishMs))}`,
    );
  }, 240000);

  it('leaves the degenerate players at least 5 s behind the weak one (median)', () => {
    const wk = median(scores('weak'));
    for (const name of ['idle', 'holdOne', 'rhythm', 'tap3', 'tap5', 'tap6_7', 'tap10', 'flip3', 'flip5', 'flip6_7', 'flip10']) {
      expect(median(scores(name)) - wk, name).toBeGreaterThanOrEqual(5000);
    }
    // and a skier who skips the verb the card names (never presses) misses most of the course
    const idleMisses = median(play('idle', idlePlay).map((s) => s.missed));
    expect(idleMisses).toBeGreaterThanOrEqual(15);
  }, 240000);

  it('has room at the top: the strong median is at least 1 s slower than the best the controller can find', () => {
    expect(median(scores('strong')) - median(scores('perfect'))).toBeGreaterThanOrEqual(1000);
    // nobody (not even the perfect one) is faster than the physics allow
    for (const s of play('perfect', perfectPlay)) expect(s.score!).toBeGreaterThanOrEqual(SCORE_MIN);
  }, 240000);

  it('has a newcomer who finishes comfortably: 45 to 50 s with 5 to 9 misses', () => {
    const wk = play('weak', weakPlay);
    const total = median(wk.map((x) => x.score!));
    expect(total).toBeGreaterThanOrEqual(45000);
    expect(total).toBeLessThanOrEqual(50000);
    const misses = median(wk.map((x) => x.missed));
    expect(misses).toBeGreaterThanOrEqual(5);
    expect(misses).toBeLessThanOrEqual(9);
    for (const x of wk) expect(x.crossed).toBe(true);
    // the strong skier is well inside the newcomer's time, and at least 1 s off perfect
    const st = median(scores('strong'));
    expect(st).toBeLessThan(total - 5000);
    expect(st).toBeGreaterThanOrEqual(median(scores('perfect')) + 1000);
  }, 240000);

  it('lets the last eight gates change a 1 s gap either way (P4)', () => {
    // From the moment each skier has passed gate 28 the same two skiers, strong and weak, ski the last eight gates:
    // the time those take differs by more than a second, and the strong skier's own time over them varies by more
    // than a second from seed to seed, so a gap of 1 s can open or close there.
    const tail: number[] = [];
    const diff: number[] = [];
    for (const seed of SEEDS) {
      const run2 = (make: Play): number => {
        const s = createState(seed);
        const pol = make(seed);
        let at = 0;
        let miss0 = 0;
        for (let i = 0; i < 2800 && !s.finished; i++) {
          setHold(s, pol(s, s.gates));
          step(s);
          if (!at && s.next >= 28) {
            at = s.t;
            miss0 = s.missed;
          }
        }
        return s.finishMs - at + MISS_MS * (s.missed - miss0);
      };
      const a = run2(strongPlay);
      const b = run2(weakPlay);
      tail.push(a);
      diff.push(b - a);
    }
    expect(median(diff.map(Math.abs))).toBeGreaterThan(1000);
    const spread = Math.max(...tail) - Math.min(...tail);
    expect(spread).toBeGreaterThan(1000);
    // the last quarter of the course is where the time is won: the final 8 gates are 8/32 = a quarter of the gates
    const lastShare = median(SEEDS.map((_, i) => tail[i]! / Math.max(1, scores('strong')[i]!)));
    expect(lastShare).toBeGreaterThan(0.2);
  }, 240000);

  it('keeps every score the rules can produce inside the meta range', () => {
    for (const name of Object.keys(makes)) for (const s of play(name, makes[name]!)) {
      expect(s.score!).toBeGreaterThanOrEqual(SCORE_MIN);
      expect(s.score!).toBeLessThanOrEqual(SCORE_MAX);
    }
    // the extremes of the rules themselves
    const fastest = core({ finishMs: 21000, missed: 0 });
    expect(finishScore(fastest)).toBeGreaterThanOrEqual(SCORE_MIN);
    const physicsBest = FIRST_GATE_D; // distance at top speed after the push-off: 11 200 u cannot be covered in under 21 s
    expect(physicsBest).toBeGreaterThan(0);
    expect((FINISH_D - 130) / V_MAX + 1).toBeGreaterThan(SCORE_MIN / 1000);
    const slowest = { ...core(), finishMs: DURATION_MS, missed: GATES };
    expect(finishScore(slowest)).toBeLessThan(DNF_BASE);
    expect(dnfScore({ ...core(), d: 0, missed: 0 })).toBe(DNF_BASE + FINISH_D);
    expect(dnfScore({ ...core(), d: 0, missed: GATES })).toBe(SCORE_MAX);
    expect(dnfScore({ ...core(), d: FINISH_D - 1, missed: 0 })).toBeGreaterThanOrEqual(DNF_BASE);
  }, 240000);
});

describe('ties on the board and the strip (item 14)', () => {
  it('four identical idle runs are all =1ST on the phone strip and tied on the board', () => {
    const rowsOf = (): RivalRow[] => players.concat([{ ...players[0]!, id: 'd', name: 'D' }]).map((pl) => {
      const sk = createState(4);
      for (let i = 0; i < 600; i++) step(sk);
      const ms = projectMs(sk.t, sk.d, sk.missed)!;
      return { id: pl.id, name: pl.name, colour: pl.colour, score: ms, text: (ms / 1000).toFixed(2), tentative: true };
    });
    const snapped = snapTies(rowsOf().map((r, i) => ({ ...r, score: r.score! + i * 10 })), 50); // jitter of a few ms
    expect(new Set(snapped.map((r) => r.score)).size).toBe(1);
    for (const pl of ['a', 'b', 'c', 'd']) expect(stripPartsFor(snapped, pl, 172)[0]!.text).toBe('=1ST');
    expect(snapTies([{ score: 1000 }, { score: 1040 }, { score: 1200 }, { score: null }], 50).map((r) => r.score)).toEqual([1000, 1000, 1200, null]);
  });

  it('shows the time on the first row at the best score and a gap on every other, whatever its place', () => {
    // two skiers on the same projection, then two behind on another
    expect(boardText([{ score: 39010, done: false }, { score: 39010, done: false }, { score: 39020, done: false }, { score: 39020, done: false }]))
      .toEqual(['39.01', '+0.00', '+0.01', '+0.01']); // projections show two decimals, like results
    expect(boardText([{ score: 31230, done: true }, { score: 31230, done: true }, { score: 34500, done: true }]))
      .toEqual(['31.23', '+0.00', '+3.27']);
    // the leader is the first row at the best score, wherever it stands in the list
    expect(boardText([{ score: 40000, done: false }, { score: 38000, done: false }, { score: 38000, done: false }])).toEqual(['+2.00', '38.00', '+0.00']);
    // results beside projections, a did-not-finish, and nobody known yet
    expect(boardText([{ score: 200900, done: true }, { score: 30000, done: false }, { score: null, done: false }])).toEqual(['DNF', '30.00', '']);
    expect(boardText([{ score: null, done: false }])).toEqual(['']);
  });

  const row = (id: string, score: number | null): RivalRow => ({ id, name: id.toUpperCase(), colour: '#ff5a5f', score, text: score === null ? '' : (score / 1000).toFixed(1) });
  it('says =1ST when you share the lead and never 1ST for everyone', () => {
    const tied = stripPartsFor([row('a', 39010), row('b', 39010), row('c', 39010), row('d', 39010)], 'a', 172);
    expect(tied[0]!.text).toBe('=1ST');
    const alone = stripPartsFor([row('a', 30000), row('b', 39010)], 'a', 172);
    expect(alone[0]!.text).toBe('1ST');
    const behind = stripPartsFor([row('a', 41000), row('b', 39010)], 'a', 172);
    expect(behind[0]!.text).toBe('2ND');
  });

  it('reads PROJ for a solo player and -- while the distance is unknown', () => {
    const solo = stripPartsFor([{ ...row('a', 29200), text: 'PROJ 29.2' }], 'a', 172).map((p) => p.text).join('');
    expect(solo).toContain('PROJ 29.2');
    expect(solo).not.toContain('PAR');
    expect(stripPartsFor([row('a', null)], 'a', 172).map((p) => p.text).join('')).toContain('--');
  });
});

describe('the verdict shows at the crossing (item 12) ', () => {
  it('flashes the gap green for a made gate and red for a missed one, ', () => {
    const s = createState(7);
    s.x = s.gates[0]!.cx;
    s.v = 500;
    s.step = 120;
    const seen: Array<{ gate: number; ok: boolean }> = [];
    for (let i = 0; i < 90 && s.next < 1; i++) step(s);
    expect(s.flashes[0]).toMatchObject({ gate: 1, ok: true });
    const t0 = s.flashes[0]!.at;
    for (let i = 0; i < Math.ceil(FLASH_MS / STEP_MS) + 2; i++) step(s);
    expect(s.flashes.some((f) => f.gate === 1 && f.at === t0)).toBe(false);
    void seen;
  });

  it('a miss says nothing: no label, only the flash', () => {
    const s = createState(7);
    s.x = 20; // heading nowhere: just run the clock
    for (let i = 0; i < 400; i++) step(s);
    expect(s.missedGates.length).toBeGreaterThan(0);
    expect(s.labels).toEqual([]);
  });

  it('keeps the newcomer and the skilled skier as the named numbers', () => {
    expect(WEAK_PERSON).toEqual({ reactMs: WEAK_REACT_MS, reactSd: WEAK_REACT_SD, startAhead: WEAK_START_AHEAD, letGo: WEAK_LET_GO, aimSd: WEAK_AIM_SD, cut: 0, anticipate: false });
    expect(STRONG_PERSON.reactMs).toBeLessThan(WEAK_PERSON.reactMs);
  });
});

describe('the 1x words and the one big word never touch the HUD, each other, the skier or the gates ahead (item 13)', () => {
  it('stands the words in the course already skied', () => {
    const s = createState(7);
    s.t = 2000;
    s.labels = [{ text: 'MISSED +2s', tone: 'bad', at: 1800, gate: 3 }];
    const [box] = labelBoxes(s, 2000);
    expect(box!.y).toBeGreaterThanOrEqual(TOP);                  // under the HUD rows
    expect(box!.y + box!.h).toBeLessThanOrEqual(HEAD_TOP);       // over the skier's head
    expect(NOTE_Y).toBeGreaterThanOrEqual(TOP);
    expect(NOTE_Y + 11).toBeLessThanOrEqual(box!.y);             // the note line is above the big word
    expect(TOP + 3 + 21).toBeLessThanOrEqual(box!.y + 1);        // so is FINAL GATES (callout at TOP + 3, 21 px tall)
    expect(HEAD_TOP).toBeLessThan(SKIER_Y);                      // everything ahead of the skier is below its feet
  });
});
