// Archery rules: pure, seeded, no DOM and no kit drawing. Six arrows on a shared schedule at a target face, shot
// from a standing draw: press to draw, slide to aim against the sway, let go to shoot. Everything is a function of
// the seed and game time, so every phone sees the same wind and the same sway for the same arrow, and an arrow
// released at the same moment with the same aim lands in the same place.
//
// Units are the arena's logical units (360 x 640, y down). Impacts are kept relative to the face's centre, in
// whole units: the score is computed from them, so the stage (which only sees whole units) gets the same number.
// Rivals are pictures: nothing here reads another player's message except the book helpers at the end, which
// only the drawing uses.

import { createRng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the range
export const CENTRE = { x: 180, y: 250 };
export const FACE_R = 120;          // ten rings of 12 u
export const RING_W = 12;
export const TEN_R = 8;              // the 10 ring is 8 u wide (the tuning lever); the rings outside it are 12 u wide
export const X_R = 4;               // the X ring inside the 10
export const PAR_RING_R = 44;       // the pace ring: an arrow inside it is worth 7 or more, 7 an arrow is the par of 42
export const PAR_SCORE = 42000;     // meta.par (test/minigames/archery.test.ts checks they agree)

// ---------------------------------------------------------------- the schedule (game time, ms)
export const ARROWS = 6;
export const WINDOW_MS = 6800;      // arrow k opens at k * WINDOW_MS, on every phone at once
export const SHOT_MS = 5500;        // the shot clock: an arrow not shot by then is TIME
export const FLIGHT_MS = 500;
export const FULL_DRAW_MS = 600;    // held this long after the press, the bow is at full draw
export const EPS = 1e-6;

export const windowStart = (k: number): number => k * WINDOW_MS;
export const deadline = (k: number): number => k * WINDOW_MS + SHOT_MS;
// Which arrow's window game time t is in (0..5; the last window runs on to the end of the round).
export const arrowAt = (t: number): number => Math.min(ARROWS - 1, Math.max(0, Math.floor((t + EPS) / WINDOW_MS)));

// ---------------------------------------------------------------- the shot
export const AIM_MAX = 100;         // the thumb's offset from the centre is capped at this, u
export const WEAK_DROP = 40;        // an arrow let go before full draw lands this far low
export const WIND_PUSH = 5;         // u of drift per point of wind
export const SWAY_BASE = 14;        // sway amplitude for the first SWAY_CALM_MS held
export const SWAY_CALM_MS = 2500;
export const SWAY_GROW = 8;         // u per second after that (fatigue)
export const SWAY_MAX = 40;
export const START_MIN = 60;        // the sight comes up this far from the centre (u) ...
export const START_MAX = 90;        // ... to this far
export const START_FIRST = 70;      // arrow 1: straight below the centre
export const STEP_MS = 1000 / 60;   // the kit's fixed step (test/minigames/archery.test.ts checks)

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------- the round, from the seed
interface Axis {
  p1: number;    // periods, ms
  p2: number;
  f1: number;    // phases, radians
  f2: number;
  w1: number;    // weight of the first sine; the second has 1 - w1, so the figure never leaves -1..1
}

export interface Round {
  start: Point[];                         // where the sight comes up at the press, relative to the centre
  wind: number[];                         // signed points per arrow, + is blowing right; arrow 1 is 0
  sway: Array<{ x: Axis; y: Axis }>;
}

// Arrow 1 (the first, easiest): no wind and a slow fixed sway, never seeded. After that the wind rises.
const WIND_RANGE: Array<[number, number]> = [[0, 0], [1, 3], [2, 4], [3, 5], [4, 6], [4, 6]];
const FIRST_SWAY = {
  x: { p1: 2200, p2: 1500, f1: -1.2, f2: 1, w1: 0.65 }, // f1 centres the mean of the first 3 s on zero (it was 0: a mean of +2 u)
  y: { p1: 1900, p2: 1300, f1: 2, f2: 0.5, w1: 0.65 },
};

export function buildRound(seed: number): Round {
  const rng = createRng(seed);
  const axis = (): Axis => ({
    p1: 700 + rng.next() * 1600,
    p2: 700 + rng.next() * 1600,
    f1: rng.next() * Math.PI * 2,
    f2: rng.next() * Math.PI * 2,
    w1: 0.55 + rng.next() * 0.2,
  });
  const wind: number[] = [];
  const sway: Round['sway'] = [];
  for (let k = 0; k < ARROWS; k++) {
    const [lo, hi] = WIND_RANGE[k]!;
    const strength = lo + rng.int(hi - lo + 1);
    const side = rng.next() < 0.5 ? -1 : 1;
    if (k === 0) {
      wind.push(0);
      sway.push({ x: { ...FIRST_SWAY.x }, y: { ...FIRST_SWAY.y } });
    } else {
      wind.push(strength * side);
      sway.push({ x: axis(), y: axis() });
    }
  }
  // Where the sight comes up: 60 to 90 u from the centre at a seeded angle (arrow 1: 70 u straight below). These
  // draws come after the wind and the sway, so those are the same as before.
  const start: Point[] = [{ x: 0, y: START_FIRST }];
  for (let k = 1; k < ARROWS; k++) {
    const d = START_MIN + rng.next() * (START_MAX - START_MIN);
    const a = rng.next() * Math.PI * 2;
    start.push({ x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d) });
  }
  return { start, wind, sway };
}

