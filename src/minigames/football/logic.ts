// Penalty Kick: the rules, pure. The player swipes once per ball and the ball goes where the swipe POINTS: the line from
// the ball through the point where the finger lifted, on screen. Lifting inside the goal sends the ball to that very
// spot; lifting short of the goal line rolls it along the ground to where the line meets the goal line; lifting well
// above the crossbar sends it over. The swipe's speed only sets how fast the ball travels. A keeper who sways on a
// pattern from the seed reacts at the strike and moves towards where the ball is going, quicker and further on the side
// he leans to. What is decided is where his body is as the ball crosses the line, and that is also where he is drawn.
// A shot is fully decided by the seed, the kick time, the aim and the flight time, so every phone and the stage work out
// the same result from the one message a kick sends: ['s', k, kt, tx, ty, flight].
// All units are the arena's 360 x 640; the goal is seen from behind the ball.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit';

export const SHOTS = 8;
export const GOAL = { l: 54, r: 306, top: 166, line: 250 } as const; // the mouth, in u (252 x 84)
export const SPOT = { x: 180, y: 540 } as const;                      // the ball, before the kick
export const STEP_MS = 1000 / 60;
export const FIRST_BALL_MS = 300;   // the first ball is there this long after go
export const NEXT_BALL_MS = 800;    // a new ball this long after the last shot's ball has crossed
export const WINDUP_MS = 120;       // from the release to the ball leaving the boot
export const GOAL_POINTS = 10000;

// ---------------------------------------------------------------- the picture's depth
// One perspective for the whole screen: the horizon is at HORIZON, a point on the ground at distance s from the camera
// is drawn K / s below it. The ball is at S_SPOT, the goal line at S_GOAL, so a straight line on screen from the ball is
// a straight line on the pitch.
export const HORIZON = 110;
const K = 2280;
export const S_SPOT = K / (SPOT.y - HORIZON);
export const S_GOAL = K / (GOAL.line - HORIZON);
export const sAt = (f: number): number => S_SPOT + (S_GOAL - S_SPOT) * f; // distance from the camera, f 0 at the ball, 1 at the line
// How far along the screen line from the ball to its target the ball is, f of the way through its flight (1 = there).
export const along = (f: number): number => (1 / S_SPOT - 1 / sAt(f)) / (1 / S_SPOT - 1 / S_GOAL);

// ---------------------------------------------------------------- the swipe
const MIN_SWIPE = 22;       // u: a shorter touch is not a swipe
const MIN_RISE = 30;        // u: the lift point must be this far above the ball, else the swipe's own direction is used
export const WIDE_BEYOND = 132;   // the target further than this from the middle is wide (the posts are at 126)
export const OVER_Y = GOAL.top - 30; // a target above this misses over the bar
const SPEED_SLOW = 250;     // u/s of finger speed or less: the slowest ball
const SPEED_SPAN = 1500;    // u/s more than that: the fastest ball
const FLIGHT_SLOW = 1150;
const FLIGHT_FAST = 600;
export const POWER_WINDOW_MS = 80;

export interface Aim { tx: number; ty: number; flight: number }
export interface Sample { x: number; y: number; ms: number }

// Finger speed (u/s) over the last POWER_WINDOW_MS of a swipe: the position that long before the end, found along the
// samples, to the end.
export function swipeSpeed(samples: Sample[]): number {
  const end = samples[samples.length - 1];
  if (!end || samples.length < 2) return 0;
  const from = Math.max(samples[0]!.ms, end.ms - POWER_WINDOW_MS);
  let a = samples[0]!;
  for (let i = 1; i < samples.length; i++) {
    const b = samples[i]!;
    if (b.ms >= from) {
      const u = b.ms > a.ms ? Math.max(0, Math.min(1, (from - a.ms) / (b.ms - a.ms))) : 1;
      a = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, ms: from };
      break;
    }
    a = b;
  }
  return (Math.hypot(end.x - a.x, end.y - a.y) / Math.max(16, end.ms - a.ms)) * 1000;
}

