import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  FIRST_BALL_MS, GOAL, HAND_X, NEXT_BALL_MS, REACH_UP, SHOTS, SPOT, WINDUP_MS, ShotBook, aimOf, ballAt, createState, flightOfSpeed, keeperAt, keeperLook, kick,
  parseShot, readyAt, resolveShot, resultSpec, restoreShot, shotMessage, step, swipeFor, swipeSpeed, totalOf, goalsOf, type FootballState,
} from '../../src/minigames/football/logic';
import { moodOf } from '../../src/minigames/football/draw';
// @ts-expect-error the bots' script is plain JavaScript with no types
import { plan as botPlan, sender as botSender } from '../../scripts/bot-players/football.mjs';

const players: MinigamePlayer[] = [
  { id: 'a', name: 'Ann', colour: '#ff5a5f', character: 'footballer' },
  { id: 'b', name: 'Bob', colour: '#4d8dff', character: 'sprinter' },
];

const high = (p: number): number => GOAL.line - p * (GOAL.line - GOAL.top); // the screen height a fraction p of the way up the goal
const FLIGHT = flightOfSpeed(1100);
// A swipe from the ball that lifts where the ball should go, let go at game time t.
function swipe(s: FootballState, t: number, tx: number, ty: number, speed = 1100) {
  const w = swipeFor(tx, ty, speed);
  return kick(s, t, w.x0, w.y0, w.x1, w.y1, w.speed);
}
function runTo(s: FootballState, ms: number): void {
  while (s.t < ms) step(s);
}

