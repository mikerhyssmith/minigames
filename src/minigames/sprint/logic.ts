// 100 Metres rules: pure, seeded, no DOM and no kit. Three races on a shared schedule (the same set and gun on every
// phone), each judged from the presses alone: the first press after the gun starts the runner, then every press is a
// stride that should land on the beat. The runner is in one of five gears, each with a fixed stride period and a
// target speed: three hits in a row shift up, a miss or a stumble shifts down, and the speed eases towards the gear's
// target a stride at a time. A runner's speed changes only at a beat, so a press is judged at the moment it was made:
// `press(s, at)` first runs the race up to `at`, whichever frame the touch was noticed in.
//
// EVERY WAY A RUNNER LOSES SPEED OR A GEAR (T6: no hidden rules). Each is shown before or at the moment it costs
// anything, and each has a test in test/minigames/sprint.test.ts ('late taps and every way to lose a gear or speed'):
//  1. A beat with no press (`miss`, x0.88 speed, first slip): the beat bar passes the line with nothing on it; red
//     MISSED at once, and a slip pip lights. A press just after the window is that beat's LATE tap: no second slip.
//  2. A press off the beat (`stumble`, x0.85, a slip): the tap is more than the window from the due beat; red STUMBLE
//     at once and a pip. The beat stays due, and when it passes unpressed that is the same slip (no second miss).
//  3. The second slip within FORGIVE_STRIDES (four) strides drops one gear (`shiftDown`): the first slip's pip was
//     already lit; DOWN A GEAR / SLOWER BEAT is shown on the stride that drops, with the shift event.
//  4. At most one drop in any four strides (`downAt`): a second slip soon after a drop costs no gear. Both pips stay
//     lit and say why; the speed cost of the slip itself still applies.
//  5. FLYING is lost on any slip (`endFlying`): FLYING LOST is shown in the same frame.
//  6. A false start (a press before the gun): the runner leaves 0.5 s late; FALSE START +0.5s is said at once.
//  7. The cut-off: a runner not home 12 s after the gun is stopped at the distance reached; NO FINISH and the metres
//     short are said, and CUT-OFF IN counts down when the projection is near the limit.
// A FREE stride forgives its first press only: a second press inside the same stride is a normal stumble.
// A FREE stride (the first two of race 1, the first after a shift up, the first two after a shift down) costs nothing on any of paths 1 to 4:
// yellow FREE, no pip. Nothing else slows a runner: the speed eases to the gear's target, and no rival ever enters.
//
// Rivals never enter these rules (S6): the only things here that read the channel are `restore` (your own finished
// races, from your own replayed results) and the result helpers at the end, which the strip and the stage use.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the schedule (game time, ms)
export const RACES = 3;
export const WINDOW_MS = 15000;       // race k's window opens at FIRST_WINDOW + k * WINDOW_MS, on every phone at once
export const FIRST_WINDOW = 500;
export const SET_AFTER_MS = 1500;     // ON YOUR MARKS from the window's start; SET this long after it
export const GUN_MIN_MS = 800;        // the gun comes 800 to 1500 ms after SET, seeded per race
export const GUN_SPAN_MS = 700;
export const CUTOFF_MS = 12000;       // a race is over this long after the gun, finished or not
export const STEP_MS = 1000 / 60;     // the kit's fixed step (test/minigames/sprint.test.ts checks)
export const FALSE_START_MS = 500;    // a false-starter's runner leaves this long after the gun
export const FINAL_BANNER_MS = 2000;

export const TRACK_M = 100;
export const OVERRUN_M = 12;          // the track goes on past the line, for the slowing down

export const windowStart = (k: number): number => FIRST_WINDOW + k * WINDOW_MS;

export interface RaceTimes {
  start: number;   // the window opens: ON YOUR MARKS
  set: number;     // SET
  gun: number;
  cutoff: number;  // gun + CUTOFF_MS
  end: number;     // the next window opens (the last race: the end of the round)
}

// The same on every phone and on the stage. Only the gun's delay is seeded.
export function buildSchedule(seed: number): RaceTimes[] {
  const rng = createRng(seed);
  const out: RaceTimes[] = [];
  for (let k = 0; k < RACES; k++) {
    const start = windowStart(k);
    const set = start + SET_AFTER_MS;
    const gun = set + GUN_MIN_MS + rng.int(GUN_SPAN_MS + 1);
    out.push({ start, set, gun, cutoff: gun + CUTOFF_MS, end: start + WINDOW_MS });
  }
  return out;
}

// Which race's window game time t is in (0..2; before the first it is 0, the last runs on to the end of the round).
export function raceAt(t: number): number {
  return Math.min(RACES - 1, Math.max(0, Math.floor((t - FIRST_WINDOW + 1e-6) / WINDOW_MS)));
}

