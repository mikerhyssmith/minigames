// Home Run Derby drawing: the phone (the view from behind the plate, one readout, the word) and the stage's stadium.
// Everything is whole art pixels from the pixel kit's palette (docs/art.md) and a function of the state and the game
// clock.
//
// Layout of the phone (px, 180 x 320; logic units are twice that): the readout and the rival strip y 0..22; the word
// y 25..54; the crowd and the fence y 58..86; the pitcher at y 168; the batter, seen from behind, at the bottom.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, circle, handAt, dither, drawCharacter, line, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { GROUND_ANKLE } from '../pixel/rig/geometry';
import { fp } from '../pixel/rig/poses-extra';
import type { Anim } from '../pixel/rig/types';
import {
  PITCHES, SWING_MS, WINDUP_MS, arrivalAt, hrOf, isHr, pitchAt, releaseAt, windupStart, wordsOf,
  type BaseballState, type Hit, type Outcome, type Speed, type Swing,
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
// From behind the batter, low, looking out at the field. Nothing slides: only the pitcher, the ball, the batter and the
// bat move. The ball is on a straight line from the pitcher's hand to the plate in true perspective: its size and its
// pace across the screen follow 1 / depth, so it is slow and tiny at first and fast and big at the end, and its shadow
// runs along the dirt and reaches the plate at the very moment the ball reaches the bat.
const PLATE = { x: 104, y: 296 };
const BATTER = { x: 76, y: 304 };
const PITCHER = { x: 94, y: 168 };
const PITCHER_SCALE = 2;
const ARR = { x: 106, y: 250 };      // the ball where the bat meets it (over the plate)
const GROUND_PLATE = 294;            // the ground under the ball at the plate: the shadow's end
const HORIZON = 86;                  // the fence line: where the ground meets the sky
const S0 = 0.38;                     // the scale at the pitcher's hand against the scale at the plate
const FENCE_Y = 80;
const CROWD_Y = 58;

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

function drawScene(c: C): void {
  const W = PX_W;
  // sky and stand
  rect(c, -6, 22, W + 12, CROWD_Y - 22, PAL.night);
  dither(c, -6, 46, W + 12, CROWD_Y - 46, PAL.night, PAL.indigo);
  rect(c, -6, CROWD_Y, W + 12, FENCE_Y - CROWD_Y, PAL.navy);
  for (let row = 0; row < 5; row++) {
    for (let x = -6 + (row % 2) * 2; x < W + 6; x += 4) {
      const col = CROWD[(x * 7 + row * 13 + ((x >> 2) * (row + 3))) % CROWD.length]!;
      rect(c, x, CROWD_Y + 2 + row * 4, 2, 2, col);
      rect(c, x, CROWD_Y + 4 + row * 4, 2, 1, PAL.indigo);
    }
  }
  // the fence
  rect(c, -6, FENCE_Y, W + 12, 6, PAL.indigo);
  rect(c, -6, FENCE_Y, W + 12, 1, PAL.yellow);
  rect(c, -6, FENCE_Y + 5, W + 12, 1, PAL.ink);
  // the outfield, mown in bands that widen towards the camera
  rect(c, -6, FENCE_Y + 6, W + 12, 320 - FENCE_Y - 6, PAL.grassD);
  let y = FENCE_Y + 6;
  let h = 5;
  for (let i = 0; y < 330; i++) {
    if (i % 2 === 0) rect(c, -6, y, W + 12, Math.min(h, 330 - y), PAL.grass);
    y += h;
    h += 1 + (i % 2);
  }
  // the infield dirt: a wedge from the mound to the plate, and the circle round the plate
  for (let yy = 150; yy < 320; yy++) {
    const hw = 12 + (yy - 150) * 0.62;
    rect(c, Math.round(PLATE.x - hw), yy, Math.round(hw * 2), 1, PAL.dirt);
  }
  rect(c, PLATE.x - 70, 270, 140, 50, PAL.dirt);
  dither(c, PLATE.x - 70, 266, 140, 4, PAL.grass, PAL.dirt);
  // foul lines
  line(c, PLATE.x - 4, 296, -20, FENCE_Y + 6, PAL.snow);
  line(c, PLATE.x + 4, 296, 200, FENCE_Y + 6, PAL.snow);
  // the mound
  rect(c, PITCHER.x - 14, PITCHER.y - 2, 28, 5, PAL.dirt);
  rect(c, PITCHER.x - 10, PITCHER.y - 4, 20, 2, PAL.dirt);
  rect(c, PITCHER.x - 6, PITCHER.y + 3, 12, 1, PAL.dirtD);
  // the plate
  rect(c, PLATE.x - 8, PLATE.y - 4, 17, 3, PAL.snow);
  rect(c, PLATE.x - 8, PLATE.y - 1, 17, 3, PAL.snow);
  rect(c, PLATE.x - 6, PLATE.y + 2, 13, 2, PAL.snow);
  rect(c, PLATE.x - 3, PLATE.y + 4, 7, 1, PAL.snow);
}

// ---------------------------------------------------------------- the pitcher's beats
// SET: standing still. WIND-UP (WINDUP_MS, the same every pitch): the hands come up, the leg kicks high and holds, the
// arm goes back. RELEASE: the arm snaps forward on one frame, with a pop at the hand. Then the follow-through.
const G = GROUND_ANKLE;
// Five distinct frames, authored for the figure facing right (the front view mirrors them), bigger than the rig's own.
const PITCH_ANIM: Anim = {
  frames: [
    // 0 set: standing, hands together at the belt
    fp({ chest: [16, 12], hip: [16, 20], rh: [17, 16], lh: [15, 16], rf: [19, G], lf: [13, G] }),
    // 1 hands up, the back knee comes up
    fp({ chest: [16, 11], hip: [16, 19], rh: [17, 8], lh: [15, 8], rf: [19, G], lf: [14, 22], kneeL: [-1.5, -0.5] }),
    // 2 the leg kick: knee high, hands over the head, leaning back
    fp({ chest: [15, 11], hip: [16, 19], head: [14, 6], rh: [16, 3], lh: [13, 3], rf: [19, G], lf: [20, 16], kneeL: [1.5, -1] }),
    // 3 the arm goes back, the foot comes down in the stride
    fp({ chest: [16, 13], hip: [16, 20], head: [17, 8], rh: [7, 10], lh: [21, 12], rf: [24, G], lf: [10, G], elbowR: [-1, 0.2], elbowL: [1, 0.4] }),
    // 4 release: the arm snaps forward and up, the glove arm tucks in
    fp({ chest: [18, 13], hip: [16, 21], head: [19, 8], rh: [23, 4], lh: [11, 16], rf: [24, G], lf: [11, G], elbowR: [1, -0.4], elbowL: [-1, 1] }),
    // 5 follow-through: the arm comes down across the body
    fp({ chest: [19, 15], hip: [16, 21], head: [20, 10], rh: [19, 22], lh: [11, 17], rf: [24, G], lf: [11, G], elbowR: [0.5, 1], elbowL: [-1, 1] }),
  ],
  ms: [1000, 1000, 1000, 1000, 1000, 1000],
  loop: false,
};
// frame indexes: 0 set, 1 hands up, 2 leg kick, 3 arm back, 4 release, 5 follow-through
const UP_AT = 200;        // ms into the wind-up: the hands come up
const KICK_AT = 400;      // the leg kick, held
const BACK_AT = 760;      // the arm goes back, the foot comes down
const RELEASE_FRAME_MS = 100;
const FOLLOW_MS = 500;    // after the ball arrives, the pitcher stays in the follow-through, then he is set again

function pitcherFrame(v: PhoneView): number {
  const beat = (w: number, rel: number): number =>
    w < UP_AT ? 0 : w < KICK_AT ? 1 : w < BACK_AT ? 2 : w < WINDUP_MS ? 3 : rel < RELEASE_FRAME_MS ? 4 : 5;
  if (v.phase === 'ready') {
    const p = (v.clock + 500) % DEMO_LOOP;
    return p >= WINDUP_MS + 700 ? 0 : beat(p, p - WINDUP_MS);
  }
  const k = pitchAt(v.s.round, v.t);
  if (k < 0) return 0;
  if (v.t >= arrivalAt(v.s.round, k) + FOLLOW_MS) return 0;
  const w = v.t - windupStart(v.s.round, k);
  return beat(w, w - WINDUP_MS);
}

const pitcherHand = (frame: number): { x: number; y: number } => {
  const h = mirrorHand(frame);
  return { x: PITCHER.x - 16 * PITCHER_SCALE + h.x * PITCHER_SCALE, y: PITCHER.y - 32 * PITCHER_SCALE + h.y * PITCHER_SCALE };
};
function mirrorHand(frame: number): { x: number; y: number } {
  const p = handAt(PITCH_ANIM, frame, 'front', 'npc').front;
  return { x: p[0], y: p[1] };
}
const HAND = pitcherHand(4);

// ---------------------------------------------------------------- the ball
interface Ball { x: number; y: number; size: number; gy: number }

const VX = (HAND.x - S0 * ARR.x) / (1 - S0);
const H1 = GROUND_PLATE - ARR.y;
const GY0 = HORIZON + (GROUND_PLATE - HORIZON) * S0;
const H0 = (GY0 - HAND.y) / S0;
// The true-perspective scale at the fraction f of the flight: S0 at the hand, 1 at the plate, growing on past it.
const scaleAt = (f: number): number => (f <= 1 ? 1 / (1 / S0 - (1 / S0 - 1) * Math.max(0, f)) : 1 + (f - 1) * (1 / S0 - 1));

// The pitch coming in, f the fraction of its flight: on a straight line from the hand to the plate, its height above the
// ground falling a little, its shadow straight beneath it.
export function approach(f: number): Ball {
  const sc = scaleAt(f);
  const gy = HORIZON + (GROUND_PLATE - HORIZON) * sc;
  const h = H0 + (H1 - H0) * Math.max(0, f);
  return {
    x: Math.round(VX + (ARR.x - VX) * sc),
    y: Math.round(gy - h * sc),
    size: Math.max(3, Math.round(8 * sc)),
    gy: Math.round(gy),
  };
}

// The ball's shadow on the dirt: flat ink, two rows, so it reads on the dirt and on the white plate.
function drawShadow(c: C, b: Ball): void {
  const w = b.size + 4;
  rect(c, b.x - Math.floor(w / 2), b.gy, w, 2, PAL.ink);
  rect(c, b.x - Math.floor(w / 2) + 1, b.gy - 1, w - 2, 1, PAL.dirtD);
}

function drawBall(c: C, b: { x: number; y: number; size: number }): void {
  const r = Math.floor(b.size / 2);
  rect(c, b.x - r - 1, b.y - r - 1, b.size + 2, b.size + 2, PAL.ink);
  rect(c, b.x - r, b.y - r, b.size, b.size, PAL.white);
}

// How long a speed's streak is: the fast ball leaves a short one, the medium ball a hint of one, the slow ball none.
const STREAK: Record<Speed, number> = { slow: 0, medium: 1, fast: 3 };
function drawStreak(c: C, f: number, flight: number, speed: Speed): void {
  const n = STREAK[speed];
  for (let j = n; j >= 1; j--) {
    const b = approach(f - (j * 26) / flight);
    const r = Math.floor(b.size / 2);
    rect(c, b.x - r, b.y - r, b.size, b.size, j === 1 ? PAL.mist : PAL.night);
    if (j === 1 && n === 3) rect(c, b.x - r + 1, b.y - r + 1, Math.max(1, b.size - 2), Math.max(1, b.size - 2), PAL.snow);
  }
}

// The pop at the hand on the release frame: a small white burst.
function drawPop(c: C, age: number): void {
  if (age < 0 || age >= 60) return;
  const g = age < 30 ? 2 : 3;
  rect(c, HAND.x - g, HAND.y, g * 2 + 1, 1, PAL.white);
  rect(c, HAND.x, HAND.y - g, 1, g * 2 + 1, PAL.white);
  rect(c, HAND.x - 1, HAND.y - 1, 3, 3, PAL.white);
}

// A ball struck from the point s: flies away into the field, shrinking. A home run rises over the fence into the crowd;
// a hit comes down in the outfield (the farther the deeper); a foul spins off to dir's side.
type Flight = 'hr' | 'hit' | 'foul';
function outPos(kind: Flight, s: { x: number; y: number }, feet: number, angle: number, dir: number, g: number): Ball {
  let ex: number;
  let ey: number;
  let lift: number;
  if (kind === 'foul') {
    ex = PLATE.x + dir * 120;
    ey = 140;
    lift = 44;
  } else {
    ex = PLATE.x + Math.sin(deg(angle)) * feet * 0.3;
    ey = kind === 'hr' ? CROWD_Y + 8 : Math.round(PLATE.y - 38 - (PLATE.y - 38 - (FENCE_Y + 10)) * Math.pow(feet / 400, 0.8));
    lift = kind === 'hr' ? 40 : 26 + feet / 20;
  }
  const x = Math.round(s.x + (ex - s.x) * g);
  const y = Math.round(s.y + (ey - s.y) * g - Math.sin(g * Math.PI) * lift);
  return { x, y, size: Math.max(2, Math.round((kind === 'foul' ? 7 : 8) - 6 * g)), gy: y };
}

// A rival's ball: dithered (every other pixel), in their colour.
function drawGhostBall(c: C, b: { x: number; y: number }, colour: string): void {
  const ramp = teamRamp(colour);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i + j) % 2 === 0) rect(c, b.x - 1 + i, b.y - 1 + j, 1, 1, ramp.light);
}

