// Curling drawing: the sheet (shared by the phone and the stage at different scales), the phone's HUD, the aiming
// display and the stage's world. Everything is in whole art pixels from the
// pixel kit's palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// The sheet is drawn through a transform (`Xf`): a logical unit u lands on pixel round(origin + u * k). The phone
// uses 1 px = 2 u (k 0.5); the stage draws the house larger (k 0.75).

import type { MinigamePlayer } from '../types';
import { PAL, PX_H, PX_W, circle, drawGestureHint, drawProp, line, panel, rect, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  AIM_LINE, BACK_Y, BUTTON, BUTTON_R, HACK, HOG_Y, LABEL_MS, MIN_PULL, RING_INNER, RING_MID, RING_OUTER, SHEET_L,
  SHEET_R, STONES, STONE_R, COUNT_EACH_MS, COUNT_FLY_MS, COUNT_LEAD_MS, FLY_MS, POP_MS, aimDirection, countStones, isGuard,
  pullLength, pullPower, shownTotal, stoneValue,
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
  if (hog >= y0 && hog < y1) rect(c, left, hog, right - left, 2, PAL.steel);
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

// ---------------------------------------------------------------- the numbers on the stones
// Every stone of yours in the house wears what it is worth now, on a dark plate on the stone itself (two stones
// that touch are 12 px apart on the phone, so their plates never cover each other's figures).
// `edge` is a 1 px rim in the owner's colour, for the stage, where everyone's stones are on one sheet.
export function drawTag(c: C, cx: number, cy: number, value: number, lit = false, edge?: string): void {
  const str = String(value);
  const w = textWidth(str) + 2;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy) - 4;
  if (edge) rect(c, x - 1, y - 1, w + 2, 11, edge);
  rect(c, x, y, w, 9, lit ? PAL.yellow : PAL.ink);
  text(c, str, x + 1, y + 1, { colour: lit ? PAL.ink : PAL.white });
}

// Plates for stones side by side: one that would run into another moves down a line (up if that is taken too), so
// two numbers never read as one ("30" and "33" as "3033").
export function placeTags<T extends { x: number; y: number; value: number }>(tags: T[]): T[] {
  const done: T[] = [];
  for (const t of [...tags].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const hit = (y: number): boolean => done.some((o) => Math.abs(o.y - y) < 10 && Math.abs(o.x - t.x) < (tagWidth(o.value) + tagWidth(t.value)) / 2 + 1);
    const y = [0, 6, -6, 10, -10].map((d) => t.y + d).find((c) => !hit(c)) ?? t.y;
    done.push({ ...t, y });
  }
  return done;
}

const tagWidth = (value: number): number => textWidth(String(value)) + 2;

export interface Box { x: number; y: number; w: number; h: number }

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Where a pop stands: above its spot, else below or beside it, clear of the total and of the pops already placed.
// `taken` holds those boxes and gets this one.
export function popBox(cx: number, cy: number, str: string, width: number, taken: Box[]): Box {
  const w = textWidth(str, 2) + 6;
  const h = 19;
  const at = (x: number, y: number): Box => ({ x: clamp(Math.round(x), 1, width - w - 1), y: Math.round(y), w, h });
  const tries: Box[] = [];
  for (const far of [0, 20, 40]) {
    tries.push(at(cx - w / 2, cy - 27 - far), at(cx - w / 2, cy + 8 + far), at(cx + 10 + far, cy - h / 2), at(cx - w - 10 - far, cy - h / 2));
  }
  const box = tries.find((b) => b.y >= 0 && !taken.some((o) => overlaps(o, b))) ?? tries[1]!;
  taken.push(box);
  return box;
}

// The points each stone gained or lost, rising off its spot: `-60` in red.
export function drawPops(c: C, pops: Array<{ x: number; y: number; delta: number; age: number; edge?: string }>, width: number, taken: Box[] = []): void {
  for (const p of pops) {
    if (p.age < 0 || p.age >= POP_MS) continue;
    const str = p.delta > 0 ? `+${p.delta}` : String(p.delta);
    const b = popBox(p.x, p.y, str, width, taken);
    const y = b.y + Math.round((1 - Math.min(1, p.age / 200)) * 3);
    rect(c, b.x, y, b.w, b.h, p.edge ?? PAL.ink);
    rect(c, b.x + 1, y + 1, b.w - 2, b.h - 2, p.delta > 0 ? PAL.night : PAL.bad);
    text(c, str, b.x + 3, y + 3, { scale: 2, colour: p.delta > 0 ? PAL.good : PAL.white });
  }
}

