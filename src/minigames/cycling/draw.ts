// Keirin drawing for the phone: the side-on track that follows your front wheel (1 m = 6 px, the wheel fixed at
// x = 70), the banking behind with the rivals on it, the pacer, the slipstream zone, the reach flag, the legs bar and
// the words that say what is going on. Everything is whole art pixels from the pixel kit's palette
// (docs/art.md) and a function of the state and the game clock.
//
// Layout (px, 180 x 320): HUD 0-29 | one banner 31-52 | the world 56-184 (a 20 px wall, then the banked track with
// the rivals in three depth rows and your lane at the bottom) = 40% of the screen | legs bar and the two status
// lines 185-225 | the throttle pad 230-272 (taller, with the hint hand, while the hint shows).

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, bar, dither, drawCharacter, drawGestureHint, drawProp, panel, rect, shadow, tag, teamRamp, text,
  textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  BELL_M, DURATION_MS, LIMIT_MS, LAP_M, LAPS, PAR_MS, RACE_M, ZONE_FAR, ZONE_NEAR, gapNow, pacerPosAt, pedalTime, poseName,
  reachNow, tellDir, closingFast, gapText, surgeWindow, CHASE_LEGS, type CyclingState, type Label,
} from './logic';

type C = CanvasRenderingContext2D;

export const FRONT_X = 80;   // px: your front hub
export const PX_PER_M = 5;
export const GY = 162;       // the ground under the wheels
const WALL_TOP = 56;
const TRACK_TOP = 76;
const TRACK_BOT = 184;
const WHEEL_R = 6;           // the rig's wheel, px (so a gap of g metres is 6 g px between the tyres)
const ROW_FEET = [96, 114, 132] as const; // the three banking rows' feet (far, middle, near)
const LABEL_TOP = 31;
const PAR_TAG_Y = 59;          // the par rider's words sit on the wall, above every rival row
const DERNY_LEAVES_MS = 1000; // the derny lifts off the track over the first 600 ms after the pull-off and is gone by this
const NEAR_M = 15;           // a rival this far behind or ...
const FAR_M = 19;            // ... ahead is on the screen; beyond that an edge marker
const FIGURES = 5;           // rival figures at once; with the par rider that is the six ghosts of the art bible

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
const xOf = (metres: number, me: number): number => Math.round(FRONT_X + (metres - me) * PX_PER_M);

export interface RivalView {
  player: MinigamePlayer;
  d: number;               // metres: the front wheel (the line, once finished)
  pose: number;
  finished: boolean;
  row: 0 | 1 | 2;
  kind: 'figure' | 'marker' | 'edge' | 'mark';
}

export interface PhoneView {
  s: CyclingState;
  t: number;               // the frame's game time (0 in the ready state)
  clock: number;           // runs in the countdown too (the hand, the pedals)
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  hint: boolean;
  readyMs: number;         // wall ms into the countdown (0 once it is over): the lines and the demonstration run on it
  demoT?: number;          // the demonstration's own time while the countdown shows it
  won: boolean;            // nobody seen has beaten your time
  solo: boolean;
  note: { text: string; tone: 'good' | 'warn' | 'bad' } | null; // a change in the order, said in words (1x, line B)
}

const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;

// ---------------------------------------------------------------- small pieces
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): void {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
}

// A 1x line on a panel across the phone (the status lines).
function line1(c: C, y: number, str: string, colour: string, x = 4, w = 172): void {
  panel(c, x, y, w, 12);
  text(c, str, x + Math.floor(w / 2), y + 2, { align: 'center', colour });
}

const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

// A little triangle (the font has no angle brackets): 5 px tall, 3 wide, pointing left or right.
function triangle(c: C, x: number, y: number, dir: 1 | -1, colour: string): void {
  const col = (i: number): number => (dir === 1 ? x + 2 - i : x + i);
  rect(c, col(0), y + 2, 1, 1, colour);
  rect(c, col(1), y + 1, 1, 3, colour);
  rect(c, col(2), y, 1, 5, colour);
}

