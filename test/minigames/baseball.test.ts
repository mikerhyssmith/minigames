import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rankRows } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  CATCH_MS, CURVE_FLIGHT, boardText, gradeOf, teachPitches, HR_WINDOW_LATE_MS, WINDUP_MAX_MS, WINDUP_MIN_MS, hrWindow, CHANGEUP_FLIGHT, FIRST_WINDUP_MS, HR_WINDOW_MS, HitBook, PAR_SCORE, PITCHES, PITCH_GAP_MS, PLAY_WINDOW_MS,
  STEP_MS, SWING_MS, WINDUP_MS, adoptOwn, allDecided, arrivalAt, buildRound, createState, fastballFlight, feetOf, finishAt, flightFraction, hrOf,
  judge, parseResult, pitchAt, pressDown, releaseAt, resultMessage, resultSpec, scoreOf, step, swingCloseAt, windupStart, wordsOf,
  pitchNumber, type BaseballState,
} from '../../src/minigames/baseball/logic';
import { ballAt } from '../../src/minigames/baseball/draw';

// Runs the real state machine to `ms`, pressing at the given times (game time, ascending) as the kit would.
function run(s: BaseballState, ms: number, presses: number[] = [], sent: unknown[][] = []): unknown[][] {
  let i = presses.findIndex((p) => p >= s.t - STEP_MS);
  if (i < 0) i = presses.length;
  while (s.t + STEP_MS / 2 < ms) {
    // a press between the last step and the next one is judged at its own time, then the step runs
    while (i < presses.length && presses[i]! <= s.t + STEP_MS) pressDown(s, presses[i++]!);
    for (const e of step(s)) sent.push(resultMessage(s, e.k));
  }
  return sent;
}

const gauss = (rng: ReturnType<typeof createRng>, sd: number): number => {
  const u = Math.max(1e-9, rng.next());
  return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
};

type Player = (seed: number, rng: ReturnType<typeof createRng>) => number[]; // touch times, one per swing
const arrival = (seed: number, k: number): number => arrivalAt(buildRound(seed), k);

// Strong: knows the pitch type 150 ms into the flight (so its arrival), timing error sd 25 ms.
const strong: Player = (seed, rng) => Array.from({ length: PITCHES }, (_, k) => arrival(seed, k) - SWING_MS + gauss(rng, 25));
// Weak: a person who watches the ball. Times from the release with an error of sd 50 ms; recognises a changeup or
// a curve 60% of the time (drawn per pitch from the seed's rng), otherwise swings as if it were a fastball of the
// current speed.
const WEAK_SD_MS = 50;
const WEAK_RECOGNISES = 0.6;
const weak: Player = (seed, rng) => {
  const round = buildRound(seed);
  return Array.from({ length: PITCHES }, (_, k) => {
    const p = round.pitches[k]!;
    const sees = rng.next() < WEAK_RECOGNISES;
    const flight = p.type === 'fastball' || sees ? p.flight : fastballFlight(k);
    return releaseAt(round, k) + flight - SWING_MS + gauss(rng, WEAK_SD_MS);
  });
};
const idle: Player = () => [];
// A fixed-delay tapper (release-relative): always swings 400 ms after the windup ends.
const tapper: Player = (seed) => Array.from({ length: PITCHES }, (_, k) => releaseAt(buildRound(seed), k) + 400);
// A spammer at 10 taps a second through the whole round.
const spammer: Player = () => Array.from({ length: 450 }, (_, i) => i * 100);

function scoreFor(player: Player, seed: number): number {
  const s = createState(seed);
  const presses = player(seed, createRng(seed * 7919 + 13)).sort((a, b) => a - b);
  run(s, 42000, presses);
  return s.total;
}
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 37);
const median = (v: number[]): number => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
const hrs = (p: Player): number[] => SEEDS.map((sd) => hrOf(scoreFor(p, sd)));


