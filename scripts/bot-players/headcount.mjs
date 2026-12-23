// headcount (Head Count): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Clicks as each one it notices comes into sight; a tired bot misses some and counts a lookalike now and then.
import { loadLogic } from '../game-logic.mjs';

const { headcount: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const tally = new N.Tally(seed, ids);
  const slip = Math.random() * 0.12;
  const clicks = tally.herds.map((h) =>
    h.runners.filter((r) => (r.kind === h.target ? Math.random() > slip : N.ALIKE[h.target].includes(r.kind) && Math.random() < slip)).map((r) => r.at + 700 + Math.random() * 1500).sort((a, b) => a - b));
  const said = tally.herds.map(() => 0);
  return {
    receive(items) {
      for (const it of items) tally.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = N.phaseAt(t);
      if (t >= 0 && (p.kind === 'run' || p.kind === 'last')) {
        const from = p.kind === 'run' ? p.start : p.start - N.HERDS[p.herd].run;
        const n = clicks[p.herd].filter((at) => t - from >= at).length;
        if (n > said[p.herd]) say(['n', p.herd, (said[p.herd] = n)]);
      } else if (p.kind === 'over') end(tally.score(me), 1);
    },
    finish() {},
    result: () => ({ score: tally.score(me), progress: 1 }),
  };
}
