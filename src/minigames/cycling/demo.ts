// The countdown's demonstration (T2): a rider sits in the green, the pacer surges, the rider holds through it and stays.
// It is the real rider model (`ride`, with the tow) on a scripted pacer, simulated once and looped from the countdown
// clock, so what the demo shows is what the game does.

import {
  START_GAP, STEP_MS, createState, ride, TOW_RISE, ZONE_FAR, type Core, type CyclingState, type Pacer,
} from './logic';

export const DEMO_MS = 4000;       // one loop of the demonstration
export const DEMO_SURGE_AT = 2600; // ms: the surge (its puff and ! come 600 ms before)
const DEMO_BASE = 12;              // m/s: the pacer's speed before the surge
const DEMO_SURGE = 1.5;            // m/s: the surge
const DEMO_HOLD_FROM = 2300;       // ms: the rider holds from just after the puff...
const DEMO_HOLD_MS = 1100;         // ...for about a second
const BAND_HI = 3.4;               // then keeps the gap inside the green: holds past this, lets go inside the lower
const BAND_LO = 1.8;

interface Frame { pos: number; speed: number; holding: boolean; stamina: number; pacerPos: number }

let frames: Frame[] | null = null;
let pacer: Pacer | null = null;

function build(): void {
  const n = Math.ceil(DEMO_MS / STEP_MS) + 2;
  const speed: number[] = [DEMO_BASE];
  const tow: number[] = [DEMO_BASE];
  const pos: number[] = [START_GAP + 6];
  let v = DEMO_BASE;
  let p = START_GAP + 6;
  let towOff = 0;
  for (let i = 1; i <= n; i++) {
    const t = i * STEP_MS;
    const target = DEMO_BASE + (t >= DEMO_SURGE_AT ? DEMO_SURGE : 0);
    v += Math.max(-0.5 * (1 / 60), Math.min(2 * (1 / 60), target - v));
    p += v / 60;
    towOff = Math.min(v - DEMO_BASE, towOff + TOW_RISE / 60);
    speed.push(v);
    tow.push(DEMO_BASE + towOff);
    pos.push(p);
  }
  pacer = { speed, tow, pos, surges: [{ at: DEMO_SURGE_AT, delta: DEMO_SURGE }], bellMs: 1e9 };
  // the rider
  const c: Core = { pos: START_GAP + 6 - START_GAP, speed: DEMO_BASE, stamina: 100, touchedMs: 0, legs: false, power: 0, touches: 1, contactMs: 0 };
  frames = [{ pos: c.pos, speed: c.speed, holding: false, stamina: 100, pacerPos: pos[0]! }];
  let band = false;
  for (let i = 1; i <= n; i++) {
    const t = i * STEP_MS;
    const gap = pos[i - 1]! - c.pos;
    if (gap > BAND_HI) band = true;
    else if (gap < BAND_LO) band = false;
    const hold = (t >= DEMO_HOLD_FROM && t < DEMO_HOLD_FROM + DEMO_HOLD_MS) || (t >= DEMO_HOLD_FROM + DEMO_HOLD_MS && band);
    ride(c, hold, { act2: false, pacerPos: pos[i]!, pacerSpeed: speed[i]!, towSpeed: tow[i]!, grace: true });
    frames.push({ pos: c.pos, speed: c.speed, holding: hold, stamina: c.stamina, pacerPos: pos[i]! });
  }
}

export const demoGap = (readyMs: number): number => {
  if (frames === null) build();
  const i = Math.min(frames!.length - 1, Math.floor((readyMs % DEMO_MS) / STEP_MS));
  return frames![i]!.pacerPos - frames![i]!.pos;
};

// The demonstration's rider at `readyMs` of the countdown, as a state the phone can draw (one object, rewritten each call).
const demo: CyclingState = createState(1);
export function demoState(readyMs: number): { s: CyclingState; t: number } {
  if (frames === null) build();
  const ms = readyMs % DEMO_MS;
  const i = Math.min(frames!.length - 1, Math.floor(ms / STEP_MS));
  const f = frames![i]!;
  demo.pacer = pacer!;
  demo.pos = f.pos;
  demo.speed = f.speed;
  demo.holding = f.holding;
  demo.stamina = f.stamina;
  demo.t = ms;
  demo.actTwo = false;
  demo.finished = false;
  demo.legs = false;
  demo.touchedMs = 0;
  demo.labels = [];
  demo.zone = f.pacerPos - f.pos >= 0.5 && f.pacerPos - f.pos <= ZONE_FAR;
  return { s: demo, t: ms };
}
