// Blind Maze. Wiring, input and drawing on top of the kit; the rules are in
// logic.ts. The maze is shown for five seconds, then the walls hide and the
// clock starts. A four-button d-pad is drawn in the lower part of the canvas.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, darken, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, lighten, roundRectPath, mix, mountGame, rgba,
  type Frame,
} from '../kit';
import {
  COLS, EXIT_CELL, ROWS, START_CELL, STUDY_MS, STUN_MS,
  buildMaze, cellCol, cellRow, elapsedMs, finishScore, isOpen, isStunned, neighbour, newState, press,
  progressOf, routeFrom, unfinishedScore, wallKey, DIRS, type Dir,
} from './logic';

const CELL = 56;
const MAZE_W = COLS * CELL;
const MAZE_H = ROWS * CELL;
const MAZE_X = (360 - MAZE_W) / 2;
const MAZE_Y = 46;
const AVATAR_R = 17;
const WALL = 6;
const MOVE_MS = 90;
const HIDE_MS = 350; // how long the walls take to fade out

// The d-pad: up on top, left / down / right below it.
const BTN_W = 84;
const BTN_H = 62;
const PAD: Record<Dir, { x: number; y: number }> = {
  up: { x: 180, y: 506 },
  left: { x: 86, y: 578 },
  down: { x: 180, y: 578 },
  right: { x: 274, y: 578 },
};
const PANEL = { x: 24, y: 472, w: 312, h: 146 }; // study countdown / result, in place of the d-pad

const cellX = (cell: number): number => MAZE_X + cellCol(cell) * CELL;
const cellY = (cell: number): number => MAZE_Y + cellRow(cell) * CELL;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

