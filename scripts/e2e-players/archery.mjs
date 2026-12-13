// archery: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// As many arrows as fit in the round (a short reload between), shot whenever the player likes: touch, pull back (down), let go. The aim point moves opposite to the
// pull and the arrow lands 0.4 s later on a target that drifts. 'good' pulls to where the target will be when the
// arrow lands (reading the game's own targetX through the debug object, with a few units of hand error); 'poor'
// pulls to where the target is at the let-go, 20 to 30 u off, so it lands behind a moving target; 'idle' never
// touches the screen.

export const game = {
  ms: 30000,
  dir: 'higher',
  mid: 15000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__archery', stage: '__archeryStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.floor(score / 1000)} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__archery;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'archery: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const jitter = (u) => (Math.random() * 2 - 1) * u;
  // good: an arrow about every 1.0 s; poor: about every 1.4 s. The aim reads this phone's own target (its speed
  // steps up with its own score).
  const gap = role === 'good' ? 1000 : 1400;
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    const began = d.t();
    while (!T.gone() && d.t() < d.state.readyAt) await T.sleep(10);
    let fx = 180;
    let fy = 400;
    T.down(1, fx, fy);
    await T.sleep(250);
    // where to aim: the target's centre when the arrow lands, if let go in about 0.2 s
    const goAt = d.t() + 200;
    const lead = role === 'good' ? d.FLIGHT_MS : 0;
    const err = role === 'good' ? 3 : 25;
    const aimX = d.targetX(goAt + lead) + jitter(err);
    const aimY = d.TARGET_Y + jitter(err);
    const want = { x: (d.BASE.x - aimX) / d.GAIN, y: (d.BASE.y - aimY) / d.GAIN };
    const o = d.state.pull ?? { x: 0, y: 0 };
    fx += want.x - o.x;
    fy += want.y - o.y;
    T.move(1, fx, fy);
    while (!T.gone() && d.t() < goAt) await T.sleep(10);
    T.up(1, fx, fy);
    while (!T.gone() && d.t() < began + gap) await T.sleep(10);
  }
}
