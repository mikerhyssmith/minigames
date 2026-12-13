// skiing: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot skis the 12 600 u course in its planned time: a push-off, then an even pace, weaving about the middle of the slope
// the way the gates do. It says where it is while it skis (['g', x, d, pose code], volatile, as the phones do), says
// ['x', gate] for the gates it misses, and at the line (or at time-up, short of it) the result the phones fold into their
// board (['f', score], the same message src/minigames/skiing/logic.ts builds). Self-contained: the few constants below
// mirror logic.ts (FINISH_D, the gate spacing (a fixed rhythm here, not the seeded one), the 2 s a miss, the did-not-finish score and its 45 s).

const FINISH_D = 12600;
const FIRST_GATE = 600;
// the gaps down the slope before gates 2 to 36, as logic.ts has them in shape (240 to 460 u, 340 u on average, the same total)
const GAPS = [340, 340, 340, 360, 360, 360, 370, 340, 240, 460, 320, 335, 335, 310, 350, 240, 460, 340, 320, 335, 310, 350, 335, 340, 240, 460, 320, 335, 310, 350, 335, 240, 460, 320, 340];
const GATE_D = GAPS.reduce((a, g) => (a.push(a[a.length - 1] + g), a), [FIRST_GATE]);
const GATES = 36;
const MISS_MS = 2000;
const DNF_BASE = 200000;
const DURATION_MS = 45000;
const START_X = 180;

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function plan(durationMs, { rand, randInt }) {
  const r = rand();
  if (r < 0.08) {
    // lost it in the nets and ran out of time: short of the line at time-up
    const left = randInt(900, 5200);
    const missed = randInt(3, 8);
    return { at: durationMs + randInt(0, 60), score: DNF_BASE + left + MISS_MS * missed, progress: 1 - left / FINISH_D };
  }
  const strong = r < 0.4;
  const ms = strong ? randInt(24000, 28500) : randInt(34000, 44000);
  const missed = strong ? randInt(0, 2) : randInt(1, 5);
  return { at: ms, score: ms + MISS_MS * missed, progress: 1 };
}

export function sender({ plan: p, seed }) {
  const rand = lcg(seed);
  const dnf = p.score >= DNF_BASE;
  const finishMs = dnf ? DURATION_MS : p.at;
  const endD = dnf ? Math.round(FINISH_D * p.progress) : FINISH_D; // a did-not-finish run stops where its plan says
  const phase = rand() * 6;
  // the missed gates: spread over the run, one in the hardest part when it can
  const total = dnf ? Math.round((p.score - DNF_BASE - (FINISH_D - endD)) / MISS_MS) : Math.max(0, Math.round((p.score - p.at) / MISS_MS));
  const missGates = new Set();
  while (missGates.size < Math.min(total, GATES)) missGates.add(5 + Math.floor(rand() * 31));
  const dist = (t) => {
    if (t <= 0) return 0;
    if (t < 1000) return 130 * (t / 1000) ** 2;
    if (t >= finishMs) return endD;
    const u = (t - 1000) / (finishMs - 1000);
    return 130 + (endD - 130) * (0.85 * u + 0.15 * u * u);
  };
  // across the slope: a cosine weave through gate-like offsets that grow down the course
  const xAt = (d) => {
    if (d < FIRST_GATE) return START_X + (d / FIRST_GATE) * 30;
    let i = 0;
    while (i < GATES - 1 && GATE_D[i + 1] <= d) i++;
    const k = i + (d - GATE_D[i]) / ((GATE_D[i + 1] ?? GATE_D[i] + 340) - GATE_D[i]);
    const off = (n) => (n < 4 ? 30 + n * 8 : 40 + (52 * (n - 4)) / 31) * (n % 2 === 0 ? 1 : -1) + Math.sin(n * 1.7 + phase) * 6;
    const a = off(i);
    const b = off(i + 1);
    const u = k - i;
    return START_X + a + (b - a) * (1 - Math.cos(Math.PI * u)) / 2;
  };
  const pose = (t, d) => {
    if (t >= finishMs) return dnf ? 5 : 6;
    if (t < 1000) return 4;
    const dx = xAt(d + 20) - xAt(d - 20);
    const carving = Math.abs(dx) > 16;
    return carving ? (dx > 0 ? 2 : 3) : dx >= 0 ? 0 : 1;
  };
  let sentResult = false;
  let gateSent = 0;
  return {
    tick(elapsed, say) {
      if (sentResult || elapsed < 0) return;
      const d = dist(elapsed);
      say(['g', Math.round(xAt(d)), Math.round(d), pose(elapsed, d)], true);
      while (gateSent < GATES && GATE_D[gateSent] <= d) {
        gateSent++;
        if (missGates.has(gateSent)) say(['x', gateSent]);
      }
    },
    finish(say) {
      if (sentResult) return;
      sentResult = true;
      say(['f', Math.round(p.score)]);
    },
    result() {
      return { score: Math.round(p.score), progress: dnf ? endD / FINISH_D : 1 };
    },
  };
}
