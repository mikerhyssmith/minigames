// rugby: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Breakaway: a relative sideways drag. 'good' plays like the skill test's strong player: it watches the defender it will
// meet, and when he is about 0.19 s from contact it steps to the widest gap (reacting 200 ms late, a step error of sd 10
// u). 'poor' plays like the weak one: steps early (0.32 s out), towards the nearer side, reacting 350 ms late with a step
// error of sd 25 u, and a second correction. 'idle' never touches the screen (the phone still sends its final result at
// time-up). Timings come from the game clock (window.__rugby.t()), not from when a frame ran.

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
    ? { trig: 0.19, trigSd: 0.05, reactMs: 200, reactSd: 50, stepSd: 10 }
    : { trig: 0.32, trigSd: 0.1, reactMs: 350, reactSd: 100, stepSd: 25, again: 0.23, againSd: 0.07, clear: 100 };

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

  const hist = []; // { t, list } snapshots of the defenders on the game clock
  const engaged = new Map();
  let goalX = null; // where the current step is taking him
  let lastSteps = -1;
  while (!T.gone() && Date.now() < deadline) {
    await T.sleep(4);
    const d = dbg();
    if (!d || !d.state) continue;
    const s = d.state;
    if (s.mode === 'over') break;
    if (s.steps === lastSteps) continue; // one look, and one drag, per frame that ran steps
    const ran = lastSteps < 0 ? 1 : Math.min(6, s.steps - lastSteps);
    lastSteps = s.steps;
    const room = CAP_STEP * ran; // each step of the next frame takes up to the cap from what the finger moves
    const info = d.defenders();
    const t = s.t;
    hist.push({ t, list: info.list.map((q) => ({ id: q.id, x: q.x, y: q.y, passed: q.passed })) });
    while (hist.length > 60) hist.shift();
    if (s.mode !== 'run') {
      goalX = null;
      continue;
    }
    const r = info.runner;
    if (goalX !== null) {
      const rest = goalX - r.x;
      if (Math.abs(rest) < 0.6) goalX = null;
      else {
        drag(Math.max(-room, Math.min(room, rest)));
        continue;
      }
    }
    let best = null;
    let bd = 1e9;
    for (const q of info.list) {
      if (q.passed || q.y < r.y) continue;
      const dist = Math.hypot(q.x - r.x, q.y - r.y);
      if (dist < bd) {
        bd = dist;
        best = q;
      }
    }
    if (!best) continue;
    let e = engaged.get(best.id);
    if (!e) {
      e = { n: 0, trig: P.trig + gauss() * P.trigSd, react: Math.max(60, P.reactMs + gauss() * P.reactSd), done: false };
      engaged.set(best.id, e);
    }
    const tte = Math.max(0, bd - 22) / Math.max(80, r.speed + best.speed);
    if (e.done || tte > e.trig) continue;
    if (best.fixed && Math.abs(best.x - r.x) > 34) {
      e.done = true;
      continue;
    }
    e.n++;
    if (e.n >= (P.again ? 2 : 1)) e.done = true;
    else e.trig = P.again + gauss() * P.againSd;
    // what he saw `react` ms ago
    let snap = hist[0];
    for (const h of hist) if (h.t <= t - e.react) snap = h;
    const live = snap.list.filter((q) => !q.passed);
    const full = (id) => info.list.find((z) => z.id === id);
    const where = (q) => {
      const f = full(q.id);
      if (!f) return q.x;
      const closing = 190 + f.speed * Math.cos(f.a);
      const tc = Math.max(0, (q.y - r.y) / Math.max(60, closing));
      return q.x + Math.sin(f.a) * f.speed * tc;
    };
    let goal;
    if (role === 'good') {
      const walls = [20, ...live.map(where).sort((p, q) => p - q), 340];
      let bg = null;
      for (let i = 0; i + 1 < walls.length; i++) {
        const w = walls[i + 1] - walls[i] - (i === 0 || i + 2 === walls.length ? 25 : 0);
        if (!bg || w > bg.w) bg = { w, mid: (walls[i] + walls[i + 1]) / 2 };
      }
      goal = bg.mid;
    } else {
      const tgt = live.find((q) => q.id === best.id) ?? best;
      const tx = where(tgt);
      const side = r.x === tx ? (r.x < 180 ? -1 : 1) : Math.sign(r.x - tx);
      goal = tx + side * P.clear;
    }
    goal = Math.max(45, Math.min(315, goal));
    goalX = Math.max(25, Math.min(335, goal + gauss() * P.stepSd));
    drag(Math.max(-room, Math.min(room, goalX - r.x)));
  }
  if (down) T.up(1, fx, FY);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