// ---------------------------------------------------------------- the stride model: gears
// Five gears, each a fixed stride period (ms) and a target speed (m/s). Within a gear the beat is steady, so a player
// can lock on to it. One slip is forgiven and the first stride after a shift is free (see shiftDown). Tuned in test/minigames/sprint.test.ts:
// all perfect about 8 s, all good about 9 s, a newcomer (three beats in four) about 10.5 s, and mashing slower than
// 15 s a race at any rate.
export const GEAR_PERIOD = [520, 440, 370, 310, 270] as const;
export const GEAR_SPEED = [10, 11.5, 12.2, 12.6, 13] as const;
export const GEARS = GEAR_PERIOD.length;
export const TOP_GEAR = GEARS - 1;
export const FLY_PERIOD = 250;
export const FLY_SPEED = 17;
export const TOP_SPEED = FLY_SPEED;   // the speed bar's full scale
export const EASE = 0.6;               // each stride the speed covers this part of the gap to the gear's target
export const START_SPEED = 4;            // m/s the instant the runner leaves the blocks
export const SHIFT_HITS = 3;          // hits in a row (good or perfect) to shift up a gear
export const FLY_PERFECTS = 6;        // perfects in a row, once in top gear: FLYING
export const WINDOW_GOOD = [80, 70, 60] as const; // a press within this of the beat is a hit (race 1 is the forgiving one, race 3 the tightest)
export const WINDOW_PERFECT = 25;
export const MISS_DECAY = 0.88;       // a beat with no press: speed x this, and the run of hits is gone
export const STUMBLE_FACTOR = 0.85;   // a press outside the window, or a second one in it: speed x this
export const STUMBLE_MS = 380;        // the stumble pose (cosmetic)
export const DIP_M = 2;               // the dip at the line: the last 2 m (cosmetic)

export const beatWindow = (k: number): number => WINDOW_GOOD[Math.min(k, RACES - 1)]!;
export const periodOf = (gear: number, flying: boolean): number => (flying ? FLY_PERIOD : GEAR_PERIOD[Math.min(TOP_GEAR, Math.max(0, gear))]!);
export const targetOf = (gear: number, flying: boolean): number => (flying ? FLY_SPEED : GEAR_SPEED[Math.min(TOP_GEAR, Math.max(0, gear))]!);
export const dnfTime = (dist: number): number => Math.round(CUTOFF_MS + 150 * Math.max(0, TRACK_M - dist));

// The par runner (S5): the opponent character in the lane behind yours, PAR_RACE_MS a race, from the gun. A smooth
// start: d = V (t - T0 (1 - e^(-t/T0))), with V chosen so that it is exactly 100 m at PAR_RACE_MS.
export const PAR_TOTAL_MS = 31000;                // the weak player's median total (a newcomer who lands three beats in four), rounded to 0.1 s
export const PAR_RACE_MS = PAR_TOTAL_MS / RACES;  // a third, about 10.3 s
const PAR_T0 = 1.6;
const PAR_V = TRACK_M / (PAR_RACE_MS / 1000 - PAR_T0 * (1 - Math.exp(-PAR_RACE_MS / 1000 / PAR_T0)));
export function parDistance(msSinceGun: number): number {
  if (msSinceGun <= 0) return 0;
  const t = msSinceGun / 1000;
  const d = PAR_V * (t - PAR_T0 * (1 - Math.exp(-t / PAR_T0)));
  if (d < TRACK_M) return d;
  // past the line it eases off for a few metres, like everyone
  const over = (msSinceGun - PAR_RACE_MS) / 1000;
  return TRACK_M + Math.min(OVERRUN_M - 2, 7 * Math.min(1, over / 1.2) * (1 - 0.5 * Math.min(1, over / 1.2)) * 1.4);
}

// ---------------------------------------------------------------- pose codes (on the wire, in ghosts)
export const POSE = { marks: 0, set: 1, start: 2, run: 3, stumble: 4, dip: 5, idle: 6, cheer: 7, slump: 8 } as const;
export type PoseCode = (typeof POSE)[keyof typeof POSE];
export const POSE_ANIM = ['sprintMarks', 'sprintSet', 'sprintStart', 'run', 'stumble', 'dip', 'idle', 'cheer', 'slump'] as const;
export type PoseAnim = (typeof POSE_ANIM)[number];

// ---------------------------------------------------------------- the state
export type Mode = 'wait' | 'run' | 'done';
export type Tone = 'good' | 'warn' | 'bad';

