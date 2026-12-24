// tray (Full Tray): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A pair of hands a quarter to half a second behind the pile.
import { loadLogic } from '../game-logic.mjs';

const { tray: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const tray = new N.Tray(seed);
  const hands = new N.Hands(tray, 240 + Math.random() * 180, 110 + Math.random() * 90, 120, Math.random);
  let told = tray.plates;
  let sent = 0;
  const tell = (say) => {
    told = tray.plates;
    say(['n', tray.plates, tray.lost]);
  };
  return {
    receive() {},
    tick(elapsed, say) {
      while (tray.t + N.STEP_MS <= Math.min(elapsed, N.DURATION_MS)) {
        hands.step();
        if (tray.step() || tray.plates >= told + 5) tell(say);
      }
      if (elapsed - sent >= 125) {
        sent = elapsed;
        say(['t', Math.round(tray.x), Math.round(tray.lean * 100), tray.plates], true);
      }
    },
    finish: tell,
    result: () => ({ score: tray.plates, progress: 1 }),
  };
}
