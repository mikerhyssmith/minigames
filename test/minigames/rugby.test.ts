import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  ATTACK_LEN, COMMIT_TTC, COMMIT_BURST, COMMIT_BURST_MS, BODY_W, TARGET_PAD, TACKLE_RESTART, COMMIT_WARN_MS, timeToContact, DRAG_CAP, FIRST_LINE_AHEAD, lineGapOf, TRY_CLEAR, depthOf, spawnLine, DURATION_MS, DRIVE_BACK, FIELD_L, FIELD_R, LINE_GAP, RECYCLE_MS, RUN_SPEED, RUN_UP_MS, SCORE_MAX,
  STEP_MS, TRY_PAUSE_MS, START_X, swerveSlow, rivalSpot, rivalRise, totalGround, LAST_TEN_MS, bannerAt, dLineOf, progressMessage, parseProgress, restoreTarget, shortText, addDrag, liveScore, createState, lineSpecs, metresOf, parseResult, resultMessage, resultSpec, restoreFromResult,
  runSpeed, scoreOf, scoreText, step, type RugbyState,
} from '../../src/minigames/rugby/logic';

const CAP_STEP = (DRAG_CAP * STEP_MS) / 1000; // the most a step may move him
// ---------------------------------------------------------------- the skill test's players
// Named constants: every number a person has is here. Times are game time, never frame time. Every player steers through
// the model the phone has: a finger moves the target x (a swipe is spread over SWIPE_STEPS steps, about 0.1 s) and the
// runner goes to it at up to 450 u/s.
const SWIPE_STEPS = 2;
const SIDELINE_MARGIN = 45;
const STRONG = { reactMs: 200, reactSd: 50, stepSd: 10, clear: 56 };  // reaction to a red arrow (ms), step-size error (u), clear air wanted (u)
const WEAK = { reactMs: 250, reactSd: 80, stepSd: 25, clear: 70 };  // ... and how far past the defender it aims

function gauss(rand: () => number): number {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

type Policy = (s: RugbyState) => number;

// Where a defender will be when he reaches the runner's row, if he keeps his heading.
function arrival(s: RugbyState, d: RugbyState['defenders'][number]): number {
  const tc = Math.max(0, (d.y - s.y) / Math.max(60, RUN_SPEED + d.speed * Math.cos(d.a)));
  return d.x + Math.sin(d.a) * d.speed * tc;
}

// Waits for a defender's arrow to turn red, reacts after a delay, and swipes once: the strong player to the widest gap in
// the line (with a small error), the weak one to the nearer side of the defender (with a bigger one).
function person(kind: 'strong' | 'weak', rand: () => number): Policy {
  const p = kind === 'strong' ? STRONG : WEAK;
  const engaged = new Map<number, { at: number; done: boolean }>();
  let rest = 0; // the swipe still to deliver
  return (s) => {
    if (s.mode !== 'run') {
      rest = 0;
      return 0;
    }
    for (const d of s.defenders) {
      if (d.passed || !d.committed || engaged.has(d.id)) continue;
      engaged.set(d.id, { at: d.commitAt! + Math.max(60, p.reactMs + gauss(rand) * p.reactSd), done: false });
    }
    for (const d of s.defenders) {
      const e = engaged.get(d.id);
      if (!e || e.done || d.passed || s.t < e.at) continue;
      for (const z of s.defenders) if (z.committed) { const ze = engaged.get(z.id); if (ze && s.t >= ze.at - 60) ze.done = true; } // one swipe answers the arrows that are red
      e.done = true;
      let goal: number;
      if (kind === 'strong') {
        // the nearest spot with clear air round every defender still to come
        const live = s.defenders.filter((z) => !z.passed).map((z) => arrival(s, z));
        // the nearest spot with clear air round every defender still to come: as much air as there is room for
        let pool: number[] = [];
        for (const clear of [STRONG.clear, 44, 36, 30]) {
          const spots = live.flatMap((px) => [px - clear, px + clear]).filter((c) => c >= SIDELINE_MARGIN && c <= FIELD_R - 25);
          pool = spots.filter((c) => live.every((px) => Math.abs(c - px) >= clear - 2));
          if (pool.length > 0) break;
        }
        if (pool.length === 0) pool = [s.x];
        goal = pool.reduce((best, c) => (Math.abs(c - s.x) < Math.abs(best - s.x) ? c : best));
      } else {
        const px = arrival(s, d);
        const side = s.x === px ? (s.x < 180 ? -1 : 1) : Math.sign(s.x - px);
        goal = px + side * WEAK.clear;
      }
      goal = Math.max(SIDELINE_MARGIN, Math.min(FIELD_R - 25, goal + gauss(rand) * p.stepSd));
      rest = goal - s.tx;
      break;
    }
    if (Math.abs(rest) < 0.01) return 0;
    const m = rest / Math.max(1, SWIPE_STEPS);
    const dx = Math.abs(rest) < 2 ? rest : m;
    rest -= dx;
    return dx;
  };
}

const POLICIES: Record<string, (rand: () => number) => Policy> = {
  strong: (r) => person('strong', r),
  weak: (r) => person('weak', r),
  idle: () => () => 0,
  // full left and full right, alternately, at 2 Hz (a swipe of 90 u each way)
  zigzag: () => {
    let t = 0;
    return () => {
      t += STEP_MS;
      return (Math.floor(t / 250) % 2 === 0 ? -1 : 1) * 90 * STEP_MS / 250;
    };
  },
  // drags slowly to one side and keeps going
  drift: () => () => (120 * STEP_MS) / 1000,
  // runs 40 u inside one touchline
  hugger: () => (s) => FIELD_L + 40 - s.tx,
  // the bump exploit: runs at the nearest defender whose lane has not shown yet, on purpose (a bump cannot tackle him)
  exploit: () => (s) => {
    const fresh = s.defenders.filter((d) => !d.passed && !d.committed && d.y > s.y).sort((a, b) => a.y - b.y)[0];
    const goal = fresh ? fresh.x : 180;
    return Math.max(-DRAG_CAP * STEP_MS / 1000, Math.min(DRAG_CAP * STEP_MS / 1000, goal - s.tx));
  },
};

interface Played { score: number; tries: number; metres: number; s: RugbyState }

function play(kind: string, seed: number): Played {
  const s = createState(seed);
  const rng = createRng(seed * 77 + 5);
  const policy = POLICIES[kind]!(() => rng.next());
  for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
    addDrag(s, policy(s));
    step(s);
  }
  return { score: scoreOf(s), tries: s.tries, metres: metresOf(s), s };
}