// Which button a press landed on: the nearest centre among buttons whose
// (slightly enlarged) rectangle contains the point.
export function buttonAt(x: number, y: number): Dir | null {
  let best: Dir | null = null;
  let bestD = Infinity;
  for (const d of DIRS) {
    const p = PAD[d];
    const dx = Math.abs(x - p.x);
    const dy = Math.abs(y - p.y);
    if (dx <= BTN_W / 2 + 5 && dy <= BTN_H / 2 + 5 && dx * dx + dy * dy < bestD) {
      bestD = dx * dx + dy * dy;
      best = d;
    }
  }
  return best;
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  return mountGame(container, ctx, (kit) => {
    const maze = buildMaze(ctx.seed);
    const s = newState(maze);
    const queue: Dir[] = [];
    const down = new Map<number, Dir>(); // pointer id -> the button it is holding
    let lastT = 0;
    let finishedScore: number | null = null;

    kit.input({
      maxPointers: 2, // two thumbs can alternate
      hold(isDown, at, id) {
        if (!isDown) {
          down.delete(id);
          return;
        }
        const d = buttonAt(at.x, at.y);
        if (!d) return;
        down.set(id, d);
        queue.push(d);
      },
    });

    // Debug handle for browser tests; the dev page owns window.__game.
    (window as unknown as { __mazeDebug?: unknown }).__mazeDebug = {
      state: s,
      route: () => routeFrom(maze, s.cell).reduce<Dir[]>((out, cell, i, all) => {
        const from = i === 0 ? s.cell : all[i - 1]!;
        out.push(DIRS.find((d) => neighbour(from, d) === cell && isOpen(maze, from, d))!);
        return out;
      }, []),
      pad: PAD,
      time: () => lastT,
    };

    function drawWall(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string): void {
      c.strokeStyle = colour;
      c.lineWidth = WALL;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }

    function drawMaze(c: CanvasRenderingContext2D, t: number, f: Frame): void {
      const over = f.phase === 'over';
      // Interior walls: fully visible while studying, fading out when the walls hide.
      // After the end of the round everything comes back.
      let wallAlpha = 1 - clamp01((t - STUDY_MS) / HIDE_MS);
      if (over) wallAlpha = Math.max(wallAlpha, clamp01(f.overMs / 400));

      fillRoundRect(c, MAZE_X - 10, MAZE_Y - 10, MAZE_W + 20, MAZE_H + 20, 14, PALETTE.surface);
      c.save();
      roundRectPath(c, MAZE_X - 3, MAZE_Y - 3, MAZE_W + 6, MAZE_H + 6, 6);
      c.clip();
      // Floor, with the trail the player has walked.
      for (let cell = 0; cell < COLS * ROWS; cell++) {
        const x = cellX(cell);
        const y = cellY(cell);
        c.fillStyle = (cellCol(cell) + cellRow(cell)) % 2 === 0 ? '#27234f' : '#2b2757';
        c.fillRect(x, y, CELL, CELL);
        if (s.visited.has(cell) && cell !== START_CELL) {
          c.fillStyle = rgba(kit.ctx.me.colour, 0.16);
          c.fillRect(x, y, CELL, CELL);
        }
      }
      c.restore();

      // The start and the exit, always visible.
      const sx = cellX(START_CELL);
      const sy = cellY(START_CELL);
      c.fillStyle = rgba(PALETTE.teal, 0.3);
      c.fillRect(sx, sy, CELL, CELL);
      drawText(c, 'START', sx + CELL / 2, sy + CELL - 8, { size: 11, colour: PALETTE.teal });

      const ex = cellX(EXIT_CELL);
      const ey = cellY(EXIT_CELL);
      const glow = 0.28 + 0.12 * Math.sin(t / 220);
      c.fillStyle = rgba(PALETTE.yellow, glow);
      c.fillRect(ex, ey, CELL, CELL);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          c.fillStyle = (i + j) % 2 === 0 ? PALETTE.yellow : PALETTE.bg;
          c.fillRect(ex + 12 + i * 8, ey + 8 + j * 8, 8, 8);
        }
      }
      drawText(c, 'EXIT', ex + CELL / 2, ey + CELL - 9, { size: 11, colour: PALETTE.yellow });

      // Walls. Every wall is drawn from the cell on its right/below side only once.
      const wallColour = lighten(PALETTE.blue, 0.25);
      c.save();
      c.globalAlpha = wallAlpha;
      for (let cell = 0; cell < COLS * ROWS; cell++) {
        const x = cellX(cell);
        const y = cellY(cell);
        if (cellCol(cell) < COLS - 1 && !isOpen(maze, cell, 'right')) {
          if (!s.revealed.has(wallKey(cell, 'right')!)) drawWall(c, x + CELL, y, x + CELL, y + CELL, wallColour);
        }
        if (cellRow(cell) < ROWS - 1 && !isOpen(maze, cell, 'down')) {
          if (!s.revealed.has(wallKey(cell, 'down')!)) drawWall(c, x, y + CELL, x + CELL, y + CELL, wallColour);
        }
      }
      c.restore();

      // Walls found by bumping stay lit, with a flash when new.
      for (let cell = 0; cell < COLS * ROWS; cell++) {
        const x = cellX(cell);
        const y = cellY(cell);
        for (const d of ['right', 'down'] as const) {
          const k = wallKey(cell, d);
          if (k === null || !s.revealed.has(k)) continue;
          const fresh = s.bump && wallKey(s.bump.cell, s.bump.dir) === k ? clamp01(1 - (t - s.bump.at) / 500) : 0;
          const col = mix(PALETTE.pink, '#ffffff', fresh * 0.8);
          if (d === 'right') drawWall(c, x + CELL, y, x + CELL, y + CELL, col);
          else drawWall(c, x, y + CELL, x + CELL, y + CELL, col);
        }
      }

      // The outer frame is always visible.
      c.strokeStyle = wallColour;
      c.lineWidth = WALL;
      c.lineJoin = 'round';
      c.strokeRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
    }

    function avatarPos(t: number): { x: number; y: number } {
      const cx = cellX(s.cell) + CELL / 2;
      const cy = cellY(s.cell) + CELL / 2;
      const px = cellX(s.from) + CELL / 2;
      const py = cellY(s.from) + CELL / 2;
      const k = clamp01((t - s.movedAt) / MOVE_MS);
      const e = 1 - (1 - k) * (1 - k);
      let x = px + (cx - px) * e;
      let y = py + (cy - py) * e;
      if (s.bump) {
        // Lunge at the wall and rebound, then tremble while stunned.
        const age = t - s.bump.at;
        const toward = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] }[s.bump.dir];
        if (age < 140) {
          const push = Math.sin((age / 140) * Math.PI) * 10;
          x += toward[0]! * push;
          y += toward[1]! * push;
        }
        if (age < STUN_MS) {
          x += Math.sin(age / 18) * 2.2 * (1 - age / STUN_MS) * (toward[0] === 0 ? 1 : 0);
          y += Math.sin(age / 18) * 2.2 * (1 - age / STUN_MS) * (toward[1] === 0 ? 1 : 0);
        }
      }
      return { x, y };
    }

    function drawButton(c: CanvasRenderingContext2D, dir: Dir, enabled: boolean, stunned: boolean): void {
      const p = PAD[dir];
      const pressed = enabled && [...down.values()].includes(dir);
      const lift = pressed ? 0 : 5;
      const x = p.x - BTN_W / 2;
      const y = p.y - BTN_H / 2 + (pressed ? 5 : 0);
      const face = stunned ? mix(PALETTE.surfaceRaised, PALETTE.bad, 0.35) : pressed ? PALETTE.yellow : PALETTE.surfaceRaised;
      c.save();
      c.globalAlpha = enabled ? 1 : 0.5;
      fillRoundRect(c, x, y + lift, BTN_W, BTN_H - 5, 16, darken(face, 0.5));
      fillRoundRect(c, x, y, BTN_W, BTN_H - 5, 16, face);
      // Arrow
      const mid = { x: p.x, y: y + (BTN_H - 5) / 2 };
      const ang = { up: -Math.PI / 2, right: 0, down: Math.PI / 2, left: Math.PI }[dir];
      c.translate(mid.x, mid.y);
      c.rotate(ang);
      c.beginPath();
      c.moveTo(14, 0);
      c.lineTo(-8, -15);
      c.lineTo(-8, 15);
      c.closePath();
      c.fillStyle = pressed ? PALETTE.bg : PALETTE.text;
      c.fill();
      c.restore();
    }

    function drawPanelFrame(c: CanvasRenderingContext2D, accent: string): void {
      fillRoundRect(c, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 22, PALETTE.surface);
      c.strokeStyle = rgba(accent, 0.7);
      c.lineWidth = 3;
      roundRectPath(c, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 22);
      c.stroke();
    }

    return {
      update(_dt, t) {
        lastT = t;
        for (const d of queue.splice(0)) {
          const r = press(s, d, t);
          if (r === 'bump') {
            try {
              navigator.vibrate?.(60);
            } catch {
              // not supported
            }
          }
        }
        kit.progress(progressOf(s));
        if (s.finishedAt !== null && finishedScore === null) {
          finishedScore = finishScore(s.finishedAt);
          kit.finish(finishedScore);
        }
      },

      draw(c, f) {
        const t = f.t;
        const studying = t < STUDY_MS && f.phase !== 'over';
        fillBackground(c);
        drawMaze(c, t, f);

        // The route home, shown after time-up.
        if (f.phase === 'over' && s.finishedAt === null) {
          const k = clamp01(f.overMs / 500);
          c.save();
          c.globalAlpha = 0.9 * k;
          c.strokeStyle = PALETTE.yellow;
          c.lineWidth = 4;
          c.setLineDash([2, 9]);
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(cellX(s.cell) + CELL / 2, cellY(s.cell) + CELL / 2);
          for (const cell of routeFrom(maze, s.cell)) c.lineTo(cellX(cell) + CELL / 2, cellY(cell) + CELL / 2);
          c.stroke();
          c.restore();
        }

        // The avatar, with a shadow and a stun ring.
        const a = avatarPos(t);
        const stunned = isStunned(s, t) && f.phase === 'playing';
        c.fillStyle = rgba('#000000', 0.3);
        c.beginPath();
        c.ellipse(a.x + 1.5, a.y + AVATAR_R * 0.85, AVATAR_R * 0.9, AVATAR_R * 0.4, 0, 0, Math.PI * 2);
        c.fill();
        drawAvatar(c, a.x, a.y, AVATAR_R, kit.ctx.me.colour);
        if (stunned) {
          const left = (s.stunUntil - t) / STUN_MS;
          c.strokeStyle = PALETTE.bad;
          c.lineWidth = 4;
          c.lineCap = 'round';
          c.beginPath();
          c.arc(a.x, a.y, AVATAR_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
          c.stroke();
        }

        // The hide moment: a flash across the maze and GO.
        const sinceHide = t - STUDY_MS;
        if (f.phase !== 'ready' && sinceHide >= 0 && sinceHide < 800) {
          c.fillStyle = rgba('#ffffff', 0.35 * clamp01(1 - sinceHide / 260));
          c.fillRect(MAZE_X - 10, MAZE_Y - 10, MAZE_W + 20, MAZE_H + 20);
          const pop = 1 + 0.4 * clamp01(1 - sinceHide / 200);
          c.save();
          c.translate(180, MAZE_Y + MAZE_H / 2 - 20);
          c.scale(pop, pop);
          c.globalAlpha = clamp01(1.6 - sinceHide / 500);
          drawText(c, 'GO!', 2, 4, { size: 84, colour: rgba('#000000', 0.45) });
          drawText(c, 'GO!', 0, 0, { size: 84, colour: PALETTE.yellow });
          drawText(c, 'WALLS HIDDEN', 0, 52, { size: 20, colour: PALETTE.text });
          c.restore();
        }

        // HUD
        const playedMs = Math.min(elapsedMs(f.phase === 'over' && s.finishedAt !== null ? s.finishedAt : t), 1e9);
        drawHud(c, 'BLIND MAZE', studying ? 'MEMORISE' : `${(playedMs / 1000).toFixed(1)}s`);

        // The lower part: study countdown, d-pad, or the result.
        if (f.phase === 'over') {
          const k = clamp01(f.overMs / 220);
          const pop = 1 + (1 - k) * 0.25;
          const ok = s.finishedAt !== null;
          c.save();
          c.globalAlpha = k;
          drawPanelFrame(c, ok ? PALETTE.good : PALETTE.bad);
          c.translate(180, PANEL.y + 52);
          c.scale(pop, pop);
          drawText(c, ok ? 'EXIT!' : 'TIME UP', 0, 0, { size: 60, colour: ok ? PALETTE.good : PALETTE.bad });
          c.restore();
          c.save();
          c.globalAlpha = k;
          const detail = ok
            ? formatScore('maze', finishedScore ?? 0)
            : `${s.bestLeft} ${s.bestLeft === 1 ? 'move' : 'moves'} from the exit`;
          drawText(c, detail, 180, PANEL.y + 108, { size: ok ? 38 : 22, colour: PALETTE.text });
          c.restore();
        } else if (studying) {
          drawPanelFrame(c, PALETTE.yellow);
          const left = Math.max(0, STUDY_MS - t);
          drawText(c, f.phase === 'ready' ? 'GET READY' : 'MEMORISE THE MAZE', 180, PANEL.y + 26, {
            size: 18, colour: PALETTE.textDim,
          });
          drawText(c, String(Math.ceil(left / 1000)), 180, PANEL.y + 76, {
            size: 72, colour: left < 1500 ? PALETTE.bad : PALETTE.yellow,
          });
          fillRoundRect(c, PANEL.x + 24, PANEL.y + 120, PANEL.w - 48, 10, 5, PALETTE.bg);
          const frac = clamp01(left / STUDY_MS);
          if (frac > 0) fillRoundRect(c, PANEL.x + 24, PANEL.y + 120, Math.max(10, (PANEL.w - 48) * frac), 10, 5, PALETTE.yellow);
        } else {
          for (const d of DIRS) drawButton(c, d, !stunned, stunned);
          const msg = stunned
            ? { text: 'BUMPED A WALL', colour: PALETTE.bad }
            : sinceHide < 3500
              ? { text: 'Walls hidden: find the exit', colour: PALETTE.text }
              : s.bumps > 0
                ? { text: `${s.bumps} ${s.bumps === 1 ? 'bump' : 'bumps'}`, colour: PALETTE.textDim }
                : { text: 'Find the exit', colour: PALETTE.textDim };
          drawText(c, msg.text, 180, 461, { size: 16, colour: msg.colour });
        }
      },

      score: () => unfinishedScore(s, ctx.durationMs),
    };
  });
}
