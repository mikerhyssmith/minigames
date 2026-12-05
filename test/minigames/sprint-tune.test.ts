import { it } from 'vitest';
import { createRng } from '../../src/shared/rng';
import * as L from '../../src/minigames/sprint/logic';

// plays race k: presses per script; returns race time
function race(seed: number, k: number, pl: (s: L.SprintState, rng: ReturnType<typeof createRng>) => number | null, rng: ReturnType<typeof createRng>): number {
  const s = L.createState(seed);
  s.k = k; s.race = { ...s.race, k };
  // jump clock to window start
  s.clock = s.sched[k]!.set - 1; s.t = s.clock;
  const sch = s.sched[k]!;
  // start
  const r0 = pl(s, rng);
  void r0;
  for (let i = 0; i < 3000 && s.race.mode !== 'done'; i++) {
    L.step(s);
  }
  return s.race.timeMs!;
}
it('tune', () => {
  const out: string[] = [];
  for (const [name, off, rt, k] of [['perfect', 0, 0, 1], ['perfect180', 0, 180, 1], ['good40', 40, 180, 1], ['good-40', -40, 180, 1]] as const) {
    const s = L.createState(3); s.k = k; s.race = { ...s.race, k };
    const sch = s.sched[k]!;
    s.clock = sch.set; s.t = sch.set;
    L.press(s, sch.gun + rt);
    for (let i = 0; i < 2000 && s.race.mode !== 'done'; i++) {
      if (s.race.mode === 'run' && s.race.due !== null) L.press(s, s.race.due + off);
      else break;
    }
    L.step(s);
    out.push(`${name}: ${s.race.timeMs}`);
  }
  console.log(out.join('\n'));
});
