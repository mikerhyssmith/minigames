import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage } from '../../src/minigames/types';
import {
  CUTOFF_MS, FALSE_START_MS, FLY_PERFECTS, FLY_PERIOD, FLY_SPEED, GEAR_PERIOD, GEAR_SPEED, MISS_DECAY, PAR_RACE_MS, PAR_TOTAL_MS, RACES,
  RaceBook, SHIFT_HITS, STEP_MS, STUMBLE_FACTOR, TOP_GEAR, WINDOW_MS, buildSchedule, beatWindow, createState, dnfTime, finishMessage,
  PaceTracker, parDistance, parseFinish, periodOf, press, projectRace, raceAt, restore, resultSpec, runnerView, score, step, windowStart, POSE, START_SPEED,
  type SprintEvent, type SprintState,
} from '../../src/minigames/sprint/logic';

// ---------------------------------------------------------------- a player at the touch screen
// `policy` is asked after every step for the next press time it intends (cached per beat); presses go in at their own
// time, between steps, exactly as the phone's touch handler does.
type Policy = (s: SprintState, rng: ReturnType<typeof createRng>) => number | null;

function play(seed: number, policy: Policy, seedRng = seed, until = 46000): { s: SprintState; events: SprintEvent[] } {
  const s = createState(seed);
  const rng = createRng(seedRng + 99);
  const events: SprintEvent[] = [];
  let key = '';
  let target: number | null = null;
  const n = Math.round(until / STEP_MS);
  for (let i = 0; i < n; i++) {
    const k = `${s.k}/${s.race.mode}/${s.race.due}/${s.race.falseStart}`;
    if (k !== key) {
      key = k;
      target = policy(s, rng);
    }
    const t1 = ((s.steps + 1) * 1000) / 60;
    for (let guard = 0; target !== null && target <= t1 && guard < 4; guard++) {
      events.push(...press(s, Math.max(target, s.clock)));
      key = ''; // the state changed: ask again
      const k2 = `${s.k}/${s.race.mode}/${s.race.due}/${s.race.falseStart}`;
      key = k2;
      target = policy(s, rng);
    }
    events.push(...step(s));
  }
  return { s, events };
}

const never: Policy = () => null;
// Presses on the beat with `jitter` ms of error, after `reaction` ms.
const runner = (reaction: number, jitter: number): Policy => (s, rng) => {
  const r = s.race;
  const sc = s.sched[s.k]!;
  if (r.mode === 'wait') return r.falseStart ? null : sc.gun + reaction;
  if (r.mode === 'run' && r.due !== null) return r.due + (rng.next() * 2 - 1) * jitter;
  return null;
};
// A newcomer who presses a share `p` of the beats, scattered up to +-60 ms, and jumps the gun in about one race in three.
const newcomer = (p: number): Policy => (s, rng) => {
  const r = s.race;
  const sc = s.sched[s.k]!;
  if (r.mode === 'wait') {
    if (r.falseStart) return null;
    if (rng.next() < 1 / 3) return sc.gun - 20 - rng.next() * 180;
    return sc.gun + 250 + rng.next() * 150;
  }
  if (r.mode === 'run' && r.due !== null) return rng.next() < p ? r.due + (rng.next() * 2 - 1) * 60 : null;
  return null;
};
const weak = newcomer(0.75); // three beats in four
const newcomer60 = newcomer(0.6);
const player90 = newcomer(0.9);
// A masher: taps from the gun at a steady `rate` taps a second, whatever the beat.
const mash = (rate: number): Policy => (s) => {
  const r = s.race;
  const sc = s.sched[s.k]!;
  if (r.mode === 'wait') return r.falseStart ? null : sc.gun + 0.001;
  return Math.max(s.clock, s.t) + 1000 / rate;
};
const MASH_RATES = [5, 8, 10, 12.5, 16.7];
// Every press on the beat, `late` ms after it.
const steady = (late: number): Policy => (s) => {
  const r = s.race;
  if (r.mode === 'wait') return s.sched[s.k]!.gun + 180;
  return r.due !== null ? r.due + late : null;
};
const strong = runner(180, 35);

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;


it('dist', () => {
  for (const [name, pol] of [['p60', newcomer60], ['p75', weak]] as const) {
    const rows: number[][] = [[], [], []];
    for (let seed = 1; seed <= 120; seed++) {
      const r = play(seed, pol, seed).s;
      r.times.forEach((t, k) => rows[k]!.push(t as number));
    }
    for (let k = 0; k < 3; k++) { const a = rows[k]!.sort((x, y) => x - y); console.log(name, 'race', k, 'p10', a[12], 'p50', a[60], 'p80', a[96], 'p90', a[108], 'dnf', a.filter((x) => x >= 12000).length); }
  }
});
