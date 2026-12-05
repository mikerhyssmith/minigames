// Penalty Save drawing: the phone (the goal seen from behind your keeper, rivals diving in it) and the stage
// world (the goal face-on, every keeper in front view). Everything is whole art pixels from the pixel kit and a
// function of game time and the state or the stream; nothing here is judged or sent.

import type { MinigamePlayer } from '../types';
import {
  ICON, PAL, PX_W, circle, dither, drawCharacter, drawGestureHint, drawProp, handAt, line, panel, rect, shadow, teamRamp, text,
  textWidth,
  type AnimName,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  BEND_FROM, BODY_REACH, FIXED_SHOTS, GOAL, KEEPER, PAR_SAVES, PAR_SCORE, SHOTS, SPOT, TAKEOFF_MS, ballAt, crossAt, diveKind, flightMs,
  kickAt, runStart, shadowAt, shotNumberAt, type BookDive, type Dive, type FootballState, type Point, type ShotPlan, type ShotResult,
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
const MARKS_Y = LINE_Y + 3;            // the rivals' ticks and crosses: one row along the goal line, under the markers
export const LABEL_TOP = 224;          // the band under the pitch: the 2x outcome label, the pips, the rival chips
const SUB_TOP = 246;
const PIPS_TOP = 277;
const CHIPS_TOP = 296;
const GHOST_LINE = LINE_Y - 14;        // the rivals' keepers stand at the back of the net, behind yours
export const GHOST_SLOTS = [76, 110, 144, 216, 250, 284]; // their x, in u: fixed, either side of your keeper
export const DEMO_POINT = FIXED_SHOTS[0]!;                // the shadow's end in the countdown demonstration
const TAKER_START_Y = 46;
const TAKER_COLOUR = PAL.charcoal;

export const LABEL_MS = 1100;          // an outcome label stands this long
const TAKER_GONE_MS = 450;             // the taker walks off this long after the ball has crossed
const TAKER_BACK_MS = 600;             // and is back at the start of the next run-up this long before it
const RIPPLE_MS = 420;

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
  const ms = 'ms' in d && 't' in d ? d.ms : 150 + (Math.hypot(to.x - KEEPER.x, to.y - KEEPER.y) / 900) * 1000;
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
function drawFlight(c: C, plan: ShotPlan, f: number, tx: (p: Point) => Point, spot: Point): void {
  const fr = flightFrame(plan, f, tx);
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
function drawKeeper(c: C, look: Look, who: { character: string; colour: string }, o: { ghost?: boolean; view: View }): void {
  if (look.stretched || look.lying) shadow(c, look.x, LINE_Y + 1, look.lying ? 22 : 12);
  else shadow(c, look.x, LINE_Y + 1, 14);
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
export const FASTER_AT = BEND_FROM + 1; // shot 9
export function straightShot(plans: ShotPlan[]): number {
  const i = plans.findIndex((p) => Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y) <= BODY_REACH);
  return i >= 0 ? i : 2;
}
export function teachLines(plans: ShotPlan[], results: Array<ShotResult | null>, k: number): string[] {
  const out: string[] = [];
  const prev = k > 0 ? results[k - 1] : null;
  if (prev && prev.dived && prev.late) out.push('DIVE SOONER');
  if (k === straightShot(plans)) out.push('STRAIGHT AT YOU? STAY PUT');
  if (k === BEND_FROM) out.push('SOME SHOTS BEND');
  if (k === FASTER_AT) out.push('FASTER NOW');
  if (k < 4) out.push(k === 2 ? 'THE RUN-UP HINTS THE SIDE' : 'GO TO THE SHADOW, NOT THE BALL');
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
  asFigure: boolean;         // one of the first six rivals: a dithered keeper at the back of the net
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
}

// The window a time falls in: the shot whose run-up has begun most recently (shot 0 before the first).
export const windowOf = (t: number): number => Math.max(0, Math.min(SHOTS - 1, shotNumberAt(t) - 1));

// How a gap between two totals reads: in saves, to a tenth below one.
export function gapText(diff: number): string {
  const v = diff / 10000;
  return v < 1 ? Math.max(0.1, v).toFixed(1) : String(Math.round(v));
}

const PIP_W = 13;
const PIP_GAP = 1;
const PIPS_X = Math.round((PX_W - (SHOTS * PIP_W + (SHOTS - 1) * PIP_GAP)) / 2);

function drawPips(c: C, s: FootballState, t: number, k: number, playing: boolean): void {
  // PAR: a gold bracket over the seventh pip, so a lone player has a number to beat in the world
  const parX = PIPS_X + (PAR_SAVES - 1) * (PIP_W + PIP_GAP);
  rect(c, parX, PIPS_TOP - 5, PIP_W, 1, PAL.gold);
  rect(c, parX, PIPS_TOP - 4, 1, 2, PAL.gold);
  rect(c, parX + PIP_W - 1, PIPS_TOP - 4, 1, 2, PAL.gold);
  text(c, 'PAR 7 SAVES', parX + PIP_W, PIPS_TOP - 14, { align: 'right', colour: PAL.gold, shadow: true });
  for (let i = 0; i < SHOTS; i++) {
    const x = PIPS_X + i * (PIP_W + PIP_GAP);
    const r = s.results[i];
    rect(c, x, PIPS_TOP, PIP_W, 11, PAL.ink);
    const current = playing && i === k && !r;
    const fill = r ? (r.saved ? PAL.good : PAL.bad) : current ? (Math.floor(t / 400) % 2 === 0 ? PAL.yellow : PAL.white) : PAL.slate;
    rect(c, x + 1, PIPS_TOP + 1, PIP_W - 2, 9, fill);
    if (r) text(c, r.saved ? ICON.tick : ICON.cross, x + 4, PIPS_TOP + 2, { colour: PAL.ink });
    else text(c, String(i + 1), x + (i + 1 > 9 ? 1 : 4), PIPS_TOP + 2, { colour: current ? PAL.ink : PAL.mist });
  }
}

// Every rival, always: a marker, the initial and what happened on their latest shot.
function drawChips(c: C, rivals: RivalView[], now: number): void {
  const perRow = 6;
  const w = 28;
  rivals.forEach((r, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const n = Math.min(perRow, rivals.length - row * perRow);
    const x0 = Math.round((PX_W - n * w) / 2) + col * w;
    const y = CHIPS_TOP + row * 12;
    marker(c, x0 + 4, y + 4, r.player.colour);
    text(c, initial(r.player), x0 + 9, y + 1, { colour: teamRamp(r.player.colour).light });
    if (r.last) {
      const fresh = now - r.last.at < 1000;
      text(c, r.last.saved ? ICON.tick : ICON.cross, x0 + 16, y + 1, { colour: r.last.saved ? PAL.good : PAL.bad });
      if (fresh) rect(c, x0 + 16, y + 9, 5, 1, r.last.saved ? PAL.good : PAL.bad);
    }
  });
}

const DEMO_LOOP_MS = 1800;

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
  drawGrass(c, 176);
  rect(c, 0, 176, PX_W, 144, PAL.night);
  rect(c, 0, 176, PX_W, 1, PAL.slate);
  drawGoal(c);
  drawSpot(c);

  // ---- the shot being played (in the ready state: a demonstration of shot 1, looping)
  let demo = false;
  let tNow = now;
  if (ready) {
    demo = true;
    tNow = kickAt(0) - 600 + (v.clock % DEMO_LOOP_MS); // the end of a run-up, then the kick and the flight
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

  // rivals' keepers diving in the mouth (the six most recent, dithered) until the shot is decided; every other
  // dive, and all of them for a second after, a marker on the goal line where they dived
  const X = crossAt(k);
  const withDive = v.rivals.filter((r) => r.dive);
  for (const r of withDive) {
    if (r.asFigure && now < X) continue;
    if (now < X + 1000) marker(c, px(clamp(r.dive!.x, GOAL.l, GOAL.r)), LINE_Y - 3, r.player.colour);
  }
  const figures = withDive.filter((r) => r.asFigure && now < X).sort((a, b) => a.dive!.y - b.dive!.y);
  for (const r of figures) {
    const look = keeperLook({
      dive: r.dive!, k, result: null, now, home: KEEPER, scale: 0.5, origin: { x: 0, y: 0 }, lineY: LINE_Y, view: 'back', character: r.player.character as CharacterId,
    });
    drawKeeper(c, look, r.player, { ghost: true, view: 'back' });
  }

  // your keeper, then the ball (the ball is drawn last so it is always seen; after a save the gloves go over it)
  const mine = s.dives[k] ?? null;
  const look = keeperLook({ dive: mine, k, result: result ?? null, now, home: KEEPER, scale: 0.5, origin: { x: 0, y: 0 }, lineY: LINE_Y, view: 'back', character: v.me.character as CharacterId });
  const saved = !!result?.saved;
  drawKeeperAndTarget(c, look, v, mine, now, k);

  // the ball: on the spot before the kick, then its flight, then in the net (a goal) or in the gloves (a save)
  const tK = kickAt(kk);
  if (tNow >= runStart(kk) - TAKER_BACK_MS) {
    if (tNow < tK) {
      drawProp(c, SPOT_PX.x, SPOT_PX.y, { kind: 'football', size: 3 });
      rect(c, SPOT_PX.x - 1, SPOT_PX.y + 2, 3, 1, PAL.ink);
    } else if (tNow < tK + flightMs(kk)) {
      drawFlight(c, pl, (tNow - tK) / flightMs(kk), phoneXf, SPOT_PX);
    } else if (!demo && now < crossAt(k) + 900) {
      const at = phoneXf({ x: pl.x, y: pl.y });
      if (!saved || now < crossAt(k) + 300) drawProp(c, at.x, at.y, { kind: 'football', size: 9 });
    }
  }
  drawTaker(c, pl, kk, tNow);

  // marks for the rivals, over everything: a tick or a cross just above their marker, stacked where markers meet
  const placed: number[] = [];
  for (const r of v.rivals) {
    if (!r.last || r.last.shot !== k + 1 || now - r.last.at >= 1000 || now - r.last.at < 0) continue;
    const dv = r.dive;
    if (!dv) continue;
    const mx = px(clamp(dv.x, GOAL.l, GOAL.r));
    const stack = placed.filter((o) => Math.abs(o - mx) < 6).length;
    placed.push(mx);
    mark(c, mx, LINE_Y - 12 - stack * 8, r.last.saved);
  }

  // ---- words, rows and prompts
  drawLabelAndNotes(c, v, now, k, tNow, demo, look);
  drawPips(c, s, now, k, playing);
  drawChips(c, v.rivals, now);

  // ---- HUD and the rival strip (drawn last: nothing sits under them)
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, 'PENALTY SAVE', 4, 2, { colour: PAL.mist });
  const saves = `${s.saves} ${s.saves === 1 ? 'SAVE' : 'SAVES'}`;
  text(c, saves, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'higher-wins', par: PAR_SCORE, parText: `${PAR_SAVES} SAVES`, gapText, w: 172 });
  text(c, `SHOT ${shotNumberAt(now)} OF ${SHOTS}`, 4, 23, { colour: PAL.white });
  void ready;
}

