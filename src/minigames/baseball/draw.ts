// Home Run Derby drawing: the phone (the view from behind the plate, one readout, the word) and the stage's stadium.
// Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function of the state and the game
// clock.
//
// Layout of the phone (px, 180 x 320; logic units are twice that): the readout and the rival strip y 0..22; the word
// y 25..54; the crowd and the fence y 58..86; the pitcher at y 130; the lane down to the plate at y 262; the batter to
// the left of the plate.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, dither, drawCharacter, handAt, line, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  PITCHES, SWING_MS, WINDUP_MS, arrivalAt, hrOf, isHr, pitchAt, releaseAt, wordsOf,
  type BaseballState, type Hit, type Outcome, type Swing,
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
// From high behind home plate, looking down a dirt lane: the pitcher on the mound at the top, the plate in a marked
// hit box near the bottom, the batter standing to the left of the plate. The ball moves down the lane at one steady
// screen speed from the release to the plate, so its position says exactly when it arrives; it is in the box when the
// tap should land. Struck balls fly back up the lane, shrinking; a miss thuds into the catcher's mitt.
const LANE_X = 100;
const BAR_Y = 262;                    // the hit box's centre: the ball is here at the perfect moment
const BALL_Y0 = 112;                  // the ball at the pitcher's hand
const MITT_Y = 290;                   // where a missed ball stops
const PITCHER = { x: 92, y: 136 };    // feet (the sprite is 32 wide; the hand is placed to meet BALL_Y0)
const BATTER = { x: 56, y: 284 };
const BATTER_SCALE = 2;
const BAT_LEN = 38;
const CROWD_Y = 58;
const FENCE_Y = 80;
const BOX_W = 40;
const BOX_H = 16;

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

const CROWD = [PAL.bad, PAL.yellow, PAL.mist, PAL.pink, PAL.blue, PAL.orange, PAL.snow];

// jump: the crowd is up (a home run): every other row hops a pixel.
function drawScene(c: C, now: number, jump: boolean): void {
  const W = PX_W;
  rect(c, -6, 22, W + 12, CROWD_Y - 22, PAL.night);
  dither(c, -6, 46, W + 12, CROWD_Y - 46, PAL.night, PAL.indigo);
  rect(c, -6, CROWD_Y, W + 12, FENCE_Y - CROWD_Y, PAL.navy);
  const hop = jump ? Math.floor(now / 110) % 2 : 0;
  for (let row = 0; row < 5; row++) {
    for (let x = -6 + (row % 2) * 2; x < W + 6; x += 4) {
      const col = CROWD[(x * 7 + row * 13 + ((x >> 2) * (row + 3))) % CROWD.length]!;
      const up = jump && (((x >> 2) + hop) & 1) ? 2 : 0;
      rect(c, x, CROWD_Y + 2 + row * 4 - up, 2, 2, col);
      rect(c, x, CROWD_Y + 4 + row * 4 - up, 2, 1, PAL.indigo);
    }
  }
  rect(c, -6, FENCE_Y, W + 12, 6, PAL.indigo);
  rect(c, -6, FENCE_Y, W + 12, 1, PAL.yellow);
  rect(c, -6, FENCE_Y + 5, W + 12, 1, PAL.ink);
  // the grass, mown in bands that widen towards the camera
  rect(c, -6, FENCE_Y + 6, W + 12, 330 - FENCE_Y - 6, PAL.grassD);
  let y = FENCE_Y + 6;
  let h = 5;
  for (let i = 0; y < 330; i++) {
    if (i % 2 === 0) rect(c, -6, y, W + 12, Math.min(h, 330 - y), PAL.grass);
    y += h;
    h += 1 + (i % 2);
  }
  // the dirt around the plate, and the lane from the mound: a strip that widens towards the camera
  rect(c, 38, 246, 124, 80, PAL.dirt);
  dither(c, 38, 242, 124, 4, PAL.grass, PAL.dirt);
  dither(c, 34, 250, 4, 76, PAL.grass, PAL.dirt);
  dither(c, 162, 250, 4, 76, PAL.grass, PAL.dirt);
  for (let yy = 124; yy < 250; yy++) {
    const hw = 8 + Math.round((yy - 124) * 0.115);
    rect(c, LANE_X - hw, yy, hw * 2, 1, PAL.dirt);
    rect(c, LANE_X - hw - 1, yy, 1, 1, PAL.dirtD);
    rect(c, LANE_X + hw, yy, 1, 1, PAL.dirtD);
  }
  // the mound
  rect(c, PITCHER.x - 14, PITCHER.y - 3, 38, 7, PAL.dirt);
  rect(c, PITCHER.x - 10, PITCHER.y - 6, 30, 3, PAL.dirt);
  rect(c, PITCHER.x - 10, PITCHER.y + 4, 30, 1, PAL.dirtD);
  rect(c, LANE_X - 4, PITCHER.y + 1, 9, 2, PAL.snow);   // the rubber
  // the batter's box, left of the plate
  rect(c, 50, 248, 1, 36, PAL.snow);
  rect(c, 77, 248, 1, 36, PAL.snow);
  rect(c, 50, 248, 28, 1, PAL.snow);
  rect(c, 50, 283, 28, 1, PAL.snow);
  // the plate
  rect(c, LANE_X - 6, BAR_Y - 4, 13, 4, PAL.snow);
  rect(c, LANE_X - 6, BAR_Y, 13, 2, PAL.snow);
  rect(c, LANE_X - 4, BAR_Y + 2, 9, 2, PAL.snow);
  rect(c, LANE_X - 2, BAR_Y + 4, 5, 1, PAL.snow);
}

