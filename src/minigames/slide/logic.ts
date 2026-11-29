// Slide rules, pure and seeded. Three shots down a lane: pull back from the
// puck, release, and it slides under constant friction, rebounding off the side
// walls, and is lost if it leaves the far end. Everything advances in fixed
// steps, so every phone plays out the same shot identically.

import { createRng } from '../../shared/rng';

export const SHOTS = 3;
export const AIM_MS = 6500;        // time to take each shot
export const RESULT_MS = 1100;     // how long a shot's points stay up before the next one

export const LANE_L = 36;          // side walls, logical units
export const LANE_R = 324;
export const LANE_TOP = 78;        // the far end: past this the puck is lost
export const LANE_BOTTOM = 612;    // back wall (the puck rebounds off it too)
export const PUCK_R = 13;
export const START = { x: 180, y: 540 };

export const MAX_PULL = 130;       // drag length that gives full power, u
export const MIN_PULL = 14;        // a shorter pull is a cancelled shot
export const AIM_LINE = 90;        // length of the direction line shown while aiming, u
export const POWER = 4;            // launch speed per unit of pull, u/s
export const FRICTION = 250;       // constant deceleration, u/s^2
export const RESTITUTION = 0.8;    // speed kept after a wall rebound
export const BULL_RADIUS = 150;    // 0 points this far from the centre

export interface Point {
  x: number;
  y: number;
}

export interface Puck extends Point {
  vx: number;
  vy: number;
}

export type Outcome = 'rest' | 'lost' | 'timeout';
export type ShotPhase = 'aim' | 'slide' | 'result';
export type SlideEvent = 'launched' | 'timeout' | 'settled' | null;

export interface SlideState {
  targets: Point[];
  shot: number;           // 0..SHOTS-1
  phase: ShotPhase;
  phaseMs: number;        // game ms spent in this phase
  puck: Puck;
  pulling: boolean;       // finger down and aiming
  pull: Point;            // accumulated finger drag, capped at MAX_PULL
  released: boolean;      // finger lifted since the last step
  points: number[];       // one entry per finished shot
  outcomes: Outcome[];
  stops: Point[];         // where each finished shot ended (last position if lost)
  done: boolean;
}

// One seeded target per shot, kept apart so consecutive shots differ.
export function buildTargets(seed: number): Point[] {
  const rng = createRng(seed);
  const out: Point[] = [];
  while (out.length < SHOTS) {
    const p = { x: 95 + rng.int(171), y: 165 + rng.int(171) }; // x 95..265, y 165..335
    const prev = out[out.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 70) continue;
    out.push(p);
  }
  return out;
}

export function createState(seed: number): SlideState {
  return {
    targets: buildTargets(seed),
    shot: 0,
    phase: 'aim',
    phaseMs: 0,
    puck: { ...START, vx: 0, vy: 0 },
    pulling: false,
    pull: { x: 0, y: 0 },
    released: false,
    points: [],
    outcomes: [],
    stops: [],
    done: false,
  };
}

export const pullLength = (s: SlideState): number => Math.hypot(s.pull.x, s.pull.y);

export function pointsFor(distance: number): number {
  return Math.round(100 * Math.max(0, 1 - distance / BULL_RADIUS));
}

export const totalPoints = (s: SlideState): number => s.points.reduce((a, b) => a + b, 0);
export const shotsTaken = (s: SlideState): number => (s.phase === 'aim' ? s.shot : s.shot + 1);

// Finger goes down: start a fresh pull. Only while aiming.
export function pressDown(s: SlideState): void {
  if (s.phase !== 'aim') return;
  s.pulling = true;
  s.pull = { x: 0, y: 0 };
  s.released = false;
}

// Drag is relative, so the finger never covers the puck. The pull is the sum
// of the finger's movement, capped in length.
export function addPull(s: SlideState, dx: number, dy: number): void {
  if (s.phase !== 'aim' || !s.pulling) return;
  s.pull.x += dx;
  s.pull.y += dy;
  const len = pullLength(s);
  if (len > MAX_PULL) {
    s.pull.x *= MAX_PULL / len;
    s.pull.y *= MAX_PULL / len;
  }
}

export function releaseFinger(s: SlideState): void {
  if (s.phase === 'aim' && s.pulling) s.released = true;
}

// Launch velocity for a pull: opposite to the drag, speed set by its length.
export function launchVelocity(pull: Point): { vx: number; vy: number } {
  const len = Math.hypot(pull.x, pull.y);
  if (len === 0) return { vx: 0, vy: 0 };
  const speed = Math.min(len, MAX_PULL) * POWER;
  return { vx: (-pull.x / len) * speed, vy: (-pull.y / len) * speed };
}