// Four scripted players over a whole round: they wait for the ball, then swipe. good: at the corner away from the keeper's
// lean; blind: anywhere in the goal at any height; stare: straight at the keeper; idle: nothing.
type Who = 'good' | 'blind' | 'stare' | 'idle';
function play(seed: number, who: Who): FootballState {
  const s = createState(seed);
  let n = 0;
  while (s.t < 30000 && !s.finished) {
    step(s);
    if (who === 'idle') continue;
    if (s.t >= readyAt(s) + 150 && s.shots.length < SHOTS) {
      const t = s.t + 120;
      const keeper = keeperAt(seed, t + WINDUP_MS);
      const w = Math.sin(seed * 12.9 + n * 78.2);
      const w2 = Math.cos(seed * 4.1 + n * 3.3);
      const w3 = Math.sin(seed * 7.7 + n * 1.9);
      let tx: number;
      let ty: number;
      if (who === 'good') {
        tx = 180 - keeper.dir * (86 + 22 * w);
        ty = high(0.45 + 0.15 * w2);
        if (n === 5) tx = 180 + keeper.dir * 40; // one bad read
      } else if (who === 'blind') {
        tx = 180 + w * 122;
        ty = w3 > 0.85 ? GOAL.line + 50 : high(0.5 + 0.5 * w2);
      } else {
        tx = keeper.x + w * 4;
        ty = high(0.35 + 0.25 * w2);
      }
      swipe(s, t, tx, ty, 900 + 300 * w3);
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

  it('sends the ball where the swipe points: straight up is the middle, 20 degrees left is clearly left', () => {
    const up = aimOf(180, 540, 180, 230, 1000)!;
    expect(up.tx).toBe(180);
    const left = aimOf(180, 540, 180 - Math.tan(0.35) * 320, 220, 1000)!;
    const right = aimOf(180, 540, 180 + Math.tan(0.35) * 320, 220, 1000)!;
    expect(left.tx).toBeLessThan(180 - 80);
    expect(left.tx).toBeGreaterThan(GOAL.l);                  // still a goal
    expect(right.tx).toBe(360 - left.tx);
    // the line from the ball through the finger, met at the goal line: a short swipe, down on the grass
    const low = aimOf(180, 540, 150, 400, 1000)!;
    expect(low.ty).toBe(GOAL.line);
    expect(low.tx).toBeCloseTo(180 - 30 * ((SPOT.y - GOAL.line) / (SPOT.y - 400)), 0);
    // a swipe that starts away from the ball still points from the ball through where it lifted
    expect(aimOf(100, 620, 180, 300, 1000)!.tx).toBe(180);
  });

  it('lifts the ball with a longer swipe and sends it over only when the swipe runs well past the goal', () => {
    const ty = (y: number): number => aimOf(180, 540, 180, y, 1000)!.ty;
    expect(ty(420)).toBe(GOAL.line);                          // short: along the ground
    expect(ty(210)).toBeGreaterThan(ty(170));                 // longer is higher
    expect(ty(GOAL.top)).toBe(GOAL.top);                      // as far as the crossbar: the top corner
    expect(ty(GOAL.top - 14)).toBe(GOAL.top);                 // a little past it is still in
    expect(resolveShot(1, 0, 2000, 180, ty(GOAL.top - 14), FLIGHT).outcome).not.toBe('over');
    expect(resolveShot(1, 0, 2000, 180, ty(90), FLIGHT).outcome).toBe('over');
    expect(resolveShot(1, 0, 2000, 340, high(0.5), FLIGHT).outcome).toBe('wide');
  });

  it('never fails a slow swipe: the speed only sets how fast the ball travels', () => {
    const slow = aimOf(180, 540, 140, 230, 30)!;
    const fast = aimOf(180, 540, 140, 230, 2400)!;
    expect(slow).not.toBeNull();
    expect({ tx: slow.tx, ty: slow.ty }).toEqual({ tx: fast.tx, ty: fast.ty });
    expect(slow.flight).toBeGreaterThan(fast.flight);
    expect(aimOf(180, 540, 180, 600, 1500)).toBeNull();       // backwards
    expect(aimOf(180, 540, 184, 525, 1500)).toBeNull();       // a touch
    const w = swipeFor(130, high(0.6));
    const back = aimOf(w.x0, w.y0, w.x1, w.y1, w.speed)!;
    expect(Math.abs(back.tx - 130)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.ty - high(0.6))).toBeLessThanOrEqual(1);
  });

  it('draws the flight along the finger line, shrinking as it goes', () => {
    const s = resolveShot(2, 0, 2000, 110, high(0.5), FLIGHT);
    const dx = s.tx - SPOT.x;
    const dy = s.ty - SPOT.y;
    let dia = 99;
    for (let f = 0.1; f <= 1.001; f += 0.1) {
      const b = ballAt(s, s.kt + f * s.flight);
      expect(Math.abs((b.x - SPOT.x) * dy - (b.y - SPOT.y) * dx)).toBeLessThan(3 * Math.hypot(dx, dy));
      expect(b.dia).toBeLessThanOrEqual(dia);
      dia = b.dia;
    }
    expect(ballAt(s, s.kt).dia).toBeGreaterThan(ballAt(s, s.crossAt).dia);
    expect(ballAt(s, s.crossAt).x).toBeCloseTo(s.tx, 3);
  });

  it('measures finger speed over the last 80 ms only', () => {
    const slowThenFlick = [{ x: 0, y: 0, ms: 0 }, { x: 0, y: -40, ms: 300 }, { x: 0, y: -40, ms: 400 }, { x: 0, y: -120, ms: 440 }, { x: 0, y: -160, ms: 480 }];
    expect(swipeSpeed(slowThenFlick)).toBeCloseTo(((120 / 0.08) * 1), -1);
    expect(swipeSpeed([{ x: 1, y: 1, ms: 5 }])).toBe(0);
  });
});