// The one big total, above the house: what the numbers on the stones add up to.
const TOTAL_Y = SHEET_TOP + 1;
const TOTAL_AT = { x: PX_W / 2, y: TOTAL_Y + 10 };

function drawTotal(c: C, total: number, lit: boolean): void {
  const str = String(total);
  const w = textWidth(str, 3) + 8;
  const x = Math.round(PX_W / 2 - w / 2);
  rect(c, x, TOTAL_Y, w, 27, PAL.ink);
  rect(c, x + 1, TOTAL_Y + 1, w - 2, 25, lit ? PAL.white : PAL.night);
  text(c, str, x + 4, TOTAL_Y + 3, { scale: 3, colour: lit ? PAL.ink : PAL.yellow });
}

// A number on its way from its stone to the total (p 0 to 1).
function drawFlying(c: C, from: Point, value: number, p: number): void {
  if (p < 0 || p >= 1) return;
  const e = p * p;
  const x = X(PHONE_XF, from.x) + (TOTAL_AT.x - X(PHONE_XF, from.x)) * e;
  const y = Y(PHONE_XF, from.y) + (TOTAL_AT.y - Y(PHONE_XF, from.y)) * e;
  const str = String(value);
  const w = textWidth(str, 2) + 4;
  rect(c, Math.round(x - w / 2), Math.round(y) - 9, w, 18, PAL.ink);
  text(c, str, Math.round(x - w / 2) + 2, Math.round(y) - 7, { scale: 2, colour: PAL.yellow });
}

function drawScores(c: C, s: CurlingState, now: number): void {
  const counting = s.countAt === null ? null : now - s.countAt;
  const stones = countStones(s);
  // your numbers: live, so a stone being knocked about changes as it goes
  const tags = s.bodies
    .filter((b) => !isGuard(b.id) && stoneValue(b) > 0)
    .map((b) => ({ id: b.id, x: X(PHONE_XF, b.x), y: Y(PHONE_XF, b.y), value: stoneValue(b) }));
  for (const t of placeTags(tags)) {
    // in the final count each lights up as it is added
    const lit = counting !== null && counting >= COUNT_LEAD_MS + stones.findIndex((o) => o.id === t.id) * COUNT_EACH_MS;
    drawTag(c, t.x, t.y, t.value, lit);
  }
  const total = shownTotal(s, now);
  // the plate flashes as a number lands in it
  let lit = s.fly !== null && now - s.fly.at >= FLY_MS && now - s.fly.at < FLY_MS + 150;
  if (counting !== null) lit = counting >= COUNT_LEAD_MS + stones.length * COUNT_EACH_MS && stones.length > 0;
  drawTotal(c, total, lit);
  const tw = textWidth(String(total), 3) + 8;
  drawPops(
    c,
    s.pops.map((p) => ({ x: X(PHONE_XF, p.x), y: Y(PHONE_XF, p.y), delta: p.delta, age: now - p.at })),
    PX_W,
    [{ x: Math.round(PX_W / 2 - tw / 2), y: 0, w: tw, h: TOTAL_Y + 27 }],
  );
  if (s.fly) drawFlying(c, s.fly, s.fly.value, (now - s.fly.at) / FLY_MS);
  if (counting !== null) {
    stones.forEach((b, i) => drawFlying(c, b, stoneValue(b), (counting - COUNT_LEAD_MS - i * COUNT_EACH_MS) / COUNT_FLY_MS));
  }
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

// Slide's slingshot display, one plain colour (white): a short dotted direction line, the power ring and the band
// back to the finger. It shows the way the stone will go and how hard, never where it will stop.
function drawAim(c: C, s: CurlingState): void {
  const sx = X(PHONE_XF, HACK.x);
  const sy = Y(PHONE_XF, HACK.y);
  const len = pullLength(s.pull);
  const power = pullPower(s.pull);
  circle(c, sx, sy, 10, PAL.slate, false);
  if (len < MIN_PULL) return;
  const dir = aimDirection(s.pull)!;
  // the band back to the finger's handle (at 0.25 of the pull)
  const hx = Math.round(sx + s.pull.x * 0.25);
  const hy = Math.round(sy + s.pull.y * 0.25);
  line(c, sx, sy, hx, hy, PAL.white);
  circle(c, hx, hy, 2, PAL.ink);
  circle(c, hx, hy, 1, PAL.white);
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
    rect(c, px, py, 2, 2, PAL.white);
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
    line(c, tx, ty, bx, by, PAL.white);
  }
  // the power ring
  drawArc(c, sx, sy, 10, power, PAL.white);
}

