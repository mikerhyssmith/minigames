// Rail Rush. Wiring, input and drawing on top of the kit; the rules are in
// logic.ts. The left half of the screen switches one track left and the right
// half one track right, on the press itself so there is no wait for the release.

import type { MinigameContext, MinigameInstance } from '../types';
import {
  ARENA_W, PALETTE, darken, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, lighten, mountGame, rgba,
  type Frame, type KitGhostPose,
} from '../kit';
import {
  DURATION_MS, FINISH_D, LANES, ROWS, STALL_MS,
  buildRows, cartPos, finishScore, isOpen, progressOf, rowsPassed, startRace, stepRace, tap, unfinishedScore,
  type Race, type Row,
} from './logic';

// Looking up the line: z is how many rows ahead of the cart something is.
const HORIZON_Y = 110;
const CART_Y = 462;
const LANE_W = 108;
const PERSPECTIVE = 0.105;
const FAR_Z = 12;
const BTN_Y = 560;
const BTN_H = 66;
const PRESS_FLASH_MS = 130;

const scaleAt = (z: number): number => 1 / (1 + PERSPECTIVE * z);
const yAt = (z: number): number => HORIZON_Y + (CART_Y - HORIZON_Y) * scaleAt(z);
const xAt = (lane: number, z: number): number => ARENA_W / 2 + (lane - 1) * LANE_W * scaleAt(z);

declare global {
  interface Window {
    __rail?: { race: Race; rows: Row[]; t(): number; ghosts(): KitGhostPose[] };
  }
}

interface Smash {
  at: number;      // game time of the crash
  lanes: number[]; // barriers that broke
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const rows = buildRows(ctx.seed);
    const race = startRace();
    const smashed = new Map<number, Smash>();
    let lastT = 0;
    const flashAt = [-1e9, -1e9]; // wall time of the last left / right press, for the button glow
    let finalScore: number | null = null;

    kit.input({
      maxPointers: 3,
      hold(down, at) {
        if (!down) return;
        const side = at.x < ARENA_W / 2 ? 0 : 1;
        tap(race, side === 0 ? -1 : 1);
        flashAt[side] = performance.now();
      },
    });

    window.__rail = { race, rows, t: () => lastT, ghosts: () => kit.ghosts.poses() };

    function drawBarrier(c: CanvasRenderingContext2D, lane: number, z: number, alpha: number): void {
      const k = scaleAt(z);
      const w = LANE_W * 0.8 * k;
      const h = 40 * k;
      const x = xAt(lane, z) - w / 2;
      const y = yAt(z) - h;
      c.save();
      c.globalAlpha *= alpha;
      // Ground shadow, side/top face for depth, then the striped front.
      c.fillStyle = rgba('#000000', 0.3);
      c.fillRect(x - 3 * k, yAt(z) - 3 * k, w + 6 * k, 7 * k);
      const top = 9 * k;
      fillRoundRect(c, x + 2 * k, y - top, w - 4 * k, top + 4 * k, 3 * k, lighten(PALETTE.yellow, 0.35));
      fillRoundRect(c, x, y, w, h, 5 * k, darken(PALETTE.yellow, 0.55));
      c.save();
      c.beginPath();
      c.rect(x + 3 * k, y + 3 * k, w - 6 * k, h - 6 * k);
      c.clip();
      c.fillStyle = PALETTE.yellow;
      c.fillRect(x, y, w, h);
      c.fillStyle = PALETTE.bg;
      const stripe = 14 * k;
      for (let sx = x - h; sx < x + w + h; sx += stripe * 2) {
        c.beginPath();
        c.moveTo(sx, y + h);
        c.lineTo(sx + stripe, y + h);
        c.lineTo(sx + stripe + h, y);
        c.lineTo(sx + h, y);
        c.closePath();
        c.fill();
      }
      c.restore();
      c.restore();
    }

