// Slalom drawing for the phone: the slope in plan from above, the skier in side view fixed on the screen while the
// course scrolls up past it. Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function
// of the state and the game clock.
//
// Layout (px on the 180 x 320 buffer; 1 px across = 2 u, 1 px down the course = 5 u):
//   HUD and rival strip 0-29 | the slope 30-319, the skier's skis on row 110: 400 u of course behind it, 1050 u ahead
//   (three gates, so the next two can be planned) | the rail down the right edge, over the nets.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, PX_H, CELL_W, dither, drawCharacter, line, panel, rect, shadow, teamRamp, text, textWidth,
} from '../pixel';
import { STRIP_H, rivalStripParts, type RivalRow } from '../kit';
import {
  FINISH_D, FINAL_GATE, FLASH_MS, MISS_MS, NET_FALL_MS, NET_L, NET_R, STEP_MS, poseView,
  LABEL_KEEP_MS, type Gate, type Label, type SkiState,
} from './logic';

type C = CanvasRenderingContext2D;

export const SKIER_Y = 110;          // px: the skier's skis (feet)
export const PX_PER_D = 0.2;         // px down the screen per u down the course
export const PX_PER_X = 0.5;         // px across per u
export const TOP = 30;               // the slope starts under the HUD and the strip
export const HEAD_TOP = SKIER_Y - 31;
const LABEL_H = 21;
export const NOTE_Y = TOP + 11;      // the 1x line's row: in the course already skied, over the skier's head
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const xPx = (x: number): number => Math.round(x * PX_PER_X);
export const yPx = (d: number, me: number): number => Math.round(SKIER_Y + (d - me) * PX_PER_D);

export interface RivalView {
  player: MinigamePlayer;
  x: number;               // u
  d: number;               // u down the course (FINISH_D once finished)
  code: number;            // pose code
  finished: boolean;
  kind: 'figure' | 'marker' | 'edge' | 'mark';
  trail: Array<{ x: number; d: number }>;
  gapMs: number;           // how far ahead (+) or behind (-) of you down the course, in ms at the projection speed (top or bottom)
  standMs: number | null;  // their projected finish minus yours, ms: the standing an edge chip shows (null: not known)
  pace: number;            // distance rank among the rivals (0 nearest)
}

export interface PhoneView {
  s: SkiState;
  t: number;               // the frame's game time (0 in the ready state)
  clock: number;           // runs in the countdown too
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  readyMs: number;         // wall ms since the countdown began (0 from go): the drift demo loops
}

const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;

// ---------------------------------------------------------------- small pieces
const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): { x: number; y: number; w: number; h: number } {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7 + (/[gjpqy]/.test(str) ? scale : 0);
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
  return { x, y: top, w, h };
}

// A 1x line on a panel, centred on cx.
function note(c: C, cx: number, top: number, str: string, colour: string): void {
  const w = textWidth(str) + 6;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 11);
  text(c, str, x + 3, top + 2, { colour });
}

// ---------------------------------------------------------------- the slope
// Flat snow with a few specks, which scroll with the course (a function of the distance only).
export function drawSnow(c: C, me: number, y0: number, y1: number, x0 = 0, x1 = PX_W, ky = PX_PER_D): void {
  rect(c, x0, y0, x1 - x0, y1 - y0, PAL.snow);
  const rowD = 120;
  const first = Math.floor((me - (SKIER_Y - y0) / ky) / rowD) - 1;
  const last = Math.ceil((me + (y1 - SKIER_Y) / ky) / rowD) + 1;
  for (let r = first; r <= last; r++) {
    for (let k = 0; k < 2; k++) {
      const h = Math.imul(r * 2 + k + 7, 2654435761) >>> 0;
      const sx = x0 + 12 + (h % (x1 - x0 - 24));
      const sy = Math.round(SKIER_Y + (r * rowD + ((h >>> 12) % rowD) - me) * ky);
      if (sy >= y0 && sy < y1) rect(c, sx, sy, 3, 1, PAL.snowShade);
    }
  }
}

