// Home Run Derby drawing: the phone (the view from behind the plate, one readout, the word) and the stage's stadium.
// Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function of the state and the game
// clock.
//
// Layout of the phone (px, 180 x 320; logic units are twice that): the readout and the rival strip y 0..22; sky y
// 22..109; the pitcher at y 130 (far); the plate y 251; the catcher and the batter beside the plate at about y 262;
// the band under them y 273..302 holds the word.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, drawGestureHint, line, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  PITCHES, SWING_MS, WINDUP_MS, arrivalAt, flightFraction, hrOf, isHr, pitchAt, releaseAt, windupStart, wordsOf,
  type BaseballState, type Hit, type Swing,
} from './logic';

type C = CanvasRenderingContext2D;

const deg = (a: number): number => (a * Math.PI) / 180;
const FENCE_FT = 400;

// ---------------------------------------------------------------- the field map (the stage's view from above)
export interface MapXf {
  cx: number;      // home plate, px
  cy: number;
  xs: number;      // px per foot sideways
  ys: number;      // px per foot out
}
export function spot(m: MapXf, feet: number, angle: number): { x: number; y: number } {
  return { x: Math.round(m.cx + Math.sin(deg(angle)) * feet * m.xs), y: Math.round(m.cy - Math.cos(deg(angle)) * feet * m.ys) };
}

// The fan of the field from above: grass between the foul lines out to the fence, a dirt infield, the bases.
function drawFan(c: C, m: MapXf, top: number): void {
  const ratio = m.xs / m.ys;
  for (let y = top; y <= m.cy; y++) {
    const dy = m.cy - y;
    const reach = FENCE_FT * m.ys;
    if (dy > reach) continue;
    const ell = FENCE_FT * m.xs * Math.sqrt(Math.max(0, 1 - (dy / reach) ** 2));
    const hw = Math.min(dy * ratio + 1, ell);
    rect(c, Math.round(m.cx - hw), y, Math.round(hw * 2) + 1, 1, Math.floor((y - top) / 4) % 2 === 0 ? PAL.grassD : PAL.grass);
    if (dy <= 90 * m.ys) {
      const dw = Math.min(hw, dy * ratio * 0.9 + 1);
      rect(c, Math.round(m.cx - dw), y, Math.round(dw * 2) + 1, 1, PAL.dirt);
    }
  }
  line(c, m.cx, m.cy, spot(m, FENCE_FT, -45).x, spot(m, FENCE_FT, -45).y, PAL.snow);
  line(c, m.cx, m.cy, spot(m, FENCE_FT, 45).x, spot(m, FENCE_FT, 45).y, PAL.snow);
  for (let a = -45; a <= 45; a += 1) {
    const p = spot(m, FENCE_FT, a);
    rect(c, p.x, p.y - 1, 1, 2, PAL.yellow);
  }
  rect(c, m.cx - 1, m.cy - 1, 3, 3, PAL.snow);
}

// ---------------------------------------------------------------- the phone's view
const PLATE_Y = 251;
const BATTER = { x: 58, y: 262 };
const CATCHER = { x: 90, y: 271 };
const PITCHER = { x: 90, y: 130 };
const HAND = { x: 95, y: 118 };
const AIM = { x: 90, y: 236 };
const BAND_Y = 273;

export interface PhoneView {
  s: BaseballState;
  t: number;              // the frame's game time (0 in the ready state)
  now: number;            // game time right now (continuous)
  clock: number;          // runs in the countdown too
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: Array<{ player: MinigamePlayer; hits: Hit[] }>;
}

function drawScene(c: C): void {
  rect(c, 0, 22, PX_W, 87, PAL.night);
  dither(c, 0, 100, PX_W, 9, PAL.night, PAL.indigo);
  rect(c, 0, 109, PX_W, 211, PAL.grassD);
  for (let y = 112; y < 320; y += 24) rect(c, 0, y, PX_W, 12, PAL.grass);
  rect(c, 76, 129, 28, 4, PAL.dirt);
  rect(c, 80, 127, 20, 2, PAL.dirt);
  rect(c, 80, 133, 20, 90, PAL.dirtD);
  rect(c, 60, 222, 60, 52, PAL.dirt);
  rect(c, 56, 226, 68, 44, PAL.dirt);
  dither(c, 56, 270, 68, 4, PAL.dirt, PAL.dirtD);
  rect(c, 85, PLATE_Y, 11, 3, PAL.snow);
  rect(c, 86, PLATE_Y + 3, 9, 2, PAL.snow);
  rect(c, 88, PLATE_Y + 5, 5, 1, PAL.snow);
}

// The ball's position and size at a fraction of its flight, from the pitcher's hand to the plate. Size steps 3, 4, 5.
export function ballAt(f: number): { x: number; y: number; size: number } {
  return {
    x: Math.round(HAND.x + (AIM.x - HAND.x) * f),
    y: Math.round(HAND.y + (AIM.y - HAND.y) * f),
    size: f < 0.4 ? 3 : f < 0.75 ? 4 : 5,
  };
}

