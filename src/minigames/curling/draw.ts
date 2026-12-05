// Curling drawing: the sheet (shared by the phone and the stage at different scales), the phone's HUD, aiming
// display, teaching text and delivery cam, and the stage's world. Everything is in whole art pixels from the
// pixel kit's palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// The sheet is drawn through a transform (`Xf`): a logical unit u lands on pixel round(origin + u * k). The phone
// uses 1 px = 2 u (k 0.5); the stage draws the house larger (k 0.75).

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, bar, circle, dither, drawCharacter, drawGestureHint, drawProp, line, panel, rect, shadow, tag, teamRamp, text,
  textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  AIM_LINE, AIM_MS, BACK_Y, BUTTON, BUTTON_R, HACK, HOG_Y, LABEL_SOLID_MS,
  LAST_LABEL_MS, MIN_PULL, PAR_RADIUS, PAR_SCORE, RING_INNER, RING_MID, RING_OUTER, SHEET_L, SHEET_R, STONES, STONE_R,
  SWEEP_EARLY_MS, aimDirection, curlSide, isGuard, isMoving, labelLife, pullLength, pullPower, windowEnd, windowStart,
  type Body, type CurlingState, type Label, type Point, type Round,
} from './logic';

type C = CanvasRenderingContext2D;

// ---------------------------------------------------------------- the transform
export interface Xf {
  ox: number;
  oy: number;
  k: number;
}

export const PHONE_XF: Xf = { ox: 0, oy: 0, k: 0.5 };
const X = (xf: Xf, u: number): number => Math.round(xf.ox + u * xf.k);
const Y = (xf: Xf, u: number): number => Math.round(xf.oy + u * xf.k);
const R = (xf: Xf, u: number): number => Math.round(u * xf.k);
// A stone's width in px on the sheet at this scale (the art team's stone from above comes in any even size).
const stonePx = (xf: Xf): number => Math.max(6, Math.round((STONE_R * 2 * xf.k) / 2) * 2);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// Phone layout (px). The HUD and rival strip sit above the sheet, the delivery cam below it.
export const SHEET_TOP = 30;     // logical y 60
export const SHEET_BOTTOM = 270; // logical y 540
export const CAM_TOP = 274;      // logical y 548
const CAM_H = 46;
const CAM_FEET = 311;
const CAM_X = 58;                // the thrower's feet in the delivery cam

// ---------------------------------------------------------------- the sheet
// The ice, boards, lines and house over the pixel rectangle (x0, y0, x1, y1).
export function drawSheet(c: C, xf: Xf, x0: number, y0: number, x1: number, y1: number): void {
  const left = X(xf, SHEET_L);
  const right = X(xf, SHEET_R);
  rect(c, x0, y0, x1 - x0, y1 - y0, PAL.navy); // the boards
  rect(c, left, y0, right - left, y1 - y0, PAL.ice);
  // behind the back line the ice is darker: nothing counts out there
  const back = Y(xf, BACK_Y);
  if (back > y0) rect(c, left, y0, right - left, back - y0, PAL.iceD);
  rect(c, left - 1, y0, 1, y1 - y0, PAL.steel); // the side lines
  rect(c, right, y0, 1, y1 - y0, PAL.steel);
  rect(c, left, back, right - left, 2, PAL.steel); // the back line
  // the centre line and the tee line, under the house
  const cx = X(xf, BUTTON.x);
  const cy = Y(xf, BUTTON.y);
  for (let y = back + 2; y < y1; y += 4) rect(c, cx, y, 1, 2, PAL.iceD);
  for (let x = left; x < right; x += 4) rect(c, x, cy, 2, 1, PAL.iceD);
  // the house: strongly alternating values, because this is what the player judges
  circle(c, cx, cy, R(xf, RING_OUTER), PAL.waterD);
  circle(c, cx, cy, R(xf, RING_MID), PAL.snow);
  circle(c, cx, cy, R(xf, RING_INNER), PAL.bad);
  circle(c, cx, cy, Math.max(2, R(xf, BUTTON_R)), PAL.snow);
  // the hog line
  const hog = Y(xf, HOG_Y);
  if (hog >= y0 && hog < y1) rect(c, left, hog, right - left, 2, PAL.bad);
}

