import { describe, expect, it } from 'vitest';
import { edgeChip, screenX } from '../../src/minigames/sprint/draw';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rankRows, type RivalRow } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage } from '../../src/minigames/types';
import {
  CUTOFF_MS, FALSE_START_MS, FLY_PERFECTS, FLY_PERIOD, FLY_SPEED, GEAR_PERIOD, GEAR_SPEED, MISS_DECAY, PAR_RACE_MS, PAR_TOTAL_MS, RACES,
  RaceBook, SHIFT_HITS, STEP_MS, STUMBLE_FACTOR, TOP_GEAR, WINDOW_MS, buildSchedule, beatWindow, createState, dnfTime, finishMessage,
  PaceTracker, boardEntry, cutoffWarning, liveScore, parDistance, parseFinish, periodOf, press, projectRace, raceAt, restore, resultSpec, runnerView, score, step, windowStart, POSE, START_SPEED,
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
// A masher: taps from the gun at `rate` taps a second, whatever the beat. A hand is never exactly periodic.
const MASH_JITTER_MS = 15; // a hand is never exactly periodic: +-15 ms per press, from the seed
const mash = (rate: number): Policy => (s, rng) => {
  const r = s.race;
  const sc = s.sched[s.k]!;
  if (r.mode === 'wait') return r.falseStart ? null : sc.gun + 0.001;
  return Math.max(s.clock, s.t) + 1000 / rate + (rng.next() * 2 - 1) * MASH_JITTER_MS;
};
// The clockwork masher: exactly periodic, no jitter at all.
const clockworkMash = (rate: number): Policy => (s) => {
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
// A press just after every window closes: the late tap, every beat. It must not gain anything.
const afterWindow = (extra: number): Policy => (s) => {
  const r = s.race;
  if (r.mode === 'wait') return s.sched[s.k]!.gun + 180;
  return r.due !== null ? r.due + beatWindow(r.k) + extra : null;
};
const strong = runner(180, 35);

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// ---------------------------------------------------------------- constants and meta
describe('100 metres and the rest of the build', () => {
  it('uses the kit step, the meta duration and the meta par', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['sprint']!;
    expect(PAR_TOTAL_MS).toBe(m.par);
    expect(PAR_TOTAL_MS).toBeCloseTo(RACES * PAR_RACE_MS, 6);
    expect(windowStart(RACES - 1) + WINDOW_MS).toBeLessThanOrEqual(m.durationMs);
    expect(formatScore('sprint', 29840)).toBe('29.84s');
    expect(m.scoring).toBe('lower-wins');
  });

  it('the par runner covers the track in exactly 10 s and starts smoothly', () => {
    expect(parDistance(0)).toBe(0);
    expect(parDistance(PAR_RACE_MS)).toBeCloseTo(100, 6);
    expect(parDistance(PAR_RACE_MS - 1)).toBeLessThan(100);
    expect(parDistance(1000)).toBeLessThan(5);
  });
});

// ---------------------------------------------------------------- the schedule
describe('schedule', () => {
  it('is the same for the same seed, with the stated windows, sets and cut-offs', () => {
    expect(buildSchedule(5)).toEqual(buildSchedule(5));
    for (let seed = 0; seed < 200; seed++) {
      const sch = buildSchedule(seed);
      expect(sch).toHaveLength(3);
      sch.forEach((r, k) => {
        expect(r.start).toBe(500 + 15000 * k);
        expect(r.set).toBe(r.start + 1500);
        expect(r.gun - r.set).toBeGreaterThanOrEqual(800);
        expect(r.gun - r.set).toBeLessThanOrEqual(1500);
        expect(r.cutoff).toBe(r.gun + CUTOFF_MS);
        expect(r.cutoff).toBeLessThanOrEqual(r.end);
        expect(r.end - r.start).toBe(15000);
      });
    }
    const delays = new Set(Array.from({ length: 50 }, (_, seed) => buildSchedule(seed)[0]!.gun - buildSchedule(seed)[0]!.set));
    expect(delays.size).toBeGreaterThan(10); // seeded, not a constant
  });

  it('raceAt follows the windows', () => {
    expect(raceAt(0)).toBe(0);
    expect(raceAt(14999)).toBe(0);
    expect(raceAt(15500)).toBe(1);
    expect(raceAt(30500)).toBe(2);
    expect(raceAt(46000)).toBe(2);
  });

  it('the window is wider in the first race, and the five gears are 520 to 270 ms with rising speeds', () => {
    expect([beatWindow(0), beatWindow(1), beatWindow(2)]).toEqual([80, 70, 60]);
    expect([...GEAR_SPEED]).toEqual([10, 11.5, 12.2, 12.6, 13]);
    expect([...GEAR_PERIOD]).toEqual([520, 440, 370, 310, 270]);
    expect(FLY_PERIOD).toBe(250);
    for (let g = 1; g < GEAR_SPEED.length; g++) expect(GEAR_SPEED[g]!).toBeGreaterThan(GEAR_SPEED[g - 1]!);
    expect(FLY_SPEED).toBeGreaterThan(GEAR_SPEED[TOP_GEAR]!);
    expect(periodOf(0, false)).toBe(520);
    expect(periodOf(TOP_GEAR, true)).toBe(250);
  });
});

// ---------------------------------------------------------------- the start
function atGun(seed = 3, k = 0): SprintState {
  const s = createState(seed);
  while (s.t < s.sched[k]!.set + 100) step(s);
  return s;
}

describe('the start', () => {
  it('ignores presses before SET', () => {
    const s = createState(3);
    expect(press(s, 600)).toEqual([]);
    expect(s.race.falseStart).toBe(false);
    expect(s.race.mode).toBe('wait');
  });

  it('a press between set and the gun is a false start: the runner leaves 500 ms after the gun, with nothing to press', () => {
    const s = atGun();
    const gun = s.sched[0]!.gun;
    const ev = press(s, gun - 100);
    expect(ev.map((e) => e.kind)).toEqual(['false']);
    expect(s.race.falseStart).toBe(true);
    expect(s.labels.at(-1)?.lines).toEqual(['FALSE START', '+0.5s']);
    expect(press(s, gun - 50)).toEqual([]); // counted once
    expect(press(s, gun + 100)).toEqual([]); // nothing to press for the start
    expect(s.race.mode).toBe('wait');
    while (s.t < gun + FALSE_START_MS + 40) step(s);
    expect(s.race.mode).toBe('run');
    expect(s.race.startAt).toBeCloseTo(gun + FALSE_START_MS, 6);
    expect(s.race.reaction).toBeNull();
  });

  it('the first press after the gun starts the runner and reaction counts in the race time', () => {
    const fast = play(3, runner(150, 0), 3, 30000).s.times[0]!;
    const slow = play(3, runner(400, 0), 3, 30000).s.times[0]!;
    expect(slow).toBeGreaterThan(fast + 150);
    const s = atGun();
    const gun = s.sched[0]!.gun;
    expect(press(s, gun + 200).map((e) => e.kind)).toEqual(['start']);
    expect(s.race.reaction).toBeCloseTo(200, 6);
  });

  it('a false start costs time against starting on the gun', () => {
    const jump = (s: SprintState): number | null => (s.race.mode === 'wait' && !s.race.falseStart && s.k === 0 ? s.sched[0]!.gun - 100 : runner(190, 0)(s, createRng(1)));
    const a = play(3, jump, 3, 30000).s.times[0]!;
    const b = play(3, runner(190, 0), 3, 30000).s.times[0]!;
    expect(a).toBeGreaterThan(b + 100);
  });
});

// ---------------------------------------------------------------- strides
describe('strides: the gears', () => {
  function started(k = 1): { s: SprintState; gun: number } {
    const s = atGun(3, k); // race 2: +-60 ms
    const gun = s.sched[k]!.gun;
    while (s.t < gun) step(s);
    press(s, gun + 100);
    return { s, gun };
  }
  // n presses on the beat, `off` ms late each
  const hits = (s: SprintState, n: number, off = 0): SprintEvent[] => {
    const out: SprintEvent[] = [];
    for (let i = 0; i < n; i++) out.push(...press(s, s.race.due! + off));
    return out;
  };

  it('starts in the first gear at a walking-pace start speed, the first beat one gear-0 period after the start press', () => {
    const { s, gun } = started();
    expect(s.race.gear).toBe(0);
    expect(s.race.v).toBe(START_SPEED);
    expect(s.race.due).toBeCloseTo(gun + 100 + 520, 6);
  });

  it('the speed eases towards the gear target a stride at a time: the drive is gradual, never a jump', () => {
    const { s } = started();
    const speeds = [s.race.v];
    for (let i = 0; i < 4; i++) {
      hits(s, 1);
      speeds.push(s.race.v);
    }
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]!);
    expect(speeds[1]!).toBeLessThan(GEAR_SPEED[0]! + 1e-9); // one stride covers part of the gap only
    expect(speeds[4]!).toBeLessThan(GEAR_SPEED[1]!);        // after four strides still short of the second gear's target
    expect(speeds[4]! - speeds[0]!).toBeLessThan(GEAR_SPEED[1]! - START_SPEED);
  });

  it('good and perfect hits do the same to the speed; only a run of perfects can fly', () => {
    const a = started();
    const b = started();
    const c = started();
    const ea = hits(a.s, 1, 0);
    const eb = hits(b.s, 1, 50);
    expect(ea[0]).toMatchObject({ kind: 'hit', perfect: true });
    expect(eb[0]).toMatchObject({ kind: 'hit', perfect: false });
    expect(a.s.race.v).toBeCloseTo(b.s.race.v, 9);
    expect(press(c.s, c.s.race.due! + 25)[0]).toMatchObject({ kind: 'hit', perfect: true });
    const d = started();
    expect(press(d.s, d.s.race.due! + 26)[0]).toMatchObject({ kind: 'hit', perfect: false });
  });

  it('three hits in a row shift up one gear; the beat is steady within a gear and changes only at the shift', () => {
    const { s } = started();
    const gaps: number[] = [];
    let shiftedAt = -1;
    for (let i = 0; i < 3 * SHIFT_HITS + 1; i++) {
      const before = s.race.due!;
      const ev = hits(s, 1, i % 2 ? 30 : -30);
      gaps.push(s.race.due! - before);
      if (ev.some((e) => e.kind === 'shift' && e.dir === 1) && shiftedAt < 0) shiftedAt = i;
    }
    expect(shiftedAt).toBe(SHIFT_HITS - 1);
    expect(gaps).toEqual([520, 520, 440, 440, 440, 370, 370, 370, 310, 310]);
    expect(s.race.gear).toBe(3);
  });

  it('a miss takes 12% off the speed and resets the run of hits, but one slip is forgiven: the gear stays', () => {
    const { s } = started();
    hits(s, SHIFT_HITS); // gear 1
    hits(s, 2);
    expect(s.race.streak).toBe(2);
    const v = s.race.v;
    const due = s.race.due!;
    while (s.t < due + beatWindow(1) + 40) step(s);
    expect(s.race.gear).toBe(1);
    expect(s.race.v).toBeCloseTo(v * MISS_DECAY, 9);
    expect(s.race.due).toBeCloseTo(due + 440, 6);
    expect(s.race.streak).toBe(0);
  });

  it('the second failure within four strides drops the gear (DOWN A GEAR); a failure after four clean strides is forgiven again', () => {
    const { s } = started();
    hits(s, SHIFT_HITS + 1); // gear 1, and the free stride after the shift is used up
    const miss = (): SprintEvent[] => {
      const out: SprintEvent[] = [];
      const due = s.race.due!;
      while (s.t < due + beatWindow(1) + 40) out.push(...step(s));
      return out;
    };
    expect(miss().some((e) => e.kind === 'shift')).toBe(false); // the first: forgiven
    hits(s, 1);
    const second = miss(); // two strides later: the second failure within four
    expect(second.some((e) => e.kind === 'shift' && e.dir === -1)).toBe(true);
    expect(s.race.gear).toBe(0);
    // four clean strides later a failure is a first one again
    hits(s, 5);
    const g = s.race.gear;
    expect(press(s, s.race.due! - 200).some((e) => e.kind === 'shift')).toBe(false);
    expect(s.race.gear).toBe(g);
  });

  it('a press outside the window is a stumble: speed x 0.85, the beat stays due; the second one in a row drops a gear', () => {
    const { s } = started();
    hits(s, SHIFT_HITS + 1); // gear 1; the free stride is used up
    expect(s.race.gear).toBe(1);
    const v = s.race.v;
    const due = s.race.due!;
    const ev = press(s, due - 200);
    expect(ev.some((e) => e.kind === 'stumble')).toBe(true);
    expect(ev.some((e) => e.kind === 'shift')).toBe(false); // forgiven
    expect(s.race.v).toBeCloseTo(v * STUMBLE_FACTOR, 9);
    expect(s.race.gear).toBe(1);
    expect(s.race.due).toBe(due);
    expect(runnerView(s, due - 190, false).pose).toBe(POSE.stumble);
    const again = press(s, due - 150);
    expect(again.some((e) => e.kind === 'shift' && e.dir === -1)).toBe(true);
    expect(s.race.gear).toBe(0);
    // in the first gear there is no gear lower
    press(s, due - 120);
    press(s, due - 100);
    expect(s.race.gear).toBe(0);
  });

  it('the first stride after a shift is free: no speed lost, and it does not count towards a down-shift', () => {
    const { s } = started();
    hits(s, SHIFT_HITS);
    expect(s.race.gear).toBe(1);
    expect(s.race.freeLeft).toBe(1);
    const v = s.race.v;
    const due = s.race.due!;
    while (s.t < due + beatWindow(1) + 40) step(s); // the beat of the new tempo goes by: free
    expect(s.race.v).toBe(v);
    expect(s.race.freeLeft).toBe(0);
    expect(s.race.gear).toBe(1);
    // the free stride was not a first failure: the next two failures still need two
    hits(s, 1);
    const due2 = s.race.due!;
    while (s.t < due2 + beatWindow(1) + 40) step(s); // the first counted failure: forgiven
    expect(s.race.gear).toBe(1);
  });

  it('the critic: after a shift up, miss the next two beats, then tap three at the old tempo: at most one gear lost', () => {
    const { s } = started();
    hits(s, SHIFT_HITS * 2); // gear 2
    expect(s.race.gear).toBe(2);
    const g0 = s.race.gear;
    for (let i = 0; i < 2; i++) {
      const due = s.race.due!;
      while (s.t < due + beatWindow(1) + 40) step(s);
    }
    // three taps at the old tempo (a period of gear 1 apart, off the new beat)
    for (let i = 0; i < 3; i++) press(s, s.race.due! - 160 - i * 5);
    expect(g0 - s.race.gear).toBeLessThanOrEqual(1);
    expect(s.race.gear).toBeGreaterThanOrEqual(1);
  });

  it('from the top gear, one early tap then three at the old tempo cannot reach gear 1', () => {
    const { s } = started(0);
    hits(s, SHIFT_HITS * TOP_GEAR + 1);
    expect(s.race.gear).toBe(TOP_GEAR);
    for (let i = 0; i < 4; i++) press(s, s.race.due! - 150 - i);
    expect(s.race.gear).toBeGreaterThanOrEqual(TOP_GEAR - 1);
    for (let i = 0; i < 8; i++) press(s, s.race.due! - 150 - i); // even a long run of stumbles: one drop in four strides
    expect(s.race.gear).toBeGreaterThanOrEqual(TOP_GEAR - 3);
  });

  it('after a down-shift the next two strides are free (SLOWER BEAT); after an up-shift one (NEW BEAT)', () => {
    const { s } = started();
    hits(s, SHIFT_HITS + 1); // gear 1, the free stride used
    press(s, s.race.due! - 200); // slip 1, forgiven
    expect(s.race.slips).toBe(1);
    hits(s, 1);
    const ev = press(s, s.race.due! - 200); // slip 2: down a gear
    expect(ev.some((e) => e.kind === 'shift' && e.dir === -1)).toBe(true);
    expect(s.race.freeLeft).toBe(2);
    expect(s.race.freeDir).toBe(-1);
    expect(s.race.slips).toBe(0);
    const v = s.race.v;
    press(s, s.race.due! - 200); // a stumble on a free stride: no cost
    expect(s.race.v).toBe(v);
    hits(s, 1); // the stride ends: one free left
    expect(s.race.freeLeft).toBe(1);
    hits(s, 1);
    expect(s.race.freeLeft).toBe(0);
  });

  it('from gear 5, one missed beat, then taps on the old rhythm for 2.5 s: at most one gear lost', () => {
    const { s } = started(0);
    hits(s, SHIFT_HITS * TOP_GEAR + 2);
    expect(s.race.gear).toBe(TOP_GEAR);
    // the beat goes by with no tap, then every tap comes on the old rhythm (a gear 5 period apart)
    const due = s.race.due!;
    while (s.t < due + beatWindow(0) + 40) step(s);
    let next = s.race.due!;
    const end = s.t + 2500;
    while (s.t < end) {
      while (s.t < next) step(s);
      press(s, next);
      next += GEAR_PERIOD[TOP_GEAR]!;
    }
    expect(s.race.gear).toBeGreaterThanOrEqual(TOP_GEAR - 1);
  });

  it('a second press in the same window is a stumble: only the first is judged', () => {
    const { s } = started();
    expect(press(s, s.race.due! - 10)[0]).toMatchObject({ kind: 'hit' });
    expect(press(s, s.race.due! - 460)[0]).toMatchObject({ kind: 'stumble' }); // right after: nowhere near the next beat
  });

  it('race 1 takes a press 70 ms off the beat; races 2 and 3 do not', () => {
    const one = started(0);
    expect(press(one.s, one.s.race.due! + 75).at(-1)!.kind).toBe('hit');
    const two = started();
    expect(press(two.s, two.s.race.due! + 75).at(-1)!.kind).toBe('late'); // past race 2's 70 ms: the beat's late tap, not a hit
  });

  it('six perfects in a row, once in top gear, is FLYING: period 250, a faster target, lost on the first press that is not perfect', () => {
    const { s } = started(0);
    const ev: SprintEvent[] = [];
    for (let i = 0; i < SHIFT_HITS * TOP_GEAR; i++) ev.push(...hits(s, 1));
    expect(s.race.gear).toBe(TOP_GEAR);
    expect(s.race.flying).toBe(true); // twelve perfects in a row: the run counts through the shifts, so top gear flies at once
    expect(ev.filter((e) => e.kind === 'flying')).toEqual([expect.objectContaining({ on: true })]);
    expect(FLY_PERFECTS).toBe(6);
    const due = s.race.due!;
    hits(s, 1);
    expect(s.race.due! - due).toBe(FLY_PERIOD);
    // a merely good press ends it, at once
    const end = hits(s, 1, 40);
    expect(end.some((e) => e.kind === 'flying' && !e.on)).toBe(true);
    expect(s.race.flying).toBe(false);
    expect(s.race.gear).toBe(TOP_GEAR); // a good hit is not a stumble: no gear lost
    expect(s.race.perfects).toBe(0);
  });

  it('six perfects are needed: a good press in the run starts the count again', () => {
    const { s } = started(0);
    hits(s, SHIFT_HITS * TOP_GEAR - 1); // eleven perfects: still in gear 3
    expect(s.race.gear).toBe(TOP_GEAR - 1);
    hits(s, 1, 40); // a good one: the run is gone; this hit shifts into top gear
    expect(s.race.gear).toBe(TOP_GEAR);
    hits(s, FLY_PERFECTS - 1);
    expect(s.race.flying).toBe(false);
    expect(s.race.perfects).toBe(FLY_PERFECTS - 1);
    hits(s, 1);
    expect(s.race.flying).toBe(true);
  });

  it('a miss ends FLYING (the gear stays: one slip is forgiven)', () => {
    const { s } = started(0);
    hits(s, SHIFT_HITS * TOP_GEAR);
    expect(s.race.flying).toBe(true);
    hits(s, 1); // the free stride after the last shift
    const due = s.race.due!;
    while (s.t < due + 100) step(s);
    expect(s.race.flying).toBe(false);
    expect(s.race.gear).toBe(TOP_GEAR);
  });

  it('is judged at the press time whatever frame notices it', () => {
    const a = started();
    const b = started();
    const due = a.s.race.due!;
    press(a.s, due - 10);
    while (b.s.t < due + 20) step(b.s); // the frame came later: the press still counts at due - 10
    press(b.s, due - 10);
    expect(a.s.race.hits).toBe(1);
    expect(b.s.race.hits).toBe(1);
  });
});

