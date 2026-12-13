// Penalty Kick: the rules, pure. The player swipes once per ball; the swipe's direction and length decide where the
// shot goes, a keeper who sways on a pattern from the seed dives towards his lean as the ball is struck, and a shot
// within his reach is saved. A shot is fully decided by the seed, the kick time and where it is aimed, so every phone
// and the stage work out the same result from the one message a kick sends: ['s', k, kt, tx, ty].
// All units are the arena's 360 x 640; the goal is seen from behind the ball.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit';

export const SHOTS = 8;
export const GOAL = { l: 60, r: 300, top: 190, line: 310 } as const; // the mouth, in u
export const SPOT = { x: 180, y: 520 } as const;                      // the ball, before the kick
export const STEP_MS = 1000 / 60;
export const FIRST_BALL_MS = 300;   // the first ball is there this long after go
export const NEXT_BALL_MS = 800;    // a new ball this long after the last shot's ball has crossed
export const GOAL_POINTS = 10000;

// ---------------------------------------------------------------- the swipe
const MIN_SWIPE = 22;       // u: a shorter touch is not a swipe
const ANGLE_FULL = 0.75;    // rad off vertical that sends the ball to the post's line...
const HALF_MOUTH = 120;     // ...which is this far from the middle (u)
const WIDE_BEYOND = 132;    // further than this from the middle is wide
const POWER_FLOOR = 40;     // u of swipe: the ground
const POWER_SPAN = 140;     // u of swipe from the ground to the crossbar
const OVER_ABOVE = 1.12;    // power over the bar's (1 = the bar) that is over

export interface Aim { tx: number; ty: number }

// Where a swipe of (dx, dy) sends the ball in the goal's plane (ty can be above the bar, tx beyond the posts); null
// when it is no swipe up the pitch.
export function aimOf(dx: number, dy: number): Aim | null {
  const len = Math.hypot(dx, dy);
  if (len < MIN_SWIPE || dy >= -4) return null;
  const angle = Math.atan2(dx, -dy);
  const power = Math.max(0, (len - POWER_FLOOR) / POWER_SPAN);
  const tx = 180 + (angle / ANGLE_FULL) * HALF_MOUTH;
  const ty = GOAL.line - power * (GOAL.line - GOAL.top);
  return { tx: Math.round(Math.max(-60, Math.min(420, tx))), ty: Math.round(Math.max(GOAL.top - 100, ty)) };
}

