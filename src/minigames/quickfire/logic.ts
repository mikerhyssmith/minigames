// The rules of Quick Fire, with no DOM: ten questions, four answers each, one tap.
//   ['a', question, option]   my answer; the first one counts
import { createRng } from '../../shared/rng';
import { QUICK, type QuickRow } from '../quiz/bank-quick';
import { QuizShow, dealHand } from '../quiz/show';
import type { Theme } from '../quiz/themes';

export { ALL_IN_MS } from '../quiz/show';

export const QUESTIONS = 10;
export const ASK_MS = 12_000;
export const REVEAL_MS = 3_200;
export const RIGHT = 1000;
export const QUICKEST = 100; // the most speed adds to a right answer: nine of them never make up for a tenth right one
export const MAX_SCORE = QUESTIONS * (RIGHT + QUICKEST);
export const MAX_ROUND_MS = QUESTIONS * (ASK_MS + REVEAL_MS);

export interface Question { theme: Theme; level: number; text: string; options: string[]; right: number }

// Easy to hard.
export function makeQuestions(seed: number): Question[] {
  const rng = createRng(seed ^ 0x51f15e);
  return dealHand<QuickRow>(seed, QUICK, QUESTIONS)
    .sort((a, b) => a.card[0] - b.card[0])
    .map(({ theme, card: [level, text, right, ...wrong] }) => {
      const options = rng.shuffle([right, ...wrong]);
      return { theme, level, text, options, right: options.indexOf(right) };
    });
}

export interface Answer { option: number; right: boolean; points: number }

export class Show extends QuizShow {
  readonly questions: Question[];
  private answers: Map<string, Answer>[];

  constructor(seed: number, ids: readonly string[]) {
    super(ids, QUESTIONS, ASK_MS);
    this.questions = makeQuestions(seed);
    this.answers = this.questions.map(() => new Map());
  }
  revealMs(): number {
    return REVEAL_MS;
  }
  answersTo(q: number): ReadonlyMap<string, Answer> {
    return this.answers[q]!;
  }
  isIn(q: number, id: string): boolean {
    return this.answers[q]!.has(id);
  }
  protected take(q: number, from: string, data: readonly unknown[], ms: number): void {
    const option = data[2];
    const question = this.questions[q]!;
    if (data[0] !== 'a' || typeof option !== 'number' || question.options[option] === undefined || this.isIn(q, from)) return;
    const right = option === question.right;
    this.answers[q]!.set(from, { option, right, points: right ? RIGHT + Math.round(QUICKEST * Math.max(0, 1 - ms / ASK_MS)) : 0 });
  }
  score(id: string): number {
    return this.answers.reduce((sum, a) => sum + (a.get(id)?.points ?? 0), 0);
  }
  rightCount(id: string): number {
    return this.answers.filter((a) => a.get(id)?.right).length;
  }
}
