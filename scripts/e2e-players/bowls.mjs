// bowls (Feeding Time): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' takes the biggest bowl and 'poor' the smallest, so they never fight; 'idle' never picks.

export const game = {
  ms: 66600,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__bowls', stage: '__bowlsStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} ${score === 1 ? 'treat' : 'treats'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 82000;
  while (!T.started()) await T.sleep(50);
  while (!window.__bowls) {
    if (Date.now() > deadline) return { error: 'bowls: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const { kennel, phase, spots } = window.__bowls;
  const tap = async (i) => {
    const b = spots()[i];
    T.down(1, b.x + b.w / 2, b.y + b.h / 2);
    await T.sleep(50);
    T.up(1, b.x + b.w / 2, b.y + b.h / 2);
  };
  let fed = -1;
  while (role !== 'idle' && !T.gone() && window.__bowls && Date.now() < deadline) {
    const p = phase();
    if (p.kind === 'pick' && p.meal > fed) {
      fed = p.meal;
      await T.sleep(600);
      const values = kennel.meals[p.meal];
      const want = values.indexOf(role === 'good' ? Math.max(...values) : Math.min(...values));
      if (role === 'good') { // a change of mind counts
        await tap((want + 1) % values.length);
        await T.sleep(300);
      }
      await tap(want);
      await T.sleep(800);
      if (kennel.pick(p.meal, me) !== want) return { error: `bowls: tapped bowl ${want + 1} in meal ${p.meal + 1}, the server has ${kennel.pick(p.meal, me)}` };
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
