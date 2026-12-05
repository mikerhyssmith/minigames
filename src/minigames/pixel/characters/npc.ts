import type { CharacterDef } from '../rig/types';
import type { CharacterId } from '../../../shared/characters';
import { WAVES } from '../rig/waves';

// The generic opponent: charcoal kit, steel trim, a plain face. Not selectable and never
// on the wire, so its id is not a CharacterId; the rig asks for it as 'npc'. It ignores
// the team colour (no team keys anywhere) so it can never be mistaken for a player.
const KEYS = { h: 'charcoal', H: 'steel', s: 'skin2', d: 'skin2d', k: 'ink' } as const;

export const NPC: CharacterDef = {
  id: 'npc' as unknown as CharacterId,
  head: {
    rows: [
      '..hhhhhh..',
      '.hHHhhhhh.',
      '.hhhhhhhhh',
      '.hhhhhhhh.',
      '.hdssssss.',
      '.dsssskss.',
      '.dssssssss',
      '..ssssdss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: KEYS,
  },
  headBack: {
    rows: [
      '..hhhhhh..',
      '.hHHhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '..hhhhhh..',
      '..ssssss..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: KEYS,
  },
  headFront: {
    rows: [
      '..hhhhhh..',
      '.hHHhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.ssssssss.',
      '.ssksskss.',
      '.ssssssss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: KEYS,
  },
  skin: 'skin2',
  build: 'regular',
  torso: { along: [[0, 'charcoal']], pattern: 'zip', patternColour: 'steel' },
  upperArm: { along: [[0, 'charcoal']] },
  lowerArm: { along: [[0, 'charcoal'], [0.7, 'steel']] },
  upperLeg: { along: [[0, 'charcoal']] },
  lowerLeg: { along: [[0, 'charcoal'], [0.7, 'steel']] },
  foot: { rows: ['zzzz', 'cccc'], keys: { z: 'steel', c: 'charcoal' } },
  prop: 'none',
  wave: WAVES.swimmer,
};
