// sprint: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the one race from the countdown's GO! (game time 0, src/minigames/sprint/logic.ts). It
// says where it is while it runs (['g', lane, decimetres, pose], volatile) and, at the line, ['f', ms], the message
// the phones fold into their strips. A strong bot runs 10 to 11.5 s, a weak one 13.5 to 17 s; one in ten does not
// finish (the round's 20 s, scored by distance as logic.ts does). Self-contained: the constants mirror logic.ts.

const DURATION = 20000;
const POSE = { set: 1, run: 3, dip: 4, idle: 6, cheer: 7 };

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.5;
  const dnf = rand() < 0.1;
  const ms = dnf ? DURATION + randInt(1000, 6000) : strong ? randInt(10000, 11500) : randInt(13500, 17000);
  // The bot hands its result in itself, at the line; this is only the fallback.
  return { at: durationMs - 200, score: ms, progress: dnf ? 0.8 : 1 };
}

// Speed climbs the whole race, as a tapper's does (logic.ts): v(t) ~ 1 - e^(-t / T0), so metres follow x - T0 (1 - e^(-x / T0)),
// scaled to exactly 100 m at the end. The gear (0 to 4) is read from the speed as logic.ts does and sent in the pose code.
const T0 = 2000;
const GEAR_UP = [2.6, 5.2, 7.8, 10.2];
function distance(tau, run) {
  const f = (x) => x - T0 * (1 - Math.exp(-x / T0));
  return Math.max(0, (100 * f(tau)) / f(run));
}
function gearAt(tau, run, held) {
  const v = (distance(tau + 100, run) - distance(tau, run)) * 10; // m/s over the next 100 ms
  let g = held;
  while (g < 4 && v >= GEAR_UP[g]) g++;
  while (g > 0 && v < GEAR_UP[g - 1] - 0.6) g--;
  return g;
}

export function sender({ plan: p, ids, me, end }) {
    const lane = Math.max(0, ids.indexOf(me));
  const dnf = p.score >= DURATION;
  const react = 150 + Math.floor(Math.random() * 200);
  const run = dnf ? DURATION - react : p.score; // a runner's time is from GO, so the run starts `react` late
  const total = dnf ? p.score : Math.round(p.score + react);
  let sent = false;
  let gear = 0;
  return {
    tick(elapsed, sayFn) {
      const since = elapsed - react;
      let d = 0;
      let code = POSE.set;
      if (since >= 0) {
        d = dnf ? Math.min(85, distance(Math.min(since, run), run * 1.35)) : distance(Math.min(since, run), run);
        gear = gearAt(Math.min(since, run), dnf ? run * 1.35 : run, gear);
        code = POSE.run + 8 * gear;
        if (!dnf && since >= run) {
          d = 100 + Math.min(6, (since - run) / 200);
          code = since - run < 450 ? POSE.dip : POSE.cheer;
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
