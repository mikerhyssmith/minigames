import { describe, expect, it } from 'vitest';
import {
  ACCEL, BELL_M, DURATION_MS, RACE_M, ZONE_FAR, ZONE_NEAR, STEP_MS, V_MAX,
  buildPacer, createState, dnfScore, gapNow, pacerPosAt, pacerSpeedAt, reachNow, setHolding, step, tellAt,
  type CyclingState,
} from '../../src/minigames/cycling/logic';

type Policy = (s: CyclingState) => boolean;

function run(seed: number, policy: Policy, stopAfterFinish = true): CyclingState {
  const s = createState(seed);
  for (let i = 0; i < 2700 && !s.finished; i++) {
    setHolding(s, policy(s), s.t);
    step(s);
  }
  void stopAfterFinish;
  return s;
}

const strong: Policy = (s) => {
  if (s.actTwo) {
    const r = reachNow(s);
    if (r.at > bestReach) bestReach = r.at;
    return r.green || r.at < bestReach - 1; // launch at the flag, or when waiting stops helping
  }
  const target = 1.5;
  const tellSeen = tellAt(s.pacer, s.t + 300) && s.t + 300 >= 0; // reacts 300 ms after the puff
  const vp = tellSeen ? pacerSpeedAt(s.pacer, s.t + 600) : pacerSpeedAt(s.pacer, s.t);
  const gap = gapNow(s);
  return gap + (vp - s.speed) * 0.6 > target;
};
const weak = (s: CyclingState): boolean => {
  if (s.actTwo) return true;
  const gap = gapNow(s);
  if (gap > 2) weakHold = true;
  else if (gap < 1) weakHold = false;
  return weakHold;
};
let weakHold = false;
let bestReach = 0;
const idle: Policy = () => false;

const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]!;

describe('tune', () => {
  it('prints', () => {
    const S: number[] = [], W: number[] = [], I: number[] = [];
    let swin = 0;
    for (let seed = 1; seed <= 40; seed++) {
      weakHold = false; bestReach = 0;
      const a = run(seed, strong).score!;
      weakHold = false;
      const b = run(seed, weak).score!;
      S.push(a); W.push(b); I.push(run(seed, idle).score!);
      if (a < b) swin++;
    }
    console.log('bell', buildPacer(1).bellMs, buildPacer(2).bellMs, buildPacer(3).bellMs);
    console.log('strong', median(S), 'weak', median(W), 'idle', median(I), 'strong wins', swin);
    console.log(S.join(','));
    console.log(W.join(','));
    expect(true).toBe(true);
    void ACCEL; void BELL_M; void DURATION_MS; void RACE_M; void ZONE_FAR; void ZONE_NEAR; void STEP_MS; void V_MAX; void dnfScore; void pacerPosAt;
  });
});

describe('diag', () => {
  it('bad seeds', () => {
    for (const seed of [4, 8, 12]) {
      const s = createState(seed);
      let touches = 0;
      for (let i = 0; i < 2700 && !s.finished; i++) {
        setHolding(s, strong(s), s.t);
        const ev = step(s);
        if (ev.some((e) => e.kind === 'touch')) touches++;
        if (s.actTwo && s.bellAt !== null && Math.abs(s.t - s.bellAt) < 10) console.log(seed, 'bell', s.pos.toFixed(1), s.speed.toFixed(1), s.stamina.toFixed(0), 'touches', touches);
        if (i % 300 === 0) console.log(seed, (s.t/1000).toFixed(1), s.pos.toFixed(0), s.speed.toFixed(1), s.stamina.toFixed(0), gapNow(s).toFixed(1), s.holding, reachNow(s).at.toFixed(0));
      }
    }
  });
});
