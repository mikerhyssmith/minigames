// sprint: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs three races on the shared schedule (src/minigames/sprint/logic.ts: windows at 500 + 14000 k, set 1500 in,
// the gun 800 to 1500 after set, seeded). It says where it is while it runs (['g', lane, decimetres, pose], volatile)
// and, at each line, ['f', race, ms, total], the message the phones fold into their strips. Race times are
// the bot's own habit: a strong one runs 8.6 to 9.8 s a race, a weak one 9.8 to 11.2 s; one in twenty does not finish
// (the cut-off, 10.5 s plus 150 ms a metre left). Self-contained: the constants mirror logic.ts.

const RACES = 3;
const WINDOW = 14000;
const FIRST = 500;
const SET_AFTER = 1500;
const GUN_MIN = 800;
const GUN_SPAN = 700;
const CUTOFF = 10500;
const POSE = { marks: 0, set: 1, start: 2, run: 3, dip: 5, cheer: 7, slump: 8 };

// mulberry32, as src/shared/rng.ts, so the guns fall where every phone says.
function rngOf(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return next;
}

export function guns(seed) {
  const next = rngOf(seed);
  const out = [];
  for (let k = 0; k < RACES; k++) {
    const start = FIRST + k * WINDOW;
    out.push({ start, set: start + SET_AFTER, gun: start + SET_AFTER + GUN_MIN + Math.floor(next() * (GUN_SPAN + 1)) });
  }
  return out;
}

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.5;
  const score = (strong ? randInt(8600, 9800) : randInt(9800, 11200)) * 3;
  // The bot hands its result in itself, after the last line; this is only the fallback.
  return { at: durationMs - 200, score, progress: 1 };
}

const T0 = 1600;
// Metres at tau ms into the run when the run takes `run` ms: a smooth drive, exactly 100 m at the end.
function distance(tau, run) {
  const f = (x) => x / 1000 - (T0 / 1000) * (1 - Math.exp(-x / T0));
  return Math.max(0, (100 * f(tau)) / f(run));
}

export function sender({ plan: p, seed, ids, me, end }) {
  const sched = guns(seed);
  const lane = Math.max(0, ids.indexOf(me));
  const rand = (a, b) => a + Math.random() * (b - a);
  // The three race times: the plan's total, shared out with some variation; one in twenty races is not finished.
  const mean = p.score / RACES;
  const times = [mean + rand(-500, 500), mean + rand(-500, 500), 0];
  times[2] = p.score - times[0] - times[1];
  const races = times.map((ms) => {
    const dnf = Math.random() < 0.05;
    const react = Math.round(rand(150, 330));
    return { ms: dnf ? CUTOFF + Math.round(rand(300, 3500)) : Math.round(ms), dnf, react, cheer: Math.random() < 0.5 };
  });
  let total = 0;
  const sent = [false, false, false];
  const sendFor = (k, say) => {
    if (sent[k]) return;
    sent[k] = true;
    total += races[k].ms;
    say(['f', k + 1, races[k].ms, total]);
    if (k === RACES - 1) end?.(total, 1);
  };
  return {
    tick(elapsed, say) {
      for (let k = 0; k < RACES; k++) {
        const sc = sched[k];
        if (elapsed < sc.start - 200 || elapsed > sc.start + WINDOW) continue;
        const r = races[k];
        const gun = sc.gun;
        const since = elapsed - gun - r.react;
        let d = 0;
        let code = elapsed < sc.set ? POSE.marks : POSE.set;
        if (!r.dnf) {
          const run = r.ms - r.react;
          if (since >= 0) {
            d = distance(Math.min(since, run), run);
            code = since < 180 ? POSE.start : POSE.run;
            if (since >= run) {
              const after = since - run;
              d = 100 + Math.min(7, 7 * (Math.min(after, 1200) / 1200) * (1 - 0.5 * Math.min(after, 1200) / 1200) * 1.4);
              code = after < 400 ? POSE.dip : r.cheer ? POSE.cheer : POSE.slump;
              if (after >= 0) sendFor(k, say);
            }
          }
        } else if (since >= 0) {
          const run = CUTOFF - r.react;
          const m = Math.min(90, distance(Math.min(since, run), run * 1.6));
          d = m;
          code = POSE.run;
          if (elapsed >= gun + CUTOFF) {
            code = POSE.slump;
            sendFor(k, say);
          }
        }
        if (elapsed <= sc.start + WINDOW) say(['g', lane, Math.round(d * 10), code], true);
      }
    },
    finish(say) {
      for (let k = 0; k < RACES; k++) if (!sent[k]) sendFor(k, say);
    },
    result() {
      return { score: Math.round(races.reduce((n, r) => n + r.ms, 0)), progress: 1 };
    },
  };
}