// ---------------------------------------------------------------- a late tap counts once; every way to lose speed
describe('late taps and every way to lose a gear or speed', () => {
  const hits0 = (s: SprintState, n: number): void => {
    for (let i = 0; i < n; i++) press(s, s.race.due!);
  };
  const run = (k: number): SprintState => {
    const s = atGun(3, k);
    while (s.t < s.sched[k]!.gun) step(s);
    press(s, s.sched[k]!.gun + 100);
    return s;
  };
  const toGear = (s: SprintState, g: number): void => {
    for (let i = 0; i < SHIFT_HITS * g; i++) press(s, s.race.due!);
    if (g > 0) press(s, s.race.due!); // the free stride after the last shift, used up
  };
  const pressAt = (s: SprintState, off: number): SprintEvent[] => press(s, s.race.due! + off);

  it('a press just after a missed beat is that beat\'s late tap: one slip, no stumble, LATE', () => {
    const s = run(2);
    toGear(s, 2);
    expect(s.race.gear).toBe(2);
    expect(s.race.slips).toBe(0);
    const due = s.race.due!;
    const ev = press(s, due + beatWindow(2) + 10);
    expect(ev.map((e) => e.kind)).toEqual(['miss', 'late']);
    expect(s.race.gear).toBe(2);
    expect(s.race.slips).toBe(1);
    expect(s.race.stumbles).toBe(0);
    expect(s.flash?.text).toBe('LATE');
    // and the next beat is judged on its own
    expect(press(s, s.race.due!)[0]).toMatchObject({ kind: 'hit' });
  });

  it('a press more than half a period after the missed beat is a press for the next beat', () => {
    const s = run(2);
    toGear(s, 2);
    const due = s.race.due!;
    const ev = press(s, due + GEAR_PERIOD[2]! / 2 + 5); // well past the half period: nothing to do with the missed beat
    // a new press: the missed beat is a slip, this tap a stumble on the next beat: the second slip, the gear goes, and the pips said so
    expect(ev.map((e) => e.kind)).toEqual(['miss', 'shift', 'stumble']);
  });

  it('early and late cost the same, at every gear: the same slip, the same pips, the same next slip', () => {
    for (let g = 0; g <= TOP_GEAR; g++) {
      const margin = 20;
      const out: Record<string, { slips: number; v: number; gear: number; slipsAfter: number }> = {};
      for (const [name, sign] of [['early', -1], ['late', 1]] as const) {
        const s = run(2);
        toGear(s, g);
        const gear0 = s.race.gear;
        const v0 = s.race.v;
        const due0 = s.race.due!;
        const period = periodOf(gear0, s.race.flying);
        pressAt(s, sign * (beatWindow(2) + margin));
        if (sign > 0 && !s.race.flying && g < TOP_GEAR) expect(s.race.due).toBe(due0 + period); // the late tap was the missed beat's
        // the first slip, read the moment it is paid
        const first = { slips: s.race.slips, v: s.race.v / v0 };
        // the following beat goes unpressed: the second slip, the same moment either way
        while (s.t < due0 + period + beatWindow(2) + 40) step(s);
        out[name] = { slips: first.slips, v: first.v, gear: s.race.gear - gear0, slipsAfter: s.race.slips };
      }
      expect(out.late!.slips).toBe(out.early!.slips);
      expect(out.late!.gear).toBe(out.early!.gear);
      expect(out.late!.slipsAfter).toBe(out.early!.slipsAfter);
      // the speed: a miss is x0.88 and a stumble x0.85 (the rule's own numbers); nothing else is taken
      expect(Math.abs(out.late!.v - out.early!.v)).toBeLessThan(0.05);
    }
  });

  it('the window end and the late-half end meet: every press is exactly GOOD, LATE or a new press, at every gear', () => {
    const W = beatWindow(2);
    for (let g = 0; g <= TOP_GEAR; g++) {
      const kinds = (off: number, wait = false): { ev: string[]; slips: number; gear: number; gear0: number; flash: string | undefined } => {
        const s = run(2);
        toGear(s, g);
        const gear0 = s.race.gear;
        const half = periodOf(gear0, s.race.flying) / 2;
        const due = s.race.due!;
        const at = due + (off === Infinity ? half : off);
        if (wait) while (s.t < due + W + 1) step(s); // the miss has been counted
        const ev = press(s, at).map((e) => e.kind).filter((e) => e !== 'flying');
        return { ev, slips: s.race.slips, gear: s.race.gear, gear0, flash: s.flash?.text };
      };
      // window end: -1 and +0 are hits, +1 is a stumble (one pip, forgiven)
      expect(kinds(W - 1).ev).toEqual(['hit']);
      expect(kinds(W).ev).toEqual(['hit']);
      const over = kinds(W + 1);
      expect(over.ev).toEqual(['miss', 'late']); // the press at +1 is the missed beat's late tap
      expect(over).toMatchObject({ slips: 1, gear: over.gear0, flash: 'LATE' });
      // just inside the half period: still LATE, one pip
      const s0 = run(2);
      toGear(s0, g);
      const half = periodOf(s0.race.gear, s0.race.flying) / 2;
      const inside = kinds(half - 1);
      expect(inside.ev).toEqual(['miss', 'late']);
      expect(inside.slips).toBe(1);
      // at the half period and after it is a new press: the miss was the first slip, this stumble the second
      for (const off of [half, half + 1]) {
        const k = kinds(off);
        expect(k.ev.filter((e) => e === 'late')).toEqual([]);
        expect(k.ev).toContain('stumble');
      }
      // exactly one of the three, never none: below the window it is a hit or an early stumble
      expect(kinds(-W - 1).ev).toEqual(['stumble']);
      expect(kinds(-W).ev).toEqual(['hit']);
    }
  });

  // ---- every path that lowers a gear or slows the runner, with the pip or word that shows it first
  it('path: a beat with no tap (miss): x0.88, a pip, MISSED', () => {
    const s = run(2);
    toGear(s, 1);
    const v = s.race.v;
    const due = s.race.due!;
    while (s.t < due + beatWindow(2) + 40) step(s);
    expect(s.race.v).toBeCloseTo(v * MISS_DECAY, 9);
    expect(s.race.slips).toBe(1);
    expect(s.flash).toMatchObject({ text: 'MISSED', tone: 'bad' });
  });

  it('path: a tap off the beat (stumble): x0.85, a pip, STUMBLE', () => {
    const s = run(2);
    toGear(s, 1);
    const v = s.race.v;
    press(s, s.race.due! - 200);
    expect(s.race.v).toBeCloseTo(v * STUMBLE_FACTOR, 9);
    expect(s.race.slips).toBe(1);
    expect(s.flash).toMatchObject({ text: 'STUMBLE', tone: 'bad' });
  });

  it('path: a late tap: the miss was the slip; LATE, nothing more taken', () => {
    const s = run(2);
    toGear(s, 1);
    pressAt(s, beatWindow(2) + 10);
    const v = s.race.v;
    expect(s.race.slips).toBe(1);
    expect(s.flash?.text).toBe('LATE');
    expect(s.race.v).toBe(v);
  });

  it('path: the second slip within four strides drops a gear: the first pip was already lit, DOWN A GEAR with the shift event', () => {
    const s = run(2);
    toGear(s, 2);
    pressAt(s, -(beatWindow(2) + 30)); // slip 1
    expect(s.race.slips).toBe(1); // lit before anything is lost
    const g = s.race.gear;
    const ev = pressAt(s, -(beatWindow(2) + 30)); // slip 2
    expect(ev.some((e) => e.kind === 'shift' && e.dir === -1)).toBe(true);
    expect(s.race.gear).toBe(g - 1);
    expect(s.race.shiftDir).toBe(-1); // the banner says DOWN A GEAR from shiftDir and shiftAt
    expect(s.race.freeLeft).toBe(2);
  });

  it('path: the four-stride limit holds a second down-shift back: both pips lit', () => {
    const s = run(2);
    toGear(s, 3);
    pressAt(s, -(beatWindow(2) + 30));
    pressAt(s, -(beatWindow(2) + 30)); // down
    // two free strides, then slips again soon after the drop
    hits0(s, 2);
    pressAt(s, -(beatWindow(2) + 30)); // first slip after the drop
    const g = s.race.gear;
    pressAt(s, -(beatWindow(2) + 30)); // second: within four strides of the drop
    expect(s.race.gear).toBe(g); // no second down-shift
    expect(s.race.slips).toBe(2); // and both pips say why
  });

  it('path: a free stride costs nothing, says FREE, lights no pip', () => {
    const s = run(2);
    toGear(s, 1);
    // hit until the next shift up: the stride after it is free
    for (let i = 0; i < 10 && s.race.freeLeft === 0; i++) press(s, s.race.due!);
    expect(s.race.freeLeft).toBe(1);
    const v = s.race.v;
    const slips = s.race.slips;
    press(s, s.race.due! - 200);
    expect(s.race.v).toBe(v);
    expect(s.race.slips).toBe(slips);
    expect(s.flash).toMatchObject({ text: 'FREE', tone: 'warn' });
    const due = s.race.due!;
    while (s.t < due + beatWindow(2) + 40) step(s); // the same stride goes by unpressed: free as well
    expect(s.race.v).toBe(v);
    expect(s.flash?.tone).not.toBe('bad');
  });

  it('path: a stumble then the same beat going by is one slip, not two', () => {
    const s = run(2);
    toGear(s, 1);
    press(s, s.race.due! - 200);
    const v = s.race.v;
    const due = s.race.due!;
    while (s.t < due + beatWindow(2) + 40) step(s);
    expect(s.race.v).toBe(v);
    expect(s.race.slips).toBe(1);
  });

  it('path: a slip ends FLYING and says FLYING LOST (the word is drawn from flyEvent)', () => {
    const s = run(2);
    toGear(s, TOP_GEAR);
    for (let i = 0; i < FLY_PERFECTS + 1 && !s.race.flying; i++) press(s, s.race.due!);
    expect(s.race.flying).toBe(true);
    press(s, s.race.due! - 200);
    expect(s.race.flying).toBe(false);
    expect(s.race.flyEvent).toBe('off');
  });

  it('path: a false start costs 0.5 s and says FALSE START +0.5s at once', () => {
    const s = atGun(3, 0);
    const ev = press(s, s.sched[0]!.gun - 100);
    expect(ev[0]).toMatchObject({ kind: 'false' });
    expect(s.labels[s.labels.length - 1]!.lines).toEqual(['FALSE START', '+0.5s']);
  });

  it('path: the cut-off: the DNF label says NO FINISH and how far short, with the time it counts', () => {
    const s = createState(3);
    while (s.t < s.sched[0]!.cutoff + 100) step(s);
    const l = s.labels.find((x) => x.lines[0] === 'NO FINISH');
    expect(l).toBeDefined();
    expect(l!.lines[1]).toMatch(/M SHORT/);
  });

  it('a masher who always has a press just after each window does not gain: every race is over 12 s', () => {
    for (const extra of [1, 10, 40, 120]) {
      const runs = [1, 2, 3, 4, 5].map((sd) => play(sd, afterWindow(extra), sd).s);
      for (const st of runs) for (let k = 0; k < RACES; k++) expect(st.dnfs[k] || st.times[k]! > 12000 - 1).toBe(true);
    }
  });

  it('a player 40 ms late on average does not lose more than one 40 ms early', () => {
    const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
    const biased = (bias: number): Policy => (st, rng) => {
      const r = st.race;
      const sc = st.sched[st.k]!;
      if (r.mode === 'wait') return r.falseStart ? null : sc.gun + 180;
      if (r.mode === 'run' && r.due !== null) return r.due + bias + (rng.next() * 2 - 1) * 35;
      return null;
    };
    const stats = (bias: number): { med: number; downs: number } => {
      const runs = SEEDS.map((seed) => play(seed, biased(bias), seed));
      const downs = runs.reduce((n, x) => n + x.events.filter((e) => e.kind === 'shift' && e.dir === -1).length, 0) / SEEDS.length;
      return { med: median(runs.map((x) => x.s.total)), downs };
    };
    const late = stats(40);
    const early = stats(-40);
    // eslint-disable-next-line no-console
    console.log(`40 ms late: ${late.med} ms, ${late.downs.toFixed(1)} down-shifts a round; 40 ms early: ${early.med} ms, ${early.downs.toFixed(1)}`);
    expect(Math.abs(late.med - early.med)).toBeLessThan(700);
    expect(Math.abs(late.downs - early.downs)).toBeLessThan(1);
  });
});

