import { describe, expect, it } from 'vitest';
import { formatScore } from '../../src/minigames/meta';
import { STEP_MS } from '../../src/minigames/kit/session';
import {
  ATTEMPTS, ATTEMPT_MS, CHARGE_MS, LIMIT_MAX, LIMIT_MIN, RESULT_MS, TELL_RANGE, buildLimits, chargeAt, createState,
  flicker, hash01, isTelling, pressDown, pressUp, step, tellLevel, totalBanked, type ChargeEvent, type ChargeState,
} from '../../src/minigames/charge/logic';

function run(s: ChargeState, ms: number): ChargeEvent[] {
  const events: ChargeEvent[] = [];
  for (let i = 0; i < Math.round(ms / STEP_MS); i++) {
    const e = step(s, STEP_MS);
    if (e) events.push(e);
  }
  return events;
}

// Hold until the meter reaches `target`, then let go on the next step.
function holdTo(s: ChargeState, target: number): ChargeEvent[] {
  pressDown(s);
  const events: ChargeEvent[] = [];
  for (let i = 0; i < 600 && s.phase !== 'result'; i++) {
    if (s.phase === 'charge' && s.meter >= target) pressUp(s);
    const e = step(s, STEP_MS);
    if (e) events.push(e);
  }
  return events;
}

const nextAttempt = (s: ChargeState): ChargeEvent[] => run(s, RESULT_MS + 50);

describe('charge curve', () => {
  it('climbs from 0 to 100 in 6 s, accelerating', () => {
    expect(chargeAt(0)).toBe(0);
    expect(chargeAt(CHARGE_MS)).toBeCloseTo(100);
    expect(chargeAt(CHARGE_MS * 2)).toBe(100);
    expect(chargeAt(CHARGE_MS / 2)).toBeLessThan(50); // slow start
    // each second adds more than the one before
    let last = 0;
    let lastGain = 0;
    for (let sec = 1; sec <= 6; sec++) {
      const v = chargeAt(sec * 1000);
      expect(v - last).toBeGreaterThan(lastGain);
      lastGain = v - last;
      last = v;
    }
  });

  it('is exactly 100 after 360 fixed steps', () => {
    const s = createState(1);
    s.limits = [200, 200, 200]; // out of reach, so the cell cannot blow
    pressDown(s);
    for (let i = 0; i < 360; i++) step(s, STEP_MS);
    expect(s.meter).toBeCloseTo(100, 4);
  });
});

describe('charge limits and the tell', () => {
  it('are seeded, one per attempt, between 35 and 97', () => {
    expect(buildLimits(2)).toEqual(buildLimits(2));
    expect(buildLimits(2)).not.toEqual(buildLimits(3));
    for (let seed = 0; seed < 300; seed++) {
      const l = buildLimits(seed);
      expect(l).toHaveLength(ATTEMPTS);
      for (const v of l) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(LIMIT_MIN);
        expect(v).toBeLessThanOrEqual(LIMIT_MAX);
      }
    }
    const seen = new Set(Array.from({ length: 300 }, (_, i) => buildLimits(i)[0]));
    expect(seen.size).toBeGreaterThan(25); // the whole range gets used
  });

  it('leaves the scripted poor player (e2e: bank at 30) a release point under every possible limit', () => {
    const POOR_BANKS_AT = 30; // scripts/e2e-bots.mjs
    expect(POOR_BANKS_AT).toBeLessThan(LIMIT_MIN);
    for (let seed = 0; seed < 300; seed++) {
      const s = createState(seed);
      for (let i = 0; i < ATTEMPTS; i++) {
        holdTo(s, POOR_BANKS_AT);
        expect(s.results[i]!.kind).toBe('bank');
        expect(s.results[i]!.value).toBeGreaterThanOrEqual(POOR_BANKS_AT);
        expect(s.results[i]!.value).toBeLessThanOrEqual(POOR_BANKS_AT + 1);
        nextAttempt(s);
      }
    }
  });

  it('begins 15 points below the limit and grows to 1 at the limit', () => {
    expect(TELL_RANGE).toBe(15);
    expect(isTelling(69.99, 85)).toBe(false);
    expect(isTelling(70, 85)).toBe(true);
    expect(tellLevel(60, 85)).toBe(0);
    expect(tellLevel(70, 85)).toBe(0);
    expect(tellLevel(77.5, 85)).toBeCloseTo(0.5);
    expect(tellLevel(85, 85)).toBe(1);
    expect(tellLevel(99, 85)).toBe(1);
  });

  it('flickers deterministically from game time and level alone', () => {
    for (const level of [0, 0.4, 1]) {
      for (let t = 0; t < 3000; t += 17) expect(flicker(t, level)).toBe(flicker(t, level));
    }
    expect(hash01(5)).toBe(hash01(5));
    expect(hash01(5)).not.toBe(hash01(6));
  });

  it('is visible but gentle at first and busier and deeper near the limit', () => {
    const stats = (level: number): { dips: number; deepest: number } => {
      let dips = 0;
      let deepest = 1;
      for (let t = 0; t < 20000; t += 10) {
        const b = flicker(t, level);
        expect(b).toBeGreaterThan(0);
        expect(b).toBeLessThanOrEqual(1);
        if (b < 1) dips++;
        deepest = Math.min(deepest, b);
      }
      return { dips, deepest };
    };
    const low = stats(0);
    const high = stats(1);
    expect(low.dips).toBeGreaterThan(0);
    expect(high.dips).toBeGreaterThan(low.dips);
    expect(high.deepest).toBeLessThan(low.deepest);
    expect(low.deepest).toBeGreaterThan(0.5); // subtle to start with
  });
});

