import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  FIRST_BALL_MS, GOAL, HAND_X, NEXT_BALL_MS, REACH_UP, SHOTS, WINDUP_MS, ShotBook, aimOf, ballAt, createState, flightOf, keeperAt, keeperLook, kick,
  parseShot, readyAt, resolveShot, resultSpec, restoreShot, shotMessage, step, swipeFor, swipeSpeed, totalOf, goalsOf, type FootballState,
} from '../../src/minigames/football/logic';
// @ts-expect-error the bots' script is plain JavaScript with no types
import { plan as botPlan, sender as botSender } from '../../scripts/bot-players/football.mjs';

const players: MinigamePlayer[] = [
  { id: 'a', name: 'Ann', colour: '#ff5a5f', character: 'footballer' },
  { id: 'b', name: 'Bob', colour: '#4d8dff', character: 'sprinter' },
];

// A swipe let go at game time t that sends the ball to (tx, ty).
function swipe(s: FootballState, t: number, tx: number, ty: number) {
  const { dx, dy, speed } = swipeFor(tx, ty);
  return kick(s, t, dx, dy, speed);
}
const topOf = (p: number): number => GOAL.line - p * (GOAL.line - GOAL.top); // the height a power p sends the ball to
function runTo(s: FootballState, ms: number): void {
  while (s.t < ms) step(s);
}

// Three scripted players over a whole round: they wait for the ball, then swipe.
//   good: away from the keeper's lean, at a drive's power; clumsy: wild direction and power; idle: nothing.
function play(seed: number, who: 'good' | 'poor' | 'idle'): FootballState {
  const s = createState(seed);
  let n = 0;
  while (s.t < 30000 && !s.finished) {
    step(s);
    if (who === 'idle') continue;
    if (s.t >= readyAt(s) + 150 && s.shots.length < SHOTS) {
      const lean = keeperAt(seed, s.t + 120 + WINDUP_MS).dir;
      const wobble = Math.sin(seed * 12.9 + n * 78.2);
      const tx = who === 'good' ? 180 - lean * (52 + 10 * wobble) : 180 + wobble * 90;
      const ty = who === 'good' ? topOf(0.5 + 0.1 * wobble) : topOf(0.5 + Math.cos(seed * 4.1 + n * 3.3) * 0.7);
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

  it('takes direction from the swipe and power from its speed, not its length', () => {
    expect(aimOf(0, -100, 1000)!.tx).toBe(180);
    expect(aimOf(-40, -100, 1000)!.tx).toBeLessThan(aimOf(-10, -100, 1000)!.tx);
    expect(aimOf(40, -100, 1000)!.tx).toBeGreaterThan(180);
    expect(aimOf(0, -100, 600)!.ty).toBeGreaterThan(aimOf(0, -100, 1800)!.ty);
    expect(aimOf(0, -100, 1500)).toEqual(aimOf(0, -250, 1500)); // length makes no difference
    expect(aimOf(0, -100, 100)!.ty).toBe(GOAL.line);             // a slow drag is a ground pass
    expect(aimOf(0, -100, 3600)!.ty).toBeLessThan(GOAL.top - 8); // a wild flick is over
    expect(aimOf(0, 80, 1500)).toBeNull();
    expect(aimOf(3, -5, 1500)).toBeNull();
    const w = swipeFor(130, topOf(0.6));
    const back = aimOf(w.dx, w.dy, w.speed)!;
    expect(Math.abs(back.tx - 130)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.ty - topOf(0.6))).toBeLessThanOrEqual(1);
    expect(flightOf(GOAL.line)).toBeGreaterThan(flightOf(GOAL.top));
  });

  it('measures finger speed over the last 80 ms only', () => {
    const slowThenFlick = [{ x: 0, y: 0, ms: 0 }, { x: 0, y: -40, ms: 300 }, { x: 0, y: -40, ms: 400 }, { x: 0, y: -120, ms: 440 }, { x: 0, y: -160, ms: 480 }];
    expect(swipeSpeed(slowThenFlick)).toBeCloseTo(((120 / 0.08) * 1), -1);
    const slow = [{ x: 0, y: 0, ms: 0 }, { x: 0, y: -30, ms: 200 }, { x: 0, y: -60, ms: 400 }];
    expect(swipeSpeed(slow)).toBeCloseTo(150, -1);
    expect(swipeSpeed([{ x: 1, y: 1, ms: 5 }])).toBe(0);
  });
});

