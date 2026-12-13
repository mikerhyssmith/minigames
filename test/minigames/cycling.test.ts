import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rivalStripText } from '../../src/minigames/kit/sports';
import {
  CRASH_MS, DNF_BASE, DURATION_MS, EDGE, SCORE_MAX, SCORE_MIN, STEP_MS, V_MAX, WALK, WIDE_PX, buildTrack, carefulHold, createState, dnfScore, gapText,
  parseProgress, parseResult, progressMessage, resultMessage, resultSpec, restoreFrom, riderRow, setHolding, step, timeText, vsAt, type CyclingState,
} from '../../src/minigames/cycling/logic';

// Rides a whole round with a policy deciding to hold on every step; returns the state and every step's crash.
const ride = (seed: number, hold: (s: CyclingState) => boolean, onStep?: (s: CyclingState, crashed: boolean) => void): CyclingState => {
  const s = createState(seed);
  for (let i = 0; i < Math.ceil(DURATION_MS / STEP_MS) + 5 && !s.finished; i++) {
    setHolding(s, hold(s));
    const ev = step(s);
    onStep?.(s, ev.some((e) => e.kind === 'crash'));
  }
  return s;
};
const careful = (s: CyclingState): boolean => carefulHold(s, 0.97);
const newcomer = (s: CyclingState): boolean => carefulHold(s, 0.93, 2); // lifts early and rides the bends slowly
const flatOut = (): boolean => true;
const idle = (): boolean => false;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('meta and scores', () => {
  it('matches the kit step, the meta and the score text', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['cycling']!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.scoreRange).toEqual([SCORE_MIN, SCORE_MAX]);
    expect(m.instruction).toBe('Hold to pedal. Ease off for the bends.');
    expect('par' in m).toBe(false);
    expect(formatScore('cycling', 27350)).toBe('27.35s');
    expect(formatScore('cycling', dnfScore(0.1))).toBe('Did not finish');
    expect(formatScore('cycling', dnfScore(0.999))).toBe('Did not finish');
    expect(timeText(dnfScore(0.5))).toBe('DNF');
  });

  it('puts every did-not-finish below every finisher, in the order on the road', () => {
    expect(dnfScore(0.999)).toBeGreaterThan(DURATION_MS);
    expect(dnfScore(0.8)).toBeLessThan(dnfScore(0.4));
    expect(dnfScore(0)).toBe(SCORE_MAX);
    expect(DNF_BASE).toBeGreaterThan(44000);
  });

  it('ranks a running rider by distance, far below any time, and folds the first result only', () => {
    const a = riderRow(null, 0.5);
    const b = riderRow(null, 0.7);
    expect(a.text).toBe('50%');
    expect(b.score).toBeLessThan(a.score);
    expect(riderRow(null, 0.501).score).toBe(a.score);
    expect(riderRow({ score: 30000, text: '30.00s' }, 0).score).toBe(30000);
    expect(gapText(1230)).toBe('1.23s');
    expect(gapText(a.score - b.score)).toBe('20%');
    const rows = [
      { id: 'me', name: 'Me', colour: '#ffffff', score: 31200, text: '31.20s' },
      { id: 'b', name: 'Bo', colour: '#ff0000', score: b.score, text: b.text, tentative: true },
    ];
    expect(rivalStripText(rows, 'me', { direction: 'lower-wins', gapText })).toBe('1ST  +FAR ON BO');
    const book = new ResultBook([{ id: 'a', name: 'A', colour: '#fff', character: 'x' }], resultSpec);
    book.push({ from: 'a', at: 1, data: resultMessage(27350) });
    book.push({ from: 'a', at: 2, data: resultMessage(1000) });
    expect(book.get('a')).toMatchObject({ score: 27350, text: '27.35s' });
    expect(parseResult(['f', 'x'])).toBeNull();
  });
});

describe('the road', () => {
  it('is the same for the same seed and different for another', () => {
    expect(buildTrack(7)).toEqual(buildTrack(7));
    expect(buildTrack(7).x).not.toEqual(buildTrack(8).x);
  });

  it('winds: straights, gentle curves taken flat out, and sharp bends needing a real lift, with a chevron board each', () => {
    for (const seed of SEEDS) {
      const t = buildTrack(seed);
      expect(t.len).toBeGreaterThan(1900);
      expect(t.len).toBeLessThan(2500);
      expect(t.sharp.length).toBe(6);
      let gentle = 0;
      let slowest = 1e9;
      for (let d = 0; d < t.len; d++) {
        if (t.kappa[d] !== 0 && t.vs[d]! >= V_MAX) gentle++;
        slowest = Math.min(slowest, t.vs[d]!);
        expect(Math.abs(t.heading[d]!)).toBeLessThan(0.85); // the road never turns away off the screen
      }
      expect(gentle).toBeGreaterThan(300);
      expect(slowest).toBeLessThan(V_MAX * 0.5);
      expect(slowest).toBeGreaterThan(WALK * 2); // the walking pace is safe in any bend
      for (const b of t.sharp) expect(vsAt(t, b.at)).toBeLessThan(V_MAX * 0.5);
      expect(t.vs[0]).toBeGreaterThanOrEqual(V_MAX); // the line is on a straight
    }
  });
});

