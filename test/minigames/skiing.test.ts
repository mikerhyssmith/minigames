import { describe, expect, it } from 'vitest';

import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  DEMO_MS, HEAD_TOP, PX_PER_D, SKIER_Y, TOP, gateXs, labelBoxes, tapDemo, xPx, yPx,
} from '../../src/minigames/skiing/draw';
import { PX_H, PX_W } from '../../src/minigames/pixel';
import {
  BOOST_MAX, CARVE, CLOSE_U, CLUMSY, COURSE_MAX, DNF_BASE, DURATION_MS, EASY_GATES, EXPERT, FIRST_GATE_D, GAP_EASY,
  GAP_FIRST, GAP_LAST, GATES, GATE_TOL, GOOD, MISS_SLOW, NET_CLEAR, NET_L, NET_R, PROGRESS_EVERY_MS, SCORE_MAX,
  SCORE_MIN, START_X, STEP_MS, STUMBLE_MS, TURN_MS, V_END, V_START, advance, applyOwnResult, boardText, buildCourse,
  catchUp, clockBox, createState, dnfScore, finishD, gapText, gatePassed, humanPlayer, idlePlayer, metronome, missMessage,
  newCore, parseMiss, parseProgress, parseResult, poseCode, poseView, progressMessage, projectMs, restoreFrom,
  resultMessage, resultSpec, resultText, runPlayer, step, tap, tapCore,
  type Core, type Gate, type Player, type StepEvent,
} from '../../src/minigames/skiing/logic';

const GATES7 = buildCourse(7);
const core = (over: Partial<Core> = {}): Core => ({ ...newCore(), step: 100, v: 400, lean: 1, ...over });
const run = (c: Core, gates: Gate[], n: number, out?: StepEvent[]): void => {
  for (let i = 0; i < n; i++) advance(c, gates, out);
};
// a course with nothing on it for a long way, for the movement itself
const EMPTY: Gate[] = [{ n: 1, d: 100000, cx: START_X, gap: 100, side: 1 }];
const gateAt = (d: number, cx: number, gap: number): Gate[] => [{ n: 1, d, cx, gap, side: 1 }, ...EMPTY];
const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]!;

describe('slalom and the rest of the build', () => {
  it('uses the kit step, the meta duration and score range, and one tap', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(DURATION_MS).toBe(MINIGAMES['skiing']!.durationMs);
    expect(MINIGAMES['skiing']!.scoreRange).toEqual([SCORE_MIN, SCORE_MAX]);
    expect(MINIGAMES['skiing']!.gesture).toBe('tap-spot');
    expect(MINIGAMES['skiing']!.instruction).toBe('Tap to turn. Go through every gate!');
    expect(formatScore('skiing', 31420)).toBe('31.42s');
    expect(formatScore('skiing', DNF_BASE + 4000)).toBe('Did not finish');
  });
});

describe('the course', () => {
  it('is seeded, alternates sides every gate and keeps clear of the netting', () => {
    expect(buildCourse(5)).toEqual(buildCourse(5));
    const shapes = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const g = buildCourse(seed);
      expect(g).toHaveLength(GATES);
      expect(g[0]!.d).toBe(FIRST_GATE_D);
      expect(finishD(g)).toBeLessThanOrEqual(COURSE_MAX);
      for (let i = 0; i < GATES; i++) {
        expect(g[i]!.side).toBe(Math.sign(g[i]!.cx - START_X));
        if (i) expect(g[i]!.side).toBe(-g[i - 1]!.side);
        expect(g[i]!.cx - g[i]!.gap / 2).toBeGreaterThan(NET_L);
        expect(g[i]!.cx + g[i]!.gap / 2).toBeLessThan(NET_R);
      }
      shapes.add(g.slice(EASY_GATES).map((x, i) => x.d - g[i + EASY_GATES - 1]!.d).join(','));
    }
    expect(shapes.size).toBeGreaterThan(10); // the sections come in different orders
  });

  it('starts wide and slow, then has double gates, long traverses and tight runs', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = buildCourse(seed);
      for (let i = 0; i < EASY_GATES; i++) expect(g[i]!.gap).toBe(GAP_EASY);
      expect(g[EASY_GATES]!.gap).toBeLessThanOrEqual(GAP_FIRST);
      expect(g[GATES - 1]!.gap).toBe(GAP_LAST);
      const down = g.slice(EASY_GATES).map((x, i) => x.d - g[i + EASY_GATES - 1]!.d);
      expect(Math.min(...down)).toBeLessThanOrEqual(230); // quick ones
      expect(Math.max(...down)).toBeGreaterThanOrEqual(310); // and long ones
    }
  });

  it('shows the next three gates below the skier, pole tops at least', () => {
    const POLE = 18; // px a pole stands above its gate's row
    const ahead = (PX_H - SKIER_Y + POLE) / PX_PER_D;
    for (let seed = 1; seed <= 100; seed++) {
      const g = buildCourse(seed);
      for (let i = 0; i + 2 < GATES; i++) expect(g[i + 2]!.d - (i ? g[i - 1]!.d : 0)).toBeLessThanOrEqual(ahead);
    }
  });
});