// The nets: one dark tone each side, scrolling with the course.
export function drawNets(c: C, me: number, y0: number, y1: number, ox = 0, w = PX_W, ky = PX_PER_D, kx = PX_PER_X): void {
  const l = Math.round(ox + NET_L * kx);
  const r = Math.round(ox + NET_R * kx);
  rect(c, ox, y0, l - ox, y1 - y0, PAL.charcoal);
  rect(c, r, y0, ox + w - r, y1 - y0, PAL.charcoal);
  rect(c, l - 1, y0, 1, y1 - y0, PAL.ink);
  rect(c, r, y0, 1, y1 - y0, PAL.ink);
  const step = 80;
  const first = Math.floor((me - (SKIER_Y - y0) / ky) / step) - 1;
  for (let i = first; i < first + Math.ceil((y1 - y0) / (step * ky)) + 3; i++) {
    const y = Math.round(SKIER_Y + (i * step - me) * ky);
    if (y < y0 || y >= y1) continue;
    rect(c, ox, y, l - ox - 1, 1, PAL.ink);
    rect(c, r + 1, y, ox + w - r - 1, 1, PAL.ink);
  }
}

// ---------------------------------------------------------------- gates
export type GateState = 'next' | 'future' | 'passed' | 'missed';

// A gate at px row y between poles at xl and xr. The next gate is the loudest thing on the slope: tall poles with big
// yellow flags, a pulsing outline and a band between them. Every other gate, ahead or behind, is the same solid full-size
// gate with white flags: it never fades, shrinks or vanishes, it just scrolls off. A gate just missed has grey flags for a moment. `pop` is 0..1 through a clean
// pass: the gate flashes white and the flags whip.
export function drawGate(c: C, g: Gate, xl: number, xr: number, y: number, state: GateState, clock: number, pop = 0): void {
  const pole = g.n % 2 === 1 ? PAL.bad : PAL.blue;
  const next = state === 'next';
  const h = 18;
  const flagCol = state === 'missed' ? PAL.silver : next ? PAL.yellow : PAL.white;
  const pulse = Math.floor(clock / 200) % 2;
  if (xr - xl > 6) {
    const w = xr - xl - 4;
    if (next) {
      dither(c, xl + 3, y - 4, w, 9, PAL.snow, PAL.yellow);
      rect(c, xl + 3, y - 1, w, 3, PAL.yellow);
    }
  }
  const whip = pop > 0 ? 2 + (Math.floor(pop * 12) % 2) * 3 : next ? 3 + pulse : 4;
  for (const [px, dir] of [[xl, 1], [xr, -1]] as const) {
    rect(c, px - 2, y - h - 1, 5, h + 3, PAL.ink);
    rect(c, px - 1, y - h, 3, h + 1, pole);
    const fw = next ? whip + 2 : 4;
    const fx = dir === 1 ? px + 2 : px - 1 - fw;
    const fh = 7;
    rect(c, fx - 1, y - h - 1, fw + 2, fh + 2, PAL.ink);
    rect(c, fx, y - h, fw, fh, flagCol);
  }
  if (next) {
    const e = pulse; // the outline breathes by a pixel
    const col = pulse ? PAL.white : PAL.yellow;
    rect(c, xl - 5 - e, y - h - 4 - e, xr - xl + 10 + 2 * e, 1, col);
    rect(c, xl - 5 - e, y + 5 + e, xr - xl + 10 + 2 * e, 1, col);
    rect(c, xl - 5 - e, y - h - 4 - e, 1, h + 10 + 2 * e, col);
    rect(c, xr + 5 + e, y - h - 4 - e, 1, h + 10 + 2 * e, col);
  }
  if (pop > 0 && pop < 0.5 && xr - xl > 6) rect(c, xl + 3, y - 3, xr - xl - 4, 7, PAL.white); // the flash
}

// The snow burst from a clean gate: a few whole-pixel specks thrown up and out from the gap, a function of the age.
function drawBurst(c: C, cx: number, y: number, age: number, n: number, seed: number): void {
  const k = age / FLASH_MS;
  for (let i = 0; i < n; i++) {
    const h = Math.imul(seed * 31 + i + 1, 2654435761) >>> 0;
    const ang = ((h % 1000) / 1000) * Math.PI;
    const sp = 14 + ((h >>> 10) % 22);
    const px = cx + Math.round(Math.cos(ang) * sp * k * 1.4);
    const py = y - Math.round(Math.sin(ang) * sp * k) + Math.round(k * k * 14);
    rect(c, px, py, 2, 2, i % 3 === 0 ? PAL.yellow : PAL.white);
  }
}

