// baseball: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot faces the same twelve pitches as the phones (the schedule and the seeded mix below mirror
// src/minigames/baseball/logic.ts) and, as each pitch is decided, says the result the phones fold into their field
// maps and the leaderboard: ['r', pitch, feet, angle, total]. A stronger bot times the pitch it can see; a weaker
// one treats every pitch as a fastball. Self-contained: the constants mirror logic.ts.

const PITCHES = 12;
const FIRST = 800;
const GAP = 3400;
const SWING = 120;
const CATCH = 80;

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

const fastball = (k) => (k < 2 ? 600 : Math.round(500 - (80 * (k - 2)) / (PITCHES - 3)));

// Mirrors buildRound in logic.ts, the same draws in the same order: the types, the windups, then the changeup fix-up.
function schedule(seed) {
  const r = rng(Number(seed) >>> 0);
  const int = (n) => Math.floor(r() * n);
  const types = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = r();
    if (k < 2) { types.push('fastball'); continue; }
    const [f, c] = k < 6 ? [0.7, 0.9] : [0.4, 0.75];
    types.push(u < f ? 'fastball' : u < c ? 'changeup' : 'curve');
  }
  const windups = [];
  for (let k = 0; k < PITCHES; k++) {
    const u = r();
    windups.push(k < 2 ? 1100 : 900 + Math.floor(u * 501));
  }
  if (!types.slice(2, 6).includes('changeup')) types[2 + int(4)] = 'changeup';
  while (types.filter((t) => t === 'changeup').length < 4) {
    const open = [];
    for (let k = 6; k < PITCHES; k++) if (types[k] !== 'changeup') open.push(k);
    types[open[int(open.length)]] = 'changeup';
  }
  return types.map((type, k) => ({ type, windup: windups[k] }));
}
const flightOf = (type, k) => (type === 'fastball' ? fastball(k) : type === 'changeup' ? 780 : 620);

// Mirrors judge in logic.ts.
function judge(e, k) {
  const a = Math.abs(e);
  const w = k >= 9 ? 25 : 30;
  const ang = (x) => Math.sign(x) * Math.min(45, Math.round((Math.abs(x) / 100) * 45)) + 0;
  if (a <= w) return { feet: Math.round(470 - (70 * a) / w), angle: ang(e), swung: true };
  if (a <= 100) return { feet: Math.round(380 - (230 * (a - w)) / (100 - w)), angle: ang(e), swung: true };
  return { feet: 0, angle: 0, swung: true };
}

export function plan(durationMs, { rand, randInt }) {
  const skill = rand(0, 1);
  const hr = Math.round(1 + skill * 8);
  const at = Math.min(durationMs - 300, FIRST + 11 * GAP + 1400 + 780 + 600 + randInt(0, 600));
  return { at, score: hr * 10000 + hr * 430 + randInt(0, 600), progress: 1 };
}

function makeResults(seed, score) {
  const skill = Math.min(1, Math.max(0, (score / 10000 - 1) / 8));
  const r = rng(hash(seed));
  const gauss = (sd) => sd * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const types = schedule(seed.split(':')[0]);
  const sd = 62 - 38 * skill;
  const out = [];
  let total = 0;
  for (let k = 0; k < PITCHES; k++) {
    const type = types[k].type;
    const release = FIRST + k * GAP + types[k].windup;
    const arrival = release + flightOf(type, k);
    const reads = r() < 0.15 + 0.8 * skill; // sees the speed of the pitch in time
    const aim = release + (reads ? flightOf(type, k) : fastball(k)) - SWING + gauss(sd);
    const swung = r() > 0.04 * (1 - skill);
    const j = swung ? judge(aim + SWING - arrival, k) : { feet: 0, angle: 0 };
    total += (j.feet >= 400 ? 10000 : 0) + j.feet;
    out.push({ k, feet: j.feet, angle: j.angle, total, at: swung && j.feet > 0 ? Math.round(aim + SWING) : arrival + CATCH });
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
