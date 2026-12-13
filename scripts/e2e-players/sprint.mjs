// sprint: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// One 100 m race, the gun 1.0 to 2.5 s in. 'good' reads the game's debug object (window.__sprint), waits for the gun
// and taps eight times a second with two thumbs that overlap (the second is down before the first lifts); 'poor' taps
// five times a second with one thumb that slides a few pixels, after one tap too soon; 'idle' never touches the screen.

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

  let n = 0;
  const tap = async () => {
    if (role === 'good') {
      const id = 1 + (n++ % 2); // two thumbs: 140 ms down at a 125 ms beat, so each one is still down when the other lands
      T.down(id, id === 1 ? 120 : 240, 520);
      await T.sleep(140);
      T.up(id, id === 1 ? 120 : 240, 520);
    } else {
      T.down(1, 180, 520);
      await T.sleep(5);
      T.move(1, 184, 523);
      await T.sleep(7);
      T.up(1, 184, 523);
    }
  };
  const gap = role === 'good' ? 125 : 200;
  const start = dbg().state.gun + (role === 'good' ? 150 : 350);
  if (role === 'poor') {
    T.down(1, 180, 520); // too soon: costs a little, blocks nothing
    T.up(1, 180, 520);
  }
  while (!T.gone() && dbg().t() < start) await T.sleep(5);
  // Tap on a steady beat of the real clock; a reload mid-round starts the loop again from wherever the run is.
  let next = Date.now();
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.timeMs !== null) break;
    if (Date.now() >= next) {
      if (role === 'good') tap();
      else await tap();
      next += gap;
      if (next < Date.now()) next = Date.now() + gap;
    }
    await T.sleep(4);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
