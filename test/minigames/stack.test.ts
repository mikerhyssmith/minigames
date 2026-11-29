import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS } from '../../src/minigames/kit/session';
import {
  ARENA_W, BASE_W, JITTER, MARGIN, PERFECT_WINDOW, SPEED_MAX, SPEED_START, blocksPlaced, buildPlan, camAt,
  createState, drop, leftAt, movingAt, press, progressOf, scoreOf, speedOf, step, topBlock, type StackState,
} from '../../src/minigames/stack/logic';

// Put the tower's top so that dropping at time `at` is `offset` units to the
// right of it (negative = to the left), then drop.
function dropOffBy(s: StackState, at: number, offset: number): ReturnType<typeof drop> {
  const m = movingAt(s, at);
  const top = s.tower[s.tower.length - 1]!;
  s.tower[s.tower.length - 1] = { left: m.left - offset, w: top.w };
  return drop(s, at);
}

describe('stack plan', () => {
  it('is seeded: same seed same sides and speeds, different seed differs', () => {
    expect(buildPlan(3)).toEqual(buildPlan(3));
    expect(buildPlan(3)).not.toEqual(buildPlan(4));
    expect(createState(3).plan).toEqual(createState(3).plan);
  });

  it('keeps the speed variation within +-10% and rises with each block up to a cap', () => {
    const plan = buildPlan(8);
    for (const j of plan.jitter) {
      expect(j).toBeGreaterThanOrEqual(1 - JITTER);
      expect(j).toBeLessThanOrEqual(1 + JITTER);
    }
    expect(plan.side.every((v) => v === 0 || v === 1)).toBe(true);
    expect(new Set(plan.side).size).toBe(2);
    const flat = { side: plan.side, jitter: plan.jitter.map(() => 1) };
    expect(speedOf(flat, 0)).toBe(SPEED_START);
    expect(speedOf(flat, 10)).toBeGreaterThan(speedOf(flat, 5));
    expect(speedOf(flat, 200)).toBe(SPEED_MAX);
  });
});

describe('stack motion', () => {
  it('slides between the arena margins as a triangle wave of elapsed time', () => {
    const w = 100;
    const range = ARENA_W - 2 * MARGIN - w;
    expect(leftAt(w, 0, 100, 0)).toBe(MARGIN);
    expect(leftAt(w, 1, 100, 0)).toBe(MARGIN + range);
    expect(leftAt(w, 0, 100, 1000)).toBeCloseTo(MARGIN + 100);
    const turn = (range / 100) * 1000;
    expect(leftAt(w, 0, 100, turn)).toBeCloseTo(MARGIN + range);
    expect(leftAt(w, 0, 100, turn + 500)).toBeCloseTo(MARGIN + range - 50);
    expect(leftAt(w, 0, 100, 2 * turn)).toBeCloseTo(MARGIN);
    for (let ms = 0; ms < 20000; ms += 37) {
      const x = leftAt(w, 0, 300, ms);
      expect(x).toBeGreaterThanOrEqual(MARGIN - 1e-9);
      expect(x).toBeLessThanOrEqual(MARGIN + range + 1e-9);
    }
  });

  it('is a pure function of time, so two games agree', () => {
    const a = createState(5);
    const b = createState(5);
    expect(movingAt(a, 4321)).toEqual(movingAt(b, 4321));
    expect(movingAt(a, 4321)).not.toEqual(movingAt(createState(6), 4321));
  });
});

describe('stack drops', () => {
  it('slices the overhang on the right and the next block is the overlap', () => {
    const s = createState(1);
    expect(dropOffBy(s, 700, 30)).toBe('trim');
    const m = movingAt(createState(1), 700);
    expect(s.tower).toHaveLength(2);
    expect(topBlock(s).w).toBeCloseTo(BASE_W - 30);
    expect(topBlock(s).left).toBeCloseTo(m.left); // the base was moved under it; the new block starts at the moving block's left
    const piece = s.pieces[0]!;
    expect(piece.dir).toBe(1);
    expect(piece.w).toBeCloseTo(30);
    expect(piece.left).toBeCloseTo(m.left + (BASE_W - 30));
  });

  it('slices the overhang on the left', () => {
    const s = createState(1);
    expect(dropOffBy(s, 700, -40)).toBe('trim');
    const top = s.tower[1]!;
    const piece = s.pieces[0]!;
    expect(top.w).toBeCloseTo(BASE_W - 40);
    expect(piece.dir).toBe(-1);
    expect(piece.w).toBeCloseTo(40);
    expect(piece.left + piece.w).toBeCloseTo(top.left); // the slice sits right against the kept part
  });

  it('counts a drop within 3 u as perfect: no slice, same width, snapped on top', () => {
    for (const off of [0, 1.5, -2.9, 3, -3]) {
      const s = createState(1);
      const base = { ...s.tower[0]! };
      expect(dropOffBy(s, 900, off), `offset ${off}`).toBe('perfect');
      const placedBase = s.tower[0]!;
      expect(topBlock(s).w).toBe(base.w);
      expect(topBlock(s).left).toBe(placedBase.left);
      expect(s.pieces).toHaveLength(0);
      expect(s.bursts).toHaveLength(1);
    }
    const s = createState(1);
    expect(dropOffBy(s, 900, PERFECT_WINDOW + 0.2)).toBe('trim');
    expect(topBlock(s).w).toBeCloseTo(BASE_W - 3.2);
  });

  it('tracks the perfect streak and resets it on a trim', () => {
    const s = createState(2);
    dropOffBy(s, 500, 0);
    dropOffBy(s, 1500, 1);
    expect(s.streak).toBe(2);
    expect(s.bursts[1]!.streak).toBe(2);
    dropOffBy(s, 2500, 20);
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(2);
  });

  it('a drop that misses the tower entirely ends the game', () => {
    const s = createState(1);
    expect(dropOffBy(s, 700, BASE_W + 5)).toBe('miss');
    expect(s.over).toBe(true);
    expect(blocksPlaced(s)).toBe(0);
    expect(s.pieces[0]!.w).toBeCloseTo(BASE_W);
    // exactly touching edges is also a miss
    const t = createState(1);
    expect(dropOffBy(t, 700, BASE_W)).toBe('miss');
  });

  it('spawns the next block when the last one lands', () => {
    const s = createState(1);
    dropOffBy(s, 1234, 10);
    expect(s.spawnT).toBe(1234);
    const after = movingAt(s, 1234);
    expect(after.w).toBeCloseTo(BASE_W - 10);
    expect([MARGIN, ARENA_W - MARGIN - after.w]).toContainEqual(after.left);
  });
});