function dottedRing(c: C, cx: number, cy: number, r: number, colour: string): void {
  const n = Math.max(12, Math.round(2 * Math.PI * r));
  for (let i = 0; i < n; i += 1) {
    if (i % 3 === 2) continue;
    const a = (i / n) * Math.PI * 2;
    rect(c, Math.round(cx + Math.sin(a) * r), Math.round(cy - Math.cos(a) * r), 1, 1, colour);
  }
}

// The par: a dotted ring round the button. A stone inside it beats the par pace of 45 points a stone. `BEAT PAR`
// stands on the ice to the left of the house, clear of every ring (two lines where the sheet is narrow).
export function drawPar(c: C, xf: Xf): void {
  const cx = X(xf, BUTTON.x);
  const cy = Y(xf, BUTTON.y);
  dottedRing(c, cx, cy, R(xf, PAR_RADIUS), PAL.ink);
  // two lines on a small panel, its right edge short of the outer ring at that height
  const left = X(xf, SHEET_L) + 1;
  panel(c, left, cy - 10, textWidth('BEAT') + 4, 19);
  text(c, 'BEAT', left + 2, cy - 8, { colour: PAL.white });
  text(c, 'PAR', left + 2, cy, { colour: PAL.white });
}

// The hack: two small dark blocks with an ink outline, one each side of the centre line.
function drawHack(c: C, xf: Xf): void {
  const x = X(xf, HACK.x);
  const y = Y(xf, HACK.y);
  for (const bx of [x - 14, x + 9]) {
    rect(c, bx, y + 3, 6, 5, PAL.ink);
    rect(c, bx + 1, y + 4, 4, 3, PAL.charcoal);
  }
}

export function drawStone(c: C, xf: Xf, x: number, y: number, colour: string, ghost = false): void {
  drawProp(c, X(xf, x), Y(xf, y), { kind: 'curlingStone', view: 'top', size: stonePx(xf), colour, ...(ghost ? { ghost: true as const } : {}) });
}

// ---------------------------------------------------------------- labels (T5)
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;
const LABEL_H = 21;       // a 2x label on its panel, px
const ROW_STEP = LABEL_H + 2;

// A 2x word on a solid panel, centred on cx, top at `top`.
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): void {
  const w = textWidth(str, scale) + 8;
  // A letter with a tail (the p of "252 pts") hangs two rows below the line: make room for it inside the panel.
  const h = 7 * scale + 7 + (/[gjpqy]/.test(str) ? scale : 0);
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
}

export interface LabelBox {
  label: Label;
  x: number;
  y: number;
  w: number;
  h: number;
}

// The band of open ice between the hog line and the hack (y 400 to 470 u, px 200 down): every label stands in it,
// the first row at the top and the next under it, so no word ever lands on the house or on a guard.
export const BAND_TOP = 200;

// Where every label that is showing at game time `now` sits, in px (pure: the test checks it clears the sheet).
export function labelBoxes(s: CurlingState, now: number): LabelBox[] {
  const out: LabelBox[] = [];
  for (const l of s.labels) {
    const age = now - l.at;
    if (age < 0 || age >= labelLife(l)) continue;
    const w = textWidth(l.text, 2) + 8;
    const x = clamp(Math.round(X(PHONE_XF, l.x) - w / 2), 1, PX_W - w - 1);
    out.push({ label: l, x, y: BAND_TOP + l.row * ROW_STEP, w, h: LABEL_H });
  }
  return out;
}

