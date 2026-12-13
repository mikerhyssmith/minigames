import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import { approach } from '../../src/minigames/baseball/draw';
import {
  CATCH_MS, FLIGHT, FOUL_WINDOW_MS, GAP_MS, HIT_WINDOW_MS, HR_WINDOW_MS, HitBook, PITCHES, STEP_MS, SWING_MS, WINDUP_MS, WORD_MS, adoptOwn, allDecided,
  arrivalAt, buildRound, createState, finishAt, hrOf, judge, parseResult, pitchAt, pressDown, releaseAt, resultMessage,
  resultSpec, scoreOf, step, swingCloseAt, windupStart, wordsOf, type BaseballState,
} from '../../src/minigames/baseball/logic';

// Runs the real state machine to `ms`, tapping at the given times (game time, ascending) as the kit would.
function run(s: BaseballState, ms: number, presses: number[] = [], sent: unknown[][] = []): unknown[][] {
  let i = presses.findIndex((p) => p >= s.t - STEP_MS);
  if (i < 0) i = presses.length;
  while (s.t + STEP_MS / 2 < ms) {
    while (i < presses.length && presses[i]! <= s.t + STEP_MS) pressDown(s, presses[i++]!);
    for (const e of step(s)) sent.push(resultMessage(s, e.k));
  }
  return sent;
}

const gauss = (rng: ReturnType<typeof createRng>, sd: number): number => {
  const u = Math.max(1e-9, rng.next());
  return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
};
type Player = (seed: number, rng: ReturnType<typeof createRng>) => number[];
const timed = (sd: number): Player => (seed, rng) => {
  const r = buildRound(seed);
  return Array.from({ length: PITCHES }, (_, k) => arrivalAt(r, k) - SWING_MS + gauss(rng, sd));
};
const strong = timed(30); // the windows are 60 / 120 / 180 ms: a good finger is within about 30
const clumsy = timed(105);
const idle: Player = () => [];

function scoreFor(player: Player, seed: number): number {
  const s = createState(seed);
  run(s, 36000, player(seed, createRng(seed * 7919 + 13)).sort((a, b) => a - b));
  return s.total;
}
const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 37);

describe('baseball the schedule', () => {
  it('is the kit step, ten pitches, and the round fits the duration', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(PITCHES).toBe(10);
    for (let seed = 0; seed < 200; seed++) {
      const r = buildRound(seed);
      expect(arrivalAt(r, PITCHES - 1) + CATCH_MS + WORD_MS).toBeLessThan(MINIGAMES['baseball']!.durationMs);
    }
    expect(MINIGAMES['baseball']!.par).toBeUndefined();
  });

  it('is the same for the same seed; flights are 900 / 750 / 620 ms, the first two slow, none quicker for being late', () => {
    expect(buildRound(5)).toEqual(buildRound(5));
    expect(FLIGHT).toEqual({ slow: 900, medium: 750, fast: 620 });
    const speeds = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const r = buildRound(seed);
      expect(r.pitches[0]!.speed).toBe('slow');
      expect(r.pitches[1]!.speed).toBe('slow');
      for (const p of r.pitches) {
        speeds.add(p.speed);
        expect(p.flight).toBe(FLIGHT[p.speed]);
      }
    }
    expect([...speeds].sort()).toEqual(['fast', 'medium', 'slow']);
  });

  it('every wind-up is the same length, and the next one starts 1.2 s after the ball is dealt with', () => {
    const r = buildRound(11);
    expect(windupStart(r, 0)).toBe(800);
    for (let k = 0; k < PITCHES; k++) expect(releaseAt(r, k) - windupStart(r, k)).toBe(WINDUP_MS);
    for (let k = 1; k < PITCHES; k++) expect(windupStart(r, k) - swingCloseAt(r, k - 1)).toBe(GAP_MS);
    expect(GAP_MS).toBe(1200);
    expect(SWING_MS).toBeLessThanOrEqual(50);
  });

  it('pitchAt follows the windups', () => {
    const r = buildRound(11);
    expect(pitchAt(r, 0)).toBe(-1);
    expect(pitchAt(r, 800)).toBe(0);
    expect(pitchAt(r, windupStart(r, 1))).toBe(1);
    expect(pitchAt(r, 100000)).toBe(PITCHES - 1);
  });
});