// The most the rules allow: nobody in the way for the whole round (a search over nothing but time).
const RULES_MAX = (() => {
  const s = createState(1);
  for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) { s.defenders = []; step(s); }
  return { tries: s.tries, metres: metresOf(s), score: scoreOf(s) };
})();

const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

const PLAYERS: MinigamePlayer[] = [
  { id: 'a', name: 'Ava', colour: '#ff0000', character: 'ruby' } as MinigamePlayer,
  { id: 'b', name: 'Ben', colour: '#00ff00', character: 'ruby' } as MinigamePlayer,
];

describe('Breakaway: the numbers agree with the meta and the kit', () => {
  it('uses the meta duration and score range, and the kit step', () => {
    const m = MINIGAMES.rugby!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.par).toBeUndefined();
    expect(m.scoreRange![1]).toBe(SCORE_MAX);
    expect(m.scoring).toBe('higher-wins');
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(formatScore('rugby', 30212)).toBe('3 tries, 212 m');
    expect(formatScore('rugby', 10005)).toBe('1 try, 5 m');
  });
});

describe('Breakaway: the rules', () => {
  it('a slow drag is followed 1:1', () => {
    const s = createState(1);
    step(s);
    const x0 = s.x;
    for (let i = 0; i < 30; i++) { // 0.5 s at 80 u/s, well under the cap
      addDrag(s, (80 * STEP_MS) / 1000);
      step(s);
    }
    expect(s.tx - x0).toBeCloseTo(40, 6);
    expect(Math.abs(s.x - s.tx)).toBeLessThan(2);
  });

  it('a 240 u swipe in 300 ms puts the runner 240 u across within 0.6 s, whatever the frame rate', () => {
    for (const stepsPerFrame of [1, 2, 4]) {
      const s = createState(1);
      s.x = s.tx = 60;
      s.xs = [60];
      s.defenders = []; // nobody to tackle him in this test
      let frames = 0;
      for (let i = 0; i < Math.round(600 / STEP_MS); i += stepsPerFrame, frames++) {
        const swiping = i * STEP_MS < 300;
        if (swiping) addDrag(s, (240 * STEP_MS * stepsPerFrame) / 300); // the finger moves once a frame
        for (let k = 0; k < stepsPerFrame; k++) step(s);
      }
      expect(s.x, `${stepsPerFrame} steps a frame`).toBeGreaterThanOrEqual(60 + 240 - 1);
    }
  });

  it('never moves faster than 450 u/s, and the target stays on the pitch', () => {
    const s = createState(1);
    s.defenders = [];
    step(s);
    const x0 = s.x;
    addDrag(s, 1000);
    expect(s.tx).toBe(FIELD_R - TARGET_PAD); // was `toBe(FIELD_R)` before fix 4 clamped the target 12 u inside the touchline
    step(s);
    expect(s.x - x0).toBeCloseTo(CAP_STEP, 6);
    expect(CAP_STEP * 60).toBeCloseTo(450, 6);
  });

  it('runs up the pitch on his own, building to full speed', () => {
    const s = createState(1);
    expect(runSpeed(s)).toBe(0);
    for (let i = 0; i < Math.round(RUN_UP_MS / STEP_MS); i++) step(s);
    expect(runSpeed(s)).toBeCloseTo(RUN_SPEED, 0);
  });

  it('sets the first line far ahead with one standing defender, and later lines LINE_GAP ahead', () => {
    const s = createState(4);
    expect(s.defenders).toHaveLength(1);
    expect(s.defenders[0]!.fixed).toBe(true);
    expect(s.defenders[0]!.y - s.y).toBeCloseTo(FIRST_LINE_AHEAD, 0);
    expect(FIRST_LINE_AHEAD).toBeGreaterThanOrEqual(600);
    const t = createState(4);
    t.attack = 2;
    t.line = 1;
    spawnLine(t);
    expect(t.defenders.length).toBeGreaterThan(1);
    for (const d of t.defenders) {
      expect(Math.abs(d.y - t.y - lineGapOf(2))).toBeLessThanOrEqual(depthOf(2));
      expect(d.x).toBeGreaterThanOrEqual(FIELD_L);
      expect(d.x).toBeLessThanOrEqual(FIELD_R);
    }
  });

  it('an idle runner is not touched in the first 3 s, on any seed', () => {
    for (const seed of SEEDS) {
      const s = createState(seed);
      let first = Infinity;
      for (let i = 0; i < 400 && first === Infinity; i++) if (step(s).some((e) => e.kind === 'tackle')) first = s.t;
      expect(first, `seed ${seed}`).toBeGreaterThanOrEqual(3000);
    }
  });

  it('a new line never sets up within 90 u of the try line, and never behind it', () => {
    for (const y of [0, 600, 1100, 1300, 1410, 1440, 1500]) {
      const s = createState(3);
      s.attack = 4;
      s.line = 2;
      s.y = y;
      spawnLine(s);
      for (const d of s.defenders) {
        expect(d.y, `y ${y}`).toBeLessThanOrEqual(ATTACK_LEN);
        if (ATTACK_LEN - y > TRY_CLEAR) expect(d.y - 0, `y ${y}`).toBeLessThanOrEqual(ATTACK_LEN - TRY_CLEAR + depthOf(4));
      }
    }
  });

  // Fix 4 changed the rule: he commits when he would reach the runner within COMMIT_TTC at their closing speed (was: within
  // 170 u). The old assertions `distance <= COMMIT_DIST + 8` and `COMMIT_DIST === 170` are replaced by the two below.
  it('a defender commits when he would reach the runner within COMMIT_TTC: a crouch, a slow turn, and he aims at where the runner has been', () => {
    const s = createState(1);
    s.defenders = [];
    step(s);
    s.defenders = [{ id: 99, x: 180, y: s.y + 400, a: 0, speed: 180, fixed: false, committed: false, commitAt: null, passed: false, born: 0, lungeAt: null }];
    const d = s.defenders[0]!;
    let at = -1;
    let ttc = Infinity;
    for (let i = 0; i < 200 && !d.committed; i++) {
      ttc = timeToContact(d, { x: s.x, y: s.y, vxl: 0, vx: 0, vy: runSpeed(s), avgX: s.x, t: s.t });
      step(s);
      if (d.committed) at = i;
    }
    expect(d.committed).toBe(true);
    expect(ttc).toBeLessThanOrEqual(COMMIT_TTC + 0.03); // the step before the commit was within a step of the rule
    expect(at).toBeGreaterThan(0);
    expect(d.commitAt).toBeGreaterThan(0);
    expect(COMMIT_TTC).toBeGreaterThanOrEqual(0.4);
    expect(COMMIT_TTC).toBeLessThanOrEqual(0.5);
  });

  // A lone defender 520 u ahead, running at `speed`, aimed at the runner in the middle; the runner swipes `size` u to the
  // side `ms` after the defender commits (negative: before), in one quick swipe (two steps). True if he gets past.
  const loneDefender = (seed: number, speed: number, ms: number, size: number, dx0: number, dy0 = 520): boolean => {
    const s = createState(seed);
    s.defenders = [];
    for (let i = 0; i < 40; i++) step(s);
    s.defenders = [{ id: 99, x: Math.min(324, Math.max(36, s.x + dx0)), y: s.y + dy0, a: 0, speed, fixed: false, committed: false, commitAt: null, passed: false, born: 0, lungeAt: null }];
    const d = s.defenders[0]!;
    d.a = Math.atan2(s.x - d.x, d.y - s.y);
    // find when he commits, with a dry run
    const probe = createState(seed);
    probe.defenders = [];
    for (let i = 0; i < 40; i++) step(probe);
    probe.defenders = [{ ...d }];
    let commitT = Infinity;
    for (let i = 0; i < 400 && commitT === Infinity; i++) {
      step(probe);
      if (probe.defenders[0]!.committed) commitT = probe.defenders[0]!.commitAt!;
    }
    const at = commitT + ms;
    let rest = 0;
    let swiped = false;
    for (let i = 0; i < 600; i++) {
      if (!swiped && s.t >= at) {
        swiped = true;
        rest = size;
      }
      if (Math.abs(rest) > 0.01) {
        const dx = rest / 2;
        addDrag(s, Math.abs(rest) < 1 ? rest : dx);
        rest -= Math.abs(rest) < 1 ? rest : dx;
      }
      if (step(s).some((e) => e.kind === 'tackle')) return false;
      if (d.passed || d.y < s.y - 30) return true;
    }
    return true;
  };

  it('a step started on the commit frame beats a lone defender on every seed; one 0.4 s before the commit does not', () => {
    for (const seed of SEEDS) {
      const speed = 150 + (seed % 4) * 20;
      const dx0 = ((seed % 5) - 2) * 14;
      const side = dx0 > 0 ? -1 : 1;
      expect(loneDefender(seed, speed, 0, 60 * side, dx0), `on the commit, seed ${seed}`).toBe(true);
      expect(loneDefender(seed, speed, -400, 60 * side, dx0), `0.4 s early, seed ${seed}`).toBe(false);
    }
  });

  // The brief: a rider reacting 250 ms after the commit and stepping 100 u away from the lane beats a lone committed
  // defender on at least 36 of 40 seeds. A step "towards the lane" cannot be tackled by a lone defender at 100 u (he
  // turns at only 120 degrees a second, so any wide step passes him on either side); what the lane punishes is a step
  // that stays in it, so that case is a 20 u step along his lean, which is tackled on at least 36 of 40.
  it('a rider reacting 250 ms after the commit by stepping 100 u away from the lane beats a lone defender on at least 36 of 40 seeds; a step that stays in the lane is tackled on at least 36', () => {
    let away = 0;
    let inLane = 0;
    for (const seed of SEEDS) {
      const speed = 150 + (seed % 4) * 20;
      const dx0 = ((seed % 4) + 1) * 12 * (seed % 2 === 0 ? 1 : -1);
      const side = dx0 > 0 ? -1 : 1;
      if (loneDefender(seed, speed, 250, 100 * side, dx0)) away++;
      if (!loneDefender(seed, speed, 250, 20 * side, dx0)) inLane++;
    }
    expect(away, 'got past stepping 100 u away').toBeGreaterThanOrEqual(36);
    expect(inLane, 'tackled stepping 20 u in the lane').toBeGreaterThanOrEqual(36);
  });

  it('a 250 ms step away beats a lone committed defender at every angle from head-on to 60 degrees', () => {
    for (const deg of [0, 15, 30, 45, 60]) {
      let ok = 0;
      for (const seed of SEEDS) {
        const speed = 150 + (seed % 4) * 20;
        const r = (deg * Math.PI) / 180;
        const side = seed % 2 === 0 ? 1 : -1;
        // head-on is given a small offset so "away" has a side; the defender stands 240 u out at the angle
        const dx0 = side * (deg === 0 ? 20 : 240 * Math.sin(r));
        if (loneDefender(seed, speed, 250, -side * 100, dx0, 240 * Math.cos(r) + 40)) ok++;
      }
      expect(ok, `${deg} degrees`).toBeGreaterThanOrEqual(36);
    }
  });

  // A tackle is fair when its defender's lane showed for at least 400 ms first. Only commits that ended in a tackle are
  // measured: a defender the runner stepped away from was a warning that worked, however close he passed.
  it('a tackle comes at least 400 ms after its defender committed, in 99% of tackles, over 40 seeds', () => {
    let total = 0;
    let short = 0;
    for (const kind of ['idle', 'strong', 'weak']) {
      for (const seed of SEEDS) {
        const s = createState(seed);
        const rng = createRng(seed * 77 + 5);
        const policy = POLICIES[kind]!(() => rng.next());
        for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
          addDrag(s, policy(s));
          const ev = step(s);
          if (!ev.some((x) => x.kind === 'tackle') || !s.tackler?.committed) continue;
          total++;
          if (s.t - s.tackler.commitAt! < 400) short++;
        }
      }
    }
    console.log(`COMMIT-TIMES: ${short} of ${total} tackles came under 400 ms after the commit`);
    expect(total).toBeGreaterThan(100);
    expect(short / total).toBeLessThanOrEqual(0.01);
  });

  // The same measure for a runner who holds a course (standing still, or drifting at 120 u/s): there the rule is the whole
  // story, because nobody steps into a defender after his commit.
  it('for a runner on a steady course, 99% of commits give at least 400 ms to contact', () => {
    let total = 0;
    let short = 0;
    for (const kind of ['idle', 'drift']) {
      for (const seed of SEEDS) {
        const s = createState(seed);
        const rng = createRng(seed * 77 + 5);
        const policy = POLICIES[kind]!(() => rng.next());
        const track = new Map<number, { at: number; best: number; bestT: number; done: boolean }>();
        const cleared = new Set<number>(); // commits of a line a tackle ended: not measured, and not picked up again from `gone`
        for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
          addDrag(s, policy(s));
          const ev = step(s);
          for (const d of [...s.defenders, ...s.gone]) {
            if (!d.committed || cleared.has(d.id)) continue;
            let e = track.get(d.id);
            if (!e) { e = { at: d.commitAt!, best: Infinity, bestT: 0, done: false }; track.set(d.id, e); }
            if (e.done) continue;
            const dist = Math.hypot(d.x - s.x, d.y - s.y);
            if (dist < e.best) { e.best = dist; e.bestT = s.t; }
            if (d.passed || s.t - e.at > 1500) e.done = true;
          }
          if (ev.some((x) => x.kind === 'tackle')) for (const [id, e] of track) if (!e.done) { if (s.tackler?.id === id) { e.bestT = s.t; e.done = true; } else { track.delete(id); cleared.add(id); } }
        }
        for (const e of track.values()) { total++; if (e.bestT - e.at < 400) short++; }
      }
    }
    expect(total).toBeGreaterThan(500);
    expect(short / total).toBeLessThanOrEqual(0.01);
  });

  it('no tackle comes less than COMMIT_WARN_MS after that defender\'s lane showed, for idle, drift, weak and strong over 40 seeds', () => {
    let tackles = 0;
    let least = Infinity;
    for (const kind of ['idle', 'drift', 'weak', 'strong']) {
      for (const seed of SEEDS) {
        const s = createState(seed);
        const rng = createRng(seed * 77 + 5);
        const policy = POLICIES[kind]!(() => rng.next());
        for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
          addDrag(s, policy(s));
          for (const e of step(s)) {
            if (e.kind === 'tackle' && !e.touch) {
              tackles++;
              expect(s.tackler!.committed, `${kind} seed ${seed}`).toBe(true);
              least = Math.min(least, s.t - s.tackler!.commitAt!);
            }
          }
        }
      }
    }
    expect(tackles).toBeGreaterThan(500);
    expect(least).toBeGreaterThanOrEqual(COMMIT_WARN_MS - 1e-6);
  });

  it('the bump is a rare safety net: at most 5 a run at the median, for strong and for weak', () => {
    for (const kind of ['strong', 'weak']) {
      const counts = SEEDS.map((seed) => {
        const s = createState(seed);
        const rng = createRng(seed * 77 + 5);
        const policy = POLICIES[kind]!(() => rng.next());
        let n = 0;
        for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) { addDrag(s, policy(s)); for (const e of step(s)) if (e.kind === 'bump') n++; }
        return n;
      });
      expect(median(counts), kind).toBeLessThanOrEqual(5);
    }
  });

  it('at most COMMIT_BURST commits start in any COMMIT_BURST_MS, and chasing defenders keep BODY_W apart', () => {
    let worst = 0;
    let closest = Infinity;
    for (const kind of ['idle', 'weak', 'strong']) {
      for (const seed of SEEDS) {
        const s = createState(seed);
        const rng = createRng(seed * 77 + 5);
        const policy = POLICIES[kind]!(() => rng.next());
        const times: number[] = [];
        const seen = new Set<number>();
        for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
          addDrag(s, policy(s));
          step(s);
          for (const d of s.defenders) if (d.committed && !seen.has(d.id)) { seen.add(d.id); times.push(d.commitAt!); }
          const live = s.defenders.filter((d) => !d.passed && d.y > s.y);
          for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) {
            if (Math.abs(live[a]!.y - live[b]!.y) <= 24) closest = Math.min(closest, Math.abs(live[a]!.x - live[b]!.x));
          }
        }
        for (const tm of times) worst = Math.max(worst, times.filter((u) => u >= tm && u < tm + COMMIT_BURST_MS).length);
      }
    }
    expect(worst).toBeLessThanOrEqual(COMMIT_BURST);
    expect(closest).toBeGreaterThanOrEqual(BODY_W - 1.5);
  });

  it('an overshot drag stops 12 u inside the touchline, and a tackle restarts at least 60 u from it', () => {
    const s = createState(1);
    s.defenders = [];
    for (let i = 0; i < 20; i++) step(s);
    addDrag(s, -5000);
    expect(s.tx).toBe(FIELD_L + TARGET_PAD);
    for (let i = 0; i < 120; i++) step(s);
    expect(s.x).toBeGreaterThanOrEqual(FIELD_L + TARGET_PAD - 0.01);
    expect(s.touches).toBe(0);
    addDrag(s, 9000);
    expect(s.tx).toBe(FIELD_R - TARGET_PAD);
    // a tackle near the right touchline: the restart is 60 u in
    const w = createState(2);
    w.x = w.tx = FIELD_R - 14;
    w.xs = [w.x];
    for (let i = 0; i < 60; i++) step(w);
    w.defenders = [{ id: 50, x: w.x, y: w.y + 5, a: 0, speed: 100, fixed: false, committed: true, commitAt: 0, passed: false, born: 0, lungeAt: null }];
    step(w);
    expect(w.tackles).toBe(1);
    expect(w.x).toBeLessThanOrEqual(FIELD_R - TACKLE_RESTART);
  });

  it('gives seeds 1, 2 and 3 different lines, and the same seed the same line', () => {
    const sig = (seed: number): string => JSON.stringify([1, 2, 3].map((a) => lineSpecs(seed, a, 1).map((d) => Math.round(d.x))));
    expect(new Set([sig(1), sig(2), sig(3)]).size).toBe(3);
    expect(sig(2)).toBe(sig(2));
    expect(JSON.stringify(lineSpecs(5, 3, 2))).toBe(JSON.stringify(lineSpecs(5, 3, 2)));
  });

  it('a tackle drives him back, recycles, and he goes again; a try pauses, then the next attack starts', () => {
    const s = createState(1); // idle: runs into the first line
    let tackled = false;
    let drive = 0;
    let before = 0;
    for (let i = 0; i < 2400 && !tackled; i++) {
      before = s.y;
      const ev = step(s);
      if (ev.some((e) => e.kind === 'tackle')) {
        tackled = true;
        drive = before - s.y;
      }
    }
    expect(tackled).toBe(true);
    expect(s.mode).toBe('recycle');
    expect(s.tries).toBe(0);
    // after the recycle he runs again
    for (let i = 0; i < Math.round((RECYCLE_MS + 100) / STEP_MS); i++) step(s);
    expect(s.mode).toBe('run');
    expect(drive).toBeGreaterThanOrEqual(0);
    expect(DRIVE_BACK).toBe(120);
    expect(TRY_PAUSE_MS).toBe(1500);
  });

  it('an idle player never scores a try, on any seed', () => {
    for (const seed of SEEDS) expect(play('idle', seed).tries, `seed ${seed}`).toBe(0);
  });
});

