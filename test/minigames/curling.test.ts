import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import { BAND_TOP, endCardBox, labelBoxes } from '../../src/minigames/curling/draw';
import {
  AIM_MS, BACK_Y, BUTTON, FRICTION, GUARD2_ID, GUARD_ID, LAST_LABEL_MS, SWEEP_EARLY_MS, placeSecondGuard, restoreFromResult, windowEnd, HACK, HOG_Y, HOUSE_REACH, HouseBook, MAX_PULL, MIN_PULL, PAR_RADIUS, PAR_SCORE,
  POWER, SHEET_L, SHEET_R, STEP_MS, STONES, STONE_R, SWEEP_FRICTION, WINDOW_MS,
  addPull, aimDirection, buildRound, createState, curlOf, houseScore, isMoving, parseResult, predict, pressDown, releaseFinger,
  resultMessage, resultSpec, restBody, step, stepBodies, stoneAt, stoneValue, throwBody, windowStart,
  type Body, type CurlingEvent, type CurlingState, type Point,
} from '../../src/minigames/curling/logic';

// ---------------------------------------------------------------- helpers
function runFor(s: CurlingState, ms: number): CurlingEvent[] {
  const out: CurlingEvent[] = [];
  const n = Math.round(ms / STEP_MS);
  for (let i = 0; i < n; i++) out.push(...step(s));
  return out;
}

// Pull back by `pull` and let go now, then slide until the stone is at rest (the result phase or the end).
function throwStone(s: CurlingState, pull: Point, sweepFromMs?: number): CurlingEvent[] {
  pressDown(s);
  addPull(s, pull.x, pull.y);
  releaseFinger(s, s.t);
  const events: CurlingEvent[] = [];
  for (let i = 0; i < 4000 && s.phase !== 'result' && s.phase !== 'done'; i++) {
    if (s.phase === 'travel' && sweepFromMs !== undefined && s.t - s.launchedAt >= sweepFromMs) s.sweeping = true;
    events.push(...step(s));
  }
  return events;
}

// A straight pull of this length.
const pullOf = (len: number): Point => ({ x: 0, y: len });
// The pull that, with no curl and no sweep, stops a stone `range` u up the sheet.
const pullForRange = (range: number): number => Math.sqrt(2 * FRICTION * range) / POWER;

// A stone thrown straight up with no curl, alone on the sheet, stepped to rest.
function slide(pull: Point, curl: number, sweepFrom?: number, others: Body[] = []): { b: Body; bodies: Body[]; ms: number } {
  const b = throwBody(0, pull, curl)!;
  const bodies = [...others, b];
  let n = 0;
  while (n < 3000 && bodies.some(isMoving)) {
    stepBodies(bodies, b, sweepFrom !== undefined && n * STEP_MS >= sweepFrom, STEP_MS);
    n++;
  }
  return { b, bodies, ms: n * STEP_MS };
}

// ---------------------------------------------------------------- constants and meta
describe('curling and the rest of the build', () => {
  it('uses the kit step, the meta par and the meta duration', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(PAR_SCORE).toBe(MINIGAMES['curling']!.par);
    expect(STONES * WINDOW_MS).toBeLessThan(MINIGAMES['curling']!.durationMs);
    expect(formatScore('curling', 212)).toBe('212 pts');
  });

  it('a par stone is worth 45, so four of them are the par of 180', () => {
    expect(stoneValue({ x: BUTTON.x, y: BUTTON.y - PAR_RADIUS })).toBe(45);
    expect(4 * 45).toBe(PAR_SCORE);
  });
});

// ---------------------------------------------------------------- the round from the seed
describe('curling round', () => {
  it('is the same for the same seed and covers the stated ranges', () => {
    expect(buildRound(5)).toEqual(buildRound(5));
    const sides = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      const r = buildRound(seed);
      expect(r.guard.y).toBeGreaterThanOrEqual(270);
      expect(r.guard.y).toBeLessThanOrEqual(300);
      const off = Math.abs(r.guard.x - BUTTON.x);
      expect(off).toBeGreaterThanOrEqual(40);
      expect(off).toBeLessThanOrEqual(70);
      sides.add(Math.sign(r.guard.x - BUTTON.x));
      expect(r.curl).toHaveLength(STONES);
      expect(r.curl[0]).toBeGreaterThan(0);
      expect(r.curl[0]).toBeLessThan(14); // stone 1 is gentle, and to the right, whatever the seed
      for (const c of r.curl.slice(1)) expect(Math.abs(c)).toBe(14);
    }
    expect(sides.size).toBe(2);
    const curlSides = new Set<number>();
    for (let seed = 0; seed < 50; seed++) for (const c of buildRound(seed).curl.slice(1)) curlSides.add(Math.sign(c));
    expect(curlSides.size).toBe(2);
  });

  it('leaves the centre line open for stone 1 (the guard is at least 40 u off it, a stone is 24 u wide)', () => {
    for (let seed = 0; seed < 100; seed++) {
      const s = createState(seed);
      const p = predict(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
      // a straight draw reaches the house without touching the guard: it stops near the button, not knocked about
      expect(p.outcome).toBe('rest');
      expect(Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y)).toBeLessThan(40);
    }
  });
});

