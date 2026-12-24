// orderup (Order Up): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Looks at the order for a while, then taps it out, now and then wrongly.
import { loadLogic } from '../game-logic.mjs';

const { orderup: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const cook = new N.Cook(N.makeOrders(seed));
  const speed = 0.8 + Math.random() * 0.8;
  const slips = 0.03 + Math.random() * 0.1;
  const look = () => (400 + 250 * (cook.order.length - cook.layers)) * speed;
  let next = look();
  return {
    receive() {},
    tick(elapsed, say) {
      if (elapsed < next || elapsed >= N.DURATION_MS) return;
      const right = cook.order[cook.layers];
      const kind = Math.random() < slips ? N.KINDS.filter((k) => k !== right)[Math.floor(Math.random() * 7)] : right;
      const out = cook.tap(kind, elapsed);
      if (out === 'wrong') say(['x', N.KINDS.indexOf(kind)]);
      else if (out) say(['b', cook.served, cook.layers]);
      next = elapsed + 450 * speed + (out === 'wrong' ? N.BLOCK_MS + look() : out === 'served' ? look() : 0);
    },
    finish: (say) => say(['b', cook.served, cook.layers]),
    result: () => ({ score: cook.score, progress: 1 }),
  };
}
