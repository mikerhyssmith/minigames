// Archery drawing: the target face (shared by the phone and the stage at different scales), the phone's HUD, wind,
// sight, prompts, labels and shooting line, and the stage's world. Everything is in whole art pixels from the pixel
// kit's palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// Layout of the phone (px, 180 x 320): HUD and rival strip y 0..30; a band with the arrow count, the wind and the
// flag y 30..64; the face y 65..185 (centre 90, 125, 1 px = 2 u); the pace note and the prompt under it; the
// shooting line y 270..304 with your archer and, beside you, the rivals.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, bar, circle, dither, drawCharacter, drawGestureHint, line, panel, rect, shadow, tag, teamRamp, text, textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  ARROWS, FLIGHT_MS, FULL_DRAW_MS, PAR_RING_R, PAR_SCORE, SHOT_MS, SWAY_BASE, X_R, SWAY_CALM_MS, SWAY_MAX, WIND_PUSH,
  arrowAt, deadline, impactOf, ringRadius, scoreOf, sightAt, startOf, swayAmplitude, windOf, windowStart,
  type ArcherAnim, type ArcheryState, type LandedArrow, type Label, type Round,
} from './logic';

type C = CanvasRenderingContext2D;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// ---------------------------------------------------------------- the face
export interface Xf {
  cx: number;
  cy: number;
  k: number;   // px per u
}
export const PHONE_XF: Xf = { cx: 90, cy: 125, k: 0.5 };
export const PHONE_FACE_TOP = 65;
export const PHONE_FACE_BOTTOM = 185;
const FX = (xf: Xf, u: number): number => Math.round(xf.cx + u * xf.k);
const FY = (xf: Xf, u: number): number => Math.round(xf.cy + u * xf.k);
const RR = (xf: Xf, u: number): number => Math.round(u * xf.k);

// The standard colours, outside in: white (1, 2), black (3, 4), blue (5, 6), red (7, 8), gold (9, 10), and the X.
const RINGS: Array<[number, string]> = [
  [ringRadius(1), PAL.snow], [ringRadius(3), PAL.charcoal], [ringRadius(5), PAL.blue], [ringRadius(7), PAL.bad],
  [ringRadius(9), PAL.yellow], [X_R, PAL.gold],
];

function dottedRing(c: C, cx: number, cy: number, r: number, colour: string): void {
  const n = Math.max(12, Math.round(2 * Math.PI * r));
  for (let i = 0; i < n; i++) {
    if (i % 3 !== 0) continue;
    const a = (i / n) * Math.PI * 2;
    rect(c, Math.round(cx + Math.sin(a) * r), Math.round(cy - Math.cos(a) * r), 1, 1, colour);
  }
}

// The face with its rim and, optionally, the dotted pace ring on the border of blue and red.
export function drawFace(c: C, xf: Xf, pace: boolean): void {
  const cx = xf.cx;
  const cy = xf.cy;
  circle(c, cx, cy, RR(xf, ringRadius(1)) + 1, PAL.ink);
  for (const [r, colour] of RINGS) circle(c, cx, cy, Math.max(2, RR(xf, r)), colour);
  if (pace) dottedRing(c, cx, cy, RR(xf, PAR_RING_R), PAL.snow);
}

// ---------------------------------------------------------------- marks
// An arrow in the face: a block in the shooter's colour with an ink outline. Yours is bigger (7 x 7 with the
// outline); a rival's is 5 x 5, and from an earlier arrow it is checkered.
function mark(c: C, x: number, y: number, colour: string, kind: 'mine' | 'mineOld' | 'rival' | 'rivalOld', hot = false): void {
  const ramp = teamRamp(colour);
  if (kind === 'mine') {
    rect(c, x - 3, y - 3, 7, 7, PAL.ink);
    rect(c, x - 2, y - 2, 5, 5, hot ? ramp.light : ramp.mid);
    rect(c, x - 2, y - 2, 5, 1, ramp.light);
    return;
  }
  if (kind === 'rivalOld') {
    // an earlier arrow of someone else: a checkered 3 x 3 with no outline, so this arrow's marks read first
    for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) rect(c, x + dx, y + dy, 1, 1, ramp.mid);
    return;
  }
  if (kind === 'mineOld') {
    rect(c, x - 2, y - 2, 5, 5, PAL.ink);
    rect(c, x - 1, y - 1, 3, 3, ramp.mid);
    return;
  }
  // a rival's arrow of this end: 4 x 4 in their colour with an ink outline (6 x 6 overall)
  rect(c, x - 3, y - 3, 6, 6, PAL.ink);
  rect(c, x - 2, y - 2, 4, 4, ramp.mid);
}

const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

