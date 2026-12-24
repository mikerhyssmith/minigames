// spud (Spud Bash): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Swipes two to five times a second, each through a patch of skin that is still on.
import { loadLogic } from '../game-logic.mjs';

const { spud: S } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const spud = new S.Spud(seed);
  const gap = 200 + Math.random() * 300;
  let next = 600;
  let told = 0;
  const swipe = () => {
    const left = [];
    for (let i = 0; i < spud.bare.length; i++) if (spud.potato.skin[i] && !spud.bare[i]) left.push(i);
    const x = S.cellX(left[Math.floor(Math.random() * left.length)]) + Math.random() * 30 - 15;
    spud.cut(x + Math.random() * 30 - 15, S.CY - 80, x, S.CY + 80);
  };
  const tell = (say, keep) => {
    told = spud.done;
    say(['s', spud.done, spud.percent()], !keep);
  };
  return {
    receive() {},
    tick(elapsed, say) {
      for (; elapsed >= next; next += gap) swipe();
      tell(say, spud.done !== told);
    },
    finish: (say) => tell(say, true),
    result: () => ({ score: spud.score(), progress: 1 }),
  };
}
