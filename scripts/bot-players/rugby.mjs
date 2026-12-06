// rugby: the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs attacks of 40 m: it says where it is (['g', x, metres-to-the-line in units, pose code], volatile), says a
// result when it scores a try (['r', tries, metres, total, attack, line, y, x, final?], the message src/minigames/rugby/logic.ts
// builds) and a final result at time-up. Self-contained: the few constants mirror logic.ts (ATTACK_LEN, metres are
// 40 per try plus the ground made in the attack in hand, 30 u to the metre, pose codes carryRun = 1, sidestepLeft = 2,
// sidestepRight = 3, tackled = 4, tryDive = 6, cheer = 7).

const ATTACK_LEN = 1200;
const TRY_M = 40; // metres a try is worth (ATTACK_LEN / 30)
const M = 30;

// A small seeded generator so the plan and the sender agree without sharing state.
function lcg(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0; // a hash of the whole text
  a = a || 1;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function plan(durationMs, { rand, randInt }) {
  const r = rand();
  const tries = r < 0.08 ? 0 : r < 0.25 ? 1 : r < 0.55 ? 2 : r < 0.85 ? 3 : r < 0.97 ? 4 : 5;
  const extra = randInt(0, 34); // net metres into the attack in hand
  const score = tries * 10000 + tries * TRY_M + extra;
  return { at: durationMs + randInt(0, 80), score, progress: 1, tries, extra };
}

export function sender({ plan: p, seed, durationMs, me }) {
  // the game's seed is shared by every bot: each bot adds its own id and its plan's numbers so the timelines differ
  const rand = lcg(`${seed}${me ?? ''}-${p.score}${Math.round(p.at)}`);
  rand(); rand();
  const total = durationMs ?? 40000;
  const tries = p.tries ?? Math.floor(p.score / 10000);
  const extra = p.extra ?? Math.max(0, (p.score % 10000) - tries * TRY_M);
  const lag = 1500 + rand() * 1500; // the first set-off
  // each attack takes about the same time, with a share of tackles on the way (the runner steps back now and then)
  const period = tries > 0 ? (total - 3000 - lag) / (tries + extra / TRY_M) : total;
  const phase = rand() * 6;
  // each bot's try times come from its own generator, spread over the round (min 6 s apart), so twelve bots do not bunch
  const triesAt = [];
  for (let k = 0; k < tries; k++) {
    const lo = Math.max(lag + 5000, (triesAt[k - 1] ?? 0) + 6000);
    const hi = total - 2500 - (tries - 1 - k) * 6000;
    triesAt.push(lo + rand() * Math.max(0, hi - lo) * (k === tries - 1 ? 0.6 : 0.5));
  }
  const sent = new Set();
  const whereAt = (t) => {
    // attack number and progress through it
    let k = 0;
    while (k < tries && t >= triesAt[k]) k++;
    const start = k === 0 ? lag : triesAt[k - 1] + 1500;
    const end = k < tries ? triesAt[k] : start + period * (extra / TRY_M);
    const u = t < start ? 0 : Math.min(1, (t - start) / Math.max(1, end - start));
    const y = k < tries ? u * ATTACK_LEN : u * extra * M;
    const saw = Math.sin(t / 700 + phase) > 0.97 ? 1 : 0;
    const moving = t >= start;
    const justScored = k > 0 && t >= triesAt[k - 1] && t < triesAt[k - 1] + 1500;
    return { k, y: justScored ? 0 : Math.max(0, y - 60 * saw), moving, justScored };
  };
  let ended = false;
  return {
    tick(elapsed, say) {
      if (ended || elapsed < 0) return;
      const w = whereAt(elapsed);
      for (let k = 0; k < tries; k++) {
        if (elapsed >= triesAt[k] && !sent.has(k)) {
          sent.add(k);
          const metres = (k + 1) * TRY_M;
          say(['r', k + 1, metres, (k + 1) * 10000 + metres, k + 2, 1, 0, 180]);
        }
      }
      const x = Math.round(180 + 120 * Math.sin(elapsed / 1100 + phase));
      const code = w.justScored ? (elapsed - triesAt[w.k - 1] < 800 ? 6 : 7) : !w.moving ? 0 : Math.cos(elapsed / 1100 + phase) > 0.6 ? 2 : Math.cos(elapsed / 1100 + phase) < -0.6 ? 3 : 1;
      say(['g', x, w.justScored ? 0 : Math.round(ATTACK_LEN - w.y), code], true);
    },
    finish(say) {
      if (ended) return;
      ended = true;
      const metres = tries * TRY_M + extra;
      say(['r', tries, metres, tries * 10000 + metres, tries + 1, 1, extra * M, 180, 1]);
    },
    result() {
      return { score: p.score, progress: 1 };
    },
  };
}
