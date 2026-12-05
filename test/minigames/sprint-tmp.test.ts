import { it } from 'vitest';
import { createRng } from '../../src/shared/rng';
import { STEP_MS, createState, press, step, type SprintState } from '../../src/minigames/sprint/logic';
type Policy = (s: SprintState, rng: ReturnType<typeof createRng>) => number | null;
function play(seed: number, policy: Policy): SprintState {
  const s = createState(seed); const rng = createRng(seed + 99);
  let key = ''; let target: number | null = null;
  const n = Math.round(43000 / STEP_MS);
  for (let i = 0; i < n; i++) {
    const k = `${s.k}/${s.race.mode}/${s.race.due}/${s.race.falseStart}`;
    if (k !== key) { key = k; target = policy(s, rng); }
    const t1 = ((s.steps + 1) * 1000) / 60;
    for (let g = 0; target !== null && target <= t1 && g < 40; g++) {
      press(s, Math.max(target, s.clock));
      key = `${s.k}/${s.race.mode}/${s.race.due}/${s.race.falseStart}`; target = policy(s, rng);
    }
    step(s);
  }
  return s;
}
const nc = (p: number, fs: number, sc2 = 60): Policy => (s, rng) => {
  const r = s.race; const sc = s.sched[s.k]!;
  if (r.mode === 'wait') { if (r.falseStart) return null; if (rng.next() < fs) return sc.gun - 20 - rng.next() * 180; return sc.gun + 250 + rng.next() * 150; }
  if (r.mode === 'run' && r.due !== null) return rng.next() < p ? r.due + (rng.next() * 2 - 1) * sc2 : null;
  return null;
};
const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
import { createRng as cr } from '../../src/shared/rng';
const strong: Policy = (s, rng) => { const r = s.race; const sc = s.sched[s.k]!; if (r.mode === 'wait') return r.falseStart ? null : sc.gun + 180; if (r.mode === 'run' && r.due !== null) return r.due + (rng.next() * 2 - 1) * 35; return null; };
void cr;
it('t', () => {
  const out: string[] = [];
  for (const [p, fs, sc2] of [[0.75, 1/3, 60], [0.6, 1/3, 60], [0.9, 1/3, 60]] as const)
    out.push(`p${p} fs${fs.toFixed(2)} sc${sc2}: ${med(Array.from({ length: 40 }, (_, i) => play(i + 1, nc(p, fs, sc2)).total))}`);
  out.push(`strong ${med(Array.from({ length: 40 }, (_, i) => play(i + 1, strong).total))}`);
  console.log(out.join('\n'));
});
