// The rules of Sunday Roast, with no DOM. A race up the kitchen to the roast: hold to creep, let go to
// freeze. The cook turns round now and then, on a schedule every screen works out from the seed. The first
// one there wins; whoever never gets there is placed by how far they got.
//
//   ['g', p, 0, mode]   where I am (volatile, the kit's ghosts): p 0..TRIP, mode an index into MODES
//   ['r', score]        my score, on getting there and once more at the end

import { createRng } from '../../shared/rng';

export const DURATION_MS = 30000;
export const TRIP = 2000;          // door to counter
export const SLOW = 140;           // units a second when a hold begins...
export const FAST = 270;           // ...and once it has lasted RAMP_MS: long holds pay, and tempt
export const RAMP_MS = 1300;
export const GRACE_MS = 220;       // after he has turned, before moving counts as seen
export const SEND_BACK = 500;      // what being seen costs: a quarter of the way. Less, and never letting go pays
export const SCAMPER_MS = 600;     // running back that far
export const FEAST_MS = 1200;      // at the counter, before the phone hands in

export type CookBeat = { kind: 'work' | 'tell' | 'look'; from: number; to: number };
export const MODES = ['still', 'creep', 'seen', 'done'] as const;
export type Mode = (typeof MODES)[number];

// The cook works (whistling), stops (the tell), then looks round, or now and then goes back to work after all.
export function makeShift(seed: number): CookBeat[] {
  const rng = createRng(seed);
  const out: CookBeat[] = [];
  let t = 0;
  const add = (kind: CookBeat['kind'], ms: number): void => {
    out.push({ kind, from: t, to: t + Math.round(ms) });
    t += Math.round(ms);
  };
  add('work', 1900);
  for (let n = 0; t < DURATION_MS; n++) {
    // The first tell is long; later ones come in any length, never under 380 ms.
    add('tell', n < 1 ? 900 : 380 + rng.next() * 320);
    if (n >= 2 && out.at(-3)?.kind === 'look' && rng.next() < 0.35) add('work', 500 + rng.next() * 900); // false alarm
    else {
      add('look', 800 + rng.next() * 600);
      add('work', 1100 + rng.next() * 1500);
    }
  }
  return out;
}

export function cookAt(shift: readonly CookBeat[], t: number): CookBeat {
  return shift.find((b) => t < b.to) ?? shift.at(-1)!;
}

export class Thief {
  p = 0;
  doneAt: number | null = null; // when it got there
  seen = 0;                 // times caught
  mode: Mode = 'still';
  modeAt = 0;               // when the mode began
  private from = 0;         // where a scamper began
  private held = 0;         // ms the present hold has moved for
  private until = 0;        // the end of a scamper

  readonly shift: readonly CookBeat[];

  constructor(shift: readonly CookBeat[]) {
    this.shift = shift;
  }

  private go(mode: Mode, t: number): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.modeAt = t;
  }

  step(dtMs: number, t: number, holding: boolean): void {
    if (this.doneAt !== null) return;
    const cook = cookAt(this.shift, t);
    if (this.mode === 'seen') {
      const k = Math.min(1, (t - this.modeAt) / SCAMPER_MS);
      this.p = this.from - Math.min(this.from, SEND_BACK) * k;
      // Seen once a look: you keep still, finger down or not, until he has turned away.
      if (t < this.until) return;
      this.go('still', t);
    }
    if (!holding) {
      this.held = 0;
      this.go('still', t);
      return;
    }
    if (cook.kind === 'look' && t - cook.from > GRACE_MS) {
      this.seen++;
      this.from = this.p;
      this.held = 0;
      this.until = Math.max(cook.to, t + SCAMPER_MS);
      this.go('seen', t);
      return;
    }
    this.go('creep', t);
    this.held += dtMs;
    const speed = SLOW + (FAST - SLOW) * Math.min(1, this.held / RAMP_MS);
    this.p += (speed * dtMs) / 1000;
    if (this.p < TRIP) return;
    // To the millisecond, not the step: two finishes are rarely level.
    this.doneAt = Math.max(1, Math.round(t - ((this.p - TRIP) / speed) * 1000));
    this.p = TRIP;
    this.go('done', t);
  }

  get score(): number {
    return this.doneAt ?? scoreShort(this.p);
  }
}

// Not there: after everyone who is, the nearest first.
export function scoreShort(p: number): number {
  return DURATION_MS + Math.ceil(TRIP - Math.max(0, Math.min(TRIP, p)));
}
export const there = (score: number): boolean => score <= DURATION_MS;
export const SCORE_RANGE = [7000, DURATION_MS + TRIP]; // flat out, never stopping, is over 7 s
