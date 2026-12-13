// Bike Race, the rules: a closed circuit from the seed, a rider with one input (hold to pedal, let go to coast) and a
// safe speed for every corner. Enter a corner above its safe speed and the rider skids off: 1.2 s of crash, then back
// on the track at walking pace. Three laps; the score is the finish time in ms (lower wins). No I/O, no DOM: the phone,
// the stage, the bots and the tests all run this. Distances are px of the 180 x 320 art buffer along the centre line.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

export const STEP_MS = 1000 / 60;         // the kit's fixed step (the test checks)
export const DURATION_MS = 40000;
export const LAPS = 3;
export const TRACK_W = 14;                // the road's width, px
export const V_MAX = 66;                  // px/s flat out
export const ACCEL = 38;                  // px/s^2 while held
export const DRAG = 34;                   // px/s^2 while coasting: how fast a let-go slows the rider
export const WALK = 18;                   // px/s: the speed back on the track after a crash
export const CRASH_MS = 1200;
export const V_SAFE_K = 13;               // a corner of radius r (px) is safe up to V_SAFE_K * sqrt(r) px/s
export const TOLERANCE = 1.05;            // the speed a corner forgives: this much over its safe speed
const DT = 1 / 60;

// ---------------------------------------------------------------- the circuit
export interface Corner {
  from: number;  // arc length where it starts, px along the lap
  to: number;
  radius: number;
  vs: number;    // safe speed, px/s
  level: 0 | 1 | 2; // 2 is the tightest: how strongly it is painted
  side: 1 | -1;  // 1 turns right on screen (clockwise), -1 left
}
export interface Track {
  len: number;     // one lap, px (whole: one sample per px)
  x: number[];     // the centre line, one point per px of arc length, start/finish at 0
  y: number[];
  corner: Int8Array; // the corner each sample belongs to, or -1
  corners: Corner[];
}

const dist2 = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

export function buildTrack(seed: number): Track {
  const rng = createRng((Math.imul(seed, 2654435761) + 7) >>> 0).next;
  const n = 6 + Math.floor(rng() * 3); // 6 to 8 vertices round a rough ellipse
  const cx = 90;
  const cy = 182;
  const vx: number[] = [];
  const vy: number[] = [];
  for (let i = 0; i < n; i++) {
    const th = ((i + (rng() - 0.5) * 0.36) / n) * Math.PI * 2 - Math.PI / 2;
    const f = 0.78 + rng() * 0.27;
    vx.push(cx + 60 * f * Math.cos(th));
    vy.push(cy + 98 * f * Math.sin(th));
  }
  // every vertex is rounded by an arc of its own radius; the arcs must leave room for the straights between them
  const dirs = vx.map((_, i) => {
    const j = (i + 1) % n;
    const l = dist2(vx[i]!, vy[i]!, vx[j]!, vy[j]!);
    return { dx: (vx[j]! - vx[i]!) / l, dy: (vy[j]! - vy[i]!) / l, l };
  });
  const turn = vx.map((_, i) => {
    const a = dirs[(i + n - 1) % n]!;
    const b = dirs[i]!;
    return Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy); // + turns right on screen (y down)
  });
  const radius = vx.map((_, i) => {
    const want = 9 + rng() * 17;
    const room = 0.46 * Math.min(dirs[(i + n - 1) % n]!.l, dirs[i]!.l);
    return Math.max(9, Math.min(want, 44, room / Math.tan(Math.max(0.05, Math.abs(turn[i]!)) / 2)));
  });
  // walk the outline into a dense polyline, tagging each point with its corner vertex
  const px: number[] = [];
  const py: number[] = [];
  const tag: number[] = [];
  const push = (x: number, y: number, t: number): void => {
    px.push(x);
    py.push(y);
    tag.push(t);
  };
  for (let i = 0; i < n; i++) {
    const a = dirs[(i + n - 1) % n]!;
    const b = dirs[i]!;
    const tl = radius[i]! * Math.tan(Math.abs(turn[i]!) / 2);
    const ax = vx[i]! - a.dx * tl;
    const ay = vy[i]! - a.dy * tl;
    const bx = vx[i]! + b.dx * tl;
    const by = vy[i]! + b.dy * tl;
    const s = Math.sign(turn[i]!) || 1;
    // the arc's centre is `radius` to the inside of the turn from its first point
    const ox = ax - s * a.dy * radius[i]!;
    const oy = ay + s * a.dx * radius[i]!;
    const a0 = Math.atan2(ay - oy, ax - ox);
    const steps = Math.max(2, Math.ceil(radius[i]! * Math.abs(turn[i]!) * 2));
    for (let k = 0; k < steps; k++) {
      const an = a0 + s * Math.abs(turn[i]!) * (k / steps);
      push(ox + radius[i]! * Math.cos(an), oy + radius[i]! * Math.sin(an), i);
    }
    // the straight to the next vertex's arc, in half-px steps
    const j = (i + 1) % n;
    const tj = radius[j]! * Math.tan(Math.abs(turn[j]!) / 2);
    const nx = vx[j]! - b.dx * tj;
    const ny = vy[j]! - b.dy * tj;
    const sl = dist2(bx, by, nx, ny);
    const m = Math.max(1, Math.round(sl * 2));
    for (let k = 0; k < m; k++) push(bx + ((nx - bx) * k) / m, by + ((ny - by) * k) / m, -1);
  }
  // resample at one point per px of arc length
  const cum = [0];
  for (let i = 1; i <= px.length; i++) cum.push(cum[i - 1]! + dist2(px[i - 1]!, py[i - 1]!, px[i % px.length]!, py[i % px.length]!));
  const len = Math.round(cum[px.length]!);
  const k = cum[px.length]! / len;
  const rx: number[] = [];
  const ry: number[] = [];
  const rt: number[] = [];
  let j = 0;
  for (let i = 0; i < len; i++) {
    const at = i * k;
    while (cum[j + 1]! <= at) j++;
    const u = (at - cum[j]!) / Math.max(1e-9, cum[j + 1]! - cum[j]!);
    const jn = (j + 1) % px.length;
    rx.push(px[j]! + (px[jn]! - px[j]!) * u);
    ry.push(py[j]! + (py[jn]! - py[j]!) * u);
    rt.push(tag[j]!);
  }
  // a vertex is a corner when its safe speed is below flat out; the start/finish is the middle of the longest straight
  const isCorner = (v: number): boolean => v >= 0 && V_SAFE_K * Math.sqrt(radius[v]!) < V_MAX * 0.97;
  let bestAt = 0;
  let bestLen = -1;
  for (let i = 0, run = 0; i < 2 * len; i++) {
    if (isCorner(rt[i % len]!)) run = 0;
    else if (++run > bestLen) {
      bestLen = run;
      bestAt = i - Math.floor(run / 2);
    }
  }
  const x: number[] = [];
  const y: number[] = [];
  const tg: number[] = [];
  for (let i = 0; i < len; i++) {
    const q = (((bestAt + i) % len) + len) % len;
    x.push(rx[q]!);
    y.push(ry[q]!);
    tg.push(isCorner(rt[q]!) ? rt[q]! : -1);
  }
  const corner = new Int8Array(len).fill(-1);
  const corners: Corner[] = [];
  const seen = new Map<number, number>();
  for (let i = 0; i < len; i++) {
    if (tg[i]! < 0) continue;
    let id = seen.get(tg[i]!);
    if (id === undefined) {
      id = corners.length;
      seen.set(tg[i]!, id);
      const r = radius[tg[i]!]!;
      const vs = V_SAFE_K * Math.sqrt(r);
      corners.push({ from: i, to: i, radius: r, vs, level: vs < 47 ? 2 : vs < 57 ? 1 : 0, side: turn[tg[i]!]! > 0 ? 1 : -1 });
    }
    corners[id]!.to = i + 1;
    corner[i] = id;
  }
  return { len, x, y, corner, corners };
}