// ---------------------------------------------------------------- physics
describe('curling physics', () => {
  it('a straight pull with no curl and no sweep stops where v^2 / 2f says, in v / f seconds', () => {
    for (const len of [60, 80, 93.6, 100]) {
      const { b, ms } = slide(pullOf(len), 0);
      const v = len * POWER;
      expect(HACK.y - b.y).toBeCloseTo((v * v) / (2 * FRICTION), 3);
      expect(b.x).toBeCloseTo(HACK.x, 6);
      expect(ms / 1000).toBeCloseTo(v / FRICTION, 1);
    }
  });

  it('a draw to the button is about a 72% pull and 2.3 s of travel', () => {
    const len = pullForRange(HACK.y - BUTTON.y);
    expect(len / MAX_PULL).toBeGreaterThan(0.7);
    expect(len / MAX_PULL).toBeLessThan(0.74);
    const { ms } = slide(pullOf(len), 0);
    expect(ms).toBeGreaterThan(2200);
    expect(ms).toBeLessThan(2450);
  });

  it('curls towards the stated side, by about 37 u on a draw at full curl, and gently at stone 1', () => {
    const len = pullForRange(HACK.y - BUTTON.y);
    const right = slide(pullOf(len), 14).b;
    const left = slide(pullOf(len), -14).b;
    expect(right.x - HACK.x).toBeGreaterThan(30);
    expect(right.x - HACK.x).toBeLessThan(45);
    expect(left.x - HACK.x).toBeCloseTo(-(right.x - HACK.x), 6);
    const gentle = slide(pullOf(len), 8).b;
    expect(gentle.x - HACK.x).toBeGreaterThan(15);
    expect(gentle.x - HACK.x).toBeLessThan(right.x - HACK.x);
  });

  it('curls across the throw, so a stone aimed to the left curls to the right of that line', () => {
    const straight = slide(pullOf(80), 14).b;
    const angled = slide({ x: 30, y: 77 }, 14).b; // pulled to the right: thrown up and to the left
    expect(angled.x).toBeLessThan(straight.x);
  });

  it('sweeping goes further and straighter', () => {
    const len = 70;
    const plain = slide(pullOf(len), 14).b;
    const swept = slide(pullOf(len), 14, 0).b;
    expect(HACK.y - swept.y).toBeGreaterThan((HACK.y - plain.y) * 1.4); // friction 80 against 120: 1.5 times as far
    // The curl rate is 40%: at the same distance up the sheet the swept stone is far less off line.
    const at = (sweepFrom: number | undefined): number => {
      const b = throwBody(0, pullOf(len), 14)!;
      const bodies = [b];
      for (let n = 0; n < 3000 && b.y > plain.y; n++) stepBodies(bodies, b, sweepFrom !== undefined, STEP_MS);
      return b.x - HACK.x;
    };
    expect(Math.abs(at(0))).toBeLessThan(Math.abs(at(undefined)) * 0.9);
    // and sweeping late still adds distance
    const late = slide(pullOf(len), 14, 1000).b;
    expect(HACK.y - late.y).toBeGreaterThan(HACK.y - plain.y);
    expect(HACK.y - late.y).toBeLessThan(HACK.y - swept.y);
    expect(SWEEP_FRICTION).toBeLessThan(FRICTION);
  });

  it('collides as equal discs: momentum is conserved and a hit stone moves off', () => {
    const a = restBody(0, 180, 300);
    const target = restBody(1, 180, 270);
    a.vy = -200;
    const bodies = [a, target];
    for (let i = 0; i < 10; i++) stepBodies(bodies, null, false, STEP_MS);
    // 2R apart on the line of motion: they touch at once; the first step moves a into overlap, the next pass resolves it
    expect(target.vy).toBeLessThan(-150);
    expect(Math.abs(a.vy)).toBeLessThan(40);
    // momentum along the line before: -200. After the hit (before friction): about a.vy + b.vy.
    const c = restBody(0, 180, 300);
    const d = restBody(1, 180, 277);
    c.vy = -200;
    const pair = [c, d];
    stepBodies(pair, null, false, 0.001); // a tiny step: no friction to speak of
    expect(c.vy + d.vy).toBeCloseTo(-200, 0);
    expect(d.vy / -200).toBeCloseTo((1 + 0.9) / 2, 1);
  });

  it('a glancing hit sends the hit stone off along the line of centres, the thrown one off the other way', () => {
    const a = restBody(0, 180, 300);
    const target = restBody(1, 195, 280); // offset to the right: the hit stone goes up and right
    a.vy = -200;
    const bodies = [a, target];
    for (let i = 0; i < 4; i++) stepBodies(bodies, null, false, STEP_MS);
    expect(target.vx).toBeGreaterThan(20);
    expect(target.vy).toBeLessThan(-50);
    expect(a.vx).toBeLessThan(0); // the thrown stone is deflected away
  });

  it('a thrown stone that hits the guard moves it, and the guard slides without curling', () => {
    const guard = restBody(GUARD_ID, 180, 292);
    const { b, bodies } = slide(pullOf(90), 0, undefined, [guard]);
    expect(guard.y).toBeLessThan(292 - 20);
    expect(b.y).toBeGreaterThan(guard.y);
    expect(bodies.some(isMoving)).toBe(false);
    expect(guard.curling).toBe(false);
  });

  it('takes a stone off the sheet at the back line and at a side line (OUT)', () => {
    const back = throwBody(0, pullOf(MAX_PULL), 0)!;
    const removed = [];
    const bodies = [back];
    for (let i = 0; i < 200 && bodies.length; i++) removed.push(...stepBodies(bodies, back, false, STEP_MS));
    expect(removed).toHaveLength(1);
    expect(removed[0]!.y).toBeLessThan(BACK_Y);
    expect(removed[0]!.y).toBeGreaterThan(BACK_Y - 8);

    const side = throwBody(0, { x: -80, y: 60 }, 0)!; // thrown up and to the right, hard
    const out = [];
    const sb = [side];
    for (let i = 0; i < 300 && sb.length; i++) out.push(...stepBodies(sb, side, false, STEP_MS));
    expect(out).toHaveLength(1);
    expect(out[0]!.x + STONE_R).toBeGreaterThanOrEqual(SHEET_R);
    expect(out[0]!.y).toBeGreaterThan(BACK_Y); // it left by the side, not the back

    // a stone resting 13 u from a side line is not touching it: it stays
    const near = restBody(0, SHEET_L + STONE_R + 1, 200);
    const keep = [near];
    stepBodies(keep, null, false, STEP_MS);
    expect(keep).toHaveLength(1);
  });

  it('a hit stone knocked off the sheet is removed too', () => {
    const guard = restBody(GUARD_ID, 180 - 20, 120);
    const a = restBody(0, 180 - 5, 150);
    a.vy = -250;
    const bodies = [a, guard];
    const removed = [];
    for (let i = 0; i < 120 && bodies.some(isMoving); i++) removed.push(...stepBodies(bodies, null, false, STEP_MS));
    expect(removed.map((r) => r.id)).toContain(GUARD_ID);
  });

  it('predict is exactly what the real throw does, with the stones on the sheet in the way', () => {
    const s = createState(9);
    const pull = { x: 6, y: 92 };
    const pr = predict(s, pull, 900);
    pressDown(s);
    addPull(s, pull.x, pull.y);
    releaseFinger(s, s.t);
    while (s.phase !== 'result') {
      if (s.phase === 'travel' && s.t - s.launchedAt >= 900 - STEP_MS / 2 && !s.sweeping) s.sweeping = true;
      step(s);
    }
    const b = s.thrown ?? s.bodies.find((x) => x.id === 0);
    const at = b ?? s.bodies.find((x) => x.id === 0);
    if (pr.outcome === 'rest') {
      expect(s.outcomes[0]).toBe('rest');
      expect(at!.x).toBeCloseTo(pr.x, 0);
      expect(at!.y).toBeCloseTo(pr.y, 0);
      expect(s.points[0]).toBe(pr.value);
      expect(s.total).toBe(pr.total);
    } else {
      expect(s.outcomes[0]).toBe(pr.outcome);
    }
  });
});

