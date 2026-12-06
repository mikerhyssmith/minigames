// sprint: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// Three 100 m races on a shared 15 s schedule. 'good' reads the game's debug object (window.__sprint) and plays the unit
// test's strong rule: it starts on the gun after 180 ms and presses each beat as the state's own `due` time arrives, give
// or take 35 ms (seeded). 'poor' plays its weak rule: three beats in four, up to 60 ms off, a false start one race in
// three, a start 250 to 400 ms after the gun otherwise (seeded). 'idle' never touches the screen (the phone still sends a result for every race).

export const game = {
  ms: 46000,
  dir: 'lower',
  mid: 9000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__sprint', stage: '__sprintStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${(score / 1000).toFixed(2)}s`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports). role is
// 'good', 'poor' or 'idle'. Touch helpers: window.__e2eTouch. Resolve when the game is over, or
// with { error } to fail the test.
export async function play({ role }) {
  const T = window.__e2eTouch;
  // The game clears window.__sprint when the round ends; keep the last object so the loop can finish quietly.
  let lastDbg = null;
  const dbg = () => (lastDbg = window.__sprint ?? lastDbg);
  const deadline = Date.now() + 60000;

  while (!T.started()) await T.sleep(50);
  while (!dbg()) {
    if (Date.now() > deadline) return { error: 'sprint: no debug object' };
    await T.sleep(50);
  }
  if (role === 'idle') {
    while (!T.gone() && Date.now() < deadline) await T.sleep(250);
    return;
  }

  // The poor player is the unit test's weak newcomer with a seeded draw (mulberry32), so it scores the same on every run.
  let seed = 0x5eed1234;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tap = async () => {
    const x = 180, y = 520;
    T.down(1, x, y);
    await T.sleep(12);
    T.up(1, x, y);
  };
  // The press waits for the game's own clock: kit.t, the time the phone itself judges the touch by.
  const at = async (time) => {
    while (!T.gone() && dbg().t() < time) await T.sleep(2);
  };

  let startedRace = -1;
  let lastDue = -1;
  while (!T.gone() && Date.now() < deadline) {
    const s = dbg().state;
    if (s.phase === 'done') break;
    const r = s.race;
    const sc = s.sched[s.k];
    if (r.mode === 'wait') {
      if (startedRace !== s.k && !r.falseStart) {
        startedRace = s.k;
        // good: the unit test's strong rule (reaction 180 ms). poor: its weak rule: a false start one race in three, else a
        // start 250 to 400 ms after the gun.
        const when = role === 'good' ? sc.gun + 180 : rnd() < 1 / 3 ? sc.gun - 20 - rnd() * 180 : sc.gun + 250 + rnd() * 150;
        await at(when);
        if (dbg().state.k === s.k && dbg().state.race.mode === 'wait') await tap();
      }
    } else if (r.mode === 'run' && r.due !== null && r.due !== lastDue) {
      lastDue = r.due;
      if (role === 'good') {
        // the strong rule: +-35 ms of seeded error on every beat, timed from the game clock
        await at(r.due + (rnd() * 2 - 1) * 35);
        if (dbg().state.race.due === r.due) await tap();
      } else if (rnd() < 0.75) {
        // the weak rule: three beats in four, up to 60 ms off the beat
        await at(r.due + (rnd() * 2 - 1) * 60);
        if (dbg().state.k === s.k && dbg().state.race.mode === 'run') await tap();
      }
    }
    await T.sleep(3);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