// ---------------------------------------------------------------- scenery
// The last two arrows are shot at dusk: the sky darkens as the wind rises (P3).
function drawScene(c: C, late: boolean): void {
  const sky = late ? PAL.night : PAL.indigo;
  rect(c, 0, 30, PX_W, 170, sky);
  dither(c, 0, 30, PX_W, 4, PAL.night, sky);
  if (late) {
    // a darker step for the last two arrows: dusk, with the strong wind
    rect(c, 0, 30, PX_W, 12, PAL.ink);
    dither(c, 0, 42, PX_W, 6, PAL.ink, sky);
  }
  rect(c, 0, 200, PX_W, 120, PAL.grassD);
  dither(c, 0, 200, PX_W, 4, sky, PAL.grassD);
  for (let y = 214; y < 300; y += 22) rect(c, 0, y, PX_W, 8, PAL.grass);
  rect(c, 0, 303, PX_W, 2, PAL.snow); // the shooting line
  rect(c, 0, 305, PX_W, 15, PAL.grassD);
}

function drawStand(c: C): void {
  const legTop = PHONE_FACE_BOTTOM - 20;
  rect(c, 43, legTop, 3, 200 - legTop, PAL.woodD);
  rect(c, 134, legTop, 3, 200 - legTop, PAL.woodD);
  rect(c, 43, legTop, 1, 200 - legTop, PAL.wood);
  rect(c, 134, legTop, 1, 200 - legTop, PAL.wood);
}

// ---------------------------------------------------------------- the wind
const WIND_X = 164;

function windArrow(c: C, x: number, y: number, dir: 1 | -1, colour: string): void {
  // 7 px wide, 5 tall, pointing the way the wind blows
  const tip = dir > 0 ? x + 6 : x;
  const tail = dir > 0 ? x : x + 6;
  rect(c, Math.min(tip, tail), y + 2, 7, 1, colour);
  rect(c, tip - dir * 1, y + 1, 1, 3, colour);
  rect(c, tip - dir * 2, y, 1, 5, colour);
}

function drawWindPanel(c: C, wind: number): void {
  const word = wind === 0 ? 'CALM' : `${Math.abs(wind)}`;
  const strong = Math.abs(wind) >= 4;
  const w = 6 * 5 + textWidth(word) + (wind === 0 ? 0 : 10) + 8 + (strong ? 6 * 7 : 0);
  panel(c, 4, 43, w, 13);
  text(c, 'WIND', 8, 46, { colour: PAL.mist });
  text(c, word, 8 + 30, 46, { colour: wind === 0 ? PAL.good : strong ? PAL.orange : PAL.yellow });
  if (wind !== 0) windArrow(c, 8 + 30 + textWidth(word) + 4, 47, wind > 0 ? 1 : -1, strong ? PAL.orange : PAL.yellow);
  if (strong) text(c, 'STRONG', 8 + 30 + textWidth(word) + 18, 46, { colour: PAL.orange });
}

// The flag on its pole beside the face: the cloth points with the wind, longer when it is stronger.
function drawFlag(c: C, wind: number, t: number): void {
  rect(c, WIND_X, 36, 2, 164, PAL.silver);
  rect(c, WIND_X - 1, 196, 4, 4, PAL.steel);
  rect(c, WIND_X, 34, 2, 2, PAL.snow);
  const s = Math.abs(wind);
  if (s === 0) {
    rect(c, WIND_X + 2, 38, 5, 9, PAL.orange);
    rect(c, WIND_X + 2, 38, 5, 2, PAL.snow);
    return;
  }
  const dir = wind > 0 ? 1 : -1;
  const len = Math.min(15, 5 + 2 * s);
  for (let i = 0; i < len; i++) {
    const flutter = s >= 4 ? 0 : Math.floor(t / 140 + i / 3) % 2; // the cloth snaps straight in a strong wind
    const h = Math.max(3, 8 - Math.floor((i * 4) / len));
    const x = dir > 0 ? WIND_X + 2 + i : WIND_X - 1 - i;
    rect(c, x, 37 + flutter, 1, h, i % 6 < 3 ? PAL.orange : PAL.snow);
  }
}

// ---------------------------------------------------------------- labels (T5)
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;
const LABEL_MS = 1600;

// A word at 2x on a solid panel, centred on cx, top at `top`.
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2, pad = 4): void {
  const w = textWidth(str, scale) + pad * 2;
  const h = 7 * scale + 7;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + pad, top + 3, { scale, colour });
}

// Beside the face on the side the arrow landed, level with it, never over it. A word too wide for the margin (MISS,
// TIME) goes in the band above the face.
function drawLabel(c: C, l: Label, now: number): void {
  const age = now - l.at;
  if (age < 0 || age > LABEL_MS) return;
  if (age > LABEL_MS - 300 && Math.floor(age / 100) % 2 === 0) return;
  const colour = TONE[l.tone];
  if (l.x === null || l.y === null || l.text.length > 2) {
    callout(c, 104, 38, l.text, colour);
    return;
  }
  const w = textWidth(l.text, 2) + 6;
  const top = clamp(FY(PHONE_XF, l.y) - 7, 68, 170);
  const x = l.x >= 0 ? 180 - w - 1 : 1;
  panel(c, x, top, w, 21, { raised: true });
  text(c, l.text, x + 3, top + 3, { scale: 2, colour });
}

