// goodboy (Good Boy): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Swipes the right way most of the time, 0.35 to 0.8 s after each cue, and falls for some cucumbers.
import { loadLogic } from '../game-logic.mjs';

const { goodboy: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs, score: 0, progress: 1 };
}

export function sender({ seed }) {
  const pupil = new N.Pupil(N.makeCues(seed));
  const skill = 0.75 + Math.random() * 0.22;
  const swipes = pupil.cues.map((cue) => {
    const right = Math.random() < skill;
    return { cue, at: cue.at + 350 + Math.random() * 450, act: cue.treat ? (right ? cue.act : N.ACTS[Math.floor(Math.random() * 3)]) : right ? null : cue.act };
  });
  let next = 0;
  return {
    receive() {},
    tick(elapsed, say) {
      for (; next < swipes.length && elapsed >= swipes[next].at; next++) {
        const s = swipes[next];
        if (s.act && pupil.swipe(s.act, s.at)) say(['r', s.cue.index, N.ACTS.indexOf(s.act), pupil.total]);
      }
    },
    finish: (say) => say(['r', -1, -1, pupil.total]),
    result: () => ({ score: pupil.total, progress: 1 }),
  };
}