// ---------------------------------------------------------------- a race
describe('a race', () => {
  it('all perfect is about 8 s, all good (+40 ms) about 9 s, a weak player 10.5 to 11 s', () => {
    const perfect = play(3, runner(180, 0), 3, 20000).s.times[0]!;
    const good = play(3, steady(40), 3, 20000).s.times[0]!;
    const weakRaces = Array.from({ length: 40 }, (_, i) => play(i + 1, weak, i + 1).s.times as number[]).flat();
    // eslint-disable-next-line no-console
    console.log(`one race: all perfect ${perfect} ms, all good ${good} ms, weak median ${median(weakRaces)} ms`);
    expect(perfect).toBeGreaterThan(7600);
    expect(perfect).toBeLessThan(8400);
    expect(good).toBeGreaterThan(8500);
    expect(good).toBeLessThan(9400);
    expect(good - perfect).toBeGreaterThan(600); // FLYING is worth a good deal
    expect(median(weakRaces)).toBeGreaterThanOrEqual(10000);
    expect(median(weakRaces)).toBeLessThanOrEqual(11000);
  });

  it('the best the rules allow is above 7 s and the worst below the cut-off formula', () => {
    // pressing exactly on the gun, every beat dead on: the fastest possible
    const best = play(3, runner(0, 0), 3, 20000).s.times[0]!;
    expect(best).toBeGreaterThanOrEqual(7000);
    expect(dnfTime(0)).toBe(12000 + 15000);
    expect(dnfTime(100)).toBe(12000);
  });

  it('a race not finished by the cut-off counts 12000 + 150 per metre left', () => {
    const s = play(3, never, 3, 20000).s;
    expect(s.times[0]).toBe(27000); // never moved: 100 m left
    expect(s.dnfs[0]).toBe(true);
    const slow: Policy = (st) => (st.race.mode === 'wait' && !st.race.falseStart ? st.sched[st.k]!.gun + 200 : null); // starts, then stands (decays)
    const t = play(3, slow, 3, 20000).s;
    expect(t.dnfs[0]).toBe(true);
    expect(t.times[0]).toBeGreaterThan(12000);
    expect(t.times[0]).toBeLessThan(27000);
  });

  it('the total is the sum of the three race times, score() the same, and a false start counts in the time', () => {
    const { s } = play(11, runner(190, 10));
    expect(s.times.every((v) => v !== null)).toBe(true);
    expect(s.total).toBe(s.times.reduce<number>((n, v) => n + (v ?? 0), 0));
    expect(score(s)).toBe(s.total);
    expect(s.phase).toBe('done');
  });

  it('the worst and the best round the rules allow are inside the meta score range', () => {
    const [lo, hi] = MINIGAMES['sprint']!.scoreRange!;
    const idle = play(5, never).s;
    expect(idle.total).toBe(3 * 27000);
    expect(idle.total).toBeLessThanOrEqual(hi);
    const best = play(5, runner(0, 0)).s;
    expect(best.total).toBeGreaterThanOrEqual(lo);
    // a false-starter who then never presses again still runs (the rules start him); his time stays in range
    const fs: Policy = (s) => (s.race.mode === 'wait' && !s.race.falseStart ? s.sched[s.k]!.set + 50 : null);
    const f = play(5, fs).s;
    expect(f.total).toBeLessThanOrEqual(hi);
    expect(f.total).toBeGreaterThanOrEqual(lo);
    // mid-round score() with unfinished races is a plausible worst case
    expect(score(createState(1))).toBeLessThanOrEqual(hi);
  });
});

