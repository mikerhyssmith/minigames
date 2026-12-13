import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  ARROWS, ArrowBook, BASE, DURATION_MS, FACE_R, FLIGHT_MS, GAIN, LandingFeed, PULL_MAX, PULL_MIN, STEP_MS, TARGET_Y,
  addDrag, adoptOwn, aimOf, buildRound, createState, parseResult, pointsOf, pressDown, release, resultMessage, resultSpec,
  ringOf, scoreNow, step, targetX, type ArcheryState,
} from '../../src/minigames/archery/logic';

const runTo = (s: ArcheryState, ms: number): void => {
  while (s.t + STEP_MS / 2 < ms) step(s);
};

describe('archery and the rest of the build', () => {
  it('uses the kit step and the meta duration and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(DURATION_MS).toBe(MINIGAMES['archery']!.durationMs);
    expect(MINIGAMES['archery']!.scoreRange).toEqual([0, ARROWS * 10000]);
    expect(MINIGAMES['archery']).not.toHaveProperty('par');
    expect(formatScore('archery', 63000)).toBe('63 pts');
  });
});

describe('the target', () => {
  it('drifts the same for the same seed, stays on screen, and speeds up over the round', () => {
    const a = buildRound(5);
    expect(buildRound(5)).toEqual(a);
    expect(buildRound(6)).not.toEqual(a);
    const crossings = (from: number, to: number): number => {
      let n = 0;
      for (let t = from; t < to; t += 20) if ((targetX(a, t) - 180) * (targetX(a, t + 20) - 180) < 0) n++;
      return n;
    };
    for (let seed = 1; seed <= 20; seed++) {
      const r = buildRound(seed);
      for (let t = 0; t <= DURATION_MS; t += 100) {
        expect(targetX(r, t) - FACE_R).toBeGreaterThanOrEqual(-10);
        expect(targetX(r, t) + FACE_R).toBeLessThanOrEqual(370);
      }
    }
    expect(crossings(DURATION_MS - 10000, DURATION_MS)).toBeGreaterThan(crossings(0, 10000));
  });
});

describe('rings', () => {
  it('scores 10 inside 8 u, one less per 8 u, 0 from 80 u; a line is the lower ring', () => {
    expect(ringOf(0, 0)).toBe(10);
    expect(ringOf(7, 0)).toBe(10);
    expect(ringOf(8, 0)).toBe(9);
    expect(ringOf(0, -23)).toBe(8);
    expect(ringOf(0, 24)).toBe(7);
    expect(ringOf(79, 0)).toBe(1);
    expect(ringOf(80, 0)).toBe(0);
    expect(ringOf(60, 60)).toBe(0);
  });
});

describe('the pull', () => {
  it('moves the aim opposite to the pull, and caps the pull', () => {
    expect(aimOf({ x: 0, y: 0 })).toEqual(BASE);
    const a = aimOf({ x: -20, y: 30 }); // pulled down and to the left
    expect(a.x).toBeGreaterThan(BASE.x);
    expect(a.y).toBeLessThan(BASE.y);
    const s = createState(1);
    pressDown(s, 100);
    addDrag(s, 500, 500);
    expect(Math.hypot(s.pull!.x, s.pull!.y)).toBeCloseTo(PULL_MAX, 6);
  });

  it('shoots on let go, lands after the flight, and the ring is read on the target as it is then', () => {
    const s = createState(3);
    pressDown(s, 1000);
    const want = targetX(s.round, 1000 + FLIGHT_MS);
    addDrag(s, (BASE.x - want) / GAIN, (BASE.y - TARGET_Y) / GAIN);
    expect(release(s, 1000)).toEqual([{ kind: 'shot', k: 0 }]);
    expect(s.shots[0]!.ring).toBe(10);
    expect(s.points).toBe(0);
    runTo(s, 1000 + FLIGHT_MS - 20);
    expect(s.shots[0]!.landed).toBe(false);
    runTo(s, 1000 + FLIGHT_MS + 40);
    expect(s.shots[0]!.landed).toBe(true);
    expect(s.points).toBe(10);
    expect(scoreNow(s)).toBe(10000);
  });

  it('a mere touch shoots nothing; arrows can follow at once; there are only ARROWS of them', () => {
    const s = createState(3);
    pressDown(s, 500);
    addDrag(s, PULL_MIN / 2, 0);
    expect(release(s, 520)).toEqual([]);
    expect(s.shots).toHaveLength(0);
    for (let i = 0; i < ARROWS + 3; i++) {
      pressDown(s, 600 + i * 10);
      addDrag(s, 0, 30);
      release(s, 605 + i * 10);
    }
    expect(s.shots).toHaveLength(ARROWS);
    expect(s.shots[1]!.at - s.shots[0]!.at).toBe(10);
    // nothing starts after the round's time
    const late = createState(3);
    pressDown(late, DURATION_MS);
    expect(late.pull).toBeNull();
  });
});

