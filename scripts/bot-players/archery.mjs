// archery: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot shoots eight arrows at a steady pace and says each as it leaves the bow: ['r', arrow, ring, x, y, total],
// the same message src/minigames/archery/logic.ts builds (x, y relative to the target's centre at landing).
// Self-contained: the few constants below mirror logic.ts (the ring rule).

const ARROWS = 8;

function lcg(seed) {
  // a hash of the whole text, so bots that share the game's seed still shoot differently (each adds its own id)
  let a = 2166136261;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0;
  a = a || 1;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Mirrors ringOf in src/minigames/archery/logic.ts: 10 inside 8 u, then one less every 8 u, 0 from 80 u.
const ringOf = (x, y) => {
  const d = Math.hypot(x, y);
  return d >= 80 ? 0 : 10 - Math.floor(d / 8);
};

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.4;
  const points = strong ? randInt(55, 72) : randInt(30, 52);
  const at = Math.min(durationMs - 300, 12000 + randInt(0, 8000));
  return { at, score: points * 1000, progress: 1 };
}

// Eight shots: a spread that is tighter for a strong bot (decided by the plan's score).
function makeShots(score, seed) {
  const rand = lcg(seed);
  const skill = Math.min(1, Math.max(0, (score / 1000 - 30) / 42)); // 0 weak .. 1 strong
  const gauss = (sd) => sd * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const sd = 28 - 20 * skill;
  const shots = [];
  let at = 1500 + rand() * 1500;
  for (let k = 0; k < ARROWS; k++) {
    const x = Math.round(gauss(sd));
    const y = Math.round(gauss(sd));
    shots.push({ k, at, x, y, ring: ringOf(x, y) });
    at += 1400 + rand() * 1600;
  }
  return shots;
}

const totalOf = (shots) => shots.reduce((n, s) => n + s.ring, 0) * 1000;

export function sender({ plan: p, seed, me }) {
  const shots = makeShots(p.score, `${seed}:${me}`);
  const done = new Set();
  let began = false;
  const resultFor = (i) => ['r', i + 1, shots[i].ring, shots[i].x, shots[i].y, totalOf(shots.slice(0, i + 1))];
  return {
    tick(elapsed, say) {
      if (!began) {
        began = true;
        say(['r', 0, 0, 0, 0, 0]);
      }
      for (const s of shots) {
        if (!done.has(s.k) && elapsed >= s.at) {
          say(resultFor(s.k));
          done.add(s.k);
        }
      }
    },
    finish(say) {
      for (const s of shots) {
        if (!done.has(s.k)) {
          say(resultFor(s.k));
          done.add(s.k);
        }
      }
    },
    result() {
      return { score: totalOf(shots), progress: 1 };
    },
  };
}
