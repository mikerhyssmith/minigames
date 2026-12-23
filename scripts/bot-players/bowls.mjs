// bowls (Feeding Time): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Picks a bowl 1 to 5 s into each meal; the bigger the bowl, the likelier.
import { loadLogic } from '../game-logic.mjs';

const { bowls: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const kennel = new N.Kennel(seed, ids);
  const waits = kennel.meals.map(() => 1000 + Math.random() * 4000);
  const picks = kennel.meals.map((values) => {
    let r = Math.random() * values.reduce((a, b) => a + b, 0);
    return Math.max(0, values.findIndex((v) => (r -= v) < 0));
  });
  let asked = -Infinity;
  return {
    receive(items) {
      for (const it of items) kennel.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = kennel.phaseAt(t);
      if (p.kind === 'pick' && kennel.pick(p.meal, me) === null && t - p.start > waits[p.meal] && t - asked > 700) {
        asked = t;
        say(['p', p.meal, picks[p.meal]]);
      } else if (p.kind === 'over') end(kennel.score(me), 1);
    },
    finish() {},
    result: () => ({ score: kennel.score(me), progress: 1 }),
  };
}
