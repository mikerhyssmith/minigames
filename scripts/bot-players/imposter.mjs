// imposter: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot gives a clue after a few seconds (a vague one that fits most cards), votes for a random suspect
// 10 to 25 s into the argument, guesses a random word if it is caught as the imposter, and scores itself
// by the game's own rules over the stream (src/minigames/imposter/logic.ts).
import { loadLogic } from '../game-logic.mjs';

const { imposter: GAME } = await loadLogic();

const CLUES = ['Tasty', 'Big', 'Small', 'Yellow', 'Morning', 'Fun', 'Cold', 'Warm', 'Soft', 'Round', 'Loud', 'Quick', 'Messy', 'Old', 'Noisy', 'Green', 'Heavy', 'Shiny', 'Outside', 'Weekend'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 };
}

export function sender({ seed, ids, me, goAt, end }) {
  let state = GAME.start(GAME.setup(seed, ids.map((id) => ({ id }))));
  const { card } = state.setup;
  const clueAt = 3000 + Math.random() * 9000;
  const voteAfter = 10_000 + Math.random() * 15_000;
  const guessAfter = 3000 + Math.random() * 7000;
  const suspect = pick(ids.filter((id) => id !== me));
  const clue = pick(CLUES.filter((c) => !GAME.clueProblem(c, card)));
  const guess = pick(card.words);
  let sentAt = -Infinity;
  return {
    receive(items) {
      for (const it of items) state = GAME.apply(state, { from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(elapsed, say) {
      const phase = GAME.phaseAt(state, elapsed);
      if (phase === 'over') return end(GAME.scoreOf(state, me), 1);
      if (elapsed - sentAt < 1500) return; // wait for the echo
      let msg = null;
      if (phase === 'clue' && elapsed >= clueAt && !state.clues.has(me)) msg = [GAME.CLUE_TAG, clue];
      else if ((phase === 'discuss' || phase === 'lastCall') && elapsed >= state.clueEnd + voteAfter && !state.votes.has(me)) msg = [GAME.VOTE_TAG, suspect];
      else if (phase === 'steal' && me === state.setup.imposter && !state.guess && elapsed >= GAME.stealStart(state) + guessAfter) msg = [GAME.GUESS_TAG, guess];
      if (!msg) return;
      sentAt = elapsed;
      say(msg, false);
    },
    finish() {},
    result: () => ({ score: GAME.scoreOf(state, me), progress: 1 }),
  };
}
