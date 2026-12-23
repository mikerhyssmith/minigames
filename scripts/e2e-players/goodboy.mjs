// goodboy (Good Boy): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' follows every treat and leaves every cucumber; 'poor' swipes down at everything; 'idle' never touches.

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
  const { cues, pupil } = window.__goodboy;
  for (const cue of role === 'idle' ? [] : cues) {
    while (window.__goodboy && window.__goodboy.t() < cue.at + 300) await T.sleep(10);
    if (T.gone() || !window.__goodboy) break;
    if (role === 'good' && !cue.treat) continue;
    const act = role === 'good' ? cue.act : 'down';
    const [x, y] = { down: [0, 1], up: [0, -1], roll: [cue.side, 0] }[act];
    T.down(1, 180, 440);
    for (let i = 1; i <= 4; i++) {
      await T.sleep(12);
      T.move(1, 180 + x * i * 20, 440 + y * i * 20);
    }
    T.up(1, 180 + x * 80, 440 + y * 80);
    if (pupil.answers.get(cue.index)?.act !== act) return { error: `goodboy: a swipe for ${act} at cue ${cue.index + 1} was read as ${pupil.answers.get(cue.index)?.act}` };
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