describe('the keeper and the shot', () => {
  it('sways the same for every phone and leans the way he is going, always inside the goal', () => {
    expect(keeperAt(7, 3210)).toEqual(keeperAt(7, 3210));
    expect(keeperAt(7, 3210)).not.toEqual(keeperAt(8, 3210));
    for (let t = 0; t < 20000; t += 137) {
      const k = keeperAt(5, t);
      expect(k.x).toBeGreaterThan(GOAL.l + 40);
      expect(k.x).toBeLessThan(GOAL.r - 40);
      expect(keeperAt(5, t + 1).x - k.x).toBeCloseTo(k.dir * Math.abs(keeperAt(5, t + 1).x - k.x), 6);
    }
  });

  it('saves a shot at him and beats him on the side he is not leaning to', () => {
    const seed = 3;
    const kt = 4000;
    const k = keeperAt(seed, kt);
    expect(resolveShot(seed, 0, kt, k.x, high(0.5), FLIGHT).outcome).toBe('saved');
    expect(resolveShot(seed, 0, kt, k.x + 6, high(0.05), FLIGHT).outcome).toBe('saved');
    expect(resolveShot(seed, 0, kt, 180 - k.dir * 100, high(0.5), FLIGHT).outcome).toBe('goal');
    expect(resolveShot(seed, 0, kt, k.x - k.dir * 80, high(0.5), FLIGHT).outcome).toBe('goal');
    expect(resolveShot(seed, 0, kt, k.x, high(0.95), FLIGHT).outcome).toBe('goal'); // over his hands, under the bar
    const corner = resolveShot(seed, 0, kt, 180 - k.dir * 120, high(0.9), FLIGHT);
    const middle = resolveShot(seed, 0, kt, 180 - k.dir * 90, high(0.2), FLIGHT);
    expect(corner.bonus).toBeGreaterThan(middle.bonus);
    expect(corner.bonus).toBeLessThanOrEqual(99);
  });

  it('gives a faster ball less time: the same aim that is saved slowly can go in quickly', () => {
    let beaten = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const k = keeperAt(seed, 5000);
      const tx = k.x + k.dir * 95; // on the side he is leaning to: in reach of a slow ball, just out of it for a quick one
      const slow = resolveShot(seed, 0, 5000, tx, high(0.3), flightOfSpeed(150));
      const fast = resolveShot(seed, 0, 5000, tx, high(0.3), flightOfSpeed(2200));
      expect(slow.flight).toBeGreaterThan(fast.flight);
      if (slow.outcome === 'saved' && fast.outcome === 'goal') beaten++;
    }
    expect(beaten).toBeGreaterThan(3);
  });

  it('what is drawn is what is decided: at the crossing a saved ball is in his hands and a goal is not', () => {
    let saved = 0;
    let goals = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (let kt = 1000 + seed * 37; kt < 1000 + seed * 37 + 9000; kt += 700) {
        for (let tx = GOAL.l; tx <= GOAL.r; tx += 9) {
          for (let p = 0.05; p <= 1.01; p += 0.19) {
            const shot = resolveShot(seed, 3, kt, tx, high(p), flightOfSpeed(500 + p * 1500));
            if (shot.outcome === 'wide' || shot.outcome === 'over') continue;
            const look = keeperLook(seed, [shot], shot.crossAt);
            const off = Math.abs(tx - look.x);
            const tall = GOAL.line - shot.ty > REACH_UP + 8;
            if (shot.outcome === 'saved') {
              saved++;
              expect(off).toBeLessThanOrEqual(HAND_X + 1e-6);
              expect(ballAt(shot, shot.crossAt).x).toBeCloseTo(look.x, 6); // the ball ends in his hands
            } else {
              goals++;
              expect(off > HAND_X || tall || GOAL.line - shot.ty > REACH_UP).toBe(true);
            }
            expect(look.x).toBeCloseTo(shot.xEnd, 6);
          }
        }
      }
    }
    expect(saved).toBeGreaterThan(500);
    expect(goals).toBeGreaterThan(500);
  });

  it('shows the crowd cheer a goal, groan at a save and settle again', () => {
    const goal = resolveShot(3, 0, 4000, 180 - keeperAt(3, 4000).dir * 100, high(0.5), FLIGHT);
    const save = resolveShot(3, 0, 4000, keeperAt(3, 4000).x, high(0.5), FLIGHT);
    expect(moodOf([goal], goal.kt).kind).toBe('idle');
    expect(moodOf([goal], goal.crossAt + 300).kind).toBe('cheer');
    expect(moodOf([save], save.crossAt + 300).kind).toBe('groan');
    expect(moodOf([goal], goal.crossAt + 5000).kind).toBe('idle');
  });
});