// The inverse of aimOf: the swipe that sends the ball to (tx, ty). For scripted players.
export function swipeFor(tx: number, ty: number): { dx: number; dy: number } {
  const angle = ((tx - 180) / HALF_MOUTH) * ANGLE_FULL;
  const len = POWER_FLOOR + ((GOAL.line - ty) / (GOAL.line - GOAL.top)) * POWER_SPAN;
  return { dx: Math.sin(angle) * len, dy: -Math.cos(angle) * len };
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
    p = { at: [0], x: [180 + (rng.next() < 0.5 ? -40 : 40)] };
    while (p.at[p.at.length - 1]! < 60000) {
      const last = p.x[p.x.length - 1]!;
      let x: number;
      do x = 95 + Math.round(rng.next() * 170); while (Math.abs(x - last) < 55);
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

const REACT_MS = 100;
const TRACK_SPEED = 120; // u/s he can still shuffle after landing, to a slow ball
export const diveReach = (k: number): number => 76 + 7 * k;
export const diveMs = (k: number): number => 470 - 28 * k;
const KEEPER_Y = GOAL.line - 40;
const REACH_Y = 40;

export type Outcome = 'goal' | 'saved' | 'wide' | 'over';

export interface Shot {
  k: number;
  kt: number;       // game ms of the kick
  tx: number;
  ty: number;
  flight: number;
  crossAt: number;
  outcome: Outcome;
  bonus: number;    // 0..99 for a goal near a corner
  keeper: Keeper;   // where he was at the kick, and his lean
  xd: number;       // where his dive ends
  xEnd: number;     // where he is as the ball arrives
}

export function resolveShot(seed: number, k: number, kt: number, tx: number, ty: number): Shot {
  const flight = flightOf(ty);
  const crossAt = kt + flight;
  const keeper = keeperAt(seed, kt);
  const xd = Math.max(GOAL.l + 15, Math.min(GOAL.r - 15, keeper.x + keeper.dir * diveReach(k)));
  const dive = diveMs(k);
  const into = flight - REACT_MS;
  const u = Math.max(0, Math.min(1, into / dive));
  const e = 1 - (1 - u) * (1 - u);
  let xEnd = keeper.x + (xd - keeper.x) * e;
  if (u >= 1) {
    const walk = (TRACK_SPEED * (into - dive)) / 1000;
    xEnd = xd + Math.sign(tx - xd) * Math.min(Math.abs(tx - xd), walk);
  }
  let outcome: Outcome = 'goal';
  if (Math.abs(tx - 180) > WIDE_BEYOND) outcome = 'wide';
  else if (heightOf(ty) > OVER_ABOVE) outcome = 'over';
  else {
    const px = Math.max(GOAL.l, Math.min(GOAL.r, tx));
    const py = Math.min(GOAL.line, Math.max(GOAL.top, ty));
    const rx = 32 + 20 * e;
    // He covers everything from where he stood to where his dive ends, so a ball at the keeper is saved:
    // the only way past him is the side he is not going.
    const near = Math.max(Math.min(keeper.x, xEnd), Math.min(Math.max(keeper.x, xEnd), px));
    if (((px - near) / rx) ** 2 + ((py - KEEPER_Y) / REACH_Y) ** 2 <= 1) outcome = 'saved';
  }
  let bonus = 0;
  if (outcome === 'goal') {
    const cx = tx < 180 ? GOAL.l : GOAL.r;
    const cy = ty < (GOAL.top + GOAL.line) / 2 ? GOAL.top : GOAL.line;
    const d = Math.hypot(Math.max(GOAL.l, Math.min(GOAL.r, tx)) - cx, Math.max(GOAL.top, ty) - cy);
    bonus = Math.round(99 * Math.max(0, 1 - d / 150));
  }
  return { k, kt, tx, ty, flight, crossAt, outcome, bonus, keeper, xd, xEnd };
}

export const pointsOf = (s: Shot): number => (s.outcome === 'goal' ? GOAL_POINTS + s.bonus : 0);

// ---------------------------------------------------------------- the ball in the air
export interface BallPos { x: number; y: number; size: number; f: number }

// Whole-number sizes only: the football sprite has 9, 7, 5 and 3 px.
export function ballAt(s: Shot, now: number): BallPos {
  const f = Math.max(0, (now - s.kt) / s.flight);
  const g = Math.min(f, s.outcome === 'goal' || s.outcome === 'saved' ? 1 : 1.25); // a goal stays in the net, a miss flies on
  const x = SPOT.x + (s.tx - SPOT.x) * g;
  const y = SPOT.y + (s.ty - SPOT.y) * g;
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

export function keeperLook(seed: number, shots: Shot[], now: number): KeeperLook {
  let s: Shot | null = null;
  for (const x of shots) if (x.kt <= now) s = x;
  const sway = keeperAt(seed, now);
  const stand: KeeperLook = { x: sway.x, anim: 'keeperSet', t: now, facing: sway.dir < 0 ? 'left' : 'right' };
  if (!s) return stand;
  const facing = s.keeper.dir < 0 ? 'left' : 'right';
  const dive = s.ty > GOAL.line - 35 ? 'keeperDiveLow' : s.ty < GOAL.top + 35 ? 'keeperDiveHigh' : 'keeperDiveMid';
  const start = s.kt + REACT_MS;
  if (now < start) return { x: s.keeper.x, anim: 'keeperSet', t: now, facing };
  const t = now - start;
  if (now < s.crossAt + LANDED_MS) {
    const u = Math.min(1, t / diveMs(s.k));
    const e = 1 - (1 - u) * (1 - u);
    const x = now < s.crossAt ? s.keeper.x + (s.xd - s.keeper.x) * e : s.xEnd;
    return { x, anim: dive, t, facing };
  }
  const down = s.crossAt + LANDED_MS;
  if (now < down + DOWN_MS) return { x: s.xEnd, anim: 'keeperDown', t: now - down, facing };
  const rest = down + DOWN_MS;
  const back = rest + RECOVER_MS;
  const word = s.outcome === 'saved' ? 'cheer' : 'slump';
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

// A swipe let go at game time t. Returns the shot, or null when there is no ball or it is no swipe.
export function kick(s: FootballState, t: number, dx: number, dy: number): Shot | null {
  if (t < readyAt(s) - 1e-6) return null;
  const aim = aimOf(dx, dy);
  if (!aim) return null;
  const shot = resolveShot(s.seed, s.shots.length, Math.round(t), aim.tx, aim.ty);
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
  constructor(private seed: number) {}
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
