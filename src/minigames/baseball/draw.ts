// Home Run Derby drawing: the phone (HUD, field map, the view from behind the plate, labels, the hint) and the stage's
// stadium. Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function of the state and
// the game clock.
//
// Layout of the phone (px, 180 x 320; logic units are twice that): HUD, rival strip and the 12 pitch pips y 0..30;
// the field map y 32..85 (64..170 u); stands and sky y 86..108; the pitcher at y 120 (far); the strike zone and plate
// y 226..258; the catcher and the batter beside the plate at about y 262 (524 u); the band under them y 270..320
// holds the outcome words and the prompt.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, bar, circle, dither, drawCharacter, drawGestureHint, inkOn, line, panel, rect, shadow, teamRamp, text, textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  FENCE_FT, HIT_FLIGHT_MS, PAR_SCORE, PITCHES, TYPE_NAME, arrivalAt, flightFraction, hrOf, isHr, pitchAt, releaseAt,
  swingCloseAt, teachPitches, windupStart, wordsOf, WINDUP_MS, SWING_MS, type BaseballState, type Hit, type Round, type Swing,
} from './logic';

type C = CanvasRenderingContext2D;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// ---------------------------------------------------------------- the field map (shared by phone and stage)
export interface MapXf {
  cx: number;      // home plate, px
  cy: number;
  xs: number;      // px per foot sideways
  ys: number;      // px per foot out
}
export const PHONE_MAP: MapXf = { cx: 90, cy: 81, xs: 0.165, ys: 0.075 };
const deg = (a: number): number => (a * Math.PI) / 180;
export function spot(m: MapXf, feet: number, angle: number): { x: number; y: number } {
  return { x: Math.round(m.cx + Math.sin(deg(angle)) * feet * m.xs), y: Math.round(m.cy - Math.cos(deg(angle)) * feet * m.ys) };
}

// The fan of the field from above: grass between the foul lines out to the fence, a dirt infield, the bases.
function drawFan(c: C, m: MapXf, top: number, fenceColour: string): void {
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
  // the foul lines and the fence at 400 ft
  const e = FENCE_FT;
  line(c, m.cx, m.cy, spot(m, e, -45).x, spot(m, e, -45).y, PAL.snow);
  line(c, m.cx, m.cy, spot(m, e, 45).x, spot(m, e, 45).y, PAL.snow);
  for (let a = -45; a <= 45; a += 1) {
    const p = spot(m, e, a);
    rect(c, p.x, p.y - 1, 1, 2, fenceColour);
  }
  for (const [bx, by] of [[63.6, 63.6], [0, 127], [-63.6, 63.6]] as const) {
    rect(c, Math.round(m.cx + bx * m.xs) - 1, Math.round(m.cy - by * m.ys) - 1, 2, 2, PAL.snow);
  }
  rect(c, m.cx - 1, m.cy - 1, 3, 3, PAL.snow);
}

type MarkKind = 'me' | 'rival' | 'old';
function drawMark(c: C, x: number, y: number, colour: string, kind: MarkKind): void {
  const ramp = teamRamp(colour);
  if (kind === 'me') {
    rect(c, x - 3, y - 3, 7, 7, PAL.ink);
    rect(c, x - 2, y - 2, 5, 5, ramp.mid);
    rect(c, x - 2, y - 2, 5, 1, ramp.light);
  } else if (kind === 'rival') {
    rect(c, x - 2, y - 2, 5, 5, PAL.ink);
    rect(c, x - 1, y - 1, 3, 3, ramp.mid);
  } else {
    for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) rect(c, x + dx, y + dy, 1, 1, ramp.mid);
  }
}

// A struck ball on the map: a dotted line from home plate to the landing spot over 600 ms, the ball at its head.
function drawFlight(c: C, m: MapXf, feet: number, angle: number, f: number, colour: string, big: boolean): void {
  const to = spot(m, feet, angle);
  const n = Math.max(1, Math.round(Math.hypot(to.x - m.cx, to.y - m.cy) / 4));
  const upto = Math.floor(f * n);
  for (let i = 1; i < upto; i++) rect(c, Math.round(m.cx + ((to.x - m.cx) * i) / n), Math.round(m.cy + ((to.y - m.cy) * i) / n), 1, 1, PAL.white);
  const hx = Math.round(m.cx + (to.x - m.cx) * f);
  const hy = Math.round(m.cy + (to.y - m.cy) * f);
  const r = big ? 2 : 1;
  rect(c, hx - r - 1, hy - r - 1, 2 * r + 3, 2 * r + 3, PAL.ink);
  rect(c, hx - r, hy - r, 2 * r + 1, 2 * r + 1, big ? PAL.white : teamRamp(colour).light);
}

