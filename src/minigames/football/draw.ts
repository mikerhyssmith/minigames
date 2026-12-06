// Penalty Save drawing: the phone (the goal seen from behind your keeper, rivals diving in it) and the stage
// world (the goal face-on, every keeper in front view). Everything is whole art pixels from the pixel kit and a
// function of game time and the state or the stream; nothing here is judged or sent.

import type { MinigamePlayer } from '../types';
import {
  CELL_W, ICON, PAL, PX_W, circle, dither, drawCharacter, drawGestureHint, drawProp, handAt, line, panel, rect, shadow, teamRamp, text,
  textWidth,
  type AnimName,
} from '../pixel';
import { ordinal, rankRows, rivalStripParts, STRIP_H, type RivalRow } from '../kit';
import {
  BEND_FROM, BODY_REACH, DIVE_BASE_MS, DIVE_SPEED, FIXED_SHOTS, GOAL, KEEPER, PAR_SAVES, PAR_SCORE, SHOTS, SPOT, TAKEOFF_MS, ballAt, crossAt, diveKind, flightMs,
  guideFraction, kickAt, runStart, shadowAt, shotNumberAt, type BookDive, type Dive, type FootballState, type Point, type ShotPlan, type ShotResult,
} from './logic';
import type { CharacterId } from '../../shared/characters';

type C = CanvasRenderingContext2D;

const px = (u: number): number => Math.round(u / 2);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// ---------------------------------------------------------------- the phone's layout (px)
export const LINE_Y = px(GOAL.line);   // 160: the goal line, where the keeper stands
export const GX0 = px(GOAL.l);         // 30
export const GX1 = px(GOAL.r);         // 150
export const GTOP = px(GOAL.top);      // 110: the crossbar
const SPOT_PX = { x: px(SPOT.x), y: px(SPOT.y) };
const STAND_BOTTOM = 36;
const GRASS_BOTTOM = 221;              // the pitch runs on in front of the goal, down to y 440 u
const NOTE_A = 198;                    // the teaching line, on the grass under the goal
const NOTE_B = 210;                    // the prompt
const CAPTION_Y = 181;                 // the hand's words, under it
const MARKS_Y = LINE_Y + 3;            // the rivals' ticks and crosses: one row along the goal line, under the markers
export const LABEL_TOP = 224;          // the band under the pitch: the 2x outcome label, the pips, the rival chips
const SUB_TOP = 246;
const PIPS_TOP = 277;
const CHIPS_TOP = 296;
const COUNTDOWN_LIFT = 22;             // in the countdown the waiting markers stand above the hand that presses the first shot's spot
const GHOST_LINE = LINE_Y - 14;        // the rivals' keepers stand at the back of the net, behind yours
// Rivals who have not dived wait as markers spread along the goal line, in join order; one who dives becomes a
// ghost keeper from his marker's x.
export const waitingX = (i: number, n: number): number => (n <= 1 ? 120 : Math.round(GOAL.l + 20 + (i * (GOAL.r - GOAL.l - 40)) / (n - 1)));
export const DEMO_POINT = FIXED_SHOTS[0]!;                // the shadow's end in the countdown demonstration
const TAKER_START_Y = 46;
const TAKER_COLOUR = PAL.charcoal;

export const LABEL_MS = 1100;          // an outcome label stands this long
const TAKER_GONE_MS = 450;             // the taker walks off this long after the ball has crossed
const TAKER_BACK_MS = 600;             // and is back at the start of the next run-up this long before it
const RIPPLE_MS = 420;
export const WINDUP_FROM = 4;          // from shot 5 the taker's boot goes back 150 ms before contact
export const WINDUP_MS = 150;

export const SHADOW_TRAIL = 4;         // px between the dots behind the shadow

// ---------------------------------------------------------------- keeper poses
// A pose and the frame where its gloves lead, with the figure's feet put where the gloves are on the target.
export interface Look {
  anim: AnimName;
  t: number;
  x: number;             // feet, px
  y: number;
  facing: 'right' | 'left';
  stretched: boolean;    // in the air, gloves on the dive's line
  lying: boolean;
  glove: Point | null;   // the gloves (u), while diving
}

type View = 'back' | 'front';

function poseOf(kind: ReturnType<typeof diveKind>): AnimName {
  return kind === 'low' ? 'keeperDiveLow' : kind === 'mid' ? 'keeperDiveMid' : kind === 'high' ? 'keeperDiveHigh' : kind === 'jump' ? 'keeperJump' : 'keeperSet';
}

// Where the sprite's feet go so that its gloves (the mean of the two hands in the pose's frame) land on (gx, gy) px.
function feetFor(anim: AnimName, frame: number, view: View, facing: 'right' | 'left', gx: number, gy: number, character?: CharacterId): Point {
  const h = handAt(anim, frame, view, character);
  const hx = (h.front[0] + h.back[0]) / 2;
  const hy = (h.front[1] + h.back[1]) / 2;
  return { x: Math.round(facing === 'left' ? gx - 15 + hx : gx + 16 - hx), y: Math.round(gy + 31 - hy) };
}

export interface LookIn {
  dive: Dive | BookDive | null;
  k: number;
  result: { saved: boolean } | null;
  now: number;
  home: Point;           // the keeper's centre when he stands (u)
  scale: number;         // px per u
  origin: Point;         // px of u = (0, 0)
  lineY: number;         // px of the goal line
  view: View;
  character?: CharacterId;
}

const diveOf = (d: Dive | BookDive): { x: number; y: number; t: number; ms: number } => {
  const t = 't' in d ? d.t : d.ms;
  const to = { x: Math.min(GOAL.r, Math.max(GOAL.l, d.x)), y: Math.min(GOAL.line, Math.max(GOAL.top, d.y)) };
  const ms = 'ms' in d && 't' in d ? d.ms : DIVE_BASE_MS + (Math.hypot(to.x - KEEPER.x, to.y - KEEPER.y) / DIVE_SPEED) * 1000;
  return { x: to.x, y: to.y, t, ms };
};

