import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rivalStripText } from '../../src/minigames/kit/sports';
import {
  CRASH_MS, DNF_BASE, DURATION_MS, LAPS, SCORE_MAX, SCORE_MIN, STEP_MS, V_MAX, WALK, buildTrack, carefulHold, bendAt, bendAhead, createState,
  dnfScore, gapText, parseProgress, parseResult, progressMessage, resultMessage, resultSpec, restoreFrom, riderRow, setHolding, step, timeText,
  type CyclingState,
} from '../../src/minigames/cycling/logic';

// Rides a whole round with a policy deciding to hold on every step; returns the state.
const ride = (seed: number, hold: (s: CyclingState) => boolean, limit = Math.ceil(DURATION_MS / STEP_MS) + 5): CyclingState => {
  const s = createState(seed);
  for (let i = 0; i < limit && !s.finished; i++) {
    setHolding(s, hold(s));
    step(s);
  }
  return s;
};
const careful = (s: CyclingState): boolean => carefulHold(s, 0.94);
const relaxed = (s: CyclingState): boolean => carefulHold(s, 0.8, 8); // lifts early, takes the corners slowly
const flatOut = (): boolean => true;
const idle = (): boolean => false;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('meta and scores', () => {
  it('matches the kit step, the meta and the score text', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['cycling']!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.title).toBe('Bike Race');
    expect(m.scoreRange).toEqual([SCORE_MIN, SCORE_MAX]);
    expect('par' in m).toBe(false);
    expect(formatScore('cycling', 27350)).toBe('27.35s');
    expect(formatScore('cycling', dnfScore(0.1))).toBe('Did not finish');
    expect(formatScore('cycling', dnfScore(LAPS - 0.001))).toBe('Did not finish'); // even one px short of the line
    expect(timeText(dnfScore(2))).toBe('DNF');
  });

  it('puts every did-not-finish below every finisher, in the order on the road', () => {
    expect(dnfScore(LAPS - 0.001)).toBeGreaterThan(DURATION_MS);
    expect(dnfScore(2.5)).toBeLessThan(dnfScore(1.2));
    expect(dnfScore(0)).toBe(SCORE_MAX);
    expect(DNF_BASE).toBeGreaterThan(44000);
  });

  it('reads a running rider as a lap count, ranked by distance, far below any time', () => {
    const a = riderRow(null, 1.5);
    const b = riderRow(null, 2.2);
    expect(a.text).toBe('2/3');
    expect(b.score).toBeLessThan(a.score);
    expect(riderRow({ score: 30000, text: '30.00s' }, 0).score).toBe(30000);
    expect(a.score).toBeGreaterThan(SCORE_MAX);
    expect(riderRow(null, 1.501).score).toBe(a.score); // level to within a hundredth of a lap
    expect(gapText(1230)).toBe('1.23s');
    expect(gapText(a.score - b.score)).toBe('0.70L');
    const rows = [
      { id: 'me', name: 'Me', colour: '#ffffff', score: 31200, text: '31.20s' },
      { id: 'b', name: 'Bo', colour: '#ff0000', score: b.score, text: b.text, tentative: true },
    ];
    expect(rivalStripText(rows, 'me', { direction: 'lower-wins', gapText })).toBe('1ST  +FAR ON BO');
  });

  it('folds the first result of a rider and ignores a second', () => {
    const players = [{ id: 'a', name: 'A', colour: '#fff', character: 'x' }];
    const book = new ResultBook(players, resultSpec);
    book.push({ from: 'a', at: 1, data: resultMessage(27350) });
    book.push({ from: 'a', at: 2, data: resultMessage(1000) });
    expect(book.get('a')).toMatchObject({ score: 27350, text: '27.35s' });
    expect(parseResult(['f', 'x'])).toBeNull();
  });
});

describe('the course', () => {
  it('is the same for the same seed and different for another', () => {
    expect(buildTrack(7)).toEqual(buildTrack(7));
    expect(buildTrack(7)).not.toEqual(buildTrack(8));
  });

  it('is a strip with three bends of different tightness and plain track between them', () => {
    for (const seed of SEEDS) {
      const t = buildTrack(seed);
      expect(t.len).toBeGreaterThan(380);
      expect(t.len).toBeLessThan(450);
      expect(t.bends.length).toBe(3);
      expect(new Set(t.bends.map((b) => b.level)).size).toBe(3);
      t.bends.forEach((b, i) => {
        expect(b.vs).toBeLessThan(V_MAX * 0.85); // a bend you must slow for
        expect(b.vs).toBeGreaterThan(WALK * 1.5); // and one the walking pace is safe in
        expect(b.to - b.from).toBeGreaterThanOrEqual(38);
        if (i > 0) expect(b.from - t.bends[i - 1]!.to).toBeGreaterThanOrEqual(56);
        expect(b.vs).toBeLessThan([60, 50, 42][b.level]!); // tighter is slower
      });
      expect(bendAt(t, 0)).toBeNull(); // the line is on plain track
      expect(t.bends[0]!.from).toBeGreaterThan(70); // a run-in before the first bend
      // the bends repeat on every lap, and the next one can be seen at least 1.5 s ahead at top speed
      const b0 = t.bends[0]!;
      expect(bendAt(t, b0.from + 2 * t.len + 1)).toBe(b0);
      expect(bendAhead(t, b0.from - 100, 140)).toBe(b0);
      expect(bendAhead(t, 0, 50)).toBeNull();
    }
  });
});

