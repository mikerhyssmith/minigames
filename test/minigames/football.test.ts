import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  FIRST_BALL_MS, GOAL, NEXT_BALL_MS, SHOTS, ShotBook, aimOf, createState, flightOf, keeperAt, kick, parseShot, readyAt, resolveShot, resultSpec,
  restoreShot, shotMessage, step, swipeFor, totalOf, goalsOf, type FootballState,
} from '../../src/minigames/football/logic';
// @ts-expect-error the bots' script is plain JavaScript with no types
import { plan as botPlan, sender as botSender } from '../../scripts/bot-players/football.mjs';

const players: MinigamePlayer[] = [
  { id: 'a', name: 'Ann', colour: '#ff5a5f', character: 'footballer' },
  { id: 'b', name: 'Bob', colour: '#4d8dff', character: 'sprinter' },
];

function swipe(s: FootballState, t: number, tx: number, ty: number) {
  const { dx, dy } = swipeFor(tx, ty);
  return kick(s, t, dx, dy);
}
function runTo(s: FootballState, ms: number): void {
  while (s.t < ms) step(s);
}

// Three scripted players over a whole round: they wait for the ball, then swipe.
//   good: aims to the side the keeper is not leaning, high; clumsy: aims at the middle at the keeper; idle: nothing.
function play(seed: number, who: 'good' | 'poor' | 'idle'): FootballState {
  const s = createState(seed);
  let n = 0;
  while (s.t < 30000 && !s.finished) {
    step(s);
    if (who === 'idle') continue;
    if (s.t >= readyAt(s) + 150 && s.shots.length < SHOTS) {
      const lean = keeperAt(seed, s.t + 120).dir;
      const side = who === 'good' ? -lean : n % 2 === 0 ? 1 : -1;
      const tx = who === 'good' ? 180 + side * 90 : 180 + side * 20;
      const ty = who === 'good' ? 250 : 270;
      swipe(s, s.t + 120, tx, ty);
      n++;
    }
  }
  return s;
}

describe('the meta and the swipe', () => {
  it('reads as agreed', () => {
    const m = MINIGAMES['football']!;
    expect(m).toMatchObject({ title: 'Penalty Kick', instruction: 'Swipe the ball past the keeper.', durationMs: 30000 });
    expect(m.par).toBeUndefined();
    expect(formatScore('football', 50123)).toBe('5 goals');
    expect(formatScore('football', 10000)).toBe('1 goal');
  });

  it('turns a swipe into an aim: direction left or right, length low or high, too long over, sideways nothing', () => {
    expect(aimOf(0, -100)!.tx).toBe(180);
    expect(aimOf(-40, -100)!.tx).toBeLessThan(aimOf(-10, -100)!.tx);
    expect(aimOf(40, -100)!.tx).toBeGreaterThan(180);
    expect(aimOf(0, -60)!.ty).toBeGreaterThan(aimOf(0, -150)!.ty);
    expect(aimOf(0, -40)!.ty).toBe(GOAL.line); // a short swipe rolls along the ground
    expect(aimOf(0, -230)!.ty).toBeLessThan(GOAL.top); // too long
    expect(aimOf(0, 80)).toBeNull();
    expect(aimOf(3, -5)).toBeNull();
    const back = aimOf(swipeFor(100, 240).dx, swipeFor(100, 240).dy)!;
    expect(Math.abs(back.tx - 100)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.ty - 240)).toBeLessThanOrEqual(1);
    expect(flightOf(GOAL.line)).toBeGreaterThan(flightOf(GOAL.top));
  });
});

describe('the keeper and the shot', () => {
  it('sways the same for every phone and leans the way he is going', () => {
    expect(keeperAt(7, 3210)).toEqual(keeperAt(7, 3210));
    expect(keeperAt(7, 3210)).not.toEqual(keeperAt(8, 3210));
    for (let t = 0; t < 20000; t += 137) {
      const k = keeperAt(5, t);
      expect(k.x).toBeGreaterThan(90);
      expect(k.x).toBeLessThan(270);
      expect(keeperAt(5, t + 1).x - k.x).toBeCloseTo(k.dir * Math.abs(keeperAt(5, t + 1).x - k.x), 6);
    }
  });

  it('saves a shot at his dive, scores one the other way, and calls wide and over', () => {
    const seed = 3;
    const k = keeperAt(seed, 4000);
    const at = (side: number) => resolveShot(seed, 0, 4000, 180 + side * 90, 260);
    expect(at(k.dir).outcome).toBe('saved');
    expect(at(-k.dir).outcome).toBe('goal');
    expect(resolveShot(seed, 0, 4000, 420, 250).outcome).toBe('wide');
    expect(resolveShot(seed, 0, 4000, 180 - k.dir * 60, 150).outcome).toBe('over');
    // into the corner pays more than the middle of the goal
    const corner = resolveShot(seed, 0, 4000, 180 - k.dir * 115, 205);
    const middle = resolveShot(seed, 0, 4000, 180 - k.dir * 60, 270);
    expect(corner.outcome).toBe('goal');
    expect(middle.outcome).toBe('goal');
    expect(corner.bonus).toBeGreaterThan(middle.bonus);
    expect(corner.bonus).toBeLessThanOrEqual(99);
  });

  it('dives further and quicker as the round goes on', () => {
    const early = resolveShot(2, 0, 5000, 180, 260);
    const late = resolveShot(2, 7, 5000, 180, 260);
    expect(Math.abs(late.xd - late.keeper.x)).toBeGreaterThanOrEqual(Math.abs(early.xd - early.keeper.x));
  });
});