// What a keeper looks like at `now`, in shot k's window. Pure.
export function keeperLook(i: LookIn): Look {
  const sx = (u: number): number => Math.round(i.origin.x + u * i.scale);
  const sy = (u: number): number => Math.round(i.origin.y + u * i.scale);
  const homePx = { x: sx(i.home.x), y: i.lineY };
  const stand = (anim: AnimName, t: number, x = homePx.x): Look => ({ anim, t, x, y: i.lineY, facing: 'right', stretched: false, lying: false, glove: null });
  const X = crossAt(i.k);
  const outcome: AnimName = i.result ? (i.result.saved ? 'cheer' : 'slump') : 'keeperSet';
  if (!i.dive) return i.now >= X ? stand(outcome, i.now - X) : stand('keeperSet', i.now);

  const d = diveOf(i.dive);
  const dx = d.x - i.home.x;
  const dy = i.home.y - d.y;
  const left = d.x < i.home.x;
  const kind = diveKind({ x: KEEPER.x + dx, y: KEEPER.y - dy });
  const anim = poseOf(kind);
  // The art team's dives go to screen left; mirrored for the right (the renderer mirrors a front view itself).
  const facing: 'right' | 'left' = left ? 'right' : 'left';
  const faceFor = i.view === 'front' ? (left ? 'left' : 'right') : facing;
  if (kind === 'stand') return i.now >= X ? stand(outcome, i.now - X) : stand('keeperSet', i.now);
  const tD = i.now - d.t;
  if (tD < 0) return stand('keeperSet', i.now);
  const land = X + 250;
  if (i.now < land) {
    const p = clamp(tD / d.ms, 0, 1);
    const g = { x: i.home.x + (d.x - i.home.x) * p, y: i.home.y + (d.y - i.home.y) * p };
    const frame = tD < TAKEOFF_MS ? 0 : 1;
    const f = feetFor(anim, frame, i.view, faceFor, sx(g.x), sy(g.y), i.character);
    return { anim, t: tD, x: f.x, y: f.y, facing: faceFor, stretched: true, lying: false, glove: g };
  }
  const lx = clamp(sx(d.x), sx(GOAL.l) + 4, sx(GOAL.r) - 4);
  if (i.now < land + 450) return { anim: 'keeperDown', t: i.now - land, x: lx, y: i.lineY, facing: faceFor, stretched: false, lying: true, glove: null };
  return stand(outcome, i.now - land - 450, clamp(sx(d.x), sx(GOAL.l) + 8, sx(GOAL.r) - 8));
}

// ---------------------------------------------------------------- scenery
function drawStands(c: C): void {
  rect(c, 0, 30, PX_W, STAND_BOTTOM - 30, PAL.indigo);
  dither(c, 0, 33, PX_W, 3, PAL.indigo, PAL.navy);
  rect(c, 0, STAND_BOTTOM, PX_W, 1, PAL.slate);
}

function drawGrass(c: C, bottom: number): void {
  for (let y = STAND_BOTTOM + 1, i = 0; y < bottom; y += 12, i++) rect(c, 0, y, PX_W, Math.min(12, bottom - y), i % 2 ? PAL.grassD : PAL.grass);
}

const NET = PAL.indigo;

// The net behind the keeper in one dark tone, the frame in snow with an ink outline, the spot and the goal line.
function drawGoal(c: C): void {
  rect(c, GX0, GTOP, GX1 - GX0, LINE_Y - GTOP, NET);
  // goal line
  rect(c, GX0 - 2, LINE_Y, GX1 - GX0 + 4, 1, PAL.snow);
  // posts and bar: ink outline, snow inside
  rect(c, GX0 - 3, GTOP - 3, GX1 - GX0 + 6, 4, PAL.ink);
  rect(c, GX0 - 3, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX1 - 1, GTOP - 3, 4, LINE_Y - GTOP + 4, PAL.ink);
  rect(c, GX0 - 2, GTOP - 2, GX1 - GX0 + 4, 2, PAL.snow);
  rect(c, GX0 - 2, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
  rect(c, GX1, GTOP - 2, 2, LINE_Y - GTOP + 3, PAL.snow);
}

function drawSpot(c: C): void {
  rect(c, SPOT_PX.x - 1, SPOT_PX.y + 2, 3, 1, PAL.snow);
}

// ---------------------------------------------------------------- the taker and the ball
export interface TakerPlace { x: number; y: number; anim: AnimName; t: number }

export function takerStart(plan: ShotPlan): Point {
  return { x: SPOT_PX.x - plan.hint * plan.lean, y: TAKER_START_Y };
}

// Where the taker is and what he does at `now` for shot k; null while he is off the pitch.
export function takerAt(plan: ShotPlan, k: number, now: number): TakerPlace | null {
  const start = takerStart(plan);
  const S = runStart(k);
  const K = kickAt(k);
  if (now < S - TAKER_BACK_MS && k > 0) return null; // shot 1: he stands on his mark from the countdown on
  if (now < S) return { x: start.x, y: start.y, anim: 'idle', t: now };
  if (k >= WINDUP_FROM && now >= K - WINDUP_MS && now < K) return { x: SPOT_PX.x, y: SPOT_PX.y - 2, anim: 'kick', t: 0 }; // the wind-up: the boot back, held
  if (now < K) {
    const f = (now - S) / (K - S);
    return { x: Math.round(start.x + (SPOT_PX.x - start.x) * f), y: Math.round(start.y + (SPOT_PX.y - 2 - start.y) * f), anim: 'kickRunUp', t: now - S };
  }
  if (now < crossAt(k) + TAKER_GONE_MS) return { x: SPOT_PX.x, y: SPOT_PX.y - 2, anim: now < K + 360 ? 'kick' : 'idle', t: now - K };
  return null;
}

function drawRunUp(c: C, plan: ShotPlan, k: number, now: number): void {
  const S = runStart(k);
  if (now < S - TAKER_BACK_MS || now >= kickAt(k)) return;
  const a = takerStart(plan);
  const b = { x: SPOT_PX.x, y: SPOT_PX.y - 2 };
  const n = Math.max(6, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 3));
  for (let i = 0; i <= n; i++) {
    if (i % 2 === 1) continue;
    const x = Math.round(a.x + ((b.x - a.x) * i) / n);
    const y = Math.round(a.y + ((b.y - a.y) * i) / n);
    rect(c, x - 1, y + 1, 3, 1, PAL.ink);
    rect(c, x - 1, y, 2, 1, PAL.mist);
  }
}

function drawTaker(c: C, plan: ShotPlan, k: number, now: number): void {
  const p = takerAt(plan, k, now);
  if (!p) return;
  shadow(c, p.x, p.y + 1, 8);
  drawCharacter(c, p.x, p.y, { character: 'npc', colour: TAKER_COLOUR, anim: p.anim, t: p.t, view: 'front', size: 'far' });
}

