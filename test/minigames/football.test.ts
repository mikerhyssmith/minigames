import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/shared/rng';
import {
  BEND_FROM, FIXED_SHOTS, GOAL, KEEPER, SHOTS, buildRound, crossAt, createState, kickAt, press, runStart, step, finishAt,
  type FootballState, type ShotPlan,
} from '../../src/minigames/football/logic';

type Player = (s: FootballState, k: number, plan: ShotPlan, rng: ReturnType<typeof createRng>) => { x: number; y: number; t: number } | null;
const gauss = (r: ReturnType<typeof createRng>): number => (r.next() + r.next() + r.next() + r.next() - 2) * 1.7320508;

// error sd: per axis, sd = rmsMiss / sqrt(2)
const aimed = (sd: number, dt: number, dtSd: number, reads = false): Player => (_s, k, p, rng) => {
  const fast = p.flight < 560;
  let t = kickAt(k) + dt + gauss(rng) * dtSd;
  let ax = p.x;
  if (reads && fast) {
    t = kickAt(k) + 80 + gauss(rng) * 30;
    if (p.hint !== (p.x < KEEPER.x ? -1 : 1)) ax = 360 - p.x; // the run-up lied: committed to the wrong side
  }
  const e = sd;
  return { x: ax + gauss(rng) * e, y: p.y + gauss(rng) * e, t };
};
const strong = aimed(12, 180, 40, true);
const weak = aimed(30, 250, 80);
const idle: Player = () => null;
const corner: Player = (_s, k) => ({ x: 70, y: 300, t: kickAt(k) });
const guesser: Player = (_s, k, _p, rng) => ({ x: GOAL.l + rng.next() * 240, y: GOAL.top + rng.next() * 100, t: runStart(k) + 200 });

function play(seed: number, who: Player, salt: number): FootballState {
  const s = createState(seed);
  const rng = createRng(seed * 7919 + salt);
  for (let k = 0; k < SHOTS; k++) {
    const a = who(s, k, s.plans[k]!, rng);
    if (a) press(s, a, a.t);
  }
  for (let i = 0; i < 3000 && !s.finished; i++) step(s);
  return s;
}
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('skill', () => {
  it('prints', () => {
    for (const [n, p] of Object.entries({ strong, weak, idle, corner, guesser })) {
      const saves = SEEDS.map((sd) => play(sd, p, 1).saves);
      const last4 = SEEDS.map((sd) => play(sd, p, 1).results.slice(8).filter((r) => r?.saved).length);
      console.log(n, 'median', median(saves), 'mean', (saves.reduce((a, b) => a + b, 0) / 40).toFixed(2), 'last4', median(last4), 'min', Math.min(...saves), 'max', Math.max(...saves));
    }
    const w = SEEDS.filter((sd) => play(sd, weak, 1).total <= play(sd, idle, 1).total).length;
    const st = SEEDS.filter((sd) => play(sd, strong, 1).total <= play(sd, weak, 1).total).length;
    console.log('weak<=idle seeds', w, 'strong<=weak', st);
    void BEND_FROM; void FIXED_SHOTS; void buildRound; void crossAt; void finishAt; expect(1).toBe(1);
  });
});