// ---------------------------------------------------------------- the venue
function drawVenue(c: C, me: number): void {
  // the wall behind the track: 20 px of the 320 (the rivals' rows are on the track itself)
  rect(c, 0, WALL_TOP, PX_W, 20, PAL.navy);
  rect(c, 0, WALL_TOP, PX_W, 1, PAL.slate);
  // posts on the wall every 20 m, scrolling with the track
  const first = Math.floor((me - FRONT_X / PX_PER_M) / 20) * 20;
  for (let m = first; m < me + 32; m += 20) {
    const x = xOf(m, me);
    if (x < -2 || x > PX_W) continue;
    rect(c, x, WALL_TOP + 1, 1, 19, PAL.night);
  }
  // the track
  rect(c, 0, TRACK_TOP - 4, PX_W, 4, PAL.woodD);
  rect(c, 0, TRACK_TOP, PX_W, TRACK_BOT - TRACK_TOP, PAL.wood);
  rect(c, 0, TRACK_BOT, PX_W, 2, PAL.woodD);
  // faint lines between the depth rows
  for (const y of [105, 123, 141]) dither(c, 0, y, PX_W, 1, PAL.wood, PAL.woodD);
  // lane dashes every 4 m, and a lane line below the wheels
  const f4 = Math.floor((me - FRONT_X / PX_PER_M) / 4) * 4;
  for (let m = f4; m < me + 32; m += 4) {
    const x = xOf(m, me);
    rect(c, x, GY + 4, 10, 1, PAL.woodD);
  }
}

// Distance boards every 10 m along the rail (to go), a number on every 50th.
// A number is left off where a rival's name tag or initial sits over the board (`avoid`: screen x of the rivals on the far row).
function drawBoards(c: C, me: number, avoid: readonly number[] = []): void {
  const first = Math.max(0, Math.floor((me - FRONT_X / PX_PER_M) / 10) * 10);
  for (let m = first; m <= RACE_M && m < me + 32; m += 10) {
    const x = xOf(m, me);
    if (x < -8 || x > PX_W + 8) continue;
    const big = m % 50 === 0;
    rect(c, x, TRACK_TOP + 1, 1, big ? 8 : 4, PAL.snow);
    if (big && m < RACE_M && !avoid.some((ax) => x + 2 < ax + 9 && x + 2 + textWidth(String(RACE_M - m)) > ax - 7)) {
      const label = String(RACE_M - m);
      text(c, label, x + 2, TRACK_TOP + 2, { colour: PAL.snow, shadow: true });
    }
  }
}

function drawFinish(c: C, me: number): void {
  const x = xOf(RACE_M, me);
  if (x < -8 || x > PX_W + 4) return;
  for (let y = TRACK_TOP; y < TRACK_BOT; y += 2) {
    for (let k = 0; k < 2; k++) rect(c, x + k * 2, y, 2, 2, ((y - TRACK_TOP) / 2 + k) % 2 === 0 ? PAL.ink : PAL.snow);
  }
  rect(c, x, TRACK_TOP - 5, 4, 5, PAL.yellow);
  text(c, 'FINISH', x + 7, TRACK_BOT - 8, { colour: PAL.white, shadow: true });
}

// ---------------------------------------------------------------- the pacer, the zone, the flag
// The derny's rear hub is the pacer's back-wheel position plus a tyre: with your front tyre at FRONT_X + 6, a gap of g
// metres puts the tyres 6 g px apart.
const dernyHub = (pacerPos: number, me: number): number => Math.round(FRONT_X + WHEEL_R + (pacerPos - me) * PX_PER_M + WHEEL_R);

function drawZone(c: C, s: CyclingState, t: number, me: number): void {
  if (t >= s.pacer.bellMs) return;
  const pos = pacerPosAt(s.pacer, t);
  const edge = dernyHub(pos, me) - WHEEL_R;     // the derny's rear tyre
  const x0 = edge - Math.round(ZONE_FAR * PX_PER_M);
  const x1 = edge - Math.round(ZONE_NEAR * PX_PER_M);
  if (x1 < 0 || x0 > PX_W) return;
  // The one bright shape on the track: a green column your front tyre should be inside.
  dither(c, x0, GY - 26, x1 - x0, 22, PAL.wood, PAL.good);
  rect(c, x0, GY - 4, x1 - x0, 9, PAL.good);
  rect(c, x0, GY - 4, x1 - x0, 1, PAL.snow);
  rect(c, x0 - 1, GY - 26, 1, 31, PAL.good);
  rect(c, x1, GY - 26, 1, 31, PAL.good);
}