// The ball steps through 3, 5, 7 and 9 px at fixed fractions of the flight.
export const ballSize = (f: number): number => (f < 0.25 ? 3 : f < 0.5 ? 5 : f < 0.75 ? 7 : 9);

export interface FlightFrame {
  f: number;
  size: number;
  shadow: Point;   // px, the shadow's centre
  ball: Point;     // px
}

export function flightFrame(plan: ShotPlan, f: number, tx: (p: Point) => Point): FlightFrame {
  const size = ballSize(f);
  const sh = tx(shadowAt(plan, f));
  const b = tx(ballAt(plan, f));
  return { f, size, shadow: { x: sh.x, y: sh.y + Math.ceil(size / 2) }, ball: b };
}

const phoneXf = (p: Point): Point => ({ x: px(p.x), y: px(p.y) });

// The shadow's trail and the shadow itself, then the ball.
function drawFlight(c: C, plan: ShotPlan, f: number, tx: (p: Point) => Point, spot: Point, guide = 0): void {
  const fr = flightFrame(plan, f, tx);
  // the guide: the shadow's remaining path, dotted, to a small cross at its end; under the shadow and the ball
  if (f < guide) {
    const end = tx({ x: plan.x, y: plan.y });
    const len = Math.max(1, Math.round(Math.hypot(end.x - fr.shadow.x, end.y - fr.shadow.y)));
    for (let i = 4; i < len - 2; i += 2) rect(c, Math.round(fr.shadow.x + ((end.x - fr.shadow.x) * i) / len), Math.round(fr.shadow.y + ((end.y - fr.shadow.y) * i) / len), 1, 1, PAL.mist);
    rect(c, end.x - 3, end.y - 1, 7, 3, PAL.ink);
    rect(c, end.x - 1, end.y - 3, 3, 7, PAL.ink);
    rect(c, end.x - 2, end.y, 5, 1, PAL.mist);
    rect(c, end.x, end.y - 2, 1, 5, PAL.mist);
  }
  // the ground shadow, with a dotted trail of where it has been
  const n = Math.floor(Math.hypot(fr.shadow.x - spot.x, fr.shadow.y - spot.y) / SHADOW_TRAIL);
  for (let i = 1; i < n; i++) {
    rect(c, spot.x + ((fr.shadow.x - spot.x) * i) / n, spot.y + 3 + ((fr.shadow.y - spot.y - 3) * i) / n, 1, 1, PAL.ink);
  }
  const w = fr.size;
  rect(c, fr.shadow.x - (w >> 1) - 1, fr.shadow.y, w + 2, 1, PAL.ink);
  rect(c, fr.shadow.x - (w >> 1), fr.shadow.y + 1, w, 1, PAL.ink);
  drawProp(c, fr.ball.x, fr.ball.y, { kind: 'football', size: fr.size });
}

// ---------------------------------------------------------------- keepers
function drawKeeper(c: C, look: Look, who: { character: string; colour: string }, o: { ghost?: boolean; view: View; line?: number }): void {
  const line = o.line ?? LINE_Y;
  if (look.stretched || look.lying) shadow(c, look.x, line + 1, look.lying ? 22 : 12);
  else shadow(c, look.x, line + 1, 14);
  drawCharacter(c, look.x, look.y, {
    character: who.character as CharacterId, colour: who.colour, anim: look.anim, t: look.t, view: o.view, facing: look.facing, prop: 'gloves',
    ...(o.ghost ? { ghost: true as const } : {}),
  });
}

const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

// A tick or a cross, drawn in the font's icons on a small dark plate so it reads over the net or the grass.
function mark(c: C, x: number, y: number, saved: boolean): void {
  text(c, saved ? ICON.tick : ICON.cross, x - 2, y, { colour: saved ? PAL.good : PAL.bad, shadow: true });
}

// ---------------------------------------------------------------- words
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad, plain: PAL.white } as const;

// A word at 2x on a solid panel, centred on cx, top at `top`.
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): number {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7 + (/[gjpqy]/.test(str) ? scale : 0);
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
  return h;
}

// A 1x line on a panel, centred on cx; returns its box.
function note(c: C, cx: number, top: number, str: string, colour: string): { x: number; y: number; w: number; h: number } {
  const w = textWidth(str) + 6;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 11);
  text(c, str, x + 3, top + 2, { colour });
  return { x, y: top, w, h: 11 };
}

export interface LabelText { main: string; sub: string; tone: keyof typeof TONE }

// What the outcome of a shot says, in words (T5). Every change to the score is here: a save says its quality.
// The biggest axis of a miss: where the tap was against where the ball went.
export function missWord(plan: Point, tap: Point): string {
  const dx = tap.x - plan.x;
  const dy = tap.y - plan.y;
  if (Math.abs(dy) > Math.abs(dx)) return dy < 0 ? 'TOO HIGH' : 'TOO LOW';
  return dx < 0 ? 'TOO FAR LEFT' : 'TOO FAR RIGHT';
}

// `where` is the true point and the tap (a plain miss says which way it went); `first` marks the first save of
// the round, which names the quality rule once.
export function labelFor(r: ShotResult, where?: { plan: Point; tap: Point | null }, first = false): LabelText {
  if (r.saved) return { main: 'SAVED', sub: first ? `+${r.quality} QUALITY (CLOSER = MORE)` : `+${r.quality} QUALITY`, tone: 'good' };
  if (!r.dived) return { main: 'GOAL', sub: 'YOU DID NOT DIVE', tone: 'bad' };
  if (r.early) return { main: 'TOO EARLY', sub: 'A GUESS AND A MISS', tone: 'warn' };
  if (r.late) return { main: 'TOO LATE', sub: 'RIGHT SPOT, GLOVES LATE', tone: 'bad' };
  return { main: 'GOAL', sub: where?.tap ? missWord(where.plan, where.tap) : 'WRONG SPOT', tone: 'bad' };
}

