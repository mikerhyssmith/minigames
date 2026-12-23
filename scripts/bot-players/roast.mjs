// roast (Sunday Roast): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the game's own rules. It lets go a while after the whistling stops: usually in time.
import { loadLogic } from '../game-logic.mjs';

const { roast: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed, end }) {
  const thief = new N.Thief(N.makeShift(seed));
  const slow = 280 + Math.random() * 350; // to let go
  const wait = 100 + Math.random() * 500; // to set off again
  let t = 0;
  let told = false;
  return {
    receive() {},
    tick(elapsed, say) {
      while (t + 16 <= Math.min(elapsed, N.DURATION_MS)) {
        t += 16;
        const b = N.cookAt(thief.shift, t);
        thief.step(16, t, b.kind === 'work' ? t - b.from > wait : b.kind === 'tell' ? t - b.from < slow : t - b.from < slow - (b.from - (thief.shift[thief.shift.indexOf(b) - 1]?.from ?? 0)));
      }
      say(['g', Math.floor(thief.p), 0, N.MODES.indexOf(thief.mode)], true);
      if (thief.doneAt !== null && !told) say(['r', thief.score]);
      told = thief.doneAt !== null;
      if (told && t > thief.doneAt + N.FEAST_MS) end(thief.score, 1);
    },
    finish: (say) => say(['r', thief.score]),
    result: () => ({ score: thief.score, progress: 1 }),
  };
}
