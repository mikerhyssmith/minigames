// sprint: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// One 100 m race, the gun 1.5 to 3.5 s in. 'good' reads the game's debug object (window.__sprint), waits for the gun
// and taps eight times a second; 'poor' taps six times a second from a slower start; 'idle' never touches the screen.

export const game = {
  ms: 20000,
  dir: 'lower',
  mid: 9000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__sprint', stage: '__sprintStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  // The game clears window.__sprint when the round ends; keep the last object so the loop can finish quietly.
  let lastDbg = null;
  const dbg = () => (lastDbg = window.__sprint ?? lastDbg);
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'sprint: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const tap = async () => {
    T.down(1, 180, 520);
    await T.sleep(12);
    T.up(1, 180, 520);
  };
  const gap = role === 'good' ? 125 : 165;
  const start = dbg().state.gun + (role === 'good' ? 150 : 350);
  while (!T.gone() && dbg().t() < start) await T.sleep(5);
  // Tap on a steady beat of the real clock; a reload mid-round starts the loop again from wherever the run is.
  let next = Date.now();
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.timeMs !== null) break;
    if (Date.now() >= next) {
      await tap();
      next += gap;
      if (next < Date.now()) next = Date.now() + gap;
    }
    await T.sleep(4);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
