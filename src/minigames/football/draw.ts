// Penalty Kick drawing: the phone (the goal seen from behind the ball, a stand of fans behind it, rivals' shots as dithered
// ghost balls) and the stage world (the goal face-on, every player's balls, a row of eight pips each).
// Everything is whole art pixels from the pixel kit and a function of game time and the shots; nothing here is judged.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, drawProp, line, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import type { CharacterId } from '../../shared/characters';
import {
  GOAL, HORIZON, KEEPER_BASE_Y, SHOTS, SPOT, S_GOAL, WINDUP_MS, along, ballAt, isShotSwipe, keeperLook, powerOf, sAt, type KeeperLook, type Outcome, type Shot,
} from './logic';

type C = CanvasRenderingContext2D;

const px = (u: number): number => Math.round(u / 2);
export const GX0 = px(GOAL.l);     // 27
export const GX1 = px(GOAL.r);     // 153
export const GTOP = px(GOAL.top);  // 83
export const LINE_Y = px(GOAL.line); // 125
const SPOT_PX = { x: px(SPOT.x), y: px(SPOT.y) };
const STAND_BOTTOM = 88;           // px: the stand ends and the advertising boards begin
const BOARDS_BOTTOM = 104;         // px: the grass behind the goal begins
const KEEPER_COLOUR = PAL.orange;
const WORD_MS = 900;
const RIPPLE_MS = 420;
const FLASH_MS = 130;
const HITSTOP_MS = 50;   // three frames
const SHAKE_MS = 170;
const TRAIL = [24, 48, 72];  // ms behind the ball

const WORDS: Record<Outcome, { word: string; colour: string }> = {
  goal: { word: 'GOAL!', colour: PAL.good },
  saved: { word: 'SAVED', colour: PAL.bad },
  wide: { word: 'WIDE', colour: PAL.yellow },
  over: { word: 'OVER', colour: PAL.yellow },
};

export interface RivalShots { player: MinigamePlayer; shots: Shot[] }

export interface PhoneView {
  seed: number;
  shots: Shot[];
  t: number;                 // game ms (including the afterglow once over)
  readyAt: number;           // when the next ball is on the spot
  phase: 'ready' | 'playing' | 'over';
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalShots[];
  aim: { dx: number; dy: number } | null;   // the swipe being made, in u: the finger's vector from where it went down
}

const NET = PAL.navy;
const MESH = PAL.slate;

// ---------------------------------------------------------------- the crowd
const SHIRTS = [PAL.bad, PAL.bad, PAL.bad, PAL.snow, PAL.snow, PAL.snow, PAL.blue, PAL.yellow];
const SKINS = [PAL.skin1d, PAL.skin2d, PAL.skin3, PAL.skin4, PAL.hairBlack, PAL.hairBrown, PAL.hairBlack, PAL.skin2];
const RAMPS = SHIRTS.map((c) => teamRamp(c));