function drawKeeperAndTarget(c: C, look: Look, v: PhoneView, mine: Dive | null, now: number, k: number): void {
  drawKeeper(c, look, v.me, { view: 'back' });
  // where your gloves are going, until the shot is decided
  if (mine && now < crossAt(k)) {
    const x = px(mine.x);
    const y = px(mine.y);
    const col = teamRamp(v.me.colour).light;
    rect(c, x - 3, y - 1, 7, 3, PAL.ink);
    rect(c, x - 1, y - 3, 3, 7, PAL.ink);
    rect(c, x - 2, y, 5, 1, col);
    rect(c, x, y - 2, 1, 5, col);
  }
}

const playingNow = (v: PhoneView): boolean => v.phase === 'playing';

function drawLabelAndNotes(c: C, v: PhoneView, now: number, k: number, tNow: number, demo: boolean, look: Look): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const over = v.phase === 'over';
  void look;
  // the outcome label: at 2x, under the goal, within 300 ms of the ball crossing (it is drawn at the crossing)
  const r = s.results[k];
  const age = r ? now - crossAt(k) : -1;
  const last = k === SHOTS - 1;
  let labelBox: { y: number; h: number } | null = null;
  if ((playing || over) && r && age >= 0 && age < LABEL_MS) {
    const l = labelFor(r);
    const h = callout(c, 90, LABEL_TOP, l.main, TONE[l.tone]);
    note(c, 90, SUB_TOP, l.sub, PAL.white);
    labelBox = { y: LABEL_TOP, h };
  } else if (last && playing && now >= runStart(SHOTS - 1) && now < kickAt(SHOTS - 1) + 200) {
    callout(c, 90, LABEL_TOP, 'LAST PENALTY', PAL.yellow);
    labelBox = { y: LABEL_TOP, h: 21 };
  } else if (over || s.finished) {
    // the end card, in the empty space under the goal, once the last label has had its second
    const lastR = s.results[SHOTS - 1];
    if (lastR && now - crossAt(SHOTS - 1) >= LABEL_MS) callout(c, 90, LABEL_TOP, `${s.saves} ${s.saves === 1 ? 'SAVE' : 'SAVES'}`, PAL.yellow, 3);
  }
  void labelBox;

  // teaching notes (T2, T4, T6), each said once
  if (demo || (playing && !s.everDived && k < 2)) {
    note(c, 90, NOTE_TOP - 12, 'THE SHADOW SHOWS', PAL.yellow);
    note(c, 90, NOTE_TOP, 'WHERE IT GOES', PAL.yellow);
  } else if (playing && k === 2 && tNow >= runStart(2) && tNow < kickAt(2) + 300) {
    note(c, 90, NOTE_TOP, 'THE RUN-UP HINTS THE SIDE', PAL.yellow);
  } else if (playing && k === BEND_FROM && tNow >= runStart(BEND_FROM) && tNow < kickAt(BEND_FROM) + 600) {
    note(c, 90, NOTE_TOP, 'SOME SHOTS BEND', PAL.yellow);
  }

  // the prompt
  if (playing) {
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
    if (str) note(c, 90, PROMPT_TOP, str, col);
  } else if (demo) {
    note(c, 90, PROMPT_TOP, 'TAP IN THE GOAL TO DIVE', PAL.white);
  }

  // the gesture hand: it presses where the shadow ends, on the goal itself
  if (v.hint && !(k === SHOTS - 1 && playingNow(v) && now >= runStart(SHOTS - 1))) {
    let target: Point;
    if (demo || k < 2) {
      const pl = s.plans[demo ? 0 : k]!;
      target = { x: px(pl.x), y: px(pl.y) };
    } else target = { x: 90, y: px(KEEPER.y) - 2 };
    drawGestureHint(c, 'tap-spot', target.x, target.y, v.clock, 'TAP WHERE IT GOES');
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
}

