import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS } from '../../src/minigames/kit/session';
import {
  AIM_MS, FRICTION, LANE_L, LANE_R, LANE_TOP, MAX_PULL, MIN_PULL, POWER, PUCK_R, RESULT_MS, SHOTS, START,
  AIM_LINE, addPull, aimDirection, buildTargets, createState, launchVelocity, pointsFor, predict, pressDown, releaseFinger, step,
  stepPuck, totalPoints, type Puck, type SlideEvent, type SlideState,
} from '../../src/minigames/slide/logic';

function run(s: SlideState, ms: number): SlideEvent[] {
  const events: SlideEvent[] = [];
  for (let i = 0; i < Math.round(ms / STEP_MS); i++) {
    const e = step(s, STEP_MS);
    if (e) events.push(e);
  }
  return events;
}

// Pull back by (dx, dy) and let go, then slide until the shot settles.
function shoot(s: SlideState, dx: number, dy: number): SlideEvent[] {
  pressDown(s);
  addPull(s, dx, dy);
  releaseFinger(s);
  const events: SlideEvent[] = [];
  for (let i = 0; i < 1200 && s.phase !== 'result'; i++) {
    const e = step(s, STEP_MS);
    if (e) events.push(e);
  }
  return events;
}

describe('slide targets', () => {
  it('are seeded: same seed same targets, different seed different', () => {
    expect(buildTargets(4)).toEqual(buildTargets(4));
    expect(buildTargets(4)).not.toEqual(buildTargets(5));
    expect(createState(9).targets).toEqual(createState(9).targets);
  });

  it('give one per shot, inside the lane and reachable', () => {
    for (let seed = 0; seed < 60; seed++) {
      const t = buildTargets(seed);
      expect(t).toHaveLength(SHOTS);
      for (const p of t) {
        expect(p.x).toBeGreaterThanOrEqual(95);
        expect(p.x).toBeLessThanOrEqual(265);
        expect(p.y).toBeGreaterThanOrEqual(165);
        expect(p.y).toBeLessThanOrEqual(335);
      }
      for (let i = 1; i < t.length; i++) {
        expect(Math.hypot(t[i]!.x - t[i - 1]!.x, t[i]!.y - t[i - 1]!.y)).toBeGreaterThanOrEqual(70);
      }
    }
  });
});

describe('slide points', () => {
  it('are 100 at the centre, falling linearly to 0 at 150 u', () => {
    expect(pointsFor(0)).toBe(100);
    expect(pointsFor(75)).toBe(50);
    expect(pointsFor(150)).toBe(0);
    expect(pointsFor(400)).toBe(0);
    expect(pointsFor(30)).toBe(80);
  });
});

describe('slide physics', () => {
  it('launches opposite to the drag, speed set by its length, capped', () => {
    const v = launchVelocity({ x: 0, y: 50 });
    expect(v.vx).toBeCloseTo(0);
    expect(v.vy).toBeCloseTo(-50 * POWER);
    expect(Math.hypot(launchVelocity({ x: 300, y: 400 }).vx, launchVelocity({ x: 300, y: 400 }).vy)).toBeCloseTo(MAX_PULL * POWER);
  });

  it('slows at constant friction and stops after speed / friction seconds', () => {
    const p: Puck = { x: 180, y: 500, vx: 0, vy: -250 };
    let steps = 0;
    while (stepPuck(p, STEP_MS) === 'moving') steps++;
    expect(steps * STEP_MS).toBeGreaterThan(960);
    expect(steps * STEP_MS).toBeLessThan(1050); // 250 / FRICTION = 1 s
    const expectedRange = (250 * 250) / (2 * FRICTION);
    expect(500 - p.y).toBeGreaterThan(expectedRange - 4);
    expect(500 - p.y).toBeLessThan(expectedRange + 4);
  });

  it('rebounds off the side walls with reduced speed', () => {
    const p: Puck = { x: LANE_R - PUCK_R - 1, y: 400, vx: 200, vy: -100 };
    stepPuck(p, STEP_MS);
    stepPuck(p, STEP_MS);
    expect(p.vx).toBeLessThan(0);
    expect(Math.abs(p.vx)).toBeLessThan(200);
    expect(p.x).toBeLessThanOrEqual(LANE_R - PUCK_R);
    const q: Puck = { x: LANE_L + PUCK_R + 1, y: 400, vx: -200, vy: -100 };
    stepPuck(q, STEP_MS);
    stepPuck(q, STEP_MS);
    expect(q.vx).toBeGreaterThan(0);
  });

  it('is lost off the far end', () => {
    const p: Puck = { x: 180, y: LANE_TOP + 3, vx: 0, vy: -400 };
    let r: ReturnType<typeof stepPuck> = 'moving';
    for (let i = 0; i < 10 && r === 'moving'; i++) r = stepPuck(p, STEP_MS);
    expect(r).toBe('lost');
  });

  it('predicts exactly what the real shot does', () => {
    const s = createState(3);
    const pull = { x: 20, y: 90 };
    const pr = predict(pull, STEP_MS);
    pressDown(s);
    addPull(s, pull.x, pull.y);
    releaseFinger(s);
    while (s.phase !== 'result') step(s, STEP_MS);
    expect(s.stops[0]!.x).toBeCloseTo(pr.stop.x, 6);
    expect(s.stops[0]!.y).toBeCloseTo(pr.stop.y, 6);
  });
});

