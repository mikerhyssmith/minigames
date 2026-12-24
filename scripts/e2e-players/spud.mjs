// spud (Spud Bash): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' strips potato after potato in lanes; 'poor' gives a lazy swipe now and then; 'idle' never touches.

export const game = {
  ms: 30000,
  dir: 'higher',
  mid: 9000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__spud', stage: '__spudStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${(Math.floor(score / 10) / 10).toFixed(1)} spuds`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__spud) {
    if (Date.now() > deadline) return { error: 'spud: no debug object' };
    await T.sleep(50);
  }
  const lanes = [0.1, 0.3, 0.5, 0.7, 0.9];
  for (let n = 0; role !== 'idle' && !T.gone() && window.__spud && Date.now() < deadline; n++) {
    const b = window.__spud.box();
    const x = b.x + b.w * lanes[n % lanes.length];
    const [from, to] = n % 2 ? [b.y + b.h, b.y] : [b.y, b.y + b.h];
    T.down(1, x, from);
    for (let i = 1; i <= 6; i++) {
      await T.sleep(12);
      T.move(1, x, from + ((to - from) * i) / 6);
    }
    T.up(1, x, to);
    await T.sleep(role === 'good' ? 60 : 2500);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