function hash(i: number, j: number): number {
  let h = Math.imul(i + 1, 374761393) ^ Math.imul(j + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type Mood = { kind: 'idle' | 'cheer' | 'groan'; since: number };
const CHEER_MS = 2400;
const GROAN_MS = 1600;

// What the crowd is doing: it reacts to the latest ball that has crossed the line.
export function moodOf(shots: Shot[], now: number): Mood {
  let last: Shot | null = null;
  for (const s of shots) if (s.crossAt <= now && (!last || s.crossAt > last.crossAt)) last = s;
  if (!last) return { kind: 'idle', since: 0 };
  const since = now - last.crossAt;
  if (last.outcome === 'goal' && since < CHEER_MS) return { kind: 'cheer', since };
  if (last.outcome !== 'goal' && since < GROAN_MS) return { kind: 'groan', since };
  return { kind: 'idle', since: 0 };
}

const COL_W = 4;
const ROW_H = 6;
const CROWD_Y0 = 8;

// The fans: a grid of little figures filling the box. Idle they ripple; on a goal they leap with their arms up and the
// cameras flash; on a save or a miss they sink and put their heads in their hands.
export function drawCrowd(c: C, x0: number, y0: number, w: number, h: number, mood: Mood, t: number): void {
  const cols = Math.floor(w / COL_W);
  const rows = Math.floor(h / ROW_H);
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      const q = hash(i, r);
      const ramp = RAMPS[Math.floor(hash(r, i + 50) * RAMPS.length)]!;
      const skin = SKINS[Math.floor(q * SKINS.length)]!;
      const x = x0 + i * COL_W + (r % 2) * 2 - 1;
      let y = y0 + r * ROW_H;
      let shirt = ramp.dark;
      let sink = 0;
      let arms = 0;
      let hands = false;
      let dx = 0;
      if (mood.kind === 'idle') {
        if (Math.sin(i * 0.45 - t / 260 + r * 0.3) > 0.9) y -= 1;
      } else if (mood.kind === 'cheer') {
        const fade = mood.since < 1500 ? 1 : 1 - (mood.since - 1500) / (CHEER_MS - 1500);
        if (q < 0.25 + 0.75 * fade) {
          y -= Math.round(Math.abs(Math.sin(mood.since / 150 + q * 9)) * 3);
          shirt = ramp.light;
          arms = Math.sin(mood.since / 110 + q * 20) > 0 ? 3 : 2;
        } else if (Math.sin(i * 0.45 - t / 260 + r * 0.3) > 0.9) y -= 1;
      } else {
        const fade = mood.since < 1100 ? 1 : 1 - (mood.since - 1100) / (GROAN_MS - 1100);
        if (q < 0.2 + 0.8 * fade) {
          sink = 2;
          hands = q > 0.3;
          dx = q > 0.7 ? (Math.floor(mood.since / 160) % 2 ? 1 : -1) : 0;
        }
      }
      y += sink;
      const bx = x + dx;
      rect(c, bx, y + 2, 3, 3 - sink, shirt);
      rect(c, bx, y, 3, 2, skin);
      if (arms) {
        rect(c, bx - 1, y + 2 - arms, 1, arms, skin);
        rect(c, bx + 3, y + 2 - arms, 1, arms, skin);
      }
      if (hands) {
        rect(c, bx - 1, y, 5, 2, PAL.skin1);
        rect(c, bx, y + 2, 3, 1, ramp.light);
      }
    }
  }
  // cameras flashing in the stands on a goal
  if (mood.kind === 'cheer' && mood.since < 1800) {
    const frame = Math.floor(mood.since / 70);
    const n = mood.since < 1000 ? 16 : 7;
    for (let k = 0; k < n; k++) {
      const fx = x0 + Math.floor(hash(k, frame) * (w - 4)) + 1;
      const fy = y0 + Math.floor(hash(frame, k + 90) * (h - 4)) + 1;
      rect(c, fx, fy, 1, 1, PAL.white);
      if (hash(k + 5, frame + 2) > 0.5) {
        rect(c, fx - 1, fy, 3, 1, PAL.white);
        rect(c, fx, fy - 1, 1, 3, PAL.white);
      }
    }
  }
}

// ---------------------------------------------------------------- the still scenery, drawn once into two layers
const layers = new Map<string, HTMLCanvasElement>();
function layer(key: string, draw: (c: C) => void): HTMLCanvasElement | null {
  let l = layers.get(key) ?? null;
  if (!l) {
    if (typeof document === 'undefined') return null;
    l = document.createElement('canvas');
    l.width = PX_W;
    l.height = 320;
    const lc = l.getContext('2d');
    if (!lc) return null;
    draw(lc);
    layers.set(key, l);
  }
  return l;
}
function through(c: C, key: string, draw: (c: C) => void): void {
  const l = layer(key, draw);
  if (l) c.drawImage(l, 0, 0);
  else draw(c);
}

// The back of the stand: dark concrete steps, and floodlight masts at its two ends.
function drawStandBase(c: C): void {
  rect(c, 0, 0, PX_W, 320, PAL.night);
  for (let y = 0, i = 0; y < STAND_BOTTOM; y += ROW_H, i++) {
    rect(c, 0, y + ROW_H - 1, PX_W, 1, i % 2 ? PAL.indigo : PAL.navy);
    rect(c, 0, y, PX_W, ROW_H - 1, i % 2 ? PAL.navy : PAL.night);
  }
}

