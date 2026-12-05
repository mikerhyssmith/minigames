// The registry of character data (docs/art.md, "Characters and the rig").
// One data file per character in this folder; each adds one import and one
// line below. Characters not added yet are simply missing: use getCharacterDef,
// which falls back to the first one that exists.

import type { CharacterId } from '../../../shared/characters';
import { CHARACTER_IDS } from '../../../shared/characters';
import type { CharacterDef } from '../rig/types';

export const CHARACTER_DEFS: Partial<Record<CharacterId, CharacterDef>> = {
  // swimmer: SWIMMER,
};

// A character's data, or the first registered one if this id has none yet
// (a character file that has not landed). Throws only if the registry is empty.
export function getCharacterDef(id: CharacterId): CharacterDef {
  const def = CHARACTER_DEFS[id] ?? CHARACTER_IDS.map((i) => CHARACTER_DEFS[i]).find((d) => d !== undefined);
  if (!def) throw new Error(`no character data registered (asked for ${id})`);
  return def;
}