function gateState(s: SkiState, g: Gate, now: number): GateState {
  if (g.n - 1 < s.next) return s.missedGates.includes(g.n) && s.flashes.some((f) => f.gate === g.n && now - f.at < FLASH_MS) ? 'missed' : 'passed';
  return g.n - 1 === s.next ? 'next' : 'future';
}

function gateXs(g: Gate): [number, number] {
  return [xPx(g.cx - g.gap / 2), xPx(g.cx + g.gap / 2)];
}

// Clean gates in a row up to and including gate n.
function streakAt(s: SkiState, n: number): number {
  let k = 0;
  for (let i = n; i >= 1 && !s.missedGates.includes(i); i--) k++;
  return k;
}

function drawGates(c: C, s: SkiState, me: number, clock: number, now: number): void {
  for (let i = s.gates.length - 1; i >= 0; i--) {
    const g = s.gates[i]!;
    const y = yPx(g.d, me);
    if (y < TOP - 4 || y > PX_H + 22) continue;
    const [xl, xr] = gateXs(g);
    const st = gateState(s, g, now);
    const fl = s.flashes.find((f) => f.gate === g.n && now - f.at >= 0 && now - f.at < FLASH_MS);
    drawGate(c, g, xl, xr, y, st, clock, fl?.ok ? (now - fl.at) / FLASH_MS : 0);
    const cx = Math.round((xl + xr) / 2);
    if (fl?.ok) drawBurst(c, cx, y, now - fl.at, 7 + Math.min(6, streakAt(s, g.n) >> 1), g.n);
    if (fl && !fl.ok) {
      const rise = Math.round(((now - fl.at) / FLASH_MS) * 4);
      text(c, '+2s', cx, y - 12 - rise, { align: 'center', colour: PAL.silver, shadow: true });
    }
  }
}

function drawStartAndFinish(c: C, me: number): void {
  // the start gate: a bar across the slope at d = 0 with the two posts
  const ys = yPx(0, me);
  if (ys > TOP - 12 && ys < PX_H) {
    rect(c, NET_L * PX_PER_X + 2, ys - 1, (NET_R - NET_L) * PX_PER_X - 4, 2, PAL.steel);
    for (const px of [xPx(NET_L) + 4, xPx(NET_R) - 7]) {
      rect(c, px, ys - 14, 3, 15, PAL.ink);
      rect(c, px + 1, ys - 13, 1, 13, PAL.mist);
    }
    rect(c, xPx(NET_L) + 4, ys - 14, xPx(NET_R) - xPx(NET_L) - 7, 5, PAL.ink);
  }
  const yf = yPx(FINISH_D, me);
  if (yf > TOP - 6 && yf < PX_H + 6) {
    for (let x = xPx(NET_L); x < xPx(NET_R); x += 3) {
      for (let k = 0; k < 2; k++) rect(c, x, yf + k * 2, 3, 2, ((x - xPx(NET_L)) / 3 + k) % 2 === 0 ? PAL.ink : PAL.white);
    }
  }
}

// ---------------------------------------------------------------- tracks and skiers
function drawTrail(c: C, pts: Array<{ x: number; d: number }>, me: number, colour: string, now?: { x: number; d: number }): void {
  const all = now ? [...pts, now] : pts;
  for (const off of [-2, 2]) {
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1]!;
      const b = all[i]!;
      line(c, xPx(a.x) + off, yPx(a.d, me), xPx(b.x) + off, yPx(b.d, me), colour);
    }
  }
}

export interface SkierBox { x: number; y: number; w: number; h: number }
// The box a skier at arena x covers (feet on SKIER_Y): the figure's frame, a little generous.
export const skierBox = (x: number): SkierBox => ({ x: xPx(x) - 14, y: SKIER_Y - 31, w: 28, h: 33 });

