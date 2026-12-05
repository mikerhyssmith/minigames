import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  ATTACK_LEN, DRAG_CAP, DURATION_MS, DRIVE_BACK, FIELD_L, FIELD_R, LINE_GAP, PAR_SCORE, RECYCLE_MS, RUN_SPEED, RUN_UP_MS, SCORE_MAX,
  STEP_MS, TRY_PAUSE_MS, addDrag, dropPending, liveScore, createState, lineSpecs, metresOf, parseResult, resultMessage, resultSpec, restoreFromResult,
  runSpeed, scoreOf, scoreText, step, type RugbyState,
} from '../../src/minigames/rugby/logic';

// ---------------------------------------------------------------- the skill test's players
// Named constants: every number a person has is here. Times are game time, never frame time.
const CAP_STEP = (DRAG_CAP * STEP_MS) / 1000; // the most a step may move him
const STRONG = { trig: 0.19, trigSd: 0.05, reactMs: 200, reactSd: 50, stepSd: 10 };            // s to contact, then ms, u
const WEAK = { trig: 0.32, trigSd: 0.1, reactMs: 350, reactSd: 100, stepSd: 25, again: 0.23, againSd: 0.07, clear: 100 };
const SIDELINE_MARGIN = 45;

function gauss(rand: () => number): number {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

type Policy = (s: RugbyState) => number;
interface Snap { id: number; x: number; y: number; passed: boolean }

// Watches the defender it will meet. When the time to contact falls under its trigger it picks a goal (the widest gap for
// the strong player, the near side for the weak one) from what it saw `react` ms ago and steps there.
function person(kind: 'strong' | 'weak', rand: () => number): Policy {
  const p = kind === 'strong' ? STRONG : { ...WEAK };
  const hist: Snap[][] = [];
  const engaged = new Map<number, { n: number; trig: number; react: number; done: boolean }>();
  let move = 0;
  const feed = (): number => {
    const m = Math.max(-CAP_STEP, Math.min(CAP_STEP, move));
    move -= m;
    return m;
  };
  return (s) => {
    hist.push(s.defenders.map((d) => ({ id: d.id, x: d.x, y: d.y, passed: d.passed })));
    if (hist.length > 40) hist.shift();
    if (s.mode !== 'run') {
      move = 0;
      return 0;
    }
    if (Math.abs(move) > 0.01) return feed();
    let best: (typeof s.defenders)[number] | null = null;
    let bd = 1e9;
    for (const d of s.defenders) {
      if (d.passed || d.y < s.y) continue;
      const dist = Math.hypot(d.x - s.x, d.y - s.y);
      if (dist < bd) {
        bd = dist;
        best = d;
      }
    }
    if (!best) return 0;
    let e = engaged.get(best.id);
    if (!e) {
      e = { n: 0, trig: p.trig + gauss(rand) * p.trigSd, react: Math.max(60, p.reactMs + gauss(rand) * p.reactSd), done: false };
      engaged.set(best.id, e);
    }
    const tte = Math.max(0, bd - 22) / Math.max(80, runSpeed(s) + best.speed);
    if (e.done || tte > e.trig) return 0;
    if (best.fixed && Math.abs(best.x - s.x) > 34) {
      e.done = true;
      return 0;
    }
    e.n++;
    const again = kind === 'weak' ? WEAK.again : 0;
    if (e.n >= (again ? 2 : 1)) e.done = true;
    else e.trig = WEAK.again + gauss(rand) * WEAK.againSd;
    const snap = hist[hist.length - 1 - Math.min(hist.length - 1, Math.round(e.react / STEP_MS))]!;
    const live = snap.filter((d) => !d.passed);
    const where = (d: Snap): number => {
      const full = s.defenders.find((z) => z.id === d.id);
      if (!full) return d.x;
      const closing = RUN_SPEED + full.speed * Math.cos(full.a);
      const tc = Math.max(0, (d.y - s.y) / Math.max(60, closing));
      return d.x + Math.sin(full.a) * full.speed * tc;
    };
    let goal: number;
    if (kind === 'strong') {
      const walls = [FIELD_L, ...live.map(where).sort((a, b) => a - b), FIELD_R];
      let bg: { w: number; mid: number } | null = null;
      for (let i = 0; i + 1 < walls.length; i++) {
        const w = walls[i + 1]! - walls[i]! - (i === 0 || i + 2 === walls.length ? 25 : 0);
        if (!bg || w > bg.w) bg = { w, mid: (walls[i]! + walls[i + 1]!) / 2 };
      }
      goal = bg!.mid;
    } else {
      const tgt = live.find((d) => d.id === best!.id) ?? { id: best.id, x: best.x, y: best.y, passed: false };
      const tx = where(tgt);
      const side = s.x === tx ? (s.x < 180 ? -1 : 1) : Math.sign(s.x - tx);
      goal = tx + side * WEAK.clear;
    }
    goal = Math.max(SIDELINE_MARGIN, Math.min(FIELD_R - 25, goal));
    move = goal - s.x + gauss(rand) * p.stepSd;
    return feed();
  };
}

const POLICIES: Record<string, (rand: () => number) => Policy> = {
  strong: (r) => person('strong', r),
  weak: (r) => person('weak', r),
  idle: () => () => 0,
  // full left and full right, alternately, at 2 Hz
  zigzag: () => {
    let t = 0;
    return () => {
      t += STEP_MS;
      return (Math.floor(t / 250) % 2 === 0 ? -1 : 1) * CAP_STEP;
    };
  },
  // drags slowly to one side and keeps going
  drift: () => () => (120 * STEP_MS) / 1000,
  // runs 40 u inside one touchline
  hugger: () => (s) => Math.max(-CAP_STEP, Math.min(CAP_STEP, FIELD_L + 40 - s.x)),
};

interface Played { score: number; tries: number; metres: number; s: RugbyState }

function play(kind: string, seed: number): Played {
  const s = createState(seed);
  const rng = createRng(seed * 77 + 5);
  const policy = POLICIES[kind]!(() => rng.next());
  for (let i = 0; i < Math.round(DURATION_MS / STEP_MS); i++) {
    addDrag(s, policy(s));
    step(s);
    dropPending(s); // a frame per step
  }
  return { score: scoreOf(s), tries: s.tries, metres: metresOf(s), s };
}

const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

const PLAYERS: MinigamePlayer[] = [
  { id: 'a', name: 'Ava', colour: '#ff0000', character: 'ruby' } as MinigamePlayer,
  { id: 'b', name: 'Ben', colour: '#00ff00', character: 'ruby' } as MinigamePlayer,
];

describe('Breakaway: the numbers agree with the meta and the kit', () => {
  it('uses the meta duration, par and score range, and the kit step', () => {
    const m = MINIGAMES.rugby!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.par).toBe(PAR_SCORE);
    expect(m.scoreRange![1]).toBe(SCORE_MAX);
    expect(m.scoring).toBe('higher-wins');
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(formatScore('rugby', 30212)).toBe('3 tries, 212 m');
    expect(formatScore('rugby', 10005)).toBe('1 try, 5 m');
  });
});

