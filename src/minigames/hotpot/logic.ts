// The rules of Hot Pot, with no DOM. Five pots; everyone adds 0 to 5 chillies to each in secret, and scores
// what they put in. A pot with more than it can take boils over, and whoever added the most gets nothing.
// Every phone and the TV run this on the same ordered stream (the game channel).
//
//   ['p', pot, chillies]   my pick; it can be changed until the pot closes

import { createRng } from '../../shared/rng';

export const POTS = 5;
export const MOST = 5;             // chillies a player can add
export const OPEN_MS = 400;        // before the first pot
export const PICK_MS = 7000;       // the longest a pot waits
export const ALL_IN_MS = 900;      // after the last player's first pick: time to change your mind
export const RESULT_MS = 2600;

// The reveal, timed from the pot closing: the chillies drop in, a beat, the pot settles or boils over, then
// who added what, then the totals.
export const DROP_MS = 2500;       // the longest the chillies take
export const FALL_MS = 280;        // one chilli, from the top of the screen to the soup
export const BEAT_MS = 500;
export const NAMES_MS = 800;       // after the boil: what each added
export const TOTAL_MS = 900;       // after that: the totals move
export const TAIL_MS = 3500;       // the reveal after the last chilli has landed
export const dropMs = (total: number): number => (total ? Math.min(DROP_MS, 450 + total * 150) : 0);
// When chilli i of `total` lands: they come faster and faster.
export const landsAt = (i: number, total: number): number => Math.round(FALL_MS + (dropMs(total) - FALL_MS) * ((i + 1) / total) ** 0.6);
export const boilAt = (total: number): number => dropMs(total) + BEAT_MS;
export const namesAt = (total: number): number => boilAt(total) + NAMES_MS;
export const totalsAt = (total: number): number => namesAt(total) + TOTAL_MS;

// What each pot can take, in chillies a player: one from each fifth of this range, in any order. A narrow
// range (2 to 3.2) let "always 3" win at every table size.
export const LOW = 1;
export const HIGH = 4.5;
export function makeLimits(seed: number, players: number): number[] {
  const rng = createRng(seed);
  const fifths = rng.shuffle(Array.from({ length: POTS }, (_, i) => i));
  return fifths.map((i) => Math.round(players * (LOW + ((HIGH - LOW) * (i + rng.next())) / POTS)));
}

export type Phase =
  | { kind: 'ready'; start: number; end: number }
  | { kind: 'pick'; pot: number; start: number; end: number; full: number }
  | { kind: 'show'; pot: number; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

export interface Outcome {
  total: number;
  boils: boolean;
  burnt: string[];                 // the greediest, if it boils
}

export class Cauldron {
  readonly limits: number[];
  readonly ids: readonly string[];
  private picks: Map<string, { n: number; first: number }>[] = Array.from({ length: POTS }, () => new Map());

  constructor(seed: number, ids: readonly string[]) {
    this.ids = ids;
    this.limits = makeLimits(seed, ids.length);
  }

  private times(): { start: number; end: number; next: number }[] {
    let start = OPEN_MS;
    return this.picks.map((got, pot) => {
      const full = start + PICK_MS;
      const end = got.size === this.ids.length ? Math.min(full, Math.max(...[...got.values()].map((p) => p.first)) + ALL_IN_MS) : full;
      const row = { start, end, next: end + dropMs(this.outcome(pot).total) + TAIL_MS };
      start = row.next;
      return row;
    });
  }

  phaseAt(t: number): Phase {
    if (t < OPEN_MS) return { kind: 'ready', start: 0, end: OPEN_MS };
    const times = this.times();
    for (const [pot, r] of times.entries()) {
      if (t < r.end) return { kind: 'pick', pot, start: r.start, end: r.end, full: r.start + PICK_MS };
      if (t < r.next) return { kind: 'show', pot, start: r.end, end: r.next };
    }
    const start = times.at(-1)!.next;
    if (t < start + RESULT_MS) return { kind: 'result', start, end: start + RESULT_MS };
    return { kind: 'over', start: start + RESULT_MS, end: Infinity };
  }

  handle(m: { from: string; at: number; data: unknown }): void {
    if (!Array.isArray(m.data) || m.data[0] !== 'p' || !this.ids.includes(m.from)) return;
    const [, pot, n] = m.data as unknown[];
    const p = this.phaseAt(m.at);
    if (p.kind !== 'pick' || p.pot !== pot || !Number.isInteger(n) || (n as number) < 0 || (n as number) > MOST) return;
    const got = this.picks[p.pot]!;
    got.set(m.from, { n: n as number, first: got.get(m.from)?.first ?? m.at });
  }

  pick(pot: number, id: string): number | null {
    return this.picks[pot]?.get(id)?.n ?? null;
  }
  added(pot: number, id: string): number {
    return this.pick(pot, id) ?? 0;
  }
  outcome(pot: number): Outcome {
    const each = this.ids.map((id) => this.added(pot, id));
    const total = each.reduce((a, b) => a + b, 0);
    const boils = total > this.limits[pot]!;
    const most = Math.max(...each);
    return { total, boils, burnt: boils ? this.ids.filter((_, i) => each[i] === most) : [] };
  }
  won(pot: number, id: string): number {
    return this.outcome(pot).burnt.includes(id) ? 0 : this.added(pot, id);
  }
  // The score over the first `pots` pots (all of them by default).
  score(id: string, pots = POTS): number {
    let sum = 0;
    for (let i = 0; i < pots; i++) sum += this.won(i, id);
    return sum;
  }
}

export const MAX_SCORE = POTS * MOST;
export const MAX_ROUND_MS = OPEN_MS + POTS * (PICK_MS + DROP_MS + TAIL_MS) + RESULT_MS;
