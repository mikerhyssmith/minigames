// hotpot (Hot Pot): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Adds about its share of what the pot can take, give or take one, 1 to 5 s into each pot.
import { loadLogic } from '../game-logic.mjs';

const { hotpot: H } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const pot = new H.Cauldron(seed, ids);
  const waits = pot.limits.map(() => 1000 + Math.random() * 4000);
  const picks = pot.limits.map((limit) => Math.max(0, Math.min(H.MOST, Math.round(limit / ids.length) + Math.floor(Math.random() * 3) - 1)));
  let asked = -Infinity;
  return {
    receive(items) {
      for (const it of items) pot.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = pot.phaseAt(t);
      if (p.kind === 'pick' && pot.pick(p.pot, me) === null && t - p.start > waits[p.pot] && t - asked > 700) {
        asked = t;
        say(['p', p.pot, picks[p.pot]]);
      } else if (p.kind === 'over') end(pot.score(me), 1);
    },
    finish() {},
    result: () => ({ score: pot.score(me), progress: 1 }),
  };
}