// ---------------------------------------------------------------- hog and out
describe('curling hog and out', () => {
  it('removes a thrown stone that stops before fully crossing the hog line (HOG) and keeps one that has', () => {
    const s = createState(2);
    // Stops with its rear edge short of the hog line: centre y > 378
    const ev = throwStone(s, pullOf(pullForRange(HACK.y - (HOG_Y - STONE_R) - 12)));
    expect(ev.filter((e) => e.kind === 'result')).toEqual([{ kind: 'result', k: 0, outcome: 'hog', value: 0 }]);
    expect(s.total).toBe(0);
    expect(s.bodies.filter((b) => b.id === 0)).toHaveLength(0);
    expect(s.labels.at(-1)!.text).toBe('HOG');

    const t = createState(2);
    const ok = throwStone(t, pullOf(pullForRange(HACK.y - (HOG_Y - STONE_R) + 12)));
    expect(ok.find((e) => e.kind === 'result')).toMatchObject({ outcome: 'rest' });
    expect(t.bodies.some((b) => b.id === 0)).toBe(true);
  });

  it('a stone past the back line is OUT: it is gone, the house is worth nothing, and the word says so', () => {
    const s = createState(2);
    const ev = throwStone(s, pullOf(MAX_PULL));
    expect(ev.find((e) => e.kind === 'result')).toMatchObject({ outcome: 'out', value: 0 });
    expect(s.labels.some((l) => l.text === 'OUT')).toBe(true);
    expect(s.bodies.some((b) => b.id === 0)).toBe(false);
  });

  it('knocking your own earlier stone off the sheet takes its points away', () => {
    const s = createState(2);
    s.bodies.push(restBody(0, 180, 130)); // stone 1, in the house, worth something
    s.total = houseScore([{ x: 180, y: 130 }]);
    expect(s.total).toBeGreaterThan(0);
    s.k = 1;
    s.round.curl[1] = 0; // no curl, so the throw is straight at it
    s.phase = 'aim';
    s.steps = Math.round((windowStart(1) / 1000) * 60);
    s.t = windowStart(1);
    // a hard straight throw hits it and sends it past the back line
    throwStone(s, pullOf(pullForRange(HACK.y - 100)));
    expect(s.bodies.some((b) => b.id === 0)).toBe(false);
    expect(s.labels.some((l) => l.text === 'OUT')).toBe(true);
  });
});

// ---------------------------------------------------------------- scoring
describe('curling scoring', () => {
  it('is 100 on the button, falling linearly to 0 where the stone only touches the house (84 u)', () => {
    expect(stoneValue(BUTTON)).toBe(100);
    expect(stoneValue({ x: BUTTON.x, y: BUTTON.y + 42 })).toBe(50);
    expect(stoneValue({ x: BUTTON.x + 21, y: BUTTON.y })).toBe(75);
    expect(stoneValue({ x: BUTTON.x, y: BUTTON.y - (HOUSE_REACH - 1) })).toBe(1);
    expect(stoneValue({ x: BUTTON.x, y: BUTTON.y - HOUSE_REACH })).toBe(0);
    expect(stoneValue({ x: BUTTON.x + 200, y: BUTTON.y })).toBe(0);
  });

  it('the house is the sum of your stones, not the guard, 0 to 400', () => {
    const stones = [BUTTON, BUTTON, BUTTON, BUTTON];
    expect(houseScore(stones)).toBe(400);
    expect(houseScore([])).toBe(0);
    const s = createState(1);
    expect(s.total).toBe(0);
    s.bodies.push(restBody(0, BUTTON.x, BUTTON.y), restBody(1, BUTTON.x, BUTTON.y + 42));
    expect(houseScore(s.bodies.filter((b) => b.id !== GUARD_ID))).toBe(150);
  });

  it('a thrown stone that rests in the house adds its value to the total', () => {
    const s = createState(2);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    const b = s.bodies.find((x) => x.id === 0)!;
    expect(s.points[0]).toBe(stoneValue(b));
    expect(s.total).toBe(stoneValue(b));
    expect(s.total).toBeGreaterThan(30);
  });
});

// ---------------------------------------------------------------- input
describe('curling input', () => {
  it('caps the pull and accumulates relative drag; ignores drag before a press', () => {
    const s = createState(1);
    addPull(s, 0, 60);
    expect(s.pull.y).toBe(0);
    pressDown(s);
    addPull(s, 0, 40);
    addPull(s, 0, 30);
    expect(s.pull.y).toBe(70);
    addPull(s, 0, 500);
    expect(Math.hypot(s.pull.x, s.pull.y)).toBeCloseTo(MAX_PULL);
  });

  it('aims opposite to the drag, at most 75 degrees off straight up, none for a pull under 14 u', () => {
    expect(aimDirection({ x: 0, y: 60 })!.y).toBe(-1);
    const d = aimDirection({ x: 30, y: 40 })!;
    expect(d.x).toBeCloseTo(-0.6);
    expect(d.y).toBeCloseTo(-0.8);
    expect(aimDirection({ x: 3, y: 4 })).toBeNull();
    const back = aimDirection({ x: 0, y: -60 })!; // pulled forward: thrown at the sideline, never backwards
    expect(back.y).toBeLessThan(0);
    expect(Math.abs(Math.asin(back.x)) * (180 / Math.PI)).toBeCloseTo(75, 5);
  });

  it('a pull under 14 u cancels instead of throwing, and you aim again', () => {
    const s = createState(1);
    pressDown(s);
    addPull(s, 0, MIN_PULL - 1);
    releaseFinger(s, s.t);
    expect(runFor(s, 200)).toEqual([]);
    expect(s.phase).toBe('aim');
    expect(s.pulling).toBe(false);
  });

  it('a lift that happened inside the window throws even if the step that sees it is later; one after does not', () => {
    const s = createState(1);
    pressDown(s);
    addPull(s, 0, 70);
    runFor(s, AIM_MS - 200);
    releaseFinger(s, AIM_MS - 100); // lifted 100 ms before the window closes
    expect(runFor(s, 300).map((e) => e.kind)).toContain('launch');
    const late = createState(1);
    pressDown(late);
    addPull(late, 0, 70);
    runFor(late, AIM_MS + 100);
    expect(late.outcomes[0]).toBe('slow');
    releaseFinger(late, late.t);
    expect(late.phase).toBe('result');
    expect(late.everThrown).toBe(false);
  });

  it('a press while the stone slides sweeps, and lifting stops; no input counts during the result', () => {
    const s = createState(3);
    throwStone(s, pullOf(70));
    expect(s.phase).toBe('result');
    pressDown(s);
    expect(s.pulling).toBe(false);
    expect(s.sweeping).toBe(false);
    addPull(s, 0, 80);
    expect(s.pull).toEqual({ x: 0, y: 0 });

    const t = createState(3);
    pressDown(t);
    addPull(t, 0, 70);
    releaseFinger(t, t.t);
    step(t);
    expect(t.phase).toBe('travel');
    pressDown(t);
    expect(t.sweeping).toBe(true);
    releaseFinger(t, t.t);
    expect(t.sweeping).toBe(false);
    // while aiming a press is a pull, never a sweep
    const u = createState(3);
    pressDown(u);
    expect(u.sweeping).toBe(false);
    expect(u.pulling).toBe(true);
  });
});

