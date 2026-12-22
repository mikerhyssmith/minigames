// doodle (Foldover): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Three phones, so everyone works on every picture and the vote goes to the best single section.
// 'good' draws and does not vote; 'poor' draws and votes for a section of the good player's; 'idle' never
// touches the screen, so every turn and the vote run to their full time.

export const game = {
  ms: 163000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor', 'idle']],
  sports: { debug: '__doodle', stage: '__doodleStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} pts`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__doodle;
  const deadline = Date.now() + 178000;
  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'doodle: no debug object' };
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
  let voted = false;
  while (role !== 'idle' && !T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    const p = dbg().phase();
    if (p.kind === 'draw' && p.turn > drawn) {
      drawn = p.turn;
      await T.sleep(p.turn > 0 ? 1900 : 300); // the sheet slides in
      const { sheet, undo, done, fill } = dbg().spots();
      const wave = Array.from({ length: 30 }, (_, i) => [0.1 + (0.8 * i) / 29, 0.5 + 0.35 * Math.sin(i / 2)]);
      await line(sheet, wave);
      await line(sheet, [[0.2, 0.1], [0.8, 0.9]]);
      await tap(undo);
      await T.sleep(900);
      const ink = show.ink(p.turn, me); // what came back from the server
      if (ink.strokes.length !== 1 || ink.undos !== 1) return { error: `doodle: turn ${p.turn + 1} should hold one line after an undo, the stream has ${ink.strokes.length} (${ink.undos} undone)` };
      if (ink.strokes[0].points.length < 40) return { error: `doodle: the line arrived with only ${ink.strokes[0].points.length / 2} points` };
      // One tap of the fill colours a shape in; dragging in fill mode draws a line and puts the pen back.
      await tap(fill);
      await tap({ x: sheet.x + sheet.w * 0.5, y: sheet.y + sheet.h * 0.93, w: 0, h: 0 });
      await line(sheet, [[0.1, 0.05], [0.5, 0.06], [0.9, 0.05]]);
      await T.sleep(900);
      const kinds = ink.strokes.map((s) => (s.fill ? 'fill' : 'line')).join();
      if (kinds !== 'line,fill,line') return { error: `doodle: turn ${p.turn + 1} should hold a line, a fill and a line, the stream has ${kinds}` };
      await tap(done);
      await T.sleep(700);
      if (!show.isDone(p.turn, me)) return { error: `doodle: Done did not reach the server in turn ${p.turn + 1}` };
    }
    if (p.kind === 'vote' && role === 'poor' && !voted) {
      voted = true;
      await T.sleep(500);
      const good = show.ids[0]; // Mum joins first and plays well
      const slot = show.plan.slots.find((s) => s.player === good).index;
      await tap(dbg().spots().cells.find((c) => c.pick === slot).rect);
      await T.sleep(700);
      if (!show.hasVoted(me)) return { error: 'doodle: the vote did not reach the server' };
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
