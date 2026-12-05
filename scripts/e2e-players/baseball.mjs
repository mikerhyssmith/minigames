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
  // The game clock window.__baseball.t() is continuous (the kit's session clock), so a tap is aimed at it directly:
  // a coarse sleep until 150 ms before the planned time, then a MessageChannel loop (no timer clamp) that dispatches
  // the pointerdown in the same task as the last check. The log has, per pitch, the planned game time, the game
  // time at dispatch, the event's own stamp, and the t the game judged (the swing's touch).
  let stamp = 0;
  window.addEventListener('pointerdown', (e) => { stamp = e.timeStamp; }, true);
  const longTasks = [];
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) longTasks.push([Math.round(e.startTime - dbg().t() * 0 ), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
  } catch { /* not supported */ }
  const log = [];
  const seed = dbg().state.seed;
  const tapAt = (target) => new Promise((resolve) => {
    const ch = new MessageChannel();
    let sent = null;
    const poll = () => {
      if (T.gone() || !dbg()) return resolve(null);
      if (dbg().t() >= target) {
        sent = { at: dbg().t(), perf: performance.now() };
        T.down(1, 180, 450);
        return resolve(sent);
      }
      ch.port2.postMessage(0);
    };
    ch.port1.onmessage = poll;
    ch.port2.postMessage(0);
  });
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
    const sees = role === 'good' || p.flight === fastball(p.k) || poorSees[p.k] === 1;
    const flight = sees ? p.flight : fastball(p.k);
    const aim = p.windupEnd + flight - SWING + (role === 'good' ? goodErr[p.k] : poorErr[p.k]);
    while (!T.gone() && dbg() && dbg().t() < aim - 150) await T.sleep(5);
    if (T.gone() || !dbg()) break;
    done.add(p.k);
    const d = await tapAt(aim);
    if (!d) break;
    const sw = dbg().state.swings[p.k];
    await T.sleep(20);
    T.up(1, 180, 450);
    log.push({
      k: p.k + 1, planned: Math.round(aim), dispatched: Math.round(d.at), stamp: Math.round(stamp * 10) / 10, perf: Math.round(d.perf * 10) / 10,
      judged: sw && sw.touch !== null ? Math.round(sw.touch) : null, kind: sw ? sw.kind : null,
    });
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
  return { log, seed, longTasks };
}