// ---------------------------------------------------------------- the start point
// Before the press: a pulsing ring where the sight will come up and a dotted line towards the gold.
function drawStartGuide(c: C, xf: Xf, st: { x: number; y: number }, t: number): void {
  const sx = FX(xf, st.x);
  const sy = FY(xf, st.y);
  const gx = xf.cx;
  const gy = xf.cy;
  const d = Math.hypot(gx - sx, gy - sy) || 1;
  for (let r = 8; r < d - 4; r += 6) {
    const dx = Math.round(sx + ((gx - sx) * r) / d);
    const dy = Math.round(sy + ((gy - sy) * r) / d);
    rect(c, dx, dy, 3, 3, PAL.ink);
    rect(c, dx, dy, 2, 2, PAL.white);
  }
  const pulse = Math.floor(t / 300) % 2;
  circle(c, sx, sy, 6 + pulse, PAL.ink, false);
  circle(c, sx, sy, 5 + pulse, PAL.white, false);
  circle(c, sx, sy, 4 + pulse, PAL.ink, false);
  const w = textWidth('START') + 4;
  const tx = clamp(sx - Math.round(w / 2), 1, PX_W - w - 1);
  const ty = sy + 10 > 180 ? sy - 19 : sy + 9;
  tag(c, tx, ty, 'START', PAL.white);
}

// ---------------------------------------------------------------- rivals' newest arrows
interface RivalNote { x: number; y: number; landAt: number; age: number; ring: number; player: MinigamePlayer }
const NOTE_MS = 1500;

// The newest arrow of each rival gets its initial beside it; for 1.5 s after it lands, a tag with the ring ("M 9").
// Where two would overlap only the later one is drawn.
function drawNotes(c: C, notes: RivalNote[], own: Array<{ x: number; y: number }>): void {
  type Box = { x: number; y: number; w: number; h: number; n: RivalNote; label: string | null };
  const boxes: Box[] = [];
  for (const n of notes.slice().sort((a, b) => a.landAt - b.landAt)) {
    const showTag = n.age >= 0 && n.age < NOTE_MS;
    const label = showTag ? `${initial(n.player)} ${n.ring > 0 ? n.ring : 'MISS'}` : null;
    const w = label ? textWidth(label) + 4 : 5;
    const h = label ? 9 : 7;
    const dir = n.x > 120 ? -1 : 1;
    // over one of your marks: the initial steps 6 px further to the side
    const onMine = own.some((o) => Math.abs(o.x - n.x) <= 6 && Math.abs(o.y - n.y) <= 6);
    const x = (dir < 0 ? n.x - 5 - w : n.x + 5) + (onMine ? dir * 6 : 0);
    boxes.push({ x, y: n.y - Math.floor(h / 2), w, h, n, label });
  }
  boxes.forEach((b, i) => {
    for (let j = i + 1; j < boxes.length; j++) {
      const o = boxes[j]!;
      if (b.x < o.x + o.w + 1 && o.x < b.x + b.w + 1 && b.y < o.y + o.h + 1 && o.y < b.y + b.h + 1) return;
    }
    if (b.label) tag(c, b.x, b.y, b.label, teamRamp(b.n.player.colour).mid);
    else text(c, initial(b.n.player), b.x, b.y, { colour: teamRamp(b.n.player.colour).light, shadow: true });
  });
}

// ---------------------------------------------------------------- the sight
function drawSight(c: C, x: number, y: number, full: boolean, t: number): void {
  const col = full ? PAL.white : Math.floor(t / 200) % 2 === 0 ? PAL.white : PAL.yellow;
  circle(c, x, y, 4, PAL.ink, false);
  circle(c, x, y, 2, PAL.ink, false);
  circle(c, x, y, 3, col, false);
  rect(c, x, y, 1, 1, col);
}

// Where the arrow would land if let go now, in px on a face (the sight is the sway; the wind's drift and, before full
// draw, the weak arrow's drop are in the impact the rules compute).
export function driftTip(round: Round, k: number, heldMs: number, offset: { x: number; y: number }, xf: Xf): { x: number; y: number } {
  const imp = impactOf(round, k, heldMs, offset);
  return { x: FX(xf, imp.x), y: FY(xf, imp.y) };
}

