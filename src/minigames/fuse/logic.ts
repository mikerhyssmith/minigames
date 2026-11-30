// Fuse rules, pure and seeded. Five bombs on a seeded timeline; a bomb sits with
// its holder, who can throw it to another player after holding it for 600 ms.
// When a fuse ends the holder takes a hit. The whole state is a function of the
// seed, the players and the ordered, timestamped stream of throws, so every phone
// and the stage agree without the server knowing the rules.
//
// Time is ms since go. A message's `at` is the server's receive time and decides
// everything: who held the bomb when a fuse ended is whoever the stream says.

import { createRng } from '../../shared/rng';

export const BOMB_COUNT = 5;
export const FIRST_BOMB_MS = 1000;          // the first bomb appears here
export const RESPAWN_MS = 1500;             // from an explosion to the next bomb
export const LAST_EXPLOSION_MS = 39000;     // the last fuse ends here
export const MIN_FUSE_MS = 4500;
export const MAX_FUSE_MS = 9000;
export const MIN_SPREAD_MS = 2000;          // longest minus shortest fuse, at least: lengths vary visibly
export const GLOW_MS = 1500;                // the bomb glows and pulses for the last part of its fuse
export const MIN_HOLD_MS = 600;             // a throw counts only after holding this long
export const FLIGHT_MS = 250;               // how long a thrown bomb is drawn flying (the rules: it arrives at once)
export const HIT_SCORE = 10000;             // score per hit; hold time is in hundredths of a second
export const THROW_TAG = 't';

// The five fuse lengths sum to this, so the last explosion lands on LAST_EXPLOSION_MS.
export const FUSE_TOTAL_MS = LAST_EXPLOSION_MS - FIRST_BOMB_MS - (BOMB_COUNT - 1) * RESPAWN_MS;

export interface Timeline {
  fuseMs: number[];     // per bomb
  appearAt: number[];   // per bomb
  explodeAt: number[];  // per bomb
  pick: number[];       // per bomb, 0..1: chooses the starting holder among the allowed players
}

// Seeded fuse lengths: each 4.5 to 9 s, summing to FUSE_TOTAL_MS, with a visible
// spread. Rejection sampling over seeded weights; the fallback is a fixed set.
export function fuseLengths(seed: number): number[] {
  const rng = createRng(seed ^ 0x5f3759df);
  const base = MIN_FUSE_MS * BOMB_COUNT;
  const extra = FUSE_TOTAL_MS - base;       // to share out, each share at most MAX - MIN
  const cap = MAX_FUSE_MS - MIN_FUSE_MS;
  for (let tries = 0; tries < 500; tries++) {
    const w = Array.from({ length: BOMB_COUNT }, () => 0.05 + rng.next());
    const sum = w.reduce((a, b) => a + b, 0);
    const shares = w.map((x) => Math.round((extra * x) / sum));
    shares[BOMB_COUNT - 1] = extra - shares.slice(0, -1).reduce((a, b) => a + b, 0);
    if (shares.some((s) => s < 0 || s > cap)) continue;
    const lens = shares.map((s) => MIN_FUSE_MS + s);
    if (Math.max(...lens) - Math.min(...lens) < MIN_SPREAD_MS) continue;
    return lens;
  }
  return [5000, 8000, 5500, 7500, 6000];
}

export function buildTimeline(seed: number): Timeline {
  const rng = createRng(seed);
  const pick = Array.from({ length: BOMB_COUNT }, () => rng.next());
  const fuseMs = fuseLengths(seed);
  const appearAt: number[] = [];
  const explodeAt: number[] = [];
  let t = FIRST_BOMB_MS;
  for (let i = 0; i < BOMB_COUNT; i++) {
    appearAt.push(t);
    t += fuseMs[i]!;
    explodeAt.push(t);
    t += RESPAWN_MS;
  }
  return { fuseMs, appearAt, explodeAt, pick };
}

export interface Explosion {
  bomb: number;
  at: number;
  victim: number; // index into ids
}

export interface Throw {
  from: number;
  to: number;
  at: number;
}

export interface FuseState {
  ids: readonly string[];
  tl: Timeline;
  t: number;            // everything up to here has been processed
  bomb: number;         // the live bomb, or the next to appear; BOMB_COUNT when all have gone off
  live: boolean;
  holder: number;       // index into ids, -1 when no bomb is live
  heldSince: number;    // ms since go the holder got it
  hits: number[];
  holdMs: number[];     // finished holding spells, per player; the live spell is not in here
  explosions: Explosion[];
  lastThrow: Throw | null; // the latest accepted throw of the live bomb
  throws: number;       // accepted throws
  ignored: number;      // throws that did not count
}

export function createFuse(seed: number, ids: readonly string[]): FuseState {
  return {
    ids,
    tl: buildTimeline(seed),
    t: 0,
    bomb: 0,
    live: false,
    holder: -1,
    heldSince: 0,
    hits: ids.map(() => 0),
    holdMs: ids.map(() => 0),
    explosions: [],
    lastThrow: null,
    throws: 0,
    ignored: 0,
  };
}

