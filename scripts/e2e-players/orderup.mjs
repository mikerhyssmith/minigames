// orderup (Order Up): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' reads the order and taps it out; 'poor' is slow and often hits the wrong one; 'idle' never touches.

export const game = {
  ms: 45000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__orderup', stage: '__orderupStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  const n = Math.floor(score / 100);
  return `${n} ${n === 1 ? 'burger' : 'burgers'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 70000;
  while (!T.started()) await T.sleep(50);
  while (!window.__orderup) {
    if (Date.now() > deadline) return { error: 'orderup: no debug object' };
    await T.sleep(50);
  }
  const kinds = ['patty', 'cheese', 'lettuce', 'tomato', 'onion', 'gherkin', 'egg', 'bacon'];
  const who = role === 'good' ? { look: 250, each: 180, gap: 330, slip: 0 } : { look: 800, each: 400, gap: 700, slip: 4 };
  let taps = 0;
  while (role !== 'idle' && !T.gone() && window.__orderup && Date.now() < deadline) {
    const { layers } = window.__orderup.state();
    await T.sleep(who.look + who.each * (window.__orderup.order().length - layers));
    while (!T.gone() && window.__orderup) {
      await T.sleep(who.gap);
      const O = window.__orderup;
      if (!O || T.gone()) break;
      const now = O.state();
      const right = O.order()[now.layers];
      const wrong = who.slip && ++taps % who.slip === 0;
      const { x, y } = O.button(wrong ? kinds[(kinds.indexOf(right) + 1) % 8] : right);
      T.down(1, x, y);
      T.up(1, x, y);
      const after = O.state();
      if (wrong) await T.sleep(750);
      if (wrong || after.served !== now.served) break;
    }
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
