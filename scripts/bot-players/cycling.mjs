// cycling (Velodrome): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot rides the same physics as the phones (a copy of src/minigames/cycling/logic.ts's step, self-contained) with a
// scripted tapper: a well-paced rider (about 24 s), a steady one (4 strokes a second, 27 s), a masher (10 a second,
// blows up now and then, about 31 s) or a gentle one (3 a second, about 33 s); one in ten barely pedals and does not
// reach the line in the round's 40 s. It says where it is while it rides (['g', bar, metres, pose code], volatile; 0
// riding, 1 spent, 2 done) and at the line the result the phones fold into their strips (['f', ms]).

const RACE = 500;
const KICK = 2.76;
const DRAG = 0.48;
const DRAG_V = 0.00225;
const SPENT_DRAG = 2.5;
const BLOWUP_KEEP = 0.7;
const MAX_V = 54;
const PER_TAP = 0.07;
const DRAIN = 0.28;
const SPENT_MS = 2500;
const DNF_BASE = 40001;
const DURATION = 40000;
const DT = 1000 / 60;

const rules = {
  paced: (s, k) => {
    const burstS = (1 - s.bar) / (10 * PER_TAP - DRAIN);
    if (RACE - s.x <= Math.max(1, s.v) * burstS) return 10;
    return s.bar < 0.72 ? 4.8 * k : 4 * 0.97 * k;
  },
  steady: (s, k) => 4.1 * k,
  masher: (s, k) => 10 * k,
  gentle: (s, k) => 3 * k,
  slow: (s, k) => 2 * k,
};

function newSim() {
  return { t: 0, x: 0, v: 0, bar: 0, spent: 0, acc: 0, ms: null };
}
function advance(s, to, rule, k) {
  while (s.t + DT <= to && s.ms === null) {
    s.t += DT;
    s.acc += (rule(s, k) * DT) / 1000;
    const strokes = Math.floor(s.acc);
    s.acc -= strokes;
    if (s.spent > 0) {
      s.v = Math.min(MAX_V, s.v + strokes * KICK * 0.1);
      s.v = Math.max(0, s.v * (1 - (DRAG + DRAG_V * s.v) * (SPENT_DRAG - 1) * (DT / 1000)));
      s.spent = Math.max(0, s.spent - DT);
      s.bar = s.spent / SPENT_MS;
    } else {
      s.v = Math.min(MAX_V, s.v + strokes * KICK);
      s.bar = Math.max(0, s.bar + strokes * PER_TAP - (DRAIN * DT) / 1000);
      if (s.bar >= 1) {
        s.bar = 1;
        s.spent = SPENT_MS;
        s.v *= BLOWUP_KEEP;
      }
    }
    s.v = Math.max(0, s.v * (1 - ((DRAG + DRAG_V * s.v) * DT) / 1000));
    const px = s.x;
    s.x += (s.v * DT) / 1000;
    if (s.x >= RACE) s.ms = Math.round(s.t - DT + ((RACE - px) / (s.x - px)) * DT);
  }
}

export function plan(durationMs, { rand }) {
  const r = rand();
  const kind = r < 0.1 ? 'slow' : r < 0.4 ? 'paced' : r < 0.65 ? 'steady' : r < 0.85 ? 'masher' : 'gentle';
  const k = 0.95 + rand() * 0.1;
  const s = newSim();
  advance(s, DURATION, rules[kind], k);
  const done = s.ms !== null;
  return { at: done ? s.ms : durationMs, score: done ? s.ms : DNF_BASE + Math.round(RACE - s.x), progress: done ? 1 : s.x / RACE, kind, k };
}

export function sender({ plan: p }) {
  const sim = newSim();
  const done = p.score < DNF_BASE;
  let sent = false;
  return {
    tick(elapsed, say) {
      if (elapsed < 0) return;
      advance(sim, Math.min(elapsed, DURATION), rules[p.kind], p.k);
      if (!sent) say(['g', Math.round(sim.bar * 100) / 100, Math.round(Math.min(sim.x, RACE) * 10) / 10, sim.ms !== null ? 2 : sim.spent > 0 ? 1 : 0], true);
      if (done && !sent && sim.ms !== null) {
        sent = true;
        say(['f', p.score]);
      }
    },
    finish(say) {
      if (done && !sent) {
        sent = true;
        say(['f', p.score]);
      }
    },
    result() {
      return { score: p.score, progress: p.progress };
    },
  };
}
