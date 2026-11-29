// Crack the Vault. Wiring, input and drawing on top of the kit; the rules are
// in logic.ts. The dial turns with the angle of the finger around its centre,
// so the finger can be anywhere. The readouts sit above the dial and in its
// hub, clear of a thumb on the rim.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, darken, drawHud, drawText, fillBackground, fillRoundRect, lighten, mountGame, rgba,
} from '../kit';
import {
  REST_MS, TICKS, TICK_RAD, TUMBLERS,
  buildCombination, currentTarget, currentTurn, displayNumber, finishScore, newState, onTarget, progressOf,
  stepVault, turnDial, unfinishedScore,
} from './logic';

const CX = 180;
const CY = 430;
const R = 156;          // the dial face
const HUB_R = 60;
const DEAD_R = 28;      // inside this the finger's angle is too jumpy to use
const LAMP_Y = 212;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

interface Sample {
  kind: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  return mountGame(container, ctx, (kit) => {
    const s = newState(buildCombination(ctx.seed));
    const samples: Sample[] = [];
    let lastAngle: number | null = null;
    let lastT = 0;
    let finalScore: number | null = null;
    let openFlashAt = -1e9;
    let touched = false;

    kit.input({
      hold(down, at) {
        samples.push({ kind: down ? 'down' : 'up', x: at.x, y: at.y });
      },
      drag(_dx, _dy, at) {
        samples.push({ kind: 'move', x: at.x, y: at.y });
      },
    });

    // Debug handle for browser tests; the dev page owns window.__game.
    (window as unknown as { __vaultDebug?: unknown }).__vaultDebug = {
      state: s,
      centre: { x: CX, y: CY },
      time: () => lastT,
    };

    // Angle of a point around the dial centre, or null near the centre.
    function angleOf(x: number, y: number): number | null {
      const dx = x - CX;
      const dy = y - CY;
      return Math.hypot(dx, dy) < DEAD_R ? null : Math.atan2(dy, dx);
    }

    function applySample(p: Sample, t: number): void {
      if (p.kind === 'up') {
        lastAngle = null;
        return;
      }
      touched = true;
      const a = angleOf(p.x, p.y);
      if (a === null || p.kind === 'down' || lastAngle === null) {
        lastAngle = a;
        return;
      }
      let d = a - lastAngle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      lastAngle = a;
      // Tiny jitter of a resting finger is not a wrong turn.
      if (turnDial(s, d) === 'wrong' && Math.abs(d) > 0.03) s.wrongAt = t;
    }

    // Screen angle (clockwise from the top) of dial number n.
    const numberAngle = (n: number): number => (s.pos - n) * TICK_RAD;
    const polar = (ang: number, r: number): { x: number; y: number } => ({
      x: CX + Math.sin(ang) * r,
      y: CY - Math.cos(ang) * r,
    });

    function drawArrow(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, right: boolean, colour: string): void {
      // A 300 degree arc, open at the top, with a head: clockwise for right.
      const sweep = (Math.PI * 5) / 3;
      const a0 = right ? -Math.PI / 3 : (-Math.PI * 2) / 3;
      const a1 = right ? a0 + sweep : a0 - sweep;
      c.save();
      c.strokeStyle = colour;
      c.fillStyle = colour;
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(cx, cy, r, a0, a1, !right);
      c.stroke();
      // Head at a1, pointing along the direction of travel.
      const hx = cx + Math.cos(a1) * r;
      const hy = cy + Math.sin(a1) * r;
      const dir = a1 + (right ? Math.PI / 2 : -Math.PI / 2);
      c.translate(hx, hy);
      c.rotate(dir);
      c.beginPath();
      c.moveTo(16, 0);
      c.lineTo(-7, -15);
      c.lineTo(-7, 15);
      c.closePath();
      c.fill();
      c.restore();
    }

    function drawDial(c: CanvasRenderingContext2D, t: number, over: boolean): void {
      const flash = clamp01(1 - (t - openFlashAt) / 450);
      const opened = over && s.finishedAt !== null;
      // Bezel and face
      c.beginPath();
      c.arc(CX, CY + 5, R + 10, 0, Math.PI * 2);
      c.fillStyle = darken(PALETTE.surfaceRaised, 0.55);
      c.fill();
      c.beginPath();
      c.arc(CX, CY, R + 10, 0, Math.PI * 2);
      c.fillStyle = PALETTE.surfaceRaised;
      c.fill();
      if (opened || flash > 0) {
        c.fillStyle = rgba(PALETTE.good, opened ? 1 : 0.25 + 0.75 * flash); // the bezel lights up on each click
        c.fill();
      }
      c.beginPath();
      c.arc(CX, CY, R, 0, Math.PI * 2);
      c.fillStyle = PALETTE.surface;
      c.fill();

      // Ticks and numbers turn with the dial; the numbers stay upright to read.
      const target = currentTarget(s);
      for (let n = 0; n < TICKS; n++) {
        const a = numberAngle(n);
        const five = n % 5 === 0;
        const isTarget = n === target && s.finishedAt === null;
        const p1 = polar(a, R - (five ? 17 : 10));
        const p2 = polar(a, R - 2);
        c.strokeStyle = isTarget ? PALETTE.yellow : five ? PALETTE.text : PALETTE.textDim;
        c.lineWidth = isTarget ? 5 : five ? 3 : 2;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(p1.x, p1.y);
        c.lineTo(p2.x, p2.y);
        c.stroke();
        const lp = polar(a, R - 33);
        if (isTarget) {
          const w = 30;
          fillRoundRect(c, lp.x - w / 2, lp.y - 12, w, 24, 8, PALETTE.yellow);
          drawText(c, String(n), lp.x, lp.y + 1, { size: 17, colour: PALETTE.bg });
        } else {
          drawText(c, String(n), lp.x, lp.y + 1, {
            size: five ? 17 : 13, colour: five ? PALETTE.text : PALETTE.textDim, weight: five ? 800 : 700,
          });
        }
      }

      // The fixed marker at the top, with the band the dial reads from.
      c.beginPath();
      c.moveTo(CX - 13, CY - R - 24);
      c.lineTo(CX + 13, CY - R - 24);
      c.lineTo(CX, CY - R - 2);
      c.closePath();
      c.fillStyle = PALETTE.text;
      c.fill();
      c.strokeStyle = PALETTE.bg;
      c.lineWidth = 2;
      c.stroke();

      // Hub: the number under the marker, and the rest fill.
      const onIt = onTarget(s) && s.finishedAt === null;
      c.beginPath();
      c.arc(CX, CY, HUB_R, 0, Math.PI * 2);
      c.fillStyle = onIt ? darken(PALETTE.good, 0.55) : PALETTE.bg;
      c.fill();
      c.strokeStyle = onIt ? PALETTE.good : PALETTE.surfaceRaised;
      c.lineWidth = 5;
      c.stroke();
      if (onIt) {
        const k = clamp01(s.restMs / REST_MS);
        c.strokeStyle = PALETTE.good;
        c.lineWidth = 9;
        c.lineCap = 'butt';
        c.beginPath();
        c.arc(CX, CY, HUB_R + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        c.stroke();
      }
      const shown = s.finishedAt !== null ? currentTarget(s) : displayNumber(s);
      drawText(c, String(shown), CX, CY - (onIt ? 8 : 0), { size: 48, colour: onIt ? PALETTE.good : PALETTE.text });
      if (onIt) drawText(c, 'HOLD…', CX, CY + 28, { size: 16, colour: PALETTE.good });
    }

    function drawTop(c: CanvasRenderingContext2D, t: number, over: boolean): void {
      const done = s.finishedAt !== null;
      if (over) {
        const ok = done;
        fillRoundRect(c, 16, 46, 328, 128, 22, PALETTE.surface);
        c.strokeStyle = rgba(ok ? PALETTE.good : PALETTE.bad, 0.7);
        c.lineWidth = 3;
        c.stroke();
        drawText(c, ok ? 'VAULT OPEN' : 'TIME UP', 180, 88, { size: 44, colour: ok ? PALETTE.good : PALETTE.bad });
        drawText(c, ok ? formatScore('vault', finalScore ?? 0) : `${TUMBLERS - s.open} ${TUMBLERS - s.open === 1 ? 'tumbler' : 'tumblers'} still locked`, 180, 138, {
          size: ok ? 42 : 24, colour: PALETTE.text,
        });
        return;
      }
      const turn = currentTurn(s);
      const wrong = clamp01(1 - (t - s.wrongAt) / 350);

      // Target card
      fillRoundRect(c, 16, 46, 186, 128, 22, PALETTE.surface);
      drawText(c, 'TARGET', 109, 66, { size: 14, colour: PALETTE.textDim });
      drawText(c, String(currentTarget(s)), 109, 122, { size: 78, colour: PALETTE.yellow });

      // Direction card
      fillRoundRect(c, 210, 46, 134, 128, 22, wrong > 0 ? rgba(PALETTE.bad, 0.3 + 0.3 * wrong) : PALETTE.surface);
      drawArrow(c, 277, 105, 28, turn === 'right', wrong > 0 ? PALETTE.bad : PALETTE.teal);
      drawText(c, turn === 'right' ? 'TURN RIGHT' : 'TURN LEFT', 277, 154, {
        size: 16, colour: wrong > 0 ? PALETTE.bad : PALETTE.text,
      });

      // Tumblers
      for (let i = 0; i < TUMBLERS; i++) {
        const x = CX + (i - 1.5) * 64;
        const isOpen = i < s.open;
        const isNow = i === s.open;
        const pop = isOpen ? 1 + 0.3 * clamp01(1 - (t - s.openedAt[i]!) / 300) : 1;
        c.save();
        c.translate(x, LAMP_Y);
        c.scale(pop, pop);
        c.beginPath();
        c.arc(0, 0, 21, 0, Math.PI * 2);
        c.fillStyle = isOpen ? PALETTE.good : PALETTE.bg;
        c.fill();
        c.strokeStyle = isOpen ? lighten(PALETTE.good, 0.4) : isNow ? PALETTE.yellow : PALETTE.surfaceRaised;
        c.lineWidth = isNow ? 4 : 3;
        c.stroke();
        drawText(c, isOpen ? String(s.combo.targets[i]) : String(i + 1), 0, 1, {
          size: 18, colour: isOpen ? PALETTE.bg : isNow ? PALETTE.yellow : PALETTE.textDim,
        });
        c.restore();
      }
    }

    return {
      update(dt, t) {
        lastT = t;
        for (const p of samples.splice(0)) applySample(p, t);
        const before = s.open;
        stepVault(s, dt, t);
        if (s.open > before) {
          openFlashAt = t;
          try {
            navigator.vibrate?.(35);
          } catch {
            // not supported
          }
        }
        kit.progress(progressOf(s));
        if (s.finishedAt !== null && finalScore === null) {
          finalScore = finishScore(s.finishedAt);
          kit.finish(finalScore);
        }
      },

      draw(c, f) {
        const over = f.phase === 'over';
        fillBackground(c);
        const shownT = over && s.finishedAt !== null ? s.finishedAt : f.t;
        drawHud(c, 'CRACK THE VAULT', `${(shownT / 1000).toFixed(1)}s`);
        drawTop(c, f.t, over);
        drawDial(c, f.t, over);
        if (f.phase === 'ready') {
          drawText(c, 'GET READY', 180, 624, { size: 20, colour: PALETTE.yellow });
        } else if (f.phase === 'playing' && !touched) {
          drawText(c, 'Drag in circles around the dial', 180, 624, { size: 16, colour: PALETTE.textDim });
        } else if (f.phase === 'playing' && f.t - s.wrongAt < 700 && s.wrongAt > 0) {
          drawText(c, 'Wrong way: that turn does not count', 180, 624, { size: 16, colour: PALETTE.bad });
        }
      },

      score: () => unfinishedScore(s, ctx.durationMs),
    };
  });
}
