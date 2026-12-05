// football (Penalty Save): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot keeps the shared schedule: for each of the twelve shots it dives (['d', shot, x, y, ms]) and, as the ball
// crosses the line, reports the shot (['r', shot, saved, quality, total]), the same messages
// src/minigames/football/logic.ts builds. It plays the real round: the shots are the seed's (the generator and
// the schedule below mirror logic.ts: test/minigames/football.test.ts checks the two agree), a saved shot's
// dive lands within reach of the ball and a missed one does not. Self-contained: no imports.

export const SHOTS = 12;
const runStart = (k) => 1000 + k * 3200;
export const kickAt = (k) => runStart(k) + 1000;
export const flightMs = (k) => (k < 2 ? 800 : Math.round(700 - ((k - 2) * 260) / 9));
export const crossAt = (k) => kickAt(k) + flightMs(k);
const KEEPER = { x: 180, y: 290 };

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Where each shot crosses the line, from the seed (mirrors buildRound in logic.ts).
export function targets(seed) {
  const next = mulberry(seed);
  const draws = [];
  for (let k = 0; k < SHOTS; k++) {
    const ax = next();
    const ay = next();
    const centre = next();
    next(); next(); next();
    next(); // the lean (rng.int)
    draws.push({ ax, ay, centre });
  }
  // at most one shot from shot 3 within BODY_REACH + 10 of the keeper: the first drawn straight one, else shot 3
  const natural = draws.findIndex((d, k) => k >= 2 && d.centre < 0.08);
  const straightAt = natural >= 0 ? natural : 2;
  const ZONE = 44;
  return draws.map(({ ax, ay }, k) => {
    let x;
    let y;
    if (k < 2) {
      x = k === 0 ? 90 : 270;
      y = 310;
    } else if (k === straightAt) {
      x = KEEPER.x + Math.round((ax - 0.5) * 30);
      y = KEEPER.y + Math.round((ay - 0.5) * 24);
    } else {
      x = 68 + Math.round(ax * 224);
      y = 230 + Math.round(ay * 84);
      const dy = y - KEEPER.y;
      if (Math.hypot(x - KEEPER.x, dy) <= ZONE) {
        const dx = Math.ceil(Math.sqrt(Math.max(0, ZONE * ZONE - dy * dy))) + 1;
        x = KEEPER.x + (x < KEEPER.x ? -dx : dx);
      }
      x = Math.min(292, Math.max(68, x));
    }
    return { x, y };
  });
}

// What a bot's round is worth: about a third are sharp (8 to 11 saves), the rest middling (3 to 8).
export function plan(durationMs, { rand, randInt }) {
  const saves = rand() < 0.35 ? randInt(8, 12) : randInt(3, 9);
  const quality = Array.from({ length: saves }, () => randInt(35, 96));
  const score = saves * 10000 + quality.reduce((a, b) => a + b, 0);
  return { at: Math.min(durationMs - 600, crossAt(SHOTS - 1) + 1000 + randInt(0, 400)), score, progress: 1, saves, quality };
}

function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function sender({ plan: p, seed }) {
  const rand = lcg((Number(seed) >>> 0) ^ ((p.score * 2654435761) >>> 0) ^ Math.floor(Math.random() * 1e9));
  const spots = targets(seed);
  const total = Math.floor(p.score / 10000);
  const quals = p.quality ?? Array.from({ length: total }, () => 60);
  // which shots are saves: a seeded choice of `total` shots
  const order = Array.from({ length: SHOTS }, (_, i) => [rand(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const saved = new Set(order.slice(0, total));
  let qi = 0;
  const shots = spots.map((t, k) => {
    const isSave = saved.has(k);
    const q = isSave ? quals[qi++] ?? 60 : 0;
    const miss = rand();
    const dived = isSave || miss < 0.6;
    const at = kickAt(k) + 140 + Math.round(rand() * 160);
    // a save lands within the glove reach (30 u) of the ball, closer for a better one; a miss well off it
    const r = isSave ? 30 * (1 - q / 99) : 45 + rand() * 70;
    const a = rand() * Math.PI * 2;
    const x = Math.min(300, Math.max(60, Math.round(t.x + Math.cos(a) * r)));
    const y = Math.min(320, Math.max(220, Math.round(t.y + Math.sin(a) * r)));
    return { saved: isSave, quality: q, dived, at, x, y };
  });
  const totals = [];
  let run = 0;
  shots.forEach((s, k) => {
    run += s.saved ? 10000 + s.quality : 0;
    totals[k] = run;
  });
  const sentDive = new Set();
  const sentResult = new Set();
  const result = (k) => ['r', k + 1, shots[k].saved ? 1 : 0, shots[k].quality, totals[k]];
  return {
    tick(elapsed, say) {
      for (let k = 0; k < SHOTS; k++) {
        const s = shots[k];
        if (s.dived && !sentDive.has(k) && elapsed >= s.at) {
          sentDive.add(k);
          say(['d', k + 1, s.x, s.y, s.at]);
        }
        if (!sentResult.has(k) && elapsed >= crossAt(k)) {
          sentResult.add(k);
          say(result(k));
        }
      }
    },
    finish(say) {
      for (let k = 0; k < SHOTS; k++) if (!sentResult.has(k)) { sentResult.add(k); say(result(k)); }
    },
    result() {
      return { score: totals[SHOTS - 1], progress: 1 };
    },
  };
}