export const startOf = (round: Round, k: number): Point => round.start[Math.min(ARROWS - 1, Math.max(0, k))]!;
export const windOf = (round: Round, k: number): number => round.wind[Math.min(ARROWS - 1, Math.max(0, k))]!;

// How far the sight wanders at `held` ms after the press: calm at first, then tiring.
export function swayAmplitude(heldMs: number): number {
  if (heldMs <= SWAY_CALM_MS) return SWAY_BASE;
  return Math.min(SWAY_MAX, SWAY_BASE + (SWAY_GROW * (heldMs - SWAY_CALM_MS)) / 1000);
}

const figure = (a: Axis, h: number): number =>
  a.w1 * Math.sin((2 * Math.PI * h) / a.p1 + a.f1) + (1 - a.w1) * Math.sin((2 * Math.PI * h) / a.p2 + a.f2);

// The sight's sway (relative to where the thumb has put it), in u, `heldMs` after the press.
export function swayAt(round: Round, k: number, heldMs: number): Point {
  const sw = round.sway[Math.min(ARROWS - 1, Math.max(0, k))]!;
  const h = Math.max(0, heldMs);
  const a = swayAmplitude(h);
  return { x: a * figure(sw.x, h), y: a * figure(sw.y, h) };
}

// Where the sight is on the face (relative to the centre) for a thumb offset.
// Exactly the start point plus the thumb offset plus the sway at that instant: nothing eased or carried.
export function sightAt(round: Round, k: number, heldMs: number, offset: Point): Point {
  const s = swayAt(round, k, heldMs);
  const st = startOf(round, k);
  return { x: st.x + offset.x + s.x, y: st.y + offset.y + s.y };
}

// Where the arrow lands, whole units from the centre: the sight at the release, pushed by the wind, and dropped by
// a draw that was not full.
export function impactOf(round: Round, k: number, heldMs: number, offset: Point): Point {
  const s = sightAt(round, k, heldMs, offset);
  const drop = heldMs >= FULL_DRAW_MS ? 0 : WEAK_DROP;
  return { x: Math.round(s.x + windOf(round, k) * WIND_PUSH), y: Math.round(s.y + drop) };
}

// ---------------------------------------------------------------- scoring
// 10 inside 8 u of the centre, then rings 12 u wide out to 1 inside 116 u, 0 outside. Strictly inside: a line is the
// lower ring.
export const ringRadius = (ring: number): number => (ring >= 10 ? TEN_R : RING_W * (11 - ring) - (RING_W - TEN_R));
export function ringOf(x: number, y: number): number {
  const d2 = x * x + y * y;
  for (let ring = 10; ring >= 1; ring--) {
    const r = ringRadius(ring);
    if (d2 < r * r) return ring;
  }
  return 0;
}
export const isX = (x: number, y: number): boolean => x * x + y * y < X_R * X_R;
export const closeness = (x: number, y: number): number => Math.max(0, FACE_R - Math.hypot(x, y));

export interface Shot {
  ring: number;
  x: number | null;      // relative to the centre, whole units; null for TIME
  y: number | null;
  at: number;            // game time of the release (the deadline for TIME)
  landAt: number;        // when it arrives (release + FLIGHT_MS; at once for TIME)
  landed: boolean;
}

