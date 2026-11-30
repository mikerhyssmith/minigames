// Fuse's pictures, shared by the phone and the stage view: the ring layout, the
// bomb (resting, glowing, flying), the blast and the hit pips. Everything is a
// function of the state and the game time, so a reload draws the same thing.

import { createRng } from '../../shared/rng';
import { PALETTE, darken, drawAvatar, drawText, lighten, mix, rgba } from '../kit';
import { BOMB_COUNT, FLIGHT_MS, GLOW_MS, type FuseState } from './logic';

export const BLAST_MS = 900;      // how long an explosion is drawn
export const PIP_DELAY_MS = 380;  // after the blast starts, the hit pip lands
export const PIP_MS = 420;

export interface Pt {
  x: number;
  y: number;
}

export interface Ring {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

// n points spaced evenly by arc length along the ellipse, the first at angle
// `first` (clockwise on screen, y down). Even spacing keeps a wide ring from
// crowding its ends.
export function ringPoints(n: number, first: number, ring: Ring): Pt[] {
  const STEPS = 720;
  const at = (a: number): Pt => ({ x: ring.cx + ring.rx * Math.cos(a), y: ring.cy + ring.ry * Math.sin(a) });
  const cum: number[] = [0];
  let prev = at(first);
  for (let i = 1; i <= STEPS; i++) {
    const p = at(first + (2 * Math.PI * i) / STEPS);
    cum.push(cum[i - 1]! + Math.hypot(p.x - prev.x, p.y - prev.y));
    prev = p;
  }
  const total = cum[STEPS]!;
  const out: Pt[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / n;
    while (j < STEPS - 1 && cum[j + 1]! < target) j++;
    const span = cum[j + 1]! - cum[j]! || 1;
    const f = (target - cum[j]!) / span;
    out.push(at(first + (2 * Math.PI * (j + f)) / STEPS));
  }
  return out;
}

// The phone's ring: the local player at the bottom, the others clockwise in the round's order.
export function phonePoints(n: number, me: number, ring: Ring): Pt[] {
  const pts = ringPoints(n, Math.PI / 2, ring);
  return Array.from({ length: n }, (_, i) => pts[(i - me + n) % n]!);
}

// Where the bomb rests beside a player: toward the middle of the ring (`flatten`
// below 1 flattens the vertical part, so a bomb at the top or bottom of a wide
// ring sits beside its holder instead of in the middle). A player on the ring's
// vertical axis has it on their left.
export function bombAnchor(pt: Pt, ring: Ring, R: number, bombR: number, flatten = 1): Pt {
  let dx = ring.cx - pt.x;
  let dy = (ring.cy - pt.y) * flatten;
  if (flatten < 1 && Math.abs(dx) < R) {
    dx = -1;
    dy = Math.sign(ring.cy - pt.y) * 0.25;
  }
  const d = Math.hypot(dx, dy) || 1;
  const off = R + bombR * 0.85;
  return { x: pt.x + (dx / d) * off, y: pt.y + (dy / d) * off };
}

export function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

export function shortName(name: string, max: number): string {
  const chars = Array.from(name.trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const easeOut = (k: number): number => 1 - (1 - k) * (1 - k);
const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

// Pulse of a glowing bomb: 0..1. The beat speeds up from 3 to 10 per second over
// the glow (the phase is the integral of the rate, so it never jumps).
export function pulseOf(glow: number): number {
  if (glow <= 0) return 0;
  const tau = (glow * GLOW_MS) / 1000;
  const total = GLOW_MS / 1000;
  const phase = 2 * Math.PI * (3 * tau + (3.5 * tau * tau) / total);
  return 0.5 + 0.5 * Math.sin(phase);
}

// ---- the bomb

export interface BombLook {
  glow: number;   // 0..1 over the last GLOW_MS
  t: number;      // game time, for the spark
  scale?: number;
  alpha?: number;
}

export function drawBomb(c: CanvasRenderingContext2D, x: number, y: number, r: number, look: BombLook): void {
  const scale = look.scale ?? 1;
  const pulse = pulseOf(look.glow);
  const heat = look.glow > 0 ? clamp01(0.25 + 0.75 * pulse) * (0.5 + 0.5 * look.glow) : 0;
  c.save();
  c.globalAlpha *= look.alpha ?? 1;
  c.translate(x, y);
  c.scale(scale * (1 + pulse * 0.12), scale * (1 + pulse * 0.12));

  if (look.glow > 0) {
    const halo = r * (2.1 + pulse * 1.3);
    const g = c.createRadialGradient(0, 0, r * 0.4, 0, 0, halo);
    g.addColorStop(0, rgba(PALETTE.yellow, 0.75 * heat + 0.15));
    g.addColorStop(0.45, rgba(PALETTE.bad, 0.5 * heat));
    g.addColorStop(1, rgba(PALETTE.bad, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, halo, 0, Math.PI * 2);
    c.fill();
  }

  // Fuse cord and cap, behind the body.
  c.strokeStyle = '#d8c9a0';
  c.lineWidth = Math.max(2, r * 0.13);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(r * 0.28, -r * 0.82);
  c.quadraticCurveTo(r * 0.55, -r * 1.3, r * 0.95, -r * 1.25);
  c.stroke();

  // Body: dark, with a rim and a highlight; it heats toward red as it glows.
  const body = mix('#34315f', PALETTE.bad, heat * 0.8);
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fillStyle = darken(body, 0.55);
  c.fill();
  c.beginPath();
  c.arc(-r * 0.03, -r * 0.05, r * 0.9, 0, Math.PI * 2);
  c.fillStyle = body;
  c.fill();
  c.beginPath();
  c.ellipse(-r * 0.32, -r * 0.38, r * 0.3, r * 0.17, -0.6, 0, Math.PI * 2);
  c.fillStyle = rgba(lighten(body, 0.7), 0.7);
  c.fill();
  // Collar where the cord goes in.
  c.save();
  c.translate(r * 0.22, -r * 0.88);
  c.rotate(0.28);
  c.fillStyle = '#7a76a8';
  c.fillRect(-r * 0.22, -r * 0.14, r * 0.44, r * 0.3);
  c.restore();

  // The spark: a flickering star at the end of the cord.
  const flick = 0.75 + 0.25 * Math.sin(look.t / 45) + 0.15 * Math.sin(look.t / 17);
  const sx = r * 0.95;
  const sy = -r * 1.25;
  const sr = r * (0.26 + 0.14 * flick + 0.18 * pulse);
  c.fillStyle = rgba(PALETTE.yellow, 0.35);
  c.beginPath();
  c.arc(sx, sy, sr * 1.9, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = PALETTE.yellow;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + look.t / 400;
    const rr = i % 2 === 0 ? sr * 1.5 : sr * 0.6;
    c.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(sx, sy, sr * 0.45, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// Where the bomb is drawn: resting beside its holder, or in the air for FLIGHT_MS
// after a throw. `anchor(i)` is the resting point at player i. Null when no bomb
// is live. `scale` pops the bomb in when it appears and squashes it on landing.
export interface BombPose {
  x: number;
  y: number;
  scale: number;
  flying: boolean;
}

export function bombPose(s: FuseState, t: number, anchor: (i: number) => Pt, flightMs = FLIGHT_MS, lift = 50): BombPose | null {
  if (!s.live) return null;
  const home = anchor(s.holder);
  const appeared = s.tl.appearAt[s.bomb]!;
  let scale = 1;
  const th = s.lastThrow;
  if (th && t - th.at < flightMs) {
    const k = clamp01((t - th.at) / flightMs);
    const a = anchor(th.from);
    const b = anchor(th.to);
    const e = easeInOut(k);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const h = Math.min(lift, dist * 0.3);
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(Math.PI * k) * h, scale: 1 + 0.25 * Math.sin(Math.PI * k), flying: true };
  }
  if (th && t - th.at < flightMs + 220) {
    const k = (t - th.at - flightMs) / 220;
    scale = 1 - 0.18 * Math.sin(Math.PI * k) * (1 - k);
  } else if (t - appeared < 320) {
    const k = clamp01((t - appeared) / 320);
    scale = k < 1 ? easeOut(k) * 1.12 - (k > 0.7 ? (k - 0.7) * 0.4 : 0) : 1;
  }
  return { x: home.x, y: home.y, scale: Math.max(0.01, scale), flying: false };
}

// ---- the blast

// Flash, shock ring and sparks at (x, y); k is 0..1 over BLAST_MS. Sparks are seeded.
export function drawBlast(c: CanvasRenderingContext2D, x: number, y: number, r: number, k: number, seed: number): void {
  if (k <= 0 || k >= 1) return;
  const e = easeOut(k);
  c.save();
  const flash = Math.pow(1 - k, 2);
  const g = c.createRadialGradient(x, y, 0, x, y, r * (0.8 + 2.2 * e));
  g.addColorStop(0, rgba('#ffffff', 0.95 * flash));
  g.addColorStop(0.3, rgba(PALETTE.yellow, 0.85 * flash));
  g.addColorStop(0.7, rgba(PALETTE.bad, 0.5 * flash));
  g.addColorStop(1, rgba(PALETTE.bad, 0));
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r * (0.8 + 2.2 * e), 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = rgba('#ffffff', 0.8 * (1 - k));
  c.lineWidth = Math.max(1, r * 0.22 * (1 - k));
  c.beginPath();
  c.arc(x, y, r * (1 + 2.1 * e), 0, Math.PI * 2);
  c.stroke();

  const rng = createRng(seed);
  for (let i = 0; i < 16; i++) {
    const a = rng.next() * Math.PI * 2;
    const sp = 1.6 + rng.next() * 3.2;
    const size = r * (0.1 + rng.next() * 0.16) * (1 - k);
    const dx = Math.cos(a) * r * (0.6 + sp * 0.7 * e);
    const dy = Math.sin(a) * r * (0.6 + sp * 0.7 * e) + r * 1.4 * k * k; // sparks sag
    c.fillStyle = i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? PALETTE.yellow : PALETTE.bad;
    c.beginPath();
    c.arc(x + dx, y + dy, Math.max(0.1, size), 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// ---- hit pips

// A row or column of BOMB_COUNT slots; `landed(i)` is how far pip i has landed (0..1).
// Empty slots are faint outlines so the count reads at a glance.
export function drawPips(
  c: CanvasRenderingContext2D, x: number, y: number, hits: number, size: number,
  opts: { vertical?: boolean; landing?: (i: number) => number; slots?: number; gap?: number } = {},
): void {
  const slots = opts.slots ?? BOMB_COUNT;
  const gap = opts.gap ?? size * 2.5;
  const total = (slots - 1) * gap;
  for (let i = 0; i < slots; i++) {
    const px = opts.vertical ? x : x - total / 2 + i * gap;
    const py = opts.vertical ? y - total / 2 + i * gap : y;
    const k = i < hits ? opts.landing?.(i) ?? 1 : 0;
    if (i >= hits || k <= 0) {
      c.beginPath();
      c.arc(px, py, size * 0.8, 0, Math.PI * 2);
      c.strokeStyle = rgba('#ffffff', 0.16);
      c.lineWidth = Math.max(1, size * 0.3);
      c.stroke();
      continue;
    }
    const pop = k < 1 ? 1 + 0.9 * Math.sin(Math.PI * k) : 1;
    c.beginPath();
    c.arc(px, py, size * pop, 0, Math.PI * 2);
    c.fillStyle = PALETTE.bad;
    c.fill();
    c.beginPath();
    c.arc(px - size * 0.25, py - size * 0.3, size * 0.32, 0, Math.PI * 2);
    c.fillStyle = rgba('#ffffff', 0.7);
    c.fill();
  }
}

// How far hit number `i` of a player (0-based) has landed at time t: the pip lands
// PIP_DELAY_MS after the blast that caused it.
export function pipLanding(s: FuseState, player: number, i: number, t: number): number {
  let n = 0;
  for (const e of s.explosions) {
    if (e.victim !== player) continue;
    if (n === i) return clamp01((t - e.at - PIP_DELAY_MS) / PIP_MS);
    n++;
  }
  return 1;
}

// ---- avatars

// The avatar in its colour with their initial. `hurt` (0..1, fading) pops and flushes it.
export function drawPlayer(
  c: CanvasRenderingContext2D, p: { name: string; colour: string }, x: number, y: number, r: number,
  o: { hurt?: number; scale?: number; initial?: boolean } = {},
): void {
  const hurt = o.hurt ?? 0;
  const sc = (o.scale ?? 1) * (1 + 0.22 * hurt);
  c.fillStyle = rgba('#000000', 0.3);
  c.beginPath();
  c.ellipse(x + 2, y + r * 0.9, r * 0.95 * sc, r * 0.45 * sc, 0, 0, Math.PI * 2);
  c.fill();
  drawAvatar(c, x, y, r, hurt > 0 ? mix(p.colour, PALETTE.bad, hurt * 0.5) : p.colour, { scale: sc });
  const initial = Array.from(p.name.trim())[0]?.toUpperCase();
  if (initial && o.initial !== false) drawText(c, initial, x, y + r * 0.06, { size: Math.round(r * 1.05 * sc), colour: PALETTE.bg });
}
