// baseball: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A stub: it reports nothing until time-up and scores 0.

// What a bot does over a round of durationMs: when it reports, what score, and its progress
// (0..1) on the way. Returns { at, score, progress }.
export function plan(durationMs, { rand, randInt }) {
  return { at: durationMs + randInt(0, 80), score: 0, progress: 0 }; // reports just after time-up
}
