// Crossfire rules, pure and seeded. One seeded player is the gunner, the rest
// are dodgers. The gunner calls strikes with a normal channel message
// ['s', x, y]; a strike that is far enough after the previous counted one makes
// a warning circle that detonates WARN_MS after the message's timestamp. A
// dodger inside a circle when it detonates is out and says so with ['o', ms].
// Everything here is a function of the seed, the players and the ordered
// stream, so every phone and the stage agree without the server knowing the rules.

import { createRng } from '../../shared/rng';

// The floor: an open rectangle inside the 360 x 640 arena (y down).
export const FLOOR = { x: 20, y: 108, w: 320, h: 420 } as const;
export const AVATAR_R = 14;
// Where an avatar's centre may be: the floor, shrunk by the avatar's radius.
export const PLAY = {
  x: FLOOR.x + AVATAR_R, y: FLOOR.y + AVATAR_R, w: FLOOR.w - 2 * AVATAR_R, h: FLOOR.h - 2 * AVATAR_R,
} as const;

export const MAX_SPEED = 220;     // u/s, dodgers
export const MAX_BACKLOG = 60;    // how far the finger may run ahead of the avatar, u

export const STRIKE_R = 75;       // warning circle radius, u
export const WARN_MS = 800;       // from the strike message's `at` to the detonation
// A strike counts only this long after the previous counted one. One gunner
// cannot threaten a crowd at the pace that suits two or three dodgers, so the
// cooldown shortens as the dodgers grow in number. The one place the rule lives:
// the reducer, the gunner's cooldown bar and the tests all call it.
export function cooldownMs(dodgers: number): number {
  return dodgers <= 4 ? 550 : dodgers <= 7 ? 420 : 320;
}
// No strike counts before this game time: a dodger needs a moment to find their avatar, and the
// gunner needs the same moment to see the floor. One place for the rule (the reducer, the gunner's
// phone and bar, and the bots all use it).
export const GRACE_MS = 2000;
export const strikesOpen = (at: number): boolean => at >= GRACE_MS;
// The game time the gunner may next strike: not before GRACE_MS, and one cooldown after the last
// counted strike (`lastCounted`) or after the gunner's own last message (`lastSent`).
export function strikeReadyAt(lastCounted: number | null, lastSent: number, dodgers: number): number {
  const cd = cooldownMs(dodgers);
  return Math.max(GRACE_MS, lastCounted === null ? -Infinity : lastCounted + cd, lastSent + cd);
}
export const SILENT_MS = 1500;    // a dodger not heard for this long at the end has gone silent (the kit's ghost silence)

export const STRIKE_TAG = 's';
export const OUT_TAG = 'o';

export interface Point {
  x: number;
  y: number;
}

export interface Strike extends Point {
  at: number;          // the message's timestamp, ms since go
  detonateAt: number;  // at + WARN_MS
}

