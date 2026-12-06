// rugby: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Breakaway: a relative sideways drag. 'good' plays like the skill test's strong player: it waits for a defender's arrow to
// turn red (he has committed), reacts 200 +- 50 ms later and swipes to the nearest clear air round every defender (step
// error sd 10 u). 'poor' plays like the weak one: reacts 250 +- 80 ms late and swipes to the near side of the defender
// that committed, with a step error of sd 25 u. 'idle' never touches the screen (the phone still sends its final result at
// time-up). Timings come from the game clock (the state's t), not from when a frame ran.

export const game = {
  ms: 40000,
  dir: 'higher',
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__rugby', stage: '__rugbyStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  const n = Math.floor(score / 10000);
  return `${n} ${n === 1 ? 'try' : 'tries'}, ${score % 10000} m`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__rugby;
  const deadline = Date.now() + 70000;
  const CAP_STEP = 280 / 60; // the most one game step takes from a drag; a slow frame runs several steps and shares the drag

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'rugby: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  // a seeded source, so the same player makes the same mistakes on a run
  let a = 12345;
  const rand = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const P = role === 'good'
    ? { reactMs: 200, reactSd: 50, stepSd: 10, clear: 56 }
    : { reactMs: 250, reactSd: 80, stepSd: 25, clear: 70 };

  // the finger: a relative drag, so only its movement counts; it goes back to the middle when it nears an edge
  let down = false;
  let fx = 180;
  const FY = 420;
  const press = () => {
    if (!down) {
      fx = 180;
      T.down(1, fx, FY);
      down = true;
    }
  };
  const drag = (du) => {
    press();
    if (fx + du < 30 || fx + du > 330) {
      T.up(1, fx, FY);
      down = false;
      press();
    }
    fx += du;
    T.move(1, fx, FY);
  };

  // where a defender will be when he reaches the runner's row, if he keeps his heading
  const arrival = (r, q) => {
    const tc = Math.max(0, (q.y - r.y) / Math.max(60, 190 + q.speed * Math.cos(q.a)));
    return q.x + Math.sin(q.a) * q.speed * tc;
  };

  const engaged = new Map();
  let rest = 0; // the swipe still to deliver, in two moves
  let lastSteps = -1;
  while (!T.gone() && Date.now() < deadline) {
    await T.sleep(4);
    const d = dbg();
    if (!d || !d.state) continue;
    const s = d.state;
    if (s.mode === 'over') break;
    if (s.steps === lastSteps) continue; // one look per frame that ran steps
    lastSteps = s.steps;
    if (s.mode !== 'run') {
      rest = 0;
      continue;
    }
    const info = d.defenders();
    const r = info.runner;
    const t = s.t;
    if (Math.abs(rest) > 0.01) {
      const m = Math.abs(rest) < 1 ? rest : rest / 2;
      rest -= m;
      drag(m);
      continue;
    }
    for (const q of info.list) {
      if (q.passed || !q.committed || engaged.has(q.id)) continue;
      engaged.set(q.id, { at: q.commitAt + Math.max(60, P.reactMs + gauss() * P.reactSd), done: false });
    }
    for (const q of info.list) {
      const e = engaged.get(q.id);
      if (!e || e.done || q.passed || t < e.at) continue;
      for (const z of info.list) {
        const ze = engaged.get(z.id);
        if (z.committed && ze && t >= ze.at - 60) ze.done = true; // one swipe answers the arrows that are red
      }
      e.done = true;
      let goal;
      if (role === 'good') {
        const live = info.list.filter((z) => !z.passed).map((z) => arrival(r, z));
        let pool = [];
        for (const clear of [P.clear, 44, 36, 30]) {
          const spots = live.flatMap((px) => [px - clear, px + clear]).filter((c) => c >= 45 && c <= 335);
          pool = spots.filter((c) => live.every((px) => Math.abs(c - px) >= clear - 2));
          if (pool.length > 0) break;
        }
        if (pool.length === 0) pool = [r.x];
        goal = pool.reduce((best, c) => (Math.abs(c - r.x) < Math.abs(best - r.x) ? c : best));
      } else {
        const px = arrival(r, q);
        const side = r.x === px ? (r.x < 180 ? -1 : 1) : Math.sign(r.x - px);
        goal = px + side * P.clear;
      }
      goal = Math.max(45, Math.min(335, goal + gauss() * P.stepSd));
      rest = goal - s.tx;
      const m = Math.abs(rest) < 1 ? rest : rest / 2;
      rest -= m;
      drag(m);
      break;
    }
  }
  if (down) T.up(1, fx, FY);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
