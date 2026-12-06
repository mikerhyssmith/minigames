// Keirin rules: pure, seeded, no DOM and no kit. Metres and m/s, fixed 1/60 s steps from game time, so every
// phone and the stage see the same pacer and the same bell, and a rider who holds and eases at the same moments
// gets the same time on every phone.
//
// Two acts. Act one: the pacer (a derny) leads for two laps, riders draft it and the throttle is a balance
// between the zone behind its wheel and the stamina bar. Act two starts at the bell, when the pacer completes its
// second lap and pulls off: the last lap is yours, and holding drains the legs. Nothing here reads another player's
// message: rivals are pictures (see the result helpers at the end, which only the drawing and the stage use).

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the track and the schedule
export const LAP_M = 160;
export const LAPS = 3;
export const RACE_M = LAP_M * LAPS;      // 480: the finish line, for the front wheel
export const BELL_M = LAP_M * (LAPS - 1); // the bell rings when the pacer's back wheel completes this
export const DURATION_MS = 44000;         // meta.durationMs (test/minigames/cycling.test.ts checks)
export const LIMIT_MS = DURATION_MS;       // the race clock stops with the round: a rider short of the line gets the did-not-finish score, handed in by the kit
export const PAR_MS = 38700;              // meta.par: the solo yardstick (the test checks they agree)
export const STEP_MS = 1000 / 60;         // the kit's fixed step (the test checks)
const DT = 1 / 60;

// ---------------------------------------------------------------- the rider
export const ACCEL = 10;          // holding, m/s^2 at a standstill: the power falls with speed, ACCEL * (1 - v / V_MAX)
export const V_MAX = 25;           // m/s the power curve runs out at (a full hold settles near 17, the clamp is V_CLAMP)
export const V_CLAMP = 19;
export const DRAG = 0.145;         // 1/s: easing off slows you by DRAG * v, always
export const DRAG_DRAFT = 0.112;   // ...and by this in the zone behind the pacer: the slipstream
export const ZONE_NEAR = 0.5;      // the slipstream zone: front wheel this far to this far behind the pacer's back wheel
export const ZONE_FAR = 5;          // fix 3: 2.5 m before; chasers overran the short zone into the wheel
export const ACT2_FLOOR = 10;      // act two: nobody rolls slower than this, holding or easing (fix 9: one floor for every rider, was 11)
export const GO_AT_M = 110;        // the bell flag turns at this distance to go at the latest
export const GRACE_MS = 2000;      // nothing costs anything in the first two seconds (T3)
export const START_GAP = 3;        // the rider starts this far behind the pacer
export const STAMINA_MAX = 100;
export const GAIN_EASE = 4;        // act two: easing refills this much a second (fix 6)
// Fix 8: in act one the rider rides in the pacer's wake at the pacer's speed and only the legs change. Legs per second
// or per surge, tuned to the targets.
export const SURGE_MISS_FROM = 25; // fix 9: the second speed-up missed in full costs this many legs, rising evenly to...
export const SURGE_MISS_TO = 45;   // ...this on the last one before the bell; the first speed-up of the race is a free lesson when missed
export const SURGE_LATE_MS = 200;  // a hold that starts by this long after the surge begins covers it in full
export const EASE_DRAIN = 12;      // holding through PACER EASES (TOO CLOSE): legs per second
export const HOLD_DRAIN = 10;      // holding at any other time in act one: legs per second
export const REFILL = 1;           // easing in act one refills this much a second, capped at 100
export const EASE_WINDOW_MS = 1500; // an ease lasts this long from the tell's end
export const SIT_M = 1.5;          // cosmetic: the rider sits back this far in the wind and is pulled forward again
export const DRAIN_SPRINT = 12.5;   // holding in act two
export const LEGS_POWER = 0.4;     // holding on an empty bar gives this share of the acceleration...
export const TIRED_V = 10;         // ...and a rider on empty bleeds speed down to this, the same floor (fix 9)
export const FADE = 25;            // m/s^2 of that bleeding
export const BLOW_FROM = 30;       // fix 11: only a hold that began with at least this many legs, and ran dry, blows up
export const BLOWN_V = 6;          // ...and rolls at this (m/s)...
export const BLOWN_MS = 3000;      // ...for this long, then is back at the floor
export const PRESS_COST = 2;      // stamina each fresh press costs: mashing drains the legs (a steady hold or a feathered tap is cheap)
export const LEGS_BACK = 10;       // the legs are back when the bar is above this
export const POWER_UP = 1000;         // the throttle answers the same step (no easing); speed itself still has inertia
export const POWER_DOWN = 1000;     // ...and drops over 0.1 s of easing: nothing arrives at full power in one press

