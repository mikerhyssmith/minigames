// The rules of Good Boy, with no DOM. A hand moves a treat: down (lie down), up (beg) or sideways (roll
// over). Swipe the way it went, the quicker the better. If the hand holds a cucumber, do nothing. The cues
// come from the seed, so every phone and the TV show the same one at the same moment.
//
//   ['r', cue, act, total]   my one answer to a cue (act: an index into ACTS) and my score after it

import { createRng } from '../../shared/rng';

export const DURATION_MS = 40000;
export const FIRST_AT = 700;
export const SLOW_GAP = 2000;      // between cues at the start...
export const FAST_GAP = 950;       // ...and at the end
export const LURE_MS = 160;        // the hand's move
export const AWAY_MS = 130;        // the hand goes back to the middle before the next cue
export const LATE_MS = 130;        // nobody reacts faster than this: a swipe this soon answers the cue before
export const TOP = 100;
export const LEAST = 40;
export const FOOLED = 60;          // what a cucumber costs

export const ACTS = ['down', 'up', 'roll'] as const;
export type Act = (typeof ACTS)[number];
export interface Cue { index: number; at: number; end: number; act: Act; treat: boolean; side: 1 | -1 }
export type Verdict = 'good' | 'wrong' | 'fooled';
export interface Answer { cue: Cue; act: Act; verdict: Verdict; points: number }

export function makeCues(seed: number): Cue[] {
  const rng = createRng(seed);
  const cues: Cue[] = [];
  let at = FIRST_AT;
  for (let index = 0; ; index++) {
    const gap = Math.round(SLOW_GAP + (FAST_GAP - SLOW_GAP) * Math.min(1, at / (DURATION_MS - 6000)));
    if (at + gap > DURATION_MS) return cues;
    // Down and up first, one of each; rolling over comes in sixth. Never the same thing three times running.
    const last = cues.slice(-2).map((c) => c.act);
    const open = ACTS.filter((a) => (index > 4 || a !== 'roll') && !(last.length === 2 && last.every((l) => l === a)));
    const act: Act = index === 0 ? 'down' : index === 1 ? 'up' : index === 5 ? 'roll' : rng.pick(open);
    // The fourth cue is the first cucumber. Never two running.
    const treat = index === 3 ? false : index < 6 || !cues.at(-1)!.treat || rng.next() >= 0.34;
    cues.push({ index, at, end: at + gap, act, treat, side: rng.next() < 0.5 ? 1 : -1 });
    at += gap;
  }
}

export function cueAt(cues: readonly Cue[], t: number): Cue | null {
  return cues.find((c) => t >= c.at && t < c.end) ?? null;
}

export class Pupil {
  total = 0;
  readonly answers = new Map<number, Answer>();
  readonly cues: readonly Cue[];
  constructor(cues: readonly Cue[]) {
    this.cues = cues;
  }

  // A swipe at game time t. null: there was nothing to answer (or it has been answered).
  swipe(act: Act, t: number): Answer | null {
    let cue = cueAt(this.cues, t);
    if (cue && t - cue.at < LATE_MS) cue = cue.index > 0 ? this.cues[cue.index - 1]! : null;
    if (!cue || this.answers.has(cue.index)) return null;
    const verdict = judge(cue, act);
    const points = verdict === 'good' ? worth(cue, t) : verdict === 'fooled' ? -Math.min(this.total, FOOLED) : 0;
    this.total += points;
    const answer = { cue, act, verdict, points };
    this.answers.set(cue.index, answer);
    return answer;
  }
}

export function judge(cue: Cue, act: Act): Verdict {
  return !cue.treat ? 'fooled' : cue.act === act ? 'good' : 'wrong';
}

// Full marks up to 350 ms, then down to LEAST by the end of the cue.
export function worth(cue: Cue, t: number): number {
  const k = (t - cue.at - 350) / (cue.end - cue.at - 350);
  return Math.round(TOP - (TOP - LEAST) * Math.min(1, Math.max(0, k)));
}

// The way a finger has gone since it came down, once it has gone far enough to mean it (logical units).
export const SWIPE = 26;
export function actOf(dx: number, dy: number): Act | null {
  if (Math.hypot(dx, dy) < SWIPE) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'roll' : dy > 0 ? 'down' : 'up';
}

export const MAX_SCORE = 3000; // about 28 cues at the most, a fifth of them cucumbers
