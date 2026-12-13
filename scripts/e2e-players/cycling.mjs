// cycling: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Bike Race: one throttle (hold anywhere) on a winding road, each stretch of which has a comfortable speed. 'good' rides the
// careful line: it holds only while it could still brake in time for every stretch ahead (the same rule as carefulHold in
// src/minigames/cycling/logic.ts), to 97% of the comfortable speed. 'poor' is the newcomer: it decides 160 ms late and
// gives each bend more room (88% and 10 px to spare), so it is slower but does not crash. 'idle' never touches the screen
// and does not finish (a did-not-finish score of 44 001 and more).

export const game = {
  ms: 40000,
  dir: 'lower',
  dnf: true,
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__cycling', stage: '__cyclingStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return score > 44000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  const dbg = () => window.__cycling;
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'cycling: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  const V_MAX = 140, ACCEL = 117, DRAG = 117, DT = 1 / 60; // mirrors logic.ts
  const rider = role === 'good' ? { margin: 0.97, lead: 0, late: 0 } : { margin: 0.88, lead: 10, late: 160 };
  const careful = (s) => {
    const vs = s.track.vs;
    const v = Math.min(V_MAX, s.v + ACCEL * DT);
    for (let ahead = 0; ahead < 320; ahead += 2) {
      const limit = vs[Math.min(vs.length - 1, Math.floor(s.dist + ahead))] * rider.margin;
      if (v <= limit) continue;
      if (ahead === 0 || (v * v - limit * limit) / (2 * DRAG) + rider.lead + v * DT > ahead) return false;
    }
    return true;
  };

  let down = false;
  const hold = (want) => {
    if (want && !down) {
      T.down(1, 180, 420);
      down = true;
    } else if (!want && down) {
      T.up(1, 180, 420);
      down = false;
    }
  };

  const seen = []; // [wall ms, decision]: the rider acts on what it decided `late` ms ago
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.finished) break;
    const now = Date.now();
    seen.push([now, careful(s)]);
    while (seen.length > 1 && seen[1][0] <= now - rider.late) seen.shift();
    hold(seen[0][1]);
    await T.sleep(20);
  }
  hold(false);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