// ---------------------------------------------------------------- the pacer, from the seed
export const PACER_V0 = 9;         // m/s at the start, rising to PACER_V1 through act one
export const PACER_V1 = 12.5;  // act one tops out at 14 with a surge of +1.5
export const PACER_RAMP_MS = 9000;
export const SURGE = 1.5;          // surges and eases of this many m/s...
export const FIRST_SURGE_AT = 5000; // ...the first at 5 s +-1.5 s by seed and gentle (T3), then every 3 to 5 s
export const FIRST_SURGE_JITTER = 1500;
export const FIRST_SURGE = 1;
export const SURGE_MIN_MS = 3000;
export const SURGE_SPAN_MS = 2001;
export const PACER_ACCEL = 2;      // how fast the pacer speeds up (a surge)
export const PACER_EASE = 0.5;     // and how fast it eases: never faster than a drafting rider slows (DRAG_DRAFT * PACER_V0), so letting go at the zone's leading edge never touches
export const SETTLE_M = 60;        // the last stretch before the bell is steady
export const TELL_MS = 600;        // the puff and the ! come this long before a surge
export const TELL_HOLD_MS = 250;   // and stay this long after it begins
const PACER_STEPS = Math.ceil(LIMIT_MS / STEP_MS) + 120;

export interface Pacer {
  speed: number[];     // m/s after i steps
  pos: number[];       // back wheel, m, after i steps
  surges: Array<{ at: number; delta: number }>; // ms since go
  bellMs: number;      // the first moment the pacer's back wheel is at BELL_M
}

const cache = new Map<number, Pacer>();

export function buildPacer(seed: number): Pacer {
  const hit = cache.get(seed);
  if (hit) return hit;
  const rng = createRng(seed);
  let at = FIRST_SURGE_AT + rng.int(2 * FIRST_SURGE_JITTER + 1) - FIRST_SURGE_JITTER;
  const surges: Array<{ at: number; delta: number }> = [{ at, delta: FIRST_SURGE }];
  let offset = FIRST_SURGE;
  for (;;) {
    at += SURGE_MIN_MS + rng.int(SURGE_SPAN_MS);
    if (at > 40000) break;
    // a seeded size (0.8, 1.2 or 1.5 m/s) and direction, kept inside +-1.5 of the ramp
    const size = [0.8, 1.2, SURGE][rng.int(3)]!;
    let delta = rng.next() < 0.5 ? -size : size;
    if (offset + delta > SURGE + 1e-9 || offset + delta < -SURGE - 1e-9) delta = -delta;
    if (offset + delta > SURGE + 1e-9 || offset + delta < -SURGE - 1e-9) delta = delta > 0 ? SURGE - offset : -SURGE - offset;
    if (Math.abs(delta) < 0.3) delta = offset > 0 ? -0.8 : 0.8;
    offset += delta;
    surges.push({ at, delta });
  }
  const speed = [PACER_V0];
  const pos = [START_GAP];
  let v = PACER_V0;
  let p = START_GAP;
  let bellMs = -1;
  let k = 0;
  let off = 0;
  const applied: Array<{ at: number; delta: number }> = [];
  for (let i = 1; i <= PACER_STEPS; i++) {
    const t = i * STEP_MS;
    // the last 60 m before the bell are steady: no new surges, and the pacer settles to its base speed, so every rider
    // reaches the pull-off at about the same speed (and the flag turns green at about the same time for everyone)
    const settle = p >= BELL_M - SETTLE_M;
    while (k < surges.length && surges[k]!.at <= t && bellMs < 0) {
      const sg = surges[k++]!;
      if (!settle) {
        off += sg.delta;
        applied.push(sg);
      }
    }
    const base = PACER_V0 + (PACER_V1 - PACER_V0) * Math.min(1, t / PACER_RAMP_MS);
    const target = bellMs < 0 ? (settle ? base : base + off) : PACER_V1;
    const dv = target - v;
    v += Math.max(-PACER_EASE * DT, Math.min(PACER_ACCEL * DT, dv));
    p += v * DT;
    speed.push(v);
    pos.push(p);
    if (bellMs < 0 && p >= BELL_M) bellMs = t;
  }
  const out: Pacer = { speed, pos, surges: applied, bellMs };
  cache.set(seed, out);
  return out;
}

const idx = (pacer: Pacer, ms: number): number => Math.max(0, Math.min(pacer.pos.length - 1, Math.round(ms / STEP_MS)));
export const pacerPosAt = (pacer: Pacer, ms: number): number => pacer.pos[idx(pacer, ms)]!;
export const pacerSpeedAt = (pacer: Pacer, ms: number): number => pacer.speed[idx(pacer, ms)]!;

// The next surge's tell is showing (the puff and the !): from TELL_MS before a surge until TELL_HOLD_MS after it begins.
export function tellAt(pacer: Pacer, ms: number): boolean {
  return tellDir(pacer, ms) > 0;
}
// A speed-up is on or about to be, for the phone's HOLD line: from the tell until SURGE_WINDOW_MS after it begins (the
// ~1 s of holding that keeps the green). +1 for a speed-up, 0 otherwise.
export const SURGE_WINDOW_MS = 750; // a speed-up lasts about this long from its start
export function surgeWindow(pacer: Pacer, ms: number): number {
  for (const sg of pacer.surges) {
    if (sg.delta > 0 && ms >= sg.at - TELL_MS && ms < sg.at + SURGE_WINDOW_MS && ms < pacer.bellMs) return 1;
  }
  return 0;
}

// The tell in either direction: +1 the pacer is about to speed up, -1 it is about to ease, 0 nothing.
export function tellDir(pacer: Pacer, ms: number): number {
  for (const s of pacer.surges) {
    if (ms >= s.at - TELL_MS && ms < s.at + TELL_HOLD_MS && ms < pacer.bellMs) return s.delta > 0 ? 1 : -1;
  }
  return 0;
}

