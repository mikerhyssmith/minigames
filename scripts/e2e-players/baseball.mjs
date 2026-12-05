// baseball: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Twelve pitches on a shared schedule. 'good' reads the pitch (window.__baseball.pitch(): its type and arrival time)
// and swings on time with a little error; 'poor' watches the ball like a newcomer (timed from the release, 60% sure of the type); 'idle' never touches the screen (and the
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
  // good plays the strong rule (reads the pitch, so it swings for the arrival); poor plays the weak rule: a person who
  // watches the ball, timing from the release with a modest error and recognising a changeup or curve on about 60%
  // of the pitches (the others it treats as a fastball of the current speed). The errors are fixed per pitch so a run
  // is steady: good misses three pitches on purpose (about 9 HR), poor is off by 25 to 55 ms now and then.
  const goodErr = [8, -14, 12, -9, 55, 6, -12, 10, -60, 7, -15, 40];
  const poorErr = [20, -45, 30, -12, 15, 40, -25, 55, -35, 18, -50, 28];
  const poorSees = [1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0];
  const fastball = (k) => (k < 2 ? 600 : Math.round(500 - (80 * (k - 2)) / 9));
  // Taps are scheduled in performance.now() time: the game clock t() only moves when a frame runs, so the offset
  // between the two is the smallest (now - t()) seen, which is the reading taken right after a frame. A tap is then
  // released the moment its time arrives, however late the last frame was.
  let offset = Infinity;
  const sample = () => { offset = Math.min(offset, performance.now() - dbg().t()); };
  const log = [];
  const done = new Set();
  while (!T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    sample();
    if (dbg().state.steps > 0 && dbg().state.swings.every((x) => x && x.resolved)) break;
    const p = dbg().pitch();
    if (!p) break;
    if (done.has(p.k) || p.swung) {
      await T.sleep(20);
      continue;
    }
    const sees = role === 'good' || p.flight === fastball(p.k) || poorSees[p.k] === 1;
    const flight = sees ? p.flight : fastball(p.k);
    const target = p.windupEnd + flight - SWING + (role === 'good' ? goodErr[p.k] : poorErr[p.k]);
    while (!T.gone() && performance.now() - offset < target - 12) { sample(); await T.sleep(4); }
    while (!T.gone() && performance.now() - offset < target) { sample(); await T.sleep(0); }
    if (T.gone()) break;
    done.add(p.k);
    T.down(1, 180, 450);
    await T.sleep(30);
    T.up(1, 180, 450);
    log.push({ k: p.k + 1, planned: Math.round(target), landed: null });
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
  // planned against the game time each tap was judged at (the diagnostic reads this)
  const sw = dbg()?.state?.swings ?? [];
  for (const l of log) l.landed = sw[l.k - 1]?.touch === null || sw[l.k - 1] == null ? null : Math.round(sw[l.k - 1].touch);
  return { log, seed: dbg()?.state?.seed ?? null };
}
