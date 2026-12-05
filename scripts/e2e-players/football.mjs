// football (Penalty Save): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Twelve shots on a shared schedule. 'good' is the skill test's strong player and 'poor' its weak one: they read the game's
// debug object (`shot()`: the true crossing point, the kick time, the run-up's hint) and dive with the test's
// reaction times and aim errors; 'idle' never touches the screen (and the phone still sends one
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
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'football: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  // The skill test's two players (test/minigames/football.test.ts), timed from the game clock:
  //   good (strong): 180 +- 40 ms after the kick, error sd 12 u; on a fast shot (flight under 560 ms) it reads the
  //     run-up instead: commits at 80 +- 30 ms to the side the run-up leans, and is wrong when the run-up lies.
  //   poor (weak): 250 +- 80 ms after the kick, error sd 30 u.
  const KEEPER_X = 180;
  let handled = -1;
  let at = -1;
  let aim = null;
  while (!T.gone() && Date.now() < deadline) {
    const d = dbg();
    if (!d) break;
    const s = d.shot();
    if (!s) break; // the last shot has crossed
    if (s.k !== handled) {
      if (at < 0 || aim === null || aim.k !== s.k) {
        let dt = role === 'good' ? 180 + gauss() * 40 : 250 + gauss() * 80;
        let ax = s.x;
        if (role === 'good' && s.flight < 560) {
          dt = 80 + gauss() * 30;
          if (s.hint !== (s.x < KEEPER_X ? -1 : 1)) ax = 2 * KEEPER_X - s.x;
        }
        const sd = role === 'good' ? 12 : 30;
        aim = { k: s.k, x: ax + gauss() * sd, y: s.y + gauss() * sd, at: s.kickAt + Math.max(20, dt) };
        at = aim.at;
      }
      if (d.t() >= aim.at) {
        handled = s.k;
        if (d.t() < s.crossAt - 20) {
          T.down(1, aim.x, aim.y);
          await T.sleep(30);
          T.up(1, aim.x, aim.y);
        }
      }
    }
    await T.sleep(8);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
