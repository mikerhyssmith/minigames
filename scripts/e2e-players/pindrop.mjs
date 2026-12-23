// pindrop (Pin Drop): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' puts the pin on the place and locks it, 'poor' slides it well off and never locks, 'idle' does nothing.

export const game = {
  ms: 102000,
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
  const deadline = Date.now() + 117000;
  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'pindrop: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const show = dbg().show;
  const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  // A pixel arena is scaled by a whole number of device px (pixel/canvas.ts) and T fits it to the screen
  // exactly: near enough for a button, not for a place on a map.
  const exact = (at) => {
    const r = T.canvas().getBoundingClientRect();
    const fit = Math.min(r.width / 180, r.height / 320) * devicePixelRatio;
    const k = Math.floor(fit) >= fit * 0.8 ? Math.floor(fit) / fit : 1;
    return { x: 180 + (at.x - 180) * k, y: 320 + (at.y - 320) * k };
  };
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
    await T.sleep(500);
    const { at } = show.questions[p.q];
    const [map, lock] = dbg().spots();
    const w = map.w / 2; // logical units to map px
    const off = role === 'good' ? 0 : at.x > w / 2 ? -45 : 45;
    const to = { x: map.x + (at.x + off) * 2, y: map.y + at.y * 2 };
    // Down somewhere else, then slide to the place.
    const finger = (dx) => exact({ x: to.x + dx, y: to.y });
    const from = finger(at.x > w / 2 ? -40 : 40);
    T.down(1, from.x, from.y);
    for (let i = 1; i <= 8; i++) {
      const step = finger(((8 - i) / 8) * 20);
      T.move(1, step.x, step.y);
      await T.sleep(25);
    }
    const last = finger(0);
    T.up(1, last.x, last.y);
    await T.sleep(700);
    const spot = show.pinsAt(p.q).get(me);
    if (!spot) return { error: `pindrop: the pin of question ${p.q + 1} did not reach the server` };
    if (Math.hypot(spot.x - at.x - off, spot.y - at.y) > 2) return { error: `pindrop: the pin of question ${p.q + 1} is not where the finger let go` };
    if (role === 'good') {
      await tap(centre(lock));
      await T.sleep(600);
      if (!show.isIn(p.q, me)) return { error: `pindrop: the lock of question ${p.q + 1} did not reach the server` };
      if (show.resultOf(p.q, me).points < 900) return { error: `pindrop: a pin on the place got ${show.resultOf(p.q, me).points}` };
    }
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
