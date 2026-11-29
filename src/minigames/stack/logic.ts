// Stack rules, pure and seeded. A block slides side to side above the tower;
// the player drops it, whatever overhangs the block below is sliced off and the
// rest becomes the next block's width. Missing the tower completely ends the
// game. Motion is a function of time since the block spawned, so every phone
// sees the same block at the same moment.

import { createRng } from '../../shared/rng';

export const ARENA_W = 360;
export const BASE_W = 150;         // the first block, and the 100% for the score tie-break
export const BLOCK_H = 26;
export const MARGIN = 14;          // the sliding block stays this far from the arena edges
export const PERFECT_WINDOW = 3;   // u: closer than this is a perfect drop (no slice)
export const SPEED_START = 135;    // u/s for the first block...
export const SPEED_STEP = 9;       // ...rising by this per block...
export const SPEED_MAX = 380;      // ...up to this (before the seeded variation)
export const JITTER = 0.1;         // seeded +-10% speed variation per block
export const MAX_BLOCKS = 400;     // length of the seeded tables; far more than anyone can stack

export interface Span {
  left: number;
  w: number;
}

export interface Plan {
  side: number[];    // per block: 0 starts at the left end, 1 at the right
  jitter: number[];  // per block: speed multiplier
}

export function buildPlan(seed: number): Plan {
  const rng = createRng(seed);
  const side: number[] = [];
  const jitter: number[] = [];
  for (let i = 0; i < MAX_BLOCKS; i++) {
    side.push(rng.int(2));
    jitter.push(1 - JITTER + rng.next() * 2 * JITTER);
  }
  return { side, jitter };
}

// Speed of the nth block to be dropped (0 = the first one above the base), u/s.
export function speedOf(plan: Plan, n: number): number {
  return Math.min(SPEED_MAX, SPEED_START + SPEED_STEP * n) * plan.jitter[Math.min(n, MAX_BLOCKS - 1)]!;
}

// Left edge of a block of width w, `ms` after it spawned: a triangle wave
// between the arena margins.
export function leftAt(w: number, side: number, speed: number, ms: number): number {
  const range = ARENA_W - 2 * MARGIN - w;
  const d = (speed * ms) / 1000;
  const m = d % (2 * range);
  const along = m < range ? m : 2 * range - m;
  return MARGIN + (side === 0 ? along : range - along);
}

export interface Piece {
  left: number;
  w: number;
  level: number;   // the tower level it was cut from
  t0: number;      // game ms it started falling
  dir: number;     // -1 fell off the left, +1 off the right
}

export interface Burst {
  left: number;
  w: number;
  level: number;
  t0: number;
  streak: number;  // perfect drops in a row, including this one
}

export type DropResult = 'perfect' | 'trim' | 'miss';

export interface StackState {
  plan: Plan;
  tower: Span[];       // [0] is the base
  spawnT: number;      // when the current block started sliding
  pressed: boolean;    // a press arrived since the last step
  pressAt: number | null; // game time of that press, if the game gave one
  over: boolean;       // the player missed
  missT: number;       // game ms of the miss
  pieces: Piece[];
  bursts: Burst[];
  streak: number;
  bestStreak: number;
  placedT: number;     // when the last block landed (the camera eases from here)
  camFrom: number;     // camera, in levels
}

export function createState(seed: number): StackState {
  return {
    plan: buildPlan(seed),
    tower: [{ left: (ARENA_W - BASE_W) / 2, w: BASE_W }],
    spawnT: 0,
    pressed: false,
    pressAt: null,
    over: false,
    missT: 0,
    pieces: [],
    bursts: [],
    streak: 0,
    bestStreak: 0,
    placedT: 0,
    camFrom: 0,
  };
}

export const blocksPlaced = (s: StackState): number => s.tower.length - 1;
export const topBlock = (s: StackState): Span => s.tower[s.tower.length - 1]!;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

// The block currently sliding: its width (the top block's), left edge at game time t.
export function movingAt(s: StackState, t: number): Span {
  const n = blocksPlaced(s);
  const w = topBlock(s).w;
  const side = s.plan.side[Math.min(n, MAX_BLOCKS - 1)]!;
  return { left: leftAt(w, side, speedOf(s.plan, n), t - s.spawnT), w };
}

// Score: 100 per block, plus the top block's width as a percentage of the base
// (0..99) as a tie-break.
export function scoreOf(s: StackState): number {
  const pct = Math.min(99, Math.floor((topBlock(s).w / BASE_W) * 100));
  return blocksPlaced(s) * 100 + pct;
}

export const progressOf = (s: StackState): number => Math.min(1, blocksPlaced(s) / 25);

// Camera in tower levels: scrolls once the tower is taller than 6 blocks and
// eases to its new place over CAM_MS after each landing.
export const CAM_MS = 350;
export const camTarget = (s: StackState): number => Math.max(0, blocksPlaced(s) - 6);
export function camAt(s: StackState, t: number): number {
  const k = clamp01((t - s.placedT) / CAM_MS);
  const e = 1 - (1 - k) * (1 - k);
  return s.camFrom + (camTarget(s) - s.camFrom) * e;
}

// A press, at game time `at` if known (the kit gives the time of the touch).
export function press(s: StackState, at?: number): void {
  if (s.over || s.pressed) return;
  s.pressed = true;
  s.pressAt = at ?? null;
}

// Drop the moving block as it was at game time `at`.
export function drop(s: StackState, at: number): DropResult {
  const top = topBlock(s);
  const m = movingAt(s, at);
  const level = s.tower.length;
  const overlap = Math.min(top.left + top.w, m.left + m.w) - Math.max(top.left, m.left);

  if (Math.abs(m.left - top.left) <= PERFECT_WINDOW) {
    s.camFrom = camAt(s, at);
    s.tower.push({ left: top.left, w: top.w });
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.bursts.push({ left: top.left, w: top.w, level, t0: at, streak: s.streak });
    s.spawnT = at;
    s.placedT = at;
    return 'perfect';
  }

  if (overlap <= 0) {
    s.over = true;
    s.missT = at;
    s.streak = 0;
    s.pieces.push({ left: m.left, w: m.w, level, t0: at, dir: m.left + m.w / 2 < top.left + top.w / 2 ? -1 : 1 });
    return 'miss';
  }

  const left = Math.max(top.left, m.left);
  if (m.left < top.left) {
    s.pieces.push({ left: m.left, w: top.left - m.left, level, t0: at, dir: -1 });
  } else {
    s.pieces.push({ left: top.left + top.w, w: m.left + m.w - (top.left + top.w), level, t0: at, dir: 1 });
  }
  s.camFrom = camAt(s, at);
  s.tower.push({ left, w: overlap });
  s.streak = 0;
  s.spawnT = at;
  s.placedT = at;
  return 'trim';
}

// One fixed step. A press that arrived since the last step is judged against
// the block where it was at the moment of the touch, so the drop is where the
// player saw the block when they pressed. Without a press time (older callers)
// it is judged one step back, where the last frame showed the block.
export function step(s: StackState, dtMs: number, t: number): DropResult | null {
  if (s.over) return null;
  if (!s.pressed) return null;
  s.pressed = false;
  const at = s.pressAt ?? t - dtMs;
  s.pressAt = null;
  return drop(s, at);
}
