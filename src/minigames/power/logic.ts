// Power Struggle rules, pure. The seed and the players give the teams; the
// ordered game-channel stream gives everything else: each player's latest tap
// count, the meter, who won and at which instant. Phones and the stage run the
// same reducer over the same stream, so they agree. No DOM, no clock.

import { createRng } from '../../shared/rng';

export const COUNT_TAG = 'c';          // the one message: ['c', cumulativeTaps]
export const WIN_DIFF = 20;            // a team wins outright when its mean is this many taps ahead (the brief said 15; see the balance notes)
export const K = 1 / WIN_DIFF;         // meter = K * (mean taps A - mean taps B), clamped to -1..1
export const MAX_TAPS_PER_SEC = 20;    // a count above this rate since go is ignored...
export const RATE_SLACK = 3;           // ...with a few taps of slack for the first instants
export const SEND_EVERY_MS = 200;      // five counts a second
export const WIN_BONUS = 1000;
export const DRAW_BONUS = 500;
export const TAP_CAP = 400;           // 20 taps a second for the 20 s round: the most the rate limit allows

export type Team = 'a' | 'b';

// The teams' names as the stage's header says them; drawing shows them in capitals.
export const TEAM_LABEL: Record<Team, string> = { a: 'Teal', b: 'Pink' };

export interface Teams {
  a: string[];
  b: string[];
}

export interface PowerMessage {
  from: string;
  at: number;   // ms since go, the server's receive time
  data: unknown;
}

export interface PowerState {
  teams: Teams;
  teamOf: Readonly<Record<string, Team>>;
  counts: Readonly<Record<string, number>>; // latest accepted count of each player
  // sumA * nB - sumB * nA, in integers: the meter is this over (nA * nB * WIN_DIFF).
  // Comparisons use it so a 15-tap lead is exactly the end of the meter.
  lead: number;
  meter: number;                            // -1..1, positive = team A ahead
  winner: Team | null;                      // set the moment the meter reaches an end
  decidedAt: number | null;                 // `at` of the message that decided it
  accepted: number;
  ignored: number;
}

// A seeded shuffle of the round's players, cut in two; with an odd number the
// seed also says which team gets the extra player. Each team keeps the round's
// player order. Same ids in the same order and the same seed: same teams.
export function splitTeams(seed: number, ids: readonly string[]): Teams {
  const rng = createRng(seed);
  const order = rng.shuffle(ids);
  const n = ids.length;
  const extra = n % 2 === 1 && rng.next() < 0.5 ? 1 : 0;
  const sizeA = Math.floor(n / 2) + extra;
  const inA = new Set(order.slice(0, sizeA));
  return { a: ids.filter((id) => inA.has(id)), b: ids.filter((id) => !inA.has(id)) };
}

export function initPower(seed: number, ids: readonly string[]): PowerState {
  const teams = splitTeams(seed, ids);
  const teamOf: Record<string, Team> = {};
  const counts: Record<string, number> = {};
  for (const id of teams.a) { teamOf[id] = 'a'; counts[id] = 0; }
  for (const id of teams.b) { teamOf[id] = 'b'; counts[id] = 0; }
  return { teams, teamOf, counts, lead: 0, meter: 0, winner: null, decidedAt: null, accepted: 0, ignored: 0 };
}

export function maxPlausibleCount(atMs: number): number {
  return Math.floor((MAX_TAPS_PER_SEC * Math.max(0, atMs)) / 1000) + RATE_SLACK;
}

const sum = (ids: readonly string[], counts: Readonly<Record<string, number>>): number =>
  ids.reduce((s, id) => s + (counts[id] ?? 0), 0);