function drawZoneWord(c: C, s: CyclingState, t: number, me: number): void {
  if (t >= s.pacer.bellMs) return;
  const pos = pacerPosAt(s.pacer, t);
  const edge = dernyHub(pos, me) - WHEEL_R;
  const mid = edge - Math.round(((ZONE_FAR + ZONE_NEAR) / 2) * PX_PER_M);
  const w = textWidth('THE GREEN') + 4;
  const x = clamp(Math.round(mid - w / 2), 1, PX_W - w - 1);
  tag(c, x, GY + 7, 'THE GREEN', PAL.good);
}

// The derny is on the track until it has lifted off after the pull-off.
export const dernyShown = (s: CyclingState, t: number): boolean => t - s.pacer.bellMs <= DERNY_LEAVES_MS;

function drawDerny(c: C, s: CyclingState, t: number, me: number, clock: number): void {
  const pos = pacerPosAt(s.pacer, t);
  const hub = dernyHub(pos, me);
  const x = hub + 10; // the prop's anchor: its rear hub is 10 px left of it
  if (x < -20 || x > PX_W + 24) return;
  const after = t - s.pacer.bellMs;
  if (!dernyShown(s, t)) return; // the pacer has pulled off the track: it is never drawn again (not ahead of a rider at the finish)
  const lift = after < 0 ? 0 : Math.min(4, Math.floor(after / 150)) * 5;
  const y = GY - lift;
  shadow(c, x, y + 1, 26);
  drawProp(c, x, y, { kind: 'derny' });
  // the exhaust: a puff of three squares that step back and fade by value, before a surge
  if (after < 0 && tellDir(s.pacer, t) !== 0) {
    const k = Math.floor(clock / 90) % 3;
    for (let i = 0; i < 3; i++) {
      const sz = 3 - Math.min(2, i);
      rect(c, hub - 11 - (i + k) * 3, y - 8 - ((i + k) % 2) * 2, sz, sz, i === 0 ? PAL.snow : i === 1 ? PAL.mist : PAL.lavender);
    }
    const up = tellDir(s.pacer, t) > 0;
    const word = up ? 'PACER SPEEDS UP' : 'PACER EASES';
    tag(c, clamp(hub + 2, 1, PX_W - textWidth(word) - 5), y - 26, word, up ? PAL.orange : PAL.teal);
  }
}

// The reach flag on the track at how far a full sprint would take you: red while it falls short of the line, green once
// it covers it (or an edge flag with the metres when it is off the screen). Its words sit under your wheels.
function drawReach(c: C, s: CyclingState, me: number): void {
  const r = reachNow(s);
  const x = xOf(r.at, me) + 3; // the front tyre's nose
  const colour = r.go ? PAL.yellow : PAL.bad;
  const label = r.go ? 'GO' : 'WAIT';
  const w = textWidth(label) + 4;
  const ty = GY + 9;
  if (x > PX_W - 12) {
    tag(c, PX_W - w - 1, ty, label, colour);
    rect(c, PX_W - 5, GY - 28, 4, 28, PAL.ink);
    rect(c, PX_W - 4, GY - 27, 2, 26, colour);
    return;
  }
  rect(c, x, GY - 28, 2, 28, PAL.ink);
  rect(c, x, GY - 27, 1, 26, PAL.snow);
  rect(c, x + 1, GY - 28, 12, 9, PAL.ink);
  rect(c, x + 2, GY - 27, 10, 7, colour);
  rect(c, x + 2, GY - 27, 10, 1, PAL.snow);
  tag(c, clamp(x - Math.round(w / 2), 1, PX_W - w - 1), ty, label, colour);
}