// A faster swipe is a faster ball; a slow one is still a shot.
export const flightOfSpeed = (speed: number): number =>
  Math.round(FLIGHT_SLOW - (FLIGHT_SLOW - FLIGHT_FAST) * Math.max(0, Math.min(1, (speed - SPEED_SLOW) / SPEED_SPAN)));

// Where a swipe from (x0, y0) to (x1, y1) let go at `speed` sends the ball, in the goal's plane on screen (tx can be
// beyond the posts, ty above the bar); null when it is no swipe up the pitch.
export function aimOf(x0: number, y0: number, x1: number, y1: number, speed: number): Aim | null {
  if (Math.hypot(x1 - x0, y1 - y0) < MIN_SWIPE) return null;
  // the line from the ball through where the finger lifted; a lift that is not above the ball points as it swept
  let dx = x1 - SPOT.x;
  let dy = y1 - SPOT.y;
  if (dy > -MIN_RISE) {
    dx = x1 - x0;
    dy = y1 - y0;
  }
  if (dy >= -4) return null;
  const ty = Math.max(OVER_Y - 60, Math.min(GOAL.line, SPOT.y + dy)); // the height the finger reached, as a place on screen
  const reach = SPOT.y - ty;                                           // how far up the line the ball goes
  const tx = SPOT.x + (dx / -dy) * reach;
  const top = ty >= OVER_Y ? Math.max(ty, GOAL.top) : ty;             // between the bar and the "over" line it is the top corner
  return { tx: Math.round(Math.max(-60, Math.min(420, tx))), ty: Math.round(top), flight: flightOfSpeed(speed) };
}

// The inverse of aimOf: a swipe from the ball that sends it to (tx, ty) at `speed`. For scripted players.
export function swipeFor(tx: number, ty: number, speed = 1100): { x0: number; y0: number; x1: number; y1: number; speed: number } {
  const y1 = ty >= GOAL.line ? 300 : ty;
  const ty1 = Math.min(ty, GOAL.line);
  const x1 = SPOT.x + (tx - SPOT.x) * ((SPOT.y - y1) / (SPOT.y - ty1));
  return { x0: SPOT.x, y0: SPOT.y, x1, y1, speed };
}

export const heightOf = (ty: number): number => Math.max(0, (GOAL.line - ty) / (GOAL.line - GOAL.top)); // 0 ground, 1 the bar

// ---------------------------------------------------------------- the keeper
export interface Keeper { x: number; dir: -1 | 1 }

interface Pattern { at: number[]; x: number[] }
const patterns = new Map<number, Pattern>();
function patternOf(seed: number): Pattern {
  let p = patterns.get(seed);
  if (!p) {
    const rng = createRng(seed ^ 0x6b1d);
    p = { at: [0], x: [180 + (rng.next() < 0.5 ? -36 : 36)] };
    while (p.at[p.at.length - 1]! < 60000) {
      const last = p.x[p.x.length - 1]!;
      let x: number;
      do x = 136 + Math.round(rng.next() * 88); while (Math.abs(x - last) < 40);
      p.at.push(p.at[p.at.length - 1]! + 800 + Math.round(rng.next() * 600));
      p.x.push(x);
    }
    patterns.set(seed, p);
  }
  return p;
}

const smooth = (u: number): number => u * u * (3 - 2 * u);

// Where the keeper sways at t, and the way he leans (the way he is going).
export function keeperAt(seed: number, t: number): Keeper {
  const p = patternOf(seed);
  let i = 0;
  while (i + 2 < p.at.length && p.at[i + 1]! <= t) i++;
  const u = Math.max(0, Math.min(1, (t - p.at[i]!) / (p.at[i + 1]! - p.at[i]!)));
  const dx = p.x[i + 1]! - p.x[i]!;
  return { x: p.x[i]! + dx * smooth(u), dir: dx < 0 ? -1 : 1 };
}

