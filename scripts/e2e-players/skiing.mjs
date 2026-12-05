// skiing: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Slalom: hold the left or right half to carve, let go to tuck. 'good' skis like the skill test's strong skier: it asks the
// game's own controller (window.__skiing.strong(): look at the next gates, start each turn early, tuck between them) what to
// hold, and reacts 100 game-ms late. 'poor' skis like the skill test's newcomer (the game's makeWeak(): 300 +- 80 ms to
// notice each gate, aims at the centre with an error of 15 u, starts late). 'idle' never touches the screen (it tucks straight down the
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

  // Everything is timed from the game's own clock (d.t(), ms), not from the wall clock, so a slow or busy page
  // changes nothing about what the player decides: one decision per 1/60 s game step it sees, applied `lag` game ms later.
  const STEP = 1000 / 60;
  const lag = role === 'good' ? 100 : 0; // the poor player's reaction time is inside its own policy
  const decisions = []; // { t, want } not yet applied
  let applied = 0;
  let lastT = -1;
  const person = role === 'poor' ? dbg().makeWeak() : null;
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    const s = d.state;
    if (s.finished) break;
    const t = d.t();
    if (t >= lastT + STEP * 0.9) {
      lastT = t;
      let want;
      if (person) want = person(s, s.gates);
      else {
        // what it has decided and not yet applied, one entry per step of the wait ahead (the controller plans round them)
        const pending = decisions.map((q) => q.want);
        want = d.strong({}, pending);
      }
      decisions.push({ t, want });
    }
    while (decisions.length > 0 && decisions[0].t <= t - lag) applied = decisions.shift().want;
    hold(applied);
    await T.sleep(6);
  }
  hold(0);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