    function drawDebris(c: CanvasRenderingContext2D, lane: number, z: number, age: number): void {
      if (age > 1000) return;
      const k = scaleAt(z);
      const a = 1 - age / 1000;
      const cx = xAt(lane, z);
      const cy = yAt(z) - 20 * k;
      c.save();
      c.globalAlpha = a;
      for (let i = 0; i < 9; i++) {
        const dir = i * 2.4;
        const vx = Math.cos(dir) * (40 + (i % 3) * 28);
        const vy = -90 - (i % 4) * 30;
        const px = cx + (vx * age) / 1000;
        const py = cy + (vy * age) / 1000 + 260 * (age / 1000) ** 2;
        c.save();
        c.translate(px, py);
        c.rotate(dir + age / 120);
        c.fillStyle = i % 2 ? PALETTE.yellow : darken(PALETTE.yellow, 0.5);
        c.fillRect(-7 * k, -4 * k, 14 * k, 8 * k);
        c.restore();
      }
      c.restore();
    }

    function drawTrack(c: CanvasRenderingContext2D, d: number): void {
      // Distant skyline behind the far end of the line, with a glow at its foot.
      const baseY = yAt(FAR_Z) + 4;
      const sky = c.createLinearGradient(0, baseY - 150, 0, baseY);
      sky.addColorStop(0, rgba(PALETTE.bg, 0));
      sky.addColorStop(1, rgba(PALETTE.teal, 0.28));
      c.fillStyle = sky;
      c.fillRect(0, baseY - 150, ARENA_W, 150);
      for (let i = 0; i < 12; i++) {
        const bw = 26 + ((i * 7) % 5) * 4;
        const bh = 34 + ((i * 53) % 7) * 14;
        const bx = i * 31 - 6;
        c.fillStyle = rgba(PALETTE.surface, 0.95);
        c.fillRect(bx, baseY - bh, bw, bh);
        c.fillStyle = rgba(i % 3 ? PALETTE.yellow : PALETTE.teal, 0.5);
        for (let wy = baseY - bh + 8; wy < baseY - 8; wy += 14) c.fillRect(bx + 5 + ((wy / 14 + i) % 3) * 7, wy, 4, 4);
      }

      // Bed of the line, edge to edge, from just behind the cart to the far end.
      const nearZ = -1.1;
      const half = 1.5;
      c.beginPath();
      c.moveTo(xAt(1 - half, nearZ), yAt(nearZ));
      c.lineTo(xAt(1 - half, FAR_Z), yAt(FAR_Z));
      c.lineTo(xAt(1 + half, FAR_Z), yAt(FAR_Z));
      c.lineTo(xAt(1 + half, nearZ), yAt(nearZ));
      c.closePath();
      c.fillStyle = PALETTE.surface;
      c.fill();

      // Three lane strips with a slightly lighter middle, so the lanes read as lanes.
      for (let lane = 0; lane < LANES; lane++) {
        c.beginPath();
        c.moveTo(xAt(lane - 0.46, nearZ), yAt(nearZ));
        c.lineTo(xAt(lane - 0.46, FAR_Z), yAt(FAR_Z));
        c.lineTo(xAt(lane + 0.46, FAR_Z), yAt(FAR_Z));
        c.lineTo(xAt(lane + 0.46, nearZ), yAt(nearZ));
        c.closePath();
        c.fillStyle = rgba(PALETTE.surfaceRaised, 0.55);
        c.fill();
      }

      // Sleepers scroll with distance: that is the sense of speed.
      const first = Math.floor((d + nearZ) * 2) / 2;
      for (let s = first; s - d < FAR_Z; s += 0.5) {
        const z = s - d;
        if (z < nearZ) continue;
        const y = yAt(z);
        const k = scaleAt(z);
        c.fillStyle = rgba(lighten(PALETTE.surfaceRaised, 0.15), 0.9);
        c.fillRect(xAt(1 - half, z) + 4 * k, y - 2.5 * k, xAt(1 + half, z) - xAt(1 - half, z) - 8 * k, 5 * k);
      }
      // Rails: two per lane.
      c.lineCap = 'butt';
      for (let lane = 0; lane < LANES; lane++) {
        for (const off of [-0.27, 0.27]) {
          c.beginPath();
          c.moveTo(xAt(lane + off, nearZ), yAt(nearZ));
          c.lineTo(xAt(lane + off, FAR_Z), yAt(FAR_Z));
          c.lineWidth = 3.2;
          c.strokeStyle = PALETTE.textDim;
          c.stroke();
        }
      }
      // Edge lamps every two rows, and an overhead gantry every four.
      const lamp0 = Math.floor((d + nearZ) / 2) * 2;
      for (let s = lamp0; s - d < FAR_Z; s += 2) {
        const z = s - d;
        if (z < nearZ) continue;
        const k = scaleAt(z);
        const y = yAt(z);
        const gantry = s % 4 === 0 && z > 0.4;
        const postH = gantry ? 118 : 34;
        for (const side of [-1, 1]) {
          const x = xAt(1 + side * 1.5, z) + side * 12 * k;
          c.fillStyle = darken(PALETTE.surfaceRaised, 0.2);
          c.fillRect(x - 2.5 * k, y - postH * k, 5 * k, postH * k);
          c.fillStyle = PALETTE.teal;
          c.fillRect(x - 5 * k, y - (postH + 4) * k, 10 * k, 6 * k);
        }
        if (gantry) {
          const xl = xAt(1 - 1.5, z) - 12 * k;
          const xr = xAt(1 + 1.5, z) + 12 * k;
          c.fillStyle = PALETTE.surfaceRaised;
          c.fillRect(xl, y - (postH + 6) * k, xr - xl, 9 * k);
          c.fillStyle = rgba(PALETTE.teal, 0.8);
          c.fillRect(xl + 6 * k, y - (postH - 3) * k, xr - xl - 12 * k, 3 * k);
        }
      }
      // Fade the far end into the haze.
      const haze = c.createLinearGradient(0, yAt(FAR_Z) - 6, 0, yAt(FAR_Z - 3.5));
      haze.addColorStop(0, rgba(PALETTE.bg, 1));
      haze.addColorStop(1, rgba(PALETTE.bg, 0));
      c.fillStyle = haze;
      c.fillRect(0, yAt(FAR_Z) - 6, ARENA_W, yAt(FAR_Z - 3.5) - yAt(FAR_Z) + 6);
    }

