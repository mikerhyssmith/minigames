// football (Penalty Save): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Twelve shots on a shared schedule. 'good' reads the game's debug object (`shot()`: the true crossing point and
// the kick time) and dives to the shadow's end soon after the kick, with a small error; 'poor' dives late and
// wide (about the weak player of the skill test); 'idle' never touches the screen (and the phone still sends one
// result per shot).

export const game = {
  ms: 40000,
  dir: 'higher',
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__football', stage: '__footballStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  const n = Math.floor(score / 10000);
  return `${n} ${n === 1 ? 'save' : 'saves'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__football;
  const deadline = Date.now() + 60000;
  const rnd = () => Math.random();
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'football: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  let handled = -1;
  let wait = 0;
  const sd = role === 'good' ? 9 : 28;
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    if (!d) break;
    const s = d.shot();
    if (!s) break; // the last shot has crossed
    if (s.k !== handled) {
      if (wait === 0 || wait < 0) wait = role === 'good' ? 90 + rnd() * 50 : 240 + rnd() * 60; // ms after the kick
      if (d.t() >= s.kickAt + wait) {
        handled = s.k;
        wait = 0;
        if (d.t() < s.crossAt - 20) {
          const x = s.x + gauss() * sd;
          const y = s.y + gauss() * sd;
          T.down(1, x, y);
          await T.sleep(30);
          T.up(1, x, y);
        }
      }
    }
    await T.sleep(8);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