// The hit box: a bright outline round the plate. It pulses once as each pitch is released.
function drawBox(c: C, pulse: number): void {
  const grow = pulse > 0 ? Math.round(pulse * 3) : 0;
  const colour = pulse > 0.5 ? PAL.white : PAL.yellow;
  const x = LANE_X - BOX_W / 2 - grow;
  const y = BAR_Y - BOX_H / 2 - grow;
  const w = BOX_W + grow * 2;
  const h = BOX_H + grow * 2;
  rect(c, x - 1, y - 1, w + 2, 4, PAL.ink); rect(c, x - 1, y + h - 3, w + 2, 4, PAL.ink);
  rect(c, x, y, w, 2, colour); rect(c, x, y + h - 2, w, 2, colour);
  rect(c, x, y, 2, h, colour); rect(c, x + w - 2, y, 2, h, colour);
}

// ---------------------------------------------------------------- the ball
interface Ball { x: number; y: number; size: number; gy: number }

// Where the pitch is when a fraction f of its flight has passed: steady down the lane (the position is linear in f),
// a pixel or two bigger at the plate. Past 1 it keeps going at the same speed until the mitt stops it.
export function approach(f: number): Ball {
  const g = Math.max(0, f);
  const y = Math.min(MITT_Y, BALL_Y0 + (BAR_Y - BALL_Y0) * g);
  const air = 4 + 14 * Math.max(0, 1 - g);          // how high it is above its shadow
  return { x: LANE_X, y: Math.round(y), size: 8 + Math.round(Math.min(1, g) * 2), gy: Math.round(y + air) };
}

function drawBall(c: C, b: { x: number; y: number; size: number }): void {
  const half = Math.floor(b.size / 2);
  const x0 = b.x - half;
  const y0 = b.y - half;
  const s = b.size;
  rect(c, x0 - 1, y0, s + 2, s, PAL.ink);
  rect(c, x0, y0 - 1, s, s + 2, PAL.ink);
  rect(c, x0, y0, s, s, PAL.white);
  rect(c, x0 + 1, y0 + s - 2, s - 2, 1, PAL.mist);
  rect(c, x0, y0, 1, 1, PAL.mist); rect(c, x0 + s - 1, y0, 1, 1, PAL.mist);
  rect(c, x0 + 1, y0 + 2, 1, s - 4, PAL.bad); rect(c, x0 + s - 2, y0 + 2, 1, s - 4, PAL.bad);
}

// A ball struck from the point s: it flies back up the screen, shrinking. A home run clears the fence into the crowd; a
// hit comes down in the outfield (the farther the deeper); a foul peels off to dir's side.
type Flight = 'hr' | 'hit' | 'foul';
function outPos(kind: Flight, s: { x: number; y: number }, feet: number, angle: number, dir: number, g: number): Ball {
  let ex: number;
  let ey: number;
  let lift: number;
  if (kind === 'foul') {
    ex = LANE_X + dir * 105;
    ey = 175;
    lift = 36;
  } else {
    ex = LANE_X + Math.sin(deg(angle)) * feet * 0.3;
    ey = kind === 'hr' ? CROWD_Y + 6 : Math.round(220 - (220 - (FENCE_Y + 22)) * Math.pow(feet / 400, 0.8));
    lift = kind === 'hr' ? 34 : 18 + feet / 25;
  }
  const x = Math.round(s.x + (ex - s.x) * g);
  const gy = Math.round(s.y + (ey - s.y) * g);
  const y = Math.round(gy - Math.sin(g * Math.PI) * lift);
  return { x, y, size: Math.max(3, Math.round(10 - 7 * g)), gy };
}