// The point and heading (radians, 0 = right, y down) at distance d along the lap (any d: it wraps).
export function trackAt(t: Track, d: number): { x: number; y: number; h: number } {
  const w = ((d % t.len) + t.len) % t.len;
  const i = Math.floor(w);
  const u = w - i;
  const j = (i + 1) % t.len;
  const k = (i + 2) % t.len;
  return {
    x: t.x[i]! + (t.x[j]! - t.x[i]!) * u,
    y: t.y[i]! + (t.y[j]! - t.y[i]!) * u,
    h: Math.atan2(t.y[k]! - t.y[i]!, t.x[k]! - t.x[i]!),
  };
}

export const cornerAt = (t: Track, d: number): Corner | null => {
  const id = t.corner[Math.floor((((d % t.len) + t.len) % t.len))]!;
  return id < 0 ? null : t.corners[id]!;
};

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
  const c = cornerAt(s.track, s.dist);
  if (c && s.v > c.vs * TOLERANCE) {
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
// for every corner in the next 300 px down to `margin` of its safe speed (plus `lead` px to spare), and keeps under the
// safe speed inside one. Pure: it reads the state and says whether to hold.
export function carefulHold(s: CyclingState, margin = 0.94, lead = 0): boolean {
  const tr = s.track;
  const v = Math.min(V_MAX, s.v + ACCEL * DT);
  if (v >= V_MAX) return false;
  let last = -1;
  for (let ahead = 0; ahead < 300; ahead += 2) {
    const id = tr.corner[Math.floor((((s.dist + ahead) % tr.len) + tr.len) % tr.len)]!;
    if (id < 0 || id === last) continue;
    last = id;
    const c = tr.corners[id]!;
    const limit = c.vs * margin;
    if (ahead === 0 && v > limit) return false;
    if (ahead > 0 && v > limit && (v * v - limit * limit) / (2 * DRAG) + lead + v * DT > ahead) return false;
  }
  return true;
}