// ---------------------------------------------------------------- the phone's view
const MAP_X = 4;
const MAP_Y = 32;
const MAP_W = 172;
const MAP_H = 53;
const ZONE = { x: 82, y: 226, w: 16, h: 20 };
const PLATE_Y = 251;
const BATTER = { x: 58, y: 262 };
const CATCHER = { x: 90, y: 271 };
const PITCHER = { x: 90, y: 130 };
const HAND = { x: 95, y: 118 };
const AIM = { x: 90, y: 236 };
const BAND_Y = 273;

export interface RivalMarks {
  player: MinigamePlayer;
  cur: Hit | null;    // their ball on this pitch (feet > 0), if heard
  prev: Hit | null;   // and on the one before
  struck: boolean;    // they have a result for this pitch (a strike or a hit)
  miss: Hit | null;   // their strike on this pitch, if heard
}

export interface PhoneView {
  s: BaseballState;
  t: number;              // the frame's game time (0 in the ready state)
  now: number;            // game time right now (continuous)
  clock: number;          // runs in the countdown too
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalMarks[];
  hint: boolean;
}

function drawScene(c: C, late: boolean): void {
  rect(c, 0, 86, PX_W, 23, late ? PAL.ink : PAL.night);
  dither(c, 0, 104, PX_W, 5, late ? PAL.ink : PAL.night, PAL.indigo);
  rect(c, 0, 109, PX_W, 211, PAL.grassD);
  for (let y = 112; y < 320; y += 24) rect(c, 0, y, PX_W, 12, PAL.grass);
  // the dirt: the mound and the plate's circle
  rect(c, 76, 129, 28, 4, PAL.dirt);
  rect(c, 80, 127, 20, 2, PAL.dirt);
  // the ball's path, on one flat tone from the mound to the plate's dirt, so the ball never sits on stripes
  rect(c, 80, 133, 20, 90, PAL.dirtD);
  rect(c, 60, 222, 60, 52, PAL.dirt);
  rect(c, 56, 226, 68, 44, PAL.dirt);
  dither(c, 56, 270, 68, 4, PAL.dirt, PAL.dirtD);
  // the plate
  rect(c, 85, PLATE_Y, 11, 3, PAL.snow);
  rect(c, 86, PLATE_Y + 3, 9, 2, PAL.snow);
  rect(c, 88, PLATE_Y + 5, 5, 1, PAL.snow);
}

// The strike zone, faint: dotted corners, nothing that crosses the ball's last pixels.
function drawZone(c: C, bright: boolean): void {
  const { x, y, w, h } = ZONE;
  if (bright) {
    rect(c, x - 1, y - 1, w + 2, 1, PAL.yellow);
    rect(c, x - 1, y + h, w + 2, 1, PAL.yellow);
    rect(c, x - 1, y - 1, 1, h + 2, PAL.yellow);
    rect(c, x + w, y - 1, 1, h + 2, PAL.yellow);
  }
  for (let i = 0; i < w; i += 2) {
    rect(c, x + i, y, 1, 1, PAL.mist);
    rect(c, x + i, y + h - 1, 1, 1, PAL.mist);
  }
  for (let j = 0; j < h; j += 2) {
    rect(c, x, y + j, 1, 1, PAL.mist);
    rect(c, x + w - 1, y + j, 1, 1, PAL.mist);
  }
}

// The ball's position and size at a fraction of its flight, from the pitcher's hand to the zone. Size steps 3, 4, 5.
const CURVE_SWAY = -14;      // art pixels, at the middle of a curve's flight
export function ballAt(f: number, curve: boolean): { x: number; y: number; size: number } {
  // Speed toward the plate (y) is the same for every pitch type and constant over the flight: the flight time already
  // says how fast the ball is. A curve only bends sideways, smoothly, back to the aim point at the plate.
  const sway = curve ? CURVE_SWAY * Math.sin(Math.PI * f) : 0;
  const x = Math.round(HAND.x + (AIM.x - HAND.x) * f + sway);
  const y = HAND.y + (AIM.y - HAND.y) * f;
  return { x, y: Math.round(y), size: f < 0.4 ? 3 : f < 0.75 ? 4 : 5 };
}

