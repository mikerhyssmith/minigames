// Slide. Wiring, input and drawing on top of the kit; the rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, STEP_MS, clamp, darken, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, lighten, mix,
  mountGame, rgba, type Frame,
} from '../kit';
import {
  AIM_LINE, AIM_MS, BULL_RADIUS, LANE_BOTTOM, LANE_L, LANE_R, LANE_TOP, MAX_PULL, MIN_PULL, PUCK_R, SHOTS, START,
  addPull, aimDirection, createState, predict, pressDown, pullLength, releaseFinger, shotsTaken, step, totalPoints,
} from './logic';

declare global {
  interface Window {
    __dbg?: unknown;
  }
}

const pointsColour = (p: number): string => (p >= 67 ? PALETTE.good : p >= 34 ? PALETTE.yellow : p > 0 ? PALETTE.textDim : PALETTE.bad);

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  return mountGame(container, ctx, (kit) => {
    const s = createState(ctx.seed);
    let launched = false; // has the player ever taken a shot (hides the hint)

    kit.input({
      hold: (down) => (down ? pressDown(s) : releaseFinger(s)),
      drag: (dx, dy) => addPull(s, dx, dy),
    });

    // Debug handle for scripted play (the e2e test); the drawing never uses predict.
    window.__dbg = { state: s, predict, STEP_MS };

    function drawLane(c: CanvasRenderingContext2D, target: { x: number; y: number }): void {
      const w = LANE_R - LANE_L;
      const h = LANE_BOTTOM - LANE_TOP;
      fillRoundRect(c, LANE_L - 8, LANE_TOP, w + 16, h + 8, 14, PALETTE.surfaceRaised); // rails
      c.save();
      c.beginPath();
      c.rect(LANE_L, LANE_TOP, w, h);
      c.clip();
      c.fillStyle = PALETTE.surface;
      c.fillRect(LANE_L, LANE_TOP, w, h);
      // Faint lane stripes give a sense of the surface.
      c.fillStyle = rgba('#ffffff', 0.025);
      for (let y = LANE_TOP + 20; y < LANE_BOTTOM; y += 56) c.fillRect(LANE_L, y, w, 22);

      // Bullseye: rings are the 66 / 33 / 0 point lines.
      const rings: Array<[number, string]> = [
        [BULL_RADIUS, rgba(PALETTE.blue, 0.13)],
        [100, rgba(PALETTE.blue, 0.2)],
        [50, rgba(PALETTE.teal, 0.3)],
      ];
      for (const [r, fill] of rings) {
        c.beginPath();
        c.arc(target.x, target.y, r, 0, Math.PI * 2);
        c.fillStyle = fill;
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = rgba(PALETTE.textDim, 0.4);
        c.stroke();
      }
      c.beginPath();
      c.arc(target.x, target.y, 11, 0, Math.PI * 2);
      c.fillStyle = PALETTE.yellow;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = darken(PALETTE.yellow, 0.4);
      c.stroke();
      drawText(c, '66', target.x, target.y + 50 - 11, { size: 11, colour: PALETTE.textDim, alpha: 0.8 });
      drawText(c, '33', target.x, target.y + 100 - 11, { size: 11, colour: PALETTE.textDim, alpha: 0.8 });
      c.restore();

      // The far end: a hazard edge. Past it the puck is lost.
      c.save();
      c.beginPath();
      c.rect(LANE_L - 8, LANE_TOP - 12, w + 16, 12);
      c.clip();
      c.fillStyle = darken(PALETTE.bad, 0.55);
      c.fillRect(LANE_L - 8, LANE_TOP - 12, w + 16, 12);
      c.fillStyle = PALETTE.bad;
      for (let x = LANE_L - 24; x < LANE_R + 24; x += 24) {
        c.beginPath();
        c.moveTo(x, LANE_TOP);
        c.lineTo(x + 12, LANE_TOP - 12);
        c.lineTo(x + 24, LANE_TOP - 12);
        c.lineTo(x + 12, LANE_TOP);
        c.fill();
      }
      c.restore();
    }

    function drawPuck(c: CanvasRenderingContext2D, x: number, y: number, scale = 1, alpha = 1): void {
      c.save();
      c.globalAlpha *= alpha;
      c.fillStyle = rgba('#000000', 0.32);
      c.beginPath();
      c.ellipse(x + 2, y + PUCK_R * 0.8 * scale, PUCK_R * scale, PUCK_R * 0.5 * scale, 0, 0, Math.PI * 2);
      c.fill();
      drawAvatar(c, x, y, PUCK_R + 1, kit.ctx.me.colour, { scale });
      c.restore();
    }

    function drawAim(c: CanvasRenderingContext2D, tv: number): void {
      const len = pullLength(s);
      const power = Math.min(1, len / MAX_PULL);
      const armed = len >= MIN_PULL;
      // Pull handle and band: the puck is "drawn back" towards the finger.
      // (drawn at 60% so it stays inside the arena at full pull)
      const hx = START.x + s.pull.x * 0.6;
      const hy = START.y + s.pull.y * 0.6;
      if (armed) {
        // A short straight line shows the direction only. Where the puck will
        // stop is for the player to judge from the power.
        const dir = aimDirection(s.pull)!;
        const x0 = START.x + dir.x * (PUCK_R + 8);
        const y0 = START.y + dir.y * (PUCK_R + 8);
        const x1 = START.x + dir.x * AIM_LINE;
        const y1 = START.y + dir.y * AIM_LINE;
        c.save();
        c.setLineDash([9, 7]);
        c.lineCap = 'round';
        c.lineWidth = 3;
        c.strokeStyle = rgba('#ffffff', 0.85);
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = rgba('#ffffff', 0.9);
        c.beginPath();
        c.moveTo(x1 + dir.x * 12, y1 + dir.y * 12);
        c.lineTo(x1 - dir.y * 9, y1 + dir.x * 9);
        c.lineTo(x1 + dir.y * 9, y1 - dir.x * 9);
        c.closePath();
        c.fill();
        c.restore();

        // Band from the puck to the finger.
        c.lineCap = 'round';
        c.lineWidth = 6;
        c.strokeStyle = mix(PALETTE.yellow, PALETTE.bad, power);
        c.beginPath();
        c.moveTo(START.x, START.y);
        c.lineTo(hx, hy);
        c.stroke();
        c.beginPath();
        c.arc(hx, hy, 10, 0, Math.PI * 2);
        c.fillStyle = rgba('#ffffff', 0.9);
        c.fill();
        drawText(c, `${Math.round(power * 100)}%`, START.x + 52, START.y - 2, { size: 20, colour: mix(PALETTE.good, PALETTE.bad, power), align: 'left' });
      }
      // Power ring around the puck.
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.strokeStyle = rgba('#ffffff', 0.12);
      c.beginPath();
      c.arc(START.x, START.y, PUCK_R + 9, 0, Math.PI * 2);
      c.stroke();
      if (armed) {
        c.strokeStyle = mix(PALETTE.good, PALETTE.bad, power);
        c.beginPath();
        c.arc(START.x, START.y, PUCK_R + 9, -Math.PI / 2, -Math.PI / 2 + power * Math.PI * 2);
        c.stroke();
      }
      // Hint until the first shot.
      if (!launched && !s.pulling) {
        const bob = Math.sin(tv / 220) * 5;
        drawText(c, 'Drag down, then let go', 180, 484, { size: 18, colour: PALETTE.text });
        drawText(c, 'The longer the pull, the harder the shot', 180, 507, { size: 14, colour: PALETTE.textDim });
        c.fillStyle = PALETTE.yellow;
        c.beginPath();
        c.moveTo(180, START.y + 30 + bob + 14);
        c.lineTo(170, START.y + 30 + bob);
        c.lineTo(190, START.y + 30 + bob);
        c.closePath();
        c.fill();
      }
    }

    function drawPips(c: CanvasRenderingContext2D): void {
      for (let i = 0; i < SHOTS; i++) {
        const x = 180 + (i - 1) * 62;
        const y = 51;
        const current = i === s.shot && !s.done;
        const pts = s.points[i];
        const fill = pts !== undefined ? rgba(pointsColour(pts), 0.22) : current ? PALETTE.surfaceRaised : PALETTE.surface;
        fillRoundRect(c, x - 27, y - 11, 54, 22, 11, fill);
        if (current) {
          c.lineWidth = 2;
          c.strokeStyle = PALETTE.yellow;
          c.stroke();
        }
        drawText(c, pts !== undefined ? String(pts) : `${i + 1}`, x, y + 1, {
          size: 15, colour: pts !== undefined ? pointsColour(pts) : PALETTE.textDim,
        });
      }
    }

    return {
      update(dt) {
        const ev = step(s, dt);
        if (ev === 'launched') {
          launched = true;
          try {
            navigator.vibrate?.(15);
          } catch {
            // not supported
          }
        }
        if (ev) kit.progress(shotsTaken(s) / SHOTS);
        if (s.done) kit.finish(totalPoints(s));
      },

      draw(c, f: Frame) {
        const tv = f.t + f.overMs;
        fillBackground(c);
        const resultMs = s.phase === 'result' ? s.phaseMs + (s.done ? f.overMs : 0) : 0;
        const target = s.targets[s.shot]!;
        drawLane(c, target);
        drawHud(c, 'SLIDE', `${totalPoints(s)} pts`);

        // Time left for this shot.
        if (s.phase === 'aim' && f.phase !== 'ready') {
          const left = 1 - s.phaseMs / AIM_MS;
          fillRoundRect(c, 16, 37, 328, 5, 2.5, rgba('#ffffff', 0.1));
          if (left > 0) fillRoundRect(c, 16, 37, 328 * left, 5, 2.5, left < 0.3 ? PALETTE.bad : PALETTE.teal);
        }
        drawPips(c);

        // The puck.
        const p = s.puck;
        if (s.phase === 'result' && s.outcomes[s.shot] === 'lost') {
          const k = Math.min(1, resultMs / 500);
          drawPuck(c, p.x, p.y - k * 30, 1 - k * 0.6, 1 - k);
        } else if (s.phase === 'result' && s.outcomes[s.shot] === 'timeout') {
          drawPuck(c, START.x, START.y, 1, 0.45);
        } else {
          drawPuck(c, p.x, p.y);
        }

        if (s.phase === 'aim' && f.phase === 'playing') drawAim(c, tv);
        if (f.phase === 'ready') drawText(c, 'GET READY', 180, 604, { size: 26, colour: PALETTE.yellow });

        // The shot's result, rising where the puck stopped.
        if (s.phase === 'result') {
          const pts = s.points[s.shot]!;
          const out = s.outcomes[s.shot]!;
          const k = Math.min(1, resultMs / 240);
          const rise = Math.min(1, resultMs / 700);
          const label = out === 'lost' ? 'LOST' : out === 'timeout' ? 'TOO SLOW' : `+${pts}`;
          const colour = pointsColour(pts);
          const x = clamp(out === 'timeout' ? 180 : s.stops[s.shot]!.x, 80, 280);
          const y = out === 'lost' ? LANE_TOP + 70 : out === 'timeout' ? 430 : clamp(s.stops[s.shot]!.y, 150, 520) - 34;
          const size = out === 'rest' ? 44 : 34;
          const hide = s.done ? clamp((f.overMs - 350) / 200, 0, 1) : 0;
          c.save();
          c.globalAlpha = 1 - hide;
          c.translate(x, y - rise * 18);
          const pop = 1 + (1 - k) * 0.5;
          c.scale(pop, pop);
          c.globalAlpha *= Math.min(1, k * 1.6);
          drawText(c, label, 2, 3, { size, colour: rgba('#000000', 0.45) });
          drawText(c, label, 0, 0, { size, colour });
          c.restore();
          if (out === 'rest') {
            // A ring at the stop point, coloured by the score.
            c.save();
            c.globalAlpha = 1 - rise;
            c.lineWidth = 3;
            c.strokeStyle = colour;
            c.beginPath();
            c.arc(s.stops[s.shot]!.x, s.stops[s.shot]!.y, PUCK_R + rise * 34, 0, Math.PI * 2);
            c.stroke();
            c.restore();
          }
        }

        if (s.done) {
          const a = clamp((f.overMs - 450) / 250, 0, 1);
          if (a > 0) {
            c.save();
            c.globalAlpha = a;
            fillRoundRect(c, 40, 250, 280, 150, 24, rgba(PALETTE.bg, 0.92));
            drawText(c, `${totalPoints(s)} pts`, 180, 305, { size: 56, colour: lighten(PALETTE.yellow, 0.1) });
            drawText(c, s.points.join('  +  '), 180, 360, { size: 22, colour: PALETTE.textDim });
            c.restore();
          }
        } else if (f.phase === 'over') {
          drawText(c, 'TIME', 180, 320, { size: 64, colour: PALETTE.bad });
        }
      },

      score: () => totalPoints(s),
    };
  });
}
