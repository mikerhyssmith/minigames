// sneak (Sneak Peek): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Three phones, so two drawings each. 'good' draws and names every drawing; 'poor' draws and always guesses
// wrong, so it scores only what its own drawings earn; 'idle' never touches the screen, so its paper is blank
// and is not shown.

export const game = {
  ms: 168000,
  dir: 'higher',
  mid: 12000,
  order: [['good', 'poor', 'idle']],
  sports: { debug: '__sneak', stage: '__sneakStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__sneak;
  const deadline = Date.now() + 183000;
  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'sneak: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const show = dbg().show;
  const tap = async (r) => {
    T.down(1, r.x + r.w / 2, r.y + r.h / 2);
    await T.sleep(60);
    T.up(1, r.x + r.w / 2, r.y + r.h / 2);
    await T.sleep(60);
  };
  const line = async (sheet, points) => {
    T.down(1, sheet.x + points[0][0] * sheet.w, sheet.y + points[0][1] * sheet.h);
    for (const [x, y] of points) {
      T.move(1, sheet.x + x * sheet.w, sheet.y + y * sheet.h);
      await T.sleep(20);
    }
    T.up(1, sheet.x + points.at(-1)[0] * sheet.w, sheet.y + points.at(-1)[1] * sheet.h);
    await T.sleep(40);
  };

  let drawn = -1;
  let guessed = -1;
  while (role !== 'idle' && !T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    const p = dbg().phase();
    if (p.kind === 'draw' && p.turn > drawn) {
      drawn = p.turn;
      await T.sleep(p.turn > 0 ? 1900 : 300); // the sheet slides in
      const { sheet, done, fill } = dbg().spots();
      await line(sheet, Array.from({ length: 31 }, (_, i) => [0.5 + 0.3 * Math.cos(i * 0.21), 0.5 + 0.3 * Math.sin(i * 0.21)]));
      await tap(fill);
      await tap(sheet);
      await T.sleep(900);
      const ink = show.ink(p.turn, me); // what came back from the server
      const kinds = ink.strokes.map((s) => (s.fill ? 'fill' : 'line')).join();
      if (kinds !== 'line,fill') return { error: `sneak: turn ${p.turn + 1} should hold a line and a fill, the stream has ${kinds}` };
      await tap(done);
      await T.sleep(700);
      if (!show.isDone(p.turn, me)) return { error: `sneak: Done did not reach the server in turn ${p.turn + 1}` };
    }
    if (p.kind === 'guess' && p.slot > guessed) {
      guessed = p.slot;
      const slot = show.slots[p.slot];
      if (slot.player !== me) {
        await T.sleep(1500);
        const right = slot.options.indexOf(slot.word);
        await tap(dbg().spots().answers[role === 'good' ? right : (right + 1) % 4]);
        await T.sleep(700);
        const got = show.guessesAt(p.slot).get(me);
        if (!got) return { error: `sneak: the guess at drawing ${p.slot + 1} did not reach the server` };
        if (got.right !== (role === 'good')) return { error: `sneak: the button tapped at drawing ${p.slot + 1} was not the word it showed` };
      }
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
