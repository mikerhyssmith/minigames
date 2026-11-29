// Beam Jump rules, pure and seeded. Beams sweep in from the right at the
// avatar's own height: low beams must be jumped, high ones (hanging from the
// ceiling) must be ducked. Every beam is a function of game time, so every
// phone sees the same course at the same moment.

import { createRng } from '../../shared/rng';

export const DURATION_MS = 30000;

// Heights are measured up from the platform surface, in logical units.
export const AVATAR_X = 92;
export const AVATAR_R = 22;
export const STAND_H = 44;            // body height standing
export const DUCK_H = 24;             // body height ducking
export const HIT_HALF_W = 15;         // narrower than the drawn avatar: forgiveness
export const JUMP_PEAK = 116;
export const AIR_MS = 550;
export const BUFFER_MS = 120;         // a jump pressed this early before landing still fires

export const BEAM_HALF_W = 16;
export const LOW_H = 38;              // low beams reach this high
export const HIGH_BOTTOM = 32;        // high beams hang down to this height
export const TOL = 5;                 // vertical forgiveness, in the player's favour

export const FIRST_ARRIVE_MS = 2000;
export const GAP_START_MS = 1300;     // gap between beams, shrinking linearly...
export const GAP_END_MS = 550;        // ...to this at the end of the round
export const PAIR_FROM_MS = DURATION_MS / 2;
export const PAIR_CHANCE = 0.45;
export const PAIR_GAP_MS = 520;       // low then high
export const SPEED_START = 300;       // u/s
export const SPEED_END = 560;
export const SPAWN_X = 400;           // just off the right edge

export type BeamKind = 'low' | 'high';

export interface Beam {
  kind: BeamKind;
  arrive: number;  // game time (ms) the beam's centre passes the avatar
  speed: number;   // u/s, constant for this beam
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const frac = (t: number): number => Math.min(1, Math.max(0, t / DURATION_MS));

export const speedAt = (t: number): number => lerp(SPEED_START, SPEED_END, frac(t));
export const gapAt = (t: number): number => lerp(GAP_START_MS, GAP_END_MS, frac(t));

// How far the world has scrolled by time t (integral of speedAt), for the
// backdrop.
export function scrollAt(t: number): number {
  const k = (SPEED_END - SPEED_START) / DURATION_MS;
  return ((SPEED_START * t + (k * t * t) / 2) / 1000);
}

export function buildBeams(seed: number): Beam[] {
  const rng = createRng(seed);
  const beams: Beam[] = [];
  const push = (kind: BeamKind, arrive: number): void => {
    beams.push({ kind, arrive, speed: speedAt(arrive) });
  };
  let a = FIRST_ARRIVE_MS;
  let run = 0;
  let last: BeamKind | null = null;
  while (a < DURATION_MS + 2000) {
    let end = a;
    if (beams.length === 0) {
      push('low', a);
      last = 'low';
      run = 1;
    } else if (beams.length === 1) {
      push('high', a);
      last = 'high';
      run = 1;
    } else if (a >= PAIR_FROM_MS && rng.next() < PAIR_CHANCE) {
      push('low', a);
      end = a + PAIR_GAP_MS;
      push('high', end);
      last = 'high';
      run = 1;
    } else {
      let kind: BeamKind = rng.next() < 0.5 ? 'low' : 'high';
      if (kind === last && run >= 3) kind = kind === 'low' ? 'high' : 'low';
      run = kind === last ? run + 1 : 1;
      last = kind;
      push(kind, a);
    }
    a = end + Math.max(GAP_END_MS, gapAt(end) * (0.9 + 0.2 * rng.next()));
  }
  return beams;
}

// Horizontal position of a beam's centre.
export const beamX = (b: Beam, t: number): number => AVATAR_X + (b.speed * (b.arrive - t)) / 1000;

export interface Runner {
  jumpT: number | null;      // ms since take-off; null on the ground
  duckHeld: boolean;         // DUCK is being held (set by input)
  jumpPressed: boolean;      // JUMP was pressed since the last step (set by input)
  queuedAt: number | null;   // game time of a press waiting for the ground
}

export const startRunner = (): Runner => ({ jumpT: null, duckHeld: false, jumpPressed: false, queuedAt: null });

export function stepRunner(r: Runner, dtMs: number, t: number): void {
  if (r.jumpT !== null) {
    r.jumpT += dtMs;
    if (r.jumpT >= AIR_MS) r.jumpT = null;
  }
  if (r.jumpPressed) {
    r.jumpPressed = false;
    r.queuedAt = t;
  }
  if (r.queuedAt !== null) {
    if (r.jumpT === null) {
      r.jumpT = 0;
      r.queuedAt = null;
    } else if (t - r.queuedAt > BUFFER_MS) {
      r.queuedAt = null;
    }
  }
}

// Height of the avatar's feet above the platform.
export function feetHeight(r: Runner): number {
  if (r.jumpT === null) return 0;
  const u = r.jumpT / AIR_MS;
  return JUMP_PEAK * 4 * u * (1 - u);
}

export const isDucking = (r: Runner): boolean => r.duckHeld && r.jumpT === null;
export const bodyHeight = (r: Runner): number => (isDucking(r) ? DUCK_H : STAND_H);

// The beam the avatar is touching at time t, or null.
export function hitBeam(r: Runner, beams: readonly Beam[], t: number): Beam | null {
  const h = feetHeight(r);
  const top = h + bodyHeight(r);
  for (const b of beams) {
    if (Math.abs(beamX(b, t) - AVATAR_X) >= BEAM_HALF_W + HIT_HALF_W) continue;
    if (b.kind === 'low' ? h < LOW_H - TOL : top > HIGH_BOTTOM + TOL) return b;
  }
  return null;
}

// Survival score: whole milliseconds, never more than the round.
export const survivedScore = (timeMs: number): number => Math.round(Math.min(DURATION_MS, Math.max(0, timeMs)));