// ---------------------------------------------------------------- state
export type Tone = 'good' | 'warn' | 'bad';
export interface Label {
  text: string;
  tone: Tone;
  at: number; // game time, ms
}

export interface Core {
  pos: number;       // front wheel, m
  speed: number;     // m/s
  stamina: number;   // 0..100
  legs: boolean;     // the legs are gone (latched until the bar is above LEGS_BACK)
  blown?: boolean;   // the legs ran dry under a hold that began with BLOW_FROM legs: BLOWN_V for BLOWN_MS (fix 11)
  blownLeft?: number; // ms of the spell left (0 or undefined: none)
  holdFrom?: number; // the legs when the current hold began (-1 or undefined: not holding)
  power: number;     // 0..1: how hard the legs are working now (builds with holding, drops with easing)
}

export interface CyclingState extends Core {
  seed: number;
  pacer: Pacer;
  step: number;
  t: number;               // game time of the last step, ms
  holding: boolean;
  actTwo: boolean;
  zone: boolean;           // the front wheel is in the slipstream zone now (always, in act one)
  blown: boolean;          // in the blow-up spell now (fix 11)
  blownLeft: number;
  holdFrom: number;
  sit: number;             // cosmetic: metres the rider sits back in the wind (fix 8)
  surgeHeld: number;       // ms held inside the current speed-up's window
  settled: number;         // how many of the pacer's surges have been settled (SHELTERED or IN THE WIND)
  easeCost: number;        // legs lost to holding through the current ease
  finished: boolean;
  score: number | null;    // the result once it is known: the finish time, or the did-not-finish score
  finishedAt: number;      // game time of the finish (or of time-up), ms
  everPressed: boolean;
  inputAt: number;         // game time of the last press or release (for the hint)
  legsAt: number;          // game time the legs went (for the slump)
  labels: Label[];
  bellAt: number | null;
  lapSaid: boolean;        // this rider's own `BELL LAP` banner has been shown
  trail: [number, number][]; // [game ms, stamina] every 100 ms for the last 3 s: the trend the projection reads
}

export function createState(seed: number): CyclingState {
  return {
    seed, pacer: buildPacer(seed), step: 0, t: 0, holding: false, actTwo: false, zone: false,
    pos: 0, speed: PACER_V0, stamina: STAMINA_MAX, legs: false, power: 0, blown: false, blownLeft: 0, holdFrom: -1, sit: 0, surgeHeld: 0, settled: 0, easeCost: 0,
    finished: false, score: null, finishedAt: 0, everPressed: false, inputAt: 0, legsAt: -1e9, labels: [], bellAt: null, lapSaid: false, trail: [],
  };
}

export function setHolding(s: CyclingState, down: boolean, t: number): void {
  if (s.finished) return;
  if (s.holding !== down) s.inputAt = t;
  s.holding = down;
  if (down && !s.everPressed) say(s, 'HOLDING USES LEGS', 'warn'); // the first hold of the race, once
  if (down) s.everPressed = true;
}

// What the race is worth if it is stopped now: unfinished riders score 44000 + 20 ms per metre left.
// Counted in whole decimetres (2 ms each), the distance the ghosts carry, so a stage that has only seen the ghosts
// can say the same number the phone will send.
export const dnfScore = (pos: number): number => DURATION_MS + 2 * Math.max(0, RACE_M * 10 - Math.round(pos * 10));
export const gapNow = (s: CyclingState): number => pacerPosAt(s.pacer, s.t) - s.pos;

// ---------------------------------------------------------------- the model
export interface RideResult {
  legsGone: boolean; // the legs went on this step
  blown?: boolean;   // ...by running dry under a hold: the blow-up
}

