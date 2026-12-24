// quickfire (Quick Fire): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' answers everything right, 'poor' only the first question, 'idle' never touches the screen.

export const game = {
  ms: 153000,
  dir: 'higher',
  mid: 5000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__quiz', stage: '__quizStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${Math.min(10, Math.floor(score / 1000))} right`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__quiz;
  const deadline = Date.now() + 168000;
  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'quickfire: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const show = dbg().show;
  const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const tap = async (at) => {
    T.down(1, at.x, at.y);
    await T.sleep(60);
    T.up(1, at.x, at.y);
  };
  let done = -1;
  while (role !== 'idle' && !T.gone() && Date.now() < deadline) {
    if (!dbg()) break; // the game has left the screen
    const p = dbg().phase();
    if (p.kind !== 'ask' || p.q <= done) {
      await T.sleep(60);
      continue;
    }
    done = p.q;
    await T.sleep(500);
    const question = show.questions[p.q];
    const right = role === 'good' || p.q === 0;
    await tap(centre(dbg().spots()[right ? question.right : (question.right + 1) % 4]));
    await T.sleep(700);
    const got = show.answersTo(p.q).get(me);
    if (!got) return { error: `quickfire: the answer to question ${p.q + 1} did not reach the server` };
    if (got.right !== right) return { error: `quickfire: the button tapped at question ${p.q + 1} was not the answer it showed` };
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
