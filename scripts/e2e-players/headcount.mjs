// headcount (Head Count): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' clicks once too often, takes it back with minus, and is right; 'poor' is one out every time; 'idle'
// never touches the clicker.

export const game = {
  ms: 63800,
  dir: 'higher',
  mid: 8000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__headcount', stage: '__headcountStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 78000;
  while (!T.started()) await T.sleep(50);
  while (!window.__headcount) {
    if (Date.now() > deadline) return { error: 'headcount: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const { tally, phase, count, spots } = window.__headcount;
  const tap = async (b) => {
    T.down(1, b.x + b.w / 2, b.y + b.h / 2);
    await T.sleep(40);
    T.up(1, b.x + b.w / 2, b.y + b.h / 2);
    await T.sleep(160);
  };
  let done = -1;
  while (role !== 'idle' && !T.gone() && window.__headcount && Date.now() < deadline) {
    const p = phase();
    if (p.kind === 'run' && p.herd > done) {
      done = p.herd;
      const right = tally.herds[p.herd].count;
      for (let i = 0; i <= right; i++) await tap(spots().plus);
      if (role === 'good') await tap(spots().minus);
      const want = role === 'good' ? right : right + 1;
      if (count() !== want) return { error: `headcount: the clicker shows ${count()} after clicks for ${want}` };
      await T.sleep(600);
      if (tally.answer(p.herd, me) !== want) return { error: `headcount: the server has ${tally.answer(p.herd, me)}, the clicker says ${want}` };
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
