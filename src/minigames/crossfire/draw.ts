// Crossfire's picture, drawn from game time alone: the floor, the warning
// circles and their detonations, and the burst when a dodger goes out. The
// phones and the stage view draw the same strikes with the same code.

import { PALETTE, darken, fillRoundRect, lighten, mix, rgba, roundRectPath } from '../kit';
import { FLOOR, STRIKE_R, warnProgress, type Strike } from './logic';

export const BOOM_MS = 320;      // the flash and shock ring after a detonation
export const SCORCH_MS = 1000;   // the mark that stays, fading
export const BURST_MS = 520;     // a dodger's burst

const FLOOR_FACE = '#2c2966';
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

// The floor from above: a chunky slab with a faint grid and a rim in `accent`.
export function drawFloor(c: CanvasRenderingContext2D, accent: string = PALETTE.surfaceRaised): void {
  const { x, y, w, h } = FLOOR;
  fillRoundRect(c, x - 5, y - 5, w + 10, h + 16, 24, darken(PALETTE.surface, 0.35)); // the slab's side
  fillRoundRect(c, x - 5, y - 5, w + 10, h + 10, 24, accent);
  fillRoundRect(c, x - 1, y - 1, w + 2, h + 2, 20, darken(FLOOR_FACE, 0.25));
  c.save();
  roundRectPath(c, x, y, w, h, 19);
  c.fillStyle = FLOOR_FACE;
  c.fill();
  c.clip();
  c.strokeStyle = rgba('#ffffff', 0.055);
  c.lineWidth = 1;
  c.beginPath();
  for (let gx = x + 40; gx < x + w; gx += 40) {
    c.moveTo(gx, y);
    c.lineTo(gx, y + h);
  }
  for (let gy = y + 40; gy < y + h; gy += 40) {
    c.moveTo(x, gy);
    c.lineTo(x + w, gy);
  }
  c.stroke();
  // A soft lighter middle so the slab reads as lit from above.
  const g = c.createRadialGradient(x + w / 2, y + h / 2, 20, x + w / 2, y + h / 2, h * 0.62);
  g.addColorStop(0, rgba('#ffffff', 0.05));
  g.addColorStop(1, rgba('#ffffff', 0));
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.restore();
}

function floorClip(c: CanvasRenderingContext2D): void {
  roundRectPath(c, FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h, 19);
  c.clip();
}

// One strike at game time t: nothing before it is called; the warning filling
// up until the detonation; the flash and shock ring; then a scorch mark that fades.
export function drawStrike(c: CanvasRenderingContext2D, s: Strike, t: number): void {
  const since = t - s.detonateAt;
  if (t < s.at - 40 || since > SCORCH_MS + BOOM_MS) return;
  c.save();
  floorClip(c);
  const R = STRIKE_R;

  if (since < 0) {
    const p = warnProgress(s, t);
    const flash = p > 0.72 && Math.floor((t - s.at) / 70) % 2 === 0; // the last stretch blinks
    const red = flash ? lighten(PALETTE.bad, 0.5) : PALETTE.bad;
    // The area, a faint tint from the start...
    c.beginPath();
    c.arc(s.x, s.y, R, 0, Math.PI * 2);
    c.fillStyle = rgba(PALETTE.bad, 0.1 + 0.08 * p);
    c.fill();
    // ...the fill growing from the centre to the edge, so the timing can be read...
    const grow = 1 - (1 - p) * (1 - p);
    c.beginPath();
    c.arc(s.x, s.y, R * grow, 0, Math.PI * 2);
    c.fillStyle = rgba(red, 0.3 + 0.15 * p);
    c.fill();
    // ...the edge, and a crosshair at the centre.
    c.beginPath();
    c.arc(s.x, s.y, R, 0, Math.PI * 2);
    c.lineWidth = 3;
    c.strokeStyle = rgba(flash ? '#ffffff' : lighten(PALETTE.bad, 0.2), 0.95);
    c.stroke();
    c.beginPath();
    c.arc(s.x, s.y, R * grow, 0, Math.PI * 2);
    c.lineWidth = 1.5;
    c.strokeStyle = rgba('#ffffff', 0.5);
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = rgba('#ffffff', 0.85);
    c.beginPath();
    c.moveTo(s.x - 11, s.y);
    c.lineTo(s.x - 4, s.y);
    c.moveTo(s.x + 4, s.y);
    c.lineTo(s.x + 11, s.y);
    c.moveTo(s.x, s.y - 11);
    c.lineTo(s.x, s.y - 4);
    c.moveTo(s.x, s.y + 4);
    c.lineTo(s.x, s.y + 11);
    c.stroke();
  } else {
    if (since < BOOM_MS) {
      const k = since / BOOM_MS;
      c.beginPath();
      c.arc(s.x, s.y, R, 0, Math.PI * 2);
      c.fillStyle = rgba(mix('#ffffff', PALETTE.yellow, clamp01(k * 1.6)), 0.9 * (1 - k) ** 1.5);
      c.fill();
      c.beginPath();
      c.arc(s.x, s.y, R * (1 + 0.14 * k), 0, Math.PI * 2);
      c.lineWidth = 7 * (1 - k) + 1;
      c.strokeStyle = rgba(PALETTE.yellow, 1 - k);
      c.stroke();
    }
    const fade = clamp01(1 - since / SCORCH_MS);
    if (fade > 0) {
      c.beginPath();
      c.arc(s.x, s.y, R, 0, Math.PI * 2);
      c.fillStyle = rgba('#0b0a1c', 0.38 * fade);
      c.fill();
      c.beginPath();
      c.arc(s.x, s.y, R - 1.5, 0, Math.PI * 2);
      c.lineWidth = 3;
      c.strokeStyle = rgba(PALETTE.bad, 0.35 * fade);
      c.stroke();
    }
  }
  c.restore();
}

// A dodger going out: a ring and a few sparks in their colour. k is 0..1 over BURST_MS.
export function drawBurst(c: CanvasRenderingContext2D, x: number, y: number, colour: string, k: number): void {
  if (k <= 0 || k >= 1) return;
  const e = 1 - (1 - k) * (1 - k);
  c.save();
  c.globalAlpha = 1 - k;
  c.beginPath();
  c.arc(x, y, 8 + 34 * e, 0, Math.PI * 2);
  c.lineWidth = 5 * (1 - k) + 1;
  c.strokeStyle = lighten(colour, 0.4);
  c.stroke();
  c.fillStyle = colour;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const r = 10 + 38 * e;
    c.beginPath();
    c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 3.4 * (1 - k) + 0.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
