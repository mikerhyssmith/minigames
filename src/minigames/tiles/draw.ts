// Last Tile's board, drawn from game time alone: the phone and the stage view
// show the same tiles flashing and dropping.

import { PALETTE, darken, fillRoundRect, lighten, rgba } from '../kit';
import {
  GRID_H, GRID_W, GRID_X, GRID_Y, PITCH, TILE, TILE_COUNT, tileCol, tileRow, tileState, warningProgress,
  type Board,
} from './logic';

export const FALL_MS = 520;

function drawTile(c: CanvasRenderingContext2D, board: Board, tile: number, t: number): void {
  const x = GRID_X + tileCol(tile) * PITCH;
  const y = GRID_Y + tileRow(tile) * PITCH;
  const state = tileState(board, tile, t);
  let face: string = PALETTE.blue;
  let dx = 0;
  let dy = 0;
  let scale = 1;
  let alpha = 1;
  let rot = 0;

  if (state === 'warning') {
    // Flash faster as the drop nears, and shake a little at the end.
    const p = warningProgress(board, tile, t);
    const ms = t - board.warnAt[tile]!;
    const period = 260 - 170 * p;
    const on = Math.floor(ms / (period / 2)) % 2 === 0;
    face = on ? PALETTE.yellow : PALETTE.bad;
    if (p > 0.6) dx = Math.sin(ms / 14) * 1.6 * p;
  } else if (state === 'gone') {
    const k = (t - board.dropAt[tile]!) / FALL_MS;
    if (k >= 1) return;
    const e = k * k;
    face = PALETTE.bad;
    dy = e * 90;
    scale = 1 - e * 0.45;
    alpha = 1 - e;
    rot = (tile % 2 ? 1 : -1) * e * 0.5;
  }

  c.save();
  c.globalAlpha = alpha;
  c.translate(x + TILE / 2 + dx, y + TILE / 2 + dy);
  c.rotate(rot);
  c.scale(scale, scale);
  const h = TILE / 2;
  fillRoundRect(c, -h, -h + 6, TILE, TILE, 12, darken(face, 0.45)); // chunky lower edge
  fillRoundRect(c, -h, -h, TILE, TILE - 2, 12, face);
  fillRoundRect(c, -h + 5, -h + 5, TILE - 10, 9, 5, rgba(lighten(face, 0.6), 0.45));
  c.restore();
}

function drawEmptyCell(c: CanvasRenderingContext2D, tile: number): void {
  const x = GRID_X + tileCol(tile) * PITCH;
  const y = GRID_Y + tileRow(tile) * PITCH;
  fillRoundRect(c, x + 6, y + 6, TILE - 12, TILE - 12, 10, rgba(PALETTE.surface, 0.55));
}

// The pit under the grid, the empty cells, then every tile at game time t.
export function drawBoard(c: CanvasRenderingContext2D, board: Board, t: number): void {
  // Faint pit under the grid so dropped tiles leave a visible hole.
  fillRoundRect(c, GRID_X - 8, GRID_Y - 8, GRID_W + 16, GRID_H + 16, 18, rgba(PALETTE.surface, 0.5));
  for (let i = 0; i < TILE_COUNT; i++) drawEmptyCell(c, i);
  for (let i = 0; i < TILE_COUNT; i++) drawTile(c, board, i, t);
}