function drawBall(c: C, b: { x: number; y: number; size: number }): void {
  const r = Math.floor(b.size / 2);
  rect(c, b.x - r - 1, b.y - r - 1, b.size + 2, b.size + 2, PAL.ink);
  rect(c, b.x - r, b.y - r, b.size, b.size, PAL.white);
}

const DEMO_LOOP = 2200;   // the ready state's ghost pitch: a windup, then a ball
const DEMO_FLIGHT = 560;

function pitcherAnim(v: PhoneView): { anim: 'idle' | 'pitchWindup' | 'pitch'; t: number } {
  if (v.phase === 'ready') {
    const p = (v.clock + 500) % DEMO_LOOP;
    return p < WINDUP_MS ? { anim: 'pitchWindup', t: p } : p < WINDUP_MS + 700 ? { anim: 'pitch', t: p - WINDUP_MS } : { anim: 'idle', t: p };
  }
  const k = pitchAt(v.t);
  if (k < 0) return { anim: 'idle', t: v.clock };
  if (v.t < releaseAt(k)) return { anim: 'pitchWindup', t: v.t - windupStart(k) };
  if (v.t < releaseAt(k) + 700) return { anim: 'pitch', t: v.t - releaseAt(k) };
  return { anim: 'idle', t: v.clock };
}

function batterAnim(v: PhoneView): { anim: 'batStance' | 'batSwing' | 'cheer' | 'slump'; t: number } {
  if (v.phase === 'ready') return { anim: 'batStance', t: v.clock };
  let last: Swing | null = null;
  for (const sw of v.s.swings) if (sw && (sw.touch !== null || sw.resolved) && (!last || sw.resolveAt > last.resolveAt)) last = sw;
  if (last) {
    if (last.touch !== null && v.now - last.touch < 700) return { anim: 'batSwing', t: Math.max(0, v.now - last.touch) };
    const since = v.now - last.resolveAt;
    if (since >= 0 && since < 1200 && last.resolved) {
      if (last.kind === 'hr') return { anim: 'cheer', t: since };
      if (last.kind === 'miss') return { anim: 'slump', t: since };
    }
  }
  return { anim: 'batStance', t: v.clock };
}

// ---------------------------------------------------------------- the word, the flash, the balls out
const WORD_SHOW_MS = 1200;
const FLASH_MS = 260;
const ARC_MS = 700;        // a ball flying out
const RIVAL_ARC_MS = 900;

// The word, in the band under the batter: never over the ball's path.
function drawWord(c: C, sw: Swing, now: number): void {
  const age = now - sw.resolveAt;
  if (age < 0 || age > WORD_SHOW_MS) return;
  const w = wordsOf(sw);
  const colour = sw.kind === 'hr' ? PAL.good : sw.kind === 'hit' ? PAL.yellow : PAL.bad;
  const width = Math.max(textWidth(w.top, 2), textWidth(w.side, 1)) + 10;
  const h = w.side ? 29 : 18;
  const x = Math.round((PX_W - width) / 2);
  panel(c, x, BAND_Y, width, h, { raised: true });
  text(c, w.top, 90, BAND_Y + 3, { scale: 2, colour, align: 'center' });
  if (w.side) text(c, w.side, 90, BAND_Y + 19, { colour: PAL.white, align: 'center' });
}

// A ball hit up the field: from the plate over the pitcher, the farther the higher.
function arcAt(feet: number, angle: number, g: number): { x: number; y: number; size: number } {
  const x = 90 + Math.sin(deg(angle)) * feet * 0.16 * g;
  const y = PLATE_Y - g * feet * 0.4 - Math.sin(g * Math.PI) * 24;
  return { x: Math.round(x), y: Math.round(y), size: g < 0.4 ? 5 : g < 0.75 ? 3 : 2 };
}

// A rival's ball: dithered (every other pixel), in their colour.
function drawGhostBall(c: C, b: { x: number; y: number }, colour: string): void {
  const ramp = teamRamp(colour);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i + j) % 2 === 0) rect(c, b.x - 1 + i, b.y - 1 + j, 1, 1, ramp.light);
}

