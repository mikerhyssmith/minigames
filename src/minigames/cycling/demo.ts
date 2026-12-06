// The countdown's demonstration (T2): the rider sits in the pacer's wake, the pacer speeds up and the rider holds through
// it (SHELTERED), the pacer eases and the rider lets go, and the legs fill. It is the real act-one step (`step`) on a
// scripted pacer, simulated once and looped from the countdown clock, so what the demo shows is what the game does.

import { START_GAP, STEP_MS, createState, setHolding, step, type CyclingState, type Label, type Pacer } from './logic';

export const DEMO_MS = 6000;        // one loop: two seconds for each of the countdown's three lines
export const DEMO_SURGE_AT = 1700;  // ms: the speed-up (its puff and ! come 600 ms before)
export const DEMO_EASE_AT = 3500;   // ms: the ease
const DEMO_BASE = 12;               // m/s: the pacer's speed before the surge
const DEMO_SURGE = 1.5;             // m/s
const DEMO_HOLD_FROM = 1300;        // ms: the rider holds from just after the puff...
const DEMO_HOLD_TO = 2700;          // ...to the end of the speed-up
const DEMO_LEGS = 70;               // the rider starts a little tired so the refill shows

interface Frame { pos: number; speed: number; holding: boolean; stamina: number; sit: number; labels: Label[] }

let frames: Frame[] | null = null;
let pacer: Pacer | null = null;

function build(): void {
  const n = Math.ceil(DEMO_MS / STEP_MS) + 2;
  const speed: number[] = [DEMO_BASE];
  const pos: number[] = [START_GAP];
  let v = DEMO_BASE;
  let p = START_GAP;
  for (let i = 1; i <= n; i++) {
    const t = i * STEP_MS;
    const target = DEMO_BASE + (t >= DEMO_SURGE_AT ? DEMO_SURGE : 0) - (t >= DEMO_EASE_AT ? DEMO_SURGE : 0);
    v += Math.max(-0.5 * (1 / 60), Math.min(2 * (1 / 60), target - v));
    p += v / 60;
    speed.push(v);
    pos.push(p);
  }
  pacer = { speed, pos, surges: [{ at: DEMO_SURGE_AT, delta: DEMO_SURGE }, { at: DEMO_EASE_AT, delta: -DEMO_SURGE }], bellMs: 1e9 };
  const s = createState(1);
  s.pacer = pacer;
  s.stamina = DEMO_LEGS;
  s.speed = DEMO_BASE;
  frames = [{ pos: s.pos, speed: s.speed, holding: false, stamina: s.stamina, sit: 0, labels: [] }];
  for (let i = 1; i <= n; i++) {
    const t = i * STEP_MS;
    setHolding(s, t >= DEMO_HOLD_FROM && t < DEMO_HOLD_TO, t);
    s.everPressed = true;
    step(s);
    s.labels = s.labels.filter((l) => !l.text.startsWith('HOLDING'));
    frames.push({ pos: s.pos, speed: s.speed, holding: s.holding, stamina: s.stamina, sit: s.sit, labels: s.labels.map((l) => ({ ...l })) });
  }
}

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
  demo.sit = f.sit;
  demo.t = ms;
  demo.actTwo = false;
  demo.finished = false;
  demo.legs = false;
  demo.labels = f.labels;
  demo.zone = true;
  return { s: demo, t: ms };
}
