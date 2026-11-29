// Blind Maze rules, with no DOM: the seeded maze, the moves, the clock and the
// score. index.ts only wires input and drawing around this.

import { createRng } from '../../shared/rng';

export const COLS = 5;
export const ROWS = 7;
export const STUDY_MS = 5000;   // the walls are visible for this long
export const STUN_MS = 500;     // after walking into a wall
export const PENALTY_PER_CELL_MS = 500;
const MIN_ROUTE = 14;           // reject mazes whose route is a short stroll (the minimum possible is 10)

export type Dir = 'up' | 'right' | 'down' | 'left';
export const DIRS: readonly Dir[] = ['up', 'right', 'down', 'left'];
const BIT: Record<Dir, number> = { up: 1, right: 2, down: 4, left: 8 };
const DX: Record<Dir, number> = { up: 0, right: 1, down: 0, left: -1 };
const DY: Record<Dir, number> = { up: -1, right: 0, down: 1, left: 0 };
const OPPOSITE: Record<Dir, Dir> = { up: 'down', right: 'left', down: 'up', left: 'right' };

export const START_CELL = (ROWS - 1) * COLS; // bottom left
export const EXIT_CELL = COLS - 1;           // top right

export interface Maze {
  open: number[];   // per cell, a bit set of the directions that are open (no wall)
  toExit: number[]; // per cell, the number of moves along the one route to the exit
}

export const cellCol = (cell: number): number => cell % COLS;
export const cellRow = (cell: number): number => Math.floor(cell / COLS);

export function neighbour(cell: number, dir: Dir): number | null {
  const c = cellCol(cell) + DX[dir];
  const r = cellRow(cell) + DY[dir];
  return c < 0 || c >= COLS || r < 0 || r >= ROWS ? null : r * COLS + c;
}

export function isOpen(maze: Maze, cell: number, dir: Dir): boolean {
  return (maze.open[cell]! & BIT[dir]) !== 0;
}

// A wall is shared by two cells; this names it the same way from both sides
// (the lower-numbered cell and the direction, right or down, away from it).
export function wallKey(cell: number, dir: Dir): number | null {
  const other = neighbour(cell, dir);
  if (other === null) return null;
  const lo = Math.min(cell, other);
  return lo * 2 + (dir === 'up' || dir === 'down' ? 1 : 0);
}

function carve(seed: number): number[] {
  const rng = createRng(seed);
  const open = new Array<number>(COLS * ROWS).fill(0);
  const seen = new Array<boolean>(COLS * ROWS).fill(false);
  const stack = [START_CELL];
  seen[START_CELL] = true;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1]!;
    const options = DIRS.filter((d) => {
      const n = neighbour(cell, d);
      return n !== null && !seen[n];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[rng.int(options.length)]!;
    const n = neighbour(cell, dir)!;
    open[cell]! |= BIT[dir];
    open[n]! |= BIT[OPPOSITE[dir]];
    seen[n] = true;
    stack.push(n);
  }
  return open;
}

function distancesTo(open: number[], target: number): number[] {
  const dist = new Array<number>(open.length).fill(-1);
  dist[target] = 0;
  const queue = [target];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]!;
    for (const d of DIRS) {
      const n = neighbour(cell, d);
      if (n !== null && dist[n] === -1 && (open[cell]! & BIT[d]) !== 0) {
        dist[n] = dist[cell]! + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

// The same seed always gives the same maze. A perfect maze: every cell can be
// reached and there is exactly one route between any two cells.
export function buildMaze(seed: number): Maze {
  // Seeds that give a short route are skipped by deriving the next seed.
  for (let attempt = 0; ; attempt++) {
    const open = carve(seed + attempt * 7919);
    const toExit = distancesTo(open, EXIT_CELL);
    if (toExit[START_CELL]! >= MIN_ROUTE || attempt > 50) return { open, toExit };
  }
}

// The cells on the route from `cell` to the exit, excluding `cell`.
export function routeFrom(maze: Maze, cell: number): number[] {
  const out: number[] = [];
  let cur = cell;
  while (cur !== EXIT_CELL) {
    const next = DIRS.map((d) => ({ d, n: neighbour(cur, d) })).find(
      ({ d, n }) => n !== null && isOpen(maze, cur, d) && maze.toExit[n]! < maze.toExit[cur]!,
    )!;
    cur = next.n!;
    out.push(cur);
  }
  return out;
}

export interface MazeState {
  maze: Maze;
  cell: number;
  from: number;               // the cell before the last move, for animation
  movedAt: number;            // game time of the last move
  bump: { cell: number; dir: Dir; at: number } | null; // the last wall hit
  stunUntil: number;
  revealed: Set<number>;      // walls found by bumping, by wallKey
  visited: Set<number>;
  bestLeft: number;           // fewest moves from the exit the player has been
  moves: number;
  bumps: number;
  finishedAt: number | null;  // game time of reaching the exit
}

export function newState(maze: Maze): MazeState {
  return {
    maze, cell: START_CELL, from: START_CELL, movedAt: -1e9, bump: null, stunUntil: 0,
    revealed: new Set(), visited: new Set([START_CELL]), bestLeft: maze.toExit[START_CELL]!,
    moves: 0, bumps: 0, finishedAt: null,
  };
}

export type MoveResult = 'moved' | 'bump' | 'ignored';

// One d-pad press at game time t. Presses count only once the walls are hidden,
// not while stunned and not after finishing.
export function press(s: MazeState, dir: Dir, t: number): MoveResult {
  if (t < STUDY_MS || t < s.stunUntil || s.finishedAt !== null) return 'ignored';
  const next = neighbour(s.cell, dir);
  if (next !== null && isOpen(s.maze, s.cell, dir)) {
    s.from = s.cell;
    s.cell = next;
    s.movedAt = t;
    s.moves++;
    s.visited.add(next);
    s.bestLeft = Math.min(s.bestLeft, s.maze.toExit[next]!);
    if (next === EXIT_CELL) s.finishedAt = t;
    return 'moved';
  }
  const key = wallKey(s.cell, dir);
  if (key !== null) s.revealed.add(key);
  s.bump = { cell: s.cell, dir, at: t };
  s.stunUntil = t + STUN_MS;
  s.bumps++;
  return 'bump';
}

export const isStunned = (s: MazeState, t: number): boolean => t < s.stunUntil;

// The clock starts when the walls hide.
export const elapsedMs = (t: number): number => Math.max(0, t - STUDY_MS);

export function finishScore(finishedAt: number): number {
  return Math.round(elapsedMs(finishedAt));
}

// Time ran out: the duration plus half a second per move still needed from the
// closest the player got, so unfinished players rank like the progress bar.
export function unfinishedScore(s: MazeState, durationMs: number): number {
  return durationMs + s.bestLeft * PENALTY_PER_CELL_MS;
}

// 1 - (route left / route at the start), at the best point reached so far.
export function progressOf(s: MazeState): number {
  const total = s.maze.toExit[START_CELL]!;
  return 1 - s.bestLeft / total;
}
