// skiing: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Slalom: hold the left or right half to carve, let go to tuck. 'good' skis like the skill test's strong skier: it asks the
// game's own controller (window.__skiing.strong(): look at the next gates, start each turn early, tuck between them) what to
// hold, and reacts about 100 ms late. 'poor' skis like the weak one: it steers for the centre of the next gate, holds
// until it is lined up and sees everything 300 ms late. 'idle' never touches the screen (it tucks straight down the
// middle and misses most gates; the phone still sends its result when it crosses the line).
//
// No `dnf` here: a skier who never turns still crosses the line (a finisher, with 2 s on the clock for every gate missed),
// so "the idle player should not finish" is not a rule of this game; the e2e's generic Did-not-finish check assumes a
// score above the round's length is a did-not-finish, and here that is a score of 200 000 and more.

export const game = {
  ms: 45000,
  dir: 'lower',
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__skiing', stage: '__skiingStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return score >= 200000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__skiing;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'skiing: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  let side = 0;
  const hold = (want) => {
    if (want === side) return;
    if (side !== 0) T.up(1, side < 0 ? 90 : 270, 450);
    if (want !== 0) T.down(1, want < 0 ? 90 : 270, 450);
    side = want;
  };

  // what the player decided and when, so that it acts on it `lag` ms later
  const lag = role === 'good' ? 100 : 300;
  const queue = [];
  let applied = 0;
  const weak = (s, gates) => {
    const g = gates[s.next];
    if (!g || g.d - s.d > 450) return 0;
    const stop = s.x + s.vx * 0.3 + 0.4 * ((s.vx * Math.abs(s.vx)) / 1000);
    return stop < g.cx - 40 ? 1 : stop > g.cx + 40 ? -1 : 0;
  };
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    const s = d.state;
    if (s.finished) break;
    const now = Date.now();
    let want;
    if (role === 'good') {
      // what it has decided and not yet done, one entry per 1/60 s step of the wait ahead
      const pending = [];
      const n = Math.round(lag / (1000 / 60));
      for (let k = 0; k < n; k++) {
        const due = now + k * (1000 / 60) - lag;
        let h = 0;
        for (const q of queue) if (q.at <= due) h = q.want;
        pending.push(h);
      }
      want = d.strong({}, pending);
    } else want = weak(s, d.state.gates);
    queue.push({ at: now, want });
    while (queue.length > 1 && queue[1].at <= now - lag) queue.shift();
    if (queue[0].at <= now - lag || applied === 0) {
      hold(queue[0].want);
      applied++;
    }
    await T.sleep(20);
  }
  hold(0);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