function drawPips(c: C, s: CurlingState, t: number): void {
  for (let i = 0; i < STONES; i++) {
    const x = 4 + i * 12;
    const y = 22;
    const v = s.points[i];
    const current = i === s.k && s.phase !== 'done' && v === null && s.outcomes[i] === null;
    rect(c, x, y, 10, 6, PAL.ink);
    const body = s.bodies.find((b) => b.id === i);
    const worth = body ? stoneValue(body) : 0; // what it is worth now, not what it was worth when it stopped
    const fill =
      v === null && s.outcomes[i] !== null && s.outcomes[i] !== undefined ? PAL.mist
      : v !== null ? (worth >= 50 ? PAL.good : worth > 0 ? PAL.yellow : PAL.bad)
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
    if (playing && s.pulling) drawAim(c, s);
  }

  // the HUD and the rival strip
  rect(c, 0, 0, PX_W, SHEET_TOP, PAL.night);
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', w: 172 });
  drawPips(c, s, v.t);

  // the numbers on your stones and the total they add up to (after the last stone only the wall time runs on)
  drawScores(c, s, v.phase === 'over' ? s.t + v.overMs : v.t);

  // the gesture hint: the hand's press starts on the stone at the hack and pulls back from it
  if (v.hint) drawGestureHint(c, 'pull-release', X(PHONE_XF, HACK.x), Y(PHONE_XF, HACK.y), v.clock);

  // the one pop for what just happened (after stone 4 the kit's clock stops and only the wall time since (overMs) runs)
  if (playing || v.phase === 'over') drawLabels(c, s, v.phase === 'over' ? s.t + v.overMs : v.t);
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
  total: number;
}

export interface StageView {
  t: number;
  round: Round;
  players: StageStones[];
  guard: boolean;          // draw the guard from the seed
  pops: Array<Point & { delta: number; age: number; who: MinigamePlayer }>;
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
  // the guard is a picture at its seeded place (a phone may have moved its own)
  if (v.guard) put(v.round.guard, PAL.steel, STAGE_STONE);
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
  // the numbers: the leader's on every stone, then everyone else's where there is room; a stone with no room for its
  // number keeps an initial if there is room for that
  const ordered = [...all].reverse().sort((a, b) => Number(b.leader) - Number(a.leader));
  const tags = placeTags(ordered.filter((o) => o.leader && stoneValue(o.p) > 0).map((o) => ({ x: X(xf, o.p.x), y: Y(xf, o.p.y), value: stoneValue(o.p), edge: o.who.colour })));
  const shown: Array<{ x: number; y: number; w: number }> = tags.map((t) => ({ x: t.x, y: t.y, w: (textWidth(String(t.value)) + 2) / 2 }));
  const free = (x: number, y: number, hw: number): boolean => !shown.some((o) => Math.abs(o.x - x) < o.w + hw && Math.abs(o.y - y) < 9);
  for (const t of tags) drawTag(c, t.x, t.y, t.value, false, t.edge);
  for (const s of ordered.filter((o) => !o.leader)) {
    const x = X(xf, s.p.x);
    const y = Y(xf, s.p.y);
    const value = stoneValue(s.p);
    const hw = (textWidth(String(value)) + 2) / 2;
    if (value > 0 && free(x, y, hw)) {
      shown.push({ x, y, w: hw });
      drawTag(c, x, y, value, false, s.who.colour);
    } else if (free(x, y, 3)) {
      shown.push({ x, y, w: 3 });
      text(c, initial(s.who), x - 2, y - 3, { colour: PAL.ink });
    }
  }
  // the leader by name and total: the sum of the ringed stones' numbers
  const lead = v.players.find((p) => p.leader);
  if (lead) {
    const str = `${Array.from(lead.player.name.trim()).slice(0, 6).join('').toUpperCase()} ${lead.total}`;
    const tw = textWidth(str) + 8;
    rect(c, Math.round(X(xf, BUTTON.x) - tw / 2), 0, tw, 11, PAL.night);
    rect(c, Math.round(X(xf, BUTTON.x) - tw / 2) + 1, 1, 3, 9, lead.player.colour);
    text(c, str, Math.round(X(xf, BUTTON.x) - tw / 2) + 6, 2, { colour: PAL.yellow });
  }
  // the stones on their way, in their colour, with their initial
  for (const pl of v.players) {
    if (!pl.moving) continue;
    put(pl.moving, pl.player.colour, STAGE_STONE);
    text(c, initial(pl.player), X(xf, pl.moving.x) - 2, Y(xf, pl.moving.y) - 3, { colour: PAL.ink });
  }
  drawPops(c, v.pops.map((p) => ({ x: X(xf, p.x), y: Y(xf, p.y), delta: p.delta, age: p.age, edge: p.who.colour })), w, [{ x: 0, y: 0, w, h: 11 }]);
}
