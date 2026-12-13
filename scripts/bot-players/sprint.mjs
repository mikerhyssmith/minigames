// sprint: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the one race on the shared gun (src/minigames/sprint/logic.ts: 1000 + 0..1500 ms in, from the seed). It
// says where it is while it runs (['g', lane, decimetres, pose], volatile) and, at the line, ['f', ms], the message
// the phones fold into their strips. A strong bot runs 10 to 11.5 s, a weak one 13.5 to 17 s; one in ten does not
// finish (the round's 20 s, scored by distance as logic.ts does). Self-contained: the constants mirror logic.ts.

const DURATION = 20000;
const GUN_MIN = 1000;
const GUN_SPAN = 1500;
const POSE = { set: 1, run: 3, idle: 6, cheer: 7 };

// mulberry32, as src/shared/rng.ts, so the gun falls where every phone says.
export function gunOf(seed) {
  let a = seed >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const x = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return GUN_MIN + Math.floor(x * (GUN_SPAN + 1));
}

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.5;
  const dnf = rand() < 0.1;
  const ms = dnf ? DURATION + randInt(1000, 6000) : strong ? randInt(10000, 11500) : randInt(13500, 17000);
  // The bot hands its result in itself, at the line; this is only the fallback.
  return { at: durationMs - 200, score: ms, progress: dnf ? 0.8 : 1 };
}

const T0 = 600;
// Metres at tau ms into the run when the run takes `run` ms: a quick pick-up, exactly 100 m at the end.
function distance(tau, run) {
  const f = (x) => x - T0 * (1 - Math.exp(-x / T0));
  return Math.max(0, (100 * f(tau)) / f(run));
}

export function sender({ plan: p, seed, ids, me, end }) {
  const gun = gunOf(seed);
  const lane = Math.max(0, ids.indexOf(me));
  const dnf = p.score >= DURATION;
  const react = 150 + Math.floor(Math.random() * 200);
  const run = dnf ? DURATION - gun - react : p.score; // a runner's time is from the gun, so the run starts `react` late
  const total = dnf ? p.score : Math.round(p.score + react);
  let sent = false;
  return {
    tick(elapsed, sayFn) {
      const since = elapsed - gun - react;
      let d = 0;
      let code = POSE.set;
      if (since >= 0) {
        d = dnf ? Math.min(85, distance(Math.min(since, run), run * 1.35)) : distance(Math.min(since, run), run);
        code = POSE.run;
        if (!dnf && since >= run) {
          d = 100 + Math.min(6, (since - run) / 200);
          code = POSE.cheer;
          if (!sent) {
            sent = true;
            sayFn(['f', total]);
            end?.(total, 1);
          }
        }
      }
      sayFn(['g', lane, Math.round(d * 10), code], true);
    },
    finish(sayFn) {
      if (!dnf && !sent) {
        sent = true;
        sayFn(['f', total]);
      }
    },
    result() {
      return { score: dnf ? p.score : total, progress: dnf ? 0.8 : 1 };
    },
  };
}
