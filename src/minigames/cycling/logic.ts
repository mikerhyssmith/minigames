// Bike Race, the rules: a straight strip of distance with bends on it, a rider with one input (hold to pedal, let go
// to coast) and a safe speed for every bend. Be above a bend's safe speed at any moment inside it and the rider slides
// off: 1.2 s of crash, then back on the track at walking pace. Three laps of the same course; the score is the finish
// time in ms (lower wins). No I/O, no DOM: the phone, the stage, the bots and the tests all run this.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;         // the kit's fixed step (the test checks)
export const DURATION_MS = 40000;
export const LAPS = 3;
export const V_MAX = 66;                  // px/s flat out
export const ACCEL = 38;                  // px/s^2 while held
export const DRAG = 34;                   // px/s^2 while coasting: how fast a let-go slows the rider
export const WALK = 18;                   // px/s: the speed back on the track after a crash
export const CRASH_MS = 1200;
const DT = 1 / 60;

// ---------------------------------------------------------------- the course
// A straight strip of distance (px along the lap, one px = one unit on the phone's screen) with bends on it. Each
// bend has a safe speed: above it, at any moment inside the bend, the rider crashes. The same bends come round on
// every lap. Level 2 is the tightest: the lowest safe speed, the deepest red, the steepest banking.
export interface Bend {
  from: number;   // where it starts, px along the lap
  to: number;
  vs: number;     // safe speed, px/s
  level: 0 | 1 | 2;
}
export interface Track {
  len: number;       // one lap, px (whole)
  bends: Bend[];     // in order along the lap, none touching the lap line
  bendIx: Int8Array; // the bend each px of the lap belongs to, or -1
}

const SAFE_BASE = [52, 44, 36] as const;

export function buildTrack(seed: number): Track {
  const rng = createRng((Math.imul(seed, 2654435761) + 7) >>> 0).next;
  const levels: Array<0 | 1 | 2> = [0, 1, 2];
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [levels[i], levels[j]] = [levels[j]!, levels[i]!];
  }
  const bends: Bend[] = [];
  let at = 76 + Math.round(rng() * 10); // the run-in from the line to the first bend
  for (const level of levels) {
    const to = at + 38 + level * 5 + Math.round(rng() * 6);
    bends.push({ from: at, to, vs: Math.round((SAFE_BASE[level] + rng() * 3) * 10) / 10, level });
    at = to + 56 + Math.round(rng() * 20);
  }
  const len = bends[bends.length - 1]!.to + 52 + Math.round(rng() * 14);
  const bendIx = new Int8Array(len).fill(-1);
  bends.forEach((b, i) => bendIx.fill(i, b.from, b.to));
  return { len, bends, bendIx };
}

// The bend at distance d along the race (any d: laps wrap), or null on plain track.
export const bendAt = (t: Track, d: number): Bend | null => {
  const id = t.bendIx[Math.floor(((d % t.len) + t.len) % t.len)]!;
  return id < 0 ? null : t.bends[id]!;
};

// The bend the rider is in or the next one coming within `within` px (for the speed bar's tick).
export function bendAhead(t: Track, d: number, within: number): Bend | null {
  for (let a = 0; a <= within; a++) {
    const b = bendAt(t, d + a);
    if (b) return b;
  }
  return null;
}

// ---------------------------------------------------------------- the rider
export interface CyclingState {
  track: Track;
  t: number;          // game ms, a whole number of steps
  dist: number;       // px ridden since the start line
  v: number;          // px/s
  holding: boolean;
  everPressed: boolean;
  crashLeft: number;  // ms of crash still to run, 0 when riding
  crashes: number;
  finished: boolean;
  score: number | null;
}

export function createState(seed: number): CyclingState {
  return { track: buildTrack(seed), t: 0, dist: 0, v: 0, holding: false, everPressed: false, crashLeft: 0, crashes: 0, finished: false, score: null };
}

export function setHolding(s: CyclingState, down: boolean): void {
  s.holding = down;
  if (down) s.everPressed = true;
}

export type CyclingEvent = { kind: 'crash' } | { kind: 'lap'; lap: number } | { kind: 'finish'; ms: number } | { kind: 'timeup'; score: number };

export const lapOf = (s: CyclingState): number => Math.min(LAPS, Math.floor(s.dist / s.track.len) + 1);
export const lapsRidden = (s: CyclingState): number => s.dist / s.track.len;

// One 1/60 s step.
export function step(s: CyclingState): CyclingEvent[] {
  if (s.finished) return [];
  const out: CyclingEvent[] = [];
  s.t += STEP_MS;
  if (s.t > DURATION_MS) {
    s.finished = true;
    s.score = dnfScore(lapsRidden(s));
    return [{ kind: 'timeup', score: s.score }];
  }
  if (s.crashLeft > 0) {
    s.crashLeft -= STEP_MS;
    if (s.crashLeft <= 1e-6) {
      s.crashLeft = 0;
      s.v = WALK;
    }
    return out;
  }
  s.v = Math.max(0, Math.min(V_MAX, s.v + (s.holding ? ACCEL : -DRAG) * DT));
  const before = s.dist;
  s.dist += s.v * DT;
  const total = LAPS * s.track.len;
  if (s.dist >= total) {
    s.finished = true;
    s.score = Math.round(s.t - STEP_MS + (STEP_MS * (total - before)) / (s.v * DT));
    s.dist = total;
    return [{ kind: 'finish', ms: s.score }];
  }
  const c = bendAt(s.track, s.dist);
  if (c && s.v > c.vs) {
    s.v = 0;
    s.crashLeft = CRASH_MS;
    s.crashes++;
    out.push({ kind: 'crash' });
  }
  const lb = Math.floor(before / s.track.len);
  const la = Math.floor(s.dist / s.track.len);
  if (la > lb) out.push({ kind: 'lap', lap: la + 1 });
  return out;
}