// ---------------------------------------------------------------- the riders
function drawRivals(c: C, v: PhoneView, me: number): void {
  const t = v.s.t;
  // the par rider: the opponent at far size in mist, riding the par time evenly
  const par = clamp((RACE_M * Math.max(0, v.phase === 'ready' ? 0 : t)) / PAR_MS, 0, RACE_M);
  const parX = xOf(par, me);
  const parRow = 0;
  const parLabel = `BEAT PAR ${(PAR_MS / 1000).toFixed(1)}s`;
  if (parX >= -8 && parX <= PX_W + 8) {
    drawCharacter(c, parX - 4, ROW_FEET[parRow], { character: 'npc', colour: PAL.mist, anim: v.phase === 'playing' ? 'pedal' : 'bikeIdle', t: pedalTime(par), view: 'side', size: 'far' });
    const w = textWidth(parLabel) + 4;
    tag(c, clamp(parX - Math.round(w / 2), 1, PX_W - w - 1), PAR_TAG_Y, parLabel, PAL.steel);
  } else if (parX > PX_W) {
    const w = textWidth('PAR') + 10;
    tag(c, PX_W - w - 1, PAR_TAG_Y, 'PAR   ', PAL.steel);
    triangle(c, PX_W - 9, PAR_TAG_Y + 2, 1, PAL.white);
  } else {
    tag(c, 1, PAR_TAG_Y, '   PAR', PAL.steel);
    triangle(c, 3, PAR_TAG_Y + 2, -1, PAL.white);
  }
  // rivals, far rows first so the near row overlaps them
  const order = v.rivals.slice().sort((a, b) => b.row - a.row);
  let named = 0;
  const nearest = v.rivals.slice().sort((a, b) => Math.abs(a.d - v.s.pos) - Math.abs(b.d - v.s.pos));
  const nameFor = new Set(nearest.slice(0, 3).map((r) => r.player.id));
  for (const r of order) {
    const x = xOf(r.d, me);
    const y = ROW_FEET[r.row];
    if (r.kind === 'figure') {
      drawCharacter(c, x - 4, y, {
        character: r.player.character as never, colour: r.player.colour, anim: poseName(r.pose), t: pedalTime(r.d), view: 'side', size: 'far', ghost: true,
      });
      if (nameFor.has(r.player.id)) {
        rect(c, x - 5, y - 20, textWidth(initial(r.player)) + 2, 9, teamRamp(r.player.colour).dark);
        text(c, initial(r.player), x - 4, y - 19, { colour: PAL.white });
        named++;
      }
    } else if (r.kind === 'marker' || r.kind === 'mark') {
      marker(c, x, y - 3, r.player.colour);
      text(c, initial(r.player), x - 2, y - 13, { colour: teamRamp(r.player.colour).light, shadow: true });
    } else {
      const left = x < FRONT_X;
      const w = 11;
      const ex = left ? 1 : PX_W - w - 1;
      const ramp = teamRamp(r.player.colour);
      rect(c, ex, y - 12, w, 9, ramp.dark);
      rect(c, ex, y - 4, w, 1, ramp.mid);
      text(c, initial(r.player), ex + (left ? 5 : 1), y - 11, { colour: PAL.white });
      triangle(c, left ? ex + 1 : ex + w - 4, y - 10, left ? -1 : 1, PAL.white);
    }
  }
  void named;
}

function afterLine(s: CyclingState, v: PhoneView): number {
  // After the line the rider rolls on a little, easing off.
  if (!s.finished || s.score === null || s.score > DURATION_MS) return 0;
  const tau = Math.max(0, (v.t - s.finishedAt + v.overMs) / 1000);
  const decel = 1.6;
  const limit = s.speed / decel;
  const k = Math.min(tau, limit);
  return s.speed * k - 0.5 * decel * k * k;
}

function drawMe(c: C, v: PhoneView, me: number): void {
  const { s } = v;
  const holding = s.holding && s.touchedMs <= 0 && !s.finished;
  const x = FRONT_X - 9; // the bike's anchor: its front hub is 9 px right of it
  let anim: 'pedal' | 'pedalSprint' | 'bikeArmsUp' | 'bikeSlump' = holding ? 'pedalSprint' : 'pedal';
  let t = pedalTime(me);
  if (s.legs && s.holding && !s.finished) {
    anim = 'bikeSlump';
    t = Math.max(0, v.t - s.legsAt);
  }
  if (s.finished && s.score !== null && s.score <= DURATION_MS && v.won) {
    anim = 'bikeArmsUp';
    t = Math.max(0, v.t - s.finishedAt) + v.overMs;
  }
  // wheels touching: a stepped wobble
  const wob = s.touchedMs > 0 ? (Math.floor(s.t / 60) % 2 === 0 ? -1 : 1) : 0;
  shadow(c, x, GY + 1, 26);
  drawCharacter(c, x + wob, GY, { character: v.me.character as never, colour: v.me.colour, anim, t, view: 'side' });
}