export interface RaceState {
  k: number;
  mode: Mode;
  falseStart: boolean;
  startAt: number | null;   // when the runner left the blocks (the start press, or the gun + 500 after a false start)
  reaction: number | null;  // the start press minus the gun
  v: number;                // m/s
  gear: number;             // 0..4
  streak: number;           // hits in a row towards the next shift up
  slipDue: number | null;   // the beat that a stumble was already counted for: when it then goes by unpressed, that is the same slip
  freeLeft: number;         // free strides left after a gear change (1 after a shift up, 2 after a shift down): a slip on them costs nothing and does not count
  freeDir: 1 | -1;          // which shift made them free (NEW BEAT after an up-shift, SLOWER BEAT after a down-shift)
  lateDue: number | null;   // the beat that was just counted a miss: a press within lateHalf of it is that beat's late tap (LATE), not a stumble on the next one
  lateHalf: number;         // half the period of the gear the missed beat was in
  freeSpent: boolean;       // the free stride's one forgiven press has been used: a further press inside it is judged as on any stride
  lateFree: boolean;        // that miss was on a free stride (a late tap then costs nothing and is not red)
  slips: number;            // the slip pips: 1 after a forgiven slip (until FORGIVE_STRIDES strides have passed), 2 when a second slip came but a gear had just dropped
  downAt: number;           // `strides + stumbles` at the last down-shift (-Infinity: none): at most one down-shift in four strides
  failAt: number;           // `strides` when the last failure was forgiven (-Infinity: none): a second one within 4 strides costs a gear
  perfects: number;         // perfects in a row (six of them, in top gear, is FLYING)
  flying: boolean;
  flyAt: number;            // game time FLYING began or ended (cosmetic words), -Infinity before
  flyEvent: 'on' | 'off' | null;
  shiftAt: number;          // game time of the last gear change (cosmetic), -Infinity before
  shiftDir: 1 | -1;
  dist: number;             // m
  due: number | null;       // when the next beat is due (game ms)
  lastBeat: number | null;  // when the last beat was due (the marker sweeps from here)
  strides: number;          // beats resolved so far (hit or missed): drives the legs and the footprints
  hits: number;
  perfectHits: number;
  stumbles: number;
  stumbleAt: number;        // game time of the last stumble (cosmetic), -Infinity before one
  finishAt: number | null;  // when the line was crossed (or the cut-off)
  timeMs: number | null;
  dnf: boolean;
}

// A word label (T5), drawn from the game time `at`.
export interface Label {
  lines: string[];
  tone: Tone;
  at: number;
  race: number;
}

// What the meter flashes after a beat: PERFECT, GOOD, MISS, STUMBLE.
export interface Flash {
  text: string;
  tone: Tone | 'gold';
  at: number;
}

export interface SprintState {
  seed: number;
  sched: RaceTimes[];
  steps: number;
  t: number;                // game ms at the end of the last step
  clock: number;            // the time the rules have run to (a press can take it a little past t)
  k: number;                // the race whose window it is
  race: RaceState;
  times: Array<number | null>; // each race's time, once it is over (ms)
  dnfs: boolean[];
  total: number;            // the sum of the finished races
  everStarted: boolean;     // the player has made a start press or a stride at least once (the hint goes away)
  strideEver: boolean;      // ... a stride (a press after the start)
  strideCount: number;      // strides taken in the whole round (the hint goes away after three)
  inputAt: number;          // game time of the last press (for bringing the hint back)
  labels: Label[];
  flash: Flash | null;
  phase: 'play' | 'done';
  doneAt: number | null;    // when the last race ended
}

export type SprintEvent =
  | { kind: 'false'; race: number; at: number }
  | { kind: 'start'; race: number; at: number; reaction: number }
  | { kind: 'hit'; race: number; at: number; perfect: boolean; err: number }
  | { kind: 'miss'; race: number; at: number }
  | { kind: 'stumble'; race: number; at: number }
  | { kind: 'late'; race: number; at: number }
  | { kind: 'shift'; race: number; at: number; gear: number; dir: 1 | -1 }
  | { kind: 'flying'; race: number; at: number; on: boolean }
  | { kind: 'finish'; race: number; at: number; ms: number; dnf: boolean };

function freshRace(k: number): RaceState {
  return {
    k, mode: 'wait', falseStart: false, startAt: null, reaction: null, v: 0, gear: 0, streak: 0, slipDue: null, freeLeft: 0, freeDir: 1, lateDue: null, lateHalf: 0, lateFree: false, freeSpent: false, slips: 0, downAt: -Infinity, failAt: -Infinity, perfects: 0, flying: false,
    flyAt: -Infinity, flyEvent: null, shiftAt: -Infinity, shiftDir: 1, dist: 0, due: null, lastBeat: null,
    strides: 0, hits: 0, perfectHits: 0, stumbles: 0, stumbleAt: -Infinity, finishAt: null, timeMs: null, dnf: false,
  };
}

