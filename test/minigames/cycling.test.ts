import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import {
  BOOST, COURSE_PX, CRASH_MS, CRAWL, DNF_BASE, DURATION_MS, FIRST_AT, HUB_Y, JUMP_PX, MAX_SPEED, RIDER_X, SPEEDS, STEP_MS, WHEEL_DX, WHEEL_R,
  boardEntry, buildCourse, checkMessage, createState, dnfScore, finishMessage, parseFinish, press, resultSpec, restoreFrom, score, step, surface,
  wheelHits, type BmxEvent, type BmxState, type Obstacle,
} from '../../src/minigames/cycling/logic';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

// Rides a whole round. `jumpAt(s, o, i)` returns the take-off place for an obstacle, or null to ride into it.
const ride = (seed: number, skip: (i: number) => boolean, limitMs = DURATION_MS + 30000): { s: BmxState; events: BmxEvent[] } => {
  const s = createState(seed);
  const events: BmxEvent[] = [];
  while (s.timeMs === null && s.t < limitMs) {
    const i = s.course.findIndex((_, k) => s.state[k] === 0);
    if (i >= 0 && !skip(i) && s.jumpT < 0 && s.crashLeft <= 0) {
      const o = s.course[i]!;
      if (s.x >= o.x + o.w / 2 - JUMP_PX / 2) press(s); // the apex over the middle of the obstacle
    }
    events.push(...step(s));
  }
  return { s, events };
};
const perfect = (): boolean => false;
const careless = (i: number): boolean => i % 3 === 2; // rides into a third of them
const idle = (): boolean => true;

describe('meta and score text', () => {
  it('matches the kit step and the meta', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['cycling']!;
    expect(m).toMatchObject({ title: 'BMX', instruction: 'Tap to jump.', durationMs: DURATION_MS, gesture: 'tap-timing', scoring: 'lower-wins' });
    expect('par' in m).toBe(false);
    expect(m.scoreRange).toEqual([expect.any(Number), DNF_BASE + COURSE_PX]);
    expect(formatScore('cycling', 23450)).toBe('23.45s');
    expect(formatScore('cycling', dnfScore(900))).toBe('Did not finish');
  });

  it('folds the first finish of a rider, ranks a rider on the road by the pace so far', () => {
    const book = new ResultBook([{ id: 'a', name: 'A', colour: '#fff', character: 'x' }], resultSpec);
    book.push({ from: 'a', at: 1, data: finishMessage(23450) });
    book.push({ from: 'a', at: 2, data: finishMessage(1000) });
    expect(book.get('a')).toMatchObject({ score: 23450, text: '23.45' });
    expect(parseFinish(['f', 'x'])).toBeNull();
    const ahead = boardEntry(null, 900, 12000);
    const behind = boardEntry(null, 600, 12000);
    expect(ahead.score!).toBeLessThan(behind.score!);
    expect(ahead.tentative).toBe(true);
    expect(boardEntry(null, 900, 40000, true).score).toBe(dnfScore(900));
  });
});

describe('the course', () => {
  it('is the same for the same seed, different for another, and fair', () => {
    expect(buildCourse(7)).toEqual(buildCourse(7));
    expect(buildCourse(7)).not.toEqual(buildCourse(8));
    for (const seed of SEEDS) {
      const c = buildCourse(seed);
      expect(c.length).toBeGreaterThanOrEqual(8);
      expect(c[0]!.x).toBeGreaterThanOrEqual(FIRST_AT);
      expect(c.some((o) => o.kind === 'mound') && c.some((o) => o.kind === 'log')).toBe(true);
      for (let i = 1; i < c.length; i++) {
        const gap = c[i]!.x - (c[i - 1]!.x + c[i - 1]!.w);
        // room for a jump to land and a beat before the next take-off; the first three are spread wider
        expect(gap, `seed ${seed} obstacle ${i}`).toBeGreaterThanOrEqual(i <= 3 ? 160 : 116);
      }
      expect(c[c.length - 1]!.x + c[c.length - 1]!.w).toBeLessThan(COURSE_PX - 100);
    }
  });

  it('shows every obstacle at least 1.2 s before it reaches the rider at top speed', () => {
    const lead = 180 - (RIDER_X + WHEEL_DX + WHEEL_R); // from the screen edge to the front of the front wheel
    expect(lead / MAX_SPEED).toBeGreaterThanOrEqual(1.2);
    expect(SPEEDS[3] + BOOST).toBe(MAX_SPEED);
  });
});

