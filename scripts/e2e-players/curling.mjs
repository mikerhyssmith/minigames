// curling: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Five stones, thrown whenever the player likes (the next is ready 0.8 s after the last stops). 'good' throws each stone at the pull that the game's own `predict` says
// is best; 'poor' throws straight at the button but short (a stone that stops in the house,
// not at the button); 'idle' never touches the screen (and sends nothing: its score is 0).

export const game = {
  ms: 35000,
  dir: 'higher',
  mid: 10000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__curling', stage: '__curlingStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__curling;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'curling: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  // Which pull to throw for this stone.
  const choose = () => {
    const s = dbg().state;
    let best = null;
    if (role === 'good') {
      // The steadiest good shot: each candidate is scored over a small error in aim and power, as a hand would make.
      const total = (len, deg) => {
        const a = (deg * Math.PI) / 180;
        return dbg().predict({ x: Math.round(len * Math.sin(a)), y: Math.round(len * Math.cos(a)) }).total;
      };
      const steady = (len, deg) =>
        [[0, 0], [2, 0], [-2, 0], [0, 0.04], [0, -0.04]].reduce((n, [da, dp]) => n + total(len * (1 + dp), deg + da), 0) / 5;
      // (a coarse sweep first, then the steady score only near the best few, to keep each throw quick)
      const coarse = [];
      for (let len = 50; len <= 130; len += 4) {
        for (let deg = -40; deg <= 40; deg += 4) coarse.push({ len, deg, v: total(len, deg) });
      }
      coarse.sort((x, y) => y.v - x.v);
      for (const c of coarse.slice(0, 3)) {
        for (let len = c.len - 4; len <= c.len + 4; len += 2) {
          for (let deg = c.deg - 3; deg <= c.deg + 3; deg += 1.5) {
            const v = steady(len, deg);
            if (!best || v > best.v) best = { len, deg, v };
          }
        }
      }
      const a = (best.deg * Math.PI) / 180;
      best = { pull: { x: Math.round(best.len * Math.sin(a)), y: Math.round(best.len * Math.cos(a)) } };
    } else {
      // Straight down the middle, stopping about a quarter of the way into the house.
      for (let len = 40; len <= 130; len += 2) {
        const pull = { x: 0, y: len };
        const r = dbg().predict(pull);
        const gap = Math.abs(r.value - 30);
        if (r.value > 0 && (!best || gap < best.gap)) best = { pull, gap, total: r.total };
      }
    }
    void s;
    return best ?? { pull: { x: 0, y: 80 } };
  };

  let handled = -1;
  while (!T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    const s = dbg().state;
    if (s.phase === 'done') break;
    if (s.phase === 'aim' && s.k !== handled && !s.pulling) {
      handled = s.k;
      const { pull } = choose();
      let x = 180, y = 380;
      T.down(1, x, y);
      await T.sleep(60);
      const n = 8;
      for (let i = 1; i <= n; i++) {
        T.move(1, x + (pull.x * i) / n, y + (pull.y * i) / n);
        await T.sleep(20);
      }
      await T.sleep(120);
      // The game's pull is the touch's movement in its own units, which are not exactly the helper's (the
      // arena is letterboxed): read the pull it has, and move the finger the rest of the way to the one wanted.
      const have = dbg().state.pull;
      const k = Math.hypot(have.x, have.y) / Math.hypot(pull.x, pull.y) || 1;
      const ex = x + pull.x + (pull.x - have.x) / k;
      const ey = y + pull.y + (pull.y - have.y) / k;
      T.move(1, ex, ey);
      await T.sleep(60);
      T.up(1, ex, ey);
    }
    await T.sleep(40);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
