// Slalom drawing for the phone: the slope in plan from above, the skier in side view fixed on the screen while the
// course scrolls up past it. Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function
// of the state and the game clock.
//
// Layout (px on the 180 x 320 buffer; 1 px across = 2 u, 1 px down the course = 5 u):
//   HUD and rival strip 0-29 | the slope 30-319, the skier's skis on row 110: 400 u of course behind it, 1050 u ahead
//   (three gates, so the next two can be planned) | the rail down the right edge, over the nets.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, PX_H, CELL_W, circle, dither, drawCharacter, drawGestureHint, line, nameTag, panel, rect, shadow, tag, teamRamp, text, textWidth,
} from '../pixel';
import { STRIP_H, rivalStripParts, type RivalRow } from '../kit';
import {
  FINISH_D, FINAL_GATE, FLASH_MS, GATES, MISS_MS, NET_FALL_MS, NET_L, NET_R, PAR_MS, STEP_MS, DNF_BASE, parCode, parD, parX, poseView,
  LABEL_KEEP_MS, type Gate, type Label, type SkiState,
} from './logic';

type C = CanvasRenderingContext2D;

export const SKIER_Y = 110;          // px: the skier's skis (feet)
export const PX_PER_D = 0.2;         // px down the screen per u down the course
export const PX_PER_X = 0.5;         // px across per u
export const TOP = 30;               // the slope starts under the HUD and the strip
export const HEAD_TOP = SKIER_Y - 31;
const LABEL_H = 21;
export const TAG_HIDE_U = 40;        // the per-gate MISS +2s tag hides this close to the gate
export const NAME_HIDE_U = 30;       // a rival's name tag hides this close to you
export const HINT_MS = 2000;         // the HOLD boxes stay this long after go
export const HINT_GATE_U = 200;      // ...or until the next gate is this close
export const NOTE_Y = TOP + 11;      // the 1x words (turn now, nets, tuck): in the course already skied, over the skier's head
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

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
  hint: boolean;           // the gesture hint and the HOLD halves are up
  warn: { kind: 'turn' | 'nets'; side: 1 | -1 } | null; // TURN with an arrow / NETS AHEAD with an arrow, towards the side
  tuckNote: boolean;       // LET GO = TUCK = FASTER
  netNote: boolean;        // NETS SLOW YOU (the first time)
  finalGates: boolean;     // FINAL GATES (2 s)
  par: boolean;            // the par pace is shown (the strip's PAR and the rail marker)
  parGhost: boolean;       // ...and the par skier skis: only when you are alone in the round
  readyMs: number;         // wall ms since the countdown began (0 from go): the two prompt lines take turns, the drift demo loops
  parText: string;
}

const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;

// ---------------------------------------------------------------- small pieces
function triangleDown(c: C, cx: number, y: number, colour: string): void {
  rect(c, cx - 2, y, 5, 1, colour);
  rect(c, cx - 1, y + 1, 3, 1, colour);
  rect(c, cx, y + 2, 1, 1, colour);
}
function triangleSide(c: C, x: number, y: number, dir: 1 | -1, colour: string, size = 2): void {
  for (let i = 0; i <= size; i++) rect(c, dir === 1 ? x + i : x - i, y - (size - i), 1, 1 + 2 * (size - i), colour);
}
function triangleUpDown(c: C, cx: number, y: number, up: boolean, colour: string): void {
  if (up) {
    rect(c, cx, y, 1, 1, colour);
    rect(c, cx - 1, y + 1, 3, 1, colour);
    rect(c, cx - 2, y + 2, 5, 1, colour);
  } else triangleDown(c, cx, y, colour);
}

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

// A 1x line on a panel with a pixel arrow beside it (the font has only a right arrow): dir 1 points right, -1 left.
function arrowNote(c: C, cx: number, top: number, str: string, colour: string, dir: 1 | -1): void {
  const w = textWidth(str) + 6 + 10;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 11);
  const tx = dir === 1 ? x + 3 : x + 13;
  text(c, str, tx, top + 2, { colour });
  triangleSide(c, dir === 1 ? x + w - 7 : x + 7, top + 5, dir, colour, 2);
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