// ---------------------------------------------------------------- the schedule
describe('curling schedule', () => {
  it('windows open at k * 11000 whatever the player does, and stone 4 owns the end', () => {
    expect(stoneAt(0)).toBe(0);
    expect(stoneAt(10999)).toBe(0);
    expect(stoneAt(11000)).toBe(1);
    expect(stoneAt(22000)).toBe(2);
    expect(stoneAt(33000)).toBe(3);
    expect(stoneAt(44999)).toBe(3);
    expect(WINDOW_MS * STONES).toBe(44000);
  });

  it('an idle player times out at 6.5 s into each window, and every window still opens on time', () => {
    const s = createState(4);
    const results: Array<{ at: number; k: number; outcome: string }> = [];
    const opened: Array<{ k: number; t: number }> = [];
    let lastK = 0;
    while (s.phase !== 'done' && s.steps < 3000) {
      for (const e of step(s)) if (e.kind === 'result') results.push({ at: s.t, k: e.k, outcome: e.outcome });
      if (s.k !== lastK) {
        opened.push({ k: s.k, t: s.t });
        lastK = s.k;
      }
    }
    expect(results.map((r) => r.outcome)).toEqual(['slow', 'slow', 'slow', 'slow']);
    results.forEach((r, k) => expect(Math.abs(r.at - (windowStart(k) + AIM_MS))).toBeLessThan(STEP_MS + 1e-6));
    expect(opened.map((o) => o.k)).toEqual([1, 2, 3]);
    opened.forEach((o) => expect(Math.abs(o.t - windowStart(o.k))).toBeLessThan(STEP_MS + 1e-6));
    expect(s.total).toBe(0);
    expect(s.labels.some((l) => l.text === 'TOO SLOW')).toBe(true);
  });

  it('a throw takes its window: aim, travel, result, and the next stone starts when its window opens, not before', () => {
    const s = createState(4);
    runFor(s, 1000);
    const ev = throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    expect(ev.map((e) => e.kind)).toEqual(['launch', 'result']);
    expect(s.phase).toBe('result');
    runFor(s, 12000 - s.t); // window 2 is open, then
    expect(s.k).toBe(1);
    expect(s.phase).toBe('aim');
    expect(s.t).toBeGreaterThan(windowStart(1));
    // until the window opens the result holds: nothing started early
    const t = createState(4);
    runFor(t, 500);
    throwStone(t, pullOf(80));
    runFor(t, 3000);
    expect(t.k).toBe(0);
    expect(t.phase).toBe('result');
  });

  it('the last stone ends the round: phase done, no more steps count', () => {
    const s = createState(4);
    for (let k = 0; k < STONES; k++) {
      runFor(s, windowStart(k) + 500 - s.t);
      throwStone(s, pullOf(70 + 6 * k));
      if (k < STONES - 1) runFor(s, windowStart(k + 1) + 50 - s.t);
    }
    expect(s.phase).toBe('done');
    expect(step(s)).toEqual([]);
    expect(s.points.every((p) => p !== null)).toBe(true);
    expect(s.t).toBeLessThan(MINIGAMES['curling']!.durationMs);
  });

  it('a stone still sliding when the next window opens is brought to a stop where it is', () => {
    const s = createState(4);
    s.steps = Math.round((WINDOW_MS / 1000) * 60) - 2;
    s.t = (s.steps * 1000) / 60;
    s.phase = 'travel';
    const b = restBody(0, 200, 250);
    b.vx = 0;
    b.vy = -100;
    s.bodies.push(b);
    s.thrown = b;
    const ev = [...step(s), ...step(s)];
    expect(ev.map((e) => e.kind)).toEqual(['result']);
    expect(isMoving(b)).toBe(false);
  });

  it('a stone 4 thrown at the very end of its window still comes to rest before the round is over', () => {
    const worst = (MAX_PULL * POWER) / SWEEP_FRICTION; // seconds, everything swept: it has left the sheet long before
    expect(windowStart(3) + AIM_MS + worst * 1000).toBeLessThan(MINIGAMES['curling']!.durationMs + 1000);
  });

  it('plays out identically for the same seed and inputs', () => {
    const play = (): number[] => {
      const s = createState(11);
      runFor(s, 700);
      throwStone(s, { x: 12, y: 80 });
      runFor(s, windowStart(1) + 50 - s.t);
      throwStone(s, { x: -20, y: 90 }, 600);
      return [s.total, ...s.bodies.flatMap((b) => [b.x, b.y])];
    };
    expect(play()).toEqual(play());
  });
});