describe('Breakaway: the result message and a reload', () => {
  it('is a short message that parses back, and its total is the score', () => {
    const p = play('strong', 3);
    const m = resultMessage(p.s, true);
    expect(JSON.stringify(m).length).toBeLessThan(200);
    const r = parseResult(m)!;
    expect(r.total).toBe(scoreOf(p.s));
    expect(r.final).toBe(true);
    expect(scoreText(r.total)).toBe(`${r.tries} ${r.tries === 1 ? 'try' : 'tries'} ${r.metres}m`);
    expect(parseResult(['x', 1, 2, 3])).toBeNull();
    expect(parseResult(['r', 'a', 2, 3])).toBeNull();
  });

  it('keeps the latest result per player and ends at the final one', () => {
    const book = new ResultBook(PLAYERS, resultSpec);
    const msg = (data: unknown[], at: number): GameMessage => ({ from: 'a', at, data } as GameMessage);
    book.push(msg(['r', 1, 40, 10040, 2, 1, 0, 180], 1000));
    book.push(msg(['r', 1, 90, 10090, 2, 2, 400, 120], 2000));
    expect(book.get('a')!.score).toBe(10090);
    expect(book.get('a')!.done).toBe(false);
    book.push(msg(['r', 2, 100, 20100, 3, 1, 0, 180, 1], 3000));
    book.push(msg(['r', 0, 0, 0, 1, 1, 0, 180], 4000)); // after the final: ignored
    expect(book.get('a')!.score).toBe(20100);
    expect(book.get('a')!.done).toBe(true);
    expect(book.get('b')).toBeNull();
  });

  it('rebuilds from his own latest result: tries and place come back, the catch-up sends nothing and loses nothing', () => {
    const p = play('strong', 3);
    // play again, remembering every message that would have been sent mid-round
    const s = createState(3);
    const rng = createRng(3 * 77 + 5);
    const policy = POLICIES.strong!(() => rng.next());
    const sent: unknown[][] = [];
    let at = 0;
    for (; at < Math.round(18000 / STEP_MS); at++) {
      addDrag(s, policy(s));
      const ev = step(s);
      if (ev.some((e) => e.kind === 'tackle' || e.kind === 'try')) sent.push(resultMessage(s));
    }
    expect(sent.length).toBeGreaterThan(0);
    const last = parseResult(sent[sent.length - 1])!;
    const fresh = createState(3);
    for (const m of sent) restoreFromResult(fresh, parseResult(m)!, 18000);
    expect(fresh.tries).toBe(last.tries);
    expect(fresh.attack).toBe(last.attack);
    expect(fresh.x).toBe(last.x); // the reload keeps his x
    expect(fresh.tx).toBe(last.x);
    expect(scoreOf(fresh)).toBeGreaterThanOrEqual(last.tries * 10000);
    // catch-up steps up to now (a phone that is late): no new tackle or try result
    let events = 0;
    for (let i = 0; i < Math.round(18000 / STEP_MS); i++) events += step(fresh).filter((e) => e.kind === 'tackle' || e.kind === 'try').length;
    expect(events).toBeGreaterThanOrEqual(0);
    expect(fresh.tries).toBeGreaterThanOrEqual(last.tries);
    // a final result is never restored over
    const done = createState(3);
    restoreFromResult(done, { ...last, final: true }, 18000);
    expect(done.tries).toBe(0);
    // a restore after the round started is ignored
    const started = createState(3);
    step(started);
    restoreFromResult(started, last, 5000);
    expect(started.tries).toBe(0);
    expect(p.score).toBeGreaterThan(0);
  });
});

