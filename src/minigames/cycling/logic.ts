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
export const PAR_MS = 41400;              // meta.par: the solo yardstick (the test checks they agree)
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
export const TOW_ACCEL = 3;           // fix 6: m/s^2 the tow lifts an easing rider in the zone up to the towed speed
export const ZONE_SETTLE = 2.5;    // m/s^2: easing in the zone slows you towards the pacer's speed (on top of drag), and stops there
export const WARN_GAP = 5;         // CLOSING FAST: under this gap...
export const WARN_LEAD_S = 1.6;    // ...or this many seconds from the wheel at the closing speed
export const WARN_CLOSING = 1.5;   // ...and closing faster than this (m/s) while holding
export const FREE_TOUCH_COST = 10; // the first touch of the race: this much stamina, no wobble
export const FREE_CONTACT_MS = 600; // after it the wheels may stay in contact this long before a second touch counts
export const ACT2_FLOOR = 11;      // easing in act two slows you towards this, never to a standstill (fix 6: was 10)
export const DROP_FLOOR = 10.3;    // fix 6: easing off the back in act one slows towards this, never to a standstill
export const CHASE_LEGS = 20;      // fix 6: off the back the phone says HOLD (chase) only with at least this much legs, else EASE TO REFILL
export const GO_AT_M = 110;        // the bell flag turns at this distance to go at the latest
export const TOUCH_GAP = 0.3;      // closer than this the wheels touch
export const TOUCH_MS = 1200;      // no power for this long after touching
export const TOUCH_LOSS = 3;       // m/s lost
export const GRACE_MS = 2000;      // nothing costs anything in the first two seconds (T3)
export const START_GAP = 3;        // the rider starts this far behind the pacer
export const STAMINA_MAX = 100;
export const GAIN_DRAFT = 8;       // stamina per second in the zone
export const GAIN_EASE = 4;        // out of the zone and easing off (and in the sprint): fix 6, a dropped rider refills (was 2)
export const DRAIN_ZONE = 10;       // holding in the zone (fix 6: blind holders pay for it)
export const DRAIN_OUT = 50;       // holding out of the zone
export const DRAIN_SPRINT = 12.5;   // holding in act two
export const LEGS_POWER = 0.4;     // holding on an empty bar gives this share of the acceleration...
export const TIRED_V = 10;         // ...and a rider on empty bleeds speed down to this (fix 6: was 8)
export const FADE = 25;            // m/s^2 of that bleeding
export const PRESS_COST = 2;      // stamina each fresh press costs: mashing drains the legs (a steady hold or a feathered tap is cheap)
export const TOUCH_COST = 20;      // stamina lost when wheels touch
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
export const TOW_RISE = 0.15;       // fix 6: m/s^2 the tow follows the pacer UP by (a surge of d m/s leaves an easing rider d^2 / (2 TOW_RISE) m behind); it follows a slowing pacer at once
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
  tow: number[];       // m/s the zone tows an easing rider at after i steps: the pacer's speed less its surges (fix 6)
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
  const tow = [PACER_V0];
  let towOff = 0;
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
    towOff = Math.min(v - base, towOff + TOW_RISE * DT);
    tow.push(base + towOff);
    pos.push(p);
    if (bellMs < 0 && p >= BELL_M) bellMs = t;
  }
  const out: Pacer = { speed, tow, pos, surges: applied, bellMs };
  cache.set(seed, out);
  return out;
}

const idx = (pacer: Pacer, ms: number): number => Math.max(0, Math.min(pacer.pos.length - 1, Math.round(ms / STEP_MS)));
export const pacerPosAt = (pacer: Pacer, ms: number): number => pacer.pos[idx(pacer, ms)]!;
export const pacerSpeedAt = (pacer: Pacer, ms: number): number => pacer.speed[idx(pacer, ms)]!;
export const towSpeedAt = (pacer: Pacer, ms: number): number => pacer.tow[idx(pacer, ms)]!;

