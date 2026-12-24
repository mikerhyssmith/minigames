// goodboy (Good Boy): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' catches every treat and leaves every cucumber; 'poor' swipes towards everything; 'idle' never touches
// (and is paid for each cucumber it lets past).

export const game = {
  ms: 40000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__goodboy', stage: '__goodboyStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__goodboy) {
    if (Date.now() > deadline) return { error: 'goodboy: no debug object' };
    await T.sleep(50);
  }
  const { throws, pupil } = window.__goodboy;
  for (const th of role === 'idle' ? [] : throws) {
    while (window.__goodboy && window.__goodboy.t() < th.at + 320) await T.sleep(10);
    if (T.gone() || !window.__goodboy) break;
    if (role === 'good' && !th.treat) continue;
    const [x, y] = { left: [-1, 0], right: [1, 0], up: [0, -1] }[th.dir];
    T.down(1, 180, 440);
    for (let i = 1; i <= 4; i++) {
      await T.sleep(12);
      T.move(1, 180 + x * i * 20, 440 + y * i * 20);
    }
    T.up(1, 180 + x * 80, 440 + y * 80);
    // A phone this slow to swipe (or one still spitting out a cucumber) may miss the odd one.
    const got = pupil.results.get(th.index);
    if (got && got.kind !== 'held' && got.dir !== th.dir) return { error: `goodboy: a swipe ${th.dir} at throw ${th.index + 1} was read as ${got.dir}` };
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