// The last lap looks harder (P3): a red band under the stands, the boards in warning colours, and speed streaks
// along the track that lengthen with your speed.
function drawLastLap(c: C, s: CyclingState, me: number, t: number): void {
  rect(c, 0, 53, PX_W, 2, PAL.bad);
  const n = Math.round(s.speed / 3);
  for (let i = 0; i < n; i++) {
    const lane = (i * 5) % 7;
    const y = TRACK_TOP + 8 + lane * 14 + (i % 2);
    const len = 4 + Math.round(s.speed / 2);
    const x = ((((i * 37) - Math.floor(me * PX_PER_M * 2.2 + t * 0.0)) % 200) + 200) % 200 - 10;
    rect(c, x, y, len, 1, PAL.woodD);
  }
}

// ---------------------------------------------------------------- the HUD
// The pacer is off and this rider is on their own last lap (the header, the lap counter and the B line use it).
const ownBellLap = (s: CyclingState): boolean => s.actTwo && s.pos >= RACE_M - LAP_M;

function lapText(s: CyclingState): string {
  if (s.pos >= RACE_M - LAP_M) return 'BELL LAP'; // this rider's own last lap
  return `LAP ${Math.min(LAPS - 1, Math.floor(s.pos / LAP_M) + 1)}/${LAPS}`;
}

function drawMap(c: C, v: PhoneView): void {
  const x0 = 4;
  const w = 172;
  rect(c, x0, 26, w, 1, PAL.slate);
  for (let k = 0; k <= LAPS; k++) rect(c, x0 + Math.round((w - 1) * ((k * LAP_M) / RACE_M)), 24, 1, 5, PAL.mist);
  const at = (m: number): number => x0 + Math.round((w - 1) * clamp(m / RACE_M, 0, 1));
  for (const r of v.rivals) rect(c, at(r.d) - 1, 25, 3, 3, teamRamp(r.player.colour).mid);
  if (!v.s.actTwo && v.phase === 'playing') rect(c, at(pacerPosAt(v.s.pacer, v.s.t)) - 1, 24, 3, 5, PAL.yellow);
  const x = at(v.s.pos);
  rect(c, x - 2, 24, 5, 5, PAL.ink);
  rect(c, x - 1, 25, 3, 3, teamRamp(v.me.colour).light);
}

function drawHud(c: C, v: PhoneView, me: number): void {
  const { s } = v;
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, 'KEIRIN', 4, 2, { colour: PAL.mist });
  const lap = lapText(s);
  const blink = s.actTwo && Math.floor(s.t / 400) % 2 === 0;
  text(c, lap, 90, 2, { align: 'center', colour: s.actTwo ? (blink ? PAL.yellow : PAL.white) : PAL.white, shadow: true });
  const togo = `${Math.max(0, Math.ceil(RACE_M - me))}m TO GO`;
  text(c, togo, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'lower-wins', par: PAR_MS, parText: `${(PAR_MS / 1000).toFixed(1)}s`, gapText, w: 172, tieWithin: 50 });
  drawMap(c, v);
}

// ---------------------------------------------------------------- the panels under the track
// Every status line is at most 24 characters (it must fit the phone at 390 px).
export function statusA(v: PhoneView): { text: string; colour: string } {
  const { s } = v;
  const gap = gapNow(s);
  if (v.phase === 'ready') return { text: 'GET READY', colour: PAL.good };
  if (s.finished) {
    const ok = s.score !== null && s.score <= DURATION_MS;
    return { text: ok ? 'FINISHED' : 'TIME UP', colour: ok ? PAL.good : PAL.bad };
  }
  if (s.touchedMs > 0) return { text: 'TOUCHED WHEELS', colour: PAL.bad };
  if (s.legs && s.holding) return { text: 'LEGS GONE: EASE OFF', colour: PAL.bad };
  // From the pull-off the one instruction is the flag's: WAIT FOR GO until it turns, GO! after (fix 6, item 4)
  if (s.actTwo) return reachNow(s).go ? { text: 'GO!', colour: PAL.yellow } : { text: 'WAIT FOR GO', colour: PAL.bad };
  if (closingFast(s)) return { text: 'CLOSING FAST: EASE NOW', colour: PAL.orange };
  // Off the back: hold to chase while there are legs for it, ease to refill when there are not (never both)
  if (gap > ZONE_FAR) {
    if (s.legs || s.stamina < CHASE_LEGS) return { text: 'LEGS LOW: EASE TO REFILL', colour: PAL.bad };
    return { text: `TOO FAR BACK ${gap.toFixed(1)}m: HOLD`, colour: PAL.yellow };
  }
  if (s.holding && s.stamina < 30) return { text: 'EASE OFF: LEGS LOW', colour: PAL.orange };
  if (s.holding && gap < 0.9) return { text: 'EASE OFF: TOO CLOSE', colour: PAL.orange };
  if (surgeWindow(s.pacer, s.t) > 0 && s.stamina >= CHASE_LEGS) return { text: 'HOLD: PACER SPEEDS UP', colour: PAL.orange };
  if (s.zone) return s.holding ? { text: 'EASE IN GREEN: REFILL', colour: PAL.yellow } : { text: 'REFILLING IN THE GREEN', colour: PAL.good };
  return { text: s.holding ? 'EASE OFF: TOO CLOSE' : 'IN THE GREEN: EASE', colour: s.holding ? PAL.orange : PAL.good };
}