describe('the skier', () => {
  it('is always carving, and one tap swaps the carve within about 200 ms: an S, not a zigzag', () => {
    const c = core({ lean: 1, dir: 1, x: 100 });
    run(c, EMPTY, 30);
    expect(c.lean).toBe(1);
    expect(c.x).toBeGreaterThan(100);
    tapCore(c);
    const leans: number[] = [];
    for (let i = 0; i < 20; i++) {
      advance(c, EMPTY);
      leans.push(c.lean);
    }
    const swapped = (leans.findIndex((l) => l === -1) + 1) * STEP_MS;
    expect(swapped).toBeGreaterThanOrEqual(150);
    expect(swapped).toBeLessThanOrEqual(250);
    expect(Math.abs(swapped - TURN_MS)).toBeLessThanOrEqual(STEP_MS * 1.5);
    expect(leans[0]!).toBeLessThan(1); // felt on the very next step
    expect(leans.filter((l) => l > -0.9 && l < 0.9).length).toBeGreaterThanOrEqual(6); // rounded
  });

  it('carves at the same angle at any speed', () => {
    for (const d of [0, 6000, 11000]) {
      const c = core({ d, x: 100 });
      advance(c, EMPTY);
      const x0 = c.x;
      const d0 = c.d;
      run(c, EMPTY, 10);
      expect((c.x - x0) / (c.d - d0)).toBeCloseTo(CARVE, 2);
    }
  });

  it('slides on the netting, losing speed, and one tap leaves it', () => {
    const c = core({ x: NET_R - 1, boost: 80 });
    const out: StepEvent[] = [];
    run(c, EMPTY, 30, out);
    expect(out.filter((e) => e.kind === 'net')).toHaveLength(1);
    expect(c.x).toBe(NET_R);
    expect(c.onNet).toBe(true);
    expect(c.boost).toBeLessThan(80);
    expect(c.v).toBeLessThan(V_START * 0.6);
    tapCore(c);
    run(c, EMPTY, 30);
    expect(c.onNet).toBe(false);
    expect(c.x).toBeLessThan(NET_R - NET_CLEAR);
  });

  it('faces and falls on the wire as it does on the snow', () => {
    const s = createState(7);
    expect(poseCode(s)).toBe(4);
    for (let i = 0; i < 40; i++) step(s);
    expect(poseView(poseCode(s)).facing).toBe(s.dir > 0 ? 'right' : 'left');
    const way = s.dir;
    tap(s);
    expect(poseView(poseCode(s)).facing).toBe(way > 0 ? 'left' : 'right');
    s.netAt = s.step;
    expect(poseView(poseCode(s)).anim).toBe('fall');
    s.crossed = true;
    expect(poseView(poseCode(s)).anim).toBe('cheer');
  });
});