export function createState(seed: number): SprintState {
  return {
    seed, sched: buildSchedule(seed), steps: 0, t: 0, clock: 0, k: 0, race: freshRace(0),
    times: Array<number | null>(RACES).fill(null), dnfs: Array<boolean>(RACES).fill(false), total: 0,
    everStarted: false, strideEver: false, strideCount: 0, inputAt: 0, labels: [], flash: null, phase: 'play', doneAt: null,
  };
}

const sumTimes = (s: SprintState): number => s.times.reduce<number>((n, v) => n + (v ?? 0), 0);

function say(s: SprintState, lines: string[], tone: Tone, at: number, race: number): void {
  s.labels.push({ lines, tone, at, race });
  if (s.labels.length > 6) s.labels.shift();
}

// The race the state is in, finished already if the player's own result for it has been heard (a reload).
function openRace(s: SprintState, k: number): void {
  s.k = k;
  s.race = freshRace(k);
  const known = s.times[k];
  if (known !== null && known !== undefined) markDone(s, s.race, known, known >= CUTOFF_MS && s.dnfs[k] === true);
}

function markDone(s: SprintState, r: RaceState, ms: number, dnf: boolean): void {
  r.mode = 'done';
  r.timeMs = ms;
  r.dnf = dnf;
  r.finishAt = s.sched[r.k]!.gun + (dnf ? CUTOFF_MS : ms);
  r.dist = dnf ? r.dist : TRACK_M;
  r.v = r.v || 0;
  s.times[r.k] = ms;
  s.dnfs[r.k] = dnf;
  s.total = sumTimes(s);
}

// ---------------------------------------------------------------- gears
function endFlying(r: RaceState, at: number, out: SprintEvent[]): void {
  if (!r.flying) return;
  r.flying = false;
  r.flyAt = at;
  r.flyEvent = 'off';
  r.perfects = 0;
  out.push({ kind: 'flying', race: r.k, at, on: false });
}

// A miss or a stumble: FLYING is lost and the run of hits is gone. The gear drops only when this is the second failure
// within FORGIVE_STRIDES strides: one slip is forgiven (a newcomer who slips now and then is not stuck in low gears).
export const FORGIVE_STRIDES = 4;
export const FREE_AFTER_UP = 1;    // strides a slip costs nothing on, after a shift up (NEW BEAT)
export const FREE_AT_START = 2;    // strides a slip costs nothing on after the start press, in race 1 only
export const FREE_AFTER_DOWN = 2;  // and after a shift down (SLOWER BEAT): the beat slows, so taps on the old rhythm land early
// A free stride (the first after any shift) never counts. At most one down-shift in any four strides.
function shiftDown(_s: SprintState, r: RaceState, at: number, out: SprintEvent[]): void {
  endFlying(r, at, out);
  r.streak = 0;
  r.perfects = 0;
  const pos = r.strides + r.stumbles; // strides resolved, stumbles included
  if (pos - r.failAt > FORGIVE_STRIDES) {
    r.failAt = pos; // the first failure: forgiven
    r.slips = 1;
    return;
  }
  r.failAt = pos; // a second failure close behind: the gear drops, unless one dropped within the last four strides
  if (pos - r.downAt <= FORGIVE_STRIDES) {
    r.slips = 2;
    return;
  }
  r.downAt = pos;
  r.slips = 0;
  r.failAt = -Infinity; // the pips are clear again
  if (r.gear > 0) {
    r.gear--;
    r.shiftAt = at;
    r.shiftDir = -1;
    r.freeLeft = FREE_AFTER_DOWN;
    r.freeDir = -1;
    out.push({ kind: 'shift', race: r.k, at, gear: r.gear, dir: -1 });
  }
}

// ---------------------------------------------------------------- running the race
type Ev =
  | { kind: 'startRun'; at: number }
  | { kind: 'miss'; at: number }
  | { kind: 'finish'; at: number }
  | { kind: 'cutoff'; at: number }
  | { kind: 'next'; at: number };

function nextEvent(s: SprintState): Ev | null {
  const r = s.race;
  const sched = s.sched[r.k]!;
  let best: Ev | null = null;
  const offer = (e: Ev): void => {
    if (e.at < s.clock) e = { ...e, at: s.clock } as Ev;
    if (!best || e.at < best.at) best = e;
  };
  if (r.mode === 'done') {
    if (r.k < RACES - 1) offer({ kind: 'next', at: s.sched[r.k + 1]!.start });
    return best;
  }
  if (r.mode === 'wait' && r.falseStart) offer({ kind: 'startRun', at: sched.gun + FALSE_START_MS });
  if (r.mode === 'run') {
    if (r.v > 0) offer({ kind: 'finish', at: s.clock + ((TRACK_M - r.dist) / r.v) * 1000 });
    if (r.due !== null) offer({ kind: 'miss', at: r.due + beatWindow(r.k) });
  }
  // ties go to the finish: at the cut-off a runner on the line has finished
  const cut: Ev = { kind: 'cutoff', at: sched.cutoff };
  if (!best || cut.at < (best as Ev).at) best = cut;
  return best;
}

