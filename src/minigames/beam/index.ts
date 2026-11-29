// Beam Jump. Wiring, input and drawing on top of the kit; the rules are in
// logic.ts. The left half of the screen is JUMP (instant on press) and the
// right half is DUCK (while held), so the whole screen is the touch target.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  ARENA_W, PALETTE, darken, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, lighten,
  mountGame, rgba, type Frame,
} from '../kit';
import {
  AVATAR_R, AVATAR_X, BEAM_HALF_W, DURATION_MS, HIGH_BOTTOM, LOW_H, SPAWN_X,
  beamX, bodyHeight, buildBeams, feetHeight, hitBeam, isDucking, scrollAt, startRunner, stepRunner, survivedScore,
  type Beam,
} from './logic';

const GROUND_Y = 400;
const CEIL_Y = 150;
const BTN_Y = 478;
const BTN_H = 134;
const PRESS_FLASH_MS = 130;

declare global {
  interface Window {
    __beam?: { t(): number; beams: Beam[]; outAt(): number | null };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const beams = buildBeams(ctx.seed);
    const me = startRunner();
    let outAt: number | null = null;
    let hitBy: Beam | null = null;
    let lastT = 0;
    let jumpFlashAt = -1e9;
    const pointerRole = new Map<number, 'jump' | 'duck'>();

    kit.input({
      maxPointers: 3,
      hold(down, at, id) {
        if (down) {
          const role = at.x < ARENA_W / 2 ? 'jump' : 'duck';
          pointerRole.set(id, role);
          if (role === 'jump') {
            me.jumpPressed = true;
            jumpFlashAt = performance.now();
          } else {
            me.duckHeld = true;
          }
        } else if (pointerRole.get(id) === 'duck') {
          pointerRole.delete(id);
          me.duckHeld = [...pointerRole.values()].includes('duck');
        } else {
          pointerRole.delete(id);
        }
      },
    });

    window.__beam = { t: () => lastT, beams, outAt: () => outAt };

    // The world as it was at time t.
    function drawWorld(c: CanvasRenderingContext2D, t: number, over: number): void {
      const scroll = scrollAt(t);

      // Far pillars, slow parallax.
      for (let i = -1; i < 8; i++) {
        const x = i * 60 - (scroll * 0.18 % 60);
        c.fillStyle = rgba(PALETTE.surface, 0.55);
        c.fillRect(x, CEIL_Y + 14, 14, GROUND_Y - CEIL_Y - 14);
      }
      // Faint horizon lines for depth.
      for (let i = 0; i < 4; i++) {
        c.fillStyle = rgba(PALETTE.surfaceRaised, 0.28);
        c.fillRect(0, CEIL_Y + 50 + i * 58, ARENA_W, 2);
      }

      // Ceiling rail with emitter lights.
      c.fillStyle = PALETTE.surfaceRaised;
      c.fillRect(0, CEIL_Y - 22, ARENA_W, 22);
      c.fillStyle = darken(PALETTE.surfaceRaised, 0.4);
      c.fillRect(0, CEIL_Y - 4, ARENA_W, 4);
      for (let i = -1; i < 10; i++) {
        const x = i * 44 - (scroll * 0.5 % 44);
        fillRoundRect(c, x, CEIL_Y - 16, 22, 8, 4, rgba(PALETTE.pink, 0.55));
      }

      // Platform with floor marks sweeping past at full speed.
      c.fillStyle = PALETTE.surface;
      c.fillRect(0, GROUND_Y, ARENA_W, 56);
      c.fillStyle = PALETTE.surfaceRaised;
      c.fillRect(0, GROUND_Y, ARENA_W, 6);
      c.fillStyle = lighten(PALETTE.surfaceRaised, 0.25);
      c.fillRect(0, GROUND_Y, ARENA_W, 2);
      for (let i = -1; i < 12; i++) {
        const x = i * 40 - (scroll % 40);
        c.fillStyle = rgba(PALETTE.textDim, 0.28);
        c.fillRect(x, GROUND_Y + 22, 22, 4);
      }
      c.fillStyle = darken(PALETTE.surface, 0.35);
      c.fillRect(0, GROUND_Y + 56, ARENA_W, 24);

      // Beams.
      beams.forEach((b, i) => {
        const x = beamX(b, t);
        if (x > SPAWN_X || x < -40) return;
        drawBeam(c, b, x, t, i);
      });

      drawRunner(c, t, over);
    }

    function drawBeam(c: CanvasRenderingContext2D, b: Beam, x: number, t: number, index: number): void {
      const low = b.kind === 'low';
      const colour = low ? PALETTE.yellow : PALETTE.pink;
      const top = low ? GROUND_Y - LOW_H : CEIL_Y;
      const bottom = low ? GROUND_Y : GROUND_Y - HIGH_BOTTOM;
      const w = BEAM_HALF_W * 2;
      const hot = b === hitBy;

      // Speed streak behind the beam, longer when it is faster.
      const streak = 26 + b.speed * 0.12;
      const grad = c.createLinearGradient(x + BEAM_HALF_W, 0, x + BEAM_HALF_W + streak, 0);
      grad.addColorStop(0, rgba(colour, 0.45));
      grad.addColorStop(1, rgba(colour, 0));
      c.fillStyle = grad;
      c.fillRect(x + BEAM_HALF_W, top + 3, streak, bottom - top - 6);

      // Glow, body and a bright core.
      c.fillStyle = rgba(colour, 0.2);
      c.fillRect(x - BEAM_HALF_W - 5, top, w + 10, bottom - top);
      fillRoundRect(c, x - BEAM_HALF_W, top, w, bottom - top, 6, hot ? '#ffffff' : darken(colour, 0.25));
      fillRoundRect(c, x - BEAM_HALF_W + 3, top + 3, w - 6, bottom - top - 6, 4, hot ? '#ffffff' : colour);
      fillRoundRect(c, x - 3, top + 5, 6, bottom - top - 10, 3, rgba('#ffffff', 0.75));

      // Chevrons point the way out: up for a low beam, down for a high one.
      const cy = low ? top - 16 : bottom + 16;
      const dir = low ? -1 : 1;
      const pulse = 0.6 + 0.4 * Math.sin(t / 90);
      c.save();
      c.strokeStyle = rgba(colour, pulse);
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(x - 9, cy - dir * 4);
      c.lineTo(x, cy + dir * 5);
      c.lineTo(x + 9, cy - dir * 4);
      c.stroke();
      c.restore();

      // Teach the first two beams by name.
      if (index < 2 && x < ARENA_W - 10) {
        const label = low ? 'JUMP' : 'DUCK';
        drawText(c, label, x, low ? top - 40 : bottom + 40, { size: 20, colour, alpha: Math.min(1, (ARENA_W - x) / 80) });
      }
    }

    function drawRunner(c: CanvasRenderingContext2D, t: number, over: number): void {
      const h = feetHeight(me);
      const feetY = GROUND_Y - h;
      const ducking = isDucking(me);
      const out = outAt !== null;
      const knock = out ? Math.min(1, over / 400) : 0;

      // Shadow shrinks as the avatar rises.
      c.fillStyle = rgba('#000000', 0.32 * (1 - Math.min(1, h / 140)));
      c.beginPath();
      c.ellipse(AVATAR_X, GROUND_Y + 3, AVATAR_R * (1 - h / 260) * (ducking ? 1.25 : 1), 5, 0, 0, Math.PI * 2);
      c.fill();

      c.save();
      c.translate(AVATAR_X - knock * 26, feetY - knock * 14 * (1 - knock));
      if (out) c.rotate(-knock * 0.5);
      // Ducking squashes the body down to the hitbox height; take-off stretches it.
      const body = bodyHeight(me);
      let sy = body / (AVATAR_R * 2);
      let sx = ducking ? 1.22 : 1;
      if (!ducking && h > 0) {
        sy = 1.08;
        sx = 0.94;
      }
      c.scale(sx, sy);
      const flash = out && over < 160 && Math.floor(over / 40) % 2 === 0;
      drawAvatar(c, 0, -AVATAR_R, AVATAR_R, flash ? '#ffffff' : kit.ctx.me.colour, { alpha: out ? 1 - knock * 0.35 : 1 });
      c.restore();

      // Hit burst at the contact point.
      if (out && hitBy && over < 350) {
        const k = over / 350;
        const hx = AVATAR_X + 10;
        const hy = GROUND_Y - (hitBy.kind === 'low' ? 14 : 40);
        c.save();
        c.globalAlpha = 1 - k;
        c.strokeStyle = '#ffffff';
        c.lineWidth = 4;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          c.beginPath();
          c.moveTo(hx + Math.cos(a) * (10 + k * 10), hy + Math.sin(a) * (10 + k * 10));
          c.lineTo(hx + Math.cos(a) * (22 + k * 34), hy + Math.sin(a) * (22 + k * 34));
          c.stroke();
        }
        c.restore();
      }
    }

    function drawButton(
      c: CanvasRenderingContext2D, x: number, label: string, hint: string, colour: string, pressed: boolean, up: boolean,
    ): void {
      const w = ARENA_W / 2 - 22;
      const y = BTN_Y + (pressed ? 5 : 0);
      fillRoundRect(c, x, BTN_Y + 8, w, BTN_H, 24, darken(colour, 0.55));
      fillRoundRect(c, x, y, w, BTN_H, 24, pressed ? lighten(colour, 0.25) : colour);
      fillRoundRect(c, x + 8, y + 8, w - 16, 16, 8, rgba('#ffffff', pressed ? 0.12 : 0.25));
      // Arrow icon.
      const cx = x + w / 2;
      c.save();
      c.fillStyle = PALETTE.bg;
      c.beginPath();
      const dir = up ? -1 : 1;
      const ay = y + 56;
      c.moveTo(cx - 20, ay - dir * 8);
      c.lineTo(cx + 20, ay - dir * 8);
      c.lineTo(cx, ay + dir * 14);
      c.closePath();
      c.fill();
      c.restore();
      drawText(c, label, cx, y + 90, { size: 30, colour: PALETTE.bg });
      drawText(c, hint, cx, y + 118, { size: 15, colour: rgba(PALETTE.bg, 0.7) });
    }

    return {
      update(dt, t) {
        lastT = t;
        stepRunner(me, dt, t);
        kit.progress(t / ctx.durationMs);
        const b = hitBeam(me, beams, t);
        if (b && outAt === null) {
          outAt = t;
          hitBy = b;
          try {
            navigator.vibrate?.(150);
          } catch {
            // not supported
          }
          kit.finish(survivedScore(t));
        }
      },

      draw(c: CanvasRenderingContext2D, f: Frame) {
        const t = outAt ?? f.t;
        fillBackground(c);
        c.save();
        if (outAt !== null && f.overMs < 300) {
          const s = 5 * (1 - f.overMs / 300);
          c.translate(Math.sin(f.overMs / 17) * s, Math.cos(f.overMs / 13) * s);
        }
        drawWorld(c, t, f.overMs);
        c.restore();

        // Time bar.
        fillRoundRect(c, 16, 44, ARENA_W - 32, 8, 4, rgba(PALETTE.surface, 0.9));
        const frac = Math.min(1, t / DURATION_MS);
        if (frac > 0) fillRoundRect(c, 16, 44, Math.max(8, (ARENA_W - 32) * frac), 8, 4, outAt === null ? PALETTE.teal : PALETTE.bad);
        const cleared = beams.filter((b) => b.arrive + 60 < t).length;
        drawHud(c, 'BEAM JUMP', formatScore('beam', Math.min(t, DURATION_MS)));
        drawText(c, `${cleared} cleared`, 16, 72, { size: 15, colour: PALETTE.textDim, align: 'left' });

        // Touch zones, labelled; lit from the raw input so a press shows at once.
        const now = performance.now();
        const jumpLit = now - jumpFlashAt < PRESS_FLASH_MS;
        drawButton(c, 14, 'JUMP', 'tap', PALETTE.blue, jumpLit, true);
        drawButton(c, ARENA_W / 2 + 8, 'DUCK', 'hold', PALETTE.teal, me.duckHeld, false);

        if (f.phase === 'ready') {
          fillRoundRect(c, 40, 226, 280, 76, 20, rgba(PALETTE.bg, 0.8));
          drawText(c, 'GET READY', 180, 252, { size: 28, colour: PALETTE.yellow });
          drawText(c, 'Jump yellow, duck pink', 180, 283, { size: 17, colour: PALETTE.textDim });
        }

        if (outAt !== null) {
          const slide = Math.min(1, f.overMs / 160);
          const pop = 1 + Math.max(0, 1 - f.overMs / 220) * 0.35;
          c.save();
          c.globalAlpha = slide;
          c.translate(236, 262);
          c.scale(pop, pop);
          drawText(c, 'OUT', 3, 4, { size: 76, colour: rgba('#000000', 0.45) });
          drawText(c, 'OUT', 0, 0, { size: 76, colour: PALETTE.bad });
          c.restore();
          const kind = hitBy?.kind === 'low' ? 'Hit a low beam: jump it' : 'Hit a high beam: duck it';
          drawText(c, `You lasted ${formatScore('beam', outAt)}`, 236, 318, { size: 22, alpha: slide });
          drawText(c, kind, 236, 346, { size: 15, colour: PALETTE.textDim, alpha: slide });
        } else if (f.phase === 'over') {
          drawText(c, 'MADE IT!', 180, 262, { size: 64, colour: PALETTE.good });
        }
      },

      score: () => DURATION_MS,
    };
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      delete window.__beam;
      instance.destroy();
    },
  };
}