describe('pass and miss', () => {
  it('is judged where the line is crossed, by the same function the poles are drawn from (400 cases)', () => {
    for (let k = 0; k < 400; k++) {
      const g = buildCourse(1 + (k % 20))[k % GATES]!;
      const x = g.cx - g.gap / 2 - 14 + ((g.gap + 28) * ((k * 37) % 101)) / 100;
      // the skier arrives at x on the gate's row, going straight down
      const c = core({ x, d: g.d - 2, lean: 0, dir: 1 });
      c.lean = 0;
      const gates = gateAt(g.d, g.cx, g.gap);
      const x0 = c.x;
      advance(c, gates);
      const at = x0 + (c.x - x0) * ((g.d - (g.d - 2)) / (c.d - (g.d - 2)));
      expect(c.missed === 0).toBe(gatePassed(at, g));
      const [xl, xr] = gateXs(g);
      const px = xPx(at);
      if (c.missed === 0) {
        // never called a pass when the skier's middle is drawn clear outside a pole (the pole is 5 px wide)
        expect(px).toBeGreaterThanOrEqual(xl - 2);
        expect(px).toBeLessThanOrEqual(xr + 2);
      } else {
        // never called a miss when drawn inside the poles
        expect(px <= xl + 1 || px >= xr - 1).toBe(true);
      }
    }
    expect(gatePassed(200 + 50 + GATE_TOL, { n: 1, d: 0, cx: 200, gap: 100, side: 1 })).toBe(true);
    expect(gatePassed(200 + 50 + GATE_TOL + 0.1, { n: 1, d: 0, cx: 200, gap: 100, side: 1 })).toBe(false);
  });

  it('crosses the gate with the skier drawn at its row', () => {
    const g = GATES7[3]!;
    expect(yPx(g.d, g.d)).toBe(SKIER_Y);
  });
});

