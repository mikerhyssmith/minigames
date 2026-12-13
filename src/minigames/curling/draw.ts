// Curling drawing: the sheet (shared by the phone and the stage at different scales), the phone's HUD, aiming
// display, teaching text and delivery cam, and the stage's world. Everything is in whole art pixels from the
// pixel kit's palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// The sheet is drawn through a transform (`Xf`): a logical unit u lands on pixel round(origin + u * k). The phone
// uses 1 px = 2 u (k 0.5); the stage draws the house larger (k 0.75).

import type { MinigamePlayer } from '../types';
import { PAL, PX_H, PX_W, bar, circle, drawGestureHint, drawProp, line, panel, rect, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  AIM_LINE, AIM_MS, BACK_Y, BUTTON, BUTTON_R, HACK, HOG_Y, LABEL_MS, MIN_PULL, RING_INNER, RING_MID, RING_OUTER, SHEET_L,
  SHEET_R, STONES, STONE_R, aimDirection, curlSide, isGuard, pullLength, pullPower, windowStart,
  type CurlingState, type Label, type Point, type Round,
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

// Phone layout (px). The HUD and rival strip sit above the sheet, which runs on to the bottom of the screen.
export const SHEET_TOP = 30;     // logical y 60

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

// ---------------------------------------------------------------- the pop
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;

// A 2x word on a solid panel, centred on cx, top at `top`.
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): void {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7;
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

// The band of open ice between the hog line and the hack (y 400 to 470 u, px 200 down): the pop stands in it, so it
// never lands on the house or on a guard.
export const BAND_TOP = 200;
const LABEL_H = 21;

// The pop that is showing at game time `now`, in px (pure: the test checks it clears the sheet).
export function labelBoxes(s: CurlingState, now: number): LabelBox[] {
  const out: LabelBox[] = [];
  for (const l of s.labels) {
    const age = now - l.at;
    if (age < 0 || age >= LABEL_MS) continue;
    const w = textWidth(l.text, 2) + 8;
    const x = clamp(Math.round(X(PHONE_XF, l.x) - w / 2), 1, PX_W - w - 1);
    out.push({ label: l, x, y: BAND_TOP, w, h: LABEL_H });
  }
  return out;
}

function drawLabels(c: C, s: CurlingState, now: number): void {
  for (const b of labelBoxes(s, now)) callout(c, b.x + b.w / 2, b.y, b.label.text, TONE[b.label.tone]);
}

// ---------------------------------------------------------------- the phone
export interface RivalView {
  player: MinigamePlayer;
  moving: Point | null;      // where their stone is sliding now, if it is
}

export interface PhoneView {
  s: CurlingState;
  t: number;                 // the frame's game time (f.t; 0 in the ready state)
  clock: number;             // a clock that runs in the countdown too, for the hand
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  hint: boolean;             // the gesture hint is up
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
  // the power ring
  drawArc(c, sx, sy, 10, power, col);
}

// The curl: a curved arrow by the stone.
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

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  drawSheet(c, PHONE_XF, 0, SHEET_TOP, PX_W, PX_H);
  drawHack(c, PHONE_XF);

  // every stone on the sheet: the guards in neutral granite, the player's in their colour
  const sorted = [...s.bodies].sort((a, b) => b.y - a.y);
  for (const b of sorted) if (b !== s.thrown) drawStone(c, PHONE_XF, b.x, b.y, isGuard(b.id) ? PAL.steel : v.me.colour);

  // rivals' stones on their way, as dithered ghosts
  for (const r of v.rivals) if (r.moving) drawStone(c, PHONE_XF, r.moving.x, r.moving.y, r.player.colour, true);

  // the stone on the hack, or sliding
  const aiming = s.phase === 'aim';
  if (aiming) drawStone(c, PHONE_XF, HACK.x, HACK.y, v.me.colour);
  if (s.thrown && s.bodies.includes(s.thrown)) drawStone(c, PHONE_XF, s.thrown.x, s.thrown.y, v.me.colour);

  if (aiming && (playing || v.phase === 'ready')) {
    drawCurl(c, s);
    if (playing && s.pulling) drawAim(c, s);
  }

  // the HUD and the rival strip
  rect(c, 0, 0, PX_W, SHEET_TOP, PAL.night);
  text(c, String(s.total), 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', w: 172 });
  drawPips(c, s, v.t);
  if (playing && s.phase === 'aim') drawShotClock(c, s, v);

  // the gesture hint: the hand's press starts on the stone at the hack and pulls back from it
  if (v.hint) drawGestureHint(c, 'pull-release', X(PHONE_XF, HACK.x), Y(PHONE_XF, HACK.y), v.clock);

  // the one pop for what just happened (after stone 4 the kit's clock stops and only the wall time since (overMs) runs)
  if (playing || v.phase === 'over') drawLabels(c, s, v.phase === 'over' ? s.t + v.overMs : v.t);
}

// The shot clock: a bar that flashes in the last three seconds (2 Hz).
function drawShotClock(c: C, s: CurlingState, v: PhoneView): void {
  const leftMs = windowStart(s.k) + AIM_MS - s.t;
  const left = Math.max(0, Math.min(1, leftMs / AIM_MS));
  const urgent = leftMs <= 3000;
  const flash = urgent && Math.floor(s.t / 250) % 2 === 0;
  bar(c, 92, 22, 84, 6, left, urgent ? (flash ? PAL.white : PAL.bad) : v.me.colour);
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