// Boards, the pitch in perspective and the back of the net.
function drawPitch(c: C): void {
  // advertising boards: coloured panels, a stripe or a block of "logo" each
  const cols = [PAL.bad, PAL.blue, PAL.yellow, PAL.teal, PAL.pink, PAL.orange];
  rect(c, 0, STAND_BOTTOM, PX_W, 1, PAL.ink);
  for (let x = 0, i = 0; x < PX_W; x += 30, i++) {
    const col = cols[i % cols.length]!;
    rect(c, x, STAND_BOTTOM + 1, 29, BOARDS_BOTTOM - STAND_BOTTOM - 3, col);
    rect(c, x + 3, STAND_BOTTOM + 5, 23, 2, PAL.white);
    rect(c, x + 3, STAND_BOTTOM + 8, 12 + (i % 3) * 3, 2, PAL.ink);
    rect(c, x + 29, STAND_BOTTOM + 1, 1, BOARDS_BOTTOM - STAND_BOTTOM - 3, PAL.ink);
  }
  rect(c, 0, BOARDS_BOTTOM - 2, PX_W, 2, PAL.ink);
  // the grass in lanes that run to the vanishing point
  const LANE_M = 3.66;
  rect(c, 0, BOARDS_BOTTOM, PX_W, 320 - BOARDS_BOTTOM, PAL.grass);
  for (let y = BOARDS_BOTTOM; y < 320; y++) {
    const s = 2280 / (2 * y + 1 - HORIZON);
    const pxPerM = ((GX1 - GX0) / 7.32) * (S_GOAL / s);
    const light = PX_W / 2;
    for (let j = -12; j <= 12; j++) {
      if (((j % 2) + 2) % 2 === 0) continue;
      const a = Math.round(light + (j * LANE_M - LANE_M / 2) * pxPerM);
      const b = Math.round(light + (j * LANE_M + LANE_M / 2) * pxPerM);
      const l = Math.max(0, a);
      const r = Math.min(PX_W, b);
      if (r > l) rect(c, l, y, r - l, 1, PAL.grassD);
    }
  }
  // the lines: the goal line and the six-yard line, and the spot
  const sixY = Math.round((HORIZON + 2280 / (S_GOAL - 5.5)) / 2);
  rect(c, 0, LINE_Y, PX_W, 1, PAL.snow);
  rect(c, 0, sixY, PX_W, 1, PAL.snow);
  rect(c, SPOT_PX.x - 3, SPOT_PX.y + 8, 7, 2, PAL.snow);
  // the back of the net: a darker panel inside the frame with the side and roof nets running to it
  const bx0 = px(180 - 126 * (S_GOAL / (S_GOAL + 2)));
  const bx1 = px(180 + 126 * (S_GOAL / (S_GOAL + 2)));
  const by1 = Math.round((HORIZON + 2280 / (S_GOAL + 2)) / 2);
  const by0 = by1 - Math.round((LINE_Y - GTOP) * (S_GOAL / (S_GOAL + 2)));
  rect(c, GX0, GTOP, GX1 - GX0, LINE_Y - GTOP, PAL.ink);
  rect(c, bx0, by0, bx1 - bx0, by1 - by0, NET);
  for (let x = bx0 + 2; x < bx1; x += 4) rect(c, x, by0, 1, by1 - by0, MESH);
  for (let y = by0 + 2; y < by1; y += 4) rect(c, bx0, y, bx1 - bx0, 1, MESH);
  line(c, GX0, GTOP, bx0, by0, MESH);
  line(c, GX1 - 1, GTOP, bx1 - 1, by0, MESH);
  line(c, GX0, LINE_Y, bx0, by1, MESH);
  line(c, GX1 - 1, LINE_Y, bx1 - 1, by1, MESH);
  line(c, GX0 + 1, GTOP, bx0 + 1, by0, MESH);
  line(c, GX1 - 2, GTOP, bx1 - 2, by0, MESH);
}

function drawFloodlights(c: C): void {
  for (const x of [5, PX_W - 7]) {
    rect(c, x, 22, 2, 70, PAL.steel);
    rect(c, x - 4, 16, 10, 6, PAL.charcoal);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) rect(c, x - 3 + i * 3, 17 + j * 3, 2, 2, PAL.yellow);
    dither(c, x - 7, 12, 16, 3, PAL.night, PAL.indigo);
  }
}