// One physics step. Returns what became of the puck.
export function stepPuck(p: Puck, dtMs: number): 'moving' | 'rest' | 'lost' {
  const dt = dtMs / 1000;
  const speed = Math.hypot(p.vx, p.vy);
  const next = speed - FRICTION * dt;
  if (next <= 0) {
    p.vx = 0;
    p.vy = 0;
    return 'rest';
  }
  p.vx *= next / speed;
  p.vy *= next / speed;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.x < LANE_L + PUCK_R) {
    p.x = LANE_L + PUCK_R;
    p.vx = Math.abs(p.vx) * RESTITUTION;
  } else if (p.x > LANE_R - PUCK_R) {
    p.x = LANE_R - PUCK_R;
    p.vx = -Math.abs(p.vx) * RESTITUTION;
  }
  if (p.y > LANE_BOTTOM - PUCK_R) {
    p.y = LANE_BOTTOM - PUCK_R;
    p.vy = -Math.abs(p.vy) * RESTITUTION;
  }
  return p.y < LANE_TOP ? 'lost' : 'moving';
}

// The way a pull would send the puck, as a unit vector (opposite to the drag),
// or null for a pull too short to count. This is all the aim shows: judging
// how far it will slide for a given power is the skill.
export function aimDirection(pull: Point): Point | null {
  const len = Math.hypot(pull.x, pull.y);
  if (len < MIN_PULL) return null;
  return { x: -pull.x / len, y: -pull.y / len };
}

// Not used by the game's drawing. For tests and for scripted play.
export interface Prediction {
  path: Point[];   // sampled positions, for drawing
  stop: Point;
  lost: boolean;
}

// Where a pull would end up, using the very same steps as the real shot.
export function predict(pull: Point, stepMs: number): Prediction {
  const v = launchVelocity(pull);
  const p: Puck = { ...START, ...v };
  const path: Point[] = [{ x: p.x, y: p.y }];
  for (let i = 1; i < 1200; i++) {
    const r = stepPuck(p, stepMs);
    if (i % 3 === 0) path.push({ x: p.x, y: p.y });
    if (r !== 'moving') {
      path.push({ x: p.x, y: p.y });
      return { path, stop: { x: p.x, y: p.y }, lost: r === 'lost' };
    }
  }
  return { path, stop: { x: p.x, y: p.y }, lost: false };
}

function record(s: SlideState, points: number, outcome: Outcome): void {
  s.points.push(points);
  s.outcomes.push(outcome);
  s.stops.push({ x: s.puck.x, y: s.puck.y });
  s.phase = 'result';
  s.phaseMs = 0;
  s.pulling = false;
  s.released = false;
  s.pull = { x: 0, y: 0 };
  if (s.shot === SHOTS - 1) s.done = true;
}

// Advance one fixed step. The returned event tells the wiring when to report
// progress ('launched'/'timeout' = a shot was taken) or finish ('settled' with s.done).
export function step(s: SlideState, dtMs: number): SlideEvent {
  if (s.done) return null;
  s.phaseMs += dtMs;

  if (s.phase === 'aim') {
    if (s.released) {
      s.released = false;
      s.pulling = false;
      if (pullLength(s) >= MIN_PULL) {
        const v = launchVelocity(s.pull);
        s.puck.vx = v.vx;
        s.puck.vy = v.vy;
        s.pull = { x: 0, y: 0 };
        s.phase = 'slide';
        s.phaseMs = 0;
        return 'launched';
      }
      s.pull = { x: 0, y: 0 }; // too short: cancelled, aim again
    }
    if (s.phaseMs >= AIM_MS) {
      record(s, 0, 'timeout');
      return 'timeout';
    }
    return null;
  }

  if (s.phase === 'slide') {
    const r = stepPuck(s.puck, dtMs);
    if (r === 'rest') {
      const t = s.targets[s.shot]!;
      record(s, pointsFor(Math.hypot(s.puck.x - t.x, s.puck.y - t.y)), 'rest');
      return 'settled';
    }
    if (r === 'lost') {
      record(s, 0, 'lost');
      return 'settled';
    }
    return null;
  }

  // result
  if (s.phaseMs >= RESULT_MS) {
    s.shot++;
    s.phase = 'aim';
    s.phaseMs = 0;
    s.puck = { ...START, vx: 0, vy: 0 };
  }
  return null;
}
