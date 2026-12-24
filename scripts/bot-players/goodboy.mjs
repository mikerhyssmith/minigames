// goodboy (Good Boy): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Swipes towards most treats 0.3 to 0.75 s after they appear, and bites some cucumbers.
import { loadLogic } from '../game-logic.mjs';

const { goodboy: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const pupil = new N.Pupil(N.makeThrows(seed));
  const skill = 0.75 + Math.random() * 0.22;
  const swipes = pupil.throws
    .map((th) => {
      const right = Math.random() < skill;
      const at = th.at + 300 + Math.random() * 450;
      return { at, dir: th.treat ? (right ? th.dir : N.DIRS[Math.floor(Math.random() * 3)]) : right ? null : th.dir };
    })
    .filter((s) => s.dir)
    .sort((a, b) => a.at - b.at);
  let next = 0;
  return {
    receive() {},
    tick(elapsed, say) {
      const held = (t) => { for (const r of pupil.tick(t)) say(['r', r.th.index, -1, pupil.total]); };
      for (; next < swipes.length && elapsed >= swipes[next].at; next++) {
        const s = swipes[next];
        held(s.at);
        const r = pupil.swipe(s.dir, s.at);
        if (r) say(['r', r.th.index, N.DIRS.indexOf(s.dir), pupil.total]);
      }
      held(elapsed);
    },
    finish: (say) => say(['r', -1, -1, pupil.total]),
    result: () => ({ score: pupil.total, progress: 1 }),
  };
}