// ---------------------------------------------------------------- the pitcher and the batter
const DEMO_LOOP = 2200;   // the ready state's ghost pitch: a windup, then a ball
const DEMO_FLIGHT = 750;

// The freeze on contact: a home run a blink, anything else long enough to read where the ball was against the bat.
const hitStop = (sw: Swing): number => (sw.kind === 'hr' ? 50 : 110);
const SWING_ANIM_AT = 160;  // the swing's own clock: its first frame is the cocked bat, frame 1 (the bat across) starts at 160
const SHAKE_MS = 240;
const SHAKE: Record<Outcome, number> = { hr: 3, hit: 2, foul: 1, miss: 1 };
const contact = (sw: Swing): boolean => sw.kind === 'hr' || sw.kind === 'hit' || sw.kind === 'foul';

// The frame's time as the batter and the struck ball see it: frozen for the hit-stop after a contact, then shifted by it.
function viewTime(s: BaseballState, now: number): number {
  let best: Swing | null = null;
  for (const sw of s.swings) if (sw && contact(sw) && sw.touch !== null && now >= sw.resolveAt && (!best || sw.resolveAt > best.resolveAt)) best = sw;
  if (!best || now - best.resolveAt > 1500) return now;
  const stop = hitStop(best);
  return now - best.resolveAt < stop ? best.resolveAt : now - stop;
}