// ---------------------------------------------------------------- the phone
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const k = v.phase === 'ready' ? -1 : pitchAt(v.t);

  drawScene(c);

  const pa = pitcherAnim(v);
  shadow(c, PITCHER.x, PITCHER.y + 1, 14);
  drawCharacter(c, PITCHER.x, PITCHER.y, { character: 'npc', colour: PAL.charcoal, anim: pa.anim, t: pa.t, view: 'front', size: 'normal' });
  shadow(c, CATCHER.x, CATCHER.y + 1, 14);
  drawCharacter(c, CATCHER.x, CATCHER.y, { character: 'npc', colour: PAL.charcoal, anim: 'catcherCrouch', t: v.clock, view: 'back' });
  const ba = batterAnim(v);
  shadow(c, BATTER.x, BATTER.y + 1, 18);
  drawCharacter(c, BATTER.x, BATTER.y, { character: v.me.character as never, colour: v.me.colour, anim: ba.anim, t: ba.t, prop: 'bat' });

  // the ball in flight: a ghost pitch in the ready state, the real one in play
  if (v.phase === 'ready') {
    const f = ((v.clock + 500) % DEMO_LOOP - WINDUP_MS) / DEMO_FLIGHT;
    if (f >= 0 && f <= 1) drawBall(c, ballAt(f));
  } else if (playing || v.phase === 'over') {
    const kb = Math.max(0, k);
    const f = k < 0 ? null : flightFraction(s.round, kb, v.now);
    const sw = s.swings[kb];
    const struck = sw && (sw.kind === 'hr' || sw.kind === 'hit') && v.now >= sw.resolveAt;
    if (f !== null && !struck) drawBall(c, ballAt(f));
  }

  // balls flying out: the rivals' (dithered) when their result arrives, mine when the bat meets the ball
  if (playing) {
    let shown = 0;
    for (const r of v.rivals) for (const h of r.hits) {
      const age = v.now - h.at;
      if (h.feet > 0 && age >= 0 && age < RIVAL_ARC_MS && shown < 6) {
        shown++;
        drawGhostBall(c, arcAt(h.feet, h.angle, age / RIVAL_ARC_MS), r.player.colour);
      }
    }
    for (const sw of s.swings) {
      if (!sw || !sw.resolved || sw.feet <= 0) continue;
      const age = v.now - sw.resolveAt;
      if (age >= 0 && age < ARC_MS) drawBall(c, arcAt(sw.feet, sw.angle, age / ARC_MS));
      if (isHr(sw.feet) && age >= 0 && age < FLASH_MS) {
        // a flash: a frame round the screen and a ring from the plate
        const col = age < FLASH_MS / 2 ? PAL.white : PAL.yellow;
        rect(c, 0, 22, PX_W, 2, col);
        rect(c, 0, 318, PX_W, 2, col);
        rect(c, 0, 22, 2, 298, col);
        rect(c, PX_W - 2, 22, 2, 298, col);
        circle(c, 90, PLATE_Y, 6 + Math.round((age / FLASH_MS) * 22), PAL.white, false);
      }
    }
  }

  // the readout and the rival strip
  rect(c, 0, 0, PX_W, 22, PAL.night);
  const left = Math.max(0, PITCHES - Math.max(0, s.swings.filter((x) => x?.resolved).length));
  text(c, `HR ${hrOf(s.total)}   LEFT ${left}`, 90, 2, { align: 'center', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} HR` : `${Math.round(d)} FT`), w: 172,
  });

  if (playing || v.phase === 'over') for (const sw of s.swings) if (sw && sw.resolved) drawWord(c, sw, v.now);
  if (v.phase === 'ready') drawGestureHint(c, 'tap-timing', 136, 290, v.clock % 2100, undefined, 1);
  if (v.phase === 'over' && v.overMs > 0) {
    const str = `${hrOf(s.total)} HR`;
    const w = textWidth(str, 2) + 8;
    panel(c, Math.round((PX_W - w) / 2), 140, w, 21, { raised: true });
    text(c, str, 90, 143, { scale: 2, colour: PAL.yellow, align: 'center' });
  }
  void SWING_MS;
  void arrivalAt;
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 188, h: 166 };
export const STAGE_MAP: MapXf = { cx: 94, cy: 160, xs: 0.245, ys: 0.26 };
const STAGE_FLIGHT_MS = 900;
const MARK_KEEP_MS = 3200;

export interface StageHit extends Hit {
  player: MinigamePlayer;
}

// Every ball hit flies out from the plate in its batter's colour and lands; a landing stays for one pitch, dithered once
// the next pitch is on its way.
export function drawStageWorld(c: C, t: number, hits: StageHit[]): void {
  const m = STAGE_MAP;
  rect(c, 0, 0, STAGE_WORLD.w, STAGE_WORLD.h, PAL.night);
  dither(c, 0, 0, STAGE_WORLD.w, 6, PAL.ink, PAL.night);
  drawFan(c, m, 10);
  for (const hit of hits) {
    const age = t - hit.at;
    if (age < 0 || age > MARK_KEEP_MS) continue;
    const ramp = teamRamp(hit.player.colour);
    const p = spot(m, hit.feet, hit.angle);
    if (age < STAGE_FLIGHT_MS) {
      const g = age / STAGE_FLIGHT_MS;
      const arc = Math.sin(g * Math.PI) * hit.feet * 0.02;
      const bx = Math.round(m.cx + (p.x - m.cx) * g);
      const by = Math.round(m.cy + (p.y - m.cy) * g - arc);
      rect(c, bx - 2, by - 2, 5, 5, PAL.ink);
      rect(c, bx - 1, by - 1, 3, 3, PAL.white);
    } else if (age < MARK_KEEP_MS - 800) {
      if (isHr(hit.feet)) circle(c, p.x, p.y, 4 + Math.min(2, Math.floor((age - STAGE_FLIGHT_MS) / 120)), PAL.white, false);
      rect(c, p.x - 2, p.y - 2, 5, 5, PAL.ink);
      rect(c, p.x - 1, p.y - 1, 3, 3, ramp.mid);
    } else {
      for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) rect(c, p.x + dx, p.y + dy, 1, 1, ramp.mid);
    }
  }
}
