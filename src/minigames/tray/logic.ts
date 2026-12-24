// Full Tray: the rules and the pile's shape, with no DOM, so the phone, the TV, the bots and the tests all run
// this one. Positions are art px on the phone's 180 x 320 picture; time is ms since go.

import { createRng } from '../../shared/rng';

export const DURATION_MS = 35000;
export const STEP_MS = 1000 / 60;
export const MAX_SCORE = 60;

export const MID = 90;
export const MIN_X = 30;          // how far the tray can slide
export const MAX_X = 150;
export const TRAY_Y = 234;        // the tray's top: the first plate stands on it
export const PITCH = 5;           // one plate
export const PLATE_W = 30;
export const FLOOR_Y = 303;

export const START = 2;           // plates on the tray at go
const FIRST_LAND = 800;
export const EVERY_MS = 900;
export const DROP_MS = 550;       // a new plate is seen falling this long
const LAST_LAND = DURATION_MS - 300;
export const PLATE_COUNT = Math.floor((LAST_LAND - FIRST_LAND) / EVERY_MS) + 1;

export const SPILL = 3;           // plates lost at the limit
export const WARN = 0.62;         // of the limit: the pile rattles
export const SETTLE_MS = 450;     // the rest standing up again
const FOLLOW = 16;                // the waiter closes on the finger this fast
const TOP_SPEED = 200;            // px a second, however wild the swipe
const LEAD = 26;                  // and the finger is never further ahead than this
const PER_PX = 1 / 52;            // lean taken out by sliding the tray one px under it
const DAMP = 1.4;
const BACK = 24;                  // further than this from the middle, a plate's nudge calls the waiter back

export interface Plate { colour: number; food: number }   // food 0: a bare plate
export const PLATE_COLOURS = 6;
export const FOODS = 4;           // 0 none, then burger, salad, cake

export interface Drop extends Plate { land: number; kick: number }

export function makeDrops(seed: number): Drop[] {
  const rng = createRng(seed);
  let last = -1;
  return Array.from({ length: START + PLATE_COUNT }, (_, i) => {
    let colour = rng.int(PLATE_COLOURS - 1);
    if (colour >= last && last >= 0) colour++;       // never two alike in a row
    last = colour;
    const food = rng.next() < 0.5 ? 1 + rng.int(FOODS - 1) : 0;
    const late = Math.min(1, i / 30);
    const kick = i < START ? 0 : (rng.next() < 0.5 ? -1 : 1) * (0.2 + 1.4 * late) * (0.6 + 0.8 * rng.next());
    return { colour, food, kick, land: i < START ? 0 : FIRST_LAND + (i - START) * EVERY_MS };
  });
}

// How hard the pile pulls away from upright. Below nothing it rights itself: the first ten seconds.
export function gravity(plates: number, t: number): number {
  return -0.5 + 0.09 * plates + 0.1 * Math.max(0, t / 1000 - 9);
}

// How far plate i of n (0 at the bottom) stands to the side of the tray's middle: a curve, more the higher up.
// At a lean of 1 (the limit) the pile is visibly about to go.
export function offset(i: number, n: number, lean: number): number {
  const reach = Math.min(44, 12 + 1.1 * n);
  return lean * reach * Math.pow((i + 1) / Math.max(1, n), 1.6);
}

// Plate i's middle and underside.
export function plateAt(i: number, n: number, x: number, lean: number): { x: number; y: number } {
  return { x: x + offset(i, n, lean), y: TRAY_Y - i * PITCH };
}

export interface Fall extends Plate { t: number; x: number; y: number; vx: number; vy: number }
const G = 520;

export const landedAt = (f: Fall): number => f.t + (1000 * (-f.vy + Math.sqrt(f.vy * f.vy + 2 * G * Math.max(0, FLOOR_Y - f.y)))) / G;

// Where a plate that left the pile is: falling, then lying in bits where it hit the floor.
export function fallAt(f: Fall, t: number): { x: number; y: number; broken: number } {
  const hit = landedAt(f);
  const s = (Math.min(t, hit) - f.t) / 1000;
  return { x: f.x + f.vx * s, y: t >= hit ? FLOOR_Y : f.y + f.vy * s + (G * s * s) / 2, broken: Math.max(0, t - hit) };
}

// The top of the pile leaving it towards `side`, from where each plate stood.
export function spill(pile: readonly Plate[], x: number, side: -1 | 1, t: number): Fall[] {
  const n = pile.length;
  const from = n - Math.min(SPILL, n);
  return pile.slice(from).map((p, k) => {
    const at = plateAt(from + k, n, x, side);
    return { colour: p.colour, food: p.food, t, x: at.x, y: at.y, vx: side * (22 + 14 * k), vy: -30 - 18 * k };
  });
}

