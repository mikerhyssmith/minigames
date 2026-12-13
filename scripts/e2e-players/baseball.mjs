// baseball: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Ten pitches on a shared schedule. 'good' reads the pitch (window.__baseball.pitch(): its arrival time) and taps on
// time with a little error; 'poor' is off by 30 to 70 ms; 'idle' never touches the screen (and the phone still sends
// one result a pitch).

export const game = {
  ms: 35000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__baseball', stage: '__baseballStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.floor(score / 10000)} HR`;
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

  const SWING = 33;
  // good taps on the arrival with a little error (about 8 home runs); poor is off by 30 to 70 ms on most pitches
  // (hits and fouls, an occasional home run). The errors are fixed per pitch so a run is steady.
  const goodErr = [8, -14, 12, -9, 55, 6, -12, 10, -60, 7];
  const poorErr = [68, -90, 57, -112, 82, 60, -105, 99, -52, 75];
  let stamp = 0;
  window.addEventListener('pointerdown', (e) => { stamp = e.timeStamp; }, true);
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
    // LEAD: a tap is only ever late (the page's own long frames delay the dispatch, never advance it), so both players
    // aim 8 ms early to centre the delays on the window.
    const aim = p.windupEnd + p.flight - SWING + (role === 'good' ? goodErr[p.k] : poorErr[p.k]) - 8;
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
  return { log, seed };
}
