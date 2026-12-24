// The rules of Chop Chop, with no DOM. Vegetables slide to a knife at one speed, with dotted lines across
// them on the beats of the TV's tune; a tap chops. The lines come from the seed. A vegetable is measured
// in the time each part of it reaches the blade, so a chop at time t cuts it at t: what is scored and what
// is drawn are the same number.
//
//   ['c', ms]     a chop, at the time of the press
//   ['s', score]  the score handed in

import { createRng } from '../../shared/rng';

export const DURATION_MS = 40000;
export const BEAT = 60000 / 148;  // the tune the TV plays for this game (stage/tunes.ts, 'dash')...
export const OFFSET = 60;         // ...which starts about this long after go
export const HALF = BEAT / 2;
export const BAR = BEAT * 4;
export const FULL_MS = 25;        // full marks this close to the line...
export const OUT_MS = 140;        // ...down to nothing here: a chop further off than this is at nothing
export const PERFECT_MS = 45;     // the word for it
export const STRAY = 0.75;        // lines' worth a chop with no line costs
export const HEAD_MS = 150;       // vegetable before its first line...
export const TAIL_MS = 150;       // ...and after its last
export const MAX_SCORE = 1000;

export const KINDS = ['carrot', 'cucumber', 'leek', 'aubergine', 'chilli', 'courgette'] as const;
export type VegKind = (typeof KINDS)[number];
export interface Veg { kind: VegKind; lead: number; tail: number } // lead: the end that gets there first
export interface Menu { lines: number[]; vegs: Veg[] }

// A bar is eight half beats, x for a line. Every one ends on a rest, so no run is longer than three.
const SLOW = ['x...x...'];
const BEATS = ['x.x.x.x.', 'x.x...x.', 'x...x.x.', 'x.x.x...'];
const PAIRS = ['x.xx..x.', 'xx..x.x.', 'x.x.xx..', 'xx..xx..', 'x.xx.xx.'];
const THREES = ['x.xxx.x.', 'xxx.x.x.', 'x.x.xxx.', 'xx.xxx..', 'xxx...x.'];
const FULLER = ['xxx.xxx.', 'x.xxx.x.', 'xxx.xx..', 'xx.xxx..'];
// Bar 0 is left empty: the first line is in sight for 1.6 s before it arrives.
const PLAN: readonly (readonly string[])[] = [
  SLOW, SLOW, BEATS, BEATS, BEATS, BEATS, PAIRS, PAIRS, PAIRS, PAIRS, PAIRS,
  THREES, THREES, THREES, THREES, THREES, THREES, THREES, FULLER, FULLER, FULLER, FULLER, ['xxx.xxx.'],
];

export function makeMenu(seed: number): Menu {
  const rng = createRng(seed);
  const lines: number[] = [];
  const vegs: Veg[] = [];
  let kind = rng.int(KINDS.length);
  let pattern = '';
  let joined = false;
  for (let bar = 0; bar < PLAN.length; bar++) {
    const open = PLAN[bar]!.filter((p) => p !== pattern);
    pattern = open.length ? rng.pick(open) : PLAN[bar]![0]!;
    const from = lines.length;
    for (let i = 0; i < pattern.length; i++) if (pattern[i] === 'x') lines.push(Math.round(OFFSET + (bar + 1) * BAR + i * HALF));
    if (joined) vegs.at(-1)!.tail = lines.at(-1)! + TAIL_MS;
    else {
      kind = (kind + 1 + rng.int(KINDS.length - 1)) % KINDS.length;
      vegs.push({ kind: KINDS[kind]!, lead: lines[from]! - HEAD_MS, tail: lines.at(-1)! + TAIL_MS });
    }
    // Some take two bars.
    joined = !joined && bar >= 2 && bar < PLAN.length - 2 && rng.next() < 0.25;
  }
  return { lines, vegs };
}

export function worth(off: number): number {
  return Math.min(1, Math.max(0, (OUT_MS - Math.abs(off)) / (OUT_MS - FULL_MS)));
}

export interface Chop { t: number; kind: 'perfect' | 'ok' | 'stray'; line: number }

export class Board {
  readonly chops: Chop[] = [];
  readonly hit = new Set<number>(); // lines cut
  private points = 0;
  private strays = 0;
  readonly lines: readonly number[];
  constructor(lines: readonly number[]) {
    this.lines = lines;
  }

  // The nearest line not yet cut, if one is near enough.
  chop(t: number): Chop {
    let line = -1;
    let off = OUT_MS;
    this.lines.forEach((at, i) => {
      if (!this.hit.has(i) && Math.abs(t - at) < off) {
        line = i;
        off = Math.abs(t - at);
      }
    });
    if (line < 0) this.strays++;
    else {
      this.hit.add(line);
      this.points += worth(off);
    }
    const chop: Chop = { t, kind: line < 0 ? 'stray' : off <= PERFECT_MS ? 'perfect' : 'ok', line };
    this.chops.push(chop);
    return chop;
  }

  score(): number {
    return Math.max(0, Math.round((MAX_SCORE * (this.points - STRAY * this.strays)) / this.lines.length));
  }
}

// The slices a vegetable is in: cut wherever a chop fell on it, so a late one leaves a fat slice and a
// thin one, and a missed line leaves two in one.
export function pieces(veg: Veg, chops: readonly Chop[]): [number, number][] {
  const cuts = chops.map((c) => c.t).filter((t) => t > veg.lead + 16 && t < veg.tail - 16).sort((a, b) => a - b);
  const out: [number, number][] = [];
  let from = veg.lead;
  for (const t of cuts) {
    if (t - from < 16) continue;
    out.push([from, t]);
    from = t;
  }
  out.push([from, veg.tail]);
  return out;
}
