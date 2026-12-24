// halves (Fair Shares): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Cuts each food 1 to 5 s in, near enough half: some bots' hands are steadier than others'.
import { loadLogic } from '../game-logic.mjs';

const { halves: H } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const board = new H.Board(seed, ids);
  const shake = 1 + Math.random() * 4; // cells
  const waits = board.foods.map(() => 1000 + Math.random() * 4000);
  const mine = board.foods.map((food) => {
    const angle = Math.random() * Math.PI;
    return H.tidy(H.lineAt(angle, H.halfway(food, angle)).map((v) => v + (Math.random() - 0.5) * 2 * shake));
  });
  let asked = -Infinity;
  return {
    receive(items) {
      for (const it of items) board.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = board.phaseAt(t);
      if (p.kind === 'cut' && !board.cut(p.food, me) && t - p.start > waits[p.food] && t - asked > 700) {
        asked = t;
        say(['h', p.food, ...mine[p.food]]);
      } else if (p.kind === 'over') end(board.score(me), 1);
    },
    finish() {},
    result: () => ({ score: board.score(me), progress: 1 }),
  };
}
