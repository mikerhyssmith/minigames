import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook, rankRows } from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  ACCEL, BELL_M, DRAG, DRAG_DRAFT, V_CLAMP, PACER_V0, FIRST_SURGE_JITTER, PACER_EASE, DURATION_MS, LIMIT_MS, GAIN_DRAFT, GAIN_EASE, DRAIN_OUT, DRAIN_SPRINT, GRACE_MS, LAP_M, PAR_MS, RACE_M,
  START_GAP, STEP_MS, TIRED_V, PROGRESS_EVERY_MS, catchUp, parseProgress, progressMessage, stageRow, TOUCH_GAP, TOUCH_MS, V_MAX, ZONE_FAR, ZONE_NEAR,
  applyOwnResult, buildPacer, createState, dnfScore, gapNow, gapText, liveScore, projectMs, pacerPosAt, pacerSpeedAt, parseResult, poseCode,
  TELL_MS, reachDistance, reachNow, resultMessage, resultSpec, ride, setHolding, step, tellAt,
  type Core, type CyclingState, type Mode,
} from '../../src/minigames/cycling/logic';

type Policy = (s: CyclingState) => boolean;
const log = (m: string): void => console.log(m);

function run(seed: number, policy: Policy): CyclingState {
  const s = createState(seed);
  for (let i = 0; i < 2700 && !s.finished; i++) {
    setHolding(s, policy(s), s.t);
    step(s);
  }
  return s;
}

const runSteps = (s: CyclingState, n: number, hold: boolean): void => {
  for (let i = 0; i < n && !s.finished; i++) {
    setHolding(s, hold, s.t);
    step(s);
  }
};

// ---------------------------------------------------------------- the three riders of the skill test
// Strong: feathers to sit mid-zone, reacts to the tell 300 ms after the puff, launches when the reach flag is green
// (or when waiting stops helping).
function strongPolicy(seed = 0, crisp = false): Policy {
  let best = 0;
  // A realistic rider, not a perfect one: a reaction time of 120 to 250 ms before the decision changes, and it
  // reads the flag and the gap by eye (the same jitter on the launch).
  let a = (seed * 2654435761 + 12345) >>> 0;
  const rnd = (): number => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  let held = false;
  let until = 0;
  let greenSeen = -1;
  const decide = (s: CyclingState): boolean => {
    if (s.actTwo) {
      // eases after the pull-off and launches on the green flag (or, if the bar can never reach the line, 60 m out)
      const r = reachNow(s);
      if (r.at > best) best = r.at;
      if (r.go && greenSeen < 0 && !crisp) greenSeen = s.t + 150 + rnd() * 150; // sees the flag, then presses
      return crisp ? r.go || RACE_M - s.pos < 60 : (greenSeen >= 0 && s.t >= greenSeen) || RACE_M - s.pos < 60;
    }
    const seen = tellAt(s.pacer, s.t + 300);
    const vp = seen ? pacerSpeedAt(s.pacer, s.t + 600) : pacerSpeedAt(s.pacer, s.t);
    // hold while the gap that would be left after letting go (the closing speed, plus what this decision adds, over
    // the draft's 0.55 m/s^2) stays in the zone
    const rel = s.speed - vp;
    return rel <= 0 ? gapNow(s) - rel * 0.5 > 1.5 : gapNow(s) - (rel + 0.8) ** 2 / 1.1 > 1.0;
  };
  return (s) => {
    if (s.t >= until) {
      held = decide(s);
      until = crisp ? s.t + 50 : s.t + 160 + rnd() * 200;
    }
    return held;
  };
}
// Weak: a person, riding as the round-2 critic did. Named constants: it reacts 350 +- 100 ms late to what it sees (the
// gap, the flag, the words), ignores the pacer's tell, looks ahead not at all (when a surge leaves it behind it chases
// back holding and lets go when it sees itself in the green, arriving with closing speed), at the bell waits for GO,
// holds, and eases at LEGS LOW for a moment, then holds again.
const WEAK_REACT_MS = 350;
const WEAK_REACT_JITTER = 100;
const WEAK_LEGS_LOW = 30;      // LEGS LOW shows below this while holding
const WEAK_EASE_MS = 900;      // how long it eases once the words said so
const WEAK_EASE_JITTER = 300;
function weakPolicy(seed = 0): Policy {
  let a = (seed * 2654435761 + 777) >>> 0;
  const rnd = (): number => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296); // 0..1
  const sym = (): number => rnd() * 2 - 1; // -1..1
  const seen: { t: number; gap: number; go: boolean; low: boolean }[] = [];
  let easeUntil = -1;
  let wasLow = false;
  return (s) => {
    const delay = WEAK_REACT_MS + sym() * WEAK_REACT_JITTER;
    seen.push({ t: s.t, gap: gapNow(s), go: s.actTwo && reachNow(s).go, low: s.holding && s.stamina < WEAK_LEGS_LOW });
    while (seen.length > 2 && seen[1]!.t <= s.t - delay) seen.shift();
    const v = seen[0]!;
    if (s.legs) return false; // LEGS GONE: EASE OFF, it says
    if (s.actTwo) {
      if (!v.go) return false; // WAIT
      if (v.low && !wasLow) easeUntil = s.t + WEAK_EASE_MS + sym() * WEAK_EASE_JITTER;
      wasLow = v.low;
      return s.t >= easeUntil;
    }
    return v.gap > ZONE_FAR; // behind the green: hold; in it or ahead: let go
  };
}
const idlePolicy: Policy = () => false;
const holdAllPolicy: Policy = () => true;
// press-release spam at hz presses a second (down for half of each period)
// blind metronomes: hold `on` ms of every 1000 from the go
const metroPolicy = (on: number): Policy => (s) => s.t % 1000 < on;
const spamPolicy = (hz: number): Policy => (s) => Math.floor((s.t * hz * 2) / 1000) % 2 === 0;