export interface StageView {
  t: number;
  plans: ShotPlan[];
  keepers: StageKeeper[];
  board: StageRow[];
}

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
  const goalIn = v.keepers.some((kp) => kp.result && !kp.result.saved);
  void goalIn;
  const X = crossAt(k);
  if (now >= X && now < X + RIPPLE_MS) {
    const ring = 3 + Math.floor((now - X) / 110) * 3;
    const at = stageXf({ x: plan.x, y: plan.y });
    if (v.keepers.some((kp) => kp.result && !kp.result.saved && kp.result.at >= 0)) for (const rr of [ring, ring - 3]) if (rr > 1) circle(c, at.x, at.y, rr, PAL.slate, false);
  }

  // keepers, back to front, the leader's last
  const order = [...v.keepers].sort((a, b) => Number(a.leader) - Number(b.leader));
  for (const kp of order) {
    const dive = kp.dive;
    const look = keeperLook({
      dive, k, result: kp.result && kp.result.at >= 0 ? { saved: kp.result.saved } : null, now, home: kp.home, scale: STAGE_K, origin: SORIGIN,
      lineY: S_LINE, view: 'front', character: kp.player.character as CharacterId,
    });
    shadow(c, look.x, S_LINE + 1, look.lying ? 22 : 14);
    drawCharacter(c, look.x, look.y, {
      character: kp.player.character as CharacterId, colour: kp.player.colour, anim: look.anim, t: look.t, view: 'front', facing: look.facing, prop: 'gloves',
    });
    if (kp.leader) circle(c, look.x, look.y - 14, 10, PAL.yellow, false);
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
    text(c, initial(r.player), x0 + 2, y + Math.floor((pitch - 8) / 2), { colour: teamRamp(r.player.colour).light });
    const pw = cols === 2 ? 6 : 12;
    const gap = 1;
    const px0 = x0 + 10;
    for (let j = 0; j < SHOTS; j++) {
      const p = r.pips[j];
      rect(c, px0 + j * (pw + gap), y + 1, pw, Math.max(2, pitch - 3), p === true ? PAL.good : p === false ? PAL.bad : PAL.slate);
    }
    void gap;
    if (cols === 1) text(c, r.text, x0 + colW - 2, y + Math.floor((pitch - 8) / 2), { align: 'right', colour: PAL.white });
  });
}