// The countdown's two lines, one at a time every LESSON_MS, in step with the demonstration (demo.ts).
export const LESSONS = ['LET GO IN THE GREEN', 'HOLD WHEN IT SPEEDS UP'] as const;
export const LESSON_MS = 2000;

function drawPanels(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const ready = v.phase === 'ready';
  // the legs bar, named
  const low = s.stamina < 25;
  const colour = s.legs ? PAL.bad : low ? PAL.orange : PAL.teal;
  text(c, 'LEGS', 4, 187, { colour: PAL.mist });
  bar(c, 28, 185, 80, 8, s.stamina / 100, colour);
  const pct = `${Math.round(s.stamina)}%`;
  text(c, pct, 112, 187, { colour: s.legs ? PAL.bad : PAL.white });
  const kmh = `${Math.round(s.speed * 3.6)}km/h`;
  text(c, kmh, 176, 187, { align: 'right', colour: PAL.mist });

  const a = statusA(v);
  line1(c, 197, a.text, a.colour);

  // line B: the next thing and when (never a silent wait)
  let b = '';
  let bc: string = PAL.mist;
  const left = LIMIT_MS - s.t;
  if (v.note && !ready && !s.finished) {
    b = v.note.text;
    bc = TONE[v.note.tone];
  } else if (ready) {
    // teach the indicators before they matter, one at a time
    b = LESSONS[Math.floor(v.readyMs / LESSON_MS) % LESSONS.length]!;
  } else if (playing && !s.finished && left <= 3000) {
    b = `TIME UP IN ${Math.max(1, Math.ceil(left / 1000))}`;
    bc = Math.floor(s.t / 250) % 2 === 0 ? PAL.bad : PAL.white;
  } else if (s.finished) b = '';
  else if (!s.actTwo) {
    const toBell = Math.max(0, s.pacer.bellMs - s.t);
    if (toBell <= 3000) {
      b = `PACER OFF IN ${Math.max(1, Math.ceil(toBell / 1000))}`;
      bc = Math.floor(s.t / 250) % 2 === 0 ? PAL.yellow : PAL.white;
    } else {
      const laps = Math.max(1, Math.ceil((BELL_M - pacerPosAt(s.pacer, s.t)) / LAP_M));
      b = `BELL IN ${Math.ceil(toBell / 1000)}s  (${laps} LAP${laps > 1 ? 'S' : ''})`;
    }
  } else {
    const since = s.t - (s.bellAt ?? 0);
    b = since < 2200 && ownBellLap(s) ? 'PACER OFF: YOUR LAP' : `${Math.max(0, Math.round(RACE_M - s.pos))}m TO THE LINE`;
    bc = since < 2200 ? PAL.yellow : PAL.mist;
  }
  if (b !== '') line1(c, 211, b, bc);
}

// The pad: the thing you press (anywhere on the screen works; this is where the hand shows it). It says what the
// throttle is doing, and it is only as tall as its words need, unless the hint hand is on it.
const PAD_Y = 227;
// The pad's words: SPRINTING! only after GO, never on lap 2; before GO it says WAIT whatever the thumb is doing.
export function padWords(s: CyclingState): { head: string; sub: string } {
  const held = s.holding && s.touchedMs <= 0;
  if (s.actTwo) {
    const go = reachNow(s).go;
    return { head: go ? (held ? 'SPRINTING!' : 'GO!') : 'WAIT', sub: '' };
  }
  return held ? { head: 'PEDALLING!', sub: 'LET GO TO EASE OFF' } : { head: 'HOLD TO PEDAL', sub: 'ANYWHERE ON THE SCREEN' };
}

