// What the announcer says in Imposter. Recorded: see docs/sound.md.
import type { SpokenLine } from '../types';
import { QUESTIONS } from './questions';

const REAL = 'The real question was...';
const WHO = 'So... who is the imposter?';
const CAUGHT = 'Caught!';
const AWAY = 'And they got away with it!';

export const HURRY = 'Ten seconds!';
export const HALF = 'Thirty seconds left!';
export const LATE = 'Time\'s up! Vote now!';
export const VOTES = 'The votes are in!';
export const WAS = 'The imposter was...';
const ON_SCREEN = 'The real question is on the screen. So... who is the imposter?';

// A question about somebody in the room has their name in the middle of it, so it is left to the screen.
export const questionLine = (real: string): SpokenLine => ({ say: [REAL, real, WHO], plain: [ON_SCREEN] });

export function verdictLine(name: string, caught: boolean): SpokenLine {
  const verdict = caught ? CAUGHT : AWAY;
  return { say: [{ name }, verdict], plain: [verdict] };
}

// Everything there is to record.
export function imposterLines(): string[] {
  return [
    REAL, WHO, CAUGHT, AWAY, HURRY, HALF, LATE, VOTES, WAS, ON_SCREEN,
    ...QUESTIONS.flatMap((q) => q.pair).filter((q) => !q.includes('{name}')),
  ];
}