// A rival's ball: dithered (every other pixel), in their colour.
function drawGhostBall(c: C, b: { x: number; y: number }, colour: string): void {
  const ramp = teamRamp(colour);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i + j) % 2 === 0) rect(c, b.x - 1 + i, b.y - 1 + j, 1, 1, ramp.light);
}

// ---------------------------------------------------------------- the pitcher and the batter
const DEMO_LOOP = 2600;   // the ready state's ghost pitch: set, leg up, throw, a ball
const DEMO_FLIGHT = 640;
const THROW_LEAD = 360;   // the pitch animation's release frame is this far into it
const PITCH_ANIM_MS = 720;

// The pitcher: the same rhythm before every pitch. He stands set, then the leg comes up and the arm goes through; the
// ball leaves his hand at the end of the windup. rel is ms since the release (negative before it).
function pitcherAnim(rel: number, clock: number): { anim: 'idle' | 'pitch'; t: number } {
  if (rel >= -THROW_LEAD && rel < PITCH_ANIM_MS - THROW_LEAD) return { anim: 'pitch', t: rel + THROW_LEAD };
  return { anim: 'idle', t: clock };
}

const HIT_STOP_MS = 50;     // three frames
const SHAKE_MS = 240;
const SHAKE: Record<Outcome, number> = { hr: 3, hit: 2, foul: 1, miss: 1 };
const contact = (sw: Swing): boolean => sw.kind === 'hr' || sw.kind === 'hit' || sw.kind === 'foul';

// The frame's time as the batter and the struck ball see it: frozen for the hit-stop after a contact, then shifted by it.
function viewTime(s: BaseballState, now: number): number {
  let best: Swing | null = null;
  for (const sw of s.swings) if (sw && contact(sw) && sw.touch !== null && now >= sw.resolveAt && (!best || sw.resolveAt > best.resolveAt)) best = sw;
  if (!best || now - best.resolveAt > 1500) return now;
  return now - best.resolveAt < HIT_STOP_MS ? best.resolveAt : now - HIT_STOP_MS;
}

// ---------------------------------------------------------------- the bat
// Cocked back behind the batter (towards the catcher, down the screen), the swing goes forward through the plate with the
// head moving UP the screen against the ball, and follows through round over the front shoulder.
const COCKED = deg(150);
const FOLLOW = deg(140);   // how far the bat runs on past the contact

// The batter's hands on the screen (the figure's feet are at BATTER; frame 0 of the swing is the stance, frame 1 the
// bat going through).
function pivotAt(frame: number): { x: number; y: number } {
  const h = handAt('batSwing', frame, 'side', 'batter').front;
  return { x: BATTER.x + (h[0] - 16) * BATTER_SCALE, y: BATTER.y + (h[1] - 31) * BATTER_SCALE };
}
const STANCE_PIVOT = pivotAt(0);
// The hands follow the body's own frames (batSwing: 70 ms of frame 1, 140 of frame 2, then frame 3), so the bat and the
// hips and shoulders turn together. p is ms since the touch; the animation is drawn from 160 ms (frame 1).
function handsAt(p: number): { x: number; y: number } {
  if (p < 0 || p >= 560) return STANCE_PIVOT;
  return pivotAt(p < 70 ? 1 : p < 210 ? 2 : 3);
}

// Where the ball is, on the lane, when the swing meets it: this is where the bat points at contact. A tap that is
// early or late meets the lane ahead of or behind the box (or nothing at all, on a miss: the bat goes to the box).
function contactY(s: BaseballState, i: number, sw: Swing): number {
  if (sw.e === null || sw.kind === 'miss') return BAR_Y;
  const f = (arrivalAt(s.round, i) + sw.e - releaseAt(s.round, i)) / s.round.pitches[i]!.flight;
  return approach(f).y;
}