// The words said under the goal during a shot's run-up, in order of importance, at most two (one at a time).
export const FAST_AT = BEND_FROM + 1;   // shot 9: the fast ones, read from the run-up
export const GUIDE_SHORT_AT = 4;        // shot 5
export const GUIDE_GONE_AT = 8;         // shot 9
export const STRAIGHT_NOTE = 'STRAIGHT AND LOW? STAY PUT';
export function straightShot(plans: ShotPlan[]): number {
  const i = plans.findIndex((p) => Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y) <= BODY_REACH);
  return i >= 0 ? i : 2;
}
// A shot above and near the keeper that looks like a straight one but is not (the stay-put shot is low).
export const isHighCentral = (p: Point): boolean => p.y < KEEPER.y - 20 && Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y) <= 80;
// The run-up rule as built: the taker's run from the left means the shot usually goes right (seven times in ten).
export const runUpRule = (hint: -1 | 1): string => (hint > 0 ? 'FROM LEFT: USUALLY RIGHT' : 'FROM RIGHT: USUALLY LEFT');
// The shot whose run-up carries the run-up rule: shot 3, or shot 4 when shot 3 is the stay-put shot (the rule would
// contradict it).
export const ruleShot = (plans: ShotPlan[]): number => (straightShot(plans) === 2 ? 3 : 2);
// What the rest after shot k says: the stay-put rule, once, after shot 2 (never in the stay-put shot's own run-up).
export const restLine = (k: number): string | null => (k === 1 ? STRAIGHT_NOTE : null);
// The countdown's two lines, in turns of 1.2 s of its own time.
export const COUNTDOWN_LINES = ['MOST SAVES WINS', "GO TO THE SHADOW'S END"] as const;
export const countdownLine = (ms: number): string => COUNTDOWN_LINES[Math.floor(Math.max(0, ms) / 1200) % 2]!;
export function teachLines(plans: ShotPlan[], results: Array<ShotResult | null>, k: number): string[] {
  const out: string[] = [];
  const prev = k > 0 ? results[k - 1] : null;
  if (prev && prev.dived && prev.late) {
    // the first TOO LATE says how to time the tap; later ones say sooner
    const first = results.findIndex((r) => !!r && r.dived && r.late);
    out.push(first === k - 1 ? 'TAP AS THE BOOT LANDS' : 'DIVE SOONER');
  }
  // the first goal from a high central shot with no dive: said at the next run-up, once
  const j = results.findIndex((r, i) => i < k && !!r && !r.saved && !r.dived && isHighCentral(plans[i]!));
  if (j >= 0 && j === k - 1) out.push('HIGH? TAP ABOVE YOU');
  if (k === FAST_AT) out.push('FAST NOW: READ THE RUN-UP');
  if (k === GUIDE_SHORT_AT) out.push('SHORTER GUIDE');
  if (k === GUIDE_GONE_AT) out.push('NO GUIDE NOW');
  if (k === BEND_FROM) out.push('SOME SHOTS BEND');
  if (k < 4) out.push(k === ruleShot(plans) ? runUpRule(plans[k]!.hint) : "GO TO THE SHADOW'S END");
  return out.slice(0, 2);
}