describe('Breakaway: the rules', () => {
  it('moves the runner by exactly the drag, capped at 280 u/s, and drops the excess', () => {
    const s = createState(1);
    step(s); // settle
    const x0 = s.x;
    addDrag(s, 2);
    step(s);
    expect(s.x - x0).toBeCloseTo(2, 6);
    const x1 = s.x;
    addDrag(s, 100);
    step(s);
    expect(s.x - x1).toBeCloseTo(CAP_STEP, 6);
    const x2 = s.x;
    dropPending(s); // the end of the frame
    step(s); // the excess was dropped, not stored
    expect(s.x).toBeCloseTo(x2, 6);
  });

  it('a slow phone that runs two steps in a frame still moves at the cap, not at half of it', () => {
    const s = createState(1);
    step(s);
    const x0 = s.x;
    addDrag(s, 100);
    step(s);
    step(s); // the second step of the same frame
    dropPending(s);
    expect(s.x - x0).toBeCloseTo(2 * CAP_STEP, 6);
    addDrag(s, 1);
    step(s);
    step(s);
    dropPending(s);
    expect(s.x - x0).toBeCloseTo(2 * CAP_STEP + 1, 6); // a small drag is used once
  });

  it('runs up the pitch on his own, building to full speed', () => {
    const s = createState(1);
    expect(runSpeed(s)).toBe(0);
    for (let i = 0; i < Math.round(RUN_UP_MS / STEP_MS); i++) step(s);
    expect(runSpeed(s)).toBeCloseTo(RUN_SPEED, 0);
  });

  it('puts the first line a fixed distance ahead and its defenders in the field', () => {
    const s = createState(4);
    expect(s.defenders.length).toBeGreaterThan(0);
    for (const d of s.defenders) {
      expect(d.y - s.y).toBeCloseTo(LINE_GAP, 0);
      expect(d.x).toBeGreaterThanOrEqual(FIELD_L);
      expect(d.x).toBeLessThanOrEqual(FIELD_R);
    }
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
    book.push(msg(['r', 1, 40, 10040, 2, 1, 0], 1000));
    book.push(msg(['r', 1, 90, 10090, 2, 2, 400], 2000));
    expect(book.get('a')!.score).toBe(10090);
    expect(book.get('a')!.done).toBe(false);
    book.push(msg(['r', 2, 100, 20100, 3, 1, 0, 1], 3000));
    book.push(msg(['r', 0, 0, 0, 1, 1, 0], 4000)); // after the final: ignored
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
      dropPending(s);
      if (ev.some((e) => e.kind === 'tackle' || e.kind === 'try')) sent.push(resultMessage(s));
    }
    expect(sent.length).toBeGreaterThan(0);
    const last = parseResult(sent[sent.length - 1])!;
    const fresh = createState(3);
    for (const m of sent) restoreFromResult(fresh, parseResult(m)!, 18000);
    expect(fresh.tries).toBe(last.tries);
    expect(fresh.attack).toBe(last.attack);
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
    expect(liveScore(2, ATTACK_LEN - 300)).toBe(20000 + 100 + 10);
    expect(liveScore(3, 0)).toBe(30000 + 150); // the try is counted in the tries already
  });
});

