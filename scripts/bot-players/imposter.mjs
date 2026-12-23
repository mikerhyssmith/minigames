// imposter: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot answers after a few seconds, votes for a random suspect 10 to 25 s into the argument, and
// scores itself by the game's own rules over the stream (src/minigames/imposter/logic.ts).
import { loadLogic } from '../game-logic.mjs';

const { imposter: GAME } = await loadLogic();

const ANSWERS = ['Cheese', 'My ex', 'Karaoke', 'Crying', 'A small dog', 'Naps', 'Tax fraud', 'Snacks', 'Gossip', 'Dave from work', 'Being late', 'The bins'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 };
}

export function sender({ seed, ids, me, goAt, end }) {
  let state = GAME.start(GAME.setup(seed, ids.map((id) => ({ id, name: id }))));
  const answerAt = 3000 + Math.random() * 9000;
  const voteAfter = 10_000 + Math.random() * 15_000;
  const suspect = pick(ids.filter((id) => id !== me));
  const { kind } = state.setup;
  const answer = kind === 'who' ? pick(ids) : kind === 'number' ? String(Math.floor(Math.random() * 12)) : pick(ANSWERS);
  let sentAt = -Infinity;
  return {
    receive(items) {
      for (const it of items) state = GAME.apply(state, { from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(elapsed, say) {
      const phase = GAME.phaseAt(state, elapsed);
      if (phase === 'over') return end(GAME.scoreOf(state, me), 1);
      if (elapsed - sentAt < 1500) return; // wait for the echo
      if (phase === 'answer' && elapsed >= answerAt && !state.answers.has(me)) {
        sentAt = elapsed;
        say([GAME.ANSWER_TAG, answer], false);
      } else if ((phase === 'discuss' || phase === 'lastCall') && elapsed >= state.answerEnd + voteAfter && !state.votes.has(me)) {
        sentAt = elapsed;
        say([GAME.VOTE_TAG, suspect], false);
      }
    },
    finish() {},
    result: () => ({ score: GAME.scoreOf(state, me), progress: 1 }),
  };
}
