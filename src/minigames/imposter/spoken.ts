// What the announcer says in Imposter. Recorded: see docs/sound.md. The secret word is never one of the
// lines: the screen shows it.
import type { SpokenLine } from '../types';
import { CARDS } from './cards';

const TOPIC = 'The topic is...';
const CAUGHT = 'Caught!';
const AWAY = 'And they got away with it!';

export const HURRY = 'Ten seconds!';
export const CLUES = 'The clues are in! So... who is the imposter?';
export const HALF = 'Thirty seconds left!';
export const LATE = 'Time\'s up! Vote now!';
export const VOTES = 'The votes are in!';
export const WAS = 'The imposter was...';
export const STEAL = 'Can they steal it?';
export const STOLE = 'They stole it!';
export const FAILED = 'Wrong! Busted!';

export const topicLine = (topic: string): SpokenLine => ({ say: [TOPIC, topic] });

export function verdictLine(name: string, caught: boolean): SpokenLine {
  const verdict = caught ? CAUGHT : AWAY;
  return { say: [{ name }, verdict], plain: [verdict] };
}

// Everything there is to record.
export function imposterLines(): string[] {
  return [TOPIC, CAUGHT, AWAY, HURRY, CLUES, HALF, LATE, VOTES, WAS, STEAL, STOLE, FAILED, ...CARDS.map((c) => c.topic)];
}
