// chop (Chop Chop): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' chops on every line; 'poor' is sloppy, early and late by turns; 'idle' never taps.

export const game = {
  ms: 40000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__chop', stage: '__chopStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.round(score / 10)}% on the beat`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__chop) {
    if (Date.now() > deadline) return { error: 'chop: no debug object' };
    await T.sleep(50);
  }
  const { lines } = window.__chop;
  for (let i = 0; i < lines.length && role !== 'idle'; i++) {
    const at = lines[i] + (role === 'good' ? 0 : i % 2 ? 90 : -70);
    while (window.__chop && window.__chop.t() < at - 30) await T.sleep(10);
    while (window.__chop && window.__chop.t() < at && !T.gone()) await T.sleep(1);
    if (T.gone() || !window.__chop) break;
    T.down(1, 180, 500);
    T.up(1, 180, 500);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