function drawLabels(c: C, s: CurlingState, now: number): LabelBox[] {
  const boxes = labelBoxes(s, now);
  for (const b of boxes) {
    const age = now - b.label.at;
    // the stone the label names blinks a 1 px ink ring (2 Hz, by game time), so word and stone stay connected
    if (b.label.ring && Math.floor(now / 250) % 2 === 0) circle(c, X(PHONE_XF, b.label.ring.x), Y(PHONE_XF, b.label.ring.y), 7, PAL.ink, false);
    if (!b.label.last && age > LABEL_SOLID_MS && Math.floor(age / 100) % 2 === 0) continue; // blinks out
    callout(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
  }
  return boxes;
}

// ---------------------------------------------------------------- the phone
export interface RivalView {
  player: MinigamePlayer;
  moving: Point | null;      // where their stone is sliding now, if it is
  asStone: boolean;          // drawn as a dithered stone (the six most recent movers); the rest are markers
  best: Point | null;        // their best stone, if it touches the house
}

export interface PhoneView {
  s: CurlingState;
  t: number;                 // the frame's game time (f.t; 0 in the ready state)
  clock: number;             // a clock that runs in the countdown too, for the hand and the figure
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  hint: boolean;             // the gesture hint is up
}

const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

// A rival's best stone: a small ring in their colour with their initial in it.
function drawMark(c: C, xf: Xf, p: Point, who: MinigamePlayer): void {
  const x = X(xf, p.x);
  const y = Y(xf, p.y);
  const ramp = teamRamp(who.colour);
  circle(c, x, y, 5, PAL.ink);
  circle(c, x, y, 4, ramp.dark);
  circle(c, x, y, 4, ramp.mid, false);
  text(c, initial(who), x - 2, y - 3, { colour: PAL.white });
}

// Every rival, whether or not they have a stone on the sheet: a marker and their initial on the right-hand boards.
function drawRail(c: C, rivals: RivalView[]): void {
  let y = SHEET_TOP + 4;
  for (const r of rivals) {
    marker(c, 159, y + 3, r.player.colour);
    text(c, initial(r.player), 165, y, { colour: teamRamp(r.player.colour).light });
    y += 9;
  }
}

// The pixels of a ring `r` px out from (cx, cy), filled clockwise from the top up to `frac` of the way round.
function drawArc(c: C, cx: number, cy: number, r: number, frac: number, colour: string): void {
  if (frac <= 0) return;
  c.fillStyle = colour;
  const limit = Math.min(1, frac) * Math.PI * 2;
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r + 0.5 || d <= r - 1) continue;
      let a = Math.atan2(dx, -dy);
      if (a < 0) a += Math.PI * 2;
      if (a <= limit) c.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

function powerColour(power: number): string {
  return power >= 0.995 ? PAL.bad : power >= 0.85 ? PAL.orange : PAL.yellow;
}

// Slide's slingshot display: a short dotted direction line, the power ring and its percentage. It shows the
// way the stone will go and how hard, never where it will stop: judging that is the skill.
function drawAim(c: C, s: CurlingState): void {
  const sx = X(PHONE_XF, HACK.x);
  const sy = Y(PHONE_XF, HACK.y);
  const len = pullLength(s.pull);
  const power = pullPower(s.pull);
  const armed = len >= MIN_PULL;
  circle(c, sx, sy, 10, PAL.slate, false);
  if (!armed) return;
  const col = powerColour(power);
  const dir = aimDirection(s.pull)!;
  // the band back to the finger's handle (at 0.3 of the pull, so it stays above the delivery cam)
  const hx = Math.round(sx + s.pull.x * 0.25);
  const hy = Math.round(sy + s.pull.y * 0.25);
  line(c, sx, sy, hx, hy, PAL.mist);
  circle(c, hx, hy, 2, PAL.ink);
  circle(c, hx, hy, 1, PAL.snow);
  // the direction line: dots from the stone out to 90 u, an arrowhead at the end
  const reach = (AIM_LINE * PHONE_XF.k) | 0;
  for (let d = 11; d <= reach; d += 4) {
    const px = Math.round(sx + dir.x * d);
    const py = Math.round(sy + dir.y * d);
    rect(c, px - 1, py - 1, 4, 4, PAL.ink);
  }
  for (let d = 11; d <= reach; d += 4) {
    const px = Math.round(sx + dir.x * d);
    const py = Math.round(sy + dir.y * d);
    rect(c, px, py, 2, 2, PAL.yellow);
  }
  const tx = sx + dir.x * (reach + 3);
  const ty = sy + dir.y * (reach + 3);
  for (const side of [-1, 1]) {
    const bx = tx - dir.x * 5 - dir.y * 4 * side;
    const by = ty - dir.y * 5 + dir.x * 4 * side;
    line(c, tx + 1, ty + 1, bx + 1, by + 1, PAL.ink);
  }
  for (const side of [-1, 1]) {
    const bx = tx - dir.x * 5 - dir.y * 4 * side;
    const by = ty - dir.y * 5 + dir.x * 4 * side;
    line(c, tx, ty, bx, by, PAL.yellow);
  }
  // the power ring and the percentage
  drawArc(c, sx, sy, 10, power, col);
  tag(c, sx + 14, sy - 4, `${Math.round(power * 100)}%`, col);
}

// The curl, said twice: a curved arrow by the stone and the words (T6: no hidden rules).
function drawCurl(c: C, s: CurlingState): void {
  const sx = X(PHONE_XF, HACK.x);
  const sy = Y(PHONE_XF, HACK.y);
  const side = curlSide(s) === 'right' ? 1 : -1;
  const pts: Array<[number, number]> = [[9, 3], [10, -2], [11, -7], [13, -11], [16, -14], [20, -16]];
  const at = (p: [number, number]): [number, number] => [sx + p[0] * side, sy + p[1]];
  // an ink outline first (the arrow is two pixels thick), then the arrow in orange
  for (const [shadowX, shadowY, colour] of [[-1, 0, PAL.ink], [2, 0, PAL.ink], [0, -1, PAL.ink], [0, 1, PAL.ink], [0, 0, PAL.orange], [1, 0, PAL.orange]] as const) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = at(pts[i]!);
      const [bx, by] = at(pts[i + 1]!);
      line(c, ax + shadowX, ay + shadowY, bx + shadowX, by + shadowY, colour);
    }
    const [tx, ty] = at(pts[pts.length - 1]!);
    line(c, tx + shadowX, ty + shadowY, tx - 4 * side + shadowX, ty - 3 + shadowY, colour);
    line(c, tx + shadowX, ty + shadowY, tx - 4 * side + shadowX, ty + 4 + shadowY, colour);
  }
  // two short lines at the left, so the hint's hand beside the stone never covers them
  panel(c, 26, SHEET_BOTTOM - 22, textWidth('RIGHT') + 4, 19);
  text(c, 'CURLS', 28, SHEET_BOTTOM - 20, { colour: PAL.white });
  text(c, side > 0 ? 'RIGHT' : 'LEFT', 28, SHEET_BOTTOM - 12, { colour: PAL.white });
}