// ---------------------------------------------------------------- the skill test
describe('skill', () => {
  const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
  const totals = (p: Policy): number[] => SEEDS.map((seed) => play(seed, p, seed).s.total);
  const allPerfect = play(3, runner(180, 0)).s.total;

  it('the whole range: all perfect, strong, a rhythm tapper, weak, and every mash rate, in 40 seeds', () => {
    const strongs = totals(strong);
    const weaks = totals(weak);
    const rhythm = totals(runner(180, 40));
    const good = play(3, steady(40)).s.total;
    const idle = play(3, never).s.total;
    const n60 = totals(newcomer60);
    const p90 = totals(player90);
    const mashes = MASH_RATES.map((rate) => ({ rate, all: totals(mash(rate)), first: [1, 2, 3].map((sd) => play(sd, mash(rate), sd).s.total) }));
    const clockwork = totals(clockworkMash(5));
    let strongBeatsWeak = 0;
    SEEDS.forEach((_, i) => {
      if (strongs[i]! < weaks[i]!) strongBeatsWeak++;
    });
    // eslint-disable-next-line no-console
    console.log(
      `all perfect ${allPerfect}, all good ${good}, strong median ${median(strongs)}, rhythm tapper median ${median(rhythm)}, weak (3 beats in 4) median ${median(weaks)}, newcomer at 60% ${median(n60)}, player at 90% ${median(p90)}, idle ${idle};` +
      ` mash medians ${mashes.map((m) => `${m.rate}/s ${median(m.all)}`).join(', ')}; clockwork 5/s ${median(clockwork)}; strong beats weak ${strongBeatsWeak}/40`,
    );
    // An exactly periodic 5/s masher lands every third press on race 1's
    // window-end millisecond, which is a hit. No human can do this; it is
    // kept so the artefact is on record. It still loses by a wide margin.
    expect(median(clockwork)).toBeGreaterThan(median(weaks) + 10000);
    expect(median(clockwork)).toBeGreaterThan(median(rhythm) + 15000);
    // strong: 25.5 to 26.5 s, at least 1.5 s slower than all perfect (room at the top)
    expect(median(strongs)).toBeGreaterThanOrEqual(25500);
    expect(median(strongs)).toBeLessThanOrEqual(26500);
    expect(median(strongs)).toBeGreaterThanOrEqual(allPerfect + 1500);
    // weak: about 32 s, above par
    expect(median(weaks)).toBeGreaterThan(PAR_TOTAL_MS);
    expect(median(weaks)).toBeGreaterThanOrEqual(30500);
    expect(median(weaks)).toBeLessThanOrEqual(33000);
    expect(median(n60)).toBeLessThan(37000);
    expect(median(p90)).toBeLessThan(median(weaks));
    expect(median(p90)).toBeGreaterThan(median(strongs));
    expect(median(p90)).toBeGreaterThanOrEqual(28000);
    expect(median(p90)).toBeLessThanOrEqual(29500);
    expect(strongBeatsWeak).toBe(40);
    expect(median(weaks)).toBeLessThan(idle);
    // mashing loses, at every rate: more than 45 s on seeds 1 to 3 and in the median
    for (const m of mashes) {
      for (const t of m.first) expect(t).toBeGreaterThan(45000);
      expect(median(m.all)).toBeGreaterThan(45000);
    }
    // a steady tapper on the beat (+-40 ms) beats every masher, and the weak player
    for (const m of mashes) expect(median(rhythm)).toBeLessThan(median(m.all));
    expect(median(rhythm)).toBeLessThan(median(weaks));
    expect(median(strongs)).toBeLessThanOrEqual(median(rhythm));
    // the par: a decent newcomer, who finds the rhythm, is between strong and weak
    expect(PAR_TOTAL_MS).toBeGreaterThan(median(strongs));
    expect(PAR_TOTAL_MS).toBeLessThan(median(weaks));
  });

  it('newcomers finish: weak on 35 of 40 seeds, one who misses the two beats after every shift up on 37, and weak finishes 95% of single races', () => {
    const finishers = (p: Policy): number => SEEDS.filter((seed) => play(seed, p, seed).s.dnfs.every((d) => !d)).length;
    const weakFinish = finishers(weak);
    const n60Finish = finishers(newcomer60);
    // the critic's habit: misses the two beats after every shift up, and presses 4 beats in 5 otherwise
    const afterShift = (): Policy => {
      let seen = -Infinity;
      let skip = 0;
      return (st, rng) => {
        const r = st.race;
        if (r.mode === 'run' && r.shiftDir === 1 && r.shiftAt !== seen && r.shiftAt > -Infinity) {
          seen = r.shiftAt;
          skip = 2;
        }
        if (r.mode === 'run' && r.due !== null && skip > 0) {
          skip--;
          return null;
        }
        return newcomer(0.8)(st, rng);
      };
    };
    const afterRuns = SEEDS.map((seed) => play(seed, afterShift(), seed).s);
    const afterFinish = afterRuns.filter((x) => x.dnfs.every((d) => !d)).length;
    // eslint-disable-next-line no-console
    console.log(`all three races finished: weak ${weakFinish}/40, 60% ${n60Finish}/40, after-shift newcomer ${afterFinish}/40 (median ${median(afterRuns.map((x) => x.total))})`);
    // the 60% newcomer's count is logged only: a race whose weak median is 10.2 s against a 12 s cut-off is not meant to be that safe
    expect(weakFinish).toBeGreaterThanOrEqual(35);
    expect(afterFinish).toBeGreaterThanOrEqual(37);
    const weakRacesAll = SEEDS.flatMap((seed) => play(seed, weak, seed).s.dnfs);
    expect(weakRacesAll.filter((d) => !d).length).toBeGreaterThanOrEqual(0.95 * 120);
  });

  it('the final race can still turn a 0.3 s lead: a perfect runner flies and a merely good one does not', () => {
    const finalPerfect = play(3, runner(180, 0), 3).s.times[2]!;
    const finalGood = play(3, steady(40), 3).s.times[2]!;
    expect(finalGood - finalPerfect).toBeGreaterThan(300);
  });
});

