// halves (Fair Shares): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' halves every food, 'poor' cuts through the middle of the picture, 'idle' never cuts.

export const game = {
  ms: 65500,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__halves', stage: '__halvesStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 82000;
  while (!T.started()) await T.sleep(50);
  while (!window.__halves) {
    if (Date.now() > deadline) return { error: 'halves: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const { show, phase, at, best } = window.__halves;
  // The touch helper fits 360 x 640 into the canvas; a pixel game sits there at a whole-number scale, inside
  // the canvas's padding. An exact cut needs the finger where the game will read it.
  const under = (q) => {
    const el = T.canvas();
    const r = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    const k = (r.width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) / 360;
    const s = Math.min(r.width / 360, r.height / 640);
    return {
      x: (parseFloat(css.paddingLeft) + q.x * k - (r.width - 360 * s) / 2) / s,
      y: (parseFloat(css.paddingTop) + q.y * k - (r.height - 640 * s) / 2) / s,
    };
  };
  const swipe = async (from, to) => {
    const [a, b] = [under(from), under(to)];
    T.down(1, a.x, a.y);
    await T.sleep(40);
    T.move(1, (a.x + b.x) / 2, (a.y + b.y) / 2);
    await T.sleep(40);
    T.move(1, b.x, b.y);
    T.up(1, b.x, b.y);
  };
  let done = -1;
  while (role !== 'idle' && !T.gone() && window.__halves && Date.now() < deadline) {
    const p = phase();
    if (p.kind === 'cut' && p.food > done) {
      done = p.food;
      await T.sleep(600);
      await swipe(at(4, 2), at(70, 2)); // over the food, not through it: no go used
      await T.sleep(100);
      const want = role === 'good' ? best(p.food) : [at(0, 40), at(80, 40)];
      await swipe(...want);
      await T.sleep(800);
      if (!show.cut(p.food, me)) return { error: `halves: swiped food ${p.food + 1}, the server has no cut` };
      if (role === 'good' && show.share(p.food, me) !== 50) return { error: `halves: the best cut of food ${p.food + 1} gave ${show.share(p.food, me)}` };
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
