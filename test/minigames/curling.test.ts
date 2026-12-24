import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  BACK_Y, BUTTON, FRICTION, GUARD_ID, HACK, HOUSE_REACH, HouseBook, MAX_PULL, POWER, READY_MS, SHEET_L, SHEET_R, STEP_MS,
  STONES, STONE_R, addPull, buildRound, createState, houseScore, isMoving, parseResult, parseThrow, predict, pressDown,
  releaseFinger, restBody, COUNT_EACH_MS, COUNT_FLY_MS, COUNT_LEAD_MS, COUNT_TAIL_MS, FLY_MS, changeMessage, countMs, countStones,
  parseChange, shownTotal, restoreFromResult, resultMessage, resultSpec, step, stepBodies, stoneValue, throwBody,
  throwMessage, trajectory, trajectoryAt,
  type Body, type CurlingEvent, type CurlingState, type Point,
} from '../../src/minigames/curling/logic';

const pullOf = (len: number): Point => ({ x: 0, y: len });
const pullForRange = (range: number): number => Math.sqrt(2 * FRICTION * range) / POWER;

function runFor(s: CurlingState, ms: number): CurlingEvent[] {
  const out: CurlingEvent[] = [];
  for (let i = 0; i < Math.round(ms / STEP_MS); i++) out.push(...step(s));
  return out;
}

// Pull back and let go now, then step until the stone and everything it hit has stopped.
function throwStone(s: CurlingState, pull: Point): CurlingEvent[] {
  pressDown(s);
  addPull(s, pull.x, pull.y);
  releaseFinger(s, s.t);
  const events: CurlingEvent[] = [];
  for (let i = 0; i < 4000 && s.phase !== 'result' && s.phase !== 'count' && s.phase !== 'done'; i++) events.push(...step(s));
  return events;
}

// Step until the next stone is ready.
const waitReady = (s: CurlingState): void => {
  for (let i = 0; i < 200 && s.phase !== 'aim' && s.phase !== 'done'; i++) step(s);
};

function slide(pull: Point, others: Body[] = []): { b: Body; bodies: Body[]; ms: number } {
  const b = throwBody(0, pull)!;
  const bodies = [...others, b];
  let n = 0;
  while (n < 3000 && bodies.some(isMoving)) {
    stepBodies(bodies, STEP_MS);
    n++;
  }
  return { b, bodies, ms: n * STEP_MS };
}

describe('curling meta and round', () => {
  it('uses the kit step, five stones, no par, and the round time fits them', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(STONES).toBe(5);
    expect('par' in MINIGAMES['curling']!).toBe(false);
    expect(MINIGAMES['curling']!.scoreRange).toEqual([0, STONES * 100]);
    expect(formatScore('curling', 212)).toBe('212 pts');
  });

  it('five stones fit in about 30 s: a draw, a full-power throw and the ready pause, five times', () => {
    const draw = slide(pullOf(pullForRange(HACK.y - BUTTON.y))).ms;
    const full = slide(pullOf(MAX_PULL)).ms;
    console.log(`curling pace: draw travel ${draw.toFixed(0)} ms, full-power travel ${full.toFixed(0)} ms, 5 x (draw + ${READY_MS}) = ${(5 * (draw + READY_MS) / 1000).toFixed(1)} s, 5 x (full + ${READY_MS}) = ${(5 * (full + READY_MS) / 1000).toFixed(1)} s`);
    expect((5 * (draw + READY_MS)) / 1000).toBeLessThan(20);
    expect((5 * (full + READY_MS)) / 1000).toBeLessThan(25);
    expect(MINIGAMES['curling']!.durationMs).toBeGreaterThanOrEqual(30000);
  });

  it('builds the same round from a seed, with the centre line left open', () => {
    expect(buildRound(5)).toEqual(buildRound(5));
    expect(Object.keys(buildRound(5))).toEqual(['guard']);
    const sides = new Set<number>();
    for (let seed = 0; seed < 100; seed++) {
      const g = buildRound(seed).guard;
      expect(g.y).toBeGreaterThanOrEqual(270);
      expect(g.y).toBeLessThanOrEqual(300);
      expect(Math.abs(g.x - BUTTON.x)).toBeGreaterThanOrEqual(40);
      sides.add(Math.sign(g.x - BUTTON.x));
      const p = predict(createState(seed), pullOf(pullForRange(HACK.y - BUTTON.y)));
      expect(p.outcome).toBe('rest');
    }
    expect(sides.size).toBe(2);
  });
});