// One 1/60 s step of the rider alone in act two (shared by the real step and by the reach marker's look-ahead). The
// second argument is accepted and ignored: fix 8 left no act-one physics here.
export function ride(c: Core, holding: boolean, _m?: unknown): RideResult {
  const out: RideResult = { legsGone: false };
  const want = holding;
  const before = c.stamina;
  const hadLegs = !c.legs; // legs not latched empty: only a rider with legs can run dry under effort
  if (want) { if (c.holdFrom === undefined || c.holdFrom < 0) c.holdFrom = before; } else c.holdFrom = -1;
  if (c.blownLeft && c.blownLeft > 0) { c.blownLeft = Math.max(0, c.blownLeft - DT * 1000); if (c.blownLeft === 0) { c.blown = false; c.blownLeft = -1; } } // -1: back to the floor, not yet there
  if (want && c.power === 0 && !c.legs) c.stamina = Math.max(0, c.stamina - PRESS_COST);
  c.power = want ? Math.min(1, c.power + POWER_UP * DT) : Math.max(0, c.power - POWER_DOWN * DT);
  if (want && c.stamina <= 0 && !c.legs) {
    c.legs = true;
    out.legsGone = true;
  } else if (c.legs && c.stamina >= LEGS_BACK) {
    c.legs = false;
  }
  const p = c.power;
  let a: number;
  if (want && c.legs) a = c.speed > TIRED_V ? -FADE : ACCEL * LEGS_POWER;
  else {
    const floor = c.speed <= ACT2_FLOOR; // easing coasts on at its floor, no slower
    a = p * ACCEL * Math.max(0, 1 - c.speed / V_MAX) - (floor ? 0 : DRAG * c.speed);
  }
  const was = c.speed;
  c.speed = Math.max(0, Math.min(V_CLAMP, c.speed + a * DT));
  if (was > ACT2_FLOOR && c.speed < ACT2_FLOOR) c.speed = ACT2_FLOOR; // holding is never slower than easing
  if (c.blown) c.speed = was > BLOWN_V ? Math.max(BLOWN_V, was - FADE * DT) : BLOWN_V; // the spell: falls to BLOWN_V and stays, whatever the input
  else if (c.blownLeft! < 0) { // after it: back up to the floor, then ordinary riding
    c.speed = Math.min(ACT2_FLOOR, Math.max(was, c.speed) + ACCEL * DT);
    if (c.speed >= ACT2_FLOOR) c.blownLeft = 0;
  }
  c.pos += c.speed * DT;
  c.stamina += (-DRAIN_SPRINT * p + GAIN_EASE * (1 - p)) * DT;
  c.stamina = Math.max(0, Math.min(STAMINA_MAX, c.stamina));
  // the blow-up: the bar ran dry under a hold (it had legs a step ago). Arriving empty, or easing on empty, is not it.
  if (want && hadLegs && before > 0 && c.stamina <= 0 && !c.blown && (c.holdFrom ?? 0) >= BLOW_FROM) {
    c.blown = true;
    c.blownLeft = BLOWN_MS;
    c.legs = true;
    out.blown = true;
    out.legsGone = true;
  }
  return out;
}

// How far a full-power hold from now would carry the rider before the legs go, on the stamina there is, by the
// same model (the reach marker). Act two only: there is no pacer to read.
export function reachDistance(c: Core): number {
  const sim: Core = { pos: c.pos, speed: c.speed, stamina: c.stamina, legs: c.legs, power: c.power };
  for (let i = 0; i < 1200 && sim.pos < RACE_M + 100; i++) {
    if (sim.stamina <= 0 && i > 0) break;
    ride(sim, true);
  }
  return sim.pos - c.pos;
}

export type CyclingEvent =
  | { kind: 'bell' }
  | { kind: 'legs' }
  | { kind: 'finish'; ms: number }
  | { kind: 'timeup'; score: number };

const LABEL_KEEP_MS = 1600;

function say(s: CyclingState, text: string, tone: Tone): void {
  s.labels.push({ text, tone, at: s.t });
  if (s.labels.length > 4) s.labels.shift();
}

// A speed-up (or ease) of the pacer's seeded pattern that `ms` falls in. The speed-up's span runs from the tell to
// SURGE_WINDOW_MS after it begins; an ease's from its start for EASE_WINDOW_MS.
export function surgeIn(pacer: Pacer, ms: number): { at: number; delta: number } | undefined {
  if (ms >= pacer.bellMs) return undefined;
  for (const g of pacer.surges) if (g.delta > 0 && ms >= g.at - TELL_MS && ms < g.at + SURGE_WINDOW_MS) return g;
  return undefined;
}
export function easeIn(pacer: Pacer, ms: number): { at: number; delta: number } | undefined {
  if (ms >= pacer.bellMs) return undefined;
  for (const g of pacer.surges) if (g.delta < 0 && ms >= g.at && ms < g.at + EASE_WINDOW_MS) return g;
  return undefined;
}

// What missing this speed-up in full costs (fix 9): the first of the race is free, the second SURGE_MISS_FROM, rising
// evenly to SURGE_MISS_TO on the last one before the bell.
export function missCost(pacer: Pacer, g: { at: number; delta: number }): number {
  const ups = pacer.surges.filter((x) => x.delta > 0);
  const k = ups.indexOf(g);
  if (k <= 0) return 0;
  const n = ups.length;
  return n <= 2 ? SURGE_MISS_TO : SURGE_MISS_FROM + ((SURGE_MISS_TO - SURGE_MISS_FROM) * (k - 1)) / (n - 2);
}