describe('charge attempts', () => {
  it('banks the meter value when released below the limit', () => {
    const s = createState(1);
    s.limits = [90, 90, 90];
    holdTo(s, 40);
    expect(s.results[0]!.kind).toBe('bank');
    expect(s.results[0]!.value).toBeGreaterThanOrEqual(40);
    expect(s.results[0]!.value).toBeLessThanOrEqual(41);
    expect(totalBanked(s)).toBe(s.results[0]!.value);
  });

  it('banks what the last frame showed: floor of the meter, below the limit', () => {
    const s = createState(1);
    s.limits = [90, 90, 90];
    pressDown(s);
    run(s, 2000);
    const shown = Math.floor(s.meter);
    pressUp(s);
    step(s, STEP_MS);
    expect(s.results[0]!.value).toBe(shown);
  });

  it('blows and banks 0 when still holding at the limit', () => {
    const s = createState(1);
    s.limits = [60, 90, 90];
    pressDown(s);
    const ev = run(s, 4500);
    expect(ev).toEqual(['start', 'blow']);
    expect(s.results[0]).toEqual({ kind: 'blow', value: 0 });
    expect(totalBanked(s)).toBe(0);
    // it blew at the step where the meter reached 60 (~4.4 s), not before
    expect(s.meter).toBeGreaterThanOrEqual(60);
    expect(chargeAt(s.holdMs - STEP_MS)).toBeLessThan(60);
  });

  it('a limit of 97 is reached before the meter tops out', () => {
    const s = createState(1);
    s.limits = [97, 97, 97];
    pressDown(s);
    run(s, 7000);
    expect(s.results[0]!.kind).toBe('blow');
  });

  it('times out with 0 if never pressed within 7 s', () => {
    const s = createState(1);
    const ev = run(s, ATTEMPT_MS + 100);
    expect(ev).toEqual(['timeout']);
    expect(s.results[0]).toEqual({ kind: 'timeout', value: 0 });
  });

  it('banks automatically when the attempt timer runs out mid-charge', () => {
    const s = createState(1);
    s.limits = [97, 97, 97];
    run(s, 3500);
    pressDown(s);
    const ev = run(s, 4000);
    expect(ev).toEqual(['start', 'bank']);
    expect(s.results[0]!.value).toBe(Math.floor(chargeAt(ATTEMPT_MS - 3500)));
  });

  it('presses made during the result pause do not start the next attempt', () => {
    const s = createState(1);
    holdTo(s, 30);
    pressDown(s);
    run(s, RESULT_MS + 100);
    expect(s.phase).toBe('wait');
    expect(s.attempt).toBe(1);
  });

  it('starts each attempt after the pause with an empty meter and a fresh 7 s timer', () => {
    const s = createState(1);
    s.limits = [90, 90, 90];
    holdTo(s, 50);
    expect(run(s, RESULT_MS - 100)).toEqual([]);
    let ev: ChargeEvent = null;
    while (!ev) ev = step(s, STEP_MS);
    expect(ev).toBe('next');
    expect(s.attempt).toBe(1);
    expect(s.meter).toBe(0);
    expect(s.attemptMs).toBe(0);
    expect(run(s, ATTEMPT_MS - 100)).toEqual([]);
    expect(run(s, 200)).toEqual(['timeout']);
  });

  it('a quick tap banks 0', () => {
    const s = createState(1);
    pressDown(s);
    pressUp(s);
    step(s, STEP_MS);
    expect(s.results[0]).toEqual({ kind: 'bank', value: 0 });
  });

  it('ends after the third attempt with the total banked', () => {
    const s = createState(4);
    s.limits = [70, 80, 90];
    const events: ChargeEvent[] = [];
    for (let i = 0; i < ATTEMPTS; i++) {
      events.push(...holdTo(s, 30 + i * 10));
      if (i < ATTEMPTS - 1) nextAttempt(s);
    }
    expect(s.done).toBe(true);
    expect(s.results.map((r) => r.value)).toHaveLength(3);
    expect(totalBanked(s)).toBe(s.results.reduce((a, r) => a + r.value, 0));
    expect(step(s, STEP_MS)).toBeNull();
  });

  it('three full-length attempts still fit in the 26 s round', () => {
    expect(ATTEMPTS * (ATTEMPT_MS + RESULT_MS)).toBeLessThan(26000);
  });

  it('plays the same for the same seed and inputs', () => {
    const a = createState(9);
    const b = createState(9);
    for (const s of [a, b]) {
      holdTo(s, 45);
      nextAttempt(s);
      pressDown(s);
      run(s, 7000);
    }
    expect(a.results).toEqual(b.results);
  });

  it('formats as charge', () => {
    expect(formatScore('charge', 187)).toBe('187 charge');
  });
});
