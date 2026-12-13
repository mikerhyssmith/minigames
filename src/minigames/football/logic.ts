// Penalty Kick: the rules, pure. The player flicks once per ball. The flick's direction (start to end) aims the ball
// and its SPEED over the last 80 ms is its power: a slow drag is a soft pass, a sharp flick a drive, a wild one goes
// over. A keeper who sways on a pattern from the seed reacts at the strike and moves towards where the ball is going,
// quicker and further on the side he leans to. What is decided is where his body is as the ball crosses the line, and
// that is also where he is drawn. A shot is fully decided by the seed, the kick time and where it is aimed, so every
// phone and the stage work out the same result from the one message a kick sends: ['s', k, kt, tx, ty].
// All units are the arena's 360 x 640; the goal is seen from behind the ball.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit';

export const SHOTS = 8;
export const GOAL = { l: 108, r: 252, top: 236, line: 308 } as const; // the mouth, in u (144 x 72)
export const SPOT = { x: 180, y: 520 } as const;                      // the ball, before the kick
export const STEP_MS = 1000 / 60;
export const FIRST_BALL_MS = 300;   // the first ball is there this long after go
export const NEXT_BALL_MS = 800;    // a new ball this long after the last shot's ball has crossed
export const WINDUP_MS = 120;       // from the release to the ball leaving the boot
export const GOAL_POINTS = 10000;

// ---------------------------------------------------------------- the swipe
const MIN_SWIPE = 22;       // u: a shorter touch is not a swipe
const ANGLE_FULL = 0.5;     // rad off vertical that sends the ball to the post's line...
const HALF_MOUTH = 72;      // ...which is this far from the middle (u)
const WIDE_BEYOND = 80;     // further than this from the middle is wide
const SPEED_SOFT = 300;     // u/s of finger speed: a pass along the ground
const SPEED_SPAN = 2300;    // u/s more than that: the crossbar
const OVER_ABOVE = 1.12;    // power over the bar's (1 = the bar) that is over
export const POWER_WINDOW_MS = 80;

export interface Aim { tx: number; ty: number }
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

// Where a swipe of overall (dx, dy) let go at `speed` sends the ball in the goal's plane (ty can be above the bar, tx
// beyond the posts); null when it is no swipe up the pitch.
export function aimOf(dx: number, dy: number, speed: number): Aim | null {
  const len = Math.hypot(dx, dy);
  if (len < MIN_SWIPE || dy >= -4) return null;
  const angle = Math.atan2(dx, -dy);
  const power = Math.max(0, Math.min(1.6, (speed - SPEED_SOFT) / SPEED_SPAN));
  const tx = 180 + (angle / ANGLE_FULL) * HALF_MOUTH;
  const ty = GOAL.line - power * (GOAL.line - GOAL.top);
  return { tx: Math.round(Math.max(-60, Math.min(420, tx))), ty: Math.round(ty) };
}

// The inverse of aimOf: a swipe that sends the ball to (tx, ty). For scripted players.
export function swipeFor(tx: number, ty: number): { dx: number; dy: number; speed: number } {
  const angle = ((tx - 180) / HALF_MOUTH) * ANGLE_FULL;
  const len = 120;
  return { dx: Math.sin(angle) * len, dy: -Math.cos(angle) * len, speed: SPEED_SOFT + ((GOAL.line - ty) / (GOAL.line - GOAL.top)) * SPEED_SPAN };
}

export const heightOf = (ty: number): number => Math.max(0, (GOAL.line - ty) / (GOAL.line - GOAL.top)); // 0 ground, 1 the bar
// Hard shots are quick, soft ones roll.
export const flightOf = (ty: number): number => Math.round(1000 - 480 * Math.min(1, heightOf(ty)));

// ---------------------------------------------------------------- the keeper
export interface Keeper { x: number; dir: -1 | 1 }

