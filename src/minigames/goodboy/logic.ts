// The rules of Good Boy, with no DOM. Treats are thrown at your animal from the left, the right or above:
// swipe towards one and it leaps and catches it. A cucumber is left alone. The throws come from the seed, so
// every phone and the TV show the same one at the same moment.
//
//   ['r', throw, dir, total]   what became of a throw (dir: an index into DIRS, -1: a cucumber let past) and my score after it

import { createRng } from '../../shared/rng';

export const DURATION_MS = 40000;
export const FIRST_AT = 600;
export const SLOW_GAP = 2000;      // between throws at the start...
export const FAST_GAP = 950;       // ...and at the end
export const SLOW_FLY = 1100;      // from the edge to beside or above the animal
export const FAST_FLY = 750;
export const AFTER_MS = 350;       // ...and on to the floor (or past): still in reach until then
export const REACH_MS = 220;       // nobody reacts faster than this: a swipe sooner is meant for the throw before
export const PAIR_MS = 500;        // between the two treats of a pair
export const LEAP_MS = 140;
export const TOP = 100;
export const LEAST = 40;
export const QUICK_MS = 400;       // full marks this long after a throw appears...
export const SLOW_MS = 900;        // ...down to LEAST by here
export const HELD = 40;            // for letting a cucumber past
export const FOOLED = 150;         // what biting one costs
export const STUN_MS = 550;        // ...and no leaping for this long

export const DIRS = ['left', 'right', 'up'] as const;
export type Dir = (typeof DIRS)[number];
export interface Throw { index: number; at: number; fly: number; end: number; dir: Dir; treat: boolean }
export type Kind = 'catch' | 'bite' | 'wrong' | 'held';
export interface Result { th: Throw; kind: Kind; dir: Dir | null; t: number; meet: number; points: number }

const lerp = (a: number, b: number, k: number): number => Math.round(a + (b - a) * k);

export function makeThrows(seed: number): Throw[] {
  const rng = createRng(seed);
  const throws: Throw[] = [];
  let at = FIRST_AT;
  let cucumber = 3; // the next one: two to five throws apart, so that no round is short of them
  let pairs = 0;
  // Left, right, above to start with; the fourth is the first cucumber.
  for (let n = 0; ; n++) {
    const k = Math.min(1, at / (DURATION_MS - 8000));
    const fly = lerp(SLOW_FLY, FAST_FLY, k);
    const treat = n !== cucumber;
    if (!treat) cucumber = Math.max(6, n + 2 + rng.int(4));
    // A cucumber has the air to itself.
    if (!treat && throws.length > 0) at = Math.max(at, throws.at(-1)!.end);
    if (at + fly + AFTER_MS > DURATION_MS - 100) return throws;
    // Never the same side three times running.
    const last = throws.slice(-2).map((c) => c.dir);
    const open = DIRS.filter((d) => !(last.length === 2 && last.every((l) => l === d)));
    const dir: Dir = n < 3 ? DIRS[n]! : rng.pick(open);
    const push = (when: number, d: Dir, good: boolean): void => {
      throws.push({ index: throws.length, at: when, fly, end: when + fly + AFTER_MS, dir: d, treat: good });
    };
    push(at, dir, treat);
    // Later on, some come in pairs: one and then another from somewhere else.
    let from = at;
    if (treat && n >= 10 && (rng.next() < 0.25 || (pairs === 0 && n >= 16)) && at + PAIR_MS + fly + AFTER_MS <= DURATION_MS - 100) {
      from = at + PAIR_MS;
      push(from, rng.pick(DIRS.filter((d) => d !== dir)), true);
      pairs++;
    }
    let gap = lerp(SLOW_GAP, FAST_GAP, k);
    // ...and the beat is not to be trusted.
    if (n >= 9) gap = Math.max(FAST_GAP, Math.round(gap * rng.pick([0.8, 1, 1, 1.35])));
    at = treat ? from + gap : Math.max(from + gap, throws.at(-1)!.end + 100);
  }
}

// The throws that are in the air at t.
export function airborne(throws: readonly Throw[], t: number): Throw[] {
  return throws.filter((c) => t >= c.at && t < c.end);
}

export function judge(th: Throw, dir: Dir): Kind {
  return th.dir !== dir ? 'wrong' : th.treat ? 'catch' : 'bite';
}

export function worth(th: Throw, t: number): number {
  const k = (t - th.at - QUICK_MS) / (SLOW_MS - QUICK_MS);
  return Math.round(TOP - (TOP - LEAST) * Math.min(1, Math.max(0, k)));
}

// When the leaping animal and the thing meet: not while it is still at the very edge, and never after it is down.
export function meetAt(th: Throw, t: number): number {
  const near = th.at + th.fly * 0.65;
  return Math.min(th.end, Math.max(t + LEAP_MS, near));
}

export class Pupil {
  total = 0;
  stunned = 0; // no leaping until then
  readonly results = new Map<number, Result>();
  readonly throws: readonly Throw[];
  private settled = 0; // every throw before this one is over and counted
  constructor(throws: readonly Throw[]) {
    this.throws = throws;
  }

  // A swipe at game time t. null: there was nothing in reach (or the animal is still spitting).
  swipe(dir: Dir, t: number): Result | null {
    if (t < this.stunned) return null;
    // A cucumber stays in reach until it has been bitten; a treat takes one go.
    const live = this.throws.filter((c) => {
      const r = this.results.get(c.index);
      return t >= c.at + REACH_MS && t < c.end && (!r || (!c.treat && r.kind === 'wrong'));
    });
    const th = live.find((c) => c.dir === dir) ?? live[0];
    if (!th) return null;
    const kind = judge(th, dir);
    const points = kind === 'catch' ? worth(th, t) : kind === 'bite' ? -Math.min(this.total, FOOLED) : 0;
    this.total += points;
    if (kind === 'bite') this.stunned = t + STUN_MS;
    const result: Result = { th, kind, dir, t, meet: meetAt(th, t), points };
    this.results.set(th.index, result);
    return result;
  }

  // The cucumbers that have gone by untouched since the last call: they are paid for.
  tick(t: number): Result[] {
    const held: Result[] = [];
    for (; this.settled < this.throws.length && this.throws[this.settled]!.end <= t; this.settled++) {
      const th = this.throws[this.settled]!;
      if (th.treat || this.results.has(th.index)) continue;
      this.total += HELD;
      const result: Result = { th, kind: 'held', dir: null, t: th.end, meet: th.end, points: HELD };
      this.results.set(th.index, result);
      held.push(result);
    }
    return held;
  }

  // After a reload: everything over by t has been counted already.
  skip(t: number): void {
    while (this.settled < this.throws.length && this.throws[this.settled]!.end <= t) this.settled++;
  }
}

// The way a finger has gone since it came down, once it has gone far enough to mean it (logical units).
export const SWIPE = 26;
export function dirOf(dx: number, dy: number): Dir | null {
  if (Math.hypot(dx, dy) < SWIPE) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : null;
}

export const MAX_SCORE = 3800;