function drawPips(c: C, s: CurlingState, t: number): void {
  for (let i = 0; i < STONES; i++) {
    const x = 4 + i * 12;
    const y = 22;
    const v = s.points[i];
    const current = i === s.k && s.phase !== 'done' && v === null && s.outcomes[i] === null;
    rect(c, x, y, 10, 6, PAL.ink);
    const fill =
      v === null && s.outcomes[i] !== null && s.outcomes[i] !== undefined ? PAL.mist
      : v !== null ? (v >= 50 ? PAL.good : v > 0 ? PAL.orange : PAL.bad)
      : current ? (Math.floor(t / 400) % 2 === 0 ? PAL.yellow : PAL.white)
      : PAL.slate;
    rect(c, x + 1, y + 1, 8, 4, fill);
  }
}

// ---------------------------------------------------------------- the delivery cam
function drawCamBackdrop(c: C): void {
  rect(c, 0, CAM_TOP, PX_W, CAM_H, PAL.night);
  rect(c, 0, CAM_TOP, PX_W, 14, PAL.indigo); // the boards
  rect(c, 0, CAM_TOP, PX_W, 1, PAL.slate);
  rect(c, 0, CAM_TOP + 13, PX_W, 1, PAL.navy);
  rect(c, 0, CAM_TOP + 14, PX_W, 14, PAL.iceD);
  dither(c, 0, CAM_TOP + 26, PX_W, 2, PAL.iceD, PAL.ice);
  rect(c, 0, CAM_TOP + 28, PX_W, CAM_H - 28, PAL.ice);
}