describe('the rules', () => {
  it('accelerates while held and coasts down when let go, to a stop', () => {
    const s = createState(1);
    setHolding(s, true);
    for (let i = 0; i < 30; i++) step(s);
    const v = s.v;
    expect(v).toBeGreaterThan(10);
    setHolding(s, false);
    for (let i = 0; i < 600; i++) step(s);
    expect(s.v).toBe(0);
    expect(s.dist).toBeGreaterThan(0);
  });

  it('crashes above a bend’s safe speed: stop for 1.2 s, then walking pace, and rides on', () => {
    const s = createState(3);
    const c = s.track.bends[0]!;
    s.dist = c.from - 1;
    s.v = c.vs + 3;
    const ev = step(s);
    for (let i = 0; i < 4 && ev.length === 0; i++) ev.push(...step(s));
    expect(ev.some((e) => e.kind === 'crash')).toBe(true);
    expect(s.v).toBe(0);
    expect(s.crashLeft).toBeCloseTo(CRASH_MS, -1);
    const at = s.dist;
    setHolding(s, true);
    for (let i = 0; i < 71; i++) step(s);
    expect(s.dist).toBe(at); // still down: held does nothing
    for (let i = 0; i < 3; i++) step(s);
    expect(s.crashLeft).toBe(0);
    expect(s.v).toBeLessThan(WALK + 5);
    expect(s.v).toBeGreaterThan(0);
    expect(s.crashes).toBe(1);
  });

  it('crashes at any moment inside a bend, not on a straight, and lets you power on under the safe speed inside one', () => {
    const s = createState(3);
    const b = s.track.bends[1]!;
    s.dist = b.from + 5;
    s.v = b.vs - 2;
    setHolding(s, true);
    step(s);
    expect(s.crashes).toBe(0); // just under: on the power in a bend is fine
    s.v = b.vs + 0.5;
    step(s);
    expect(s.crashes).toBe(1);
    const f = createState(3);
    f.dist = 5;
    f.v = V_MAX;
    step(f);
    expect(f.crashes).toBe(0); // flat out on plain track
  });

  it('forgives a bend taken at its safe speed, and counts three laps', () => {
    const s = ride(2, careful);
    expect(s.crashes).toBe(0);
    expect(s.finished).toBe(true);
    expect(s.dist).toBe(LAPS * s.track.len);
  });

  it('ends at time-up with the did-not-finish score for the laps ridden', () => {
    const s = ride(4, idle);
    expect(s.finished).toBe(true);
    expect(s.t).toBeGreaterThan(DURATION_MS);
    expect(s.score).toBe(dnfScore(0));
    expect(s.score).toBeGreaterThan(44000);
  });

  it('tells a lap and the finish by their events', () => {
    const s = createState(5);
    const kinds: string[] = [];
    for (let i = 0; i < 3000 && !s.finished; i++) {
      setHolding(s, careful(s));
      for (const e of step(s)) kinds.push(e.kind === 'lap' ? `lap${e.lap}` : e.kind);
    }
    expect(kinds).toEqual(['lap2', 'lap3', 'finish']);
  });

  it('restores a reloaded rider from the last progress message', () => {
    const a = createState(6);
    for (let i = 0; i < 700; i++) {
      setHolding(a, careful(a));
      step(a);
    }
    const p = parseProgress(progressMessage(a))!;
    const b = createState(6);
    restoreFrom(b, p);
    expect(b.dist).toBeCloseTo(a.dist, 0);
    expect(b.v).toBeCloseTo(a.v, 0);
    expect(b.crashLeft).toBe(Math.round(a.crashLeft));
    expect(parseProgress(['p', 1])).toBeNull();
  });
});

describe('three riders over 20 seeds', () => {
  it('a careful rider takes 22 to 28 s and beats a relaxed one; both beat flat out; flat out beats idle', () => {
    for (const seed of SEEDS) {
      const good = ride(seed, careful);
      const poor = ride(seed, relaxed);
      const flat = ride(seed, flatOut);
      const none = ride(seed, idle);
      expect(good.crashes + poor.crashes, `seed ${seed}`).toBe(0);
      expect(good.score!, `seed ${seed}`).toBeGreaterThan(22000);
      expect(good.score!, `seed ${seed}`).toBeLessThan(28000);
      expect(good.score!, `seed ${seed}`).toBeLessThan(poor.score!);
      expect(poor.score!, `seed ${seed}`).toBeLessThan(32000);
      expect(flat.crashes, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      expect(poor.score!, `seed ${seed}`).toBeLessThan(flat.score!);
      expect(flat.score!, `seed ${seed}`).toBeLessThan(none.score!);
      expect(none.score).toBe(dnfScore(0));
    }
  });
});
