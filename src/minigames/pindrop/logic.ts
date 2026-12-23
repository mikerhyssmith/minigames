// The rules of Pin Drop, with no DOM: four places to find on a map. Where the pin stands when the question ends
// is the answer, locked or not.
//   ['p', question, x, y]   my pin, in tenths of a map px (whole numbers); the last one counts
//   ['l', question]         locked: it stays there
import { type Pin, PINS } from '../quiz/bank-pins';
import { type MapId, type XY, kmBetween, kmPerPx, mapInfo, project, unproject } from '../quiz/maps';
import { QuizShow, dealHand } from '../quiz/show';
import type { Theme } from '../quiz/themes';

export { ALL_IN_MS } from '../quiz/show';

export const QUESTIONS = 4;
export const ASK_MS = 20_000;
export const REVEAL_MS = 5_000;
export const LINE_AT = 500;       // reveal: the true place
export const FULL = 1000;
export const FREE_PX = 2.5;       // this near is spot on: finer than that is the screen, not the player
export const FALL_PX = 30;        // every so many px further off leaves about a third of the points
export const MAX_SCORE = QUESTIONS * FULL;
export const MAX_ROUND_MS = QUESTIONS * (ASK_MS + REVEAL_MS);

export interface Question { theme: Theme; pin: Pin; at: XY } // at: the true place, map px

export function makeQuestions(seed: number): Question[] {
  return dealHand<Pin>(seed, PINS, QUESTIONS)
    .sort((a, b) => a.card.level - b.card.level)
    .map(({ theme, card }) => ({ theme, pin: card, at: project(card.map, card.lat, card.lon) }));
}

// Points and km off, for a pin at `spot`. Inside a big place there is nothing to be off by.
export function judge(pin: Pin, spot: XY): { km: number; points: number } {
  const km = Math.max(0, kmBetween(unproject(pin.map, spot), pin) - (pin.within ?? 0));
  const px = Math.max(0, km / kmPerPx(pin.map) - FREE_PX);
  return { km: px === 0 ? 0 : Math.round(km), points: Math.round(FULL * Math.exp(-px / FALL_PX)) };
}

export const clampTo = (map: MapId, { x, y }: XY): XY => {
  const { w, h } = mapInfo(map);
  return { x: Math.min(w, Math.max(0, x)), y: Math.min(h, Math.max(0, y)) };
};

export class Show extends QuizShow {
  readonly questions: Question[];
  private pins: Map<string, XY>[];
  private locks: Set<string>[];

  constructor(seed: number, ids: readonly string[]) {
    super(ids, QUESTIONS, ASK_MS);
    this.questions = makeQuestions(seed);
    this.pins = this.questions.map(() => new Map());
    this.locks = this.questions.map(() => new Set());
  }
  revealMs(): number {
    return REVEAL_MS;
  }
  pinsAt(q: number): ReadonlyMap<string, XY> {
    return this.pins[q]!;
  }
  isIn(q: number, id: string): boolean {
    return this.locks[q]!.has(id);
  }
  protected take(q: number, from: string, data: readonly unknown[]): void {
    if (this.isIn(q, from)) return;
    if (data[0] === 'l' && this.pins[q]!.has(from)) this.locks[q]!.add(from);
    const [, , x, y] = data;
    if (data[0] !== 'p' || typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x + y)) return;
    this.pins[q]!.set(from, clampTo(this.questions[q]!.pin.map, { x: x / 10, y: y / 10 }));
  }
  resultOf(q: number, id: string): { km: number; points: number } | null {
    const spot = this.pins[q]!.get(id);
    return spot ? judge(this.questions[q]!.pin, spot) : null;
  }
  score(id: string): number {
    return this.questions.reduce((sum, _, q) => sum + (this.resultOf(q, id)?.points ?? 0), 0);
  }
}
