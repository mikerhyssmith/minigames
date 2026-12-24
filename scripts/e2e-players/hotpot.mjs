// hotpot (Hot Pot): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'poor' adds 1 and 'idle' nothing, so 'good' can add all the pot has room for beside them without it ever
// boiling over. A pot takes at least 3 chillies among three players, so good > poor > idle on every seed.

export const game = {
  ms: 68000,
  dir: 'higher',
  mid: 12000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__hotpot', stage: '__hotpotStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} ${score === 1 ? 'chilli' : 'chillies'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 84000;
  while (!T.started()) await T.sleep(50);
  while (!window.__hotpot) {
    if (Date.now() > deadline) return { error: 'hotpot: no debug object' };
    await T.sleep(50);
  }
  const me = window.__play.playerId;
  const { pot, phase, spots } = window.__hotpot;
  const tap = async (i) => {
    const b = spots()[i];
    T.down(1, b.x + b.w / 2, b.y + b.h / 2);
    await T.sleep(50);
    T.up(1, b.x + b.w / 2, b.y + b.h / 2);
  };
  let done = -1;
  while (role !== 'idle' && !T.gone() && window.__hotpot && Date.now() < deadline) {
    const p = phase();
    if (p.kind === 'pick' && p.pot > done) {
      done = p.pot;
      await T.sleep(600);
      const want = role === 'good' ? Math.min(5, pot.limits[p.pot] - 1) : 1;
      if (role === 'good') { // a change of mind counts
        await tap(0);
        await T.sleep(300);
      }
      await tap(want);
      await T.sleep(800);
      if (pot.pick(p.pot, me) !== want) return { error: `hotpot: added ${want} to pot ${p.pot + 1}, the server has ${pot.pick(p.pot, me)}` };
    }
    await T.sleep(60);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
