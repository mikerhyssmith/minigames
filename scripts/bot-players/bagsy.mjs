// bagsy (Bagsy): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the game's own logic.ts over the relayed stream and answers in its own time, sometimes well.
import { loadLogic } from '../game-logic.mjs';

const { bagsy: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const show = new N.Show(seed, ids);
  let turn = { q: -1 };
  let sentAt = -Infinity;
  return {
    receive(items) {
      for (const it of items) show.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = show.phaseAt(t);
      if (p.kind === 'over') return end(show.score(me), 1);
      if (p.kind !== 'ask' || show.isIn(p.q, me)) return;
      if (turn.q !== p.q) {
        turn = { q: p.q, at: 1200 + Math.random() * 6000, data: null };
      }
      if (t - p.start >= turn.at && t - sentAt > 700) {
        sentAt = t;
        // One of the better ones still free, as it looks to this bot.
        const free = show.questions[p.q].options.map((o, i) => ({ i, o: o.rank + Math.random() * 5 })).filter(({ i }) => !show.ownersOf(p.q).has(i));
        free.sort((a, b) => a.o - b.o);
        if (free[0]) say(['b', p.q, free[0].i]);
      }
    },
    finish() {},
    result: () => ({ score: show.score(me), progress: 1 }),
  };
}
