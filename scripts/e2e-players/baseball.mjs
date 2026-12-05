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
  // is steady: good misses two pitches on purpose (about 10 HR before jitter), poor is off by 25 to 55 ms now and then.
  const goodErr = [8, -14, 12, -9, 55, 6, -12, 10, -60, 7, -15, 10];
  const poorErr = [20, -45, 30, -12, 15, 40, -25, 55, -35, 18, -50, 28];
  const poorSees = [1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0];
  const fastball = (k) => (k < 2 ? 600 : Math.round(500 - (80 * (k - 2)) / 9));
  // Taps are scheduled in performance.now() time: the game clock t() only moves when a frame runs, so the offset
  // between the two is the smallest (now - t()) seen in the last second, the reading taken right after a frame (a
  // window, not the whole round, because the synced game clock drifts a little against performance.now()). A tap
  // is released the moment its time arrives, however late the last frame was.
  const seen = [];
  const sample = () => {
    const now = performance.now();
    seen.push([now, now - dbg().t()]);
    while (seen.length > 1 && seen[0][0] < now - 1000) seen.shift();
  };
  const offsetNow = () => Math.min(...seen.map((x) => x[1]));
  // The kit stamps a tap with its own clock, which the page's performance.now() only follows loosely (the first
  // seconds are the worst). So each tap's lateness (judged time minus planned time) is measured from the swing the
  // game recorded, and the next tap is moved earlier by it.
  let bias = 0;
  const log = [];
  const seed = dbg().state.seed;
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
    const aim = p.windupEnd + flight - SWING + (role === 'good' ? goodErr[p.k] : poorErr[p.k]);
    const target = aim - bias;
    while (!T.gone() && performance.now() - offsetNow() < target - 12) { sample(); await T.sleep(4); }
    while (!T.gone() && performance.now() - offsetNow() < target) { sample(); await T.sleep(0); }
    if (T.gone()) break;
    done.add(p.k);
    T.down(1, 180, 450);
    await T.sleep(30);
    T.up(1, 180, 450);
    const sw = dbg().state.swings[p.k];
    if (sw && sw.touch !== null) bias = 0.5 * bias + 0.5 * Math.max(-60, Math.min(60, sw.touch - target));
    log.push({ k: p.k + 1, planned: Math.round(aim), bias: Math.round(bias), landed: sw && sw.touch !== null ? Math.round(sw.touch) : null, kind: sw ? sw.kind : null });
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
  return { log, seed };
}
