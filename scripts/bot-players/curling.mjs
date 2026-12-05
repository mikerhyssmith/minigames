// curling: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot plays four stones on the shared 11 s schedule. It says where its stone is while it slides up the sheet
// (['g', x, y], volatile) and, after each stone, the result the phones fold into the house (['r', stone, total,
// x, y, ...], the same message src/minigames/curling/logic.ts builds). Self-contained: the few constants below
// mirror logic.ts (BUTTON, HOUSE_REACH, HACK, WINDOW_MS) and the stone value is the same formula.

const WINDOW_MS = 11000;
const BUTTON = { x: 180, y: 176 };
const HOUSE_REACH = 84;
const HACK = { x: 180, y: 500 };
const SLIDE_MS = 2600;   // how long a stone is seen sliding before it stops
const SETTLE_MS = 7600;  // into its window when a stone's result goes out (thrown by about 4.5 s, then settled)

const value = (x, y) => {
  const d = Math.hypot(x - BUTTON.x, y - BUTTON.y);
  return d >= HOUSE_REACH ? 0 : Math.round(100 * (1 - d / HOUSE_REACH));
};

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Four stones whose values sum to about `score`, each at a whole-pixel place in the house (below the button, as
// thrown stones stop short of it more often than past it).
function placeStones(score, seed) {
  const rand = lcg(seed);
  const weights = [0, 0, 0, 0].map(() => 0.7 + rand() * 0.6);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w, i) => {
    const v = Math.max(0, Math.min(98, Math.round((score * w) / sum)));
    const d = HOUSE_REACH * (1 - v / 100);
    const a = Math.PI * (0.15 + 0.7 * rand()) * (i % 2 ? 1 : -1) + Math.PI / 2; // mostly below the button
    return { x: Math.round(BUTTON.x + d * Math.cos(a)), y: Math.round(BUTTON.y + d * Math.sin(a)) };
  });
}

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.45;
  const score = strong ? randInt(220, 330) : randInt(60, 200);
  // The result of the last stone, just after it settles.
  const at = Math.min(durationMs - 300, 3 * WINDOW_MS + SETTLE_MS + randInt(0, 600));
  return { at, score, progress: 1 };
}

export function sender({ plan: p, seed }) {
  const stones = placeStones(p.score, seed);
  let done = 0;
  let sliding = -1;
  const resultFor = (k) => {
    const pts = stones.slice(0, k + 1);
    const total = pts.reduce((n, s) => n + value(s.x, s.y), 0);
    return ['r', k + 1, total, ...pts.flatMap((s) => [s.x, s.y])];
  };
  return {
    tick(elapsed, say) {
      for (let k = 0; k < 4; k++) {
        const into = elapsed - k * WINDOW_MS;
        const launch = SETTLE_MS - SLIDE_MS;
        if (k >= done && into >= launch && into < SETTLE_MS) {
          const f = (into - launch) / SLIDE_MS;
          const e = 1 - (1 - f) * (1 - f); // decelerating
          say(['g', Math.round(HACK.x + (stones[k].x - HACK.x) * e), Math.round(HACK.y + (stones[k].y - HACK.y) * e)], true);
          sliding = k;
        }
        if (k >= done && into >= SETTLE_MS && k < 3) {
          say(resultFor(k));
          done = k + 1;
        }
      }
    },
    finish(say) {
      if (done < 4) {
        say(resultFor(3));
        done = 4;
      }
      void sliding;
    },
    result() {
      const total = resultFor(3)[2];
      return { score: total, progress: 1 };
    },
  };
}