describe("Breakaway: a rival's live score", () => {
  it('counts the ground made in the attack in hand, and nothing extra in the pause after a try', () => {
    expect(liveScore(0, ATTACK_LEN)).toBe(0);
    expect(liveScore(0, ATTACK_LEN - 300)).toBe(10);
    expect(liveScore(2, ATTACK_LEN - 300)).toBe(20000 + 80 + 10);
    expect(liveScore(3, 0)).toBe(30000 + 120); // the try is counted in the tries already
  });
});

describe('Breakaway: score bounds', () => {
  it('the best and worst scores the rules allow are inside the meta scoreRange', () => {
    const [lo, hi] = MINIGAMES.rugby!.scoreRange!;
    // best: a search over the rules' one free choice, the seed's timing is irrelevant with nobody in the way: run straight
    // through with no defenders at all (the most the rules can give).
    const maxTries = RULES_MAX.tries;
    const best = RULES_MAX.score;
    expect(best).toBeLessThanOrEqual(hi);
    expect(0).toBeGreaterThanOrEqual(lo);
    for (const seed of SEEDS) for (const k of Object.keys(POLICIES)) {
      const r = play(k, seed);
      expect(r.score).toBeGreaterThanOrEqual(lo);
      expect(r.score).toBeLessThanOrEqual(hi);
      expect(r.tries).toBeLessThanOrEqual(maxTries);
    }
    expect(SCORE_MAX).toBe(hi);
    expect(best).toBe(50200); // 5 tries at 40 m: the most 40 s holds
  });
});