function drawPad(c: C, v: PhoneView): void {
  const { s } = v;
  if (s.finished) return;
  const held = s.holding && s.touchedMs <= 0;
  panel(c, 4, PAD_Y, 172, v.hint ? 74 : 38, { raised: held });
  const { head, sub } = padWords(s);
  const go = s.actTwo && head !== 'WAIT';
  const yHead = sub === '' ? PAD_Y + 11 : PAD_Y + 4;
  text(c, head, 90, yHead, { align: 'center', scale: 2, colour: head !== 'WAIT' && (held || go) ? PAL.yellow : PAL.white, shadow: true });
  if (sub !== '') text(c, sub, 90, PAD_Y + 22, { align: 'center', colour: PAL.mist });
}

// ---------------------------------------------------------------- labels and the end card
function drawLabels(c: C, s: CyclingState, now: number): void {
  // one banner at a time: the newest replaces the older, never two stacked
  const live = s.labels.filter((l) => now - l.at >= 0 && now - l.at <= 1600);
  const l = live[live.length - 1];
  if (l) drawLabel(c, l, now);
}

function drawLabel(c: C, l: Label, now: number): void {
  const age = now - l.at;
  if (age < 0 || age > 1600) return;
  if (age > 1300 && Math.floor(age / 100) % 2 === 0) return;
  const rise = Math.min(4, Math.floor(age / 100));
  // a long word (TOUCHED: 1 FREE) drops to 1x rather than run off the phone
  const scale = textWidth(l.text, 2) + 8 > PX_W - 2 ? 1 : 2;
  callout(c, FRONT_X, LABEL_TOP - rise + (scale === 2 ? 2 : 6), l.text, TONE[l.tone], scale);
}

function drawEndCard(c: C, v: PhoneView): void {
  const { s } = v;
  if (!s.finished || s.score === null || v.phase !== 'over' || v.overMs < 1000) return;
  const dnf = s.score > DURATION_MS;
  const big = dnf ? 'DID NOT FINISH' : `${(s.score / 1000).toFixed(2)}s`;
  const small = dnf ? `${Math.round(RACE_M - s.pos)}m SHORT` : v.won ? 'FASTEST SEEN' : 'YOUR TIME';
  const w = Math.max(textWidth(big, dnf ? 2 : 3), textWidth(small)) + 12;
  const h = dnf ? 38 : 46;
  const x = Math.round((PX_W - w) / 2);
  const y = 232;
  panel(c, x, y, w, h, { raised: true });
  text(c, big, x + Math.floor(w / 2), y + 5, { align: 'center', scale: dnf ? 2 : 3, colour: dnf ? PAL.bad : PAL.yellow, shadow: true });
  text(c, small, x + Math.floor(w / 2), y + h - 13, { align: 'center', colour: PAL.mist });
}

// ---------------------------------------------------------------- the whole phone screen
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const t = v.phase === 'ready' ? (v.demoT ?? 0) : s.t;
  const me = s.pos + afterLine(s, v);
  rect(c, 0, 0, PX_W, 320, PAL.night);
  drawVenue(c, me);
  drawBoards(c, me, v.rivals.filter((r) => r.row === 0 && r.kind !== 'edge').map((r) => xOf(r.d, me)));
  drawFinish(c, me);
  if (s.actTwo) drawLastLap(c, s, me, t);
  drawRivals(c, v, me);
  drawZone(c, s, t, me);
  drawDerny(c, s, t, me, v.clock);
  drawMe(c, v, me);
  if (!s.finished && s.actTwo && playing) drawReach(c, s, me);
  drawZoneWord(c, s, t, me);
  drawHud(c, v, me);
  drawPanels(c, v);
  drawPad(c, v);
  if (v.hint) drawGestureHint(c, 'hold-modulate', 78, PAD_Y + 52, v.clock, 'HOLD = FASTER');
  if (playing || v.phase === 'over') drawLabels(c, s, s.t);
  drawEndCard(c, v);
}

export { pedalTime };