    function drawFinishLine(c: CanvasRenderingContext2D, d: number): void {
      const z = FINISH_D - d;
      if (z > FAR_Z || z < -1) return;
      const k = scaleAt(z);
      const x0 = xAt(-0.5, z);
      const x1 = xAt(2.5, z);
      const y = yAt(z);
      const cells = 18;
      const cw = (x1 - x0) / cells;
      for (let i = 0; i < cells; i++) {
        for (let j = 0; j < 2; j++) {
          c.fillStyle = (i + j) % 2 ? '#ffffff' : PALETTE.bg;
          c.fillRect(x0 + i * cw, y - (j + 1) * 7 * k, cw + 0.5, 7 * k + 0.5);
        }
      }
      // Gate posts and banner.
      for (const x of [x0 - 5 * k, x1 - 1 * k]) {
        c.fillStyle = PALETTE.good;
        c.fillRect(x, y - 80 * k, 6 * k, 80 * k);
      }
      c.fillStyle = PALETTE.good;
      c.fillRect(x0 - 5 * k, y - 84 * k, x1 - x0 + 11 * k, 18 * k);
      drawText(c, 'FINISH', ARENA_W / 2, y - 75 * k, { size: Math.max(6, 15 * k), colour: PALETTE.bg });
    }

    function drawCart(c: CanvasRenderingContext2D, t: number, d: number): void {
      const pos = cartPos(race, t);
      const stalled = race.stallLeft > 0;
      let x = ARENA_W / 2 + (pos - 1) * LANE_W;
      let y = CART_Y;
      const lean = (race.lane - pos) * 0.1;
      if (stalled) {
        x += Math.sin(t / 22) * 3.5;
        y += Math.cos(t / 17) * 1.5;
      } else {
        // A little bounce from the rail joints while running.
        y += Math.sin(d * Math.PI * 4) * 1.2;
      }
      c.save();
      c.translate(x, y);
      c.rotate(lean);
      // Shadow.
      c.fillStyle = rgba('#000000', 0.35);
      c.beginPath();
      c.ellipse(0, 6, 34, 8, 0, 0, Math.PI * 2);
      c.fill();
      // Wheels.
      for (const wx of [-19, 19]) {
        c.fillStyle = '#0c0b1f';
        c.beginPath();
        c.arc(wx, -2, 8, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = PALETTE.textDim;
        c.beginPath();
        c.arc(wx, -2, 3, 0, Math.PI * 2);
        c.fill();
      }
      // Body: dark tub with a stripe in the player's colour.
      const me = kit.ctx.me.colour;
      fillRoundRect(c, -31, -34, 62, 30, 8, darken(PALETTE.surfaceRaised, 0.3));
      fillRoundRect(c, -31, -34, 62, 24, 8, PALETTE.surfaceRaised);
      fillRoundRect(c, -31, -22, 62, 7, 2, me);
      fillRoundRect(c, -27, -31, 54, 5, 2, rgba('#ffffff', 0.25));
      // The player, riding in the cart.
      drawAvatar(c, 0, -40, 15, me);
      c.restore();
    }

    // Another player's cart on its track at its row. Ghost positions are the cart's x in arena
    // units and its distance in tenths of a row, so a ghost ahead of you is
    // smaller and nearer the horizon, one behind you slips under the bottom of the screen.
    function drawGhostCart(c: CanvasRenderingContext2D, g: KitGhostPose, d: number): void {
      const z = g.y / 10 - d;
      if (z > FAR_Z - 0.5 || z < -1.3) return;
      const k = scaleAt(z);
      const lane = (g.x - ARENA_W / 2) / LANE_W + 1;
      c.save();
      c.translate(xAt(lane, z), yAt(z));
      c.scale(k, k);
      c.save();
      c.globalAlpha *= 0.55 * g.alpha;
      c.fillStyle = rgba('#000000', 0.35);
      c.beginPath();
      c.ellipse(0, 6, 34, 8, 0, 0, Math.PI * 2);
      c.fill();
      fillRoundRect(c, -31, -34, 62, 30, 8, darken(PALETTE.surfaceRaised, 0.3));
      fillRoundRect(c, -31, -34, 62, 24, 8, PALETTE.surfaceRaised);
      fillRoundRect(c, -31, -22, 62, 7, 2, g.player.colour);
      drawAvatar(c, 0, -40, 15, g.player.colour);
      c.restore();
      const initial = Array.from(g.player.name.trim())[0]?.toUpperCase();
      if (initial) drawText(c, initial, 0, -40, { size: 16, colour: PALETTE.text, alpha: 0.9 * g.alpha });
      c.restore();
    }

    function drawSparks(c: CanvasRenderingContext2D, t: number): void {
      if (race.lastCrashAt === null) return;
      const age = t - race.lastCrashAt;
      if (age > 500) return;
      const k = age / 500;
      c.save();
      c.globalAlpha = 1 - k;
      c.strokeStyle = PALETTE.yellow;
      c.lineWidth = 3;
      const x = ARENA_W / 2 + (race.lane - 1) * LANE_W;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI * (0.1 + 0.8 * ((i * 37) % 10) / 10);
        c.beginPath();
        c.moveTo(x + Math.cos(a) * (14 + k * 20), CART_Y - 44 + Math.sin(a) * (14 + k * 20));
        c.lineTo(x + Math.cos(a) * (30 + k * 60), CART_Y - 44 + Math.sin(a) * (30 + k * 60));
        c.stroke();
      }
      c.restore();
    }

