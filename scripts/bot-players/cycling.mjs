// cycling (BMX): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot rides the course in its planned time. It says where it is while it rides (['g', jump height, px along the
// course, pose code], volatile, as the phones do: 0 riding, 1 tumbling, 2 done) and at the line the result the phones
// fold into their strips (['f', ms]). A strong bot rides 23 to 26 s, a weaker one 29 to 37 s and tumbles now and then;
// one in ten does not reach the line before the round's 40 s. Self-contained: the constants mirror
// src/minigames/cycling/logic.ts (COURSE_PX, the 64 px jump, the 800 ms tumble).

const COURSE = 1720;
const JUMP_H = 64;
const DNF_BASE = 44001;
const DURATION = 40000;
const HOP_EVERY = 2300; // a hop this often, 1500 ms in the air
const HOP_MS = 1500;
const TUMBLE_MS = 800;

export function plan(durationMs, { rand, randInt }) {
  const r = rand();
  if (r < 0.1) {
    const frac = 0.8 + rand() * 0.15;
    return { at: durationMs + randInt(0, 60), score: DNF_BASE + Math.round(COURSE * (1 - frac)), progress: frac };
  }
  const strong = r < 0.5;
  const ms = strong ? randInt(23000, 26000) : randInt(29000, 37000);
  return { at: ms, score: ms, progress: 1 };
}

export function sender({ plan: p }) {
  const dnf = p.score >= DNF_BASE;
  const total = dnf ? DURATION : p.at;
  const reach = dnf ? p.progress * COURSE : COURSE;
  const weak = !dnf && p.score > 27500;
  let sent = false;
  return {
    tick(elapsed, say) {
      if (elapsed < 0) return;
      const f = Math.min(1, elapsed / total);
      const x = reach * f;
      const k = Math.floor(elapsed / HOP_EVERY);
      const into = elapsed - k * HOP_EVERY;
      const crash = (weak || dnf) && k % 3 === 2 && into < TUMBLE_MS;
      const u = into / HOP_MS;
      const h = !crash && u < 1 && !sent ? JUMP_H * 4 * u * (1 - u) : 0;
      if (!sent) say(['g', Math.round(h), Math.round(x), crash ? 1 : 0], true);
      if (!dnf && !sent && elapsed >= total) {
        sent = true;
        say(['f', Math.round(p.score)]);
      }
    },
    finish(say) {
      if (!dnf && !sent) {
        sent = true;
        say(['f', Math.round(p.score)]);
      }
    },
    result() {
      return { score: Math.round(p.score), progress: dnf ? p.progress : 1 };
    },
  };
}
