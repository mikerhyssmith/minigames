// cycling: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot rides three laps in its planned time. It says where it is while it rides (['g', 0, thousandths of a lap, pose
// code], volatile, as the phones do: 3000 is the line) and at the line, or at time-up short of it, the result the phones
// fold into their board (['f', score], the same message src/minigames/cycling/logic.ts builds). Self-contained: the
// constants below mirror logic.ts (LAPS, the did-not-finish score of 44 001 plus 5000 per lap to go, the 1.2 s crash).

const LAPS = 3;
const DNF_BASE = 44001;
const DNF_PER_LAP = 5000;
const CRASH_MS = 1200;

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function plan(durationMs, { rand, randInt }) {
  const r = rand();
  if (r < 0.1) {
    // a crashy ride: short of the line at time-up
    const laps = 2 + rand() * 0.8;
    return { at: durationMs + randInt(0, 60), score: DNF_BASE + Math.round((LAPS - laps) * DNF_PER_LAP), progress: laps / LAPS, laps };
  }
  const strong = r < 0.45;
  const ms = strong ? randInt(24000, 29000) : randInt(29000, 37500);
  return { at: ms, score: ms, progress: 1, laps: LAPS };
}

export function sender({ plan: p, seed }) {
  const rand = lcg(seed);
  const dnf = p.score >= DNF_BASE;
  // a few crashes on the way: a pause of 1.2 s each, spread over the ride
  const crashes = dnf ? 2 : p.score > 31000 ? 1 + Math.floor(rand() * 2) : 0;
  const at = Array.from({ length: crashes }, () => 0.15 + rand() * 0.7).sort((x, y) => x - y);
  const total = dnf ? 40000 : p.at;
  const laps = (t) => (t <= 0 ? 0 : t >= total ? p.laps : (p.laps * t) / total);
  let sentResult = false;
  return {
    tick(elapsed, say) {
      if (sentResult || elapsed < 0) return;
      const crashed = at.some((a) => Math.abs(elapsed / total - a) < CRASH_MS / total / 2) ? 1 : 0;
      say(['g', 0, Math.round(laps(elapsed) * 1000), crashed], true);
    },
    finish(say) {
      if (sentResult) return;
      sentResult = true;
      say(['f', Math.round(p.score)]);
    },
    result() {
      return { score: Math.round(p.score), progress: p.progress };
    },
  };
}
