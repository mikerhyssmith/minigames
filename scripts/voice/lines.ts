// Everything the announcer can say, for the recording script and for the test that all of it is recorded.
import { imposterLines } from '../../src/minigames/imposter/spoken';
import { MINIGAMES } from '../../src/minigames/meta';
import { quizLines } from '../../src/minigames/quiz/spoken';
import { FIXED_LINES, introLine } from '../../src/stage/speech';

export function allLines(): string[] {
  return [...new Set([...FIXED_LINES, ...Object.keys(MINIGAMES).map(introLine), ...quizLines(), ...imposterLines()])];
}
