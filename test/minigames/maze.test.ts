import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  COLS, DIRS, EXIT_CELL, ROWS, START_CELL, STUDY_MS, STUN_MS,
  buildMaze, finishScore, isOpen, neighbour, newState, press, progressOf, routeFrom, unfinishedScore, wallKey,
  type Dir, type Maze,
} from '../../src/minigames/maze/logic';

const CELLS = COLS * ROWS;

function openEdges(m: Maze): number {
  let n = 0;
  for (let c = 0; c < CELLS; c++) for (const d of DIRS) if (neighbour(c, d) !== null && isOpen(m, c, d)) n++;
  return n / 2;
}

// The direction that takes `cell` one step along the route.
function nextDir(m: Maze, cell: number): Dir {
  return DIRS.find((d) => {
    const n = neighbour(cell, d);
    return n !== null && isOpen(m, cell, d) && m.toExit[n]! < m.toExit[cell]!;
  })!;
}

describe('maze generation', () => {
  it('is a perfect maze for many seeds: every cell reachable, exactly one route', () => {
    for (let seed = 0; seed < 100; seed++) {
      const m = buildMaze(seed);
      // A connected graph with cells - 1 edges is a tree: one route between any two cells.
      expect(openEdges(m), `seed ${seed}`).toBe(CELLS - 1);
      expect(m.toExit.every((d) => d >= 0), `seed ${seed}`).toBe(true);
      // Openings are symmetric.
      for (let c = 0; c < CELLS; c++) {
        for (const d of DIRS) {
          const n = neighbour(c, d);
          if (n === null) expect(isOpen(m, c, d)).toBe(false);
          else expect(isOpen(m, c, d)).toBe(isOpen(m, n, DIRS[(DIRS.indexOf(d) + 2) % 4]!));
        }
      }
    }
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(buildMaze(5)).toEqual(buildMaze(5));
    expect(buildMaze(5).open).not.toEqual(buildMaze(6).open);
  });

  it('has the start bottom left, the exit top right and a route of a fair length', () => {
    expect(START_CELL).toBe((ROWS - 1) * COLS);
    expect(EXIT_CELL).toBe(COLS - 1);
    for (let seed = 0; seed < 50; seed++) {
      const m = buildMaze(seed);
      expect(m.toExit[EXIT_CELL]).toBe(0);
      expect(m.toExit[START_CELL]!).toBeGreaterThanOrEqual(14);
    }
  });

  it('computes shortest-path distances that match walking the route', () => {
    const m = buildMaze(3);
    const route = routeFrom(m, START_CELL);
    expect(route).toHaveLength(m.toExit[START_CELL]!);
    expect(route[route.length - 1]).toBe(EXIT_CELL);
    let cell = START_CELL;
    for (const next of route) {
      expect(m.toExit[next]).toBe(m.toExit[cell]! - 1);
      cell = next;
    }
  });

  it('names a wall the same from both sides', () => {
    expect(wallKey(0, 'right')).toBe(wallKey(1, 'left'));
    expect(wallKey(0, 'down')).toBe(wallKey(COLS, 'up'));
    expect(wallKey(0, 'right')).not.toBe(wallKey(0, 'down'));
    expect(wallKey(0, 'up')).toBeNull();
  });
});

describe('maze play', () => {
  // A direction from the start that is a wall, and one that is open.
  function setup(seed = 2) {
    const m = buildMaze(seed);
    const s = newState(m);
    const blocked = DIRS.find((d) => neighbour(START_CELL, d) !== null && !isOpen(m, START_CELL, d))!;
    return { m, s, blocked, good: nextDir(m, START_CELL) };
  }

  it('ignores presses while the walls are still showing', () => {
    const { s, good } = setup();
    expect(press(s, good, STUDY_MS - 1)).toBe('ignored');
    expect(s.cell).toBe(START_CELL);
    expect(press(s, good, STUDY_MS)).toBe('moved');
  });

  it('moves one cell per press along an open passage', () => {
    const { s, m, good } = setup();
    press(s, good, STUDY_MS);
    expect(s.cell).toBe(neighbour(START_CELL, good));
    expect(s.cell).not.toBe(START_CELL);
    expect(m.toExit[s.cell]).toBe(m.toExit[START_CELL]! - 1);
  });

  it('reveals a bumped wall and stuns for 0.5 s', () => {
    const { s, blocked } = setup();
    const t = STUDY_MS + 1000;
    expect(press(s, blocked, t)).toBe('bump');
    expect(s.cell).toBe(START_CELL);
    expect(s.revealed.has(wallKey(START_CELL, blocked)!)).toBe(true);
    expect(s.stunUntil).toBe(t + STUN_MS);
    // Presses during the stun are lost; the wall stays revealed afterwards.
    expect(press(s, nextDir(s.maze, START_CELL), t + STUN_MS - 1)).toBe('ignored');
    expect(s.cell).toBe(START_CELL);
    expect(press(s, nextDir(s.maze, START_CELL), t + STUN_MS)).toBe('moved');
    expect(s.revealed.has(wallKey(START_CELL, blocked)!)).toBe(true);
  });

  it('bumping the edge of the maze counts as a wall too', () => {
    const { s } = setup();
    expect(neighbour(START_CELL, 'down')).toBeNull();
    expect(press(s, 'down', STUDY_MS)).toBe('bump');
    expect(s.revealed.size).toBe(0); // the outer frame is always visible, so nothing to reveal
    expect(s.stunUntil).toBe(STUDY_MS + STUN_MS);
  });

  it('finishes at the exit and scores the time since the walls hid', () => {
    const { s, m } = setup();
    let t = STUDY_MS + 2000;
    while (s.cell !== EXIT_CELL) {
      press(s, nextDir(m, s.cell), t);
      t += 100;
    }
    expect(s.finishedAt).toBe(t - 100);
    expect(finishScore(s.finishedAt!)).toBe(t - 100 - STUDY_MS);
    expect(progressOf(s)).toBe(1);
    expect(press(s, 'up', t + 1000)).toBe('ignored');
    expect(formatScore('maze', 11200)).toBe('11.20s');
  });

  it('scores the duration plus half a second per cell left on the route', () => {
    const { s, m } = setup();
    const total = m.toExit[START_CELL]!;
    expect(unfinishedScore(s, MINIGAMES['maze']!.durationMs)).toBe(30000 + total * 500);
    expect(formatScore('maze', unfinishedScore(s, 30000))).toBe('Did not finish');
    press(s, nextDir(m, START_CELL), STUDY_MS);
    expect(unfinishedScore(s, 30000)).toBe(30000 + (total - 1) * 500);
  });

  it('reports progress as the best route covered so far', () => {
    const { s, m } = setup();
    const total = m.toExit[START_CELL]!;
    expect(progressOf(s)).toBe(0);
    let t = STUDY_MS;
    press(s, nextDir(m, s.cell), t);
    expect(progressOf(s)).toBeCloseTo(1 / total);
    // Stepping back keeps the best.
    const back = DIRS.find((d) => neighbour(s.cell, d) === START_CELL)!;
    press(s, back, (t += 100));
    expect(s.cell).toBe(START_CELL);
    expect(progressOf(s)).toBeCloseTo(1 / total);
    expect(unfinishedScore(s, 30000)).toBe(30000 + (total - 1) * 500);
  });
});
