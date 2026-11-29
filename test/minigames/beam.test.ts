import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  AIR_MS, AVATAR_X, BEAM_HALF_W, BUFFER_MS, DURATION_MS, FIRST_ARRIVE_MS, GAP_END_MS, GAP_START_MS, HIT_HALF_W, LOW_H,
  PAIR_FROM_MS, PAIR_GAP_MS, SPEED_END, SPEED_START, TOL, beamX, buildBeams, feetHeight, gapAt, hitBeam, speedAt,
  startRunner, stepRunner, survivedScore, type Beam, type Runner,
} from '../../src/minigames/beam/logic';

const STEP = 1000 / 60;

interface Plan {
  jumpAt?: number[];                 // game times to press JUMP
  duck?: Array<[number, number]>;    // [from, to) times DUCK is held
}

// Runs the rules with scripted input; returns when the player is hit or time is up.
function run(beams: Beam[], plan: Plan): { outAt: number | null; r: Runner } {
  const r = startRunner();
  const jumps = [...(plan.jumpAt ?? [])].sort((a, b) => a - b);
  for (let step = 1; step * STEP <= DURATION_MS + 1e-6; step++) {
    const t = step * STEP;
    while (jumps.length && jumps[0]! <= t) {
      jumps.shift();
      r.jumpPressed = true;
    }
    r.duckHeld = (plan.duck ?? []).some(([a, b]) => t >= a && t < b);
    stepRunner(r, STEP, t);
    if (hitBeam(r, beams, t)) return { outAt: t, r };
  }
  return { outAt: null, r };
}

// A player who reads the course: jump 250 ms before a low beam, hold duck from
// 350 ms before a high beam to 150 ms after it.
function goodPlayer(beams: Beam[], lead = 250): Plan {
  return {
    jumpAt: beams.filter((b) => b.kind === 'low').map((b) => b.arrive - lead),
    duck: beams.filter((b) => b.kind === 'high').map((b): [number, number] => [b.arrive - 350, b.arrive + 150]),
  };
}

describe('beam sequence', () => {
  it('is the same for the same seed and differs between seeds', () => {
    expect(buildBeams(5)).toEqual(buildBeams(5));
    expect(buildBeams(5)).not.toEqual(buildBeams(6));
  });

  it('starts by teaching: a low beam, then a high one', () => {
    for (let seed = 0; seed < 50; seed++) {
      const b = buildBeams(seed);
      expect(b[0]).toMatchObject({ kind: 'low', arrive: FIRST_ARRIVE_MS });
      expect(b[1]!.kind).toBe('high');
    }
  });

  it('shrinks the gap from 1300 ms to 550 ms and speeds up', () => {
    expect(gapAt(0)).toBeCloseTo(GAP_START_MS);
    expect(gapAt(DURATION_MS)).toBeCloseTo(GAP_END_MS);
    expect(speedAt(0)).toBe(SPEED_START);
    expect(speedAt(DURATION_MS)).toBe(SPEED_END);
    const b = buildBeams(3);
    for (let i = 1; i < b.length; i++) expect(b[i]!.speed).toBeGreaterThanOrEqual(b[i - 1]!.speed);
    const gaps = b.slice(1).map((x, i) => x.arrive - b[i]!.arrive);
    const early = gaps.slice(0, 4).reduce((s, g) => s + g, 0) / 4;
    const late = gaps.slice(-4).reduce((s, g) => s + g, 0) / 4;
    expect(early).toBeGreaterThan(1100);
    expect(late).toBeLessThan(800);
  });

  it('never packs beams closer than a clearable gap, apart from the pairs', () => {
    for (let seed = 0; seed < 100; seed++) {
      const b = buildBeams(seed);
      for (let i = 1; i < b.length; i++) {
        const gap = b[i]!.arrive - b[i - 1]!.arrive;
        const isPair = b[i - 1]!.kind === 'low' && b[i]!.kind === 'high' && Math.abs(gap - PAIR_GAP_MS) < 1e-6;
        expect(isPair || gap >= GAP_END_MS - 1e-6).toBe(true);
      }
    }
  });

  it('has pairs only from the halfway point, always low then high', () => {
    let pairs = 0;
    for (let seed = 0; seed < 60; seed++) {
      const b = buildBeams(seed);
      for (let i = 1; i < b.length; i++) {
        if (Math.abs(b[i]!.arrive - b[i - 1]!.arrive - PAIR_GAP_MS) < 1e-6) {
          pairs++;
          expect(b[i - 1]!.kind).toBe('low');
          expect(b[i]!.kind).toBe('high');
          expect(b[i - 1]!.arrive).toBeGreaterThanOrEqual(PAIR_FROM_MS);
        }
      }
    }
    expect(pairs).toBeGreaterThan(60);
  });

  it('keeps no more than three of a kind in a row outside pairs', () => {
    for (let seed = 0; seed < 100; seed++) {
      let run = 0;
      let last = '';
      for (const b of buildBeams(seed)) {
        run = b.kind === last ? run + 1 : 1;
        last = b.kind;
        expect(run).toBeLessThanOrEqual(4);
      }
    }
  });

  it('keeps the beams in order and covers the whole round', () => {
    const b = buildBeams(9);
    for (let i = 1; i < b.length; i++) expect(b[i]!.arrive).toBeGreaterThan(b[i - 1]!.arrive);
    expect(b[b.length - 1]!.arrive).toBeGreaterThan(DURATION_MS);
  });

  it('never lets a faster beam catch the one in front', () => {
    for (const seed of [1, 2, 3]) {
      const b = buildBeams(seed);
      for (let i = 1; i < b.length; i++) {
        for (let t = 0; t < DURATION_MS; t += 50) {
          expect(beamX(b[i]!, t)).toBeGreaterThan(beamX(b[i - 1]!, t));
        }
      }
    }
  });
});