// Two players who share an initial get two letters, so no two chips or board rows read alike.
export function initialsFor(players: Array<{ id: string; name: string }>): Map<string, string> {
  const first = (p: { name: string }): string => initial(p);
  const count = new Map<string, number>();
  for (const p of players) count.set(first(p), (count.get(first(p)) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const p of players) {
    const letters = Array.from(p.name.trim().toUpperCase());
    out.set(p.id, (count.get(first(p)) ?? 0) > 1 ? letters.slice(0, 2).join('') || '?' : first(p));
  }
  return out;
}

// ---------------------------------------------------------------- the phone
export interface RivalView {
  player: MinigamePlayer;
  dive: BookDive | null;     // their dive in the shot being played, if they have dived
  asFigure: boolean;         // one of the six most recent dives: a dithered keeper, from his marker's x
  homeX: number;             // where his marker waits on the goal line (u)
  last: { saved: boolean; at: number; shot: number } | null; // their newest result
}

export interface PhoneView {
  s: FootballState;
  t: number;                 // the frame's game time (0 in the ready state)
  clock: number;             // runs in the countdown too, for the hand and the demonstration
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  hint: boolean;
  readyMs: number;           // wall ms since the countdown began (its own time, for its lines)
}

// The window a time falls in: the shot whose run-up has begun most recently (shot 0 before the first).
export const windowOf = (t: number): number => Math.max(0, Math.min(SHOTS - 1, shotNumberAt(t) - 1));

// The phone's strip: never a fraction of a save. Saves differ: the lead in whole saves ("+1 SAVE ON BOB",
// "-2 SAVES TO BOB"); level on saves: say so, with the quality gap in whole points ("LEVEL: +12 QUALITY").
// Anything else (alone, no scores yet, tied, you unscored) is the kit's own wording.
export interface StripPart { text: string; kind: 'place' | 'name' | 'text' | 'dim'; colour?: string }
const savesWord = (n: number): string => `${n} ${n === 1 ? 'SAVE' : 'SAVES'}`;
export function stripParts(rows: RivalRow[], meId: string, maxChars: number): StripPart[] {
  const ranked = rankRows(rows, 'higher-wins');
  const me = ranked.find((r) => r.id === meId);
  const scored = ranked.filter((r) => r.score !== null);
  const other = me && me.score !== null ? (me.place === 1 ? scored.find((r) => r.id !== meId) : scored[0]) : undefined;
  const diff = other && me ? (me.score ?? 0) - (other.score ?? 0) : 0;
  if (scored.length < 2 || !me || me.score === null || !other || diff === 0) return rivalStripParts(rows, meId, { direction: 'higher-wins', par: PAR_SCORE, parText: `${PAR_SAVES} SAVES`, maxChars });
  const ahead = diff > 0;
  const hi = ahead ? me.score : other.score!;
  const lo = ahead ? other.score! : me.score;
  const dSaves = Math.floor(hi / 10000) - Math.floor(lo / 10000);
  const sign = ahead ? '+' : '-';
  const parts: StripPart[] = [{ text: ordinal(me.place ?? 1).toUpperCase(), kind: 'place' }];
  if (dSaves === 0) {
    parts.push({ text: `  LEVEL: ${sign}${Math.abs(diff)} QUALITY`, kind: 'dim' });
  } else {
    parts.push({ text: `  ${sign}${savesWord(dSaves)} ${ahead ? 'ON' : 'TO'} `, kind: 'dim' }, { text: other.name.toUpperCase(), kind: 'name', colour: other.colour });
    const fixed = parts[0]!.text.length + parts[1]!.text.length;
    const nm = parts[2]!;
    nm.text = nm.text.slice(0, Math.max(2, maxChars - 1 - fixed)); // one cell of air at the panel edge
  }
  return parts;
}

const PIP_W = 13;
const PIP_GAP = 1;
const PIPS_X = Math.round((PX_W - (SHOTS * PIP_W + (SHOTS - 1) * PIP_GAP)) / 2);
export const HARD_FROM = 8; // pips 9 to 12 are drawn in orange until played: the last third is the hard one

function drawPips(c: C, s: FootballState, t: number, k: number, playing: boolean): void {
  // PAR: a gold bracket over the pip that is par, so a lone player has a number to beat in the world
  const parX = PIPS_X + (PAR_SAVES - 1) * (PIP_W + PIP_GAP);
  rect(c, parX, PIPS_TOP - 5, PIP_W, 1, PAL.gold);
  rect(c, parX, PIPS_TOP - 4, 1, 2, PAL.gold);
  rect(c, parX + PIP_W - 1, PIPS_TOP - 4, 1, 2, PAL.gold);
  text(c, `PAR ${PAR_SAVES} SAVES`, parX + PIP_W, PIPS_TOP - 14, { align: 'right', colour: PAL.gold, shadow: true });
  for (let i = 0; i < SHOTS; i++) {
    const x = PIPS_X + i * (PIP_W + PIP_GAP);
    const r = s.results[i];
    rect(c, x, PIPS_TOP, PIP_W, 11, PAL.ink);
    const current = playing && i === k && !r;
    const rest = i >= HARD_FROM ? PAL.orange : PAL.slate;
    const fill = r ? (r.saved ? PAL.good : PAL.bad) : current ? (Math.floor(t / 400) % 2 === 0 ? PAL.yellow : PAL.white) : rest;
    rect(c, x + 1, PIPS_TOP + 1, PIP_W - 2, 9, fill);
    if (r) text(c, r.saved ? ICON.tick : ICON.cross, x + 4, PIPS_TOP + 2, { colour: PAL.ink });
    else text(c, String(i + 1), x + (i + 1 > 9 ? 1 : 4), PIPS_TOP + 2, { colour: current || i >= HARD_FROM ? PAL.ink : PAL.mist });
  }
}

// Every rival, always: a marker, the initial(s) and what happened on their latest shot.
function drawChips(c: C, rivals: RivalView[], now: number, tags: Map<string, string>): void {
  const perRow = 6;
  const w = 28;
  rivals.forEach((r, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const n = Math.min(perRow, rivals.length - row * perRow);
    const x0 = Math.round((PX_W - n * w) / 2) + col * w;
    const y = CHIPS_TOP + row * 12;
    const tag = tags.get(r.player.id) ?? initial(r.player);
    marker(c, x0 + 4, y + 4, r.player.colour);
    text(c, tag, x0 + 9, y + 1, { colour: teamRamp(r.player.colour).light });
    if (r.last) {
      const fresh = now - r.last.at < 1000;
      const tx = x0 + 9 + textWidth(tag) + 2;
      text(c, r.last.saved ? ICON.tick : ICON.cross, tx, y + 1, { colour: r.last.saved ? PAL.good : PAL.bad });
      if (fresh) rect(c, tx, y + 9, 5, 1, r.last.saved ? PAL.good : PAL.bad);
    }
  });
}

const DEMO_LOOP_MS = 1800;
const HOLD_BEFORE_GO_MS = 1300; // in the last of the countdown the taker waits on his mark, as he will at go

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const over = v.phase === 'over';
  const ready = v.phase === 'ready';
  // After the last shot the kit's clock stops; wall time since carries the animations on
  const now = over ? v.t + v.overMs : v.t;
  const k = windowOf(now);
  const plan = s.plans[k]!;
  const result = s.results[k];

  rect(c, 0, 0, PX_W, 320, PAL.night);
  drawStands(c);
  drawGrass(c, GRASS_BOTTOM);
  rect(c, 0, GRASS_BOTTOM, PX_W, 1, PAL.slate);
  drawGoal(c);
  drawSpot(c);

  // ---- the shot being played (in the ready state: a demonstration of shot 1, looping)
  let demo = false;
  let tNow = now;
  if (ready) {
    demo = true;
    const toGo = 10000 - v.clock; // ms to go, from the shared clock
    tNow = toGo > 0 && toGo < HOLD_BEFORE_GO_MS ? runStart(0) - 100 : kickAt(0) - 600 + (v.clock % DEMO_LOOP_MS); // the end of a run-up, then the kick and the flight
  }
  const kk = demo ? 0 : k;
  const pl = s.plans[kk]!;
  drawRunUp(c, pl, kk, tNow);

  // net ripple where a goal went in
  for (let j = 0; j < SHOTS && !demo; j++) {
    const r = s.results[j];
    if (!r || r.saved || j !== k) continue;
    const age = now - crossAt(j);
    if (age >= 0 && age < RIPPLE_MS) {
      const ring = 3 + Math.floor(age / 110) * 3;
      const cx = px(s.plans[j]!.x);
      const cy = px(s.plans[j]!.y);
      for (const rr of [ring, ring - 3]) if (rr > 1) circle(c, cx, cy, rr, PAL.slate, false);
    }
  }

  // Draw order: the net, the rivals' markers, the rivals' ghost keepers, your keeper, the taker, and last the
  // shadow and the ball, so nothing ever covers the thing that is judged.
  const X = crossAt(k);
  for (const r of v.rivals) {
    const dv = r.dive && !demo ? r.dive : null;
    if (!dv) marker(c, px(r.homeX), LINE_Y - 3 - (demo ? COUNTDOWN_LIFT : 0), r.player.colour); // waiting (lifted clear of the demonstration hand)
    else if (!(r.asFigure && now < X) && now < X + 1000) marker(c, px(clamp(dv.x, GOAL.l, GOAL.r)), LINE_Y - 3, r.player.colour);
  }
  // a rival who dives becomes a ghost keeper from his marker, and dives to his point
  const figs = v.rivals.filter((r) => r.asFigure && r.dive && !demo && now < X);
  for (const { r, ox, oy } of spreadGhosts(figs).reverse()) {
    const dv = { ...r.dive!, x: r.dive!.x + ox, y: r.dive!.y + oy };
    const home = { x: r.homeX + ox, y: KEEPER.y - 28 + oy };
    const line = GHOST_LINE + px(oy);
    const look = keeperLook({
      dive: dv, k, result: null, now, home, scale: 0.5, origin: { x: 0, y: 0 }, lineY: line, view: 'back',
      character: r.player.character as CharacterId,
    });
    drawKeeper(c, look, r.player, { ghost: true, view: 'back', line });
  }

  // your keeper (and where he was sent; on a miss, where the ball really went, until the next run-up)
  const mine = s.dives[k] ?? null;
  const look = keeperLook({ dive: mine, k, result: result ?? null, now, home: KEEPER, scale: 0.5, origin: { x: 0, y: 0 }, lineY: LINE_Y, view: 'back', character: v.me.character as CharacterId });
  const saved = !!result?.saved;
  drawKeeperAndTarget(c, look, v, mine, now, k, result ?? null);
  drawTaker(c, pl, kk, tNow);

  // the ball: on the spot before the kick, then its flight, then in the net (a goal) or in the gloves (a save)
  const tK = kickAt(kk);
  if (tNow >= runStart(kk) - TAKER_BACK_MS || kk === 0) {
    if (tNow < tK) {
      drawProp(c, SPOT_PX.x, SPOT_PX.y, { kind: 'football', size: 3 });
      rect(c, SPOT_PX.x - 1, SPOT_PX.y + 2, 3, 1, PAL.ink);
    } else if (tNow < tK + flightMs(kk)) {
      drawFlight(c, pl, (tNow - tK) / flightMs(kk), phoneXf, SPOT_PX, guideFraction(kk));
    } else if (!demo && now < crossAt(k) + 900) {
      const at = phoneXf({ x: pl.x, y: pl.y });
      if (!saved || now < crossAt(k) + 300) drawProp(c, at.x, at.y, { kind: 'football', size: 9 });
    }
  }

  // marks for the rivals: one row along the goal line, under the markers, spread so every one shows
  const marks: Array<{ x: number; saved: boolean; colour: string }> = [];
  for (const r of v.rivals) {
    if (!r.last || r.last.shot !== k + 1 || now - r.last.at >= 1000 || now - r.last.at < 0 || !r.dive) continue;
    marks.push({ x: px(clamp(r.dive.x, GOAL.l, GOAL.r)), saved: r.last.saved, colour: r.player.colour });
  }
  marks.sort((a, b) => a.x - b.x);
  for (let i = 1; i < marks.length; i++) marks[i]!.x = Math.max(marks[i]!.x, marks[i - 1]!.x + 7);
  const over0 = marks.length ? marks[marks.length - 1]!.x - (PX_W - 8) : 0;
  for (const m of marks) {
    const x = Math.max(6, m.x - Math.max(0, over0));
    mark(c, x, MARKS_Y, m.saved);
    rect(c, x - 2, MARKS_Y + 8, 5, 1, teamRamp(m.colour).mid);
  }

  // ---- words, rows and prompts
  const tags = initialsFor([v.me, ...v.rivals.map((r) => r.player)]);
  drawLabelAndNotes(c, v, now, k, tNow, demo);
  drawPips(c, s, now, k, playing);
  drawChips(c, v.rivals, now, tags);

  // ---- HUD and the rival strip (drawn last: nothing sits under them)
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, 'PENALTY SAVE', 4, 2, { colour: PAL.mist });
  const saves = `${s.saves} ${s.saves === 1 ? 'SAVE' : 'SAVES'}`;
  text(c, saves, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawStrip(c, 4, 10, 172, v.rows, v.me.id);
  text(c, `SHOT ${shotNumberAt(now)} OF ${SHOTS}`, 4, 23, { colour: PAL.white });
}