// Applies one message of the stream. Returns the same object when nothing
// changed (not a count, unknown sender, not larger than the sender's last
// count, implausibly high, after the end of the round, or after the win), so
// `next === state` means "ignored".
export function applyMessage(state: PowerState, m: PowerMessage, durationMs: number): PowerState {
  if (state.winner) return state; // counts after the win do not matter
  const d = m.data;
  if (!Array.isArray(d) || d[0] !== COUNT_TAG) return state;
  const team = state.teamOf[m.from];
  const n = d[1];
  if (team === undefined || typeof n !== 'number' || !Number.isInteger(n) || n < 0) return state;
  if (typeof m.at !== 'number' || !(m.at <= durationMs)) return state; // time-up is at durationMs
  const prev = state.counts[m.from] ?? 0;
  if (n <= prev) return state;
  if (n > maxPlausibleCount(m.at)) return state;

  const counts = { ...state.counts, [m.from]: n };
  const nA = state.teams.a.length;
  const nB = state.teams.b.length;
  const lead = sum(state.teams.a, counts) * nB - sum(state.teams.b, counts) * nA;
  const full = nA * nB * WIN_DIFF;
  const meter = full > 0 ? Math.max(-1, Math.min(1, lead / full)) : 0;
  const winner: Team | null = full > 0 && lead >= full ? 'a' : full > 0 && -lead >= full ? 'b' : null;
  return {
    ...state, counts, lead, meter, winner, decidedAt: winner ? m.at : null,
    accepted: state.accepted + 1,
  };
}

// Who is ahead right now: null when the meter is level.
export function leader(state: PowerState): Team | null {
  return state.lead > 0 ? 'a' : state.lead < 0 ? 'b' : null;
}

// The winner once the round is over: the early winner, else the team ahead at
// time-up, else null (a draw: nobody wins).
export function finalWinner(state: PowerState): Team | null {
  return state.winner ?? leader(state);
}

// The player's score: 1000 for a win, 500 for a draw, nothing for a loss, plus the
// taps echoed by the deciding instant (the stream's own count for them), capped at 400.
export function powerScore(state: PowerState, me: string): number {
  const team = state.teamOf[me];
  const w = finalWinner(state);
  const bonus = team === undefined ? 0 : w === null ? DRAW_BONUS : w === team ? WIN_BONUS : 0;
  return bonus + Math.min(TAP_CAP, state.counts[me] ?? 0);
}

// A phone that reloaded mid-round starts counting from 0 while the stream still holds its earlier
// count (the replay brings it back). Counts at or below the old one are ignored by the rules, so
// the phone carries on from the stream's count: its taps are never ahead of it in normal play (the
// echo of its own count is always at or below what it has tapped), so this changes nothing then.
export const tapsFromStream = (state: PowerState, me: string, taps: number): number =>
  Math.max(taps, state.counts[me] ?? 0);

// My team's share of the meter, 0..1 (0.5 is level), for the stage's progress.
export function teamShare(state: PowerState, me: string): number {
  const v = state.teamOf[me] === 'b' ? -state.meter : state.meter;
  return (v + 1) / 2;
}

export function teamMean(state: PowerState, team: Team): number {
  const ids = state.teams[team];
  return ids.length ? sum(ids, state.counts) / ids.length : 0;
}

// --- the marker's ease (cosmetic; used by the phone and the stage) ---

export interface Marker {
  pos: number; // -1..1
  vel: number;
}

// A slightly under-damped spring towards the meter, so the marker lurches on
// every count and settles, rather than teleporting. Semi-implicit Euler.
export function stepMarker(m: Marker, target: number, dtMs: number): void {
  const k = 110;
  const c = 2 * 0.72 * Math.sqrt(k);
  let left = dtMs / 1000;
  while (left > 1e-9) {
    const h = Math.min(left, 1 / 120);
    m.vel += (k * (target - m.pos) - c * m.vel) * h;
    m.pos += m.vel * h;
    if (m.pos > 1) { m.pos = 1; m.vel = Math.min(0, m.vel); }
    if (m.pos < -1) { m.pos = -1; m.vel = Math.max(0, m.vel); }
    left -= h;
  }
}

// How far ahead the leader is, in mean taps, as a whole number that is never 0 for a team that leads.
export function leadSize(state: PowerState): number {
  return Math.max(1, Math.round(Math.abs(teamMean(state, 'a') - teamMean(state, 'b'))));
}

// The stage header's text: the lead ("Pink +2"), "Level", and once the round is decided
// (the meter reached an end, or time is up) the verdict ("Teal wins!", "Draw").
export function powerStatus(state: PowerState, nowMs: number, durationMs: number): string {
  if (state.winner !== null || nowMs >= durationMs) {
    const w = finalWinner(state);
    return w ? `${TEAM_LABEL[w]} wins!` : 'Draw';
  }
  const who = leader(state);
  return who ? `${TEAM_LABEL[who]} +${leadSize(state)}` : 'Level';
}