    function drawButton(c: CanvasRenderingContext2D, x: number, w: number, label: string, left: boolean, lit: boolean): void {
      const y = BTN_Y + (lit ? 4 : 0);
      fillRoundRect(c, x, BTN_Y + 6, w, BTN_H, 20, darken(PALETTE.blue, 0.55));
      fillRoundRect(c, x, y, w, BTN_H, 20, lit ? lighten(PALETTE.blue, 0.25) : PALETTE.blue);
      fillRoundRect(c, x + 8, y + 7, w - 16, 12, 6, rgba('#ffffff', lit ? 0.12 : 0.22));
      const cy = y + BTN_H / 2 + 4;
      const cx = x + w / 2;
      c.fillStyle = PALETTE.bg;
      c.beginPath();
      const dir = left ? -1 : 1;
      const ax = left ? cx - 56 : cx + 56;
      c.moveTo(ax + dir * 12, cy);
      c.lineTo(ax - dir * 8, cy - 14);
      c.lineTo(ax - dir * 8, cy + 14);
      c.closePath();
      c.fill();
      drawText(c, label, cx, cy, { size: 26, colour: PALETTE.bg });
    }

    return {
      update(dt, t) {
        lastT = t;
        const crashesBefore = race.crashes;
        stepRace(race, rows, dt, t);
        kit.progress(progressOf(race));
        // Where the cart is, for the others' ghosts: x in arena units, distance in tenths of a row.
        kit.ghosts.publish(ARENA_W / 2 + (cartPos(race, t) - 1) * LANE_W, race.d * 10);
        if (race.crashes !== crashesBefore) {
          const row = rows[race.lastCrashRow]!;
          const pos = cartPos(race, t);
          smashed.set(race.lastCrashRow, {
            at: t,
            lanes: [0, 1, 2].filter((l) => !isOpen(row, l) && Math.abs(pos - l) < 0.9),
          });
          try {
            navigator.vibrate?.(120);
          } catch {
            // not supported
          }
        }
        if (race.finishedAt !== null) {
          finalScore = finishScore(race.finishedAt);
          kit.progress(1);
          kit.finish(finalScore);
        }
      },

      draw(c: CanvasRenderingContext2D, f: Frame) {
        const t = f.t;
        const finished = race.finishedAt !== null;
        // After the finish line the cart rolls on for the glow, nothing else moves.
        const d = finished ? Math.max(race.d, FINISH_D) + (f.overMs / 1000) * 3 : race.d;
        fillBackground(c);
        drawTrack(c, d);
        drawFinishLine(c, d);

        // Barriers far to near; those already behind the cart are drawn after it.
        const lo = Math.max(0, Math.floor(d) - 2);
        const hi = Math.min(ROWS - 1, Math.floor(d) + FAR_Z + 1);
        const drawRows = (behind: boolean): void => {
          const order: number[] = [];
          for (let i = lo; i <= hi; i++) order.push(i);
          if (!behind) order.reverse();
          for (const i of order) {
            const z = i + 1 - d;
            if (behind !== z < 0 || z > FAR_Z || z < -1) continue;
            const row = rows[i]!;
            const smash = smashed.get(i);
            const alpha = z < 0 ? Math.max(0, 1 + z * 4) : Math.min(1, (FAR_Z - z) / 2.5);
            for (let lane = 0; lane < LANES; lane++) {
              if (isOpen(row, lane)) continue;
              if (smash && smash.lanes.includes(lane)) {
                drawDebris(c, lane, z, t - smash.at);
              } else {
                drawBarrier(c, lane, z, alpha);
              }
            }
          }
        };
        drawRows(false);
        const ghosts = kit.ghosts.poses().sort((a, b) => b.y - a.y); // far to near
        for (const g of ghosts) if (g.y / 10 >= d) drawGhostCart(c, g, d);
        drawCart(c, t, d);
        for (const g of ghosts) if (g.y / 10 < d) drawGhostCart(c, g, d);
        drawSparks(c, t);
        drawRows(true);

        // HUD: title and running time, then row progress.
        const shown = finished ? race.finishedAt! : Math.min(t, DURATION_MS);
        drawHud(c, 'RAIL RUSH', `${(shown / 1000).toFixed(2)}s`);
        const passed = finished ? ROWS : rowsPassed(race);
        fillRoundRect(c, 16, 44, ARENA_W - 32, 8, 4, rgba(PALETTE.surface, 0.9));
        if (passed > 0) fillRoundRect(c, 16, 44, Math.max(8, ((ARENA_W - 32) * passed) / ROWS), 8, 4, PALETTE.teal);
        drawText(c, `Row ${passed} / ${ROWS}`, 16, 72, { size: 15, colour: PALETTE.textDim, align: 'left' });
        if (race.crashes > 0) {
          drawText(c, `${race.crashes} crash${race.crashes > 1 ? 'es' : ''}`, ARENA_W - 16, 72, {
            size: 15, colour: PALETTE.bad, align: 'right',
          });
        }

        // Stall: say what happened and for how long.
        if (race.stallLeft > 0) {
          const k = race.stallLeft / STALL_MS;
          drawText(c, 'CRASH!', ARENA_W / 2, CART_Y + 36, { size: 30, colour: PALETTE.bad });
          fillRoundRect(c, ARENA_W / 2 - 60, CART_Y + 58, 120, 9, 4, rgba(PALETTE.surface, 0.9));
          fillRoundRect(c, ARENA_W / 2 - 60, CART_Y + 58, Math.max(6, 120 * k), 9, 4, PALETTE.bad);
        }

        // Touch zones.
        const now = performance.now();
        const bw = ARENA_W / 2 - 22;
        drawButton(c, 14, bw, 'LEFT', true, now - flashAt[0]! < PRESS_FLASH_MS);
        drawButton(c, ARENA_W / 2 + 8, bw, 'RIGHT', false, now - flashAt[1]! < PRESS_FLASH_MS);

        if (f.phase === 'ready') {
          fillRoundRect(c, 30, 210, 300, 84, 20, rgba(PALETTE.bg, 0.82));
          drawText(c, 'GET READY', 180, 238, { size: 28, colour: PALETTE.yellow });
          drawText(c, 'Tap left or right: one track', 180, 270, { size: 17, colour: PALETTE.textDim });
        } else if (f.phase === 'playing' && t < 3000) {
          drawText(c, 'Dodge the barriers', 180, 150, { size: 20, colour: PALETTE.textDim, alpha: Math.min(1, (3000 - t) / 600) });
        }

        if (f.phase === 'over') {
          const slide = Math.min(1, f.overMs / 160);
          const pop = 1 + Math.max(0, 1 - f.overMs / 220) * 0.3;
          fillRoundRect(c, 30, 196, 300, 140, 26, rgba(PALETTE.bg, 0.86 * slide));
          c.save();
          c.globalAlpha = slide;
          c.translate(180, 240);
          c.scale(pop, pop);
          if (finished) {
            drawText(c, 'FINISHED!', 3, 4, { size: 50, colour: rgba('#000000', 0.4) });
            drawText(c, 'FINISHED!', 0, 0, { size: 50, colour: PALETTE.good });
          } else {
            drawText(c, "TIME'S UP", 3, 4, { size: 46, colour: rgba('#000000', 0.4) });
            drawText(c, "TIME'S UP", 0, 0, { size: 46, colour: PALETTE.bad });
          }
          c.restore();
          if (finished) {
            drawText(c, `${(race.finishedAt! / 1000).toFixed(2)}s`, 180, 296, { size: 30, alpha: slide });
            drawText(c, race.crashes ? `${race.crashes} crash${race.crashes > 1 ? 'es' : ''}` : 'Clean run', 180, 322, {
              size: 15, colour: PALETTE.textDim, alpha: slide,
            });
          } else {
            drawText(c, `Reached row ${rowsPassed(race)} of ${ROWS}`, 180, 296, { size: 20, alpha: slide });
            drawText(c, 'Did not finish', 180, 324, { size: 15, colour: PALETTE.textDim, alpha: slide });
          }
        }
      },

      score: () => (finalScore ?? unfinishedScore(race)),
    };
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      delete window.__rail;
      instance.destroy();
    },
  };
}
