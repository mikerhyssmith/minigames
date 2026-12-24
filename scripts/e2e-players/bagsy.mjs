// bagsy (Bagsy): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' bagsies the best item left, 'poor' the worst (after trying one that is taken), 'idle' nothing.

export const game = {
  ms: 95000,
  dir: 'higher',
  mid: 5000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__quiz', stage: '__quizStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__quiz;
  const deadline = Date.now() + 110000;
  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'bagsy: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const show = dbg().show;
  const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const tap = async (at) => {
    T.down(1, at.x, at.y);
    await T.sleep(60);
    T.up(1, at.x, at.y);
  };
  let done = -1;
  while (role !== 'idle' && !T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    const p = dbg().phase();
    if (p.kind !== 'ask' || p.q <= done) {
      await T.sleep(60);
      continue;
    }
    done = p.q;
    const { options } = show.questions[p.q];
    const free = () => options.map((o, i) => ({ ...o, i })).filter((o) => !show.ownersOf(p.q).has(o.i)).sort((a, b) => a.rank - b.rank);
    await T.sleep(role === 'good' ? 500 : 2000);
    if (role === 'poor') {
      const taken = [...show.ownersOf(p.q).keys()][0];
      if (taken === undefined) return { error: `bagsy: nothing was taken at list ${p.q + 1} after 2 s` };
      await tap(centre(dbg().spots()[taken]));
      await T.sleep(500);
      if (show.isIn(p.q, me)) return { error: 'bagsy: a taken item was given twice' };
    }
    const want = role === 'good' ? free()[0] : free().at(-1);
    await tap(centre(dbg().spots()[want.i]));
    await T.sleep(700);
    if (show.pickOf(p.q, me) !== want.i) return { error: `bagsy: tapped ${want.name}, got ${options[show.pickOf(p.q, me)]?.name}` };
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