// ---------------------------------------------------------------- results on the channel
describe('curling results', () => {
  const P = (id: string, name: string, colour = '#ff5a8a'): MinigamePlayer => ({ id, name, colour, character: 'curler' });
  const players = [P('a', 'Mum'), P('b', 'Dad', '#4d8dff')];
  const M = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

  it('sends one message per stone with the total and every stone still in play, in whole units, under 200 bytes', () => {
    const s = createState(2);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    const msg = resultMessage(s, 0);
    expect(msg.slice(0, 3)).toEqual(['r', 1, s.total]);
    expect(msg).toHaveLength(5);
    expect(msg.slice(3).every((n) => Number.isInteger(n))).toBe(true);
    // all four stones in play: still tiny
    const four = ['r', 4, 400, 100, 100, 200, 200, 300, 300, 150, 150];
    expect(JSON.stringify(four).length).toBeLessThan(60);
    // a TOO SLOW stone still sends
    const idle = createState(2);
    runFor(idle, AIM_MS + 50);
    expect(resultMessage(idle, 0)).toEqual(['r', 1, 0]);
  });

  it('parses its own messages and refuses others', () => {
    expect(parseResult(['r', 2, 87, 180, 170, 150, 200])).toEqual({ stone: 2, total: 87, stones: [{ x: 180, y: 170 }, { x: 150, y: 200 }] });
    expect(parseResult(['g', 1, 2])).toBeNull();
    expect(parseResult(['r', 'x', 3])).toBeNull();
    expect(parseResult('r')).toBeNull();
  });

  it('feeds the leaderboard: the score is the latest total, shown as the number alone, higher wins', () => {
    const book = new ResultBook(players, resultSpec);
    expect(book.push(M('a', 1, ['r', 1, 40, 180, 170]))).toBe(true);
    expect(book.push(M('b', 2, ['r', 1, 60, 180, 150]))).toBe(true);
    expect(book.push(M('a', 3, ['r', 2, 112, 180, 170, 150, 200]))).toBe(true);
    expect(book.get('a')).toEqual({ score: 112, text: '112', attempts: 2, done: false });
    expect(book.standings().map((r) => r.player.id)).toEqual(['a', 'b']);
    // an older stone's message arriving late does not take the total back
    expect(book.push(M('a', 4, ['r', 1, 40, 180, 170]))).toBe(false);
    expect(book.get('a')!.score).toBe(112);
    expect(book.push(M('b', 5, ['r', 4, 301, 180, 170]))).toBe(true);
    expect(book.get('b')!.done).toBe(true);
    expect(book.push(M('a', 6, ['g', 180, 400]))).toBe(false); // ghosts never reach it
  });

  it('keeps each player\'s latest house, and picks the stone closest to the button that touches it', () => {
    const houses = new HouseBook();
    houses.push(M('a', 1, ['r', 1, 40, 180, 300]));
    expect(houses.best('a')).toBeNull(); // a stone outside the house is not drawn in it
    houses.push(M('a', 2, ['r', 2, 90, 180, 300, 200, 150, 150, 170]));
    const best = houses.best('a')!;
    expect(Math.hypot(best.x - BUTTON.x, best.y - BUTTON.y)).toBeLessThan(HOUSE_REACH);
    expect(best).toEqual({ x: 150, y: 170 });
    expect(houses.stones('a')).toHaveLength(3);
    expect(houses.stones('nobody')).toEqual([]);
    expect(houses.push(M('a', 3, ['r', 1, 0]))).toBe(false); // older
  });
});