// The yellow line: from the middle of the sight to the exact point the arrow would land, with a 3 px tick there (T6).
function drawDrift(c: C, sx: number, sy: number, tip: { x: number; y: number }): void {
  const dx = tip.x - sx;
  const dy = tip.y - sy;
  if (dx === 0 && dy === 0) return;
  line(c, sx, sy + 1, tip.x, tip.y + 1, PAL.ink);
  line(c, sx, sy - 1, tip.x, tip.y - 1, PAL.ink);
  line(c, sx, sy, tip.x, tip.y, PAL.yellow);
  const len = Math.hypot(dx, dy);
  const nx = Math.round(-dy / len);
  const ny = Math.round(dx / len);
  rect(c, tip.x - nx * 2 - 0, tip.y - ny * 2, 1, 1, PAL.ink);
  for (let i = -1; i <= 1; i++) rect(c, tip.x + nx * i, tip.y + ny * i, 1, 1, PAL.yellow);
}

// ---------------------------------------------------------------- the shooting line
const ME_X = 28;
const FEET_Y = 300;
const BOW_X = ME_X + 13;
const BOW_Y = FEET_Y - 19;

export interface RivalFigure {
  player: MinigamePlayer;
  anim: ArcherAnim;
  t: number;
  asFigure: boolean;     // drawn as a dithered archer (at most six); the rest are markers
}

export interface RivalMarks {
  player: MinigamePlayer;
  arrows: LandedArrow[]; // those that have landed
}

function drawLine(c: C, rivals: RivalFigure[]): void {
  let fi = 0;
  let mi = 0;
  const nFig = rivals.filter((r) => r.asFigure).length;
  for (const r of rivals) {
    if (r.asFigure) {
      const x = 68 + fi * 15;
      fi++;
      shadow(c, x, FEET_Y + 1, 10);
      drawCharacter(c, x, FEET_Y, {
        character: r.player.character as never, colour: r.player.colour, anim: r.anim, t: r.t, prop: 'bow', ghost: true, size: 'far',
      });
      text(c, initial(r.player), x - 2, FEET_Y - 23, { colour: teamRamp(r.player.colour).light, shadow: true });
    } else {
      marker(c, 68 + nFig * 15 + 3 + mi * 7, FEET_Y - 3, r.player.colour);
      mi++;
    }
  }
}

// ---------------------------------------------------------------- the phone
export interface PhoneView {
  s: ArcheryState;
  t: number;                 // the frame's game time (0 in the ready state)
  now: number;               // game time right now (continuous), for the sight and the archer
  clock: number;             // a clock that runs in the countdown too, for the hand and the figure
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalFigure[];
  marks: RivalMarks[];
  hint: boolean;
}

function myAnim(v: PhoneView): { anim: ArcherAnim; t: number } {
  const { s, now } = v;
  if (v.phase === 'ready') return { anim: 'idle', t: v.clock };
  if (s.draw) {
    const since = now - s.draw.pressT;
    return since < 440 ? { anim: 'bowDraw', t: Math.max(0, since) } : { anim: 'bowHold', t: since - 440 };
  }
  let last: { ring: number; at: number; x: number | null } | null = null;
  for (const sh of s.shots) if (sh && sh.x !== null && (!last || sh.at > last.at)) last = sh;
  if (last) {
    const since = now - last.at;
    if (since < FLIGHT_MS) return { anim: 'bowRelease', t: Math.max(0, since) };
    if (since < FLIGHT_MS + 1400) return { anim: last.ring >= 9 ? 'cheer' : last.ring <= 4 ? 'slump' : 'idle', t: since - FLIGHT_MS };
  }
  return { anim: 'idle', t: v.clock };
}

const TONE_FOR_PIP = (ring: number): string => (ring >= 9 ? PAL.good : ring >= 5 ? PAL.yellow : ring >= 1 ? PAL.orange : PAL.bad);

function drawPips(c: C, s: ArcheryState, t: number): void {
  for (let i = 0; i < ARROWS; i++) {
    const x = 4 + i * 12;
    const y = 22;
    const sh = s.shots[i];
    const current = i === arrowAt(t) && !sh;
    rect(c, x, y, 10, 6, PAL.ink);
    const fill = sh && sh.landed ? TONE_FOR_PIP(sh.ring) : sh ? PAL.white : current ? (Math.floor(t / 400) % 2 === 0 ? PAL.yellow : PAL.white) : PAL.slate;
    rect(c, x + 1, y + 1, 8, 4, fill);
  }
}