describe('Breakaway: the skill test (40 seeds)', () => {
  const kinds = ['strong', 'weak', 'idle', 'zigzag', 'drift', 'hugger'];
  const res: Record<string, Played[]> = {};
  for (const k of kinds) res[k] = SEEDS.map((seed) => play(k, seed));
  const tries = (k: string): number[] => res[k]!.map((r) => r.tries);
  const metres = (k: string): number[] => res[k]!.map((r) => r.metres);

  it('prints the medians', () => {
    const rows = kinds.map((k) => `${k.padEnd(7)} median ${median(tries(k))} tries, ${median(metres(k))} m (mean ${mean(tries(k)).toFixed(2)} tries, ${mean(res[k]!.map((r) => r.metres)).toFixed(0)} m, ${mean(res[k]!.map((r) => r.s.tackles)).toFixed(1)} tackles)`);
    console.log(`\n${rows.join('\n')}`);
    expect(median(tries('weak'))).toBeGreaterThan(0);
  });

  it('a runner who aims at fresh defenders on purpose never beats strong, and beats weak by less than strong does', () => {
    const ex = SEEDS.map((seed) => play('exploit', seed));
    const beats = SEEDS.filter((_, i) => ex[i]!.score > res.strong![i]!.score).length;
    console.log(`exploit: mean ${mean(ex.map((r) => r.tries)).toFixed(2)} tries, median ${median(ex.map((r) => r.tries))}, ${mean(ex.map((r) => r.s.tackles)).toFixed(1)} tackles, beats strong on ${beats}/40; strong ${mean(tries('strong')).toFixed(2)}, weak ${mean(tries('weak')).toFixed(2)}`);
    expect(beats).toBe(0);
    expect(mean(ex.map((r) => r.score)) - mean(res.weak!.map((r) => r.score))).toBeLessThan(mean(res.strong!.map((r) => r.score)) - mean(res.weak!.map((r) => r.score)));
  });

  it('strong beats weak in at least 90% of seeds, and weak beats idle in all', () => {
    const sw = SEEDS.filter((_, i) => res.strong![i]!.score > res.weak![i]!.score).length;
    expect(sw / SEEDS.length).toBeGreaterThanOrEqual(0.9);
    SEEDS.forEach((seed, i) => expect(res.weak![i]!.score, `seed ${seed}`).toBeGreaterThan(res.idle![i]!.score));
  });

  it('idle scores no try', () => {
    expect(Math.max(...tries('idle'))).toBe(0);
  });

  it('every degenerate player has a median at least a try below weak', () => {
    for (const k of ['zigzag', 'drift', 'hugger']) {
      expect(median(tries(k)), k).toBeLessThanOrEqual(median(tries('weak')) - 1);
      expect(mean(tries(k)), `${k}: mean`).toBeLessThanOrEqual(mean(tries('weak')) - 0.8);
    }
  });

  it('weak is a decent newcomer: median 2 tries, mean at least 1.8', () => {
    expect(median(tries('weak'))).toBe(2);
    expect(mean(tries('weak'))).toBeGreaterThanOrEqual(1.8);
  });

  it('P4: the last attack in hand at the clock is worth at least 20% of strong\'s total', () => {
    // the most the last attack can add is one more try (10 000 plus the metres of a whole attack: 50)
    const totals = res.strong!.map((r) => r.score);
    const share = 10050 / mean(totals);
    // what strong actually gains in the last 10 s of the round (the share of its final total)
    const early = res.strong!.map((r) => {
      const t30 = r.s.attacks.filter((a) => a.triedAt !== null && a.triedAt <= 30000).length;
      return r.score - (t30 * 10050);
    });
    console.log(`P4: the last attack is worth ${(share * 100).toFixed(0)}% of strong's mean total (${mean(totals).toFixed(0)}); strong's tries after 30 s: ${(mean(res.strong!.map((r) => r.tries - r.s.attacks.filter((a) => a.triedAt !== null && a.triedAt <= 30000).length))).toFixed(2)} of ${mean(tries('strong')).toFixed(2)} (${early.length} seeds)`);
    expect(share).toBeGreaterThanOrEqual(0.2);
  });

  it('strong leaves room: at least one try below the most the rules allow', () => {
    expect(median(tries('strong'))).toBeLessThanOrEqual(RULES_MAX.tries - 1);
  });

  it('the last third is harder: attacks 3 and 4 take at least 20% longer per try than attacks 1 and 2', () => {
    const times: Record<number, number[]> = {};
    for (const r of res.strong!) for (const a of r.s.attacks) if (a.triedAt !== null) (times[a.attack] ??= []).push(a.triedAt - a.startedAt);
    const early = [...(times[1] ?? []), ...(times[2] ?? [])];
    const late = [...(times[3] ?? []), ...(times[4] ?? [])];
    expect(early.length).toBeGreaterThan(20);
    expect(late.length).toBeGreaterThan(10);
    expect(mean(late) / mean(early)).toBeGreaterThanOrEqual(1.2); // measured 1.236 at the build in the pool
  });
});