describe('curling physics', () => {
  it('slides straight along the aim and stops where v^2 / 2f says', () => {
    for (const len of [60, 80, 100]) {
      const { b } = slide(pullOf(len));
      expect(HACK.y - b.y).toBeCloseTo(((len * POWER) ** 2) / (2 * FRICTION), 3);
      expect(b.x).toBeCloseTo(HACK.x, 6);
    }
    // aimed 20 degrees to one side: it never leaves that line
    const a = (20 * Math.PI) / 180;
    const { b } = slide({ x: -80 * Math.sin(a), y: 80 * Math.cos(a) });
    expect(Math.atan2(b.x - HACK.x, HACK.y - b.y)).toBeCloseTo(a, 6);
  });

  it('collides as equal discs: the hit stone moves off, and a stone over the side or back line is removed', () => {
    const a = restBody(0, 180, 300);
    const target = restBody(1, 180, 270);
    a.vy = -200;
    const bodies = [a, target];
    for (let i = 0; i < 10; i++) stepBodies(bodies, STEP_MS);
    expect(target.vy).toBeLessThan(-150);
    expect(Math.abs(a.vy)).toBeLessThan(40);
    const edge = restBody(2, SHEET_L + STONE_R + 1, 200);
    edge.vx = -100;
    const back = restBody(3, 180, BACK_Y + 5);
    back.vy = -100;
    const list = [edge, back];
    const gone = Array.from({ length: 6 }, () => stepBodies(list, STEP_MS)).flat();
    expect(gone.map((r) => r.id).sort()).toEqual([2, 3]);
    expect(SHEET_R).toBeGreaterThan(SHEET_L);
  });

  it('predict is exactly what the real throw does, guard included', () => {
    for (const seed of [1, 2, 3]) {
      const s = createState(seed);
      const pull = { x: -25, y: 75 };
      const p = predict(s, pull);
      throwStone(s, pull);
      const mine = s.bodies.find((b) => b.id === 0);
      if (mine) expect(Math.hypot(mine.x - p.x, mine.y - p.y)).toBeLessThan(1e-6);
      expect(s.total).toBe(p.total);
    }
  });
});

describe('curling scoring', () => {
  it('is 100 on the button, falling to 0 at the edge of the house; the house is the sum of the stones', () => {
    expect(stoneValue(BUTTON)).toBe(100);
    expect(stoneValue({ x: BUTTON.x, y: BUTTON.y + HOUSE_REACH })).toBe(0);
    expect(stoneValue({ x: BUTTON.x + HOUSE_REACH / 2, y: BUTTON.y })).toBe(50);
    expect(houseScore([BUTTON, { x: BUTTON.x, y: BUTTON.y + HOUSE_REACH / 2 }])).toBe(150);
  });

  it('a stone that rests in the house adds its value; a hog or an out is a MISS worth 0', () => {
    const s = createState(1);
    const ev = throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    const r = ev.find((e) => e.kind === 'result')!;
    expect(r).toMatchObject({ kind: 'result', outcome: 'rest' });
    expect(s.total).toBeGreaterThan(80);
    // its points go on the stone and fly to the total, not in a word of their own
    expect(s.labels).toEqual([]);
    expect(s.fly).toMatchObject({ value: s.points[0] });
    expect(shownTotal(s, s.t)).toBe(0);
    expect(shownTotal(s, s.t + FLY_MS)).toBe(s.total);
    waitReady(s);
    throwStone(s, pullOf(30)); // stops short of the hog line
    expect(s.outcomes[1]).toBe('hog');
    expect(s.labels[0]!.text).toBe('MISS');
    expect(myCount(s)).toBe(1);
    const o = createState(1);
    throwStone(o, pullOf(MAX_PULL)); // sails through the back line
    expect(o.outcomes[0]).toBe('out');
    expect(o.total).toBe(0);
  });
});

const myCount = (s: CurlingState): number => s.bodies.filter((b) => b.id !== GUARD_ID).length;