describe('beam jump physics', () => {
  it('is airborne for 550 ms and peaks mid-way', () => {
    const r = startRunner();
    r.jumpPressed = true;
    stepRunner(r, STEP, STEP);
    expect(r.jumpT).toBe(0);
    let t = STEP;
    let peak = 0;
    let steps = 0;
    while (r.jumpT !== null) {
      t += STEP;
      stepRunner(r, STEP, t);
      peak = Math.max(peak, feetHeight(r));
      steps++;
    }
    expect(steps * STEP).toBeGreaterThanOrEqual(AIR_MS - STEP);
    expect(steps * STEP).toBeLessThanOrEqual(AIR_MS + STEP);
    expect(peak).toBeGreaterThan(95);
  });

  it('buffers a press made just before landing, but not an early one', () => {
    const rejumps = (pressAfter: number): boolean => {
      const r = startRunner();
      r.jumpPressed = true;
      let t = STEP;
      stepRunner(r, STEP, t);
      while (r.jumpT !== null && r.jumpT < pressAfter) {
        t += STEP;
        stepRunner(r, STEP, t);
      }
      r.jumpPressed = true;
      let prev = r.jumpT ?? 0;
      for (let i = 0; i < 60; i++) {
        t += STEP;
        stepRunner(r, STEP, t);
        if (r.jumpT !== null && r.jumpT < prev) return true;
        prev = r.jumpT ?? 0;
      }
      return false;
    };
    expect(rejumps(AIR_MS - BUFFER_MS / 2)).toBe(true);
    expect(rejumps(100)).toBe(false);
  });
});

describe('beam hit detection', () => {
  const low: Beam = { kind: 'low', arrive: 1000, speed: 400 };
  const high: Beam = { kind: 'high', arrive: 1000, speed: 400 };

  it('hits a standing player with either beam, and a ducker with a low one', () => {
    const r = startRunner();
    expect(hitBeam(r, [low], 1000)).toBe(low);
    expect(hitBeam(r, [high], 1000)).toBe(high);
    r.duckHeld = true;
    expect(hitBeam(r, [low], 1000)).toBe(low);
    expect(hitBeam(r, [high], 1000)).toBeNull();
  });

  it('does not hit a jumper over a low beam, but does hit a jumper under a high one', () => {
    const r = startRunner();
    r.jumpT = AIR_MS / 2;
    expect(hitBeam(r, [low], 1000)).toBeNull();
    expect(hitBeam(r, [high], 1000)).toBe(high);
  });

  it('forgives a few units: the avatar must really overlap the beam', () => {
    const r = startRunner();
    const reach = BEAM_HALF_W + HIT_HALF_W;
    const at = (dx: number): number => 1000 - ((reach + dx) / 400) * 1000; // time when the gap is dx
    expect(hitBeam(r, [low], at(-1))).toBe(low);
    expect(hitBeam(r, [low], at(1))).toBeNull();
    // Feet only just below the beam top still counts as clear.
    r.jumpT = 46;
    expect(feetHeight(r)).toBeGreaterThan(LOW_H - TOL);
    expect(feetHeight(r)).toBeLessThan(LOW_H);
    expect(hitBeam(r, [low], 1000)).toBeNull();
    r.jumpT = 40;
    expect(hitBeam(r, [low], 1000)).toBe(low);
  });

  it('gives a generous window to clear a low beam, even at top speed', () => {
    const b: Beam = { kind: 'low', arrive: 20000, speed: SPEED_END };
    let ok = 0;
    for (let s = -600; s <= 0; s += STEP) {
      if (run([b], { jumpAt: [b.arrive + s] }).outAt === null) ok++;
    }
    expect(ok * STEP).toBeGreaterThan(300);
  });
});