// points * 1000 + closeness, rounded once at the end. Shots are { ring, x, y } (x, y null for an arrow not shot).
export function scoreOf(shots: Array<{ ring: number; x: number | null; y: number | null } | null | undefined>): number {
  let points = 0;
  let close = 0;
  for (const s of shots) {
    if (!s) continue;
    points += s.ring;
    if (s.x !== null && s.y !== null) close += closeness(s.x, s.y);
  }
  return points * 1000 + Math.round(close);
}
export const pointsOf = (score: number): number => Math.floor(score / 1000);

// ---------------------------------------------------------------- the round's state
export type Tone = 'good' | 'warn' | 'bad';

// An outcome word for the phone, where the arrow went. Drawn from the game time `at`.
export interface Label {
  text: string;
  tone: Tone;
  x: number | null;      // the impact relative to the centre; null for TIME
  y: number | null;
  at: number;
}

export interface ArcheryState {
  seed: number;
  round: Round;
  steps: number;
  t: number;                           // game ms
  shots: Array<Shot | null>;           // per arrow, set when the arrow is let go (or timed out)
  sent: boolean[];                     // the draw message ['n', k + 1] has gone out for arrow k
  draw: { k: number; pressT: number; offset: Point } | null;
  inputAt: number;                     // game time of the last press, drag or release (for bringing the hint back)
  everShot: boolean;
  labels: Label[];
  total: number;                       // the score of the arrows that have landed
  points: number;                      // ring points of the arrows that have landed
  lastGain: { value: number; at: number } | null; // the last change to the points, for the HUD's "+7"
}

export type ArcheryEvent =
  | { kind: 'draw'; k: number }       // a draw began: send ['n', k + 1] (once per arrow)
  | { kind: 'shot'; k: number }       // an arrow left the bow: send its result
  | { kind: 'time'; k: number }       // the shot clock ran out: send its result (no x, y)
  | { kind: 'land'; k: number };      // an arrow arrived

export function createState(seed: number): ArcheryState {
  return {
    seed, round: buildRound(seed), steps: 0, t: 0,
    shots: Array<Shot | null>(ARROWS).fill(null),
    sent: Array<boolean>(ARROWS).fill(false),
    draw: null, inputAt: 0, everShot: false, labels: [], total: 0, points: 0, lastGain: null,
  };
}

export const shotsMade = (s: ArcheryState): number => s.shots.filter((x) => x !== null).length;
// The score of every arrow let go so far (landed or still flying): what time-up reports and the result message says.
export const scoreNow = (s: ArcheryState): number => scoreOf(s.shots);
export const isDrawing = (s: ArcheryState): boolean => s.draw !== null;

// ---------------------------------------------------------------- input
// Finger down: starts a draw if this arrow's window is open and the arrow is still to be shot. `t` is the game time
// of the touch (judged at the touch).
export function pressDown(s: ArcheryState, t: number): ArcheryEvent[] {
  if (s.draw || t < 0) return [];
  const k = Math.floor((t + EPS) / WINDOW_MS);
  if (k >= ARROWS || t + EPS >= deadline(k) || s.shots[k]) return [];
  s.draw = { k, pressT: t, offset: { x: 0, y: 0 } };
  s.inputAt = t;
  if (s.sent[k]) return [];
  s.sent[k] = true;
  return [{ kind: 'draw', k }];
}

// Relative drag: the sight moves by the thumb, 1:1, kept within AIM_MAX of the centre.
export function addDrag(s: ArcheryState, dx: number, dy: number): void {
  if (!s.draw) return;
  const o = s.draw.offset;
  const st = startOf(s.round, s.draw.k);
  o.x += dx;
  o.y += dy;
  // the aim point (start plus thumb) stays within AIM_MAX of the centre
  const bx = st.x + o.x;
  const by = st.y + o.y;
  const len = Math.hypot(bx, by);
  if (len > AIM_MAX) {
    o.x = (bx * AIM_MAX) / len - st.x;
    o.y = (by * AIM_MAX) / len - st.y;
  }
  s.inputAt = s.t;
}

const toneOf = (ring: number): Tone => (ring >= 9 ? 'good' : ring >= 5 ? 'warn' : 'bad');
export const ringWord = (ring: number, x: number, y: number): string => (isX(x, y) ? 'X' : ring === 0 ? 'MISS' : String(ring));

