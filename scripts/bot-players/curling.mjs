// curling: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot throws five stones, each whenever it is ready (a stone slides about 2.3 s, then 0.8 s of pause). It says the
// throw as the phones replay it (['t', stone, pullX, pullY]) and, when the stone has stopped, the result the phones
// fold into the house (['r', stone, total, x, y, ...], the same message src/minigames/curling/logic.ts builds).
// Self-contained: the few constants below mirror logic.ts (BUTTON, HOUSE_REACH, HACK, READY_MS) and the stone
// value is the same formula. The pull is a straight one that stops (about) where the bot's stone is planned to rest.

const STONES = 5;
const READY_MS = 800;
const BUTTON = { x: 180, y: 176 };
const HOUSE_REACH = 84;
const HACK = { x: 180, y: 500 };
const POWER = 3;
const FRICTION = 120;
const SLIDE_MS = 2300;  // about what a stone to the house takes
const GAP_MS = 1500;    // thinking time before each throw

const value = (x, y) => {
  const d = Math.hypot(x - BUTTON.x, y - BUTTON.y);
  return d >= HOUSE_REACH ? 0 : Math.round(100 * (1 - d / HOUSE_REACH));
};

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Five stones whose values sum to about `score`, each at a whole-pixel place in the house, at any angle round the button.
function placeStones(score, seed) {
  const rand = lcg(seed);
  const weights = [0, 0, 0, 0, 0].map(() => 0.7 + rand() * 0.6);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w, i) => {
    const v = Math.max(0, Math.min(98, Math.round((score * w) / sum)));
    const d = HOUSE_REACH * (1 - v / 100);
    const a = rand() * Math.PI * 2; // anywhere round the button, as real stones land
    return { x: Math.round(BUTTON.x + d * Math.cos(a)), y: Math.round(BUTTON.y + d * Math.sin(a)) };
  });
}

export function plan(durationMs, { rand, randInt }) {
  const strong = rand() < 0.45;
  const score = strong ? randInt(250, 400) : randInt(70, 240);
  // The result of the last stone, just after it settles.
  const at = Math.min(durationMs - 300, STONES * (GAP_MS + SLIDE_MS + READY_MS) + randInt(0, 600));
  return { at, score, progress: 1 };
}

// The pull that sends a straight stone from the hack to (x, y): opposite to the drag, so the pull is the way back.
function pullFor(x, y) {
  const dx = x - HACK.x;
  const dy = y - HACK.y;
  const dist = Math.hypot(dx, dy);
  const len = Math.sqrt(2 * FRICTION * dist) / POWER;
  return { x: Math.round((-dx / dist) * len), y: Math.round((-dy / dist) * len) };
}

export function sender({ plan: p, seed }) {
  const stones = placeStones(p.score, seed);
  const PERIOD = GAP_MS + SLIDE_MS + READY_MS;
  let thrown = 0;
  let done = 0;
  const resultFor = (k) => {
    const pts = stones.slice(0, k + 1);
    const total = pts.reduce((n, s) => n + value(s.x, s.y), 0);
    return ['r', k + 1, total, ...pts.flatMap((s) => [s.x, s.y])];
  };
  return {
    tick(elapsed, say) {
      for (let k = 0; k < STONES; k++) {
        const throwAt = k * PERIOD + GAP_MS;
        if (k >= thrown && elapsed >= throwAt) {
          const pull = pullFor(stones[k].x, stones[k].y);
          say(['t', k + 1, pull.x, pull.y]);
          thrown = k + 1;
        }
        if (k >= done && elapsed >= throwAt + SLIDE_MS && k < STONES - 1) {
          say(resultFor(k));
          done = k + 1;
        }
      }
    },
    finish(say) {
      if (done < STONES) {
        say(resultFor(STONES - 1));
        done = STONES;
      }
    },
    result() {
      return { score: resultFor(STONES - 1)[2], progress: 1 };
    },
  };
}
