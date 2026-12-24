// The registry of character data (docs/art.md, "Characters and the rig").
// One data file per athlete in this folder (the animals share animals.ts, the kitchen kitchen.ts); each adds one import and one
// line below. Characters not added yet are simply missing: use getCharacterDef,
// which falls back to the first one that exists.

import type { CharacterId } from '../../../shared/characters';
import { CHARACTER_IDS } from '../../../shared/characters';
import type { CharacterDef } from '../rig/types';
import { DUMMY } from '../rig/dummy';
import { SWIMMER } from './swimmer';
import { HOCKEY } from './hockey';
import { CURLER } from './curler';
import { SKIER } from './skier';
import { RUGBY } from './rugby';
import { FOOTBALLER } from './footballer';
import { ARCHER } from './archer';
import { BATTER } from './batter';
import { CYCLIST } from './cyclist';
import { SPRINTER } from './sprinter';
import { TENNIS } from './tennis';
import { HOOPS } from './hoops';
import { ANIMALS } from './animals';
import { FOODS, STAFF } from './kitchen';
import { NPC } from './npc';

// The opponent's data lives beside the twelve but is not a CharacterId (never selectable, never on the wire).
export const NPC_DEF: CharacterDef = NPC;

export const CHARACTER_DEFS: Partial<Record<CharacterId, CharacterDef>> = {
  swimmer: SWIMMER,
  hockey: HOCKEY,
  curler: CURLER,
  skier: SKIER,
  rugby: RUGBY,
  footballer: FOOTBALLER,
  archer: ARCHER,
  batter: BATTER,
  cyclist: CYCLIST,
  sprinter: SPRINTER,
  tennis: TENNIS,
  hoops: HOOPS,
  ...ANIMALS,
  ...STAFF,
  ...FOODS,
};

// A character's data, or the first registered one if this id has none yet
// (a character file that has not landed), or the rig's plain test dummy if the registry is empty.
export function getCharacterDef(id: CharacterId | 'npc'): CharacterDef {
  if (id === 'npc') return NPC_DEF;
  const def = CHARACTER_DEFS[id] ?? CHARACTER_IDS.map((i) => CHARACTER_DEFS[i]).find((d) => d !== undefined);
  return def ?? DUMMY;
}