const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

// The fastest a rider can go: sit right behind the pacer, then launch at the best moment.
function fastest(seed: number): number {
  let best = Infinity;
  for (let delay = 0; delay <= 7000; delay += 50) {
    const s = createState(seed);
    const pre = strongPolicy(seed, true); // no reaction time
    for (let i = 0; i < 2700 && !s.finished; i++) {
      const hold = s.actTwo ? s.t - (s.bellAt ?? 0) >= delay : pre(s);
      setHolding(s, hold, s.t);
      step(s);
    }
    if (s.score !== null) best = Math.min(best, s.score);
  }
  return best;
}

describe('diag', () => {
  it('diag', () => {
    const rows: string[] = [];
    for (const [name, mk] of [['strong', (sd: number) => strongPolicy(sd)], ['weak', (sd: number) => weakPolicy(sd)]] as const) {
      const out: number[] = [];
      let touches = 0, stamAtBell = 0, gapAtBell = 0, goAfter = 0, legsGone = 0, fin = 0;
      for (const seed of SEEDS) {
        const s = createState(seed);
        const pol = mk(seed);
        let bellGot = false, goAt = -1;
        for (let i = 0; i < 2700 && !s.finished; i++) {
          setHolding(s, pol(s), s.t);
          const ev = step(s);
          for (const e of ev) { if (e.kind === 'touch') touches++; if (e.kind === 'legs') legsGone++; }
          if (s.actTwo && !bellGot) { bellGot = true; stamAtBell += s.stamina; gapAtBell += gapNow(s); }
          if (s.actTwo && goAt < 0 && reachNow(s).go) { goAt = s.t; goAfter += s.t - (s.bellAt ?? 0); }
        }
        out.push(s.score!); if (s.score! <= DURATION_MS) fin++;
      }
      rows.push(`${name}: median ${median(out)} finishing ${fin}/40 touches ${touches} legsGone ${legsGone} stamina@bell ${(stamAtBell / 40).toFixed(0)} gap@bell ${(gapAtBell / 40).toFixed(2)} GO ${(goAfter / 40000).toFixed(2)}s after bell`);
    }
    console.log(rows.join('\n'));
  });
});