interface BatPose { a: number; pivot: { x: number; y: number }; since: number; kind: Outcome | null }
function batPose(s: BaseballState, vnow: number): BatPose {
  let last: { sw: Swing; i: number } | null = null;
  for (let i = 0; i < s.swings.length; i++) {
    const sw = s.swings[i];
    if (sw && sw.touch !== null && vnow >= sw.touch && (!last || sw.touch > last.sw.touch!)) last = { sw, i };
  }
  if (!last) return { a: COCKED, pivot: STANCE_PIVOT, since: -1, kind: null };
  const p = vnow - last.sw.touch!;
  const pv = handsAt(Math.max(p, 0) < SWING_MS ? 70 : p);
  const ac = Math.atan2(contactY(s, last.i, last.sw) - pv.y, LANE_X - pv.x);
  // the angle only ever decreases: back, down past the batter, across the plate (up the screen), over the shoulder
  let a = COCKED;
  if (p < SWING_MS) {
    const u = p / SWING_MS;
    a = COCKED + (ac - COCKED) * u * u * (3 - 2 * u);
  } else if (p < 260) { const u = Math.min(1, (p - SWING_MS) / 170); a = ac - FOLLOW * (1 - (1 - u) * (1 - u)); }
  else if (p < 560) { const from = ac - FOLLOW; a = from + (COCKED - deg(360) - from) * ((p - 260) / 300); }
  return { a, pivot: pv, since: p, kind: last.sw.kind };
}

function drawBat(c: C, a: number, pivot: { x: number; y: number }, sweep: number): void {
  const batPoint = (ang: number, d: number): { x: number; y: number } => ({ x: Math.round(pivot.x + Math.cos(ang) * d), y: Math.round(pivot.y + Math.sin(ang) * d) });
  // the sweep's smear: where the tip has just been
  for (let j = 1; j <= 4; j++) {
    const p = batPoint(a + sweep * j * 0.16, BAT_LEN);
    rect(c, p.x, p.y, 2, 2, j < 3 ? PAL.white : PAL.mist);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let d = 0; d <= BAT_LEN; d++) {
      const p = batPoint(a, d);
      const thick = d > BAT_LEN - 14 ? 4 : 3;   // the barrel is fatter
      if (pass === 0) rect(c, p.x - 1, p.y - 1, thick + 2, thick + 2, PAL.ink);
      else rect(c, p.x, p.y, thick, thick, d > BAT_LEN - 14 ? PAL.yellow : PAL.gold);
    }
  }
}

// ---------------------------------------------------------------- the word, the star, the shake
const WORD_SHOW_MS = 1200;
const ARC_MS = 800;
const FOUL_MS = 600;
const RIVAL_ARC_MS = 900;

// The word, at the top of the field: never over the batter or the ball's path.
function drawWord(c: C, sw: Swing, now: number): void {
  const age = now - sw.resolveAt;
  if (age < 0 || age > WORD_SHOW_MS) return;
  const w = wordsOf(sw);
  const colour = sw.kind === 'hr' ? PAL.good : sw.kind === 'hit' ? PAL.yellow : PAL.bad;
  const width = Math.max(textWidth(w.top, 2), textWidth(w.side, 1)) + 10;
  const h = w.side ? 29 : 18;
  const x = Math.round((PX_W - width) / 2);
  panel(c, x, 25, width, h, { raised: true });
  text(c, w.top, 90, 28, { scale: 2, colour, align: 'center' });
  if (w.side) text(c, w.side, 90, 44, { colour: PAL.white, align: 'center' });
}

// A white star where the bat meets the ball.
function drawStar(c: C, x: number, y: number, big: number): void {
  rect(c, x - big + 2, y - 2, big * 2 - 3, 5, PAL.yellow);
  rect(c, x - 2, y - big + 2, 5, big * 2 - 3, PAL.yellow);
  rect(c, x - big, y, big * 2 + 1, 1, PAL.white);
  rect(c, x, y - big, 1, big * 2 + 1, PAL.white);
  for (let i = 1; i <= big - 1; i++) {
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) rect(c, x + dx * i, y + dy * i, 1, 1, i < 3 ? PAL.yellow : PAL.white);
  }
  rect(c, x - 1, y - 1, 3, 3, PAL.white);
}

