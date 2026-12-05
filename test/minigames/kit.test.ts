import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARENA_H, ARENA_W, MAX_INPUT_LAG_MS, fitArena, inputLag, isTap, toLogicalPoint } from '../../src/minigames/kit/geometry';
import { PALETTE, darken, lighten, mix, rgba } from '../../src/minigames/kit/colour';
import { Session, STEP_MS, stepTime, stepsDue } from '../../src/minigames/kit/session';

describe('stepsDue', () => {
  it('counts whole 1/60 s steps', () => {
    expect(stepsDue(0)).toBe(0);
    expect(stepsDue(-5)).toBe(0);
    expect(stepsDue(16)).toBe(0);
    expect(stepsDue(16.7)).toBe(1);
    expect(stepsDue(1000)).toBe(60);
    expect(stepsDue(30000)).toBe(1800);
    expect(stepTime(1800)).toBe(30000);
  });
});

function makeSession(durationMs = 1000) {
  const clock = { now: 5000 };
  const log: number[] = [];
  const finished: number[] = [];
  const handed: string[] = [];
  let finishInUpdate: number | null = null;
  const s: Session = new Session({
    durationMs,
    now: () => clock.now,
    update: (dt, t) => {
      expect(dt).toBeCloseTo(STEP_MS);
      log.push(t);
      if (finishInUpdate !== null && log.length === finishInUpdate) s.finish(123.4);
    },
    score: () => 77,
    onFinish: (score) => (finished.push(score), handed.push(`finish ${score}`)),
    handIn: (score) => handed.push(`handIn ${score}`),
  });
  return { s, clock, log, finished, handed, finishAtStep: (n: number) => (finishInUpdate = n) };
}

describe('Session', () => {
  it('does nothing before start', () => {
    const { s, clock, log } = makeSession();
    clock.now += 500;
    s.advance();
    s.finish(5);
    expect(log).toHaveLength(0);
    expect(s.phase).toBe('ready');
  });

  it('steps from elapsed time since start, not since mount', () => {
    const { s, clock, log } = makeSession();
    clock.now += 10_000;
    s.start();
    clock.now += 100;
    s.advance();
    expect(log).toHaveLength(6);
    expect(s.t).toBeCloseTo(100);
    s.advance();
    expect(log).toHaveLength(6);
  });

  it('starts on the shared clock when the phone is late (it reloaded mid-round): the missed steps run at once', () => {
    const { s, clock, log } = makeSession(30_000);
    s.start(10_000); // go was ten seconds ago
    expect(s.now()).toBeCloseTo(10_000);
    s.advance();
    expect(log).toHaveLength(stepsDue(10_000));
    expect(s.t).toBeCloseTo(10_000, 0);
    clock.now += 500;
    expect(s.now()).toBeCloseTo(10_500);
    s.advance();
    expect(log).toHaveLength(stepsDue(10_500));
  });

  it('never starts later than the duration, and a negative lateness is on time', () => {
    const { s, log } = makeSession(30_000);
    s.start(90_000);
    s.advance();
    expect(s.now()).toBeCloseTo(30_000);
    expect(log).toHaveLength(stepsDue(30_000));
    const b = makeSession(30_000);
    b.s.start(-50);
    expect(b.s.now()).toBe(0);
  });

  it('catches up fully after a stall', () => {
    const { s, clock, log } = makeSession(30_000);
    s.start();
    clock.now += 16;
    s.advance();
    clock.now += 2000; // frozen main thread
    s.advance();
    expect(log).toHaveLength(stepsDue(2016));
    expect(log[log.length - 1]).toBeCloseTo(stepTime(stepsDue(2016)));
    // the steps ran in order with no gaps
    log.forEach((t, i) => expect(t).toBeCloseTo(stepTime(i + 1)));
  });

  it('never simulates past the duration', () => {
    const { s, clock, log } = makeSession(1000);
    s.start();
    clock.now += 5000;
    s.advance();
    expect(log).toHaveLength(60);
  });

  it('reports finish once, stops stepping mid catch-up, and end() returns the same score', () => {
    const { s, clock, log, finished, finishAtStep } = makeSession();
    finishAtStep(10);
    s.start();
    clock.now += 500;
    s.advance();
    expect(log).toHaveLength(10);
    expect(finished).toEqual([123]);
    s.finish(999);
    expect(finished).toEqual([123]);
    clock.now += 100;
    s.advance();
    expect(log).toHaveLength(10);
    expect(s.end()).toBe(123);
    expect(s.end()).toBe(123);
    expect(finished).toHaveLength(1);
  });

  it('hands the score in once: before onFinish hears it, or at time-up', () => {
    const early = makeSession();
    early.finishAtStep(10);
    early.s.start();
    early.clock.now += 500;
    early.s.advance();
    early.s.finish(999);
    early.s.end();
    expect(early.handed).toEqual(['handIn 123', 'finish 123']);

    const late = makeSession();
    late.s.start();
    late.clock.now += 1000;
    expect(late.s.end()).toBe(77);
    late.s.end();
    late.s.finish(5);
    expect(late.handed).toEqual(['handIn 77']);
  });

  it('end() catches up, then returns the game score without calling onFinish', () => {
    const { s, clock, log, finished } = makeSession();
    s.start();
    clock.now += 1000;
    expect(s.end()).toBe(77);
    expect(log).toHaveLength(60);
    expect(finished).toHaveLength(0);
    expect(s.phase).toBe('over');
    s.finish(5);
    expect(finished).toHaveLength(0);
    expect(s.end()).toBe(77);
  });

  it('a finish during end()s catch-up wins over the time-up score', () => {
    const { s, clock, finished, finishAtStep } = makeSession();
    finishAtStep(59);
    s.start();
    clock.now += 1000;
    expect(s.end()).toBe(123);
    expect(finished).toEqual([123]);
  });

  it('now() is continuous game time, clamped to the duration, and frozen once over', () => {
    const { s, clock } = makeSession(1000);
    expect(s.now()).toBe(0);
    clock.now += 300; // before start
    expect(s.now()).toBe(0);
    s.start();
    clock.now += 123.4;
    expect(s.now()).toBeCloseTo(123.4); // not rounded to a step
    clock.now += 5000;
    expect(s.now()).toBe(1000);
    s.advance();
    s.end();
    clock.now += 500;
    expect(s.now()).toBeCloseTo(s.t);
  });

  it('start() twice does not restart the clock', () => {
    const { s, clock, log } = makeSession();
    s.start();
    clock.now += 100;
    s.start();
    s.advance();
    expect(log).toHaveLength(6);
  });
});