// ---------------------------------------------------------------- results on the channel
const msg = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

describe('results on the channel', () => {
  it('f messages fold into the total, short text, lower wins, and stay well under 200 bytes', () => {
    const players = [
      { id: 'a', name: 'Ava', colour: '#ff5a5f', character: 'sprinter' },
      { id: 'b', name: 'Ben', colour: '#4d8dff', character: 'sprinter' },
    ];
    const book = new ResultBook(players, resultSpec);
    book.push(msg('a', 1000, finishMessage(1, 9840, 9840)));
    book.push(msg('b', 1100, finishMessage(1, 9500, 9500)));
    book.push(msg('a', 20000, finishMessage(2, 9000, 18840)));
    expect(book.get('a')).toMatchObject({ score: 18840, text: '18.8', attempts: 2, done: false });
    expect(book.standings()[0]!.player.id).toBe('b');
    book.push(msg('a', 30000, finishMessage(1, 9840, 9840))); // an old one arriving late
    expect(book.get('a')!.score).toBe(18840);
    expect(JSON.stringify(finishMessage(3, 27000, 81000)).length).toBeLessThan(200);
    expect(parseFinish(['f', 4, 1, 1])).toBeNull();
    expect(parseFinish(['f', 1, 9000, 9000])).toEqual({ race: 1, ms: 9000, total: 9000 });
    const rb = new RaceBook();
    rb.push(msg('a', 1, finishMessage(1, 9840, 9840)));
    rb.push(msg('b', 1, finishMessage(1, 9500, 9500)));
    expect(rb.places(0).map((p) => p.id)).toEqual(['b', 'a']);
    expect(rb.beatenBy(0, 9840, 'a')).toBe(true);
    expect(rb.beatenBy(0, 9400, 'a')).toBe(false);
  });

  it('every race ends with a result event, the last total equal to the score, even for idle', () => {
    for (const policy of [never, runner(190, 10)]) {
      const { s, events } = play(9, policy);
      const fin = events.filter((e): e is Extract<SprintEvent, { kind: 'finish' }> => e.kind === 'finish');
      expect(fin.map((e) => e.race)).toEqual([0, 1, 2]);
      expect(fin.reduce<number>((n, e) => n + e.ms, 0)).toBe(s.total);
    }
  });
});

