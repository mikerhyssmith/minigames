// Last Tile rules, pure and seeded. A 5 x 7 grid of tiles drops one at a time
// in a seeded order that keeps the remaining tiles connected. Everything is a
// function of game time, so every phone sees the same board at the same moment.

import { createRng } from '../../shared/rng';

export const COLS = 5;
export const ROWS = 7;
export const TILE_COUNT = COLS * ROWS;
export const REMAINING = 2;                 // tiles left standing at the end
export const DROP_COUNT = TILE_COUNT - REMAINING;

export const TILE = 64;                     // drawn tile size, logical units
export const GAP = 4;
export const PITCH = TILE + GAP;            // a tile's hit cell includes half the gap each side
export const GRID_W = COLS * PITCH - GAP;
export const GRID_H = ROWS * PITCH - GAP;
export const GRID_X = (360 - GRID_W) / 2;
export const GRID_Y = 100;

export const MAX_SPEED = 260;               // u/s
export const MAX_BACKLOG = 60;              // how far the finger may run ahead of the avatar, u
export const AVATAR_R = 16;

export const FIRST_WARN_MS = 1000;          // first tile starts flashing here
export const INTERVAL_START_MS = 1300;      // gap between drops, shrinking linearly...
export const INTERVAL_END_MS = 450;         // ...to this
export const WARN_START_MS = 1000;          // flash duration before a drop, shrinking...
export const WARN_END_MS = 700;             // ...to this

export interface Drop {
  tile: number;    // row * COLS + col
  warnAt: number;  // ms: starts flashing
  dropAt: number;  // ms: gone
}

export const tileCol = (tile: number): number => tile % COLS;
export const tileRow = (tile: number): number => Math.floor(tile / COLS);

function neighbours(tile: number): number[] {
  const c = tileCol(tile);
  const r = tileRow(tile);
  const out: number[] = [];
  if (c > 0) out.push(tile - 1);
  if (c < COLS - 1) out.push(tile + 1);
  if (r > 0) out.push(tile - COLS);
  if (r < ROWS - 1) out.push(tile + COLS);
  return out;
}