// The one-line prompt under the face: what to do now, or what is coming and when. It shows every time it applies.
function promptFor(v: PhoneView): { text: string; colour: string } | null {
  const { s, t } = v;
  if (v.phase === 'ready') return null; // the demonstration and the countdown say it
  if (v.phase === 'over') return null;
  const k = arrowAt(t);
  const left = deadline(k) - t;
  const done = s.shots[k];
  if (!done) {
    const urgent = left < 3000;
    if (s.draw) {
      const held = v.now - s.draw.pressT;
      if (urgent) return { text: `SHOOT NOW ${Math.max(1, Math.ceil(left / 1000))}`, colour: PAL.bad };
      if (held < FULL_DRAW_MS) return { text: 'KEEP HOLDING', colour: PAL.yellow };
      return { text: 'SLIDE TO AIM, LET GO', colour: PAL.good };
    }
    if (v.hint) return null; // the demonstration says it
    return { text: urgent ? `HOLD TO DRAW ${Math.max(1, Math.ceil(left / 1000))}` : 'HOLD TO DRAW', colour: urgent ? PAL.bad : PAL.yellow };
  }
  if (k >= ARROWS - 1) return { text: 'ALL ARROWS SHOT', colour: PAL.mist };
  const wait = Math.max(1, Math.ceil((windowStart(k + 1) - t) / 1000));
  return { text: `${done.x === null ? 'TIME UP. ' : ''}NEXT ARROW IN ${wait}`, colour: done.x === null ? PAL.bad : PAL.mist };
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const k = v.phase === 'ready' ? 0 : arrowAt(v.t);
  const wind = windOf(s.round, k);
  const xf = PHONE_XF;

  drawScene(c, k >= ARROWS - 2);
  drawStand(c);
  drawFace(c, xf, true);
  const sign = 'DOTS = PAR, 7 AN ARROW';
  panel(c, Math.round((PX_W - textWidth(sign) - 8) / 2), 187, textWidth(sign) + 8, 13);
  text(c, sign, 90, 190, { align: 'center', colour: PAL.mist });
  drawFlag(c, wind, v.clock);

  // the arrows in the face: rivals' older, rivals' now, yours older, yours now
  const cur = k;
  for (const r of v.marks) {
    for (const a of r.arrows) if (a.x !== null && a.y !== null && a.arrow - 1 !== cur) mark(c, FX(xf, a.x), FY(xf, a.y), r.player.colour, 'rivalOld');
  }
  const px = (u: number, ax: 'x' | 'y'): number => (ax === 'x' ? FX(xf, u) : FY(xf, u));
  const myShots = s.shots.map((sh, i) => ({ sh, i })).filter((e) => e.sh && e.sh.landed && e.sh.x !== null);
  for (const e of myShots) {
    const sh = e.sh!;
    if (e.i === cur) continue;
    mark(c, clamp(px(sh.x!, 'x'), 3, 176), clamp(px(sh.y!, 'y'), 66, 196), v.me.colour, 'mineOld');
  }
  for (const e of myShots) {
    const sh = e.sh!;
    if (e.i !== cur) continue;
    const age = v.now - sh.landAt;
    mark(c, clamp(px(sh.x!, 'x'), 3, 176), clamp(px(sh.y!, 'y'), 66, 196), v.me.colour, 'mine', age < 1000 && Math.floor(age / 150) % 2 === 0);
  }
  // the newest arrows of the rivals go on top of yours, so they are never hidden
  const notes: RivalNote[] = [];
  for (const r of v.marks) {
    for (const a of r.arrows) {
      if (a.x === null || a.y === null || a.arrow - 1 !== cur) continue;
      const x = FX(xf, a.x);
      const y = FY(xf, a.y);
      mark(c, x, y, r.player.colour, 'rival');
      const age = v.now - a.landAt;
      if (age >= 0 && age < 300) circle(c, x, y, 4 + Math.floor(age / 100), PAL.snow, false);
      notes.push({ x, y, landAt: a.landAt, age, ring: a.ring, player: r.player });
    }
  }
  const own = myShots.map((e) => ({ x: clamp(px(e.sh!.x!, 'x'), 3, 176), y: clamp(px(e.sh!.y!, 'y'), 66, 196) }));
  drawNotes(c, notes, own);
  // your arrow in the air
  for (const sh of s.shots) {
    if (!sh || sh.x === null || sh.y === null || sh.landed) continue;
    const f = clamp((v.now - sh.at) / FLIGHT_MS, 0, 1);
    const tx = clamp(px(sh.x, 'x'), 3, 176);
    const ty = clamp(px(sh.y, 'y'), 66, 196);
    const ax = Math.round(BOW_X + (tx - BOW_X) * f);
    const ay = Math.round(BOW_Y + (ty - BOW_Y) * f);
    const len = Math.hypot(tx - BOW_X, ty - BOW_Y) || 1;
    const dx = (tx - BOW_X) / len;
    const dy = (ty - BOW_Y) / len;
    line(c, ax - dx * 5 + 1, ay - dy * 5 + 1, ax + dx * 3 + 1, ay + dy * 3 + 1, PAL.ink);
    line(c, ax - dx * 5, ay - dy * 5, ax + dx * 3, ay + dy * 3, PAL.snow);
    rect(c, Math.round(ax + dx * 3), Math.round(ay + dy * 3), 1, 1, PAL.yellow);
  }

  // where the sight will come up (before the press), and the sight itself, while drawing
  if ((playing && !s.draw && !s.shots[k] && v.t >= windowStart(k)) || v.phase === 'ready') drawStartGuide(c, xf, startOf(s.round, k), v.clock);
  if (playing && s.draw) {
    const held = v.now - s.draw.pressT;
    const p = sightAt(s.round, s.draw.k, held, s.draw.offset);
    const sx = clamp(FX(xf, p.x), 4, 175);
    const sy = clamp(FY(xf, p.y), 66, 190);
    drawSight(c, sx, sy, held >= FULL_DRAW_MS, v.clock);
    const tip = driftTip(s.round, s.draw.k, held, s.draw.offset, xf);
    drawDrift(c, FX(xf, p.x), FY(xf, p.y), tip);
  }

  // the shooting line
  drawLine(c, v.rivals);
  const me = myAnim(v);
  shadow(c, ME_X, FEET_Y + 1, 18);
  drawCharacter(c, ME_X, FEET_Y, { character: v.me.character as never, colour: v.me.colour, anim: me.anim, t: me.t, prop: 'bow' });
  text(c, 'YOU', ME_X - 8, FEET_Y - 40, { colour: teamRamp(v.me.colour).light, shadow: true });
  if (playing && s.draw) drawDrawMeter(c, v.now - s.draw.pressT);

  // the HUD and the rival strip
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, 'ARCHERY', 4, 2, { colour: PAL.mist });
  const total = String(s.points);
  text(c, total, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, 'PTS', 176 - textWidth(total) - 4, 2, { align: 'right', colour: PAL.mist });
  if (s.lastGain && v.now - s.lastGain.at < 1500 && v.now >= s.lastGain.at) {
    text(c, `+${s.lastGain.value}`, 176 - textWidth(total) - 4 - textWidth('PTS') - 5, 2, { align: 'right', colour: s.lastGain.value > 0 ? PAL.good : PAL.bad, shadow: true });
  }
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', par: PAR_SCORE, parText: String(PAR_SCORE / 1000), w: 172, gapText: (d) => String(Math.max(1, Math.round(d / 1000))),
  });
  drawPips(c, s, v.t);
  if (playing) {
    const left = deadline(k) - v.t;
    const open = !s.shots[k];
    const urgent = open && left < 3000;
    const secs = Math.max(0, Math.ceil(left / 1000));
    text(c, urgent ? `CLOCK ${secs}` : 'CLOCK', 80, 22, { colour: urgent ? PAL.bad : PAL.mist });
    bar(c, 126, 22, 50, 6, open ? clamp(left / SHOT_MS, 0, 1) : 0, urgent ? (Math.floor(v.t / 250) % 2 === 0 ? PAL.bad : PAL.orange) : PAL.good);
  } else {
    text(c, 'CLOCK', 80, 22, { colour: PAL.mist });
    bar(c, 126, 22, 50, 6, 1, PAL.good);
  }

  // the band: which arrow, and the wind in words
  text(c, `ARROW ${Math.min(ARROWS, k + 1)} OF ${ARROWS}`, 4, 33, { colour: PAL.white, shadow: true });
  drawWindPanel(c, wind);

  // teaching and prompts, all beside or below the face (T5). Rows: 187 par sign, 203 prompt, 217 and 231 the
  // teaching panels (left), the hint hand on the right below them.
  if (v.hint) {
    // in the band above the archers: the hand at the right, its caption under it, nothing near the line
    drawGestureHint(c, 'hold-drag-release', 146, 242, v.clock, undefined, 1);
    text(c, 'HOLD, AIM, LET GO', 124, 263, { align: 'center', colour: PAL.yellow, shadow: true });
  }
  const pr = promptFor(v);
  if (pr) {
    const w = textWidth(pr.text) + 8;
    const x = Math.round((PX_W - w) / 2);
    panel(c, x, 203, w, 13);
    text(c, pr.text, x + 4, 206, { colour: pr.colour });
  }
  if (v.phase === 'ready' || (playing && k === 0)) {
    // idle: two lines; while drawing one combined line, so the draw meter below has room
    const one = !!s.draw && playing;
    const m1 = one ? 'GOLD 9-10  X = INNER 10' : 'GOLD 9-10  RED 7-8';
    panel(c, 2, 217, textWidth(m1) + 8, 13);
    text(c, m1, 6, 220, { colour: PAL.yellow });
    if (!one) {
      const m2 = 'X = INNER 10';
      panel(c, 2, 231, textWidth(m2) + 8, 13);
      text(c, m2, 6, 234, { colour: PAL.yellow });
    }
  }
  if (playing && k === 1 && !s.shots[1]) {
    // before the press both lines; while drawing only the key to the yellow line, so the draw meter below has room
    const m1 = 'AIM OFF FOR THE WIND';
    const m2 = 'YELLOW LINE = WIND';
    let y2 = 231;
    if (!s.draw) {
      panel(c, 2, 217, textWidth(m1) + 8, 13, { raised: true });
      text(c, m1, 6, 220, { colour: PAL.yellow });
    } else y2 = 217;
    panel(c, 2, y2, textWidth(m2) + 8, 13);
    text(c, m2, 6, y2 + 3, { colour: PAL.yellow });
  }
  if (playing && k === ARROWS - 1 && v.t - windowStart(ARROWS - 1) < 2000) callout(c, 90, 217, 'LAST ARROW', PAL.yellow);

  if (playing || v.phase === 'over') for (const l of s.labels) drawLabel(c, l, v.now);

  if (v.phase === 'over' && s.shots.every((x) => x && x.landed) && v.overMs > 0) {
    callout(c, 90, 217, `${s.points} PTS`, PAL.yellow, 2);
  }
}

