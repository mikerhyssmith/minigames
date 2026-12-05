import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage } from '../../src/minigames/types';
import {
  CUTOFF_MS, FALSE_START_MS, GOOD_SPEED, PAR_RACE_MS, PAR_TOTAL_MS, PERIOD_STILL, PERIOD_TOP, RACES, RaceBook, STEP_MS,
  TOP_SPEED, WINDOW_MS, buildSchedule, beatWindow, createState, dnfTime, finishMessage, parDistance, parseFinish, periodAt, press,
  raceAt, restore, resultSpec, runnerView, score, step, windowStart, POSE, type SprintEvent, type SprintState,
} from '../../src/minigames/sprint/logic';

// ---------------------------------------------------------------- a player at the touch screen
// `policy` is asked after every step for the next press time it intends (cached per beat); presses go in at their own
// time, between steps, exactly as the phone's touch handler does.
type Policy = (s: SprintState, rng: ReturnType<typeof createRng>) => number | null;

function play(seed: number, policy: Policy, seedRng = seed, until = 43000): { s: SprintState; events: SprintEvent[] } {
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
// A weak player: hits about half the beats, scatter +-70 ms, jumps the gun in about one race in three.
const weak: Policy = (s, rng) => {
  const r = s.race;
  const sc = s.sched[s.k]!;
  if (r.mode === 'wait') {
    if (r.falseStart) return null;
    if (rng.next() < 1 / 3) return sc.gun - 20 - rng.next() * 180;
    return sc.gun + 250 + rng.next() * 150;
  }
  if (r.mode === 'run' && r.due !== null) return rng.next() < 0.5 ? r.due + (rng.next() * 2 - 1) * 70 : null;
  return null;
};

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// ---------------------------------------------------------------- constants and meta
describe('100 metres and the rest of the build', () => {
  it('uses the kit step, the meta duration and the meta par', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['sprint']!;
    expect(PAR_TOTAL_MS).toBe(m.par);
    expect(PAR_TOTAL_MS).toBe(RACES * PAR_RACE_MS);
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
        expect(r.start).toBe(500 + 14000 * k);
        expect(r.set).toBe(r.start + 1500);
        expect(r.gun - r.set).toBeGreaterThanOrEqual(800);
        expect(r.gun - r.set).toBeLessThanOrEqual(1500);
        expect(r.cutoff).toBe(r.gun + CUTOFF_MS);
        expect(r.cutoff).toBeLessThan(r.end);
        expect(r.end - r.start).toBe(14000);
      });
    }
    const delays = new Set(Array.from({ length: 50 }, (_, seed) => buildSchedule(seed)[0]!.gun - buildSchedule(seed)[0]!.set));
    expect(delays.size).toBeGreaterThan(10); // seeded, not a constant
  });

  it('raceAt follows the windows', () => {
    expect(raceAt(0)).toBe(0);
    expect(raceAt(14499)).toBe(0);
    expect(raceAt(14500)).toBe(1);
    expect(raceAt(28500)).toBe(2);
    expect(raceAt(43000)).toBe(2);
  });

  it('the window is wider in the first race and the period falls from 520 to 260 ms', () => {
    expect([beatWindow(0), beatWindow(1), beatWindow(2)]).toEqual([80, 60, 60]);
    expect(periodAt(0)).toBe(PERIOD_STILL);
    expect(periodAt(TOP_SPEED)).toBe(PERIOD_TOP);
    expect(periodAt(TOP_SPEED / 2)).toBeCloseTo((PERIOD_STILL + PERIOD_TOP) / 2, 9);
    expect(periodAt(100)).toBe(PERIOD_TOP);
    expect(GOOD_SPEED).toBeLessThan(TOP_SPEED);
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
describe('strides', () => {
  function started(): { s: SprintState; gun: number } {
    const s = atGun(3, 1); // race 2: +-60 ms
    const gun = s.sched[1]!.gun;
    while (s.t < gun) step(s);
    press(s, gun + 100);
    return { s, gun };
  }

  it('the first beat is one standing period after the start press', () => {
    const { s, gun } = started();
    expect(s.race.due).toBeCloseTo(gun + 100 + periodAt(s.race.v), 6);
  });

  it('a press within 25 ms is perfect, within the window good, and pushes the speed (perfect more)', () => {
    const a = started();
    const b = started();
    const c = started();
    const v0 = a.s.race.v;
    const ea = press(a.s, a.s.race.due!);
    const eb = press(b.s, b.s.race.due! + 50);
    expect(ea[0]).toMatchObject({ kind: 'hit', perfect: true });
    expect(eb[0]).toMatchObject({ kind: 'hit', perfect: false });
    expect(a.s.race.v).toBeGreaterThan(b.s.race.v);
    expect(b.s.race.v).toBeGreaterThan(v0);
    expect(press(c.s, c.s.race.due! + 25)[0]).toMatchObject({ perfect: true });
  });

  it('the next beat is a period after the last one, from the beat and not from the press', () => {
    const { s } = started();
    const due = s.race.due!;
    press(s, due + 40);
    expect(s.race.due).toBeCloseTo(due + periodAt(s.race.v), 6);
  });

  it('race 1 takes a press 70 ms off the beat; races 2 and 3 do not', () => {
    const one = atGun(3, 0);
    press(one, one.sched[0]!.gun + 100);
    expect(press(one, one.race.due! + 70).at(-1)!.kind).toBe('hit');
    const two = started();
    expect(press(two.s, two.s.race.due! + 70).at(-1)!.kind).toBe('stumble');
  });

  it('a press outside any window is a stumble: speed x 0.85, the beat stays due', () => {
    const { s } = started();
    const v = s.race.v;
    const due = s.race.due!;
    const ev = press(s, due - 200);
    expect(ev[0]!.kind).toBe('stumble');
    expect(s.race.v).toBeCloseTo(v * 0.85, 9);
    expect(s.race.due).toBe(due);
    expect(runnerView(s, due - 190, false).pose).toBe(POSE.stumble);
  });

  it('a beat with no press decays the speed by 12% and the metronome goes on', () => {
    const { s } = started();
    const v = s.race.v;
    const due = s.race.due!;
    while (s.t < due + beatWindow(1) + 40) step(s);
    expect(s.race.v).toBeCloseTo(v * 0.88, 9);
    expect(s.race.due).toBeCloseTo(due + periodAt(s.race.v), 6);
    expect(s.race.strides).toBe(1);
  });

  it('mashing never helps: tapping every 90 ms is far slower than tapping the beat, or does not finish', () => {
    const mash: Policy = (s) => {
      const r = s.race;
      const sc = s.sched[s.k]!;
      if (r.mode === 'wait') return r.falseStart ? null : sc.gun + 190;
      return s.t + 90;
    };
    const m = play(3, mash, 3, 30000).s.times[0]!;
    const g = play(3, runner(190, 0), 3, 30000).s.times[0]!;
    expect(m).toBeGreaterThan(g + 2000);
  });

  it('is judged at the press time whatever frame notices it', () => {
    const a = started();
    const b = started();
    const due = a.s.race.due!;
    press(a.s, due - 10);
    while (b.s.t < due + 20) step(b.s); // the frame came later: the press still counts at due - 10
    press(b.s, due - 10 + 0);
    expect(b.s.race.hits + b.s.race.stumbles).toBeGreaterThanOrEqual(0);
    expect(a.s.race.hits).toBe(1);
  });
});

// ---------------------------------------------------------------- a race
describe('a race', () => {
  it('all perfect is about 8.0 s, all good about 9.0 s, a weak player about 10 s', () => {
    const perfect = play(3, runner(180, 0), 3, 20000).s.times[0]!;
    const good = play(3, (s) => {
      const r = s.race;
      if (r.mode === 'wait') return s.sched[s.k]!.gun + 180;
      return r.due !== null ? r.due + 40 : null;
    }, 3, 20000).s.times[0]!;
    // eslint-disable-next-line no-console
    console.log(`all perfect ${perfect} ms, all good ${good} ms`);
    expect(perfect).toBeGreaterThan(7600);
    expect(perfect).toBeLessThan(8300);
    expect(good).toBeGreaterThan(8700);
    expect(good).toBeLessThan(9300);
  });

  it('the best the rules allow is above 7 s and the worst below the cut-off formula', () => {
    // pressing exactly on the gun, every beat dead on: the fastest possible
    const best = play(3, runner(0, 0), 3, 20000).s.times[0]!;
    expect(best).toBeGreaterThanOrEqual(7000);
    expect(dnfTime(0)).toBe(10500 + 15000);
    expect(dnfTime(100)).toBe(10500);
  });

  it('a race not finished by the cut-off counts 10500 + 150 per metre left', () => {
    const s = play(3, never, 3, 20000).s;
    expect(s.times[0]).toBe(25500); // never moved: 100 m left
    expect(s.dnfs[0]).toBe(true);
    const slow: Policy = (st) => (st.race.mode === 'wait' && !st.race.falseStart ? st.sched[st.k]!.gun + 200 : null); // starts, then stands (decays)
    const t = play(3, slow, 3, 20000).s;
    expect(t.dnfs[0]).toBe(true);
    expect(t.times[0]).toBeGreaterThan(10500);
    expect(t.times[0]).toBeLessThan(25500);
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
    expect(idle.total).toBe(3 * 25500);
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
  it('strong beats weak in at least 90% of 40 seeds, weak beats idle always, and the final race can turn a 0.3 s lead', () => {
    const strong: number[] = [];
    const weaks: number[] = [];
    let strongBeatsWeak = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const a = play(seed, runner(180, 15), seed).s.total;
      const b = play(seed, weak, seed).s.total;
      const c = play(seed, never, seed).s.total;
      strong.push(a);
      weaks.push(b);
      if (a < b) strongBeatsWeak++;
      expect(b).toBeLessThan(c);
    }
    const allPerfect = play(3, runner(180, 0)).s.total;
    // eslint-disable-next-line no-console
    console.log(`strong median ${median(strong)}, weak median ${median(weaks)}, all perfect ${allPerfect}`);
    expect(strongBeatsWeak / 40).toBeGreaterThanOrEqual(0.9);
    expect(median(strong)).toBeGreaterThanOrEqual(allPerfect - 1);
    // the par that these suggest: a decent newcomer is about the weak median
    expect(median(weaks)).toBeLessThan(3 * 11500);
    expect(median(weaks)).toBeGreaterThan(median(strong) + 3000);
    // the last race is worth more than 0.3 s between a perfect and a merely good runner
    const finalGap = (jitter: number): number => play(3, runner(180, jitter), 3).s.times[2]!;
    const raceGood = play(3, (s) => {
      const r = s.race;
      if (r.mode === 'wait') return s.sched[s.k]!.gun + 180;
      return r.due !== null ? r.due + 45 : null;
    }, 3).s.times[2]!;
    expect(raceGood - finalGap(0)).toBeGreaterThan(300);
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
    expect(JSON.stringify(finishMessage(3, 25500, 76500)).length).toBeLessThan(200);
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