// ---------------------------------------------------------------- a reload
describe('a phone that reloads keeps what it has done', () => {
  it('rebuilds finished races from its own replayed messages, then catches up without re-sending or losing any', () => {
    // A full round to get the messages a phone would have sent.
    const first = play(21, runner(190, 10));
    const sent = first.events.filter((e): e is Extract<SprintEvent, { kind: 'finish' }> => e.kind === 'finish');
    expect(sent).toHaveLength(3);
    let running = 0;
    const msgs = sent.map((e) => {
      running += e.ms;
      return finishMessage(e.race + 1, e.ms, running);
    });

    // Reload during race 3 (a window that is open): the replay holds races 1 and 2.
    const s = createState(21);
    for (const m of msgs.slice(0, 2)) restore(s, (m[1] as number), m[2] as number);
    expect(s.total).toBe(sent[0]!.ms + sent[1]!.ms);
    const events: SprintEvent[] = [];
    const reloadAt = 34000;
    for (let i = 0; i < Math.round(reloadAt / STEP_MS); i++) events.push(...step(s));
    // the catch-up re-sent nothing for races 1 and 2
    expect(events.filter((e) => e.kind === 'finish')).toEqual([]);
    expect(s.k).toBe(2);
    expect(s.times[0]).toBe(sent[0]!.ms);
    expect(s.times[1]).toBe(sent[1]!.ms);
    expect(s.race.mode).toBe('wait'); // race 3 carries on from the catch-up: the runner stands in the blocks
    expect(s.total).toBe(sent[0]!.ms + sent[1]!.ms);
    expect(score(s)).toBeGreaterThanOrEqual(s.total); // never less than it had
    // the next attempt works: press now and run
    expect(press(s, reloadAt + 100).map((e) => e.kind)).toEqual(['start']);
    // the echo of own messages afterwards changes nothing
    restore(s, 1, sent[0]!.ms);
    expect(s.total).toBe(sent[0]!.ms + sent[1]!.ms);
  });

  it('a race already finished when the phone reloads is not run again, and its pose is the finish', () => {
    const s = createState(21);
    restore(s, 1, 9100);
    for (let i = 0; i < Math.round(10000 / STEP_MS); i++) step(s);
    expect(s.race.mode).toBe('done');
    expect(s.race.timeMs).toBe(9100);
    expect(s.times[0]).toBe(9100);
    const after = s.race.finishAt! + 2000;
    expect(runnerView(s, after, false).pose).toBe(POSE.cheer);
    expect(runnerView(s, after, true).pose).toBe(POSE.slump);
  });

  it('a reload after the last race keeps the round over and the score', () => {
    const first = play(22, runner(190, 10));
    const s = createState(22);
    let t = 0;
    first.events.filter((e) => e.kind === 'finish').forEach((e, i) => {
      t += (e as { ms: number }).ms;
      restore(s, i + 1, (e as { ms: number }).ms);
    });
    expect(s.phase).toBe('done');
    expect(s.total).toBe(first.s.total);
    expect(score(s)).toBe(first.s.total);
    void t;
  });
});