// The ice scrolls past by the distance the stone has gone, in whole px.
function drawScroll(c: C, travelled: number): void {
  const off = Math.floor(travelled * 0.3);
  for (let i = 0; i < 6; i++) {
    const x = (((i * 37 - off) % 222) + 222) % 222 - 20;
    rect(c, x, CAM_FEET + 4 + (i % 2) * 2, 7, 1, PAL.iceD);
    rect(c, x + 14, CAM_TOP + 16 + (i % 3) * 3, 5, 1, PAL.ice);
  }
}

function resultAnim(s: CurlingState): 'cheer' | 'slump' | 'idle' {
  const v = s.points[Math.min(s.k, STONES - 1)];
  return v === null || v === undefined ? 'idle' : v >= 50 ? 'cheer' : v === 0 ? 'slump' : 'idle';
}

function drawCam(c: C, v: PhoneView): void {
  const { s, me } = v;
  drawCamBackdrop(c);
  const colour = me.colour;
  const figure = (x: number, anim: 'idle' | 'cheer' | 'slump' | 'curlDeliver' | 'sweep', t: number, y = CAM_FEET, prop?: 'broom'): void => {
    shadow(c, x, y + 1, 14);
    drawCharacter(c, x, y, { character: me.character as never, colour, anim, t, view: 'side', ...(prop ? { prop } : {}) });
  };
  const moving = s.phase === 'travel' && s.thrown !== null && isMoving(s.thrown);
  if (moving && s.sweeping) {
    // two sweepers ahead of the stone, brushing
    const dist = s.thrown ? Math.hypot(s.thrown.x - HACK.x, s.thrown.y - HACK.y) : 0;
    drawScroll(c, dist);
    figure(CAM_X + 44, 'sweep', v.clock, CAM_FEET - 2, 'broom');
    figure(CAM_X + 70, 'sweep', v.clock + 45, CAM_FEET + 1, 'broom');
    drawProp(c, CAM_X + 2, CAM_FEET - 2, { kind: 'curlingStone', view: 'side', colour });
    return;
  }
  if (moving) {
    const dist = s.thrown ? Math.hypot(s.thrown.x - HACK.x, s.thrown.y - HACK.y) : 0;
    drawScroll(c, dist);
    // just thrown: the delivery follows through, then the thrower watches the stone go
    const since = s.t - s.launchedAt;
    figure(CAM_X, since < 450 ? 'curlDeliver' : 'idle', since < 450 ? since : v.clock);
    if (since >= 450) drawProp(c, CAM_X + 34, CAM_FEET - 2, { kind: 'curlingStone', view: 'side', colour });
    return;
  }
  if (s.phase === 'result' || s.phase === 'done') {
    const anim = resultAnim(s);
    figure(CAM_X, anim, Math.max(0, s.t - s.resultAt) + (s.phase === 'done' ? v.overMs : 0));
    return;
  }
  // aiming, and the countdown: the delivery pose held on its first frame, the stone in hand
  figure(CAM_X, 'curlDeliver', 0);
}