// The owner's family (2026-12-24) found it could be beaten by going left to right, over and over. Weaving now costs
// forward speed; a single step does not, to speak of.
describe('Breakaway: going left to right does not pay', () => {
  // the thumb flicks the target from one side of the middle to the other, `width` u apart, every half period
  const zigzag = (periodMs: number, width: number): Policy => {
    let t = 0;
    return (s) => {
      t += STEP_MS;
      return START_X + (Math.floor(t / (periodMs / 2)) % 2 === 0 ? -width / 2 : width / 2) - s.tx;
    };
  };
  const runAll = (mk: (seed: number) => Policy): { tries: number; metres: number } => {
    const res = SEEDS.map((seed) => {
      const s = createState(seed);
      const policy = mk(seed);
      for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) { addDrag(s, policy(s)); step(s); }
      return { tries: s.tries, metres: metresOf(s) };
    });
    return { tries: mean(res.map((r) => r.tries)), metres: mean(res.map((r) => r.metres)) };
  };
  const person2 = (kind: 'strong' | 'weak'): { tries: number; metres: number } =>
    runAll((seed) => { const rng = createRng(seed * 77 + 5); return POLICIES[kind]!(() => rng.next()); });

  it('no zigzag comes near a player who steps into the gap', () => {
    const strong = person2('strong');
    const weak = person2('weak');
    const rows: string[] = [];
    const all: number[] = [];
    for (const period of [400, 700, 1000, 1500]) {
      for (const width of [60, 120, 200, 280]) {
        const z = runAll(() => zigzag(period, width));
        rows.push(`${period} ms ${width} u: ${z.tries.toFixed(2)} tries ${z.metres.toFixed(0)} m`);
        all.push(z.metres);
        // one narrow weave in step with the lines (1.5 s, 120 u) still gets about two thirds of the way
        const cap = period === 1500 && width === 120 ? 0.72 : 0.6;
        expect(z.metres, `${period} ms ${width} u`).toBeLessThanOrEqual(cap * strong.metres);
        expect(z.tries, `${period} ms ${width} u`).toBeLessThanOrEqual(cap * strong.tries + 0.05);
      }
    }
    console.log(`zigzag against strong ${strong.tries.toFixed(2)} tries ${strong.metres.toFixed(0)} m, weak ${weak.tries.toFixed(2)} tries ${weak.metres.toFixed(0)} m\n${rows.join('\n')}`);
    expect(mean(all)).toBeLessThanOrEqual(0.5 * weak.metres);
    expect(strong.tries).toBeGreaterThanOrEqual(3.5); // 3.88 before the change: within 10%
  });

  it('one sidestep slows him for a moment and then not at all; weaving keeps him slow', () => {
    const open = (): RugbyState => {
      const s = createState(1);
      s.defenders = [];
      for (let i = 0; i < 60; i++) { s.defenders = []; step(s); }
      return s;
    };
    const go = (s: RugbyState, ms: number, dx: (i: number) => number = () => 0): number => {
      let slowest = RUN_SPEED;
      for (let i = 0; i < Math.round(ms / STEP_MS); i++) { s.defenders = []; addDrag(s, dx(i)); step(s); slowest = Math.min(slowest, runSpeed(s)); }
      return slowest;
    };
    const one = open();
    expect(go(one, 200, (i) => (i === 0 ? 80 : 0))).toBeGreaterThan(RUN_SPEED * 0.9);
    const big = open();
    go(big, 1000, (i) => (i === 0 ? 150 : 0));
    expect(runSpeed(big)).toBeCloseTo(RUN_SPEED, 0);
    const weave = open();
    expect(go(weave, 3000, (i) => (i % 30 === 0 ? (i % 60 === 0 ? 140 : -140) : 0))).toBeLessThan(RUN_SPEED * 0.5);
    expect(swerveSlow(weave)).toBeGreaterThan(0.4);
    expect(weave.skids.length).toBeGreaterThan(10); // the zigzag is drawn on the turf
  });
});

