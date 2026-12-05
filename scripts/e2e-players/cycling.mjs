// cycling: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Keirin: one throttle (hold anywhere). 'good' rides like the skill test's strong rider: feathers the throttle to
// sit in the middle of the green zone behind the pacer (looking ahead when the tell shows) and launches when the
// reach flag turns green. 'poor' holds whenever it is more than 2 m back, eases when closer than 1.5 m or already faster than the pacer, and sprints
// from the bell. 'idle' never touches the screen (the phone still sends its did-not-finish result at time-up).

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

  let weak = false;
  let bestReach = 0;
  const wantHold = () => {
    const d = dbg();
    const s = d.state;
    if (role === 'good') {
      if (s.actTwo) {
        const r = d.reach();
        if (r.at > bestReach) bestReach = r.at;
        return r.green || r.at < bestReach - 1;
      }
      // hold while the gap left after letting go (closing speed over the draft's 0.55 m/s^2) stays in the zone
      const vp = d.tell() ? d.pacerSpeedAhead(600) : d.pacerSpeed();
      const rel = s.speed - vp;
      return rel <= 0 ? d.gap() - rel * 0.5 > 1.5 : d.gap() - (rel + 0.8) ** 2 / 1.1 > 1.0;
    }
    if (s.actTwo) return true;
    const gap = d.gap();
    if (gap > 2) weak = true;
    else if (gap < 1.5) weak = false;
    if (s.speed > d.pacerSpeed() + 0.5) return false; // already faster than the pacer: no need
    return weak;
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