describe('fitArena', () => {
  it('letterboxes a taller phone top and bottom, centred, keeping the aspect ratio', () => {
    const l = fitArena(390, 834, 2);
    expect(l.scale).toBeCloseTo(390 / ARENA_W);
    expect(l.offX).toBeCloseTo(0);
    expect(l.offY).toBeCloseTo((834 - ARENA_H * l.scale) / 2);
    expect(l.offY).toBeGreaterThan(0);
    expect(l.pxW).toBe(780);
    expect(l.pxH).toBe(1668);
  });

  it('pillarboxes a landscape container left and right', () => {
    const l = fitArena(844, 390, 1);
    expect(l.scale).toBeCloseTo(390 / ARENA_H);
    expect(l.offY).toBeCloseTo(0);
    expect(l.offX).toBeCloseTo((844 - ARENA_W * l.scale) / 2);
  });

  it('survives an empty container and caps the pixel ratio', () => {
    const l = fitArena(0, 0, 9);
    expect(l.scale).toBeGreaterThan(0);
    expect(l.dpr).toBe(3);
    expect(l.pxW).toBeGreaterThanOrEqual(1);
  });

  it('maps pointer positions back to logical units', () => {
    const l = fitArena(844, 390, 1);
    const centre = toLogicalPoint(l, 844 / 2, 390 / 2);
    expect(centre.x).toBeCloseTo(ARENA_W / 2);
    expect(centre.y).toBeCloseTo(ARENA_H / 2);
    const corner = toLogicalPoint(l, l.offX, l.offY);
    expect(corner.x).toBeCloseTo(0);
    expect(corner.y).toBeCloseTo(0);
  });
});

describe('isTap', () => {
  it('needs a short, nearly still press', () => {
    expect(isTap(120, 3)).toBe(true);
    expect(isTap(900, 3)).toBe(false);
    expect(isTap(120, 40)).toBe(false);
  });
});

describe('inputLag', () => {
  it('is how long ago the event was taken', () => {
    expect(inputLag(5000, 4988)).toBe(12);
    expect(inputLag(5000, 5000)).toBe(0);
  });
  it('is capped, and nothing for a stamp that is not in the past', () => {
    expect(inputLag(5000, 4000)).toBe(MAX_INPUT_LAG_MS);
    expect(inputLag(5000, 5003)).toBe(0);
    expect(inputLag(5000, 1.8e12)).toBe(0); // a stamp in date time, as older browsers gave
    expect(inputLag(5000, NaN)).toBe(0);
  });
});

describe('colour', () => {
  it('uses the same hex values as theme.css', () => {
    const css = readFileSync(new URL('../../src/shared/theme.css', import.meta.url), 'utf8');
    const vars: Record<string, string> = {
      '--bg': PALETTE.bg,
      '--surface': PALETTE.surface,
      '--surface-raised': PALETTE.surfaceRaised,
      '--text': PALETTE.text,
      '--text-dim': PALETTE.textDim,
      '--yellow': PALETTE.yellow,
      '--pink': PALETTE.pink,
      '--teal': PALETTE.teal,
      '--blue': PALETTE.blue,
      '--good': PALETTE.good,
      '--bad': PALETTE.bad,
    };
    for (const [name, hex] of Object.entries(vars)) expect(css).toContain(`${name}: ${hex};`);
  });

  it('mixes colours', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(darken('#ffffff', 1)).toBe('#000000');
    expect(lighten('#000000', 1)).toBe('#ffffff');
    expect(rgba('#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)');
  });
});
