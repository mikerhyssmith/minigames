// football (Penalty Kick): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Eight balls, each one swipe. 'good' reads the keeper's lean through the debug object (where he will be going as the
// ball leaves) and flicks into the far side at a drive's speed, with a little hand error; 'poor' flicks wildly to
// alternate sides at any speed, ignoring the keeper; 'idle' never touches the screen.

export const game = {
  ms: 30000,
  dir: 'higher',
  mid: 8000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__football', stage: '__footballStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  const n = Math.floor(score / 10000);
  return `${n} ${n === 1 ? 'goal' : 'goals'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__football;
  const deadline = Date.now() + 60000;
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'football: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  for (let k = 0; k < 8 && !T.gone() && Date.now() < deadline; k++) {
    while (!T.gone() && !dbg().ready()) await T.sleep(15);
    if (T.gone()) break;
    await T.sleep(250); // thinks a moment
    const t = dbg().t();
    const lean = dbg().keeperAt(t + 150 + 120).dir; // where he will be going as the ball leaves
    const power = (p) => dbg().GOAL.line - p * (dbg().GOAL.line - dbg().GOAL.top); // the ty a power p gives
    let tx;
    let ty;
    if (role === 'good') {
      tx = 180 - lean * (55 + gauss() * 8);
      ty = power(0.5 + gauss() * 0.08);
    } else {
      tx = 180 + (k % 2 === 0 ? 1 : -1) * (45 + Math.abs(gauss()) * 20);
      ty = power(0.15 + Math.random() * 1.1);
    }
    // A flick: a slow start, then the last 80 ms at the speed that sends the ball where we want.
    const { dx, dy, speed } = dbg().swipeFor(tx, ty);
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const d = (speed * 80) / 1000;
    const x0 = 180;
    const y0 = 610;
    const at = (f) => [x0 + ux * (d + 60) * f, y0 + uy * (d + 60) * f];
    const last = (f) => [x0 + ux * (60 + d * f), y0 + uy * (60 + d * f)];
    T.down(1, x0, y0);
    await T.sleep(100);
    T.move(1, ...last(0));
    await T.sleep(40);
    T.move(1, ...last(0.5));
    await T.sleep(40);
    T.move(1, ...at(1));
    T.up(1, ...at(1));
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