describe('baseball the ball in the air', () => {
  it('moves down the lane at a steady speed, big all the way, and meets its shadow at the plate', () => {
    const ys = [0, 0.25, 0.5, 0.75, 1].map((f) => approach(f).y);
    const steps = ys.slice(1).map((y, i) => y - ys[i]!);
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(1); // linear in the flight, to a pixel
    expect(steps[0]).toBeGreaterThan(20);
    for (const f of [0, 0.5, 1]) expect(approach(f).size).toBeGreaterThanOrEqual(8);
    const end = approach(1);
    expect(end.gy - end.y).toBeLessThanOrEqual(4); // the shadow has come up to the ball at the plate
    expect(approach(0).gy - approach(0).y).toBeGreaterThan(end.gy - end.y);
    expect(approach(0.3).x).toBe(end.x);           // straight down the lane
    let lastY = -1;
    for (let f = 0; f <= 1; f += 0.05) {
      const b = approach(f);
      expect(b.gy).toBeGreaterThanOrEqual(lastY);
      lastY = b.gy;
    }
  });
});

describe('baseball judging and scoring', () => {
  it('a home run inside 60 ms, a hit to 120, a foul to 180, then a miss', () => {
    const a = 5000;
    const at = (e: number): ReturnType<typeof judge> => judge(a + e - SWING_MS, a);
    expect(at(0)).toMatchObject({ kind: 'hr', feet: 470, angle: 0 });
    expect(at(-HR_WINDOW_MS)).toMatchObject({ kind: 'hr', feet: 400 });
    expect(at(HR_WINDOW_MS + 1).kind).toBe('hit');
    expect(at(HIT_WINDOW_MS)).toMatchObject({ kind: 'hit', feet: 200 });
    expect(at(-HIT_WINDOW_MS - 1)).toMatchObject({ kind: 'foul', feet: 0 });
    expect(at(FOUL_WINDOW_MS + 1)).toMatchObject({ kind: 'miss', feet: 0 });
    expect(at(-30).angle).toBeLessThan(0);
    expect(at(30).angle).toBeGreaterThan(0);
  });

  it('scores home runs x 10000 plus the distance of the hits, inside the meta range, and reads 6 HR', () => {
    expect(scoreOf([{ feet: 470 }, { feet: 300 }, { feet: 0 }, { feet: 400 }])).toBe(20000 + 1170);
    const [lo, hi] = MINIGAMES['baseball']!.scoreRange!;
    expect(scoreOf(Array.from({ length: PITCHES }, () => ({ feet: 470 })))).toBeLessThanOrEqual(hi);
    expect(lo).toBe(0);
    expect(formatScore('baseball', 60000 + 2000)).toBe('6 HR');
    expect(hrOf(62000)).toBe(6);
  });

  it('the word is HOME RUN!, HIT, FOUL or MISS, with EARLY or LATE beside all but a home run', () => {
    const sw = (kind: 'hr' | 'hit' | 'foul' | 'miss', e: number | null) =>
      wordsOf({ touch: 0, kind, e, feet: 0, angle: 0, resolveAt: 0, resolved: true });
    expect(sw('hr', 10)).toEqual({ top: 'HOME RUN!', side: '' });
    expect(sw('hit', -50)).toEqual({ top: 'HIT', side: 'EARLY' });
    expect(sw('foul', 100)).toEqual({ top: 'FOUL', side: 'LATE' });
    expect(sw('miss', null)).toEqual({ top: 'MISS', side: '' });
  });
});

