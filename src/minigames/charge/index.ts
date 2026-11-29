// Overcharge. Wiring, input and drawing on top of the kit; the rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import { createRng } from '../../shared/rng';
import {
  PALETTE, clamp, darken, drawHud, drawText, fillBackground, fillRoundRect, lighten, mix, mountGame, rgba,
  roundRectPath, type Frame,
} from '../kit';
import {
  ATTEMPTS, ATTEMPT_MS, createState, flicker, hash01, isTelling, meterInt, pressDown, pressUp, step,
  tellLevel, totalBanked,
} from './logic';

declare global {
  interface Window {
    __dbg?: unknown;
  }
}

const CELL = { x: 108, y: 132, w: 144, h: 372, r: 24 };
const INNER = { x: CELL.x + 10, y: CELL.y + 10, w: CELL.w - 20, h: CELL.h - 20 };
const CX = CELL.x + CELL.w / 2;
const CY = CELL.y + CELL.h / 2;

// Fill colour climbs from teal through yellow to red. It says nothing about the limit.
const meterColour = (m: number): string =>
  m < 60 ? mix(PALETTE.teal, PALETTE.yellow, m / 60) : mix(PALETTE.yellow, PALETTE.bad, (m - 60) / 40);

const hashPos = (n: number): number => hash01(n);