interface Pattern { at: number[]; x: number[] }
const patterns = new Map<number, Pattern>();
function patternOf(seed: number): Pattern {
  let p = patterns.get(seed);
  if (!p) {
    const rng = createRng(seed ^ 0x6b1d);
    p = { at: [0], x: [180 + (rng.next() < 0.5 ? -30 : 30)] };
    while (p.at[p.at.length - 1]! < 60000) {
      const last = p.x[p.x.length - 1]!;
      let x: number;
      do x = 142 + Math.round(rng.next() * 76); while (Math.abs(x - last) < 30);
      p.at.push(p.at[p.at.length - 1]! + 520 + Math.round(rng.next() * 440));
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

// He reacts, then moves towards the ball's target: quick and long on the side he leans to, slow and short on the other.
export const REACT_MS = 100;
const LEAN_SPEED = 300;  // u/s
const LEAN_CAP = 46;     // u he can cover at most
const OTHER_SPEED = 130;
const OTHER_CAP = 20;
const SOFT_BONUS = 3;  // a soft ball gives him this much more reach (at a standstill)
export const HAND_X = 16;    // u: his body and hands, either side of his middle
export const REACH_UP = 62;       // u above the line his hands reach standing...
const REACH_DIVE_UP = 8;     // ...and this much more with a dive
const FAR_DIVE = 14;         // u: further than this is a dive, nearer a catch
const KEEPER_SPEED_PER_BALL = 0.02;

export type Outcome = 'goal' | 'saved' | 'wide' | 'over';

export interface Shot {
  k: number;
  kt: number;       // game ms the ball leaves the boot
  tx: number;
  ty: number;
  flight: number;
  crossAt: number;
  outcome: Outcome;
  bonus: number;    // 0..99 for a goal near a corner
  keeper: Keeper;   // where he was at the kick, and his lean
  side: -1 | 1;     // the way he moves
  cover: number;    // how far he moves, u
  moveMs: number;   // how long that takes from his reaction
  xEnd: number;     // where he is, and drawn, as the ball crosses the line
}

export function resolveShot(seed: number, k: number, kt: number, tx: number, ty: number): Shot {
  const flight = flightOf(ty);
  const crossAt = kt + flight;
  const keeper = keeperAt(seed, kt);
  const power = Math.min(1, heightOf(ty));
  const bx = Math.max(GOAL.l, Math.min(GOAL.r, tx));
  const h = Math.max(0, Math.min(GOAL.line - GOAL.top, GOAL.line - ty));
  const side: -1 | 1 = bx === keeper.x ? keeper.dir : bx < keeper.x ? -1 : 1;
  const lean = side === keeper.dir;
  const speed = (lean ? LEAN_SPEED : OTHER_SPEED) * (1 + KEEPER_SPEED_PER_BALL * k);
  const cap = (lean ? LEAN_CAP : OTHER_CAP) * (1 + SOFT_BONUS * (1 - power) ** 3);
  const cover = Math.min(Math.abs(bx - keeper.x), (speed * Math.max(0, flight - REACT_MS)) / 1000, cap);
  const xEnd = keeper.x + side * cover;
  const moveMs = (cover / speed) * 1000;
  let outcome: Outcome = 'goal';
  if (Math.abs(tx - 180) > WIDE_BEYOND) outcome = 'wide';
  else if (heightOf(ty) > OVER_ABOVE) outcome = 'over';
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
// How hard it was hit, 0..1.
export const powerOf = (s: Shot): number => Math.min(1, heightOf(s.ty));

// ---------------------------------------------------------------- the ball in the air
export interface BallPos { x: number; y: number; size: number; f: number }

const PARRY_MS = 450;

// Whole-number sizes only: the football sprite has 9, 7, 5 and 3 px. A saved ball ends in his hands, then he knocks it
// away.
export function ballAt(s: Shot, now: number): BallPos {
  const f = Math.max(0, (now - s.kt) / s.flight);
  const g = Math.min(f, s.outcome === 'goal' || s.outcome === 'saved' ? 1 : 1.25); // a goal stays in the net, a miss flies on
  const endX = s.outcome === 'saved' ? s.xEnd : s.tx;
  const home = s.outcome === 'saved' ? Math.max(0, (g - 0.65) / 0.35) : 0; // the last of the flight bends into his hands
  const aimX = s.tx + (endX - s.tx) * home;
  let x = SPOT.x + (aimX - SPOT.x) * g;
  let y = SPOT.y + (s.ty - SPOT.y) * g;
  if (s.outcome === 'saved' && now > s.crossAt) {
    const q = Math.min(1, (now - s.crossAt) / PARRY_MS);
    x += s.side * 70 * q;
    y += -70 * q + 110 * q * q;
  }
  return { x, y, size: f < 0.25 ? 9 : f < 0.5 ? 7 : f < 0.75 ? 5 : 3, f };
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
  const dive = h < 22 ? 'keeperDiveLow' : h > 46 ? 'keeperDiveHigh' : 'keeperDiveMid';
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

// A swipe let go at game time t, at the finger speed `speed`: the ball leaves WINDUP_MS later. Returns the shot, or null
// when there is no ball or it is no swipe.
export function kick(s: FootballState, t: number, dx: number, dy: number, speed: number): Shot | null {
  if (t < readyAt(s) - 1e-6) return null;
  const aim = aimOf(dx, dy, speed);
  if (!aim) return null;
  const shot = resolveShot(s.seed, s.shots.length, Math.round(t) + WINDUP_MS, aim.tx, aim.ty);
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
export const shotMessage = (s: Shot): unknown[] => ['s', s.k, s.kt, s.tx, s.ty];

export interface ParsedShot { k: number; kt: number; tx: number; ty: number }
export function parseShot(data: unknown): ParsedShot | null {
  if (!Array.isArray(data) || data[0] !== 's' || data.length !== 5) return null;
  const [, k, kt, tx, ty] = data as number[];
  if (![k, kt, tx, ty].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  if (!Number.isInteger(k) || k < 0 || k >= SHOTS || kt < 0) return null;
  return { k, kt: Math.round(kt), tx: Math.max(-60, Math.min(420, Math.round(tx!))), ty: Math.max(GOAL.top - 100, Math.min(GOAL.line, Math.round(ty!))) };
}

// A reload: our own earlier kicks come back from the channel before the first step.
export function restoreShot(s: FootballState, p: ParsedShot): void {
  if (p.k === s.shots.length) s.shots.push(resolveShot(s.seed, p.k, p.kt, p.tx, p.ty));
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
    list.push(resolveShot(this.seed, p.k, p.kt, p.tx, p.ty));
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
      const shot = resolveShot(seed, p.k, p.kt, p.tx, p.ty);
      const score = (prev?.score ?? 0) + pointsOf(shot);
      const n = Math.floor(score / GOAL_POINTS);
      return { score, text: `${n} ${n === 1 ? 'goal' : 'goals'}`, attempts: p.k + 1, done: p.k + 1 >= SHOTS };
    },
  };
}