describe('the round', () => {
  it('gives the first ball at 0.3 s and the next 0.8 s after the last one crossed; no swipe before that', () => {
    const s = createState(1);
    expect(readyAt(s)).toBe(FIRST_BALL_MS);
    expect(swipe(s, 100, 100, 250)).toBeNull();
    const shot = swipe(s, 400, 100, 250)!;
    expect(shot.k).toBe(0);
    expect(readyAt(s)).toBe(shot.crossAt + NEXT_BALL_MS);
    expect(swipe(s, shot.crossAt + 200, 100, 250)).toBeNull();
    expect(swipe(s, shot.crossAt + NEXT_BALL_MS, 100, 250)).not.toBeNull();
  });

  it('ends after eight balls, or at the time limit with whatever is scored', () => {
    const s = createState(4);
    for (let i = 0; i < SHOTS; i++) swipe(s, readyAt(s), 120, 260);
    expect(s.shots).toHaveLength(SHOTS);
    expect(readyAt(s)).toBe(Infinity);
    expect(swipe(s, 25000, 120, 260)).toBeNull();
    let finished = false;
    runTo(s, 30000);
    s.finished = false;
    while (!finished && s.steps < 3000) finished = step(s).length > 0;
    expect(finished).toBe(true);
    expect(MINIGAMES['football']!.durationMs).toBeGreaterThan(s.shots[SHOTS - 1]!.crossAt);
  });

  it('scores goals x 10000 plus the corner bonus, and prints the goals', () => {
    const s = createState(9);
    for (let i = 0; i < 4; i++) swipe(s, readyAt(s), 180 - 100 * keeperAt(9, readyAt(s) + 100).dir, 215);
    expect(totalOf(s.shots)).toBe(goalsOf(s.shots) * 10000 + s.shots.reduce((n, x) => n + x.bonus, 0));
    expect(formatScore('football', totalOf(s.shots))).toBe(`${goalsOf(s.shots)} ${goalsOf(s.shots) === 1 ? 'goal' : 'goals'}`);
  });
});

describe('the channel', () => {
  it('rebuilds a round from the kick messages: a reload, the books of rivals and the folded result agree', () => {
    const live = play(11, 'good');
    const msgs: GameMessage[] = live.shots.map((x, i) => ({ from: 'a', at: x.kt, data: shotMessage(x) }));
    const again = createState(11);
    for (const m of msgs) restoreShot(again, parseShot(m.data)!);
    expect(again.shots).toEqual(live.shots);
    const book = new ResultBook(players, resultSpec(11));
    const shots = new ShotBook(11);
    for (const m of [...msgs, ...msgs]) { book.push(m); shots.push(m); } // a replay twice changes nothing
    expect(book.get('a')!.score).toBe(totalOf(live.shots));
    expect(shots.shots('a')).toEqual(live.shots);
    expect(shots.shots('b')).toEqual([]);
    expect(parseShot(['s', 9, 1, 1, 1])).toBeNull();
    expect(parseShot(['s', 0, 1, 'x', 1])).toBeNull();
  });

  it('gives bots the same numbers: a bot round folds to its plan', () => {
    const p = botPlan(30000, { rand: Math.random, randInt: (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1)) });
    const sent: unknown[][] = [];
    const bot = botSender({ plan: p, seed: 77 });
    for (let t = 0; t <= 30000; t += 100) bot.tick(t, (d: unknown[]) => sent.push(d));
    bot.finish((d: unknown[]) => sent.push(d));
    const book = new ResultBook(players, resultSpec(77));
    sent.forEach((d, i) => book.push({ from: 'b', at: i, data: d }));
    expect(book.get('b')!.score).toBe(bot.result().score);
  });
});

describe('three scripted players over 20 seeds', () => {
  it('a good player beats a clumsy one, who beats one who never swipes', () => {
    let good = 0;
    let poor = 0;
    let idle = 0;
    for (let seed = 1; seed <= 20; seed++) {
      good += totalOf(play(seed, 'good').shots);
      poor += totalOf(play(seed, 'poor').shots);
      idle += totalOf(play(seed, 'idle').shots);
    }
    expect(idle).toBe(0);
    expect(poor).toBeGreaterThan(idle);
    expect(good).toBeGreaterThan(poor * 1.5);
    expect(good / 20 / 10000).toBeGreaterThan(5);
    expect(poor / 20 / 10000).toBeLessThan(5);
  });
});