describe('collisions are geometry', () => {
  // An independent check: is any point of the wheel's disc under the obstacle's surface?
  const discTouches = (o: Obstacle, cx: number, h: number): number => {
    let deepest = -Infinity;
    for (let px = Math.floor(cx - WHEEL_R); px <= Math.ceil(cx + WHEEL_R); px++) {
      const x = px + 0.5;
      const dx = x - cx;
      if (Math.abs(dx) >= WHEEL_R) continue;
      const bottom = HUB_Y + h - Math.sqrt(WHEEL_R * WHEEL_R - dx * dx);
      deepest = Math.max(deepest, surface(o, px - o.x) - bottom);
    }
    return deepest;
  };

  it('hits only when the wheel and the obstacle overlap', () => {
    for (const o of [{ kind: 'mound', x: 100, w: 28, h: 18 }, { kind: 'log', x: 100, w: 14, h: 16 }] as Obstacle[]) {
      for (let cx = 60; cx <= 160; cx += 3) {
        for (let h = 0; h <= 40; h += 2) {
          const depth = discTouches(o, cx, h);
          if (wheelHits(o, cx, h)) expect(depth, `${o.kind} cx ${cx} h ${h}`).toBeGreaterThan(0);
          if (depth > 1.01) expect(wheelHits(o, cx, h), `${o.kind} cx ${cx} h ${h}`).toBe(true);
        }
      }
    }
    // a gap catches only a wheel that is low and over it
    const gap: Obstacle = { kind: 'gap', x: 100, w: 26, h: 0 };
    expect(wheelHits(gap, 113, 0)).toBe(true);
    expect(wheelHits(gap, 113, 20)).toBe(false);
    expect(wheelHits(gap, 60, 0)).toBe(false);
    expect(wheelHits(gap, 160, 0)).toBe(false);
  });

  it('crashes in a ride only with a wheel on the obstacle, never with nothing there', () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const s = createState(seed);
      let crashes = 0;
      while (s.timeMs === null && s.t < DURATION_MS) {
        const before = s.crashes;
        const ev = step(s);
        if (ev.some((e) => e.kind === 'crash')) {
          crashes++;
          const near = s.course.some((o) => s.x + WHEEL_DX + WHEEL_R >= o.x && s.x - WHEEL_DX - WHEEL_R <= o.x + o.w);
          expect(near, `seed ${seed} crash at ${s.x}`).toBe(true);
          expect(s.crashes).toBe(before + 1);
        }
      }
      expect(crashes).toBe(s.course.length); // an idle rider hits every one, once
    }
    const empty = createState(3);
    empty.course = [];
    empty.state = new Uint8Array(0);
    while (empty.timeMs === null) {
      if (empty.jumpT < 0) press(empty);
      step(empty);
    }
    expect(empty.crashes).toBe(0);
  });
});

