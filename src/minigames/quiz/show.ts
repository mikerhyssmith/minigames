// What the quiz games share, with no DOM: a hand of questions from the deck, and a show that asks them one
// after another. A question ends when everyone here has answered, or when its time is up; then its answer is
// shown. Every phone, the stage and the bots run this on the same ordered stream (the game channel), so they
// agree on every moment with nobody in charge.

import { createRng } from '../../shared/rng';
import { AWAY_TAG, BACK_TAG } from '../../shared/constants';
import { THEMES, type Theme } from './themes';

export const ALL_IN_MS = 700; // from the last answer to the reveal
export const HANDS = 8;

export interface Msg { from: string; at: number; data: unknown }
export interface Dealt<T> { theme: Theme; card: T }

// The Director deals these games from one deck (meta.dealt): the low 3 bits of the seed count the rounds, the
// rest is the deck. The deck takes the themes in turn, so a hand is as mixed as it can be, and no question
// comes back in eight rounds while the themes hold enough of them.
export function dealHand<T>(seed: number, bank: Readonly<Record<Theme, readonly T[]>>, count: number, themes: readonly Theme[] = THEMES): Dealt<T>[] {
  const hand = (seed >>> 0) % HANDS;
  const rng = createRng(Math.floor((seed >>> 0) / HANDS));
  const order = rng.shuffle(themes);
  const decks = order.map((theme) => rng.shuffle(bank[theme]));
  return Array.from({ length: count }, (_, i) => {
    const n = hand * count + i;
    const t = n % order.length;
    const deck = decks[t]!;
    return { theme: order[t]!, card: deck[Math.floor(n / order.length) % deck.length]! };
  });
}

export type Phase =
  | { kind: 'ask'; q: number; start: number; end: number; full: number } // full: when it would end by itself
  | { kind: 'reveal'; q: number; start: number; end: number }
  | { kind: 'over'; q: number; start: number; end: number };

export abstract class QuizShow {
  readonly ids: readonly string[];
  readonly count: number;
  readonly askMs: number;
  private away = new Set<string>();
  private ends: number[] = []; // when a question ended early, by question

  constructor(ids: readonly string[], count: number, askMs: number) {
    this.ids = ids;
    this.count = count;
    this.askMs = askMs;
  }

  abstract revealMs(q: number): number;
  // Has this player done all they can at question q?
  abstract isIn(q: number, id: string): boolean;
  abstract score(id: string): number;
  // A message while question q is open.
  protected abstract take(q: number, from: string, data: readonly unknown[], ms: number): void;

  startOf(q: number): number {
    let t = 0;
    for (let i = 0; i < q; i++) t = this.endOf(i, t) + this.revealMs(i);
    return t;
  }
  private endOf(q: number, start: number): number {
    return Math.min(start + this.askMs, this.ends[q] ?? Infinity);
  }

  phaseAt(t: number): Phase {
    let start = 0;
    for (let q = 0; q < this.count; q++) {
      const end = this.endOf(q, start);
      if (t < end) return { kind: 'ask', q, start, end, full: start + this.askMs };
      const next = end + this.revealMs(q);
      if (t < next) return { kind: 'reveal', q, start: end, end: next };
      start = next;
    }
    return { kind: 'over', q: this.count - 1, start, end: Infinity };
  }
  get overAt(): number {
    return this.startOf(this.count);
  }

  handle(m: Msg): void {
    if (!Array.isArray(m.data) || !this.ids.includes(m.from)) return;
    const [tag, q] = m.data as unknown[];
    const p = this.phaseAt(m.at);
    if (tag === AWAY_TAG) this.away.add(m.from);
    else if (tag === BACK_TAG) this.away.delete(m.from);
    else if (p.kind === 'ask' && q === p.q && m.at >= p.start) this.take(p.q, m.from, m.data as unknown[], m.at - p.start);
    else return;
    if (p.kind !== 'ask' || this.ends[p.q] !== undefined) return;
    // Whoever is here is in: do not sit out the clock. With nobody here there is nobody to hurry for.
    const here = this.ids.filter((id) => !this.away.has(id));
    if (here.length > 0 && here.every((id) => this.isIn(p.q, id))) this.ends[p.q] = Math.max(p.start, m.at) + ALL_IN_MS;
  }
}