// Finger up at game time `t`: the arrow goes, judged at that moment, even if the step that notices is a frame later.
export function release(s: ArcheryState, t: number): ArcheryEvent[] {
  const d = s.draw;
  if (!d) return [];
  const k = d.k;
  if (t + EPS >= deadline(k)) return []; // too late: the step at the deadline calls it TIME
  const imp = impactOf(s.round, k, t - d.pressT, d.offset);
  const ring = ringOf(imp.x, imp.y);
  s.shots[k] = { ring, x: imp.x, y: imp.y, at: t, landAt: t + FLIGHT_MS, landed: false };
  s.draw = null;
  s.everShot = true;
  s.inputAt = t;
  return [{ kind: 'shot', k }];
}

// ---------------------------------------------------------------- the round
function landShot(s: ArcheryState, k: number): void {
  const sh = s.shots[k]!;
  sh.landed = true;
  const before = s.points;
  s.points = 0;
  s.total = 0;
  const landed = s.shots.map((x) => (x && x.landed ? x : null));
  s.total = scoreOf(landed);
  s.points = pointsOf(s.total);
  s.lastGain = { value: s.points - before, at: sh.landAt };
  if (sh.x === null || sh.y === null) s.labels.push({ text: 'TIME', tone: 'bad', x: null, y: null, at: sh.landAt });
  else s.labels.push({ text: ringWord(sh.ring, sh.x, sh.y), tone: toneOf(sh.ring), x: sh.x, y: sh.y, at: sh.landAt });
  if (s.labels.length > 6) s.labels.shift();
}

// Advance one fixed step. Returns what happened, in order.
export function step(s: ArcheryState, dtMs = STEP_MS): ArcheryEvent[] {
  void dtMs;
  s.steps++;
  s.t = (s.steps * 1000) / 60;
  const events: ArcheryEvent[] = [];
  for (let k = 0; k < ARROWS; k++) {
    if (!s.shots[k] && s.t + EPS >= deadline(k)) {
      s.shots[k] = { ring: 0, x: null, y: null, at: deadline(k), landAt: deadline(k), landed: false };
      if (s.draw?.k === k) s.draw = null;
      events.push({ kind: 'time', k });
    }
    const sh = s.shots[k];
    if (sh && !sh.landed && s.t + EPS >= sh.landAt) {
      landShot(s, k);
      events.push({ kind: 'land', k });
    }
  }
  return events;
}

// A reloaded phone: take its own earlier result (from the replayed stream) as done, so catching up neither sends
// it again nor forgets it.
export function adoptOwn(s: ArcheryState, r: ParsedResult, at: number): void {
  const k = r.arrow - 1;
  if (k < 0 || k >= ARROWS || s.shots[k]) return;
  const timed = r.x === null || r.y === null;
  s.shots[k] = { ring: r.ring, x: r.x, y: r.y, at, landAt: timed ? at : at + FLIGHT_MS, landed: false };
  s.sent[k] = true;
  s.everShot = true;
}

// ---------------------------------------------------------------- results on the channel
// ['r', arrow, ring, x, y, total] when an arrow leaves the bow (x, y relative to the centre in whole units, null for
// TIME), total the sender's score after it. ['n', arrow] when a draw begins. A player who never shoots still sends
// one TIME result per arrow.
export const RESULT_TAG = 'r';
export const DRAW_TAG = 'n';

export function resultMessage(s: ArcheryState, k: number): unknown[] {
  const sh = s.shots[k]!;
  return [RESULT_TAG, k + 1, sh.ring, sh.x, sh.y, scoreNow(s)];
}
export const drawMessage = (k: number): unknown[] => [DRAW_TAG, k + 1];

export interface ParsedResult {
  arrow: number;       // 1..6
  ring: number;
  x: number | null;
  y: number | null;
  total: number;
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const [, arrow, ring, x, y, total] = data as unknown[];
  if (typeof arrow !== 'number' || !Number.isInteger(arrow) || arrow < 1 || arrow > ARROWS) return null;
  if (typeof ring !== 'number' || typeof total !== 'number' || !Number.isFinite(total)) return null;
  const hasXY = typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y);
  return { arrow, ring, x: hasXY ? (x as number) : null, y: hasXY ? (y as number) : null, total: Math.round(total) };
}