// Act one (fix 8): the rider rides in the pacer's wake at its speed, and only the legs move.
function actOne(s: CyclingState, pacerPos: number, pacerSpeed: number): void {
  const grace = s.t <= GRACE_MS;
  const hold = s.holding;
  const surge = surgeIn(s.pacer, s.t);
  const ease = easeIn(s.pacer, s.t);
  let rate = REFILL;
  if (hold) {
    if (surge || grace) rate = 0;
    else if (ease) rate = -EASE_DRAIN;
    else rate = -HOLD_DRAIN;
    if (!surge && !grace && s.power === 0) s.stamina = Math.max(0, s.stamina - PRESS_COST);
  }
  s.stamina = Math.max(0, Math.min(STAMINA_MAX, s.stamina + rate * DT));
  if (hold && ease && !grace) s.easeCost += EASE_DRAIN * DT;
  s.power = hold ? 1 : 0;
  // a speed-up's covered span is from SURGE_LATE_MS after it begins to its end
  if (surge && s.t >= surge.at + SURGE_LATE_MS && hold) s.surgeHeld += STEP_MS;
  // settle every surge whose span has ended
  while (s.settled < s.pacer.surges.length) {
    const g = s.pacer.surges[s.settled]!;
    if (g.delta > 0) {
      if (s.t < g.at + SURGE_WINDOW_MS) break;
      const frac = Math.max(0, Math.min(1, 1 - s.surgeHeld / (SURGE_WINDOW_MS - SURGE_LATE_MS)));
      s.surgeHeld = 0;
      const full = missCost(s.pacer, g);
      const cost = full * frac;
      s.stamina = Math.max(0, s.stamina - cost);
      if (frac < 0.05) say(s, 'SHELTERED', 'good');
      else if (full === 0) say(s, 'IN THE WIND: 1 FREE', 'warn');
      else say(s, `IN THE WIND -${Math.max(1, Math.round(cost))}`, 'bad');
    } else {
      if (s.t < g.at + EASE_WINDOW_MS) break;
      if (s.easeCost >= 0.5) say(s, `TOO CLOSE -${Math.round(s.easeCost)}`, 'bad');
      s.easeCost = 0;
    }
    s.settled++;
  }
  // cosmetic: not holding in a speed-up's span sits you back; you are pulled forward again
  if (surge && s.t >= surge.at && !hold) s.sit = Math.min(SIT_M, s.sit + 2 * DT);
  else s.sit = Math.max(0, s.sit - 1 * DT);
  s.pos = pacerPos - START_GAP - s.sit;
  s.speed = pacerSpeed;
}

// Advances one step. Call setHolding for input before it. Returns what happened.
export function step(s: CyclingState): CyclingEvent[] {
  const events: CyclingEvent[] = [];
  if (s.finished) return events;
  s.step++;
  s.t = s.step * STEP_MS;
  const before = s.pos;
  const pacerPos = s.pacer.pos[Math.min(s.step, s.pacer.pos.length - 1)]!;
  const pacerSpeed = s.pacer.speed[Math.min(s.step, s.pacer.speed.length - 1)]!;
  if (!s.actTwo && s.t >= s.pacer.bellMs) {
    s.actTwo = true;
    s.bellAt = s.t;
    s.sit = 0;
    say(s, 'PACER OFF', 'warn');
    events.push({ kind: 'bell' });
  }
  if (!s.actTwo) actOne(s, pacerPos, pacerSpeed);
  else {
    const r = ride(s, s.holding);
    if (r.legsGone) {
      s.legsAt = s.t;
      say(s, r.blown ? 'BLOWN UP' : 'LEGS GONE', 'bad');
      events.push({ kind: 'legs' });
    }
  }
  if (s.actTwo && !s.lapSaid && s.pos >= RACE_M - LAP_M && s.pos < RACE_M) {
    s.lapSaid = true; // this rider's own last lap (the header says it too)
    say(s, 'BELL LAP', 'warn');
  }
  s.zone = !s.actTwo;
  s.labels = s.labels.filter((l) => s.t - l.at <= LABEL_KEEP_MS);
  if (s.step % 6 === 0) {
    s.trail.push([s.t, s.stamina]);
    while (s.trail.length > 31) s.trail.shift();
  }

  if (s.pos >= RACE_M) {
    const f = (RACE_M - before) / Math.max(1e-9, s.pos - before);
    const ms = Math.round(s.t - STEP_MS + f * STEP_MS);
    s.pos = RACE_M;
    s.finished = true;
    s.score = ms;
    s.finishedAt = s.t;
    s.holding = false;
    say(s, 'FINISHED', 'good');
    events.push({ kind: 'finish', ms });
  } else if (s.t >= LIMIT_MS - 1e-6) {
    s.finished = true;
    s.score = dnfScore(s.pos);
    s.finishedAt = s.t;
    s.holding = false;
    events.push({ kind: 'timeup', score: s.score });
  }
  return events;
}

// A phone that reloaded after finishing: its own result came back in the replay. The race is over for it; nothing is
// sent again and the result is what it was.
export function applyOwnResult(s: CyclingState, score: number): void {
  if (s.finished) return;
  s.finished = true;
  s.score = Math.round(score);
  s.holding = false;
  s.finishedAt = s.t;
  s.pos = score > DURATION_MS ? Math.max(0, RACE_M - (score - DURATION_MS) / 20) : RACE_M;
}

// The distance to show for the reach marker's flag and whether it reaches the line.
export interface Reach {
  at: number;       // m: where a full hold from now would take the front wheel before the legs go
  go: boolean;      // the flag shows GO: a full sprint covers the line, or no more than GO_AT_M remain
}
export function reachNow(s: CyclingState): Reach {
  const at = s.pos + reachDistance(s);
  return { at, go: at >= RACE_M || RACE_M - s.pos <= GO_AT_M };
}

