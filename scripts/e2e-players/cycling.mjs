// cycling (BMX): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// One input: a tap anywhere jumps. 'good' reads the game's debug object (window.__cycling) and taps so the top of its
// jump is over the middle of each obstacle (it clears all of them, about 23.5 s); 'poor' does the same but rides into
// every third one (about 31 s); 'idle' never touches the screen, hits everything and does not finish in the round's 40 s
// (a did-not-finish score of 44 001 and more).

export const game = {
  ms: 40000,
  dir: 'lower',
  dnf: true,
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__cycling', stage: '__cyclingStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return score > 44000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  // The game clears window.__cycling when the round ends; keep the last object so the loop can finish quietly.
  let last = null;
  const dbg = () => (last = window.__cycling ?? last);
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'cycling: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const JUMP_PX = 100; // mirrors logic.ts: the arc's length on the ground
  const skip = (i) => role === 'poor' && i % 3 === 2;
  let tapped = -1; // the obstacle this rider has already jumped for
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.timeMs !== null) break;
    const i = s.course.findIndex((_, k) => s.state[k] === 0);
    if (i >= 0 && i !== tapped && s.jumpT < 0 && s.crashLeft <= 0) {
      const o = s.course[i];
      if (s.x >= o.x + o.w / 2 - JUMP_PX / 2) {
        tapped = i;
        if (!skip(i)) {
          T.down(1, 180, 420);
          T.up(1, 180, 420);
        }
      }
    }
    await T.sleep(4);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