function integrate(s: SprintState, to: number): void {
  const r = s.race;
  if (r.mode === 'run' && to > s.clock) r.dist = Math.min(TRACK_M, r.dist + (r.v * (to - s.clock)) / 1000);
  s.clock = Math.max(s.clock, to);
}

function endRace(s: SprintState, out: SprintEvent[], at: number, ms: number, dnf: boolean): void {
  const r = s.race;
  markDone(s, r, ms, dnf);
  r.finishAt = at;
  if (dnf) r.dist = Math.min(r.dist, TRACK_M - 1e-6);
  out.push({ kind: 'finish', race: r.k, at, ms, dnf });
  say(s, dnf ? ['NO FINISH', `${Math.max(1, Math.ceil(TRACK_M - r.dist))} M SHORT`, (ms / 1000).toFixed(2)] : [(ms / 1000).toFixed(2)], dnf ? 'bad' : ms <= PAR_RACE_MS ? 'good' : 'warn', at, r.k);
  if (r.k === RACES - 1) {
    s.phase = 'done';
    s.doneAt = at;
  }
}

function process(s: SprintState, e: Ev, out: SprintEvent[]): void {
  const r = s.race;
  const sched = s.sched[r.k]!;
  switch (e.kind) {
    case 'startRun':
      r.mode = 'run';
      r.startAt = e.at;
      r.reaction = null;
      r.v = START_SPEED;
      r.lastBeat = e.at;
      r.due = e.at + periodOf(r.gear, false);
      out.push({ kind: 'start', race: r.k, at: e.at, reaction: FALSE_START_MS });
      break;
    case 'miss': {
      // The beat has gone by with no press: speed decays, the next beat is a period after this one.
      const free = r.freeLeft > 0 || r.slipDue === r.due;
      const onFree = r.freeLeft > 0;
      if (r.freeLeft > 0) r.freeLeft--;
      r.freeSpent = false;
      r.lateDue = r.due; // a press just after this window is this beat's late tap
      r.lateHalf = periodOf(r.gear, r.flying) / 2;
      r.lateFree = free;
      if (!free) {
        r.v *= MISS_DECAY;
        shiftDown(s, r, e.at, out);
      }
      r.lastBeat = r.due;
      r.due = r.due! + periodOf(r.gear, r.flying);
      r.strides++;
      s.flash = onFree ? { text: 'FREE', tone: 'warn', at: e.at } : { text: 'MISSED', tone: 'bad', at: e.at };
      out.push({ kind: 'miss', race: r.k, at: e.at });
      break;
    }
    case 'finish':
      r.dist = TRACK_M;
      endRace(s, out, e.at, Math.round(e.at - sched.gun), false);
      break;
    case 'cutoff':
      endRace(s, out, e.at, dnfTime(r.dist), true);
      break;
    case 'next':
      openRace(s, r.k + 1);
      break;
  }
}

// Run the rules up to game time `to`, in order, whatever happens on the way.
// `beforeMiss`: a press made at the very millisecond a beat's window closes is still inside it (the miss waits).
function runTo(s: SprintState, to: number, out: SprintEvent[], beforeMiss = false): void {
  for (let guard = 0; guard < 400; guard++) {
    if (s.clock >= to) return;
    const e = nextEvent(s);
    if (!e || e.at > to || (beforeMiss && e.kind === 'miss' && e.at === to)) {
      integrate(s, to);
      return;
    }
    integrate(s, e.at);
    process(s, e, out);
  }
}

// One fixed step. Returns what happened, in order.
export function step(s: SprintState, _dtMs = STEP_MS): SprintEvent[] {
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const out: SprintEvent[] = [];
  if (s.phase === 'done' && s.race.mode === 'done') {
    s.clock = Math.max(s.clock, s.t);
    return out;
  }
  runTo(s, s.t, out);
  return out;
}