// ---------------------------------------------------------------- the drawing never shows where a stone will stop
describe('curling aiming', () => {
  it('the drawing and the wiring never call predict (it is for scripted players)', () => {
    for (const f of ['index.ts', 'draw.ts', 'stage.ts']) {
      const src = readFileSync(new URL(`../../src/minigames/curling/${f}`, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n');
      // index.ts hands predict to the debug object only
      const uses = [...src.matchAll(/predict\(/g)].length;
      expect(f === 'index.ts' ? uses <= 1 : uses === 0).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- the skill test
// Three scripted players on the real rules over 40 seeds. They press, pull, lift and sweep through the same
// functions the phone's input calls, on the same fixed steps.
type Skill = 'strong' | 'weak' | 'idle';

interface Plan {
  pull: Point;
  sweepFrom?: number;
}

const aimPull = (len: number, deg: number): Point => {
  const a = (deg * Math.PI) / 180;
  return { x: -Math.sin(a) * len, y: Math.cos(a) * len };
};

// The strong player looks for the pull (power, angle, and when to start sweeping) that leaves the house worth
// most, using predict (the stones in play, both guards and the curl all counted), then throws it with human error.
// A good player does not pick a shot that only works if their hand is perfect: the best few candidates are
// re-scored over the error they will throw with (about 1.4 degrees of aim, 4% of power) and the steadiest wins.
const AIM_ERR_DEG = (8 / (HACK.y - BUTTON.y)) * (180 / Math.PI);
const POWER_ERR = 0.04;

function planStrong(s: CurlingState): Plan {
  const score = (len: number, deg: number, sweepFrom?: number): number => {
    const p = predict(s, aimPull(len, deg), sweepFrom);
    const d = Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y);
    return p.total - 0.001 * d - (p.outcome === 'rest' ? 0 : 0.5);
  };
  const steady = (len: number, deg: number, sweepFrom?: number): number => {
    const samples: Array<[number, number]> = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    return samples.reduce((n, [da, dp]) => n + score(len * (1 + dp * POWER_ERR), deg + da * AIM_ERR_DEG, sweepFrom), 0) / samples.length;
  };
  const cands: Array<{ len: number; deg: number; sw?: number; v: number }> = [];
  for (let len = 40; len <= 128; len += 4) {
    for (let deg = -27; deg <= 27; deg += 3) {
      cands.push({ len, deg, v: score(len, deg) });
      for (const sw of [500, 1100, 1700]) cands.push({ len, deg, sw, v: score(len, deg, sw) });
    }
  }
  cands.sort((a, b) => b.v - a.v);
  let best: { len: number; deg: number; sw?: number; v: number } | null = null;
  for (const c of cands.slice(0, 10)) {
    const v = steady(c.len, c.deg, c.sw);
    if (!best || v > best.v) best = { ...c, v };
  }
  const c0 = best!;
  for (let len = c0.len - 4; len <= c0.len + 4; len += 2) {
    for (let deg = c0.deg - 3; deg <= c0.deg + 3; deg += 1.5) {
      for (const ds of c0.sw === undefined ? [undefined] : [-300, 0, 300]) {
        const sw = ds === undefined ? undefined : Math.max(0, c0.sw! + ds);
        const v = steady(len, deg, sw);
        if (v > best!.v) best = { len, deg, ...(sw === undefined ? {} : { sw }), v };
      }
    }
  }
  const b = best!;
  return { pull: aimPull(b.len, b.deg), ...(b.sw === undefined ? {} : { sweepFrom: b.sw }) };
}

function playSeed(seed: number, skill: Skill, hooks: { onStep?: (s: CurlingState) => void; onResult?: (s: CurlingState, before: number) => void } = {}): { total: number; per: number[]; gain: number[]; s: CurlingState } {
  const s = createState(seed);
  const rng = createRng(seed * 7919 + 13);
  let plan: Plan | null = null;
  let acted = false;
  const delay = skill === 'strong' ? 1800 : 2600;
  const gain = [0, 0, 0, 0];
  let before = 0;
  while (s.phase !== 'done' && s.steps < 3000) {
    if (s.phase === 'aim' && skill !== 'idle') {
      if (!plan) {
        if (skill === 'strong') {
          const p = planStrong(s);
          // ±8 u of aim error at the button (about 324 u away), ±4% of power
          const err = ((rng.next() * 2 - 1) * 8) / (HACK.y - BUTTON.y);
          const lenErr = 1 + (rng.next() * 2 - 1) * 0.04;
          const len = Math.hypot(p.pull.x, p.pull.y) * lenErr;
          const deg = (Math.atan2(-p.pull.x, p.pull.y) * 180) / Math.PI + (err * 180) / Math.PI;
          plan = { pull: aimPull(len, deg), ...(p.sweepFrom === undefined ? {} : { sweepFrom: p.sweepFrom }) };
        } else {
          // straight at the button, power within ±20% of right, never sweeps
          const right = Math.sqrt(2 * FRICTION * (HACK.y - BUTTON.y)) / POWER;
          plan = { pull: pullOf(right * (1 + (rng.next() * 2 - 1) * 0.2)) };
        }
        acted = false;
      }
      if (!acted && s.t >= windowStart(s.k) + delay) {
        pressDown(s);
        addPull(s, plan.pull.x, plan.pull.y);
        releaseFinger(s, s.t);
        acted = true;
      }
    }
    if (s.phase === 'travel' && plan?.sweepFrom !== undefined && !s.sweeping && s.t - s.launchedAt >= plan.sweepFrom) pressDown(s);
    for (const e of step(s)) {
      if (e.kind === 'result') {
        gain[e.k] = s.total - before;
        hooks.onResult?.(s, before);
        before = s.total;
      }
    }
    hooks.onStep?.(s);
    if (s.phase === 'result') plan = null;
  }
  return { total: s.total, per: s.points.map((p) => p ?? 0), gain, s };
}

const median = (xs: number[]): number => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length % 2 ? a[(a.length - 1) / 2]! : (a[a.length / 2 - 1]! + a[a.length / 2]!) / 2;
};

describe('curling skill', () => {
  const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
  const strong = SEEDS.map((seed) => playSeed(seed, 'strong'));
  const weak = SEEDS.map((seed) => playSeed(seed, 'weak'));
  const idle = SEEDS.map((seed) => playSeed(seed, 'idle'));

  it('prints the three medians and the par they suggest', () => {
    const ms = median(strong.map((r) => r.total));
    const mw = median(weak.map((r) => r.total));
    const mi = median(idle.map((r) => r.total));
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    const last = mean(strong.map((r) => r.per[3]!)) / mean(strong.map((r) => r.total));
    console.log(
      `curling skill over ${SEEDS.length} seeds: strong median ${ms} (mean ${mean(strong.map((r) => r.total)).toFixed(0)}, ` +
        `min ${Math.min(...strong.map((r) => r.total))}, max ${Math.max(...strong.map((r) => r.total))}), weak median ${mw} ` +
        `(mean ${mean(weak.map((r) => r.total)).toFixed(0)}), idle median ${mi}; stone 4 is ${(last * 100).toFixed(0)}% of the strong total ` +
        `(strong per stone ${[0, 1, 2, 3].map((k) => mean(strong.map((r) => r.per[k]!)).toFixed(0)).join(', ')}; ` +
        `what each added to the house ${[0, 1, 2, 3].map((k) => mean(strong.map((r) => r.gain[k]!)).toFixed(0)).join(', ')}); ` +
        `strong beats weak in ${SEEDS.filter((_, i) => strong[i]!.total > weak[i]!.total).length}/${SEEDS.length} seeds, weak beats idle in ${SEEDS.filter((_, i) => weak[i]!.total > idle[i]!.total).length}/${SEEDS.length}; the weak median suggests a par of about ${mw}, meta's par is ${PAR_SCORE} (the strong median is ${((ms / 400) * 100).toFixed(0)}% of 400)`,
    );
    expect(mi).toBe(0);
  });

  it('strong beats weak in at least 90% of seeds', () => {
    const wins = SEEDS.filter((_, i) => strong[i]!.total > weak[i]!.total).length;
    expect(wins / SEEDS.length).toBeGreaterThanOrEqual(0.9);
  });

  it('weak beats idle in every seed', () => {
    SEEDS.forEach((seed, i) => expect(weak[i]!.total, `seed ${seed}`).toBeGreaterThan(idle[i]!.total));
  });

  it('the strong median is under 90% of 400, so there is always something left to win', () => {
    expect(median(strong.map((r) => r.total))).toBeLessThan(360);
  });

  it('the last stone is worth at least 20% of what a strong player scores', () => {
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(strong.map((r) => r.per[3]!)) / mean(strong.map((r) => r.total))).toBeGreaterThanOrEqual(0.2);
    // and its maximum is a quarter of the round: a stone on the button is 100 of 400
    expect(100 / 400).toBeGreaterThanOrEqual(0.2);
  });

  it('players stay in play the whole round: every one finishes with four results', () => {
    for (const r of [...strong, ...weak, ...idle]) {
      expect(r.s.phase).toBe('done');
      expect(r.s.outcomes.every((o) => o !== null)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- the fix round
describe('curling meta', () => {
  it('scoreRange is [0, STONES * 100]', () => {
    expect(MINIGAMES['curling']!.scoreRange).toEqual([0, STONES * 100]);
  });
});

describe('curling second guard', () => {
  it('leaves the seeded values the side guard and curl had, and puts the second guard at y 300 to 330, 45 to 60 u off centre, opposite the first guard', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = buildRound(seed);
      const rng = createRng(seed);
      const gy = 270 + rng.int(31);
      const off = 40 + rng.int(31);
      const side = rng.next() < 0.5 ? -1 : 1;
      expect(r.guard).toEqual({ x: BUTTON.x + side * off, y: gy });
      expect(r.curl[0]).toBe(8);
      for (let k = 1; k < STONES; k++) expect(r.curl[k]).toBe((rng.next() < 0.5 ? -1 : 1) * 14);
      expect(r.guard2.y).toBeGreaterThanOrEqual(300);
      expect(r.guard2.y).toBeLessThanOrEqual(330);
      expect(Math.abs(r.guard2.x - 180)).toBeGreaterThanOrEqual(45);
      expect(Math.abs(r.guard2.x - 180)).toBeLessThanOrEqual(60);
      expect(Math.sign(r.guard2.x - 180)).toBe(-side);
    }
  });

  it('joins when stone 3 opens (not before), once, and is announced then', () => {
    const s = createState(5);
    runFor(s, windowEnd(0) + 100); // stone 1 timed out, stone 2 is aiming
    expect(s.bodies.some((b) => b.id === GUARD2_ID)).toBe(false);
    expect(s.guard2At).toBeNull();
    runFor(s, windowEnd(1) - s.t + 100); // stone 3's window is open
    expect(s.k).toBe(2);
    const g = s.bodies.filter((b) => b.id === GUARD2_ID);
    expect(g).toHaveLength(1);
    expect(s.guard2At).toBe(windowStart(2));
    expect(g[0]).toMatchObject({ x: s.round.guard2.x, y: s.round.guard2.y }); // nothing in the way
    runFor(s, 12000);
    expect(s.bodies.filter((b) => b.id === GUARD2_ID)).toHaveLength(1);
    expect(s.guard2At).toBe(windowStart(2));
  });

  it('moves out from the centre line in 4 u steps to the first free spot when a stone is in the way', () => {
    const round = buildRound(5);
    const free = placeSecondGuard(round, []);
    expect({ x: free.x, y: free.y }).toEqual(round.guard2);
    const out = Math.sign(round.guard2.x - BUTTON.x);
    const blocked = placeSecondGuard(round, [restBody(0, round.guard2.x, round.guard2.y)]);
    expect(blocked.y).toBe(round.guard2.y);
    expect(blocked.x).toBe(round.guard2.x + out * 24); // 24 u apart is the first free step (two stone radii)
    const px = round.guard2.x + 10;
    const near = placeSecondGuard(round, [restBody(0, px, round.guard2.y + 10)]);
    expect(Math.abs(near.x - round.guard2.x) % 4).toBe(0);
    expect(Math.hypot(near.x - px, near.y - (round.guard2.y + 10))).toBeGreaterThanOrEqual(24);
    expect(Math.abs(near.x - BUTTON.x)).toBeGreaterThanOrEqual(Math.abs(round.guard2.x - BUTTON.x));
  });

  it('leaves the straight line from the hack to the button open', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = buildRound(seed).guard2;
      expect(Math.abs(g.x - BUTTON.x)).toBeGreaterThan(2 * STONE_R); // a stone going straight up the middle clears it
    }
  });

  it('never scores, and a thrown stone moves it like the other guard', () => {
    const s = createState(5);
    s.k = 2;
    s.steps = Math.round((windowStart(2) / 1000) * 60);
    s.t = windowStart(2);
    s.bodies.push(restBody(GUARD2_ID, BUTTON.x, BUTTON.y)); // right on the button
    expect(houseScore(s.bodies.filter((b) => b.id >= 0))).toBe(0);
    s.round.curl[2] = 0;
    s.bodies = [restBody(GUARD2_ID, 180, 330)];
    throwStone(s, pullOf(pullForRange(HACK.y - 330 + 24 + 20)));
    expect(s.bodies.find((b) => b.id === GUARD2_ID)!.y).toBeLessThan(330);
    expect(s.total).toBe(houseScore(s.bodies.filter((b) => b.id >= 0)));
  });
});

describe('curling words on the sheet', () => {
  const px = (u: number): number => Math.round(u * 0.5);
  const everyBody = (s: CurlingState): Body[] => s.bodies.filter((b) => !isMoving(b));
  const othersOf = (s: CurlingState): number | null => {
    const l = s.labels.find((x) => x.text.startsWith('OTHERS') && x.at === s.t);
    return l ? Number(l.text.slice(7).replace('+', '')) : null;
  };

  it('no label ever covers a stone or a guard at rest, over seeds 1 to 5 and two kinds of play', () => {
    for (const skill of ['strong', 'weak'] as const) {
      for (let seed = 1; seed <= 5; seed++) {
        let checked = 0;
        playSeed(seed, skill, {
          onStep(s) {
            const boxes = labelBoxes(s, s.t);
            if (boxes.length === 0) return;
            for (const b of everyBody(s)) {
              const r = { x: px(b.x) - 6, y: px(b.y) - 6, w: 12, h: 12 };
              for (const l of boxes) {
                const hit = l.x < r.x + r.w && r.x < l.x + l.w && l.y < r.y + r.h && r.y < l.y + l.h;
                expect(hit, `${skill} seed ${seed} t=${s.t.toFixed(0)}: "${l.label.text}" covers a body at ${b.x.toFixed(0)},${b.y.toFixed(0)}`).toBe(false);
                checked++;
              }
            }
          },
        });
        expect(checked, `${skill} seed ${seed} had a label and a body to check`).toBeGreaterThan(0);
      }
    }
  });

  it('every label sits in the band between the hog line and the hack, below the guards and the house', () => {
    for (let seed = 1; seed <= 5; seed++) {
      playSeed(seed, seed % 2 ? 'strong' : 'weak', {
        onStep(s) {
          for (const l of labelBoxes(s, s.t)) expect(l.y, `seed ${seed}: "${l.label.text}"`).toBeGreaterThanOrEqual(BAND_TOP);
        },
      });
    }
  });

  it('a label starts at the very step of its outcome; stone value plus OTHERS is the HUD change', () => {
    for (let seed = 1; seed <= 8; seed++) {
      playSeed(seed, seed % 2 ? 'strong' : 'weak', {
        onResult(s, before) {
          const now = s.labels.filter((l) => l.at === s.t);
          expect(now.length, `seed ${seed} stone ${s.k + 1}: an outcome with no word`).toBeGreaterThan(0);
          const delta = s.total - before;
          const value = s.points[s.k] ?? 0;
          expect(value + (othersOf(s) ?? 0), `seed ${seed} stone ${s.k + 1}`).toBe(delta);
          if (delta !== 0) expect(now.some((l) => /^(\+\d|OTHERS)/.test(l.text)), `seed ${seed}: the total moved by ${delta} unsaid`).toBe(true);
        },
      });
    }
  });

  it('a stone that names a body rings it; the ring is that stone', () => {
    const s = createState(2);
    s.k = 0;
    s.phase = 'aim';
    throwStone(s, pullOf(pullForRange(HACK.y - 176)));
    const l = s.labels.find((x) => /^\+\d/.test(x.text));
    if (l) {
      expect(l.ring).not.toBeNull();
      expect(s.bodies.some((b) => Math.abs(b.x - l.ring!.x) <= 1 && Math.abs(b.y - l.ring!.y) <= 1)).toBe(true);
    }
  });

  it('knocking out your own stone says OUT and OTHERS -n; value plus OTHERS is the change', () => {
    const s = createState(2);
    s.bodies.push(restBody(0, 180, 130)); // stone 1, in the house, worth something
    const worth = houseScore([{ x: 180, y: 130 }]);
    s.total = worth;
    s.k = 1;
    s.round.curl[1] = 0;
    s.phase = 'aim';
    s.steps = Math.round((windowStart(1) / 1000) * 60);
    s.t = windowStart(1);
    throwStone(s, pullOf(pullForRange(HACK.y - 100)));
    const words = s.labels.map((l) => l.text);
    expect(words).toContain('OUT');
    const delta = s.total - worth;
    const others = othersOf(s)!;
    expect(others).toBeLessThan(0);
    expect(words).toContain(`OTHERS -${-others}`);
    expect(s.labels.find((l) => l.text.startsWith('OTHERS'))!.tone).toBe('bad');
    expect((s.points[1] ?? 0) + others).toBe(delta);
  });

  it('promoting an earlier stone says OTHERS +n; value plus OTHERS is the change', () => {
    let found = 0;
    for (let y0 = 120; y0 <= 250 && !found; y0 += 10) {
      for (let range = 140; range <= 330 && !found; range += 6) {
        for (const dx of [-14, -6, 0, 6, 14]) {
          const s = createState(2);
          s.bodies.push(restBody(0, 180 + dx * 3, y0 + 30));
          s.total = houseScore([{ x: 180 + dx * 3, y: y0 + 30 }]);
          const before = s.total;
          s.k = 1;
          s.round.curl[1] = 0;
          s.phase = 'aim';
          s.steps = Math.round((windowStart(1) / 1000) * 60);
          s.t = windowStart(1);
          throwStone(s, pullOf(pullForRange(HACK.y - range)));
          const others = othersOf(s);
          if (others !== null && others > 0 && !s.labels.some((l) => l.text === 'OUT')) {
            expect(s.labels.find((l) => l.text.startsWith('OTHERS'))!.tone).toBe('good');
            expect((s.points[1] ?? 0) + others).toBe(s.total - before);
            found++;
            break;
          }
        }
      }
    }
    expect(found, 'a promotion was found by search').toBe(1);
  });

  it('the end card sits in the band, clear of the guards and the house, only after stone 4\'s words have ended', () => {
    const card = endCardBox(274);
    expect(card.y).toBeGreaterThanOrEqual(BAND_TOP);
    expect(card.y).toBeGreaterThan(Math.round(BUTTON.y * 0.5) + 36);
    expect(card.y + card.h).toBeLessThanOrEqual(Math.round(HACK.y * 0.5));
    const r = playSeed(3, 'strong');
    const last = r.s.labels.filter((l) => l.last);
    expect(last.length).toBeGreaterThan(0);
    expect(labelBoxes(r.s, r.s.resultAt + LAST_LABEL_MS - 1).length).toBeGreaterThan(0);
    expect(labelBoxes(r.s, r.s.resultAt + LAST_LABEL_MS).filter((b) => b.label.last)).toHaveLength(0);
  });

  it('aimPressed is set at the first press of a stone and cleared when the next window opens', () => {
    const s = createState(2);
    s.phase = 'aim';
    expect(s.aimPressed).toBe(false);
    throwStone(s, pullOf(pullForRange(HACK.y - 150)));
    expect(s.aimPressed).toBe(true);
    for (let i = 0; i < 4000 && s.phase !== 'aim'; i++) step(s);
    if (s.phase === 'aim') expect(s.aimPressed).toBe(false);
  });
});

describe('curling sweep prompt state', () => {
  it('remembers a first sweep, and whether this stone was swept within a second of the throw', () => {
    const s = createState(2);
    expect(s.sweptEver).toBe(false);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y))); // no sweep
    expect(s.sweptEver).toBe(false);
    expect(s.sweptEarly).toBe(false);
    runFor(s, windowEnd(0) - s.t + 50);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)), SWEEP_EARLY_MS + 400); // swept late
    expect(s.sweptEver).toBe(true);
    expect(s.sweptEarly).toBe(false);
    runFor(s, windowEnd(1) - s.t + 50);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)), 300); // swept at once
    expect(s.sweptEarly).toBe(true);
  });
});