// Ghosts who dive to (nearly) the same spot would pile into one blob: by join order the first stays on the spot,
// the rest step aside in x (7 px each way) and back in depth (4 px each), so every rival shows. Returned
// front first (join order); the caller draws it reversed, deepest first, so nobody hides the front one.
export function spreadGhosts(figs: RivalView[]): Array<{ r: RivalView; ox: number; oy: number }> {
  const seen: Array<{ x: number; y: number; n: number }> = [];
  return figs.map((r) => {
    const d = r.dive!;
    let g = seen.find((q) => Math.abs(q.x - d.x) < 16 && Math.abs(q.y - d.y) < 16);
    if (!g) seen.push((g = { x: d.x, y: d.y, n: 0 }));
    const n = g.n++;
    const side = n % 2 === 1 ? 1 : -1;
    return { r, ox: n === 0 ? 0 : side * Math.ceil(n / 2) * 14, oy: -n * 8 };
  });
}

export function drawStrip(c: C, x: number, y: number, w: number, rows: RivalRow[], meId: string): void {
  const parts = stripParts(rows, meId, Math.floor((w - 4 + 1) / CELL_W));
  panel(c, x, y, w, STRIP_H);
  const total = parts.reduce((n, p) => n + p.text.length, 0);
  let tx = Math.round(x + (w - (total * CELL_W - 1)) / 2);
  for (const p of parts) {
    const colour = p.kind === 'name' ? teamRamp(p.colour ?? PAL.white).mid : p.kind === 'place' ? (p.text === '1ST' ? PAL.yellow : PAL.white) : p.kind === 'text' ? PAL.white : PAL.mist;
    text(c, p.text, tx, y + 2, { colour });
    tx += p.text.length * CELL_W;
  }
}

function drawKeeperAndTarget(c: C, look: Look, v: PhoneView, mine: Dive | null, now: number, k: number, result: ShotResult | null): void {
  drawKeeper(c, look, v.me, { view: 'back' });
  const missed = !!mine && !!result && !result.saved && now >= crossAt(k);
  // where your gloves are going, until the shot is decided (and after a miss, until the next run-up)
  if (mine && (now < crossAt(k) || missed)) {
    const x = px(mine.x);
    const y = px(mine.y);
    const col = teamRamp(v.me.colour).light;
    rect(c, x - 3, y - 1, 7, 3, PAL.ink);
    rect(c, x - 1, y - 3, 3, 7, PAL.ink);
    rect(c, x - 2, y, 5, 1, col);
    rect(c, x, y - 2, 1, 5, col);
  }
  // the true point: a white ring, beside the tap
  if (missed) {
    const p = v.s.plans[k]!;
    circle(c, px(p.x), px(p.y), 5, PAL.ink, false);
    circle(c, px(p.x), px(p.y), 4, PAL.white, false);
  }
}