function myAnim(s: SkiState, clock: number, t: number, overMs: number): { anim: 'skiTuck' | 'skiLeanLeft' | 'skiPushOff' | 'fall' | 'cheer'; at: number } {
  if (s.crossed) return { anim: 'cheer', at: Math.max(0, s.t - s.finishedAt) + overMs + 1 };
  const sinceNet = (s.step - s.netAt) * STEP_MS;
  if (sinceNet < NET_FALL_MS) return { anim: 'fall', at: sinceNet };
  if (s.hold !== 0) return { anim: 'skiLeanLeft', at: clock };
  if (t < 1000) return { anim: 'skiPushOff', at: t };
  return { anim: 'skiTuck', at: clock };
}

// The countdown's drift demo, looping every second: the skier carves (lean) for 0.3 s, then lets go (tuck) and drifts on a
// little way past the mark where the finger came up, then waits. Same numbers as the rules (1200 u/s^2 up to 240, 900 down).
export const DEMO_MS = 1000;
export const DEMO_HOLD_MS = 300;
export function driftDemo(readyMs: number): { dx: number; hold: boolean; release: number | null; side: 1 | -1 } {
  const loop = Math.floor(readyMs / DEMO_MS);
  const side: 1 | -1 = loop % 2 === 0 ? 1 : -1;
  const t = (readyMs % DEMO_MS) / 1000;
  const th = DEMO_HOLD_MS / 1000;
  const vMax = 240;
  const tUp = Math.min(t, th);
  const vHold = Math.min(vMax, 1200 * tUp);
  const xHold = tUp <= vMax / 1200 ? 0.5 * 1200 * tUp * tUp : (0.5 * vMax * vMax) / 1200 + vMax * (tUp - vMax / 1200);
  let dx = xHold;
  if (t > th) {
    const td = Math.min(t - th, vHold / 900);
    dx += vHold * td - 0.5 * 900 * td * td;
  }
  return { dx: dx * side, hold: t < th, release: t >= th ? xHold * side : null, side };
}

// The streak, without words: speed lines streaming up the snow past the skier and spray thrown off the skis, both
// growing with the number of clean gates in a row. Functions of the distance and the clock only.
function drawSpeed(c: C, s: SkiState, clock: number): void {
  const k = s.streak;
  if (k <= 0 || s.finished) return;
  const x0 = xPx(s.x);
  for (let i = 0; i < 3 + k * 2; i++) {
    const h = Math.imul(i + 11, 2654435761) >>> 0;
    const sx = xPx(NET_L) + 6 + (h % (xPx(NET_R) - xPx(NET_L) - 12));
    const len = 4 + k * 2 + ((h >>> 8) % 5);
    const span = 260;
    const sy = TOP + 20 + ((((h >>> 14) % span) - Math.round(s.d * PX_PER_D * 2.4)) % span + span) % span;
    rect(c, sx, sy, 1, len, i % 2 === 0 ? PAL.mist : PAL.snowShade);
  }
  for (let i = 0; i < k + 1; i++) {
    const age = ((Math.floor(clock / 40) + i * 5) % 8) / 8;
    const h = Math.imul(i + 3 + Math.floor(clock / 40 / 8) * 7, 2654435761) >>> 0;
    const side = i % 2 === 0 ? -1 : 1;
    const px = x0 + side * (4 + Math.round(age * (3 + k * 2)) + (h % 3));
    const py = SKIER_Y - 1 - Math.round(age * (6 + k * 2));
    rect(c, px, py, 2, 2, age < 0.5 ? PAL.white : PAL.steel);
  }
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const demo = v.phase === 'ready' ? driftDemo(v.readyMs) : null;
  const x = xPx(s.x + (demo ? demo.dx : 0));
  const { anim, at } = demo
    ? { anim: (demo.hold ? 'skiLeanLeft' : 'skiTuck') as 'skiLeanLeft' | 'skiTuck', at: v.clock }
    : myAnim(s, v.clock, v.phase === 'ready' ? 0 : v.t, v.overMs);
  if (demo?.release !== null && demo) {
    // where the finger came up: a yellow tick on the snow; the skier goes on past it
    const rx = xPx(s.x + demo.release!);
    rect(c, rx, SKIER_Y + 3, 1, 5, PAL.yellow);
    rect(c, rx - 1, SKIER_Y + 8, 3, 1, PAL.yellow);
  }
  shadow(c, x, SKIER_Y + 1, 20);
  const crouch = demo || s.hold !== 0 ? 0 : s.streak >= 6 ? 2 : s.streak >= 3 ? 1 : 0; // the skier tucks lower at speed
  drawCharacter(c, x, SKIER_Y + crouch, { character: v.me.character as never, colour: v.me.colour, anim, t: at, view: 'side', facing: demo ? (demo.side > 0 ? 'right' : 'left') : s.facing });
}