// He reacts, then moves towards the ball's target: quicker and longer on the side he leans to, slow and short on the other.
export const REACT_MS = 160;
const LEAN_SPEED = 140;  // u/s
const LEAN_CAP = 84;     // u he can cover at most
const OTHER_SPEED = 70;
const OTHER_CAP = 32;
export const HAND_X = 24;    // u: his body and hands, either side of his middle
export const REACH_UP = 68;       // u above the line his hands reach standing...
const REACH_DIVE_UP = 8;     // ...and this much more with a dive
const FAR_DIVE = 14;         // u: further than this is a dive, nearer a catch
const KEEPER_SPEED_PER_BALL = 0.02;

export type Outcome = 'goal' | 'saved' | 'wide' | 'over';

export interface Shot {
  k: number;
  kt: number;       // game ms the ball leaves the boot
  tx: number;
  ty: number;
  flight: number;   // ms from the boot to the line
  crossAt: number;
  outcome: Outcome;
  bonus: number;    // 0..99 for a goal near a corner
  keeper: Keeper;   // where he was at the kick, and his lean
  side: -1 | 1;     // the way he moves
  cover: number;    // how far he moves, u
  moveMs: number;   // how long that takes from his reaction
  xEnd: number;     // where he is, and drawn, as the ball crosses the line
}

export function resolveShot(seed: number, k: number, kt: number, tx: number, ty: number, flight: number): Shot {
  const crossAt = kt + flight;
  const keeper = keeperAt(seed, kt);
  const bx = Math.max(GOAL.l, Math.min(GOAL.r, tx));
  const h = Math.max(0, Math.min(GOAL.line - GOAL.top, GOAL.line - ty));
  const side: -1 | 1 = bx === keeper.x ? keeper.dir : bx < keeper.x ? -1 : 1;
  const lean = side === keeper.dir;
  const speed = (lean ? LEAN_SPEED : OTHER_SPEED) * (1 + KEEPER_SPEED_PER_BALL * k);
  const cap = lean ? LEAN_CAP : OTHER_CAP;
  const cover = Math.min(Math.abs(bx - keeper.x), (speed * Math.max(0, flight - REACT_MS)) / 1000, cap);
  const xEnd = keeper.x + side * cover;
  const moveMs = (cover / speed) * 1000;
  let outcome: Outcome = 'goal';
  if (Math.abs(tx - 180) > WIDE_BEYOND) outcome = 'wide';
  else if (ty < OVER_Y) outcome = 'over';
  else if (Math.abs(bx - xEnd) <= HAND_X && h <= REACH_UP + REACH_DIVE_UP * Math.min(1, cover / FAR_DIVE)) outcome = 'saved';
  let bonus = 0;
  if (outcome === 'goal') {
    const cx = tx < 180 ? GOAL.l : GOAL.r;
    const cy = ty < (GOAL.top + GOAL.line) / 2 ? GOAL.top : GOAL.line;
    const d = Math.hypot(bx - cx, Math.max(GOAL.top, ty) - cy);
    bonus = Math.round(99 * Math.max(0, 1 - d / 80));
  }
  return { k, kt, tx, ty, flight, crossAt, outcome, bonus, keeper, side, cover, moveMs, xEnd };
}

export const pointsOf = (s: Shot): number => (s.outcome === 'goal' ? GOAL_POINTS + s.bonus : 0);
// How hard it was hit, 0..1: a quick ball.
export const powerOf = (s: Shot): number => Math.max(0, Math.min(1, (FLIGHT_SLOW - s.flight) / (FLIGHT_SLOW - FLIGHT_FAST)));

// ---------------------------------------------------------------- the ball in the air
// x, y in u; dia is the ball's diameter in art pixels (smaller the further it is).
export interface BallPos { x: number; y: number; dia: number; f: number }

const PARRY_MS = 450;
export const BALL_DIA = 15;

