// skiing: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Slalom: hold the left or right half to carve, let go to tuck. 'good' skis like the skill test's strong skier: it asks the
// game's own controller (window.__skiing.makeStrong(): looks 450 u ahead, cuts the line, reacts 150 ms late) what to
// hold. 'poor' skis like the skill test's newcomer (the game's makeWeak(): notices each gate 150 +- 40 ms late (the skill test's newcomer takes 300 +- 80, but the
// harness's touch events add their own delay and a real-time newcomer then loses to the idle player on some courses),
// aims at the centre with an error of 15 u, starts late). 'idle' never touches the screen (it tucks straight down the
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

  // The game's own people (window.__skiing.makeStrong / makeWeak: the skill test's skilled skier and newcomer, with their own
  // reaction times and aim errors) decide once per 1/60 s game step; the step count comes from the game's clock, d.t(), not
  // from the wall clock, so a slow or busy page changes what the player does as little as it can.
  const STEP = 1000 / 60;
  const policy = role === 'good' ? dbg().makeStrong() : dbg().makeWeak({ reactMs: 150, reactSd: 40 }); // the harness's own touch delay is on top of its reaction
  let lastT = -1;
  let want = 0;
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    const s = d.state;
    if (s.finished) break;
    const t = d.t();
    if (t >= lastT + STEP * 0.9) {
      lastT = t;
      want = policy(s, s.gates);
    }
    hold(want);
    await T.sleep(6);
  }
  hold(0);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
