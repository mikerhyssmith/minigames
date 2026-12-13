// baseball: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot faces the same ten pitches as the phones (the schedule and the seeded speeds below mirror
// src/minigames/baseball/logic.ts) and, as each pitch is decided, says the result the phones fold into their rivals and
// the leaderboard: ['r', pitch, feet, angle, total]. A stronger bot taps closer to the arrival. Self-contained: the
// constants mirror logic.ts.

const PITCHES = 10;
const FIRST = 800;
const GAP = 1200;      // from a ball being dealt with (arrival + CATCH) to the next wind-up
const WINDUP = 1000;
const SWING = 33;
const CATCH = 70;
const BASE = { slow: 900, medium: 750, fast: 620 };

// mulberry32, as src/shared/rng.ts
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0;
  return a || 1;
}

// Mirrors buildRound in logic.ts: one draw a pitch, the first two pitches slow. Returns each pitch's arrival time.
function arrivals(seed) {
  const r = rng(Number(seed) >>> 0);
  const out = [];
  let start = FIRST;
  for (let k = 0; k < PITCHES; k++) {
    const u = r();
    const speed = k < 2 ? 'slow' : u < 1 / 3 ? 'slow' : u < 2 / 3 ? 'medium' : 'fast';
    out.push(start + WINDUP + BASE[speed]);
    start += WINDUP + BASE[speed] + CATCH + GAP;
  }
  return out;
}

// Mirrors judge in logic.ts.
function judge(e) {
  const a = Math.abs(e);
  const ang = Math.sign(e) * Math.min(45, Math.round((a / 180) * 45)) + 0;
  if (a <= 60) return { feet: Math.round(470 - (70 * a) / 60), angle: ang };
  if (a <= 120) return { feet: Math.round(380 - (180 * (a - 60)) / 60), angle: ang };
  return { feet: 0, angle: 0 };
}

export function plan(durationMs, { rand, randInt }) {
  const skill = rand(0, 1);
  const hr = Math.round(1 + skill * 7);
  const at = Math.min(durationMs - 300, FIRST + 9 * (WINDUP + 900 + CATCH + GAP) + WINDUP + 900 + CATCH + 600 + randInt(0, 400));
  return { at, score: hr * 10000 + hr * 430 + randInt(0, 600), progress: 1 };
}

function makeResults(seed, score) {
  const skill = Math.min(1, Math.max(0, (score / 10000 - 1) / 7));
  const r = rng(hash(seed));
  const gauss = (sd) => sd * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const arr = arrivals(seed.split(':')[0]);
  const sd = 70 - 45 * skill;
  const out = [];
  let total = 0;
  for (let k = 0; k < PITCHES; k++) {
    const arrival = arr[k];
    const e = gauss(sd);
    const swung = r() > 0.04 * (1 - skill);
    const j = swung ? judge(e) : { feet: 0, angle: 0 };
    total += (j.feet >= 400 ? 10000 : 0) + j.feet;
    out.push({ k, feet: j.feet, angle: j.angle, total, at: swung ? Math.round(arrival + e + SWING) : arrival + CATCH });
  }
  return out;
}

export function sender({ plan: p, seed, me }) {
  const results = makeResults(`${seed}:${me}`, p.score);
  const said = new Set();
  const say1 = (say, x) => {
    if (said.has(x.k)) return;
    said.add(x.k);
    say(['r', x.k + 1, x.feet, x.angle, x.total]);
  };
  return {
    tick(elapsed, say) {
      for (const x of results) if (elapsed >= x.at) say1(say, x);
    },
    finish(say) {
      for (const x of results) say1(say, x);
    },
    result() {
      return { score: results[PITCHES - 1].total, progress: 1 };
    },
  };
}