// The next surge's tell is showing (the puff and the !): from TELL_MS before a surge until TELL_HOLD_MS after it begins.
export function tellAt(pacer: Pacer, ms: number): boolean {
  return tellDir(pacer, ms) > 0;
}
// A speed-up is on or about to be, for the phone's HOLD line: from the tell until SURGE_WINDOW_MS after it begins (the
// ~1 s of holding that keeps the green). +1 for a speed-up, 0 otherwise.
export const SURGE_WINDOW_MS = 1000;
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
  touchedMs: number; // no power while above 0
  legs: boolean;     // the legs are gone (latched until the bar is above LEGS_BACK)
  power: number;     // 0..1: how hard the legs are working now (builds with holding, drops with easing)
  touches?: number;  // touches so far this race (the first is free)
  contactMs?: number; // wheels may stay in contact after the free touch until this runs out
}

export interface CyclingState extends Core {
  seed: number;
  pacer: Pacer;
  step: number;
  t: number;               // game time of the last step, ms
  holding: boolean;
  actTwo: boolean;
  zone: boolean;           // the front wheel is in the slipstream zone now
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
    pos: 0, speed: PACER_V0, stamina: STAMINA_MAX, touchedMs: 0, legs: false, power: 0, touches: 0, contactMs: 0,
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
export interface Mode {
  act2: boolean;
  pacerPos: number;
  pacerSpeed: number;
  towSpeed?: number; // the speed an easing rider in the zone is towed at (default: the pacer's)
  grace: boolean;
}
export interface RideResult {
  touched: boolean;
  free?: boolean;    // that touch was the free one
  legsGone: boolean; // the legs went on this step
}

// One 1/60 s step of the rider alone (shared by the real step and by the reach marker's look-ahead).
export function ride(c: Core, holding: boolean, m: Mode): RideResult {
  const out: RideResult = { touched: false, legsGone: false };
  if (c.touchedMs > 0) c.touchedMs = Math.max(0, c.touchedMs - STEP_MS);
  if ((c.contactMs ?? 0) > 0) c.contactMs = Math.max(0, c.contactMs! - STEP_MS);
  const gap0 = m.act2 ? Infinity : m.pacerPos - c.pos;
  const inZone = gap0 >= ZONE_NEAR && gap0 <= ZONE_FAR;
  const dropped = !m.act2 && gap0 > ZONE_FAR;
  const floorV = m.act2 ? ACT2_FLOOR : DROP_FLOOR; // off the back in act one: no tow, and easing slows you no further than ACT2_FLOOR
  const want = holding && c.touchedMs <= 0;
  if (want && c.power === 0 && !c.legs) c.stamina = Math.max(0, c.stamina - PRESS_COST);
  c.power = want ? Math.min(1, c.power + POWER_UP * DT) : Math.max(0, c.power - POWER_DOWN * DT);
  if (c.touchedMs > 0) c.power = 0;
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
    const floor = (m.act2 || dropped) && c.speed <= floorV; // easing in act two (or off the back in act one) coasts on at its floor, no slower
    a = p * ACCEL * Math.max(0, 1 - c.speed / V_MAX) - (floor ? 0 : (inZone ? DRAG_DRAFT : DRAG) * c.speed);
  }
  // the tow (fix 6): an easing rider in the zone is carried at the pacer's speed less its surges, so the green keeps
  // you through the steady rise and only a surge moves you
  const tow = m.towSpeed ?? m.pacerSpeed;
  const towing = inZone && !m.act2 && !(want && c.legs) && p < 1 && c.touchedMs <= 0; // no tow while wobbling after a touch
  const settling = towing && c.speed > tow;
  if (settling) a -= ZONE_SETTLE * (1 - p);
  else if (towing && c.speed < tow) a += TOW_ACCEL * (1 - p);
  const was = c.speed;
  c.speed = Math.max(0, Math.min(V_CLAMP, c.speed + a * DT));
  if (towing && ((settling && c.speed < tow) || (!settling && was < tow && c.speed > tow))) c.speed = tow; // you settle behind the bike, not below it
  if ((m.act2 || dropped) && !(want && c.legs) && was > floorV && c.speed < floorV) c.speed = floorV;
  c.pos += c.speed * DT;

  if (inZone && !m.act2) c.stamina += (-DRAIN_ZONE * p + GAIN_DRAFT * (1 - p)) * DT; // refills while easing in the zone; holding there gains nothing and costs a little (fix 6)
  else if (m.act2) c.stamina += (-DRAIN_SPRINT * p + GAIN_EASE * (1 - p)) * DT;
  else c.stamina += (-DRAIN_OUT * p + GAIN_EASE * (1 - p)) * DT;
  c.stamina = Math.max(0, Math.min(STAMINA_MAX, c.stamina));

