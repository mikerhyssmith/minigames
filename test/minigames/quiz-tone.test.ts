// The quiz is a party game: nothing grim in a question or an answer (the owner's note, after a place to find
// that was where an atomic bomb fell). A word list cannot catch everything: read new questions with that in mind.
import { describe, expect, it } from 'vitest';
import { LISTS } from '../../src/minigames/quiz/bank-lists';
import { PINS } from '../../src/minigames/quiz/bank-pins';
import { QUICK } from '../../src/minigames/quiz/bank-quick';

const GRIM = /\b(bomb(s|ed|ing)?|nuclear|atomic|wars?|kill(s|ed|ing)?|murder(s|ed)?|massacre[ds]?|die[ds]?|dying|dead|death(s)?|plague|execut(e|ed|ion|ions))\b/i;
// Names that only sound grim. Keep it short.
const ALLOWED = [/Star Wars/g, /\bWar Horse\b/g, /\bDead Sea\b/g];

const texts = (): string[] => [
  ...Object.values(QUICK).flat().flatMap(([, ...words]) => words),
  ...Object.values(PINS).flat().flatMap((p) => [p.question, p.answer]),
  ...Object.values(LISTS).flat().flatMap((l) => [l.prompt, ...l.items.map((i) => i[0])]),
];

describe('the quiz keeps it cheerful', () => {
  it('has no grim words in any question or answer', () => {
    const found = texts().filter((t) => GRIM.test(ALLOWED.reduce((s, ok) => s.replace(ok, ''), t)));
    expect(found).toEqual([]);
  });
});