function batterAnim(v: PhoneView, vnow: number): { anim: 'batStance' | 'batSwing' | 'cheer' | 'slump'; t: number } {
  if (v.phase === 'ready') return { anim: 'batStance', t: v.clock };
  let last: Swing | null = null;
  for (const sw of v.s.swings) if (sw && sw.touch !== null && vnow >= sw.touch && (!last || sw.touch > last.touch!)) last = sw;
  if (last) {
    const since = vnow - last.touch!;
    // The bat stays cocked until the judging frame, and on that very frame it is across the plate.
    if (since < 700) return { anim: 'batSwing', t: since < SWING_MS - 8 ? 0 : SWING_ANIM_AT + (since - (SWING_MS - 8)) };
    if (since < 1900 && last.resolved) {
      if (last.kind === 'hr') return { anim: 'cheer', t: since - 700 };
      if (last.kind === 'miss') return { anim: 'slump', t: since - 700 };
    }
  }
  return { anim: 'batStance', t: v.clock };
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
    const age = now - sw.resolveAt - (contact(sw) ? hitStop(sw) : 0);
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
  const k = v.phase === 'ready' ? -1 : pitchAt(s.round, v.t);
  const vnow = playing || v.phase === 'over' ? viewTime(s, v.now) : v.now;
  const shake = playing ? shakeOf(s, v.now) : { dx: 0, dy: 0 };

  c.save();
  c.translate(shake.dx, shake.dy);
  drawScene(c);

  shadow(c, PITCHER.x, PITCHER.y + 1, 28);
  drawCharacter(c, PITCHER.x, PITCHER.y, { character: 'npc', colour: PAL.charcoal, anim: PITCH_ANIM, t: pitcherFrame(v) * 1000, view: 'front', size: 'normal', scale: PITCHER_SCALE });

  // the ball coming in (the ghost pitch in the ready state), with its shadow on the ground
  let incoming: Ball | null = null;
  let past = false;
  if (v.phase === 'ready') {
    const f = ((v.clock + 500) % DEMO_LOOP - WINDUP_MS) / DEMO_FLIGHT;
    if (f >= 0 && f <= 1.2) incoming = approach(f);
    past = f > 1;
  } else if (k >= 0) {
    const sw = s.swings[k];
    const f = (v.now - releaseAt(s.round, k)) / s.round.pitches[k]!.flight;
    const struck = sw && contact(sw) && sw.resolved && v.now >= sw.resolveAt;
    if (f >= 0 && f <= 1.2 && !struck) {
      incoming = approach(f);
      drawStreak(c, f, s.round.pitches[k]!.flight, s.round.pitches[k]!.speed);
    }
    past = f > 1;
    if (f >= 0 && f < 0.1) drawPop(c, v.now - releaseAt(s.round, k));
  }
  if (incoming) drawShadow(c, incoming);
  if (incoming && !past) drawBall(c, incoming);

  const ba = batterAnim(v, vnow);
  shadow(c, BATTER.x, BATTER.y + 1, 34);
  drawCharacter(c, BATTER.x, BATTER.y, { character: v.me.character as never, colour: v.me.colour, anim: ba.anim, t: ba.t, view: 'back', prop: 'bat', scale: 3 });
  if (incoming && past) drawBall(c, incoming); // a ball that is past the bat is nearer the camera than the batter

  if (playing || v.phase === 'over') {
    // my balls: struck ones fly away, a miss gets a swish
    for (let i = 0; i < s.swings.length; i++) {
      const sw = s.swings[i];
      if (!sw) continue;
      if (contact(sw) && sw.touch !== null && sw.resolved) {
        const age = vnow - sw.resolveAt;
        const kind = sw.kind as Flight;
        const dir = sw.e !== null && sw.e < 0 ? -1 : 1;
        const fc = (sw.resolveAt - releaseAt(s.round, i)) / s.round.pitches[i]!.flight;
        const st = approach(Math.min(1.25, Math.max(0.6, fc)));
        const dur = kind === 'foul' ? FOUL_MS : ARC_MS;
        if (age < 0 || age > dur + 450) continue;
        const g = Math.min(1, age / dur);
        if (age <= 0) {
          drawShadow(c, st); // where the ball and its shadow were at the moment of contact
          drawStar(c, st.x, st.y, kind === 'hr' ? 7 : kind === 'hit' ? 5 : 3);
          drawBall(c, st);
          continue;
        }
        if (age < 60) drawStar(c, st.x, st.y, kind === 'hr' ? 5 : 3);
        for (let j = 5; j >= 1; j--) {
          const gj = g - j * 0.05;
          if (gj <= 0) continue;
          const tp = outPos(kind, st, sw.feet, sw.angle, dir, gj);
          rect(c, tp.x, tp.y, j < 3 ? 2 : 1, j < 3 ? 2 : 1, j < 3 ? PAL.white : PAL.mist);
        }
        const bp = outPos(kind, st, sw.feet, sw.angle, dir, g);
        if (g < 1) {
          if (kind === 'foul' && Math.floor(age / 50) % 2 === 1) {
            rect(c, bp.x - 1, bp.y - 2, 3, 5, PAL.ink); rect(c, bp.x - 2, bp.y - 1, 5, 3, PAL.ink);
            rect(c, bp.x, bp.y - 1, 1, 3, PAL.white); rect(c, bp.x - 1, bp.y, 3, 1, PAL.white);
          } else drawBall(c, bp);
        } else if (kind === 'hit' && age < dur + 250) {
          rect(c, bp.x - 2, bp.y, 5, 1, PAL.dirt); rect(c, bp.x - 1, bp.y - 1, 3, 1, PAL.snow); // lands: a puff of chalk
        } else if (kind === 'hr' && age < dur + 450) {
          for (const [dx, dy] of [[-5, -2], [4, -4], [-2, 3], [6, 2], [0, -6]] as const) {
            rect(c, bp.x + dx, bp.y + dy, 2, 2, (Math.floor(age / 60) + dx) % 2 ? PAL.yellow : PAL.white); // the crowd goes up
          }
        }
      } else if (sw.touch !== null && sw.kind === 'miss') {  // (decided from the touch, before the ball has passed)
        const age = v.now - sw.touch;
        if (age >= 20 && age < 200) {
          // the swish: the bat's sweep over the plate
          const n = Math.min(16, Math.floor((age - 20) / 8));
          for (let i2 = 0; i2 <= n; i2++) {
            const a = deg(-72 + i2 * 5);
            const lead = i2 > n - 5;
            rect(c, Math.round(82 + Math.cos(a) * 46), Math.round(250 + Math.sin(a) * 46), lead ? 3 : 2, lead ? 3 : 2, lead ? PAL.white : PAL.mist);
          }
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
        drawGhostBall(c, outPos(isHr(h.feet) ? 'hr' : 'hit', approach(1), h.feet, h.angle, 1, age / RIVAL_ARC_MS), r.player.colour);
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

  if (playing || v.phase === 'over') for (const sw of s.swings) if (sw && sw.resolved) drawWord(c, sw, v.now);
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