// A press at game time `at` (the touch's own time): the start, a false start, a stride or a stumble.
export function press(s: SprintState, at: number): SprintEvent[] {
  const out: SprintEvent[] = [];
  if (at > s.clock) runTo(s, at, out, true);
  const r = s.race;
  const sched = s.sched[r.k]!;
  const when = Math.max(at, s.clock);
  if (r.mode === 'done' || when < sched.set) return out;
  s.inputAt = when;
  if (r.mode === 'wait') {
    if (when < sched.gun) {
      if (!r.falseStart) {
        r.falseStart = true;
        s.everStarted = true;
        say(s, ['FALSE START', '+0.5s'], 'bad', when, r.k);
        out.push({ kind: 'false', race: r.k, at: when });
      }
      return out;
    }
    if (r.falseStart) return out; // already counted: nothing to press for the start
    r.mode = 'run';
    r.startAt = when;
    r.reaction = when - sched.gun;
    r.v = START_SPEED;
    r.lastBeat = when;
    r.due = when + periodOf(r.gear, false);
    if (r.k === 0) {
      r.freeLeft = FREE_AT_START; // race 1 opens gently: the first strides are free, as after a shift
      r.freeDir = 1;
    }
    s.everStarted = true;
    out.push({ kind: 'start', race: r.k, at: when, reaction: r.reaction });
    return out;
  }
  // running: judged against the beat that is due
  s.strideEver = true;
  s.strideCount++;
  const free = r.freeLeft > 0 && !r.freeSpent; // one press a free stride is forgiven, not a burst. The free strides end when the stride does (a hit), not on a stumble: the beat stays due
  if (r.lateDue !== null) {
    // The beat that was just counted a miss: a press shortly after its window is that beat's late tap. One slip (the
    // miss), no stumble on top, never a second slip on the next beat.
    const since = when - r.lateDue;
    const lateFree = r.lateFree;
    r.lateDue = null;
    if (since > beatWindow(r.k) && since < r.lateHalf) {
      s.flash = { text: 'LATE', tone: lateFree ? 'warn' : 'bad', at: when };
      out.push({ kind: 'late', race: r.k, at: when });
      return out;
    }
  }
  const err = when - r.due!;
  if (Math.abs(err) <= beatWindow(r.k)) {
    const perfect = Math.abs(err) <= WINDOW_PERFECT;
    r.hits++;
    if (perfect) r.perfectHits++;
    // a hit: the streak grows and three in a row shift up. The run of perfects counts through the shifts, so a
    // runner who has been perfect all the way is FLYING the moment top gear is reached.
    if (r.freeLeft > 0) r.freeLeft--;
    r.freeSpent = false;
    r.streak++;
    if (perfect) r.perfects++;
    else {
      endFlying(r, when, out);
      r.perfects = 0;
    }
    if (r.streak >= SHIFT_HITS && r.gear < TOP_GEAR) {
      r.gear++;
      r.streak = 0;
      r.shiftAt = when;
      r.shiftDir = 1;
      r.freeLeft = FREE_AFTER_UP;
      r.freeDir = 1;
      out.push({ kind: 'shift', race: r.k, at: when, gear: r.gear, dir: 1 });
    }
    if (r.gear === TOP_GEAR && !r.flying && r.perfects >= FLY_PERFECTS) {
      r.flying = true;
      r.flyAt = when;
      r.flyEvent = 'on';
      out.push({ kind: 'flying', race: r.k, at: when, on: true });
    }
    r.v += (targetOf(r.gear, r.flying) - r.v) * EASE;
    r.lastBeat = r.due;
    r.due = r.due! + periodOf(r.gear, r.flying);
    r.strides++;
    s.flash = { text: perfect ? 'PERFECT' : 'GOOD', tone: perfect ? 'gold' : 'good', at: when };
    out.push({ kind: 'hit', race: r.k, at: when, perfect, err });
  } else {
    if (!free) r.v *= STUMBLE_FACTOR;
    r.stumbles++;
    r.stumbleAt = when;
    if (free) r.freeSpent = true;
    if (!free) shiftDown(s, r, when, out);
    r.slipDue = r.due;
    s.flash = free ? { text: 'FREE', tone: 'warn', at: when } : { text: 'STUMBLE', tone: 'bad', at: when };
    out.push({ kind: 'stumble', race: r.k, at: when });
  }
  return out;
}

// Your own finished race, heard on the channel (the echo of what was sent, or the replay after a reload).
// A race that is already over here is left as it is.
export function restore(s: SprintState, race: number, ms: number): void {
  const k = race - 1;
  if (!Number.isInteger(k) || k < 0 || k >= RACES || !Number.isFinite(ms)) return;
  if (s.times[k] !== null) return;
  const dnf = ms >= CUTOFF_MS;
  s.times[k] = Math.round(ms);
  s.dnfs[k] = dnf;
  s.total = sumTimes(s);
  if (s.k === k && s.race.mode !== 'done') markDone(s, s.race, Math.round(ms), dnf);
  if (k === RACES - 1) {
    s.phase = 'done';
    s.doneAt = s.sched[k]!.gun + Math.min(ms, CUTOFF_MS);
  }
}

