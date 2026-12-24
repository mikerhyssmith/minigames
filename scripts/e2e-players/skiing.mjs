// skiing: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Slalom: the skier is always carving and a tap swaps the way. 'good' and 'poor' are the game's own people
// (window.__skiing.player('good' | 'clumsy'): they see when to tap to cross the next gate, with a finger that lands
// 40 or 130 ms either side of that moment). 'idle' never touches the screen: the skier carves into the netting, slides
// along it and is still on the hill at time-up (Did not finish).

export const game = {
  ms: 45000,
  dir: 'lower',
  dnf: true,
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__skiing', stage: '__skiingStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return score >= 200000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__skiing;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'skiing: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  // Asked once for every game step it has not yet seen (the game's own step count, not the wall clock).
  const player = dbg().player(role === 'good' ? 'good' : 'clumsy');
  let seen = -1;
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.finished) break;
    if (s.step !== seen) {
      seen = s.step;
      if (player(s, s.gates)) {
        T.down(1, 180, 450);
        T.up(1, 180, 450);
      }
    }
    await T.sleep(6);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