export interface Msg {
  from: string;
  at: number;
  data: unknown;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

// ---- roles and start positions -------------------------------------------

export interface Roles {
  gunnerId: string;
  dodgerIds: string[]; // in the players' order
}

// The gunner is a seeded pick from the round's players (same order on every phone).
export function assignRoles(seed: number, players: readonly { id: string }[]): Roles {
  const gunner = players[createRng(seed).int(players.length)]!;
  return { gunnerId: gunner.id, dodgerIds: players.filter((p) => p.id !== gunner.id).map((p) => p.id) };
}

// Seeded start positions, spread out: each dodger takes the best of several
// random candidates, the one furthest from those already placed.
export function startPositions(seed: number, dodgerIds: readonly string[]): Record<string, Point> {
  const rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  const margin = 24; // keeps the first strike from being a free kill at a wall
  const placed: Point[] = [];
  const out: Record<string, Point> = {};
  for (const id of dodgerIds) {
    let best: Point | null = null;
    let bestD = -1;
    for (let k = 0; k < 24; k++) {
      const p = {
        x: Math.round(PLAY.x + margin + rng.next() * (PLAY.w - 2 * margin)),
        y: Math.round(PLAY.y + margin + rng.next() * (PLAY.h - 2 * margin)),
      };
      const d = placed.reduce((m, q) => Math.min(m, Math.hypot(p.x - q.x, p.y - q.y)), Infinity);
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    placed.push(best!);
    out[id] = best!;
  }
  return out;
}

// ---- movement (relative drag, as Last Tile) --------------------------------

export interface Mover {
  x: number;
  y: number;
  pendingX: number; // drag the finger has made that the avatar has not yet followed
  pendingY: number;
}

export const startMover = (p: Point): Mover => ({ x: p.x, y: p.y, pendingX: 0, pendingY: 0 });

export function addDrag(m: Mover, dx: number, dy: number): void {
  m.pendingX += dx;
  m.pendingY += dy;
  const len = Math.hypot(m.pendingX, m.pendingY);
  if (len > MAX_BACKLOG) {
    m.pendingX *= MAX_BACKLOG / len;
    m.pendingY *= MAX_BACKLOG / len;
  }
}

// One step of dtMs: the backlog is worked off at no more than MAX_SPEED, inside the floor.
export function stepMover(m: Mover, dtMs: number): void {
  const len = Math.hypot(m.pendingX, m.pendingY);
  if (len === 0) return;
  const move = Math.min(len, (MAX_SPEED * dtMs) / 1000);
  const k = move / len;
  m.x = clamp(m.x + m.pendingX * k, PLAY.x, PLAY.x + PLAY.w);
  m.y = clamp(m.y + m.pendingY * k, PLAY.y, PLAY.y + PLAY.h);
  m.pendingX -= m.pendingX * k;
  m.pendingY -= m.pendingY * k;
}

// ---- strikes ----------------------------------------------------------------

// A strike message's centre, in whole units, clamped to the floor; null if it is not one.
export function parseStrike(data: unknown): Point | null {
  if (!Array.isArray(data) || data[0] !== STRIKE_TAG) return null;
  const x = data[1];
  const y = data[2];
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x: clamp(Math.round(x), FLOOR.x, FLOOR.x + FLOOR.w),
    y: clamp(Math.round(y), FLOOR.y, FLOOR.y + FLOOR.h),
  };
}

// Whether a tap is on (or just beside) the floor, so the gunner's phone can ignore taps elsewhere.
export const nearFloor = (p: Point, slack = 24): boolean =>
  p.x >= FLOOR.x - slack && p.x <= FLOOR.x + FLOOR.w + slack && p.y >= FLOOR.y - slack && p.y <= FLOOR.y + FLOOR.h + slack;

// A dodger's centre inside the circle (the edge counts as inside).
export const isHit = (x: number, y: number, s: Point): boolean => (x - s.x) ** 2 + (y - s.y) ** 2 <= STRIKE_R ** 2;

// When a dodger is judged for a strike: at the detonation, or at arrival if the message came later.
export const judgeTime = (s: Strike, arrivedT: number): number => Math.max(s.detonateAt, arrivedT);

// A strike that reaches a phone this long after it went off was not seen by that phone (it was
// reloading, or the replay after a reload is handing over the round so far): it is not judged.
// Ordinary lateness, a few hundred ms, is still judged at the arrival (judgeTime).
export const STALE_MS = 1000;
export const isStale = (s: Strike, arrivedT: number): boolean => arrivedT > s.detonateAt + STALE_MS;

// 0 when the strike was called, 1 at the detonation.
export const warnProgress = (s: Strike, t: number): number => clamp((t - s.at) / WARN_MS, 0, 1);

// Ms survived as the score of a dodger who went out at game time t.
export const survivedMs = (t: number, durationMs: number): number => Math.round(clamp(t, 0, durationMs));

// ---- the round, from the ordered stream ----------------------------------------

export interface Round {
  gunnerId: string;
  dodgerIds: string[];
  strikes: Strike[];                // counted strikes, in order
  lastStrikeAt: number | null;      // `at` of the last counted strike
  heard: Map<string, number>;       // dodger id -> `at` of the last message from them
  out: Map<string, number>;         // dodger id -> ms survived, from their ['o', ms]
}

export function newRound(seed: number, players: readonly { id: string }[]): Round {
  const r = assignRoles(seed, players);
  return { ...r, strikes: [], lastStrikeAt: null, heard: new Map(), out: new Map() };
}

export type Applied =
  | { kind: 'strike'; strike: Strike }
  | { kind: 'rejected' }                   // a strike inside the cooldown
  | { kind: 'out'; id: string; ms: number }
  | { kind: 'none' };

// Applies one message of the stream, in order. A strike counts only from the
// gunner and only if at least cooldownMs(dodgers) after the previous counted one (a
// rejected strike does not restart the cooldown). A dodger is "heard" by any
// message; ['o', ms] marks it out (the first one only).
export function applyMessage(r: Round, m: Msg, durationMs: number): Applied {
  if (m.from === r.gunnerId) {
    const p = parseStrike(m.data);
    if (!p) return { kind: 'none' };
    if (!strikesOpen(m.at)) return { kind: 'rejected' };
    if (r.lastStrikeAt !== null && m.at - r.lastStrikeAt < cooldownMs(r.dodgerIds.length)) return { kind: 'rejected' };
    r.lastStrikeAt = m.at;
    const strike: Strike = { x: p.x, y: p.y, at: m.at, detonateAt: m.at + WARN_MS };
    r.strikes.push(strike);
    return { kind: 'strike', strike };
  }
  if (!r.dodgerIds.includes(m.from)) return { kind: 'none' };
  r.heard.set(m.from, Math.max(r.heard.get(m.from) ?? -Infinity, m.at));
  const d = m.data;
  if (Array.isArray(d) && d[0] === OUT_TAG && typeof d[1] === 'number' && Number.isFinite(d[1]) && !r.out.has(m.from)) {
    const ms = survivedMs(d[1], durationMs);
    r.out.set(m.from, ms);
    return { kind: 'out', id: m.from, ms };
  }
  return { kind: 'none' };
}

// The round after a whole stream (tests, and anything that wants the result at once).
export function replay(seed: number, players: readonly { id: string }[], stream: readonly Msg[], durationMs: number): Round {
  const r = newRound(seed, players);
  for (const m of stream) applyMessage(r, m, durationMs);
  return r;
}

// How long one dodger survived, as the gunner counts it: the ms in their
// ['o'], else the whole round, unless they went silent (nothing heard from
// them for SILENT_MS before `now`, which is the end of the round unless the
// phone wants a live figure), in which case until last heard.
export function survivalOf(r: Round, id: string, durationMs: number, now: number = durationMs): number {
  const o = r.out.get(id);
  if (o !== undefined) return o;
  const last = r.heard.get(id);
  if (last !== undefined && now - last > SILENT_MS) return Math.min(durationMs, Math.max(0, last));
  return durationMs;
}

// Dodgers the gunner's phone has heard from at least once.
export const countedDodgers = (r: Round): string[] => r.dodgerIds.filter((id) => r.heard.has(id));

// Gunner: duration minus the mean survival of the counted dodgers; 0 if none were ever heard.
export function gunnerScore(r: Round, durationMs: number, now: number = durationMs): number {
  const ids = countedDodgers(r);
  if (ids.length === 0) return 0;
  const mean = ids.reduce((s, id) => s + survivalOf(r, id, durationMs, now), 0) / ids.length;
  return Math.round(durationMs - mean);
}

// True when there is at least one counted dodger and all of them are out: the round can end early.
export function allCountedOut(r: Round): boolean {
  const ids = countedDodgers(r);
  return ids.length > 0 && ids.every((id) => r.out.has(id));
}

// Share of all dodgers who are out, for the gunner's progress.
export const outShare = (r: Round): number => (r.dodgerIds.length === 0 ? 0 : r.out.size / r.dodgerIds.length);

// The stage header's text: dodgers still in at game time t, given when each fall was stamped.
export function dodgersInText(dodgers: number, outAts: readonly number[], t: number): string {
  const n = dodgers - outAts.filter((at) => t >= at).length;
  return `${n} dodger${n === 1 ? '' : 's'} in`;
}
