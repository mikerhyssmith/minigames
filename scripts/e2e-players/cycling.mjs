// cycling: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Keirin: one throttle (hold anywhere). 'good' rides like the skill test's strong rider: feathers the throttle to
// sit behind the pacer (looking ahead when the tell shows) and launches when the flag turns to GO. 'poor' plays the
// skill test's weak rider, timed from the game clock, as the round-2 critic rode: it reacts 350 +- 100 ms late to
// what it sees, ignores the tell, holds when it sees itself behind the green and lets go when it sees itself in it
// (no look-ahead, so it arrives with closing speed), waits at the bell for GO, holds, and eases for about 0.9 s at
// LEGS LOW, and eases at LEGS GONE. 'idle' never touches the screen (the phone still sends its did-not-finish result).

export const game = {
  ms: 44000,
  dir: 'lower',
  dnf: true,
  mid: 12000,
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

  const seen = []; // [game ms, gap, go, low] as the rider saw it
  let decidedAt = -1e9; // the good rider decides every 160 to 360 ms, like the skill test's strong rider (a press costs stamina)
  let held = false;
  let easeUntil = -1;
  let wasLow = false;
  const sym = () => Math.random() * 2 - 1;
  const wantHold = () => {
    const d = dbg();
    const s = d.state;
    if (role === 'good') {
      if (s.actTwo) return d.reach().go;
      if (d.t() - decidedAt < 160 + 200 * Math.random()) return held;
      decidedAt = d.t();
      // hold while the gap left after letting go (closing speed over the zone's settling) stays in the zone
      const vp = d.tell() ? d.pacerSpeedAhead(600) : d.pacerSpeed();
      const rel = s.speed - vp;
      held = rel <= 0 ? d.gap() - rel * 0.5 > 1.5 : d.gap() - (rel + 0.8) ** 2 / 1.1 > 1.0;
      return held;
    }
    // poor: the weak rider
    const t = d.t();
    seen.push([t, d.gap(), s.actTwo && d.reach().go, s.holding && s.stamina < 30]);
    const delay = 350 + sym() * 100;
    while (seen.length > 2 && seen[1][0] <= t - delay) seen.shift();
    const v = seen[0];
    if (s.legs) return false;
    if (s.actTwo) {
      if (!v[2]) return false;
      if (v[3] && !wasLow) easeUntil = t + 900 + sym() * 300;
      wasLow = v[3];
      return t >= easeUntil;
    }
    return v[1] > 5;
  };

  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.finished) break;
    hold(wantHold());
    await T.sleep(25);
  }
  hold(false);
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
