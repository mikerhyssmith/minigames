// Rail Rush rules, pure and seeded. A cart runs up a three-track line through
// 60 rows of barriers. Distance is measured in rows: barrier row r (1..60) sits
// at distance r, the cart starts at START_D and the finish line is after the
// last row. Everything is a function of game time and the player's taps.

import { createRng } from '../../shared/rng';

export const LANES = 3;
export const ROWS = 60;
export const START_D = -2;               // runway before the first barrier
export const FINISH_D = ROWS + 1;
export const DURATION_MS = 35000;
export const PENALTY_PER_ROW_MS = 200;   // did-not-finish: per row not yet passed

export const SPEED_START = 2.1;          // rows per second, rising linearly with distance...
export const SPEED_END = 3.3;            // ...to this at the finish
export const LAUNCH_MS = 900;            // the cart pulls away from standstill over this long
export const LAUNCH_FROM = 0.45;
export const STALL_MS = 1200;            // after hitting a barrier

export const SLIDE_MS = 70;              // a track change takes this long to look finished
export const HIT_DIST = 0.62;            // in tracks: barrier half-width plus cart half-width, with some slack

export type OpenMask = number;           // bit i set = track i is open in this row

export interface Row {
  open: OpenMask;
}

export const isOpen = (row: Row, lane: number): boolean => (row.open & (1 << lane)) !== 0;
const lanesOf = (mask: OpenMask): number[] => [0, 1, 2].filter((l) => (mask & (1 << l)) !== 0);
const countOf = (mask: OpenMask): number => lanesOf(mask).length;

// Every open track of the previous row must have an open track of this row at
// most one switch away, so a player who is not in a barrier's way can always
// carry on.
export function reachable(prev: OpenMask, next: OpenMask): boolean {
  const n = lanesOf(next);
  return lanesOf(prev).every((a) => n.some((b) => Math.abs(a - b) <= 1));
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

// Chance that a row leaves only one track open: rises through the course.
export const singleChance = (row: number): number => lerp(0.12, 0.68, row / (ROWS - 1));

const SUBSETS: OpenMask[] = [0b001, 0b010, 0b100, 0b011, 0b110, 0b101];

export function buildRows(seed: number): Row[] {
  const rng = createRng(seed);
  const rows: Row[] = [];
  let prev: OpenMask = 0b010; // the cart starts in the middle track
  let disjointRun = 0;        // consecutive rows with no track in common with the one before
  let sameRun = 0;
  for (let i = 0; i < ROWS; i++) {
    const wantSingle = rng.next() < singleChance(i);
    const valid = (strict: boolean): OpenMask[] =>
      SUBSETS.filter((s) => {
        if (!reachable(prev, s)) return false;
        if (!strict) return true;
        if ((prev & s) === 0 && disjointRun >= 2) return false; // no endless zig-zags
        if (s === prev && sameRun >= 2) return false;           // and no endless repeats
        return true;
      });
    let pool = valid(true);
    let sized = pool.filter((s) => (countOf(s) === 1) === wantSingle);
    if (sized.length === 0) sized = pool;
    if (sized.length === 0) {
      pool = valid(false);
      sized = pool.filter((s) => (countOf(s) === 1) === wantSingle);
      if (sized.length === 0) sized = pool;
    }
    const open = rng.pick(sized);
    disjointRun = (prev & open) === 0 ? disjointRun + 1 : 0;
    sameRun = open === prev ? sameRun + 1 : 0;
    rows.push({ open });
    prev = open;
  }
  return rows;
}

// Speed in rows per second at distance d, t ms after go.
export function speedAt(d: number, t: number): number {
  const k = Math.min(1, Math.max(0, (d - START_D) / (FINISH_D - START_D)));
  const launch = Math.min(1, LAUNCH_FROM + ((1 - LAUNCH_FROM) * t) / LAUNCH_MS);
  return lerp(SPEED_START, SPEED_END, k) * launch;
}

export interface Race {
  d: number;                 // distance in rows
  lane: number;              // the track the cart is on (or sliding to)
  from: number;              // where the slide started, in tracks
  switchAt: number;          // game time the slide started
  queue: number[];           // taps waiting for the next step: -1 left, +1 right
  stallLeft: number;         // ms of stall remaining
  checked: number;           // barrier rows whose crash test is done
  crashes: number;
  lastCrashAt: number | null;
  lastCrashRow: number;      // index of the row last crashed into, -1 if none
  finishedAt: number | null;
}

export function startRace(): Race {
  return {
    d: START_D, lane: 1, from: 1, switchAt: -1e9, queue: [], stallLeft: 0, checked: 0, crashes: 0,
    lastCrashAt: null, lastCrashRow: -1, finishedAt: null,
  };
}

const easeOut = (k: number): number => 1 - (1 - k) * (1 - k);

// Where the cart is across the track, in tracks (0..2), at game time t.
export function cartPos(r: Race, t: number): number {
  const k = Math.min(1, Math.max(0, (t - r.switchAt) / SLIDE_MS));
  return r.from + (r.lane - r.from) * easeOut(k);
}

// A tap while the player is on the line: switch one track.
export function tap(r: Race, dir: -1 | 1): void {
  if (r.queue.length < 3) r.queue.push(dir);
}

// Barriers crossed so far (0..60).
export const rowsPassed = (r: Race): number => Math.min(ROWS, Math.max(0, Math.floor(r.d + 1e-9)));

export function hitsBarrier(row: Row, pos: number): boolean {
  return [0, 1, 2].some((l) => !isOpen(row, l) && Math.abs(pos - l) < HIT_DIST);
}

// One step of dtMs; t is game time at the end of the step.
export function stepRace(r: Race, rows: readonly Row[], dtMs: number, t: number): void {
  if (r.finishedAt !== null) return;
  for (const dir of r.queue) {
    const next = Math.min(LANES - 1, Math.max(0, r.lane + dir));
    if (next !== r.lane) {
      r.from = cartPos(r, t);
      r.lane = next;
      r.switchAt = t;
    }
  }
  r.queue.length = 0;

  if (r.stallLeft > 0) {
    r.stallLeft = Math.max(0, r.stallLeft - dtMs);
    return;
  }

  const nd = r.d + (speedAt(r.d, t) * dtMs) / 1000;
  const row = r.checked < ROWS ? rows[r.checked]! : null;
  if (row && nd >= r.checked + 1) {
    const depth = r.checked + 1;
    const index = r.checked;
    r.checked++;
    if (hitsBarrier(row, cartPos(r, t))) {
      r.d = depth - 1e-6; // stopped against the barrier
      r.stallLeft = STALL_MS;
      r.crashes++;
      r.lastCrashAt = t;
      r.lastCrashRow = index;
      return;
    }
  }
  r.d = nd;
  if (r.d >= FINISH_D) r.finishedAt = t;
}

// Time-up score for a run that did not finish: the limit plus a penalty for
// the rows left. At least one row counts as left, because the finish line has
// not been crossed, so an unfinished run always scores above the limit.
export function unfinishedScore(r: Race): number {
  return DURATION_MS + Math.max(1, ROWS - rowsPassed(r)) * PENALTY_PER_ROW_MS;
}

export const finishScore = (t: number): number => Math.round(t);
export const progressOf = (r: Race): number => (r.finishedAt !== null ? 1 : rowsPassed(r) / ROWS);