// The ball goes along the screen line from the spot to where it was aimed, shrinking with the distance. A saved ball ends
// in his hands, then he knocks it away.
export function ballAt(s: Shot, now: number): BallPos {
  const f = Math.max(0, (now - s.kt) / s.flight);
  const stays = s.outcome === 'goal' || s.outcome === 'saved';
  const g = Math.min(f, stays ? (s.outcome === 'goal' ? 1.12 : 1) : 1.5); // a goal stays in the net, a miss flies on
  const endX = s.outcome === 'saved' ? s.xEnd : s.tx;
  const home = s.outcome === 'saved' ? Math.max(0, (g - 0.65) / 0.35) : 0; // the last of the flight bends into his hands
  const aimX = s.tx + (endX - s.tx) * home;
  const w = along(g);
  let x = SPOT.x + (aimX - SPOT.x) * w;
  let y = SPOT.y + (s.ty - SPOT.y) * w;
  if (s.outcome === 'saved' && now > s.crossAt) {
    const q = Math.min(1, (now - s.crossAt) / PARRY_MS);
    x += s.side * 70 * q;
    y += -70 * q + 110 * q * q;
  }
  const dia = Math.max(3, 2 * Math.floor((BALL_DIA * S_SPOT) / sAt(g) / 2) + 1);
  return { x, y, dia, f };
}

// ---------------------------------------------------------------- the keeper on screen
export interface KeeperLook {
  x: number;                        // u
  anim: 'keeperSet' | 'keeperDiveLow' | 'keeperDiveMid' | 'keeperDiveHigh' | 'keeperDown' | 'cheer' | 'slump';
  t: number;                        // ms into the pose
  facing: 'left' | 'right';
}

const LANDED_MS = 250;
const DOWN_MS = 450;
const RECOVER_MS = 400;

// Where he is and how he looks. At crossAt this is exactly the shot's xEnd, the place the save was judged at.
export function keeperLook(seed: number, shots: Shot[], now: number): KeeperLook {
  let s: Shot | null = null;
  for (const x of shots) if (x.kt <= now) s = x;
  const sway = keeperAt(seed, now);
  const stand: KeeperLook = { x: sway.x, anim: 'keeperSet', t: now, facing: sway.dir < 0 ? 'left' : 'right' };
  if (!s) return stand;
  const facing = s.side < 0 ? 'left' : 'right';
  const dived = s.cover >= FAR_DIVE;
  const h = GOAL.line - s.ty;
  const dive = h < 24 ? 'keeperDiveLow' : h > 50 ? 'keeperDiveHigh' : 'keeperDiveMid';
  const start = s.kt + REACT_MS;
  if (now < start) return { x: s.keeper.x, anim: 'keeperSet', t: now, facing };
  const t = now - start;
  const u = s.moveMs > 0 ? Math.min(1, t / s.moveMs) : 1;
  const x = s.keeper.x + s.side * s.cover * (1 - (1 - u) * (1 - u));
  if (now < s.crossAt + LANDED_MS) return { x, anim: dived ? dive : 'keeperSet', t, facing };
  const down = s.crossAt + LANDED_MS;
  const word = s.outcome === 'saved' ? 'cheer' : 'slump';
  const rest = dived ? down + DOWN_MS : down;
  if (dived && now < rest) return { x: s.xEnd, anim: 'keeperDown', t: now - down, facing };
  const back = rest + RECOVER_MS;
  if (now < back) return { x: s.xEnd + (sway.x - s.xEnd) * ((now - rest) / RECOVER_MS), anim: word, t: now - rest, facing };
  return stand;
}

// ---------------------------------------------------------------- the round
export interface FootballState {
  seed: number;
  t: number;
  steps: number;
  shots: Shot[];
  finished: boolean;
}

export function createState(seed: number): FootballState {
  return { seed, t: 0, steps: 0, shots: [], finished: false };
}

// When the next ball is on the spot (Infinity when all are taken).
export function readyAt(s: FootballState): number {
  if (s.shots.length >= SHOTS) return Infinity;
  const last = s.shots[s.shots.length - 1];
  return last ? last.crossAt + NEXT_BALL_MS : FIRST_BALL_MS;
}