  if (!m.act2 && m.pacerPos - c.pos < TOUCH_GAP) {
    // You cannot pass the pacer: the wheels stop you.
    c.pos = m.pacerPos - TOUCH_GAP;
    if (m.grace) {
      c.speed = Math.min(c.speed, m.pacerSpeed);
    } else if ((c.contactMs ?? 0) > 0) {
      c.speed = Math.min(c.speed, m.pacerSpeed);
    } else if ((c.touches ?? 0) === 0 && c.touchedMs <= 0) {
      c.touches = 1; // the first touch of the race is free: a little stamina, no wobble
      c.contactMs = FREE_CONTACT_MS;
      c.stamina = Math.max(0, c.stamina - FREE_TOUCH_COST);
      c.speed = Math.min(c.speed, m.pacerSpeed);
      out.touched = true;
      out.free = true;
    } else if (c.touchedMs <= 0) {
      c.touches = (c.touches ?? 0) + 1;
      c.touchedMs = TOUCH_MS;
      c.stamina = Math.max(0, c.stamina - TOUCH_COST);
      c.speed = Math.max(0, Math.min(c.speed, m.pacerSpeed) - TOUCH_LOSS);
      out.touched = true;
    } else {
      c.speed = Math.min(c.speed, m.pacerSpeed);
    }
  }
  return out;
}

// How far a full-power hold from now would carry the rider before the legs go, on the stamina there is, by the
// same model (the reach marker). Act two only: there is no pacer to read.
export function reachDistance(c: Core): number {
  const sim: Core = { pos: c.pos, speed: c.speed, stamina: c.stamina, touchedMs: 0, legs: c.legs, power: c.power, touches: 1 };
  const m: Mode = { act2: true, pacerPos: 0, pacerSpeed: 0, grace: false };
  for (let i = 0; i < 1200 && sim.pos < RACE_M + 100; i++) {
    if (sim.stamina <= 0 && i > 0) break;
    ride(sim, true, m);
  }
  return sim.pos - c.pos;
}

export type CyclingEvent =
  | { kind: 'bell' }
  | { kind: 'touch' }
  | { kind: 'legs' }
  | { kind: 'finish'; ms: number }
  | { kind: 'timeup'; score: number };

const LABEL_KEEP_MS = 1600;

function say(s: CyclingState, text: string, tone: Tone): void {
  s.labels.push({ text, tone, at: s.t });
  if (s.labels.length > 4) s.labels.shift();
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
    say(s, 'PACER OFF', 'warn');
    events.push({ kind: 'bell' });
  }
  const r = ride(s, s.holding, { act2: s.actTwo, pacerPos, pacerSpeed, towSpeed: s.pacer.tow[Math.min(s.step, s.pacer.tow.length - 1)]!, grace: s.t <= GRACE_MS });
  if (r.touched) {
    if (r.free) say(s, 'TOUCHED: 1 FREE', 'warn');
    else say(s, 'TOUCHED WHEELS', 'bad');
    events.push({ kind: 'touch' });
  }
  if (r.legsGone) {
    s.legsAt = s.t;
    say(s, 'LEGS GONE', 'bad');
    events.push({ kind: 'legs' });
  }
  if (s.actTwo && !s.lapSaid && s.pos >= RACE_M - LAP_M && s.pos < RACE_M) {
    s.lapSaid = true; // this rider's own last lap (the header says it too)
    say(s, 'BELL LAP', 'warn');
  }
  s.zone = !s.actTwo && pacerPos - s.pos >= ZONE_NEAR && pacerPos - s.pos <= ZONE_FAR;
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