describe('stack input and step', () => {
  it('judges a press against the block where the previous step showed it', () => {
    const a = createState(7);
    const b = createState(7);
    press(a);
    step(a, STEP_MS, 600);
    drop(b, 600 - STEP_MS);
    expect(a.tower).toEqual(b.tower);
    expect(a.spawnT).toBe(600 - STEP_MS);
  });

  it('judges a press at the game time of the touch when the game gives it', () => {
    const a = createState(7);
    const b = createState(7);
    press(a, 583.4);
    step(a, STEP_MS, 600); // the step that runs after the touch, 16.6 ms later
    drop(b, 583.4);
    expect(a.tower).toEqual(b.tower);
    expect(a.spawnT).toBeCloseTo(583.4);
    expect(a.pressAt).toBeNull();
  });

  it('keeps the first press when two arrive before a step', () => {
    const a = createState(7);
    const b = createState(7);
    press(a, 500);
    press(a, 510);
    step(a, STEP_MS, 517);
    drop(b, 500);
    expect(a.tower).toEqual(b.tower);
  });

  it('does nothing without a press, and ignores presses after the game is over', () => {
    const s = createState(7);
    expect(step(s, STEP_MS, 100)).toBeNull();
    dropOffBy(s, 800, 500);
    expect(s.over).toBe(true);
    press(s);
    expect(s.pressed).toBe(false);
    expect(step(s, STEP_MS, 900)).toBeNull();
  });

  it('reports each press once', () => {
    const s = createState(7);
    press(s);
    expect(step(s, STEP_MS, 100)).not.toBeNull();
    expect(step(s, STEP_MS, 117)).toBeNull();
  });
});

describe('stack score and progress', () => {
  it('is blocks * 100 plus the top width as a percentage of the base (0..99)', () => {
    const s = createState(1);
    expect(scoreOf(s)).toBe(99); // 0 blocks, base width = 100% capped at 99
    dropOffBy(s, 500, 0);
    expect(scoreOf(s)).toBe(100 + 99);
    dropOffBy(s, 1500, 30); // 150 -> 120 wide = 80%
    expect(scoreOf(s)).toBe(200 + 80);
    dropOffBy(s, 2500, 60); // 120 -> 60 wide = 40%
    expect(scoreOf(s)).toBe(300 + 40);
    expect(formatScore('stack', scoreOf(s))).toBe('3 blocks');
  });

  it('shows on the stage as survival: a miss ends the round, so the player is OUT', () => {
    expect(MINIGAMES.stack!.live).toBe('survival');
    expect(MINIGAMES.stack!.scoring).toBe('higher-wins');
  });

  it('prints one block in the singular', () => {
    expect(formatScore('stack', 199)).toBe('1 block');
    expect(formatScore('stack', 99)).toBe('0 blocks');
    expect(formatScore('stack', 200)).toBe('2 blocks');
  });

  it('keeps a score from a miss: the blocks stacked so far', () => {
    const s = createState(1);
    dropOffBy(s, 500, 0);
    dropOffBy(s, 1500, 15);
    dropOffBy(s, 2500, 999);
    expect(s.over).toBe(true);
    expect(Math.floor(scoreOf(s) / 100)).toBe(2);
  });

  it('wider stacks tie-break above narrower ones with the same block count', () => {
    const a = createState(1);
    const b = createState(1);
    dropOffBy(a, 500, 10);
    dropOffBy(b, 500, 60);
    expect(scoreOf(a)).toBeGreaterThan(scoreOf(b));
  });

  it('reports progress as blocks / 25, capped at 1', () => {
    const s = createState(1);
    expect(progressOf(s)).toBe(0);
    for (let i = 0; i < 5; i++) dropOffBy(s, 500 + i * 1000, 0);
    expect(progressOf(s)).toBeCloseTo(5 / 25);
    for (let i = 0; i < 30; i++) dropOffBy(s, 6000 + i * 1000, 0);
    expect(progressOf(s)).toBe(1);
  });

  it('scrolls the camera once the tower is taller than 6 blocks', () => {
    const s = createState(1);
    for (let i = 0; i < 6; i++) dropOffBy(s, 500 + i * 1000, 0);
    expect(camAt(s, 99999)).toBe(0);
    dropOffBy(s, 7000, 0);
    expect(camAt(s, 7000)).toBeCloseTo(0);
    expect(camAt(s, 99999)).toBe(1);
  });
});
