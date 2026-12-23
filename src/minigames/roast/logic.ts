// The rules of Sunday Roast, with no DOM. Hold to creep up the kitchen, let go to freeze: the cook turns
// round now and then, on a schedule every screen works out from the seed. Reach the counter, take a bite,
// and you are back at the door for the next one.
//
//   ['g', p, 0, mode]   where I am (volatile, the kit's ghosts): p 0..1000, mode an index into MODES
//   ['r', score]        my score, after every bite and once more at the end

import { createRng } from '../../shared/rng';

export const DURATION_MS = 40000;
export const TRIP = 1000;          // door to counter
export const SLOW = 140;           // units a second when a hold begins...
export const FAST = 270;           // ...and once it has lasted RAMP_MS: long holds pay, and tempt
export const RAMP_MS = 1300;
export const GRACE_MS = 220;       // after he has turned, before moving counts as seen
export const SEND_BACK = 1000;      // what being seen costs: the whole trip (bites are safe). Less, and never letting go paid
export const SCAMPER_MS = 600;     // running back to the door
export const DASH_MS = 700;        // back to the door with a bite; nobody is caught on the way

export type CookBeat = { kind: 'work' | 'tell' | 'look'; from: number; to: number };
export const MODES = ['still', 'creep', 'seen', 'dash'] as const;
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
  add('work', 2400);
  for (let n = 0; t < DURATION_MS; n++) {
    const late = Math.min(1, t / DURATION_MS);
    // The first tells are long; later ones come in any length, never under 380 ms.
    add('tell', n < 2 ? 900 : 380 + rng.next() * (600 - 200 * late));
    if (n >= 3 && out.at(-3)?.kind === 'look' && rng.next() < 0.3) add('work', 600 + rng.next() * 900); // false alarm
    else {
      add('look', 900 + rng.next() * 700);
      add('work', 1500 + rng.next() * (2000 - 800 * late));
    }
  }
  return out;
}

export function cookAt(shift: readonly CookBeat[], t: number): CookBeat {
  return shift.find((b) => t < b.to) ?? shift.at(-1)!;
}

export class Thief {
  p = 0;
  bites = 0;
  seen = 0;                 // times caught
  mode: Mode = 'still';
  modeAt = 0;               // when the mode began
  private from = 0;         // where a scamper or dash began
  private held = 0;         // ms the present hold has moved for
  private until = 0;        // the end of a scamper or dash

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
    if (this.mode === 'dash') {
      this.p = this.from * Math.max(0, 1 - (t - this.modeAt) / DASH_MS);
      if (t < this.until) return;
      this.p = 0;
      this.go('still', t);
    }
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
    this.p += ((SLOW + (FAST - SLOW) * Math.min(1, this.held / RAMP_MS)) * dtMs) / 1000;
    if (this.p >= TRIP) {
      this.p = TRIP;
      this.bites++;
      this.from = TRIP;
      this.held = 0;
      this.until = t + DASH_MS;
      this.go('dash', t);
    }
  }

  // A bite is worth more than any distance; the distance breaks ties. A dash home is worth nothing yet.
  get score(): number {
    return scoreOf(this.bites, this.mode === 'dash' ? 0 : this.p);
  }
}

export function scoreOf(bites: number, p: number): number {
  return bites * TRIP + Math.max(0, Math.min(TRIP - 1, Math.floor(p)));
}
export const MAX_SCORE = 8999; // eight bites need every millisecond of the round