// A gate at px row y between poles at xl and xr: two poles, red or blue by gate number, the gap shaded.
export function drawGate(c: C, g: Gate, xl: number, xr: number, y: number, state: GateState, clock: number, big = true): void {
  const pole = g.n % 2 === 1 ? PAL.bad : PAL.blue;
  const dark = g.n % 2 === 1 ? '#9c2f33' : '#2f5db0';
  const h = big ? 12 : 8;
  const flag = g.n % 2 === 1 ? PAL.white : PAL.yellow;
  const gapCol = state === 'missed' ? PAL.bad : state === 'passed' ? PAL.good : state === 'next' ? PAL.yellow : PAL.waterD;
  if (xr - xl > 6) {
    const w = xr - xl - 4;
    rect(c, xl + 3, y - 2, w, 5, PAL.ink);
    if (state === 'next' || state === 'missed') rect(c, xl + 3, y - 1, w, 3, gapCol);
    else dither(c, xl + 3, y - 1, w, 3, PAL.snow, gapCol);
  }
  for (const [px, flagDir] of [[xl, 1], [xr, -1]] as const) {
    rect(c, px - 2, y - h - 1, 5, h + 3, PAL.ink);
    rect(c, px - 1, y - h, 3, h + 1, state === 'passed' ? dark : pole);
    rect(c, px + (flagDir === 1 ? 2 : -4), y - h, 2, 4, PAL.ink);
    rect(c, px + (flagDir === 1 ? 2 : -3), y - h + 1, 1, 2, flag);
  }
  if (state === 'next' && Math.floor(clock / 250) % 2 === 0) {
    // the glow: a yellow frame round the gate
    rect(c, xl - 4, y - h - 3, xr - xl + 8, 1, PAL.yellow);
    rect(c, xl - 4, y + 4, xr - xl + 8, 1, PAL.yellow);
    rect(c, xl - 4, y - h - 3, 1, h + 8, PAL.yellow);
    rect(c, xr + 4, y - h - 3, 1, h + 8, PAL.yellow);
  }
}

function gateState(s: SkiState, g: Gate): GateState {
  if (g.n - 1 < s.next) return s.missedGates.includes(g.n) ? 'missed' : 'passed';
  return g.n - 1 === s.next ? 'next' : 'future';
}

function gateXs(g: Gate): [number, number] {
  return [xPx(g.cx - g.gap / 2), xPx(g.cx + g.gap / 2)];
}

function drawGates(c: C, s: SkiState, me: number, clock: number, now: number): void {
  for (let i = s.gates.length - 1; i >= 0; i--) {
    const g = s.gates[i]!;
    const y = yPx(g.d, me);
    if (y < TOP - 4 || y > PX_H + 12) continue;
    const [xl, xr] = gateXs(g);
    const st = gateState(s, g);
    drawGate(c, g, xl, xr, y, st, clock);
    const fl = s.flashes.find((f) => f.gate === g.n && now - f.at >= 0 && now - f.at < FLASH_MS);
    if (fl && xr - xl > 6) {
      // the verdict, flashed in the gap for 0.4 s: green made, red missed
      rect(c, xl + 3, y - 3, xr - xl - 4, 7, PAL.ink);
      rect(c, xl + 4, y - 2, xr - xl - 6, 5, fl.ok ? PAL.good : PAL.bad);
    }
    if (st === 'missed') {
      // the penalty stays on the gate that cost it
      const w = textWidth('+2s') + 4;
      rect(c, Math.round((xl + xr) / 2 - w / 2), y + 3, w, 9, PAL.bad);
      text(c, '+2s', Math.round((xl + xr) / 2 - w / 2) + 2, y + 4, { colour: PAL.white });
    }
    if (st === 'next') {
      triangleDown(c, Math.round((xl + xr) / 2), y - 20, PAL.yellow);
      // the rule, on the gate itself (T6): gone when the skier is within 40 u of it
      if (Math.abs(g.d - me) >= TAG_HIDE_U) {
        const wTag = textWidth('MISS +2s') + 4;
        const room = PX_W - 12;
        if (xr + 9 + wTag <= room) tag(c, xr + 9, y - 10, 'MISS +2s', PAL.orange);
        else tag(c, xl - 9 - wTag, y - 10, 'MISS +2s', PAL.orange);
      }
    }
  }
}