describe('speed', () => {
  it('is built by clean gates, a close pass building more', () => {
    const mid = core({ x: 180, d: 90, lean: 0, dir: 1 });
    const wide = gateAt(100, 180, 160);
    advance(mid, wide);
    run(mid, wide, 3);
    const near = core({ x: 180 + 80 - CLOSE_U / 2, d: 90, lean: 0, dir: 1 });
    run(near, wide, 4);
    expect(mid.streak).toBe(1);
    expect(mid.boost).toBeGreaterThan(0);
    expect(near.boost).toBeGreaterThan(mid.boost);
    expect(near.boost).toBeLessThanOrEqual(BOOST_MAX);
  });

  it('makes the snow pass faster: start, middle and end of a good run', () => {
    const thirds: number[][] = [[], [], []];
    for (let seed = 1; seed <= 10; seed++) {
      const s = createState(seed);
      const p = humanPlayer(seed, GOOD);
      while (!s.finished) {
        if (p(s, s.gates)) tap(s);
        step(s);
        if (s.t > 1000 && s.slow === 1 && !s.finished) thirds[Math.min(2, Math.floor((3 * s.d) / s.end))]!.push(s.v * PX_PER_D);
      }
    }
    const [a, b, c] = thirds.map(median) as [number, number, number];
    console.log(`slalom px/s: start ${a.toFixed(0)}, middle ${b.toFixed(0)}, end ${c.toFixed(0)}`);
    expect(a).toBeGreaterThan(V_START * PX_PER_D - 1);
    expect(b).toBeGreaterThan(a * 1.3);
    expect(c).toBeGreaterThan(b * 1.15);
    expect(c).toBeLessThan((V_END + BOOST_MAX) * PX_PER_D + 1);
  });

  it('loses about a second to a missed gate, there and then', () => {
    const costs: number[] = [];
    for (let seed = 1; seed <= 15; seed++) {
      const plan = buildCourse(seed);
      const blocked = plan.map((g, i) => (i === 20 ? { ...g, cx: -500 } : g));
      const time = (judge: Gate[]): number => {
        const c = newCore(plan[0]!.side);
        const p = humanPlayer(seed, { ...EXPERT, sdMs: 0 });
        while (c.finishMs < 0 && c.step < 3000) {
          if (p(c, plan)) tapCore(c);
          advance(c, judge);
        }
        return c.finishMs;
      };
      costs.push(time(blocked) - time(plan));
    }
    expect(median(costs)).toBeGreaterThan(700);
    expect(median(costs)).toBeLessThan(1400);
    expect(MISS_SLOW).toBeLessThan(0.5);
  });

  it('is never hopeless: off the netting, at most one more gate missed, then through', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const gates = buildCourse(seed);
      for (let i = 8; i < GATES - 4; i += 7) {
        for (const side of [-1, 1] as const) {
          // slid into a net just after gate i
          const c: Core = { ...newCore(side), step: 600, d: gates[i]!.d + 1, x: side > 0 ? NET_R : NET_L, onNet: true, next: i + 1 };
          const p = humanPlayer(seed, { ...GOOD, sdMs: 0 });
          let missed = 0;
          let through = false;
          while (!through && c.next < GATES) {
            if (p(c, gates)) tapCore(c);
            const out: StepEvent[] = [];
            advance(c, gates, out);
            missed += out.filter((e) => e.kind === 'miss').length;
            through = out.some((e) => e.kind === 'pass');
          }
          expect(through, `seed ${seed} gate ${i} side ${side}`).toBe(true);
          expect(missed, `seed ${seed} gate ${i} side ${side}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('the end of a run', () => {
  it('scores the time, or the units left at time-up', () => {
    const s = runPlayer(7, humanPlayer(7, EXPERT));
    expect(s.crossed).toBe(true);
    expect(s.score).toBe(s.finishMs);
    expect(s.score!).toBeGreaterThanOrEqual(SCORE_MIN);
    const i = runPlayer(7, idlePlayer);
    expect(i.crossed).toBe(false);
    expect(i.score).toBe(dnfScore(i, i.gates));
    expect(i.score!).toBeGreaterThan(DNF_BASE);
    expect(i.t).toBeLessThanOrEqual(DURATION_MS + STEP_MS);
    expect(resultText(31420)).toBe('31.42');
    expect(resultText(DNF_BASE + 500)).toBe('DNF');
  });
});

describe('who wins (30 seeds; lower is better)', () => {
  const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
  const play = (make: (seed: number) => Player) => SEEDS.map((seed) => runPlayer(seed, make(seed)));
  const med = (make: (seed: number) => Player): number => median(play(make).map((s) => s.score!));

  it('expert, then good, then clumsy, then a metronome; masher and idle far behind', () => {
    const expert = med((s) => humanPlayer(s, EXPERT));
    const good = med((s) => humanPlayer(s, GOOD));
    const middling = med((s) => humanPlayer(s, { ...GOOD, sdMs: 80 }));
    const clumsy = play((s) => humanPlayer(s, CLUMSY));
    const c = median(clumsy.map((s) => s.score!));
    // the best fixed rhythm found by a search over periods and first taps
    const metro = Math.min(...[500, 520, 540, 580].flatMap((p) => [200, 400, 600, 800].map((f) => med(() => metronome(p, f)))));
    const masher = med(() => metronome(80));
    const idle = med(() => idlePlayer);
    console.log(`slalom ms: expert ${expert}, good ${good}, 80 ms ${middling}, clumsy ${c}, metronome ${metro}, masher ${masher}, idle ${idle}`);
    expect(good - expert).toBeGreaterThan(400);
    expect(middling - good).toBeGreaterThan(2000);
    expect(c - middling).toBeGreaterThan(2000);
    expect(metro - c).toBeGreaterThan(1000);
    expect(masher - c).toBeGreaterThan(8000);
    expect(idle).toBeGreaterThan(DNF_BASE);
    expect(good).toBeGreaterThan(23000);
    expect(good).toBeLessThan(28000);
    for (const s of clumsy) expect(s.score!).toBeLessThan(40000);
    // the clumsy one still goes through most of the first ten gates
    expect(median(clumsy.map((s) => 10 - s.missedGates.filter((n) => n <= 10).length))).toBeGreaterThanOrEqual(8);
  }, 60000);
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
  });

  it('folds the first result of each player, lower wins, a did-not-finish last', () => {
    const book = new ResultBook(players, resultSpec);
    expect(book.push(msg('a', ['f', 31420]))).toBe(true);
    expect(book.push(msg('a', ['f', 20000]))).toBe(false);
    book.push(msg('b', ['f', DNF_BASE + 3000]));
    book.push(msg('c', ['f', 29990]));
    expect(book.get('a')).toMatchObject({ score: 31420, text: '31.42' });
    expect(book.get('b')).toMatchObject({ text: 'DNF' });
    expect(book.standings().map((r) => r.player.id)).toEqual(['c', 'a', 'b']);
  });

  it('reads like with like: a skier on the course is shown as the finish time they are on for', () => {
    expect(projectMs(0, 100, 12000)).toBeNull();
    expect(projectMs(10000, 0, 12000)).toBeNull();
    expect(projectMs(10000, 5000, 12000)!).toBeLessThan(projectMs(10000, 4000, 12000)!);
    expect(gapText(840)).toBe('0.84s');
    expect(boardText([{ score: 30000, done: true }, { score: 30840, done: true }])).toEqual(['30.00', '+0.84']);
  });

  it('shows WINNER with the best final only when every skier is in', () => {
    expect(clockBox([60871, null, null], 22900)).toEqual({ label: 'TIME', ms: 22900 });
    expect(clockBox([30871, 28134, 33932], 42000)).toEqual({ label: 'WINNER', ms: 28134 });
    expect(clockBox([DNF_BASE + 900, DNF_BASE + 40], 45000)).toEqual({ label: 'TIME', ms: 45000 });
  });
});

describe('a reload mid-run', () => {
  function play(seed: number, atMs: number) {
    const s = createState(seed);
    const p = humanPlayer(seed, CLUMSY);
    const msgs: unknown[][] = [];
    let slot = 0;
    for (let i = 0; i * STEP_MS < atMs && !s.finished; i++) {
      if (p(s, s.gates)) tap(s);
      for (const e of step(s)) if (e.kind === 'miss') msgs.push(missMessage(e.gate));
      if (Math.floor(s.t / PROGRESS_EVERY_MS) > slot) {
        slot = Math.floor(s.t / PROGRESS_EVERY_MS);
        msgs.push(progressMessage(s));
      }
    }
    return { s, msgs };
  }

  it('rebuilds from the newest own p and the replayed misses', () => {
    for (const seed of [3, 5, 8, 13, 21]) {
      for (const atMs of [9000, 15000, 22000]) {
        const { s: orig, msgs } = play(seed, atMs);
        const ps = msgs.filter((m) => m[0] === 'p').map((m) => parseProgress(m)!);
        const last = ps[ps.length - 1]!;
        const misses = msgs.filter((m) => m[0] === 'x').map((m) => parseMiss(m)!);
        expect(JSON.stringify(msgs.find((m) => m[0] === 'p')).length).toBeLessThan(60);
        const fresh = createState(seed);
        restoreFrom(fresh, last, misses);
        expect(fresh.missed).toBe(last.missed);
        expect(fresh.missedGates).toEqual(misses.slice(0, last.missed));
        catchUp(fresh, orig.t);
        expect(Math.abs(fresh.d - orig.d)).toBeLessThan(2 * 680);
        expect(Math.abs(fresh.t - orig.t)).toBeLessThan(STEP_MS * 1.5);
      }
    }
    expect(parseProgress(['p', 1, 2, 3])).toBeNull();
    expect(parseProgress(['p', 1, 2, 999, 1, 5, 0])).toBeNull();
    expect(parseProgress(['p', 1, 2, 100, 0, 5, 0])).toBeNull();
  });

  it('with its own result in the replay, shows the finish and sends nothing more', () => {
    const s = createState(7);
    applyOwnResult(s, 31420);
    expect(s.crossed).toBe(true);
    expect(step(s)).toEqual([]);
    expect(tap(s)).toBe(false);
    const dnf = createState(7);
    applyOwnResult(dnf, DNF_BASE + 3000);
    expect(dnf.crossed).toBe(false);
    expect(dnf.d).toBe(dnf.end - 3000);
  });
});

describe('the drawing', () => {
  it('shows a tap and the skier swapping sides in rhythm before go', () => {
    for (let n = 0; n < 4; n++) {
      const way = n % 2 === 0 ? 1 : -1;
      const start = tapDemo(n * DEMO_MS);
      const end = tapDemo(n * DEMO_MS + DEMO_MS - 1);
      expect(start.lean).toBeCloseTo(-way, 1);
      expect(end.lean).toBe(way);
      expect(Math.sign(end.dx - start.dx)).toBe(way);
      expect(start.hand).toBe(600); // the hand presses as the swing begins
    }
    // no jumps, the loop included
    for (let t = 0; t < 4 * DEMO_MS; t += 16) expect(Math.abs(tapDemo(t + 16).dx - tapDemo(t).dx)).toBeLessThan(2);
  });

  it('puts FINISHED above the skier, under the HUD', () => {
    const s = runPlayer(3, humanPlayer(3, EXPERT));
    const b = labelBoxes(s)[0]!;
    expect(b.text).toBe('FINISHED');
    expect(b.y).toBeGreaterThanOrEqual(TOP);
    expect(b.y + b.h).toBeLessThan(HEAD_TOP);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(PX_W);
    expect(STUMBLE_MS).toBeGreaterThan(0);
  });
});