// ---------------------------------------------------------------- the whole phone screen
const PROMPT_TOP = 181;   // px: the 1x prompt sits just above the hog line (px 195), y 362 to 384 u
const CARD_TOP = BAND_TOP; // px: the end card, in the same band as the labels

// The end card's box in px: 3x text on a panel, between the house and the hog line.
export function endCardBox(total: number): { x: number; y: number; w: number; h: number } {
  const w = textWidth(`${total} pts`, 3) + 8;
  return { x: clamp(Math.round(90 - w / 2), 1, PX_W - w - 1), y: CARD_TOP, w, h: 7 * 3 + 7 };
}
const GUARD_NOTICE_MS = 2500;

const intersects = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// A small 1x line on a panel, centred on cx.
function note(c: C, cx: number, top: number, str: string, colour: string): { x: number; y: number; w: number; h: number } {
  const w = textWidth(str) + 6;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 11);
  text(c, str, x + 3, top + 2, { colour });
  return { x, y: top, w, h: 11 };
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  drawSheet(c, PHONE_XF, 0, SHEET_TOP, PX_W, SHEET_BOTTOM + 2);
  drawHack(c, PHONE_XF);
  drawPar(c, PHONE_XF);
  // the hog line's name, on a small panel just above it at the right
  const hogW = textWidth('HOG') + 4;
  const hogX = X(PHONE_XF, SHEET_R) - hogW;
  panel(c, hogX, Y(PHONE_XF, HOG_Y) - 12, hogW, 11);
  text(c, 'HOG', hogX + 2, Y(PHONE_XF, HOG_Y) - 10, { colour: PAL.white });

  // every stone on the sheet: the guards in neutral granite, the player's in their colour
  const sorted = [...s.bodies].sort((a, b) => b.y - a.y);
  for (const b of sorted) if (b !== s.thrown) drawStone(c, PHONE_XF, b.x, b.y, isGuard(b.id) ? PAL.steel : v.me.colour);

  // rivals: their best stones in the house, then their stones on the way
  for (const r of v.rivals) if (r.best) drawMark(c, PHONE_XF, r.best, r.player);
  for (const r of v.rivals) {
    if (!r.moving) continue;
    if (r.asStone) drawStone(c, PHONE_XF, r.moving.x, r.moving.y, r.player.colour, true);
    else marker(c, X(PHONE_XF, r.moving.x), Y(PHONE_XF, r.moving.y), r.player.colour);
  }
  drawRail(c, v.rivals);

  // the stone on the hack, or sliding
  const aiming = s.phase === 'aim';
  if (aiming) drawStone(c, PHONE_XF, HACK.x, HACK.y, v.me.colour);
  if (s.thrown && s.bodies.includes(s.thrown)) {
    drawStone(c, PHONE_XF, s.thrown.x, s.thrown.y, v.me.colour);
    if (s.sweeping && isMoving(s.thrown)) drawBrush(c, s.thrown, s.t);
  }

  if (aiming && (playing || v.phase === 'ready')) {
    drawCurl(c, s);
    if (playing && s.pulling) drawAim(c, s);
  }

  drawCam(c, v);

  // the HUD and the rival strip
  rect(c, 0, 0, PX_W, SHEET_TOP, PAL.night);
  text(c, 'CURLING', 4, 2, { colour: PAL.mist });
  const total = String(s.total);
  text(c, total, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, 'HOUSE', 176 - textWidth(total) - 4, 2, { align: 'right', colour: PAL.mist });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', par: PAR_SCORE, parText: String(PAR_SCORE), w: 172 });
  drawPips(c, s, v.t);
  if (playing && s.phase === 'aim') drawShotClock(c, s, v);

  // teaching (T2 to T5): the gesture hint, the sweep prompt, the last stone, the new guard
  if (v.hint) {
    // The hand's press starts on the stone at the hack and pulls back from it; the caption is above the stone.
    drawGestureHint(c, 'pull-release', X(PHONE_XF, HACK.x), Y(PHONE_XF, HACK.y), v.clock);
    text(c, 'PULL BACK, LET GO', 90, 226, { align: 'center', colour: PAL.yellow, shadow: true });
  }
  if (playing && s.phase === 'travel' && s.thrown && isMoving(s.thrown) && !s.sweeping &&
      !s.sweptEver) { // once swept, never again
    callout(c, 90, 256, 'HOLD TO SWEEP', PAL.yellow);
  }
  // stone 4's window opens: the banner stands in the band until the first press
  if (playing && s.k === STONES - 1 && s.phase === 'aim' && !s.aimPressed) callout(c, 90, BAND_TOP, 'FINAL STONE', PAL.yellow);

  // the words for what just happened, then (in the result) the countdown to the next stone
  // After stone 4 the kit ends the game, its clock stops and only the wall time since then (overMs) still runs.
  const now = v.phase === 'over' ? s.t + v.overMs : v.t;
  const boxes = playing || v.phase === 'over' ? drawLabels(c, s, now) : [];
  if (playing && s.guard2At !== null && s.t - s.guard2At < GUARD_NOTICE_MS) {
    const w = textWidth('SECOND GUARD') + 6;
    const box = { x: clamp(Math.round(90 - w / 2), 1, PX_W - w - 1), y: BAND_TOP + 4, w, h: 11 };
    if (!boxes.some((b) => intersects(b, box))) note(c, 90, box.y, 'SECOND GUARD', PAL.yellow);
  }
  if (playing && s.phase === 'result' && s.k < STONES - 1) {
    const secs = Math.max(1, Math.ceil((windowEnd(s.k) - s.t) / 1000));
    const text1 = `NEXT STONE IN ${secs}`;
    const w = textWidth(text1) + 6;
    const box = { x: clamp(Math.round(86 - w / 2), 1, PX_W - w - 1), y: PROMPT_TOP, w, h: 11 };
    if (!boxes.some((b) => intersects(b, box))) note(c, 86, PROMPT_TOP, text1, PAL.white);
  }

  // The end card: in the empty ice, once stone 4's words have had their time.
  if (s.phase === 'done') {
    const since = now - s.resultAt;
    if (since >= LAST_LABEL_MS) callout(c, 90, CARD_TOP, `${s.total} pts`, PAL.yellow, 3);
  }
}