function drawBall(c: C, b: { x: number; y: number; size: number }, ghost: boolean): void {
  const r = Math.floor(b.size / 2);
  rect(c, b.x - r - 1, b.y - r - 1, b.size + 2, b.size + 2, PAL.ink);
  rect(c, b.x - r, b.y - r, b.size, b.size, ghost ? PAL.mist : PAL.white);
}

// ---------------------------------------------------------------- the figures
const DEMO_LOOP = 2200;         // the hint's loop; its tap is at 1000, so the ball arrives at 1120
const DEMO_FLIGHT = 520;
const HINT = { x: 136, y: 290 };

function pitcherAnim(v: PhoneView): { anim: 'idle' | 'pitchWindup' | 'pitch'; t: number } {
  const { s } = v;
  if (v.phase === 'ready') {
    const p = (v.clock + 500) % DEMO_LOOP; // windup 1100, release at 1100 of it
    return p < WINDUP_MS ? { anim: 'pitchWindup', t: p } : p < WINDUP_MS + 700 ? { anim: 'pitch', t: p - WINDUP_MS } : { anim: 'idle', t: p };
  }
  const k = pitchAt(v.t);
  if (k < 0) return { anim: 'idle', t: v.clock };
  if (v.t < releaseAt(v.s.round, k)) return { anim: 'pitchWindup', t: v.t - windupStart(k) };
  if (v.t < releaseAt(v.s.round, k) + 700) return { anim: 'pitch', t: v.t - releaseAt(v.s.round, k) };
  void s;
  return { anim: 'idle', t: v.clock };
}

function batterAnim(v: PhoneView): { anim: 'batStance' | 'batSwing' | 'cheer' | 'slump'; t: number } {
  const { s, now } = v;
  if (v.phase === 'ready') return { anim: 'batStance', t: v.clock };
  let last: Swing | null = null;
  for (const sw of s.swings) if (sw && (sw.touch !== null || sw.resolved) && (!last || sw.resolveAt > last.resolveAt)) last = sw;
  if (last) {
    if (last.touch !== null && now - last.touch < 700) return { anim: 'batSwing', t: Math.max(0, now - last.touch) };
    const since = now - last.resolveAt;
    if (since >= 0 && since < 1500 && last.resolved) {
      if (last.kind === 'hr') return { anim: 'cheer', t: since };
      if (last.kind === 'strike') return { anim: 'slump', t: since };
    }
  }
  return { anim: 'batStance', t: v.clock };
}

// ---------------------------------------------------------------- words (T5)
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;
const WORDS_MS = 1700;

function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): void {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
}

// The outcome, in the band under the batter: never over the ball's path, the map or the zone.
function drawWords(c: C, sw: Swing, now: number): void {
  const age = now - sw.resolveAt;
  if (age < 0 || age > WORDS_MS) return;
  const w = wordsOf(sw);
  const colour = TONE[w.tone];
  const width = Math.max(textWidth(w.top, 2), textWidth(w.bottom, 1)) + 10;
  const x = Math.round((PX_W - width) / 2);
  panel(c, x, BAND_Y, width, 29, { raised: true });
  text(c, w.top, 90, BAND_Y + 3, { scale: 2, colour, align: 'center' });
  text(c, w.bottom, 90, BAND_Y + 19, { colour: w.tone === 'bad' ? PAL.mist : PAL.white, align: 'center' });
}

function prompt(v: PhoneView): { text: string; colour: string } | null {
  const { s, t } = v;
  if (v.phase !== 'playing') return null;
  const k = pitchAt(t);
  if (k < 0) return { text: `FIRST PITCH IN ${Math.max(1, Math.ceil((windupStart(0) - t) / 1000))}`, colour: PAL.mist };
  if (t < releaseAt(s.round, k)) return { text: 'WAIT FOR THE PITCH', colour: PAL.mist };
  const sw = s.swings[k];
  if (!sw && t < arrivalAt(s.round, k)) return { text: 'TAP BEFORE THE BOX', colour: PAL.yellow };
  if (k >= PITCHES - 1) return { text: sw?.resolved ? 'ALL PITCHES DONE' : '', colour: PAL.mist };
  return { text: `NEXT PITCH IN ${Math.max(1, Math.ceil((windupStart(k + 1) - t) / 1000))}`, colour: PAL.mist };
}