describe('the rules', () => {
  it('goes from rest to top speed in about 1.2 s and loses half its speed in about 0.6 s', () => {
    const s = createState(1);
    setHolding(s, true);
    for (let i = 0; i < 72; i++) step(s);
    expect(s.v).toBeGreaterThan(V_MAX - 2);
    setHolding(s, false);
    for (let i = 0; i < 36; i++) step(s);
    expect(s.v).toBeGreaterThan(V_MAX * 0.4);
    expect(s.v).toBeLessThan(V_MAX * 0.6);
  });

  it('holds the middle at or under the comfortable speed, and drifts to the outside above it', () => {
    const t = createState(3);
    const at = t.track.sharp[0]!.at;
    const run = (v: number): CyclingState => {
      const s = createState(3);
      s.dist = at - 8;
      s.v = v;
      setHolding(s, true);
      s.lat = 0;
      for (let i = 0; i < 20; i++) {
        s.v = v;
        step(s);
      }
      return s;
    };
    expect(Math.abs(run(vsAt(t.track, at) * 0.98).lat)).toBeLessThan(1.5);
    const over = run(vsAt(t.track, at) * 1.3);
    expect(Math.abs(over.lat)).toBeGreaterThan(WIDE_PX);
    expect(Math.sign(over.lat)).toBe(-t.track.sharp[0]!.dir); // the outside of the bend
  });

  it('shows a drift before any crash: 400 ms or more of being plainly wide, over 20 seeds', () => {
    let crashes = 0;
    for (const seed of SEEDS) {
      ride(seed, flatOut, (s, crashed) => {
        if (!crashed) return;
        crashes++;
        expect(s.lastCrashWideMs, `seed ${seed}`).toBeGreaterThanOrEqual(400);
        expect(Math.abs(s.lat)).toBe(EDGE);
      });
    }
    expect(crashes).toBeGreaterThan(100);
  });

  it('crashes at the edge: tumble for 1.0 s, then back on the middle of the road at low speed', () => {
    const s = createState(3);
    s.dist = s.track.sharp[0]!.at;
    s.v = V_MAX;
    setHolding(s, true);
    for (let i = 0; i < 200 && s.crashes === 0; i++) step(s);
    expect(s.crashes).toBe(1);
    expect(s.v).toBe(0);
    const at = s.dist;
    for (let i = 0; i < 58; i++) step(s);
    expect(s.dist).toBe(at); // still down: held does nothing
    for (let i = 0; i < 5; i++) step(s);
    expect(s.crashLeft).toBe(0);
    expect(s.lat).toBe(0);
    expect(s.v).toBeGreaterThan(0);
    expect(s.v).toBeLessThan(WALK + 10);
    expect(CRASH_MS).toBe(1000);
  });

  it('letting go pulls him back in before the edge', () => {
    const s = createState(3);
    s.dist = s.track.sharp[0]!.at - 10;
    s.v = V_MAX;
    setHolding(s, true);
    for (let i = 0; i < 80 && Math.abs(s.lat) < 10; i++) step(s);
    expect(Math.abs(s.lat)).toBeGreaterThanOrEqual(10);
    setHolding(s, false);
    for (let i = 0; i < 90; i++) step(s);
    expect(s.crashes).toBe(0);
    expect(Math.abs(s.lat)).toBeLessThan(WIDE_PX);
  });

  it('ends at time-up with the did-not-finish score for the road ridden', () => {
    const s = ride(4, idle);
    expect(s.finished).toBe(true);
    expect(s.score).toBe(dnfScore(0));
    expect(s.score).toBeGreaterThan(44000);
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
    expect(b.lat).toBeCloseTo(a.lat, 0);
    expect(parseProgress(['p', 1])).toBeNull();
  });
});

describe('three riders over 20 seeds', () => {
  it('a careful rider takes 22 to 27 s and beats a newcomer; both beat flat out; flat out beats idle', () => {
    for (const seed of SEEDS) {
      const good = ride(seed, careful);
      const poor = ride(seed, newcomer);
      const flat = ride(seed, flatOut);
      const none = ride(seed, idle);
      expect(good.crashes + poor.crashes, `seed ${seed}`).toBe(0);
      expect(good.score!, `seed ${seed}`).toBeGreaterThan(22000);
      expect(good.score!, `seed ${seed}`).toBeLessThan(27000);
      expect(good.score!, `seed ${seed}`).toBeLessThan(poor.score!);
      expect(poor.score!, `seed ${seed}`).toBeLessThan(flat.score! - 2000);
      expect(flat.crashes, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      expect(flat.score!, `seed ${seed}`).toBeLessThan(DURATION_MS);
      expect(none.score).toBe(dnfScore(0));
    }
  });
});