function shakeOf(s: BaseballState, now: number): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  for (const sw of s.swings) {
    if (!sw || !sw.resolved) continue;
    const age = now - sw.resolveAt - (contact(sw) ? HIT_STOP_MS : 0);
    if (age < 0 || age > SHAKE_MS) continue;
    const a = Math.round(SHAKE[sw.kind] * (1 - age / SHAKE_MS));
    const n = Math.floor(age / 33);
    dx += (n & 1 ? 1 : -1) * a;
    dy += ((n >> 1) & 1 ? 1 : -1) * Math.round(a / 2);
  }
  return { dx, dy };
}

// ---------------------------------------------------------------- the phone
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const live = playing || v.phase === 'over';
  const k = v.phase === 'ready' ? -1 : pitchAt(s.round, v.t);
  const vnow = live ? viewTime(s, v.now) : v.now;
  const shake = playing ? shakeOf(s, v.now) : { dx: 0, dy: 0 };
  const hrAge = live ? Math.min(...s.swings.map((sw) => (sw && sw.kind === 'hr' && sw.resolved ? v.now - sw.resolveAt : 1e9))) : 1e9;

  // this pitch's clock: ms since the release, and the flight it has
  let rel = -1e9;
  let flight = 600;
  let tag = 0;
  if (v.phase === 'ready') {
    const p = (v.clock + 700) % DEMO_LOOP;
    rel = p - WINDUP_MS;
    flight = DEMO_FLIGHT;
    tag = Math.floor((v.clock + 700) / DEMO_LOOP);
  } else if (k >= 0) {
    rel = v.now - releaseAt(s.round, k);
    flight = s.round.pitches[k]!.flight;
    tag = k;
  }

  c.save();
  c.translate(shake.dx, shake.dy);
  drawScene(c, v.now, hrAge >= 0 && hrAge < 900);

  // the hit box, pulsing once at the release
  drawBox(c, rel >= 0 && rel < 180 ? 1 - rel / 180 : 0);

  // the catcher behind the plate, and his mitt
  const sw = k >= 0 ? s.swings[k] : null;
  const f = rel / flight;
  const struck = !!sw && contact(sw) && v.now >= sw.resolveAt;
  const thud = !struck && f >= 1 + (MITT_Y - BAR_Y) / (BAR_Y - BALL_Y0) ? (f - (1 + (MITT_Y - BAR_Y) / (BAR_Y - BALL_Y0))) * flight : -1;
  shadow(c, LANE_X, 326, 26);
  drawCharacter(c, LANE_X, 326, { character: 'npc', colour: PAL.charcoal, anim: 'catcherCrouch', t: v.clock, view: 'back', scale: 2 });
  void tag;

  // the pitcher
  const pa = pitcherAnim(rel, v.clock);
  shadow(c, PITCHER.x + 1, PITCHER.y + 1, 14);
  drawCharacter(c, PITCHER.x, PITCHER.y, { character: 'batter', colour: PAL.snow, anim: pa.anim, t: pa.t, view: 'side', facing: 'right', prop: 'none', scale: 2 });

  // the ball coming down the lane with its shadow, until it is struck (or has settled in the mitt)
  if (rel >= 0 && f <= 1.9 && !struck && !(thud > 380)) {
    const b = approach(f);
    shadow(c, b.x, b.gy, b.size + 4);
    drawBall(c, b);
    if (thud >= 0 && thud < 160) {   // it thuds into the mitt
      rect(c, LANE_X - 7, MITT_Y + 6, 15, 1, PAL.dirt); rect(c, LANE_X - 9, MITT_Y + 5, 2, 1, PAL.dirtD); rect(c, LANE_X + 8, MITT_Y + 5, 2, 1, PAL.dirtD);
    }
  }

  // the batter, left of the plate, facing it; the bat is drawn on top so it can sweep across the lane
  const bp = live ? batPose(s, vnow) : { a: COCKED + Math.sin(v.clock / 300) * 0.05, pivot: STANCE_PIVOT, since: -1, kind: null };
  const cheer = bp.kind === 'hr' && bp.since >= 560 && bp.since < 1900;
  const bat: { anim: 'batStance' | 'batSwing' | 'cheer'; t: number } = cheer
    ? { anim: 'cheer', t: bp.since - 560 }
    : bp.since >= 0 && bp.since < 600 ? { anim: 'batSwing', t: 160 + bp.since } : { anim: 'batStance', t: v.clock };
  shadow(c, BATTER.x, BATTER.y + 1, 20);
  drawCharacter(c, BATTER.x, BATTER.y, { character: v.me.character as never, colour: v.me.colour, anim: bat.anim, t: bat.t, view: 'side', facing: 'right', prop: 'none', scale: BATTER_SCALE });
  if (!cheer) drawBat(c, bp.a, bp.pivot, bp.since >= 0 && bp.since < 200 ? 1 : 0);

  if (live) {
    // my struck balls fly back up the lane
    for (let i = 0; i < s.swings.length; i++) {
      const w = s.swings[i];
      if (!w || !(contact(w) && w.touch !== null && w.resolved)) continue;
      const age = vnow - w.resolveAt;
      const kind = w.kind as Flight;
      const dir = w.e !== null && w.e < 0 ? -1 : 1;
      const st = { x: LANE_X, y: contactY(s, i, w) };
      const dur = kind === 'foul' ? FOUL_MS : ARC_MS;
      if (age < 0 || age > dur + 450) continue;
      const g = Math.min(1, age / dur);
      if (age <= 0) {
        drawStar(c, st.x, st.y, kind === 'hr' ? 11 : kind === 'hit' ? 8 : 5);
        drawBall(c, { ...st, size: 10 });
        continue;
      }
      if (age < 90) drawStar(c, st.x, st.y, kind === 'hr' ? 8 : kind === 'hit' ? 6 : 4);
      for (let j = 8; j >= 1; j--) {
        const gj = g - j * 0.045;
        if (gj <= 0) continue;
        const tp = outPos(kind, st, w.feet, w.angle, dir, gj);
        const big = j < 3 ? 3 : j < 6 ? 2 : 1;
        rect(c, tp.x - 1, tp.y - 1, big, big, j < 3 ? PAL.white : j < 6 ? PAL.mist : PAL.lavender);
      }
      const bp = outPos(kind, st, w.feet, w.angle, dir, g);
      if (g < 1) {
        if (kind !== 'foul') shadow(c, bp.x, bp.gy, bp.size + 2);
        if (kind === 'foul' && Math.floor(age / 50) % 2 === 1) {
          rect(c, bp.x - 2, bp.y - 3, 5, 7, PAL.ink); rect(c, bp.x - 3, bp.y - 2, 7, 5, PAL.ink);
          rect(c, bp.x - 1, bp.y - 2, 3, 5, PAL.white); rect(c, bp.x - 2, bp.y - 1, 5, 3, PAL.white);
        } else drawBall(c, bp);
      } else if (kind === 'hit' && age < dur + 250) {
        rect(c, bp.x - 3, bp.y, 7, 1, PAL.dirt); rect(c, bp.x - 2, bp.y - 1, 5, 1, PAL.snow); // lands: a puff of chalk
      } else if (kind === 'hr' && age < dur + 450) {
        for (const [dx, dy] of [[-6, -2], [5, -5], [-3, 4], [7, 2], [0, -7], [-8, 3]] as const) {
          rect(c, bp.x + dx, bp.y + dy, 2, 2, (Math.floor(age / 60) + dx) % 2 ? PAL.yellow : PAL.white); // the crowd goes up
        }
      }
    }
  }

  // rivals' balls, dithered, from the plate out over the same fence
  if (playing) {
    let shown = 0;
    for (const r of v.rivals) for (const h of r.hits) {
      const age = v.now - h.at;
      if (h.feet > 0 && age >= 0 && age < RIVAL_ARC_MS && shown < 6) {
        shown++;
        drawGhostBall(c, outPos(isHr(h.feet) ? 'hr' : 'hit', { x: LANE_X, y: BAR_Y }, h.feet, h.angle, 1, age / RIVAL_ARC_MS), r.player.colour);
      }
    }
  }
  c.restore();

  // the readout and the rival strip
  rect(c, 0, 0, PX_W, 22, PAL.night);
  const left = Math.max(0, PITCHES - Math.max(0, s.swings.filter((x) => x?.resolved).length));
  text(c, `HR ${hrOf(s.total)}   LEFT ${left}`, 90, 2, { align: 'center', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} HR` : `${Math.round(d)} FT`), w: 172,
  });

  if (live) for (const w of s.swings) if (w && w.resolved) drawWord(c, w, v.now);
  if (v.phase === 'over' && v.overMs > 0) {
    const str = `${hrOf(s.total)} HR`;
    const w = textWidth(str, 2) + 8;
    panel(c, Math.round((PX_W - w) / 2), 120, w, 21, { raised: true });
    text(c, str, 90, 123, { scale: 2, colour: PAL.yellow, align: 'center' });
  }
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