export function parseDraw(data: unknown): number | null {
  if (!Array.isArray(data) || data[0] !== DRAW_TAG) return null;
  const a = data[1];
  return typeof a === 'number' && Number.isInteger(a) && a >= 1 && a <= ARROWS ? a : null;
}

// The leaderboard and strip: a player's score is the total of their latest result, shown as the points alone.
export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev && (prev.attempts ?? 0) > r.arrow) return undefined; // an older arrow's result arriving late
    return { score: r.total, text: String(pointsOf(r.total)), attempts: r.arrow, done: r.arrow >= ARROWS };
  },
};

// ---------------------------------------------------------------- what everyone has shot (pictures only)
export interface LandedArrow {
  arrow: number;       // 1..6
  ring: number;
  x: number | null;
  y: number | null;
  at: number;          // the result's time
  landAt: number;
}

export type ArcherAnim = 'idle' | 'bowDraw' | 'bowHold' | 'bowRelease' | 'cheer' | 'slump';
export const DRAW_ANIM_MS = 440;      // bowDraw's three frames
export const CHEER_MS = 1400;

// Every player's arrows and their latest draw, from the stream (phones and stage alike). Messages are fed once, in
// order; each arrow is listed once.
export class ArrowBook {
  private arrows = new Map<string, LandedArrow[]>();
  private draws = new Map<string, { arrow: number; at: number }>();

  push(m: GameMessage): void {
    const r = parseResult(m.data);
    if (r) {
      let list = this.arrows.get(m.from);
      if (!list) this.arrows.set(m.from, (list = []));
      if (list.some((a) => a.arrow === r.arrow)) return;
      const timed = r.x === null || r.y === null;
      list.push({ arrow: r.arrow, ring: r.ring, x: r.x, y: r.y, at: m.at, landAt: timed ? m.at : m.at + FLIGHT_MS });
      return;
    }
    const n = parseDraw(m.data);
    if (n !== null) {
      const prev = this.draws.get(m.from);
      if (!prev || n >= prev.arrow) this.draws.set(m.from, { arrow: n, at: m.at });
    }
  }

  arrowsOf(id: string): LandedArrow[] {
    return this.arrows.get(id) ?? [];
  }

  // The arrows of `id` that have arrived by game time `now`.
  landed(id: string, now: number): LandedArrow[] {
    return this.arrowsOf(id).filter((a) => a.landAt <= now);
  }

  latest(id: string): LandedArrow | null {
    let best: LandedArrow | null = null;
    for (const a of this.arrowsOf(id)) if (!best || a.arrow > best.arrow) best = a;
    return best;
  }

  // What this player's archer is doing at game time `now`, and for how long it has been doing it.
  pose(id: string, now: number): { anim: ArcherAnim; t: number } {
    const n = this.draws.get(id);
    const r = this.latest(id);
    if (n && now >= n.at && (!r || n.arrow > r.arrow) && now - n.at < SHOT_MS + FLIGHT_MS) {
      const since = now - n.at;
      return since < DRAW_ANIM_MS ? { anim: 'bowDraw', t: since } : { anim: 'bowHold', t: since - DRAW_ANIM_MS };
    }
    if (r && r.x !== null && now >= r.at) {
      const since = now - r.at;
      if (since < FLIGHT_MS) return { anim: 'bowRelease', t: since };
      if (since < FLIGHT_MS + CHEER_MS) return { anim: r.ring >= 9 ? 'cheer' : r.ring <= 4 ? 'slump' : 'idle', t: since - FLIGHT_MS };
    }
    return { anim: 'idle', t: Math.max(0, now) };
  }
}

// Feeds the leaderboard when an arrow arrives rather than when it is let go, so the board never says a score
// before the arrow has landed. TIME results land at once.
export class LandingFeed {
  private pending: GameMessage[] = [];

  constructor(private push: (m: GameMessage) => void) {}

  add(m: GameMessage): void {
    if (parseResult(m.data)) this.pending.push(m);
  }

  drain(now: number): void {
    if (this.pending.length === 0) return;
    const keep: GameMessage[] = [];
    for (const m of this.pending) {
      const r = parseResult(m.data)!;
      const lands = r.x === null ? m.at : m.at + FLIGHT_MS;
      if (lands <= now) this.push(m);
      else keep.push(m);
    }
    this.pending = keep;
  }
}
