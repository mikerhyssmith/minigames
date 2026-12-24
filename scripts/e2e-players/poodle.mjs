// poodle (Poodle Parlour): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' clips in rows and lifts the clippers over the white fur; 'poor' runs them down the two sides and once
// halfway across the middle, into the white; 'idle' never touches the screen.

export const game = {
  ms: 41000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__poodle', stage: '__poodleStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.round(score / 10)}% neat`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__poodle) {
    if (Date.now() > deadline) return { error: 'poodle: no debug object' };
    await T.sleep(50);
  }
  const { mine, spot, echoed, phase } = window.__poodle;
  const W = 72;
  const H = 88;
  const keep = mine.coat.keep;
  let down = false;
  const lift = () => {
    if (down) T.up(1, 0, 0);
    down = false;
  };
  const go = async (x, y) => {
    const p = spot(x, y);
    if (down) T.move(1, p.x, p.y);
    else T.down(1, p.x, p.y);
    down = true;
    await T.sleep(16);
  };
  const near = (cx, cy) => {
    for (let y = cy - 5; y <= cy + 5; y++) for (let x = cx - 5; x <= cx + 5; x++) if (x >= 0 && y >= 0 && x < W && y < H && keep[y * W + x] && (x - cx) ** 2 + (y - cy) ** 2 <= 30) return true;
    return false;
  };
  if (role === 'good') {
    for (let y = 2, row = 0; y < H && phase().kind === 'trim'; y += 4, row++) {
      for (let i = 0; i < W; i += 4) {
        const x = row % 2 ? W - 1 - i : i;
        if (near(x, y)) lift();
        else await go(x, y);
      }
      lift();
    }
  } else if (role === 'poor') {
    for (const x of [8, 64]) {
      for (let y = 4; y < H; y += 3) await go(x, y);
      lift();
    }
    for (let x = 4; x < W / 2; x += 3) await go(x, 50);
    lift();
  }
  if (role !== 'idle') {
    const until = Date.now() + 3000;
    while (echoed() < mine.text.length && Date.now() < until) await T.sleep(50);
    if (echoed() !== mine.text.length) return { error: `poodle: ${mine.text.length} characters of cuts were made, ${echoed()} came back from the server` };
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
