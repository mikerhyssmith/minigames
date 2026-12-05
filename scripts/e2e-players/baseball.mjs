// baseball: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Twelve pitches on a shared schedule. 'good' reads the pitch (window.__baseball.pitch(): its type and arrival time)
// and swings on time with a little error; 'poor' treats every pitch as a fastball of the current speed, so it hits the fastballs now and then and loses to good; 'idle' never touches the screen (and the
// phone still sends one result a pitch).

export const game = {
  ms: 42000,
  dir: 'higher',
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__baseball', stage: '__baseballStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.floor(score / 10000)} HR, ${score % 10000} ft`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__baseball;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'baseball: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const SWING = 120;
  // good plays the strong rule (reads the pitch, error sd about 25 ms, fixed here so a run is steady); poor always
  // swings as if the pitch were a fastball of the current speed, with a steady modest error. Both are timed from
  // the game clock, never from when a frame ran.
  const goodErr = [8, -22, 31, -12, 20, -35, 14, 27, -18, 9, -24, 16];
  const poorErr = [12, -18, 24, -9, 30, -14, 8, -26, 16, -6, 22, -12];
  const fastball = (k) => (k < 2 ? 600 : Math.round(500 - (80 * (k - 2)) / 9));
  const done = new Set();
  while (!T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    if (dbg().state.steps > 0 && dbg().state.swings.every((x) => x && x.resolved)) break;
    const p = dbg().pitch();
    if (!p) break;
    if (done.has(p.k) || p.swung) {
      await T.sleep(20);
      continue;
    }
    const flight = role === 'good' ? p.flight : fastball(p.k);
    const target = p.windupEnd + flight - SWING + (role === 'good' ? goodErr[p.k] : poorErr[p.k]);
    while (!T.gone() && dbg().t() < target - 10) await T.sleep(4);
    while (!T.gone() && dbg().t() < target) await T.sleep(1);
    if (T.gone()) break;
    done.add(p.k);
    T.down(1, 180, 450);
    await T.sleep(30);
    T.up(1, 180, 450);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