describe('baseball input and the round', () => {
  it('a tap in the windup does nothing; the first tap after the release is the swing; one swing a pitch', () => {
    const s = createState(3);
    pressDown(s, releaseAt(s.round, 0) - 100);
    expect(s.swings[0]).toBeNull();
    pressDown(s, arrivalAt(s.round, 0) - SWING_MS);
    expect(s.swings[0]!.kind).toBe('hr');
    const first = s.swings[0];
    pressDown(s, arrivalAt(s.round, 0));
    expect(s.swings[0]).toBe(first);
    expect(s.swings[1]).toBeNull();
  });

  it('an idle phone still decides and sends every pitch, and the round ends after the last word', () => {
    const s = createState(9);
    const sent = run(s, 36000);
    expect(sent).toHaveLength(PITCHES);
    expect(allDecided(s)).toBe(true);
    expect(s.total).toBe(0);
    expect(finishAt(s)).toBeLessThan(MINIGAMES['baseball']!.durationMs);
  });

  it('a hit goes out when the bat meets the ball, with the running total', () => {
    const s = createState(4);
    const t = arrivalAt(s.round, 0) - SWING_MS;
    const sent = run(s, t + SWING_MS + 100, [t]);
    expect(sent[0]).toEqual(['r', 1, 470, 0, 10470]);
  });

  it('a reload: replaying its own results then catching up sends only what was not sent and reports the same total', () => {
    const player = strong(7, createRng(1)).sort((a, b) => a - b);
    const a = createState(7);
    const sentA = run(a, 36000, player);
    const b = createState(7);
    for (const m of sentA.slice(0, 4)) adoptOwn(b, parseResult(m)!, 1000)!;
    const sentB = run(b, 36000, player.slice(4));
    expect(sentA.length).toBe(PITCHES);
    expect(sentB.length).toBeLessThanOrEqual(PITCHES - 4);
    expect(b.total).toBeGreaterThanOrEqual(parseResult(sentA[3])!.total);
  });
});

describe('baseball on the channel', () => {
  const players: MinigamePlayer[] = [
    { id: 'a', name: 'Ann', colour: '#e03030', character: 'sprinter' },
    { id: 'b', name: 'Bo', colour: '#3050e0', character: 'sprinter' },
  ] as unknown as MinigamePlayer[];
  const msg = (from: string, data: unknown, at = 0): GameMessage => ({ from, at, data }) as GameMessage;

  it('folds into the total, shows 3 HR, ignores an older pitch arriving late', () => {
    const book = new ResultBook(players, resultSpec);
    book.push(msg('a', ['r', 5, 300, 0, 30300]));
    book.push(msg('a', ['r', 4, 300, 0, 20300]));
    expect(book.standings().find((r) => r.player.id === 'a')!.result).toMatchObject({ score: 30300, text: '3 HR', attempts: 5 });
    expect(book.standings().find((r) => r.player.id === 'b')!.result).toBeFalsy();
    expect(JSON.stringify(['r', 10, 470, 45, 104700]).length).toBeLessThan(40);
    expect(parseResult(['r', 11, 1, 1, 1])).toBeNull();
  });

  it('HitBook lists each pitch once per player', () => {
    const h = new HitBook();
    h.push(msg('a', ['r', 1, 420, 5, 10420], 100));
    h.push(msg('a', ['r', 1, 420, 5, 10420], 200));
    h.push(msg('a', ['r', 2, 0, 0, 10420], 300));
    expect(h.of('a')).toHaveLength(2);
    expect(h.of('b')).toHaveLength(0);
  });
});

describe('baseball the skill test (20 seeds)', () => {
  it('strong beats clumsy, clumsy beats idle', () => {
    let a = 0;
    let b = 0;
    let c = 0;
    for (const sd of SEEDS) {
      a += hrOf(scoreFor(strong, sd));
      b += hrOf(scoreFor(clumsy, sd));
      c += hrOf(scoreFor(idle, sd));
    }
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
    expect(c).toBe(0);
    expect(a / SEEDS.length).toBeLessThan(PITCHES);
  });
});