// ---------------------------------------------------------------- what is drawn
describe('the runner on screen', () => {
  it('stands in the blocks, sets, starts, runs, dips at the line and slumps or cheers after it', () => {
    const s = createState(3);
    const sc = s.sched[0]!;
    expect(runnerView(s, sc.start + 100, false).pose).toBe(POSE.marks);
    expect(runnerView(s, sc.set + 100, false).pose).toBe(POSE.set);
    const tgt = runner(190, 0);
    const rng = createRng(1);
    let seen = new Set<number>();
    let guard = 0;
    while (s.race.mode !== 'done' && guard++ < 3000) {
      step(s);
      const due = tgt(s, rng);
      if (due !== null && due <= s.t + STEP_MS) press(s, Math.max(due, s.clock));
      seen.add(runnerView(s, s.t, false).pose);
    }
    for (const p of [POSE.set, POSE.start, POSE.run, POSE.dip]) expect(seen.has(p)).toBe(true);
    expect(runnerView(s, s.race.finishAt! + 2000, false).pose).toBe(POSE.cheer);
    expect(runnerView(s, s.race.finishAt! + 2000, false).dist).toBeGreaterThan(100);
    expect(runnerView(s, s.race.finishAt! + 2000, false).dist).toBeLessThan(112);
  });
});

// ---------------------------------------------------------------- what the strip and the labels say
describe('projections and labels', () => {
  it('a race is projected from the pace of the last second, and not before 15 m or before the gun', () => {
    expect(projectRace(-100, 0, 5)).toBeNull();
    expect(projectRace(1000, 10, 8)).toBeNull();           // too early to say
    expect(projectRace(1000, 20, null)).toBeNull();        // no pace yet
    expect(projectRace(4000, 40, 10)).toBe(10000);         // 4 s so far + 60 m at 10 m/s
    expect(projectRace(8000, 100, 12)).toBe(8000);         // over the line: the time it was
    const p = new PaceTracker();
    expect(p.pace()).toBeNull();
    for (let t = 0; t <= 1000; t += 50) p.sample(t, t * 0.01); // 10 m/s
    expect(p.pace()).toBeCloseTo(10, 6);
    for (let t = 1050; t <= 3000; t += 50) p.sample(t, 10 + (t - 1000) * 0.012); // 12 m/s: only the last second counts
    expect(p.pace()).toBeCloseTo(12, 1);
  });

  it('a race that is not finished says NO FINISH, how many metres short, and the time it counts', () => {
    const s = play(3, (st) => (st.race.mode === 'wait' && !st.race.falseStart ? st.sched[st.k]!.gun + 200 : null), 3, 20000).s;
    expect(s.dnfs[0]).toBe(true);
    const l = s.labels.find((x) => x.race === 0)!;
    expect(l.lines[0]).toBe('NO FINISH');
    expect(l.lines[1]).toMatch(/^\d+ M SHORT$/);
    expect(l.lines[2]).toBe((s.times[0]! / 1000).toFixed(2));
    expect(l.tone).toBe('bad');
  });

  it('a false start says so once, with its 0.5 s', () => {
    const s = atGun(3, 0);
    s.t = s.sched[0]!.set + 50;
    press(s, s.sched[0]!.set + 100);
    const labels = s.labels.filter((x) => x.lines[0] === 'FALSE START');
    expect(labels).toHaveLength(1);
    expect(labels[0]!.lines[1]).toBe('+0.5s');
  });

  it('the hint counts strides: three in the whole round', () => {
    const { s } = (() => {
      const st = atGun(3, 0);
      while (st.t < st.sched[0]!.gun) step(st);
      press(st, st.sched[0]!.gun + 100);
      return { s: st };
    })();
    expect(s.strideCount).toBe(0);
    for (let i = 0; i < 3; i++) press(s, s.race.due!);
    expect(s.strideCount).toBe(3);
  });
});