// The rider holds, is inside WARN_GAP of the pacer's back wheel and is closing on it faster than WARN_CLOSING: the
// phone says CLOSING FAST: EASE NOW. It never shows to a rider who is already easing.
export function closingFast(s: CyclingState): boolean {
  if (s.actTwo || s.finished || !s.holding || s.touchedMs > 0) return false;
  const gap = gapNow(s);
  const closing = s.speed - pacerSpeedAt(s.pacer, s.t);
  if (closing <= WARN_CLOSING) return false;
  // inside 5 m, or earlier when the wheel is under WARN_LEAD_S of riding away at this closing speed (so the words come
  // at least a second before any contact easing would still avoid)
  return gap < WARN_GAP || gap - TOUCH_GAP < closing * WARN_LEAD_S;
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
  return s.holding && s.touchedMs <= 0 ? POSE_SPRINT : POSE_PEDAL;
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
export const FLAG_TOUCHED = 4;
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
  const flags = (s.legs ? FLAG_LEGS : 0) | (s.actTwo ? FLAG_ACT_TWO : 0) | (s.touchedMs > 0 ? FLAG_TOUCHED : 0) | (s.everPressed ? FLAG_PRESSED : 0);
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
  s.touchedMs = (p.flags & FLAG_TOUCHED) !== 0 ? TOUCH_MS / 2 : 0;
  s.power = 0;
  s.holding = false;
  s.everPressed = true;
  s.lapSaid = s.pos >= RACE_M - LAP_M;
  if (s.actTwo && s.bellAt === null) s.bellAt = s.pacer.bellMs;
  while (s.t < toMs - STEP_MS / 2 && !s.finished) events.push(...step(s));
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
export const FAR_BACK_M = 30;     // before the bell a rider this far behind the pacer shows `--` on the board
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
  const sim: Core = { pos: BELL_M, speed: sp, stamina: st, touchedMs: 0, legs: false, power: 0, touches: 1 };
  const m: Mode = { act2: true, pacerPos: 0, pacerSpeed: 0, grace: false };
  const track: number[] = [0];
  let go = false;
  let i = 0;
  while (track.length <= LAP_M && i < 3000) {
    if (!go && (sim.pos + reachDistance(sim) >= RACE_M || RACE_M - sim.pos <= GO_AT_M)) go = true;
    ride(sim, go && !sim.legs, m); // an empty rider eases (10 m/s) rather than crawl on at 8
    i++;
    while (track.length <= LAP_M && sim.pos >= BELL_M + track.length) track.push(i * STEP_MS);
  }
  lastLapCache.set(key, track);
  return track;
}
export const lastLapMs = (stamina: number, speed: number): number => lastLapTrack(stamina, speed).at(-1)!;

// A rider still behind the pacer (before the pull-off), projected in three parts: the pacer's own pull-off time, plus
// the gap to it covered at its speed, plus the last lap by the reach model on the stamina the rider would have at the
// bell if they drafted from now (stamina + GAIN_DRAFT x the time left, capped at 100; the stage, which cannot see
// stamina, assumes a full bar). Null when that is past the end of the round.
export function projectBell(pacer: Pacer, nowMs: number, metres: number, stamina = STAMINA_MAX, rate = GAIN_DRAFT): number | null {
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
  const gap = gapNow(s);
  const inZone = gap >= ZONE_NEAR && gap <= ZONE_FAR;
  const a = s.trail[0];
  const trend = a && s.t > a[0] ? ((s.stamina - a[1]) / (s.t - a[0])) * 1000 : 0;
  return inZone ? trend : Math.min(0, trend);
}

// This rider's own projection, from what they have: before the bell as the others are projected; in act two the finish
// time of a full hold from here on the legs there are (the reach model, run on past the legs going, where it holds at
// TIRED_V), or null when that does not reach the line before the round ends.
export function projectOwnMs(s: CyclingState): number | null {
  if (s.finished || !(s.t > 0) || !(s.pos > 0)) return null;
  if (!s.actTwo) return projectBell(s.pacer, s.t, s.pos, s.stamina, stamRate(s));
  const sim: Core = { pos: s.pos, speed: s.speed, stamina: s.stamina, touchedMs: 0, legs: s.legs, power: s.power, touches: 1 };
  const m: Mode = { act2: true, pacerPos: 0, pacerSpeed: 0, grace: false };
  const n = Math.ceil((LIMIT_MS - s.t) / STEP_MS);
  for (let i = 1; i <= n; i++) {
    const before = sim.pos;
    ride(sim, true, m);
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
  if (i.pacer && i.t < i.pacer.bellMs && (i.pressed === false || pacerPosAt(i.pacer, i.t) - i.d > FAR_BACK_M)) return none;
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