// True when the tiles in `alive` form one 4-neighbour-connected group.
export function isConnected(alive: ReadonlySet<number>): boolean {
  const first = alive.values().next();
  if (first.done) return true;
  const seen = new Set<number>([first.value]);
  const queue = [first.value];
  while (queue.length) {
    const t = queue.pop()!;
    for (const n of neighbours(t)) {
      if (alive.has(n) && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === alive.size;
}

// Everyone starts here, on the centre tile.
export const START_TILE = Math.floor(ROWS / 2) * COLS + Math.floor(COLS / 2);
// The start tile is among the first this many to drop (2nd to 5th), so standing
// still is never a strategy. Left to chance it outlived the round one time in six.
export const START_DROPS_WITHIN = 5;

// The order tiles drop in: DROP_COUNT tiles, each chosen at random among those
// whose removal leaves the rest connected (there is always at least one), except
// that the start tile is picked as one of the first START_DROPS_WITHIN.
export function dropOrder(seed: number): number[] {
  const rng = createRng(seed);
  const alive = new Set<number>(Array.from({ length: TILE_COUNT }, (_, i) => i));
  const removable = (t: number): boolean => {
    alive.delete(t);
    const ok = isConnected(alive);
    alive.add(t);
    return ok;
  };
  // Removing t must leave the start tile still removable, until it has gone.
  const keepsStartRemovable = (t: number): boolean => {
    alive.delete(t);
    const ok = isConnected(alive) && removable(START_TILE);
    alive.add(t);
    return ok;
  };
  const startAt = 1 + rng.int(START_DROPS_WITHIN - 1);
  const order: number[] = [];
  while (order.length < DROP_COUNT) {
    let pick: number | undefined;
    if (!alive.has(START_TILE)) {
      pick = rng.shuffle([...alive]).find(removable);
    } else if (order.length >= startAt && removable(START_TILE)) {
      pick = START_TILE;
    } else {
      const candidates = rng.shuffle([...alive]).filter((t) => t !== START_TILE);
      pick = candidates.find(keepsStartRemovable) ?? candidates.find(removable);
    }
    alive.delete(pick!);
    order.push(pick!);
  }
  return order;
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

// Interval from drop k to drop k + 1, and the flash length of drop k.
export const intervalAfter = (k: number): number => lerp(INTERVAL_START_MS, INTERVAL_END_MS, k / (DROP_COUNT - 2));
export const warningOf = (k: number): number => lerp(WARN_START_MS, WARN_END_MS, k / (DROP_COUNT - 1));

export function buildSchedule(seed: number): Drop[] {
  const drops: Drop[] = [];
  let warnAt = FIRST_WARN_MS;
  dropOrder(seed).forEach((tile, k) => {
    drops.push({ tile, warnAt, dropAt: warnAt + warningOf(k) });
    warnAt += intervalAfter(k);
  });
  return drops;
}

export interface Board {
  warnAt: number[];  // per tile; Infinity if it never drops
  dropAt: number[];
}

export function buildBoard(seed: number): Board {
  const warnAt = new Array<number>(TILE_COUNT).fill(Infinity);
  const dropAt = new Array<number>(TILE_COUNT).fill(Infinity);
  for (const d of buildSchedule(seed)) {
    warnAt[d.tile] = d.warnAt;
    dropAt[d.tile] = d.dropAt;
  }
  return { warnAt, dropAt };
}

export type TileState = 'solid' | 'warning' | 'gone';

export function tileState(board: Board, tile: number, t: number): TileState {
  if (t >= board.dropAt[tile]!) return 'gone';
  return t >= board.warnAt[tile]! ? 'warning' : 'solid';
}

// 0 at the start of the warning, 1 at the drop.
export function warningProgress(board: Board, tile: number, t: number): number {
  const w = board.warnAt[tile]!;
  const d = board.dropAt[tile]!;
  return Math.min(1, Math.max(0, (t - w) / (d - w)));
}

// Tile under a point, or -1 outside the grid.
export function tileAt(x: number, y: number): number {
  const col = Math.floor((x - GRID_X + GAP / 2) / PITCH);
  const row = Math.floor((y - GRID_Y + GAP / 2) / PITCH);
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return -1;
  return row * COLS + col;
}

export const tileCentre = (tile: number): { x: number; y: number } => ({
  x: GRID_X + tileCol(tile) * PITCH + TILE / 2,
  y: GRID_Y + tileRow(tile) * PITCH + TILE / 2,
});

export interface Mover {
  x: number;
  y: number;
  // Drag the finger has made that the avatar has not yet followed.
  pendingX: number;
  pendingY: number;
}

export function startMover(): Mover {
  const c = tileCentre(START_TILE);
  return { x: c.x, y: c.y, pendingX: 0, pendingY: 0 };
}

// Relative drag: the finger's movement is added to the backlog, which the
// avatar then works off at no more than MAX_SPEED.
export function addDrag(m: Mover, dx: number, dy: number): void {
  m.pendingX += dx;
  m.pendingY += dy;
  const len = Math.hypot(m.pendingX, m.pendingY);
  if (len > MAX_BACKLOG) {
    m.pendingX *= MAX_BACKLOG / len;
    m.pendingY *= MAX_BACKLOG / len;
  }
}

// One step of dtMs. The avatar stays inside the grid.
export function stepMover(m: Mover, dtMs: number): void {
  const len = Math.hypot(m.pendingX, m.pendingY);
  if (len === 0) return;
  const move = Math.min(len, (MAX_SPEED * dtMs) / 1000);
  const k = move / len;
  m.x = Math.min(GRID_X + GRID_W, Math.max(GRID_X, m.x + m.pendingX * k));
  m.y = Math.min(GRID_Y + GRID_H, Math.max(GRID_Y, m.y + m.pendingY * k));
  m.pendingX -= m.pendingX * k;
  m.pendingY -= m.pendingY * k;
}

// Out when the avatar's centre is over a tile that has dropped.
export function isOut(board: Board, x: number, y: number, t: number): boolean {
  const tile = tileAt(x, y);
  return tile < 0 || tileState(board, tile, t) === 'gone';
}

// When exactly the player went out: when their tile dropped, or, if they
// walked onto an already-gone tile, the start of that step.
export function outTime(board: Board, x: number, y: number, prevT: number): number {
  const tile = tileAt(x, y);
  return Math.max(tile < 0 ? 0 : board.dropAt[tile]!, prevT);
}

export function survivedScore(timeMs: number, durationMs: number): number {
  return Math.round(Math.min(durationMs, Math.max(0, timeMs)));
}

// Game channel: a normal ['out'] when the player falls, so the stage (and the
// other phones' ghosts) know at once. Positions are the kit's volatile ['g', x, y].
export const OUT_TAG = 'out';
export const isOutMessage = (data: unknown): boolean => Array.isArray(data) && data[0] === OUT_TAG;