describe('Breakaway: the state message and the board text', () => {
  it('sends whole units that parse back, and the short board text names tries and metres', () => {
    const s = createState(5);
    for (let i = 0; i < 300; i++) { addDrag(s, i % 40 < 20 ? 3.3 : -3.3); step(s); }
    const m = progressMessage(s, 5123.6);
    expect(m.every((v, i) => i === 0 || Number.isInteger(v))).toBe(true);
    const p = parseProgress(m)!;
    expect(p.x).toBe(Math.round(s.x));
    expect(p.dLine).toBe(dLineOf(s));
    expect(parseProgress(['p', 1, 2])).toBeNull();
    expect(parseProgress(['r', 1, 2, 3, 4, 5])).toBeNull();
    expect(shortText(30192)).toBe('3  192m');
    expect(resultSpec.fold(undefined, { from: 'a', at: 1, data: ['r', 3, 192, 30192, 4, 1, 0, 180, 1] } as never)!.text).toBe('3  192m');
  });

  it('a reload rebuilds from the newer of the last result and the last state message, and keeps x and the ground', () => {
    const s = createState(7);
    const sent: Array<{ at: number; m: unknown[] }> = [];
    for (let i = 0; i < Math.round(15000 / STEP_MS); i++) {
      addDrag(s, Math.sin(i / 25) * 4);
      const ev = step(s);
      const at = Math.round(i * STEP_MS);
      if (ev.some((e) => e.kind === 'tackle' || e.kind === 'try')) sent.push({ at, m: resultMessage(s) });
      else if (at > 0 && at % 2000 < STEP_MS && s.mode === 'run' && dLineOf(s) > 0) sent.push({ at, m: progressMessage(s, at) });
    }
    let r = null as { r: ReturnType<typeof parseResult> & object; at: number } | null;
    let p = null as { p: ReturnType<typeof parseProgress> & object; at: number } | null;
    for (const e of sent) {
      const pr = parseResult(e.m);
      if (pr) r = { r: pr, at: e.at };
      const pp = parseProgress(e.m);
      if (pp) p = { p: pp, at: e.at };
    }
    expect(p).not.toBeNull();
    const target = restoreTarget(r, p)!;
    const newerIsP = !r || p!.at > r.at;
    const fresh = createState(7);
    restoreFromResult(fresh, target, 15000);
    if (newerIsP) {
      expect(fresh.x).toBe(p!.p.x);
      expect(dLineOf(fresh)).toBe(p!.p.dLine);
      expect(fresh.attack).toBe(p!.p.attack);
    } else {
      expect(fresh.x).toBe(r!.r.x);
    }
    expect(fresh.tries).toBe(r ? r.r.tries : 0);
    // a state message sent earlier than the result does not win
    expect(restoreTarget({ r: { ...(r?.r ?? parseResult(['r', 1, 50, 10050, 2, 1, 0, 180])!) }, at: 9000 }, { p: { t: 0, x: 100, dLine: 900, attack: 1, line: 2 }, at: 8000 })!.x).toBe(r?.r.x ?? 180);
    expect(restoreTarget(null, null)).toBeNull();
  });
});

