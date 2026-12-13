// football (Penalty Kick): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Eight balls, each one swipe. 'good' reads the keeper's lean through the debug object (where he will be going as the
// swipe lets go) and swipes high into the far side, with a little hand error; 'poor' swipes at the middle of the goal,
// to alternate sides, ignoring the keeper; 'idle' never touches the screen.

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
    const lean = dbg().keeperAt(t + 150).dir;
    let tx;
    let ty;
    if (role === 'good') {
      tx = 180 - lean * 85 + gauss() * 8;
      ty = 235 + gauss() * 10;
    } else {
      tx = 180 + (k % 2 === 0 ? 1 : -1) * 22 + gauss() * 15;
      ty = 270 + gauss() * 15;
    }
    const { dx, dy } = dbg().swipeFor(tx, ty);
    const x0 = 180;
    const y0 = 580;
    T.down(1, x0, y0);
    await T.sleep(30);
    T.move(1, x0 + dx / 2, y0 + dy / 2);
    await T.sleep(30);
    T.move(1, x0 + dx, y0 + dy);
    await T.sleep(30);
    T.up(1, x0 + dx, y0 + dy);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