// What the round is worth if it ended now: the finished races, the one in progress as a cut-off would count it,
// the others not yet run as the worst they can be.
export function score(s: SprintState): number {
  let total = 0;
  for (let k = 0; k < RACES; k++) {
    const known = s.times[k];
    if (known !== null && known !== undefined) total += known;
    else if (k === s.k) total += dnfTime(s.race.dist);
    else total += dnfTime(0);
  }
  return Math.round(total);
}

// ---------------------------------------------------------------- what the runner looks like
export interface RunnerView {
  dist: number;     // metres, the overrun after the line included
  pose: PoseCode;
  animT: number;    // ms into the pose's animation
}

// Past the line the runner slows to a stop over about 1.2 s and then stands.
const SLOW_MS = 1200;
export function overrun(v: number, sinceMs: number): number {
  const a = Math.min(sinceMs, SLOW_MS) / SLOW_MS;
  return Math.min(OVERRUN_M - 2, v * (SLOW_MS / 1000) * (a - 0.5 * a * a));
}

export const RUN_STEP_MS = 240; // the run cycle's time per stride (two strides to a cycle of six frames of 80 ms)

// The runner's pose and place at game time t. `better` says whether anyone known to have finished this race was
// faster (the finish is a slump then, a cheer otherwise).
export function runnerView(s: SprintState, t: number, better: boolean): RunnerView {
  const r = s.race;
  const sched = s.sched[r.k]!;
  if (r.mode === 'wait') {
    if (t < sched.set) return { dist: 0, pose: POSE.marks, animT: 0 };
    return { dist: 0, pose: POSE.set, animT: t - sched.set };
  }
  if (r.mode === 'run') {
    const since = t - (r.startAt ?? t);
    if (r.dist >= TRACK_M - DIP_M) return { dist: r.dist, pose: POSE.dip, animT: 0 };
    if (t - r.stumbleAt < STUMBLE_MS) return { dist: r.dist, pose: POSE.stumble, animT: t - r.stumbleAt };
    if (since < 180) return { dist: r.dist, pose: POSE.start, animT: since };
    return { dist: r.dist, pose: POSE.run, animT: strideClock(r, t) };
  }
  // done
  const at = r.finishAt ?? sched.gun;
  const since = Math.max(0, t - at);
  if (r.dnf) return { dist: r.dist, pose: POSE.slump, animT: since };
  const speed = r.v > 0 ? r.v : 8;
  const dist = TRACK_M + overrun(speed, since);
  if (since < 400) return { dist, pose: POSE.dip, animT: since };
  return { dist, pose: better ? POSE.slump : POSE.cheer, animT: since - 400 };
}

// The legs follow your beat: half a cycle per stride, advancing smoothly between beats.
export function strideClock(r: RaceState, t: number): number {
  if (r.lastBeat === null || r.due === null) return t;
  const span = Math.max(1, r.due - r.lastBeat);
  const f = Math.min(1, Math.max(0, (t - r.lastBeat) / span));
  return (r.strides + f) * RUN_STEP_MS;
}

// ---------------------------------------------------------------- results on the channel
// ['s', race] when you false-start; ['f', race, ms, total] when a race is over (or cut off). Race is 1..3.
export const FALSE_TAG = 's';
export const FINISH_TAG = 'f';

export const finishMessage = (race: number, ms: number, total: number): unknown[] => [FINISH_TAG, race, ms, total];

export interface ParsedFinish {
  race: number; // 1..3
  ms: number;
  total: number;
}

export function parseFinish(data: unknown): ParsedFinish | null {
  if (!Array.isArray(data) || data[0] !== FINISH_TAG) return null;
  const [, race, ms, total] = data;
  if (typeof race !== 'number' || typeof ms !== 'number' || typeof total !== 'number') return null;
  if (!Number.isInteger(race) || race < 1 || race > RACES || !Number.isFinite(ms) || !Number.isFinite(total)) return null;
  return { race, ms: Math.round(ms), total: Math.round(total) };
}

// The strip, the leaderboards and the stage: a player's score is the total of their latest finished race, `29.8`.
export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const f = parseFinish(m.data);
    if (!f) return undefined;
    if (prev && (prev.attempts ?? 0) > f.race) return undefined; // an older race's result arriving late
    return { score: f.total, text: (f.total / 1000).toFixed(1), attempts: f.race, done: f.race >= RACES };
  },
};

// Every player's time in every race, from the same stream: the photo finish, and who is faster than you.
export class RaceBook {
  private times = new Map<string, Array<number | null>>();