export const goalsOf = (shots: Shot[]): number => shots.filter((x) => x.outcome === 'goal').length;
export const totalOf = (shots: Shot[]): number => shots.reduce((n, x) => n + pointsOf(x), 0);

// A swipe from (x0, y0) to (x1, y1) let go at game time t at the finger speed `speed`: the ball leaves WINDUP_MS later.
// Returns the shot, or null when there is no ball or it is no swipe.
export function kick(s: FootballState, t: number, x0: number, y0: number, x1: number, y1: number, speed: number): Shot | null {
  if (t < readyAt(s) - 1e-6) return null;
  const aim = aimOf(x0, y0, x1, y1, speed);
  if (!aim) return null;
  const shot = resolveShot(s.seed, s.shots.length, Math.round(t) + WINDUP_MS, aim.tx, aim.ty, aim.flight);
  s.shots.push(shot);
  return shot;
}

export type StepEvent = { kind: 'finish' };

export function step(s: FootballState): StepEvent[] {
  s.steps++;
  s.t = s.steps * STEP_MS;
  const last = s.shots[s.shots.length - 1];
  if (!s.finished && s.shots.length >= SHOTS && last && s.t >= last.crossAt + 900) {
    s.finished = true;
    return [{ kind: 'finish' }];
  }
  return [];
}

// ---------------------------------------------------------------- the channel
export const endMessage = (): unknown[] => ['e'];
export const shotMessage = (s: Shot): unknown[] => ['s', s.k, s.kt, s.tx, s.ty, s.flight];

export interface ParsedShot { k: number; kt: number; tx: number; ty: number; flight: number }
export function parseShot(data: unknown): ParsedShot | null {
  if (!Array.isArray(data) || data[0] !== 's' || data.length !== 6) return null;
  const [, k, kt, tx, ty, fl] = data as number[];
  if (![k, kt, tx, ty, fl].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  if (!Number.isInteger(k) || k < 0 || k >= SHOTS || kt < 0) return null;
  return { k, kt: Math.round(kt), tx: Math.max(-60, Math.min(420, Math.round(tx!))), ty: Math.max(OVER_Y - 60, Math.min(GOAL.line, Math.round(ty!))), flight: Math.max(FLIGHT_FAST, Math.min(FLIGHT_SLOW, Math.round(fl!))) };
}

// A reload: our own earlier kicks come back from the channel before the first step.
export function restoreShot(s: FootballState, p: ParsedShot): void {
  if (p.k === s.shots.length) s.shots.push(resolveShot(s.seed, p.k, p.kt, p.tx, p.ty, p.flight));
}

// Everyone's kicks, in order, resolved from the seed: the pictures of rivals and the stage's pips.
export class ShotBook {
  private by = new Map<string, Shot[]>();
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  push(m: GameMessage): void {
    const p = parseShot(m.data);
    if (!p) return;
    const list = this.by.get(m.from) ?? [];
    if (p.k !== list.length) return;
    list.push(resolveShot(this.seed, p.k, p.kt, p.tx, p.ty, p.flight));
    this.by.set(m.from, list);
  }
  shots(id: string): Shot[] {
    return this.by.get(id) ?? [];
  }
}

export function resultSpec(seed: number): ResultSpec {
  return {
    direction: 'higher-wins',
    fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
      // The last message of a round, so that a player who never swiped still has a result on the stage.
      if (Array.isArray(m.data) && m.data[0] === 'e') return prev ? { ...prev, done: true } : { score: 0, text: '0 goals', attempts: 0, done: true };
      const p = parseShot(m.data);
      if (!p || p.k !== (prev?.attempts ?? 0)) return undefined;
      const shot = resolveShot(seed, p.k, p.kt, p.tx, p.ty, p.flight);
      const score = (prev?.score ?? 0) + pointsOf(shot);
      const n = Math.floor(score / GOAL_POINTS);
      return { score, text: `${n} ${n === 1 ? 'goal' : 'goals'}`, attempts: p.k + 1, done: p.k + 1 >= SHOTS };
    },
  };
}