// ---------------------------------------------------------------- pose codes on the wire
// ['g', 0, d, code]: d is the front wheel's distance in decimetres.
export const POSE_PEDAL = 0;
export const POSE_SPRINT = 1;
export const POSE_ARMS_UP = 2;
export const POSE_SLUMP = 3;
export type PoseName = 'pedal' | 'pedalSprint' | 'bikeArmsUp' | 'bikeSlump';
export const POSE_NAMES: readonly PoseName[] = ['pedal', 'pedalSprint', 'bikeArmsUp', 'bikeSlump'];
export const poseName = (code: number | undefined): PoseName => POSE_NAMES[code ?? 0] ?? 'pedal';

export function poseCode(s: CyclingState): number {
  if (s.finished && s.score !== null && s.score <= DURATION_MS) return POSE_ARMS_UP;
  if (s.legs && s.holding) return POSE_SLUMP;
  return s.holding ? POSE_SPRINT : POSE_PEDAL;
}

// The cadence of the pedals follows the distance ridden, so a rider who coasts stops turning (ms of animation time).
export const pedalTime = (metres: number): number => Math.round(metres * 77);

// ---------------------------------------------------------------- results on the channel
// ['f', ms] at the line, and at time-up, if unfinished, ['f', did-not-finish score]: every player has a result.
export const RESULT_TAG = 'f';
export const resultMessage = (score: number): unknown[] => [RESULT_TAG, Math.round(score)];

export function parseResult(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const ms = data[1];
  return typeof ms === 'number' && Number.isFinite(ms) ? Math.round(ms) : null;
}

// ---------------------------------------------------------------- a ride that survives a reload
// While riding, a normal message every 2 s: ['p', ms, position in decimetres, speed in decimetres per second, stamina,
// flags] (whole numbers, well under 60 bytes). A reloaded phone gets its own latest one back in the replay, rebuilds the
// rider from it and catches up to the game clock with no input (the rider coasts: the lesson of a phone that reloads).
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 2000;
export const FLAG_LEGS = 1;
export const FLAG_ACT_TWO = 2;
export const FLAG_BLOWN = 16;   // the rider is in the blow-up spell (fix 11: the spell left, in 100 ms, is in the bits from 64 up)
export const BLOWN_SHIFT = 6;
export const FLAG_HOLDING = 32; // the rider was holding when it sent this (a rebuild assumes the input held)
export const FLAG_PRESSED = 8; // this rider has pressed at least once (the stage shows `--` for one who has not, before the bell)
export interface Progress {
  t: number;
  pos: number;      // dm
  speed: number;    // dm/s
  stamina: number;
  flags: number;
  proj: number;     // the sender's projected finish in 100 ms, 0 for none
}
export function progressMessage(s: CyclingState): unknown[] {
  const flags = (s.legs ? FLAG_LEGS : 0) | (s.actTwo ? FLAG_ACT_TWO : 0) | (s.everPressed ? FLAG_PRESSED : 0) | (s.blown || s.blownLeft < 0 ? FLAG_BLOWN : 0) | (s.holding ? FLAG_HOLDING : 0) | (s.blown ? Math.min(31, Math.ceil(s.blownLeft / 100)) << BLOWN_SHIFT : 0);
  // the last field is this rider's own projection in 100 ms (0: none), so the stage shows what the phone shows
  const proj = projectOwnMs(s);
  return [PROGRESS_TAG, Math.round(s.t), Math.round(s.pos * 10), Math.round(s.speed * 10), Math.round(s.stamina), flags, proj === null ? 0 : Math.round(proj / 100)];
}
export function parseProgress(data: unknown): Progress | null {
  if (!Array.isArray(data) || data[0] !== PROGRESS_TAG || data.length !== 7) return null;
  const [, t, pos, speed, stamina, flags, proj] = data as unknown[];
  for (const v of [t, pos, speed, stamina, flags, proj]) if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return { t: t as number, pos: pos as number, speed: speed as number, stamina: stamina as number, flags: flags as number, proj: proj as number };
}
// Rebuilds the rider as the message left it, then rides on with no input until the game clock is `toMs`. Returns the
// events of the steps it took (a finish or the time limit may be among them: the caller sends the result).
export function catchUp(s: CyclingState, p: Progress, toMs: number): CyclingEvent[] {
  const events: CyclingEvent[] = [];
  if (s.finished) return events;
  s.step = Math.round(p.t / STEP_MS);
  s.t = s.step * STEP_MS;
  s.pos = Math.max(0, Math.min(RACE_M, p.pos / 10));
  s.speed = Math.max(0, Math.min(V_CLAMP, p.speed / 10));
  s.stamina = Math.max(0, Math.min(STAMINA_MAX, p.stamina));
  s.legs = (p.flags & FLAG_LEGS) !== 0;
  s.actTwo = (p.flags & FLAG_ACT_TWO) !== 0;
  s.settled = s.pacer.surges.filter((g) => g.at + (g.delta > 0 ? SURGE_WINDOW_MS : EASE_WINDOW_MS) <= s.t).length;
  s.surgeHeld = 0;
  s.easeCost = 0;
  s.sit = 0;
  s.blown = (p.flags & FLAG_BLOWN) !== 0;
  const left = (p.flags >> BLOWN_SHIFT) * 100;
  s.blownLeft = !s.blown ? 0 : left > 0 ? left : -1; // the spell left at the message (the gap ticks it down); a flag with no time left is the climb back to the floor
  s.blown = s.blownLeft > 0;
  s.holdFrom = (p.flags & FLAG_HOLDING) !== 0 ? p.stamina : -1;
  // the gap since the last message: the last known input is assumed to have held through it, and no refill is granted
  // across it (a reload cannot gain)
  s.holding = (p.flags & FLAG_HOLDING) !== 0;
  s.power = s.holding ? 1 : 0;
  s.everPressed = true;
  s.lapSaid = s.pos >= RACE_M - LAP_M;
  if (s.actTwo && s.bellAt === null) s.bellAt = s.pacer.bellMs;
  // The last known input held through the gap. Where it was not holding, the rider may still have pressed since that
  // message, so the legs are also run as if they had held (a copy of the ride), and the reloaded rider keeps the lower
  // of the two: a reload never comes back with legs the same rider would not have. Position and speed follow the
  // last known input alone.
  const worst = s.holding || !s.actTwo || s.legs ? null : structuredClone(s);
  while (s.t < toMs - STEP_MS / 2 && !s.finished) {
    events.push(...step(s));
    if (s.stamina > p.stamina) s.stamina = p.stamina;
    if (worst) {
      worst.holding = true;
      worst.power = 1;
      step(worst);
      if (worst.stamina > p.stamina) worst.stamina = p.stamina;
    }
  }
  if (worst && !worst.legs && worst.stamina < s.stamina) { s.stamina = worst.stamina; s.speed = Math.max(s.speed, worst.speed); s.power = worst.power; }
  s.holding = false; // a reloaded page has no finger down: the player presses again
  return events;
}

