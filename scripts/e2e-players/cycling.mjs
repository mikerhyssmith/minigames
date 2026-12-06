// cycling: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Keirin: one throttle (hold anywhere). Since fix 8 act one is legs, not position: the rider is in the pacer's wake and
// each speed-up is a timed event. 'good' plays the skill test's strong rider: answers every speed-up (holds from 250 ms
// after the puff for about 1.1 s), lets go otherwise, and launches when the flag turns to GO. 'poor' plays the weak
// rider, the round-3 critic's first ride: it answers 70% of the speed-ups, 350 +- 100 ms after the puff, holding
// 400 +- 150 ms; at the bell it waits for GO, holds, eases about 0.9 s at LEGS LOW, and eases at LEGS GONE. 'idle' never
// touches the screen: it finishes too, last (everybody finishes), so this game has no `dnf` flag.

export const game = {
  ms: 44000,
  dir: 'lower',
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

  // what the rider has noticed: the puff before a speed-up (one plan per puff), and the flag as it saw it a moment ago
  const seen = []; // [game ms, go, low]
  const rider = role === 'good'
    ? { answer: 1, react: 250, reactJitter: 0, hold: 1100, holdJitter: 0, see: 150, seeJitter: 0 }
    : { answer: 0.7, react: 350, reactJitter: 100, hold: 400, holdJitter: 150, see: 350, seeJitter: 100 };
  let plan = null; // { from, to } game ms of the answer to the puff showing now
  let puffShown = false;
  let easeUntil = -1;
  let wasLow = false;
  const sym = () => Math.random() * 2 - 1;
  const wantHold = () => {
    const d = dbg();
    const s = d.state;
    const t = d.t();
    seen.push([t, s.actTwo && d.reach().go, s.holding && s.stamina < 30]);
    const delay = rider.see + sym() * rider.seeJitter;
    while (seen.length > 2 && seen[1][0] <= t - delay) seen.shift();
    const v = seen[0];
    if (s.legs) return false; // LEGS GONE: EASE OFF
    if (s.actTwo) {
      if (role === 'good') return v[1] || 480 - s.pos < 60;
      if (!v[1]) return false;
      if (v[2] && !wasLow) easeUntil = t + 900 + sym() * 300;
      wasLow = v[2];
      return t >= easeUntil;
    }
    // the puff before a speed-up: a rising edge plans an answer (or, for the weak rider, sometimes none)
    const puff = d.tellNow() > 0;
    if (puff && !puffShown) {
      const from = t + rider.react + sym() * rider.reactJitter;
      plan = Math.random() < rider.answer ? { from, to: from + rider.hold + sym() * rider.holdJitter } : null;
    }
    puffShown = puff;
    return plan !== null && t >= plan.from && t < plan.to;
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
