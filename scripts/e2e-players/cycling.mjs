// cycling (Velodrome): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// One input: a tap anywhere is a pedal stroke. 'good' reads the game's debug object (window.__cycling) and rides well
// paced: fills the bar to the edge of the red, holds it there and bursts so the bar fills as the line arrives (about
// 24 s); 'poor' mashes ten strokes a second the whole way and keeps blowing up (about 31 s); 'idle' never touches the
// screen and does not finish in the round's 40 s (a did-not-finish score of 40 001 and more).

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
  return score > 40000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  // The game clears window.__cycling when the round ends; keep the last object so the loop can finish quietly.
  let last = null;
  const dbg = () => (last = window.__cycling ?? last);
  const deadline = Date.now() + 70000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'cycling: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const RACE = 500; // mirrors logic.ts
  const PER_TAP = 0.07;
  const DRAIN = 0.28;
  // Strokes a second now: the well-paced rider reads the bar, the speed and the distance left.
  const rate = (s) => {
    if (role === 'poor') return 10;
    const burstS = (1 - s.bar) / (10 * PER_TAP - DRAIN);
    if (RACE - s.x <= Math.max(1, s.v) * burstS) return 10;
    return s.bar < 0.72 ? 4.8 : (DRAIN / PER_TAP) * 0.97;
  };
  let acc = 0;
  let before = Date.now();
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.timeMs !== null) break;
    const now = Date.now();
    if (dbg().t() > 0) acc += (rate(s) * (now - before)) / 1000;
    before = now;
    while (acc >= 1) {
      acc -= 1;
      T.down(1, 180, 520);
      T.up(1, 180, 520);
    }
    await T.sleep(4);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
