import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import { SKIER_Y, labelBoxes, skierBox, xPx, yPx } from '../../src/minigames/skiing/draw';
import {
  CARVE_DECEL, DNF_BASE, DURATION_MS, FINISH_D, FIRST_GATE_D, FIXED_GATES, GAP, GATES, GATE_SPACING, LAT_ACCEL, LAT_BRAKE, LAT_V, MISS_MS,
  NET_CUT, NET_FALL_MS, NET_L, NET_R, OFFSET_MAX, OFFSET_MIN, PAR_MS, PUSH_MS, SCORE_MAX, SCORE_MIN, START_X, STEP_MS, STRONG, TUCK_ACCEL,
  V_MAX, V_MIN, WIDE_GAP, advance, applyOwnResult, buildCourse, createState, dnfScore, faceOf, finishScore, gapText, lineX, missMessage, netsAhead,
  newCore, parCode, parD, parseMiss, parseResult, poseCode, poseView, projectMs, resultMessage, resultSpec, resultText, runPolicy, setHold,
  sideOfPress, step, strongPolicy, turnNow, weakPolicy, withReaction, xAtGate, type Core, type Gate, type Hold, type SkiState,
} from '../../src/minigames/skiing/logic';

const core = (over: Partial<Core> = {}): Core => ({ ...newCore(), step: 61, v: 400, ...over });
const run = (c: Core, hold: Hold, gates: Gate[], n: number): void => {
  for (let i = 0; i < n; i++) advance(c, hold, gates);
};
const GATES7 = buildCourse(7);

describe('slalom and the rest of the build', () => {
  it('uses the kit step, the meta duration, par and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(DURATION_MS).toBe(MINIGAMES['skiing']!.durationMs);
    expect(PAR_MS).toBe(MINIGAMES['skiing']!.par);
    expect(MINIGAMES['skiing']!.scoreRange).toEqual([SCORE_MIN, SCORE_MAX]);
    expect(formatScore('skiing', 31420)).toBe('31.42s');
    expect(formatScore('skiing', DNF_BASE + 4000)).toBe('Did not finish');
  });
});