  push(m: GameMessage): boolean {
    const f = parseFinish(m.data);
    if (!f) return false;
    let row = this.times.get(m.from);
    if (!row) this.times.set(m.from, (row = Array<number | null>(RACES).fill(null)));
    if (row[f.race - 1] !== null) return false;
    row[f.race - 1] = f.ms;
    return true;
  }

  time(id: string, race: number): number | null {
    return this.times.get(id)?.[race] ?? null;
  }

  // Who has a time in this race, fastest first.
  places(race: number): Array<{ id: string; ms: number }> {
    const out: Array<{ id: string; ms: number }> = [];
    for (const [id, row] of this.times) if (row[race] !== null && row[race] !== undefined) out.push({ id, ms: row[race]! });
    return out.sort((a, b) => a.ms - b.ms);
  }

  count(race: number): number {
    return this.places(race).length;
  }

  // Is anyone known to have beaten `ms` in this race?
  beatenBy(race: number, ms: number, except: string): boolean {
    for (const [id, row] of this.times) if (id !== except && row[race] !== null && row[race] !== undefined && row[race]! < ms) return true;
    return false;
  }
}

// A rival's place in a race in progress, as one number the stage can order by: the time so far plus the distance
// left at an even pace (everyone the same, so the order is the order on the track); a finished race counts as it was.
export const PACE_MS_PER_M = 80;
export function liveScore(finishedTotal: number, sinceGunMs: number, dist: number): number {
  return Math.round(finishedTotal + Math.max(0, sinceGunMs) + Math.max(0, TRACK_M - dist) * PACE_MS_PER_M);
}

// CUT-OFF IN n: said only when the race is in danger, that is the projected race time is within a second of the
// cut-off (or there is no pace to project from) and the last 3 s are running. A runner on course for 10.7 s is not told.
export const CUTOFF_WARN_MS = 3000;
export const CUTOFF_MARGIN_MS = 1000;
export function cutoffWarning(leftMs: number, projectedMs: number | null): boolean {
  return leftMs > 0 && leftMs <= CUTOFF_WARN_MS && (projectedMs === null || projectedMs > CUTOFF_MS - CUTOFF_MARGIN_MS);
}

// One quantity per board row, the same on the stage and on every phone: the total over the races so far, as it stands.
// A runner who has finished the race shows their result total; one still running shows the projected total (the
// total before the race, the time so far and the distance left at an even pace: `liveScore`), a tentative row that
// never shares a place. The text is that same number, so the rows are always in the order of their text. Race 1's
// total before is nothing, so a running row there is the projected race time.
export interface BoardEntry {
  score: number | null;
  text: string;
  tentative: boolean;
}
export function boardEntry(before: number | null, done: number | null, sinceGunMs: number, dist: number | null): BoardEntry {
  if (before === null) return { score: null, text: '--', tentative: false };
  if (done !== null) {
    const total = before + done;
    return { score: total, text: (total / 1000).toFixed(1), tentative: false };
  }
  if (dist === null) return { score: null, text: '--', tentative: false };
  const live = liveScore(before, sinceGunMs, dist);
  return { score: live, text: (live / 1000).toFixed(1), tentative: true };
}

// A race in progress as it looks now: the time so far plus the distance left at the pace of the last second. The same
// estimate is made for you and for every rival (from their ghosts), so the strip and the stage can order them. `null`
// until there is a pace to go on.
export const PROJECT_FROM_M = 15;
export function projectRace(sinceGunMs: number, dist: number, pace: number | null): number | null {
  if (dist >= TRACK_M) return Math.round(sinceGunMs);
  if (sinceGunMs <= 0 || pace === null || pace < 0.5 || dist < PROJECT_FROM_M) return null; // too early to say
  return Math.round(sinceGunMs + ((TRACK_M - dist) / pace) * 1000);
}

// Keeps the last second or so of (time, distance) for one runner: their pace is the slope.
export class PaceTracker {
  private pts: Array<[number, number]> = [];
  sample(t: number, d: number): void {
    const last = this.pts[this.pts.length - 1];
    if (last && t < last[0]) this.pts = [];
    if (!last || t - last[0] >= 50 || t < last[0]) this.pts.push([t, d]);
    while (this.pts.length > 2 && t - this.pts[1]![0] > 1000) this.pts.shift();
  }
  pace(): number | null {
    const a = this.pts[0];
    const b = this.pts[this.pts.length - 1];
    if (!a || !b || b[0] - a[0] < 400) return null;
    return (b[1] - a[1]) / ((b[0] - a[0]) / 1000);
  }
  reset(): void {
    this.pts = [];
  }
}

// A gap in ms as the strip says it: `0.41s`.
export const gapText = (diffMs: number): string => `${(Math.abs(diffMs) / 1000).toFixed(2)}s`;