describe('curling reload', () => {
  it('a phone that reloads after two stones keeps its stones and total, and never reports stones 1 or 2 again', () => {
    const s = createState(3);
    const sent: unknown[][] = [];
    const aim = pullOf(pullForRange(HACK.y - BUTTON.y));
    for (const k of [0, 1]) {
      const ev = throwStone(s, { x: k * 6, y: aim.y - k * 8 });
      expect(ev.some((e) => e.kind === 'result' && e.k === k)).toBe(true);
      sent.push(resultMessage(s, k));
      runFor(s, windowEnd(k) - s.t + 20);
    }
    expect(s.total).toBeGreaterThan(0);
    const kept = s.bodies.filter((b) => b.id >= 0).map((b) => [Math.round(b.x), Math.round(b.y)]);
    expect(kept.length).toBeGreaterThan(0);

    // the replay hands back our own results; the phone rebuilds from the latest
    const fresh = createState(3);
    for (const m of sent) restoreFromResult(fresh, parseResult(m)!);
    expect(fresh.total).toBe(s.total);
    expect(fresh.bodies.filter((b) => b.id >= 0).map((b) => [Math.round(b.x), Math.round(b.y)])).toEqual(kept);

    // the catch-up from game time 0 to stone 3's window: no result for stones 1 and 2
    const events: CurlingEvent[] = [];
    while (fresh.t < windowStart(2) + 300) events.push(...step(fresh));
    expect(events.filter((e) => e.kind === 'result')).toEqual([]);
    expect(fresh.k).toBe(2);
    expect(fresh.phase).toBe('aim');
    expect(fresh.total).toBe(s.total);
    expect(fresh.bodies.filter((b) => b.id >= 0).map((b) => [Math.round(b.x), Math.round(b.y)])).toEqual(kept);
    expect(fresh.bodies.some((b) => b.id === GUARD2_ID)).toBe(true); // the second guard joined as stone 3 opened

    // ... and if the player does nothing, stone 3 is the next result, with the total kept
    const later = runFor(fresh, AIM_MS);
    const results = later.filter((e) => e.kind === 'result');
    expect(results).toEqual([{ kind: 'result', k: 2, outcome: 'slow', value: 0 }]);
    expect(resultMessage(fresh, 2).slice(0, 3)).toEqual(['r', 3, s.total]);
  });

  it('restoring after the last stone leaves the round done, and a late restore is ignored', () => {
    const done = createState(3);
    restoreFromResult(done, { stone: 4, total: 120, stones: [{ x: 180, y: 170 }] });
    expect(done.phase).toBe('done');
    expect(step(done)).toEqual([]);
    const started = createState(3);
    runFor(started, 100);
    restoreFromResult(started, { stone: 2, total: 99, stones: [] });
    expect(started.total).toBe(0);
    expect(started.k).toBe(0);
  });
});