describe('curling pace: no waiting', () => {
  it('the next stone is ready 0.8 s after the last has stopped, and not before; a press before that does nothing', () => {
    const s = createState(1);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    expect(s.phase).toBe('result');
    const stopped = s.t;
    pressDown(s);
    expect(s.pulling).toBe(false);
    runFor(s, READY_MS - 40);
    expect(s.phase).toBe('result');
    runFor(s, 60);
    expect(s.phase).toBe('aim');
    expect(s.k).toBe(1);
    expect(s.t - stopped).toBeGreaterThanOrEqual(READY_MS - 1);
    expect(s.t - stopped).toBeLessThan(READY_MS + 40);
  });

  it('waits for a stone that was hit too: ready 0.8 s after everything is still', () => {
    const s = createState(1);
    s.bodies.push(restBody(0, 180, 240));
    s.k = 1;
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    expect(s.bodies.some(isMoving)).toBe(false);
    expect(s.readyAt).toBeCloseTo(s.t + READY_MS, 6);
  });

  it('an idle player is never timed out: nothing happens, however long', () => {
    const s = createState(1);
    expect(runFor(s, 60000)).toEqual([]);
    expect(s.phase).toBe('aim');
    expect(s.k).toBe(0);
  });

  it('the round ends with a count-up of under 2 s after the last stone stops, and a pull under the minimum cancels', () => {
    const s = createState(2);
    pressDown(s);
    addPull(s, 0, 5);
    releaseFinger(s);
    expect(runFor(s, 100)).toEqual([]);
    expect(s.phase).toBe('aim');
    for (let k = 0; k < STONES; k++) {
      expect(s.k).toBe(k);
      throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
      if (k < STONES - 1) waitReady(s);
    }
    expect(s.phase).toBe('count');
    expect(countMs(s)).toBeLessThanOrEqual(2000);
    const stopped = s.t;
    const events = runFor(s, countMs(s) + 2 * STEP_MS);
    expect(events).toEqual([{ kind: 'done' }]);
    expect(s.phase).toBe('done');
    expect(s.t - stopped).toBeLessThanOrEqual(2000 + 2 * STEP_MS);
    expect(step(s)).toEqual([]);
    expect(s.k).toBe(STONES - 1);
  });

  it('plays out identically for the same seed and inputs', () => {
    const run = (): unknown => {
      const s = createState(7);
      for (let k = 0; k < 3; k++) {
        throwStone(s, { x: -10 * k, y: 70 + 5 * k });
        waitReady(s);
      }
      return { t: s.t, bodies: s.bodies, total: s.total, points: s.points };
    };
    expect(run()).toEqual(run());
  });
});

describe('curling: the numbers on the stones', () => {
  it('a knocked-out stone says what was lost where it was, and the total is the sum of what is left', () => {
    const s = createState(1);
    s.bodies.push(restBody(0, BUTTON.x, BUTTON.y)); // your stone on the button, worth 100
    s.k = 1;
    s.total = 100;
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y + 30))); // straight through it
    const lost = s.pops.find((p) => p.delta < 0)!;
    expect(lost).toBeDefined();
    expect(s.total).toBe(houseScore(s.bodies.filter((b) => b.id !== GUARD_ID)));
    const gained = s.pops.reduce((n, p) => n + p.delta, 0) + s.points[1]!;
    expect(s.total - 100).toBe(gained);
    expect(parseChange(changeMessage(s))).toEqual(s.pops.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), delta: p.delta })));
    expect(parseResult(changeMessage(s))).toBeNull();
  });

  it('nothing pops when no number changed', () => {
    const s = createState(1);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    expect(s.pops).toEqual([]);
    waitReady(s);
    throwStone(s, pullOf(30));
    expect(s.pops).toEqual([]);
  });

  it('the final count starts from nothing and adds stone by stone to the sum of the numbers', () => {
    const s = createState(2);
    for (let k = 0; k < STONES; k++) {
      throwStone(s, { x: (k - 2) * 7, y: pullForRange(HACK.y - BUTTON.y - 30) });
      if (k < STONES - 1) waitReady(s);
    }
    const stones = countStones(s);
    expect(stones.length).toBeGreaterThan(1);
    const at = (ms: number): number => shownTotal(s, s.countAt! + ms);
    expect(at(0)).toBe(s.total);
    expect(at(COUNT_LEAD_MS)).toBe(0);
    let sum = 0;
    stones.forEach((b, i) => {
      sum += stoneValue(b);
      expect(at(COUNT_LEAD_MS + i * COUNT_EACH_MS + COUNT_FLY_MS)).toBe(sum);
    });
    expect(sum).toBe(s.total);
    expect(at(countMs(s))).toBe(s.total);
    // the worst case, five in the house, is under 2 s
    expect(COUNT_LEAD_MS + STONES * COUNT_EACH_MS + COUNT_TAIL_MS).toBeLessThanOrEqual(2000);
  });
});

