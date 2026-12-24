// The rules of Bagsy, with no DOM: every answer on the list is right, but some are worth more and each can be
// had by one player only. The server's order decides who was first.
//   ['b', question, option]   bagsy that one; if someone was quicker, try again
import { createRng } from '../../shared/rng';
import { type Item, LISTS, type RankedList, itemLabel } from '../quiz/bank-lists';
import { QuizShow, dealHand } from '../quiz/show';
import type { Theme } from '../quiz/themes';

export { ALL_IN_MS } from '../quiz/show';

export const QUESTIONS = 3;
export const ASK_MS = 15_000;
export const BEAT_MS = 1_200;       // reveal: the board still, while people look up
export const STEP_MS = 650;         // then one item turned over, worst first
export const TOP_STEP_MS = 1_100;   // a longer wait before each of the top three
export const HOLD_MS = 5_500;       // the whole list and who took what, before the next one
export const BEST = 100;            // for the top of the list
export const LEAST = 10;            // for the bottom of it
export const LIST_LENGTH = 14;
export const MAX_SCORE = QUESTIONS * BEST;

// There is always a choice left for the last to tap.
export const optionsFor = (players: number): number => Math.min(LIST_LENGTH, Math.max(6, players + 3));
// The reveal's one clock: how long into it the item of this rank is turned over, in a list of n. The phones,
// the stage and the announcer all go by it.
export const turnAt = (n: number, rank: number): number => BEAT_MS + (n - Math.max(rank, 4)) * STEP_MS + Math.max(0, 4 - rank) * TOP_STEP_MS;
const revealFor = (options: number): number => turnAt(options, 1) + HOLD_MS;
export const MAX_ROUND_MS = QUESTIONS * (ASK_MS + revealFor(LIST_LENGTH));

export interface Option { name: string; label: string; rank: number; points: number } // rank: 1 is best
export interface Question { theme: Theme; prompt: string; asOf?: string; options: Option[] } // as laid out on the screen

export function makeQuestions(seed: number, players: number): Question[] {
  const rng = createRng(seed ^ 0xba65e);
  const n = optionsFor(players);
  return dealHand<RankedList>(seed, LISTS, QUESTIONS).map(({ theme, card }) => {
    const shown = new Set(rng.shuffle(card.items).slice(0, n));
    const ranked = card.items.filter((it: Item) => shown.has(it)).map((it, i): Option => ({
      name: it[0],
      label: itemLabel(card, it),
      rank: i + 1,
      points: Math.round(BEST - ((BEST - LEAST) * i) / (n - 1)),
    }));
    return { theme, prompt: card.prompt, ...(card.asOf ? { asOf: card.asOf } : {}), options: rng.shuffle(ranked) };
  });
}

export class Show extends QuizShow {
  readonly questions: Question[];
  private owners: Map<number, string>[]; // option -> player
  private taken: Map<number, number>[];  // option -> when, on the show's clock

  constructor(seed: number, ids: readonly string[]) {
    super(ids, QUESTIONS, ASK_MS);
    this.questions = makeQuestions(seed, ids.length);
    this.owners = this.questions.map(() => new Map());
    this.taken = this.questions.map(() => new Map());
  }
  revealMs(q: number): number {
    return revealFor(this.questions[q]!.options.length);
  }
  ownersOf(q: number): ReadonlyMap<number, string> {
    return this.owners[q]!;
  }
  takenAt(q: number, option: number): number | undefined {
    return this.taken[q]!.get(option);
  }
  pickOf(q: number, id: string): number | null {
    for (const [option, owner] of this.owners[q]!) if (owner === id) return option;
    return null;
  }
  isIn(q: number, id: string): boolean {
    return this.pickOf(q, id) !== null;
  }
  protected take(q: number, from: string, data: readonly unknown[], ms: number): void {
    const option = data[2];
    if (data[0] !== 'b' || typeof option !== 'number' || !this.questions[q]!.options[option]) return;
    if (this.owners[q]!.has(option) || this.isIn(q, from)) return;
    this.owners[q]!.set(option, from);
    this.taken[q]!.set(option, this.startOf(q) + ms);
  }
  // The rank turned over so far, this long into the reveal: worst first, so an item is out once its rank is
  // at least this.
  outFrom(q: number, ms: number): number {
    const n = this.questions[q]!.options.length;
    let from = n + 1;
    while (from > 1 && ms >= turnAt(n, from - 1)) from--;
    return from;
  }
  pointsAt(q: number, id: string): number {
    const pick = this.pickOf(q, id);
    return pick === null ? 0 : this.questions[q]!.options[pick]!.points;
  }
  score(id: string): number {
    return this.questions.reduce((sum, _, q) => sum + this.pointsAt(q, id), 0);
  }
}