// Which plates are on a tray by time t, given what each smash before then left: how the TV (and a reloaded
// phone) knows the colours without being told them.
export function pileAt(drops: readonly Drop[], smashes: readonly { t: number; left: number }[], t: number): Plate[] {
  const pile: Plate[] = [];
  let next = 0;
  const land = (until: number): void => {
    while (drops[next] && drops[next]!.land <= until) pile.push(drops[next++]!);
  };
  for (const s of smashes) {
    land(Math.min(s.t, t));
    if (s.t <= t) pile.length = Math.min(pile.length, s.left);
  }
  land(t);
  return pile;
}

export interface Smash { t: number; side: -1 | 1; falls: Fall[] }

export class Tray {
  t = 0;
  x = MID;
  lean = 0;               // -1 and 1 are the limits
  private target = MID;
  private speed = 0;
  private swing = 0;      // how fast the lean is changing
  private settled = 0;    // until then the pile is standing back up
  private next = START;   // the next drop to land
  readonly pile: Plate[];
  readonly drops: readonly Drop[];
  lost = 0;

  constructor(seed: number) {
    this.drops = makeDrops(seed);
    this.pile = this.drops.slice(0, START);
  }

  get plates(): number { return this.pile.length; }
  get warning(): boolean { return this.plates > 0 && this.t >= this.settled && Math.abs(this.lean) > WARN; }

  // The finger moved dx art px.
  drag(dx: number): void {
    const t = this.target + dx;
    this.target = Math.max(MIN_X, this.x - LEAD, Math.min(MAX_X, this.x + LEAD, t));
  }

  // The plate on its way down: its drop and how far through the fall it is, 0..1.
  falling(): { drop: Drop; k: number } | null {
    const drop = this.drops[this.next];
    return drop && this.t > drop.land - DROP_MS ? { drop, k: 1 - (drop.land - this.t) / DROP_MS } : null;
  }

  // A reloaded phone: what it had at time t.
  resume(t: number, pile: readonly Plate[], lost: number): void {
    this.t = t;
    while (this.drops[this.next] && this.drops[this.next]!.land <= t) this.next++;
    this.pile.splice(0, this.pile.length, ...pile);
    this.lost = lost;
  }

  // One 1/60 s step. Returns what fell off, if anything did.
  step(): Smash | null {
    const dt = STEP_MS / 1000;
    this.t += STEP_MS;
    const want = Math.max(-TOP_SPEED, Math.min(TOP_SPEED, (this.target - this.x) * FOLLOW));
    this.speed += (want - this.speed) * 0.4;
    const was = this.x;
    this.x = Math.max(MIN_X, Math.min(MAX_X, this.x + this.speed * dt));

    const settling = this.t < this.settled;
    if (!this.plates) {
      this.lean = 0;
      this.swing = 0;
    } else if (settling) {
      this.swing += (-90 * this.lean - 19 * this.swing) * dt;
    } else {
      this.swing += (gravity(this.plates, this.t) * this.lean - DAMP * this.swing) * dt;
    }
    // Sliding the tray under the lean takes it out, there and then.
    if (this.plates) this.lean += this.swing * dt - PER_PX * (this.x - was);

    const drop = this.drops[this.next];
    if (drop && this.t >= drop.land) {
      this.next++;
      this.pile.push(drop);
      // Its nudge is the seed's, unless the tray is far to one side: then it leans the way back.
      const off = this.x - MID;
      if (this.t >= this.settled) this.swing += Math.abs(off) > BACK ? -Math.sign(off) * Math.abs(drop.kick) : drop.kick;
    }

    if (Math.abs(this.lean) < 1 || this.t < this.settled || !this.plates) return null;
    const side = this.lean > 0 ? 1 : -1;
    const falls = spill(this.pile, this.x, side, this.t);
    this.pile.length -= falls.length;
    this.lost += falls.length;
    this.lean = side * 0.5;
    this.swing = 0;
    this.settled = this.t + SETTLE_MS;
    return { t: this.t, side, falls };
  }
}

// A scripted pair of hands, for the bots and the tests: it sees the pile `delay` ms late and slides the tray
// towards the lean, never quite steadily.
export class Hands {
  private seen: number[] = [];
  private wobble = 0;
  private readonly tray: Tray;
  private readonly delay: number;
  private readonly gain: number;    // px a second for each limit's worth of lean
  private readonly noise: number;
  private readonly random: () => number;

  constructor(tray: Tray, delay: number, gain: number, noise: number, random: () => number) {
    this.tray = tray;
    this.delay = delay;
    this.gain = gain;
    this.noise = noise;
    this.random = random;
  }

  // Call once before each step of the tray.
  step(): void {
    const dt = STEP_MS / 1000;
    this.seen.push(this.tray.lean);
    if (this.seen.length <= Math.round(this.delay / STEP_MS)) return;
    const lean = this.seen.shift()!;
    this.wobble += (this.random() - 0.5) * this.noise * Math.sqrt(dt) - this.wobble * 2 * dt;
    // A lean too small to notice is left alone.
    this.tray.drag(((Math.abs(lean) > 0.08 ? this.gain * lean : 0) + this.wobble) * dt);
  }
}