// ---------------------------------------------------------------- the board, the places, the clock
describe('one quantity per board row', () => {
  // twelve runners at different paces and different totals before this race, at every frame of a race
  const runners = Array.from({ length: 12 }, (_, i) => ({ before: (k: number) => k * (9800 + i * 130), pace: 8.4 + (i % 5) * 0.45, delay: 200 + i * 40, end: 10000 + i * 190 }));
  const rowsAt = (k: number, t: number): RivalRow[] =>
    runners.map((r, i) => {
      const sinceGun = t;
      const d = Math.min(100, Math.max(0, (sinceGun - r.delay) / 1000) * r.pace);
      const done = d >= 100 ? r.end : null;
      const e = boardEntry(r.before(k), done, sinceGun, d);
      return { id: `p${i}`, name: `P${i}`, colour: '#fff', score: e.score, text: e.text, ...(e.tentative ? { tentative: true } : {}) };
    });

  it('in every frame of every race the rows are in the order of their text, running rows tentative', () => {
    for (let k = 0; k < RACES; k++) {
      for (let t = 0; t <= 12000; t += 16) {
        const ranked = rankRows(rowsAt(k, t), 'lower-wins', 'text');
        const nums = ranked.map((r) => Number(r.text));
        for (let i = 1; i < nums.length; i++) expect(nums[i]).toBeGreaterThanOrEqual(nums[i - 1]!);
        // a tentative row shares a place only with an exactly equal score (everyone on the blocks at the gun), never by text
        ranked.forEach((r, i) => {
          if (r.tentative && r.tied) expect(ranked.some((o, j) => j !== i && o.score === r.score)).toBe(true);
        });
      }
    }
  });

  it('a running row is a projected total (tentative), a finished one the result total, race 1 the race time', () => {
    expect(boardEntry(18000, null, 3000, 25)).toMatchObject({ tentative: true, text: (liveScore(18000, 3000, 25) / 1000).toFixed(1) });
    expect(boardEntry(18000, 10213, 11000, 100)).toEqual({ score: 28213, text: '28.2', tentative: false });
    expect(boardEntry(0, null, 4000, 40).text).toBe((liveScore(0, 4000, 40) / 1000).toFixed(1));
    expect(boardEntry(null, null, 4000, 40).score).toBeNull();
  });

  it('race 3 at 3.55 s: no two phones claim a place the TV does not share, and the phone and the TV rank alike', () => {
    // Ava, Ben, Cleo, Dev: close totals, different distances
    const rows = (t: number): RivalRow[] => [
      ['Ava', 19800, 31], ['Ben', 20100, 28], ['Cleo', 20100, 27], ['Dev', 20400, 14],
    ].map(([n, before, d]) => {
      const e = boardEntry(before as number, null, t, d as number);
      return { id: n as string, name: n as string, colour: '#fff', score: e.score, text: e.text, ...(e.tentative ? { tentative: true } : {}) };
    });
    const stage = rankRows(rows(3550), 'lower-wins', 'text');
    const places = stage.map((r) => r.place);
    expect(new Set(places).size).toBe(places.length); // tentative rows never share a place
    for (const me of ['Ava', 'Ben', 'Cleo', 'Dev']) {
      // each phone ranks the same rows the same way
      expect(rankRows(rows(3550), 'lower-wins', 'text').find((r) => r.id === me)!.place).toBe(stage.find((r) => r.id === me)!.place);
    }
    expect(stage.map((r) => r.id)).toEqual(stage.slice().sort((a, b) => a.score! - b.score!).map((r) => r.id));
  });
});

describe('CUT-OFF IN', () => {
  it('is said only when the projected race time is over the cut-off minus a second', () => {
    expect(cutoffWarning(2500, 10700)).toBe(false); // on course for 10.7 s: no warning
    expect(cutoffWarning(2500, 11000)).toBe(false);
    expect(cutoffWarning(2500, 11100)).toBe(true);
    expect(cutoffWarning(2500, null)).toBe(true);   // nothing to project from this late: say it
    expect(cutoffWarning(3500, 12500)).toBe(false); // not yet the last 3 s
    expect(cutoffWarning(0, 12500)).toBe(false);
  });
});

describe('free strides forgive one press, and the window edge', () => {
  const atRace = (k: number): SprintState => {
    const s = atGun(3, k);
    while (s.t < s.sched[k]!.gun) step(s);
    press(s, s.sched[k]!.gun + 100);
    return s;
  };
  it('one press on a free stride costs nothing; two give one stumble', () => {
    const one = atRace(0); // race 1: the first two strides are free
    expect(one.race.freeLeft).toBe(2);
    const v = one.race.v;
    const ev1 = press(one, one.race.due! - 250);
    expect(ev1.map((e) => e.kind)).toEqual(['stumble']);
    expect(one.race.slips).toBe(0);
    expect(one.race.v).toBe(v);
    expect(one.flash).toMatchObject({ text: 'FREE' });
    const ev2 = press(one, one.race.due! - 200); // a second press in the same stride: judged as on any stride
    expect(ev2.map((e) => e.kind)).toEqual(['stumble']);
    expect(one.race.slips).toBe(1);
    expect(one.race.v).toBeCloseTo(v * STUMBLE_FACTOR, 9);
    expect(one.flash).toMatchObject({ text: 'STUMBLE', tone: 'bad' });
  });
  it('a shift stride is the same: one forgiven press', () => {
    const s = atRace(1);
    for (let i = 0; i < SHIFT_HITS; i++) press(s, s.race.due!);
    expect(s.race.freeLeft).toBe(1);
    press(s, s.race.due! - 200);
    expect(s.race.slips).toBe(0);
    press(s, s.race.due! - 150);
    expect(s.race.slips).toBe(1);
  });
  it('race 2 at +70 (exactly the window end) is a hit, +75 is the missed beat\'s late tap', () => {
    const a = atRace(1);
    expect(press(a, a.race.due! + 70).at(-1)!.kind).toBe('hit');
    const b = atRace(1);
    expect(press(b, b.race.due! + 75).map((e) => e.kind)).toEqual(['miss', 'late']);
  });
  it('the critic\'s press, seed 2 in race 1: the edge is GOOD, one ms later is LATE with one pip, no gear drops', () => {
    const W = beatWindow(0);
    const mk = (): SprintState => {
      const s = atGun(2, 0);
      while (s.t < s.sched[0]!.gun) step(s);
      press(s, s.sched[0]!.gun + 180);
      for (let i = 0; i < SHIFT_HITS + 2; i++) press(s, s.race.due!);
      return s;
    };
    for (const off of [W - 3, W - 1, W]) {
      const s = mk();
      const g = s.race.gear;
      expect(press(s, s.race.due! + off).filter((e) => e.kind !== 'flying' && e.kind !== 'shift').map((e) => e.kind)).toEqual(['hit']);
      expect(s.race.gear).toBeGreaterThanOrEqual(g);
    }
    const s = mk();
    const g = s.race.gear;
    expect(press(s, s.race.due! + W + 1).map((e) => e.kind)).toEqual(['miss', 'late']);
    expect(s.race.slips).toBe(1);
    expect(s.race.gear).toBe(g);
    expect(s.flash?.text).toBe('LATE');
  });
  it('an edge chip: 1.9 m and 2.1 m beyond the edge of the picture get one, a rival on screen does not', () => {
    const myD = 50;
    const leftEdge = myD + (0 - 60) / 4; // the metre at screen x 0 (ME_X 60, 4 px a metre)
    expect(edgeChip(screenX(leftEdge - 1.9, myD))).toBe(-1);
    expect(edgeChip(screenX(leftEdge - 2.1, myD))).toBe(-1);
    const rightEdge = myD + (180 - 60) / 4;
    expect(edgeChip(screenX(rightEdge + 1.9, myD))).toBe(1);
    expect(edgeChip(screenX(rightEdge + 2.1, myD))).toBe(1);
    expect(edgeChip(screenX(myD, myD))).toBe(0);
    expect(edgeChip(screenX(myD + 10, myD))).toBe(0);
  });
});