describe('curling channel', () => {
  const players: MinigamePlayer[] = ['a', 'b'].map((id, i) => ({ id, name: id, colour: '#fff', character: `c${i}` }));
  const msg = (from: string, data: unknown, at = 1): GameMessage => ({ from, at, data });

  it('a result carries the total and the stones in play; a throw carries the pull; both parse, others do not', () => {
    const s = createState(1);
    throwStone(s, pullOf(pullForRange(HACK.y - BUTTON.y)));
    const r = resultMessage(s, 0);
    expect(parseResult(r)).toMatchObject({ stone: 1, total: s.total });
    expect(parseResult(r)!.stones).toHaveLength(1);
    expect(JSON.stringify(r).length).toBeLessThan(200);
    expect(parseThrow(throwMessage(0, { x: -12.4, y: 80 }))).toEqual({ x: -12, y: 80 });
    expect(parseThrow(['r', 1, 0])).toBeNull();
    expect(parseResult(['t', 1, 2, 3])).toBeNull();
  });

  it('replays a rival throw as a straight slide from the hack to where the real throw stops', () => {
    const round = buildRound(3);
    const pull = { x: 10, y: 80 };
    const path = trajectory(round, pull);
    const s = createState(3);
    throwStone(s, pull);
    const end = s.bodies.find((b) => b.id === 0)!;
    expect(path[0]).toEqual(HACK);
    expect(path[path.length - 1]!.x).toBeCloseTo(end.x, 6);
    expect(trajectoryAt(path, -5)).toBeNull();
    expect(trajectoryAt(path, 0)).toEqual(HACK);
    expect(trajectoryAt(path, 100000)).toBeNull();
    const mid = trajectoryAt(path, 1000)!;
    expect(mid.y).toBeLessThan(HACK.y);
  });

  it('feeds the leaderboard and the houses: the latest total, higher wins; the stage keeps each house', () => {
    const book = new ResultBook(players, resultSpec);
    const houses = new HouseBook();
    for (const m of [msg('a', ['r', 1, 80, 180, 176]), msg('b', ['r', 1, 40, 200, 190], 2), msg('b', ['r', 2, 90, 200, 190, 180, 170], 3)]) {
      book.push(m);
      houses.push(m);
    }
    expect(book.standings().map((r) => r.player.id)).toEqual(['b', 'a']);
    expect(book.standings()[0]!.result!.text).toBe('90');
    expect(houses.stones('b')).toHaveLength(2);
    expect(houses.best('b')).toEqual({ x: 180, y: 170 });
  });
});

describe('curling reload', () => {
  it('a phone that reloads after two stones keeps its stones and total, and plays on with the third', () => {
    const s = createState(4);
    throwStone(s, { x: 4, y: 80 });
    waitReady(s);
    throwStone(s, { x: -6, y: 76 });
    const result = parseResult(resultMessage(s, 1))!;
    const fresh = createState(4);
    restoreFromResult(fresh, result);
    expect(fresh.total).toBe(s.total);
    expect(fresh.bodies.filter((b) => b.id !== GUARD_ID).map((b) => [Math.round(b.x), Math.round(b.y)])).toEqual(
      s.bodies.filter((b) => b.id !== GUARD_ID).map((b) => [Math.round(b.x), Math.round(b.y)]),
    );
    expect(step(fresh)).toEqual([]);
    expect(fresh.phase).toBe('aim');
    expect(fresh.k).toBe(2);
  });

  it('restoring after the last stone leaves the round done, and a late restore is ignored', () => {
    const s = createState(4);
    restoreFromResult(s, { stone: STONES, total: 321, stones: [{ x: 180, y: 176 }] });
    expect(s.phase).toBe('done');
    expect(s.total).toBe(321);
    const late = createState(4);
    step(late);
    restoreFromResult(late, { stone: 3, total: 100, stones: [] });
    expect(late.k).toBe(0);
  });
});

// ---------------------------------------------------------------- skill: strong beats weak beats idle
type Role = 'strong' | 'weak' | 'idle';

function chooseStrong(s: CurlingState): Point {
  let best = { v: -1, pull: pullOf(80) };
  for (let len = 50; len <= 130; len += 4) {
    for (let deg = -24; deg <= 24; deg += 6) {
      const a = (deg * Math.PI) / 180;
      const pull = { x: len * Math.sin(a), y: len * Math.cos(a) };
      const v = predict(s, pull).total;
      if (v > best.v) best = { v, pull };
    }
  }
  return best.pull;
}

// Straight and about 40 u short of the button, with a seeded wobble.
const chooseWeak = (k: number): Point => pullOf(pullForRange(HACK.y - BUTTON.y - 40) + ((k * 7) % 5) - 2);

function playSeed(seed: number, role: Role): number {
  const s = createState(seed);
  if (role === 'idle') {
    runFor(s, 30000);
    return s.total;
  }
  for (let k = 0; k < STONES; k++) {
    throwStone(s, role === 'strong' ? chooseStrong(s) : chooseWeak(k));
    waitReady(s);
  }
  return s.total;
}

describe('curling skill', () => {
  const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
  const strong = SEEDS.map((seed) => playSeed(seed, 'strong'));
  const weak = SEEDS.map((seed) => playSeed(seed, 'weak'));
  const idle = SEEDS.map((seed) => playSeed(seed, 'idle'));

  it('strong beats weak, and weak beats idle, in every one of 20 seeds', () => {
    console.log(`curling skill: strong ${strong.join(' ')} | weak ${weak.join(' ')} | idle ${idle.join(' ')}`);
    SEEDS.forEach((seed, i) => {
      expect(strong[i], `strong vs weak, seed ${seed}`).toBeGreaterThan(weak[i]!);
      expect(weak[i], `weak vs idle, seed ${seed}`).toBeGreaterThan(idle[i]!);
    });
  });
});
