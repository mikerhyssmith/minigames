// Stack. Wiring, input and drawing on top of the kit; the rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, clamp, darken, drawHud, drawText, fillBackground, fillRoundRect, lighten, mix, mountGame, rgba,
  roundRectPath,
  type Frame,
} from '../kit';
import {
  BLOCK_H, blocksPlaced, camAt, createState, drop, movingAt, press, progressOf, scoreOf, step,
  topBlock,
} from './logic';

declare global {
  interface Window {
    __dbg?: unknown;
  }
}

const BASE_TOP = 560;                // screen y of the base block's top edge before the camera scrolls
const LEVEL_COLOURS = [PALETTE.blue, PALETTE.teal, PALETTE.pink, PALETTE.yellow, PALETTE.good];
const levelColour = (level: number): string =>
  level === 0 ? lighten(PALETTE.surfaceRaised, 0.25) : LEVEL_COLOURS[(level - 1) % LEVEL_COLOURS.length]!;

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  return mountGame(container, ctx, (kit) => {
    const s = createState(ctx.seed);

    // The press is judged in update (see logic.step), at the game time of the touch.
    kit.input({ hold: (down, _at, _id, t) => down && press(s, t) });

    let lastT = 0;
    window.__dbg = { state: s, movingAt, drop, t: () => lastT, now: () => kit.t };

    const screenTop = (level: number, cam: number): number => BASE_TOP - (level - cam) * BLOCK_H;

    function drawBlock(
      c: CanvasRenderingContext2D, left: number, top: number, w: number, colour: string, flash = 0,
    ): void {
      if (w <= 0) return;
      const face = flash > 0 ? mix(colour, '#ffffff', flash) : colour;
      const r = Math.min(7, w / 2);
      fillRoundRect(c, left, top + 4, w, BLOCK_H - 2, r, darken(colour, 0.45)); // chunky lower edge
      fillRoundRect(c, left, top, w, BLOCK_H - 3, r, face);
      if (w > 14) fillRoundRect(c, left + 4, top + 3, w - 8, 6, 3, rgba(lighten(colour, 0.65), 0.45));
    }

    return {
      update(dt, t) {
        lastT = t;
        const r = step(s, dt, t);
        if (r === null) return;
        kit.progress(progressOf(s));
        if (r === 'perfect') {
          try {
            navigator.vibrate?.(12);
          } catch {
            // not supported
          }
        }
        if (r === 'miss') kit.finish(scoreOf(s));
      },

      draw(c, f: Frame) {
        const tv = f.t + f.overMs;
        const cam = camAt(s, tv);
        fillBackground(c);

        // Faint level lines so the climb reads as height.
        c.fillStyle = rgba('#ffffff', 0.04);
        for (let lv = Math.floor(cam) - 1; lv < Math.floor(cam) + 26; lv += 2) {
          const y = screenTop(lv, cam);
          if (y > 56 && y < 640) c.fillRect(0, y, 360, BLOCK_H);
        }

        // Ground under the base.
        const groundY = screenTop(0, cam) + BLOCK_H + 2;
        if (groundY < 640) {
          fillRoundRect(c, -20, groundY, 400, 640 - groundY + 20, 0, PALETTE.surface);
          c.fillStyle = PALETTE.surfaceRaised;
          c.fillRect(0, groundY, 360, 4);
        }

        const top = topBlock(s);
        const topLevel = s.tower.length - 1;
        const movingLevel = s.tower.length;
        const movingY = screenTop(movingLevel, cam);

        // Guide lines up from the tower's top edges: where to line the block up.
        if (!s.over && f.phase !== 'over') {
          c.save();
          c.setLineDash([4, 6]);
          c.lineWidth = 1.5;
          c.strokeStyle = rgba('#ffffff', 0.22);
          for (const x of [top.left, top.left + top.w]) {
            c.beginPath();
            c.moveTo(x, 64);
            c.lineTo(x, movingY);
            c.stroke();
          }
          c.restore();
        }

        // The tower. A block that just landed settles with a small bounce.
        for (let lv = 0; lv < s.tower.length; lv++) {
          const y = screenTop(lv, cam);
          if (y > 640 || y < 30) continue;
          const b = s.tower[lv]!;
          let dy = 0;
          let flash = 0;
          if (lv === topLevel && lv > 0) {
            const k = clamp((tv - s.placedT) / 130, 0, 1);
            dy = -(1 - k) * (1 - k) * 9;
            const burst = s.bursts[s.bursts.length - 1];
            if (burst && burst.level === lv) flash = Math.max(0, 1 - (tv - burst.t0) / 160) * 0.7;
          }
          drawBlock(c, b.left, y + dy, b.w, levelColour(lv), flash);
        }

        // Sliced-off pieces tumbling away.
        for (const p of s.pieces) {
          const tt = (tv - p.t0) / 1000;
          if (tt > 1.1) continue;
          const y = screenTop(p.level, cam);
          const cx = p.left + p.w / 2;
          c.save();
          c.globalAlpha = clamp(1.2 - tt * 1.1, 0, 1);
          c.translate(cx + p.dir * (40 + 70 * tt) * tt, y + BLOCK_H / 2 + 700 * tt * tt);
          c.rotate(p.dir * tt * 2.2);
          drawBlock(c, -p.w / 2, -BLOCK_H / 2, p.w, levelColour(p.level));
          c.restore();
        }

        // The moving block.
        if (!s.over && f.phase !== 'over') {
          const m = movingAt(s, f.t);
          drawBlock(c, m.left, movingY, m.w, levelColour(movingLevel));
        } else if (f.phase === 'ready') {
          const m = movingAt(s, 0);
          drawBlock(c, m.left, movingY, m.w, levelColour(movingLevel));
        }

        // Perfect drops: a ring flaring off the block and a streak callout.
        for (const b of s.bursts) {
          const k = (tv - b.t0) / 650;
          if (k < 0 || k > 1) continue;
          const y = screenTop(b.level, cam);
          const grow = 1 - (1 - Math.min(1, k * 1.6)) ** 2;
          c.save();
          c.globalAlpha = 1 - k;
          c.lineWidth = 4;
          c.strokeStyle = PALETTE.yellow;
          const pad = 4 + grow * 20;
          const h = BLOCK_H - 3 + grow * 14;
          const yy = y - grow * 7;
          const rr = 8 + grow * 8;
          roundRectPath(c, b.left - pad, yy, b.w + pad * 2, h, rr);
          c.stroke();
          c.restore();
          const label = b.streak > 1 ? `PERFECT x${b.streak}` : 'PERFECT';
          const pop = 1 + Math.max(0, 1 - k * 5) * 0.4;
          c.save();
          c.translate(180, y - 64 - k * 26);
          c.scale(pop, pop);
          c.globalAlpha = Math.min(1, (1 - k) * 2.4);
          drawText(c, label, 1, 2, { size: 26, colour: rgba('#000000', 0.5) });
          drawText(c, label, 0, 0, { size: 26, colour: PALETTE.yellow });
          c.restore();
        }

        drawHud(c, 'STACK', blocksPlaced(s) === 1 ? '1 block' : `${blocksPlaced(s)} blocks`);
        // Time left.
        const left = clamp(1 - f.t / ctx.durationMs, 0, 1);
        fillRoundRect(c, 16, 38, 328, 5, 2.5, rgba('#ffffff', 0.1));
        if (left > 0) fillRoundRect(c, 16, 38, 328 * left, 5, 2.5, left < 0.2 ? PALETTE.bad : PALETTE.teal);

        if (f.phase === 'ready') {
          drawText(c, 'GET READY', 180, 230, { size: 26, colour: PALETTE.yellow });
        } else if (blocksPlaced(s) === 0 && !s.over && f.phase === 'playing') {
          drawText(c, 'Tap anywhere to drop', 180, 230, { size: 20, colour: PALETTE.textDim });
        }

        if (f.phase === 'over') {
          const a = clamp((f.overMs - (s.over ? 500 : 150)) / 250, 0, 1);
          if (a > 0) {
            c.save();
            c.globalAlpha = a;
            fillRoundRect(c, 40, 228, 280, 170, 24, rgba(PALETTE.bg, 0.92));
            drawText(c, s.over ? 'MISSED!' : "TIME'S UP", 180, 268, {
              size: 30, colour: s.over ? PALETTE.bad : PALETTE.yellow,
            });
            drawText(c, String(blocksPlaced(s)), 180, 328, { size: 64, colour: PALETTE.text });
            drawText(c, blocksPlaced(s) === 1 ? 'BLOCK' : 'BLOCKS', 180, 376, { size: 20, colour: PALETTE.textDim });
            c.restore();
          }
        }
      },

      score: () => scoreOf(s),
    };
  });
}