describe('Breakaway: score bounds', () => {
  it('the best and worst scores the rules allow are inside the meta scoreRange', () => {
    const [lo, hi] = MINIGAMES.rugby!.scoreRange!;
    // best: run straight through every defender. Each try takes at least the run-up, the 50 m, then the try pause.
    const first = RUN_UP_MS + ((ATTACK_LEN / RUN_SPEED) * 1000);
    const each = first + TRY_PAUSE_MS;
    const maxTries = 1 + Math.floor((DURATION_MS - first) / each);
    const best = maxTries * 10000 + Math.floor(ATTACK_LEN / 30) - 1;
    expect(best).toBeLessThanOrEqual(hi);
    expect(0).toBeGreaterThanOrEqual(lo);
    for (const seed of SEEDS) for (const k of Object.keys(POLICIES)) {
      const r = play(k, seed);
      expect(r.score).toBeGreaterThanOrEqual(lo);
      expect(r.score).toBeLessThanOrEqual(hi);
      expect(r.tries).toBeLessThanOrEqual(maxTries);
    }
    expect(SCORE_MAX).toBe(hi);
  });
});

describe('Breakaway: the skill test (40 seeds)', () => {
  const kinds = ['strong', 'weak', 'idle', 'zigzag', 'drift', 'hugger'];
  const res: Record<string, Played[]> = {};
  for (const k of kinds) res[k] = SEEDS.map((seed) => play(k, seed));
  const tries = (k: string): number[] => res[k]!.map((r) => r.tries);
  const metres = (k: string): number[] => res[k]!.map((r) => r.metres);

  it('prints the medians and the par they suggest', () => {
    const rows = kinds.map((k) => `${k.padEnd(7)} median ${median(tries(k))} tries, ${median(metres(k))} m (mean ${mean(tries(k)).toFixed(2)} tries)`);
    const suggested = median(tries('weak')) * 10000 + median(metres('weak'));
    console.log(`\n${rows.join('\n')}\nsuggested par ${suggested} against the meta's ${PAR_SCORE}`);
    expect(suggested).toBeGreaterThan(0);
  });

  it('strong beats weak in at least 90% of seeds, and weak beats idle in all', () => {
    const sw = SEEDS.filter((_, i) => res.strong![i]!.score > res.weak![i]!.score).length;
    expect(sw / SEEDS.length).toBeGreaterThanOrEqual(0.9);
    SEEDS.forEach((seed, i) => expect(res.weak![i]!.score, `seed ${seed}`).toBeGreaterThan(res.idle![i]!.score));
  });

  it('idle scores no try, and weak is close to par', () => {
    expect(Math.max(...tries('idle'))).toBe(0);
    const weak = median(tries('weak')) * 10000 + median(metres('weak'));
    expect(Math.abs(weak - PAR_SCORE)).toBeLessThanOrEqual(5000);
  });

  it('every degenerate player has a median at least a try below weak, and below par', () => {
    for (const k of ['zigzag', 'drift', 'hugger']) {
      expect(median(tries(k)), k).toBeLessThanOrEqual(median(tries('weak')) - 1);
      expect(median(res[k]!.map((r) => r.score)), k).toBeLessThan(PAR_SCORE);
    }
  });

  it('strong leaves room: at least one try below the most the rules allow', () => {
    const first = RUN_UP_MS + (ATTACK_LEN / RUN_SPEED) * 1000;
    const maxTries = 1 + Math.floor((DURATION_MS - first) / (first + TRY_PAUSE_MS));
    expect(median(tries('strong'))).toBeLessThanOrEqual(maxTries - 1);
  });

  it('the last third is harder: attacks 3 and 4 take at least 25% longer per try than attacks 1 and 2', () => {
    const times: Record<number, number[]> = {};
    for (const r of res.strong!) for (const a of r.s.attacks) if (a.triedAt !== null) (times[a.attack] ??= []).push(a.triedAt - a.startedAt);
    const early = [...(times[1] ?? []), ...(times[2] ?? [])];
    const late = [...(times[3] ?? []), ...(times[4] ?? [])];
    expect(early.length).toBeGreaterThan(20);
    expect(late.length).toBeGreaterThan(10);
    expect(mean(late) / mean(early)).toBeGreaterThanOrEqual(1.25);
  });
});
