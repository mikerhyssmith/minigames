// The notes a tester writes about each game, kept on this phone until they copy them out.
import { MINIGAMES } from '../minigames/meta';

const KEY = 'pixelparty.notes';
export type Notes = Record<string, string>;

export function loadNotes(): Notes {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!v || typeof v !== 'object') return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => Object.hasOwn(MINIGAMES, e[0]) && typeof e[1] === 'string'));
  } catch {
    return {};
  }
}

export function withNote(notes: Notes, game: string, text: string): Notes {
  const { [game]: _, ...rest } = notes;
  const next = text.trim() ? { ...rest, [game]: text } : rest;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked: the notes last until the page closes
  }
  return next;
}

export function notesText(notes: Notes): string {
  return Object.keys(MINIGAMES).filter((id) => notes[id]).map((id) => `${MINIGAMES[id]!.title}: ${notes[id]!.trim()}`).join('\n\n');
}