describe('the keeper and the shot', () => {
  it('sways the same for every phone and leans the way he is going, always inside the goal', () => {
    expect(keeperAt(7, 3210)).toEqual(keeperAt(7, 3210));
    expect(keeperAt(7, 3210)).not.toEqual(keeperAt(8, 3210));
    for (let t = 0; t < 20000; t += 137) {
      const k = keeperAt(5, t);
      expect(k.x).toBeGreaterThan(GOAL.l + 20);
      expect(k.x).toBeLessThan(GOAL.r - 20);
      expect(keeperAt(5, t + 1).x - k.x).toBeCloseTo(k.dir * Math.abs(keeperAt(5, t + 1).x - k.x), 6);
    }
  });

  it('saves a shot at him, a soft one anywhere he can walk, and beats him on the side he is not leaning to', () => {
    const seed = 3;
    const kt = 4000;
    const k = keeperAt(seed, kt);
    expect(resolveShot(seed, 0, kt, k.x, topOf(0.5)).outcome).toBe('saved');
    expect(resolveShot(seed, 0, kt, k.x + 6, topOf(0.1)).outcome).toBe('saved');
    expect(resolveShot(seed, 0, kt, 180 - k.dir * 70, topOf(0.55)).outcome).toBe('goal');
    // the lean side needs the corner; the other side is easier
    const lean = resolveShot(seed, 0, kt, k.x + k.dir * 50, topOf(0.5));
    const away = resolveShot(seed, 0, kt, k.x - k.dir * 50, topOf(0.5));
    expect(lean.outcome).toBe('saved');
    expect(away.outcome).toBe('goal');
    expect(resolveShot(seed, 0, kt, 180 + 120, topOf(0.5)).outcome).toBe('wide');
    expect(resolveShot(seed, 0, kt, 180, topOf(1.4)).outcome).toBe('over');
    const corner = resolveShot(seed, 0, kt, 180 - k.dir * 70, topOf(0.8));
    const middle = resolveShot(seed, 0, kt, 180 - k.dir * 45, topOf(0.3));
    expect(corner.outcome).toBe('goal');
    expect(middle.outcome).toBe('goal');
    expect(corner.bonus).toBeGreaterThan(middle.bonus);
    expect(corner.bonus).toBeLessThanOrEqual(99);
  });

  it('gives a harder shot less time: the same aim that is saved slowly goes in quickly', () => {
    let beaten = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const k = keeperAt(seed, 5000);
      const tx = k.x - k.dir * 45;
      const soft = resolveShot(seed, 0, 5000, tx, topOf(0.3));
      const hard = resolveShot(seed, 0, 5000, tx, topOf(0.9));
      expect(soft.flight).toBeGreaterThan(hard.flight);
      if (soft.outcome === 'saved' && hard.outcome === 'goal') beaten++;
    }
    expect(beaten).toBeGreaterThan(10);
  });

  it('what is drawn is what is decided: at the crossing a saved ball is in his hands and a goal is not', () => {
    let saved = 0;
    let goals = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (let kt = 1000 + seed * 37; kt < 1000 + seed * 37 + 9000; kt += 700) {
        for (let tx = GOAL.l; tx <= GOAL.r; tx += 9) {
          for (let p = 0.05; p <= 1.01; p += 0.19) {
            const shot = resolveShot(seed, 3, kt, tx, topOf(p));
            if (shot.outcome === 'wide' || shot.outcome === 'over') continue;
            const look = keeperLook(seed, [shot], shot.crossAt);
            const off = Math.abs(tx - look.x);
            const high = GOAL.line - shot.ty > REACH_UP;
            if (shot.outcome === 'saved') {
              saved++;
              expect(off).toBeLessThanOrEqual(HAND_X + 1e-6);
              expect(ballAt(shot, shot.crossAt).x).toBeCloseTo(look.x, 6); // the ball ends in his hands
            } else {
              goals++;
              expect(off > HAND_X || high).toBe(true);
            }
            expect(look.x).toBeCloseTo(shot.xEnd, 6);
          }
        }
      }
    }
    expect(saved).toBeGreaterThan(500);
    expect(goals).toBeGreaterThan(500);
  });
});

describe('the round', () => {
  it('gives the first ball at 0.3 s and the next 0.8 s after the last one crossed; no swipe before that', () => {
    const s = createState(1);
    expect(readyAt(s)).toBe(FIRST_BALL_MS);
    expect(swipe(s, 100, 100, topOf(0.5))).toBeNull();
    const shot = swipe(s, 400, 100, topOf(0.5))!;
    expect(shot.k).toBe(0);
    expect(shot.kt).toBe(400 + WINDUP_MS); // the ball leaves after the wind-up
    expect(readyAt(s)).toBe(shot.crossAt + NEXT_BALL_MS);
    expect(swipe(s, shot.crossAt + 200, 100, topOf(0.5))).toBeNull();
    expect(swipe(s, shot.crossAt + NEXT_BALL_MS, 100, topOf(0.5))).not.toBeNull();
  });

  it('ends after eight balls, or at the time limit with whatever is scored', () => {
    const s = createState(4);
    for (let i = 0; i < SHOTS; i++) swipe(s, readyAt(s), 150, topOf(0.5));
    expect(s.shots).toHaveLength(SHOTS);
    expect(readyAt(s)).toBe(Infinity);
    expect(swipe(s, 25000, 150, topOf(0.5))).toBeNull();
    let finished = false;
    runTo(s, 30000);
    s.finished = false;
    while (!finished && s.steps < 3000) finished = step(s).length > 0;
    expect(finished).toBe(true);
    expect(MINIGAMES['football']!.durationMs).toBeGreaterThan(s.shots[SHOTS - 1]!.crossAt);
  });

  it('scores goals x 10000 plus the corner bonus, and prints the goals', () => {
    const s = createState(9);
    for (let i = 0; i < 4; i++) swipe(s, readyAt(s), 180 - 62 * keeperAt(9, readyAt(s) + 100 + WINDUP_MS).dir, topOf(0.6));
    expect(goalsOf(s.shots)).toBeGreaterThan(0);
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
    expect(good / 20 / 10000).toBeGreaterThan(4.5);
    expect(poor / 20 / 10000).toBeLessThan(3.5);
  });
});