describe('slide aiming', () => {
  it('shows only a direction: opposite to the drag, unit length, none for a cancelled pull', () => {
    expect(aimDirection({ x: 0, y: 60 })).toEqual({ x: -0, y: -1 });
    const d = aimDirection({ x: 30, y: 40 })!;
    expect(d.x).toBeCloseTo(-0.6);
    expect(d.y).toBeCloseTo(-0.8);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(aimDirection({ x: 3, y: 4 })).toBeNull();
    expect(AIM_LINE).toBe(90);
  });

  it('does not reveal the stopping point: the drawing never calls predict', () => {
    const src = readFileSync(new URL('../../src/minigames/slide/index.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/predict\(/);
    expect(src).not.toMatch(/OFF THE END/);
  });
});

describe('slide input', () => {
  it('caps the pull and accumulates relative drag', () => {
    const s = createState(1);
    pressDown(s);
    addPull(s, 0, 40);
    addPull(s, 0, 30);
    expect(s.pull.y).toBe(70);
    addPull(s, 0, 500);
    expect(Math.hypot(s.pull.x, s.pull.y)).toBeCloseTo(MAX_PULL);
  });

  it('ignores drag before a press and a too-short pull cancels instead of shooting', () => {
    const s = createState(1);
    addPull(s, 0, 60);
    expect(s.pull.y).toBe(0);
    pressDown(s);
    addPull(s, 0, MIN_PULL - 1);
    releaseFinger(s);
    expect(run(s, 100)).toEqual([]);
    expect(s.phase).toBe('aim');
    expect(s.shot).toBe(0);
  });

  it('a long pull launches, and drag during the slide does nothing', () => {
    const s = createState(1);
    pressDown(s);
    addPull(s, 0, 80);
    releaseFinger(s);
    expect(step(s, STEP_MS)).toBe('launched');
    expect(s.phase).toBe('slide');
    pressDown(s);
    addPull(s, 50, 50);
    expect(s.pull).toEqual({ x: 0, y: 0 });
  });
});

describe('slide shots and score', () => {
  it('scores by the distance at rest and moves on after the result pause', () => {
    const s = createState(2);
    const t = s.targets[0]!;
    // Aim straight at the target's range: pick a pull that stops on the target's row.
    const range = START.y - t.y;
    const speed = Math.sqrt(2 * FRICTION * range);
    const ev = shoot(s, 0, speed / POWER);
    expect(ev).toEqual(['launched', 'settled']);
    expect(s.outcomes[0]).toBe('rest');
    const d = Math.hypot(s.stops[0]!.x - t.x, s.stops[0]!.y - t.y);
    expect(s.points[0]).toBe(pointsFor(d));
    expect(s.shot).toBe(0);
    run(s, RESULT_MS + 50);
    expect(s.shot).toBe(1);
    expect(s.phase).toBe('aim');
    expect(s.puck.x).toBe(START.x);
    expect(s.puck.y).toBe(START.y);
  });

  it('scores 0 for a puck lost off the end', () => {
    const s = createState(2);
    shoot(s, 0, MAX_PULL);
    expect(s.outcomes[0]).toBe('lost');
    expect(s.points[0]).toBe(0);
  });

  it('scores 0 for an untaken shot after 6.5 s and moves to the next', () => {
    const s = createState(2);
    const ev = run(s, AIM_MS + 100);
    expect(ev).toEqual(['timeout']);
    expect(s.outcomes[0]).toBe('timeout');
    expect(s.points).toEqual([0]);
    run(s, RESULT_MS + 50);
    expect(s.shot).toBe(1);
    expect(s.phase).toBe('aim');
    // the timer restarts for the next shot
    expect(run(s, AIM_MS - 200)).toEqual([]);
  });

  it('a release on the same step as the timeout still counts as a shot', () => {
    const s = createState(2);
    pressDown(s);
    addPull(s, 0, 60);
    run(s, AIM_MS - STEP_MS);
    releaseFinger(s);
    expect(step(s, STEP_MS)).toBe('launched');
  });

  it('ends after the third shot with the total, never above 300', () => {
    const s = createState(6);
    const events: SlideEvent[] = [];
    for (let i = 0; i < SHOTS; i++) {
      events.push(...shoot(s, 0, 70 + i * 10));
      run(s, RESULT_MS + 50);
    }
    expect(s.done).toBe(true);
    expect(s.points).toHaveLength(3);
    expect(totalPoints(s)).toBe(s.points.reduce((a, b) => a + b, 0));
    expect(totalPoints(s)).toBeLessThanOrEqual(300);
    expect(step(s, STEP_MS)).toBeNull();
  });

  it('three shots fit in the 32 s round even at full use of the shot timer', () => {
    // 6.5 s aiming + the longest slide (about 2.2 s) + the result pause, three times.
    const longest = (MAX_PULL * POWER) / FRICTION;
    expect(3 * (AIM_MS / 1000 + longest + RESULT_MS / 1000)).toBeLessThan(MINIGAMES['slide']!.durationMs / 1000);
  });

  it('plays out identically for the same seed and inputs', () => {
    const a = createState(11);
    const b = createState(11);
    for (const s of [a, b]) {
      shoot(s, 12, 77);
      run(s, RESULT_MS + 50);
      shoot(s, -20, 90);
    }
    expect(a.points).toEqual(b.points);
    expect(a.stops).toEqual(b.stops);
  });

  it('formats as points', () => {
    expect(formatScore('slide', 214)).toBe('214 pts');
  });
});