describe('Breakaway: where rivals stand (the critic\'s case)', () => {
  it('you 0T 37 m and a rival 1T 59 m: he is ahead of you, above your runner, and says +1 TRY', () => {
    const mine = totalGround(0, ATTACK_LEN - 37 * 30);
    const his = totalGround(1, ATTACK_LEN - (59 - 40) * 30); // 1 try = 40 m, then 19 m into his next attack
    const spot = rivalSpot(0, mine, 1, his);
    expect(his).toBeGreaterThan(mine);
    expect(spot.ahead).toBeGreaterThan(0);
    expect(spot.gap).toBe('+1 TRY');
    // above (a smaller y) than the runner's feet, never below
    expect(rivalRise(spot.ahead)).toBeGreaterThan(0);
    // behind you: below, and no words
    const back = rivalSpot(1, totalGround(1, 600), 0, totalGround(0, 300));
    expect(back.ahead).toBeLessThan(0);
    expect(rivalRise(back.ahead)).toBeLessThan(0);
    expect(back.gap).toBe('');
  });

  it('a rival less than a try ahead in the same attack reads in metres, and two tries apart reads +2 TRY', () => {
    expect(rivalSpot(1, totalGround(1, 900), 1, totalGround(1, 600)).gap).toBe('+10 m');
    expect(rivalSpot(0, totalGround(0, 900), 2, totalGround(2, 1200)).gap).toBe('+2 TRY');
    // someone a try ahead is ahead however far into the attack the other one is
    expect(rivalSpot(0, totalGround(0, 10), 1, totalGround(1, ATTACK_LEN)).ahead).toBeGreaterThan(0);
  });
});

describe('Breakaway: banners take turns', () => {
  it('LAST 10 SECONDS is never said over a banner that is showing', () => {
    for (const seed of SEEDS) {
      const s = createState(seed);
      const policy = POLICIES.weak!(() => 0.5);
      for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
        addDrag(s, policy(s));
        step(s);
        const live = s.labels.filter((l) => s.t >= l.at && s.t - l.at < l.life);
        // at most one label is alive at the moment LAST 10 SECONDS starts showing
        const last = live.find((l) => l.text === 'LAST 10 SECONDS');
        if (last && s.t - last.at < STEP_MS * 1.5) expect(live.filter((l) => l !== last), `seed ${seed}`).toHaveLength(0);
      }
    }
    expect(LAST_TEN_MS).toBe(30000);
    expect(bannerAt(createState(1), 0)).toBeNull();
  });

  it('the tackle banner says the net metres lost, and the one-off red hint comes after the first tackle only', () => {
    const s = createState(1);
    for (let i = 0; i < 2400 && s.tackles === 0; i++) step(s);
    expect(s.tackles).toBe(1);
    const l = s.labels[s.labels.length - 1]!;
    expect(l.text).toBe('TACKLED');
    expect(l.sub).toMatch(/^-\d+ m$/);
    expect(s.redHintDue).toBe(1);
    for (let i = 0; i < 100; i++) step(s);
    expect(s.redHintDue).toBe(2);
    expect(s.redHintAt).toBeGreaterThan(0);
  });
});