function clone(s: FuseState): FuseState {
  return { ...s, hits: s.hits.slice(), holdMs: s.holdMs.slice(), explosions: s.explosions.slice() };
}

// Who a bomb starts with: seeded, and not the player who has just been hit when
// there are three or more players.
export function startingHolder(s: FuseState, bomb: number): number {
  const n = s.ids.length;
  const last = s.explosions.length > 0 && bomb > 0 ? s.explosions[s.explosions.length - 1]!.victim : -1;
  const pool: number[] = [];
  for (let i = 0; i < n; i++) if (n < 3 || i !== last) pool.push(i);
  return pool[Math.min(pool.length - 1, Math.floor(s.tl.pick[bomb]! * pool.length))]!;
}

// In place: appearances and explosions up to and including time t, in order.
function run(s: FuseState, t: number): void {
  while (s.bomb < BOMB_COUNT) {
    if (!s.live) {
      const at = s.tl.appearAt[s.bomb]!;
      if (at > t) break;
      s.live = true;
      s.holder = startingHolder(s, s.bomb);
      s.heldSince = at;
      s.lastThrow = null;
    } else {
      const at = s.tl.explodeAt[s.bomb]!;
      if (at > t) break;
      s.holdMs[s.holder] = s.holdMs[s.holder]! + (at - s.heldSince);
      s.hits[s.holder] = s.hits[s.holder]! + 1;
      s.explosions.push({ bomb: s.bomb, at, victim: s.holder });
      s.live = false;
      s.holder = -1;
      s.bomb++;
    }
  }
  if (t > s.t) s.t = t;
}

// The state at time t (never earlier than what has been processed).
export function advance(s: FuseState, t: number): FuseState {
  const next = clone(s);
  run(next, t);
  return next;
}

export function parseThrow(data: unknown): string | null {
  if (!Array.isArray(data) || data[0] !== THROW_TAG || typeof data[1] !== 'string') return null;
  return data[1];
}

export interface FuseMessage {
  from: string;
  at: number;
  data: unknown;
}

// Applies one message of the stream, in order. Anything that is not a valid
// throw at its `at` is ignored: no live bomb, the sender is not the holder, it
// has held the bomb for less than MIN_HOLD_MS, or the target is not another
// round player. A fuse that ends at or before `at` has already gone off.
export function applyMessage(s: FuseState, m: FuseMessage): FuseState {
  const target = parseThrow(m.data);
  if (target === null) return s;
  const next = clone(s);
  const at = Math.max(m.at, next.t); // the relay never goes backwards; a bad value cannot rewind the state
  run(next, at);
  const from = next.ids.indexOf(m.from);
  const to = next.ids.indexOf(target);
  if (!next.live || from < 0 || from !== next.holder || to < 0 || to === from || at - next.heldSince < MIN_HOLD_MS) {
    next.ignored++;
    return next;
  }
  next.holdMs[from] = next.holdMs[from]! + (at - next.heldSince);
  next.holder = to;
  next.heldSince = at;
  next.lastThrow = { from, to, at };
  next.throws++;
  return next;
}

// The state after a whole stream (messages in order), advanced to time t.
export function replay(seed: number, ids: readonly string[], stream: readonly FuseMessage[], t: number): FuseState {
  let s = createFuse(seed, ids);
  for (const m of stream) s = applyMessage(s, m);
  return advance(s, t);
}

// ---- reading a state

export const bombsLeft = (s: FuseState): number => BOMB_COUNT - s.explosions.length;
// The stage header's text.
export const bombsText = (s: FuseState): string => {
  const n = bombsLeft(s);
  return `${n} bomb${n === 1 ? '' : 's'} left`;
};
export const explodeAtOf = (s: FuseState): number => (s.live ? s.tl.explodeAt[s.bomb]! : -1);

// 0..1 over the last GLOW_MS of the live fuse, 0 when not glowing.
export function glowOf(s: FuseState, t: number): number {
  if (!s.live) return 0;
  const left = s.tl.explodeAt[s.bomb]! - t;
  return left <= GLOW_MS && left > 0 ? 1 - left / GLOW_MS : 0;
}

// 0..1: how far the holder is into the minimum hold; 1 means a throw counts now.
export function holdReady(s: FuseState, t: number): number {
  return s.live ? Math.min(1, Math.max(0, (t - s.heldSince) / MIN_HOLD_MS)) : 0;
}

// Hold time of player i so far, including the spell in progress, in ms.
export function holdSoFar(s: FuseState, i: number, t: number): number {
  const live = s.live && s.holder === i ? Math.max(0, t - s.heldSince) : 0;
  return s.holdMs[i]! + live;
}

// hits * 10000 + hold time in hundredths of a second.
export function scoreFor(hits: number, holdMs: number): number {
  return hits * HIT_SCORE + Math.round(holdMs / 10);
}

export function scoreOf(s: FuseState, i: number, t: number = s.t): number {
  return scoreFor(s.hits[i]!, holdSoFar(s, i, t));
}

export const hitsOfScore = (score: number): number => Math.floor(score / HIT_SCORE);
export const holdSecondsOfScore = (score: number): number => (score % HIT_SCORE) / 100;