function drawFrame(c: C): void {
  rect(c, GX0 - 3, GTOP - 3, GX1 - GX0 + 6, 4, PAL.ink);
  rect(c, GX0 - 3, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX1 - 1, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX0 - 2, GTOP - 2, GX1 - GX0 + 4, 2, PAL.snow);
  rect(c, GX0 - 2, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
  rect(c, GX1, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
}

function drawKeeper(c: C, look: KeeperLook, x: number, line: number, view: 'front'): void {
  shadow(c, x, line + 1, look.anim === 'keeperDown' ? 22 : 14);
  drawCharacter(c, x, line, { character: 'npc', colour: KEEPER_COLOUR, anim: look.anim, t: look.t, view, facing: look.facing, prop: 'gloves' });
}

// A ball of any size: the kit's sprites up to 9 px, a drawn one above.
function ballAtPx(c: C, cx: number, cy: number, dia: number, ghost: boolean): void {
  if (dia <= 9 || ghost) {
    drawProp(c, cx, cy, { kind: 'football', size: Math.min(9, dia), ...(ghost ? { ghost: true as const } : {}) });
    return;
  }
  const r = (dia - 1) / 2;
  circle(c, cx, cy, r, PAL.ink);
  circle(c, cx, cy, r - 1, PAL.snow);
  rect(c, cx - r + 2, cy + r - 3, 2 * r - 3, 1, PAL.silver);
  rect(c, cx - r + 4, cy + r - 2, 2 * r - 7, 1, PAL.silver);
  rect(c, cx - 1, cy - 1, 3, 3, PAL.ink);
  const o = Math.round(r * 0.62);
  for (const [ox, oy] of [[-o, -o + 1], [o - 1, -o + 1], [-o, o - 2], [o - 1, o - 2]] as const) rect(c, cx + ox, cy + oy, 2, 2, PAL.charcoal);
}

// The ball at its flight position and its shadow on the grass: a dithered ghost for a rival's.
function drawBall(c: C, s: Shot, now: number, ghost: boolean): void {
  const b = ballAt(s, now);
  const x = Math.round(b.x / 2);
  const y = Math.round(b.y / 2);
  if (!ghost && b.f < 1) {
    // the ball's shadow on the ground under it, on the same screen line
    const txg = SPOT.x + (s.tx - SPOT.x) * ((SPOT.y - GOAL.line) / (SPOT.y - s.ty));
    const gy = HORIZON + 2280 / sAt(b.f);
    const gx = SPOT.x + (txg - SPOT.x) * ((SPOT.y - gy) / (SPOT.y - GOAL.line));
    shadow(c, Math.round(gx / 2), Math.round(gy / 2), Math.max(3, b.dia));
  }
  ballAtPx(c, x, y, b.dia, ghost);
}

// A word at 2x on a solid panel, centred.
function callout(c: C, cx: number, top: number, str: string, colour: string): void {
  const w = textWidth(str, 2) + 8;
  const x = Math.round(cx - w / 2);
  panel(c, x, top, w, 21, { raised: true });
  text(c, str, x + 4, top + 3, { scale: 2, colour });
}

function drawPips(c: C, shots: Shot[], now: number): void {
  const w = 8;
  const gap = 2;
  const x0 = Math.round((PX_W - (SHOTS * w + (SHOTS - 1) * gap)) / 2);
  for (let i = 0; i < SHOTS; i++) {
    const s = shots[i];
    const done = s && now >= s.crossAt;
    const x = x0 + i * (w + gap);
    rect(c, x, 18, w, 6, PAL.ink);
    rect(c, x + 1, 19, w - 2, 4, done ? (s.outcome === 'goal' ? PAL.good : PAL.bad) : s ? PAL.white : PAL.slate);
  }
}

export function drawPhone(c: C, v: PhoneView): void {
  const { shots } = v;
  const last = shots[shots.length - 1];

  // hit-stop: the picture holds for three frames as the boot meets the ball
  let now = v.t;
  if (last && now >= last.kt && now < last.kt + HITSTOP_MS) now = last.kt;

  // a shake scaled by the power of the strike
  const sinceKick = last ? v.t - last.kt : -1;
  const power = last ? powerOf(last) : 0;
  const amp = power < 0.1 ? 0 : power < 0.6 ? 1 : 2;
  c.save();
  if (amp && sinceKick >= 0 && sinceKick < SHAKE_MS) {
    const n = Math.floor(sinceKick / 34);
    c.translate(n % 2 === 0 ? amp : -amp, n % 3 === 0 ? -1 : 0);
  }
  // the stand and its fans, then the boards, the pitch and the back of the net in front of them
  through(c, 'stand', drawStandBase);
  drawCrowd(c, 0, CROWD_Y0, PX_W, STAND_BOTTOM - CROWD_Y0, moodOf(shots, now), now);
  through(c, 'pitch', drawPitch);
  drawFloodlights(c);

  // the net bulging where a goal went in, and a flash across the mouth
  const sinceGoal = last && last.outcome === 'goal' ? now - last.crossAt : -1;
  if (last && sinceGoal >= 0 && sinceGoal < 2 * RIPPLE_MS) {
    const grow = Math.sin((Math.min(1, sinceGoal / (2 * RIPPLE_MS)) * Math.PI));
    const r = Math.round(3 + 9 * grow);
    const ball = ballAt(last, now);
    const bx = Math.max(GX0, Math.min(GX1, px(ball.x)));
    const by = Math.max(GTOP, Math.min(LINE_Y, px(ball.y)));
    const x0 = Math.max(GX0, bx - r);
    const y0 = Math.max(GTOP, by - r);
    const x1 = Math.min(GX1, bx + r);
    const y1 = Math.min(LINE_Y, by + r);
    dither(c, x0, y0, x1 - x0, y1 - y0, NET, PAL.slate);
    if (r > 4) circle(c, bx, by, r, PAL.snow, false);
    if (sinceGoal < FLASH_MS) dither(c, GX0, GTOP, GX1 - GX0, LINE_Y - GTOP, NET, PAL.snow);
  }

  // the keeper, then the balls (a ball that has gone into the net is behind him)
  const look = keeperLook(v.seed, shots, now);
  const inNet = !!last && last.outcome === 'goal' && now > last.crossAt && now < v.readyAt;
  if (inNet) drawBall(c, last, now, false);
  drawKeeper(c, look, px(look.x), KEEPER_BASE_Y, 'front');
  for (const r of v.rivals) {
    const s = r.shots[r.shots.length - 1];
    if (s && now >= s.kt && now < s.crossAt + 300) drawBall(c, s, now, true);
  }
  const rest = last && !inNet && (now < last.kt || (last.outcome === 'goal' ? now < v.readyAt : now < last.crossAt + (last.outcome === 'saved' ? 650 : 400)));
  if (rest) {
    if (now > last.kt && now < last.kt + 0.85 * last.flight) { // the trail fades before the line, so nothing smudges the keeper there
      for (const lag of TRAIL) if (now - lag > last.kt) drawBall(c, last, now - lag, true);
    }
    drawBall(c, last, now, false);
  } else if (v.phase === 'ready' || (shots.length < SHOTS && now >= v.readyAt)) ballAtPx(c, SPOT_PX.x, SPOT_PX.y, 15, false);
  drawFrame(c);

  // the swipe being made: a dotted line from the ball the way the finger is going, as long as the swipe
  if (v.aim && isShotSwipe(v.aim.dx, v.aim.dy) && v.phase === 'playing' && now >= v.readyAt) {
    const len = Math.hypot(v.aim.dx, v.aim.dy) / 2;
    const ux = v.aim.dx / 2 / len;
    const uy = v.aim.dy / 2 / len;
    for (let d = 8; d <= len + 4; d += 5) {
      const x = Math.round(SPOT_PX.x + ux * d);
      const y = Math.round(SPOT_PX.y + uy * d);
      rect(c, x - 1, y - 1, 3, 3, PAL.ink);
      rect(c, x, y, 2, 2, PAL.white);
    }
  }

  // you, beside the ball: a step up to it and the strike
  const since = last ? now - last.crossAt : -1;
  let anim: 'idle' | 'cheer' | 'slump' | 'kickRunUp' | 'kick' = 'idle';
  let t = now;
  let lunge = 0;
  if (last && now >= last.kt - WINDUP_MS && now < last.kt) {
    anim = 'kickRunUp';
    t = now - (last.kt - WINDUP_MS);
    lunge = 8 * ((now - (last.kt - WINDUP_MS)) / WINDUP_MS);
  } else if (last && now >= last.kt && since < 0) {
    anim = 'kick';
    t = now - last.kt;
    lunge = 8 * (1 - Math.min(1, t / 500));
  } else if (last && since >= 0 && since < WORD_MS) {
    anim = last.outcome === 'goal' ? 'cheer' : 'slump';
    t = since;
  }
  drawCharacter(c, SPOT_PX.x - 26 + Math.round(lunge), SPOT_PX.y + 14 - Math.round(lunge / 2), {
    character: v.me.character as CharacterId, colour: v.me.colour, anim, t, view: 'back', scale: 2,
  });
  c.restore();

  // one word at a time
  if (last && since >= 0 && since < WORD_MS) {
    const w = WORDS[last.outcome];
    callout(c, 90, 146, w.word, w.colour);
  }

  drawPips(c, shots, now);
  drawRivalStrip(c, 4, 2, v.rows, v.me.id, { direction: 'higher-wins', tieWithin: 'text', gapText: (d) => String(Math.round(d / 10000)) });
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 212, h: 164 };
const SK = 1;
const SX = (u: number): number => Math.round(106 + (u - 180) * SK);
const SY = (u: number): number => Math.round(18 + (u - GOAL.top) * SK);
const S_LINE = SY(GOAL.line);
const S_SPOT = { x: SX(180), y: 112 };

export interface StageRow { player: MinigamePlayer; shots: Shot[]; goals: number; tag: string }

export function initialsFor(players: Array<{ id: string; name: string }>): Map<string, string> {
  const first = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
  const count = new Map<string, number>();
  for (const p of players) count.set(first(p), (count.get(first(p)) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const p of players) {
    const letters = Array.from(p.name.trim().toUpperCase());
    out.set(p.id, (count.get(first(p)) ?? 0) > 1 ? letters.slice(0, 2).join('') || '?' : first(p));
  }
  return out;
}

export function drawStageWorld(c: C, v: { seed: number; t: number; board: StageRow[] }): void {
  const now = v.t;
  rect(c, 0, 0, STAGE_WORLD.w, STAGE_WORLD.h, PAL.night);
  for (let y = 1, i = 0; y < 116; y += 12, i++) rect(c, 0, y, STAGE_WORLD.w, Math.min(12, 116 - y), i % 2 ? PAL.grassD : PAL.grass);
  const x0 = SX(GOAL.l);
  const x1 = SX(GOAL.r);
  const top = SY(GOAL.top);
  rect(c, x0, top, x1 - x0, S_LINE - top, NET);
  rect(c, x0 - 2, S_LINE, x1 - x0 + 4, 1, PAL.snow);
  rect(c, x0 - 3, top - 3, x1 - x0 + 6, 4, PAL.ink);
  rect(c, x0 - 3, top - 3, 4, S_LINE - top + 4, PAL.ink);
  rect(c, x1 - 1, top - 3, 4, S_LINE - top + 4, PAL.ink);
  rect(c, x0 - 2, top - 2, x1 - x0 + 4, 2, PAL.snow);
  rect(c, x0 - 2, top - 2, 2, S_LINE - top + 3, PAL.snow);
  rect(c, x1, top - 2, 2, S_LINE - top + 3, PAL.snow);

  const sway = keeperLook(v.seed, [], now);
  drawKeeper(c, { ...sway, anim: 'keeperSet' }, SX(sway.x), S_LINE + 1, 'front');

  // every ball in the air, and those that have just landed
  for (const r of v.board) {
    const s = r.shots[r.shots.length - 1];
    if (!s || now < s.kt || now >= s.crossAt + 300) continue;
    const f = Math.min((now - s.kt) / s.flight, 1.25);
    const bx = S_SPOT.x + (SX(s.tx) - S_SPOT.x) * f;
    const by = S_SPOT.y + (SY(s.ty) - S_SPOT.y) * f;
    const size = f < 0.4 ? 5 : f < 0.8 ? 3 : 3;
    drawProp(c, Math.round(bx), Math.round(by), { kind: 'football', size, ghost: true });
  }

  const rows = v.board;
  const cols = rows.length > 6 ? 2 : 1;
  const per = cols === 2 ? Math.ceil(rows.length / 2) : rows.length;
  const colW = cols === 2 ? 104 : 208;
  const pitch = Math.min(9, Math.floor(46 / Math.max(1, per)));
  const tagged = rows.some((q) => q.tag.length > 1);
  rows.forEach((r, i) => {
    const col = cols === 2 ? Math.floor(i / per) : 0;
    const row = cols === 2 ? i % per : i;
    const rx = 2 + col * (colW + 2);
    const y = 118 + row * pitch;
    const ty = y + Math.floor((pitch - 8) / 2);
    rect(c, rx, y, colW, pitch - 1, PAL.navy);
    text(c, r.tag, rx + 2, ty, { colour: teamRamp(r.player.colour).light });
    const pw = cols === 2 ? 6 : 12;
    const px0 = rx + (tagged ? 15 : 10);
    for (let j = 0; j < SHOTS; j++) {
      const s = r.shots[j];
      const done = s && now >= s.crossAt;
      rect(c, px0 + j * (pw + 1), y + 1, pw, Math.max(2, pitch - 3), done ? (s.outcome === 'goal' ? PAL.good : PAL.bad) : PAL.slate);
    }
    text(c, String(r.goals), rx + colW - 2, ty, { align: 'right', colour: PAL.white });
  });
}
