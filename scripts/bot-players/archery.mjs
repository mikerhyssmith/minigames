// archery: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot shoots six arrows on the shared 6.8 s schedule. It says when it starts to draw (['n', arrow]) and, as the
// arrow leaves the bow, the result the phones fold into the face and the leaderboard (['r', arrow, ring, x, y,
// total], the same message src/minigames/archery/logic.ts builds); a bot that misses a window says TIME for it.
// Self-contained: the few constants below mirror logic.ts (WINDOW_MS, SHOT_MS, the ring and score rules).

const WINDOW_MS = 6800;
const SHOT_MS = 5500;
const ARROWS = 6;

function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const ringOf = (x, y) => {
  const d = Math.hypot(x, y);
  for (let ring = 10; ring >= 1; ring--) if (x * x + y * y < (12 * (11 - ring)) ** 2) return ring;
  void d;
  return 0;
};
const closeness = (x, y) => Math.max(0, 120 - Math.hypot(x, y));

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.4;
  const points = strong ? randInt(46, 58) : randInt(22, 50);
  const at = Math.min(durationMs - 300, 5 * WINDOW_MS + 3600 + randInt(0, 1200));
  return { at, score: points * 1000, progress: 1 };
}

// Six shots: a spread that is tighter for a strong bot (decided by the plan's score), some timed out when weak.
function makeShots(score, seed) {
  const rand = lcg(seed);
  const skill = Math.min(1, Math.max(0, (score / 1000 - 20) / 38)); // 0 weak .. 1 strong
  const shots = [];
  for (let k = 0; k < ARROWS; k++) {
    const press = 300 + rand() * 1500;
    const held = 900 + rand() * 1400;
    if (rand() < 0.07 * (1 - skill)) {
      shots.push({ k, press, release: null, x: null, y: null, ring: 0 });
      continue;
    }
    const spread = 58 - 44 * skill;
    const a = rand() * Math.PI * 2;
    const d = Math.abs((rand() + rand() + rand() - 1.5)) * spread * 1.3 + rand() * spread * 0.4;
    const x = Math.round(Math.cos(a) * d);
    const y = Math.round(Math.sin(a) * d);
    shots.push({ k, press, release: press + held, x, y, ring: ringOf(x, y) });
  }
  return shots;
}

const totalOf = (shots) => {
  let points = 0;
  let close = 0;
  for (const s of shots) {
    points += s.ring;
    if (s.x !== null) close += closeness(s.x, s.y);
  }
  return points * 1000 + Math.round(close);
};

export function sender({ plan: p, seed }) {
  const shots = makeShots(p.score, seed);
  const drew = new Set();
  const done = new Set();
  const resultFor = (i) => {
    const s = shots[i];
    return ['r', i + 1, s.ring, s.x, s.y, totalOf(shots.slice(0, i + 1))];
  };
  return {
    tick(elapsed, say) {
      for (const s of shots) {
        const base = s.k * WINDOW_MS;
        if (!drew.has(s.k) && s.release !== null && elapsed >= base + s.press) {
          say(['n', s.k + 1]);
          drew.add(s.k);
        }
        if (!done.has(s.k)) {
          if (s.release !== null && elapsed >= base + s.release) {
            say(resultFor(s.k));
            done.add(s.k);
          } else if (s.release === null && elapsed >= base + SHOT_MS) {
            say(resultFor(s.k));
            done.add(s.k);
          }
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