// ---------------------------------------------------------------- the hint (T2, T4)
// The hand taps on the beat of a pitch: in the countdown a ghost pitch runs once a loop, in play the hand times
// itself to the real pitch that is coming.
// The marker is the ball: frozen at the left while nothing is thrown (the countdown, the windup, the gap after a pitch),
// then it runs from the release to the green zone at the moment a home-run touch would land, and on past it.
function hintClock(v: PhoneView): number {
  if (v.phase !== 'playing') return 0;
  const k = Math.max(0, pitchAt(v.t));
  const release = releaseAt(v.s.round, k);
  const tap = arrivalAt(v.s.round, k) - SWING_MS; // the touch that would be a home run
  if (v.t < release || v.t >= swingCloseAt(v.s.round, k)) return 0;
  if (v.t <= tap) return (1000 * (v.t - release)) / (tap - release);
  return Math.min(2100, 1000 + (v.t - tap));
}

// ---------------------------------------------------------------- the phone
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const k = v.phase === 'ready' ? -1 : pitchAt(v.t);
  const kk = Math.max(0, k);
  const late = k >= 6;

  drawScene(c, late);

  // the pitcher, the mound, the type of the pitch just thrown
  const pa = pitcherAnim(v);
  shadow(c, PITCHER.x, PITCHER.y + 1, 14);
  drawCharacter(c, PITCHER.x, PITCHER.y, { character: 'npc', colour: PAL.charcoal, anim: pa.anim, t: pa.t, view: 'front', size: 'normal' });
  if (playing && k >= 2 && v.t >= arrivalAt(s.round, k) && (k < PITCHES - 1 || v.t < arrivalAt(s.round, k) + 2000)) {
    text(c, TYPE_NAME[s.round.pitches[k]!.type], 90, 135, { align: 'center', colour: PAL.yellow, shadow: true });
  }

  // the first changeup and the first curve are named before the release (every other pitch only after it)
  const tp = teachPitches(s.round);
  const teach = playing && k >= 0 && v.t < releaseAt(s.round, k) ? (k === tp.changeup ? 'CHANGEUP: WAIT FOR IT' : k === tp.curve ? 'CURVEBALL: A BIT LATER' : null) : null;
  if (teach) text(c, teach, 90, 135, { align: 'center', colour: PAL.yellow, shadow: true });
  if (playing && (k === 6 || k === 9) && v.t < releaseAt(s.round, k)) {
    text(c, k === 6 ? 'MORE SLOW ONES NOW' : 'LAST THREE: TIGHTER', 90, teach ? 145 : 135, { align: 'center', colour: PAL.yellow, shadow: true });
  }

  const arrive = playing && k >= 0 ? arrivalAt(s.round, k) : 0;
  drawZone(c, playing && k >= 0 && k <= 2 && v.t >= arrive - 150 && v.t <= arrive);
  // the catcher behind the plate, then the batter beside it
  shadow(c, CATCHER.x, CATCHER.y + 1, 14);
  drawCharacter(c, CATCHER.x, CATCHER.y, { character: 'npc', colour: PAL.charcoal, anim: 'catcherCrouch', t: v.clock, view: 'back' });
  const ba = batterAnim(v);
  shadow(c, BATTER.x, BATTER.y + 1, 18);
  drawCharacter(c, BATTER.x, BATTER.y, { character: v.me.character as never, colour: v.me.colour, anim: ba.anim, t: ba.t, prop: 'bat' });

  drawRivalArcs(c, v, k);
  drawOwnArc(c, v, k);

  // the ball
  if (v.phase === 'ready') {
    const p = (v.clock + 500) % DEMO_LOOP;
    const f = (p - WINDUP_MS) / DEMO_FLIGHT;
    if (f >= 0 && f <= 1) drawBall(c, ballAt(f, false), true);
  } else if (playing || v.phase === 'over') {
    const kb = Math.max(0, k);
    const f = k < 0 ? null : flightFraction(s.round, kb, v.now);
    const sw = s.swings[kb];
    const struck = sw && sw.kind !== 'strike' && v.now >= sw.resolveAt; // a ball that was hit is gone from the plate
    if (f !== null && !struck) drawBall(c, ballAt(f, s.round.pitches[kb]!.type === 'curve'), false);
  }

  drawMap(c, v, kk);

  // the HUD and the rival strip
  rect(c, 0, 0, PX_W, 31, PAL.night);
  // the title is on the card, so while playing the line is just par, home runs and feet
  if (v.phase === 'ready') text(c, 'HR DERBY', 4, 2, { colour: PAL.mist });
  text(c, `PAR ${PAR_SCORE / 10000}`, v.phase === 'ready' ? 58 : 4, 2, { colour: PAL.yellow });
  text(c, `HR ${hrOf(s.total)}  ${s.total % 10000} ft`, 172, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', par: PAR_SCORE, parText: `${PAR_SCORE / 10000} HR`,
    gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} HR` : `${Math.round(d)} FT`), w: 172,
  });
  drawPips(c, v, k);

  // teaching and prompts
  const sw = k >= 0 ? s.swings[k] : null;
  const wordsUp = [...s.swings].some((x) => x && x.resolved && v.now - x.resolveAt >= 0 && v.now - x.resolveAt <= WORDS_MS);
  if (playing || v.phase === 'over') for (const x of s.swings) if (x && x.resolved) drawWords(c, x, v.now);
  if (v.hint && !wordsUp) {
    // the caption says what to do now; the prompt line below stays out of its way
    const waiting = !playing || v.t < releaseAt(s.round, kk) || v.t >= swingCloseAt(s.round, kk);
    const hc = hintClock(v);
    drawGestureHint(c, 'tap-timing', HINT.x, HINT.y, hc, undefined, 1);
    // pitch 1 names the marker once
    if (playing && k === 0) text(c, 'BALL', HINT.x - 28 + Math.round(Math.min(1, hc / 2100) * 56), HINT.y - 34, { align: 'center', colour: PAL.white, shadow: true });
    text(c, waiting ? 'WAIT FOR THE PITCH' : 'TAP BEFORE THE BOX', 90, 308, { align: 'center', colour: PAL.yellow, shadow: true });
  }
  const pr = prompt(v);
  if (pr && pr.text && !(v.hint && !wordsUp)) text(c, pr.text, 90, 312, { align: 'center', colour: pr.colour, shadow: true });
  if (playing && k === PITCHES - 1 && v.t - windupStart(k) < 1000) callout(c, 90, 140, 'LAST PITCH', PAL.yellow);
  void sw;

  if (v.phase === 'over' && v.overMs > 0) {
    callout(c, 90, 140, `${hrOf(s.total)} HR, ${s.total % 10000} ft`, PAL.yellow, 2);
  }
}

function drawPips(c: C, v: PhoneView, k: number): void {
  for (let i = 0; i < PITCHES; i++) {
    const x = 4 + i * 14;
    const y = 24;
    const sw = v.s.swings[i];
    const cur = i === k && !sw?.resolved;
    rect(c, x, y, 12, 6, PAL.ink);
    const fill = sw?.resolved
      ? sw.kind === 'hr' ? PAL.good : sw.kind === 'play' ? PAL.yellow : PAL.bad
      : cur ? (Math.floor(v.clock / 400) % 2 === 0 ? PAL.white : PAL.yellow) : i >= 6 ? PAL.orange : PAL.slate;
    rect(c, x + 1, y + 1, 10, 4, fill);
  }
}

// ---------------------------------------------------------------- the map panel
function drawMap(c: C, v: PhoneView, k: number): void {
  const m = PHONE_MAP;
  const { s } = v;
  panel(c, MAP_X, MAP_Y, MAP_W, MAP_H);
  rect(c, MAP_X + 2, MAP_Y + 2, MAP_W - 4, MAP_H - 5, PAL.night);
  drawFan(c, m, MAP_Y + 9, PAL.yellow);
  text(c, '400', spot(m, FENCE_FT, 45).x + 3, spot(m, FENCE_FT, 45).y - 3, { colour: PAL.yellow });
  // with the RIVALS label on the left the hint is shorter and yellow, so the two never read as one sentence
  if (v.phase === 'ready' || k <= 1) {
    text(c, v.rivals.length > 0 ? 'OVER THE FENCE' : 'HIT IT OVER THE FENCE', MAP_X + MAP_W - 4, MAP_Y + 3, { align: 'right', colour: v.rivals.length > 0 ? PAL.yellow : PAL.mist });
  }
  if (v.rivals.length > 0) text(c, 'RIVALS', 6, MAP_Y + 3, { colour: PAL.mist });

  // the rail of rivals: a chip each, lit when their ball is down on this pitch
  // and the result beside it (HR, the feet, or K) from the moment their ball is decided until the next windup
  const cols = v.rivals.length > 8 ? 3 : 2;
  v.rivals.forEach((r, i) => {
    const x = 6 + (i % cols) * 30;
    const y = 44 + Math.floor(i / cols) * 9;
    const ramp = teamRamp(r.player.colour);
    const lit = !!r.cur;
    const miss = r.miss && v.now >= r.miss.at ? r.miss : null;
    const res = r.cur && v.now >= r.cur.at ? r.cur : null;
    const fresh = (!!r.cur && v.now - r.cur.at >= 0 && v.now - r.cur.at < 1200) || (!!miss && v.now - miss.at < 1200); // their ball has just landed
    rect(c, x, y, 9, 8, fresh ? PAL.white : PAL.ink);
    rect(c, x + 1, y + 1, 7, 6, lit ? ramp.mid : ramp.dark);
    text(c, initial(r.player), x + 2, y + 1, { colour: lit ? inkOn(ramp.mid) : PAL.mist });
    const word = res ? (isHr(res.feet) ? 'HR' : `${res.feet}`) : miss ? 'K' : '';
    if (word) rect(c, x + 10, y, textWidth(word) + 2, 8, PAL.night); // a backing, so the result reads over the field
    if (res) text(c, isHr(res.feet) ? 'HR' : `${res.feet}`, x + 11, y + 1, { colour: isHr(res.feet) ? PAL.yellow : PAL.white, shadow: true });
    else if (miss) text(c, 'K', x + 11, y + 1, { colour: PAL.bad, shadow: true });
  });

  const now = v.now;
  const labels: Array<{ x: number; y: number; str: string; colour: string; angle: number; hr: boolean }> = [];
  // earlier pitch's balls: dithered, so this pitch's read first
  for (const r of v.rivals) if (r.prev) {
    const p = spot(m, r.prev.feet, r.prev.angle);
    drawMark(c, p.x, p.y, r.player.colour, 'old');
  }
  const prevSw = k >= 1 ? s.swings[k - 1] : null;
  if (prevSw && prevSw.feet > 0 && v.phase !== 'ready') {
    const p = spot(m, prevSw.feet, prevSw.angle);
    drawMark(c, p.x, p.y, v.me.colour, 'old');
  }
  for (const r of v.rivals) if (r.cur) {
    const age = now - (r.cur.at);
    if (age < 0) continue;
    if (age < HIT_FLIGHT_MS) drawFlight(c, m, r.cur.feet, r.cur.angle, age / HIT_FLIGHT_MS, r.player.colour, false);
    else {
      const p = spot(m, r.cur.feet, r.cur.angle);
      drawMark(c, p.x, p.y, r.player.colour, 'rival');
      labels.push({ x: p.x, y: p.y, str: initial(r.player), colour: teamRamp(r.player.colour).light, angle: r.cur.angle, hr: isHr(r.cur.feet) });
    }
  }
  const mine = k >= 0 ? s.swings[k] : null;
  if (mine && mine.feet > 0 && v.phase !== 'ready') {
    const age = now - mine.resolveAt;
    if (age >= 0 && age < HIT_FLIGHT_MS) drawFlight(c, m, mine.feet, mine.angle, age / HIT_FLIGHT_MS, v.me.colour, true);
    else if (age >= HIT_FLIGHT_MS || mine.resolved && v.phase === 'over') {
      const p = spot(m, mine.feet, mine.angle);
      drawMark(c, p.x, p.y, v.me.colour, 'me');
      if (isHr(mine.feet)) labels.push({ x: p.x, y: p.y, str: 'YOU', colour: PAL.white, angle: mine.angle, hr: true });
    }
  }
  // home-run initials outside the fence line, spread by angle; a later one steps up a row when two would touch, and
  // is left out when no row is free (the mark itself is on the map either way)
  const boxes: Array<{ x: number; y: number; w: number }> = [];
  const place = (l: (typeof labels)[number], x: number, y: number, up: boolean): void => {
    const w = textWidth(l.str);
    while (y >= MAP_Y + 3 && boxes.some((b) => x < b.x + b.w + 1 && b.x < x + w + 1 && Math.abs(b.y - y) < 8)) {
      if (!up) return;
      y -= 8;
    }
    if (y < MAP_Y + 3) return;
    boxes.push({ x, y, w });
    text(c, l.str, x, y, { colour: l.colour, shadow: true });
  };
  for (const l of labels.filter((x) => x.hr).reverse()) {
    const w = textWidth(l.str);
    const f = spot(m, FENCE_FT, l.angle);
    place(l, clamp(f.x - Math.floor(w / 2), MAP_X + 3, MAP_X + MAP_W - 3 - w), f.y - 12, true);
  }
  // a ball in play keeps its initial beside its mark until the next windup (skipped where it would sit on another)
  for (const l of labels.filter((x) => !x.hr)) {
    const w = textWidth(l.str);
    place(l, clamp(l.x + 4, MAP_X + 3, MAP_X + MAP_W - 3 - w), l.y - 3, false);
  }
}

// The balls rivals hit on the pitch that has just been decided for me, flown up my field behind my own ball, and
// a tag for each rival home run. Everything is over before the next windup.
const ARC_MS = 600;       // my own ball
const RIVAL_ARC_MS = 1200; // theirs, as dithered dots behind mine
const TAG_MS = 1000;
function arcAt(feet: number, angle: number, g: number): { x: number; y: number; size: number } {
  const x = 90 + Math.sin(deg(angle)) * feet * 0.13 * g;
  const y = PLATE_Y - g * feet * 0.24 - Math.sin(g * Math.PI) * 18;
  return { x: Math.round(x), y: Math.round(y), size: g < 0.5 ? 5 : g < 0.8 ? 3 : 2 };
}
function drawRivalArcs(c: C, v: PhoneView, k: number): void {
  if (v.phase !== 'playing' || k < 0) return;
  let own: Swing | null = null;
  for (const sw of v.s.swings) if (sw && sw.resolved && sw.resolveAt <= v.now && (!own || sw.resolveAt > own.resolveAt)) own = sw;
  if (!own || v.now >= windupStart(k + 1)) return;
  let shown = 0;
  let tags = 0;
  for (const r of v.rivals) {
    const h = r.cur;
    if (!h || h.feet <= 0 || h.pitch !== k + 1) continue;
    const start = Math.max(own.resolveAt, h.at);
    const age = v.now - start;
    if (age >= 0 && age < RIVAL_ARC_MS && shown < 6) {
      shown++;
      const ramp = teamRamp(r.player.colour);
      const g = age / RIVAL_ARC_MS;
      for (let i = 1; i <= 6; i++) {
        const p = arcAt(h.feet, h.angle, Math.max(0, g - i * 0.05));
        if (i % 2 === 0) rect(c, p.x, p.y, 1, 1, ramp.light);
      }
      // the ball itself: 2 x 2 px in their colour with a 1 px ink outline, so it can be found at a glance
      const b = arcAt(h.feet, h.angle, g);
      rect(c, b.x - 1, b.y - 1, 4, 4, PAL.ink);
      rect(c, b.x, b.y, 2, 2, ramp.light);
    }
    if (isHr(h.feet) && age >= 0 && age < TAG_MS && tags < 3) {
      const str = `${r.player.name.toUpperCase().slice(0, 5)} HR ${h.feet}`;
      text(c, str, 90, 146 + tags * 9, { align: 'center', colour: teamRamp(r.player.colour).light, shadow: true });
      tags++;
    }
  }
}
function drawOwnArc(c: C, v: PhoneView, k: number): void {
  const sw = k >= 0 ? v.s.swings[k] : null;
  if (!sw || sw.feet <= 0 || !sw.resolved) return;
  const age = v.now - sw.resolveAt;
  if (age < 0 || age >= ARC_MS) return;
  const b = arcAt(sw.feet, sw.angle, age / ARC_MS);
  drawBall(c, b, false);
}

// ---------------------------------------------------------------- the stage
export const STAGE_WORLD = { w: 188, h: 166 };
export const STAGE_MAP: MapXf = { cx: 94, cy: 160, xs: 0.245, ys: 0.26 };
const STAGE_FLIGHT_MS = 900;

export interface StageHit extends Hit {
  player: MinigamePlayer;
}

export interface StageView {
  t: number;
  round: Round;
  hits: StageHit[];              // every ball in play heard of, any pitch
  players: MinigamePlayer[];
  results: StageHit[];           // every result heard of, strikes (feet 0) included
}

// Every player on the stage on every pitch: their initial in a ring around home plate in the batter's colour, a K for
// a strike, and a dim chip until the pitch is decided for them. Six on the inner arc, the rest on an outer one.
function drawPlateRing(c: C, v: StageView, pitch: number): void {
  const m = STAGE_MAP;
  const n = v.players.length;
  const R = 44; // beyond the infield dirt, so no chip sits on it
  v.players.forEach((p, i) => {
    const a = n <= 1 ? 0 : -78 + (156 * i) / (n - 1);
    const x = Math.round(m.cx + Math.sin(deg(a)) * R) - 4;
    const y = Math.round(m.cy - Math.cos(deg(a)) * R) - 5;
    const res = v.results.find((h) => h.player.id === p.id && h.pitch === pitch);
    const ramp = teamRamp(p.colour);
    // light text on a dark shade of the player's colour (every colour reads); a night chip until the pitch is decided
    rect(c, x, y, 8, 10, res ? ramp.light : ramp.dark);
    rect(c, x + 1, y + 1, 6, 8, res ? ramp.dark : PAL.night);
    text(c, res && res.feet <= 0 ? 'K' : initial(p), x + 1, y + 2, { colour: res ? PAL.white : PAL.mist });
  });
}

export function drawStageWorld(c: C, v: StageView): void {
  const m = STAGE_MAP;
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  rect(c, 0, 0, w, h, PAL.night);
  dither(c, 0, 0, w, 6, PAL.ink, PAL.night);
  drawFan(c, m, 10, PAL.yellow);
  // the outfield wall labelled
  text(c, '400', spot(m, FENCE_FT, 45).x + 4, spot(m, FENCE_FT, 45).y - 3, { colour: PAL.yellow, shadow: true });
  const k = clamp(pitchAt(v.t), 0, PITCHES - 1);
  const pitch = k + 1;
  const done = v.t >= arrivalAt(v.round, k) && k >= 2;
  if (done) text(c, TYPE_NAME[v.round.pitches[k]!.type], 4, h - 9, { colour: PAL.yellow, shadow: true });

  // earlier pitch's balls dithered; this pitch's bright, arcs flying out first
  const calls: StageHit[] = [];
  for (const hit of v.hits) {
    if (hit.pitch !== pitch && hit.pitch !== pitch - 1) continue;
    const p = spot(m, hit.feet, hit.angle);
    if (hit.pitch === pitch - 1) {
      drawMark(c, p.x, p.y, hit.player.colour, 'old');
      continue;
    }
    const age = v.t - hit.at;
    if (age < 0) continue;
    if (age < STAGE_FLIGHT_MS) {
      const f = age / STAGE_FLIGHT_MS;
      const n = 14;
      for (let i = 1; i <= n * f; i++) {
        const g = i / n;
        const arc = Math.sin(g * Math.PI) * hit.feet * 0.02;
        rect(c, Math.round(m.cx + (p.x - m.cx) * g), Math.round(m.cy + (p.y - m.cy) * g - arc), 1, 1, teamRamp(hit.player.colour).light);
      }
      const g = f;
      const arc = Math.sin(g * Math.PI) * hit.feet * 0.02;
      const bx = Math.round(m.cx + (p.x - m.cx) * g);
      const by = Math.round(m.cy + (p.y - m.cy) * g - arc);
      rect(c, bx - 2, by - 2, 5, 5, PAL.ink);
      rect(c, bx - 1, by - 1, 3, 3, PAL.white);
    } else {
      circle(c, p.x, p.y, 4 + Math.min(2, Math.floor((age - STAGE_FLIGHT_MS) / 120)), isHr(hit.feet) ? PAL.white : teamRamp(hit.player.colour).dark, false);
      drawMark(c, p.x, p.y, hit.player.colour, 'rival');
      if (isHr(hit.feet)) calls.push(hit);
    }
  }
  drawPlateRing(c, v, pitch);
  // at most three home-run callouts at once, the newest first; the rest are marks only
  calls.sort((a, b) => b.at - a.at);
  const shown = calls.slice(0, 3);
  // a ticker in the empty top-left corner, so callouts never sit over the fence or each other
  shown.forEach((hit, i) => {
    const str = `${hit.player.name.toUpperCase().slice(0, 8)} ${hit.feet} FT`;
    const wd = textWidth(str) + 14;
    const y = 14 + i * 12;
    panel(c, 4, y, wd, 11, { raised: true });
    rect(c, 6, y + 3, 3, 5, teamRamp(hit.player.colour).mid);
    text(c, str, 11, y + 2, { colour: PAL.yellow });
  });
  if (shown.length > 0) text(c, 'HOME RUNS', 4, 5, { colour: PAL.mist });
  void line;
  void bar;
}