// ---------------------------------------------------------------- scores
// A finisher's score is their time (at most DURATION_MS). A rider short of the line when the round ends gets a score
// above 44 000, the fewer laps still to ride the lower, so the order of the unfinished is the order on the road.
export const DNF_BASE = 44001;
export const DNF_PER_LAP = 5000;
export const SCORE_MIN = 18000;
export const SCORE_MAX = DNF_BASE + LAPS * DNF_PER_LAP;
export const dnfScore = (laps: number): number => DNF_BASE + Math.round((LAPS - Math.min(LAPS, Math.max(0, laps))) * DNF_PER_LAP);
export const timeText = (ms: number): string => (ms > 44000 ? 'DNF' : `${(ms / 1000).toFixed(2)}s`);

// A rider on the road for the strip and the board: ranked by distance below every finisher (a score a million
// far up, so a gap between two of them is never read as seconds), text the lap they are on. Distance counts in
// hundredths of a lap (about 4 px), so riders level on the road are level on the board.
export const RUNNING_BASE = 1e9;
export function riderRow(result: PlayerResult | null | undefined, laps: number): { score: number; text: string; tentative: boolean } {
  if (result) return { score: result.score, text: result.text, tentative: false };
  const f = Math.min(LAPS, Math.max(0, laps));
  return { score: RUNNING_BASE + Math.round((LAPS - f) * 100) * 1e5, text: `${Math.min(LAPS, Math.floor(f) + 1)}/${LAPS}`, tentative: true };
}
export const gapText = (d: number): string => (d < 40000 ? (d / 1000).toFixed(2) + 's' : d < 1e8 ? `${(d / 1e7).toFixed(2)}L` : 'FAR');

// ---------------------------------------------------------------- the channel
export const RESULT_TAG = 'f';
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 1000;
export const resultMessage = (score: number): unknown[] => [RESULT_TAG, Math.round(score)];

export function parseResult(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const ms = data[1];
  return typeof ms === 'number' && Number.isFinite(ms) ? Math.round(ms) : null;
}

export const resultSpec: ResultSpec = {
  direction: 'lower-wins',
  fold(prev, m: GameMessage): PlayerResult | undefined {
    const score = parseResult(m.data);
    if (score === null || prev) return prev; // the first result stands
    return { score, text: timeText(score), done: true };
  },
};

// The rider's own state once a second, reliable, so a phone that reloads picks up where it was.
export interface Progress { t: number; dist: number; v: number; crashLeft: number; crashes: number }
export const progressMessage = (s: CyclingState): unknown[] => [PROGRESS_TAG, Math.round(s.t), Math.round(s.dist * 10), Math.round(s.v), Math.round(s.crashLeft), s.crashes];
export function parseProgress(d: unknown): Progress | null {
  if (!Array.isArray(d) || d[0] !== PROGRESS_TAG || d.length < 6 || !d.slice(1, 6).every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
  return { t: d[1] as number, dist: (d[2] as number) / 10, v: d[3] as number, crashLeft: d[4] as number, crashes: d[5] as number };
}
export function restoreFrom(s: CyclingState, p: Progress): void {
  s.dist = Math.min(p.dist, LAPS * s.track.len - 1);
  s.v = p.v;
  s.crashLeft = p.crashLeft;
  s.crashes = p.crashes;
  s.everPressed = true;
}

// The ghost message carries the lap fraction in thousandths (3000 is the line) and a pose code, so riders on the same
// seed's track are drawn at the same place on every phone and the stage.
export const POSE_RIDE = 0;
export const POSE_CRASH = 1;
export const poseCode = (s: CyclingState): number => (s.crashLeft > 0 ? POSE_CRASH : POSE_RIDE);
export const ghostY = (s: CyclingState): number => Math.round((s.dist / s.track.len) * 1000);

// A reference rider for the tests, the e2e and tuning: holds only if, after this step's push, it could still brake in time
// for every bend in the next 300 px down to `margin` of its safe speed (plus `lead` px to spare), and keeps under the
// safe speed inside one. Pure: it reads the state and says whether to hold.
export function carefulHold(s: CyclingState, margin = 0.94, lead = 0): boolean {
  const tr = s.track;
  const v = Math.min(V_MAX, s.v + ACCEL * DT);
  if (v >= V_MAX) return false;
  let last = -1;
  for (let ahead = 0; ahead < 300; ahead += 2) {
    const id = tr.bendIx[Math.floor((((s.dist + ahead) % tr.len) + tr.len) % tr.len)]!;
    if (id < 0 || id === last) continue;
    last = id;
    const limit = tr.bends[id]!.vs * margin;
    if (ahead === 0 && v > limit) return false;
    if (ahead > 0 && v > limit && (v * v - limit * limit) / (2 * DRAG) + lead + v * DT > ahead) return false;
  }
  return true;
}

// The cadence of the pedals follows the distance ridden, so a rider who coasts stops turning (ms of animation time).
export const pedalTime = (dist: number): number => Math.round(dist * 18);