describe('the ride', () => {
  it('a perfect player clears every obstacle, climbs the speed steps and finishes in 22 to 25 s', () => {
    for (const seed of SEEDS) {
      const { s, events } = ride(seed, perfect);
      expect(s.crashes, `seed ${seed}`).toBe(0);
      expect(s.cleared).toBe(s.course.length);
      expect(s.stepIx).toBe(3);
      expect(events.filter((e) => e.kind === 'clear' && e.stepUp)).toHaveLength(3);
      expect(s.timeMs!, `seed ${seed}`).toBeGreaterThan(22000);
      expect(s.timeMs!, `seed ${seed}`).toBeLessThan(25000);
    }
  });

  it('a careless player (hits a third) finishes in 30 to 34 s, an idle one hits everything and does not finish', () => {
    for (const seed of SEEDS) {
      const c = ride(seed, careless).s;
      expect(c.crashes, `seed ${seed}`).toBe(Math.ceil((c.course.length - 2) / 3));
      expect(c.timeMs!, `seed ${seed}`).toBeGreaterThan(29500);
      expect(c.timeMs!, `seed ${seed}`).toBeLessThan(34000);
      const i = ride(seed, idle).s;
      expect(i.crashes).toBe(i.course.length);
      expect(i.timeMs!).toBeGreaterThan(c.timeMs! + 6000);
      expect(i.timeMs!).toBeGreaterThan(DURATION_MS * 0.97); // about 40 s: the round runs out first
      expect(score(createStateAt(seed, i.x * 0.5))).toBeGreaterThan(DURATION_MS);
    }
  });

  it('a clean clear boosts and steps the speed up; a crash drops it to a crawl and the streak to nothing', () => {
    const s = createState(2);
    const o = s.course[0]!;
    let peak = 0;
    while (s.cleared < 1) {
      if (s.jumpT < 0 && s.x >= o.x + o.w / 2 - JUMP_PX / 2) press(s);
      step(s);
      peak = Math.max(peak, s.v);
    }
    expect(s.streak).toBe(1);
    expect(s.stepIx).toBe(1);
    expect(s.v).toBeGreaterThan(SPEEDS[0]);
    const c = createState(2);
    while (c.crashes < 1) step(c);
    expect(c.v).toBeLessThanOrEqual(CRAWL);
    expect(c.streak).toBe(0);
    expect(c.crashLeft).toBe(CRASH_MS);
    press(c);
    step(c);
    expect(c.jumpT).toBe(-1); // a tap while tumbling does nothing
  });

  it('every tap is a jump on the ground, nothing in the air, and a pointless jump is a little slower', () => {
    const s = createState(4);
    press(s);
    expect(step(s)).toEqual([{ kind: 'jump' }]);
    const d = s.jumpD;
    press(s);
    step(s);
    expect(s.jumps).toBe(1);
    expect(s.jumpD).toBeGreaterThan(d);
    const plain = createState(4);
    const hop = createState(4);
    plain.course = hop.course = [];
    plain.state = hop.state = new Uint8Array(0);
    for (let i = 0; i < 60 * 12; i++) {
      if (hop.jumpT < 0) press(hop);
      step(plain);
      step(hop);
    }
    expect(hop.x).toBeLessThan(plain.x);
    expect(hop.x).toBeGreaterThan(plain.x * 0.9);
  });
});

function createStateAt(seed: number, x: number): BmxState {
  const s = createState(seed);
  s.x = x;
  return s;
}

describe('a reload mid-ride', () => {
  it('takes the checkpoint back as the clock passes it, and the finish at once', () => {
    const live = createState(5);
    while (live.t < 9000 && live.timeMs === null) {
      const o = live.course.find((_, k) => live.state[k] === 0);
      if (o && live.jumpT < 0 && live.crashLeft <= 0 && live.x >= o.x + o.w / 2 - JUMP_PX / 2) press(live);
      step(live);
    }
    const cp = checkMessage(live);
    const back = createState(5);
    restoreFrom(back, cp);
    while (back.t < live.t) step(back);
    expect(Math.abs(back.x - live.x)).toBeLessThan(2);
    expect(back.streak).toBe(live.streak);
    expect(back.crashLeft).toBe(0);
    const done = createState(5);
    restoreFrom(done, finishMessage(23456));
    expect(done.timeMs).toBe(23456);
    expect(score(done)).toBe(23456);
  });
});