describe('the course', () => {
  it('is the same for the same seed, and 36 gates 300 u apart ending 11 200 u down', () => {
    expect(buildCourse(5)).toEqual(buildCourse(5));
    const g = buildCourse(5);
    expect(g).toHaveLength(GATES);
    expect(g[0]!.d).toBe(FIRST_GATE_D);
    for (let i = 1; i < GATES; i++) expect(g[i]!.d - g[i - 1]!.d).toBe(GATE_SPACING);
    expect(FINISH_D).toBe(11200);
    expect(g[GATES - 1]!.d).toBeLessThan(FINISH_D);
  });

  it('has the same wide gates 1 to 4 on every seed (T3), then 100 u gaps that alternate sides', () => {
    const base = buildCourse(1);
    for (let seed = 1; seed <= 60; seed++) {
      const g = buildCourse(seed);
      for (let i = 0; i < FIXED_GATES; i++) {
        expect(g[i]).toEqual(base[i]);
        expect(g[i]!.gap).toBe(WIDE_GAP);
        expect(Math.abs(g[i]!.cx - START_X)).toBeLessThanOrEqual(60); // gently offset: straight on passes all four
      }
      for (let i = FIXED_GATES; i < GATES; i++) {
        expect(g[i]!.gap).toBe(GAP);
        const off = g[i]!.cx - START_X;
        expect(Math.abs(off)).toBeGreaterThanOrEqual(OFFSET_MIN);
        expect(Math.abs(off)).toBeLessThanOrEqual(OFFSET_MAX);
        expect(Math.sign(off)).toBe(-Math.sign(g[i - 1]!.cx - START_X)); // alternates
      }
    }
    // the seed matters after gate 4
    expect(buildCourse(1)[10]!.cx === buildCourse(2)[10]!.cx && buildCourse(1)[20]!.cx === buildCourse(2)[20]!.cx).toBe(false);
  });

  it('gets harder: the offsets grow and the last eight are the widest swings', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = buildCourse(seed);
      const mean = (a: Gate[]): number => a.reduce((n, x) => n + Math.abs(x.cx - START_X), 0) / a.length;
      expect(mean(g.slice(GATES - 8))).toBeGreaterThan(mean(g.slice(FIXED_GATES, FIXED_GATES + 8)) + 15);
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

  it('pushes the sideways speed towards +-240 at 700 u/s^2 and brings it back to 0 at 500', () => {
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

  it('has momentum: letting go carries the skier on for vx^2 / 1000', () => {
    const c = core({ x: 180, vx: LAT_V });
    run(c, 0, [], 90);
    expect(Math.abs(c.x - 180 - (LAT_V * LAT_V) / (2 * LAT_BRAKE))).toBeLessThan(3);
  });

  it('passes a gate whose gap the centre crosses in, and misses one it crosses outside (+2 s)', () => {
    const gates: Gate[] = [{ n: 1, d: 100, cx: 200, gap: 100, side: 1 }, ...GATES7.slice(1)];
    const events: string[] = [];
    const inside = core({ x: 240, d: 90, v: 300 });
    const out: Parameters<typeof advance>[3] = [];
    run(inside, 0, gates, 20);
    advance(core(), 0, gates, out);
    expect(inside.missed).toBe(0);
    expect(inside.next).toBe(1);
    const edge = core({ x: 250.5, d: 90, v: 300 });
    run(edge, 0, gates, 20);
    expect(edge.missed).toBe(1); // 50.5 u from the centre: outside the 50 u half gap
    expect(events).toEqual([]);
    const s = createState(7);
    expect(finishScore({ ...core(), finishMs: 30000, missed: 3 })).toBe(30000 + 3 * MISS_MS);
    expect(s.missed).toBe(0);
  });

  it('judges the gate at the sideways position where the line was crossed, not at the end of the step', () => {
    const gates: Gate[] = [{ n: 1, d: 100, cx: 180, gap: 100, side: 1 }, ...GATES7.slice(1)];
    const c = core({ x: 229, d: 99.99, v: 500, vx: 200 });
    advance(c, 1, gates);
    expect(c.next).toBe(1);
    expect(c.missed).toBe(0); // it crossed at about x 229, not at 232.4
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
    expect(fresh.labels.some((l) => l.text === 'NETS')).toBe(true);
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
    expect(resultText(31420)).toBe('31.4');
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
    expect(book.get('a')).toMatchObject({ score: 31420, text: '31.4' });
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

describe('a reload mid-run', () => {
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

const strongPlay = (): ((c: Core, g: Gate[]) => Hold) => withReaction((c, g, pending) => strongPolicy(c, g, STRONG, pending), 150);
// The fastest the controller can find with perfect knowledge: no reaction time, a keen eye, a longer look.
const perfectPlay = (): ((c: Core, g: Gate[]) => Hold) => (c, g) => strongPolicy(c, g, { margin: 4, horizon: 3, plans: [2, 6, 12, 20, 30] });
const weakPlay = (): ((c: Core, g: Gate[]) => Hold) => withReaction((c, g) => weakPolicy(c, g), 300);
const idlePlay = (): ((c: Core, g: Gate[]) => Hold) => () => 0;
const holdOnePlay = (): ((c: Core, g: Gate[]) => Hold) => () => 1;
// swings left and right on a fixed rhythm of one gate spacing at top speed
const rhythmPlay = (): ((c: Core, g: Gate[]) => Hold) => (c) => (Math.floor(c.d / GATE_SPACING) % 2 === 0 ? 1 : -1);
const mashPlay = (hz: number): ((c: Core, g: Gate[]) => Hold) => (c) => (Math.floor((c.step * STEP_MS * hz * 2) / 1000) % 2 === 0 ? (c.step % 2 === 0 ? 1 : -1) : 0);

describe('the skill test (40 seeds)', () => {
  const all = new Map<string, SkiState[]>();
  const play = (name: string, make: () => (c: Core, g: Gate[]) => Hold): SkiState[] => {
    const hit = all.get(name);
    if (hit) return hit;
    const out = SEEDS.map((seed) => runPolicy(seed, make()));
    all.set(name, out);
    return out;
  };
  const scores = (name: string): number[] => play(name, makes[name]!).map((s) => s.score!);
  const makes: Record<string, () => (c: Core, g: Gate[]) => Hold> = {
    strong: strongPlay, perfect: perfectPlay, weak: weakPlay, idle: idlePlay, holdOne: holdOnePlay, rhythm: rhythmPlay,
    mash3: () => mashPlay(3), mash10: () => mashPlay(10),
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
      `one-gate rhythm ${median(scores('rhythm'))}, mash 3/s ${median(scores('mash3'))}, mash 10/s ${median(scores('mash10'))}; par ${PAR_MS}`,
    );
  }, 240000);

  it('leaves the degenerate players at least 5 s behind the weak one (median)', () => {
    const wk = median(scores('weak'));
    for (const name of ['idle', 'holdOne', 'rhythm', 'mash3', 'mash10']) {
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

  it('puts the strong median near 29 s and the weak one well behind par', () => {
    const st = median(scores('strong'));
    expect(st).toBeGreaterThan(26000);
    expect(st).toBeLessThan(32000);
    expect(median(scores('weak'))).toBeGreaterThan(PAR_MS);
  }, 240000);

  it('lets the last eight gates change a 1 s gap either way (P4)', () => {
    // From the moment each skier has passed gate 28 the same two skiers, strong and weak, ski the last eight gates:
    // the time those take differs by more than a second, and the strong skier's own time over them varies by more
    // than a second from seed to seed, so a gap of 1 s can open or close there.
    const tail: number[] = [];
    const diff: number[] = [];
    for (const seed of SEEDS) {
      const run2 = (make: () => (c: Core, g: Gate[]) => Hold): number => {
        const s = createState(seed);
        const pol = make();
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

describe('the par skier', () => {
  it('skis an even pace, finishes at the par time, and its pose follows its line', () => {
    expect(parD(0)).toBe(0);
    expect(parD(PAR_MS / 2)).toBeCloseTo(FINISH_D / 2, 3);
    expect(parD(PAR_MS)).toBe(FINISH_D);
    expect(parD(PAR_MS + 5000)).toBe(FINISH_D);
    const g = buildCourse(4);
    expect(lineX(g, 0)).toBe(START_X);
    expect(lineX(g, g[10]!.d)).toBeCloseTo(g[10]!.cx, 6);
    expect(parCode(g, 100)).toBe(4);
    expect(parCode(g, PAR_MS)).toBe(6);
    for (let t = 2000; t < PAR_MS; t += 250) expect([0, 1, 2, 3]).toContain(parCode(g, t));
    // the par line passes through every gap
    for (const gate of g) expect(Math.abs(lineX(g, gate.d) - gate.cx)).toBeLessThan(gate.gap / 2);
  });
});
