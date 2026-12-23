// What the announcer says in the quiz games, apart from the questions themselves. Recorded: see docs/sound.md.
import type { SpokenLine } from '../types';
import { LISTS } from './bank-lists';
import { PINS } from './bank-pins';
import { QUICK } from './bank-quick';

const TOOK = 'And that was snapped up by...';
const NOBODY = 'And nobody took it!';
const CLOSEST = 'Closest was...';
const SPOT_ON = 'Spot on...';

export const answerLine = (answer: string): string => `${answer}!`;

export function tookLine(answer: string, owner: string | null): SpokenLine {
  const a = answerLine(answer);
  return owner === null ? { say: [a, NOBODY] } : { say: [a, TOOK, { name: owner }], plain: [a] };
}

export function closestLine(answer: string, best: { name: string; spotOn: boolean } | null): SpokenLine {
  const a = answerLine(answer);
  return best ? { say: [a, best.spotOn ? SPOT_ON : CLOSEST, { name: best.name }], plain: [a] } : { say: [a] };
}

// Everything there is to record.
export function quizLines(): string[] {
  return [
    TOOK, NOBODY, CLOSEST, SPOT_ON,
    ...Object.values(QUICK).flat().flatMap(([, question, right]) => [question, answerLine(right)]),
    ...Object.values(LISTS).flat().flatMap((l) => [l.prompt, ...l.items.map(([item]) => answerLine(item))]),
    ...Object.values(PINS).flat().flatMap((p) => [p.question, answerLine(p.answer)]),
  ];
}
