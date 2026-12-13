// Penalty Kick drawing: the phone (the goal seen from behind the ball, your keeper-beating swipe, rivals' shots as
// dithered ghost balls) and the stage world (the goal face-on, every player's balls, a row of eight pips each).
// Everything is whole art pixels from the pixel kit and a function of game time and the shots; nothing here is judged.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, drawGestureHint, drawProp, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import type { CharacterId } from '../../shared/characters';
import { GOAL, SHOTS, SPOT, aimOf, ballAt, keeperLook, type KeeperLook, type Outcome, type Shot } from './logic';

type C = CanvasRenderingContext2D;

const px = (u: number): number => Math.round(u / 2);
export const GX0 = px(GOAL.l);     // 30
export const GX1 = px(GOAL.r);     // 150
export const GTOP = px(GOAL.top);  // 95
export const LINE_Y = px(GOAL.line); // 155
const SPOT_PX = { x: px(SPOT.x), y: px(SPOT.y) };
const KEEPER_COLOUR = PAL.orange;
const WORD_MS = 900;
const RIPPLE_MS = 420;
const FLASH_MS = 130;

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
  drag: { sx: number; sy: number; cx: number; cy: number } | null;
  hint: boolean;
  readyMs: number;
}

const NET = PAL.indigo;

function drawScene(c: C): void {
  rect(c, 0, 0, PX_W, 320, PAL.night);
  rect(c, 0, 28, PX_W, 32, PAL.indigo);
  dither(c, 0, 52, PX_W, 8, PAL.indigo, PAL.navy);
  rect(c, 0, 60, PX_W, 1, PAL.slate);
  for (let y = 61, i = 0; y < 320; y += 14, i++) rect(c, 0, y, PX_W, Math.min(14, 320 - y), i % 2 ? PAL.grassD : PAL.grass);
  rect(c, GX0, GTOP, GX1 - GX0, LINE_Y - GTOP, NET);
  rect(c, GX0 - 2, LINE_Y, GX1 - GX0 + 4, 1, PAL.snow);
  rect(c, GX0 - 3, GTOP - 3, GX1 - GX0 + 6, 4, PAL.ink);
  rect(c, GX0 - 3, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX1 - 1, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX0 - 2, GTOP - 2, GX1 - GX0 + 4, 2, PAL.snow);
  rect(c, GX0 - 2, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
  rect(c, GX1, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
  rect(c, SPOT_PX.x - 1, SPOT_PX.y + 6, 3, 1, PAL.snow);
}

function drawKeeper(c: C, look: KeeperLook, x: number, line: number, view: 'front'): void {
  shadow(c, x, line + 1, look.anim === 'keeperDown' ? 22 : 14);
  drawCharacter(c, x, line, { character: 'npc', colour: KEEPER_COLOUR, anim: look.anim, t: look.t, view, facing: look.facing, prop: 'gloves' });
}

// The ball at its flight position: a dithered ghost for a rival's.
function drawBall(c: C, s: Shot, now: number, ghost: boolean): void {
  const b = ballAt(s, now);
  drawProp(c, Math.round(b.x / 2), Math.round(b.y / 2), { kind: 'football', size: b.size, ...(ghost ? { ghost: true as const } : {}) });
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
  const now = v.t;
  const last = shots[shots.length - 1];

  // a short shake as a goal goes in
  const sinceGoal = last && last.outcome === 'goal' ? now - last.crossAt : -1;
  c.save();
  if (sinceGoal >= 0 && sinceGoal < 200) c.translate(Math.floor(sinceGoal / 50) % 2 === 0 ? 1 : -1, 0);
  drawScene(c);

  // the net bulging where a goal went in, and a flash across the mouth
  if (last && last.outcome === 'goal' && sinceGoal >= 0) {
    if (sinceGoal < RIPPLE_MS) {
      const ring = 3 + Math.floor(sinceGoal / 110) * 3;
      for (const r of [ring, ring - 3]) if (r > 1) circle(c, px(last.tx), px(last.ty), r, PAL.slate, false);
    }
    if (sinceGoal < FLASH_MS) dither(c, GX0, GTOP, GX1 - GX0, LINE_Y - GTOP, NET, PAL.snow);
  }

  // the keeper, then the balls
  const look = keeperLook(v.seed, shots, now);
  drawKeeper(c, look, px(look.x), LINE_Y + 1, 'front');
  for (const r of v.rivals) {
    const s = r.shots[r.shots.length - 1];
    if (s && now >= s.kt && now < s.crossAt + 300) drawBall(c, s, now, true);
  }
  const rest = last && now >= last.kt && (last.outcome === 'goal' || last.outcome === 'saved' ? now < v.readyAt : now < last.crossAt + 400);
  if (rest) drawBall(c, last, now, false);
  else if (v.phase === 'ready' || (shots.length < SHOTS && now >= v.readyAt)) drawProp(c, SPOT_PX.x, SPOT_PX.y, { kind: 'football', size: 9 });

  // you, behind the ball
  const since = last ? now - last.crossAt : -1;
  const anim = last && since >= 0 && since < WORD_MS ? (last.outcome === 'goal' ? 'cheer' : 'slump') : 'idle';
  drawCharacter(c, SPOT_PX.x, 306, { character: v.me.character as CharacterId, colour: v.me.colour, anim, t: since >= 0 ? since : now, view: 'back' });

  // the swipe being made: a dotted line from the touch, and where it would send the ball
  if (v.drag) {
    const { sx, sy, cx, cy } = v.drag;
    const n = Math.floor(Math.hypot(cx - sx, cy - sy) / 6);
    for (let i = 1; i <= n; i++) rect(c, Math.round((sx + ((cx - sx) * i) / n) / 2), Math.round((sy + ((cy - sy) * i) / n) / 2), 1, 1, PAL.white);
    const aim = aimOf(cx - sx, cy - sy);
    if (aim) {
      const x = px(aim.tx);
      const y = px(aim.ty);
      rect(c, x - 3, y - 1, 7, 3, PAL.ink);
      rect(c, x - 1, y - 3, 3, 7, PAL.ink);
      rect(c, x - 2, y, 5, 1, PAL.yellow);
      rect(c, x, y - 2, 1, 5, PAL.yellow);
    }
  }
  c.restore();

  // the hand, until the first swipe
  if (v.hint) drawGestureHint(c, 'hold-drag-release', 90, 224, v.phase === 'ready' ? v.readyMs : now);

  // one word at a time
  if (last && since >= 0 && since < WORD_MS) {
    const w = WORDS[last.outcome];
    callout(c, 90, 176, w.word, w.colour);
  }

  drawPips(c, shots, now);
  drawRivalStrip(c, 4, 2, v.rows, v.me.id, { direction: 'higher-wins', tieWithin: 'text', gapText: (d) => String(Math.round(d / 10000)) });
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 212, h: 164 };
const SK = 0.7;
const SX = (u: number): number => Math.round(22 + (u - GOAL.l) * SK);
const SY = (u: number): number => Math.round(14 + (u - GOAL.top) * SK);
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