function drawRival(c: C, r: RivalView, me: number, ghostClock: number): void {
  const x = xPx(r.x);
  const y = yPx(r.d, me);
  if (r.kind === 'figure') {
    const pv = poseView(r.code);
    shadow(c, x, y + 1, 18);
    drawCharacter(c, x, y, {
      character: r.player.character as never, colour: r.player.colour, anim: pv.anim,
      t: pv.anim === 'skiPushOff' || pv.anim === 'fall' || pv.anim === 'cheer' ? ghostClock % 900 : ghostClock, view: 'side', facing: pv.facing, ghost: true,
    });
  } else if (r.kind === 'marker' || r.kind === 'mark') {
    marker(c, x, y, r.player.colour);
  }
}

// The progress rail down the right edge, over the nets: every skier as a dot, you biggest.
function drawRail(c: C, v: PhoneView): void {
  const x0 = 172;
  const top = TOP + 12;
  const bot = PX_H - 16;
  rect(c, x0 + 2, top, 1, bot - top, PAL.slate);
  const at = (d: number): number => Math.round(top + (bot - top) * clamp(d / FINISH_D, 0, 1));
  for (const r of v.rivals) {
    rect(c, x0, at(r.d) - 2, 5, 5, PAL.ink);
    rect(c, x0 + 1, at(r.d) - 1, 3, 3, teamRamp(r.player.colour).mid);
  }
  const m = at(v.s.d);
  rect(c, x0 - 1, m - 3, 7, 7, PAL.ink);
  rect(c, x0, m - 2, 5, 5, teamRamp(v.me.colour).mid);
  rect(c, x0, m - 2, 5, 1, PAL.white);
}

// ---------------------------------------------------------------- the words
export interface LabelBox { label: Label; x: number; y: number; w: number; h: number; small?: boolean }
export const LAST_LABEL_MS = 1000;

// Where the words for what just happened stand: in the empty snow above the skier's head, centred on the skier,
// the newest lowest. Never over the skier, the gates ahead or the next gate (they are all below the skier's head). A rival
// ghost in the way moves the label along the row to a clear spot, or shrinks it to a 1x note, rather than cover it.
export function labelBoxes(s: SkiState, now: number, skierX = xPx(s.x), avoid: Array<{ x: number; y: number; w: number; h: number }> = [], finalUp = false): LabelBox[] {
  const live = s.labels.filter((l) => now - l.at >= 0 && now - l.at < (l.text === 'FINISHED' ? 99999 : LABEL_KEEP_MS));
  const out: LabelBox[] = [];
  live.forEach((l, i) => {
    const row = live.length - 1 - i;
    const y = HEAD_TOP - 4 - LABEL_H - row * (LABEL_H + 2) + (finalUp ? 3 : 0); // FINAL GATES above: a gap under it
    for (const small of [false, true]) {
      const w = small ? textWidth(l.text) + 6 : textWidth(l.text, 2) + 8;
      const h = small ? 11 : LABEL_H;
      const yy = small ? y + LABEL_H - h : y;
      const hit = (x0: number): boolean => avoid.some((o) => x0 < o.x + o.w && x0 + w > o.x && yy < o.y + o.h && yy + h > o.y);
      const x = clamp(Math.round(skierX - w / 2), 1, PX_W - w - 1);
      const found = [x, ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((k) => [x - 8 * k, x + 8 * k]), 1, PX_W - w - 1]
        .map((x0) => clamp(x0, 1, PX_W - w - 1))
        .find((x0) => !hit(x0));
      if (found !== undefined || small) {
        out.push({ label: l, x: found ?? x, y: yy, w, h, ...(small ? { small: true } : {}) });
        break;
      }
    }
  });
  return out;
}