// A line of words at 1x on a panel, centred; one too wide for a panel (the screen is 180 px) is bare text on a shadow.
function line1(c: C, top: number, str: string, colour: string): void {
  if (textWidth(str) + 6 <= PX_W - 2) note(c, 90, top, str, colour);
  else text(c, str, Math.round((PX_W - textWidth(str)) / 2), top + 2, { colour, shadow: true });
}

function drawLabelAndNotes(c: C, v: PhoneView, now: number, k: number, tNow: number, demo: boolean): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const over = v.phase === 'over';
  // the outcome label: at 2x in the band under the pitch, from the moment the ball crosses
  const r = s.results[k];
  const age = r ? now - crossAt(k) : -1;
  const last = k === SHOTS - 1;
  if ((playing || over) && r && age >= 0 && age < LABEL_MS) {
    const first = r.saved && s.results.slice(0, k).every((x) => !x?.saved);
    const l = labelFor(r, { plan: s.plans[k]!, tap: s.dives[k] ?? null }, first);
    callout(c, 90, LABEL_TOP, l.main, TONE[l.tone]);
    note(c, 90, SUB_TOP, l.sub, PAL.white);
  } else if (last && playing && now >= runStart(SHOTS - 1) && now < kickAt(SHOTS - 1) + 200) {
    callout(c, 90, LABEL_TOP, 'LAST PENALTY', PAL.yellow);
  } else if (over || s.finished) {
    // the end card, once the last label has had its second
    const lastR = s.results[SHOTS - 1];
    if (lastR && now - crossAt(SHOTS - 1) >= LABEL_MS) callout(c, 90, LABEL_TOP, `${s.saves} ${s.saves === 1 ? 'SAVE' : 'SAVES'}`, PAL.yellow, 3);
  }

  if (demo) {
    // the countdown: the hand says where, these two say when and what to follow
    // one line at a time under the hand's words, in turns of 1.2 s
    line1(c, NOTE_A, countdownLine(v.readyMs), PAL.yellow);
  } else if (playing) {
    const lines = teachLines(s.plans, s.results, k);
    if (lines.length && tNow >= runStart(k) && tNow < crossAt(k)) {
      const i = Math.min(lines.length - 1, Math.floor((tNow - runStart(k)) / 800));
      line1(c, NOTE_A, lines[i]!, PAL.yellow);
    } else if (now >= crossAt(k) && restLine(k)) line1(c, NOTE_A, restLine(k)!, PAL.yellow);
    // the prompt
    const dived = !!s.dives[k];
    const rest = now >= crossAt(k) || now < runStart(0);
    let str: string | null = null;
    let col: string = PAL.white;
    if (rest) {
      if (k < SHOTS - 1 || now < runStart(0)) {
        const target = now < runStart(0) ? runStart(0) : runStart(Math.min(SHOTS - 1, k + 1));
        str = `NEXT SHOT IN ${Math.max(1, Math.ceil((target - now) / 1000))}`;
      }
    } else if (dived) {
      str = 'ONE DIVE PER SHOT';
      col = PAL.mist;
    } else if (now < kickAt(k)) {
      str = 'WAIT FOR THE KICK';
    } else {
      str = 'DIVE NOW!';
      col = Math.floor(now / 250) % 2 === 0 ? PAL.yellow : PAL.white;
    }
    if (str) note(c, 90, NOTE_B, str, col);
  }

  // the gesture hand: it presses on the demonstration shadow's end, away from your keeper and the ghosts
  if (v.hint) {
    const at = demo || k >= 2 ? DEMO_POINT : s.plans[k]!;
    drawGestureHint(c, 'tap-spot', px(at.x), px(at.y), v.clock);
    // the kit's caption centres on the hand, which is near the left edge here: say it centred on the screen
    text(c, 'TAP WHERE IT GOES', 90, CAPTION_Y, { align: 'center', colour: PAL.yellow, shadow: true });
  }
}

// ---------------------------------------------------------------- the stage
// The goal face-on from the penalty spot: scale 0.55 px per u, the goal line at y 77 px of a 212 x 164 world.
export const STAGE_WORLD = { w: 212, h: 164 };
export const STAGE_K = 0.55;
const SORIGIN = { x: 106 - KEEPER.x * STAGE_K, y: 77 - GOAL.line * STAGE_K };
const sX = (u: number): number => Math.round(SORIGIN.x + u * STAGE_K);
const sY = (u: number): number => Math.round(SORIGIN.y + u * STAGE_K);
const S_LINE = sY(GOAL.line);
const S_SPOT = { x: 106, y: 104 };

export interface StageKeeper {
  player: MinigamePlayer;
  dive: BookDive | null;
  result: { saved: boolean; quality: number; at: number } | null;
  leader: boolean;
  home: Point;     // where he stands (u)
}

export interface StageShots {
  pips: Array<boolean | null>; // per shot: saved, goal, or still to come
}

export interface StageRow {
  player: MinigamePlayer;
  pips: Array<boolean | null>;
  leader: boolean;
  text: string;
  tag: string;     // one letter, two where players share an initial
}

export interface StageView {
  t: number;
  plans: ShotPlan[];
  keepers: StageKeeper[];
  board: StageRow[];
}

const SPREAD_PX = 5;
const stageXf = (p: Point): Point => ({ x: sX(p.x), y: sY(p.y) });

