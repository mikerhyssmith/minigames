import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  AVATAR_R, DROP_COUNT, GRID_H, START_DROPS_WITHIN, START_TILE, GRID_W, GRID_X, GRID_Y, MAX_SPEED, TILE_COUNT,
  addDrag, buildBoard, buildSchedule, dropOrder, intervalAfter, isConnected, isOut, outTime,
  startMover, stepMover, survivedScore, tileAt, tileCentre, tileState, warningOf, warningProgress,
} from '../../src/minigames/tiles/logic';

describe('tiles drop order', () => {
  it('drops 33 distinct tiles and leaves two', () => {
    const o = dropOrder(1);
    expect(o).toHaveLength(DROP_COUNT);
    expect(new Set(o).size).toBe(DROP_COUNT);
    expect(TILE_COUNT - o.length).toBe(2);
  });

  it('keeps the remaining tiles connected at every step, for many seeds', () => {
    for (let seed = 0; seed < 120; seed++) {
      const alive = new Set<number>(Array.from({ length: TILE_COUNT }, (_, i) => i));
      for (const tile of dropOrder(seed)) {
        alive.delete(tile);
        expect(isConnected(alive), `seed ${seed}`).toBe(true);
      }
      expect(alive.size).toBe(2);
    }
  });

  it('drops the start tile early (2nd to 5th), so standing still never lasts', () => {
    for (let seed = 0; seed < 3000; seed++) {
      const at = dropOrder(seed).indexOf(START_TILE);
      expect(at, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(at, `seed ${seed}`).toBeLessThan(START_DROPS_WITHIN);
    }
    const first = buildBoard(5).dropAt[START_TILE]!;
    expect(first).toBeLessThan(10000);
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(dropOrder(7)).toEqual(dropOrder(7));
    expect(dropOrder(7)).not.toEqual(dropOrder(8));
    expect(buildSchedule(7)).toEqual(buildSchedule(7));
  });

  it('isConnected spots a split board', () => {
    expect(isConnected(new Set([0, 1, 2]))).toBe(true);
    expect(isConnected(new Set([0, 2]))).toBe(false);
    expect(isConnected(new Set([0, 6]))).toBe(false); // diagonal is not connected
  });
});

describe('tiles schedule', () => {
  it('shrinks the interval from 1.3 s to 0.45 s and the warning from 1.0 s to 0.7 s', () => {
    expect(intervalAfter(0)).toBeCloseTo(1300);
    expect(intervalAfter(DROP_COUNT - 2)).toBeCloseTo(450);
    expect(warningOf(0)).toBeCloseTo(1000);
    expect(warningOf(DROP_COUNT - 1)).toBeCloseTo(700);
    for (let k = 1; k < DROP_COUNT - 1; k++) expect(intervalAfter(k)).toBeLessThan(intervalAfter(k - 1));
  });

  it('orders drops in time and finishes inside the 30 s round', () => {
    const s = buildSchedule(3);
    for (let k = 1; k < s.length; k++) {
      expect(s[k]!.warnAt - s[k - 1]!.warnAt).toBeCloseTo(intervalAfter(k - 1));
      expect(s[k]!.dropAt).toBeGreaterThan(s[k - 1]!.dropAt);
    }
    for (const d of s) expect(d.dropAt - d.warnAt).toBeCloseTo(warningOf(s.indexOf(d)));
    expect(s[s.length - 1]!.dropAt).toBeLessThan(MINIGAMES['tiles']!.durationMs);
  });

  it('moves a tile solid -> warning -> gone as time passes', () => {
    const board = buildBoard(3);
    const first = buildSchedule(3)[0]!;
    expect(tileState(board, first.tile, first.warnAt - 1)).toBe('solid');
    expect(tileState(board, first.tile, first.warnAt)).toBe('warning');
    expect(tileState(board, first.tile, first.dropAt - 1)).toBe('warning');
    expect(tileState(board, first.tile, first.dropAt)).toBe('gone');
    expect(warningProgress(board, first.tile, first.warnAt)).toBe(0);
    expect(warningProgress(board, first.tile, (first.warnAt + first.dropAt) / 2)).toBeCloseTo(0.5);
    const survivors = Array.from({ length: TILE_COUNT }, (_, i) => i).filter((i) => board.dropAt[i] === Infinity);
    expect(survivors).toHaveLength(2);
    for (const s of survivors) expect(tileState(board, s, 1e9)).toBe('solid');
  });
});

describe('tiles movement', () => {
  it('starts on the centre tile', () => {
    const m = startMover();
    expect(tileAt(m.x, m.y)).toBe(17);
  });

  it('caps speed at 260 u/s however fast the finger moves', () => {
    const m = startMover();
    const x0 = m.x;
    addDrag(m, 500, 0);
    stepMover(m, 1000 / 60);
    expect(m.x - x0).toBeCloseTo(MAX_SPEED / 60);
    let last = m.x;
    for (let i = 0; i < 10; i++) {
      stepMover(m, 1000 / 60);
      expect(m.x - last).toBeLessThanOrEqual(MAX_SPEED / 60 + 1e-9);
      last = m.x;
    }
  });

  it('works off a backlog over time and then stops', () => {
    const m = startMover();
    const x0 = m.x;
    addDrag(m, 40, 0);
    for (let i = 0; i < 60; i++) stepMover(m, 1000 / 60);
    expect(m.x - x0).toBeCloseTo(40);
    stepMover(m, 1000 / 60);
    expect(m.x - x0).toBeCloseTo(40);
  });

  it('limits how far the finger can run ahead', () => {
    const m = startMover();
    const x0 = m.x;
    addDrag(m, 1000, 0);
    for (let i = 0; i < 600; i++) stepMover(m, 1000 / 60);
    expect(m.x - x0).toBeCloseTo(60);
  });

  it('moves diagonally at the same cap', () => {
    const m = startMover();
    const { x, y } = m;
    addDrag(m, 30, 30);
    stepMover(m, 1000 / 60);
    expect(Math.hypot(m.x - x, m.y - y)).toBeCloseTo(MAX_SPEED / 60);
  });

  it('stays inside the grid', () => {
    const m = startMover();
    for (let i = 0; i < 100; i++) {
      addDrag(m, -60, -60);
      stepMover(m, 1000 / 60);
    }
    expect(m.x).toBeGreaterThanOrEqual(GRID_X);
    expect(m.y).toBeGreaterThanOrEqual(GRID_Y);
    for (let i = 0; i < 300; i++) {
      addDrag(m, 60, 60);
      stepMover(m, 1000 / 60);
    }
    expect(m.x).toBeLessThanOrEqual(GRID_X + GRID_W);
    expect(m.y).toBeLessThanOrEqual(GRID_Y + GRID_H);
    expect(AVATAR_R).toBeGreaterThan(0);
  });
});

describe('tiles out and score', () => {
  it('finds the tile under a point, with no dead zone in the gaps', () => {
    for (let i = 0; i < TILE_COUNT; i++) {
      const c = tileCentre(i);
      expect(tileAt(c.x, c.y)).toBe(i);
    }
    expect(tileAt(0, 0)).toBe(-1);
    expect(tileAt(GRID_X + 66 - 0.5, GRID_Y + 10)).toBe(0);
    expect(tileAt(GRID_X + 66 + 0.5, GRID_Y + 10)).toBe(1);
  });

  it('is out only once the tile under the avatar has dropped', () => {
    const board = buildBoard(5);
    const d = buildSchedule(5)[4]!;
    const c = tileCentre(d.tile);
    expect(isOut(board, c.x, c.y, d.dropAt - 1)).toBe(false);
    expect(isOut(board, c.x, c.y, d.dropAt)).toBe(true);
    expect(isOut(board, c.x, c.y, 29000)).toBe(true);
  });

  it('is out outside the grid', () => {
    expect(isOut(buildBoard(5), 5, 5, 0)).toBe(true);
  });

  it('dates the moment of going out, and scores whole ms capped at the duration', () => {
    const board = buildBoard(5);
    const d = buildSchedule(5)[4]!;
    const c = tileCentre(d.tile);
    expect(outTime(board, c.x, c.y, d.dropAt - 5)).toBeCloseTo(d.dropAt); // tile fell under them
    expect(outTime(board, c.x, c.y, d.dropAt + 4000)).toBe(d.dropAt + 4000); // walked onto a hole
    expect(survivedScore(12345.6, 30000)).toBe(12346);
    expect(survivedScore(31000, 30000)).toBe(30000);
    expect(formatScore('tiles', 12345)).toBe('12.3s');
  });
});