describe('beam course is always clearable', () => {
  it('a good player survives every course for many seeds', () => {
    for (let seed = 0; seed < 150; seed++) {
      const beams = buildBeams(seed);
      expect(run(beams, goodPlayer(beams)).outAt, `seed ${seed}`).toBeNull();
    }
  });

  it('a good player with sloppier timing still survives (jump 150 to 400 ms ahead)', () => {
    for (const lead of [150, 400]) {
      for (let seed = 0; seed < 60; seed++) {
        const beams = buildBeams(seed);
        expect(run(beams, goodPlayer(beams, lead)).outAt, `seed ${seed} lead ${lead}`).toBeNull();
      }
    }
  });

  it('clears each pair with the earliest possible and the latest possible jump', () => {
    for (let seed = 0; seed < 40; seed++) {
      const beams = buildBeams(seed);
      for (let i = 1; i < beams.length; i++) {
        if (Math.abs(beams[i]!.arrive - beams[i - 1]!.arrive - PAIR_GAP_MS) > 1e-6) continue;
        const l = beams[i - 1]!;
        const h = beams[i]!;
        for (const lead of [400, 150]) {
          const out = run([l, h], { jumpAt: [l.arrive - lead], duck: [[h.arrive - 300, h.arrive + 150]] }).outAt;
          expect(out, `seed ${seed} pair at ${l.arrive} lead ${lead}`).toBeNull();
        }
      }
    }
  });

  it('a player who never touches the screen is out at the first beam', () => {
    const beams = buildBeams(4);
    const { outAt } = run(beams, {});
    const reach = (BEAM_HALF_W + HIT_HALF_W) / beams[0]!.speed * 1000;
    expect(outAt).not.toBeNull();
    expect(outAt!).toBeGreaterThan(beams[0]!.arrive - reach - STEP);
    expect(outAt!).toBeLessThanOrEqual(beams[0]!.arrive - reach + STEP);
  });

  it('jumping a high beam, or ducking a low one, is out', () => {
    const beams = buildBeams(4);
    expect(run(beams, { duck: [[0, DURATION_MS]] }).outAt).toBeCloseTo(beams[0]!.arrive - (BEAM_HALF_W + HIT_HALF_W) / beams[0]!.speed * 1000, -2);
    const first = beams.filter((b) => b.kind === 'low' && b.arrive < 3500);
    const second = beams[1]!;
    const plan = goodPlayer(beams);
    plan.duck = []; // jumps on time for lows, but never ducks the high beam
    const out = run(beams, plan).outAt;
    expect(first.length).toBe(1);
    expect(out).not.toBeNull();
    expect(out!).toBeGreaterThan(second.arrive - 100);
  });

  it('puts the avatar at the same place as the beam only when they overlap', () => {
    const b: Beam = { kind: 'low', arrive: 5000, speed: 300 };
    expect(beamX(b, 5000)).toBe(AVATAR_X);
    expect(beamX(b, 4000)).toBeCloseTo(AVATAR_X + 300);
  });
});

describe('beam scoring', () => {
  it('scores whole milliseconds survived, capped at the round', () => {
    expect(survivedScore(12345.6)).toBe(12346);
    expect(survivedScore(-5)).toBe(0);
    expect(survivedScore(40000)).toBe(30000);
    expect(formatScore('beam', survivedScore(12400))).toBe('12.4s');
  });

  it('matches the meta: 30 s, higher wins, survival', () => {
    const m = MINIGAMES['beam']!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.scoring).toBe('higher-wins');
    expect(m.live).toBe('survival');
  });
});