describe('the round', () => {
  it('gives the first ball at 0.3 s and the next 0.8 s after the last one crossed; no swipe before that', () => {
    const s = createState(1);
    expect(readyAt(s)).toBe(FIRST_BALL_MS);
    expect(swipe(s, 100, 100, high(0.5))).toBeNull();
    const shot = swipe(s, 400, 100, high(0.5))!;
    expect(shot.k).toBe(0);
    expect(shot.kt).toBe(400 + WINDUP_MS); // the ball leaves after the wind-up
    expect(readyAt(s)).toBe(shot.crossAt + NEXT_BALL_MS);
    expect(swipe(s, shot.crossAt + 200, 100, high(0.5))).toBeNull();
    expect(swipe(s, shot.crossAt + NEXT_BALL_MS, 100, high(0.5))).not.toBeNull();
  });

  it('ends after eight balls, or at the time limit with whatever is scored', () => {
    const s = createState(4);
    for (let i = 0; i < SHOTS; i++) swipe(s, readyAt(s), 150, high(0.5));
    expect(s.shots).toHaveLength(SHOTS);
    expect(readyAt(s)).toBe(Infinity);
    expect(swipe(s, 25000, 150, high(0.5))).toBeNull();
    let finished = false;
    runTo(s, 30000);
    s.finished = false;
    while (!finished && s.steps < 3000) finished = step(s).length > 0;
    expect(finished).toBe(true);
    expect(MINIGAMES['football']!.durationMs).toBeGreaterThan(s.shots[SHOTS - 1]!.crossAt);
  });

  it('scores goals x 10000 plus the corner bonus, and prints the goals', () => {
    const s = createState(9);
    for (let i = 0; i < 4; i++) swipe(s, readyAt(s), 180 - 90 * keeperAt(9, readyAt(s) + 100 + WINDUP_MS).dir, high(0.6));
    expect(goalsOf(s.shots)).toBeGreaterThan(0);
    expect(totalOf(s.shots)).toBe(goalsOf(s.shots) * 10000 + s.shots.reduce((n, x) => n + x.bonus, 0));
    expect(formatScore('football', totalOf(s.shots))).toBe(`${goalsOf(s.shots)} ${goalsOf(s.shots) === 1 ? 'goal' : 'goals'}`);
  });
});

describe('the channel', () => {
  it('rebuilds a round from the kick messages: a reload, the books of rivals and the folded result agree', () => {
    const live = play(11, 'good');
    const msgs: GameMessage[] = live.shots.map((x) => ({ from: 'a', at: x.kt, data: shotMessage(x) }));
    const again = createState(11);
    for (const m of msgs) restoreShot(again, parseShot(m.data)!);
    expect(again.shots).toEqual(live.shots);
    const book = new ResultBook(players, resultSpec(11));
    const shots = new ShotBook(11);
    for (const m of [...msgs, ...msgs]) { book.push(m); shots.push(m); } // a replay twice changes nothing
    expect(book.get('a')!.score).toBe(totalOf(live.shots));
    expect(shots.shots('a')).toEqual(live.shots);
    expect(shots.shots('b')).toEqual([]);
    expect(parseShot(['s', 9, 1, 1, 1, 800])).toBeNull();
    expect(parseShot(['s', 0, 1, 'x', 1, 800])).toBeNull();
    expect(parseShot(['s', 0, 1, 1, 1])).toBeNull();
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

describe('scripted players over 20 seeds', () => {
  it('aiming away from the keeper scores 6 or 7 of 8, swiping blind about 4, swiping at him 0 or 1, not swiping 0', () => {
    const goals = (who: Who): number => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) n += goalsOf(play(seed, who).shots);
      return n / 20;
    };
    const good = goals('good');
    const blind = goals('blind');
    const stare = goals('stare');
    expect(good).toBeGreaterThanOrEqual(5.5);
    expect(good).toBeLessThanOrEqual(7.5);
    expect(blind).toBeGreaterThanOrEqual(3);
    expect(blind).toBeLessThanOrEqual(5);
    expect(stare).toBeLessThanOrEqual(1);
    expect(goals('idle')).toBe(0);
    expect(good).toBeGreaterThan(blind);
    expect(blind).toBeGreaterThan(stare);
  });
});