// The shot clock: its name, the whole seconds left in the last three, and the bar, which flashes then (2 Hz).
function drawShotClock(c: C, s: CurlingState, v: PhoneView): void {
  const leftMs = windowStart(s.k) + AIM_MS - s.t;
  const left = Math.max(0, Math.min(1, leftMs / AIM_MS));
  const urgent = leftMs <= 3000;
  const flash = urgent && Math.floor(s.t / 250) % 2 === 0;
  text(c, 'THROW', 52, 21, { colour: PAL.mist });
  if (urgent) text(c, String(Math.max(1, Math.ceil(leftMs / 1000))), 84, 21, { colour: flash ? PAL.white : PAL.bad, shadow: true });
  bar(c, 92, 22, 84, 6, left, urgent ? (flash ? PAL.white : PAL.bad) : v.me.colour);
}

// Two brush heads just ahead of a stone that is being swept: stepped side to side, so they scrub.
function drawBrush(c: C, b: Body, t: number): void {
  const sp = Math.hypot(b.vx, b.vy);
  if (sp === 0) return;
  const ux = b.vx / sp;
  const uy = b.vy / sp;
  const phase = Math.floor(t / 90) % 2;
  for (const [d, side] of [[11, -4 + phase * 8], [15, 4 - phase * 8]] as const) {
    const x = Math.round(X(PHONE_XF, b.x) + ux * d - uy * side);
    const y = Math.round(Y(PHONE_XF, b.y) + uy * d + ux * side);
    rect(c, x - 3, y - 1, 7, 3, PAL.ink);
    rect(c, x - 2, y, 5, 1, PAL.yellow);
  }
}

