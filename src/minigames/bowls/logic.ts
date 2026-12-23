// The rules of Feeding Time, with no DOM. Every meal there are bowls of different sizes, and everyone picks
// one in secret. Alone at a bowl, you eat the lot; share it and you fight, and nobody eats. Every phone and
// the TV run this on the same ordered stream (the game channel).
//
//   ['p', meal, bowl]   my pick; it can be changed until the meal closes

import { createRng } from '../../shared/rng';

export const MEALS = 6;
export const OPEN_MS = 400;        // before the first meal
export const PICK_MS = 7000;       // the longest a meal waits
export const ALL_IN_MS = 900;      // after the last player's first pick: time to change your mind
export const RUN_MS = 900;         // the reveal: they run to their bowls...
export const SHOW_MS = 3600;       // ...and eat, or fight; the whole reveal
export const RESULT_MS = 2600;

// One more bowl than players in a small room; a big room has eight, and more fights.
export const bowlsFor = (players: number): number => (players <= 5 ? Math.max(4, players + 1) : Math.min(8, players));

// What is in each bowl, meal by meal. The biggest is always 10. In a steep meal the rest are far smaller,
// in a flat one they are nearly as good.
export function makeMeals(seed: number, players: number): number[][] {
  const rng = createRng(seed);
  const n = bowlsFor(players);
  return Array.from({ length: MEALS }, () => {
    const steep = rng.next() < 0.5;
    return rng.shuffle(Array.from({ length: n }, (_, i) => (steep ? Math.max(1, Math.round(10 * 0.62 ** i)) : 10 - i)));
  });
}

export type Phase =
  | { kind: 'ready'; start: number; end: number }
  | { kind: 'pick'; meal: number; start: number; end: number; full: number }
  | { kind: 'show'; meal: number; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

export class Kennel {
  readonly meals: number[][];
  private picks: Map<string, { bowl: number; first: number }>[] = Array.from({ length: MEALS }, () => new Map());

  readonly ids: readonly string[];

  constructor(seed: number, ids: readonly string[]) {
    this.ids = ids;
    this.meals = makeMeals(seed, ids.length);
  }

  private times(): { start: number; end: number; next: number }[] {
    let start = OPEN_MS;
    return this.picks.map((got) => {
      const full = start + PICK_MS;
      const end = got.size === this.ids.length ? Math.min(full, Math.max(...[...got.values()].map((p) => p.first)) + ALL_IN_MS) : full;
      const row = { start, end, next: end + SHOW_MS };
      start = row.next;
      return row;
    });
  }

  phaseAt(t: number): Phase {
    if (t < OPEN_MS) return { kind: 'ready', start: 0, end: OPEN_MS };
    const times = this.times();
    for (const [meal, r] of times.entries()) {
      if (t < r.end) return { kind: 'pick', meal, start: r.start, end: r.end, full: r.start + PICK_MS };
      if (t < r.next) return { kind: 'show', meal, start: r.end, end: r.next };
    }
    const start = times.at(-1)!.next;
    if (t < start + RESULT_MS) return { kind: 'result', start, end: start + RESULT_MS };
    return { kind: 'over', start: start + RESULT_MS, end: Infinity };
  }
  get overAt(): number {
    return this.times().at(-1)!.next + RESULT_MS;
  }

  handle(m: { from: string; at: number; data: unknown }): void {
    if (!Array.isArray(m.data) || m.data[0] !== 'p' || !this.ids.includes(m.from)) return;
    const [, meal, bowl] = m.data as unknown[];
    const p = this.phaseAt(m.at);
    if (p.kind !== 'pick' || p.meal !== meal || typeof bowl !== 'number' || this.meals[p.meal]![bowl] === undefined) return;
    const got = this.picks[p.meal]!;
    got.set(m.from, { bowl, first: got.get(m.from)?.first ?? m.at });
  }

  pick(meal: number, id: string): number | null {
    return this.picks[meal]?.get(id)?.bowl ?? null;
  }
  at(meal: number, bowl: number): string[] {
    return this.ids.filter((id) => this.pick(meal, id) === bowl);
  }
  won(meal: number, id: string): number {
    const bowl = this.pick(meal, id);
    return bowl !== null && this.at(meal, bowl).length === 1 ? this.meals[meal]![bowl]! : 0;
  }
  // The score over the first `meals` meals (all of them by default).
  score(id: string, meals = MEALS): number {
    let sum = 0;
    for (let i = 0; i < meals; i++) sum += this.won(i, id);
    return sum;
  }
}

export const MAX_SCORE = MEALS * 10;
export const MAX_ROUND_MS = OPEN_MS + MEALS * (PICK_MS + SHOW_MS) + RESULT_MS;
