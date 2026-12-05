// rugby: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// A stub: it scores 0 for everyone and the generic sports checks are skipped. The game's builder
// replaces `play` (and drops `stub`) so the checks run: see README, "End-to-end test".

// The same shape as an entry of GAMES in scripts/e2e.mjs, plus `sports` (the debug object on the
// phone and the stage's object: rivals(), standings(), status()) and optionally `stub`.
export const game = {
  ms: 40000,
  dir: 'higher',
  mid: 8000,
  order: [['good', 'poor', 'idle']],
  sports: { debug: '__rugby', stage: '__rugbyStage' },
  stub: true,
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.floor(score / 10000)} ${Math.floor(score / 10000) === 1 ? 'try' : 'tries'}, ${score % 10000} m`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {}
