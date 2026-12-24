// chop (Chop Chop): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Chops at each line with a person's error, and misses the odd one.
import { loadLogic } from '../game-logic.mjs';

const { chop: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const menu = N.makeMenu(seed);
  const board = new N.Board(menu.lines);
  const sloppy = 30 + Math.random() * 80;
  const taps = menu.lines
    .filter(() => Math.random() > 0.05)
    .map((at) => Math.round(at + (Math.random() + Math.random() - 1) * sloppy * 2))
    .sort((a, b) => a - b);
  let next = 0;
  return {
    receive() {},
    tick(elapsed, say) {
      for (; next < taps.length && elapsed >= taps[next]; next++) {
        board.chop(taps[next]);
        say(['c', taps[next]]);
      }
    },
    finish: (say) => say(['s', board.score()]),
    result: () => ({ score: board.score(), progress: 1 }),
  };
}
