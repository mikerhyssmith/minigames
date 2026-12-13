// football (Penalty Kick): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Eight balls, each one swipe from the ball to where the ball should go. 'good' reads the keeper's lean through the
// debug object (where he will be going as the ball leaves) and aims at the corner he is not leaning to; 'poor' aims
// anywhere in the goal without looking; 'idle' never touches the screen.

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
    const G = dbg().GOAL;
    const high = (p) => G.line - p * (G.line - G.top); // the screen height that is a fraction p of the way up the goal
    let tx;
    let ty;
    let speed = 1100;
    if (role === 'good') {
      tx = 180 - lean * (88 + gauss() * 8); // the corner he is not leaning to
      ty = high(0.45 + gauss() * 0.08);
    } else {
      tx = 180 + (Math.random() * 2 - 1) * 120; // anywhere in the goal, not looking
      ty = high(Math.random());
      speed = 500 + Math.random() * 1200;
    }
    // A swipe from the ball to the spot where the finger should lift; the last 80 ms at the speed asked for.
    const sw = dbg().swipeFor(tx, ty, speed);
    const len = Math.hypot(sw.x1 - sw.x0, sw.y1 - sw.y0);
    const ux = (sw.x1 - sw.x0) / len;
    const uy = (sw.y1 - sw.y0) / len;
    const d = Math.min(len * 0.5, (sw.speed * 80) / 1000);
    const at = (m) => [sw.x0 + ux * m, sw.y0 + uy * m];
    T.down(1, sw.x0, sw.y0);
    await T.sleep(100);
    T.move(1, ...at(len - d * 2));
    await T.sleep(40);
    T.move(1, ...at(len - d));
    await T.sleep(40);
    T.move(1, ...at(len));
    T.up(1, ...at(len));
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