interface Spark {
  a: number;
  v: number;
  life: number;
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  return mountGame(container, ctx, (kit) => {
    const s = createState(ctx.seed);
    // Seeded so the blow looks the same on every phone, like everything else.
    const sparks: Spark[][] = Array.from({ length: ATTEMPTS }, (_, i) => {
      const rng = createRng(ctx.seed * 31 + i + 12345);
      return Array.from({ length: 34 }, () => ({
        a: rng.next() * Math.PI * 2, v: 140 + rng.next() * 340, life: 500 + rng.next() * 500,
      }));
    });

    kit.input({ hold: (down) => (down ? pressDown(s) : pressUp(s)) });

    window.__dbg = { state: s };

    return {
      update(dt) {
        const ev = step(s, dt);
        if (ev === 'start') {
          try {
            navigator.vibrate?.(8);
          } catch {
            // not supported
          }
        }
        if (ev === 'bank' || ev === 'blow' || ev === 'timeout') {
          kit.progress(s.results.length / ATTEMPTS);
          if (ev === 'blow') {
            try {
              navigator.vibrate?.([60, 30, 120]);
            } catch {
              // not supported
            }
          }
        }
        if (s.done) kit.finish(totalBanked(s));
      },

      draw(c, f: Frame) {
        fillBackground(c);
        const inResult = s.phase === 'result';
        const res = inResult ? s.results[s.attempt]! : null;
        const rms = inResult ? s.resultMs + (s.done ? f.overMs : 0) : 0;
        const limit = s.limits[Math.min(s.attempt, ATTEMPTS - 1)]!;
        const charging = s.phase === 'charge';
        const telling = charging && isTelling(s.meter, limit);
        const level = telling ? tellLevel(s.meter, limit) : 0;
        const bright = telling ? flicker(f.t, level) : 1;
        const blown = res?.kind === 'blow';

        // What the fill shows: the live meter, the banked value draining away, or nothing.
        let shown = s.meter;
        if (res?.kind === 'bank') shown = res.value * (1 - clamp((rms - 650) / 400, 0, 1) ** 2);
        else if (res) shown = 0;

        // The scene shakes while the meter is high, and hard when the cell blows.
        let sx = 0;
        let sy = 0;
        if (blown) {
          const amp = 11 * Math.max(0, 1 - rms / 480);
          sx = Math.sin(rms * 0.11) * amp;
          sy = Math.cos(rms * 0.15) * amp * 0.7;
        } else if (charging) {
          const amp = 1.8 * (s.meter / 100) ** 3;
          sx = Math.sin(f.t * 0.09) * amp;
        }
        c.save();
        c.translate(sx, sy);

        // Glow behind the cell grows with the charge.
        const glow = charging ? 0.1 + 0.35 * (s.meter / 100) : res?.kind === 'bank' ? 0.4 * Math.max(0, 1 - rms / 700) : 0.06;
        const grad = c.createRadialGradient(CX, CY, 20, CX, CY, 260);
        const gc = meterColour(Math.max(shown, 20));
        grad.addColorStop(0, rgba(gc, glow * bright));
        grad.addColorStop(1, rgba(gc, 0));
        c.fillStyle = grad;
        c.fillRect(0, 60, 360, 520);

        // Scale ticks.
        for (let v = 0; v <= 100; v += 25) {
          const y = INNER.y + INNER.h * (1 - v / 100);
          c.fillStyle = rgba('#ffffff', 0.3);
          c.fillRect(CELL.x - 14, y - 1, 10, 2);
          drawText(c, String(v), CELL.x - 20, y, { size: 13, colour: PALETTE.textDim, align: 'right', weight: 700 });
        }

        // Terminal cap and body.
        fillRoundRect(c, CX - 30, CELL.y - 20, 60, 24, 7, lighten(PALETTE.surfaceRaised, 0.35));
        const rim = blown ? mix(PALETTE.surfaceRaised, PALETTE.bad, Math.max(0, 1 - rms / 900)) : lighten(PALETTE.surfaceRaised, 0.2);
        fillRoundRect(c, CELL.x, CELL.y, CELL.w, CELL.h, CELL.r, rim);
        fillRoundRect(c, INNER.x, INNER.y, INNER.w, INNER.h, CELL.r - 8, darken(PALETTE.bg, 0.35));

        // The fill, clipped to the well.
        c.save();
        roundRectPath(c, INNER.x, INNER.y, INNER.w, INNER.h, CELL.r - 8);
        c.clip();
        const fh = INNER.h * clamp(shown / 100, 0, 1);
        if (fh > 0) {
          const fy = INNER.y + INNER.h - fh;
          let col = meterColour(shown);
          if (res?.kind === 'bank') col = mix(col, '#ffffff', Math.max(0, 1 - rms / 260) * 0.8);
          col = mix(col, PALETTE.bg, (1 - bright) * 0.75);
          const fg = c.createLinearGradient(0, fy, 0, INNER.y + INNER.h);
          fg.addColorStop(0, lighten(col, 0.25));
          fg.addColorStop(1, darken(col, 0.3));
          c.fillStyle = fg;
          c.fillRect(INNER.x, fy, INNER.w, fh);
          c.fillStyle = rgba('#ffffff', 0.55 * bright);
          c.fillRect(INNER.x, fy, INNER.w, 3);
        }
        // Glass shine.
        c.fillStyle = rgba('#ffffff', 0.07);
        c.fillRect(INNER.x + 10, INNER.y, 14, INNER.h);
        // Flicker sparks inside the cell: the tell, getting busier toward the limit.
        if (telling && bright < 0.9) {
          const n = Math.floor(f.t / 50);
          c.strokeStyle = rgba('#ffffff', 0.55 + 0.4 * level);
          c.lineWidth = 2;
          for (let i = 0; i < 1 + Math.round(level * 3); i++) {
            const bx = INNER.x + 8 + hashPos(n * 7 + i) * (INNER.w - 16);
            const by = INNER.y + INNER.h - fh + 6 + hashPos(n * 13 + i + 3) * Math.max(10, fh - 12);
            c.beginPath();
            c.moveTo(bx, by);
            c.lineTo(bx + 9 * (hashPos(n + i) - 0.5) * 2, by + 10);
            c.lineTo(bx - 6, by + 20);
            c.stroke();
          }
        }
        // A broken cell: cracks across the glass.
        if (blown) {
          c.strokeStyle = rgba('#ffffff', 0.85);
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(INNER.x + 30, INNER.y);
          c.lineTo(INNER.x + 52, INNER.y + 90);
          c.lineTo(INNER.x + 30, INNER.y + 150);
          c.lineTo(INNER.x + 76, INNER.y + 230);
          c.lineTo(INNER.x + 48, INNER.y + 300);
          c.lineTo(INNER.x + 70, INNER.y + INNER.h);
          c.moveTo(INNER.x + 52, INNER.y + 90);
          c.lineTo(INNER.x + 100, INNER.y + 120);
          c.moveTo(INNER.x + 76, INNER.y + 230);
          c.lineTo(INNER.x + 20, INNER.y + 270);
          c.stroke();
        }
        c.restore();

        // Effects.
        if (res?.kind === 'bank') {
          const fy = INNER.y + INNER.h * (1 - res.value / 100);
          for (let i = 0; i < 2; i++) {
            const k = clamp((rms - i * 110) / 520, 0, 1);
            if (k <= 0 || k >= 1) continue;
            c.save();
            c.globalAlpha = 1 - k;
            c.lineWidth = 5 * (1 - k) + 1;
            c.strokeStyle = i ? PALETTE.yellow : PALETTE.good;
            c.beginPath();
            c.ellipse(CX, fy, 40 + k * 110, 10 + k * 26, 0, 0, Math.PI * 2);
            c.stroke();
            c.restore();
          }
          for (const p of sparks[s.attempt]!) {
            const life = p.life * 0.8;
            if (rms > life) continue;
            const tt = rms / 1000;
            const ang = -Math.abs(p.a) * 0.8 - 0.2;
            c.globalAlpha = 1 - rms / life;
            c.fillStyle = p.v > 300 ? PALETTE.yellow : PALETTE.good;
            c.beginPath();
            c.arc(CX + Math.cos(ang) * p.v * 0.55 * tt, fy + Math.sin(ang) * p.v * 0.55 * tt + 300 * tt * tt, 3.5, 0, Math.PI * 2);
            c.fill();
            c.globalAlpha = 1;
          }
        }
        if (blown) {
          // Smoke rising from the shell.
          for (let i = 0; i < 6; i++) {
            const k = clamp((rms - 150 - i * 90) / 1100, 0, 1);
            if (k <= 0 || k >= 1) continue;
            c.fillStyle = rgba('#8a86b8', 0.4 * (1 - k));
            c.beginPath();
            c.arc(CX + (i - 2.5) * 16 + Math.sin(rms / 200 + i) * 6, CELL.y + 10 - k * 120, 16 + k * 26, 0, Math.PI * 2);
            c.fill();
          }
          for (const p of sparks[s.attempt]!) {
            if (rms > p.life) continue;
            const tt = rms / 1000;
            const x = CX + Math.cos(p.a) * p.v * tt;
            const y = CY + Math.sin(p.a) * p.v * tt + 650 * tt * tt;
            c.globalAlpha = 1 - rms / p.life;
            c.strokeStyle = p.v > 330 ? PALETTE.yellow : PALETTE.bad;
            c.lineWidth = 4;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x - Math.cos(p.a) * 12, y - Math.sin(p.a) * 12);
            c.stroke();
            c.globalAlpha = 1;
          }
        }
        c.restore(); // end of the shaken scene

        if (blown) {
          // Shock rings and the flash are not shaken.
          for (let i = 0; i < 2; i++) {
            const k = clamp((rms - i * 70) / 650, 0, 1);
            if (k <= 0 || k >= 1) continue;
            c.save();
            c.globalAlpha = (1 - k) * 0.9;
            c.lineWidth = 12 * (1 - k) + 1;
            c.strokeStyle = i ? PALETTE.yellow : PALETTE.bad;
            c.beginPath();
            c.arc(CX, CY, 30 + k * 330, 0, Math.PI * 2);
            c.stroke();
            c.restore();
          }
          c.fillStyle = rgba('#ffffff', 0.85 * Math.max(0, 1 - rms / 190));
          c.fillRect(0, 0, 360, 640);
          c.fillStyle = rgba(PALETTE.bad, 0.2 * Math.max(0, 1 - rms / 700));
          c.fillRect(0, 0, 360, 640);
        }

        // HUD, attempt timer and the three attempt slots.
        drawHud(c, 'OVERCHARGE', `${totalBanked(s)} charge`);
        fillRoundRect(c, 16, 38, 328, 5, 2.5, rgba('#ffffff', 0.1));
        if (!inResult && f.phase !== 'ready') {
          const left = clamp(1 - s.attemptMs / ATTEMPT_MS, 0, 1);
          if (left > 0) fillRoundRect(c, 16, 38, 328 * left, 5, 2.5, left < 0.3 ? PALETTE.bad : PALETTE.teal);
        }
        for (let i = 0; i < ATTEMPTS; i++) {
          const y = 150 + i * 60;
          const r = s.results[i];
          const current = i === s.attempt && !s.done;
          fillRoundRect(c, 268, y, 76, 50, 12, current ? PALETTE.surfaceRaised : PALETTE.surface);
          if (current) {
            roundRectPath(c, 268, y, 76, 50, 12);
            c.lineWidth = 2;
            c.strokeStyle = PALETTE.yellow;
            c.stroke();
          }
          drawText(c, `CELL ${i + 1}`, 306, y + 13, { size: 11, colour: PALETTE.textDim });
          if (r?.kind === 'blow') drawText(c, 'BLOWN', 306, y + 33, { size: 17, colour: PALETTE.bad });
          else if (r?.kind === 'timeout') drawText(c, 'MISSED', 306, y + 33, { size: 17, colour: PALETTE.textDim });
          else if (r) drawText(c, String(r.value), 306, y + 33, { size: 26, colour: PALETTE.good });
          else drawText(c, '-', 306, y + 33, { size: 22, colour: PALETTE.textDim });
        }

        // Big readout under the cell.
        drawText(c, 'CHARGE', CX, 528, { size: 14, colour: PALETTE.textDim });
        const readout = res ? (res.kind === 'bank' ? res.value : 0) : meterInt(s);
        const readColour = blown ? PALETTE.bad : res?.kind === 'bank' ? PALETTE.good : meterColour(s.meter);
        drawText(c, String(readout), CX, 574, { size: 68, colour: readColour });

        // Result callout over the cell.
        if (res) {
          const k = clamp(rms / 200, 0, 1);
          const pop = 1 + (1 - k) * 0.6;
          const rise = clamp(rms / 800, 0, 1) * 14;
          const label = blown ? 'BLOWN!' : res.kind === 'bank' ? `+${res.value}` : 'TOO SLOW';
          const sub = blown ? 'ZERO' : res.kind === 'bank' ? 'BANKED' : 'NOTHING BANKED';
          const colour = blown ? PALETTE.bad : res.kind === 'bank' ? PALETTE.good : PALETTE.yellow;
          const size = blown ? 52 : res.kind === 'bank' ? 76 : 44;
          c.save();
          c.globalAlpha = Math.min(1, k * 1.5);
          fillRoundRect(c, CX - 112, CY - 62 - rise, 224, 124, 22, rgba(PALETTE.bg, 0.78));
          c.translate(CX, CY - 14 - rise);
          c.scale(pop, pop);
          drawText(c, label, 2, 3, { size, colour: rgba('#000000', 0.5) });
          drawText(c, label, 0, 0, { size, colour });
          c.restore();
          c.save();
          c.globalAlpha = Math.min(1, k * 1.5);
          drawText(c, sub, CX, CY + 40 - rise, { size: 18, colour: PALETTE.text });
          c.restore();
        }

        // Instruction line.
        if (f.phase === 'ready') {
          drawText(c, 'GET READY', 180, 614, { size: 26, colour: PALETTE.yellow });
        } else if (s.done) {
          drawText(c, `TOTAL ${totalBanked(s)}`, 180, 614, { size: 28, colour: PALETTE.yellow, alpha: clamp((f.overMs - 350) / 250, 0, 1) });
        } else if (s.phase === 'wait') {
          const pulse = 0.65 + 0.35 * Math.sin(f.t / 170);
          drawText(c, 'HOLD to charge', 180, 614, { size: 24, colour: PALETTE.yellow, alpha: pulse });
        } else if (charging) {
          drawText(c, 'LET GO to bank it!', 180, 614, { size: 24, colour: PALETTE.text });
        }
        if (f.phase === 'over' && !s.done) drawText(c, 'TIME', 180, 614, { size: 28, colour: PALETTE.bad });
      },

      score: () => totalBanked(s),
    };
  });
}
