// archery: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Six arrows on a shared 6.8 s schedule. The sight comes up at a seeded start point 60 to 90 u from the gold. 'good'
// presses early in each window and, while holding, slides the sight so that the start, the sway and the wind all cancel
// (reading the game's own functions through the debug object, with a few units of hand error), then lets go 1.4 s in;
// 'poor' slides roughly towards the gold (30 to 50 u off), ignores the sway and the wind and lets go 0.9 s in, so it
// scores below par; 'idle' never touches the screen (and the phone still sends one TIME result per arrow).

export const game = {
  ms: 42000,
  dir: 'higher',
  mid: 12000,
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

  const WINDOW = 6800;
  for (let k = 0; k < 6 && !T.gone() && Date.now() < deadline; k++) {
    const press = k * WINDOW + (role === 'good' ? 300 : 700);
    while (!T.gone() && dbg().t() < press) await T.sleep(20);
    if (T.gone()) break;
    const s = dbg().state;
    let fx = 180;
    let fy = 450;
    T.down(1, fx, fy);
    const t0 = dbg().t();
    if (role === 'good') {
      const hold = 1400 + k * 40;
      const jitter = () => (Math.random() * 2 - 1) * 4;
      while (!T.gone() && dbg().t() - t0 < hold) {
        const held = dbg().t() - t0;
        const sway = dbg().swayAt(k, held);
        const wind = dbg().windOf(k) * dbg().windPush;
        const st = s.round.start[k];
        const target = { x: -st.x - sway.x - wind + jitter(), y: -st.y - sway.y + jitter() };
        const o = s.draw ? s.draw.offset : { x: 0, y: 0 };
        fx += target.x - o.x;
        fy += target.y - o.y;
        T.move(1, fx, fy);
        await T.sleep(16);
      }
    } else {
      // a rough slide: towards the gold but 30 to 50 u off, different each arrow, and nothing for the wind
      const miss = [[38, -20], [-30, 36], [30, 32], [-42, -16], [36, -36], [-30, 22]][k];
      const st = s.round.start[k];
      const target = { x: -st.x + miss[0], y: -st.y + miss[1] };
      const o = s.draw ? s.draw.offset : { x: 0, y: 0 };
      fx += target.x - o.x;
      fy += target.y - o.y;
      T.move(1, fx, fy);
      while (!T.gone() && dbg().t() - t0 < 900) await T.sleep(20);
    }
    T.up(1, fx, fy);
    // wait for the window to pass
    while (!T.gone() && dbg().t() < (k + 1) * WINDOW - 200 && k < 5) await T.sleep(40);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
