// roast (Sunday Roast): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' creeps only while the cook works and lets go when he stops; 'poor' never lets go; 'idle' never touches.

export const game = {
  ms: 30000,
  dir: 'lower',
  mid: 7000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__roast', stage: '__roastStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return score <= 30000 ? `${(score / 1000).toFixed(2)}s` : `${Math.floor((32000 - score) / 20)}% there`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__roast) {
    if (Date.now() > deadline) return { error: 'roast: no debug object' };
    await T.sleep(50);
  }
  let down = false;
  const hold = (want) => {
    if (want !== down) T[want ? 'down' : 'up'](1, 180, 480);
    down = want;
  };
  while (role !== 'idle' && !T.gone() && window.__roast && Date.now() < deadline) {
    const d = window.__roast;
    hold(role === 'poor' || (d.cook(d.t()).kind === 'work' && d.cook(d.t() + 60).kind === 'work'));
    await T.sleep(15);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