function drawStartAndFinish(c: C, me: number, ready: boolean): void {
  // the start gate: a bar across the slope at d = 0 with the two posts
  const ys = yPx(0, me);
  if (ys > TOP - 12 && ys < PX_H) {
    rect(c, NET_L * PX_PER_X + 2, ys - 1, (NET_R - NET_L) * PX_PER_X - 4, 2, PAL.steel);
    for (const px of [xPx(NET_L) + 4, xPx(NET_R) - 7]) {
      rect(c, px, ys - 14, 3, 15, PAL.ink);
      rect(c, px + 1, ys - 13, 1, 13, PAL.yellow);
    }
    rect(c, xPx(NET_L) + 4, ys - 14, xPx(NET_R) - xPx(NET_L) - 7, 5, PAL.ink);
    text(c, 'START', 90, ys - 13, { align: 'center', colour: PAL.yellow });
  }
  void ready;
  const yf = yPx(FINISH_D, me);
  if (yf > TOP - 6 && yf < PX_H + 6) {
    for (let x = xPx(NET_L); x < xPx(NET_R); x += 3) {
      for (let k = 0; k < 2; k++) rect(c, x, yf + k * 2, 3, 2, ((x - xPx(NET_L)) / 3 + k) % 2 === 0 ? PAL.ink : PAL.white);
    }
    tag(c, 90 - Math.floor((textWidth('FINISH') + 4) / 2), yf - 12, 'FINISH', PAL.yellow);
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
  drawCharacter(c, x, SKIER_Y, { character: v.me.character as never, colour: v.me.colour, anim, t: at, view: 'side', facing: demo ? (demo.side > 0 ? 'right' : 'left') : s.facing });
}

// A rival's name tag (above its head) must never sit on your skier: hidden when it would touch your figure, or the rival
// is within NAME_HIDE_U of you down the course.
// The rival name tags drawn this frame (cleared by drawPhone): two rivals on one spot show one tag.
const tagsDrawn: Array<{ x: number; y: number; w: number; h: number }> = [];
function tagOnMe(x: number, y: number, myXu: number): boolean {
  const t = { x: x - 24, y: y - 41, w: 48, h: 11 };
  const hit = (o: { x: number; y: number; w: number; h: number }): boolean => t.x < o.x + o.w && t.x + t.w > o.x && t.y < o.y + o.h && t.y + t.h > o.y;
  if (hit(skierBox(myXu)) || Math.abs((y - SKIER_Y) / PX_PER_D) < NAME_HIDE_U) return true;
  if (tagsDrawn.some(hit)) return true; // rivals sharing a spot: one tag
  tagsDrawn.push(t);
  return false;
}

function drawRival(c: C, r: RivalView, me: number, near: boolean, ghostClock: number, myXu: number): void {
  const x = xPx(r.x);
  const y = yPx(r.d, me);
  const ramp = teamRamp(r.player.colour);
  if (r.kind === 'figure') {
    const pv = poseView(r.code);
    shadow(c, x, y + 1, 18);
    drawCharacter(c, x, y, {
      character: r.player.character as never, colour: r.player.colour, anim: pv.anim,
      t: pv.anim === 'skiPushOff' || pv.anim === 'fall' || pv.anim === 'cheer' ? ghostClock % 900 : ghostClock, view: 'side', facing: pv.facing, ghost: true,
    });
    if (near && !tagOnMe(x, y, myXu)) nameTag(c, x, y - 41, r.player.name.toUpperCase().slice(0, 6), r.player.colour);
  } else if (r.kind === 'marker' || r.kind === 'mark') {
    marker(c, x, y, r.player.colour);
    text(c, initial(r.player), x + 4, y - 3, { colour: ramp.dark, shadow: false });
  }
}

// An edge marker: the rival's initial and how far (in seconds) ahead or behind on the course, at the top or bottom.
function drawEdges(c: C, rivals: RivalView[]): void {
  for (const edge of ['top', 'bottom'] as const) {
    const list = rivals.filter((r) => r.kind === 'edge' && (edge === 'top') === (r.gapMs < 0)).sort((a, b) => a.x - b.x);
    let nextX = 12;
    for (const r of list) {
      const stand = r.standMs === null ? '--' : `${r.standMs >= 0 ? '+' : '-'}${(Math.abs(r.standMs) / 1000).toFixed(1)}`;
      const full = `${r.player.name.toUpperCase().slice(0, 3)} ${stand}`;
      const wide = textWidth(full) + 14;
      const cx = clamp(xPx(r.x), 14, PX_W - 18);
      const y = edge === 'top' ? TOP + 2 : PX_H - 13;
      const showFull = nextX + wide <= 168;
      const label = showFull ? full : initial(r.player);
      const w = textWidth(label) + 14;
      const x = clamp(Math.round(cx - w / 2), Math.max(nextX, 12), 168 - w);
      if (x < nextX || x + w > 170) continue;
      panel(c, x, y, w, 11);
      triangleUpDown(c, x + 5, y + 3, edge === 'top', teamRamp(r.player.colour).light);
      text(c, label, x + 10, y + 2, { colour: teamRamp(r.player.colour).light });
      nextX = x + w + 2;
    }
  }
}

// The progress rail down the right edge, over the nets: every skier as a dot, you biggest.
function drawRail(c: C, v: PhoneView): void {
  const x0 = 172;
  const top = TOP + 12;
  const bot = PX_H - 16;
  rect(c, x0 + 2, top, 1, bot - top, PAL.slate);
  tag(c, x0 - 4, TOP + 1, 'GO', PAL.mist);
  tag(c, x0 - 10, PX_H - 12, 'END', PAL.yellow);
  const at = (d: number): number => Math.round(top + (bot - top) * clamp(d / FINISH_D, 0, 1));
  if (v.par) {
    rect(c, x0, at(parD(v.t)) - 1, 5, 3, PAL.ink);
    rect(c, x0 + 1, at(parD(v.t)), 3, 1, PAL.silver);
  }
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

function drawLabels(c: C, s: SkiState, now: number, rivals: RivalView[], finalUp: boolean): LabelBox[] {
  const ghosts = rivals.filter((r) => r.kind === 'figure').map((r) => ({ x: xPx(r.x) - 14, y: yPx(r.d, s.d) - 31, w: 28, h: 33 }));
  const boxes = labelBoxes(s, now, xPx(s.x), ghosts, finalUp);
  for (const b of boxes) {
    if (b.small) note(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
    else callout(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
  }
  return boxes;
}

const fmt = (ms: number): string => (ms / 1000).toFixed(2);

// The kit's strip, with `=1ST` when you share the lead (the kit says `1ST  TIED DAD`; everyone must not read `1ST`).
export function stripPartsFor(rows: RivalRow[], meId: string, w: number, parText: string) {
  const maxChars = Math.floor((w - 4 + 1) / CELL_W) - 1;
  const parts = rivalStripParts(rows, meId, { direction: 'lower-wins', par: PAR_MS, parText, gapText: (d) => `${(d / 1000).toFixed(2)}s`, maxChars }).map((p) => ({ ...p }));
  if (parts[0]?.kind === 'place' && parts[0].text === '1ST' && parts.some((p) => p.text === '  TIED ')) parts[0]!.text = '=1ST';
  return parts;
}

function drawStrip(c: C, x: number, y: number, rows: RivalRow[], meId: string, w: number, parText: string): void {
  const parts = stripPartsFor(rows, meId, w, parText);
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
  text(c, 'SLALOM', 4, 2, { colour: PAL.mist });
  const shown = s.crossed ? s.finishedAt : v.t;
  const clock = fmt(v.phase === 'ready' ? 0 : s.finished ? (s.crossed ? s.score! - s.missed * MISS_MS : s.finishedAt) : shown);
  if (v.phase !== 'ready') { // not in the countdown: the big digit sits over it
    text(c, clock, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
    text(c, 'TIME', 176 - textWidth(clock) - 4, 2, { align: 'right', colour: PAL.mist });
  }
  drawStrip(c, 4, 10, v.rows, v.me.id, 172, v.parText);
  const gate = `GATE ${Math.min(GATES, s.next + (s.next < GATES ? 1 : 0))}/${GATES}`;
  text(c, gate, 4, 23, { colour: PAL.white });
  const missed = s.missed === 0 ? 'MISSED 0' : `MISSED ${s.missed} = +${s.missed * 2}s`;
  text(c, missed, 176, 23, { align: 'right', colour: s.missed === 0 ? PAL.mist : PAL.bad });
}

// The two halves of the touch area, until the first turn: a dotted line down the middle and an arrow on each side (the
// hint's own zones, lower down, carry the word HOLD).
function drawHalves(c: C, clock: number, s: SkiState): void {
  // never over a gate: each tag takes the first row that no gate on the slope crosses
  const rows = [160, 184, 208, 136];
  for (const side of [-1, 1] as const) {
    const cx = side < 0 ? 28 : 152;
    const free = (yy: number): boolean => s.gates.every((g) => {
      const gy = yPx(g.d, s.d);
      const [xl, xr] = gateXs(g);
      return !(cx - 22 < xr + 56 && cx + 22 > xl - 52 && yy < gy + 14 && yy + 15 > gy - 16); // the gate and its MISS +2s tag beside it
    });
    const y = rows.find(free);
    if (y === undefined) continue; // nowhere clear of the gates: no tag rather than one over a gate
    panel(c, cx - 22, y, 44, 15, { raised: true });
    text(c, side < 0 ? 'LEFT' : 'RIGHT', cx + (side < 0 ? 4 : -4), y + 4, { align: 'center', colour: PAL.white });
    const wob = Math.floor(clock / 300) % 2;
    triangleSide(c, side < 0 ? cx - 15 - wob : cx + 15 + wob, y + 7, side < 0 ? -1 : 1, PAL.yellow, 3);
  }
  for (let y = 132; y < 244; y += 6) rect(c, 89, y, 2, 3, PAL.silver);
}

// ---------------------------------------------------------------- the whole phone screen
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const me = s.d;
  const playing = v.phase === 'playing';
  tagsDrawn.length = 0;
  drawSnow(c, me, TOP, PX_H);
  drawNets(c, me, TOP, PX_H);
  drawStartAndFinish(c, me, v.phase === 'ready');

  // rivals' tracks, behind everything that stands on the snow
  for (const r of v.rivals) if (r.kind === 'figure' || r.kind === 'marker') drawTrail(c, r.trail, me, teamRamp(r.player.colour).mid);

  const now = v.phase === 'over' ? s.t + v.overMs : v.t;
  drawGates(c, s, me, v.clock, now);

  // par and rivals, the lowest on the screen last; then your own tracks and your skier over all of them
  const figs: Array<{ y: number; draw: () => void }> = [];
  if (v.parGhost) {
    const pd = parD(v.phase === 'ready' ? 0 : v.t);
    const px = parX(s.gates, pd);
    const y = yPx(pd, me);
    if (y > TOP - 30 && y < PX_H + 4) {
      figs.push({
        y,
        draw: () => {
          const pv = poseView(parCode(s.gates, v.phase === 'ready' ? 0 : v.t));
          shadow(c, xPx(px), y + 1, 18);
          drawCharacter(c, xPx(px), y, { character: 'npc', colour: PAL.charcoal, anim: pv.anim, t: v.clock, view: 'side', facing: pv.facing, ghost: true });
          text(c, 'PAR', xPx(px) + 9, y - 30, { colour: PAL.mist, shadow: true });
        },
      });
    }
  }
  const nearest = [...v.rivals].filter((r) => r.kind === 'figure').sort((a, b) => a.pace - b.pace).slice(0, 3);
  for (const r of v.rivals) {
    if (r.kind === 'edge') continue;
    figs.push({ y: yPx(r.d, me), draw: () => drawRival(c, r, me, nearest.includes(r), v.clock, s.x) });
  }
  figs.sort((a, b) => a.y - b.y);
  for (const f of figs) f.draw();
  drawTrail(c, s.trail, me, PAL.mist, { x: s.x, d: s.d });
  drawMe(c, v);
  drawEdges(c, v.rivals);
  drawRail(c, v);
  drawHud(c, v);

  // teaching and warnings
  if (v.hint) {
    drawHalves(c, v.clock, s);
    drawGestureHint(c, 'hold-sides', 90, 262, v.clock, 'HOLD A SIDE TO TURN');
  }
  // One line of 1x words at a time, over the skier's head (course already skied): never over the gates ahead or the HUD
  if (v.phase === 'ready') {
    note(c, 90, NOTE_Y, Math.floor(v.readyMs / 2000) % 2 === 0 ? 'TURN AS YOU PASS A GATE' : 'LET GO: YOU STILL DRIFT', PAL.yellow);
  } else if (playing && v.finalGates) callout(c, 90, TOP + 3, 'FINAL GATES', PAL.yellow);
  else if (playing && v.netNote) note(c, 90, NOTE_Y, 'NETS SLOW YOU', PAL.bad);
  else if (playing && v.warn && v.warn.kind === 'nets') {
    const w = textWidth('NETS AHEAD') + 16;
    arrowNote(c, v.warn.side < 0 ? 12 + w / 2 : 166 - w / 2, NOTE_Y, 'NETS AHEAD', PAL.bad, v.warn.side);
  } else if (playing && v.tuckNote) note(c, 90, NOTE_Y, 'LET GO = TUCK = FASTER', PAL.yellow);
  // TURN: beside the skier, on the side of the turn, with the arrow pointing that way
  if (playing && v.warn && v.warn.kind === 'turn') {
    const w = textWidth('TURN') + 16;
    const cx = xPx(s.x) + v.warn.side * (16 + w / 2);
    arrowNote(c, cx, SKIER_Y - 22, 'TURN', PAL.yellow, v.warn.side);
  }
  const boxes = playing || v.phase === 'over' ? drawLabels(c, s, now, v.rivals, v.finalGates) : [];
  void boxes;

  // The end card: in the empty snow below the line, once the last label has had its second.
  if (s.finished && s.score !== null) {
    const since = now - s.finishedAt;
    if (since >= LAST_LABEL_MS) {
      if (s.score >= DNF_BASE) {
        callout(c, 90, 190, 'DID NOT FINISH', PAL.bad);
        note(c, 90, 216, `${Math.round((FINISH_D - s.d) / 10) * 10} u TO GO`, PAL.white);
      } else {
        callout(c, 90, 190, `${(s.score / 1000).toFixed(2)}s`, PAL.yellow, 3);
        if (s.missed > 0) note(c, 90, 220, `INCLUDES ${s.missed} MISSED = +${s.missed * 2}s`, PAL.bad);
      }
    }
  }
  void circle;
}

export { PX_H };
export { FINAL_GATE };