// The draw meter over your archer: filling to full draw, then how steady the arm still is (the sway grows once
// the arm tires, T6).
function drawDrawMeter(c: C, held: number): void {
  const x = 6;
  const y = 250;
  const w = 44;
  let frac: number;
  let word: string;
  let colour: string;
  if (held < FULL_DRAW_MS) {
    frac = held / FULL_DRAW_MS;
    word = 'DRAW';
    colour = PAL.yellow;
  } else if (held < SWAY_CALM_MS) {
    frac = 1;
    // from 2.0 s the arm is about to tire: flash the warning at 2 Hz until TIRING takes over at 2.5 s
    const warn = held >= SWAY_CALM_MS - 500 && Math.floor(held / 250) % 2 === 0;
    word = warn ? 'LET GO SOON' : 'STEADY';
    colour = warn ? PAL.orange : PAL.good;
  } else {
    const amp = swayAmplitude(held);
    frac = clamp(1 - (amp - SWAY_BASE) / (SWAY_MAX - SWAY_BASE), 0, 1);
    word = 'TIRING';
    colour = frac > 0.4 ? PAL.orange : PAL.bad;
  }
  text(c, word, x, y - 9, { colour, shadow: true });
  bar(c, x, y, w, 6, frac, colour);
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 212, h: 166 };
const SX: Xf = { cx: 106, cy: 58, k: 0.46 };
const S_FEET = 153;
const S_POLE = 196;