describe('the channel', () => {
  const me: MinigamePlayer = { id: 'a', name: 'Ann', colour: '#ff0000', character: 'fox' };
  const you: MinigamePlayer = { id: 'b', name: 'Bo', colour: '#0000ff', character: 'owl' };

  it('a result round-trips, and a bad one is refused', () => {
    const s = createState(2);
    pressDown(s, 100);
    addDrag(s, 0, 40);
    release(s, 200);
    const m = resultMessage(s, 0);
    expect(parseResult(m)).toMatchObject({ arrow: 1, ring: s.shots[0]!.ring, x: s.shots[0]!.x, y: s.shots[0]!.y });
    expect(parseResult(['r', 9, 1, 0, 0, 1])).toBeNull();
    expect(parseResult(['r', 1, 1, null, 0, 1])).toBeNull();
  });

  it('the board shows an arrow only once it has landed, and a reload takes its own arrows back', () => {
    const book = new ResultBook([me, you], resultSpec);
    const feed = new LandingFeed((m) => book.push(m));
    const msg: GameMessage = { from: 'b', at: 1000, data: ['r', 1, 9, 5, 5, 9000] };
    feed.add(msg);
    feed.drain(1000 + FLIGHT_MS - 1);
    expect(book.standings().find((r) => r.player.id === 'b')!.result).toBeNull();
    feed.drain(1000 + FLIGHT_MS);
    expect(book.standings().find((r) => r.player.id === 'b')!.result).toMatchObject({ score: 9000, text: '9' });
    const arrows = new ArrowBook();
    arrows.push(msg);
    arrows.push(msg);
    expect(arrows.arrowsOf('b')).toHaveLength(1);
    expect(arrows.landed('b', 1000)).toHaveLength(0);
    expect(arrows.landed('b', 1400)).toHaveLength(1);

    const s = createState(2);
    adoptOwn(s, parseResult(['r', 1, 7, 3, 3, 7000])!, 800);
    adoptOwn(s, parseResult(['r', 1, 7, 3, 3, 7000])!, 800);
    expect(s.shots).toHaveLength(1);
    expect(scoreNow(s)).toBe(7000);
  });
});

// ---------------------------------------------------------------- scripted players
type Skill = 'good' | 'clumsy' | 'idle';

// One arrow every 1.6 s. good aims where the target will be when the arrow lands (within a few u); clumsy aims at
// where it is at the let-go, a rough 20 u off; idle never touches.
function playRound(seed: number, skill: Skill): number {
  const s = createState(seed);
  const rng = createRng(seed * 7919 + 13);
  const gauss = (sd: number): number => sd * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const actions: Array<{ t: number; run: () => void }> = [];
  if (skill !== 'idle') {
    for (let k = 0; k < ARROWS; k++) {
      const press = 500 + k * 1600;
      const let_go = press + 700;
      const lead = skill === 'good' ? FLIGHT_MS : 0;
      const sd = skill === 'good' ? 3 : 20;
      const aim = { x: targetX(s.round, let_go + lead) + gauss(sd), y: TARGET_Y + gauss(sd) };
      actions.push({ t: press, run: () => pressDown(s, press) });
      actions.push({ t: press + 1, run: () => addDrag(s, (BASE.x - aim.x) / GAIN, (BASE.y - aim.y) / GAIN) });
      actions.push({ t: let_go, run: () => void release(s, let_go) });
    }
  }
  let i = 0;
  while (s.t < DURATION_MS) {
    const next = ((s.steps + 1) * 1000) / 60;
    while (i < actions.length && actions[i]!.t <= next) actions[i++]!.run();
    step(s);
  }
  return pointsOf(scoreNow(s));
}

describe('three scripted players over 20 seeds', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
  const sum = (skill: Skill): number => seeds.reduce((n, seed) => n + playRound(seed, skill), 0);

  it('good beats clumsy beats idle, and the round is the same twice', () => {
    const good = sum('good');
    const clumsy = sum('clumsy');
    const idle = sum('idle');
    expect(good).toBeGreaterThan(clumsy);
    expect(clumsy).toBeGreaterThan(idle);
    expect(idle).toBe(0);
    expect(good / seeds.length).toBeGreaterThan(55);
    expect(good / seeds.length).toBeLessThanOrEqual(80);
    expect(sum('good')).toBe(good);
  });
});