function drawLabels(c: C, s: SkiState, now: number, rivals: RivalView[]): void {
  const ghosts = rivals.filter((r) => r.kind === 'figure').map((r) => ({ x: xPx(r.x) - 14, y: yPx(r.d, s.d) - 31, w: 28, h: 33 }));
  const boxes = labelBoxes(s, now, xPx(s.x), ghosts);
  for (const b of boxes) {
    if (b.small) note(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
    else callout(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
  }
}

const fmt = (ms: number): string => (ms / 1000).toFixed(2);

// The kit's strip, with `=1ST` when you share the lead (the kit says `1ST  TIED DAD`; everyone must not read `1ST`).
export function stripPartsFor(rows: RivalRow[], meId: string, w: number) {
  const maxChars = Math.floor((w - 4 + 1) / CELL_W) - 1;
  const parts = rivalStripParts(rows, meId, { direction: 'lower-wins', gapText: (d) => `${(d / 1000).toFixed(2)}s`, maxChars }).map((p) => ({ ...p }));
  if (parts[0]?.kind === 'place' && parts[0].text === '1ST' && parts.some((p) => p.text === '  TIED ')) parts[0]!.text = '=1ST';
  return parts;
}

function drawStrip(c: C, x: number, y: number, rows: RivalRow[], meId: string, w: number): void {
  const parts = stripPartsFor(rows, meId, w);
  panel(c, x, y, w, STRIP_H);
  const total = parts.reduce((n, p) => n + p.text.length, 0);
  let tx = Math.round(x + (w - (total === 0 ? 0 : total * CELL_W - 1)) / 2);
  for (const p of parts) {
    const colour = p.kind === 'name' ? teamRamp(p.colour ?? PAL.white).mid : p.kind === 'place' ? (p.text.endsWith('1ST') ? PAL.yellow : PAL.white) : p.kind === 'text' ? PAL.white : PAL.mist;
    text(c, p.text, tx, y + 2, { colour });
    tx += p.text.length * CELL_W;
  }
}

function drawHud(c: C, v: PhoneView): void {
  const { s } = v;
  rect(c, 0, 0, PX_W, TOP, PAL.night);
  const shown = s.crossed ? s.finishedAt : v.t;
  const clock = fmt(v.phase === 'ready' ? 0 : s.finished ? (s.crossed ? s.score! - s.missed * MISS_MS : s.finishedAt) : shown);
  if (v.phase !== 'ready') text(c, clock, 176, 21, { align: 'right', colour: PAL.yellow, shadow: true });
  drawStrip(c, 4, 6, v.rows, v.me.id, 172);
}

// ---------------------------------------------------------------- the whole phone screen
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const me = s.d;
  const lift = Math.round(s.cam);
  const now = v.phase === 'over' ? s.t + v.overMs : v.t;
  c.save();
  c.translate(0, -lift); // the camera leads the skier at speed: the course ahead is seen a little further
  drawSnow(c, me, TOP, PX_H + lift);
  drawNets(c, me, TOP, PX_H + lift);
  drawStartAndFinish(c, me);

  // rivals' tracks, behind everything that stands on the snow
  for (const r of v.rivals) if (r.kind === 'figure' || r.kind === 'marker') drawTrail(c, r.trail, me, teamRamp(r.player.colour).mid);

  drawSpeed(c, s, v.clock);
  drawGates(c, s, me, v.clock, now);

  // rivals, the lowest on the screen last; then your own tracks and your skier over all of them
  const figs: Array<{ y: number; draw: () => void }> = [];
  for (const r of v.rivals) {
    if (r.kind === 'edge') continue;
    figs.push({ y: yPx(r.d, me), draw: () => drawRival(c, r, me, v.clock) });
  }
  figs.sort((a, b) => a.y - b.y);
  for (const f of figs) f.draw();
  drawTrail(c, s.trail, me, PAL.mist, { x: s.x, d: s.d });
  drawMe(c, v);
  c.restore();
  drawRail(c, v);
  drawHud(c, v);

  // the one short message: FINISHED
  if (v.phase !== 'ready') drawLabels(c, s, now, v.rivals);
}

export { PX_H };
export { FINAL_GATE };