export interface StageArcher {
  player: MinigamePlayer;
  anim: ArcherAnim;
  t: number;
  arrows: LandedArrow[];       // every arrow of theirs heard of (landed or in the air)
}

export interface StageView {
  t: number;
  round: Round;
  archers: StageArcher[];
}

function stageSlot(i: number, n: number): number {
  return Math.round(((i + 0.5) * STAGE_WORLD.w) / n);
}

export function drawStageWorld(c: C, v: StageView): void {
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  const k = clamp(arrowAt(v.t), 0, ARROWS - 1);
  const wind = windOf(v.round, k);
  rect(c, 0, 0, w, 124, PAL.indigo);
  dither(c, 0, 0, w, 4, PAL.night, PAL.indigo);
  rect(c, 0, 124, w, h - 124, PAL.grassD);
  dither(c, 0, 124, w, 4, PAL.indigo, PAL.grassD);
  rect(c, 0, 138, w, 10, PAL.grass);
  rect(c, 0, 156, w, 2, PAL.snow); // the shooting line
  // the stand
  rect(c, 106 - 40, 92, 3, 32, PAL.woodD);
  rect(c, 106 + 38, 92, 3, 32, PAL.woodD);
  drawFace(c, SX, false);
  // the wind: flag and words
  rect(c, S_POLE, 20, 2, 104, PAL.silver);
  if (wind === 0) rect(c, S_POLE + 2, 22, 4, 8, PAL.orange);
  else {
    const dir = wind > 0 ? 1 : -1;
    const len = Math.min(14, 4 + 2 * Math.abs(wind));
    for (let i = 0; i < len; i++) {
      const flutter = Math.floor(v.t / 140 + i / 3) % 2;
      rect(c, dir > 0 ? S_POLE + 2 + i : S_POLE - 1 - i, 22 + flutter, 1, Math.max(3, 7 - Math.floor((i * 4) / len)), i % 6 < 3 ? PAL.orange : PAL.snow);
    }
  }
  const word = wind === 0 ? 'CALM' : `${Math.abs(wind)}`;
  const pw = 6 * 5 + textWidth(word) + (wind === 0 ? 0 : 10) + 6;
  panel(c, w - pw - 1, 2, pw, 13);
  text(c, 'WIND', w - pw + 3, 5, { colour: PAL.mist });
  text(c, word, w - pw + 3 + 30, 5, { colour: wind === 0 ? PAL.good : PAL.yellow });
  if (wind !== 0) windArrow(c, w - pw + 3 + 30 + textWidth(word) + 4, 6, wind > 0 ? 1 : -1, PAL.yellow);

  const n = Math.max(1, v.archers.length);
  const far = n > 6;
  // arrows in the face: earlier ends dithered and small, the current end bright with initials
  for (const a of v.archers) {
    for (const r of a.arrows) {
      if (r.x === null || r.y === null || r.landAt > v.t || r.arrow - 1 === k) continue;
      mark(c, FX(SX, r.x), FY(SX, r.y), a.player.colour, 'rivalOld');
    }
  }
  const cur: Array<{ x: number; y: number; landAt: number; a: StageArcher }> = [];
  for (const a of v.archers) {
    for (const r of a.arrows) {
      if (r.x === null || r.y === null || r.landAt > v.t || r.arrow - 1 !== k) continue;
      cur.push({ x: FX(SX, r.x), y: FY(SX, r.y), landAt: r.landAt, a });
    }
  }
  // arrows that land within 2 px of each other are nudged apart in 1 px steps around a ring, so six golds read as six
  const taken: Array<{ x: number; y: number }> = [];
  const RING = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  for (const m of cur.slice().sort((p, q) => p.landAt - q.landAt)) {
    const free = (x: number, y: number): boolean => !taken.some((o) => Math.abs(o.x - x) <= 2 && Math.abs(o.y - y) <= 2);
    let best = { x: m.x, y: m.y };
    search: if (!free(m.x, m.y)) {
      for (let r = 1; r <= 5; r++) for (const [dx, dy] of RING) if (free(m.x + dx * r, m.y + dy * r)) { best = { x: m.x + dx * r, y: m.y + dy * r }; break search; }
    }
    m.x = best.x;
    m.y = best.y;
    taken.push(best);
  }
  cur.sort((p, q) => p.landAt - q.landAt);  // the later arrow is drawn over the earlier
  // labels: the leader's arrows and the three most recent to land. Where two labels overlap the leader's wins, then
  // the more recent. Every other arrow is a plain colour mark with an ink outline.
  let leader: StageArcher | null = null;
  let best = -1;
  for (const a of v.archers) {
    const sc = scoreOf(a.arrows.filter((r) => r.landAt <= v.t && r.x !== null));
    if (sc > best) { best = sc; leader = a; }
  }
  const recent = new Set(cur.slice(-3));
  const rank = (m: (typeof cur)[number]): number => (m.a === leader ? 1e9 : 0) + m.landAt;
  const labelled = cur.filter((m) => m.a === leader || recent.has(m)).sort((p, q) => rank(q) - rank(p));
  const shown: typeof cur = [];
  for (const m of labelled) {
    if (!shown.some((o) => Math.abs(o.x - m.x) < 8 && Math.abs(o.y - m.y) < 10)) shown.push(m);
  }
  for (const m of cur) {
    if (shown.includes(m)) continue;
    rect(c, m.x - 2, m.y - 2, 5, 5, PAL.ink);
    rect(c, m.x - 1, m.y - 1, 3, 3, teamRamp(m.a.player.colour).mid);
  }
  for (const m of [...shown].reverse()) {
    rect(c, m.x - 3, m.y - 4, 7, 9, PAL.ink);
    rect(c, m.x - 2, m.y - 3, 5, 7, teamRamp(m.a.player.colour).mid);
    text(c, initial(m.a.player), m.x - 2, m.y - 3, { colour: PAL.ink });
  }
  // the shooting line: every archer, and their arrows in the air
  v.archers.forEach((a, i) => {
    const x = stageSlot(i, n);
    shadow(c, x, S_FEET + 1, far ? 10 : 18);
    drawCharacter(c, x, S_FEET, {
      character: a.player.character as never, colour: a.player.colour, anim: a.anim, t: a.t, prop: 'bow', ...(far ? { size: 'far' as const } : {}),
    });
    const name = far ? initial(a.player) : a.player.name.toUpperCase().slice(0, 5);
    text(c, name, x, S_FEET + 6, { align: 'center', colour: teamRamp(a.player.colour).light, shadow: true });
    const bx = x + (far ? 5 : 11);
    const by = S_FEET - (far ? 10 : 19);
    for (const r of a.arrows) {
      if (r.x === null || r.y === null || v.t < r.at || v.t >= r.landAt) continue;
      const f = clamp((v.t - r.at) / FLIGHT_MS, 0, 1);
      const tx = FX(SX, r.x);
      const ty = FY(SX, r.y);
      const ax = Math.round(bx + (tx - bx) * f);
      const ay = Math.round(by + (ty - by) * f);
      const len = Math.hypot(tx - bx, ty - by) || 1;
      const dx = (tx - bx) / len;
      const dy = (ty - by) / len;
      line(c, ax - dx * 5 + 1, ay - dy * 5 + 1, ax + dx * 3 + 1, ay + dy * 3 + 1, PAL.ink);
      line(c, ax - dx * 5, ay - dy * 5, ax + dx * 3, ay + dy * 3, teamRamp(a.player.colour).light);
    }
  });
}