// A schedule metronome: taps at the windup's start + d on every pitch, blind to the release.
const metronome = (d: number): Player => () => Array.from({ length: PITCHES }, (_, k) => windupStart(k) + d);
// Misses of a player per pitch group, over the seeds.
function missRate(p: Player, from: number, to: number): number {
  let miss = 0;
  let n = 0;
  for (const sd of SEEDS) {
    const s = createState(sd);
    run(s, 42000, p(sd, createRng(sd * 7919 + 13)).sort((a, b) => a - b));
    for (let k = from; k < to; k++) {
      n++;
      if (s.swings[k]!.kind !== 'hr') miss++;
    }
  }
  return miss / n;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const rel = (seed: number, k: number): number => releaseAt(buildRound(seed), k);

describe('baseball and the rest of the build', () => {
  it('uses the kit step, the meta par, duration and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(PAR_SCORE).toBe(MINIGAMES['baseball']!.par);
    for (let seed = 0; seed < 300; seed++) {
      const r = buildRound(seed);
      expect(releaseAt(r, PITCHES - 1) + r.pitches[PITCHES - 1]!.flight + CATCH_MS + SWING_MS + 1000).toBeLessThan(MINIGAMES['baseball']!.durationMs);
    }
    expect(formatScore('baseball', 52140)).toBe('5 HR, 2140 ft');
  });

  it('the best and worst scores the rules allow are inside the meta score range', () => {
    const [lo, hi] = MINIGAMES['baseball']!.scoreRange!;
    const best = scoreOf(Array.from({ length: PITCHES }, () => ({ feet: judge(1000, 1120).feet })));
    expect(best).toBe(125640);
    expect(best).toBeLessThanOrEqual(hi);
    expect(scoreOf(Array.from({ length: PITCHES }, () => ({ feet: 0 })))).toBeGreaterThanOrEqual(lo);
    for (let k = 0; k < PITCHES; k++) for (let e = -300; e <= 300; e += 0.5) {
      const f = judge(1000, 1000 + SWING_MS - e, k).feet;
      expect(f).toBeLessThanOrEqual(470);
      expect(f).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('baseball the schedule', () => {
  it('pitch k winds up from 800 + k * 3400; pitch 1 is a fixed 600 ms fastball with a 1100 ms windup, pitch 2 a 600 ms fastball', () => {
    expect(windupStart(0)).toBe(800);
    expect(windupStart(11)).toBe(800 + 11 * 3400);
    for (let seed = 0; seed < 300; seed++) {
      const r = buildRound(seed);
      expect(r.pitches).toHaveLength(12);
      expect(r.pitches[0]).toEqual({ type: 'fastball', flight: 600, windup: 1100 });
      expect(r.pitches[1]).toMatchObject({ type: 'fastball', flight: 600 });
      expect(releaseAt(r, 0)).toBe(1900);
    }
    expect(buildRound(5)).toEqual(buildRound(5));
  });

  it('the windup of pitches 2 to 12 is seeded between 900 and 1400 ms, the same for everyone with the same seed', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      const r = buildRound(seed);
      for (let k = 1; k < PITCHES; k++) {
        expect(r.pitches[k]!.windup).toBeGreaterThanOrEqual(WINDUP_MIN_MS);
        expect(r.pitches[k]!.windup).toBeLessThanOrEqual(WINDUP_MAX_MS);
        expect(releaseAt(r, k)).toBe(windupStart(k) + r.pitches[k]!.windup);
        seen.add(r.pitches[k]!.windup);
      }
    }
    expect(seen.size).toBeGreaterThan(200);
  });

  it('the fastball starts at 500 ms from pitch 3 and falls in a line to 420 ms; changeup 780, curve 620', () => {
    expect(fastballFlight(2)).toBe(500);
    expect(fastballFlight(11)).toBe(420);
    for (let k = 3; k < PITCHES; k++) expect(fastballFlight(k)).toBeLessThan(fastballFlight(k - 1));
    for (let seed = 0; seed < 100; seed++) for (const p of buildRound(seed).pitches) {
      if (p.type === 'changeup') expect(p.flight).toBe(CHANGEUP_FLIGHT);
      if (p.type === 'curve') expect(p.flight).toBe(CURVE_FLIGHT);
    }
  });

  it('at least four changeups in the round and at least one in pitches 3 to 6, for every seed', () => {
    for (let seed = 0; seed < 3000; seed++) {
      const r = buildRound(seed);
      expect(r.pitches.filter((p) => p.type === 'changeup').length).toBeGreaterThanOrEqual(4);
      expect(r.pitches.slice(2, 6).some((p) => p.type === 'changeup')).toBe(true);
    }
  });

  it('the mix stays near 70/20/10 for pitches 3 to 6 and 40/35/25 for 7 to 12, the four-changeup fix-up pushing changeups up and fastballs down', () => {
    const n = 4000;
    const count = (from: number, to: number): Record<string, number> => {
      const c: Record<string, number> = { fastball: 0, changeup: 0, curve: 0 };
      for (let seed = 0; seed < n; seed++) for (let k = from; k < to; k++) c[buildRound(seed).pitches[k]!.type]!++;
      return c;
    };
    const a = count(2, 6);
    const b = count(6, 12);
    expect(a.fastball! / (n * 4)).toBeGreaterThan(0.6);
    expect(a.fastball! / (n * 4)).toBeLessThan(0.72);
    expect(a.changeup! / (n * 4)).toBeGreaterThan(0.2);
    expect(a.changeup! / (n * 4)).toBeLessThan(0.32);
    expect(b.fastball! / (n * 6)).toBeGreaterThan(0.28);
    expect(b.fastball! / (n * 6)).toBeLessThan(0.42);
    expect(b.changeup! / (n * 6)).toBeGreaterThan(0.34);
    expect(b.changeup! / (n * 6)).toBeLessThan(0.55);
    expect(b.curve! / (n * 6)).toBeGreaterThan(0.17);
  });

  it('pitchAt follows the windups', () => {
    expect(pitchAt(0)).toBe(-1);
    expect(pitchAt(800)).toBe(0);
    expect(pitchAt(800 + 3399)).toBe(0);
    expect(pitchAt(800 + 3400)).toBe(1);
    expect(pitchAt(41000)).toBe(11);
    const r = buildRound(3);
    expect(flightFraction(r, 0, releaseAt(r, 0) - 1)).toBeNull();
    expect(flightFraction(r, 0, releaseAt(r, 0) + 300)).toBeCloseTo(0.5, 9);
    expect(flightFraction(r, 0, arrivalAt(r, 0) + 1)).toBeNull();
  });
});

describe('baseball judging', () => {
  it('home run inside 35 ms: 470 ft at e = 0 falling to 400; in play to 100 ms: 380 down to 150; then a strike', () => {
    const at = (e: number, k = 0) => judge(1000, 1000 + SWING_MS + e, k);
    expect(at(0)).toMatchObject({ kind: 'hr', feet: 470, angle: 0 });
    expect(at(35)).toMatchObject({ kind: 'hr', feet: 400 });
    expect(at(-35)).toMatchObject({ kind: 'hr', feet: 400 });
    expect(at(35.5).kind).toBe('play');
    expect(at(36)).toMatchObject({ kind: 'play', feet: 376 });
    expect(at(100)).toMatchObject({ kind: 'play', feet: 150 });
    expect(at(100.5)).toMatchObject({ kind: 'strike', feet: 0, angle: 0 });
    expect(at(-250).kind).toBe('strike');
  });

  it('on pitches 10 to 12 the home-run window is 25 ms', () => {
    expect(hrWindow(8)).toBe(35);
    expect(hrWindow(9)).toBe(HR_WINDOW_LATE_MS);
    const at = (e: number, k: number) => judge(1000, 1000 + SWING_MS + e, k);
    expect(at(25, 9)).toMatchObject({ kind: 'hr', feet: 400 });
    expect(at(26, 9).kind).toBe('play');
    expect(at(35, 8).kind).toBe('hr');
    expect(at(0, 11).feet).toBe(470);
    expect(at(25.5, 11).feet).toBeLessThan(400);
  });

  it('the angle is e / 100 * 45 degrees in whole degrees: early is pulled (negative), late goes the other way', () => {
    expect(judge(1000, 1120 + 50).angle).toBe(-23); // early by 50 ms
    expect(judge(1000, 1120 - 50).angle).toBe(23);  // late by 50 ms
    expect(judge(1000, 1120 + 10).angle).toBe(-5);
    expect(Number.isInteger(judge(1000, 1120 + 17.3).angle)).toBe(true);
    expect(judge(1000, 1120 - 100).angle).toBe(45);
  });

  it('the words say early or late on every contact, perfect under 10 ms, and a strike says why', () => {
    const swing = (e: number, k = 0) => {
      const s = createState(2);
      const a = arrivalAt(s.round, k);
      s.t = 0;
      s.swings[k] = null;
      // a touch whose error is e: touch = arrival - 120 + e
      const t = a - SWING_MS + e;
      if (k === 0) pressDown(s, t);
      return s.swings[k]!;
    };
    expect(wordsOf(swing(0))).toEqual({ top: 'HOME RUN!', bottom: 'PERFECT, 470 ft', tone: 'good' });
    expect(wordsOf(swing(9))).toMatchObject({ bottom: expect.stringMatching(/^PERFECT, /) });
    expect(wordsOf(swing(20))).toEqual({ top: 'HOME RUN!', bottom: 'A BIT LATE, 430 ft', tone: 'good' });
    expect(wordsOf(swing(-25))).toEqual({ top: 'HOME RUN!', bottom: 'A BIT EARLY, 420 ft', tone: 'good' });
    expect(wordsOf(swing(-50))).toMatchObject({ top: 'IN PLAY', bottom: expect.stringMatching(/^A BIT EARLY, \d+ ft$/) });
    expect(wordsOf(swing(60))).toMatchObject({ top: 'IN PLAY', bottom: expect.stringMatching(/^A BIT LATE, \d+ ft$/) });
    expect(wordsOf(swing(80))).toMatchObject({ top: 'IN PLAY', bottom: expect.stringMatching(/^LATE, \d+ ft$/) });
    expect(wordsOf(swing(-90))).toMatchObject({ top: 'IN PLAY', bottom: expect.stringMatching(/^EARLY, \d+ ft$/) });
    expect(wordsOf(swing(-300))).toEqual({ top: 'STRIKE', bottom: 'WAY EARLY', tone: 'bad' });
    expect(wordsOf(swing(150))).toEqual({ top: 'STRIKE', bottom: 'WAY LATE', tone: 'bad' });
    const none = createState(2);
    run(none, 5000, []);
    expect(wordsOf(none.swings[0]!)).toEqual({ top: 'STRIKE', bottom: 'NO SWING', tone: 'bad' });
  });
});

describe('baseball teaching', () => {
  it('grades the timing error: perfect under 10 ms, a bit up to 60, plain up to 100, way beyond', () => {
    expect(gradeOf(0)).toBe('PERFECT');
    expect(gradeOf(-9.9)).toBe('PERFECT');
    expect(gradeOf(10)).toBe('A BIT LATE');
    expect(gradeOf(-60)).toBe('A BIT EARLY');
    expect(gradeOf(61)).toBe('LATE');
    expect(gradeOf(-100)).toBe('EARLY');
    expect(gradeOf(101)).toBe('WAY LATE');
    expect(gradeOf(-250)).toBe('WAY EARLY');
  });

  it('the first changeup and the first curve are found, and a changeup always exists after pitch 2', () => {
    for (let seed = 0; seed < 500; seed++) {
      const r = buildRound(seed);
      const t = teachPitches(r);
      expect(t.changeup).toBeGreaterThanOrEqual(2);
      expect(r.pitches[t.changeup]!.type).toBe('changeup');
      expect(r.pitches.slice(0, t.changeup).some((p) => p.type === 'changeup')).toBe(false);
      if (t.curve >= 0) {
        expect(r.pitches[t.curve]!.type).toBe('curve');
        expect(r.pitches.slice(0, t.curve).some((p) => p.type === 'curve')).toBe(false);
      }
    }
  });
});

describe('baseball the stage board', () => {
  it('reads home runs and feet in fixed columns; rows tie only when both match', () => {
    expect(boardText(62451)).toBe('6 2451');
    expect(boardText(120900)).toBe('12  900');
    const row = (id: string, score: number) => ({ id, name: id, colour: '#fff', character: 'bear', score, text: boardText(score) });
    const ranked = rankRows([row('a', 62451), row('b', 62451), row('c', 62450), row('d', 50000)], 'higher-wins', 'text');
    expect(ranked.map((r) => r.place)).toEqual([1, 1, 3, 4]);
    expect(ranked.map((r) => !!r.tied)).toEqual([true, true, false, false]);
  });
});

describe('baseball input', () => {
  it('a press in the windup does nothing; the first press after it is the swing; one swing a pitch', () => {
    const s = createState(4);
    pressDown(s, windupStart(0) + 500);
    pressDown(s, releaseAt(s.round, 0) - 1);
    expect(s.swings[0]).toBeNull();
    pressDown(s, releaseAt(s.round, 0) + 100);
    expect(s.swings[0]!.touch).toBe(releaseAt(s.round, 0) + 100);
    pressDown(s, arrivalAt(s.round, 0) - SWING_MS); // would have been a home run, but the first press was the swing
    expect(s.swings[0]!.touch).toBe(releaseAt(s.round, 0) + 100);
    expect(s.swings[0]!.kind).toBe('strike');
    expect(s.swings[1]).toBeNull();
  });

  it('a press while the next windup runs does not swing at the next pitch; one in the gap after a pitch does nothing', () => {
    const s = createState(4);
    pressDown(s, swingCloseAt(s.round, 0) + 50);
    expect(s.swings[0]).toBeNull();
    expect(s.swings[1]).toBeNull();
    pressDown(s, windupStart(1) + 200);
    expect(s.swings[1]).toBeNull();
    pressDown(s, releaseAt(s.round, 1) + 5);
    expect(s.swings[1]).not.toBeNull();
  });

  it('a pitch nobody swung at is decided as NO SWING after it arrives, and every pitch sends a result', () => {
    const s = createState(9);
    const sent = run(s, 42000, []);
    expect(sent).toHaveLength(PITCHES);
    expect(sent.map((m) => m[1])).toEqual(Array.from({ length: PITCHES }, (_, i) => i + 1));
    expect(sent.every((m) => m[2] === 0 && m[4] === 0)).toBe(true);
    expect(wordsOf(s.swings[3]!).bottom).toBe('NO SWING');
    expect(allDecided(s)).toBe(true);
    expect(finishAt(s)).toBeLessThan(42000);
  });

  it('the result goes out when the bat meets the ball (touch + 120), with the running total', () => {
    const s = createState(11);
    const t0 = arrivalAt(s.round, 0) - SWING_MS;
    const sent = run(s, t0 + 60, [t0]);
    expect(sent).toHaveLength(0);
    run(s, t0 + SWING_MS + 20, [], sent);
    expect(sent).toEqual([['r', 1, 470, 0, 10470]]);
  });
});

describe('baseball a reload', () => {
  it('replaying its own results into a fresh state, then catching up, sends only what was not sent and reports the same total', () => {
    const seed = 21;
    const live = createState(seed);
    const presses = Array.from({ length: 6 }, (_, k) => arrival(seed, k) - SWING_MS + (k % 2 ? 12 : -9));
    const sent = run(live, arrivalAt(live.round, 5) + 400, presses);
    expect(sent).toHaveLength(6);
    const fresh = createState(seed);
    sent.forEach((m, i) => adoptOwn(fresh, parseResult(m)!, 3000 + i));
    expect(fresh.total).toBe(live.total);
    const again = run(fresh, arrivalAt(live.round, 5) + 400, []);
    expect(again).toHaveLength(0);
    expect(fresh.total).toBe(live.total);
    const k = 6;
    const t = arrival(seed, k) - SWING_MS;
    const more = run(fresh, t + SWING_MS + 20, [t], []);
    expect(more).toHaveLength(1);
    expect(more[0]![1]).toBe(7);
    expect(more[0]![4]).toBeGreaterThanOrEqual(live.total);
  });
});

describe('baseball on the channel', () => {
  const players: MinigamePlayer[] = [
    { id: 'a', name: 'Ann', colour: '#4d8dff', character: 'bear' },
    { id: 'b', name: 'Bo', colour: '#ff5a8a', character: 'fox' },
  ];
  const msg = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

  it('folds into the total and 3 HR, ignores older pitches arriving late, and a player with none has no result', () => {
    const book = new ResultBook(players, resultSpec);
    book.push(msg('a', 1, ['r', 1, 450, 0, 10450]));
    book.push(msg('a', 2, ['r', 2, 0, 0, 10450]));
    book.push(msg('a', 3, ['r', 3, 410, -5, 20860]));
    book.push(msg('a', 4, ['r', 2, 0, 0, 10450]));
    book.push(msg('a', 5, ['g', 1, 2]));
    book.push(msg('a', 6, ['r', 4, 300, 5, 21160]));
    expect(book.get('a')).toMatchObject({ score: 21160, text: '2 HR' });
    expect(book.get('b')).toBeNull();
    expect(book.standings()[0]!.player.id).toBe('a');
  });

  it('messages are small', () => {
    expect(JSON.stringify(['r', 12, 470, -45, 125640]).length).toBeLessThan(200);
  });

  it('HitBook lists each pitch once and none for a strike', () => {
    const b = new HitBook();
    b.push(msg('a', 10, ['r', 1, 430, 4, 10430]));
    b.push(msg('a', 11, ['r', 1, 0, 0, 0]));
    b.push(msg('a', 12, ['r', 2, 0, 0, 10430]));
    expect(b.of('a')).toHaveLength(2);
    expect(b.hitOn('a', 1)?.feet).toBe(430);
    expect(b.hitOn('a', 2)).toBeNull();
  });
});

describe('baseball the skill test (40 seeds)', () => {
  const strongH = hrs(strong);
  const weakH = hrs(weak);
  const spamH = hrs(spammer);
  const tapperH = hrs(tapper);
  const metronomeBest = (): { d: number; median: number } => {
    let best = { d: 0, median: -1 };
    for (let d = 1300; d <= 1800; d += 20) {
      const m = median(hrs(metronome(d)));
      if (m > best.median) best = { d, median: m };
    }
    return best;
  };

  it('prints the medians', () => {
    const line = (n: string, p: Player): string => {
      const h = hrs(p);
      return `${n}: median ${median(h)} HR (mean ${mean(h).toFixed(2)}), median score ${median(SEEDS.map((sd) => scoreFor(p, sd)))}`;
    };
    const mb = metronomeBest();
    console.log([
      line('strong', strong), `strong 12 HR in ${strongH.filter((h) => h === 12).length} of 40 seeds`, line('weak', weak), line('idle', idle),
      line('tapper 400', tapper), line('spammer', spammer), `best schedule metronome: windup start + ${mb.d} ms, median ${mb.median} HR`,
      `strong miss rate pitches 3-9 ${missRate(strong, 2, 9).toFixed(3)}, 10-12 ${missRate(strong, 9, 12).toFixed(3)}`,
    ].join('\n'));
  });

  it('strong beats weak in at least 90% of seeds; weak beats idle in all', () => {
    let wins = 0;
    for (const sd of SEEDS) {
      if (scoreFor(strong, sd) > scoreFor(weak, sd)) wins++;
      expect(scoreFor(weak, sd)).toBeGreaterThan(scoreFor(idle, sd));
    }
    expect(wins / SEEDS.length).toBeGreaterThanOrEqual(0.9);
  });

  it('strong leaves room at the top: mean at most 9.5 HR, median at most 10, 12 HR in at most 2 of 40 seeds', () => {
    expect(mean(strongH)).toBeLessThanOrEqual(9.5);
    expect(median(strongH)).toBeLessThanOrEqual(10);
    expect(strongH.filter((h) => h === 12).length).toBeLessThanOrEqual(2);
  });

  it('the 400 ms release tapper and the spammer are each at least 2 HR below the weak median', () => {
    expect(median(weakH) - median(tapperH)).toBeGreaterThanOrEqual(2);
    expect(median(weakH) - median(spamH)).toBeGreaterThanOrEqual(2);
  });

  it('the best blind schedule metronome (windup start + 1300 to 1800 ms) is at least 2 HR below the weak median', () => {
    expect(median(weakH) - metronomeBest().median).toBeGreaterThanOrEqual(2);
  });

  it('the par is the weak median in home runs', () => {
    expect(PAR_SCORE).toBe(median(weakH) * 10000);
  });

  it('the end is harder: strong misses more per pitch in pitches 10 to 12 than in 3 to 9', () => {
    expect(missRate(strong, 9, 12)).toBeGreaterThan(missRate(strong, 2, 9));
  });

  it('the last three pitches are worth over 20% of the strong total', () => {
    const totals = SEEDS.map((sd) => scoreFor(strong, sd));
    const withoutLast = SEEDS.map((sd) => {
      const s = createState(sd);
      const presses = strong(sd, createRng(sd * 7919 + 13)).filter((_, k) => k < PITCHES - 3).sort((a, b) => a - b);
      run(s, 42000, presses);
      return s.total;
    });
    expect(median(totals.map((t, i) => (t - withoutLast[i]!) / t))).toBeGreaterThanOrEqual(0.2);
  });

  it('a press held from before go is just one press: the first press after the windup', () => {
    const s = createState(1);
    run(s, 42000, [0]);
    expect(s.total).toBe(0);
    void rel;
  });
});

describe('baseball fix 5: honest drawing and words', () => {
  it('the drawn ball moves toward the plate at a steady speed for every pitch type (under 10% across the flight)', () => {
    for (const curve of [false, true]) {
      for (const ms of [CURVE_FLIGHT, CHANGEUP_FLIGHT, 600, 420]) {
        // the speed over each quarter of the flight, from the drawn (whole-pixel) positions
        const q = [0, 0.25, 0.5, 0.75, 1].map((f) => ballAt(f, curve).y);
        const v = [1, 2, 3, 4].map((i) => (q[i]! - q[i - 1]!) / (0.25 * ms) * 1000);
        expect(Math.max(...v) / Math.min(...v) - 1, `${ms} ms curve=${curve}`).toBeLessThan(0.1);
      }
    }
    // the curve bends sideways only, and is back on the aim line at the plate
    expect(ballAt(1, true).x).toBe(ballAt(1, false).x);
    expect(ballAt(0, true).x).toBe(ballAt(0, false).x);
    expect(ballAt(0.5, true).x).not.toBe(ballAt(0.5, false).x);
  });

  it('a tap after the ball has passed says TOO LATE; no tap says NO SWING', () => {
    const s = createState(4);
    pressDown(s, swingCloseAt(s.round, 0) + 50);
    run(s, swingCloseAt(s.round, 1) + 50);
    expect(wordsOf(s.swings[0]!).bottom).toBe('TOO LATE');
    expect(wordsOf(s.swings[1]!).bottom).toBe('NO SWING');
    expect(s.swings[0]!.kind).toBe('strike');
    expect(s.total).toBe(0);
  });

  it('the pitch number turns over at the windup, like the phones', () => {
    const s = createState(4);
    expect(pitchNumber(0)).toBe(1);
    expect(pitchNumber(windupStart(1) - 1)).toBe(1);
    expect(pitchNumber(windupStart(1))).toBe(2);
    expect(pitchNumber(swingCloseAt(s.round, 0) + 1)).toBe(1);
    expect(pitchNumber(1e9)).toBe(PITCHES);
  });
});