// ---------------------------------------------------------------- the stage
// The stage's sheet runs from y 84 u (above the house) to y 345 u (below both guards) in the 164 px tall world.
const STAGE_K = 0.63;
export const STAGE_XF: Xf = { ox: 106 - BUTTON.x * STAGE_K, oy: -84 * STAGE_K, k: STAGE_K };
export const STAGE_WORLD = { w: 212, h: 164 };

export interface StageStones {
  player: MinigamePlayer;
  stones: Point[];         // the stones to draw for this player (the leader's all, everyone else's best)
  at: number;              // when their latest result arrived: the most recent is drawn on top
  moving: Point | null;
  leader: boolean;
}

export interface StageView {
  t: number;
  round: Round;
  players: StageStones[];
  guard: boolean;          // draw the first guard from the seed
  guard2: Point | null;    // the second guard, once stone 3 has opened
}

const STAGE_STONE = 12;    // px of a stone
const STAGE_SMALL = 8;     // px of another player's stone that overlaps one
const OVERLAP_U = 2 * STONE_R;

export function drawStageWorld(c: C, v: StageView): void {
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  const xf = STAGE_XF;
  drawSheet(c, xf, 0, 0, w, h);
  drawPar(c, xf);
  const put = (p: Point, colour: string, px: number): void =>
    drawProp(c, X(xf, p.x), Y(xf, p.y), { kind: 'curlingStone', view: 'top', size: px, colour });
  // the guards are pictures at their seeded places (a phone may have moved its own)
  if (v.guard) put(v.round.guard, PAL.steel, STAGE_STONE);
  if (v.guard2) put(v.guard2, PAL.steel, STAGE_STONE);
  // the stones at rest: the least recent first, the leader's last and on top
  const all: Array<{ who: MinigamePlayer; p: Point; at: number; d: number; leader: boolean; small: boolean }> = [];
  for (const pl of v.players) for (const p of pl.stones) all.push({ who: pl.player, p, at: pl.at, d: Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y), leader: pl.leader, small: false });
  for (const s of all) {
    s.small = !s.leader && all.some((o) => o !== s && Math.hypot(o.p.x - s.p.x, o.p.y - s.p.y) < OVERLAP_U);
  }
  all.sort((a, b) => Number(a.leader) - Number(b.leader) || a.at - b.at || b.d - a.d);
  for (const s of all) {
    put(s.p, s.who.colour, s.small ? STAGE_SMALL : STAGE_STONE);
    if (s.leader) circle(c, X(xf, s.p.x), Y(xf, s.p.y), STAGE_STONE / 2 + 1, PAL.yellow, false);
  }
  // initials: the leader's always, the others' only where they do not sit on another initial
  const shown: Array<{ x: number; y: number }> = [];
  const place = (s: (typeof all)[number], force: boolean): void => {
    const x = X(xf, s.p.x) - 2;
    const y = Y(xf, s.p.y) - 3;
    if (!force && shown.some((o) => Math.abs(o.x - x) < 5 && Math.abs(o.y - y) < 8)) return;
    shown.push({ x, y });
    text(c, initial(s.who), x, y, { colour: PAL.ink });
  };
  for (const s of all.filter((o) => o.leader)) place(s, true);
  for (const s of [...all].reverse().filter((o) => !o.leader)) place(s, false);
  // the stones on their way, in their colour, with their initial
  for (const pl of v.players) {
    if (!pl.moving) continue;
    put(pl.moving, pl.player.colour, STAGE_STONE);
    text(c, initial(pl.player), X(xf, pl.moving.x) - 2, Y(xf, pl.moving.y) - 3, { colour: PAL.ink });
  }
}
