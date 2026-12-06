// cycling: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// (Fix 6: its 'p' carries the pressed flag, 8, so the stage shows a time for it before the bell.)
// A bot rides a race of 480 m: two laps behind the pacer, the bell, then a sprint to the line at its planned time.
// It says where it is while it rides (['g', 0, decimetres, pose code], volatile) and, at the line or at time-up,
// the result the phones fold into their board (['f', ms], the same message src/minigames/cycling/logic.ts builds).
// Self-contained: the few constants below mirror logic.ts (RACE_M, BELL_M, DURATION_MS, LIMIT_MS, the bell time of about 26.4 s).

const RACE_M = 480;
const BELL_M = 320;
const DURATION_MS = 44000;
const LIMIT_MS = 44000; // the race clock stops with the round (logic.ts LIMIT_MS): a rider short of the line sends the did-not-finish score then
const BELL_MS = 26400;

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function plan(durationMs, { rand, randInt }) {
  const r = rand();
  if (r < 0.1) {
    // went too early and faded: short of the line at time-up
    const short = randInt(25, 140);
    return { at: LIMIT_MS + randInt(0, 40), score: DURATION_MS + 20 * short, progress: 1 - short / RACE_M };
  }
  const strong = r < 0.55;
  const score = strong ? randInt(35600, 38200) : randInt(38200, 43000);
  return { at: score, score, progress: 1 };
}

export function sender({ plan: p, seed }) {
  const rand = lcg(seed);
  const jitter = (rand() - 0.5) * 1200;
  const bell = BELL_MS + jitter;
  const lag = rand() * 10;
  const dnf = p.score > DURATION_MS;
  const end = dnf ? RACE_M - (p.score - DURATION_MS) / 20 : RACE_M;
  const finishAt = dnf ? LIMIT_MS : p.score;
  const dist = (t) => {
    if (t <= 0) return 0;
    if (t >= finishAt) return end;
    if (t < bell) {
      // the bunch sits behind the pacer: its ramp from 9 to 12.5 m/s over 9 s, then a steady pace to the bell, each
      // bot a few metres back (0 to 10 m, closing up towards the bell)
      const ramp = t < 9000 ? 9 * (t / 1000) + (3.5 / 18) * (t / 1000) ** 2 : 97.4 + ((BELL_M - 97.4) * (t - 9000)) / (bell - 9000);
      return Math.max(0, ramp - lag * (1 - t / bell));
    }
    const u = (t - bell) / (finishAt - bell);
    return BELL_M + (end - BELL_M) * (0.7 * u + 0.3 * u * u);
  };
  const pose = (t) => (t < bell ? 0 : dnf && t > bell + 6500 ? 3 : 1);
  let sentResult = false;
  let lastP = -1;
  return {
    tick(elapsed, say) {
      if (sentResult || elapsed < 0) return;
      say(['g', 0, Math.round(dist(elapsed) * 10), pose(elapsed)], true);
      // every 2 s the same 'p' message a phone sends, with the bot's planned finish as its projection (0 if it will not finish)
      if (Math.floor(elapsed / 2000) !== lastP) {
        lastP = Math.floor(elapsed / 2000);
        say(['p', Math.round(elapsed), Math.round(dist(elapsed) * 10), 120, 80, (elapsed < bell ? 0 : 2) | 8, dnf ? 0 : Math.round(p.score / 100)]);
      }
    },
    finish(say) {
      if (sentResult) return;
      sentResult = true;
      say(['f', Math.round(p.score)]);
    },
    result() {
      return { score: Math.round(p.score), progress: dnf ? end / RACE_M : 1 };
    },
  };
}
