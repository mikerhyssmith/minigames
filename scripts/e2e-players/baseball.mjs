// baseball: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Twelve pitches on a shared schedule. 'good' reads the pitch (window.__baseball.pitch(): its type and arrival time)
// and swings on time with a few ms of error; 'poor' treats every pitch as a fastball of the current speed with a
// sloppy swing, so it hits the fastballs now and then and loses to good; 'idle' never touches the screen (and the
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
  const sloppy = [-55, 38, -28, 62, -45, 30, -70, 52, -34, 66, -48, 42];
  const small = [6, -9, 4, -3, 10, -7, 2, -5, 8, -2, 5, -8];
  let handled = -1;
  while (!T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    if (dbg().state.steps > 0 && dbg().state.swings.every((x) => x && x.resolved)) break;
    const p = dbg().pitch();
    if (!p) break;
    if (p.k === handled || p.swung) {
      await T.sleep(20);
      continue;
    }
    // the fastball's flight at this pitch, as the game's schedule (520 ms, then falling to 420 by the last)
    const fast = p.k < 2 ? 520 : Math.round(520 - (100 * p.k) / 11);
    const target = p.windupEnd + (role === 'good' ? p.flight : fast) - SWING + (role === 'good' ? small[p.k] : sloppy[p.k]);
    while (!T.gone() && dbg().t() < target - 10) await T.sleep(4);
    while (!T.gone() && dbg().t() < target) await T.sleep(1);
    if (T.gone()) break;
    handled = p.k;
    T.down(1, 180, 450);
    await T.sleep(30);
    T.up(1, 180, 450);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
