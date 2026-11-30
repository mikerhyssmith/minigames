// Last Tile. Wiring, input and drawing on top of the kit; the rules are in
// logic.ts. This is the reference for how a kit game is laid out.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, mountGame, rgba,
  type Frame, type KitGhostPose,
} from '../kit';
import { drawBoard } from './draw';
import {
  AVATAR_R, GRID_H, GRID_Y,
  OUT_TAG, addDrag, buildBoard, isOut, isOutMessage, outTime, startMover, stepMover, survivedScore,
  type Board, type Mover,
} from './logic';

declare global {
  interface Window {
    // Debug handle for scripted play (the e2e test): the avatar, the drop times and the game time.
    __tiles?: { me: Mover; board: Board; t(): number; outAt(): number | null; ghosts(): KitGhostPose[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const board = buildBoard(ctx.seed);
    const me = startMover();
    let outAt: number | null = null; // game time the player went out
    let lastT = 0;

    kit.input({ drag: (dx, dy) => addDrag(me, dx, dy) });

    // Another player's fall: their ghost goes at once instead of fading after 1.5 s.
    kit.onMessage((m) => {
      if (isOutMessage(m.data)) kit.ghosts.drop(m.from);
    });

    window.__tiles = { me, board, t: () => lastT, outAt: () => outAt, ghosts: () => kit.ghosts.poses() };

    return {
      update(dt, t) {
        const prevT = t - dt;
        lastT = t;
        stepMover(me, dt);
        kit.progress(t / ctx.durationMs);
        if (outAt === null) kit.ghosts.publish(me.x, me.y);
        if (outAt === null && isOut(board, me.x, me.y, t)) {
          outAt = outTime(board, me.x, me.y, prevT);
          kit.send([OUT_TAG]); // before finish: the last player's result ends the round at once
          try {
            navigator.vibrate?.(150);
          } catch {
            // not supported
          }
          kit.finish(survivedScore(outAt, ctx.durationMs));
        }
      },

      draw(c, f: Frame) {
        const t = outAt ?? f.t;
        fillBackground(c);
        // After the game ends the board keeps animating for a moment (overMs).
        drawBoard(c, board, f.t + f.overMs);

        kit.ghosts.draw(c, { radius: AVATAR_R });

        // The avatar: shadow, then the disc. After going out it sinks.
        const sink = outAt === null ? 0 : Math.min(1, (f.t - outAt + f.overMs) / 450);
        c.save();
        c.globalAlpha = 1 - sink;
        c.fillStyle = rgba('#000000', 0.3);
        c.beginPath();
        c.ellipse(me.x + 2, me.y + AVATAR_R * 0.9, AVATAR_R * 0.95, AVATAR_R * 0.45, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
        drawAvatar(c, me.x, me.y - sink * 6, AVATAR_R, kit.ctx.me.colour, { scale: 1 - sink * 0.7, alpha: 1 - sink });

        drawHud(c, 'LAST TILE', formatScore('tiles', Math.min(t, ctx.durationMs)));

        if (f.phase === 'ready') {
          drawText(c, 'GET READY', 180, GRID_Y + GRID_H + 44, { size: 26, colour: PALETTE.yellow });
        } else if (f.phase === 'playing' && f.t < 3000) {
          drawText(c, 'Drag anywhere to move', 180, GRID_Y + GRID_H + 44, {
            size: 18, colour: PALETTE.textDim, alpha: Math.min(1, (3000 - f.t) / 600),
          });
        }

        if (outAt !== null) {
          const a = Math.min(1, f.overMs / 200);
          c.fillStyle = rgba(PALETTE.bad, 0.22 * (1 - a * 0.5));
          c.fillRect(0, 0, 360, 640);
          const pop = 1 + Math.max(0, 1 - f.overMs / 220) * 0.35;
          const slide = Math.min(1, f.overMs / 160);
          c.save();
          c.globalAlpha = slide;
          fillRoundRect(c, 40, 250, 280, 170, 26, rgba(PALETTE.bg, 0.88));
          c.restore();
          c.save();
          c.globalAlpha = slide;
          c.translate(180, 308);
          c.scale(pop, pop);
          drawText(c, 'OUT', 3, 4, { size: 88, colour: rgba('#000000', 0.4) });
          drawText(c, 'OUT', 0, 0, { size: 88, colour: PALETTE.bad });
          c.restore();
          drawText(c, `You lasted ${formatScore('tiles', outAt)}`, 180, 380, { size: 24, colour: PALETTE.text, alpha: slide });
        } else if (f.phase === 'over') {
          drawText(c, 'MADE IT!', 180, 320, { size: 64, colour: PALETTE.good });
        }
      },

      score: () => ctx.durationMs,
    };
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      delete window.__tiles;
      instance.destroy();
    },
  };
}