export function drawStageWorld(c: C, v: StageView): void {
  const k = windowOf(v.t);
  const plan = v.plans[k]!;
  const now = v.t;
  // sky and stand, grass, the goal
  rect(c, 0, 0, STAGE_WORLD.w, STAGE_WORLD.h, PAL.night);
  rect(c, 0, 0, STAGE_WORLD.w, 14, PAL.indigo);
  dither(c, 0, 9, STAGE_WORLD.w, 5, PAL.indigo, PAL.navy);
  rect(c, 0, 14, STAGE_WORLD.w, 1, PAL.slate);
  for (let y = 15, i = 0; y < 112; y += 12, i++) rect(c, 0, y, STAGE_WORLD.w, Math.min(12, 112 - y), i % 2 ? PAL.grassD : PAL.grass);
  const gx0 = sX(GOAL.l);
  const gx1 = sX(GOAL.r);
  const gt = sY(GOAL.top);
  rect(c, gx0, gt, gx1 - gx0, S_LINE - gt, NET);
  rect(c, gx0 - 2, S_LINE, gx1 - gx0 + 4, 1, PAL.snow);
  rect(c, gx0 - 3, gt - 3, gx1 - gx0 + 6, 4, PAL.ink);
  rect(c, gx0 - 3, gt - 3, 4, S_LINE - gt + 4, PAL.ink);
  rect(c, gx1 - 1, gt - 3, 4, S_LINE - gt + 4, PAL.ink);
  rect(c, gx0 - 2, gt - 2, gx1 - gx0 + 4, 2, PAL.snow);
  rect(c, gx0 - 2, gt - 2, 2, S_LINE - gt + 3, PAL.snow);
  rect(c, gx1, gt - 2, 2, S_LINE - gt + 3, PAL.snow);
  rect(c, S_SPOT.x - 1, S_SPOT.y + 2, 3, 1, PAL.snow);

  // the ripple where a goal went in: the net shown in the same dark tone, a ring or two lighter
  const X = crossAt(k);
  if (now >= X && now < X + RIPPLE_MS) {
    const ring = 3 + Math.floor((now - X) / 110) * 3;
    const at = stageXf({ x: plan.x, y: plan.y });
    if (v.keepers.some((kp) => kp.result && !kp.result.saved && kp.result.at >= 0)) for (const rr of [ring, ring - 3]) if (rr > 1) circle(c, at.x, at.y, rr, PAL.slate, false);
  }

  // keepers in three depth rows (a few px apart in y, by order); any that stand within 10 u of each other are spread
  // a few px apart in x so every head shows. Back row first, the leader's last, with his ring.
  const placed = v.keepers.map((kp, i) => {
    const look = keeperLook({
      dive: kp.dive, k, result: kp.result && kp.result.at >= 0 ? { saved: kp.result.saved } : null, now, home: kp.home, scale: STAGE_K, origin: SORIGIN,
      lineY: S_LINE, view: 'front', character: kp.player.character as CharacterId,
    });
    return { kp, look, row: i % 3, x: look.x };
  });
  const byX = [...placed].sort((a, b) => a.look.x - b.look.x);
  for (let g = 0; g < byX.length; ) {
    let h = g + 1;
    while (h < byX.length && byX[h]!.look.x - byX[h - 1]!.look.x < SPREAD_PX) h++;
    const n = h - g;
    if (n > 1) {
      const mean = byX.slice(g, h).reduce((a, p) => a + p.look.x, 0) / n;
      for (let j = 0; j < n; j++) byX[g + j]!.x = Math.round(mean + (j - (n - 1) / 2) * SPREAD_PX);
    }
    g = h;
  }
  placed.sort((a, b) => Number(a.kp.leader) - Number(b.kp.leader) || a.row - b.row);
  for (const { kp, look, row, x } of placed) {
    const dy = (row - 1) * 3;
    shadow(c, x, S_LINE + 1 + dy, look.lying ? 22 : 14);
    drawCharacter(c, x, look.y + dy, {
      character: kp.player.character as CharacterId, colour: kp.player.colour, anim: look.anim, t: look.t, view: 'front', facing: look.facing, prop: 'gloves',
    });
    if (kp.leader) circle(c, x, look.y + dy - 14, 10, PAL.yellow, false);
  }

  // the taker, the ball and its shadow
  const tK = kickAt(k);
  const f = (now - tK) / flightMs(k);
  const S = S_SPOT;
  if (now >= runStart(k) - TAKER_BACK_MS && now < crossAt(k) + TAKER_GONE_MS) {
    const tk = takerAt(plan, k, now);
    if (tk) {
      const dx = tk.x - SPOT_PX.x;
      const dy = tk.y - SPOT_PX.y;
      const tx = S.x + Math.round(dx * 0.9);
      const ty = S.y + 3 + Math.round(dy * 0.7);
      drawCharacter(c, tx, ty, { character: 'npc', colour: TAKER_COLOUR, anim: tk.anim, t: tk.t, view: 'front', size: 'far' });
    }
  }
  if (now >= runStart(k) - TAKER_BACK_MS && now < tK) drawProp(c, S.x, S.y, { kind: 'football', size: 3 });
  else if (now >= tK && f < 1) drawFlight(c, plan, f, stageXf, S);
  else if (now >= tK && now < X + 900) {
    const at = stageXf({ x: plan.x, y: plan.y });
    drawProp(c, at.x, at.y, { kind: 'football', size: 9 });
  }

  // LAST PENALTY in the band above the goal: never over the run-up, the ball or the mouth
  if (now >= runStart(SHOTS - 1) && now < runStart(SHOTS - 1) + 2000) {
    text(c, 'LAST PENALTY', STAGE_WORLD.w / 2, 0, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  }

  // the shootout board: a row per player, the pips in order, in two columns past six players
  drawBoard(c, v.board);
}

function drawBoard(c: C, rows: StageRow[]): void {
  const top = 116;
  const cols = rows.length > 6 ? 2 : 1;
  const per = cols === 2 ? Math.ceil(rows.length / 2) : rows.length;
  const colW = cols === 2 ? 104 : 208;
  const pitch = Math.min(9, Math.floor(46 / Math.max(1, per)));
  rows.forEach((r, i) => {
    const col = cols === 2 ? Math.floor(i / per) : 0;
    const row = cols === 2 ? i % per : i;
    const x0 = 2 + col * (colW + 2);
    const y = top + row * pitch;
    rect(c, x0, y, colW, pitch - 1, r.leader ? PAL.indigo : PAL.navy);
    text(c, r.tag, x0 + 2, y + Math.floor((pitch - 8) / 2), { colour: teamRamp(r.player.colour).light });
    const pw = cols === 2 ? 6 : 12;
    const gap = 1;
    const px0 = x0 + (rows.some((q) => q.tag.length > 1) ? 15 : 10);
    for (let j = 0; j < SHOTS; j++) {
      const p = r.pips[j];
      rect(c, px0 + j * (pw + gap), y + 1, pw, Math.max(2, pitch - 3), p === true ? PAL.good : p === false ? PAL.bad : PAL.slate);
    }
    void gap;
    if (cols === 1) text(c, r.text, x0 + colW - 2, y + Math.floor((pitch - 8) / 2), { align: 'right', colour: PAL.white });
  });
}