export const resultText = (ms: number): string => (ms > DURATION_MS ? 'DNF' : (ms / 1000).toFixed(1));

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const ms = parseResult(m.data);
    if (ms === null) return undefined;
    if (prev) return undefined; // the first result stands
    return { score: ms, text: resultText(ms), done: true };
  },
};

// ---------------------------------------------------------------- the race order while it runs
// Before anyone finishes the strip and the board rank by distance; a finish time ranks above any distance. A
// distance d maps to LIVE_BASE - d * 1e6 (so a gap between two riders on the road is a million per metre, far from any
// gap between finish times, which are under 30000, and from the gap between a finish time and a rider on the road).
export const LIVE_BASE = 1_000_000_000;
export const liveScore = (metres: number): number => LIVE_BASE - Math.round(metres * 1_000_000);
export const liveText = (metres: number): string => `${Math.max(0, Math.floor(metres))}m`;

// The strip and the board compare like with like: a rider still on the road is shown as the finish time they are on
// for, projected from where they are (as if they rode the rest at 16 m/s), against finish times. Nobody who has not
// started (or whose distance is not known) is projected: they show `--` and rank last.
export const PROJECT_SPEED = 16;
export const STILL_MS = 3000;     // a rider who has not moved for this long is not projected
export function projectMs(nowMs: number, metres: number): number | null {
  if (!(nowMs > 0) || !(metres > 0)) return null;
  const ms = Math.round(nowMs + ((RACE_M - Math.min(RACE_M, metres)) / PROJECT_SPEED) * 1000);
  return ms > LIMIT_MS ? null : ms; // a finish the clock will not allow is not projected: `--`, never a guess at a DNF
}

// The last lap from the pull-off, ridden by the reach model: front wheel on the bell line at the pacer's speed with this
// much stamina, easing until the flag says GO and then holding to the line. In ms; cached (a few hundred keys at most).
const lastLapCache = new Map<string, number[]>();
// ms from the bell line at each whole metre of the last lap (index 0..LAP_M); the last entry is the lap time.
function lastLapTrack(stamina: number, speed: number): number[] {
  const st = Math.max(0, Math.min(STAMINA_MAX, Math.round(stamina / 2) * 2));
  const sp = Math.round(speed * 4) / 4;
  const key = `${st}/${sp}`;
  const hit = lastLapCache.get(key);
  if (hit !== undefined) return hit;
  const sim: Core = { pos: BELL_M, speed: sp, stamina: st, legs: false, power: 0 };
  const track: number[] = [0];
  let go = false;
  let i = 0;
  while (track.length <= LAP_M && i < 3000) {
    if (!go && (sim.pos + reachDistance(sim) >= RACE_M || RACE_M - sim.pos <= GO_AT_M)) go = true;
    ride(sim, go && !sim.legs && sim.stamina > 3); // the ideal follower eases as the legs run low rather than blow up (fix 10)
    i++;
    while (track.length <= LAP_M && sim.pos >= BELL_M + track.length) track.push(i * STEP_MS);
  }
  lastLapCache.set(key, track);
  return track;
}
export const lastLapMs = (stamina: number, speed: number): number => lastLapTrack(stamina, speed).at(-1)!;

// A rider still behind the pacer (before the pull-off), projected in three parts: the pacer's own pull-off time, plus
// the gap to it covered at its speed, plus the last lap by the reach model on the stamina the rider would have at the
// bell if they drafted from now (stamina + REFILL x the time left, capped at 100; the stage, which cannot see
// stamina, assumes a full bar). Null when that is past the end of the round.
export function projectBell(pacer: Pacer, nowMs: number, metres: number, stamina = STAMINA_MAX, rate = REFILL): number | null {
  if (!(nowMs > 0) || !(metres > 0)) return null;
  const v = pacerSpeedAt(pacer, pacer.bellMs);
  if (nowMs >= pacer.bellMs) {
    // after the pull-off: the ideal last lap from where the rider is (a rider behind the bell line first rides to it)
    const track = lastLapTrack(stamina, v);
    const ms = metres < BELL_M
      ? nowMs + ((BELL_M - metres) / v) * 1000 + track.at(-1)!
      : nowMs + track.at(-1)! - track[Math.min(LAP_M, Math.floor(metres - BELL_M))]!;
    return Math.round(ms) > LIMIT_MS ? null : Math.round(ms);
  }
  const gap = Math.max(0, pacerPosAt(pacer, nowMs) - metres);
  const atBell = Math.max(0, Math.min(STAMINA_MAX, stamina + (rate * (pacer.bellMs - nowMs)) / 1000));
  const ms = Math.round(pacer.bellMs + (gap / v) * 1000 + lastLapMs(atBell, v));
  return ms > LIMIT_MS ? null : ms;
}

// Stamina per second to project with before the bell: the rider's own net rate over the last 3 s, and never a refill
// while out of the zone. (The brief said to assume GAIN_DRAFT while easing in the zone; a rider who goes in and out of the
// zone read 37 or 43 by the moment, and the 3 s trend already holds the refill they really get.)
export function stamRate(s: CyclingState): number {
  const a = s.trail[0];
  return a && s.t > a[0] ? ((s.stamina - a[1]) / (s.t - a[0])) * 1000 : 0;
}

// This rider's own projection, from what they have: before the bell as the others are projected; in act two the finish
// time of a full hold from here on the legs there are (the reach model, run on past the legs going, where it holds at
// TIRED_V), or null when that does not reach the line before the round ends.
export function projectOwnMs(s: CyclingState): number | null {
  if (s.finished || !(s.t > 0) || !(s.pos > 0)) return null;
  if (!s.actTwo) return projectBell(s.pacer, s.t, s.pos, s.stamina, stamRate(s));
  const sim: Core = { pos: s.pos, speed: s.speed, stamina: s.stamina, legs: s.legs, power: s.power, blown: s.blown, blownLeft: s.blownLeft, holdFrom: s.holdFrom };
  const n = Math.ceil((LIMIT_MS - s.t) / STEP_MS);
  for (let i = 1; i <= n; i++) {
    const before = sim.pos;
    ride(sim, true);
    if (sim.pos >= RACE_M) return Math.round(s.t + (i - 1 + (RACE_M - before) / Math.max(1e-9, sim.pos - before)) * STEP_MS);
  }
  return null;
}

// The row the stage's board shows for one rider. A rider with a result shows that result's score and text and nothing
// else: ghosts never override it. Without one the row is a projection (tentative): the time they are on for, or the
// did-not-finish score for where they were last heard once the time limit has passed or they cannot make it.
export interface StageRowInput {
  result: { score: number; text: string } | undefined;
  t: number;            // game time now, ms
  d: number;            // metres, from the ghosts (smoothed)
  lastRaw: number | undefined; // newest ghost distance heard, decimetres
  order: number;        // join order: breaks ties between equal projections
  proj?: number;        // the rider's own projection from their 'p' message, in 100 ms (0 none); undefined: none heard
  pacer?: Pacer;        // the seeded pacer: before the pull-off a rider is projected from it (projectBell)
  idleMs?: number;      // how long the ghost distance has not moved (a rider who stopped has no projection)
  pressed?: boolean;    // the rider has pressed at least once (false: no projection before the bell; undefined: not known)
}
export interface StageRow { score: number | null; text: string; tentative: boolean }
export function stageRow(i: StageRowInput): StageRow {
  if (i.result) return { score: i.result.score, text: i.result.text, tentative: false };
  const none: StageRow = { score: null, text: '', tentative: false }; // `--`, ranked last
  if (i.t >= LIMIT_MS && i.lastRaw !== undefined) return { score: dnfScore(i.lastRaw / 10), text: 'DNF', tentative: true };
  if ((i.idleMs ?? 0) >= STILL_MS) return none;
  // before the bell a rider who has not pressed, or who is far off the back, has no time worth showing (fix 6)
  if (i.pacer && i.t < i.pacer.bellMs && i.pressed === false) return none;
  const ms = i.proj !== undefined ? (i.proj > 0 ? i.proj * 100 : null) : i.pacer ? projectBell(i.pacer, i.t, i.d) : projectMs(i.t, i.d);
  if (ms === null || ms > LIMIT_MS) return none;
  // a tenth of a second, and the order of joining breaks a tie: equal paces do not swap every frame
  return { score: Math.round(ms / 100) * 100 + Math.max(0, i.order), text: (ms / 1000).toFixed(1), tentative: true };
}

export function gapText(diff: number): string {
  if (diff >= 50_000_000) return 'LINE'; // a finish time against a rider still on the road
  if (diff >= 60000) {
    const m = diff / 1_000_000;
    return m < 10 ? `${m.toFixed(1)}m` : `${Math.round(m)}m`;
  }
  return `${(diff / 1000).toFixed(1)}s`;
}
